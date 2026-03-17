from __future__ import annotations

from uuid import UUID

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from backend.database import get_db
from backend.dependencies import require_dev_user_id
from backend.schemas import (
    BookMateChatRequest,
    BookMateChatResponse,
    BookMateHistoryMessage,
    BookMateHistoryResponse,
)
from backend.services.chat_service import chat_with_memory, list_chat_history

router = APIRouter(prefix="/bookmate", tags=["bookmate"])


@router.post("/chat", response_model=BookMateChatResponse)
def bookmate_chat(
    payload: BookMateChatRequest,
    user_id: UUID = Depends(require_dev_user_id),
    db: Session = Depends(get_db),
):
    result = chat_with_memory(
        db,
        project_id=payload.project_id,
        user_id=user_id,
        message=payload.message,
        mode=payload.mode,
    )
    return BookMateChatResponse(response=result.response, citations=result.citations)


@router.get("/chat/history", response_model=BookMateHistoryResponse)
def bookmate_chat_history(
    project_id: UUID = Query(...),
    limit: int = Query(default=100, ge=1, le=200),
    user_id: UUID = Depends(require_dev_user_id),
    db: Session = Depends(get_db),
):
    items = list_chat_history(
        db,
        project_id=project_id,
        user_id=user_id,
        limit=limit,
    )
    return BookMateHistoryResponse(
        messages=[
            BookMateHistoryMessage(
                id=item.id,
                role=item.role,
                content=item.content,
                created_at=item.created_at,
            )
            for item in items
        ]
    )
