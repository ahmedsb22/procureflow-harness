"""Domain-level errors with stable machine codes and HTTP mapping."""

from __future__ import annotations


class DomainError(Exception):
    def __init__(self, code: str, message: str, status: int = 422) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.status = status


class NotFoundError(DomainError):
    def __init__(self, code: str, message: str) -> None:
        super().__init__(code, message, 404)


class ConflictError(DomainError):
    def __init__(self, code: str, message: str) -> None:
        super().__init__(code, message, 409)


class ForbiddenError(DomainError):
    def __init__(self, code: str, message: str) -> None:
        super().__init__(code, message, 403)
