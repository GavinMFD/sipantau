"""Evaluasi expanding window satu langkah ke depan + model pembanding. Murni (tanpa web/DB).

Orde dipilih ulang di setiap iterasi HANYA dari data latih (tanpa leakage), dengan penyaringan
akar MA di batas keterbalikan dan koreksi sampel kecil AICc/BIC. Jendela evaluasi otomatis
mengikuti panjang deret waktu yang tersedia setelah INITIAL_TRAIN.
"""

from dataclasses import dataclass

import numpy as np
import pandas as pd

from app.analytics.arima import select_order

PRIMARY_MODEL = "ARIMA-BIC"
MODELS = ["ARIMA-AIC", "ARIMA-BIC", "Rata-rata latih", "Nol", "Naive"]
INITIAL_TRAIN = 34  # Jan 2023 - Okt 2025
MIN_MONTHS = 12  # minimal 1 tahun penuh agar analisis per tahun dapat dijalankan
MIN_INITIAL_TRAIN = 9  # minimal latih awal pada panel pendek (12 bulan -> 9 latih + 3 uji)
MAIN_ITERS = 5  # jendela awal (Nov 2025 - Mar 2026)
ROBUST_ITERS = 12  # acuan data 46 bulan (Nov 2025 - Okt 2026); evaluasi default bersifat dinamis


def effective_initial_train(n_months: int) -> int:
    """Jumlah bulan latih awal untuk expanding window.

    Untuk panel >= 35 bulan memakai acuan skripsi INITIAL_TRAIN (34).
    Untuk panel pendek (12..34 bulan, mis. data per tahun) disesuaikan secara proporsional
    agar evaluasi tetap dapat dijalankan.
    """
    if n_months >= INITIAL_TRAIN + 1:
        return INITIAL_TRAIN
    return max(MIN_INITIAL_TRAIN, min(n_months - 3, round(n_months * 0.75)))


def mape_category(mape: float) -> str:
    if mape < 10:
        return "Sangat akurat"  # istilah kategori MAPE baku; JANGAN dipakai untuk melabeli ramalan
    if mape < 20:
        return "Baik"
    if mape <= 50:
        return "Layak"
    return "Tidak layak"


@dataclass
class IterationRow:
    komoditas: str
    iterasi: int
    bulan: pd.Timestamp
    model: str
    aktual: float
    prediksi: float
    orde: str

    @property
    def abs_error(self) -> float:
        return abs(self.aktual - self.prediksi)


def evaluate_series(
    y: pd.Series,
    komoditas: str,
    n_iter: int | None = None,
    initial_train: int = INITIAL_TRAIN,
) -> list[IterationRow]:
    limit = max(len(y) - initial_train, 0) if n_iter is None else n_iter
    rows: list[IterationRow] = []
    for i in range(limit):
        t = initial_train + i
        if t >= len(y):
            break
        train, actual = y.iloc[:t], float(y.iloc[t])
        sel = select_order(train.to_numpy(), ljung_fallback=False, reject_ma_edge=True)

        def one_step(cand: object) -> float:
            return float(np.asarray(cand.result.forecast(1))[0])  # type: ignore[attr-defined]

        preds = {
            "ARIMA-AIC": (one_step(sel.aic), "x".join(map(str, sel.aic.order))),
            "ARIMA-BIC": (one_step(sel.bic), "x".join(map(str, sel.bic.order))),
            "Rata-rata latih": (float(train.mean()), "-"),
            "Nol": (0.0, "-"),
            "Naive": (float(train.iloc[-1]), "-"),
        }
        for m, (p, o) in preds.items():
            rows.append(IterationRow(komoditas, i + 1, y.index[t], m, actual, p, o))
    return rows


def evaluate_all(
    mtm: pd.DataFrame, n_iter: int | None = None, initial_train: int | None = None
) -> pd.DataFrame:
    """mtm: baris = bulan, kolom = komoditas. Hasil: tabel panjang (komoditas, iterasi, model)."""
    init_train = effective_initial_train(len(mtm)) if initial_train is None else initial_train
    rows = [
        r for c in mtm.columns for r in evaluate_series(mtm[c].dropna(), c, n_iter, init_train)
    ]
    df = pd.DataFrame([r.__dict__ | {"abs_error": r.abs_error} for r in rows])
    # MAPE per titik; aktual = 0 tidak terdefinisi -> NaN dan dilewati saat dirata-ratakan.
    df["ape"] = np.where(df["aktual"] != 0, df["abs_error"] / df["aktual"].abs() * 100, np.nan)
    # Aktual = 0 dikeluarkan dari MAPE (MAE tidak terpengaruh); jumlahnya dicatat.
    nol = (df["aktual"] == 0) & (df["model"] == PRIMARY_MODEL)
    df.attrs["aktual_nol_dikeluarkan"] = int(nol.sum())
    return df


def summarize(ev: pd.DataFrame, n_iter: int | None = None) -> pd.DataFrame:
    """MAE & MAPE per (komoditas, model) pada n_iter iterasi pertama (default: seluruh iterasi)."""
    sub = ev if n_iter is None else ev[ev["iterasi"] <= n_iter]
    return (
        sub.groupby(["komoditas", "model"])
        .agg(mae=("abs_error", "mean"), mape=("ape", "mean"))
        .reset_index()
    )


def mean_mae(ev: pd.DataFrame, n_iter: int | None = None) -> pd.Series:
    """Rata-rata MAE antar komoditas per model (default: seluruh iterasi)."""
    s = summarize(ev, n_iter)
    return s.groupby("model")["mae"].mean().reindex(MODELS)
