"""HackerRank adapter exceptions. Messages must never contain passwords or session cookies."""


class HackerRankError(Exception):
    """Base class for all HackerRank adapter errors."""


class ConfigurationError(HackerRankError):
    """Required configuration (username, credentials) is missing."""


class AuthenticationError(HackerRankError):
    """HackerRank rejected the login or session."""


class RequestError(HackerRankError):
    """Network failure, timeout or non-success HTTP status."""

    def __init__(self, message: str, status_code: int | None = None) -> None:
        super().__init__(message)
        self.status_code = status_code


class RateLimitedError(RequestError):
    """HTTP 429 or Akamai block (403)."""


class ResponseParsingError(HackerRankError):
    """The response was not JSON or did not have the expected structure."""