"""ARIMA per komoditas: ADF, grid AIC/BIC, diagnostik residual, peramalan. Murni (tanpa web/DB)."""

import warnings
from dataclasses import dataclass, field
from itertools import product

import numpy as np
import pandas as pd
from scipy import stats
from statsmodels.stats.diagnostic import acorr_ljungbox
from statsmodels.tsa.arima.model import ARIMA
from statsmodels.tsa.stattools import adfuller

ALPHA = 0.05
PQ_GRID = list(product(range(3), range(3)))  # p, q dalam {0,1,2}
MAX_D = 2
LJUNG_LAG = 10
MA_ROOT_EDGE = 1.05  # |akar MA| < 1,05 (batas keterbalikan = 1) dianggap di batas


@dataclass
class Candidate:
    order: tuple[int, int, int]
    aic: float
    bic: float
    result: object = field(repr=False)


@dataclass
class OrderSelection:
    d: int
    adf_p: float
    kandidat: list[Candidate]  # konvergen, urut AIC naik
    aic: Candidate
    bic: Candidate
    ljung_p: float
    ljung_lolos: bool  # False bila tak satu pun kandidat lolos white noise (pakai AIC terendah)
    jarque_bera_p: float
    ma_batas_keterbalikan: bool


@dataclass
class ForecastResult:
    selection: OrderSelection
    bulan: list[pd.Timestamp]
    nilai: np.ndarray
    ci_low: np.ndarray
    ci_high: np.ndarray


def adf_difference(y: np.ndarray) -> tuple[int, float]:
    """Kembalikan (d, p-value ADF pada deret yang dipakai). ADF autolag='BIC', alpha 5%."""
    d, series = 0, np.asarray(y, float)
    while True:
        flat = np.ptp(series) == 0
        p = 0.0 if flat else float(adfuller(series, autolag="BIC", result_object=False)[1])
        if p < ALPHA or d >= MAX_D:
            return d, p
        series, d = np.diff(series), d + 1


def _fit(y: np.ndarray, order: tuple[int, int, int]) -> Candidate | None:
    # shortcut: konstanta hanya dipakai bila d=0 (ARIMA statsmodels tak mengizinkan trend 'c' d>0).
    trend = "c" if order[1] == 0 else "n"
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        try:
            res = ARIMA(y, order=order, trend=trend).fit()
        except Exception:  # noqa: BLE001  kegagalan numerik = tidak konvergen
            return None
    if not res.mle_retvals.get("converged", True) or not np.isfinite(res.aic):
        return None
    return Candidate(order, float(res.aic), float(res.bic), res)


def _ljung_p(resid: np.ndarray) -> float:
    return float(acorr_ljungbox(resid, lags=[LJUNG_LAG])["lb_pvalue"].iloc[0])


def select_order(y: np.ndarray, ljung_fallback: bool = True) -> OrderSelection:
    """Pilih orde dari y saja (aman dari leakage bila y = data latih).

    ljung_fallback=True (model final): bila AIC terendah gagal Ljung-Box, pakai AIC terendah
    berikutnya yang lolos. False (iterasi evaluasi, skripsi Bab 4.1.4): pakai AIC terendah.
    """
    y = np.asarray(y, float)
    d, adf_p = adf_difference(y)
    cands = [c for pq in PQ_GRID if (c := _fit(y, (pq[0], d, pq[1]))) is not None]
    if not cands:
        raise ValueError("Tidak ada model ARIMA yang konvergen.")
    cands.sort(key=lambda c: c.aic)
    bic = min(cands, key=lambda c: c.bic)
    chosen = cands[0]
    lolos = _ljung_p(chosen.result.resid) > ALPHA  # type: ignore[attr-defined]
    if ljung_fallback and not lolos:
        for c in cands[1:]:  # AIC terendah berikutnya yang lolos
            if _ljung_p(c.result.resid) > ALPHA:  # type: ignore[attr-defined]
                chosen, lolos = c, True
                break
    resid = chosen.result.resid  # type: ignore[attr-defined]
    ma = chosen.result.maroots if chosen.order[2] > 0 else np.array([])  # type: ignore[attr-defined]
    edge = bool(ma.size and np.min(np.abs(ma)) < MA_ROOT_EDGE)
    return OrderSelection(d, adf_p, cands, chosen, bic, _ljung_p(resid), lolos,
                          float(stats.jarque_bera(resid).pvalue), edge)


def forecast(y: pd.Series, steps: int = 6) -> ForecastResult:
    """y: indeks bulanan (Timestamp awal bulan). Ramalan + CI 95%."""
    sel = select_order(y.to_numpy())
    fc = sel.aic.result.get_forecast(steps)  # type: ignore[attr-defined]
    ci = np.asarray(fc.conf_int(alpha=0.05))
    start = y.index[-1] + pd.DateOffset(months=1)
    return ForecastResult(sel, list(pd.date_range(start, periods=steps, freq="MS")),
                          np.asarray(fc.predicted_mean), ci[:, 0], ci[:, 1])
