from datetime import date, time

from sqlalchemy import Boolean, Date, ForeignKey, Integer, String, Time, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base


class Department(Base):
    __tablename__ = "department"

    id: Mapped[int] = mapped_column(primary_key=True)
    abbreviation: Mapped[str] = mapped_column(String(32), unique=True)
    name: Mapped[str] = mapped_column(String(200))


class StudyForm(Base):
    __tablename__ = "study_form"

    id: Mapped[int] = mapped_column(primary_key=True)
    code: Mapped[str] = mapped_column(String(32), unique=True)
    name: Mapped[str] = mapped_column(String(120))


class Discipline(Base):
    __tablename__ = "discipline"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(200))


class ControlForm(Base):
    __tablename__ = "control_form"

    id: Mapped[int] = mapped_column(primary_key=True)
    code: Mapped[str] = mapped_column(String(32), unique=True)
    name: Mapped[str] = mapped_column(String(120))


class LessonType(Base):
    __tablename__ = "lesson_type"

    id: Mapped[int] = mapped_column(primary_key=True)
    code: Mapped[str] = mapped_column(String(40), unique=True)
    name: Mapped[str] = mapped_column(String(120))


class AcademicPeriod(Base):
    __tablename__ = "academic_period"

    id: Mapped[int] = mapped_column(primary_key=True)
    semester: Mapped[int] = mapped_column(Integer)
    academic_year: Mapped[str] = mapped_column(String(16))
    name: Mapped[str] = mapped_column(String(120))
    start_date: Mapped[date] = mapped_column()
    end_date: Mapped[date] = mapped_column()


class Specialization(Base):
    __tablename__ = "specialization"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(200))
    code: Mapped[str] = mapped_column(String(32), unique=True)
    department_id: Mapped[int] = mapped_column(ForeignKey("department.id"))
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, server_default="true")
    duration_years: Mapped[int] = mapped_column(Integer)
    study_weeks_count: Mapped[int] = mapped_column(Integer)


class SpecializationDiscipline(Base):
    __tablename__ = "specialization_discipline"
    __table_args__ = (
        UniqueConstraint(
            "specialization_id", "discipline_id", "study_form_id",
            name="uq_specialization_discipline_form",
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    specialization_id: Mapped[int] = mapped_column(ForeignKey("specialization.id"))
    discipline_id: Mapped[int] = mapped_column(ForeignKey("discipline.id"))
    study_form_id: Mapped[int] = mapped_column(ForeignKey("study_form.id"))


class Group(Base):
    __tablename__ = "student_group"

    id: Mapped[int] = mapped_column(primary_key=True)
    code: Mapped[str] = mapped_column(String(32), unique=True)
    specialization_id: Mapped[int] = mapped_column(ForeignKey("specialization.id"))
    study_form_id: Mapped[int] = mapped_column(ForeignKey("study_form.id"))
    size: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    course: Mapped[int] = mapped_column(Integer, default=1, server_default="1")


class Classroom(Base):
    __tablename__ = "classroom"

    id: Mapped[int] = mapped_column(primary_key=True)
    seats: Mapped[int] = mapped_column(Integer)
    computers: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    name: Mapped[str] = mapped_column(String(80), unique=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, server_default="true")


class BellSchedule(Base):
    __tablename__ = "bell_schedule"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(120), unique=True)
    is_default: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")


class DaySchedule(Base):
    __tablename__ = "day_schedule"

    date: Mapped[date] = mapped_column(Date, primary_key=True)
    bell_schedule_id: Mapped[int] = mapped_column(ForeignKey("bell_schedule.id"))


class TimeSlot(Base):
    __tablename__ = "timeslot"
    __table_args__ = (UniqueConstraint("bell_schedule_id", "lesson_number", name="uq_timeslot_schedule_number"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    start_time: Mapped[time] = mapped_column(Time)
    end_time: Mapped[time] = mapped_column(Time)
    lesson_number: Mapped[int] = mapped_column(Integer)
    bell_schedule_id: Mapped[int] = mapped_column(ForeignKey("bell_schedule.id"))

