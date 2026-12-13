"""Verifikasi pipeline analitik v1.1 memakai data BPS 46 bulan (data/raw, Jan 2023-Okt 2026).

Dilewati otomatis bila berkas data/raw/bps_palu_inflasi_2023_2026.csv belum tersedia.
Toleransi: 0,001 untuk silhouette/SSE/DBI, 0,01 untuk MAE.
"""

from pathlib import Path

import pandas as pd
import pytest

from app.analytics.arima import ForecastResult, adf_difference, forecast, select_order
from app.analytics.clustering import run_clustering
from app.analytics.data_quality import (
    JENIS_DISKONTINUITAS,
    JENIS_ESTIMASI,
    detect_flags,
    read_table,
    validate,
)
from app.analytics.evaluation import (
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
def validated() -> pd.DataFrame:
    return validate(read_table(RAW.read_bytes(), RAW.name), [n for _, n in COMMODITIES]).data


@pytest.fixture(scope="module")
def mtm(validated: pd.DataFrame) -> pd.DataFrame:
    return validated.pivot(index="bulan", columns="komoditas", values="mtm")


@pytest.fixture(scope="module")
def ev(mtm: pd.DataFrame) -> pd.DataFrame:
    return evaluate_all(mtm)


def test_data_46_bulan_368_observasi_dan_9_flag(
    validated: pd.DataFrame, mtm: pd.DataFrame
) -> None:
    assert mtm.shape == (46, 8) and not mtm.isna().any().any()
    assert mtm.index[0] == pd.Timestamp("2023-01-01")
    assert mtm.index[-1] == pd.Timestamp("2026-10-01")
    flags = detect_flags(validated)
    assert len(flags) == 9
    assert sum(f.jenis == JENIS_DISKONTINUITAS for f in flags) == 8
    est = [f for f in flags if f.jenis == JENIS_ESTIMASI]
    assert len(est) == 1 and est[0].komoditas == "Tomat"
    assert est[0].bulan == pd.Timestamp("2025-03-01")


def test_kmeans_metrik_46_bulan(mtm: pd.DataFrame) -> None:
    r = run_clustering(mtm)
    ref_sil = {2: 0.7068, 3: 0.6356, 4: 0.4797, 5: 0.5315}
    for k, s in ref_sil.items():
        assert r.hasil_k[k].silhouette == pytest.approx(s, abs=0.001), k
    k2 = r.hasil_k[2]
    assert k2.sse == pytest.approx(6.0052, abs=0.001)
    assert k2.dbi == pytest.approx(0.3893, abs=0.001)
    assert sorted(k2.ukuran) == [3, 5]
    assert r.k_terbaik == 2
    assert all(r.hasil_k[k].peringatan for k in (3, 4, 5)) and not k2.peringatan


def test_kmeans_keanggotaan_dan_rata_std(mtm: pd.DataFrame) -> None:
    r = run_clustering(mtm)
    k = r.klaster
    assert set(k[k.label == "Volatil Tinggi"].index) == {"Cabai Merah", "Cabai Rawit", "Tomat"}
    assert set(k[k.label == "Stabil"].index) == {
        "Beras",
        "Telur Ayam Ras",
        "Bawang Putih",
        "Daging Ayam Ras",
        "Bawang Merah",
    }
    assert r.rata_std_klaster["Volatil Tinggi"] == pytest.approx(25.87, abs=0.01)
    assert r.rata_std_klaster["Stabil"] == pytest.approx(6.11, abs=0.01)
    assert k.loc["Bawang Merah", "silhouette"] == pytest.approx(0.5839, abs=0.001)
    assert k[k.pengamatan_khusus].index.tolist() == ["Bawang Merah"]


REF_ORDE = {
    "Beras": (0, 0, 1),
    "Telur Ayam Ras": (0, 0, 0),
    "Bawang Putih": (0, 0, 0),
    "Daging Ayam Ras": (0, 0, 1),
    "Bawang Merah": (2, 0, 0),
    "Cabai Merah": (0, 0, 0),
    "Cabai Rawit": (0, 0, 0),
    "Tomat": (0, 0, 0),
}


@pytest.mark.parametrize("nama", REF_ORDE)
def test_orde_terpilih_stasioner_dan_bebas_batas_ma(mtm: pd.DataFrame, nama: str) -> None:
    sel = select_order(mtm[nama].to_numpy())
    assert sel.d == 0 and sel.adf_p < 0.05
    assert sel.terpilih.order == REF_ORDE[nama]
    assert sel.ljung_lolos and sel.ljung_p > 0.05
    assert not sel.ma_batas_keterbalikan


def test_diagnostik_jarque_bera_dan_penyaringan_ma(mtm: pd.DataFrame) -> None:
    sel = {n: select_order(mtm[n].to_numpy()) for n in mtm.columns}
    tak_normal = {n for n, s in sel.items() if s.jarque_bera_p < 0.05}
    assert tak_normal == {"Beras", "Telur Ayam Ras", "Bawang Putih"}
    # Saringan batas keterbalikan aktif pada komoditas yang kandidat MA-nya tak stabil.
    assert sum(s.kandidat_ma_ditolak for s in sel.values()) >= 15


def test_evaluasi_dinamis_12_iterasi_dan_perbaikan_mae(ev: pd.DataFrame) -> None:
    assert ev["iterasi"].max() == 12
    assert ev[ev.iterasi == 1]["bulan"].iloc[0] == pd.Timestamp("2025-11-01")
    assert ev[ev.iterasi == 12]["bulan"].iloc[0] == pd.Timestamp("2026-10-01")

    m5 = mean_mae(ev, 5)
    assert m5["ARIMA-AIC"] == pytest.approx(9.71, abs=0.01)
    assert m5["ARIMA-BIC"] == pytest.approx(9.74, abs=0.01)
    assert m5["Rata-rata latih"] == pytest.approx(9.67, abs=0.01)
    assert m5["Nol"] == pytest.approx(9.69, abs=0.01)
    assert m5["Naive"] == pytest.approx(14.44, abs=0.01)

    m12 = mean_mae(ev, 12)
    assert m12["ARIMA-BIC"] == pytest.approx(11.10, abs=0.01)
    assert m12["ARIMA-AIC"] == pytest.approx(11.39, abs=0.01)
    assert m12["Rata-rata latih"] == pytest.approx(11.08, abs=0.01)
    assert m12["Nol"] == pytest.approx(11.19, abs=0.01)
    assert m12["Naive"] == pytest.approx(15.69, abs=0.01)
    assert m12["ARIMA-BIC"] < m12["Nol"] < m12["ARIMA-AIC"]

    s12 = summarize(ev, 12)
    bic12 = s12[s12.model == "ARIMA-BIC"].set_index("komoditas")["mae"]
    nol12 = s12[s12.model == "Nol"].set_index("komoditas")["mae"]
    rata12 = s12[s12.model == "Rata-rata latih"].set_index("komoditas")["mae"]
    assert bic12["Beras"] == pytest.approx(0.91, abs=0.01)
    assert bic12["Beras"] < nol12["Beras"] and bic12["Beras"] < rata12["Beras"]
    assert s12[s12.model == "ARIMA-BIC"]["mape"].mean() == pytest.approx(119.9, abs=0.5)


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


@pytest.mark.parametrize(
    ("mape", "kat"),
    [
        (9.9, "Sangat akurat"),
        (10, "Baik"),
        (20, "Layak"),
        (50, "Layak"),
        (50.1, "Tidak layak"),
    ],
)
def test_kategori_mape(mape: float, kat: str) -> None:
    assert mape_category(mape) == kat


@pytest.fixture(scope="module")
def fc(mtm: pd.DataFrame) -> dict[str, ForecastResult]:
    return {n: forecast(mtm[n], 6) for n in mtm.columns}


def test_forecast_struktur_6_bulan_nov2026_apr2027(fc: dict[str, ForecastResult]) -> None:
    for r in fc.values():
        assert [b.strftime("%Y-%m") for b in r.bulan] == [
            "2026-11",
            "2026-12",
            "2027-01",
            "2027-02",
            "2027-03",
            "2027-04",
        ]
        assert (r.ci_low < r.nilai).all() and (r.nilai < r.ci_high).all()


def test_ik95_bulan_pertama_mencakup_nol_semua_komoditas(fc: dict[str, ForecastResult]) -> None:
    """Dasar lencana 'Keandalan rendah' dari lebar ketidakpastian IK 95%."""
    for nama, r in fc.items():
        assert r.ci_low[0] < 0 < r.ci_high[0], nama
