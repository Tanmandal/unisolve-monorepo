"""AtCoder adapter exceptions. The public API needs no credentials."""


class AtCoderError(Exception):
    """Base class for all AtCoder adapter errors."""


class ConfigurationError(AtCoderError):
    """Required configuration (username) is missing."""


class RequestError(AtCoderError):
    """Network failure, timeout or non-success HTTP status."""

    def __init__(self, message: str, status_code: int | None = None) -> None:
        super().__init__(message)
        self.status_code = status_code


class RateLimitedError(RequestError):
    """HTTP 403/429/503 rate limit or block."""


class APIError(AtCoderError):
    """The reply carried an error other than a missing user."""

    def __init__(self, message: str, comment: str | None = None) -> None:
        super().__init__(message)
        self.comment = comment


class ResponseParsingError(AtCoderError):
    """The response was not valid JSON or did not match the expected shape."""


class UserNotFoundError(AtCoderError):
    """No AtCoder user with the requested handle."""
