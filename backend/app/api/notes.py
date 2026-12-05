"""Endpoint catatan lapangan: /notes."""

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, require_roles
from app.core.db import get_db
from app.models import Commodity, FieldNote, Role, User
from app.schemas.analysis import NoteCreate, NoteOut, NoteUpdate

router = APIRouter(tags=["catatan"])


def _out(n: FieldNote, nama: str, penulis: str) -> NoteOut:
    return NoteOut(
        id=n.id,
        commodity_id=n.commodity_id,
        komoditas=nama,
        tanggal=n.tanggal,
        catatan=n.catatan,
        user_id=n.user_id,
        penulis=penulis,
        created_at=n.created_at,
    )


def _get_editable_note(note_id: int, db: Session, user: User) -> FieldNote:
    note = db.get(FieldNote, note_id)
    if note is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Catatan tidak ditemukan.")
    if user.role != Role.ADMIN.value and note.user_id != user.id:
        raise HTTPException(
            status.HTTP_403_FORBIDDEN,
            "Hanya penulis catatan atau admin yang dapat mengubah atau menghapus catatan ini.",
        )
    return note


@router.get("/notes", response_model=list[NoteOut])
def list_notes(
    commodity_id: int | None = None,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
) -> list[NoteOut]:
    q = (
        select(FieldNote, Commodity.nama, User.full_name, User.username)
        .join(Commodity)
        .join(User)
        .order_by(FieldNote.tanggal.desc(), FieldNote.id.desc())
    )
    if commodity_id is not None:
        q = q.where(FieldNote.commodity_id == commodity_id)
    return [_out(n, nama, full or uname) for n, nama, full, uname in db.execute(q).all()]


@router.post("/notes", response_model=NoteOut, status_code=201)
def create_note(
    body: NoteCreate,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles(Role.ADMIN, Role.ANALIS)),
) -> NoteOut:
    com = db.get(Commodity, body.commodity_id)
    if com is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Komoditas tidak ditemukan.")
    note = FieldNote(
        commodity_id=com.id, tanggal=body.tanggal, catatan=body.catatan.strip(), user_id=user.id
    )
    db.add(note)
    db.commit()
    return _out(note, com.nama, user.full_name or user.username)


@router.put("/notes/{note_id}", response_model=NoteOut)
def update_note(
    note_id: int,
    body: NoteUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles(Role.ADMIN, Role.ANALIS)),
) -> NoteOut:
    note = _get_editable_note(note_id, db, user)
    note.catatan = body.catatan.strip()
    db.commit()
    com = db.get(Commodity, note.commodity_id)
    author = db.get(User, note.user_id)
    penulis = (author.full_name or author.username) if author else ""
    return _out(note, com.nama if com else "", penulis)


@router.delete("/notes/{note_id}", status_code=204)
def delete_note(
    note_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles(Role.ADMIN, Role.ANALIS)),
) -> Response:
    note = _get_editable_note(note_id, db, user)
    db.delete(note)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
