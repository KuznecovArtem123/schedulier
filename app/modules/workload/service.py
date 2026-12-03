from collections import Counter

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.catalog.models import AcademicPeriod
from app.modules.scheduling.models import Lesson, TeacherLesson
from app.modules.scheduling.schemas import LessonType
from app.modules.workload.models import Workload

HOURS_PER_LESSON = 2
PLAN_BY_LESSON_TYPE = {
    LessonType.LECTURE.value: "plan_lectures",
    LessonType.PRACTICE.value: "plan_practices",
    LessonType.LAB.value: "plan_labs",
    LessonType.CONSULTATION.value: "plan_consultations",
    LessonType.EDUCATIONAL_PRACTICE.value: "plan_educational_practice",
    LessonType.INDUSTRIAL_PRACTICE.value: "plan_industrial_practice",
}


async def calculate_balance(session: AsyncSession, workload_id: int) -> dict:
    workload = await session.get(Workload, workload_id)
    if workload is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="workload not found")
    period = await session.get(AcademicPeriod, workload.academic_period_id)
    if period is None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="workload references a missing period")

    counted_lessons = (
        select(TeacherLesson.lesson_id)
        .group_by(TeacherLesson.lesson_id)
        .having(func.count(TeacherLesson.id) == 1)
        .subquery()
    )
    result = await session.execute(
        select(Lesson.lesson_type, func.count(Lesson.id))
        .join(TeacherLesson, TeacherLesson.lesson_id == Lesson.id)
        .where(
            TeacherLesson.teacher_id == workload.teacher_id,
            Lesson.id.in_(select(counted_lessons.c.lesson_id)),
            Lesson.discipline_id == workload.discipline_id,
            Lesson.group_id == workload.group_id,
            Lesson.date >= period.start_date,
            Lesson.date <= period.end_date,
        )
        .group_by(Lesson.lesson_type)
    )
    meetings_by_type = Counter({lesson_type: count for lesson_type, count in result.all()})
    planned = {
        lesson_type: int(getattr(workload, field))
        for lesson_type, field in PLAN_BY_LESSON_TYPE.items()
    }
    completed = {
        lesson_type: meetings_by_type[lesson_type] * HOURS_PER_LESSON
        for lesson_type in PLAN_BY_LESSON_TYPE
    }
    remaining = {
        lesson_type: planned[lesson_type] - completed[lesson_type]
        for lesson_type in PLAN_BY_LESSON_TYPE
    }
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
