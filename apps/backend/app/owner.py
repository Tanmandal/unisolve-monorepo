"""Loads the public owner details: profile.json at the repo root, then PROFILE_* env overrides.

profile.json is public data and is committed to the repository, so a deployment (e.g. Vercel,
even from a private repo) builds from it with nothing extra to configure. A PROFILE_* env
variable, when set, wins over the same field in the file.
"""

import json
import logging
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

from app.config import Settings
from app.models.owner import OwnerLinks, OwnerProfile

logger = logging.getLogger(__name__)


def _text(value: object) -> str | None:
    """Trimmed text, or None when blank or not a string."""
    if not isinstance(value, str):
        return None
    value = value.strip()
    return value or None


def _http_url(value: object, field: str) -> str | None:
    """A trimmed http(s) URL, or None. Anything else (e.g. javascript:) is dropped so the
    frontend can never be handed an unsafe link; a typo never breaks the whole response."""
    url = _text(value)
    if url is None:
        return None
    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        logger.warning("Ignoring %s: it is not an http(s) URL.", field)
        return None
    return url


def _year(value: object) -> int | None:
    return value if isinstance(value, int) and not isinstance(value, bool) else None


def _read_file(path: Path) -> dict[str, Any]:
    """The JSON object in `path`; {} when it is missing, unreadable or not an object."""
    try:
        text = path.read_text(encoding="utf-8")
    except FileNotFoundError:
        return {}
    except OSError as exc:
        logger.warning("Could not read %s: %s", path, exc)
        return {}
    try:
        raw = json.loads(text)
    except ValueError:
        logger.warning("%s is not valid JSON; ignoring it.", path)
        return {}
    if not isinstance(raw, dict):
        logger.warning("%s must contain a JSON object; ignoring it.", path)
        return {}
    return raw


def load_owner_profile(settings: Settings) -> OwnerProfile | None:
    """Public owner details, or None when nothing has been filled in."""
    raw = _read_file(Path(settings.profile_file))
    file_links = raw.get("links")
    if not isinstance(file_links, dict):
        file_links = {}

    github_user = _text(settings.github_username)

    avatar_url = _http_url(settings.profile_avatar_url or raw.get("avatar_url"), "avatar_url")
    github_url = _http_url(settings.profile_github_url or file_links.get("github"), "links.github")
    if github_user:
        # Fall back to the public GitHub avatar/profile, so GITHUB_USERNAME alone is enough.
        avatar_url = avatar_url or f"https://github.com/{github_user}.png"
        github_url = github_url or f"https://github.com/{github_user}"

    owner = OwnerProfile(
        name=_text(settings.profile_name) or _text(raw.get("name")),
        username=_text(settings.profile_username) or _text(raw.get("username")),
        headline=_text(settings.profile_headline) or _text(raw.get("headline")),
        bio=_text(settings.profile_bio) or _text(raw.get("bio")),
        avatar_url=avatar_url,
        banner_url=_http_url(settings.profile_banner_url or raw.get("banner_url"), "banner_url"),
        location=_text(settings.profile_location) or _text(raw.get("location")),
        organization=_text(settings.profile_organization) or _text(raw.get("organization")),
        joined_year=settings.profile_joined_year or _year(raw.get("joined_year")),
        links=OwnerLinks(
            github=github_url,
            linkedin=_http_url(
                settings.profile_linkedin_url or file_links.get("linkedin"), "links.linkedin"
            ),
            youtube=_http_url(
                settings.profile_youtube_url or file_links.get("youtube"), "links.youtube"
            ),
            portfolio=_http_url(
                settings.profile_portfolio_url or file_links.get("portfolio"), "links.portfolio"
            ),
        ),
    )
    return owner if owner.model_dump(exclude_none=True) != {"links": {}} else None
