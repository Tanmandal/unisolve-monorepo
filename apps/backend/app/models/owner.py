"""Public details about the profile owner. Platform-independent and safe to publish."""

from pydantic import BaseModel, Field


class OwnerLinks(BaseModel):
    github: str | None = None
    linkedin: str | None = None
    youtube: str | None = None
    portfolio: str | None = None


class OwnerProfile(BaseModel):
    """Every field is optional. Stored as profile.json in the snapshot Gist and returned by
    GET /api/profile, so it must never hold anything private."""

    name: str | None = None
    username: str | None = None
    headline: str | None = None
    bio: str | None = None
    avatar_url: str | None = None
    banner_url: str | None = None  # optional wide image behind the profile header
    location: str | None = None
    organization: str | None = None
    joined_year: int | None = None
    links: OwnerLinks = Field(default_factory=OwnerLinks)
