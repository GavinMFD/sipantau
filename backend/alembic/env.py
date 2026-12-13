"""Lingkungan Alembic. URL DB: opsi `sqlalchemy.url` (dipakai test) atau DATABASE_URL."""

from logging.config import fileConfig

from alembic import context

import app.models  # noqa: F401  (mendaftarkan seluruh tabel ke Base.metadata)
from app.core.config import get_settings
from app.core.db import Base, make_engine

config = context.config
if config.config_file_name is not None:
    fileConfig(config.config_file_name)

target_metadata = Base.metadata
url = config.get_main_option("sqlalchemy.url") or get_settings().database_url


def run_migrations_offline() -> None:
    context.configure(url=url, target_metadata=target_metadata, literal_binds=True,
                      render_as_batch=True)
    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    is_sqlite = url.startswith("sqlite")
    with make_engine(url).connect() as connection:
        if is_sqlite:
            # SQLite batch_alter_table membangun ulang tabel (DROP + RENAME); membutuhkan
            # foreign_keys=OFF selama DDL lalu diverifikasi dengan foreign_key_check.
            connection.exec_driver_sql("PRAGMA foreign_keys=OFF")
            for (tmp_name,) in connection.exec_driver_sql(
                "SELECT name FROM sqlite_master WHERE type='table' AND name LIKE '_alembic_tmp_%'"
            ).fetchall():
                connection.exec_driver_sql(f'DROP TABLE "{tmp_name}"')
        # render_as_batch: SQLite tidak mendukung sebagian besar ALTER TABLE.
        context.configure(connection=connection, target_metadata=target_metadata,
                          render_as_batch=True)
        with context.begin_transaction():
            context.run_migrations()
        if is_sqlite:
            fk_errors = connection.exec_driver_sql("PRAGMA foreign_key_check").fetchall()
            connection.exec_driver_sql("PRAGMA foreign_keys=ON")
            if fk_errors:
                raise RuntimeError(f"Pelanggaran foreign key pascamigrasi: {fk_errors}")
        connection.commit()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
