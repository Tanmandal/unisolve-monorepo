"""Converts HackerRank-specific models into the common models. No I/O."""

from collections import defaultdict
from collections.abc import Iterable
from datetime import date, datetime, timedelta, timezone

from app.models.common import (
    ActivityCalendar,
    Difficulty,
    PlatformData,
    PlatformStatistics,
    SolvedProblem,
    Submission,
)
from app.scrapers.hackerrank import queries
from app.scrapers.hackerrank.models import (
    HRBadgeCategory,
    HRChallenge,
    HRSubmission,
)

ACCEPTED_STATUS = "Accepted"
_EPOCH = datetime.min.replace(tzinfo=timezone.utc)

# HackerRank displays language codes; only codes commonly seen are mapped.
_LANGUAGE_NAMES = {
    "c": "C",
    "cpp": "C++",
    "cpp14": "C++14",
    "cpp20": "C++20",
    "csharp": "C#",
    "go": "Go",
    "java": "Java",
    "java8": "Java 8",
    "java15": "Java 15",
    "javascript": "JavaScript",
    "kotlin": "Kotlin",
    "objectivec": "Objective-C",
    "php": "PHP",
    "pypy3": "PyPy 3",
    "python3": "Python 3",
    "r": "R",
    "ruby": "Ruby",
    "rust": "Rust",
    "scala": "Scala",
    "swift": "Swift",
    "typescript": "TypeScript",
}


# ---- helpers -------------------------------------------------------------------
def unix_to_datetime(value: int | str | None) -> datetime | None:
    """Unix seconds -> timezone-aware UTC datetime; None if missing/invalid."""
    if value is None:
        return None
    try:
        return datetime.fromtimestamp(int(value), tz=timezone.utc)
    except (ValueError, OverflowError, OSError):
        return None


def build_profile_url(handle: str) -> str:
    return queries.profile_url(handle)


def normalize_language(language: str | None) -> str | None:
    if not language or not language.strip():
        return None
    code = language.strip()
    return _LANGUAGE_NAMES.get(code, code)


def normalize_status(status: str | None) -> str:
    raw = (status or "").strip()
    if not raw:
        return "Unknown"
    return ACCEPTED_STATUS if raw.casefold() == "accepted" else raw


def is_accepted(submission: HRSubmission | Submission) -> bool:
    if isinstance(submission, Submission):
        return submission.status == ACCEPTED_STATUS
    return normalize_status(submission.status) == ACCEPTED_STATUS


def normalize_difficulty(challenge: HRChallenge | None) -> Difficulty:
    """HackerRank's difficulty name, falling back to its numeric 0..1 score."""
    if challenge is None:
        return Difficulty.UNKNOWN
    name = (challenge.difficulty_name or "").strip().casefold()
    if name in ("easy", "medium", "hard"):
        return Difficulty(name)
    value = challenge.difficulty
    if value is None:
        return Difficulty.UNKNOWN
    if value <= 0.5:
        return Difficulty.EASY
    if value <= 0.8:
        return Difficulty.MEDIUM
    return Difficulty.HARD


def _challenge_slug(submission: HRSubmission) -> str | None:
    slug = (submission.challenge or {}).get("slug")
    if slug and str(slug).strip():
        return str(slug).strip()
    if submission.challenge_id is not None:
        return str(submission.challenge_id)
    return None


def _challenge_title(submission: HRSubmission) -> str:
    name = (submission.challenge or {}).get("name")
    if name and str(name).strip():
        return str(name).strip()
    return _challenge_slug(submission) or "Unknown"


def accepted_slugs(submissions: Iterable[HRSubmission]) -> list[str]:
    """Unique challenge slugs with an Accepted submission, in encounter order."""
    return list(
        dict.fromkeys(
            slug for s in submissions if is_accepted(s) and (slug := _challenge_slug(s))
        )
    )


# ---- solved problems -----------------------------------------------------------
def normalize_solved_problems(
    submissions: Iterable[HRSubmission],
    challenges: dict[str, HRChallenge] | None = None,
) -> list[SolvedProblem]:
    """One entry per problem with an Accepted submission, latest solve first.

    first/last_submitted_at are the oldest and newest Accepted submission times.
    Difficulty and topics come from the challenge details when available.
    """
    grouped: dict[str, list[HRSubmission]] = defaultdict(list)
    for submission in submissions:
        if is_accepted(submission):
            slug = _challenge_slug(submission)
            if slug:
                grouped[slug].append(submission)

    challenges = challenges or {}
    solved: list[SolvedProblem] = []
    for slug, accepted in grouped.items():
        times = [s.created_at for s in accepted]
        challenge = challenges.get(slug)
        topics = (
            list(dict.fromkeys(t.title for t in challenge.topics if t.title))
            if challenge
            else []
        )
        solved.append(
            SolvedProblem(
                problem_id=slug,
                title=challenge.name if challenge else _challenge_title(accepted[0]),
                problem_url=queries.problem_url(slug),
                difficulty=normalize_difficulty(challenge),
                first_submitted_at=unix_to_datetime(min(times)),
                last_submitted_at=unix_to_datetime(max(times)),
                topics=topics,
            )
        )
    solved.sort(key=lambda p: p.last_submitted_at or _EPOCH, reverse=True)
    return solved


# ---- submissions ---------------------------------------------------------------
def normalize_submissions(
    submissions: Iterable[HRSubmission], limit: int | None = None
) -> list[Submission]:
    """Newest first. Failed attempts are kept."""
    ordered = sorted(submissions, key=lambda s: (s.created_at, s.id), reverse=True)
    if limit is not None:
        ordered = ordered[:limit]
    result: list[Submission] = []
    for item in ordered:
        slug = _challenge_slug(item)
        result.append(
            Submission(
                submission_id=str(item.id),
                problem_id=slug,
                problem_title=_challenge_title(item),
                problem_url=queries.problem_url(slug) if slug else None,
                submitted_at=unix_to_datetime(item.created_at),
                status=normalize_status(item.status),
                language=normalize_language(item.language),
            )
        )
    return result


# ---- statistics ----------------------------------------------------------------
def expected_solved_from_badges(
    badges: list[HRBadgeCategory] | None,
) -> int | None:
    """Sum of the per-domain solved counts from the badges API; None if unavailable."""
    if not badges:
        return None
    counts = [b.solved for b in badges if b.solved is not None]
    return sum(counts) if counts else None


def normalize_statistics(
    submissions: list[HRSubmission] | None,
    submissions_complete: bool,
    solved: list[SolvedProblem] | None = None,
) -> PlatformStatistics:
    """Statistics from the walked submission history.

    `submissions=None` means the history could not be fetched: counts stay None.
    On a partial walk only total_solved is filled; the other counts would
    masquerade as account totals.
    """
    if submissions is None:
        return PlatformStatistics()

    accepted_problems = {
        slug for s in submissions if is_accepted(s) and (slug := _challenge_slug(s))
    }
    if not submissions_complete:
        return PlatformStatistics(total_solved=len(accepted_problems))

    solved = solved if solved is not None else normalize_solved_problems(submissions)
    by_difficulty: dict[Difficulty, int] = defaultdict(int)
    topic_stats: dict[str, int] = defaultdict(int)
    for problem in solved:
        by_difficulty[problem.difficulty] += 1
        for topic in problem.topics:
            topic_stats[topic] += 1

    language_problems: dict[str, set[str]] = defaultdict(set)
    for submission in submissions:
        if is_accepted(submission):
            slug = _challenge_slug(submission)
            language = normalize_language(submission.language)
            if slug and language:
                language_problems[language].add(slug)

    return PlatformStatistics(
        total_solved=len(accepted_problems),
        easy_solved=by_difficulty[Difficulty.EASY],
        medium_solved=by_difficulty[Difficulty.MEDIUM],
        hard_solved=by_difficulty[Difficulty.HARD],
        total_submissions=len(submissions),
        accepted_submissions=sum(1 for s in submissions if is_accepted(s)),
        language_stats={lang: len(slugs) for lang, slugs in language_problems.items()},
        topic_stats=dict(topic_stats),
        contest=None,
    )


# ---- activity ------------------------------------------------------------------
def _current_streak(active_days: set[date], today: date) -> int:
    """Consecutive active UTC days ending today, or ending yesterday if today has
    no activity yet (so the streak isn't zeroed before the user has had a chance)."""
    day = today if today in active_days else today - timedelta(days=1)
    streak = 0
    while day in active_days:
        streak += 1
        day -= timedelta(days=1)
    return streak


def _calendar_from_days(days: Iterable[date], today: date | None = None) -> ActivityCalendar:
    daily: dict[date, int] = {}
    for day in days:
        daily[day] = daily.get(day, 0) + 1
    today = today or datetime.now(timezone.utc).date()
    return ActivityCalendar(
        active_years=sorted({day.year for day in daily}),
        current_streak=_current_streak(set(daily), today),
        total_active_days=len(daily),
        daily_counts=dict(sorted(daily.items())),
    )


def normalize_calendar(
    submissions: Iterable[HRSubmission], today: date | None = None
) -> ActivityCalendar:
    """Submissions (any verdict) per UTC day over the whole history."""
    days = [
        moment.date()
        for s in submissions
        if (moment := unix_to_datetime(s.created_at)) is not None
    ]
    return _calendar_from_days(days, today)


def activity_from_submissions(
    submissions: Iterable[Submission], today: date | None = None
) -> ActivityCalendar:
    """Per-UTC-day submission counts recomputed from normalized submissions."""
    days = [s.submitted_at.date() for s in submissions if s.submitted_at is not None]
    return _calendar_from_days(days, today)


# ---- merge (incremental crawls) ------------------------------------------------
def merge_submissions(
    previous: list[Submission], fresh: list[Submission]
) -> tuple[list[Submission], int]:
    """Union by submission_id, newest first. Returns (merged, added count)."""
    merged = {s.submission_id: s for s in previous}
    added = len({s.submission_id for s in fresh} - set(merged))
    for submission in fresh:
        merged[submission.submission_id] = submission
    out = sorted(merged.values(), key=lambda s: s.submitted_at or _EPOCH, reverse=True)
    return out, added


def merge_solved_problems(
    previous: list[SolvedProblem], fresh: list[SolvedProblem]
) -> tuple[list[SolvedProblem], list[str]]:
    """Merge fresh solved problems into previous solved problems.

    first_submitted_at is fixed forever: min(prev, fresh).
    last_submitted_at can only move forward: max(prev, fresh).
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
                    f"{pid}: first_submitted_at healed to the earlier accepted time {first.isoformat()}"
                )
        merged[pid] = problem.model_copy(
            update={
                "first_submitted_at": first,
                "last_submitted_at": max(
                    (t for t in (old.last_submitted_at, problem.last_submitted_at) if t),
                    default=None,
                ),
                "title": problem.title or old.title,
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

    `fresh` holds the re-fetched window (the whole stored UTC day and everything
    newer); lists are unioned by id and statistics/activity are recomputed over the
    merged set.
    """
    merged_submissions, added = merge_submissions(
        previous.recent_submissions, fresh.recent_submissions
    )
    merged_solved, merge_warnings = merge_solved_problems(
        previous.solved_problems, fresh.solved_problems
    )

    accepted = [s for s in merged_submissions if s.status == ACCEPTED_STATUS]
    by_difficulty: dict[Difficulty, int] = defaultdict(int)
    topic_stats: dict[str, int] = defaultdict(int)
    for problem in merged_solved:
        by_difficulty[problem.difficulty] += 1
        for topic in problem.topics:
            topic_stats[topic] += 1
    language_problems: dict[str, set[str]] = defaultdict(set)
    for submission in accepted:
        if submission.language:
            language_problems[submission.language].add(
                submission.problem_id or submission.problem_title
            )

    contest = (
        (fresh.statistics.contest if fresh.statistics else None)
        or (previous.statistics.contest if previous.statistics else None)
    )
    statistics = PlatformStatistics(
        total_solved=len(merged_solved),
        easy_solved=by_difficulty[Difficulty.EASY],
        medium_solved=by_difficulty[Difficulty.MEDIUM],
        hard_solved=by_difficulty[Difficulty.HARD],
        total_submissions=len(merged_submissions),
        accepted_submissions=len(accepted),
        language_stats={lang: len(slugs) for lang, slugs in language_problems.items()},
        topic_stats=dict(topic_stats),
        contest=contest,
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
            "activity": (
                activity_from_submissions(merged_submissions)
                if merged_submissions
                else (previous.activity or fresh.activity)
            ),
            "metadata": meta,
        }
    )
