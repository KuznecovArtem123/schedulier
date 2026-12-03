"""Initial schema based on the agreed ERD.

Revision ID: 0001_initial
Revises:
Create Date: 2026-12-03
"""
from collections.abc import Sequence

from alembic import op
import sqlalchemy as sa


revision: str = "0001_initial"
down_revision: str | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "department",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("abbreviation", sa.String(32), nullable=False, unique=True),
        sa.Column("name", sa.String(200), nullable=False),
    )
    op.create_table(
        "study_form",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("code", sa.String(32), nullable=False, unique=True),
        sa.Column("name", sa.String(120), nullable=False),
    )
    op.create_table(
        "discipline",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("name", sa.String(200), nullable=False),
    )
    op.create_table(
        "control_form",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("code", sa.String(32), nullable=False, unique=True),
        sa.Column("name", sa.String(120), nullable=False),
    )
    op.create_table(
        "academic_period",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("semester", sa.Integer(), nullable=False),
        sa.Column("academic_year", sa.String(16), nullable=False),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("start_date", sa.Date(), nullable=False),
        sa.Column("end_date", sa.Date(), nullable=False),
    )
    op.create_table(
        "classroom",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("seats", sa.Integer(), nullable=False),
        sa.Column("computers", sa.Integer(), server_default="0", nullable=False),
        sa.Column("name", sa.String(80), nullable=False, unique=True),
        sa.Column("is_active", sa.Boolean(), server_default=sa.true(), nullable=False),
    )
    op.create_table(
        "bell_schedule",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("name", sa.String(120), nullable=False, unique=True),
        sa.Column("is_default", sa.Boolean(), server_default=sa.false(), nullable=False),
    )
    op.create_table(
        "teacher_role",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("code", sa.String(32), nullable=False, unique=True),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("abbreviation", sa.String(80), nullable=True),
        sa.Column("display_order", sa.Integer(), server_default="0", nullable=False),
    )
    op.create_table(
        "specialization",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("name", sa.String(200), nullable=False),
        sa.Column("code", sa.String(32), nullable=False, unique=True),
        sa.Column("department_id", sa.Integer(), sa.ForeignKey("department.id"), nullable=False),
        sa.Column("is_active", sa.Boolean(), server_default=sa.true(), nullable=False),
        sa.Column("duration_years", sa.Integer(), nullable=False),
        sa.Column("study_weeks_count", sa.Integer(), nullable=False),
    )
    op.create_table(
        "specialization_discipline",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("specialization_id", sa.Integer(), sa.ForeignKey("specialization.id"), nullable=False),
        sa.Column("discipline_id", sa.Integer(), sa.ForeignKey("discipline.id"), nullable=False),
        sa.Column("study_form_id", sa.Integer(), sa.ForeignKey("study_form.id"), nullable=False),
        sa.UniqueConstraint(
            "specialization_id", "discipline_id", "study_form_id",
            name="uq_specialization_discipline_form",
        ),
    )
    op.create_table(
        "timeslot",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("start", sa.Time(), nullable=False),
        sa.Column("end", sa.Time(), nullable=False),
        sa.Column("lesson_number", sa.Integer(), nullable=False),
        sa.Column("bell_schedule_id", sa.Integer(), sa.ForeignKey("bell_schedule.id"), nullable=False),
        sa.UniqueConstraint("bell_schedule_id", "lesson_number", name="uq_timeslot_schedule_number"),
    )
    op.create_table(
        "teacher",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("first_name", sa.String(100), nullable=False),
        sa.Column("last_name", sa.String(100), nullable=False),
        sa.Column("patronymic", sa.String(100), nullable=True),
        sa.Column("display_name", sa.String(200), nullable=True),
        sa.Column("is_active", sa.Boolean(), server_default=sa.true(), nullable=False),
        sa.Column("default_teacher_role_id", sa.Integer(), sa.ForeignKey("teacher_role.id"), nullable=True),
    )
    op.create_table(
        "teacher_discipline",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("discipline_id", sa.Integer(), sa.ForeignKey("discipline.id"), nullable=False),
        sa.Column("teacher_id", sa.Integer(), sa.ForeignKey("teacher.id"), nullable=False),
        sa.UniqueConstraint("discipline_id", "teacher_id", name="uq_teacher_discipline_pair"),
    )
    op.create_table(
        "group",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("code", sa.String(32), nullable=False, unique=True),
        sa.Column("specialization_id", sa.Integer(), sa.ForeignKey("specialization.id"), nullable=False),
        sa.Column("study_form_id", sa.Integer(), sa.ForeignKey("study_form.id"), nullable=False),
    )
    op.create_table(
        "lesson",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("discipline_id", sa.Integer(), sa.ForeignKey("discipline.id"), nullable=True),
        sa.Column("group_id", sa.Integer(), sa.ForeignKey("group.id"), nullable=False),
        sa.Column("classroom_id", sa.Integer(), sa.ForeignKey("classroom.id"), nullable=True),
        sa.Column("timeslot_id", sa.Integer(), sa.ForeignKey("timeslot.id"), nullable=False),
        sa.Column("date", sa.Date(), nullable=False),
        sa.Column("lesson_type", sa.String(40), nullable=False),
        sa.Column("subgroup", sa.Integer(), nullable=True),
        sa.Column("display_name", sa.String(200), nullable=True),
    )
    op.create_table(
        "teacher_lesson",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("teacher_id", sa.Integer(), sa.ForeignKey("teacher.id"), nullable=False),
        sa.Column("lesson_id", sa.Integer(), sa.ForeignKey("lesson.id", ondelete="CASCADE"), nullable=False),
        sa.Column("teacher_role_id", sa.Integer(), sa.ForeignKey("teacher_role.id"), nullable=True),
        sa.UniqueConstraint("teacher_id", "lesson_id", name="uq_teacher_lesson_pair"),
    )
    op.create_table(
        "workload",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("discipline_id", sa.Integer(), sa.ForeignKey("discipline.id"), nullable=False),
        sa.Column("academic_period_id", sa.Integer(), sa.ForeignKey("academic_period.id"), nullable=False),
        sa.Column("group_id", sa.Integer(), sa.ForeignKey("group.id"), nullable=False),
        sa.Column("teacher_id", sa.Integer(), sa.ForeignKey("teacher.id"), nullable=False),
        sa.Column("plan_lectures", sa.Integer(), server_default="0", nullable=False),
        sa.Column("plan_practices", sa.Integer(), server_default="0", nullable=False),
        sa.Column("plan_labs", sa.Integer(), server_default="0", nullable=False),
        sa.Column("plan_consultations", sa.Integer(), server_default="0", nullable=False),
        sa.Column("plan_educational_practice", sa.Integer(), server_default="0", nullable=False),
        sa.Column("plan_industrial_practice", sa.Integer(), server_default="0", nullable=False),
        sa.Column("control_form_id", sa.Integer(), sa.ForeignKey("control_form.id"), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("workload")
    op.drop_table("teacher_lesson")
    op.drop_table("lesson")
    op.drop_table("group")
    op.drop_table("teacher_discipline")
    op.drop_table("teacher")
    op.drop_table("timeslot")
    op.drop_table("specialization_discipline")
    op.drop_table("specialization")
    op.drop_table("teacher_role")
    op.drop_table("bell_schedule")
    op.drop_table("classroom")
    op.drop_table("academic_period")
    op.drop_table("control_form")
    op.drop_table("discipline")
    op.drop_table("study_form")
    op.drop_table("department")
