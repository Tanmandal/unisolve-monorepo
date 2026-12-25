"""Every HackerRank URL the adapter uses, in one place.

The adapter reads HackerRank's own JSON endpoints (the same ones the website calls):
  * profile        /rest/contests/master/hackers/<handle>/profile   (public)
  * badges         /rest/hackers/<handle>/badges                    (public)
  * challenge      /rest/contests/master/challenges/<slug>          (public)
  * submissions    /rest/contests/master/submissions/               (session cookie)
Login uses /auth/login (CSRF meta tag) and /rest/auth/login.
All are undocumented and can change; keep URL knowledge here only.
"""

from urllib.parse import quote

BASE_URL = "https://www.hackerrank.com"

LOGIN_PAGE_PATH = "/auth/login"
LOGIN_API_PATH = "/rest/auth/login"
DASHBOARD_PATH = "/dashboard"
PROFILE_API_PATH = "/rest/contests/master/hackers/{handle}/profile"
BADGES_API_PATH = "/rest/hackers/{handle}/badges"
CHALLENGE_API_PATH = "/rest/contests/master/challenges/{slug}"
SUBMISSIONS_API_PATH = "/rest/contests/master/submissions/"

SUBMISSIONS_PAGE_URL = f"{BASE_URL}/submissions/all"


def _seg(value: str) -> str:
    return quote(value, safe="")


def profile_api_path(handle: str) -> str:
    return PROFILE_API_PATH.format(handle=_seg(handle))


def badges_api_path(handle: str) -> str:
    return BADGES_API_PATH.format(handle=_seg(handle))


def challenge_api_path(slug: str) -> str:
    return CHALLENGE_API_PATH.format(slug=_seg(slug))


def submissions_params(offset: int, limit: int = 100) -> dict[str, int]:
    return {"offset": offset, "limit": limit}


def profile_url(handle: str) -> str:
    return f"{BASE_URL}/profile/{_seg(handle)}"


def problem_url(slug: str) -> str:
    return f"{BASE_URL}/challenges/{_seg(slug)}/problem"
