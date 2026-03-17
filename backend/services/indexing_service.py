from __future__ import annotations

from dataclasses import dataclass
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.models import Project, ProjectChunk, ProjectMemory
from backend.services.document_chunking import chunk_blocks, tiptap_to_blocks
from backend.services.embeddings import EmbeddingUpstreamError, get_embeddings_provider
from backend.services.memory_builder import ChunkLike, MemoryPayload, build_project_memory, utc_now
from backend.services.project_service import get_project_for_user
from backend.settings import MEMORY_ENABLED


@dataclass
class IndexProjectResult:
    chunks_total: int
    embedded_new: int
    embedded_updated: int
    deleted: int
    memory_updated_at: str


def _upsert_project_memory(db: Session, project_id: UUID, payload: MemoryPayload) -> ProjectMemory:
    memory = db.execute(
        select(ProjectMemory).where(ProjectMemory.project_id == project_id)
    ).scalar_one_or_none()
    now = utc_now()
    if memory is None:
        memory = ProjectMemory(
            project_id=project_id,
            summary=payload.summary,
            outline=payload.outline,
            entities=payload.entities,
            style_guide=payload.style_guide,
            updated_at=now,
        )
        db.add(memory)
        return memory

    memory.summary = payload.summary
    memory.outline = payload.outline
    memory.entities = payload.entities
    memory.style_guide = payload.style_guide
    memory.updated_at = now
    return memory


def index_project(db: Session, project_id: UUID, user_id: UUID) -> IndexProjectResult:
    if not MEMORY_ENABLED:
        return IndexProjectResult(
            chunks_total=0,
            embedded_new=0,
            embedded_updated=0,
            deleted=0,
            memory_updated_at=utc_now().isoformat(),
        )

    project: Project = get_project_for_user(db, project_id, user_id, lock_for_update=False)
    blocks = tiptap_to_blocks(project.content or {})
    chunks = chunk_blocks(blocks, target_chars=2500, overlap_ratio=0.12)
    existing_rows = db.execute(
        select(ProjectChunk).where(ProjectChunk.project_id == project.id)
    ).scalars().all()
    existing_by_index = {row.chunk_index: row for row in existing_rows}

    to_embed: list[tuple[str, int, str | None, str]] = []
    embedded_new = 0
    embedded_updated = 0
    touched_indexes: set[int] = set()

    for chunk in chunks:
        row = existing_by_index.get(chunk.chunk_index)
        touched_indexes.add(chunk.chunk_index)
        if row is None:
            to_embed.append((chunk.text, chunk.chunk_index, chunk.heading_path, chunk.content_hash))
            embedded_new += 1
            continue
        if row.content_hash != chunk.content_hash:
            to_embed.append((chunk.text, chunk.chunk_index, chunk.heading_path, chunk.content_hash))
            embedded_updated += 1

    provider = get_embeddings_provider()
    if to_embed:
        try:
            vectors = provider.embed_texts([item[0] for item in to_embed])
        except EmbeddingUpstreamError as exc:
            raise HTTPException(status_code=502, detail=str(exc)) from exc
        now = utc_now()
        for (text, chunk_index, heading_path, content_hash), vector in zip(to_embed, vectors):
            row = existing_by_index.get(chunk_index)
            if row is None:
                row = ProjectChunk(
                    project_id=project.id,
                    chunk_index=chunk_index,
                    heading_path=heading_path,
                    text=text,
                    content_hash=content_hash,
                    embedding=vector,
                    updated_at=now,
                )
                db.add(row)
                existing_by_index[chunk_index] = row
            else:
                row.heading_path = heading_path
                row.text = text
                row.content_hash = content_hash
                row.embedding = vector
                row.updated_at = now

    deleted = 0
    for row in existing_rows:
        if row.chunk_index not in touched_indexes:
            db.delete(row)
            deleted += 1

    chunk_like = [
        ChunkLike(heading_path=chunk.heading_path, text=chunk.text)
        for chunk in chunks
    ]
    memory_payload = build_project_memory(chunk_like)
    memory = _upsert_project_memory(db, project.id, memory_payload)
    db.flush()
    db.commit()

    return IndexProjectResult(
        chunks_total=len(chunks),
        embedded_new=embedded_new,
        embedded_updated=embedded_updated,
        deleted=deleted,
        memory_updated_at=memory.updated_at.isoformat(),
    )
