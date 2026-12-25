"""HackerRank client tests: fake HTTP session, no network."""

import pytest
from pydantic import SecretStr

from app.config import Settings
from app.scrapers.hackerrank.client import HackerRankClient
from app.scrapers.hackerrank.exceptions import (
    AuthenticationError,
    RateLimitedError,
    RequestError,
)


class FakeResponse:
    def __init__(
        self, status_code: int = 200, *, text: str = "", data=None, url: str = ""
    ):
        self.status_code = status_code
        self.text = text
        self._data = data
        self.url = url
        self.headers = {"content-type": "application/json"}

    def json(self):
        if self._data is None:
            raise ValueError("no json")
        return self._data


class FakeSession:
    def __init__(self, dashboard: FakeResponse):
        self.headers: dict[str, str] = {}
        self.dashboard = dashboard
        self.closed = False
        self.get_urls: list[str] = []

    async def get(self, url: str, **kwargs):
        self.get_urls.append(url)
        if url.endswith("/auth/login"):
            return FakeResponse(200, text='<meta name="csrf-token" content="tok">')
        return self.dashboard

    async def post(self, url: str, **kwargs):
        return FakeResponse(200, data={"csrf_token": "next"})

    async def close(self):
        self.closed = True


def make_client(dashboard: FakeResponse) -> tuple[HackerRankClient, FakeSession]:
    settings = Settings(
        _env_file=None,
        github_token=SecretStr("t"),
        hackerrank_username="tester",
        hackerrank_password=SecretStr("pw"),
    )
    client = HackerRankClient(settings=settings)
    session = FakeSession(dashboard)
    client._http = session
    return client, session


DASHBOARD_OK = FakeResponse(200, url="https://www.hackerrank.com/dashboard")


async def test_close_resets_authentication():
    client, session = make_client(DASHBOARD_OK)
    await client.login()
    assert client._authenticated is True

    await client.close()
    assert session.closed is True
    assert client._http is None
    assert client._authenticated is False
    with pytest.raises(AuthenticationError):
        await client.get_submissions_page(0)


async def test_dashboard_with_query_string_authenticates():
    client, _ = make_client(
        FakeResponse(200, url="https://www.hackerrank.com/dashboard?view=all")
    )

    await client.login()

    assert client._authenticated is True


@pytest.mark.parametrize("status", [403, 429, 503])
async def test_dashboard_rate_limit_is_not_bad_credentials(status):
    client, _ = make_client(FakeResponse(status))

    with pytest.raises(RateLimitedError):
        await client.login()

    assert client._authenticated is False


async def test_dashboard_server_error_is_a_request_error():
    client, _ = make_client(FakeResponse(500))

    with pytest.raises(RequestError):
        await client.login()

    assert client._authenticated is False


async def test_dashboard_login_redirect_rejects_credentials():
    client, _ = make_client(
        FakeResponse(200, url="https://www.hackerrank.com/auth/login")
    )

    with pytest.raises(AuthenticationError):
        await client.login()

    assert client._authenticated is False
