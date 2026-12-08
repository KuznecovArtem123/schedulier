from collections import Counter

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.catalog.models import AcademicPeriod, LessonType
from app.modules.scheduling.models import Lesson, TeacherLesson
from app.modules.workload.models import Workload, WorkloadHours

HOURS_PER_LESSON = 2
NON_COUNTED_TYPES = {"defense", "curator_hour"}


async def calculate_balance(session: AsyncSession, workload_id: int) -> dict:
    workload = await session.get(Workload, workload_id)
    if workload is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="workload not found")
    period = await session.get(AcademicPeriod, workload.academic_period_id)
    if period is None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="workload references a missing period")

    planned_result = await session.execute(
        select(LessonType.code, WorkloadHours.hours)
        .join(WorkloadHours, WorkloadHours.lesson_type_id == LessonType.id)
        .where(WorkloadHours.workload_id == workload.id)
    )
    planned = {
        code: hours
        for code, hours in planned_result.all()
        if code not in NON_COUNTED_TYPES
    }

    counted_lessons = (
        select(TeacherLesson.lesson_id)
        .group_by(TeacherLesson.lesson_id)
        .having(func.count(TeacherLesson.id) == 1)
        .subquery()
    )
    completed_result = await session.execute(
        select(LessonType.code, func.count(Lesson.id))
        .join(Lesson, Lesson.lesson_type_id == LessonType.id)
        .join(TeacherLesson, TeacherLesson.lesson_id == Lesson.id)
        .where(
            TeacherLesson.teacher_id == workload.teacher_id,
            Lesson.id.in_(select(counted_lessons.c.lesson_id)),
            Lesson.discipline_id == workload.discipline_id,
            Lesson.group_id == workload.group_id,
            Lesson.date >= period.start_date,
            Lesson.date <= period.end_date,
            LessonType.code.not_in(NON_COUNTED_TYPES),
        )
        .group_by(LessonType.code)
    )
    meetings_by_type = Counter({code: count for code, count in completed_result.all()})
    configured_types = await session.scalars(
        select(LessonType.code).where(LessonType.code.not_in(NON_COUNTED_TYPES))
    )
    all_types = set(configured_types.all()) | set(planned) | set(meetings_by_type)
    completed = {code: meetings_by_type[code] * HOURS_PER_LESSON for code in all_types}
    planned = {code: planned.get(code, 0) for code in all_types}
    remaining = {code: planned[code] - completed[code] for code in all_types}
    planned_total = sum(planned.values())
    completed_total = sum(completed.values())
    return {
        "workload_id": workload.id,
        "planned_hours": planned,
        "completed_hours": completed,
        "remaining_hours": remaining,
        "planned_total": planned_total,
        "completed_total": completed_total,
        "remaining_total": planned_total - completed_total,
    }
