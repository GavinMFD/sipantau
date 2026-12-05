from collections.abc import Callable

import pytest
from fastapi.testclient import TestClient

Headers = Callable[[str], dict[str, str]]


def test_login_salah_ditolak(client: TestClient, auth_headers: Headers) -> None:
    auth_headers("viewer")
    r = client.post("/api/auth/login", data={"username": "u_viewer", "password": "salah"})
    assert r.status_code == 401
    assert "salah" in r.json()["detail"]


def test_me_mengembalikan_peran(client: TestClient, auth_headers: Headers) -> None:
    r = client.get("/api/auth/me", headers=auth_headers("analis"))
    assert r.status_code == 200
    assert r.json()["role"] == "analis"
    assert "password_hash" not in r.json()


@pytest.mark.parametrize("headers", [{}, {"Authorization": "Bearer token-palsu"}])
def test_tanpa_token_sah_401(client: TestClient, headers: dict[str, str]) -> None:
    assert client.get("/api/auth/me", headers=headers).status_code == 401


@pytest.mark.parametrize(("role", "expected"), [("admin", 200), ("analis", 403), ("viewer", 403)])
def test_kelola_pengguna_hanya_admin(
    client: TestClient, auth_headers: Headers, role: str, expected: int
) -> None:
    assert client.get("/api/users", headers=auth_headers(role)).status_code == expected


def test_admin_membuat_pengguna_dan_duplikat_ditolak(
    client: TestClient, auth_headers: Headers
) -> None:
    h = auth_headers("admin")
    body = {"username": "analis1", "password": "katasandi1", "role": "analis"}
    assert client.post("/api/users", json=body, headers=h).status_code == 201
    assert client.post("/api/users", json=body, headers=h).status_code == 409
    r = client.post("/api/auth/login", data={"username": "analis1", "password": "katasandi1"})
    assert r.status_code == 200


def test_peran_tidak_dikenal_ditolak(client: TestClient, auth_headers: Headers) -> None:
    body = {"username": "x123", "password": "katasandi1", "role": "superuser"}
    assert client.post("/api/users", json=body, headers=auth_headers("admin")).status_code == 422


def test_viewer_melihat_8_komoditas(client: TestClient, auth_headers: Headers) -> None:
    r = client.get("/api/commodities", headers=auth_headers("viewer"))
    assert r.status_code == 200
    assert len(r.json()) == 8


def test_admin_ubah_status_dan_reset_sandi_pengguna(
    client: TestClient, auth_headers: Headers
) -> None:
    h = auth_headers("admin")
    me_id = client.get("/api/auth/me", headers=h).json()["id"]
    r_self = client.patch(f"/api/users/{me_id}", json={"is_active": False}, headers=h)
    assert r_self.status_code == 400
    assert client.patch("/api/users/999", json={"is_active": False}, headers=h).status_code == 404

    created = client.post(
        "/api/users",
        json={"username": "staf1", "password": "sandiawal1", "role": "viewer"},
        headers=h,
    ).json()
    uid = created["id"]
    # Nonaktifkan -> login ditolak
    r = client.patch(f"/api/users/{uid}", json={"is_active": False}, headers=h)
    assert r.status_code == 200 and r.json()["is_active"] is False
    r_login1 = client.post("/api/auth/login", data={"username": "staf1", "password": "sandiawal1"})
    assert r_login1.status_code == 401
    # Aktifkan kembali + reset kata sandi + ubah peran
    r2 = client.patch(
        f"/api/users/{uid}",
        json={"is_active": True, "password": "sandibaru2", "role": "analis"},
        headers=h,
    )
    assert r2.status_code == 200 and r2.json()["role"] == "analis"
    r_login2 = client.post("/api/auth/login", data={"username": "staf1", "password": "sandibaru2"})
    assert r_login2.status_code == 200
