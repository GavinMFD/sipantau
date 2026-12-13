"""hapus tabel users dan autentikasi (sistem akses terbuka tunggal)

Revision ID: 0005
Revises: 0004
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0005"
down_revision: str | None = "0004"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    with op.batch_alter_table("field_notes") as b:
        b.add_column(
            sa.Column("penulis", sa.String(100), nullable=False, server_default="TPID Kota Palu")
        )
    op.execute(
        sa.text(
            "UPDATE field_notes SET penulis = COALESCE("
            "(SELECT CASE WHEN TRIM(u.full_name) <> '' THEN u.full_name ELSE u.username END "
            "FROM users u WHERE u.id = field_notes.user_id), 'TPID Kota Palu')"
        )
    )
    with op.batch_alter_table("field_notes") as b:
        b.drop_column("user_id")

    with op.batch_alter_table("analysis_runs") as b:
        b.drop_column("user_id")

    op.drop_table("users")


def downgrade() -> None:
    op.create_table(
        "users",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("username", sa.String(length=50), nullable=False),
        sa.Column("full_name", sa.String(length=100), nullable=False),
        sa.Column("role", sa.String(length=20), nullable=False),
        sa.Column("password_hash", sa.String(length=100), nullable=False),
        sa.Column("is_active", sa.Boolean(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("role IN ('admin', 'analis', 'viewer')", name="ck_users_role"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("username"),
    )
    with op.batch_alter_table("analysis_runs") as b:
        b.add_column(sa.Column("user_id", sa.Integer(), nullable=True))
        b.create_foreign_key("fk_analysis_runs_user_id", "users", ["user_id"], ["id"])

    op.execute(
        sa.text(
            "INSERT INTO users (id, username, full_name, role, password_hash, is_active, created_at) "
            "SELECT 1, 'tpid', 'TPID Kota Palu', 'admin', '-', 1, CURRENT_TIMESTAMP "
            "WHERE EXISTS (SELECT 1 FROM field_notes)"
        )
    )
    with op.batch_alter_table("field_notes") as b:
        b.add_column(sa.Column("user_id", sa.Integer(), nullable=False, server_default="1"))
        b.create_foreign_key("fk_field_notes_user_id", "users", ["user_id"], ["id"])
        b.drop_column("penulis")
