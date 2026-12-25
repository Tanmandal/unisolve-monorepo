"""HackerRank-specific Pydantic models for API responses.

These validate the dicts produced by the routines in queries.py.
"""

from pydantic import BaseModel, ConfigDict


class _HRBase(BaseModel):
    model_config = ConfigDict(populate_by_name=True, extra="ignore")


class HRTopic(_HRBase):
    """Topic/resources for a challenge."""

    title: str
    slug: str


class HRChallenge(_HRBase):
    """Challenge metadata from the challenges API."""

    name: str
    slug: str
    difficulty_name: str | None = None  # "Easy", "Medium", "Hard"
    difficulty: float | None = None  # 0.3333 = Easy, 0.6667 = Medium, 1.0 = Hard
    difficulty_score: str | float | None = None
    max_score: float | None = None
    solved_count: int | None = None
    total_count: int | None = None
    success_ratio: float | None = None
    topics: list[HRTopic] = []


class HRBadgeCategory(_HRBase):
    """Badge category from the badges API."""

    badge_category: str | None = None
    badge_type: str | None = None
    badge_name: str | None = None
    total_stars: int | None = None
    total_points: int | None = None
    url: str | None = None
    solved: int | None = None
    total_challenges: int | None = None
    hacker_rank: int | None = None
    stars: int | None = None
    level: int | None = None
    current_points: float | None = None
    progress_to_next_star: float | None = None
    upcoming_level: int | None = None


class HROrchestrateMedalsSummary(_HRBase):
    """Orchestrate (contest) medals summary."""

    participated: bool = False
    has_medals: bool = False
    tiers: list[dict] = []  # not needed for now


class HRProfile(_HRBase):
    """Profile data from the profile API."""

    id: int
    username: str
    country: str | None = None
    level: int | str | None = None
    title: str | None = None
    created_at: str | int | None = None
    orchestrate_medals_summary: HROrchestrateMedalsSummary | None = None


class HRSubmission(_HRBase):
    """One submission from submissions API."""

    id: int
    challenge_id: int | None = None
    contest_id: int | None = None
    hacker_id: int | str | None = None
    status: str | None = None  # "Accepted", "Wrong Answer", etc.
    kind: str | None = None
    created_at: int  # Unix timestamp
    inserttime: int | None = None  # Unix timestamp; stable insert marker
    language: str | None = None
    status_code: int | None = None
    score: float | str | None = None
    challenge: dict | None = None  # contains "name", "slug"


class HRSubmissionsResponse(_HRBase):
    """Paginated submissions response."""

    models: list[HRSubmission] = []
    total: int = 0


class HRBadgesResponse(_HRBase):
    """Badges API response."""

    status: bool | str | None = None
    models: list[HRBadgeCategory] = []


class HRCertificate(_HRBase):
    """Certificate entry (may be empty list)."""

    id: str | None = None
    name: str | None = None


class HRCertificatesResponse(_HRBase):
    """Certificates API response."""

    data: list[HRCertificate] = []
