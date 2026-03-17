from __future__ import annotations

from uuid import UUID

from fastapi import Header, HTTPException


def require_dev_user_id(
    x_dev_user_id: str | None = Header(default=None, alias="X-DEV-USER-ID"),
) -> UUID:
    if not x_dev_user_id:
        raise HTTPException(status_code=400, detail="Missing X-DEV-USER-ID header.")
    try:
        return UUID(x_dev_user_id)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail="Invalid X-DEV-USER-ID header.") from exc
