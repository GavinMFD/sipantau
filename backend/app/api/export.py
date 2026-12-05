"""Endpoint ekspor CSV dan PDF ringkasan bulanan (diizinkan untuk semua peran)."""

from fastapi import APIRouter, Depends, Response
from sqlalchemy.orm import Session

from app.api.analysis import resolve_run
from app.api.deps import get_current_user
from app.core.db import get_db
from app.models import User
from app.services.export import ExportKind, build_csv, build_pdf_summary

router = APIRouter(prefix="/export", tags=["ekspor"])


@router.get("/csv")
def export_csv(
    jenis: ExportKind,
    run_id: int | None = None,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
) -> Response:
    run = resolve_run(db, run_id)
    data = build_csv(db, run, jenis)
    return Response(
        content=data.encode("utf-8-sig"),  # BOM agar Excel membaca UTF-8 Indonesia dengan benar
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="sipantau_{jenis}_run{run.id}.csv"'},
    )


@router.get("/pdf")
def export_pdf(
    run_id: int | None = None,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
) -> Response:
    run = resolve_run(db, run_id)
    pdf = build_pdf_summary(db, run)
    fname = f"sipantau_ringkasan_run{run.id}.pdf"
    return Response(
        content=pdf,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{fname}"'},
    )
