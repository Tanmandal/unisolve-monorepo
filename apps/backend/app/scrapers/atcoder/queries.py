"""AtCoder Problems API endpoints and parameter builders.

Public, unauthenticated API documented at https://kenkoooo.com/atcoder/#api.
Keep every endpoint here so it can be updated in one place.
"""

BASE_URL = "https://kenkoooo.com/atcoder"

USER_SUBMISSIONS = "/atcoder-api/v3/user/submissions"  # oldest first, up to 500
USER_AC_RANK = "/atcoder-api/v3/user/ac_rank"  # {"count", "rank"}
USER_STREAK_RANK = "/atcoder-api/v3/user/streak_rank"  # {"count", "rank"}

RESOURCE_CONTESTS = "/resources/contests.json"
RESOURCE_PROBLEMS = "/resources/problems.json"
RESOURCE_PROBLEM_MODELS = "/resources/problem-models.json"


def user_submissions_params(handle: str, from_second: int = 0) -> dict[str, str | int]:
    """Submissions with `epoch_second >= from_second` (inclusive), oldest first."""
    return {"user": handle, "from_second": from_second}


def user_ac_rank_params(handle: str) -> dict[str, str]:
    return {"user": handle}


def user_streak_rank_params(handle: str) -> dict[str, str]:
    return {"user": handle}
