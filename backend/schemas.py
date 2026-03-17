from __future__ import annotations

from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class ProjectBase(BaseModel):
    title: str = Field(min_length=1, max_length=500)
    icon_key: str | None = None
    page_size: str | None = "A4"


class ProjectCreate(ProjectBase):
    content: dict | None = None


class ProjectPatch(BaseModel):
    version: int = Field(ge=1)
    title: str | None = None
    icon_key: str | None = None
    content: dict | None = None
    page_size: str | None = None
    status: str | None = None
    last_opened_at: datetime | None = None


class ProjectOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    user_id: UUID
    title: str
    icon_key: str | None
    content: dict
    word_count: int
    page_size: str
    status: str
    version: int
    is_deleted: bool
    created_at: datetime
    updated_at: datetime
    last_opened_at: datetime | None


class VersionCreate(BaseModel):
    content: dict | None = None


class VersionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    project_id: UUID
    content: dict
    created_at: datetime


class RestoreVersionResponse(BaseModel):
    project: ProjectOut
    restored_version: VersionOut


class DevLoginRequest(BaseModel):
    email: str = Field(min_length=3, max_length=320)
    username: str = Field(min_length=1, max_length=120)


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    email: str
    username: str


class ProjectIndexOut(BaseModel):
    chunks_total: int
    embedded_new: int
    embedded_updated: int
    deleted: int
    memory_updated_at: str


class RetrieveRequest(BaseModel):
    query: str = Field(min_length=1, max_length=5000)
    top_k: int = Field(default=8, ge=1, le=25)


class RetrievedChunk(BaseModel):
    chunk_index: int
    heading_path: str | None = None
    text: str
    score: float


class RetrieveResponse(BaseModel):
    chunks: list[RetrievedChunk]


class BookMateChatRequest(BaseModel):
    project_id: UUID
    message: str = Field(min_length=1, max_length=12000)
    mode: Literal["fast", "balanced", "accurate"] = "balanced"


class BookMateChatResponse(BaseModel):
    response: str
    citations: list[str] = Field(default_factory=list)


class BookMateHistoryMessage(BaseModel):
    id: UUID
    role: str
    content: str
    created_at: datetime


class BookMateHistoryResponse(BaseModel):
    messages: list[BookMateHistoryMessage]
