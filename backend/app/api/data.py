"""Endpoint komoditas, unggah data, observasi, dan kualitas data."""

from datetime import date

from fastapi import APIRouter, Depends, HTTPException, UploadFile, status
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload, selectinload

from app.analytics.data_quality import (
    DataValidationError,
    completeness_warnings,
    read_table,
    validate,
)
from app.core.db import get_db
from app.models import Commodity, DataQualityFlag, Observation
from app.schemas import (
    CommodityOut,
    DataQualityOut,
    DataQualitySummary,
    FlagOut,
    FlagUpdate,
    ObservationOut,
    UploadResult,
)
from app.services.data_import import import_observations, load_observations_df, refresh_flags

router = APIRouter(tags=["data"])
MAX_UPLOAD_BYTES = 5 * 1024 * 1024


def _commodity_names(db: Session) -> list[str]:
    return list(db.scalars(select(Commodity.nama).order_by(Commodity.id)))


@router.get("/commodities", response_model=list[CommodityOut], tags=["komoditas"])
def list_commodities(db: Session = Depends(get_db)) -> list[Commodity]:
    return list(db.scalars(select(Commodity).order_by(Commodity.id)))


@router.post("/data/upload", response_model=UploadResult)
def upload(
    file: UploadFile,
    replace: bool = False,
    db: Session = Depends(get_db),
) -> UploadResult:
    """Unggah CSV/Excel. Jika ada kesalahan validasi, tidak ada baris yang disimpan.

    Set ``replace=true`` untuk mengganti seluruh data observasi yang ada di database.
    """
    content = file.file.read(MAX_UPLOAD_BYTES + 1)
    if len(content) > MAX_UPLOAD_BYTES:
        raise HTTPException(status.HTTP_413_CONTENT_TOO_LARGE, "Ukuran berkas melebihi 5 MB.")
    names = _commodity_names(db)
    try:
        result = validate(read_table(content, file.filename or ""), names)
    except DataValidationError as e:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            {"pesan": "Data ditolak; tidak ada yang disimpan.", "kesalahan": e.errors},
        ) from None
    imp = import_observations(db, result.data, replace=replace)
    n_flags = refresh_flags(db)
    db.commit()
    return UploadResult(
        jumlah_baris=len(result.data), ditambah=imp.ditambah, diperbarui=imp.diperbarui,
        tidak_berubah=imp.tidak_berubah, jumlah_flag=n_flags,
        peringatan=completeness_warnings(load_observations_df(db), names),
    )


@router.get("/observations", response_model=list[ObservationOut])
def list_observations(
    commodity_id: int | None = None,
    start_bulan: date | None = None,
    end_bulan: date | None = None,
    db: Session = Depends(get_db),
) -> list[ObservationOut]:
    q = (select(Observation).options(joinedload(Observation.commodity),
                                     selectinload(Observation.flags))
         .order_by(Observation.commodity_id, Observation.bulan))
    if commodity_id is not None:
        q = q.where(Observation.commodity_id == commodity_id)
    if start_bulan is not None:
        q = q.where(Observation.bulan >= start_bulan)
    if end_bulan is not None:
        q = q.where(Observation.bulan <= end_bulan)
    return [
        ObservationOut(id=o.id, komoditas=o.commodity.nama, bulan=o.bulan, ihk=o.ihk, mtm=o.mtm,
                       ytd=o.ytd, yoy=o.yoy, andil=o.andil, jumlah_flag=len(o.flags))
        for o in db.scalars(q)
    ]


def _flag_out(f: DataQualityFlag) -> FlagOut:
    o = f.observation
    return FlagOut(id=f.id, komoditas=o.commodity.nama, bulan=o.bulan, ihk=o.ihk, mtm=o.mtm,
                   jenis=f.jenis, keterangan=f.keterangan,
                   status_konfirmasi_bps=f.status_konfirmasi_bps)  # type: ignore[arg-type]


@router.get("/data-quality", response_model=DataQualityOut)
def data_quality(db: Session = Depends(get_db)) -> DataQualityOut:
    df = load_observations_df(db)
    flags = list(db.scalars(
        select(DataQualityFlag)
        .options(joinedload(DataQualityFlag.observation).joinedload(Observation.commodity))
        .join(Observation).order_by(Observation.bulan, Observation.commodity_id)
    ))
    empty = df.empty
    return DataQualityOut(
        ringkasan=DataQualitySummary(
            periode_awal=None if empty else df["bulan"].min().date(),
            periode_akhir=None if empty else df["bulan"].max().date(),
            jumlah_bulan=df["bulan"].nunique(),
            jumlah_observasi=len(df),
            jumlah_flag=len(flags),
            peringatan=completeness_warnings(df, _commodity_names(db)),
        ),
        flags=[_flag_out(f) for f in flags],
    )


@router.patch("/data-quality/{flag_id}", response_model=FlagOut)
def update_flag(
    flag_id: int,
    body: FlagUpdate,
    db: Session = Depends(get_db),
) -> FlagOut:
    flag = db.get(DataQualityFlag, flag_id)
    if flag is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Flag kualitas data tidak ditemukan.")
    flag.status_konfirmasi_bps = body.status_konfirmasi_bps
    db.commit()
    return _flag_out(flag)
