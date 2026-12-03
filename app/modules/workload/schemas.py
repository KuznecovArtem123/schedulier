from pydantic import BaseModel, ConfigDict


class WorkloadCreate(BaseModel):
    discipline_id: int
    academic_period_id: int
    group_id: int
    teacher_id: int
    plan_lectures: int = 0
    plan_practices: int = 0
    plan_labs: int = 0
    plan_consultations: int = 0
    plan_educational_practice: int = 0
    plan_industrial_practice: int = 0
    control_form_id: int


class WorkloadUpdate(BaseModel):
    discipline_id: int | None = None
    academic_period_id: int | None = None
    group_id: int | None = None
    teacher_id: int | None = None
    plan_lectures: int | None = None
    plan_practices: int | None = None
    plan_labs: int | None = None
    plan_consultations: int | None = None
    plan_educational_practice: int | None = None
    plan_industrial_practice: int | None = None
    control_form_id: int | None = None


class WorkloadRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    discipline_id: int
    academic_period_id: int
    group_id: int
    teacher_id: int
    plan_lectures: int
    plan_practices: int
    plan_labs: int
    plan_consultations: int
    plan_educational_practice: int
    plan_industrial_practice: int
    control_form_id: int


class WorkloadBalance(BaseModel):
    workload_id: int
    planned_hours: dict[str, int]
    completed_hours: dict[str, int]
    remaining_hours: dict[str, int]
    planned_total: int
    completed_total: int
    remaining_total: int

