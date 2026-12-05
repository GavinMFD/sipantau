"""Fixture bersama: DB SQLite in-memory per test dan klien API."""

import os

# Harus di-set sebelum modul app diimpor.
os.environ["JWT_SECRET"] = "test-secret-" + "x" * 32
os.environ["DATABASE_URL"] = "sqlite://"

from collections.abc import Callable, Iterator  # noqa: E402

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy.orm import Session, sessionmaker  # noqa: E402
from sqlalchemy.pool import StaticPool  # noqa: E402

from app.core.db import Base, get_db, make_engine  # noqa: E402
from app.core.security import hash_password  # noqa: E402
from app.main import app  # noqa: E402
from app.models import User  # noqa: E402
from app.services.seed import seed_commodities  # noqa: E402

PASSWORD = "rahasia123"


@pytest.fixture
def db() -> Iterator[Session]:
    engine = make_engine("sqlite://", poolclass=StaticPool)
    Base.metadata.create_all(engine)
    with sessionmaker(bind=engine, expire_on_commit=False)() as session:
        seed_commodities(session)
        yield session
    engine.dispose()


@pytest.fixture
def client(db: Session) -> Iterator[TestClient]:
    app.dependency_overrides[get_db] = lambda: db
    yield TestClient(app)
    app.dependency_overrides.clear()


@pytest.fixture
def auth_headers(db: Session, client: TestClient) -> Callable[[str], dict[str, str]]:
    """Buat pengguna dengan peran tertentu lalu kembalikan header Authorization-nya."""

    cache: dict[str, dict[str, str]] = {}

    def _make(role: str) -> dict[str, str]:
        if role in cache:  # satu pengguna per peran per test
            return cache[role]
        db.add(User(username=f"u_{role}", role=role, password_hash=hash_password(PASSWORD)))
        db.commit()
        r = client.post("/api/auth/login", data={"username": f"u_{role}", "password": PASSWORD})
        assert r.status_code == 200, r.text
        cache[role] = {"Authorization": f"Bearer {r.json()['access_token']}"}
        return cache[role]

    return _make
