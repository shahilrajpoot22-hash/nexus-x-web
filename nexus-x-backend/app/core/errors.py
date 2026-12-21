from __future__ import annotations

from typing import Any


class NexusDomainError(Exception):
    """Base domain exception translated into structured JSON error responses."""

    status_code: int = 400
    code: str = "domain_error"

    def __init__(self, message: str, details: dict[str, Any] | None = None) -> None:
        super().__init__(message)
        self.message = message
        self.details = details or {}


class CycleDetectedError(NexusDomainError):
    status_code = 400
    code = "cycle_detected"


class InvalidGraphError(NexusDomainError):
    status_code = 400
    code = "invalid_graph"


class ResourceNotFoundError(NexusDomainError):
    status_code = 404
    code = "resource_not_found"


class InvalidCptError(NexusDomainError):
    status_code = 422
    code = "invalid_cpt"


class InvalidEvidenceError(NexusDomainError):
    status_code = 422
    code = "invalid_evidence"
