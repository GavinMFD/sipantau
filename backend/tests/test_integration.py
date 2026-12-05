"""Test integrasi Fase 7: alur penuh 3 peran (unggah -> validasi -> run -> API -> ekspor)
dan penanganan galat terpusat berbahasa Indonesia.
"""

import io
from collections.abc import Callable
from pathlib import Path

import pandas as pd
from fastapi.testclient import TestClient

from app.analytics.reliability import STANDARD_NOTE
from app.main import app

Headers = Callable[[str], dict[str, str]]
DUMMY = Path(__file__).resolve().parents[2] / "data" / "dummy" / "DUMMY_inflasi_palu.csv"


def _login(client: TestClient, username: str, password: str) -> dict[str, str]:
    r = client.post("/api/auth/login", data={"username": username, "password": password})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def test_alur_penuh_tiga_peran(client: TestClient, auth_headers: Headers) -> None:
    admin = auth_headers("admin")

    # 1. Admin membuat akun analis & viewer
    for uname, role in (("analis_it", "analis"), ("viewer_it", "viewer")):
        r = client.post(
            "/api/users",
            json={"username": uname, "full_name": uname, "password": "katasandi123", "role": role},
            headers=admin,
        )
        assert r.status_code == 201, r.text
    analis = _login(client, "analis_it", "katasandi123")
    viewer = _login(client, "viewer_it", "katasandi123")

    # 2. Analis mengunggah data 36 bulan & mengonfirmasi 1 flag kualitas data
    df = pd.read_csv(DUMMY)
    buf = io.StringIO()
    df[df["bulan"] < "2026-01"].to_csv(buf, index=False)
    up = client.post(
        "/api/data/upload", files={"file": ("dummy.csv", buf.getvalue().encode())}, headers=analis
    )
    assert up.status_code == 200 and up.json()["ditambah"] == 36 * 8
    dq = client.get("/api/data-quality", headers=analis).json()
    assert dq["ringkasan"]["jumlah_flag"] >= 8
    flag_id = dq["flags"][0]["id"]
    assert client.patch(
        f"/api/data-quality/{flag_id}",
        json={"status_konfirmasi_bps": "dikonfirmasi"},
        headers=analis,
    ).status_code == 200

    # 3. Analis menjalankan analisis (background task -> selesai) & menulis catatan lapangan
    run_res = client.post("/api/runs", headers=analis)
    assert run_res.status_code == 202
    run_id = run_res.json()["id"]
    assert client.get(f"/api/runs/{run_id}", headers=viewer).json()["status"] == "selesai"

    note_res = client.post(
        "/api/notes",
        json={"commodity_id": 1, "tanggal": "2026-07-01", "catatan": "Stok beras aman."},
        headers=analis,
    )
    assert note_res.status_code == 201

    # 4. Viewer membaca seluruh hasil & mengekspor CSV + PDF
    assert len(client.get("/api/clusters", headers=viewer).json()["anggota"]) == 8
    fc = client.get("/api/forecasts", headers=viewer).json()
    assert fc["catatan"] == STANDARD_NOTE and len(fc["items"]) == 8
    assert len(client.get("/api/evaluations", headers=viewer).json()["baris"]) == 8 * 5
    assert len(client.get("/api/notes", headers=viewer).json()) == 1
    for jenis in ("klaster", "ramalan", "evaluasi"):
        assert client.get(f"/api/export/csv?jenis={jenis}", headers=viewer).status_code == 200
    pdf = client.get("/api/export/pdf", headers=viewer)
    assert pdf.status_code == 200 and pdf.content.startswith(b"%PDF-")

    # 5. Viewer ditolak pada seluruh aksi tulis
    assert client.get("/api/users", headers=viewer).status_code == 403
    assert client.post("/api/runs", headers=viewer).status_code == 403
    assert client.post(
        "/api/notes",
        json={"commodity_id": 1, "tanggal": "2026-07-01", "catatan": "x"},
        headers=viewer,
    ).status_code == 403
    assert client.patch(
        f"/api/data-quality/{flag_id}",
        json={"status_konfirmasi_bps": "dibantah"},
        headers=viewer,
    ).status_code == 403


def test_handler_error_validasi_dan_server_berbahasa_indonesia(
    client: TestClient, auth_headers: Headers
) -> None:
    admin = auth_headers("admin")
    # 422 dari validasi Pydantic -> pesan Indonesia + daftar kesalahan
    r = client.post("/api/users", json={"username": "x", "password": "1"}, headers=admin)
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
