"""Add course number to student groups.

Revision ID: 0003_group_course
Revises: 0002_diagram_models
Create Date: 2026-12-09
"""
from collections.abc import Sequence

from alembic import op
import sqlalchemy as sa


revision: str = "0003_group_course"
down_revision: str | None = "0002_diagram_models"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("student_group", sa.Column("course", sa.Integer(), server_default="1", nullable=False))


def downgrade() -> None:
    op.drop_column("student_group", "course")
