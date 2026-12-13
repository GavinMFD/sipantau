"""Endpoint catatan lapangan: /notes."""

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.models import Commodity, FieldNote
from app.schemas.analysis import NoteCreate, NoteOut, NoteUpdate

router = APIRouter(tags=["catatan"])


def _out(n: FieldNote, nama: str) -> NoteOut:
    return NoteOut(
        id=n.id,
        commodity_id=n.commodity_id,
        komoditas=nama,
        tanggal=n.tanggal,
        catatan=n.catatan,
        penulis=n.penulis,
        created_at=n.created_at,
    )


@router.get("/notes", response_model=list[NoteOut])
def list_notes(
    commodity_id: int | None = None,
    db: Session = Depends(get_db),
) -> list[NoteOut]:
    q = (
        select(FieldNote, Commodity.nama)
        .join(Commodity)
        .order_by(FieldNote.tanggal.desc(), FieldNote.id.desc())
    )
    if commodity_id is not None:
        q = q.where(FieldNote.commodity_id == commodity_id)
    return [_out(n, nama) for n, nama in db.execute(q).all()]


@router.post("/notes", response_model=NoteOut, status_code=201)
def create_note(
    body: NoteCreate,
    db: Session = Depends(get_db),
) -> NoteOut:
    com = db.get(Commodity, body.commodity_id)
    if com is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Komoditas tidak ditemukan.")
    penulis = body.penulis.strip() or "TPID Kota Palu"
    note = FieldNote(
        commodity_id=com.id,
        tanggal=body.tanggal,
        catatan=body.catatan.strip(),
        penulis=penulis,
    )
    db.add(note)
    db.commit()
    return _out(note, com.nama)


@router.put("/notes/{note_id}", response_model=NoteOut)
def update_note(
    note_id: int,
    body: NoteUpdate,
    db: Session = Depends(get_db),
) -> NoteOut:
    note = db.get(FieldNote, note_id)
    if note is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Catatan tidak ditemukan.")
    note.catatan = body.catatan.strip()
    db.commit()
    com = db.get(Commodity, note.commodity_id)
    return _out(note, com.nama if com else "")


@router.delete("/notes/{note_id}", status_code=204)
def delete_note(
    note_id: int,
    db: Session = Depends(get_db),
) -> Response:
    note = db.get(FieldNote, note_id)
    if note is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Catatan tidak ditemukan.")
    db.delete(note)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
