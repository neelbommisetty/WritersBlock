from __future__ import annotations

from .compat import ensure_forward_ref_compatibility

ensure_forward_ref_compatibility()

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .config import get_settings
from .database import init_db, get_session
from .seed_data import seed_prompt_components
from .routers import auth, prompts, reviews, stats, stories


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(title=settings.app_name)

    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.on_event("startup")
    def on_startup() -> None:
        init_db()
        with get_session() as session:
            seed_prompt_components(session)

    app.include_router(auth.router)
    app.include_router(prompts.router)
    app.include_router(stories.router)
    app.include_router(reviews.router)
    app.include_router(stats.router)

    return app


app = create_app()
