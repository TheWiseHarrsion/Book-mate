from __future__ import annotations

import json
from dataclasses import dataclass

from backend.settings import RAG_SOURCE_CHAR_BUDGET


@dataclass
class MemoryContext:
    summary: str
    outline: dict
    entities: dict
    style_guide: dict


@dataclass
class SourceContext:
    heading_path: str | None
    text: str
    score: float


@dataclass
class PromptBuildResult:
    messages: list[dict[str, str]]
    citations: list[str]


def build_bookmate_prompt_messages(
    *,
    memory: MemoryContext | None,
    sources: list[SourceContext],
    recent_chat: list[dict[str, str]],
    user_message: str,
    source_char_budget: int = RAG_SOURCE_CHAR_BUDGET,
) -> PromptBuildResult:
    system_prompt = (
        "You are Book Mate, a writing assistant for long-form documents. "
        "Use provided project memory and sources. Be concise and practical. "
        "If evidence is insufficient, explicitly say so."
    )

    context_blocks: list[str] = []
    citations: list[str] = []
    consumed = 0
    for index, source in enumerate(sources, start=1):
        heading = source.heading_path or "Document"
        snippet = source.text.strip()
        remaining = source_char_budget - consumed
        if remaining <= 0:
            break
        if len(snippet) > remaining:
            snippet = snippet[:remaining]
        consumed += len(snippet)
        citations.append(heading)
        context_blocks.append(
            f"[Source {index}] heading={heading} score={source.score:.4f}\n{snippet}"
        )

    memory_text = "No project memory indexed yet."
    if memory is not None:
        memory_text = (
            f"Summary:\n{memory.summary}\n\n"
            f"Outline JSON:\n{json.dumps(memory.outline, ensure_ascii=False)}\n\n"
            f"Entities JSON:\n{json.dumps(memory.entities, ensure_ascii=False)}\n\n"
            f"Style Guide JSON:\n{json.dumps(memory.style_guide, ensure_ascii=False)}"
        )

    messages: list[dict[str, str]] = [{"role": "system", "content": system_prompt}]
    messages.append({"role": "system", "content": f"PROJECT_MEMORY\n{memory_text}"})
    if context_blocks:
        messages.append({"role": "system", "content": "RETRIEVED_SOURCES\n" + "\n\n".join(context_blocks)})

    for msg in recent_chat:
        role = msg.get("role")
        content = msg.get("content", "").strip()
        if role in {"user", "assistant"} and content:
            messages.append({"role": role, "content": content})

    messages.append({"role": "user", "content": user_message.strip()})
    return PromptBuildResult(messages=messages, citations=list(dict.fromkeys(citations)))
