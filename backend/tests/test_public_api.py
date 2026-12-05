"""Test endpoint publik tanpa login (/api/public/overview)."""

import io
from collections.abc import Callable
from pathlib import Path

import pandas as pd
from fastapi.testclient import TestClient

from app.analytics.reliability import STANDARD_NOTE

Headers = Callable[[str], dict[str, str]]
DUMMY = Path(__file__).resolve().parents[2] / "data" / "dummy" / "DUMMY_inflasi_palu.csv"


def test_public_overview_tanpa_login(client: TestClient, auth_headers: Headers) -> None:
    # Sebelum ada data/run: tetap 200 tanpa token
    r0 = client.get("/api/public/overview")
    assert r0.status_code == 200
    body0 = r0.json()
    assert body0["run_id"] is None and len(body0["komoditas"]) == 8
    assert body0["catatan"] == STANDARD_NOTE

    # Setelah analis unggah & jalankan analisis: publik mendapat klaster & proyeksi
    df = pd.read_csv(DUMMY)
    buf = io.StringIO()
    df[df["bulan"] < "2026-01"].to_csv(buf, index=False)
    h = auth_headers("analis")
    assert client.post(
        "/api/data/upload", files={"file": ("d.csv", buf.getvalue().encode())}, headers=h
    ).status_code == 200
    assert client.post("/api/runs", headers=h).status_code == 202

    r1 = client.get("/api/public/overview")
    assert r1.status_code == 200
    body1 = r1.json()
    assert body1["run_id"] is not None
    assert len(body1["observasi"]) == 36 * 8
    assert len(body1["klaster"]) == 8
    assert len(body1["proyeksi"]) == 8
    assert body1["catatan"] == STANDARD_NOTE
