"""Test integrasi Fase 7: alur penuh tanpa login (unggah -> validasi -> run -> API -> ekspor)
dan penanganan galat terpusat berbahasa Indonesia.
"""

import io
from pathlib import Path

import pandas as pd
from fastapi.testclient import TestClient

from app.analytics.reliability import STANDARD_NOTE
from app.main import app

DUMMY = Path(__file__).resolve().parents[2] / "data" / "dummy" / "DUMMY_inflasi_palu.csv"


def test_alur_penuh_tanpa_login(client: TestClient) -> None:
    # 1. Unggah data 36 bulan & konfirmasi 1 flag kualitas data
    df = pd.read_csv(DUMMY)
    buf = io.StringIO()
    df[df["bulan"] < "2026-01"].to_csv(buf, index=False)
    csv_bytes = buf.getvalue().encode()
    up = client.post("/api/data/upload", files={"file": ("dummy.csv", csv_bytes)})
    assert up.status_code == 200 and up.json()["ditambah"] == 36 * 8
    dq = client.get("/api/data-quality").json()
    assert dq["ringkasan"]["jumlah_flag"] >= 8
    flag_id = dq["flags"][0]["id"]
    assert (
        client.patch(
            f"/api/data-quality/{flag_id}",
            json={"status_konfirmasi_bps": "dikonfirmasi"},
        ).status_code
        == 200
    )

    # 2. Menjalankan analisis (background task -> selesai), menulis catatan & mengekspor
    run_res = client.post("/api/runs")
    assert run_res.status_code == 202
    run_id = run_res.json()["id"]
    assert client.get(f"/api/runs/{run_id}").json()["status"] == "selesai"

    note_res = client.post(
        "/api/notes",
        json={"commodity_id": 1, "tanggal": "2026-07-01", "catatan": "Stok beras aman."},
    )
    assert note_res.status_code == 201
    for jenis in ("klaster", "ramalan", "evaluasi"):
        assert client.get(f"/api/export/csv?jenis={jenis}").status_code == 200
    pdf = client.get("/api/export/pdf")
    assert pdf.status_code == 200 and pdf.content.startswith(b"%PDF-")

    # 3. Hasil analisis & catatan dapat dibaca langsung
    assert len(client.get("/api/clusters").json()["anggota"]) == 8
    fc = client.get("/api/forecasts").json()
    assert fc["catatan"] == STANDARD_NOTE and len(fc["items"]) == 8
    assert len(client.get("/api/evaluations").json()["baris"]) == 8 * 5
    assert len(client.get("/api/notes").json()) == 1


def test_handler_error_validasi_dan_server_berbahasa_indonesia(client: TestClient) -> None:
    # 422 dari validasi Pydantic -> pesan Indonesia + daftar kesalahan
    r = client.post(
        "/api/notes", json={"commodity_id": 1, "tanggal": "bukan-tanggal", "catatan": ""}
    )
    assert r.status_code == 422
    body = r.json()
    assert body["detail"] == "Data permintaan tidak valid."
    assert isinstance(body["kesalahan"], list) and len(body["kesalahan"]) >= 1

    # 500 tak terduga -> pesan Indonesia tanpa membocorkan stack trace
    @app.get("/api/_test_boom")
    def _boom() -> None:
        raise RuntimeError("detail rahasia internal")

    safe_client = TestClient(app, raise_server_exceptions=False)
    try:
        r500 = safe_client.get("/api/_test_boom")
        assert r500.status_code == 500
        assert r500.json() == {"detail": "Terjadi kesalahan internal pada server."}
        assert "rahasia" not in r500.text
    finally:
        app.router.routes[:] = [
            rt for rt in app.router.routes if getattr(rt, "path", "") != "/api/_test_boom"
        ]
