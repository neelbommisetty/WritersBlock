from __future__ import annotations

from dataclasses import dataclass
from functools import lru_cache
from typing import Any, Optional

import jwt
from jwt import InvalidTokenError, PyJWKClient

from ..config import get_settings


class SupabaseAuthError(Exception):
    """Raised when Supabase token validation fails."""


@dataclass
class SupabaseIdentity:
    subject: str
    email: Optional[str]
    metadata: dict[str, Any]
    issuer: Optional[str]


@lru_cache()
def _get_jwk_client(jwks_url: str) -> PyJWKClient:
    return PyJWKClient(jwks_url)


def verify_supabase_token(token: str) -> SupabaseIdentity:
    settings = get_settings()
    if not settings.supabase_jwks_url:
        raise SupabaseAuthError("Supabase JWKS url is not configured")

    client = _get_jwk_client(settings.supabase_jwks_url)

    try:
        signing_key = client.get_signing_key_from_jwt(token)
    except InvalidTokenError as exc:
        raise SupabaseAuthError("Unable to determine signing key for Supabase token") from exc

    try:
        decoded = jwt.decode(
            token,
            signing_key.key,
            algorithms=["RS256"],
            audience=settings.supabase_jwt_audience,
            issuer=settings.supabase_jwt_issuer,
            options={"verify_aud": bool(settings.supabase_jwt_audience)},
        )
    except InvalidTokenError as exc:
        raise SupabaseAuthError("Supabase token validation failed") from exc

    subject = decoded.get("sub")
    if not subject:
        raise SupabaseAuthError("Supabase token missing subject")

    email = decoded.get("email") or decoded.get("user_email")
    user_metadata = decoded.get("user_metadata") or {}
    metadata = {**user_metadata}

    return SupabaseIdentity(
        subject=subject,
        email=email,
        metadata=metadata,
        issuer=decoded.get("iss"),
    )
