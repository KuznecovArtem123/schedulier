from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crud import build_crud_router
from app.core.db import get_session
from app.modules.catalog.service import promote_groups, protect_used_timeslot
from app.modules.catalog.models import (
    AcademicPeriod,
    BellSchedule,
    Classroom,
    ControlForm,
    Department,
    DaySchedule,
    Discipline,
    Group,
    LessonType,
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
    DayScheduleCreate,
    DayScheduleRead,
    DayScheduleUpdate,
    DepartmentCreate,
    DepartmentRead,
    DepartmentUpdate,
    DisciplineCreate,
    DisciplineRead,
    DisciplineUpdate,
    GroupCreate,
    GroupRead,
    GroupUpdate,
    LessonTypeCreate,
    LessonTypeRead,
    LessonTypeUpdate,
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
    ("lesson-types", LessonType, LessonTypeCreate, LessonTypeRead, LessonTypeUpdate),
    ("academic-periods", AcademicPeriod, AcademicPeriodCreate, AcademicPeriodRead, AcademicPeriodUpdate),
    ("specializations", Specialization, SpecializationCreate, SpecializationRead, SpecializationUpdate),
    (
        "specialization-disciplines", SpecializationDiscipline,
        SpecializationDisciplineCreate, SpecializationDisciplineRead, SpecializationDisciplineUpdate,
    ),
    ("student-groups", Group, GroupCreate, GroupRead, GroupUpdate),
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


@router.post("/student-groups/promote", response_model=list[GroupRead], tags=["catalog"])
async def promote_student_groups(session: AsyncSession = Depends(get_session)) -> list[Group]:
    return await promote_groups(session)


@router.get("/day-schedules", response_model=list[DayScheduleRead], tags=["catalog"])
async def list_day_schedules(
    offset: int = Query(default=0, ge=0),
    limit: int = Query(default=100, ge=1, le=500),
    session: AsyncSession = Depends(get_session),
) -> list[DaySchedule]:
    result = await session.scalars(
        select(DaySchedule).order_by(DaySchedule.date).offset(offset).limit(limit)
    )
    return list(result.all())


@router.get("/day-schedules/{day_date}", response_model=DayScheduleRead, tags=["catalog"])
async def get_day_schedule(
    day_date: date,
    session: AsyncSession = Depends(get_session),
) -> DaySchedule:
    record = await session.get(DaySchedule, day_date)
    if record is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="day_schedule not found")
    return record


@router.post(
    "/day-schedules", response_model=DayScheduleRead, status_code=status.HTTP_201_CREATED, tags=["catalog"]
)
async def create_day_schedule(
    payload: DayScheduleCreate,
    session: AsyncSession = Depends(get_session),
) -> DaySchedule:
    record = DaySchedule(**payload.model_dump())
    session.add(record)
    try:
        await session.commit()
    except IntegrityError as exc:
        await session.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="day already has a schedule or bell_schedule_id is invalid",
        ) from exc
    await session.refresh(record)
    return record


@router.patch("/day-schedules/{day_date}", response_model=DayScheduleRead, tags=["catalog"])
async def update_day_schedule(
    day_date: date,
    payload: DayScheduleUpdate,
    session: AsyncSession = Depends(get_session),
) -> DaySchedule:
    record = await session.get(DaySchedule, day_date)
    if record is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="day_schedule not found")
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(record, field, value)
    try:
        await session.commit()
    except IntegrityError as exc:
        await session.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="bell_schedule_id is invalid") from exc
    await session.refresh(record)
    return record


@router.delete("/day-schedules/{day_date}", status_code=status.HTTP_204_NO_CONTENT, tags=["catalog"])
async def delete_day_schedule(
    day_date: date,
    session: AsyncSession = Depends(get_session),
) -> Response:
    record = await session.get(DaySchedule, day_date)
    if record is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="day_schedule not found")
    await session.delete(record)
    await session.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)

