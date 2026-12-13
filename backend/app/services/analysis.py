"""Menjalankan pipeline analitik dan menyimpan hasilnya per analysis_run."""

import math
import re
from datetime import date
from typing import Any

import pandas as pd
from sqlalchemy import func, select
from sqlalchemy.engine import Connection, Engine
from sqlalchemy.orm import Session, sessionmaker

from app.analytics.arima import ForecastResult, forecast
from app.analytics.clustering import run_clustering
from app.analytics.data_quality import completeness_warnings
from app.analytics.evaluation import (
    MAIN_ITERS,
    MIN_MONTHS,
    MODELS,
    PRIMARY_MODEL,
    effective_initial_train,
    evaluate_all,
)
from app.core.versions import run_parameters
from app.models import (
    AnalysisRun,
    ClusterResult,
    Commodity,
    DataQualityFlag,
    Evaluation,
    Forecast,
    Observation,
)
from app.services.data_import import load_observations_df

VERSI_PIPELINE = "1.1"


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


def create_run(db: Session, mtm: pd.DataFrame) -> AnalysisRun:
    init_train = effective_initial_train(len(mtm))
    n_iter = max(len(mtm) - init_train, 0)
    run = AnalysisRun(
        periode_data=f"{mtm.index[0]:%Y-%m} s.d. {mtm.index[-1]:%Y-%m} ({len(mtm)} bulan)",
        versi=VERSI_PIPELINE, status="antre",
        parameter=run_parameters(
            kmeans={"init": "k-means++", "n_init": 100, "random_state": 42, "k": [2, 3, 4, 5],
                    "std_ddof": 1},
            arima={"grid_pq": [0, 1, 2], "trend": "c", "adf_autolag": "BIC", "alpha": 0.05,
                   "ljung_box_lag": 10, "kriteria_utama": "BIC", "kriteria_pembanding": "AICc",
                   "tolak_ma_batas_keterbalikan": True, "horizon": 6},
            evaluasi={"latih_awal": init_train, "iterasi_utama": min(MAIN_ITERS, n_iter),
                      "iterasi_ketahanan": n_iter, "model_utama": PRIMARY_MODEL, "model": MODELS}))
    db.add(run)
    db.commit()
    return run


def _order(f: ForecastResult) -> str:
    return "({},{},{})".format(*f.selection.terpilih.order)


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

        n_flags = (
            db.scalar(
                select(func.count(DataQualityFlag.id))
                .join(Observation)
                .where(
                    Observation.bulan >= mtm.index[0].date(),
                    Observation.bulan <= mtm.index[-1].date(),
                )
            )
            or 0
        )
        run.ringkasan = {
            "data": {
                "periode_awal": mtm.index[0].date().isoformat(),
                "periode_akhir": mtm.index[-1].date().isoformat(),
                "jumlah_bulan": len(mtm),
                "jumlah_observasi": int(mtm.size),
                "jumlah_flag": int(n_flags),
            },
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
    t = s.terpilih
    return {"kriteria": "BIC", "orde_terpilih": list(t.order),
            "orde_aic": list(s.aic.order), "orde_bic": list(s.bic.order), "d": s.d,
            "adf_p": s.adf_p, "ljung_p": s.ljung_p, "ljung_lolos": bool(s.ljung_lolos),
            "jarque_bera_p": s.jarque_bera_p,
            "ma_batas_keterbalikan": bool(s.ma_batas_keterbalikan),
            "kandidat_ma_ditolak": s.kandidat_ma_ditolak, "rata_rata_data": rata_rata,
            "aic": float(t.aic), "aicc": float(t.aicc), "bic": float(t.bic),
            "parameter": {n: float(v) for n, v in
                          zip(t.result.param_names, t.result.params, strict=True)}}  # type: ignore[attr-defined]


def max_eval_iter(db: Session, run_id: int) -> int:
    """Jumlah iterasi evaluasi maksimum yang tersimpan pada suatu run."""
    return (
        db.scalar(
            select(Evaluation.iterasi)
            .where(Evaluation.run_id == run_id)
            .order_by(Evaluation.iterasi.desc())
            .limit(1)
        )
        or 0
    )


def primary_model_for_run(run: AnalysisRun) -> str:
    """Model ARIMA utama yang dipakai run (kompatibel mundur dengan run versi 1.0)."""
    ev_cfg = (run.parameter or {}).get("evaluasi") or {}
    if isinstance(ev_cfg, dict) and isinstance(ev_cfg.get("model_utama"), str):
        return str(ev_cfg["model_utama"])
    return "ARIMA-AIC" if run.versi == "1.0" else PRIMARY_MODEL


_PERIODE_RE = re.compile(r"^(\d{4}-\d{2})\s+s\.d\.\s+(\d{4}-\d{2})\s+\((\d+)\s+bulan\)")


def run_data_snapshot(db: Session, run: AnalysisRun) -> dict[str, Any]:
    """Kembalikan metadata data saat run dieksekusi (kompatibel mundur untuk run lama)."""
    saved = ((run.ringkasan or {}).get("data")) or {}
    if isinstance(saved, dict) and saved.get("periode_awal") and saved.get("periode_akhir"):
        return {
            "periode_awal": date.fromisoformat(str(saved["periode_awal"])),
            "periode_akhir": date.fromisoformat(str(saved["periode_akhir"])),
            "jumlah_bulan": int(saved["jumlah_bulan"]),
            "jumlah_observasi": int(saved["jumlah_observasi"]),
            "jumlah_flag": int(saved.get("jumlah_flag", 0)),
        }
    m = _PERIODE_RE.match(run.periode_data or "")
    if m:
        awal = date.fromisoformat(f"{m.group(1)}-01")
        akhir = date.fromisoformat(f"{m.group(2)}-01")
        n_bulan = int(m.group(3))
        n_kom = db.scalar(select(func.count(Commodity.id))) or 8
        n_flags = (
            db.scalar(
                select(func.count(DataQualityFlag.id))
                .join(Observation)
                .where(Observation.bulan >= awal, Observation.bulan <= akhir)
            )
            or 0
        )
        return {
            "periode_awal": awal,
            "periode_akhir": akhir,
            "jumlah_bulan": n_bulan,
            "jumlah_observasi": n_bulan * int(n_kom),
            "jumlah_flag": int(n_flags),
        }
    n_flags = db.scalar(select(func.count(DataQualityFlag.id))) or 0
    return {
        "periode_awal": None,
        "periode_akhir": None,
        "jumlah_bulan": 0,
        "jumlah_observasi": 0,
        "jumlah_flag": int(n_flags),
    }


def initial_train_for_run(run: AnalysisRun, jumlah_bulan: int) -> int:
    """Jumlah bulan latih awal yang dipakai run pada skema expanding window."""
    ev_cfg = (run.parameter or {}).get("evaluasi") or {}
    if isinstance(ev_cfg, dict) and isinstance(ev_cfg.get("latih_awal"), int):
        return int(ev_cfg["latih_awal"])
    return effective_initial_train(jumlah_bulan if jumlah_bulan > 0 else 36)


def recover_stale_runs(db: Session) -> int:
    """Tandai run 'antre'/'berjalan' yang yatim akibat restart server menjadi 'gagal'."""
    stale = list(
        db.scalars(select(AnalysisRun).where(AnalysisRun.status.in_(("antre", "berjalan"))))
    )
    for r in stale:
        r.status = "gagal"
        r.pesan_error = "Eksekusi terhenti karena server dimulai ulang."
    if stale:
        db.commit()
    return len(stale)


def mae_mape_table(db: Session, run_id: int, n_iter: int) -> pd.DataFrame:
    """MAE/MAPE per (commodity_id, model) pada n_iter iterasi pertama."""
    rows = db.execute(select(Evaluation.commodity_id, Evaluation.model, Evaluation.iterasi,
                             Evaluation.mae, Evaluation.mape)
                      .where(Evaluation.run_id == run_id)).all()
    df = pd.DataFrame(rows, columns=["commodity_id", "model", "iterasi", "mae", "mape"])
    sub = df[df["iterasi"] <= n_iter]
    return sub.groupby(["commodity_id", "model"]).agg(mae=("mae", "mean"),
                                                      mape=("mape", "mean")).reset_index()
