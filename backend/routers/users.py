from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from backend.database import get_db
from backend.models import User
from backend.schemas import DevLoginRequest, UserOut

router = APIRouter(prefix="/users", tags=["users"])


@router.post("/dev-login", response_model=UserOut)
def dev_login(payload: DevLoginRequest, db: Session = Depends(get_db)):
    email = payload.email.strip().lower()
    username = payload.username.strip()
    if not email or not username:
        raise HTTPException(status_code=400, detail="Email and username are required.")

    existing = db.execute(select(User).where(User.email == email)).scalar_one_or_none()
    if existing:
        return existing

    user = User(email=email, username=username)
    db.add(user)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=400, detail="Email or username already exists.")
    db.refresh(user)
    return user
