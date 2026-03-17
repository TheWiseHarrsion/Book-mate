from __future__ import annotations

import logging
from dataclasses import dataclass
from datetime import datetime
from typing import Literal
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.models import ChatMessage, ProjectMemory
from backend.services.embeddings import EmbeddingUpstreamError
from backend.services.llm_client import LLMUpstreamError, chat_completion
from backend.services.project_service import get_project_for_user
from backend.services.prompt_builder import (
    MemoryContext,
    PromptBuildResult,
    SourceContext,
    build_bookmate_prompt_messages,
)
from backend.services.retrieval_service import retrieve_context
from backend.settings import MEMORY_ENABLED, RAG_TOP_K, RECENT_CHAT_LIMIT, RETRIEVAL_MIN_QUERY_CHARS

logger = logging.getLogger(__name__)


@dataclass
class ChatResult:
    response: str
    citations: list[str]


@dataclass
class ChatHistoryItem:
    id: UUID
    role: str
    content: str
    created_at: datetime


@dataclass(frozen=True)
class ChatModeConfig:
    top_k: int
    recent_limit: int
    min_query_chars: int
    num_ctx: int
    num_predict: int
    temperature: float


def _mode_config(mode: Literal["fast", "balanced", "accurate"]) -> ChatModeConfig:
    if mode == "fast":
        return ChatModeConfig(
            top_k=min(2, RAG_TOP_K),
            recent_limit=min(6, RECENT_CHAT_LIMIT),
            min_query_chars=max(RETRIEVAL_MIN_QUERY_CHARS, 12),
            num_ctx=1536,
            num_predict=140,
            temperature=0.3,
        )
    if mode == "accurate":
        return ChatModeConfig(
            top_k=max(RAG_TOP_K, 8),
            recent_limit=max(RECENT_CHAT_LIMIT, 14),
            min_query_chars=max(4, RETRIEVAL_MIN_QUERY_CHARS - 2),
            num_ctx=3072,
            num_predict=420,
            temperature=0.45,
        )
    return ChatModeConfig(
        top_k=RAG_TOP_K,
        recent_limit=RECENT_CHAT_LIMIT,
        min_query_chars=RETRIEVAL_MIN_QUERY_CHARS,
        num_ctx=2048,
        num_predict=220,
        temperature=0.4,
    )


def _load_recent_messages(db: Session, project_id: UUID, limit: int = RECENT_CHAT_LIMIT) -> list[dict[str, str]]:
    rows = db.execute(
        select(ChatMessage.role, ChatMessage.content)
        .where(ChatMessage.project_id == project_id)
        .order_by(ChatMessage.created_at.desc())
        .limit(limit)
    ).all()
    return [{"role": row.role, "content": row.content} for row in reversed(rows)]


def _load_project_memory(db: Session, project_id: UUID) -> MemoryContext | None:
    row = db.execute(
        select(ProjectMemory).where(ProjectMemory.project_id == project_id)
    ).scalar_one_or_none()
    if row is None:
        return None
    return MemoryContext(
        summary=row.summary,
        outline=row.outline or {},
        entities=row.entities or {},
        style_guide=row.style_guide or {},
    )


def chat_with_memory(
    db: Session,
    *,
    project_id: UUID,
    user_id: UUID,
    message: str,
    mode: Literal["fast", "balanced", "accurate"] = "balanced",
) -> ChatResult:
    _ = get_project_for_user(db, project_id, user_id)
    user_text = message.strip()
    if not user_text:
        raise HTTPException(status_code=422, detail="Message must not be empty.")
    mode_cfg = _mode_config(mode)

    user_row = ChatMessage(project_id=project_id, role="user", content=user_text)
    db.add(user_row)
    db.flush()

    recent = _load_recent_messages(db, project_id, limit=mode_cfg.recent_limit)
    memory = _load_project_memory(db, project_id) if MEMORY_ENABLED else None
    if MEMORY_ENABLED and len(user_text) >= mode_cfg.min_query_chars:
        try:
            sources = retrieve_context(db, project_id, user_id, user_text, top_k=mode_cfg.top_k)
        except EmbeddingUpstreamError as exc:
            logger.warning("Embeddings unavailable for retrieval; continuing without RAG sources: %s", exc)
            sources = []
    else:
        sources = []

    prompt: PromptBuildResult = build_bookmate_prompt_messages(
        memory=memory,
        sources=[SourceContext(heading_path=s.heading_path, text=s.text, score=s.score) for s in sources],
        recent_chat=recent,
        user_message=user_text,
    )
    try:
        answer = chat_completion(
            prompt.messages,
            num_ctx=mode_cfg.num_ctx,
            num_predict=mode_cfg.num_predict,
            temperature=mode_cfg.temperature,
        )
    except LLMUpstreamError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc

    db.add(ChatMessage(project_id=project_id, role="assistant", content=answer))
    db.commit()
    return ChatResult(response=answer, citations=prompt.citations)


def list_chat_history(
    db: Session,
    *,
    project_id: UUID,
    user_id: UUID,
    limit: int = 100,
) -> list[ChatHistoryItem]:
    _ = get_project_for_user(db, project_id, user_id)
    safe_limit = max(1, min(limit, 200))
    rows = db.execute(
        select(ChatMessage.id, ChatMessage.role, ChatMessage.content, ChatMessage.created_at)
        .where(ChatMessage.project_id == project_id)
        .order_by(ChatMessage.created_at.asc())
        .limit(safe_limit)
    ).all()
    return [
        ChatHistoryItem(
            id=row.id,
            role=row.role,
            content=row.content,
            created_at=row.created_at,
        )
        for row in rows
    ]
