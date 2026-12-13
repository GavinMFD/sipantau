"""Endpoint hasil analisis: /runs, /clusters, /forecasts, /evaluations."""

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.analytics.evaluation import MAIN_ITERS, MODELS, mape_category
from app.analytics.reliability import STANDARD_NOTE, assess
from app.core.db import get_db
from app.models import AnalysisRun, ClusterResult, Commodity, Forecast
from app.schemas.analysis import (
    ClusterMember,
    ClustersOut,
    EvalRow,
    EvaluationsOut,
    ForecastItem,
    ForecastPoint,
    ForecastsOut,
    Keandalan,
    KMetric,
    ModelAverage,
    RunOut,
)
from app.services.analysis import (
    AnalysisInputError,
    clean,
    create_run,
    initial_train_for_run,
    load_panel,
    mae_mape_table,
    max_eval_iter,
    primary_model_for_run,
    run_data_snapshot,
    run_in_background,
)

router = APIRouter(tags=["analisis"])


def resolve_run(db: Session, run_id: int | None) -> AnalysisRun:
    """run_id eksplisit, atau run 'selesai' terbaru bila dikosongkan."""
    if run_id is None:
        run = db.scalar(select(AnalysisRun).where(AnalysisRun.status == "selesai")
                        .order_by(AnalysisRun.id.desc()))
        if run is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Belum ada analisis yang selesai.")
        return run
    run = db.get(AnalysisRun, run_id)
    if run is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Run analisis tidak ditemukan.")
    if run.status != "selesai":
        raise HTTPException(status.HTTP_409_CONFLICT,
                            f"Run {run_id} berstatus '{run.status}', hasil belum tersedia.")
    return run


@router.get("/runs", response_model=list[RunOut])
def list_runs(db: Session = Depends(get_db)) -> list[AnalysisRun]:
    return list(db.scalars(select(AnalysisRun).order_by(AnalysisRun.id.desc())))


@router.get("/runs/{run_id}", response_model=RunOut)
def get_run(run_id: int, db: Session = Depends(get_db)) -> AnalysisRun:
    run = db.get(AnalysisRun, run_id)
    if run is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Run analisis tidak ditemukan.")
    return run


@router.post("/runs", response_model=RunOut, status_code=status.HTTP_202_ACCEPTED)
def start_run(
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
) -> AnalysisRun:
    """Jadwalkan analisis di latar belakang; pantau statusnya via GET /runs/{id}."""
    active_id = db.scalar(
        select(AnalysisRun.id).where(AnalysisRun.status.in_(("antre", "berjalan"))).limit(1)
    )
    if active_id is not None:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            f"Analisis #{active_id} sedang berjalan; tunggu hingga selesai sebelum memulai lagi.",
        )
    try:
        mtm = load_panel(db)
    except AnalysisInputError as e:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(e)) from None
    run = create_run(db, mtm)
    background_tasks.add_task(run_in_background, run.id, mtm, db.get_bind())
    return run


@router.get("/clusters", response_model=ClustersOut)
def clusters(
    run_id: int | None = None,
    db: Session = Depends(get_db),
) -> ClustersOut:
    run = resolve_run(db, run_id)
    rows = db.execute(select(ClusterResult, Commodity.nama).join(Commodity)
                      .where(ClusterResult.run_id == run.id).order_by(ClusterResult.klaster,
                                                                       Commodity.id)).all()
    ring = (run.ringkasan or {}).get("klaster", {})
    metrik = [KMetric(**m) for m in ring.get("metrik", [])]
    return ClustersOut(
        run_id=run.id, k_terbaik=ring.get("k_terbaik", 0), metrik=metrik,
        anggota=[ClusterMember(commodity_id=c.commodity_id, komoditas=nama, klaster=c.klaster,
                               label=c.label, silhouette=c.silhouette,
                               pengamatan_khusus=c.pengamatan_khusus, fitur=c.fitur, pc1=c.pc1,
                               pc2=c.pc2) for c, nama in rows],
        rata_std=ring.get("rata_std", {}), pca_variance=ring.get("pca_variance", []),
        peringatan=[w for m in metrik for w in m.peringatan])


@router.get("/forecasts", response_model=ForecastsOut)
def forecasts(
    run_id: int | None = None,
    commodity_id: int | None = None,
    db: Session = Depends(get_db),
) -> ForecastsOut:
    run = resolve_run(db, run_id)
    q = (select(Forecast, Commodity.nama).join(Commodity).where(Forecast.run_id == run.id)
         .order_by(Commodity.id, Forecast.bulan))
    if commodity_id is not None:
        q = q.where(Forecast.commodity_id == commodity_id)
    by_com: dict[int, list[tuple[Forecast, str]]] = {}
    for f, nama in db.execute(q).all():
        by_com.setdefault(f.commodity_id, []).append((f, nama))

    n_all = max_eval_iter(db, run.id) or MAIN_ITERS
    primary = primary_model_for_run(run)
    mae = mae_mape_table(db, run.id, n_all).set_index(["commodity_id", "model"])["mae"]
    arima = (run.ringkasan or {}).get("arima", {})
    items = []
    for cid, pts in by_com.items():
        nama = pts[0][1]
        m = {mod: clean(mae.get((cid, mod))) if (cid, mod) in mae.index else None
             for mod in (primary, "Rata-rata latih", "Nol")}
        rel = assess([p.ci_low for p, _ in pts], [p.ci_high for p, _ in pts], m[primary],
                     m["Nol"], m["Rata-rata latih"])
        diag = arima.get(nama, {})
        items.append(ForecastItem(
            commodity_id=cid, komoditas=nama, orde=pts[0][0].orde,
            titik=[ForecastPoint(bulan=p.bulan, nilai=p.nilai, ci_low=p.ci_low, ci_high=p.ci_high)
                   for p, _ in pts],
            baseline_rata_rata=diag.get("rata_rata_data", 0.0),
            mae_model=m[primary], mae_rata_rata=m["Rata-rata latih"], mae_nol=m["Nol"],
            keandalan=Keandalan(rendah=rel.rendah, alasan=rel.alasan), diagnostik=diag))
    snap = run_data_snapshot(db, run)
    return ForecastsOut(
        run_id=run.id,
        periode_awal=snap["periode_awal"],
        periode_akhir=snap["periode_akhir"],
        catatan=STANDARD_NOTE,
        items=items,
    )


@router.get("/evaluations", response_model=EvaluationsOut)
def evaluations(
    run_id: int | None = None,
    db: Session = Depends(get_db),
) -> EvaluationsOut:
    run = resolve_run(db, run_id)
    n_all = max_eval_iter(db, run.id)
    main = mae_mape_table(db, run.id, MAIN_ITERS).set_index(["commodity_id", "model"])
    robust = mae_mape_table(db, run.id, n_all).set_index(["commodity_id", "model"])
    names = {c.id: c.nama for c in db.scalars(select(Commodity))}
    baris = []
    for (cid, model), r in main.sort_index().iterrows():
        mape = clean(r["mape"])
        baris.append(EvalRow(
            commodity_id=int(cid), komoditas=names[int(cid)], model=str(model),
            mae=clean(r["mae"]), mape=mape,
            kategori_mape=None if mape is None else mape_category(mape),
            mae_ketahanan=clean(robust.loc[(cid, model), "mae"]),
            mape_ketahanan=clean(robust.loc[(cid, model), "mape"])))
    avg_main = main.groupby("model")["mae"].mean()
    avg_rob = robust.groupby("model")["mae"].mean()
    rata = [ModelAverage(model=m, mae=clean(avg_main.get(m)), mae_ketahanan=clean(avg_rob.get(m)))
            for m in MODELS if m in avg_main.index]
    terendah = min(
        rata,
        key=lambda r: (
            r.mae_ketahanan
            if r.mae_ketahanan is not None
            else (r.mae if r.mae is not None else float("inf"))
        ),
    ).model if rata else None
    nol = ((run.ringkasan or {}).get("evaluasi") or {}).get("aktual_nol_dikeluarkan", 0)
    snap = run_data_snapshot(db, run)
    latih_awal = initial_train_for_run(run, snap["jumlah_bulan"])
    return EvaluationsOut(
        run_id=run.id,
        latih_awal=latih_awal,
        iterasi_utama=min(MAIN_ITERS, n_all),
        iterasi_ketahanan=n_all,
        periode_awal=snap["periode_awal"],
        periode_akhir=snap["periode_akhir"],
        jumlah_bulan=snap["jumlah_bulan"],
        jumlah_observasi=snap["jumlah_observasi"],
        jumlah_flag=snap["jumlah_flag"],
        baris=baris,
        rata_rata=rata,
        model_mae_terendah=terendah,
        aktual_nol_dikeluarkan=nol,
    )
