"""Models mirroring AtCoder API responses (not the common models)."""

from pydantic import BaseModel, ConfigDict


class _ATCODER(BaseModel):
    model_config = ConfigDict(populate_by_name=True, extra="ignore")


# ---- user/submissions --------------------------------------------------------
class ATSubmission(_ATCODER):
    id: int
    epoch_second: int
    problem_id: str
    contest_id: str
    user_id: str | None = None
    language: str | None = None
    point: float | None = None
    length: int | None = None
    result: str | None = None  # AC, WA, TLE, ... (absent while judging)
    execution_time: int | None = None


# ---- user/ac_rank and user/streak_rank ---------------------------------------
class ATRank(_ATCODER):
    count: int
    rank: int


# ---- resources ---------------------------------------------------------------
class ATContest(_ATCODER):
    id: str
    start_epoch_second: int
    duration_second: int
    title: str | None = None
    rate_change: str | None = None


class ATProblem(_ATCODER):
    id: str
    contest_id: str
    problem_index: str | None = None
    name: str | None = None
    title: str | None = None


class ATProblemModel(_ATCODER):
    difficulty: float | None = None
    is_experimental: bool | None = None
