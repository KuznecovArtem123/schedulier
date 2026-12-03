from fastapi import APIRouter

from app.core.crud import build_crud_router
from app.modules.catalog.service import protect_used_timeslot
from app.modules.catalog.models import (
    AcademicPeriod,
    BellSchedule,
    Classroom,
    ControlForm,
    Department,
    Discipline,
    Group,
    Specialization,
    SpecializationDiscipline,
    StudyForm,
    TimeSlot,
)
from app.modules.catalog.schemas import (
    AcademicPeriodCreate,
    AcademicPeriodRead,
    AcademicPeriodUpdate,
    BellScheduleCreate,
    BellScheduleRead,
    BellScheduleUpdate,
    ClassroomCreate,
    ClassroomRead,
    ClassroomUpdate,
    ControlFormCreate,
    ControlFormRead,
    ControlFormUpdate,
    DepartmentCreate,
    DepartmentRead,
    DepartmentUpdate,
    DisciplineCreate,
    DisciplineRead,
    DisciplineUpdate,
    GroupCreate,
    GroupRead,
    GroupUpdate,
    SpecializationCreate,
    SpecializationDisciplineCreate,
    SpecializationDisciplineRead,
    SpecializationDisciplineUpdate,
    SpecializationRead,
    SpecializationUpdate,
    StudyFormCreate,
    StudyFormRead,
    StudyFormUpdate,
    TimeSlotCreate,
    TimeSlotRead,
    TimeSlotUpdate,
)

router = APIRouter(prefix="/catalog")

_resources = (
    ("departments", Department, DepartmentCreate, DepartmentRead, DepartmentUpdate),
    ("study-forms", StudyForm, StudyFormCreate, StudyFormRead, StudyFormUpdate),
    ("disciplines", Discipline, DisciplineCreate, DisciplineRead, DisciplineUpdate),
    ("control-forms", ControlForm, ControlFormCreate, ControlFormRead, ControlFormUpdate),
    ("academic-periods", AcademicPeriod, AcademicPeriodCreate, AcademicPeriodRead, AcademicPeriodUpdate),
    ("specializations", Specialization, SpecializationCreate, SpecializationRead, SpecializationUpdate),
    (
        "specialization-disciplines", SpecializationDiscipline,
        SpecializationDisciplineCreate, SpecializationDisciplineRead, SpecializationDisciplineUpdate,
    ),
    ("groups", Group, GroupCreate, GroupRead, GroupUpdate),
    ("classrooms", Classroom, ClassroomCreate, ClassroomRead, ClassroomUpdate),
    ("bell-schedules", BellSchedule, BellScheduleCreate, BellScheduleRead, BellScheduleUpdate),
    ("timeslots", TimeSlot, TimeSlotCreate, TimeSlotRead, TimeSlotUpdate),
)

for path, model, create_schema, read_schema, update_schema in _resources:
    update_guard = protect_used_timeslot if model is TimeSlot else None
    router.include_router(
        build_crud_router(
            model=model,
            create_schema=create_schema,
            read_schema=read_schema,
            update_schema=update_schema,
            prefix=f"/{path}",
            tag="catalog",
            before_update=update_guard,
        )
    )

