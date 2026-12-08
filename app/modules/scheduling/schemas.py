from datetime import date as DateType
from pydantic import BaseModel, ConfigDict


class LessonCreate(BaseModel):
    discipline_id: int | None = None
    group_id: int
    classroom_id: int | None = None
    timeslot_id: int
    date: DateType
    lesson_type_id: int
    workload_id: int | None = None
    subgroup: int | None = None
    display_name: str | None = None


class LessonUpdate(BaseModel):
    discipline_id: int | None = None
    group_id: int | None = None
    classroom_id: int | None = None
    timeslot_id: int | None = None
    date: DateType | None = None
    lesson_type_id: int | None = None
    workload_id: int | None = None
    subgroup: int | None = None
    display_name: str | None = None


class LessonRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    discipline_id: int | None
    group_id: int
    classroom_id: int | None
    timeslot_id: int
    date: DateType
    lesson_type_id: int
    workload_id: int | None
    subgroup: int | None
    display_name: str | None


class TeacherLessonCreate(BaseModel):
    teacher_id: int
    lesson_id: int
    # Omit to use the teacher's default title.
    teacher_role_id: int | None = None


class TeacherLessonUpdate(BaseModel):
    teacher_id: int | None = None
    lesson_id: int | None = None
    # Explicit null clears the override and restores the default title.
    teacher_role_id: int | None = None


class TeacherLessonRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    teacher_id: int
    lesson_id: int
    teacher_role_id: int | None


class LessonTeacherDisplay(BaseModel):
    id: int
    teacher_id: int
    lesson_id: int
    first_name: str
    last_name: str
    patronymic: str | None
    display_name: str | None
    teacher_role_id: int | None
    effective_teacher_role_id: int | None
    teacher_role_name: str | None
    teacher_role_abbreviation: str | None

