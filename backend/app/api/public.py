"""Endpoint publik baca-saja untuk tampilan masyarakat/user tanpa login."""

from datetime import date

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.analytics.evaluation import MAIN_ITERS
from app.analytics.reliability import STANDARD_NOTE, assess
from app.core.db import get_db
from app.models import (
    AnalysisRun,
    ClusterResult,
    Commodity,
    DataQualityFlag,
    Forecast,
    Observation,
)
from app.schemas.analysis import ForecastItem, ForecastPoint, Keandalan
from app.services.analysis import clean, mae_mape_table, max_eval_iter, primary_model_for_run

router = APIRouter(prefix="/public", tags=["publik"])


class PublicObservation(BaseModel):
    commodity_id: int
    komoditas: str
    bulan: date
    ihk: float
    mtm: float


class PublicCluster(BaseModel):
    commodity_id: int
    komoditas: str
    label: str
    pengamatan_khusus: bool
    std: float | None


class PublicOverview(BaseModel):
    run_id: int | None
    periode_data: str | None
    catatan: str
    jumlah_flag: int
    komoditas: list[dict[str, int | str]]
    observasi: list[PublicObservation]
    klaster: list[PublicCluster]
    proyeksi: list[ForecastItem]


@router.get("/overview", response_model=PublicOverview)
def public_overview(db: Session = Depends(get_db)) -> PublicOverview:
    """Ringkasan publik tanpa login: observasi Kota Palu, klaster & proyeksi run terbaru."""
    coms = list(db.scalars(select(Commodity).order_by(Commodity.id)))
    names = {c.id: c.nama for c in coms}

    obs_rows = db.scalars(
        select(Observation).order_by(Observation.commodity_id, Observation.bulan)
    ).all()
    observasi = [
        PublicObservation(
            commodity_id=o.commodity_id,
            komoditas=names[o.commodity_id],
            bulan=o.bulan,
            ihk=o.ihk,
            mtm=o.mtm,
        )
        for o in obs_rows
    ]
    n_flags = db.scalar(select(func.count(DataQualityFlag.id))) or 0

    run = db.scalar(
        select(AnalysisRun)
        .where(AnalysisRun.status == "selesai")
        .order_by(AnalysisRun.id.desc())
    )
    if run is None:
        return PublicOverview(
            run_id=None,
            periode_data=None,
            catatan=STANDARD_NOTE,
            jumlah_flag=n_flags,
            komoditas=[{"id": c.id, "kode": c.kode, "nama": c.nama} for c in coms],
            observasi=observasi,
            klaster=[],
            proyeksi=[],
        )

    cl_rows = db.scalars(
        select(ClusterResult)
        .where(ClusterResult.run_id == run.id)
        .order_by(ClusterResult.commodity_id)
    ).all()
    klaster = [
        PublicCluster(
            commodity_id=c.commodity_id,
            komoditas=names[c.commodity_id],
            label=c.label,
            pengamatan_khusus=c.pengamatan_khusus,
            std=(c.fitur or {}).get("std"),
        )
        for c in cl_rows
    ]

    fc_rows = db.scalars(
        select(Forecast)
        .where(Forecast.run_id == run.id)
        .order_by(Forecast.commodity_id, Forecast.bulan)
    ).all()
    by_com: dict[int, list[Forecast]] = {}
    for f in fc_rows:
        by_com.setdefault(f.commodity_id, []).append(f)

    n_all = max_eval_iter(db, run.id) or MAIN_ITERS
    primary = primary_model_for_run(run)
    mae = mae_mape_table(db, run.id, n_all).set_index(["commodity_id", "model"])["mae"]
    arima = (run.ringkasan or {}).get("arima", {})
    proyeksi = []
    for cid, pts in by_com.items():
        nama = names[cid]
        m = {
            mod: clean(mae.get((cid, mod))) if (cid, mod) in mae.index else None
            for mod in (primary, "Rata-rata latih", "Nol")
        }
        rel = assess(
            [p.ci_low for p in pts],
            [p.ci_high for p in pts],
            m[primary],
            m["Nol"],
            m["Rata-rata latih"],
        )
        diag = arima.get(nama, {})
        proyeksi.append(
            ForecastItem(
                commodity_id=cid,
                komoditas=nama,
                orde=pts[0].orde,
                titik=[
                    ForecastPoint(bulan=p.bulan, nilai=p.nilai, ci_low=p.ci_low, ci_high=p.ci_high)
                    for p in pts
                ],
                baseline_rata_rata=diag.get("rata_rata_data", 0.0),
                mae_model=m[primary],
                mae_rata_rata=m["Rata-rata latih"],
                mae_nol=m["Nol"],
                keandalan=Keandalan(rendah=rel.rendah, alasan=rel.alasan),
                diagnostik=diag,
            )
        )

    return PublicOverview(
        run_id=run.id,
        periode_data=run.periode_data,
        catatan=STANDARD_NOTE,
        jumlah_flag=n_flags,
        komoditas=[{"id": c.id, "kode": c.kode, "nama": c.nama} for c in coms],
        observasi=observasi,
        klaster=klaster,
        proyeksi=proyeksi,
    )
