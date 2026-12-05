"""Menjalankan pipeline analitik dan menyimpan hasilnya per analysis_run."""

import math
from typing import Any

import pandas as pd
from sqlalchemy import select
from sqlalchemy.engine import Connection, Engine
from sqlalchemy.orm import Session, sessionmaker

from app.analytics.arima import ForecastResult, forecast
from app.analytics.clustering import run_clustering
from app.analytics.data_quality import completeness_warnings
from app.analytics.evaluation import INITIAL_TRAIN, MAIN_ITERS, MODELS, ROBUST_ITERS, evaluate_all
from app.core.versions import run_parameters
from app.models import AnalysisRun, ClusterResult, Commodity, Evaluation, Forecast
from app.services.data_import import load_observations_df

VERSI_PIPELINE = "1.0"
MIN_MONTHS = INITIAL_TRAIN + 1  # data latih awal + minimal satu titik uji


class AnalysisInputError(Exception):
    """Data belum memadai untuk dianalisis (pesan ditampilkan ke pengguna)."""


def clean(x: float) -> float | None:
    """NaN -> None agar aman untuk JSON."""
    return None if x is None or math.isnan(x) else float(x)


def load_panel(db: Session) -> pd.DataFrame:
    """MtM berbentuk lebar (bulan × komoditas), harus lengkap dan cukup panjang."""
    df = load_observations_df(db)
    if df.empty:
        raise AnalysisInputError("Belum ada data observasi. Unggah data terlebih dahulu.")
    names = list(db.scalars(select(Commodity.nama).order_by(Commodity.id)))
    mtm = df.pivot(index="bulan", columns="komoditas", values="mtm").reindex(columns=names)
    mtm = mtm.reindex(pd.date_range(mtm.index.min(), mtm.index.max(), freq="MS"))
    if mtm.isna().any().any():
        detail = "; ".join(completeness_warnings(df, names)[:3])
        raise AnalysisInputError(f"Panel data tidak lengkap (bulan × komoditas). {detail}")
    if len(mtm) < MIN_MONTHS:
        raise AnalysisInputError(
            f"Data hanya {len(mtm)} bulan; minimal {MIN_MONTHS} bulan untuk evaluasi.")
    return mtm


def create_run(db: Session, mtm: pd.DataFrame, user_id: int | None) -> AnalysisRun:
    run = AnalysisRun(
        periode_data=f"{mtm.index[0]:%Y-%m} s.d. {mtm.index[-1]:%Y-%m} ({len(mtm)} bulan)",
        versi=VERSI_PIPELINE, status="antre", user_id=user_id,
        parameter=run_parameters(
            kmeans={"init": "k-means++", "n_init": 100, "random_state": 42, "k": [2, 3, 4, 5],
                    "std_ddof": 1},
            arima={"grid_pq": [0, 1, 2], "trend": "c", "adf_autolag": "BIC", "alpha": 0.05,
                   "ljung_box_lag": 10, "horizon": 6},
            evaluasi={"latih_awal": INITIAL_TRAIN, "iterasi_utama": MAIN_ITERS,
                      "iterasi_ketahanan": ROBUST_ITERS, "model": MODELS}))
    db.add(run)
    db.commit()
    return run


def _order(f: ForecastResult) -> str:
    return "({},{},{})".format(*f.selection.aic.order)


def execute_run(db: Session, run: AnalysisRun, mtm: pd.DataFrame) -> AnalysisRun:
    """Jalankan K-Means + ARIMA + evaluasi; simpan atomik. Gagal -> status 'gagal'."""
    run_id = run.id
    run.status = "berjalan"
    db.commit()
    try:
        ids = {c.nama: c.id for c in db.scalars(select(Commodity))}
        cl = run_clustering(mtm)
        fcs = {n: forecast(mtm[n], 6) for n in mtm.columns}
        ev = evaluate_all(mtm)

        for nama, row in cl.klaster.iterrows():
            db.add(ClusterResult(
                run_id=run_id, commodity_id=ids[str(nama)], k=cl.k_terbaik,
                klaster=int(row["klaster"]), label=str(row["label"]),
                silhouette=float(row["silhouette"]), pc1=float(row["pc1"]), pc2=float(row["pc2"]),
                pengamatan_khusus=bool(row["pengamatan_khusus"]),
                fitur={c: float(cl.fitur.loc[nama, c]) for c in cl.fitur.columns}))
        for nama, f in fcs.items():
            for h, bulan in enumerate(f.bulan):
                db.add(Forecast(run_id=run_id, commodity_id=ids[nama], bulan=bulan.date(),
                                nilai=float(f.nilai[h]), ci_low=float(f.ci_low[h]),
                                ci_high=float(f.ci_high[h]), orde=_order(f)))
        for r in ev.itertuples(index=False):
            db.add(Evaluation(run_id=run_id, commodity_id=ids[r.komoditas], model=r.model,
                              iterasi=int(r.iterasi), aktual=float(r.aktual),
                              prediksi=float(r.prediksi), mae=float(r.abs_error),
                              mape=clean(r.ape)))

        run.ringkasan = {
            "klaster": {
                "k_terbaik": cl.k_terbaik,
                "metrik": [{"k": k, "silhouette": h.silhouette, "sse": h.sse, "dbi": h.dbi,
                            "ukuran": h.ukuran, "peringatan": h.peringatan}
                           for k, h in cl.hasil_k.items()],
                "rata_std": cl.rata_std_klaster,
                "pca_variance": cl.pca_variance_ratio,
            },
            "arima": {n: _arima_summary(f, float(mtm[n].mean())) for n, f in fcs.items()},
            "evaluasi": {"aktual_nol_dikeluarkan": ev.attrs.get("aktual_nol_dikeluarkan", 0)},
        }
        run.status = "selesai"
        db.commit()
    except Exception as e:  # noqa: BLE001  semua kegagalan dicatat pada run
        db.rollback()
        run = db.get(AnalysisRun, run_id)  # type: ignore[assignment]
        run.status, run.pesan_error = "gagal", f"{type(e).__name__}: {e}"[:500]
        db.commit()
    return run


def run_in_background(run_id: int, mtm: pd.DataFrame, bind: Engine | Connection) -> None:
    """Jalankan analisis di luar siklus request memakai sesi DB baru.

    shortcut: berjalan in-process (BackgroundTasks FastAPI); cukup untuk 1 instance,
    pindahkan ke worker antrean (mis. Celery/RQ) bila menskalakan multi-worker.
    """
    with sessionmaker(bind=bind, autoflush=False, expire_on_commit=False)() as bg_db:
        run = bg_db.get(AnalysisRun, run_id)
        if run is not None:
            execute_run(bg_db, run, mtm)


def _arima_summary(f: ForecastResult, rata_rata: float) -> dict[str, Any]:
    s = f.selection
    return {"orde_aic": list(s.aic.order), "orde_bic": list(s.bic.order), "d": s.d,
            "adf_p": s.adf_p, "ljung_p": s.ljung_p, "ljung_lolos": bool(s.ljung_lolos),
            "jarque_bera_p": s.jarque_bera_p,
            "ma_batas_keterbalikan": bool(s.ma_batas_keterbalikan), "rata_rata_data": rata_rata}


def mae_mape_table(db: Session, run_id: int, n_iter: int) -> pd.DataFrame:
    """MAE/MAPE per (commodity_id, model) pada n_iter iterasi pertama."""
    rows = db.execute(select(Evaluation.commodity_id, Evaluation.model, Evaluation.iterasi,
                             Evaluation.mae, Evaluation.mape)
                      .where(Evaluation.run_id == run_id)).all()
    df = pd.DataFrame(rows, columns=["commodity_id", "model", "iterasi", "mae", "mape"])
    sub = df[df["iterasi"] <= n_iter]
    return sub.groupby(["commodity_id", "model"]).agg(mae=("mae", "mean"),
                                                      mape=("mape", "mean")).reset_index()
