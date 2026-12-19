"""Models mirroring the DMOJ API v2 responses (not the common models).

The client unwraps the `{"api_version", "method", "fetched", "data"}` envelope, so
these models describe the objects inside `data`.
"""

from pydantic import BaseModel, ConfigDict, Field


class _Dmoj(BaseModel):
    model_config = ConfigDict(extra="ignore")


class DmojContest(_Dmoj):
    key: str
    score: float | None = None
    rating: float | None = None  # None for unrated participations
    raw_rating: float | None = None
    performance: float | None = None


class DmojUser(_Dmoj):
    username: str
    id: int | None = None
    points: float | None = None
    problem_count: int | None = None
    solved_problems: list[str] = Field(default_factory=list)
    rating: float | None = None
    contests: list[DmojContest] = Field(default_factory=list)


class DmojSubmission(_Dmoj):
    id: int
    problem: str
    user: str
    date: str  # ISO 8601, e.g. "2017-01-24T17:05:34+00:00"
    language: str | None = None
    result: str | None = None  # AC, WA, TLE, CE, ... (absent while judging)
    points: float | None = None


class DmojProblem(_Dmoj):
    code: str
    name: str
    types: list[str] = Field(default_factory=list)
    group: str | None = None
    points: float | None = None
    partial: bool | None = None


class PageMeta(_Dmoj):
    """The pagination header every list endpoint returns."""

    current_object_count: int | None = None
    objects_per_page: int | None = None
    page_index: int | None = None
    total_objects: int | None = None
    total_pages: int | None = None
    has_more: bool = False
