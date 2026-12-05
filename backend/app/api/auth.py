"""Endpoint autentikasi, pengguna, dan komoditas."""

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, require_roles
from app.core.db import get_db
from app.core.security import create_access_token, hash_password, verify_password
from app.models import Commodity, Role, User
from app.schemas import CommodityOut, Token, UserCreate, UserOut, UserUpdate

router = APIRouter()


@router.post("/auth/login", response_model=Token, tags=["auth"])
def login(form: OAuth2PasswordRequestForm = Depends(), db: Session = Depends(get_db)) -> Token:
    user = db.scalar(select(User).where(User.username == form.username))
    if user is None or not user.is_active or not verify_password(form.password, user.password_hash):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Nama pengguna atau kata sandi salah.")
    return Token(access_token=create_access_token(user.id, user.role))


@router.get("/auth/me", response_model=UserOut, tags=["auth"])
def me(user: User = Depends(get_current_user)) -> User:
    return user


@router.get("/users", response_model=list[UserOut], tags=["users"])
def list_users(
    db: Session = Depends(get_db), _: User = Depends(require_roles(Role.ADMIN))
) -> list[User]:
    return list(db.scalars(select(User).order_by(User.id)))


@router.post("/users", response_model=UserOut, status_code=201, tags=["users"])
def create_user(
    body: UserCreate, db: Session = Depends(get_db), _: User = Depends(require_roles(Role.ADMIN))
) -> User:
    if db.scalar(select(User).where(User.username == body.username)):
        raise HTTPException(status.HTTP_409_CONFLICT, "Nama pengguna sudah dipakai.")
    user = User(username=body.username, full_name=body.full_name, role=body.role.value,
                password_hash=hash_password(body.password))
    db.add(user)
    db.commit()
    return user


@router.patch("/users/{user_id}", response_model=UserOut, tags=["users"])
def update_user(
    user_id: int,
    body: UserUpdate,
    db: Session = Depends(get_db),
    current: User = Depends(require_roles(Role.ADMIN)),
) -> User:
    target = db.get(User, user_id)
    if target is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Pengguna tidak ditemukan.")
    if target.id == current.id and (
        body.is_active is False or (body.role is not None and body.role != Role.ADMIN)
    ):
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "Tidak dapat menonaktifkan atau menurunkan peran akun Anda sendiri.",
        )
    if body.role is not None:
        target.role = body.role.value
    if body.is_active is not None:
        target.is_active = body.is_active
    if body.password is not None:
        target.password_hash = hash_password(body.password)
    db.commit()
    return target


@router.get("/commodities", response_model=list[CommodityOut], tags=["komoditas"])
def list_commodities(
    db: Session = Depends(get_db), _: User = Depends(get_current_user)
) -> list[Commodity]:
    return list(db.scalars(select(Commodity).order_by(Commodity.id)))
