from datetime import date, time

from pydantic import BaseModel, ConfigDict, Field


class ORMRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class DepartmentCreate(BaseModel):
    abbreviation: str
    name: str


class DepartmentUpdate(BaseModel):
    abbreviation: str | None = None
    name: str | None = None


class DepartmentRead(ORMRead):
    id: int
    abbreviation: str
    name: str


class StudyFormCreate(BaseModel):
    code: str
    name: str


class StudyFormUpdate(BaseModel):
    code: str | None = None
    name: str | None = None


class StudyFormRead(ORMRead):
    id: int
    code: str
    name: str


class DisciplineCreate(BaseModel):
    name: str


class DisciplineUpdate(BaseModel):
    name: str | None = None


class DisciplineRead(ORMRead):
    id: int
    name: str


class ControlFormCreate(BaseModel):
    code: str
    name: str


class ControlFormUpdate(BaseModel):
    code: str | None = None
    name: str | None = None


class ControlFormRead(ORMRead):
    id: int
    code: str
    name: str


class LessonTypeCreate(BaseModel):
    code: str
    name: str


class LessonTypeUpdate(BaseModel):
    code: str | None = None
    name: str | None = None


class LessonTypeRead(ORMRead):
    id: int
    code: str
    name: str


class AcademicPeriodCreate(BaseModel):
    semester: int
    academic_year: str
    name: str
    start_date: date
    end_date: date


class AcademicPeriodUpdate(BaseModel):
    semester: int | None = None
    academic_year: str | None = None
    name: str | None = None
    start_date: date | None = None
    end_date: date | None = None


class AcademicPeriodRead(ORMRead):
    id: int
    semester: int
    academic_year: str
    name: str
    start_date: date
    end_date: date


class SpecializationCreate(BaseModel):
    name: str
    code: str
    department_id: int
    is_active: bool = True
    duration_years: int
    study_weeks_count: int


class SpecializationUpdate(BaseModel):
    name: str | None = None
    code: str | None = None
    department_id: int | None = None
    is_active: bool | None = None
    duration_years: int | None = None
    study_weeks_count: int | None = None


class SpecializationRead(ORMRead):
    id: int
    name: str
    code: str
    department_id: int
    is_active: bool
    duration_years: int
    study_weeks_count: int


class SpecializationDisciplineCreate(BaseModel):
    specialization_id: int
    discipline_id: int
    study_form_id: int


class SpecializationDisciplineUpdate(BaseModel):
    specialization_id: int | None = None
    discipline_id: int | None = None
    study_form_id: int | None = None


class SpecializationDisciplineRead(ORMRead):
    id: int
    specialization_id: int
    discipline_id: int
    study_form_id: int


class GroupCreate(BaseModel):
    code: str
    specialization_id: int
    study_form_id: int
    size: int = 0
    course: int = Field(default=1, ge=1)


class GroupUpdate(BaseModel):
    code: str | None = None
    specialization_id: int | None = None
    study_form_id: int | None = None
    size: int | None = None
    course: int | None = Field(default=None, ge=1)


class GroupRead(ORMRead):
    id: int
    code: str
    specialization_id: int
    study_form_id: int
    size: int
    course: int


class ClassroomCreate(BaseModel):
    seats: int
    computers: int = 0
    name: str
    is_active: bool = True


class ClassroomUpdate(BaseModel):
    seats: int | None = None
    computers: int | None = None
    name: str | None = None
    is_active: bool | None = None


class ClassroomRead(ORMRead):
    id: int
    seats: int
    computers: int
    name: str
    is_active: bool


class BellScheduleCreate(BaseModel):
    name: str
    is_default: bool = False


class BellScheduleUpdate(BaseModel):
    name: str | None = None
    is_default: bool | None = None


class BellScheduleRead(ORMRead):
    id: int
    name: str
    is_default: bool


class DayScheduleCreate(BaseModel):
    date: date
    bell_schedule_id: int


class DayScheduleUpdate(BaseModel):
    bell_schedule_id: int | None = None


class DayScheduleRead(ORMRead):
    date: date
    bell_schedule_id: int


class TimeSlotCreate(BaseModel):
    start_time: time
    end_time: time
    lesson_number: int
    bell_schedule_id: int


class TimeSlotUpdate(BaseModel):
    start_time: time | None = None
    end_time: time | None = None
    lesson_number: int | None = None
    bell_schedule_id: int | None = None


class TimeSlotRead(ORMRead):
    id: int
    start_time: time
    end_time: time
    lesson_number: int
    bell_schedule_id: int

