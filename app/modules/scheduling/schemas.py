from datetime import date as DateType
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


class ScheduleSheetSelection(BaseModel):
    sheet_name: str | None = Field(default=None, min_length=1, max_length=31)
    groups: list[str] = Field(min_length=1, max_length=2)

    @field_validator("groups")
    @classmethod
    def clean_groups(cls, groups: list[str]) -> list[str]:
        normalized = [group.strip() for group in groups]
        if any(not group for group in normalized):
            raise ValueError("group codes cannot be empty")
        if len(set(normalized)) != len(normalized):
            raise ValueError("a group can appear only once on a sheet")
        return normalized


class WeeklyScheduleExportRequest(BaseModel):
    week_start: DateType
    sheets: list[ScheduleSheetSelection] = Field(min_length=1, max_length=20)
    deputy_director_name: str | None = Field(default=None, max_length=200)
    director_name: str | None = Field(default=None, max_length=200)
    dispatcher_name: str | None = Field(default=None, max_length=200)

    @field_validator("deputy_director_name", "director_name", "dispatcher_name")
    @classmethod
    def clean_signatory_names(cls, name: str | None) -> str | None:
        if name is None:
            return None
        return name.strip() or None

    @model_validator(mode="after")
    def validate_week_and_names(self):
        if self.week_start.weekday() != 0:
            raise ValueError("week_start must be a Monday")
        names = [sheet.sheet_name.casefold() for sheet in self.sheets if sheet.sheet_name]
        if len(set(names)) != len(names):
            raise ValueError("sheet names must be unique")
        return self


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

