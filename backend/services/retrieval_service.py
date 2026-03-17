from __future__ import annotations

import logging
from dataclasses import dataclass
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from backend.models import ProjectChunk
from backend.services.embeddings import get_embeddings_provider
from backend.services.project_service import get_project_for_user
from backend.settings import ENABLE_HYBRID_RETRIEVAL, MEMORY_ENABLED

logger = logging.getLogger(__name__)


@dataclass
class RetrievedChunkItem:
    chunk_index: int
    heading_path: str | None
    text: str
    score: float


def retrieve_context(
    db: Session,
    project_id: UUID,
    user_id: UUID,
    query: str,
    *,
    top_k: int = 8,
) -> list[RetrievedChunkItem]:
    if not MEMORY_ENABLED:
        return []

    _ = get_project_for_user(db, project_id, user_id)
    provider = get_embeddings_provider()
    query_vector = provider.embed_query(query)

    distance = ProjectChunk.embedding.cosine_distance(query_vector)
    vector_rows = db.execute(
        select(
            ProjectChunk.chunk_index,
            ProjectChunk.heading_path,
            ProjectChunk.text,
            distance.label("distance"),
        )
        .where(ProjectChunk.project_id == project_id)
        .order_by(distance.asc())
        .limit(top_k + 2)
    ).all()

    if not vector_rows:
        return []

    fts_rows = []
    if ENABLE_HYBRID_RETRIEVAL:
        fts_rows = db.execute(
            select(
                ProjectChunk.chunk_index,
                ProjectChunk.heading_path,
                ProjectChunk.text,
                func.ts_rank_cd(
                    func.to_tsvector("english", ProjectChunk.text),
                    func.plainto_tsquery("english", query),
                ).label("fts_rank"),
            )
            .where(
                ProjectChunk.project_id == project_id,
                func.to_tsvector("english", ProjectChunk.text).op("@@")(
                    func.plainto_tsquery("english", query)
                ),
            )
            .order_by(func.ts_rank_cd(
                func.to_tsvector("english", ProjectChunk.text),
                func.plainto_tsquery("english", query),
            ).desc())
            .limit(top_k)
        ).all()

    combined: dict[int, RetrievedChunkItem] = {}
    for row in vector_rows:
        score = max(0.0, 1.0 - float(row.distance))
        combined[row.chunk_index] = RetrievedChunkItem(
            chunk_index=row.chunk_index,
            heading_path=row.heading_path,
            text=row.text,
            score=score,
        )

    for row in fts_rows:
        existing = combined.get(row.chunk_index)
        boost = float(row.fts_rank) * 0.1
        if existing:
            existing.score += boost
            continue
        combined[row.chunk_index] = RetrievedChunkItem(
            chunk_index=row.chunk_index,
            heading_path=row.heading_path,
            text=row.text,
            score=boost,
        )

    ranked = sorted(combined.values(), key=lambda item: item.score, reverse=True)[:top_k]
    logger.debug(
        "retrieve_context project_id=%s top_k=%s chunks=%s",
        project_id,
        top_k,
        [(item.chunk_index, round(item.score, 4), item.heading_path) for item in ranked],
    )
    return ranked
