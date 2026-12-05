"""Verifikasi angka acuan skripsi memakai data BPS asli (data/raw). Dilewati jika berkas tidak ada.

Toleransi: 0,001 untuk silhouette/SSE/DBI, 0,01 untuk MAE. Selisih TIDAK disesuaikan paksa;
yang berbeda ditandai xfail(strict) dengan alasan, dan dicatat di docs/fase3_validasi.md.
"""

from pathlib import Path

import pandas as pd
import pytest

from app.analytics.arima import ForecastResult, adf_difference, forecast, select_order
from app.analytics.clustering import run_clustering
from app.analytics.data_quality import read_table, validate
from app.analytics.evaluation import (
    ROBUST_ITERS,
    evaluate_all,
    evaluate_series,
    mape_category,
    mean_mae,
    summarize,
)
from app.services.seed import COMMODITIES

RAW = Path(__file__).resolve().parents[2] / "data" / "raw" / "bps_palu_inflasi_2023_2026.csv"
pytestmark = pytest.mark.skipif(not RAW.exists(), reason="Data BPS asli (data/raw) belum ada")


@pytest.fixture(scope="module")
def mtm() -> pd.DataFrame:
    df = validate(read_table(RAW.read_bytes(), RAW.name), [n for _, n in COMMODITIES]).data
    return df.pivot(index="bulan", columns="komoditas", values="mtm")


@pytest.fixture(scope="module")
def ev(mtm: pd.DataFrame) -> pd.DataFrame:
    return evaluate_all(mtm, ROBUST_ITERS)


def test_data_asli_344_observasi(mtm: pd.DataFrame) -> None:
    assert mtm.shape == (43, 8) and not mtm.isna().any().any()


def test_kmeans_metrik_acuan(mtm: pd.DataFrame) -> None:
    r = run_clustering(mtm)
    ref_sil = {2: 0.6605, 3: 0.5896, 4: 0.4163, 5: 0.5425}
    for k, s in ref_sil.items():
        assert r.hasil_k[k].silhouette == pytest.approx(s, abs=0.001), k
    k2 = r.hasil_k[2]
    assert k2.sse == pytest.approx(7.2481, abs=0.001)
    assert k2.dbi == pytest.approx(0.4468, abs=0.001)
    assert sorted(k2.ukuran) == [3, 5]
    assert r.k_terbaik == 2
    # K>=3 menghasilkan klaster tunggal -> harus ada peringatan.
    assert all(r.hasil_k[k].peringatan for k in (3, 4, 5)) and not k2.peringatan


def test_kmeans_keanggotaan_dan_rata_std(mtm: pd.DataFrame) -> None:
    r = run_clustering(mtm)
    k = r.klaster
    assert set(k[k.label == "Volatil Tinggi"].index) == {"Cabai Merah", "Cabai Rawit", "Tomat"}
    assert set(k[k.label == "Stabil"].index) == {
        "Beras", "Telur Ayam Ras", "Bawang Putih", "Daging Ayam Ras", "Bawang Merah"}
    assert r.rata_std_klaster["Volatil Tinggi"] == pytest.approx(25.38, abs=0.01)
    assert r.rata_std_klaster["Stabil"] == pytest.approx(6.18, abs=0.01)
    assert k.loc["Bawang Merah", "silhouette"] == pytest.approx(0.535, abs=0.001)
    assert k[k.pengamatan_khusus].index.tolist() == ["Bawang Merah"]


REF_ORDE = {"Beras": (2, 0, 2), "Telur Ayam Ras": (2, 0, 1), "Bawang Putih": (0, 0, 2),
            "Daging Ayam Ras": (0, 0, 0), "Bawang Merah": (2, 0, 1), "Cabai Merah": (1, 0, 1),
            "Cabai Rawit": (1, 0, 1), "Tomat": (2, 0, 2)}


@pytest.mark.parametrize("nama", REF_ORDE)
def test_orde_aic_acuan_dan_stasioner(mtm: pd.DataFrame, nama: str) -> None:
    sel = select_order(mtm[nama].to_numpy())
    assert sel.d == 0 and sel.adf_p < 0.05
    assert sel.aic.order == REF_ORDE[nama]
    assert sel.ljung_lolos and sel.ljung_p > 0.05


def test_diagnostik_catatan_keterbatasan(mtm: pd.DataFrame) -> None:
    sel = {n: select_order(mtm[n].to_numpy()) for n in mtm.columns}
    tak_normal = {n for n, s in sel.items() if s.jarque_bera_p < 0.05}
    assert {"Beras", "Telur Ayam Ras", "Tomat"} <= tak_normal
    # Skripsi: MA(1) di batas keterbalikan pada 4 model (= keempat model ber-q=1).
    q1 = [s for s in sel.values() if s.aic.order[2] == 1]
    assert len(q1) == 4 and all(s.ma_batas_keterbalikan for s in q1)


def test_mae_acuan_5_iterasi(ev: pd.DataFrame) -> None:
    m = mean_mae(ev, 5)
    assert m["ARIMA-AIC"] == pytest.approx(10.79, abs=0.01)
    assert m["ARIMA-BIC"] == pytest.approx(10.01, abs=0.01)
    assert m["Rata-rata latih"] == pytest.approx(9.65, abs=0.01)
    assert m["Nol"] == pytest.approx(9.69, abs=0.01)
    assert m["Naive"] == pytest.approx(14.44, abs=0.01)
    s = summarize(ev, 5)
    aic = s[s.model == "ARIMA-AIC"].set_index("komoditas")["mae"]
    assert aic["Beras"] == pytest.approx(1.81, abs=0.01)
    assert aic["Cabai Rawit"] == pytest.approx(27.65, abs=0.01)
    assert aic["Cabai Merah"] == pytest.approx(20.70, abs=0.01)


def test_arima_tidak_mengalahkan_baseline(ev: pd.DataFrame) -> None:
    m = mean_mae(ev, 5)
    assert m["ARIMA-AIC"] > m["Rata-rata latih"] and m["ARIMA-AIC"] > m["Nol"]


def test_uji_ketahanan_9_iterasi_ada(ev: pd.DataFrame) -> None:
    assert ev["iterasi"].max() == 9
    assert ev[ev.iterasi == 9]["bulan"].iloc[0] == pd.Timestamp("2026-07-01")
    assert ev[ev.iterasi == 1]["bulan"].iloc[0] == pd.Timestamp("2025-11-01")


def test_mape_acuan(ev: pd.DataFrame) -> None:
    s = summarize(ev, 5)
    assert s[s.model == "ARIMA-AIC"]["mape"].mean() == pytest.approx(174.2, abs=0.5)


def test_tanpa_leakage_data_masa_depan_tidak_memengaruhi_iterasi_1(mtm: pd.DataFrame) -> None:
    y = mtm["Tomat"]
    y2 = y.copy()
    y2.iloc[35:] = 999.0  # hanya data SETELAH titik uji iterasi 1 (indeks 34) diubah
    a = {r.model: r.prediksi for r in evaluate_series(y, "Tomat", 1)}
    b = {r.model: r.prediksi for r in evaluate_series(y2, "Tomat", 1)}
    assert a == b


def test_adf_deret_tidak_stasioner_didifferencing() -> None:
    import numpy as np
    walk = np.cumsum(np.random.default_rng(1).normal(size=200))
    assert adf_difference(walk)[0] >= 1


@pytest.mark.parametrize(("mape", "kat"), [(9.9, "Sangat akurat"), (10, "Baik"), (20, "Layak"),
                                           (50, "Layak"), (50.1, "Tidak layak")])
def test_kategori_mape(mape: float, kat: str) -> None:
    assert mape_category(mape) == kat


# --- Peramalan 6 bulan (model final: AIC + fallback Ljung-Box, data penuh Jan 2023-Jul 2026) ---

TABEL_48 = Path(__file__).with_name("data") / "acuan_tabel_4_8.csv"  # dari skripsi, Tabel 4.8


@pytest.fixture(scope="module")
def fc(mtm: pd.DataFrame) -> dict[str, ForecastResult]:
    return {n: forecast(mtm[n], 6) for n in mtm.columns}


def test_forecast_struktur_6_bulan(fc: dict[str, ForecastResult]) -> None:
    for r in fc.values():
        assert [b.strftime("%Y-%m") for b in r.bulan] == [
            "2026-08", "2026-09", "2026-10", "2026-11", "2026-12", "2027-01"]
        assert (r.ci_low < r.nilai).all() and (r.nilai < r.ci_high).all()


def test_ik95_bulan_pertama_mencakup_nol_semua_komoditas(fc: dict[str, ForecastResult]) -> None:
    """Dasar lencana 'Keandalan rendah'."""
    for nama, r in fc.items():
        assert r.ci_low[0] < 0 < r.ci_high[0], nama


def test_forecast_sesuai_tabel_4_8(fc: dict[str, ForecastResult]) -> None:
    ref = pd.read_csv(TABEL_48)
    assert len(ref) == 48
    for r in ref.itertuples():
        f = fc[r.komoditas]
        assert f.nilai[r.h - 1] == pytest.approx(r.nilai, abs=0.01), (r.komoditas, r.h)
        if r.h == 1:  # lebar IK 95% hanya diuji pada bulan pertama
            assert f.ci_high[0] - f.ci_low[0] == pytest.approx(r.lebar_ik95, abs=0.1), r.komoditas
