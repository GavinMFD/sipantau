"""Test Fase 6: ekspor CSV (klaster, ramalan, evaluasi) dan PDF ringkasan bulanan."""

import csv
import io
from pathlib import Path

import pandas as pd
import pytest
from fastapi.testclient import TestClient

from app.analytics.reliability import STANDARD_NOTE

DUMMY = Path(__file__).resolve().parents[2] / "data" / "dummy" / "DUMMY_inflasi_palu.csv"


def _seed_and_run(client: TestClient) -> int:
    df = pd.read_csv(DUMMY)
    buf = io.StringIO()
    df[df["bulan"] < "2026-01"].to_csv(buf, index=False)
    assert (
        client.post(
            "/api/data/upload", files={"file": ("d.csv", buf.getvalue().encode())}
        ).status_code
        == 200
    )
    r = client.post("/api/runs")
    assert r.status_code == 202, r.text
    run_id = r.json()["id"]
    assert client.get(f"/api/runs/{run_id}").json()["status"] == "selesai"
    return run_id


def test_ekspor_csv_dan_pdf(client: TestClient) -> None:
    run_id = _seed_and_run(client)

    # CSV klaster
    r = client.get(f"/api/export/csv?jenis=klaster&run_id={run_id}")
    assert r.status_code == 200 and "text/csv" in r.headers["content-type"]
    rows = list(csv.DictReader(io.StringIO(r.content.decode("utf-8-sig"))))
    assert len(rows) == 8 and {"komoditas", "label", "silhouette", "pc1"} <= set(rows[0])

    # CSV ramalan harus menyertakan lencana keandalan dan teks standar
    r = client.get("/api/export/csv?jenis=ramalan")
    assert r.status_code == 200
    rows = list(csv.DictReader(io.StringIO(r.content.decode("utf-8-sig"))))
    assert len(rows) == 8 * 6
    assert all(row["catatan_standar"] == STANDARD_NOTE for row in rows)
    assert any(row["keandalan_rendah"] == "True" for row in rows)

    # CSV evaluasi
    r = client.get("/api/export/csv?jenis=evaluasi")
    assert r.status_code == 200
    rows = list(csv.DictReader(io.StringIO(r.content.decode("utf-8-sig"))))
    assert len(rows) == 8 * 5

    # Jenis tidak valid ditolak
    assert client.get("/api/export/csv?jenis=lain").status_code == 422

    # PDF ringkasan bulanan
    r = client.get(f"/api/export/pdf?run_id={run_id}")
    assert r.status_code == 200 and r.headers["content-type"] == "application/pdf"
    assert r.content.startswith(b"%PDF-") and len(r.content) > 1000


@pytest.mark.parametrize("path", ["/api/export/csv?jenis=klaster", "/api/export/pdf"])
def test_ekspor_butuh_run_selesai(client: TestClient, path: str) -> None:
    assert client.get(path).status_code == 404
