from pathlib import Path

from alembic import command
from alembic.autogenerate import compare_metadata
from alembic.config import Config
from alembic.migration import MigrationContext
from sqlalchemy import inspect
from sqlalchemy.orm import Session

from app.core.db import Base, make_engine
from app.models import Commodity, FieldNote, Role, User
from app.services.seed import (
    COMMODITIES,
    ensure_admin,
    ensure_user,
    seed_commodities,
    seed_sample_notes,
)

BACKEND = Path(__file__).resolve().parents[1]
TABLES = {"users", "commodities", "observations", "data_quality_flags", "analysis_runs",
          "cluster_results", "forecasts", "evaluations", "field_notes"}


def test_migrasi_naik_turun_dan_sesuai_model(tmp_path: Path) -> None:
    url = f"sqlite:///{tmp_path / 'm.db'}"
    cfg = Config(str(BACKEND / "alembic.ini"))
    cfg.set_main_option("script_location", str(BACKEND / "alembic"))
    cfg.set_main_option("sqlalchemy.url", url)
    engine = make_engine(url)

    command.upgrade(cfg, "head")
    assert TABLES <= set(inspect(engine).get_table_names())
    with engine.connect() as conn:
        diff = compare_metadata(MigrationContext.configure(conn), Base.metadata)
    assert diff == [], f"Migrasi tidak sesuai model: {diff}"

    command.downgrade(cfg, "base")
    assert not TABLES & set(inspect(engine).get_table_names())
    engine.dispose()


def test_seed_idempoten(db: Session) -> None:
    # fixture db sudah menjalankan seed sekali
    assert seed_commodities(db) == 0
    assert db.query(Commodity).count() == len(COMMODITIES) == 8
    assert ensure_admin(db, "admin", "katasandi1") is True
    assert ensure_admin(db, "admin", "katasandi1") is False
    assert ensure_user(db, "analis", "katasandi2", Role.ANALIS, "Analis TPID") is True
    assert ensure_user(db, "viewer", "katasandi3", Role.VIEWER, "Viewer TPID") is True
    assert ensure_user(db, "analis", "katasandi2", Role.ANALIS, "Analis TPID") is False
    assert db.query(User).filter_by(role="admin").count() == 1
    assert db.query(User).filter_by(role="analis").count() == 1
    assert db.query(User).filter_by(role="viewer").count() == 1
    assert seed_sample_notes(db, "analis") == 4
    assert seed_sample_notes(db, "analis") == 0
    assert db.query(FieldNote).count() == 4
