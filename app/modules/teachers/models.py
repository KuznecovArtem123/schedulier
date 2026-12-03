from sqlalchemy import Boolean, ForeignKey, Integer, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base


class TeacherRole(Base):
    __tablename__ = "teacher_role"

    id: Mapped[int] = mapped_column(primary_key=True)
    code: Mapped[str] = mapped_column(String(32), unique=True)
    name: Mapped[str] = mapped_column(String(120))
    abbreviation: Mapped[str | None] = mapped_column(String(80), nullable=True)
    display_order: Mapped[int] = mapped_column(Integer, default=0, server_default="0")


class Teacher(Base):
    __tablename__ = "teacher"

    id: Mapped[int] = mapped_column(primary_key=True)
    first_name: Mapped[str] = mapped_column(String(100))
    last_name: Mapped[str] = mapped_column(String(100))
    patronymic: Mapped[str | None] = mapped_column(String(100), nullable=True)
    display_name: Mapped[str | None] = mapped_column(String(200), nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, server_default="true")
    default_teacher_role_id: Mapped[int | None] = mapped_column(
        ForeignKey("teacher_role.id"), nullable=True
    )


class TeacherDiscipline(Base):
    __tablename__ = "teacher_discipline"
    __table_args__ = (UniqueConstraint("discipline_id", "teacher_id", name="uq_teacher_discipline_pair"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    discipline_id: Mapped[int] = mapped_column(ForeignKey("discipline.id"))
    teacher_id: Mapped[int] = mapped_column(ForeignKey("teacher.id"))

