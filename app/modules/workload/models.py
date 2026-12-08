from sqlalchemy import ForeignKey, Integer, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base


class Workload(Base):
    __tablename__ = "workload"

    id: Mapped[int] = mapped_column(primary_key=True)
    discipline_id: Mapped[int] = mapped_column(ForeignKey("discipline.id"))
    academic_period_id: Mapped[int] = mapped_column(ForeignKey("academic_period.id"))
    group_id: Mapped[int] = mapped_column(ForeignKey("student_group.id"))
    teacher_id: Mapped[int] = mapped_column(ForeignKey("teacher.id"))
    control_form_id: Mapped[int] = mapped_column(ForeignKey("control_form.id"))


class WorkloadHours(Base):
    __tablename__ = "workload_hours"
    __table_args__ = (UniqueConstraint("workload_id", "lesson_type_id", name="uq_workload_hours_type"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    workload_id: Mapped[int] = mapped_column(ForeignKey("workload.id", ondelete="CASCADE"))
    lesson_type_id: Mapped[int] = mapped_column(ForeignKey("lesson_type.id"))
    hours: Mapped[int] = mapped_column(Integer, default=0, server_default="0")

