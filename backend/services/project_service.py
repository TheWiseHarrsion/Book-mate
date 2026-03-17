from __future__ import annotations

from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.models import Project


def get_project_for_user(
    db: Session,
    project_id: UUID,
    user_id: UUID,
    *,
    lock_for_update: bool = False,
) -> Project:
    statement = select(Project).where(
        Project.id == project_id,
        Project.user_id == user_id,
        Project.is_deleted.is_(False),
    )
    if lock_for_update:
        statement = statement.with_for_update()
    project = db.execute(statement).scalar_one_or_none()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found.")
    return project
