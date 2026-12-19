"""HTTP transport for the DMOJ API v2. Contains no business logic.

The API is public, but DMOJ rate-limits it to 90 requests per minute and blocks
offenders with a captcha for days. Successful responses carry no rate-limit
headers (no X-RateLimit-* or Retry-After): the envelope's `fetched` timestamp is the
time the request was made, not a quota reset. So the client enforces the budget
itself: request starts are spaced to at most 60 per minute (well under the 90 cap),
concurrency is bounded, and 429 responses are retried with exponential backoff,
honouring `Retry-After` when a proxy happens to send one.

An optional API token (generated on the DMOJ Edit profile page) is sent as
`Authorization: Bearer <token>`; it identifies requests as the account instead of
an anonymous client. If DMOJ rejects the token (a typo or a regenerated token), the
client drops it, records a warning, and retries unauthenticated, so a stale token
never fails a refresh.

Envelope:

    {"api_version": "2.0", "method": "get", "fetched": "...",
     "data": {...}}                  # success
    {"api_version": "2.0", "method": "get", "fetched": "...",
     "error": {"code": 404, "message": "page/object not found"}}   # failure
"""

import asyncio
import re
import time
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from typing import Any

import httpx

from app.config import Settings, get_settings
from app.scrapers.dmoj.exceptions import (
    APIError,
    RateLimitedError,
    RequestError,
    ResponseParsingError,
)

DMOJ_BASE_URL = "https://dmoj.ca"
API_BASE_URL = f"{DMOJ_BASE_URL}/api/v2"

_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 Chrome/130.0.0.0 Safari/537.36"
    ),
    "Accept": "application/json",
}
_MAX_REQUESTS_PER_MINUTE = 60  # DMOJ's documented cap is 90/min; stay well below it
_MIN_INTERVAL = 60.0 / _MAX_REQUESTS_PER_MINUTE
_MAX_RETRY_AFTER = 300.0  # seconds; ignore absurd Retry-After values
_TOKEN_PATTERN = re.compile(r"^[A-Za-z0-9_-]{48}$")


def _parse_retry_after(response: httpx.Response) -> float | None:
    """Seconds requested by a `Retry-After` header (delta or HTTP date), if any."""
    raw = response.headers.get("retry-after")
    if not raw:
        return None
    try:
        seconds = float(raw)
    except ValueError:
        try:
            when = parsedate_to_datetime(raw)
        except (TypeError, ValueError):
            return None
        if when.tzinfo is None:
            when = when.replace(tzinfo=timezone.utc)
        seconds = (when - datetime.now(timezone.utc)).total_seconds()
    return min(max(seconds, 0.0), _MAX_RETRY_AFTER)


class DmojClient:
    def __init__(
        self,
        settings: Settings | None = None,
        *,
        transport: httpx.AsyncBaseTransport | None = None,
        min_interval: float = _MIN_INTERVAL,
        max_retries: int = 2,
        retry_delay: float = 2.0,
        max_concurrency: int = 4,
    ) -> None:
        self.settings = settings or get_settings()
        headers = dict(_HEADERS)
        token = (
            self.settings.dmoj_token.get_secret_value().strip()
            if self.settings.dmoj_token is not None
            else ""
        )
        self.warnings: list[str] = []
        if token and not _TOKEN_PATTERN.fullmatch(token):
            # A malformed token must not fail the refresh: fall back to the public API.
            self.warnings.append(
                "DMOJ_TOKEN is not a valid DMOJ API token; continued with the public API."
            )
            token = ""
        if token:
            headers["Authorization"] = f"Bearer {token}"
        self._token = token
        self._http = httpx.AsyncClient(
            base_url=API_BASE_URL + "/",
            timeout=httpx.Timeout(self.settings.request_timeout),
            headers=headers,
            transport=transport,
        )
        self._min_interval = min_interval
        self._max_retries = max_retries
        self._retry_delay = retry_delay
        self._lock = asyncio.Lock()
        self._semaphore = asyncio.Semaphore(max(1, max_concurrency))
        self._next_allowed = 0.0

    async def __aenter__(self) -> "DmojClient":
        return self

    async def __aexit__(self, *exc_info: object) -> None:
        await self.close()

    async def close(self) -> None:
        await self._http.aclose()

    def _disable_token(self) -> None:
        """Drop the configured token: DMOJ rejected it and the public API still works."""
        self._token = ""
        self._http.headers.pop("Authorization", None)
        self._http.headers.pop("authorization", None)

    async def _throttle(self) -> None:
        """Space request starts at least `min_interval` seconds apart."""
        async with self._lock:
            wait = self._next_allowed - time.monotonic()
            if wait > 0:
                await asyncio.sleep(wait)
            self._next_allowed = time.monotonic() + self._min_interval

    async def get(self, path: str, params: dict[str, Any] | None = None) -> Any:
        """GET an API path and return its `data` object.

        Retries only rate-limited replies (HTTP 429); every other error is raised
        at once. A 429 applies to the client, not just this request, so the
        throttle's next-allowed time is pushed past the cooldown before sleeping:
        concurrently gathered callers then wait it out in `_throttle` instead of
        firing during the cooldown.
        """
        for attempt in range(self._max_retries + 1):
            try:
                return await self._request(path, params)
            except RateLimitedError as exc:
                if attempt == self._max_retries:
                    raise
                delay = self._retry_delay * (2**attempt)
                if exc.retry_after is not None:
                    delay = max(delay, exc.retry_after)
                async with self._lock:
                    self._next_allowed = max(self._next_allowed, time.monotonic() + delay)
                await asyncio.sleep(delay)
        raise AssertionError("unreachable")  # pragma: no cover

    async def _request(self, path: str, params: dict[str, Any] | None) -> Any:
        retried_without_token = False
        while True:
            async with self._semaphore:
                await self._throttle()
                try:
                    response = await self._http.get(path, params=params)
                except httpx.TimeoutException as exc:
                    raise RequestError("DMOJ request timed out.") from exc
                except httpx.HTTPError as exc:
                    raise RequestError(f"DMOJ request failed ({type(exc).__name__}).") from exc

                status = response.status_code

                if status == 429:
                    raise RateLimitedError(
                        "DMOJ rate limit reached (HTTP 429).",
                        status_code=status,
                        retry_after=_parse_retry_after(response),
                    )

                try:
                    payload = response.json()
                except ValueError:
                    payload = None

                if status in (400, 401) and not isinstance(payload, dict):
                    text = response.text.strip()
                    if (
                        text.lower() in ("invalid authorization header", "invalid token")
                        and not retried_without_token
                    ):
                        # The token is wrong or was revoked. The public API needs none,
                        # so drop it, record a warning, and repeat this request
                        # unauthenticated rather than failing the refresh.
                        self._disable_token()
                        warning = (
                            f"DMOJ rejected the configured API token "
                            f"(HTTP {status}: {text}); continued with the public API."
                        )
                        if warning not in self.warnings:
                            self.warnings.append(warning)
                        retried_without_token = True
                        continue

            if isinstance(payload, dict) and isinstance(payload.get("error"), dict):
                err = payload["error"]
                code = err.get("code", status)
                message = str(err.get("message") or f"HTTP {code}")
                if code == 404:
                    # Not necessarily a missing user: also returned for missing pages.
                    # queries.fetch_user() translates this to UserNotFoundError.
                    raise RequestError(f"DMOJ not found: {message}", status_code=404)
                if code == 429:
                    raise RateLimitedError(
                        f"DMOJ rate limit: {message}",
                        status_code=429,
                        retry_after=_parse_retry_after(response),
                    )
                raise APIError(f"DMOJ API error: {message[:300]}", code=code)

            if status >= 400:
                raise RequestError(f"DMOJ returned HTTP {status}.", status_code=status)

            if not isinstance(payload, dict):
                raise ResponseParsingError("DMOJ response was not a JSON object.")

            if "error" in payload:
                raise APIError(f"DMOJ API error: {str(payload['error'])[:300]}")

            if "data" not in payload:
                raise ResponseParsingError("DMOJ response had no data.")

            return payload["data"]
