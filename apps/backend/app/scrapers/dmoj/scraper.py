"""DMOJ adapter: coordinates client, queries, response models and normalizer.

DMOJ's API v2 is public (a username is all it needs; an optional API token is
supported). Request flow:

    user/<username>                    -> profile + solved codes + contests  (one request)
    submissions?user=<username>&page=N -> paginated history, OLDEST first, 1000/page
    problems?code=a&code=b             -> titles/types for the codes seen (batched)

Incremental crawling: DMOJ returns submissions sorted by date, OLDEST first, unlike
every other adapter, so the newest rows are on the LAST page. Page 1 is always
requested first to learn `total_pages` from its header; the walk then goes from the
last page back towards page 1, keeping rows whose (submitted_at, id) key is not
already stored, and stopping at the first page that overlaps the stored history.
Only the newer rows are merged in. The snapshot keeps the FULL submission history in
recent_submissions. The first run, a changed account, or an incomplete/empty snapshot
walks every page (remaining pages are fetched concurrently).

Solved problems come from the user endpoint, which is always fetched. Only codes the
stored snapshot does not already know are looked up through `problems?code=...`, so
an incremental run fetches metadata (titles, types) just for newly solved problems.

If a merge ever produces more accepted submissions than DMOJ's reported total (e.g.
a previously stored submission was deleted on DMOJ), the snapshot is rebuilt from a
clean full crawl instead of keeping the inconsistent union.

Failure semantics: if the submission walk fails on an incremental run, the adapter
RAISES — RefreshService then records the failure and the stored JSON is left
untouched, so the next run retries the same window.
"""

import asyncio
import logging
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any

from pydantic import ValidationError

from app.config import Settings, get_settings
from app.models.common import (
    AuthStatus,
    CollectionStatus,
    FetchMetadata,
    PlatformData,
    PlatformStatistics,
)
from app.scrapers.dmoj import normalizer, queries
from app.scrapers.dmoj.client import DmojClient
from app.scrapers.dmoj.exceptions import (
    ConfigurationError,
    DmojError,
    RateLimitedError,
    RequestError,
    ResponseParsingError,
    UserNotFoundError,
)
from app.scrapers.dmoj.models import DmojSubmission, DmojUser
from app.storage.exceptions import SnapshotCorruptedError

_PROBLEM_BATCH = 100  # codes per /problems request: 200+ codes get HTTP 502
_PARALLEL_ATTEMPTS = 3  # tries per parallel request (initial + 2 retries)
_PARALLEL_RETRY_DELAY = 2.0  # seconds; doubles after each failed round


@dataclass
class SubmissionsFetch:
    """Result of walking the submission history."""

    submissions: list[DmojSubmission]
    complete: bool  # False => `submissions` is only part of the history
    total_objects: int | None = None  # DMOJ's own total from the list header
    warnings: list[str] = field(default_factory=list)


@dataclass
class CrawlPlan:
    """How to walk the submission history, and how the result relates to the stored
    snapshot."""

    full: bool  # walk the whole history (first run / account change / heal)
    merge_previous: bool  # merge the walk into the stored snapshot
    previous: PlatformData | None
    warning: str | None = None


class DmojScraper:
    platform = "dmoj"
    storage_key = "dmoj"  # Gist file key

    def __init__(
        self,
        client: DmojClient | None = None,
        settings: Settings | None = None,
        *,
        max_pages: int | None = None,  # None => fetch until the history ends
        store: Any | None = None,
        retry_attempts: int = _PARALLEL_ATTEMPTS,
        retry_delay: float = _PARALLEL_RETRY_DELAY,
    ) -> None:
        self._settings = settings or (client.settings if client else None) or get_settings()
        self._owns_client = client is None
        self._client = client or DmojClient(self._settings)
        self._max_pages = max_pages
        self._store = store
        self._owns_store = store is None
        self._retry_attempts = max(1, retry_attempts)
        self._retry_delay = retry_delay

    async def __aenter__(self) -> "DmojScraper":
        return self

    async def __aexit__(self, *exc_info: object) -> None:
        await self.close()

    async def close(self) -> None:
        if self._owns_client:
            await self._client.close()
        if self._owns_store and self._store is not None:
            await self._store.close()

    # ---- storage (the only allowed previous-snapshot source) ---------------------
    async def _previous_snapshot(self) -> PlatformData | None:
        """The stored snapshot via the storage layer, or None on the first run.

        Corrupted snapshots degrade to a full crawl with a logged warning; storage
        and network errors propagate so stored data is never overwritten.
        """
        if self._store is None:
            from app.storage import GistStore

            self._store = GistStore(settings=self._settings)
        try:
            return await self._store.load(self.storage_key)
        except SnapshotCorruptedError as exc:
            logging.getLogger(__name__).warning(
                "Stored DMOJ snapshot is unreadable (%s); doing a full crawl.", exc
            )
            return None

    # ---- planning ----------------------------------------------------------------
    @staticmethod
    def _known_keys(previous: PlatformData) -> set[tuple[datetime, str]]:
        """(submitted_at, submission_id) keys already finalised in the snapshot.

        Used for incremental overlap detection and as the union identity of the
        merge: the API returns submissions sorted by date (oldest first), so the walk
        goes backwards from the newest date and stops at the first row whose key is
        already stored. Pending submissions ("Unknown", still judging) are excluded so
        the next run refreshes them when DMOJ assigns a verdict.
        """
        return {
            (s.submitted_at, s.submission_id)
            for s in previous.recent_submissions
            if s.submitted_at is not None
            and s.status != normalizer.UNKNOWN_STATUS
        }

    @staticmethod
    def _plan(previous: PlatformData | None, handle: str) -> CrawlPlan:
        """Walk the whole history, or stop once the walk reaches stored submissions.

        Only a COMPLETE, non-failed stored snapshot is safe to resume from: a
        truncated one (a partial/capped walk, or a failed section) is healed with a
        full walk that still merges. An empty stored history is walked in full too.
        """
        if previous is None:
            return CrawlPlan(True, False, None)
        if (previous.username or "").casefold() != handle.casefold():
            return CrawlPlan(
                True,
                False,
                previous,
                f"stored snapshot belongs to {previous.username!r}, not {handle!r}: "
                "fetching every page and ignoring the stored data",
            )
        meta = previous.metadata
        broken = meta.solved_problems_status != CollectionStatus.COMPLETE or any(
            s in ("profile", "submissions") for s in meta.failed_sections
        )
        if broken:
            return CrawlPlan(
                True,
                True,
                previous,
                "previous snapshot was incomplete (failed sections or partial history): "
                "fetching every page to heal it",
            )
        if not DmojScraper._known_keys(previous):
            return CrawlPlan(
                True,
                True,
                previous,
                "stored snapshot has no submission marker (empty history): "
                "fetching every page to heal it",
            )
        return CrawlPlan(
            False,
            True,
            previous,
            "incremental fetch: resuming after the newest stored submission",
        )

    # ---- fetchers ---------------------------------------------------------------
    async def fetch_user(self, handle: str) -> DmojUser:
        raw = await queries.fetch_user(self._client, handle)
        try:
            return DmojUser.model_validate(raw)
        except ValidationError as exc:
            raise ResponseParsingError("Unexpected DMOJ user response shape.") from exc

    async def _load_profile(self, handle: str) -> tuple[DmojUser | None, DmojError | None]:
        """Fetch the profile, capturing non-fatal errors for a first-run partial."""
        try:
            return await self.fetch_user(handle), None
        except UserNotFoundError:
            raise
        except DmojError as exc:
            return None, exc

    async def _fetch_with_retries(
        self, items: list[Any], fetch: Callable[[Any], Awaitable[Any]]
    ) -> tuple[list[Any], list[DmojError | None]]:
        """Fetch `items` concurrently, retrying failed requests from a queue.

        Returns (results, errors) aligned positionally with `items`. A failed request
        (timeout, HTTP error or parse error) goes back into the queue and is retried
        after an exponential backoff, so a transient failure does not cost the whole
        page batch. Rate-limited replies are the exception: the client already
        retried them with its own cooldown, so one escaping it is terminal, is not
        requeued, and stops the remaining retry rounds.
        """
        results: list[Any] = [None] * len(items)
        errors: list[DmojError | None] = [None] * len(items)
        pending = list(range(len(items)))
        for attempt in range(self._retry_attempts):
            if not pending:
                break
            outcomes = await asyncio.gather(
                *(fetch(items[index]) for index in pending), return_exceptions=True
            )
            retry: list[int] = []
            rate_limited = False
            for index, outcome in zip(pending, outcomes, strict=True):
                if not isinstance(outcome, BaseException):
                    results[index] = outcome
                    errors[index] = None
                    continue
                if not isinstance(outcome, DmojError):
                    # CancelledError and unexpected bugs propagate as-is.
                    raise outcome
                errors[index] = outcome
                if isinstance(outcome, RateLimitedError):
                    # DMOJ's penalty for exceeding the limit is a days-long captcha,
                    # so a terminal 429 stops every retry round, not just this request.
                    rate_limited = True
                else:
                    retry.append(index)
            pending = [] if rate_limited else retry
            if pending and attempt + 1 < self._retry_attempts:
                await asyncio.sleep(self._retry_delay * (2**attempt))
        return results, errors

    async def fetch_problems(self, codes: list[str]) -> dict[str, dict]:
        """Problem metadata (name, types, group, points), in URL-safe batches.

        Batches are fetched concurrently (with retries); the client still spaces
        request starts to respect DMOJ's rate limit.
        """
        batches = [
            codes[start : start + _PROBLEM_BATCH]
            for start in range(0, len(codes), _PROBLEM_BATCH)
        ]
        if not batches:
            return {}
        results, errors = await self._fetch_with_retries(
            batches, lambda batch: queries.fetch_problems(self._client, batch)
        )
        for index, error in enumerate(errors):
            if error is not None:
                raise error
        info: dict[str, dict] = {}
        for result in results:
            info.update(result)
        return info

    async def fetch_submissions(
        self,
        handle: str,
        known: set[tuple[datetime, str]] | None = None,
        *,
        fail_fast: bool = False,
    ) -> SubmissionsFetch:
        """Walk the submission history, newest page first.

        DMOJ lists submissions sorted by date, OLDEST first, so the newest rows are
        on the LAST page; page 1 is fetched first only to learn `total_pages`, then
        reused as the oldest page at the end of the walk.

        `known`: (submitted_at, submission_id) keys already stored in the snapshot.
        Rows whose key is already stored are skipped, and the walk stops at the first
        page that contains a known key (the union overlap). Without `known` the walk
        covers every page (full crawl), fetching the remaining pages concurrently.

        `fail_fast`: on a run that merges into the stored snapshot, raise when a page
        fails or the walk is capped (`max_pages` set), so a gapped window is never
        merged.

        Raises if page 1 fails.
        """
        warnings: list[str] = []
        collected: list[DmojSubmission] = []
        seen: set[int] = set()

        def absorb(objects: list[dict], page: int) -> bool:
            """Add rows from `page`; True when a stored key (union overlap) was hit.

            Rows within a DMOJ page are OLDEST first, so the whole page is scanned:
            rows whose (submitted_at, id) key is already stored are skipped, and the
            overlap flag is returned only after the page is done.
            """
            hit = False
            try:
                validated = [DmojSubmission.model_validate(obj) for obj in objects]
            except ValidationError as exc:
                raise ResponseParsingError(
                    f"Unexpected DMOJ response shape for submissions page {page}."
                ) from exc
            for sub in validated:
                if sub.id in seen:
                    continue
                seen.add(sub.id)
                key = (normalizer.parse_iso(sub.date), str(sub.id))
                if known and key in known:
                    hit = True
                    continue
                collected.append(sub)
            return hit

        def fetch_error(page: int, exc: DmojError) -> None:
            if fail_fast:
                raise RequestError(
                    f"Fetching DMOJ submissions page {page} failed ({exc}); "
                    "the stored DMOJ data was not modified."
                ) from exc
            warnings.append(f"Fetching submissions page {page} failed: {exc}")

        def parse_error(page: int, exc: DmojError) -> None:
            if fail_fast:
                raise RequestError(
                    f"Parsing DMOJ submissions page {page} failed ({exc}); "
                    "the stored DMOJ data was not modified."
                ) from exc
            warnings.append(f"Parsing submissions page {page} failed: {exc}")

        first_page, first_meta = await queries.fetch_submissions_page(self._client, handle, 1)
        total_objects = first_meta.total_objects
        total_pages = first_meta.total_pages

        # Fallback when the pagination header omits total_pages: walk forward until
        # has_more is False, cache every page, then process newest page first.
        if total_pages is None:
            pages: list[tuple[int, list[dict]]] = [(1, first_page)]
            meta = first_meta
            page = 2
            discovery_ok = not meta.has_more
            while meta.has_more:
                if self._max_pages is not None and len(pages) >= self._max_pages:
                    warnings.append(f"Stopped after {len(pages)} pages (page budget).")
                    discovery_ok = False
                    break
                try:
                    objects, meta = await queries.fetch_submissions_page(
                        self._client, handle, page
                    )
                except DmojError as exc:
                    fetch_error(page, exc)
                    discovery_ok = False
                    break
                pages.append((page, objects))
                page += 1
            else:
                discovery_ok = True  # loop ended because has_more is False
            reached_known = False
            parse_ok = True
            for page_num, objects in reversed(pages):
                try:
                    if absorb(objects, page_num) and known:
                        reached_known = True
                        break
                except DmojError as exc:
                    parse_error(page_num, exc)
                    parse_ok = False
            # Discovery must have reached the end of the history and every cached page
            # must have parsed: an overlap on an older page cannot mask pages skipped
            # by the budget or a failure.
            complete = discovery_ok and parse_ok
            if not complete:
                warnings.append(
                    f"Submission history is INCOMPLETE ({len(collected)} submissions retrieved)."
                )
            return SubmissionsFetch(
                collected, complete, total_objects, list(dict.fromkeys(warnings))
            )

        total_pages = max(1, total_pages)
        pages_walked = 1  # page 1 already fetched
        reached_known = False
        all_ok = True

        if known is None:
            # Full crawl: remaining pages are independent, fetch them concurrently.
            remaining = list(range(total_pages, 1, -1))
            if self._max_pages is not None:
                allowed = max(0, self._max_pages - 1)
                if len(remaining) > allowed:
                    remaining = remaining[:allowed]
                    warnings.append(f"Stopped after {1 + allowed} pages (page budget).")
            if remaining:
                results, errors = await self._fetch_with_retries(
                    remaining,
                    lambda page: queries.fetch_submissions_page(self._client, handle, page),
                )
                for index, page in enumerate(remaining):
                    error = errors[index]
                    if error is not None:
                        fetch_error(page, error)
                        all_ok = False
                        continue
                    objects, _ = results[index]
                    try:
                        absorb(objects, page)
                    except DmojError as exc:
                        parse_error(page, exc)
                        all_ok = False
                        continue
                    pages_walked += 1
            # Page 1 was already fetched and counts toward the page budget.
            try:
                absorb(first_page, 1)
            except DmojError as exc:
                parse_error(1, exc)
                all_ok = False
            complete = all_ok and pages_walked >= total_pages
        else:
            # Incremental: newest page first, stopping at the first stored overlap.
            for page in range(total_pages, 1, -1):
                if self._max_pages is not None and pages_walked >= self._max_pages:
                    warnings.append(f"Stopped after {pages_walked} pages (page budget).")
                    all_ok = False
                    break
                try:
                    objects, _ = await queries.fetch_submissions_page(
                        self._client, handle, page
                    )
                except DmojError as exc:
                    fetch_error(page, exc)
                    all_ok = False
                    break
                try:
                    hit = absorb(objects, page)
                except DmojError as exc:
                    parse_error(page, exc)
                    all_ok = False
                    break
                pages_walked += 1
                if hit:
                    reached_known = True
                    break
            if not reached_known:
                try:
                    if absorb(first_page, 1):
                        reached_known = True
                except DmojError as exc:
                    parse_error(1, exc)
                    all_ok = False
            # A budget cutoff or a failed page makes the walk incomplete even if an
            # overlap was found on page 1: there could be a gap in between.
            complete = all_ok and (reached_known or pages_walked >= total_pages)

        if not complete:
            warnings.append(
                f"Submission history is INCOMPLETE ({len(collected)} submissions retrieved)."
            )
        return SubmissionsFetch(collected, complete, total_objects, list(dict.fromkeys(warnings)))

    # ---- orchestration ----------------------------------------------------------
    async def fetch_all(
        self, username: str | None = None, *, _rebuild: bool = False
    ) -> PlatformData:
        username = (username or self._settings.dmoj_username or "").strip()
        if not username:
            raise ConfigurationError("No DMOJ username given and DMOJ_USERNAME is not set.")

        # Public API: no credentials involved.
        meta = FetchMetadata(auth_status=AuthStatus.NOT_REQUIRED)

        def note_failure(section: str, exc: DmojError) -> None:
            meta.failed_sections.append(section)
            meta.warnings.append(f"{section} unavailable: {exc}")

        # Profile and previous snapshot are independent: fetch them concurrently.
        canonical = username
        if _rebuild:
            user, profile_exc = await self._load_profile(username)
            previous: PlatformData | None = None
        else:
            # return_exceptions so neither sibling is orphaned if the other raises:
            # the profile may raise UserNotFoundError while the snapshot load is still
            # in flight (and vice versa for a storage error).
            profile_result, previous_result = await asyncio.gather(
                self._load_profile(username),
                self._previous_snapshot(),
                return_exceptions=True,
            )
            if isinstance(profile_result, BaseException):
                raise profile_result
            if isinstance(previous_result, BaseException):
                raise previous_result
            user, profile_exc = profile_result
            previous = previous_result
        if profile_exc is not None:
            note_failure("profile", profile_exc)
        elif user is not None:
            canonical = user.username

        plan = self._plan(previous, canonical)
        if plan.warning:
            meta.warnings.append(plan.warning)

        if profile_exc is not None and plan.merge_previous:
            # Merging without a fresh profile would advance the stored marker past
            # stale rating/rank fields; fail and leave the stored JSON untouched.
            raise profile_exc

        known = (
            self._known_keys(previous)
            if not plan.full and previous is not None
            else None
        )

        submissions: list[DmojSubmission] | None = None
        fetched: SubmissionsFetch | None = None
        try:
            fetched = await self.fetch_submissions(
                canonical, known, fail_fast=plan.merge_previous
            )
        except DmojError as exc:
            if plan.merge_previous:
                # Incremental runs must never leave a half-updated snapshot.
                raise
            note_failure("submissions", exc)
        else:
            meta.warnings.extend(fetched.warnings)
            submissions = fetched.submissions
            if fetched.complete:
                meta.solved_problems_status = CollectionStatus.COMPLETE
            elif fetched.submissions:
                meta.solved_problems_status = CollectionStatus.PARTIAL

        if plan.merge_previous and fetched is not None and not fetched.complete:
            raise RequestError(
                "The incremental DMOJ fetch did not reach the stored marker; "
                "the stored DMOJ data was not modified."
            )

        rows = submissions or []

        # Problem metadata (title/types/points). The stored snapshot already knows every
        # code it has solved, so it seeds the map and only genuinely new codes are
        # fetched. Skip seeding after a failed "problems" section so the healing run
        # refetches.
        seed_previous = previous is not None and (
            "problems" not in previous.metadata.failed_sections
        )
        info: dict[str, dict] = {
            p.problem_id: {"name": p.title, "types": p.topics}
            for p in (previous.solved_problems if seed_previous and previous else [])
            if p.problem_id
        }
        codes = list(
            dict.fromkeys(
                code
                for code in [
                    *(user.solved_problems if user else []),
                    *(s.problem for s in rows),
                ]
                if code not in info
            )
        )
        if codes:
            try:
                info.update(await self.fetch_problems(codes))
            except DmojError as exc:
                if plan.merge_previous:
                    raise
                note_failure("problems", exc)

        solved = (
            normalizer.normalize_solved_problems(user, rows, info)
            if user is not None
            else []
        )
        normalized_submissions = normalizer.normalize_submissions(rows, info)
        statistics = (
            normalizer.normalize_statistics(
                user, rows, solved, fetched.total_objects if fetched else None
            )
            if user is not None
            else PlatformStatistics()
        )

        for warning in getattr(self._client, "warnings", []):
            if warning not in meta.warnings:
                meta.warnings.append(warning)

        fresh = PlatformData(
            platform=self.platform,
            username=canonical,
            profile_url=normalizer.build_profile_url(canonical),
            fetched_at=datetime.now(timezone.utc),
            statistics=statistics,
            solved_problems=solved,
            recent_submissions=normalized_submissions,
            activity=normalizer.activity_from_submissions(normalized_submissions),
            metadata=meta,
        )

        if plan.merge_previous and plan.previous is not None:
            since_str = plan.previous.fetched_at.date().isoformat()
            merged = normalizer.merge_platform_data(plan.previous, fresh, since=since_str)
            accepted = merged.statistics.accepted_submissions
            total = merged.statistics.total_submissions
            if accepted is not None and total is not None and accepted > total:
                # The union contains submissions DMOJ no longer reports; rebuild the
                # snapshot from a clean full crawl rather than keep inconsistent stats.
                logging.getLogger(__name__).warning(
                    "DMOJ merge has %s accepted submissions but DMOJ reports %s total; "
                    "rebuilding from a full crawl.",
                    accepted,
                    total,
                )
                rebuilt = await self.fetch_all(canonical, _rebuild=True)
                if not rebuilt.metadata.is_complete:
                    # Keep the fail-fast guarantee of incremental runs: an incomplete
                    # rebuild must not replace the stored snapshot.
                    raise RequestError(
                        "DMOJ rebuild after the inconsistent merge was incomplete; "
                        "the stored DMOJ data was not modified."
                    )
                rebuilt.metadata.warnings.append(
                    "rebuilt from a full crawl: merged accepted submissions exceeded "
                    "DMOJ's reported total"
                )
                return rebuilt
        else:
            merged = fresh

        if (
            merged.metadata.failed_sections
            and merged.metadata.solved_problems_status != CollectionStatus.UNAVAILABLE
        ):
            merged.metadata.solved_problems_status = CollectionStatus.PARTIAL

        return merged