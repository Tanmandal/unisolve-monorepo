"""HackerRank adapter: coordinates client, queries, models and normalizer.

Request flow:

    login (once)                                              session cookie
      -> profile + badges                                     in parallel (public)
      -> submissions page 0, then the rest in parallel batches
      -> challenge details for unique accepted slugs          in parallel (public)

All pages are walked newest-first; the snapshot keeps the full submission history
(failed attempts included), the full solved-problem list, and a UTC activity calendar
built from the submission timestamps.

Incremental crawling: the snapshot stores an `incremental_key` (the newest
submission's id + inserttime) right below `fetched_at`. With a stored key, the walk
reads every submission from the newest down through the key's UTC day (date x),
stops at the first row older than that day, and unions the re-fetched window into
the snapshot by submission id (fresh rows win on the same id). If the walk reaches
that older row without seeing the key, the stored key row is gone: the new rows are
kept and the walk continues down from there in the same pass, producing a full
fresh rebuild. A snapshot without a key does a full crawl rebuild.
first_submitted_at is fixed forever; only last_submitted_at moves.
The first run, a changed account, or a broken snapshot fetches every page.

Failure semantics: on an incremental run ANY failure while fetching profile or
submissions RAISES — RefreshService then records the failure and the stored JSON is
left untouched, so the next run retries the same window. On a full run, failures are
recorded in metadata.failed_sections and the status becomes PARTIAL.
"""

import asyncio
import logging
import math
from dataclasses import dataclass, field
from datetime import date, datetime, time, timezone
from typing import Any

from pydantic import ValidationError

from app.config import Settings, get_settings
from app.models.common import (
    ActivityCalendar,
    AuthStatus,
    CollectionStatus,
    Difficulty,
    FetchMetadata,
    PlatformData,
    PlatformStatistics,
)
from app.scrapers.hackerrank import normalizer
from app.scrapers.hackerrank.client import HackerRankClient
from app.scrapers.hackerrank.exceptions import (
    AuthenticationError,
    ConfigurationError,
    HackerRankError,
    RequestError,
    ResponseParsingError,
)
from app.scrapers.hackerrank.models import (
    HRBadgeCategory,
    HRBadgesResponse,
    HRChallenge,
    HRProfile,
    HRSubmission,
    HRSubmissionsResponse,
)
from app.storage.exceptions import SnapshotCorruptedError

_UNSET: Any = object()  # sentinel: load the previous snapshot from storage


@dataclass
class CrawlPlan:
    """How the submission walk relates to the stored snapshot."""

    full: bool  # walk every page (first run / account change / heal)
    merge_previous: bool  # merge the walk into the stored snapshot
    previous: PlatformData | None
    marker: tuple[int, int] | None  # stored (id, inserttime) incremental key
    since: date | None  # UTC day x to re-fetch when resuming from `marker`
    warning: str | None = None


@dataclass
class SubmissionsFetch:
    """Result of paginating the submission history."""

    submissions: list[HRSubmission]
    complete: bool  # False => `submissions` is only the newest part of the history
    warnings: list[str] = field(default_factory=list)


def _insert_time(submission: HRSubmission) -> int:
    return (
        submission.inserttime
        if submission.inserttime is not None
        else submission.created_at
    )


class HackerRankScraper:
    platform = "hackerrank"
    storage_key = "hackerrank"  # Gist file key

    def __init__(
        self,
        client: HackerRankClient | None = None,
        settings: Settings | None = None,
        *,
        store: Any | None = None,
        page_size: int = 100,
        page_batch_size: int = 5,
        recent_limit: int | None = None,  # None => keep the full history
    ) -> None:
        self._settings = settings or (client.settings if client else None) or get_settings()
        self._owns_client = client is None
        self._client = client or HackerRankClient(self._settings)
        self._store = store
        self._owns_store = store is None
        self._page_size = max(1, page_size)
        self._page_batch_size = max(1, page_batch_size)
        self._recent_limit = recent_limit

    async def __aenter__(self) -> "HackerRankScraper":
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
                "Stored HackerRank snapshot is unreadable (%s); doing a full crawl.", exc
            )
            return None

    # ---- planning ----------------------------------------------------------------
    @staticmethod
    def _incremental_key(previous: PlatformData) -> tuple[int, int] | None:
        """The stored (id, inserttime) resume key, or None if absent/invalid."""
        key = previous.incremental_key
        if not isinstance(key, dict):
            return None
        try:
            return int(key["id"]), int(key["inserttime"])
        except (KeyError, TypeError, ValueError):
            return None

    @staticmethod
    def _plan(previous: PlatformData | None, handle: str) -> CrawlPlan:
        """Walk the whole history, or resume from the stored incremental key's day.

        Only a COMPLETE, non-failed stored snapshot with a valid incremental key is
        safe to resume from; anything else gets a full walk (heal + merge for a
        broken snapshot, fresh rebuild when the key is missing).
        """
        if previous is None:
            return CrawlPlan(True, False, None, None, None)

        if (previous.username or "").casefold() != handle.casefold():
            return CrawlPlan(
                True,
                False,
                previous,
                None,
                None,
                f"stored snapshot belongs to {previous.username!r}, not {handle!r}: "
                "fetching every page and ignoring the stored data",
            )

        meta = previous.metadata
        broken = meta.solved_problems_status != CollectionStatus.COMPLETE or any(
            s in ("profile", "submissions") or s.startswith("submissions:")
            for s in meta.failed_sections
        )
        if broken:
            return CrawlPlan(
                True,
                True,
                previous,
                None,
                None,
                "previous snapshot was incomplete (failed sections or partial history): "
                "fetching every page to heal it",
            )

        marker = HackerRankScraper._incremental_key(previous)
        if marker is None:
            return CrawlPlan(
                True,
                False,
                previous,
                None,
                None,
                "stored snapshot has no incremental key: doing a full crawl rebuild",
            )
        since = datetime.fromtimestamp(marker[1], tz=timezone.utc).date()
        return CrawlPlan(
            False,
            True,
            previous,
            marker,
            since,
            f"incremental fetch: resuming from {since.isoformat()} (stored key {marker[0]})",
        )

    # ---- helpers -----------------------------------------------------------------
    @staticmethod
    def _validate(model: type, raw: object, what: str) -> Any:
        if not isinstance(raw, dict):
            raise ResponseParsingError(f"HackerRank response for {what} was not a JSON object.")
        try:
            return model.model_validate(raw)
        except ValidationError as exc:
            raise ResponseParsingError(
                f"Unexpected HackerRank response shape for {what}."
            ) from exc

    # ---- fetchers ----------------------------------------------------------------
    async def fetch_profile(self, handle: str) -> HRProfile:
        raw = await self._client.get_profile(handle)
        model = raw.get("model") if isinstance(raw, dict) else None
        if not isinstance(model, dict):
            raise ResponseParsingError("HackerRank profile response had no model.")
        return self._validate(HRProfile, model, "profile")

    async def fetch_badges(self, handle: str) -> list[HRBadgeCategory]:
        raw = await self._client.get_badges(handle)
        response = self._validate(HRBadgesResponse, raw, "badges")
        return response.models

    async def fetch_challenge(self, slug: str) -> HRChallenge:
        raw = await self._client.get_challenge(slug)
        model = raw.get("model") if isinstance(raw, dict) else None
        if not isinstance(model, dict):
            raise ResponseParsingError(f"HackerRank challenge {slug!r} had no model.")
        return self._validate(HRChallenge, model, f"challenge {slug}")

    async def fetch_challenges(self, slugs: list[str]) -> tuple[dict[str, HRChallenge], list[str]]:
        """Fetch challenge details in parallel; failures become warnings, not fatal."""
        unique = list(dict.fromkeys(slugs))
        if not unique:
            return {}, []
        results = await asyncio.gather(
            *(self.fetch_challenge(slug) for slug in unique), return_exceptions=True
        )
        challenges: dict[str, HRChallenge] = {}
        warnings: list[str] = []
        for slug, result in zip(unique, results, strict=True):
            if isinstance(result, BaseException):
                if isinstance(result, asyncio.CancelledError):
                    raise result
                if not isinstance(result, HackerRankError):
                    raise result
                warnings.append(f"challenge details unavailable for {slug}: {result}")
            else:
                challenges[slug] = result
        return challenges, warnings

    async def fetch_submissions(
        self,
        handle: str,
        *,
        since_date: date | None = None,
        marker: tuple[int, int] | None = None,
        fail_fast: bool = False,
    ) -> SubmissionsFetch:
        """Paginate the submission history (newest first, 0-based offsets).

        Page 0 is always fetched first (it carries the history `total`). Every later
        page is fetched in parallel batches of `page_batch_size`; results are absorbed
        strictly in page order. `since_date`: when set, the walk stops at the first
        row older than that UTC day, re-fetching the whole day and everything newer.
        `marker`: the stored (id, inserttime) key. If the walk reaches a row older
        than `since_date` without having seen it, that key row is gone: keep the new
        rows fetched so far and continue walking every older row in place, so the
        result is a complete rebuilt history in one pass.
        `fail_fast`: raise on a later-page failure instead of returning a partial
        history (used on incremental runs).
        """
        cutoff: int | None = None
        if since_date is not None:
            cutoff = int(
                datetime.combine(since_date, time.min, tzinfo=timezone.utc).timestamp()
            )
        collected: list[HRSubmission] = []
        seen: set[int] = set()
        warnings: list[str] = []
        cut = False
        marker_found = False

        def absorb(items: list[HRSubmission]) -> bool:
            """Append rows newest-first; return True when the window is past."""
            nonlocal cutoff, marker_found
            for item in items:
                if cutoff is not None and _insert_time(item) < cutoff:
                    if marker is None or marker_found:
                        return True
                    cutoff = None  # marker row is gone: rebuild the rest in place
                if item.id in seen:
                    continue
                seen.add(item.id)
                collected.append(item)
                if marker is not None and (
                    item.id == marker[0] and _insert_time(item) == marker[1]
                ):
                    marker_found = True
            return False

        limit = self._page_size
        first_raw = await self._client.get_submissions_page(0, limit)
        first = self._validate(HRSubmissionsResponse, first_raw, "submissions")
        if not first.models:
            return SubmissionsFetch(collected, True, [])
        if absorb(first.models):
            return SubmissionsFetch(collected, True, [])

        expected_pages = math.ceil(first.total / limit) if first.total > 0 else None
        if expected_pages is not None and expected_pages <= 1:
            return SubmissionsFetch(collected, True, [])
        if expected_pages is None and len(first.models) < limit:
            return SubmissionsFetch(collected, True, [])

        pages_done = 1
        next_page = 1
        stopped = False
        ended = False

        while True:
            batch = list(range(next_page, next_page + self._page_batch_size))
            if expected_pages is not None:
                batch = [p for p in batch if p < expected_pages]
                if not batch:
                    break

            results = await asyncio.gather(
                *(self._client.get_submissions_page(p * limit, limit) for p in batch),
                return_exceptions=True,
            )

            for page, result in zip(batch, results, strict=True):
                if isinstance(result, BaseException):
                    if isinstance(result, asyncio.CancelledError):
                        raise result
                    if fail_fast:
                        if isinstance(result, HackerRankError):
                            raise result
                        raise RequestError(
                            f"Fetching submissions page {page} failed: {result}"
                        ) from result
                    if not isinstance(result, HackerRankError):
                        raise result
                    warnings.append(f"Fetching submissions page {page} failed: {result}")
                    cut = True
                    break
                try:
                    parsed = self._validate(
                        HRSubmissionsResponse, result, f"submissions page {page}"
                    )
                except ResponseParsingError as exc:
                    if fail_fast:
                        raise
                    warnings.append(f"Parsing submissions page {page} failed: {exc}")
                    cut = True
                    break

                pages_done += 1
                if not parsed.models:
                    ended = True
                    break
                if absorb(parsed.models):
                    stopped = True
                    break
                if expected_pages is None and len(parsed.models) < limit:
                    ended = True
                    break

            if cut or stopped or ended:
                break
            next_page += len(batch)

        complete = not cut and (
            stopped
            or ended
            or (expected_pages is not None and pages_done >= expected_pages)
        )
        if not complete:
            warnings.append(
                f"Submission history is INCOMPLETE ({len(collected)} newest submissions, "
                f"{pages_done} pages)."
            )
        return SubmissionsFetch(collected, complete, list(dict.fromkeys(warnings)))

    # ---- orchestration -----------------------------------------------------------
    async def fetch_all(
        self,
        username: str | None = None,
        *,
        previous: Any = _UNSET,
    ) -> PlatformData:
        """`previous`: inject a stored snapshot directly (tests); the _UNSET sentinel
        loads it from the storage layer (Gist JSON)."""
        username = username or self._settings.hackerrank_username
        if not username:
            raise ConfigurationError(
                "No HackerRank username given and HACKERRANK_USERNAME is not set."
            )

        meta = FetchMetadata()
        statistics = PlatformStatistics()

        def empty_result() -> PlatformData:
            return PlatformData(
                platform=self.platform,
                username=username,
                fetched_at=datetime.now(timezone.utc),
                statistics=statistics,
                metadata=meta,
            )

        if not self._settings.has_hackerrank_credentials:
            meta.auth_status = AuthStatus.NOT_CONFIGURED
            meta.warnings.append(
                "No HackerRank credentials configured: solved_problems is empty, not complete."
            )
            return empty_result()

        if previous is _UNSET:
            previous = await self._previous_snapshot()

        try:
            await self._client.login(username)
        except AuthenticationError as exc:
            if previous is not None:
                raise
            meta.auth_status = AuthStatus.FAILED
            meta.warnings.append(f"login failed: {exc}")
            return empty_result()
        except HackerRankError as exc:
            if previous is not None:
                raise
            meta.auth_status = AuthStatus.FAILED
            meta.failed_sections.append("login")
            meta.warnings.append(f"login unavailable: {exc}")
            return empty_result()
        meta.auth_status = AuthStatus.AUTHENTICATED

        # Public profile + badges: fetched in parallel, like the profile page does.
        profile_result, badges_result = await asyncio.gather(
            self.fetch_profile(username), self.fetch_badges(username), return_exceptions=True
        )
        profile: HRProfile | None = None
        badges: list[HRBadgeCategory] | None = None
        profile_exc: BaseException | None = None
        badges_exc: BaseException | None = None
        for name, result in (("profile", profile_result), ("badges", badges_result)):
            if isinstance(result, BaseException):
                if isinstance(result, asyncio.CancelledError):
                    raise result
                if not isinstance(result, HackerRankError):
                    raise result
                if name == "profile":
                    profile_exc = result
                else:
                    badges_exc = result
            elif name == "profile":
                profile = result  # type: ignore[assignment]
            else:
                badges = result  # type: ignore[assignment]

        canonical = profile.username if profile else username
        plan = self._plan(previous, canonical)
        if plan.warning:
            meta.warnings.append(plan.warning)

        if profile_exc is not None:
            if plan.merge_previous:
                raise RequestError(
                    f"HackerRank profile unavailable ({profile_exc}); "
                    "the stored HackerRank data was not modified."
                ) from profile_exc
            meta.failed_sections.append("profile")
            meta.warnings.append(f"profile unavailable: {profile_exc}")
        if badges_exc is not None:
            meta.warnings.append(f"badges unavailable: {badges_exc}")

        fetched: SubmissionsFetch | None = None
        try:
            fetched = await self.fetch_submissions(
                canonical,
                since_date=plan.since,
                marker=plan.marker,
                fail_fast=plan.merge_previous,
            )
        except HackerRankError as exc:
            if plan.merge_previous:
                raise RequestError(
                    f"Fetching HackerRank submissions failed ({exc}); "
                    "the stored HackerRank data was not modified."
                ) from exc
            meta.failed_sections.append("submissions")
            meta.warnings.append(f"submissions unavailable: {exc}")

        if plan.merge_previous and fetched is not None and not fetched.complete:
            raise RequestError(
                "The incremental HackerRank fetch did not complete the stored day; "
                "the stored HackerRank data was not modified."
            )

        # The stored key must appear in the fetched history. If the site deleted or
        # changed that row, fetch_submissions already kept the new rows and rebuilt
        # the older history below them; use that full crawl and drop the stored data.
        if (
            plan.marker is not None
            and plan.merge_previous
            and fetched is not None
            and not any(
                s.id == plan.marker[0] and _insert_time(s) == plan.marker[1]
                for s in fetched.submissions
            )
        ):
            meta.warnings.append(
                f"incremental key {plan.marker[0]}/{plan.marker[1]} was not found while "
                "walking down: kept the already fetched new rows and rebuilt the rest"
            )
            if plan.warning in meta.warnings:
                meta.warnings.remove(plan.warning)
            plan = CrawlPlan(True, False, plan.previous, None, None)

        if fetched is not None:
            meta.warnings.extend(fetched.warnings)
            if not fetched.complete and "submissions" not in meta.failed_sections:
                meta.failed_sections.append("submissions")

        submissions = fetched.submissions if fetched is not None else None

        challenges: dict[str, HRChallenge] = {}
        if submissions is not None:
            slugs = normalizer.accepted_slugs(submissions)
            known = (
                {p.problem_id: p for p in plan.previous.solved_problems if p.problem_id}
                if plan.merge_previous and plan.previous is not None
                else {}
            )
            to_fetch = [
                slug
                for slug in slugs
                if slug not in known
                or (known[slug].difficulty == Difficulty.UNKNOWN and not known[slug].topics)
            ]
            if to_fetch:
                challenges, challenge_warnings = await self.fetch_challenges(to_fetch)
                meta.warnings.extend(challenge_warnings)

        fresh = self._normalize(
            canonical, submissions, challenges, badges, fetched, meta
        )

        if plan.merge_previous and plan.previous is not None:
            if badges is None:
                fresh.metadata.solved_problems_expected = (
                    plan.previous.metadata.solved_problems_expected
                )
            since_str = (plan.since or plan.previous.fetched_at.date()).isoformat()
            return normalizer.merge_platform_data(
                plan.previous,
                fresh,
                since=since_str,
            )
        return fresh

    def _normalize(
        self,
        handle: str,
        submissions: list[HRSubmission] | None,
        challenges: dict[str, HRChallenge],
        badges: list[HRBadgeCategory] | None,
        fetched: SubmissionsFetch | None,
        meta: FetchMetadata,
    ) -> PlatformData:
        """Build the fresh PlatformData (before any incremental merge)."""
        solved = (
            normalizer.normalize_solved_problems(submissions, challenges)
            if submissions is not None
            else []
        )
        recent = (
            normalizer.normalize_submissions(submissions, self._recent_limit)
            if submissions is not None
            else []
        )
        meta.solved_problems_expected = normalizer.expected_solved_from_badges(badges)

        complete = bool(fetched and fetched.complete)
        statistics = normalizer.normalize_statistics(
            submissions, complete, solved
        )
        activity: ActivityCalendar | None = (
            normalizer.normalize_calendar(submissions) if submissions is not None else None
        )

        if fetched is not None:
            if complete:
                meta.solved_problems_status = CollectionStatus.COMPLETE
            elif solved:
                meta.solved_problems_status = CollectionStatus.PARTIAL

        key = None
        if submissions:
            newest = max(submissions, key=lambda s: (_insert_time(s), s.id))
            key = {"id": newest.id, "inserttime": _insert_time(newest)}

        return PlatformData(
            platform=self.platform,
            username=handle,
            profile_url=normalizer.build_profile_url(handle),
            fetched_at=datetime.now(timezone.utc),
            incremental_key=key,
            statistics=statistics,
            solved_problems=solved,
            recent_submissions=recent,
            activity=activity,
            metadata=meta,
        )
