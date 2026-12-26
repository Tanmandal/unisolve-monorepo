"""HTTP transport for the AtCoder Problems API using curl_cffi.

Contains no business logic. Every request goes through a ~1 request/second
throttle and uses a randomly chosen browser/device impersonation (curl_cffi
TLS/HTTP2 fingerprint) with `Accept-Encoding: gzip`. Rate-limited replies are
retried a bounded number of times with backoff.
"""

import asyncio
import random
import time
from typing import Any
from urllib.parse import quote

from curl_cffi import requests as curl_requests

from app.config import Settings, get_settings
from app.scrapers.atcoder.exceptions import (
    APIError,
    RateLimitedError,
    RequestError,
    ResponseParsingError,
    UserNotFoundError,
)
from app.scrapers.atcoder.queries import BASE_URL

# Desktop and mobile browser/device signatures tested against the API.
_IMPERSONATIONS = (
    "chrome",
    "chrome136",
    "chrome_android",
    "chrome131_android",
    "edge",
    "safari",
    "safari_ios",
    "safari184_ios",
    "safari260_ios",
    "firefox",
    "firefox155",
)

_HEADERS = {
    "Accept": "application/json",
    "Accept-Encoding": "gzip",
}

_HTML_HEADERS = {
    "Accept": "text/html,application/xhtml+xml",
    "Accept-Encoding": "gzip",
}

_PROFILE_BASE_URL = "https://atcoder.jp"

# HTTP statuses that mean "slow down" or "blocked".
_RATE_LIMIT_STATUSES = (403, 429, 503)


def _request_error(exc: BaseException, action: str = "request") -> RequestError:
    if "timed out" in str(exc).lower():
        return RequestError(f"AtCoder {action} timed out.")
    return RequestError(f"AtCoder {action} failed ({type(exc).__name__}).")


class AtCoderClient:
    def __init__(
        self,
        settings: Settings | None = None,
        *,
        min_interval: float = 1.0,
        max_retries: int = 2,
        retry_delay: float = 1.0,
    ) -> None:
        self.settings = settings or get_settings()
        self._min_interval = min_interval
        self._max_retries = max_retries
        self._retry_delay = retry_delay
        self._lock = asyncio.Lock()
        self._next_allowed = 0.0
        self._http: curl_requests.AsyncSession | None = None

    def _session(self) -> curl_requests.AsyncSession:
        # Created lazily so constructing the adapter never touches an event loop.
        if self._http is None:
            self._http = curl_requests.AsyncSession(timeout=self.settings.request_timeout)
        return self._http

    async def __aenter__(self) -> "AtCoderClient":
        return self

    async def __aexit__(self, *exc_info: object) -> None:
        await self.close()

    async def close(self) -> None:
        if self._http is not None:
            await self._http.close()
            self._http = None

    async def _throttle(self) -> None:
        """Space request starts at least `min_interval` seconds apart."""
        async with self._lock:
            wait = self._next_allowed - time.monotonic()
            if wait > 0:
                await asyncio.sleep(wait)
            self._next_allowed = time.monotonic() + self._min_interval

    async def _get(
        self,
        url: str,
        params: dict[str, Any] | None = None,
        *,
        headers: dict[str, str] | None = None,
    ):
        """Send a throttled GET, retrying only rate-limited replies."""
        for attempt in range(self._max_retries + 1):
            await self._throttle()
            session = self._session()
            impersonate = random.choice(_IMPERSONATIONS)
            try:
                response = await session.get(
                    url,
                    params=params,
                    headers=headers or _HEADERS,
                    impersonate=impersonate,
                )
            except curl_requests.RequestsError as exc:
                raise _request_error(exc) from exc

            status = response.status_code
            if status in _RATE_LIMIT_STATUSES:
                if attempt == self._max_retries:
                    raise RateLimitedError(
                        f"AtCoder rate limit or outage (HTTP {status}).",
                        status_code=status,
                    )
                await asyncio.sleep(self._retry_delay * (2**attempt))
                continue
            return response
        raise AssertionError("unreachable")  # pragma: no cover

    async def execute(
        self, path: str, params: dict[str, Any] | None = None
    ) -> Any:
        """Call an API path and return its parsed JSON body."""
        response = await self._get(BASE_URL + path, params)
        status = response.status_code
        try:
            payload = response.json()
        except ValueError:
            payload = None

        if status == 404:
            error = payload.get("error") if isinstance(payload, dict) else None
            if error is not None and "not found" in str(error).lower():
                raise UserNotFoundError("AtCoder user was not found.")
            raise RequestError(f"AtCoder returned HTTP {status}.", status_code=status)
        if status >= 400:
            raise RequestError(f"AtCoder returned HTTP {status}.", status_code=status)

        if isinstance(payload, dict) and "error" in payload:
            message = str(payload.get("error") or "")
            if "not found" in message.lower():
                raise UserNotFoundError("AtCoder user was not found.")
            raise APIError(f"AtCoder API error: {message[:300]}", message)
        if payload is None:
            raise ResponseParsingError("AtCoder response was not valid JSON.")
        return payload

    async def user_exists(self, handle: str) -> bool:
        """Check the public AtCoder profile page.

        kenkoooo's rank endpoints return 404 both for nonexistent users and for
        real users with no accepted submissions, so this distinguishes them.
        """
        url = f"{_PROFILE_BASE_URL}/users/{quote(handle, safe='')}"
        response = await self._get(url, headers=_HTML_HEADERS)
        status = response.status_code
        if status == 404:
            return False
        if status >= 400:
            raise RequestError(f"AtCoder returned HTTP {status}.", status_code=status)
        return True
