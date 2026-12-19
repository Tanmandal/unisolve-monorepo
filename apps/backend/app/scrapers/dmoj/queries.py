"""DMOJ API v2 queries. Thin functions over `DmojClient`; no orchestration.

Endpoints (docs.dmoj.ca/#/site/api):
  GET /user/<username>              -> {"object": {username, solved_problems, contests, ...}}
  GET /submissions?user=<username>  -> paginated list, OLDEST first, 1000/page, 1-indexed
  GET /problems?code=a&code=b       -> paginated problem metadata (names, types, group, points)
"""

from urllib.parse import quote

from pydantic import ValidationError

from app.scrapers.dmoj.client import DmojClient
from app.scrapers.dmoj.exceptions import (
    RequestError,
    ResponseParsingError,
    UserNotFoundError,
)
from app.scrapers.dmoj.models import PageMeta


def _objects(data: object, what: str) -> list[dict]:
    objects = data.get("objects") if isinstance(data, dict) else None
    if not isinstance(objects, list):
        raise ResponseParsingError(f"Unexpected DMOJ {what} response shape.")
    return [obj for obj in objects if isinstance(obj, dict)]


def _page_meta(data: object) -> PageMeta:
    """Validate the pagination header, translating pydantic errors to adapter errors."""
    try:
        return PageMeta.model_validate(data)
    except ValidationError as exc:
        raise ResponseParsingError("Unexpected DMOJ pagination metadata.") from exc


async def fetch_user(client: DmojClient, username: str) -> dict:
    try:
        data = await client.get(f"user/{quote(username, safe='')}")
    except RequestError as exc:
        # A 404 on this endpoint is the only place it means "no such user"; pages and
        # problem filters also return 404 for other reasons.
        if exc.status_code == 404:
            raise UserNotFoundError(str(exc)) from exc
        raise
    obj = data.get("object") if isinstance(data, dict) else None
    if not isinstance(obj, dict):
        raise ResponseParsingError(f"Unexpected DMOJ user response shape for {username}.")
    return obj


async def fetch_submissions_page(
    client: DmojClient, username: str, page: int
) -> tuple[list[dict], PageMeta]:
    """One page of submissions (oldest first) plus its pagination header."""
    data = await client.get("submissions", {"user": username, "page": page})
    return _objects(data, "submissions"), _page_meta(data)


async def fetch_problems(client: DmojClient, codes: list[str]) -> dict[str, dict]:
    """Problem metadata (name, types, group, points) for a batch of codes, keyed by code."""
    result: dict[str, dict] = {}
    page = 1
    while True:
        data = await client.get("problems", {"code": codes, "page": page})
        for obj in _objects(data, "problems"):
            if obj.get("code"):
                result[obj["code"]] = obj
        meta = _page_meta(data)
        if meta.total_pages is not None:
            if page >= meta.total_pages:
                return result
        elif not meta.has_more:
            # total_pages is the documented header; has_more is only a fallback.
            return result
        page += 1