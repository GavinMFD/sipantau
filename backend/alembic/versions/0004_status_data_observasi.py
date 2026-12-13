"""kolom status_data dan keterangan pada observations

Revision ID: 0004
Revises: 0003
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0004"
down_revision: str | None = "0003"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    with op.batch_alter_table("observations") as b:
        b.add_column(sa.Column("status_data", sa.String(120), nullable=True))
        b.add_column(sa.Column("keterangan", sa.Text(), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("observations") as b:
        b.drop_column("keterangan")
        b.drop_column("status_data")
