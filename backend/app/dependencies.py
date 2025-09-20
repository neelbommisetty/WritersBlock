from __future__ import annotations

from datetime import datetime, timedelta
from typing import Annotated

from fastapi import Depends, HTTPException, Header, status
from sqlmodel import Session, select

from .config import get_settings
from .database import get_session
from .models import AuthToken, User


TokenHeader = Annotated[str | None, Header(alias="X-Auth-Token", default=None)]


async def get_current_user(
    token: TokenHeader, session: Annotated[Session, Depends(get_session)]
) -> User:
    if not token:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Missing token")

    token_stmt = select(AuthToken).where(AuthToken.token == token)
    auth_token = session.exec(token_stmt).first()
    if not auth_token:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token")

    if auth_token.expires_at < datetime.utcnow():
        session.delete(auth_token)
        session.commit()
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Expired token")

    ttl = timedelta(hours=get_settings().auth_token_ttl_hours)
    auth_token.expires_at = datetime.utcnow() + ttl
    session.add(auth_token)
    session.commit()
    session.refresh(auth_token)
    user = session.get(User, auth_token.user_id)
    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User not found")
    return user
