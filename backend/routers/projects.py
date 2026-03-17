from __future__ import annotations

from datetime import datetime, timezone
from uuid import UUID

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from fastapi.responses import StreamingResponse
from sqlalchemy import Select, select
from sqlalchemy.orm import Session

from backend.database import get_db
from backend.dependencies import require_dev_user_id
from backend.models import Project, User
from backend.schemas import (
    ProjectCreate,
    ProjectIndexOut,
    ProjectOut,
    ProjectPatch,
    RetrieveRequest,
    RetrieveResponse,
    RetrievedChunk,
)
from backend.services.indexing_service import index_project
from backend.services.retrieval_service import retrieve_context
from backend.utils import (
    calculate_word_count,
    docx_to_tiptap_json,
    normalize_tiptap_font_sizes,
    tiptap_json_to_docx_bytes,
)

router = APIRouter(prefix="/projects", tags=["projects"])
MAX_DOCX_UPLOAD_BYTES = 10 * 1024 * 1024
ALLOWED_DOCX_MIME_TYPES = {
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/octet-stream",
}


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def get_user_or_400(db: Session, user_id: UUID) -> User:
    statement: Select[tuple[User]] = select(User).where(User.id == user_id)
    user = db.execute(statement).scalar_one_or_none()
    if not user:
        raise HTTPException(status_code=400, detail="Invalid X-DEV-USER-ID header.")
    return user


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


@router.post("", response_model=ProjectOut)
def create_project(
    payload: ProjectCreate,
    user_id: UUID = Depends(require_dev_user_id),
    db: Session = Depends(get_db),
):
    user = get_user_or_400(db, user_id)
    content = payload.content or {"type": "doc", "content": [{"type": "paragraph", "content": []}]}
    content = normalize_tiptap_font_sizes(content)

    project = Project(
        user_id=user.id,
        title=payload.title,
        icon_key=payload.icon_key,
        content=content,
        word_count=calculate_word_count(content),
        page_size=payload.page_size or "A4",
        status="draft",
        last_opened_at=utc_now(),
    )
    db.add(project)
    db.commit()
    db.refresh(project)
    return project


@router.get("", response_model=list[ProjectOut])
def list_projects(
    user_id: UUID = Depends(require_dev_user_id),
    db: Session = Depends(get_db),
):
    user = get_user_or_400(db, user_id)
    statement = (
        select(Project)
        .where(Project.user_id == user.id, Project.is_deleted.is_(False))
        .order_by(Project.updated_at.desc())
    )
    projects = db.execute(statement).scalars().all()
    return projects


@router.get("/{project_id}", response_model=ProjectOut)
def get_project(
    project_id: UUID,
    user_id: UUID = Depends(require_dev_user_id),
    db: Session = Depends(get_db),
):
    project = get_project_or_404(db, project_id, user_id)
    project.last_opened_at = utc_now()
    db.commit()
    db.refresh(project)
    return project


@router.patch("/{project_id}", response_model=ProjectOut)
def patch_project(
    project_id: UUID,
    payload: ProjectPatch,
    user_id: UUID = Depends(require_dev_user_id),
    db: Session = Depends(get_db),
):
    with db.begin():
        project = get_project_or_404(db, project_id, user_id, lock_for_update=True)
        if payload.version != project.version:
            raise HTTPException(
                status_code=409,
                detail=f"Version conflict. Expected {project.version}, received {payload.version}.",
            )

        patch = payload.model_dump(exclude_none=True, exclude={"version"})
        if "title" in patch:
            project.title = patch["title"]
        if "icon_key" in patch:
            project.icon_key = patch["icon_key"]
        if "content" in patch:
            normalized_content = normalize_tiptap_font_sizes(patch["content"])
            project.content = normalized_content
            project.word_count = calculate_word_count(project.content)
        if "page_size" in patch:
            project.page_size = patch["page_size"]
        if "status" in patch:
            project.status = patch["status"]
        if "last_opened_at" in patch:
            project.last_opened_at = patch["last_opened_at"]

        project.version += 1
        project.updated_at = utc_now()

    db.refresh(project)
    return project


@router.delete("/{project_id}")
def delete_project(
    project_id: UUID,
    user_id: UUID = Depends(require_dev_user_id),
    db: Session = Depends(get_db),
):
    with db.begin():
        project = get_project_or_404(db, project_id, user_id, lock_for_update=True)
        project.is_deleted = True
        project.updated_at = utc_now()
    return {"ok": True}


@router.post("/{project_id}/import", response_model=ProjectOut)
async def import_project_docx(
    project_id: UUID,
    file: UploadFile = File(...),
    user_id: UUID = Depends(require_dev_user_id),
    db: Session = Depends(get_db),
):
    filename = (file.filename or "").lower()
    if not filename.endswith(".docx"):
        raise HTTPException(status_code=400, detail="Only .docx files are supported")
    if file.content_type not in ALLOWED_DOCX_MIME_TYPES:
        raise HTTPException(status_code=400, detail="Invalid file type for .docx import")

    raw = await file.read()
    if len(raw) > MAX_DOCX_UPLOAD_BYTES:
        raise HTTPException(status_code=400, detail="File too large. Max size is 10MB.")

    converted_content = normalize_tiptap_font_sizes(docx_to_tiptap_json(raw))

    with db.begin():
        project = get_project_or_404(db, project_id, user_id, lock_for_update=True)
        project.content = converted_content
        project.word_count = calculate_word_count(converted_content)
        project.updated_at = utc_now()
        project.version += 1

    db.refresh(project)
    return project


@router.get("/{project_id}/export")
def export_project(
    project_id: UUID,
    format: str = Query("docx"),  # noqa: A002
    user_id: UUID = Depends(require_dev_user_id),
    db: Session = Depends(get_db),
):
    if format.lower() != "docx":
        raise HTTPException(status_code=400, detail="Only docx export is supported")

    project = get_project_or_404(db, project_id, user_id)
    docx_bytes = tiptap_json_to_docx_bytes(project.content, project.page_size)
    filename = f"{project.title.strip().replace(' ', '_') or 'document'}.docx"
    headers = {"Content-Disposition": f'attachment; filename="{filename}"'}
    return StreamingResponse(
        iter([docx_bytes]),
        media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        headers=headers,
    )


@router.post("/{project_id}/index", response_model=ProjectIndexOut)
def index_project_endpoint(
    project_id: UUID,
    user_id: UUID = Depends(require_dev_user_id),
    db: Session = Depends(get_db),
):
    result = index_project(db, project_id, user_id)
    return ProjectIndexOut(
        chunks_total=result.chunks_total,
        embedded_new=result.embedded_new,
        embedded_updated=result.embedded_updated,
        deleted=result.deleted,
        memory_updated_at=result.memory_updated_at,
    )


@router.post("/{project_id}/retrieve", response_model=RetrieveResponse)
def retrieve_project_context(
    project_id: UUID,
    payload: RetrieveRequest,
    user_id: UUID = Depends(require_dev_user_id),
    db: Session = Depends(get_db),
):
    rows = retrieve_context(
        db,
        project_id,
        user_id,
        payload.query,
        top_k=payload.top_k,
    )
    return RetrieveResponse(
        chunks=[
            RetrievedChunk(
                chunk_index=item.chunk_index,
                heading_path=item.heading_path,
                text=item.text,
                score=item.score,
            )
            for item in rows
        ]
    )
