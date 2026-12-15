from datetime import date
from urllib.parse import quote

from fastapi import APIRouter, Depends, Query
from fastapi.responses import StreamingResponse
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crud import build_crud_router
from app.core.db import get_session
from app.core.errors import Conflict, NotFound
from app.modules.catalog.models import BellSchedule, DaySchedule, TimeSlot
from app.modules.scheduling.models import Lesson, TeacherLesson
from app.modules.scheduling.schemas import (
    LessonTeacherDisplay,
    LessonCreate,
    LessonRead,
    LessonUpdate,
    TeacherLessonCreate,
    TeacherLessonRead,
    TeacherLessonUpdate,
    WeeklyScheduleExportRequest,
)
from app.modules.scheduling.export_service import generate_weekly_schedule
from app.modules.teachers.models import Teacher, TeacherRole
from app.modules.scheduling.service import (
    validate_lesson_create,
    validate_lesson_update,
    validate_teacher_lesson_create,
    validate_teacher_lesson_update,
)

router = APIRouter(prefix="/schedule")


@router.post("/export/xlsx", response_class=StreamingResponse, tags=["schedule"])
async def export_weekly_schedule(
    payload: WeeklyScheduleExportRequest,
    session: AsyncSession = Depends(get_session),
) -> StreamingResponse:
    workbook, filename = await generate_weekly_schedule(session, payload)
    return StreamingResponse(
        workbook,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f"attachment; filename*=UTF-8''{quote(filename)}"},
    )

router.include_router(
    build_crud_router(
        model=Lesson,
        create_schema=LessonCreate,
        read_schema=LessonRead,
        update_schema=LessonUpdate,
        prefix="/lessons",
        tag="schedule",
        before_create=validate_lesson_create,
        before_update=validate_lesson_update,
    )
)


@router.get("/day/{lesson_date}", response_model=list[LessonRead], tags=["schedule"])
async def list_day_schedule(
    lesson_date: date,
    group_id: int | None = None,
    offset: int = Query(default=0, ge=0),
    limit: int = Query(default=200, ge=1, le=500),
    session: AsyncSession = Depends(get_session),
) -> list[Lesson]:
    day_schedule = await session.get(DaySchedule, lesson_date)
    schedule_id = day_schedule.bell_schedule_id if day_schedule else await session.scalar(
        select(BellSchedule.id).where(BellSchedule.is_default.is_(True)).order_by(BellSchedule.id).limit(1)
    )
    if schedule_id is None:
        raise Conflict("no_bell_schedule", "no day-specific or default bell schedule is configured")

    query = (
        select(Lesson)
        .join(TimeSlot, Lesson.timeslot_id == TimeSlot.id)
        .where(Lesson.date == lesson_date, TimeSlot.bell_schedule_id == schedule_id)
    )
    if group_id is not None:
        query = query.where(Lesson.group_id == group_id)
    result = await session.scalars(query.order_by(TimeSlot.start_time, Lesson.id).offset(offset).limit(limit))
    return list(result.all())


@router.get(
    "/lessons/{lesson_id}/teachers",
    response_model=list[LessonTeacherDisplay],
    tags=["schedule"],
)
async def list_lesson_teachers(
    lesson_id: int,
    session: AsyncSession = Depends(get_session),
) -> list[LessonTeacherDisplay]:
    if await session.get(Lesson, lesson_id) is None:
        raise NotFound("lesson")

    effective_role_id = func.coalesce(TeacherLesson.teacher_role_id, Teacher.default_teacher_role_id)
    query = (
        select(
            TeacherLesson.id,
            TeacherLesson.teacher_id,
            TeacherLesson.lesson_id,
            TeacherLesson.teacher_role_id,
            Teacher.first_name,
            Teacher.last_name,
            Teacher.patronymic,
            Teacher.display_name,
            effective_role_id.label("effective_teacher_role_id"),
            TeacherRole.name.label("teacher_role_name"),
            TeacherRole.abbreviation.label("teacher_role_abbreviation"),
        )
        .join(Teacher, Teacher.id == TeacherLesson.teacher_id)
        .outerjoin(TeacherRole, TeacherRole.id == effective_role_id)
        .where(TeacherLesson.lesson_id == lesson_id)
        .order_by(TeacherLesson.id)
    )
    rows = (await session.execute(query)).mappings().all()
    return [LessonTeacherDisplay(**dict(row)) for row in rows]


@router.get("/teacher-assignments", response_model=list[TeacherLessonRead], tags=["schedule"])
async def list_teacher_assignments(
    date_from: date,
    date_to: date,
    session: AsyncSession = Depends(get_session),
) -> list[TeacherLesson]:
    result = await session.scalars(
        select(TeacherLesson)
        .join(Lesson, TeacherLesson.lesson_id == Lesson.id)
        .where(Lesson.date >= date_from, Lesson.date <= date_to)
        .order_by(TeacherLesson.lesson_id, TeacherLesson.id)
    )
    return list(result.all())


router.include_router(
    build_crud_router(
        model=TeacherLesson,
        create_schema=TeacherLessonCreate,
        read_schema=TeacherLessonRead,
        update_schema=TeacherLessonUpdate,
        prefix="/lesson-teachers",
        tag="schedule",
        before_create=validate_teacher_lesson_create,
        before_update=validate_teacher_lesson_update,
    )
)

