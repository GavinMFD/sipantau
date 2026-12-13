"""Ekspor hasil analisis ke CSV (klaster, ramalan, evaluasi) dan PDF ringkasan bulanan."""

import csv
import io
from typing import Literal

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import cm
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.analytics.evaluation import MAIN_ITERS, MODELS, mape_category
from app.analytics.reliability import STANDARD_NOTE, assess
from app.models import AnalysisRun, ClusterResult, Commodity, Evaluation, Forecast
from app.services.analysis import (
    clean,
    mae_mape_table,
    max_eval_iter,
    primary_model_for_run,
    run_data_snapshot,
)

ExportKind = Literal["klaster", "ramalan", "evaluasi"]


def _fmt(v: float | None, digits: int = 2) -> str:
    return "-" if v is None else f"{v:.{digits}f}".replace(".", ",")


def _forecast_items(db: Session, run: AnalysisRun) -> list[dict[str, object]]:
    rows = db.execute(
        select(Forecast, Commodity.nama)
        .join(Commodity)
        .where(Forecast.run_id == run.id)
        .order_by(Commodity.id, Forecast.bulan)
    ).all()
    by_com: dict[int, list[tuple[Forecast, str]]] = {}
    for f, nama in rows:
        by_com.setdefault(f.commodity_id, []).append((f, nama))
    n_all = max_eval_iter(db, run.id) or MAIN_ITERS
    primary = primary_model_for_run(run)
    mae = mae_mape_table(db, run.id, n_all).set_index(["commodity_id", "model"])["mae"]
    arima = (run.ringkasan or {}).get("arima", {})
    items = []
    for cid, pts in by_com.items():
        nama = pts[0][1]
        m = {
            mod: clean(mae.get((cid, mod))) if (cid, mod) in mae.index else None
            for mod in (primary, "Rata-rata latih", "Nol")
        }
        rel = assess(
            [p.ci_low for p, _ in pts],
            [p.ci_high for p, _ in pts],
            m[primary],
            m["Nol"],
            m["Rata-rata latih"],
        )
        items.append({
            "komoditas": nama,
            "orde": pts[0][0].orde,
            "titik": [p for p, _ in pts],
            "baseline_rata_rata": arima.get(nama, {}).get("rata_rata_data", 0.0),
            "keandalan": rel,
        })
    return items


def build_csv(db: Session, run: AnalysisRun, jenis: ExportKind) -> str:
    buf = io.StringIO()
    w = csv.writer(buf)
    if jenis == "klaster":
        w.writerow(["komoditas", "klaster", "label", "pengamatan_khusus", "silhouette",
                    "std", "rentang", "rata_rata", "maks", "min", "pc1", "pc2"])
        rows = db.execute(
            select(ClusterResult, Commodity.nama)
            .join(Commodity)
            .where(ClusterResult.run_id == run.id)
            .order_by(ClusterResult.klaster, Commodity.id)
        ).all()
        for c, nama in rows:
            f = c.fitur or {}
            w.writerow([nama, c.klaster, c.label, c.pengamatan_khusus, c.silhouette,
                        f.get("std"), f.get("rentang"), f.get("rata_rata"),
                        f.get("maks"), f.get("min"), c.pc1, c.pc2])
    elif jenis == "ramalan":
        w.writerow(["komoditas", "orde", "bulan", "nilai", "ci_low", "ci_high", "lebar_ik95",
                    "baseline_rata_rata", "baseline_nol", "keandalan_rendah", "alasan_keandalan",
                    "catatan_standar"])
        for it in _forecast_items(db, run):
            rel = it["keandalan"]
            alasan = "; ".join(rel.alasan)  # type: ignore[attr-defined]
            for p in it["titik"]:  # type: ignore[attr-defined]
                w.writerow([it["komoditas"], it["orde"], p.bulan.isoformat(), p.nilai, p.ci_low,
                            p.ci_high, p.ci_high - p.ci_low, it["baseline_rata_rata"], 0.0,
                            rel.rendah, alasan, STANDARD_NOTE])  # type: ignore[attr-defined]
    else:
        w.writerow(["komoditas", "model", "mae_utama", "mape_utama", "kategori_mape",
                    "mae_ketahanan", "mape_ketahanan"])
        n_all = db.scalar(
            select(Evaluation.iterasi).where(Evaluation.run_id == run.id)
            .order_by(Evaluation.iterasi.desc()).limit(1)
        ) or 0
        main = mae_mape_table(db, run.id, MAIN_ITERS).set_index(["commodity_id", "model"])
        rob = mae_mape_table(db, run.id, n_all).set_index(["commodity_id", "model"])
        names = {c.id: c.nama for c in db.scalars(select(Commodity))}
        for (cid, model), r in main.sort_index().iterrows():
            mape = clean(r["mape"])
            w.writerow([names[int(cid)], model, clean(r["mae"]), mape,
                        None if mape is None else mape_category(mape),
                        clean(rob.loc[(cid, model), "mae"]),
                        clean(rob.loc[(cid, model), "mape"])])
    return buf.getvalue()


def _styled_table(data: list[list[str]], col_widths: list[float] | None = None) -> Table:
    t = Table(data, colWidths=col_widths, repeatRows=1)
    t.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#065f46")),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
        ("FONTSIZE", (0, 0), (-1, -1), 8),
        ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#cbd5e1")),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#f8fafc")]),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("PADDING", (0, 0), (-1, -1), 4),
    ]))
    return t


def build_pdf_summary(db: Session, run: AnalysisRun) -> bytes:
    """Bangun PDF ringkasan bulanan dengan teks standar dan lencana keandalan."""
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, leftMargin=1.5 * cm, rightMargin=1.5 * cm,
                            topMargin=1.5 * cm, bottomMargin=1.5 * cm)
    styles = getSampleStyleSheet()
    note_style = ParagraphStyle("Note", parent=styles["Normal"], fontSize=9,
                                backColor=colors.HexColor("#fef3c7"), borderPadding=6,
                                textColor=colors.HexColor("#78350f"))
    small = ParagraphStyle("Small", parent=styles["Normal"], fontSize=8.5, leading=11)

    story: list[object] = [
        Paragraph("Ringkasan Bulanan SIPANTAU-Palu", styles["Title"]),
        Paragraph(f"Run #{run.id} | Periode data: {run.periode_data} | "
                  f"Tanggal: {run.tanggal.strftime('%Y-%m-%d %H:%M UTC')}", small),
        Spacer(1, 8),
        Paragraph(f"<b>Peringatan:</b> {STANDARD_NOTE}", note_style),
        Spacer(1, 10),
    ]

    # 1. Klasterisasi
    cl_rows = db.execute(
        select(ClusterResult, Commodity.nama)
        .join(Commodity)
        .where(ClusterResult.run_id == run.id)
        .order_by(ClusterResult.klaster, Commodity.id)
    ).all()
    story.append(Paragraph("1. Ringkasan Klasterisasi Kerentanan Harga", styles["Heading2"]))
    cl_table = [["Komoditas", "Klaster", "Std MtM", "Silhouette", "Catatan"]]
    for c, nama in cl_rows:
        std_val = (c.fitur or {}).get("std")
        catatan = "Pengamatan Khusus" if c.pengamatan_khusus else "-"
        cl_table.append([nama, c.label, _fmt(std_val), _fmt(c.silhouette, 3), catatan])
    story.append(_styled_table(cl_table, [4.2 * cm, 3.2 * cm, 2.2 * cm, 2.4 * cm, 5.5 * cm]))
    story.append(Spacer(1, 10))

    # 2. Proyeksi bulan pertama + lencana keandalan
    story.append(Paragraph("2. Ringkasan Proyeksi Bulan Pertama & Status Keandalan",
                           styles["Heading2"]))
    fc_table = [["Komoditas", "Orde", "Bulan", "Proyeksi (%)", "IK 95%", "Status Keandalan"]]
    for it in _forecast_items(db, run):
        p0 = it["titik"][0]  # type: ignore[index]
        rel = it["keandalan"]
        lencana = "Keandalan rendah" if rel.rendah else "Memenuhi syarat dasar"  # type: ignore[attr-defined]
        fc_table.append([
            str(it["komoditas"]), str(it["orde"]), p0.bulan.strftime("%Y-%m"),
            _fmt(p0.nilai), f"{_fmt(p0.ci_low)} s.d. {_fmt(p0.ci_high)}", lencana,
        ])
    widths = [3.6 * cm, 1.8 * cm, 2.0 * cm, 2.3 * cm, 4.0 * cm, 3.8 * cm]
    story.append(_styled_table(fc_table, widths))
    story.append(Spacer(1, 10))

    # 3. Perbandingan MAE rata-rata + kualitas data
    story.append(Paragraph("3. Perbandingan Rata-rata MAE & Kualitas Data", styles["Heading2"]))
    n_all = db.scalar(
        select(Evaluation.iterasi).where(Evaluation.run_id == run.id)
        .order_by(Evaluation.iterasi.desc()).limit(1)
    ) or 0
    main = mae_mape_table(db, run.id, MAIN_ITERS).groupby("model")["mae"].mean()
    rob = mae_mape_table(db, run.id, n_all).groupby("model")["mae"].mean()
    ev_table = [
        ["Model", f"MAE Utama ({min(MAIN_ITERS, n_all)} iter)", f"MAE Ketahanan ({n_all} iter)"]
    ]
    for m in MODELS:
        if m in main.index:
            ev_table.append([m, _fmt(clean(main[m])), _fmt(clean(rob[m]))])
    story.append(_styled_table(ev_table, [6.0 * cm, 5.5 * cm, 6.0 * cm]))
    story.append(Spacer(1, 8))

    n_flags = run_data_snapshot(db, run)["jumlah_flag"]
    story.append(Paragraph(
        f"Jumlah flag kualitas data tercatat pada periode run ini (ditandai tanpa dihapus): "
        f"<b>{n_flags}</b>.",
        small,
    ))
    doc.build(story)  # type: ignore[arg-type]
    return buf.getvalue()
