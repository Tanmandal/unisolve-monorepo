"""Converts DMOJ-specific models into the common models. No I/O.

Also owns the incremental merge: once a problem is solved its `first_submitted_at` is
fixed forever; only `last_submitted_at` may change later. Submissions are unioned by
their (submitted_at, submission_id) key, DMOJ's own integer id plus time, so
overlapping page walks dedupe cleanly.
"""

from collections import defaultdict
from collections.abc import Iterable, Mapping
from datetime import date, datetime, timedelta, timezone
from urllib.parse import quote

from app.models.common import (
    ActivityCalendar,
    ContestStatistics,
    Difficulty,
    PlatformData,
    PlatformStatistics,
    SolvedProblem,
    Submission,
)
from app.scrapers.dmoj.models import DmojContest, DmojSubmission, DmojUser

DMOJ_BASE_URL = "https://dmoj.ca"

ACCEPTED_RESULT = "AC"
ACCEPTED_STATUS = "Accepted"  # the normalized status string stored in snapshots
UNKNOWN_STATUS = "Unknown"  # still being judged; refreshed on the next run
_EPOCH = datetime.min.replace(tzinfo=timezone.utc)

# Problem points -> common Difficulty. DMOJ has no easy/medium/hard labels, so these
# thresholds are an interpretation (like Codeforces' rating buckets); a problem with
# no point value stays UNKNOWN.
EASY_MAX_POINTS = 10
MEDIUM_MAX_POINTS = 20


# ---- helpers -------------------------------------------------------------------
def parse_iso(value: str | None) -> datetime | None:
    """DMOJ timestamps are ISO 8601 with an offset, e.g. 2017-01-24T17:05:34+00:00."""
    if not value:
        return None
    try:
        moment = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None
    if moment.tzinfo is None:
        return moment.replace(tzinfo=timezone.utc)
    return moment.astimezone(timezone.utc)


def build_profile_url(username: str) -> str:
    return f"{DMOJ_BASE_URL}/user/{quote(username, safe='')}"


def build_problem_url(code: str) -> str:
    return f"{DMOJ_BASE_URL}/problem/{quote(code.strip(), safe='')}"


def normalize_result(result: str | None) -> str:
    if not result or not result.strip():
        return UNKNOWN_STATUS  # still being judged
    raw = result.strip()
    return ACCEPTED_STATUS if raw == ACCEPTED_RESULT else raw


def problem_title(code: str, info: Mapping[str, dict] | None) -> str:
    """The problem's display name, falling back to its code when metadata is missing."""
    entry = (info or {}).get(code)
    name = entry.get("name") if isinstance(entry, dict) else None
    return str(name) if name else code


def normalize_difficulty(points: object) -> Difficulty:
    """Bucket a problem by its point value; DMOJ publishes no difficulty label."""
    if isinstance(points, bool) or not isinstance(points, (int, float)):
        return Difficulty.UNKNOWN
    if points <= EASY_MAX_POINTS:
        return Difficulty.EASY
    if points <= MEDIUM_MAX_POINTS:
        return Difficulty.MEDIUM
    return Difficulty.HARD


# ---- statistics ----------------------------------------------------------------
def normalize_statistics(
    user: DmojUser,
    submissions: list[DmojSubmission] | None,
    solved: list[SolvedProblem],
    total_submissions: int | None,
) -> PlatformStatistics:
    """Counts from the user object, the submission walk and the solved list.

    `submissions=None` means the walk failed: per-language/accepted counts stay None
    (never 0). `total_submissions` is DMOJ's own exact total when the list endpoint
    reported it.
    """
    contests: list[DmojContest] = user.contests
    # Like LeetCode: no explicit peak field on the user object, so derive max_rating
    # from the contest history plus the current rating.
    ratings = [c.rating for c in contests if c.rating is not None]
    if user.rating is not None:
        ratings.append(user.rating)
    contest = ContestStatistics(
        rating=round(user.rating) if user.rating is not None else None,
        max_rating=round(max(ratings)) if ratings else None,
        contests_attended=len(contests),
    )

    topic_stats: dict[str, int] = defaultdict(int)
    for problem in solved:
        for topic in problem.topics:
            topic_stats[topic] += 1

    accepted = None
    language_stats: dict[str, int] = {}
    if submissions is not None:
        accepted = sum(1 for s in submissions if s.result == ACCEPTED_RESULT)
        for sub in submissions:
            if sub.language:
                language_stats[sub.language] = language_stats.get(sub.language, 0) + 1

    return PlatformStatistics(
        total_solved=user.problem_count if user.problem_count is not None else len(solved),
        easy_solved=sum(p.difficulty == Difficulty.EASY for p in solved),
        medium_solved=sum(p.difficulty == Difficulty.MEDIUM for p in solved),
        hard_solved=sum(p.difficulty == Difficulty.HARD for p in solved),
        total_submissions=total_submissions,
        accepted_submissions=accepted,
        language_stats=language_stats,
        topic_stats=dict(topic_stats),
        contest=contest,
    )


# ---- solved problems -----------------------------------------------------------
def normalize_solved_problems(
    user: DmojUser,
    submissions: Iterable[DmojSubmission],
    info: Mapping[str, dict] | None = None,
) -> list[SolvedProblem]:
    """One entry per solved problem, latest solve first.

    The user object lists solved codes but no times; the submission walk supplies the
    oldest/newest Accepted times. A solved code with no Accepted row in this walk
    (e.g. an incremental window) still appears, without times.
    """
    accepted_times: dict[str, list[datetime]] = defaultdict(list)
    for sub in submissions:
        if sub.result == ACCEPTED_RESULT:
            moment = parse_iso(sub.date)
            if moment is not None:
                accepted_times[sub.problem].append(moment)

    codes = list(dict.fromkeys([*user.solved_problems, *accepted_times]))
    solved: list[SolvedProblem] = []
    for code in codes:
        times = accepted_times.get(code, [])
        entry = (info or {}).get(code) or {}
        types = entry.get("types") if isinstance(entry, dict) else None
        points = entry.get("points") if isinstance(entry, dict) else None
        solved.append(
            SolvedProblem(
                problem_id=code,
                title=problem_title(code, info),
                problem_url=build_problem_url(code),
                difficulty=normalize_difficulty(points),  # points buckets; see above
                first_submitted_at=min(times) if times else None,
                last_submitted_at=max(times) if times else None,
                topics=[str(t) for t in types] if isinstance(types, list) else [],
            )
        )
    solved.sort(
        key=lambda p: p.last_submitted_at or p.first_submitted_at or _EPOCH, reverse=True
    )
    return solved


# ---- submissions ---------------------------------------------------------------
def normalize_submissions(
    submissions: Iterable[DmojSubmission], info: Mapping[str, dict] | None = None
) -> list[Submission]:
    """Newest first. Failed attempts are kept."""
    rows = sorted(
        submissions, key=lambda s: (parse_iso(s.date) or _EPOCH, s.id), reverse=True
    )
    return [
        Submission(
            submission_id=str(sub.id),
            problem_id=sub.problem,
            problem_title=problem_title(sub.problem, info),
            problem_url=build_problem_url(sub.problem),
            submitted_at=parse_iso(sub.date),
            status=normalize_result(sub.result),
            language=sub.language or None,
        )
        for sub in rows
    ]


# ---- activity ------------------------------------------------------------------
def _current_streak(active_days: set[date], today: date) -> int:
    day = today if today in active_days else today - timedelta(days=1)
    streak = 0
    while day in active_days:
        streak += 1
        day -= timedelta(days=1)
    return streak


def activity_from_submissions(
    submissions: Iterable[Submission], today: date | None = None
) -> ActivityCalendar:
    """Submissions (any result) per UTC day over the stored history."""
    daily: dict[date, int] = {}
    for submission in submissions:
        if submission.submitted_at is not None:
            day = submission.submitted_at.astimezone(timezone.utc).date()
            daily[day] = daily.get(day, 0) + 1
    today = today or datetime.now(timezone.utc).date()
    return ActivityCalendar(
        active_years=sorted({day.year for day in daily}),
        current_streak=_current_streak(set(daily), today),
        total_active_days=len(daily),
        daily_counts=dict(sorted(daily.items())),
    )


# ---- merge (incremental crawls) ------------------------------------------------
def merge_submissions(
    previous: list[Submission], fresh: list[Submission]
) -> tuple[list[Submission], int]:
    """Union by (submitted_at, submission_id), newest first. Returns (merged, added)."""
    def key(s: Submission) -> tuple[datetime | None, str]:
        return (s.submitted_at, s.submission_id)

    merged = {key(s): s for s in previous}
    added = len({key(s) for s in fresh} - set(merged))
    for s in fresh:
        merged[key(s)] = s
    out = sorted(
        merged.values(),
        key=lambda s: (
            s.submitted_at or _EPOCH,
            int(s.submission_id) if s.submission_id.isdigit() else 0,
            s.submission_id,
        ),
        reverse=True,
    )
    return out, added


def merge_solved_problems(
    previous: list[SolvedProblem], fresh: list[SolvedProblem]
) -> tuple[list[SolvedProblem], list[str]]:
    """Merge the walk into the previous solved list.

    first_submitted_at is fixed forever: min(prev, fresh). last_submitted_at can only
    move forward: max(prev, fresh). A fresh title equal to the problem code is a
    metadata miss, so the stored title wins.
    """
    warnings: list[str] = []
    by_pid = {p.problem_id: p for p in previous if p.problem_id}
    merged = dict(by_pid)

    for problem in fresh:
        pid = problem.problem_id or ""
        if not pid:
            continue
        old = by_pid.get(pid)
        if old is None:
            merged[pid] = problem
            continue
        first = old.first_submitted_at
        if problem.first_submitted_at is not None:
            first = (
                min(first, problem.first_submitted_at)
                if first is not None
                else problem.first_submitted_at
            )
            if old.first_submitted_at is not None and first < old.first_submitted_at:
                warnings.append(
                    f"{pid}: first_submitted_at healed to the earlier accepted time "
                    f"{first.isoformat()}"
                )
        merged[pid] = problem.model_copy(
            update={
                "first_submitted_at": first,
                "last_submitted_at": max(
                    (t for t in (old.last_submitted_at, problem.last_submitted_at) if t),
                    default=None,
                ),
                "title": old.title if problem.title == pid else problem.title,
                # fresh row carries the newer difficulty, but never lose a known one:
                # incremental runs only fetch metadata for genuinely new codes.
                "difficulty": (
                    problem.difficulty
                    if problem.difficulty != Difficulty.UNKNOWN
                    else old.difficulty
                ),
                "problem_url": problem.problem_url or old.problem_url,
                "topics": problem.topics or old.topics,
            }
        )
    out = sorted(
        merged.values(),
        key=lambda p: p.last_submitted_at or p.first_submitted_at or _EPOCH,
        reverse=True,
    )
    return out, warnings


def merge_platform_data(
    previous: PlatformData, fresh: PlatformData, *, since: str
) -> PlatformData:
    """Merge an incremental walk into the stored snapshot.

    `fresh` holds only the submissions newer than the snapshot, so lists are merged
    and the derived counts/activity are recomputed over the merged set. The contest
    statistics and DMOJ's own totals come from the fresh run.
    """
    merged_submissions, added = merge_submissions(
        previous.recent_submissions, fresh.recent_submissions
    )
    merged_solved, merge_warnings = merge_solved_problems(
        previous.solved_problems, fresh.solved_problems
    )

    topic_stats: dict[str, int] = defaultdict(int)
    by_difficulty: dict[Difficulty, int] = defaultdict(int)
    for problem in merged_solved:
        by_difficulty[problem.difficulty] += 1
        for topic in problem.topics:
            topic_stats[topic] += 1
    language_stats: dict[str, int] = defaultdict(int)
    accepted = 0
    for sub in merged_submissions:
        if sub.status == ACCEPTED_STATUS:
            accepted += 1
        if sub.language:
            language_stats[sub.language] += 1

    statistics = PlatformStatistics(
        total_solved=(
            fresh.statistics.total_solved
            if fresh.statistics.total_solved is not None
            else len(merged_solved)
        ),
        easy_solved=by_difficulty[Difficulty.EASY],
        medium_solved=by_difficulty[Difficulty.MEDIUM],
        hard_solved=by_difficulty[Difficulty.HARD],
        total_submissions=(
            fresh.statistics.total_submissions
            if fresh.statistics.total_submissions is not None
            else len(merged_submissions)
        ),
        accepted_submissions=accepted,
        language_stats=dict(language_stats),
        topic_stats=dict(topic_stats),
        contest=fresh.statistics.contest or previous.statistics.contest,
    )

    meta = fresh.metadata.model_copy(deep=True)
    meta.warnings = [
        *(w for w in meta.warnings if not w.startswith("incremental fetch:")),
        f"incremental fetch: {added} new submissions since {since}",
        *merge_warnings,
    ]

    return fresh.model_copy(
        update={
            "statistics": statistics,
            "solved_problems": merged_solved,
            "recent_submissions": merged_submissions,
            "activity": activity_from_submissions(merged_submissions),
            "metadata": meta,
        }
    )
