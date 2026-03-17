from __future__ import annotations

from datetime import datetime, timezone
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.database import get_db
from backend.dependencies import require_dev_user_id
from backend.models import Project, ProjectVersion
from backend.schemas import ProjectOut, RestoreVersionResponse, VersionCreate, VersionOut
from backend.utils import calculate_word_count, normalize_tiptap_font_sizes

router = APIRouter(prefix="/projects", tags=["versions"])


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def get_project_or_404(
    db: Session,
    project_id: UUID,
    user_id: UUID,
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
        raise HTTPException(status_code=404, detail="Project not found")
    return project


def get_version_or_404(db: Session, version_id: UUID, project_id: UUID) -> ProjectVersion:
    version = db.execute(
        select(ProjectVersion).where(
            ProjectVersion.id == version_id,
            ProjectVersion.project_id == project_id,
        )
    ).scalar_one_or_none()
    if not version:
        raise HTTPException(status_code=404, detail="Version not found")
    return version


@router.post("/{project_id}/versions", response_model=VersionOut)
def create_version(
    project_id: UUID,
    payload: VersionCreate,
    user_id: UUID = Depends(require_dev_user_id),
    db: Session = Depends(get_db),
):
    with db.begin():
        project = get_project_or_404(db, project_id, user_id, lock_for_update=True)
        content = payload.content if payload.content is not None else project.content
        content = normalize_tiptap_font_sizes(content)

        version = ProjectVersion(project_id=project.id, content=content)
        db.add(version)
    db.refresh(version)
    return version


@router.get("/{project_id}/versions", response_model=list[VersionOut])
def list_versions(
    project_id: UUID,
    user_id: UUID = Depends(require_dev_user_id),
    db: Session = Depends(get_db),
):
    _ = get_project_or_404(db, project_id, user_id)
    versions = db.execute(
        select(ProjectVersion)
        .where(ProjectVersion.project_id == project_id)
        .order_by(ProjectVersion.created_at.desc())
    ).scalars().all()
    return versions


@router.post("/{project_id}/versions/{version_id}/restore", response_model=RestoreVersionResponse)
def restore_version(
    project_id: UUID,
    version_id: UUID,
    user_id: UUID = Depends(require_dev_user_id),
    db: Session = Depends(get_db),
):
    with db.begin():
        project = get_project_or_404(db, project_id, user_id, lock_for_update=True)
        version = get_version_or_404(db, version_id, project_id)
        normalized_content = normalize_tiptap_font_sizes(version.content)
        project.content = normalized_content
        project.word_count = calculate_word_count(normalized_content)
        project.updated_at = utc_now()
        project.version += 1
    db.refresh(project)
    db.refresh(version)
    return RestoreVersionResponse(
        project=ProjectOut.model_validate(project),
        restored_version=VersionOut.model_validate(version),
    )
