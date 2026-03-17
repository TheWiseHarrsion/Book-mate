from __future__ import annotations

import hashlib
import re
from dataclasses import dataclass
from typing import Iterable


_WHITESPACE_RE = re.compile(r"\s+")


@dataclass(frozen=True)
class DocumentBlock:
    text: str
    heading_path: str | None


@dataclass(frozen=True)
class DocumentChunk:
    chunk_index: int
    text: str
    heading_path: str | None
    content_hash: str


def normalize_chunk_text(value: str) -> str:
    return _WHITESPACE_RE.sub(" ", value).strip()


def hash_chunk_text(value: str) -> str:
    normalized = normalize_chunk_text(value)
    return hashlib.sha256(normalized.encode("utf-8")).hexdigest()


def _collect_inline_text(node: dict) -> str:
    node_type = node.get("type")
    if node_type == "text":
        return str(node.get("text", ""))
    if node_type == "hardBreak":
        return "\n"
    if node_type == "image":
        src = node.get("attrs", {}).get("src")
        return f"[Image: {src}]" if src else "[Image]"

    fragments: list[str] = []
    for child in node.get("content", []) or []:
        if isinstance(child, dict):
            fragments.append(_collect_inline_text(child))
    return "".join(fragments)


def _flatten_block_text(node: dict) -> str:
    node_type = node.get("type")
    if node_type == "horizontalRule":
        return "---"

    if node_type in {"paragraph", "heading", "blockquote", "codeBlock"}:
        return _collect_inline_text(node)

    if node_type in {"bulletList", "orderedList"}:
        lines: list[str] = []
        for item in node.get("content", []) or []:
            if not isinstance(item, dict):
                continue
            for block in item.get("content", []) or []:
                if isinstance(block, dict):
                    line = normalize_chunk_text(_flatten_block_text(block))
                    if line:
                        lines.append(f"- {line}")
        return "\n".join(lines)

    if node_type == "listItem":
        parts: list[str] = []
        for child in node.get("content", []) or []:
            if isinstance(child, dict):
                text = _flatten_block_text(child)
                if text:
                    parts.append(text)
        return "\n".join(parts)

    fragments: list[str] = []
    for child in node.get("content", []) or []:
        if isinstance(child, dict):
            fragments.append(_flatten_block_text(child))
    return "\n".join([part for part in fragments if part])


def tiptap_to_blocks(content: dict) -> list[DocumentBlock]:
    root_nodes = content.get("content", []) if isinstance(content, dict) else []
    heading_stack: dict[int, str] = {}
    blocks: list[DocumentBlock] = []

    for node in root_nodes or []:
        if not isinstance(node, dict):
            continue

        node_type = node.get("type")
        if node_type == "heading":
            raw_text = normalize_chunk_text(_flatten_block_text(node))
            if not raw_text:
                continue
            level = int(node.get("attrs", {}).get("level", 1))
            heading_stack = {k: v for k, v in heading_stack.items() if k < level}
            heading_stack[level] = raw_text
            blocks.append(
                DocumentBlock(
                    text=raw_text,
                    heading_path=" > ".join(heading_stack[idx] for idx in sorted(heading_stack)),
                )
            )
            continue

        text = normalize_chunk_text(_flatten_block_text(node))
        if not text:
            continue
        path = " > ".join(heading_stack[idx] for idx in sorted(heading_stack)) if heading_stack else None
        blocks.append(DocumentBlock(text=text, heading_path=path))

    return blocks


def _iter_sentences(value: str) -> Iterable[str]:
    text = normalize_chunk_text(value)
    if not text:
        return []
    pieces = re.split(r"(?<=[.!?])\s+", text)
    return [piece for piece in pieces if piece]


def chunk_blocks(
    blocks: list[DocumentBlock],
    target_chars: int = 2500,
    overlap_ratio: float = 0.12,
) -> list[DocumentChunk]:
    if target_chars <= 0:
        raise ValueError("target_chars must be positive.")
    if overlap_ratio < 0 or overlap_ratio >= 1:
        raise ValueError("overlap_ratio must be in [0, 1).")

    chunks: list[DocumentChunk] = []
    current_text_parts: list[str] = []
    current_path: str | None = None
    overlap_chars = max(1, int(target_chars * overlap_ratio))

    def flush_chunk() -> None:
        nonlocal current_text_parts, current_path
        joined = normalize_chunk_text(" ".join(current_text_parts))
        if not joined:
            current_text_parts = []
            current_path = None
            return
        chunk_index = len(chunks)
        chunks.append(
            DocumentChunk(
                chunk_index=chunk_index,
                text=joined,
                heading_path=current_path,
                content_hash=hash_chunk_text(joined),
            )
        )
        tail = joined[-overlap_chars:]
        current_text_parts = [normalize_chunk_text(tail)] if tail else []

    for block in blocks:
        normalized_block = normalize_chunk_text(block.text)
        if not normalized_block:
            continue
        if not current_text_parts:
            current_path = block.heading_path

        if len(normalized_block) > target_chars:
            for sentence in _iter_sentences(normalized_block):
                if not current_text_parts:
                    current_path = block.heading_path
                prospective = normalize_chunk_text(" ".join([*current_text_parts, sentence]))
                if prospective and len(prospective) > target_chars and current_text_parts:
                    flush_chunk()
                    current_path = block.heading_path
                current_text_parts.append(sentence)
            continue

        prospective = normalize_chunk_text(" ".join([*current_text_parts, normalized_block]))
        if prospective and len(prospective) > target_chars and current_text_parts:
            flush_chunk()
            current_path = block.heading_path
        current_text_parts.append(normalized_block)

    if current_text_parts:
        flush_chunk()

    return chunks
