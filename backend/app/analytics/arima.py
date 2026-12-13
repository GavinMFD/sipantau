"""ARIMA per komoditas: ADF, grid AICc/BIC + saringan akar MA, diagnostik residual, peramalan."""

import warnings
from collections.abc import Callable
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
MA_ROOT_EDGE = 1.05  # |akar MA| < 1,05 (batas keterbalikan = 1) dianggap tidak stabil di batas


@dataclass
class Candidate:
    order: tuple[int, int, int]
    aic: float
    aicc: float
    bic: float
    ljung_p: float
    ljung_lolos: bool
    ma_batas_keterbalikan: bool
    result: object = field(repr=False)


@dataclass
class OrderSelection:
    d: int
    adf_p: float
    kandidat: list[Candidate]  # seluruh kandidat konvergen, urut BIC naik
    terpilih: Candidate  # model utama peramalan (BIC + saringan keterbalikan MA + Ljung-Box)
    aic: Candidate  # kandidat AICc terbaik (dengan saringan keterbalikan MA)
    bic: Candidate  # kandidat BIC terbaik (dengan saringan keterbalikan MA)
    ljung_p: float
    ljung_lolos: bool  # False bila tak satu pun kandidat lolos white noise
    jarque_bera_p: float
    ma_batas_keterbalikan: bool
    kandidat_ma_ditolak: int = 0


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
        if flat or len(series) < 6:
            p = 0.0
        else:
            # statsmodels mensyaratkan maxlag < nobs/2 - 1 - ntrend (ntrend=1 untuk konstanta).
            maxlag = max(0, (len(series) - 1) // 2 - 2) if len(series) < 15 else None
            p = float(adfuller(series, maxlag=maxlag, autolag="BIC", result_object=False)[1])
        if p < ALPHA or d >= MAX_D:
            return d, p
        series, d = np.diff(series), d + 1


def _ljung_p(resid: np.ndarray) -> float:
    lag = min(LJUNG_LAG, max(1, len(resid) - 1))
    return float(acorr_ljungbox(resid, lags=[lag])["lb_pvalue"].iloc[0])


def _fit(y: np.ndarray, order: tuple[int, int, int]) -> Candidate | None:
    # Konstanta hanya dipakai bila d=0 (ARIMA statsmodels tak mengizinkan trend 'c' pada d>0).
    trend = "c" if order[1] == 0 else "n"
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        try:
            res = ARIMA(y, order=order, trend=trend).fit()
        except Exception:  # noqa: BLE001  kegagalan numerik = tidak konvergen
            return None
    if not res.mle_retvals.get("converged", True) or not np.isfinite(res.aic):
        return None
    n = len(y)
    k = len(res.params)
    aic = float(res.aic)
    aicc = aic + (2.0 * k * (k + 1)) / max(n - k - 1, 1)
    lb_p = _ljung_p(res.resid)
    ma = res.maroots if order[2] > 0 else np.array([])
    edge = bool(ma.size and np.min(np.abs(ma)) < MA_ROOT_EDGE)
    return Candidate(order, aic, aicc, float(res.bic), lb_p, lb_p > ALPHA, edge, res)


def _pick(
    pool: list[Candidate], key_fn: Callable[[Candidate], float], ljung_fallback: bool
) -> Candidate:
    ordered = sorted(pool, key=key_fn)
    if ljung_fallback:
        for c in ordered:
            if c.ljung_lolos:
                return c
    return ordered[0]


def select_order(
    y: np.ndarray, ljung_fallback: bool = True, reject_ma_edge: bool = True
) -> OrderSelection:
    """Pilih orde ARIMA dari y saja (aman dari leakage bila y = data latih).

    Perbaikan sampel pendek:
    1. Kandidat dengan akar MA di batas keterbalikan (|akar MA| < 1,05) disaring bila ada kandidat
       lain yang keterbalikannya sehat (mencegah pile-up root MLE pada deret pendek).
    2. Seleksi AIC memakai koreksi sampel kecil Hurvich-Tsai (AICc), sedangkan model utama memakai
       BIC yang parsimonius terhadap deret inflasi bulanan berisik.
    3. Bila ljung_fallback=True (model final), kandidat harus lolos uji white-noise Ljung-Box.
    """
    y = np.asarray(y, float)
    d, adf_p = adf_difference(y)
    cands = [c for pq in PQ_GRID if (c := _fit(y, (pq[0], d, pq[1]))) is not None]
    if not cands:
        raise ValueError("Tidak ada model ARIMA yang konvergen.")
    cands.sort(key=lambda c: c.bic)
    ditolak = sum(c.ma_batas_keterbalikan for c in cands) if reject_ma_edge else 0
    pool = [c for c in cands if not c.ma_batas_keterbalikan] if reject_ma_edge else list(cands)
    if not pool:
        pool = list(cands)

    aic_cand = _pick(pool, lambda c: c.aicc, ljung_fallback)
    bic_cand = _pick(pool, lambda c: c.bic, ljung_fallback)
    chosen = bic_cand
    resid = chosen.result.resid  # type: ignore[attr-defined]
    return OrderSelection(
        d=d,
        adf_p=adf_p,
        kandidat=cands,
        terpilih=chosen,
        aic=aic_cand,
        bic=bic_cand,
        ljung_p=chosen.ljung_p,
        ljung_lolos=chosen.ljung_lolos,
        jarque_bera_p=float(stats.jarque_bera(resid).pvalue),
        ma_batas_keterbalikan=chosen.ma_batas_keterbalikan,
        kandidat_ma_ditolak=ditolak,
    )


def forecast(y: pd.Series, steps: int = 6) -> ForecastResult:
    """y: indeks bulanan (Timestamp awal bulan). Ramalan + CI 95% dari model terpilih."""
    sel = select_order(y.to_numpy(), ljung_fallback=True, reject_ma_edge=True)
    fc = sel.terpilih.result.get_forecast(steps)  # type: ignore[attr-defined]
    ci = np.asarray(fc.conf_int(alpha=0.05))
    start = y.index[-1] + pd.DateOffset(months=1)
    return ForecastResult(
        sel,
        list(pd.date_range(start, periods=steps, freq="MS")),
        np.asarray(fc.predicted_mean),
        ci[:, 0],
        ci[:, 1],
    )
