"""batasan CHECK pada users.role dengan normalisasi data lama yang aman

Revision ID: 0003
Revises: 0002
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0003"
down_revision: str | None = "0002"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # Amankan baris lama sebelum menambahkan CHECK constraint (tanpa eskalasi hak akses).
    op.execute(sa.text("UPDATE users SET role = LOWER(TRIM(role)) WHERE role IS NOT NULL"))
    op.execute(sa.text("UPDATE users SET role = 'analis' WHERE role = 'analyst'"))
    op.execute(
        sa.text(
            "UPDATE users SET role = 'viewer' "
            "WHERE role IS NULL OR role NOT IN ('admin', 'analis', 'viewer')"
        )
    )
    with op.batch_alter_table("users") as b:
        b.create_check_constraint("ck_users_role", "role IN ('admin', 'analis', 'viewer')")


def downgrade() -> None:
    with op.batch_alter_table("users") as b:
        b.drop_constraint("ck_users_role", type_="check")
