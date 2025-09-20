"""Compatibility helpers for runtime behavior across Python versions."""
from __future__ import annotations

import sys
from typing import ForwardRef

_PATCHED = False


def ensure_forward_ref_compatibility() -> None:
    """Patch ``typing.ForwardRef`` for Python 3.13 compatibility.

    Pydantic v1 expects :func:`ForwardRef._evaluate` to accept three arguments.
    Python 3.13 updated the typing implementation and now requires a
    ``recursive_guard`` argument.  When running under Python 3.13 with Pydantic
    v1 the import of FastAPI fails because the call signature no longer matches.

    This helper installs a thin compatibility shim that provides a default
    ``recursive_guard`` when it is omitted, allowing the existing dependency
    stack to function without modification.
    """

    global _PATCHED
    if _PATCHED or sys.version_info < (3, 13):
        return

    original_evaluate = ForwardRef._evaluate  # type: ignore[attr-defined]

    def _evaluate(  # type: ignore[override]
        self: ForwardRef,  # type: ignore[type-arg]
        globalns: dict[str, object] | None,
        localns: dict[str, object] | None,
        recursive_guard: set[object] | None = None,
        *args: object,
        **kwargs: object,
    ) -> object:
        if recursive_guard is None:
            recursive_guard = set()
        return original_evaluate(self, globalns, localns, recursive_guard, *args, **kwargs)

    ForwardRef._evaluate = _evaluate  # type: ignore[attr-defined]
    _PATCHED = True


ensure_forward_ref_compatibility()
