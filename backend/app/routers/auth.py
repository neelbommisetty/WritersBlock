from __future__ import annotations

import secrets
from datetime import datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, status
from passlib.context import CryptContext
from sqlmodel import Session, select

from ..config import get_settings
from ..database import get_session
from ..dependencies import get_current_user
from ..models import AuthToken, User
from ..schemas import (
    SupabaseTokenExchange,
    TokenResponse,
    UserCreate,
    UserLogin,
    UserRead,
    UserSettingsUpdate,
)
from ..services.supabase_auth import SupabaseAuthError, verify_supabase_token

router = APIRouter(prefix="/auth", tags=["auth"])

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")


def _create_token(session: Session, user: User) -> TokenResponse:
    token = secrets.token_urlsafe(32)
    settings = get_settings()
    expires_at = datetime.utcnow() + timedelta(hours=settings.auth_token_ttl_hours)
    auth_token = AuthToken(token=token, user_id=user.id, expires_at=expires_at)
    session.add(auth_token)
    session.commit()
    session.refresh(auth_token)
    return TokenResponse(token=auth_token.token, user_id=user.id, display_name=user.display_name)


@router.post("/register", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
def register_user(
    payload: UserCreate, session: Session = Depends(get_session)
) -> TokenResponse:
    existing = session.exec(select(User).where(User.email == payload.email)).first()
    if existing:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Email already registered")

    hashed_password = pwd_context.hash(payload.password)
    user = User(
        email=payload.email,
        display_name=payload.display_name,
        password_hash=hashed_password,
        language=payload.language,
    )
    session.add(user)
    session.commit()
    session.refresh(user)
    return _create_token(session, user)


@router.post("/login", response_model=TokenResponse)
def login(payload: UserLogin, session: Session = Depends(get_session)) -> TokenResponse:
    user = session.exec(select(User).where(User.email == payload.email)).first()
    if not user or not pwd_context.verify(payload.password, user.password_hash):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid credentials")
    return _create_token(session, user)


@router.post("/supabase", response_model=TokenResponse)
def exchange_supabase_token(
    payload: SupabaseTokenExchange, session: Session = Depends(get_session)
) -> TokenResponse:
    settings = get_settings()
    if not settings.supabase_jwks_url:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Supabase authentication is not configured",
        )

    try:
        identity = verify_supabase_token(payload.access_token)
    except SupabaseAuthError as exc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=str(exc)) from exc

    stmt = select(User).where(User.external_provider == "supabase", User.external_id == identity.subject)
    user = session.exec(stmt).first()

    if not user and identity.email:
        user = session.exec(select(User).where(User.email == identity.email)).first()

    default_language = payload.language or settings.supabase_default_language

    if not user:
        email = identity.email or f"{identity.subject}@supabase.local"
        display_name = (
            identity.metadata.get("full_name")
            or identity.metadata.get("name")
            or email.split("@")[0]
        )
        user = User(
            email=email,
            display_name=display_name,
            password_hash="",
            language=default_language,
            external_provider="supabase",
            external_id=identity.subject,
        )
        session.add(user)
        session.commit()
        session.refresh(user)
    else:
        updated = False
        if user.external_provider != "supabase" or user.external_id != identity.subject:
            user.external_provider = "supabase"
            user.external_id = identity.subject
            updated = True
        if identity.email and user.email != identity.email:
            user.email = identity.email
            updated = True
        if default_language and user.language != default_language:
            user.language = default_language
            updated = True
        if updated:
            session.add(user)
            session.commit()
            session.refresh(user)

    return _create_token(session, user)


@router.get("/me", response_model=UserRead)
def get_me(current_user: User = Depends(get_current_user)) -> User:
    return current_user


@router.patch("/me/settings", response_model=UserRead)
def update_settings(
    payload: UserSettingsUpdate,
    session: Session = Depends(get_session),
    current_user: User = Depends(get_current_user),
) -> User:
    updated = False

    if payload.allow_nsfw is not None and current_user.allow_nsfw != payload.allow_nsfw:
        current_user.allow_nsfw = payload.allow_nsfw
        updated = True
        if payload.allow_nsfw:
            current_user.nsfw_confirmed_at = datetime.utcnow()

    if updated:
        session.add(current_user)
        session.commit()
        session.refresh(current_user)

    return current_user
