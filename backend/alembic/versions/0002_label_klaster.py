"""label dan pengamatan_khusus pada cluster_results

Revision ID: 0002
Revises: 0001
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0002"
down_revision: str | None = "0001"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    with op.batch_alter_table("cluster_results") as b:
        b.add_column(sa.Column("label", sa.String(30), nullable=False, server_default=""))
        b.add_column(sa.Column("pengamatan_khusus", sa.Boolean(), nullable=False,
                               server_default=sa.false()))


def downgrade() -> None:
    with op.batch_alter_table("cluster_results") as b:
        b.drop_column("pengamatan_khusus")
        b.drop_column("label")
