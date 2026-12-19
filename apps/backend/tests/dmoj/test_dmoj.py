"""DMOJ adapter tests: paging (oldest-first), incremental walk, merge semantics.

Run from apps/backend:   pytest tests/dmoj
"""

from datetime import datetime, timezone

import httpx
import pytest

from app.config import Settings
from app.models.common import (
    AuthStatus,
    CollectionStatus,
    Difficulty,
    PlatformData,
    SolvedProblem,
    Submission,
)
from app.scrapers.dmoj import normalizer, queries
from app.scrapers.dmoj.client import DmojClient
from app.scrapers.dmoj.exceptions import (
    RateLimitedError,
    RequestError,
    ResponseParsingError,
    UserNotFoundError,
)
from app.scrapers.dmoj.scraper import DmojScraper

UTC = timezone.utc
HANDLE = "tester"


# ---- fixtures ------------------------------------------------------------------
VALID_TOKEN = "a" * 48  # DMOJ token format: 48 chars of [A-Za-z0-9_-]


def settings_for_dmoj(token: str | None = None) -> Settings:
    return Settings(_env_file=None, dmoj_username=HANDLE, dmoj_token=token)


def dmoj_sub(
    sub_id: int, date: str, *, problem: str = "aplusb", result: str = "AC", lang: str = "PY3"
) -> dict:
    return {
        "id": sub_id,
        "problem": problem,
        "user": HANDLE,
        "date": date,
        "language": lang,
        "result": result,
        "points": 3.0 if result == "AC" else 0.0,
    }


class FakeDmojClient:
    """Replays /user, /submissions and /problems from canned data."""

    def __init__(
        self,
        rows: list[dict],  # OLDEST first, as DMOJ returns them
        *,
        page_size: int = 3,
        solved: list[str] | None = None,
        fail_user: bool = False,
        missing_user: bool = False,
        fail_page: int | None = None,
        fail_page_once: int | None = None,
        fail_page_after: tuple[int, int] | None = None,  # (page, successful calls first)
        corrupt_page: int | None = None,
        omit_total_pages: bool = False,
        problems: dict[str, dict] | None = None,
    ) -> None:
        self.rows = rows
        self.page_size = page_size
        self.solved = solved if solved is not None else []
        self.fail_user = fail_user
        self.missing_user = missing_user
        self.fail_page = fail_page
        self.fail_page_once = fail_page_once
        self.fail_page_after = fail_page_after
        self.corrupt_page = corrupt_page
        self.omit_total_pages = omit_total_pages
        self.problems = problems or {}
        self.calls: list[tuple[str, dict]] = []
        self.page_calls: dict[int, int] = {}
        self.settings = settings_for_dmoj()

    async def get(self, path: str, params: dict | None = None):
        params = params or {}
        self.calls.append((path, params))
        if path.startswith("user/"):
            if self.missing_user:
                # The client raises RequestError(404); queries.fetch_user maps it.
                raise RequestError("page/object not found", status_code=404)
            if self.fail_user:
                raise RequestError("boom")
            return {
                "object": {
                    "id": 1,
                    "username": HANDLE,
                    "points": 10.0,
                    "problem_count": len(self.solved),
                    "solved_problems": self.solved,
                    "rating": 1500,
                    "contests": [
                        {
                            "key": "c1",
                            "score": 100,
                            "rating": 1500,
                            "raw_rating": 1500,
                            "performance": 1500,
                        }
                    ],
                }
            }
        if path == "submissions":
            page = int(params["page"])
            count = self.page_calls.get(page, 0) + 1
            self.page_calls[page] = count
            if self.fail_page == page:
                raise RequestError("boom")
            if self.fail_page_once == page and count == 1:
                raise RequestError("boom")
            if (
                self.fail_page_after is not None
                and page == self.fail_page_after[0]
                and count > self.fail_page_after[1]
            ):
                raise RequestError("boom")
            total = len(self.rows)
            total_pages = max(1, (total + self.page_size - 1) // self.page_size)
            if page > total_pages:
                raise RequestError("page/object not found", status_code=404)
            start = (page - 1) * self.page_size
            objects = self.rows[start : start + self.page_size]
            if self.corrupt_page == page:
                objects = [{"id": "not-an-int"}]
            header = {
                "current_object_count": len(objects),
                "objects_per_page": self.page_size,
                "page_index": page,
                "total_objects": total,
                "has_more": page < total_pages,
                "objects": objects,
            }
            if not self.omit_total_pages:
                header["total_pages"] = total_pages
            return header
        if path == "problems":
            codes = params["code"]
            if isinstance(codes, str):
                codes = [codes]
            objects = [self.problems[c] for c in codes if c in self.problems]
            return {
                "current_object_count": len(objects),
                "objects_per_page": 1000,
                "page_index": 1,
                "total_objects": len(objects),
                "total_pages": 1,
                "has_more": False,
                "objects": objects,
            }
        raise AssertionError(f"unexpected path {path}")

    async def close(self) -> None:
        pass


class FakeStore:
    def __init__(self, previous: PlatformData | None = None) -> None:
        self.previous = previous
        self.loaded: list[str] = []

    async def load(self, platform: str) -> PlatformData | None:
        self.loaded.append(platform)
        return self.previous

    async def close(self) -> None:
        pass


def stored_snapshot(
    *,
    submissions: list[Submission],
    solved: list[SolvedProblem] | None = None,
    status: CollectionStatus = CollectionStatus.COMPLETE,
    failed_sections: list[str] | None = None,
) -> PlatformData:
    return PlatformData(
        platform="dmoj",
        username=HANDLE,
        fetched_at=datetime(2026, 12, 1, tzinfo=UTC),
        solved_problems=solved or [],
        recent_submissions=submissions,
        metadata={
            "auth_status": "not_required",
            "solved_problems_status": status,
            "failed_sections": failed_sections or [],
        },
    )


def stored_from_rows(rows: list[dict], *, upto: int | None = None) -> PlatformData:
    """A stored snapshot holding `rows` (all, or the first `upto`) as its history."""
    kept = rows if upto is None else rows[:upto]
    return stored_snapshot(
        submissions=[
            Submission(
                submission_id=str(r["id"]),
                problem_id=r["problem"],
                problem_title=r["problem"],
                submitted_at=normalizer.parse_iso(r["date"]),
                status=normalizer.normalize_result(r["result"]),
            )
            for r in reversed(kept)  # newest first
        ]
    )


def scraper_for(client: FakeDmojClient, store: FakeStore | None = None, **kw) -> DmojScraper:
    kw.setdefault("retry_delay", 0.0)
    return DmojScraper(client=client, settings=settings_for_dmoj(), store=store, **kw)


def ten_rows() -> list[dict]:
    """10 submissions, oldest first, one per day in January 2026."""
    return [
        dmoj_sub(
            100 + i,
            f"2026-01-{i + 1:02d}T10:00:00+00:00",
            problem="aplusb" if i % 2 else "binary",
        )
        for i in range(10)
    ]


# ---- paging --------------------------------------------------------------------
async def test_first_run_walks_every_page_oldest_first_data_newest_first():
    client = FakeDmojClient(ten_rows(), page_size=3, solved=["aplusb", "binary"])
    store = FakeStore()
    async with scraper_for(client, store) as scraper:
        data = await scraper.fetch_all()

    assert data.metadata.solved_problems_status == CollectionStatus.COMPLETE
    assert data.metadata.auth_status == AuthStatus.NOT_REQUIRED
    assert len(data.recent_submissions) == 10
    times = [s.submitted_at for s in data.recent_submissions]
    assert times == sorted(times, reverse=True)
    assert {s.submission_id for s in data.recent_submissions} == {str(100 + i) for i in range(10)}
    assert data.statistics.total_solved == 2
    assert data.statistics.total_submissions == 10
    assert data.statistics.accepted_submissions == 10
    assert data.statistics.contest.rating == 1500
    assert data.statistics.contest.max_rating == 1500
    # Every page (4) was requested.
    pages = [p for path, p in client.calls if path == "submissions"]
    assert sorted(p["page"] for p in pages) == [1, 2, 3, 4]


async def test_missing_total_pages_falls_back_to_forward_discovery():
    client = FakeDmojClient(
        ten_rows(), page_size=3, solved=["aplusb", "binary"], omit_total_pages=True
    )
    async with scraper_for(client, FakeStore()) as scraper:
        data = await scraper.fetch_all()

    assert data.metadata.solved_problems_status == CollectionStatus.COMPLETE
    assert len(data.recent_submissions) == 10
    pages = [p["page"] for path, p in client.calls if path == "submissions"]
    assert sorted(pages) == [1, 2, 3, 4]


async def test_incremental_run_fetches_only_the_newest_pages():
    rows = ten_rows()
    client = FakeDmojClient(rows, page_size=3, solved=["aplusb", "binary"])
    async with scraper_for(client, FakeStore(stored_from_rows(rows, upto=9))) as scraper:
        data = await scraper.fetch_all()

    assert data.metadata.solved_problems_status == CollectionStatus.COMPLETE
    assert len(data.recent_submissions) == 10
    pages = [p["page"] for path, p in client.calls if path == "submissions"]
    # Page 1 (header), the newest page (holds the one new row), then the page that
    # overlaps the stored history. Pages 2 is never touched.
    assert pages == [1, 4, 3]
    assert any(w.startswith("incremental fetch: 1 new submissions") for w in data.metadata.warnings)


async def test_incremental_walk_stops_at_the_first_overlapping_page():
    rows = ten_rows()
    client = FakeDmojClient(rows, page_size=3, solved=["aplusb", "binary"])
    # Stored history ends at id 106 (oldest row of page 3): pages 4 then 3 are walked.
    async with scraper_for(client, FakeStore(stored_from_rows(rows, upto=7))) as scraper:
        data = await scraper.fetch_all()

    pages = [p["page"] for path, p in client.calls if path == "submissions"]
    assert pages == [1, 4, 3]
    assert len(data.recent_submissions) == 10
    assert data.metadata.is_complete


async def test_incremental_walk_with_no_overlap_walks_every_page_and_unions():
    # A stored submission whose (datetime, id) key never appears in the remote history
    # means no overlap: every page is walked and the merge is a plain union.
    rows = ten_rows()
    stored = stored_from_rows(rows, upto=9).model_copy(
        update={
            "recent_submissions": [
                Submission(
                    submission_id="999999",
                    problem_id="binary",
                    problem_title="Binary",
                    submitted_at=datetime(2010, 1, 1, tzinfo=UTC),
                    status="WA",  # not accepted, so the stats invariant stays intact
                )
            ]
        }
    )
    client = FakeDmojClient(rows, page_size=3, solved=["aplusb", "binary"])
    async with scraper_for(client, FakeStore(stored)) as scraper:
        data = await scraper.fetch_all()

    assert data.metadata.solved_problems_status == CollectionStatus.COMPLETE
    pages = [p["page"] for path, p in client.calls if path == "submissions"]
    assert sorted(pages) == [1, 2, 3, 4]
    # Union keeps the remote rows and the stored row that is no longer on the API.
    assert len(data.recent_submissions) == 11
    assert data.statistics.accepted_submissions == 10
    assert data.statistics.total_submissions == 10


async def test_merge_with_more_accepted_than_total_rebuilds_from_a_full_crawl():
    # A stored accepted submission that DMOJ no longer reports makes the union's
    # accepted count exceed DMOJ's total. The adapter must rebuild from a full crawl.
    rows = ten_rows()
    stored = stored_from_rows(rows, upto=9).model_copy(
        update={
            "recent_submissions": [
                Submission(
                    submission_id="999999",
                    problem_id="binary",
                    problem_title="Binary",
                    submitted_at=datetime(2010, 1, 1, tzinfo=UTC),
                    status="Accepted",
                )
            ]
        }
    )
    client = FakeDmojClient(rows, page_size=3, solved=["aplusb", "binary"])
    async with scraper_for(client, FakeStore(stored)) as scraper:
        data = await scraper.fetch_all()

    assert data.metadata.solved_problems_status == CollectionStatus.COMPLETE
    # The rebuild dropped the stale stored row instead of keeping the bad union.
    assert len(data.recent_submissions) == 10
    assert data.statistics.accepted_submissions == 10
    assert data.statistics.total_submissions == 10
    assert any("rebuilt from a full crawl" in w for w in data.metadata.warnings)
    pages = [p["page"] for path, p in client.calls if path == "submissions"]
    assert pages.count(1) >= 2  # incremental header + rebuild header


async def test_page_budget_cuts_the_walk_and_warns():
    client = FakeDmojClient(ten_rows(), page_size=3, solved=["aplusb", "binary"])
    async with scraper_for(client, FakeStore(), max_pages=2) as scraper:
        data = await scraper.fetch_all()

    assert data.metadata.solved_problems_status == CollectionStatus.PARTIAL
    assert len(data.recent_submissions) == 4  # page 4 (1 row) + page 1 (3 rows)
    assert any("page budget" in w for w in data.metadata.warnings)


async def test_page_budget_equal_to_total_pages_keeps_page_one():
    # Regression: page 1 is fetched for the header and must still be absorbed when the
    # budget exactly covers every page.
    client = FakeDmojClient(ten_rows(), page_size=3, solved=["aplusb", "binary"])
    async with scraper_for(client, FakeStore(), max_pages=4) as scraper:
        data = await scraper.fetch_all()

    assert data.metadata.solved_problems_status == CollectionStatus.COMPLETE
    assert len(data.recent_submissions) == 10


async def test_page_budget_one_with_single_page_keeps_its_rows():
    rows = ten_rows()[:2]
    client = FakeDmojClient(rows, page_size=3, solved=["aplusb", "binary"])
    async with scraper_for(client, FakeStore(), max_pages=1) as scraper:
        data = await scraper.fetch_all()

    assert data.metadata.solved_problems_status == CollectionStatus.COMPLETE
    assert len(data.recent_submissions) == 2


async def test_incremental_budget_cut_does_not_mark_complete():
    # Page 1 holds stored rows, but a budget cut before the newest pages are all
    # walked must not report the incremental window as complete.
    rows = ten_rows()
    client = FakeDmojClient(rows, page_size=3, solved=["aplusb", "binary"])
    stored = stored_from_rows(rows, upto=2)
    async with scraper_for(client, FakeStore(stored), max_pages=2) as scraper:
        with pytest.raises(RequestError):
            await scraper.fetch_all()


async def test_forward_discovery_budget_cut_is_not_complete():
    client = FakeDmojClient(
        ten_rows(), page_size=3, solved=["aplusb", "binary"], omit_total_pages=True
    )
    async with scraper_for(client, FakeStore(), max_pages=2) as scraper:
        data = await scraper.fetch_all()

    assert data.metadata.solved_problems_status == CollectionStatus.PARTIAL
    assert len(data.recent_submissions) == 6
    assert any("page budget" in w for w in data.metadata.warnings)


async def test_full_crawl_retries_a_transient_page_failure():
    client = FakeDmojClient(
        ten_rows(), page_size=3, solved=["aplusb", "binary"], fail_page_once=2
    )
    async with scraper_for(client, FakeStore()) as scraper:
        data = await scraper.fetch_all()

    assert data.metadata.solved_problems_status == CollectionStatus.COMPLETE
    assert len(data.recent_submissions) == 10
    assert client.page_calls[2] == 2


async def test_parallel_retry_does_not_requeue_rate_limited():
    calls = 0

    async def fetch(item):
        nonlocal calls
        calls += 1
        raise RateLimitedError("429", status_code=429)

    scraper = scraper_for(FakeDmojClient([]), FakeStore())
    results, errors = await scraper._fetch_with_retries([1, 2], fetch)

    assert calls == 2  # one attempt each: rate-limited errors are not requeued
    assert results == [None, None]
    assert all(isinstance(error, RateLimitedError) for error in errors)


async def test_parallel_retry_stops_after_a_terminal_rate_limit():
    calls = {"a": 0, "b": 0}

    async def fetch(item):
        calls[item] += 1
        if item == "a":
            raise RateLimitedError("429", status_code=429)
        raise RequestError("boom")

    scraper = scraper_for(FakeDmojClient([]), FakeStore())
    results, errors = await scraper._fetch_with_retries(["a", "b"], fetch)

    assert calls == {"a": 1, "b": 1}  # no retry rounds after the terminal 429
    assert results == [None, None]
    assert isinstance(errors[0], RateLimitedError)
    assert isinstance(errors[1], RequestError)


async def test_problem_pagination_prefers_total_pages_over_has_more():
    class PagedProblemsClient:
        def __init__(self) -> None:
            self.pages: list[int] = []

        async def get(self, path, params=None):
            page = int(params["page"])
            self.pages.append(page)
            return {
                "objects": [
                    {"code": f"p{page}", "name": f"Problem {page}", "types": []}
                ],
                "total_objects": 2,
                "total_pages": 2,
                "page_index": page,
                # has_more deliberately omitted: only total_pages is documented
            }

    client = PagedProblemsClient()
    result = await queries.fetch_problems(client, ["p1", "p2"])

    assert client.pages == [1, 2]
    assert set(result) == {"p1", "p2"}


async def test_incomplete_rebuild_raises_and_leaves_the_snapshot_alone():
    rows = ten_rows()
    base = stored_from_rows(rows, upto=9)
    stale = Submission(
        submission_id="999999",
        problem_id="binary",
        problem_title="Binary",
        submitted_at=datetime(2010, 1, 1, tzinfo=UTC),
        status="Accepted",
    )
    stored = base.model_copy(
        update={"recent_submissions": [stale, *base.recent_submissions]}
    )
    client = FakeDmojClient(
        rows, page_size=3, solved=["aplusb", "binary"], fail_page_after=(3, 1)
    )
    async with scraper_for(client, FakeStore(stored)) as scraper:
        with pytest.raises(RequestError, match="rebuild"):
            await scraper.fetch_all()


async def test_incremental_page_failure_raises_and_leaves_the_snapshot_alone():
    rows = ten_rows()
    client = FakeDmojClient(rows, page_size=3, solved=["aplusb", "binary"], fail_page=3)
    async with scraper_for(client, FakeStore(stored_from_rows(rows, upto=7))) as scraper:
        with pytest.raises(RequestError):
            await scraper.fetch_all()


async def test_first_run_page_failure_is_partial_not_raised():
    client = FakeDmojClient(ten_rows(), page_size=3, solved=["aplusb", "binary"], fail_page=3)
    async with scraper_for(client, FakeStore()) as scraper:
        data = await scraper.fetch_all()

    assert data.metadata.solved_problems_status == CollectionStatus.PARTIAL
    # Pages 4, 2 and 1 were retrieved (1 + 3 + 3 rows); page 3 failed.
    assert len(data.recent_submissions) == 7
    assert any("page 3 failed" in w for w in data.metadata.warnings)


async def test_malformed_page_is_partial_and_keeps_the_other_pages():
    client = FakeDmojClient(
        ten_rows(), page_size=3, solved=["aplusb", "binary"], corrupt_page=3
    )
    async with scraper_for(client, FakeStore()) as scraper:
        data = await scraper.fetch_all()

    assert data.metadata.solved_problems_status == CollectionStatus.PARTIAL
    assert len(data.recent_submissions) == 7
    assert any("Parsing submissions page 3 failed" in w for w in data.metadata.warnings)


# ---- failure semantics ---------------------------------------------------------
async def test_missing_user_raises():
    client = FakeDmojClient([], missing_user=True)
    async with scraper_for(client, FakeStore()) as scraper:
        with pytest.raises(UserNotFoundError):
            await scraper.fetch_all()


async def test_page_404_is_not_reported_as_a_missing_user():
    # Page 404s must stay RequestError, not become UserNotFoundError.
    client = FakeDmojClient([], missing_user=False)
    with pytest.raises(RequestError) as exc_info:
        await queries.fetch_submissions_page(client, HANDLE, 99)
    assert not isinstance(exc_info.value, UserNotFoundError)
    assert exc_info.value.status_code == 404


async def test_bad_pagination_metadata_is_a_parsing_error():
    class BadMetaClient:
        async def get(self, path, params=None):
            return {"objects": [], "total_pages": "not-a-number", "has_more": False}

    with pytest.raises(ResponseParsingError):
        await queries.fetch_submissions_page(BadMetaClient(), HANDLE, 1)


async def test_first_run_profile_failure_is_recorded_not_raised():
    client = FakeDmojClient(ten_rows(), page_size=3, fail_user=True)
    async with scraper_for(client, FakeStore()) as scraper:
        data = await scraper.fetch_all()

    assert "profile" in data.metadata.failed_sections
    assert data.metadata.solved_problems_status == CollectionStatus.PARTIAL
    assert len(data.recent_submissions) == 10


async def test_incremental_profile_failure_raises():
    rows = ten_rows()
    client = FakeDmojClient(rows, page_size=3, fail_user=True)
    async with scraper_for(client, FakeStore(stored_from_rows(rows, upto=9))) as scraper:
        with pytest.raises(RequestError):
            await scraper.fetch_all()


async def test_profile_and_submissions_failure_is_unavailable_not_partial():
    client = FakeDmojClient([], fail_user=True, fail_page=1)
    async with scraper_for(client, FakeStore()) as scraper:
        data = await scraper.fetch_all()

    assert set(data.metadata.failed_sections) == {"profile", "submissions"}
    assert data.metadata.solved_problems_status == CollectionStatus.UNAVAILABLE


async def test_changed_account_ignores_the_stored_snapshot():
    rows = ten_rows()
    stored = stored_from_rows(rows, upto=9).model_copy(update={"username": "someone-else"})
    client = FakeDmojClient(rows, page_size=3, solved=["aplusb", "binary"])
    async with scraper_for(client, FakeStore(stored)) as scraper:
        data = await scraper.fetch_all()

    assert any("belongs to" in w for w in data.metadata.warnings)
    assert len(data.recent_submissions) == 10


async def test_username_is_stripped():
    client = FakeDmojClient([], solved=[])
    settings = Settings(_env_file=None, dmoj_username=f"  {HANDLE}  ")
    async with DmojScraper(client=client, settings=settings, store=FakeStore()) as scraper:
        data = await scraper.fetch_all()

    assert data.username == HANDLE
    assert client.calls[0][0] == f"user/{HANDLE}"


async def test_healing_after_a_problems_failure_refetches_metadata():
    rows = ten_rows()
    fallback_solved = [
        SolvedProblem(problem_id="aplusb", title="aplusb"),
        SolvedProblem(problem_id="binary", title="binary"),
    ]
    stored = stored_snapshot(
        submissions=stored_from_rows(rows).recent_submissions,
        solved=fallback_solved,
        status=CollectionStatus.PARTIAL,
        failed_sections=["problems"],
    )
    client = FakeDmojClient(
        rows,
        page_size=3,
        solved=["aplusb", "binary"],
        problems={
            "aplusb": {"code": "aplusb", "name": "A Plus B", "types": ["Simple Math"]},
            "binary": {"code": "binary", "name": "Binary", "types": ["Implementation"]},
        },
    )
    async with scraper_for(client, FakeStore(stored)) as scraper:
        data = await scraper.fetch_all()

    assert data.metadata.is_complete
    assert any(path == "problems" for path, _ in client.calls)
    by_id = {p.problem_id: p for p in data.solved_problems}
    assert by_id["aplusb"].title == "A Plus B"
    assert by_id["aplusb"].topics == ["Simple Math"]
    assert by_id["binary"].title == "Binary"
    assert data.statistics.topic_stats == {"Simple Math": 1, "Implementation": 1}


async def test_pending_submission_is_refreshed_on_the_next_run():
    rows = ten_rows()
    stored = stored_from_rows(rows, upto=9)
    stored = stored.model_copy(
        update={
            "recent_submissions": [
                Submission(
                    submission_id="109",
                    problem_id="binary",
                    problem_title="binary",
                    submitted_at=datetime(2026, 1, 10, 10, tzinfo=UTC),
                    status="Unknown",
                ),
                *stored.recent_submissions,
            ]
        }
    )
    client = FakeDmojClient(rows, page_size=3, solved=["aplusb", "binary"])
    async with scraper_for(client, FakeStore(stored)) as scraper:
        data = await scraper.fetch_all()

    newest = data.recent_submissions[0]
    assert newest.submission_id == "109"
    assert newest.status == "Accepted"
    assert data.statistics.accepted_submissions == 10


# ---- difficulty (points buckets) ------------------------------------------------
@pytest.mark.parametrize(
    ("points", "expected"),
    [
        (None, Difficulty.UNKNOWN),  # no point value -> unclassified
        (0, Difficulty.EASY),
        (1, Difficulty.EASY),
        (3, Difficulty.EASY),
        (10, Difficulty.EASY),
        (12, Difficulty.MEDIUM),
        (20, Difficulty.MEDIUM),
        (25, Difficulty.HARD),
        (50, Difficulty.HARD),
        (100, Difficulty.HARD),  # beyond the documented ladder: still hard
    ],
)
def test_points_bucket_into_difficulty_tiers(points: float | None, expected: Difficulty):
    assert normalizer.normalize_difficulty(points) is expected


def test_non_numeric_points_stay_unclassified():
    assert normalizer.normalize_difficulty("3") is Difficulty.UNKNOWN


async def test_solved_problems_are_bucketed_by_points():
    problems = {
        "aplusb": {"code": "aplusb", "name": "A Plus B", "types": [], "points": 3.0},
        "mid": {"code": "mid", "name": "Mid", "types": [], "points": 15.0},
        "big": {"code": "big", "name": "Big", "types": [], "points": 25.0},
        "free": {"code": "free", "name": "Free", "types": []},  # no points field
    }
    rows = [dmoj_sub(1, "2026-01-01T10:00:00+00:00")]
    client = FakeDmojClient(
        rows, solved=["aplusb", "mid", "big", "free"], problems=problems
    )
    async with scraper_for(client, FakeStore()) as scraper:
        data = await scraper.fetch_all()

    by_id = {p.problem_id: p for p in data.solved_problems}
    assert by_id["aplusb"].difficulty is Difficulty.EASY
    assert by_id["mid"].difficulty is Difficulty.MEDIUM
    assert by_id["big"].difficulty is Difficulty.HARD
    assert by_id["free"].difficulty is Difficulty.UNKNOWN
    assert data.statistics.easy_solved == 1
    assert data.statistics.medium_solved == 1
    assert data.statistics.hard_solved == 1


async def test_incremental_merge_keeps_stored_difficulty_and_recounts_buckets():
    rows = ten_rows()
    stored = stored_from_rows(rows, upto=9)
    stored = stored.model_copy(
        update={
            "solved_problems": [
                SolvedProblem(problem_id="aplusb", title="A Plus B", difficulty=Difficulty.HARD)
            ]
        }
    )
    # No `problems` fixture: an incremental run only fetches metadata for new codes,
    # so the fresh "aplusb" row arrives without points and must not wipe the tier.
    client = FakeDmojClient(rows, page_size=3, solved=["aplusb"])
    async with scraper_for(client, FakeStore(stored)) as scraper:
        data = await scraper.fetch_all()

    solved = {p.problem_id: p for p in data.solved_problems}
    assert solved["aplusb"].difficulty is Difficulty.HARD
    assert data.statistics.hard_solved == 1
    assert data.statistics.easy_solved == 0
    assert data.statistics.medium_solved == 0


def test_merge_solved_problems_never_loses_a_known_difficulty():
    previous = [
        SolvedProblem(problem_id="aplusb", title="A Plus B", difficulty=Difficulty.MEDIUM)
    ]
    fresh = [
        SolvedProblem(problem_id="aplusb", title="A Plus B", difficulty=Difficulty.UNKNOWN)
    ]
    merged, _ = normalizer.merge_solved_problems(previous, fresh)
    assert merged[0].difficulty is Difficulty.MEDIUM


# ---- normalizer ------------------------------------------------------------------
def test_submissions_are_normalized_newest_first_with_accepted_status():
    rows = [
        dmoj_sub(1, "2026-01-01T10:00:00+00:00", result="WA"),
        dmoj_sub(2, "2026-01-02T10:00:00+00:00", result="AC"),
        dmoj_sub(3, "2026-01-03T10:00:00+00:00", result=None),
    ]
    info = {"aplusb": {"name": "A Plus B", "types": ["Simple Math"]}}
    subs = normalizer.normalize_submissions(
        [
            __import__(
                "app.scrapers.dmoj.models", fromlist=["DmojSubmission"]
            ).DmojSubmission.model_validate(r)
            for r in rows
        ],
        info,
    )

    assert [s.submission_id for s in subs] == ["3", "2", "1"]
    assert [s.status for s in subs] == ["Unknown", "Accepted", "WA"]
    assert subs[0].problem_title == "A Plus B"
    assert str(subs[0].problem_url) == "https://dmoj.ca/problem/aplusb"


def test_solved_problems_carry_first_and_last_accept_times():
    from app.scrapers.dmoj.models import DmojSubmission, DmojUser

    rows = [
        DmojSubmission.model_validate(dmoj_sub(1, "2026-01-01T10:00:00+00:00", result="WA")),
        DmojSubmission.model_validate(dmoj_sub(2, "2026-01-02T10:00:00+00:00", result="AC")),
        DmojSubmission.model_validate(dmoj_sub(3, "2026-01-05T10:00:00+00:00", result="AC")),
    ]
    user = DmojUser.model_validate({"username": HANDLE, "solved_problems": ["aplusb", "binary"]})
    solved = normalizer.normalize_solved_problems(user, rows, {})

    by_id = {p.problem_id: p for p in solved}
    assert set(by_id) == {"aplusb", "binary"}
    assert by_id["aplusb"].first_submitted_at == datetime(2026, 1, 2, 10, tzinfo=UTC)
    assert by_id["aplusb"].last_submitted_at == datetime(2026, 1, 5, 10, tzinfo=UTC)
    # binary is solved per the user object but has no Accepted row in this window.
    assert by_id["binary"].first_submitted_at is None


def test_merge_keeps_first_solve_fixed_and_moves_last_solve_forward():
    previous = [
        SolvedProblem(
            problem_id="aplusb",
            title="A Plus B",
            first_submitted_at=datetime(2026, 1, 2, tzinfo=UTC),
            last_submitted_at=datetime(2026, 1, 2, tzinfo=UTC),
        )
    ]
    fresh = [
        SolvedProblem(
            problem_id="aplusb",
            title="aplusb",  # metadata miss: the stored title must win
            first_submitted_at=datetime(2026, 1, 3, tzinfo=UTC),
            last_submitted_at=datetime(2026, 1, 9, tzinfo=UTC),
        )
    ]
    merged, _ = normalizer.merge_solved_problems(previous, fresh)

    assert merged[0].first_submitted_at == datetime(2026, 1, 2, tzinfo=UTC)
    assert merged[0].last_submitted_at == datetime(2026, 1, 9, tzinfo=UTC)
    assert merged[0].title == "A Plus B"


def test_merge_submissions_unions_by_datetime_and_id():
    at = datetime(2026, 1, 1, 10, tzinfo=UTC)
    later = datetime(2026, 1, 2, 10, tzinfo=UTC)
    previous = [
        Submission(
            submission_id="1",
            problem_id="aplusb",
            problem_title="A Plus B",
            submitted_at=at,
            status="Accepted",
        )
    ]
    fresh = [
        # Same key as the stored row: deduped.
        Submission(
            submission_id="1",
            problem_id="aplusb",
            problem_title="A Plus B",
            submitted_at=at,
            status="Accepted",
        ),
        # Same id at a different time: distinct key, kept.
        Submission(
            submission_id="1",
            problem_id="aplusb",
            problem_title="A Plus B",
            submitted_at=later,
            status="WA",
        ),
    ]
    merged, added = normalizer.merge_submissions(previous, fresh)

    assert added == 1
    assert [(s.submission_id, s.submitted_at) for s in merged] == [("1", later), ("1", at)]


# ---- client: token, rate cap, backoff ------------------------------------------
def ok_response() -> httpx.Response:
    return httpx.Response(
        200,
        json={
            "api_version": "2.0",
            "method": "get",
            "fetched": "2026-01-01T00:00:00+00:00",
            "data": {"ok": True},
        },
    )


async def test_client_sends_bearer_token_only_when_configured():
    seen: list[httpx.Headers] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request.headers)
        return ok_response()

    transport = httpx.MockTransport(handler)
    async with DmojClient(settings_for_dmoj(VALID_TOKEN), transport=transport) as client:
        await client.get("user/tester")
    async with DmojClient(settings_for_dmoj(), transport=transport) as client:
        await client.get("user/tester")

    assert seen[0]["authorization"] == f"Bearer {VALID_TOKEN}"
    assert "authorization" not in seen[1]


async def test_client_ignores_a_malformed_token_and_stays_public():
    seen: list[httpx.Headers] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request.headers)
        return ok_response()

    async with DmojClient(
        settings_for_dmoj("too-short"), transport=httpx.MockTransport(handler)
    ) as client:
        assert await client.get("user/tester") == {"ok": True}

    assert "authorization" not in seen[0]
    assert len(client.warnings) == 1
    assert "not a valid DMOJ API token" in client.warnings[0]


async def test_client_falls_back_to_unauthenticated_when_the_token_is_rejected():
    seen: list[str | None] = []

    def handler(request: httpx.Request) -> httpx.Response:
        auth = request.headers.get("authorization")
        seen.append(auth)
        if auth is not None:
            return httpx.Response(401, text="Invalid token")
        return ok_response()

    async with DmojClient(
        settings_for_dmoj(VALID_TOKEN), transport=httpx.MockTransport(handler)
    ) as client:
        assert await client.get("user/tester") == {"ok": True}
        assert await client.get("user/tester") == {"ok": True}

    # The rejected request is repeated without the header; later calls stay public.
    assert seen == [f"Bearer {VALID_TOKEN}", None, None]
    assert len(client.warnings) == 1
    assert "DMOJ rejected the configured API token (HTTP 401: Invalid token)" in client.warnings[0]


async def test_scraper_falls_back_from_a_revoked_token_and_records_a_warning():
    auth_seen: list[str | None] = []

    def handler(request: httpx.Request) -> httpx.Response:
        auth = request.headers.get("authorization")
        auth_seen.append(auth)
        if auth is not None:
            return httpx.Response(401, text="Invalid token")
        path = request.url.path
        if path.endswith(f"/user/{HANDLE}"):
            data = {
                "object": {
                    "username": HANDLE,
                    "solved_problems": ["aplusb"],
                    "contests": [],
                    "problem_count": 1,
                    "rating": None,
                }
            }
        elif path.endswith("/submissions"):
            data = {
                "current_object_count": 1,
                "objects_per_page": 1000,
                "total_objects": 1,
                "page_index": 1,
                "total_pages": 1,
                "objects": [dmoj_sub(1, "2026-01-01T10:00:00+00:00")],
            }
        else:
            data = {
                "current_object_count": 1,
                "objects_per_page": 100,
                "total_objects": 1,
                "page_index": 1,
                "total_pages": 1,
                "objects": [{"code": "aplusb", "name": "A Plus B", "types": []}],
            }
        return httpx.Response(
            200,
            json={
                "api_version": "2.0",
                "method": "get",
                "fetched": "2026-01-01T00:00:00+00:00",
                "data": data,
            },
        )

    real = DmojClient(
        settings_for_dmoj(VALID_TOKEN), transport=httpx.MockTransport(handler)
    )
    async with real:
        async with scraper_for(real, FakeStore()) as scraper:
            data = await scraper.fetch_all()

    assert len(data.metadata.warnings) == 1
    assert "DMOJ rejected the configured API token" in data.metadata.warnings[0]
    assert data.metadata.is_complete
    assert auth_seen[0] == f"Bearer {VALID_TOKEN}"
    assert all(auth is None for auth in auth_seen[1:])


async def test_client_is_capped_at_60_requests_per_minute():
    async with DmojClient(settings_for_dmoj()) as client:
        assert client._min_interval == pytest.approx(1.0)


@pytest.mark.parametrize(
    ("retry_after", "expected_first_sleep"),
    [(None, 0.5), ("7", 7.0)],  # header absent -> exponential; present -> honoured
)
async def test_client_backs_off_on_429(
    monkeypatch: pytest.MonkeyPatch, retry_after: str | None, expected_first_sleep: float
):
    slept: list[float] = []

    async def fake_sleep(delay: float) -> None:
        slept.append(delay)

    monkeypatch.setattr("app.scrapers.dmoj.client.asyncio.sleep", fake_sleep)
    calls = 0

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal calls
        calls += 1
        if calls == 1:
            headers = {"Retry-After": retry_after} if retry_after is not None else {}
            return httpx.Response(429, headers=headers, text="slow down")
        return ok_response()

    async with DmojClient(
        settings_for_dmoj(),
        transport=httpx.MockTransport(handler),
        min_interval=0,
        max_retries=1,
        retry_delay=0.5,
    ) as client:
        assert await client.get("user/tester") == {"ok": True}

    assert calls == 2
    assert slept[0] == pytest.approx(expected_first_sleep)


def test_activity_counts_submissions_per_utc_day():
    subs = normalizer.normalize_submissions(
        [
            __import__(
                "app.scrapers.dmoj.models", fromlist=["DmojSubmission"]
            ).DmojSubmission.model_validate(r)
            for r in [
                dmoj_sub(1, "2026-01-01T10:00:00+00:00"),
                dmoj_sub(2, "2026-01-01T23:00:00+00:00"),
                dmoj_sub(3, "2026-01-02T01:00:00+00:00"),
                dmoj_sub(4, "2026-01-01T23:30:00-05:00"),  # = 2026-01-02 04:30 UTC
            ]
        ],
        {},
    )
    calendar = normalizer.activity_from_submissions(
        subs, today=datetime(2026, 1, 3, tzinfo=UTC).date()
    )

    assert calendar.daily_counts == {
        datetime(2026, 1, 1, tzinfo=UTC).date(): 2,
        datetime(2026, 1, 2, tzinfo=UTC).date(): 2,
    }
    assert calendar.total_active_days == 2
    assert calendar.active_years == [2026]