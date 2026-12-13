"""Test murni untuk pembacaan, validasi, dan deteksi kualitas data."""

import io
from pathlib import Path

import pandas as pd
import pytest

from app.analytics.data_quality import (
    JENIS_DISKONTINUITAS,
    JENIS_ESTIMASI,
    JENIS_SELISIH,
    DataValidationError,
    detect_flags,
    read_table,
    validate,
)
from app.services.seed import COMMODITIES

NAMES = [n for _, n in COMMODITIES]
DUMMY = Path(__file__).resolve().parents[2] / "data" / "dummy" / "DUMMY_inflasi_palu.csv"


def _frame(rows: list[tuple[str, str, float, float]]) -> pd.DataFrame:
    df = pd.DataFrame(rows, columns=["bulan", "komoditas", "ihk", "mtm"])
    return validate(df.astype(str), NAMES).data


def test_kasus_skripsi_terdeteksi() -> None:
    df = _frame([
        ("2023-12", "Cabai Rawit", 245.47, 1.0),
        ("2024-01", "Cabai Rawit", 87.62, -52.33),
        ("2025-02", "Tomat", 64.21, -16.1),
        ("2025-03", "Tomat", 89.54, 0.00),
        ("2025-04", "Tomat", 63.66, 9.93),
    ])
    flags = {(f.komoditas, f.bulan.strftime("%Y-%m")): f for f in detect_flags(df)}
    assert set(flags) == {("Cabai Rawit", "2024-01"), ("Tomat", "2025-03"), ("Tomat", "2025-04")}
    cr = flags[("Cabai Rawit", "2024-01")]
    assert cr.jenis == JENIS_DISKONTINUITAS
    assert "245,47 → 87,62" in cr.keterangan and "-52,33%" in cr.keterangan
    assert flags[("Tomat", "2025-03")].jenis == JENIS_SELISIH
    assert "-28,90%" in flags[("Tomat", "2025-04")].keterangan


@pytest.mark.parametrize(("mtm", "flagged"), [(10.09, False), (9.91, False), (10.11, True)])
def test_ambang_toleransi_01_pp(mtm: float, flagged: bool) -> None:
    df = _frame([("2023-01", "Beras", 100.0, 0.0), ("2023-02", "Beras", 110.0, mtm)])
    assert bool(detect_flags(df)) is flagged


def test_bulan_bolong_tidak_dibandingkan() -> None:
    df = _frame([("2023-01", "Beras", 100.0, 0.0), ("2023-03", "Beras", 150.0, 1.0)])
    assert detect_flags(df) == []


def test_csv_titik_koma_koma_desimal_dan_nama_bulan_indonesia() -> None:
    csv = "Bulan;Komoditas;IHK;MtM (%);Andil Inflasi\nJanuari 2023;beras;105,20;0,53;0,01\n" \
          "Februari 2023;BERAS;106,00;0,76;−0,02\n"
    df = validate(read_table(csv.encode(), "x.csv"), NAMES).data
    assert list(df["komoditas"]) == ["Beras", "Beras"]
    assert list(df["bulan"]) == [pd.Timestamp("2023-01-01"), pd.Timestamp("2023-02-01")]
    assert df["ihk"].tolist() == [105.2, 106.0] and df["andil"].tolist() == [0.01, -0.02]


def test_excel_dibaca() -> None:
    buf = io.BytesIO()
    pd.DataFrame({"bulan": [pd.Timestamp("2023-01-01")], "komoditas": ["Tomat"],
                  "ihk": [99.5], "mtm": [-3.2]}).to_excel(buf, index=False)
    df = validate(read_table(buf.getvalue(), "data.xlsx"), NAMES).data
    assert df.loc[0, "mtm"] == -3.2 and df.loc[0, "bulan"] == pd.Timestamp("2023-01-01")


def test_kesalahan_dikumpulkan_dengan_nomor_baris() -> None:
    raw = pd.DataFrame({
        "bulan": ["2023-01", "2023-01", "bukan-bulan", "2023-03", "2023-04"],
        "komoditas": ["Beras", "Beras", "Beras", "Durian", "Tomat"],
        "ihk": ["100", "100", "100", "100", "abc"],
        "mtm": ["1", "1", "1", "1", None],
    })
    with pytest.raises(DataValidationError) as e:
        validate(raw, NAMES)
    text = " | ".join(e.value.errors)
    assert "Duplikasi" in text and "baris 2, 3" in text
    assert "Format bulan tidak dikenali (baris 4)" in text
    assert "Komoditas tidak dikenal: Durian (baris 5)" in text
    assert "IHK bukan angka (baris 6)" in text and "MTM kosong (baris 6)" in text


def test_kolom_wajib_hilang_dan_format_ditolak() -> None:
    with pytest.raises(DataValidationError, match="Kolom wajib tidak ditemukan: mtm"):
        validate(pd.DataFrame({"bulan": ["2023-01"], "komoditas": ["Beras"], "ihk": ["1"]}), NAMES)
    with pytest.raises(DataValidationError, match="Format berkas"):
        read_table(b"x", "data.json")
    with pytest.raises(DataValidationError, match="kosong"):
        read_table(b"", "data.csv")


def test_peringatan_panel_tidak_lengkap() -> None:
    res = validate(pd.DataFrame({"bulan": ["2023-01", "2023-03"], "komoditas": ["Beras"] * 2,
                                 "ihk": ["100", "101"], "mtm": ["0", "1"]}), NAMES)
    assert any(w.startswith("Beras: 1 bulan") and "2023-02" in w for w in res.peringatan)
    assert "Tomat: belum ada data." in res.peringatan


def test_data_dummy_lengkap_dan_anomali_terdeteksi() -> None:
    res = validate(read_table(DUMMY.read_bytes(), DUMMY.name), NAMES)
    assert len(res.data) == 344 and res.peringatan == []
    found = sorted(
        (f.komoditas, f.bulan.strftime("%Y-%m"), f.jenis) for f in detect_flags(res.data)
    )
    expected = sorted([(n, "2024-01", JENIS_DISKONTINUITAS) for n in NAMES]
                      + [("Tomat", "2025-03", JENIS_SELISIH), ("Tomat", "2025-04", JENIS_SELISIH)])
    assert found == expected


def test_baris_estimasi_ditandai_flag_data_estimasi() -> None:
    raw = pd.DataFrame({
        "bulan": ["2025-02", "2025-03", "2025-04"],
        "komoditas": ["Tomat", "Tomat", "Tomat"],
        "ihk": ["64.21", "57.91", "63.66"],
        "mtm": ["-7.61", "-9.81", "9.93"],
        "Status_Data": [
            "Sesuai file sumber BPS",
            "ESTIMASI - belum ada angka resmi",
            "Sesuai file sumber BPS",
        ],
        "Keterangan": ["", "Diganti estimasi dari MtM Apr-2025.", ""],
    })
    df = validate(raw, NAMES).data
    flags = detect_flags(df)
    assert len(flags) == 1
    f = flags[0]
    assert f.komoditas == "Tomat" and f.bulan == pd.Timestamp("2025-03-01")
    assert f.jenis == JENIS_ESTIMASI
    assert "ESTIMASI" in f.keterangan and "MtM Apr-2025" in f.keterangan
