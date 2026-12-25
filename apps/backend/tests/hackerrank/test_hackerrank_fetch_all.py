"""HackerRank adapter tests: fake client, no network.

Covers the contract that matters for the stored Gist JSON:
  * full walk: profile/badges + paginated submissions + challenge details
  * solved problems carry difficulty/topics; failed attempts are kept
  * statistics and UTC activity calendar are derived from the submission history
  * missing credentials -> NOT_CONFIGURED; rejected login -> FAILED
  * a page failure on a full run -> PARTIAL; on an incremental run -> raises
  * incremental merge keeps first_submitted_at and moves last_submitted_at
  * account change does a full walk; broken snapshots heal with a full walk

Run from apps/backend:   pytest tests/hackerrank
"""

from datetime import datetime, timezone
import json

import pytest
from pydantic import SecretStr

from app.config import Settings
from app.models.common import AuthStatus, CollectionStatus, Difficulty, PlatformData
from app.scrapers.hackerrank import normalizer
from app.scrapers.hackerrank.exceptions import (
    AuthenticationError,
    RequestError,
)
from app.scrapers.hackerrank.models import HRChallenge
from app.scrapers.hackerrank.scraper import HackerRankScraper

UTC = timezone.utc
BASE = 1_700_000_000

PROFILE = {
    "model": {
        "id": 42,
        "username": "tester",
        "country": "India",
        "level": 5,
        "title": "O(2<sup>N</sup>)",
        "created_at": "2026-04-01T06:08:09.000Z",
    }
}

BADGES = {
    "status": True,
    "models": [
        {
            "badge_category": "HackerBadge::MultiDomain",
            "badge_type": "problem-solving",
            "badge_name": "Problem Solving",
            "total_stars": 6,
            "total_points": 100,
            "url": "/domains/algorithms",
            "solved": 2,
            "total_challenges": 10,
            "stars": 1,
            "level": 1,
            "current_points": 50.0,
        }
    ],
}

CHALLENGES = {
    "cut-the-tree": {
        "name": "Cut the Tree",
        "slug": "cut-the-tree",
        "difficulty_name": "Medium",
        "difficulty": 0.6667,
        "topics": [{"title": "Depth First Search", "slug": "depth-first-search"}],
    },
    "two-sum": {
        "name": "Two Sum",
        "slug": "two-sum",
        "difficulty_name": "Easy",
        "difficulty": 0.3333,
        "topics": [
            {"title": "Arrays", "slug": "arrays"},
            {"title": "Hash Maps", "slug": "hash-maps"},
        ],
    },
}


def make_settings(**overrides) -> Settings:
    values = dict(
        github_token=SecretStr("t"),
        hackerrank_username="tester",
        hackerrank_password=SecretStr("pw"),
    )
    values.update(overrides)
    return Settings(_env_file=None, **values)


def submission(
    sid: int,
    *,
    slug: str = "cut-the-tree",
    name: str = "Cut the Tree",
    created_at: int | None = None,
    inserttime: int | None = None,
    status: str = "Accepted",
    language: str = "java15",
) -> dict:
    created = created_at if created_at is not None else BASE + sid
    return {
        "id": sid,
        "challenge_id": 1,
        "contest_id": 1,
        "hacker_id": 42,
        "status": status,
        "kind": "code",
        "created_at": created,
        "inserttime": inserttime if inserttime is not None else created,
        "language": language,
        "status_code": 1,
        "score": "50.0",
        "challenge": {"name": name, "slug": slug},
    }


class FakeClient:
    """Canned HackerRank answers; records every call it receives."""

    def __init__(
        self,
        submissions: list[dict],
        *,
        profile: dict = PROFILE,
        badges: dict = BADGES,
        challenges: dict = CHALLENGES,
        fail_login: Exception | None = None,
        fail_profile: Exception | None = None,
        fail_badges: Exception | None = None,
        fail_challenges: set[str] | None = None,
        fail_offsets: set[int] | None = None,
    ):
        self._profile = profile
        self._badges = badges
        self._challenges = challenges
        self._fail_login = fail_login
        self._fail_profile = fail_profile
        self._fail_badges = fail_badges
        self._fail_challenges = fail_challenges or set()
        self._fail_offsets = fail_offsets or set()
        self._submissions = sorted(
            submissions, key=lambda s: (s["created_at"], s["id"]), reverse=True
        )
        # The scraper's default page size is 100; tests that use a smaller page
        # size set it on the scraper AND pass the same slices through `limit`.
        self.login_calls: list[str] = []
        self.page_offsets: list[int] = []
        self.challenge_calls: list[str] = []
        self.profile_calls: list[str] = []
        self.badges_calls: list[str] = []

    async def login(self, username: str) -> None:
        self.login_calls.append(username)
        if self._fail_login is not None:
            raise self._fail_login

    async def get_profile(self, handle: str) -> dict:
        self.profile_calls.append(handle)
        if self._fail_profile is not None:
            raise self._fail_profile
        return self._profile

    async def get_badges(self, handle: str) -> dict:
        self.badges_calls.append(handle)
        if self._fail_badges is not None:
            raise self._fail_badges
        return self._badges

    async def get_challenge(self, slug: str) -> dict:
        self.challenge_calls.append(slug)
        if slug in self._fail_challenges:
            raise RequestError("challenge endpoint down")
        return {"model": self._challenges[slug]}

    async def get_submissions_page(self, offset: int, limit: int = 100) -> dict:
        self.page_offsets.append(offset)
        if offset in self._fail_offsets:
            raise RequestError(f"page at offset {offset} failed", status_code=500)
        models = self._submissions[offset : offset + limit]
        return {"models": models, "total": len(self._submissions)}


def make_scraper(client: FakeClient, *, page_size: int = 100, settings: Settings | None = None, **kw):
    return HackerRankScraper(
        client,
        settings or make_settings(),
        page_size=page_size,
        page_batch_size=2,
        **kw,
    )


FULL_SUBMISSIONS = [
    submission(6, slug="two-sum", name="Two Sum", language="java15"),
    submission(5, status="Wrong Answer", language="python3"),
    submission(4, language="python3"),
    submission(3),
    submission(2),
]


# ---- test doubles sanity -------------------------------------------------------
async def test_full_fetch_builds_the_common_platform_data():
    client = FakeClient(FULL_SUBMISSIONS)
    scraper = make_scraper(client, page_size=2)

    data = await scraper.fetch_all(previous=None)

    assert data.platform == "hackerrank"
    assert data.username == "tester"
    assert str(data.profile_url) == "https://www.hackerrank.com/profile/tester"
    assert client.login_calls == ["tester"]
    assert set(client.page_offsets) == {0, 2, 4}
    assert client.profile_calls == ["tester"] and client.badges_calls == ["tester"]

    meta = data.metadata
    assert meta.auth_status is AuthStatus.AUTHENTICATED
    assert meta.solved_problems_status is CollectionStatus.COMPLETE
    assert meta.failed_sections == []
    assert meta.is_complete is True
    assert meta.solved_problems_expected == 2  # sum of badge.solved

    # All 5 attempts, newest first; failed attempts kept.
    assert [s.submission_id for s in data.recent_submissions] == ["6", "5", "4", "3", "2"]
    statuses = {s.submission_id: s.status for s in data.recent_submissions}
    assert statuses["5"] == "Wrong Answer" and statuses["6"] == "Accepted"
    langs = {s.submission_id: s.language for s in data.recent_submissions}
    assert langs["6"] == "Java 15" and langs["5"] == "Python 3"

    solved = {p.problem_id: p for p in data.solved_problems}
    assert set(solved) == {"cut-the-tree", "two-sum"}
    tree = solved["cut-the-tree"]
    assert tree.title == "Cut the Tree"
    assert str(tree.problem_url) == "https://www.hackerrank.com/challenges/cut-the-tree/problem"
    assert tree.difficulty is Difficulty.MEDIUM
    assert tree.topics == ["Depth First Search"]
    assert tree.first_submitted_at == datetime.fromtimestamp(BASE + 2, tz=UTC)
    assert tree.last_submitted_at == datetime.fromtimestamp(BASE + 4, tz=UTC)
    two = solved["two-sum"]
    assert two.difficulty is Difficulty.EASY
    assert two.topics == ["Arrays", "Hash Maps"]
    assert two.first_submitted_at == two.last_submitted_at == datetime.fromtimestamp(BASE + 6, tz=UTC)
    # Latest solve first.
    assert data.solved_problems[0].problem_id == "two-sum"

    assert sorted(client.challenge_calls) == ["cut-the-tree", "two-sum"]

    stats = data.statistics
    assert stats.total_solved == 2
    assert stats.easy_solved == 1
    assert stats.medium_solved == 1
    assert stats.hard_solved == 0
    assert stats.total_submissions == 5
    assert stats.accepted_submissions == 4
    assert stats.language_stats == {"Java 15": 2, "Python 3": 1}
    assert stats.topic_stats == {"Depth First Search": 1, "Arrays": 1, "Hash Maps": 1}

    assert data.activity is not None
    assert sum(data.activity.daily_counts.values()) == 5
    assert data.activity.total_active_days == 1
    assert data.activity.active_years == [2023]


# ---- auth / configuration ------------------------------------------------------
async def test_missing_credentials_returns_not_configured():
    client = FakeClient(FULL_SUBMISSIONS)
    settings = make_settings(hackerrank_password=None)
    scraper = make_scraper(client, settings=settings)

    data = await scraper.fetch_all(previous=None)

    assert data.metadata.auth_status is AuthStatus.NOT_CONFIGURED
    assert data.metadata.solved_problems_status is CollectionStatus.UNAVAILABLE
    assert data.solved_problems == [] and data.recent_submissions == []
    assert client.login_calls == []
    assert any("credentials" in w for w in data.metadata.warnings)


async def test_rejected_login_on_first_run_returns_failed():
    client = FakeClient(FULL_SUBMISSIONS, fail_login=AuthenticationError("bad password"))
    scraper = make_scraper(client)

    data = await scraper.fetch_all(previous=None)

    assert data.metadata.auth_status is AuthStatus.FAILED
    assert data.metadata.solved_problems_status is CollectionStatus.UNAVAILABLE
    assert data.solved_problems == [] and data.recent_submissions == []
    assert any("login failed" in w for w in data.metadata.warnings)


async def test_rejected_login_on_incremental_run_raises():
    first = await make_scraper(FakeClient(FULL_SUBMISSIONS)).fetch_all(previous=None)
    client = FakeClient(FULL_SUBMISSIONS, fail_login=AuthenticationError("bad password"))
    with pytest.raises(AuthenticationError):
        await make_scraper(client).fetch_all(previous=first)


async def test_profile_failure_on_full_run_is_recorded_but_submissions_continue():
    client = FakeClient(FULL_SUBMISSIONS, fail_profile=RequestError("profile down"))
    data = await make_scraper(client).fetch_all(previous=None)

    assert data.metadata.failed_sections == ["profile"]
    assert data.metadata.solved_problems_status is CollectionStatus.COMPLETE
    assert data.metadata.is_complete is False
    assert any("profile unavailable" in w for w in data.metadata.warnings)
    assert len(data.solved_problems) == 2


async def test_profile_failure_on_incremental_run_raises():
    first = await make_scraper(FakeClient(FULL_SUBMISSIONS)).fetch_all(previous=None)
    client = FakeClient(FULL_SUBMISSIONS, fail_profile=RequestError("profile down"))
    with pytest.raises(RequestError, match="not modified"):
        await make_scraper(client).fetch_all(previous=first)


async def test_profile_username_canonicalizes_handle():
    profile = {"model": {**PROFILE["model"], "username": "CanonicalName"}}
    client = FakeClient(FULL_SUBMISSIONS, profile=profile)
    data = await make_scraper(client).fetch_all(username="tester", previous=None)

    assert data.username == "CanonicalName"
    assert str(data.profile_url) == "https://www.hackerrank.com/profile/CanonicalName"
    assert client.login_calls == ["tester"]


async def test_badges_failure_is_a_warning_only():
    client = FakeClient(FULL_SUBMISSIONS, fail_badges=RequestError("badges down"))
    data = await make_scraper(client).fetch_all(previous=None)

    assert data.metadata.solved_problems_expected is None
    assert data.metadata.solved_problems_status is CollectionStatus.COMPLETE
    assert data.metadata.failed_sections == []
    assert any("badges unavailable" in w for w in data.metadata.warnings)


async def test_challenge_failure_keeps_the_problem_with_unknown_difficulty():
    client = FakeClient(FULL_SUBMISSIONS, fail_challenges={"two-sum"})
    data = await make_scraper(client).fetch_all(previous=None)

    two = {p.problem_id: p for p in data.solved_problems}["two-sum"]
    assert two.difficulty is Difficulty.UNKNOWN
    assert two.topics == []
    assert data.metadata.solved_problems_status is CollectionStatus.COMPLETE
    assert any("challenge details unavailable for two-sum" in w for w in data.metadata.warnings)


# ---- full-run page failures ----------------------------------------------------
async def test_page_failure_on_full_run_returns_partial():
    client = FakeClient(FULL_SUBMISSIONS, fail_offsets={2})
    data = await make_scraper(client, page_size=2).fetch_all(previous=None)

    assert data.metadata.solved_problems_status is CollectionStatus.PARTIAL
    assert data.metadata.is_complete is False
    assert "submissions" in data.metadata.failed_sections
    assert any("INCOMPLETE" in w for w in data.metadata.warnings)
    assert [s.submission_id for s in data.recent_submissions] == ["6", "5"]
    # On a partial walk only total_solved is filled; the rest stay None.
    assert data.statistics.total_solved == 1
    assert data.statistics.total_submissions is None
    assert data.statistics.easy_solved is None


# ---- incremental ---------------------------------------------------------------
async def test_incremental_walk_stops_at_stored_submission_and_merges():
    initial = [
        submission(3),
        submission(2),
        submission(1, status="Wrong Answer"),
    ]
    first = await make_scraper(FakeClient(initial), page_size=2).fetch_all(previous=None)
    assert first.metadata.solved_problems_status is CollectionStatus.COMPLETE
    tree_before = next(p for p in first.solved_problems if p.problem_id == "cut-the-tree")
    assert tree_before.first_submitted_at == datetime.fromtimestamp(BASE + 2, tz=UTC)

    new_rows = [
        submission(5, slug="two-sum", name="Two Sum", created_at=BASE + 500),
        submission(4, created_at=BASE + 400),
        *initial,
    ]
    client = FakeClient(new_rows)
    merged = await make_scraper(client, page_size=2).fetch_all(previous=first)

    assert merged.metadata.solved_problems_status is CollectionStatus.COMPLETE
    assert merged.metadata.is_complete is True
    assert any("incremental fetch: 2 new submissions" in w for w in merged.metadata.warnings)
    assert [s.submission_id for s in merged.recent_submissions] == ["5", "4", "3", "2", "1"]

    solved = {p.problem_id: p for p in merged.solved_problems}
    tree = solved["cut-the-tree"]
    # first_submitted_at is fixed forever; last_submitted_at moved forward.
    assert tree.first_submitted_at == datetime.fromtimestamp(BASE + 2, tz=UTC)
    assert tree.last_submitted_at == datetime.fromtimestamp(BASE + 400, tz=UTC)
    assert tree.difficulty is Difficulty.MEDIUM and tree.topics == ["Depth First Search"]
    two = solved["two-sum"]
    assert two.difficulty is Difficulty.EASY and two.topics == ["Arrays", "Hash Maps"]

    # Known slugs keep their stored challenge details; only the new slug is fetched.
    assert client.challenge_calls == ["two-sum"]

    stats = merged.statistics
    assert stats.total_solved == 2
    assert stats.total_submissions == 5
    assert stats.accepted_submissions == 4
    assert stats.easy_solved == 1 and stats.medium_solved == 1
    assert stats.language_stats == {"Java 15": 2}
    assert merged.activity is not None
    assert sum(merged.activity.daily_counts.values()) == 5


async def test_incremental_with_no_new_submissions_keeps_snapshot_data():
    first = await make_scraper(FakeClient(FULL_SUBMISSIONS), page_size=2).fetch_all(previous=None)
    client = FakeClient(FULL_SUBMISSIONS)
    again = await make_scraper(client, page_size=2).fetch_all(previous=first)

    assert again.metadata.is_complete is True
    assert any("incremental fetch: 0 new submissions" in w for w in again.metadata.warnings)
    assert [s.submission_id for s in again.recent_submissions] == ["6", "5", "4", "3", "2"]
    assert len(again.solved_problems) == 2
    assert again.statistics.total_submissions == 5
    # The stored UTC day is re-fetched in full, and all 5 rows share one day.
    assert client.page_offsets == [0, 2, 4]


async def test_incremental_key_is_stored_below_fetched_at():
    rows = [submission(6, inserttime=BASE + 66), *FULL_SUBMISSIONS[1:]]
    data = await make_scraper(FakeClient(rows)).fetch_all(previous=None)
    payload = json.loads(data.model_dump_json())
    keys = list(payload)
    assert keys.index("incremental_key") == keys.index("fetched_at") + 1
    assert payload["incremental_key"] == {"id": 6, "inserttime": BASE + 66}

    plain = PlatformData(platform="x", username="u", fetched_at=data.fetched_at)
    assert "incremental_key" not in json.loads(plain.model_dump_json())


async def test_missing_incremental_key_does_a_full_crawl_rebuild():
    first = await make_scraper(FakeClient(FULL_SUBMISSIONS), page_size=2).fetch_all(previous=None)
    legacy = first.model_copy(update={"incremental_key": None})
    client = FakeClient([submission(2)])
    data = await make_scraper(client, page_size=2).fetch_all(previous=legacy)

    assert any("no incremental key" in w for w in data.metadata.warnings)
    assert data.metadata.is_complete is True
    # The rebuild ignores stored data: only the fresh crawl's rows remain.
    assert [s.submission_id for s in data.recent_submissions] == ["2"]
    assert {p.problem_id for p in data.solved_problems} == {"cut-the-tree"}
    assert data.incremental_key == {"id": 2, "inserttime": BASE + 2}


async def test_incremental_key_not_found_does_a_full_crawl_rebuild():
    first = await make_scraper(FakeClient(FULL_SUBMISSIONS), page_size=2).fetch_all(previous=None)
    # The stored key row (id 6) is gone from the site; a newer row exists.
    server_rows = [
        submission(7, slug="two-sum", name="Two Sum"),
        *FULL_SUBMISSIONS[1:],
    ]
    client = FakeClient(server_rows)
    data = await make_scraper(client, page_size=2).fetch_all(previous=first)

    assert any(
        "incremental key 6/" in w and "rebuilt the rest" in w
        for w in data.metadata.warnings
    )
    assert data.metadata.is_complete is True
    assert client.page_offsets == [0, 2, 4]
    assert [s.submission_id for s in data.recent_submissions] == ["7", "5", "4", "3", "2"]
    assert data.incremental_key == {"id": 7, "inserttime": BASE + 7}


async def test_missing_marker_when_walking_down_keeps_new_rows_and_rebuilds_below():
    day = 86_400
    t = BASE + 3 * day  # stored key's UTC day
    older = t - day
    initial = [
        submission(5, created_at=t + 300),
        submission(4, created_at=t + 200),
        submission(3, created_at=t + 100),
        submission(2, created_at=older + 200),
        submission(1, created_at=older + 100),
    ]
    first = await make_scraper(FakeClient(initial), page_size=2).fetch_all(previous=None)
    assert first.incremental_key == {"id": 5, "inserttime": t + 300}

    # Key row 5 is gone. The walk keeps the new rows (7, 6), reaches the older day
    # without seeing the key, and continues down from there in the same pass.
    server_rows = [
        submission(7, slug="two-sum", name="Two Sum", created_at=t + 500),
        submission(6, created_at=t + 400),
        *initial[1:],
    ]
    client = FakeClient(server_rows)
    data = await make_scraper(client, page_size=2).fetch_all(previous=first)

    assert client.page_offsets == [0, 2, 4]  # single pass, no restart from page 0
    assert any(
        "incremental key 5/" in w and "rebuilt the rest" in w
        for w in data.metadata.warnings
    )
    assert not any("resuming from" in w for w in data.metadata.warnings)
    assert data.metadata.is_complete is True
    assert [s.submission_id for s in data.recent_submissions] == ["7", "6", "4", "3", "2", "1"]
    assert sorted(client.challenge_calls) == ["cut-the-tree", "two-sum"]
    assert data.statistics.total_submissions == 6
    assert data.incremental_key == {"id": 7, "inserttime": t + 500}


async def test_incremental_refetches_the_stored_day_and_merges_by_id():
    older = BASE - 86_400
    initial = [
        submission(3, created_at=BASE + 30),
        submission(2, created_at=BASE + 20),
        submission(1, created_at=older, status="Wrong Answer"),
    ]
    first = await make_scraper(FakeClient(initial), page_size=2).fetch_all(previous=None)
    assert first.incremental_key == {"id": 3, "inserttime": BASE + 30}

    # Same UTC day: id 4 is new; id 2 is no longer in the fetched window but stays
    # stored (merging is a union); id 1 is older than the stored day, so the walk
    # stops before it.
    server_rows = [
        submission(4, slug="two-sum", name="Two Sum", created_at=BASE + 40),
        submission(3, created_at=BASE + 30),
        submission(1, created_at=older, status="Wrong Answer"),
    ]
    client = FakeClient(server_rows)
    data = await make_scraper(client, page_size=2).fetch_all(previous=first)

    assert client.page_offsets == [0, 2]  # page 1 contained the older-day row
    assert [s.submission_id for s in data.recent_submissions] == ["4", "3", "2", "1"]
    assert any("incremental fetch: 1 new submissions" in w for w in data.metadata.warnings)
    assert data.incremental_key == {"id": 4, "inserttime": BASE + 40}
    # Only the new slug needed challenge details.
    assert client.challenge_calls == ["two-sum"]
    assert data.statistics.total_submissions == 4
    assert data.statistics.total_solved == 2
    assert sum(data.activity.daily_counts.values()) == 4


async def test_incremental_page_failure_raises_and_leaves_snapshot_untouched():
    first = await make_scraper(FakeClient(FULL_SUBMISSIONS), page_size=2).fetch_all(previous=None)
    new_rows = [submission(8), submission(7), *FULL_SUBMISSIONS]
    client = FakeClient(new_rows, fail_offsets={2})
    with pytest.raises(RequestError, match="not modified"):
        await make_scraper(client, page_size=2).fetch_all(previous=first)


async def test_incremental_with_badges_failure_keeps_stored_expected():
    first = await make_scraper(FakeClient(FULL_SUBMISSIONS)).fetch_all(previous=None)
    assert first.metadata.solved_problems_expected == 2
    client = FakeClient(FULL_SUBMISSIONS, fail_badges=RequestError("badges down"))
    again = await make_scraper(client).fetch_all(previous=first)
    assert again.metadata.solved_problems_expected == 2


async def test_account_change_does_a_full_walk_and_ignores_stored_data():
    first = await make_scraper(FakeClient(FULL_SUBMISSIONS)).fetch_all(previous=None)
    other = first.model_copy(update={"username": "someone-else"})
    client = FakeClient([submission(2)])
    data = await make_scraper(client).fetch_all(previous=other)

    assert any("belongs to" in w for w in data.metadata.warnings)
    assert data.username == "tester"
    assert [s.submission_id for s in data.recent_submissions] == ["2"]
    assert [p.problem_id for p in data.solved_problems] == ["cut-the-tree"]
    assert data.metadata.is_complete is True


async def test_broken_snapshot_heals_with_a_full_walk_that_still_merges():
    first = await make_scraper(FakeClient(FULL_SUBMISSIONS)).fetch_all(previous=None)
    broken = first.model_copy(
        update={
            "metadata": first.metadata.model_copy(
                update={"solved_problems_status": CollectionStatus.PARTIAL}
            )
        }
    )
    client = FakeClient(FULL_SUBMISSIONS)
    data = await make_scraper(client, page_size=2).fetch_all(previous=broken)

    assert any("fetching every page to heal" in w for w in data.metadata.warnings)
    assert set(client.page_offsets) == {0, 2, 4}
    assert data.metadata.solved_problems_status is CollectionStatus.COMPLETE
    assert data.metadata.is_complete is True
    assert len(data.solved_problems) == 2


# ---- normalizer units -----------------------------------------------------------
def test_difficulty_mapping_uses_name_then_numeric_fallback():
    assert normalizer.normalize_difficulty(None) is Difficulty.UNKNOWN
    assert (
        normalizer.normalize_difficulty(
            HRChallenge(name="x", slug="x", difficulty_name="Hard")
        )
        is Difficulty.HARD
    )
    assert (
        normalizer.normalize_difficulty(
            HRChallenge(name="x", slug="x", difficulty_name="Medium", difficulty=1.0)
        )
        is Difficulty.MEDIUM
    )
    assert (
        normalizer.normalize_difficulty(HRChallenge(name="x", slug="x", difficulty=0.3))
        is Difficulty.EASY
    )
    assert (
        normalizer.normalize_difficulty(HRChallenge(name="x", slug="x", difficulty=0.7))
        is Difficulty.MEDIUM
    )
    assert (
        normalizer.normalize_difficulty(HRChallenge(name="x", slug="x", difficulty=1.0))
        is Difficulty.HARD
    )


def test_unix_and_language_helpers_are_tolerant():
    assert normalizer.unix_to_datetime(None) is None
    assert normalizer.unix_to_datetime("not-a-number") is None
    assert normalizer.unix_to_datetime(BASE) == datetime.fromtimestamp(BASE, tz=UTC)
    assert normalizer.normalize_language("java15") == "Java 15"
    assert normalizer.normalize_language("custom") == "custom"
    assert normalizer.normalize_language(None) is None
    assert normalizer.normalize_language("  ") is None
