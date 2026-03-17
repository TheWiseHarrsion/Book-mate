from __future__ import annotations

import json
from dataclasses import dataclass
from datetime import datetime, timezone

from backend.services.llm_client import LLMUpstreamError, chat_completion


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


@dataclass
class ChunkLike:
    heading_path: str | None
    text: str


@dataclass
class MemoryPayload:
    summary: str
    outline: dict
    entities: dict
    style_guide: dict


def _safe_json_load(raw: str) -> dict | None:
    try:
        parsed = json.loads(raw)
        return parsed if isinstance(parsed, dict) else None
    except json.JSONDecodeError:
        return None


def _extract_json_object(raw: str) -> dict | None:
    direct = _safe_json_load(raw)
    if direct is not None:
        return direct

    start = raw.find("{")
    end = raw.rfind("}")
    if start >= 0 and end > start:
        return _safe_json_load(raw[start : end + 1])
    return None


def _json_with_single_retry(raw: str) -> dict:
    parsed = _extract_json_object(raw)
    if parsed is not None:
        return parsed

    fixed = chat_completion(
        [
            {"role": "system", "content": "Return valid JSON only. No markdown."},
            {
                "role": "user",
                "content": (
                    "Fix this into valid JSON preserving intent. Output only JSON object.\n\n"
                    f"{raw}"
                ),
            },
        ],
        timeout_seconds=25,
        max_retries=0,
    )
    parsed = _extract_json_object(fixed)
    if parsed is None:
        raise ValueError("LLM returned invalid JSON twice during memory build.")
    return parsed


def _batch_chunks(chunks: list[ChunkLike], size: int = 6) -> list[list[ChunkLike]]:
    return [chunks[index : index + size] for index in range(0, len(chunks), size)]


def _render_batch_for_prompt(batch: list[ChunkLike]) -> str:
    lines: list[str] = []
    for idx, chunk in enumerate(batch, start=1):
        heading = chunk.heading_path or "Document"
        text = chunk.text.strip()
        lines.append(f"[{idx}] Heading: {heading}\nText: {text}")
    return "\n\n".join(lines)


def _map_chunk_batch(batch: list[ChunkLike]) -> dict:
    prompt = (
        "Summarize this document batch.\n"
        "Return JSON only with keys: bullets (array of strings), entities (array of strings), "
        "outline_hints (array of strings), style_notes (array of strings).\n\n"
        f"{_render_batch_for_prompt(batch)}"
    )
    raw = chat_completion(
        [
            {"role": "system", "content": "You are a precise summarizer. Output valid JSON only."},
            {"role": "user", "content": prompt},
        ],
        timeout_seconds=35,
        max_retries=1,
    )
    return _json_with_single_retry(raw)


def _reduce_summaries(mapped: list[dict]) -> MemoryPayload:
    prompt = (
        "Combine these chunk summaries into a project memory object.\n"
        "Return valid JSON only with keys:\n"
        "- summary (string)\n"
        "- outline (object)\n"
        "- entities (object)\n"
        "- style_guide (object)\n\n"
        f"{json.dumps(mapped, ensure_ascii=False)}"
    )
    raw = chat_completion(
        [
            {"role": "system", "content": "You synthesize document memory. Output JSON only."},
            {"role": "user", "content": prompt},
        ],
        timeout_seconds=40,
        max_retries=1,
    )
    parsed = _json_with_single_retry(raw)

    summary = parsed.get("summary")
    outline = parsed.get("outline")
    entities = parsed.get("entities")
    style_guide = parsed.get("style_guide")
    if not isinstance(summary, str):
        raise ValueError("Memory reduce payload missing summary.")
    if not isinstance(outline, dict):
        outline = {"sections": []}
    if not isinstance(entities, dict):
        entities = {"items": []}
    if not isinstance(style_guide, dict):
        style_guide = {"notes": []}

    return MemoryPayload(
        summary=summary.strip(),
        outline=outline,
        entities=entities,
        style_guide=style_guide,
    )


def build_project_memory(chunks: list[ChunkLike]) -> MemoryPayload:
    if not chunks:
        return MemoryPayload(
            summary="No content indexed yet.",
            outline={"sections": []},
            entities={"items": []},
            style_guide={"notes": []},
        )

    try:
        mapped = [_map_chunk_batch(batch) for batch in _batch_chunks(chunks, size=6)]
        return _reduce_summaries(mapped)
    except (ValueError, LLMUpstreamError):
        # Fallback keeps indexing resilient when local LLM is temporarily unavailable.
        preview = " ".join(chunk.text for chunk in chunks[:4])[:1200].strip()
        return MemoryPayload(
            summary=preview or "Indexed content available.",
            outline={"sections": [{"title": chunks[0].heading_path or "Document"}]},
            entities={"items": []},
            style_guide={"notes": ["Fallback memory generated due to LLM parse/upstream error."]},
        )
