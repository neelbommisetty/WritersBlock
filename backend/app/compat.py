"""Compatibility helpers for runtime behavior across Python versions."""
from __future__ import annotations

import inspect
import sys
from functools import wraps
from typing import Any, ForwardRef

_PATCHED = False
_SENTINEL = object()


def _needs_forward_ref_patch() -> bool:
    """Return ``True`` when ``ForwardRef._evaluate`` needs a compatibility shim."""

    if sys.version_info < (3, 13):
        return False

    try:
        evaluate = ForwardRef._evaluate  # type: ignore[attr-defined]
    except AttributeError:
        return False

    try:
        signature = inspect.signature(evaluate)
    except (TypeError, ValueError):
        return False

    parameter = signature.parameters.get("recursive_guard")
    if parameter is None:
        return False

    # In Python 3.13 the ``recursive_guard`` parameter became required and
    # keyword-only.  Pydantic v1 still calls ``_evaluate`` with positional
    # arguments, so we only patch when the guard lacks a default value.
    return parameter.default is inspect._empty


def ensure_forward_ref_compatibility() -> None:
    """Patch ``typing.ForwardRef`` so Pydantic v1 works on Python 3.13."""

    global _PATCHED

    if _PATCHED or not _needs_forward_ref_patch():
        return

    original_evaluate = ForwardRef._evaluate  # type: ignore[attr-defined]

    @wraps(original_evaluate)
    def _evaluate(  # type: ignore[override]
        self: ForwardRef,  # type: ignore[type-arg]
        globalns: dict[str, Any] | None,
        localns: dict[str, Any] | None,
        *args: Any,
        **kwargs: Any,
    ) -> Any:
        remaining_args = list(args)
        recursive_guard = kwargs.pop("recursive_guard", _SENTINEL)

        if recursive_guard is _SENTINEL and remaining_args:
            recursive_guard = remaining_args.pop(0)

        if recursive_guard is _SENTINEL or recursive_guard is None:
            recursive_guard = set()

        return original_evaluate(
            self,
            globalns,
            localns,
            recursive_guard,
            *remaining_args,
            **kwargs,
        )

    ForwardRef._evaluate = _evaluate  # type: ignore[attr-defined]
    _PATCHED = True
