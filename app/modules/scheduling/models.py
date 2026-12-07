from datetime import date

from sqlalchemy import Date, ForeignKey, Integer, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base


class Lesson(Base):
    __tablename__ = "lesson"

    id: Mapped[int] = mapped_column(primary_key=True)
    # Nullable for curator hours that do not belong to a discipline.
    discipline_id: Mapped[int | None] = mapped_column(ForeignKey("discipline.id"), nullable=True)
    group_id: Mapped[int] = mapped_column(ForeignKey("student_group.id"))
    # Nullable for off-site industrial practice.
    classroom_id: Mapped[int | None] = mapped_column(ForeignKey("classroom.id"), nullable=True)
    timeslot_id: Mapped[int] = mapped_column(ForeignKey("timeslot.id"))
    date: Mapped[date] = mapped_column(Date)
    lesson_type_id: Mapped[int] = mapped_column(ForeignKey("lesson_type.id"))
    # Optional for lessons that are not linked to an individual workload entry.
    workload_id: Mapped[int | None] = mapped_column(ForeignKey("workload.id"), nullable=True)
    subgroup: Mapped[int | None] = mapped_column(Integer, nullable=True)
    display_name: Mapped[str | None] = mapped_column(String(200), nullable=True)


class TeacherLesson(Base):
    __tablename__ = "teacher_lesson"
    __table_args__ = (UniqueConstraint("teacher_id", "lesson_id", name="uq_teacher_lesson_pair"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    teacher_id: Mapped[int] = mapped_column(ForeignKey("teacher.id"))
    lesson_id: Mapped[int] = mapped_column(ForeignKey("lesson.id", ondelete="CASCADE"))
    # If omitted, use Teacher.default_teacher_role_id for display.
    teacher_role_id: Mapped[int | None] = mapped_column(ForeignKey("teacher_role.id"), nullable=True)

