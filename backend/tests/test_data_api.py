"""Test API unggah data & kualitas data."""

from pathlib import Path

from fastapi.testclient import TestClient

DUMMY = Path(__file__).resolve().parents[2] / "data" / "dummy" / "DUMMY_inflasi_palu.csv"


def _upload(client: TestClient, content: bytes, name: str = "d.csv"):
    return client.post("/api/data/upload", files={"file": (name, content)})


def test_unggah_dummy_idempoten_dan_status_flag_bertahan(client: TestClient) -> None:
    r = _upload(client, DUMMY.read_bytes())
    assert r.status_code == 200, r.text
    assert r.json() | {"peringatan": []} == {
        "jumlah_baris": 344,
        "ditambah": 344,
        "diperbarui": 0,
        "tidak_berubah": 0,
        "jumlah_flag": 10,
        "peringatan": [],
    }

    dq = client.get("/api/data-quality").json()
    assert dq["ringkasan"]["jumlah_bulan"] == 43 and dq["ringkasan"]["jumlah_observasi"] == 344
    tomat = next(
        f for f in dq["flags"] if f["komoditas"] == "Tomat" and f["bulan"] == "2025-03-01"
    )
    r = client.patch(
        f"/api/data-quality/{tomat['id']}",
        json={"status_konfirmasi_bps": "dikonfirmasi"},
    )
    assert r.status_code == 200

    r = _upload(client, DUMMY.read_bytes())
    assert r.json()["tidak_berubah"] == 344 and r.json()["jumlah_flag"] == 10
    flags = client.get("/api/data-quality").json()["flags"]
    assert len(flags) == 10
    saved = next(f for f in flags if f["id"] == tomat["id"])
    assert saved["status_konfirmasi_bps"] == "dikonfirmasi"


def test_koreksi_data_menghapus_flag_yang_tidak_berlaku(client: TestClient) -> None:
    _upload(client, b"bulan,komoditas,ihk,mtm\n2023-01,Beras,100,0\n2023-02,Beras,110,0\n")
    assert len(client.get("/api/data-quality").json()["flags"]) == 1
    r = _upload(client, b"bulan,komoditas,ihk,mtm\n2023-02,Beras,110,10\n")
    assert r.json()["diperbarui"] == 1 and r.json()["jumlah_flag"] == 0


def test_berkas_salah_ditolak_tanpa_menyimpan(client: TestClient) -> None:
    r = _upload(client, b"bulan,komoditas,ihk,mtm\n2023-01,Beras,100,1\n2023-01,Durian,1,x\n")
    assert r.status_code == 422
    assert r.json()["detail"]["pesan"].startswith("Data ditolak")
    assert len(r.json()["detail"]["kesalahan"]) >= 2
    assert client.get("/api/observations").json() == []


def test_filter_observasi_per_komoditas(client: TestClient) -> None:
    _upload(client, DUMMY.read_bytes())
    obs = client.get("/api/observations?commodity_id=1").json()
    assert len(obs) == 43 and {o["komoditas"] for o in obs} == {"Beras"}


def test_status_tidak_valid_dan_flag_tidak_ada(client: TestClient) -> None:
    r = client.patch("/api/data-quality/999", json={"status_konfirmasi_bps": "dikonfirmasi"})
    assert r.status_code == 404
    r = client.patch("/api/data-quality/1", json={"status_konfirmasi_bps": "oke"})
    assert r.status_code == 422


def test_unggah_replace_mengganti_seluruh_data_lama(client: TestClient) -> None:
    _upload(client, DUMMY.read_bytes())
    assert client.get("/api/data-quality").json()["ringkasan"]["jumlah_observasi"] == 344

    csv_2023 = b"bulan,komoditas,ihk,mtm\n2023-01,Beras,100,1\n2023-02,Beras,102,2\n"
    r = client.post("/api/data/upload?replace=true", files={"file": ("2023.csv", csv_2023)})
    assert r.status_code == 200, r.text
    assert r.json()["ditambah"] == 2
    dq = client.get("/api/data-quality").json()["ringkasan"]
    assert dq["jumlah_observasi"] == 2 and dq["jumlah_bulan"] == 2

    r_bad = client.post(
        "/api/data/upload?replace=true",
        files={"file": ("rusak.csv", b"bulan,komoditas,ihk,mtm\n2023-01,Durian,100,1\n")},
    )
    assert r_bad.status_code == 422
    assert client.get("/api/data-quality").json()["ringkasan"]["jumlah_observasi"] == 2
