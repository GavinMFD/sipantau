"""Test API end-to-end hasil analisis (SQLite in-memory). Data: 36 bulan pertama data DUMMY."""

import io
from collections.abc import Callable
from datetime import UTC, datetime
from pathlib import Path

import pandas as pd
import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.analytics.reliability import STANDARD_NOTE, assess
from app.core.versions import library_versions
from app.models import AnalysisRun

Headers = Callable[[str], dict[str, str]]
DUMMY = Path(__file__).resolve().parents[2] / "data" / "dummy" / "DUMMY_inflasi_palu.csv"
MODELS = {"ARIMA-AIC", "ARIMA-BIC", "Rata-rata latih", "Nol", "Naive"}


def _upload(client: TestClient, h: dict[str, str], csv: bytes) -> None:
    r = client.post("/api/data/upload", files={"file": ("d.csv", csv)}, headers=h)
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


def test_tanpa_data_dan_panel_tidak_lengkap_ditolak(client: TestClient,
                                                    auth_headers: Headers) -> None:
    h = auth_headers("analis")
    r = client.post("/api/runs", headers=h)
    assert r.status_code == 422 and "Belum ada data" in r.json()["detail"]
    _upload(client, h, _dummy_csv(only="Beras"))  # 7 komoditas lain kosong
    r = client.post("/api/runs", headers=h)
    assert r.status_code == 422 and "tidak lengkap" in r.json()["detail"]
    assert client.get("/api/runs", headers=h).json() == []  # tidak ada run yatim


def test_hasil_kosong_dan_hak_akses(client: TestClient, auth_headers: Headers) -> None:
    for path in ("clusters", "forecasts", "evaluations"):
        r = client.get(f"/api/{path}", headers=auth_headers("viewer"))
        assert r.status_code == 404 and "Belum ada analisis" in r.json()["detail"]
    assert client.post("/api/runs", headers=auth_headers("viewer")).status_code == 403
    assert client.get("/api/clusters").status_code == 401


def test_run_default_terbaru_dan_filter_run_id(client: TestClient, auth_headers: Headers,
                                               db: Session) -> None:
    h = auth_headers("viewer")
    mk = lambda s, ring: AnalysisRun(periode_data="x", versi="t", status=s, ringkasan=ring,  # noqa: E731
                                     tanggal=datetime.now(UTC))
    db.add_all([mk("selesai", {"klaster": {"k_terbaik": 2}}),
                mk("selesai", {"klaster": {"k_terbaik": 3}}), mk("gagal", None)])
    db.commit()
    assert client.get("/api/clusters", headers=h).json()["k_terbaik"] == 3  # selesai terbaru
    assert client.get("/api/clusters?run_id=1", headers=h).json()["k_terbaik"] == 2
    assert client.get("/api/clusters?run_id=3", headers=h).status_code == 409
    assert client.get("/api/clusters?run_id=99", headers=h).status_code == 404


def test_end_to_end_run_dan_hasil(client: TestClient, auth_headers: Headers) -> None:
    analis, viewer = auth_headers("analis"), auth_headers("viewer")
    _upload(client, analis, _dummy_csv())

    r = client.post("/api/runs", headers=analis)
    assert r.status_code == 202, r.text
    run_id = r.json()["id"]
    run = client.get(f"/api/runs/{run_id}", headers=viewer).json()
    assert run["status"] == "selesai" and run["periode_data"].startswith("2023-01 s.d. 2025-12")
    assert run["parameter"]["versi_pustaka"] == library_versions()
    assert run["parameter"]["kmeans"]["n_init"] == 100
    assert [x["id"] for x in client.get("/api/runs", headers=viewer).json()] == [run["id"]]

    c = client.get("/api/clusters", headers=viewer).json()
    assert c["run_id"] == run["id"] and 2 <= c["k_terbaik"] <= 5
    assert [m["k"] for m in c["metrik"]] == [2, 3, 4, 5]
    assert all(sum(m["ukuran"]) == 8 for m in c["metrik"])
    assert len(c["anggota"]) == 8
    assert set(c["anggota"][0]["fitur"]) == {"std", "rentang", "rata_rata", "maks", "min"}
    assert sum(a["pengamatan_khusus"] for a in c["anggota"]) <= 1

    f = client.get("/api/forecasts", headers=viewer).json()
    assert f["catatan"] == STANDARD_NOTE and len(f["items"]) == 8
    for it in f["items"]:
        assert len(it["titik"]) == 6 and it["baseline_nol"] == 0.0
        assert it["orde"].startswith("(") and "rata_rata_data" in it["diagnostik"]
        # Lencana konsisten dengan aturan tunggal di backend.
        expect = assess([p["ci_low"] for p in it["titik"]], [p["ci_high"] for p in it["titik"]],
                        it["mae_model"], it["mae_nol"], it["mae_rata_rata"])
        assert it["keandalan"] == {"rendah": expect.rendah, "alasan": expect.alasan}
    assert any(it["keandalan"]["rendah"] for it in f["items"])
    one = client.get("/api/forecasts?commodity_id=1", headers=viewer).json()["items"]
    assert [i["commodity_id"] for i in one] == [1]

    e = client.get("/api/evaluations", headers=viewer).json()
    assert len(e["baris"]) == 8 * 5 and {b["model"] for b in e["baris"]} == MODELS
    assert e["iterasi_ketahanan"] == 2 and e["aktual_nol_dikeluarkan"] >= 0
    assert {m["model"] for m in e["rata_rata"]} == MODELS and e["model_mae_terendah"] in MODELS
    assert all(b["mae"] is not None for b in e["baris"])
    assert client.get(f"/api/evaluations?run_id={run['id']}", headers=viewer).status_code == 200


def test_catatan_lapangan(client: TestClient, auth_headers: Headers) -> None:
    analis = auth_headers("analis")
    body = {"commodity_id": 5, "tanggal": "2026-07-15", "catatan": "  Pasokan cabai berkurang. "}
    r = client.post("/api/notes", json=body, headers=analis)
    assert r.status_code == 201 and r.json()["komoditas"] == "Cabai Rawit"
    assert r.json()["catatan"] == "Pasokan cabai berkurang."
    assert client.post("/api/notes", json=body, headers=auth_headers("viewer")).status_code == 403
    assert client.post("/api/notes", json=body | {"commodity_id": 99},
                       headers=analis).status_code == 404
    assert client.post("/api/notes", json=body | {"catatan": ""}, headers=analis).status_code == 422
    listed = client.get("/api/notes?commodity_id=5", headers=auth_headers("viewer")).json()
    assert len(listed) == 1 and listed[0]["penulis"] == "u_analis"
    assert client.get("/api/notes?commodity_id=1", headers=analis).json() == []

    note_id = listed[0]["id"]
    viewer = auth_headers("viewer")
    admin = auth_headers("admin")
    # Edit oleh penulis berhasil; viewer ditolak
    url_note = f"/api/notes/{note_id}"
    assert client.put(url_note, json={"catatan": "x"}, headers=viewer).status_code == 403
    up = client.put(url_note, json={"catatan": "  Pasokan mulai pulih. "}, headers=analis)
    assert up.status_code == 200 and up.json()["catatan"] == "Pasokan mulai pulih."
    # Hapus oleh admin berhasil, lalu daftar kosong
    assert client.delete(f"/api/notes/{note_id}", headers=viewer).status_code == 403
    assert client.delete(f"/api/notes/{note_id}", headers=admin).status_code == 204
    assert client.delete(f"/api/notes/{note_id}", headers=admin).status_code == 404
    assert client.get("/api/notes?commodity_id=5", headers=viewer).json() == []


@pytest.mark.parametrize("path", ["/api/runs", "/api/clusters", "/api/forecasts",
                                  "/api/evaluations", "/api/notes"])
def test_openapi_memuat_endpoint(client: TestClient, path: str) -> None:
    assert path in client.get("/openapi.json").json()["paths"]
