"""Test API unggah data & kualitas data."""

from collections.abc import Callable
from pathlib import Path

from fastapi.testclient import TestClient

Headers = Callable[[str], dict[str, str]]
DUMMY = Path(__file__).resolve().parents[2] / "data" / "dummy" / "DUMMY_inflasi_palu.csv"


def _upload(client: TestClient, h: dict[str, str], content: bytes, name: str = "d.csv"):
    return client.post("/api/data/upload", files={"file": (name, content)}, headers=h)


def test_unggah_dummy_idempoten_dan_status_flag_bertahan(
    client: TestClient, auth_headers: Headers
) -> None:
    h = auth_headers("analis")
    r = _upload(client, h, DUMMY.read_bytes())
    assert r.status_code == 200, r.text
    assert r.json() | {"peringatan": []} == {"jumlah_baris": 344, "ditambah": 344, "diperbarui": 0,
                                            "tidak_berubah": 0, "jumlah_flag": 10, "peringatan": []}

    dq = client.get("/api/data-quality", headers=h).json()
    assert dq["ringkasan"]["jumlah_bulan"] == 43 and dq["ringkasan"]["jumlah_observasi"] == 344
    tomat = next(f for f in dq["flags"] if f["komoditas"] == "Tomat" and f["bulan"] == "2025-03-01")
    r = client.patch(f"/api/data-quality/{tomat['id']}", headers=h,
                     json={"status_konfirmasi_bps": "dikonfirmasi"})
    assert r.status_code == 200

    r = _upload(client, h, DUMMY.read_bytes())
    assert r.json()["tidak_berubah"] == 344 and r.json()["jumlah_flag"] == 10
    flags = client.get("/api/data-quality", headers=h).json()["flags"]
    assert len(flags) == 10
    saved = next(f for f in flags if f["id"] == tomat["id"])
    assert saved["status_konfirmasi_bps"] == "dikonfirmasi"


def test_koreksi_data_menghapus_flag_yang_tidak_berlaku(
    client: TestClient, auth_headers: Headers
) -> None:
    h = auth_headers("admin")
    _upload(client, h, b"bulan,komoditas,ihk,mtm\n2023-01,Beras,100,0\n2023-02,Beras,110,0\n")
    assert len(client.get("/api/data-quality", headers=h).json()["flags"]) == 1
    r = _upload(client, h, b"bulan,komoditas,ihk,mtm\n2023-02,Beras,110,10\n")
    assert r.json()["diperbarui"] == 1 and r.json()["jumlah_flag"] == 0


def test_berkas_salah_ditolak_tanpa_menyimpan(client: TestClient, auth_headers: Headers) -> None:
    h = auth_headers("analis")
    r = _upload(client, h, b"bulan,komoditas,ihk,mtm\n2023-01,Beras,100,1\n2023-01,Durian,1,x\n")
    assert r.status_code == 422
    assert r.json()["detail"]["pesan"].startswith("Data ditolak")
    assert len(r.json()["detail"]["kesalahan"]) >= 2
    assert client.get("/api/observations", headers=h).json() == []


def test_hak_akses_data(client: TestClient, auth_headers: Headers) -> None:
    _upload(client, auth_headers("analis"), DUMMY.read_bytes())
    v = auth_headers("viewer")
    assert _upload(client, v, DUMMY.read_bytes()).status_code == 403
    flag_id = client.get("/api/data-quality", headers=v).json()["flags"][0]["id"]
    body = {"status_konfirmasi_bps": "dibantah"}
    assert client.patch(f"/api/data-quality/{flag_id}", json=body, headers=v).status_code == 403
    obs = client.get("/api/observations?commodity_id=1", headers=v).json()
    assert len(obs) == 43 and {o["komoditas"] for o in obs} == {"Beras"}


def test_status_tidak_valid_dan_flag_tidak_ada(client: TestClient, auth_headers: Headers) -> None:
    h = auth_headers("admin")
    r = client.patch("/api/data-quality/999", json={"status_konfirmasi_bps": "dikonfirmasi"},
                     headers=h)
    assert r.status_code == 404
    r = client.patch("/api/data-quality/1", json={"status_konfirmasi_bps": "oke"}, headers=h)
    assert r.status_code == 422
