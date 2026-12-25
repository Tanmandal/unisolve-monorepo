"""HTTP transport for HackerRank. Contains no business logic.

HackerRank sits behind Akamai, which answers plain clients with HTTP 403, so the
transport uses curl_cffi with Chrome TLS/HTTP2 impersonation. Profile, badges and
challenge endpoints are public; submissions need the session created by `login`
(GET the login page for its CSRF meta tag + cookies, POST the credentials JSON).

Concurrent calls are capped by a semaphore (`hackerrank_concurrency`), and
rate-limited replies (429/503, or a 403 on a public call) are retried with backoff.
Messages never contain the password, CSRF token or session cookies.
"""

import asyncio
import re
from typing import Any
from urllib.parse import urlsplit

from curl_cffi import requests as curl_requests

from app.config import Settings, get_settings
from app.scrapers.hackerrank import queries
from app.scrapers.hackerrank.exceptions import (
    AuthenticationError,
    ConfigurationError,
    RateLimitedError,
    RequestError,
    ResponseParsingError,
)

_ACCEPT_JSON = {
    "accept": "application/json, text/plain, */*",
    "accept-language": "en-US,en;q=0.9",
}
_LOGIN_PAGE_HEADERS = {
    "accept": (
        "text/html,application/xhtml+xml,application/xml;q=0.9,"
        "image/avif,image/webp,*/*;q=0.8"
    ),
    "accept-language": "en-US,en;q=0.9",
    "sec-fetch-dest": "document",
    "sec-fetch-mode": "navigate",
    "sec-fetch-site": "none",
}

_CSRF_META_RE = re.compile(r'<meta[^>]*name=["\']csrf-token["\'][^>]*>', re.IGNORECASE)
_CONTENT_ATTR_RE = re.compile(r'content=["\']([^"\']+)["\']', re.IGNORECASE)

# 403 is included because Akamai blocks are sometimes served as 403.
_RATE_LIMIT_STATUSES = (403, 429, 503)


def extract_csrf_token(html: str) -> str | None:
    """The CSRF token from the login page's <meta name="csrf-token"> tag."""
    tag = _CSRF_META_RE.search(html)
    if not tag:
        return None
    content = _CONTENT_ATTR_RE.search(tag.group(0))
    return content.group(1) if content else None


def _request_error(exc: BaseException, action: str = "request") -> RequestError:
    if "timed out" in str(exc).lower():
        return RequestError(f"HackerRank {action} timed out.")
    return RequestError(f"HackerRank {action} failed ({type(exc).__name__}).")


class HackerRankClient:
    def __init__(self, settings: Settings | None = None) -> None:
        self.settings = settings or get_settings()
        self._concurrency = max(1, self.settings.hackerrank_concurrency)
        self._sem = asyncio.Semaphore(self._concurrency)
        self._http: curl_requests.AsyncSession | None = None
        self._authenticated = False
        self._max_retries = 2
        self._retry_delay = 1.0

    def _session(self) -> curl_requests.AsyncSession:
        # Created lazily so constructing the adapter never touches an event loop.
        if self._http is None:
            self._http = curl_requests.AsyncSession(
                impersonate="chrome",
                timeout=self.settings.request_timeout,
                max_clients=max(10, self._concurrency),
            )
        return self._http

    async def __aenter__(self) -> "HackerRankClient":
        return self

    async def __aexit__(self, *exc_info: object) -> None:
        await self.close()

    async def close(self) -> None:
        if self._http is not None:
            await self._http.close()
            self._http = None
        self._authenticated = False  # the session cookies are gone with _http

    # ---- login ------------------------------------------------------------------
    async def login(self, username: str | None = None) -> None:
        """Open a session: CSRF token + cookies from /auth/login, then POST credentials."""
        username = username or self.settings.hackerrank_username
        if not username or not self.settings.has_hackerrank_credentials:
            raise ConfigurationError(
                "This request needs HackerRank credentials. Set HACKERRANK_USERNAME "
                "and HACKERRANK_PASSWORD in the root .env file."
            )
        if self._authenticated:
            return  # the login page redirects once a session exists (no CSRF token)
        password = self.settings.hackerrank_password.get_secret_value()  # type: ignore[union-attr]
        session = self._session()

        async with self._sem:
            try:
                page = await session.get(
                    queries.BASE_URL + queries.LOGIN_PAGE_PATH, headers=_LOGIN_PAGE_HEADERS
                )
            except curl_requests.RequestsError as exc:
                raise _request_error(exc) from exc
        if page.status_code in _RATE_LIMIT_STATUSES:
            raise RateLimitedError(
                f"HackerRank login page rate limit or block (HTTP {page.status_code}).",
                status_code=page.status_code,
            )
        if page.status_code != 200:
            raise RequestError(
                f"HackerRank login page returned HTTP {page.status_code}.",
                status_code=page.status_code,
            )
        csrf = extract_csrf_token(page.text)
        if not csrf:
            raise ResponseParsingError("HackerRank login page did not contain a CSRF token.")

        async with self._sem:
            try:
                response = await session.post(
                    queries.BASE_URL + queries.LOGIN_API_PATH,
                    json={
                        "fallback": False,
                        "login": username,
                        "password": password,
                        "remember_me": False,
                    },
                    headers={
                        **_ACCEPT_JSON,
                        "content-type": "application/json",
                        "origin": queries.BASE_URL,
                        "referer": f"{queries.BASE_URL}{queries.DASHBOARD_PATH}",
                        "x-csrf-token": csrf,
                        "sec-fetch-dest": "empty",
                        "sec-fetch-mode": "cors",
                        "sec-fetch-site": "same-origin",
                    },
                )
            except curl_requests.RequestsError as exc:
                raise _request_error(exc, "login") from exc

        if response.status_code == 401:
            raise AuthenticationError(
                "HackerRank rejected the login; check HACKERRANK_USERNAME and HACKERRANK_PASSWORD."
            )
        if response.status_code in _RATE_LIMIT_STATUSES:
            raise RateLimitedError(
                f"HackerRank login rate limit or block (HTTP {response.status_code}).",
                status_code=response.status_code,
            )
        if response.status_code != 200:
            raise RequestError(
                f"HackerRank login returned HTTP {response.status_code}.",
                status_code=response.status_code,
            )

        try:
            data = response.json()
        except ValueError:
            data = {}
        if isinstance(data, dict):
            if data.get("error") or data.get("status") is False:
                raise AuthenticationError(
                    "HackerRank rejected the login; check HACKERRANK_USERNAME and HACKERRANK_PASSWORD."
                )
            token = data.get("csrf_token")
            if token:
                session.headers["x-csrf-token"] = token

        # Verify the session actually stuck (HackerRank can answer 200 on a failed login).
        async with self._sem:
            try:
                dashboard = await session.get(
                    queries.BASE_URL + queries.DASHBOARD_PATH,
                    headers={
                        "accept": (
                            "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8"
                        ),
                        "referer": f"{queries.BASE_URL}{queries.LOGIN_PAGE_PATH}",
                        "sec-fetch-dest": "document",
                        "sec-fetch-mode": "navigate",
                        "sec-fetch-site": "same-origin",
                    },
                )
            except curl_requests.RequestsError as exc:
                raise _request_error(exc, "login") from exc
        if dashboard.status_code in _RATE_LIMIT_STATUSES:
            raise RateLimitedError(
                f"HackerRank dashboard check rate limit or block "
                f"(HTTP {dashboard.status_code}).",
                status_code=dashboard.status_code,
            )
        if dashboard.status_code != 200:
            raise RequestError(
                f"HackerRank dashboard check returned HTTP {dashboard.status_code}.",
                status_code=dashboard.status_code,
            )
        final_path = urlsplit(str(getattr(dashboard, "url", ""))).path.rstrip("/")
        if "auth/login" in final_path or not final_path.endswith(queries.DASHBOARD_PATH):
            raise AuthenticationError(
                "HackerRank rejected the login; check HACKERRANK_USERNAME and HACKERRANK_PASSWORD."
            )
        self._authenticated = True

    # ---- plumbing ---------------------------------------------------------------
    async def _get_json(
        self,
        path: str,
        params: dict[str, Any] | None = None,
        *,
        authenticated: bool = False,
        headers: dict[str, str] | None = None,
    ) -> Any:
        for attempt in range(self._max_retries + 1):
            try:
                return await self._get_json_once(
                    path, params, authenticated=authenticated, headers=headers
                )
            except RateLimitedError:
                if attempt == self._max_retries:
                    raise
                await asyncio.sleep(self._retry_delay * (2**attempt))
        raise AssertionError("unreachable")  # pragma: no cover

    async def _get_json_once(
        self,
        path: str,
        params: dict[str, Any] | None,
        *,
        authenticated: bool,
        headers: dict[str, str] | None,
    ) -> Any:
        merged_headers = {**_ACCEPT_JSON, **(headers or {})}
        session = self._session()
        async with self._sem:
            try:
                response = await session.get(
                    queries.BASE_URL + path, params=params, headers=merged_headers
                )
            except curl_requests.RequestsError as exc:
                raise _request_error(exc) from exc

        status = response.status_code
        if authenticated:
            if status in (401, 403):
                raise AuthenticationError(
                    "HackerRank rejected the session; check HACKERRANK_USERNAME and HACKERRANK_PASSWORD."
                )
            if status in (429, 503):
                raise RateLimitedError(
                    f"HackerRank rate limit or outage (HTTP {status}).", status_code=status
                )
            if status >= 400:
                raise RequestError(f"HackerRank returned HTTP {status}.", status_code=status)
            try:
                if "json" not in (response.headers.get("content-type") or "").lower():
                    raise ValueError("non-JSON response")
                return response.json()
            except ValueError as exc:
                raise AuthenticationError(
                    "HackerRank session was rejected or expired."
                ) from exc

        if status in _RATE_LIMIT_STATUSES:
            raise RateLimitedError(
                f"HackerRank rate limit or block (HTTP {status}).", status_code=status
            )
        if status >= 400:
            raise RequestError(f"HackerRank returned HTTP {status}.", status_code=status)
        try:
            return response.json()
        except ValueError as exc:
            raise ResponseParsingError("HackerRank response was not JSON.") from exc

    # ---- public calls -----------------------------------------------------------
    async def get_profile(self, handle: str) -> Any:
        return await self._get_json(queries.profile_api_path(handle))

    async def get_badges(self, handle: str) -> Any:
        return await self._get_json(queries.badges_api_path(handle))

    async def get_challenge(self, slug: str) -> Any:
        return await self._get_json(queries.challenge_api_path(slug))

    # ---- authenticated calls ----------------------------------------------------
    async def get_submissions_page(self, offset: int, limit: int = 100) -> Any:
        if not self._authenticated:
            raise AuthenticationError(
                "HackerRank submissions need a logged-in session; call login() first."
            )
        return await self._get_json(
            queries.SUBMISSIONS_API_PATH,
            queries.submissions_params(offset, limit),
            authenticated=True,
            headers={"referer": queries.SUBMISSIONS_PAGE_URL},
        )
