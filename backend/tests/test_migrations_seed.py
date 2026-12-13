from datetime import UTC, datetime
from pathlib import Path

from alembic import command
from alembic.autogenerate import compare_metadata
from alembic.config import Config
from alembic.migration import MigrationContext
from sqlalchemy import inspect, text
from sqlalchemy.orm import Session

from app.core.db import Base, make_engine
from app.models import Commodity, FieldNote
from app.services.seed import COMMODITIES, seed_commodities, seed_sample_notes

BACKEND = Path(__file__).resolve().parents[1]
TABLES = {
    "commodities",
    "observations",
    "data_quality_flags",
    "analysis_runs",
    "cluster_results",
    "forecasts",
    "evaluations",
    "field_notes",
}


def test_migrasi_naik_turun_dan_sesuai_model(tmp_path: Path) -> None:
    url = f"sqlite:///{tmp_path / 'm.db'}"
    cfg = Config(str(BACKEND / "alembic.ini"))
    cfg.set_main_option("script_location", str(BACKEND / "alembic"))
    cfg.set_main_option("sqlalchemy.url", url)
    engine = make_engine(url)

    command.upgrade(cfg, "head")
    table_names = set(inspect(engine).get_table_names())
    assert TABLES <= table_names
    assert "users" not in table_names
    with engine.connect() as conn:
        diff = compare_metadata(MigrationContext.configure(conn), Base.metadata)
    assert diff == [], f"Migrasi tidak sesuai model: {diff}"

    command.downgrade(cfg, "base")
    assert not TABLES & set(inspect(engine).get_table_names())
    engine.dispose()


def test_migrasi_0005_menyimpan_penulis_catatan_lama(tmp_path: Path) -> None:
    url = f"sqlite:///{tmp_path / 'legacy.db'}"
    cfg = Config(str(BACKEND / "alembic.ini"))
    cfg.set_main_option("script_location", str(BACKEND / "alembic"))
    cfg.set_main_option("sqlalchemy.url", url)
    engine = make_engine(url)

    command.upgrade(cfg, "0004")
    now = datetime.now(UTC).isoformat()
    with engine.begin() as conn:
        conn.execute(text("INSERT INTO commodities (id, kode, nama) VALUES (1, 'BERAS', 'Beras')"))
        conn.execute(
            text(
                "INSERT INTO users "
                "(id, username, full_name, role, password_hash, is_active, created_at) "
                "VALUES (1, 'analis1', 'Budi Santoso', 'analis', 'h', 1, :now)"
            ),
            {"now": now},
        )
        conn.execute(
            text(
                "INSERT INTO field_notes (commodity_id, tanggal, catatan, user_id, created_at) "
                "VALUES (1, '2026-07-10', 'Stok aman.', 1, :now)"
            ),
            {"now": now},
        )

    command.upgrade(cfg, "0005")
    with engine.connect() as conn:
        row = conn.execute(text("SELECT catatan, penulis FROM field_notes")).one()
        assert tuple(row) == ("Stok aman.", "Budi Santoso")
    engine.dispose()


def test_seed_idempoten(db: Session) -> None:
    # fixture db sudah menjalankan seed komoditas sekali
    assert seed_commodities(db) == 0
    assert db.query(Commodity).count() == len(COMMODITIES) == 8
    assert seed_sample_notes(db) == 4
    assert seed_sample_notes(db) == 0
    assert db.query(FieldNote).count() == 4
