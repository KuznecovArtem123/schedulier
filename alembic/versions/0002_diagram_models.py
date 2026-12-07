"""Align database with the current schedule diagram.

Revision ID: 0002_diagram_models
Revises: 0001_initial
Create Date: 2026-12-04
"""
from collections.abc import Sequence

from alembic import op
import sqlalchemy as sa


revision: str = "0002_diagram_models"
down_revision: str | None = "0001_initial"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


PLAN_COLUMNS = {
    "lecture": "plan_lectures",
    "practice": "plan_practices",
    "lab": "plan_labs",
    "consultation": "plan_consultations",
    "educational_practice": "plan_educational_practice",
    "industrial_practice": "plan_industrial_practice",
}
LESSON_TYPES = (
    ("lecture", "Lecture"),
    ("practice", "Practice"),
    ("lab", "Lab"),
    ("consultation", "Consultation"),
    ("educational_practice", "Educational practice"),
    ("industrial_practice", "Industrial practice"),
    ("defense", "Defense"),
    ("curator_hour", "Curator hour"),
)


def upgrade() -> None:
    op.rename_table("group", "student_group")
    op.alter_column("timeslot", "start", new_column_name="start_time")
    op.alter_column("timeslot", "end", new_column_name="end_time")
    op.add_column("student_group", sa.Column("size", sa.Integer(), server_default="0", nullable=False))

    op.create_table(
        "lesson_type",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("code", sa.String(40), nullable=False, unique=True),
        sa.Column("name", sa.String(120), nullable=False),
    )
    op.bulk_insert(
        sa.table("lesson_type", sa.column("code", sa.String), sa.column("name", sa.String)),
        [{"code": code, "name": name} for code, name in LESSON_TYPES],
    )
    # Preserve any custom types already present in the old string column.
    op.execute(
        """INSERT INTO lesson_type (code, name)
           SELECT DISTINCT lesson_type, lesson_type FROM lesson
           WHERE lesson_type NOT IN (SELECT code FROM lesson_type)"""
    )
    op.add_column("lesson", sa.Column("lesson_type_id", sa.Integer(), nullable=True))
    op.execute(
        """UPDATE lesson AS l SET lesson_type_id = t.id
           FROM lesson_type AS t WHERE t.code = l.lesson_type"""
    )
    op.alter_column("lesson", "lesson_type_id", nullable=False)
    op.create_foreign_key("fk_lesson_lesson_type_id", "lesson", "lesson_type", ["lesson_type_id"], ["id"])
    op.drop_column("lesson", "lesson_type")
    op.add_column("lesson", sa.Column("workload_id", sa.Integer(), nullable=True))
    op.create_foreign_key("fk_lesson_workload_id", "lesson", "workload", ["workload_id"], ["id"])

    op.create_table(
        "workload_hours",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("workload_id", sa.Integer(), nullable=False),
        sa.Column("lesson_type_id", sa.Integer(), nullable=False),
        sa.Column("hours", sa.Integer(), server_default="0", nullable=False),
        sa.ForeignKeyConstraint(["workload_id"], ["workload.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["lesson_type_id"], ["lesson_type.id"]),
        sa.UniqueConstraint("workload_id", "lesson_type_id", name="uq_workload_hours_type"),
    )
    for code, column in PLAN_COLUMNS.items():
        op.execute(
            sa.text(
                f"""INSERT INTO workload_hours (workload_id, lesson_type_id, hours)
                    SELECT w.id, t.id, w.{column}
                    FROM workload AS w JOIN lesson_type AS t ON t.code = :code
                    WHERE w.{column} <> 0"""
            ).bindparams(code=code)
        )
        op.drop_column("workload", column)

    op.create_table(
        "day_schedule",
        sa.Column("date", sa.Date(), primary_key=True),
        sa.Column("bell_schedule_id", sa.Integer(), nullable=False),
        sa.ForeignKeyConstraint(["bell_schedule_id"], ["bell_schedule.id"]),
    )


def downgrade() -> None:
    op.drop_table("day_schedule")
    for column in PLAN_COLUMNS.values():
        op.add_column("workload", sa.Column(column, sa.Integer(), server_default="0", nullable=False))
    for code, column in PLAN_COLUMNS.items():
        op.execute(
            sa.text(
                f"""UPDATE workload AS w SET {column} = wh.hours
                    FROM workload_hours AS wh JOIN lesson_type AS t ON t.id = wh.lesson_type_id
                    WHERE wh.workload_id = w.id AND t.code = :code"""
            ).bindparams(code=code)
        )
    op.drop_table("workload_hours")

    op.add_column("lesson", sa.Column("lesson_type", sa.String(40), nullable=True))
    op.execute(
        """UPDATE lesson AS l SET lesson_type = t.code
           FROM lesson_type AS t WHERE t.id = l.lesson_type_id"""
    )
    op.alter_column("lesson", "lesson_type", nullable=False)
    op.drop_column("lesson", "workload_id")
    op.drop_column("lesson", "lesson_type_id")
    op.drop_table("lesson_type")

    op.drop_column("student_group", "size")
    op.rename_table("student_group", "group")
    op.alter_column("timeslot", "start_time", new_column_name="start")
    op.alter_column("timeslot", "end_time", new_column_name="end")
