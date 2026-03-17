from __future__ import annotations

import logging
from typing import Literal

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field, field_validator

from backend.prompts.mortis import get_systemprompt
from backend.services.llm_client import LLMUpstreamError, chat_completion

router = APIRouter(prefix="/mortis", tags=["mortis"])

logger = logging.getLogger(__name__)

OLLAMA_CONTEXT_MESSAGE_CAP = 20
OLLAMA_CONTEXT_CHAR_CAP = 12_000


class HistoryMessage(BaseModel):
    role: Literal["system", "user", "assistant"]
    content: str = Field(..., min_length=1)

    @field_validator("content")
    @classmethod
    def validate_content(cls, value: str) -> str:
        trimmed = value.strip()
        if not trimmed:
            raise ValueError("history content must not be empty.")
        return trimmed


class ChatRequest(BaseModel):
    msg: str = Field(..., min_length=1)
    history: list[HistoryMessage] = Field(default_factory=list)

    @field_validator("msg")
    @classmethod
    def validate_msg(cls, value: str) -> str:
        trimmed = value.strip()
        if not trimmed:
            raise ValueError("msg must not be empty.")
        return trimmed


class ChatResponse(BaseModel):
    response: str


def build_bounded_context_messages(history: list[HistoryMessage], msg: str) -> list[dict[str, str]]:
    # Keep only conversational roles for upstream context safety.
    normalized_history = [
        {"role": item.role, "content": item.content.strip()}
        for item in history
        if item.role in {"user", "assistant"} and item.content.strip()
    ]

    # Hard cap by message count before char capping.
    bounded = normalized_history[-OLLAMA_CONTEXT_MESSAGE_CAP:]
    bounded.append({"role": "user", "content": msg.strip()})

    # Enforce total character budget by dropping oldest context first.
    while bounded and sum(len(item["content"]) for item in bounded) > OLLAMA_CONTEXT_CHAR_CAP:
        if len(bounded) == 1:
            bounded[0]["content"] = bounded[0]["content"][:OLLAMA_CONTEXT_CHAR_CAP]
            break
        bounded.pop(0)

    return bounded


@router.post("/response", response_model=ChatResponse)
def mortis_response(payload: ChatRequest) -> ChatResponse:
    msg_length = len(payload.msg)
    logger.info("Mortis request received (msg_length=%s, history_count=%s)", msg_length, len(payload.history))

    bounded_context = build_bounded_context_messages(payload.history, payload.msg)
    request_messages = [
        {"role": "system", "content": get_systemprompt()},
        *bounded_context,
    ]
    logger.info("Mortis upstream call start (provider=llm_client)")
    try:
        normalized = chat_completion(request_messages)
    except LLMUpstreamError as exc:
        logger.warning("Mortis upstream failed (msg_length=%s, error=%s)", msg_length, exc)
        raise HTTPException(status_code=502, detail=str(exc)) from exc

    return ChatResponse(response=normalized)
