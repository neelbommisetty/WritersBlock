from contextlib import contextmanager
from typing import Any, Iterator

from sqlmodel import Session, SQLModel, create_engine
from sqlalchemy.engine import make_url

from .config import get_settings

settings = get_settings()
url = make_url(settings.database_url)

engine_kwargs: dict[str, Any] = {"echo": False}

if url.drivername.startswith("sqlite"):
    engine_kwargs["connect_args"] = {"check_same_thread": False}
else:
    # Enable connection health checks for pooled database connections like PostgreSQL
    engine_kwargs["pool_pre_ping"] = True

engine = create_engine(settings.database_url, **engine_kwargs)


def init_db() -> None:
    SQLModel.metadata.create_all(engine)


@contextmanager
def get_session() -> Iterator[Session]:
    with Session(engine) as session:
        yield session
