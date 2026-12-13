"""Test API end-to-end hasil analisis (SQLite in-memory). Data: 36 bulan pertama data DUMMY."""

import io
from datetime import UTC, datetime
from pathlib import Path

import pandas as pd
import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.analytics.reliability import STANDARD_NOTE, assess
from app.core.versions import library_versions
from app.models import AnalysisRun
from app.services.analysis import recover_stale_runs

DUMMY = Path(__file__).resolve().parents[2] / "data" / "dummy" / "DUMMY_inflasi_palu.csv"
MODELS = {"ARIMA-AIC", "ARIMA-BIC", "Rata-rata latih", "Nol", "Naive"}


def _upload(client: TestClient, csv: bytes) -> None:
    r = client.post("/api/data/upload", files={"file": ("d.csv", csv)})
    assert r.status_code == 200, r.text


def _dummy_csv(only: str | None = None) -> bytes:
    df = pd.read_csv(DUMMY)
    df = df[df["bulan"] < "2026-01"]  # Jan 2023 - Des 2025 = 36 bulan -> 2 iterasi evaluasi
    if only:
        df = df[df["komoditas"] == only]
    buf = io.StringIO()
    df.to_csv(buf, index=False)
    return buf.getvalue().encode()


def test_lencana_keandalan_aturan() -> None:
    bagus = assess([1, 1], [2, 3], mae_model=1.0, mae_nol=2.0, mae_rata_rata=3.0)
    assert not bagus.rendah and bagus.alasan == []
    ci = assess([-1, 1], [2, 3], 1.0, 2.0, 3.0)
    assert ci.rendah and ci.alasan == ["Interval kepercayaan 95% mencakup nol."]
    mae = assess([1], [2], mae_model=2.0, mae_nol=2.0, mae_rata_rata=1.0)  # >= (sama dihitung)
    assert mae.rendah and len(mae.alasan) == 2
    assert assess([1], [2], None, None, None).rendah


def test_tanpa_data_dan_panel_tidak_lengkap_ditolak(client: TestClient) -> None:
    r = client.post("/api/runs")
    assert r.status_code == 422 and "Belum ada data" in r.json()["detail"]
    _upload(client, _dummy_csv(only="Beras"))  # 7 komoditas lain kosong
    r = client.post("/api/runs")
    assert r.status_code == 422 and "tidak lengkap" in r.json()["detail"]
    assert client.get("/api/runs").json() == []  # tidak ada run yatim


def test_hasil_kosong_dan_komoditas_terbuka(client: TestClient) -> None:
    r_com = client.get("/api/commodities")
    assert r_com.status_code == 200 and len(r_com.json()) == 8
    for path in ("clusters", "forecasts", "evaluations"):
        r = client.get(f"/api/{path}")
        assert r.status_code == 404 and "Belum ada analisis" in r.json()["detail"]


def test_run_default_terbaru_dan_filter_run_id(client: TestClient, db: Session) -> None:
    mk = lambda s, ring: AnalysisRun(  # noqa: E731
        periode_data="x", versi="t", status=s, ringkasan=ring, tanggal=datetime.now(UTC)
    )
    db.add_all(
        [
            mk("selesai", {"klaster": {"k_terbaik": 2}}),
            mk("selesai", {"klaster": {"k_terbaik": 3}}),
            mk("gagal", None),
        ]
    )
    db.commit()
    assert client.get("/api/clusters").json()["k_terbaik"] == 3  # selesai terbaru
    assert client.get("/api/clusters?run_id=1").json()["k_terbaik"] == 2
    assert client.get("/api/clusters?run_id=3").status_code == 409
    assert client.get("/api/clusters?run_id=99").status_code == 404


def test_end_to_end_run_dan_hasil(client: TestClient) -> None:
    _upload(client, _dummy_csv())

    r = client.post("/api/runs")
    assert r.status_code == 202, r.text
    run_id = r.json()["id"]
    run = client.get(f"/api/runs/{run_id}").json()
    assert run["status"] == "selesai" and run["periode_data"].startswith("2023-01 s.d. 2025-12")
    assert run["parameter"]["versi_pustaka"] == library_versions()
    assert run["parameter"]["kmeans"]["n_init"] == 100
    assert [x["id"] for x in client.get("/api/runs").json()] == [run["id"]]

    c = client.get("/api/clusters").json()
    assert c["run_id"] == run["id"] and 2 <= c["k_terbaik"] <= 5
    assert [m["k"] for m in c["metrik"]] == [2, 3, 4, 5]
    assert all(sum(m["ukuran"]) == 8 for m in c["metrik"])
    assert len(c["anggota"]) == 8
    assert set(c["anggota"][0]["fitur"]) == {"std", "rentang", "rata_rata", "maks", "min"}
    assert sum(a["pengamatan_khusus"] for a in c["anggota"]) <= 1

    f = client.get("/api/forecasts").json()
    assert f["catatan"] == STANDARD_NOTE and len(f["items"]) == 8
    for it in f["items"]:
        assert len(it["titik"]) == 6 and it["baseline_nol"] == 0.0
        assert it["orde"].startswith("(") and "rata_rata_data" in it["diagnostik"]
        expect = assess(
            [p["ci_low"] for p in it["titik"]],
            [p["ci_high"] for p in it["titik"]],
            it["mae_model"],
            it["mae_nol"],
            it["mae_rata_rata"],
        )
        assert it["keandalan"] == {"rendah": expect.rendah, "alasan": expect.alasan}
    assert any(it["keandalan"]["rendah"] for it in f["items"])
    one = client.get("/api/forecasts?commodity_id=1").json()["items"]
    assert [i["commodity_id"] for i in one] == [1]

    e = client.get("/api/evaluations").json()
    assert len(e["baris"]) == 8 * 5 and {b["model"] for b in e["baris"]} == MODELS
    assert e["iterasi_ketahanan"] == 2 and e["aktual_nol_dikeluarkan"] >= 0
    assert {m["model"] for m in e["rata_rata"]} == MODELS and e["model_mae_terendah"] in MODELS
    assert all(b["mae"] is not None for b in e["baris"])
    assert client.get(f"/api/evaluations?run_id={run['id']}").status_code == 200


def test_catatan_lapangan(client: TestClient) -> None:
    body = {"commodity_id": 5, "tanggal": "2026-07-15", "catatan": "  Pasokan cabai berkurang. "}
    r = client.post("/api/notes", json=body)
    assert r.status_code == 201 and r.json()["komoditas"] == "Cabai Rawit"
    assert r.json()["catatan"] == "Pasokan cabai berkurang."
    assert r.json()["penulis"] == "TPID Kota Palu"
    assert client.post("/api/notes", json=body | {"commodity_id": 99}).status_code == 404
    assert client.post("/api/notes", json=body | {"catatan": ""}).status_code == 422
    listed = client.get("/api/notes?commodity_id=5").json()
    assert len(listed) == 1 and listed[0]["penulis"] == "TPID Kota Palu"
    assert client.get("/api/notes?commodity_id=1").json() == []

    note_id = listed[0]["id"]
    url_note = f"/api/notes/{note_id}"
    up = client.put(url_note, json={"catatan": "  Pasokan mulai pulih. "})
    assert up.status_code == 200 and up.json()["catatan"] == "Pasokan mulai pulih."
    assert client.delete(url_note).status_code == 204
    assert client.delete(url_note).status_code == 404
    assert client.get("/api/notes?commodity_id=5").json() == []


@pytest.mark.parametrize(
    "path",
    ["/api/runs", "/api/clusters", "/api/forecasts", "/api/evaluations", "/api/notes"],
)
def test_openapi_memuat_endpoint(client: TestClient, path: str) -> None:
    paths = client.get("/openapi.json").json()["paths"]
    assert path in paths
    assert "/api/auth/login" not in paths
    assert "/api/users" not in paths


def test_analisis_satu_tahun_12_bulan(client: TestClient) -> None:
    df = pd.read_csv(DUMMY)
    df_2023 = df[df["bulan"].str.startswith("2023-")]  # 12 bulan (Jan - Des 2023)
    buf = io.StringIO()
    df_2023.to_csv(buf, index=False)
    _upload(client, buf.getvalue().encode())

    r = client.post("/api/runs")
    assert r.status_code == 202, r.text
    run = client.get(f"/api/runs/{r.json()['id']}").json()
    assert run["status"] == "selesai"
    assert run["periode_data"] == "2023-01 s.d. 2023-12 (12 bulan)"
    assert run["parameter"]["evaluasi"]["latih_awal"] == 9
    assert run["parameter"]["evaluasi"]["iterasi_ketahanan"] == 3

    c = client.get(f"/api/clusters?run_id={run['id']}").json()
    assert len(c["anggota"]) == 8
    f = client.get(f"/api/forecasts?run_id={run['id']}").json()
    assert len(f["items"]) == 8
    assert f["periode_awal"] == "2023-01-01" and f["periode_akhir"] == "2023-12-01"
    e = client.get(f"/api/evaluations?run_id={run['id']}").json()
    assert e["iterasi_ketahanan"] == 3 and len(e["baris"]) == 8 * 5
    assert e["latih_awal"] == 9 and e["jumlah_bulan"] == 12 and e["jumlah_observasi"] == 96

    # Unggah data lebih panjang (36 bulan): snapshot run 2023 tidak boleh ikut berubah
    _upload(client, _dummy_csv())
    e_after = client.get(f"/api/evaluations?run_id={run['id']}").json()
    assert e_after["latih_awal"] == 9 and e_after["jumlah_bulan"] == 12
    assert e_after["periode_akhir"] == "2023-12-01"
    obs_2023 = client.get(
        "/api/observations?commodity_id=1&start_bulan=2023-01-01&end_bulan=2023-12-01"
    ).json()
    assert len(obs_2023) == 12


def test_tolak_run_ganda_dan_pulihkan_run_menggantung(client: TestClient, db: Session) -> None:
    stale = AnalysisRun(
        periode_data="2023-01 s.d. 2023-12 (12 bulan)",
        versi="1.1",
        status="berjalan",
        tanggal=datetime.now(UTC),
    )
    db.add(stale)
    db.commit()

    # Selama masih ada run berstatus antre/berjalan, POST /api/runs ditolak 409
    r_conflict = client.post("/api/runs")
    assert r_conflict.status_code == 409 and "sedang berjalan" in r_conflict.json()["detail"]

    # Pemulihan startup menandai run menggantung sebagai gagal
    assert recover_stale_runs(db) == 1
    db.refresh(stale)
    assert stale.status == "gagal" and "dimulai ulang" in (stale.pesan_error or "")
