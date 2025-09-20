"""Application package providing FastAPI services."""

from .compat import ensure_forward_ref_compatibility

ensure_forward_ref_compatibility()

__all__ = ["ensure_forward_ref_compatibility"]
