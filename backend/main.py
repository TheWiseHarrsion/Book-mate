from __future__ import annotations

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from backend.database import Base, engine
from backend.migrate import run_migrations
from backend.routers.bookmate import router as bookmate_router
from backend.routers.mortis import router as mortis_router
from backend.routers.projects import router as projects_router
from backend.routers.users import router as users_router
from backend.routers.versions import router as versions_router

app = FastAPI(title="Bookmate API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
def startup():
    run_migrations()
    Base.metadata.create_all(bind=engine)
    run_migrations()


@app.get("/health")
def health():
    return {"ok": True}


app.include_router(projects_router, prefix="/api")
app.include_router(versions_router, prefix="/api")
app.include_router(users_router, prefix="/api")
app.include_router(mortis_router, prefix="/api")
app.include_router(bookmate_router, prefix="/api")
