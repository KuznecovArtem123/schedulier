from pydantic import BaseModel, ConfigDict


class WorkloadCreate(BaseModel):
    discipline_id: int
    academic_period_id: int
    group_id: int
    teacher_id: int
    control_form_id: int


class WorkloadUpdate(BaseModel):
    discipline_id: int | None = None
    academic_period_id: int | None = None
    group_id: int | None = None
    teacher_id: int | None = None
    control_form_id: int | None = None


class WorkloadRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    discipline_id: int
    academic_period_id: int
    group_id: int
    teacher_id: int
    control_form_id: int


class WorkloadHoursCreate(BaseModel):
    workload_id: int
    lesson_type_id: int
    hours: int = 0


class WorkloadHoursUpdate(BaseModel):
    workload_id: int | None = None
    lesson_type_id: int | None = None
    hours: int | None = None


class WorkloadHoursRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    workload_id: int
    lesson_type_id: int
    hours: int


class WorkloadBalance(BaseModel):
    workload_id: int
    planned_hours: dict[str, int]
    completed_hours: dict[str, int]
    remaining_hours: dict[str, int]
    planned_total: int
    completed_total: int
    remaining_total: int

