"""DMOJ adapter exceptions. The public API needs no credentials, so there is
no authentication error here."""


class DmojError(Exception):
    """Base class for all DMOJ adapter errors."""


class ConfigurationError(DmojError):
    """Required configuration (username) is missing."""


class RequestError(DmojError):
    """Network failure, timeout or non-success HTTP status."""

    def __init__(self, message: str, status_code: int | None = None) -> None:
        super().__init__(message)
        self.status_code = status_code


class RateLimitedError(RequestError):
    """HTTP 429 or a captcha block."""

    def __init__(
        self,
        message: str,
        status_code: int | None = None,
        retry_after: float | None = None,
    ) -> None:
        super().__init__(message, status_code=status_code)
        self.retry_after = retry_after


class APIError(DmojError):
    """The API returned an error envelope."""

    def __init__(self, message: str, code: int | None = None) -> None:
        super().__init__(message)
        self.code = code


class ResponseParsingError(DmojError):
    """The response was not valid JSON or did not match the expected shape."""


class UserNotFoundError(DmojError):
    """No DMOJ user with the requested username."""
