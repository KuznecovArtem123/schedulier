from typing import Any

from fastapi import HTTPException, status
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.catalog.models import TimeSlot
from app.modules.scheduling.models import Lesson, TeacherLesson


async def validate_lesson_values(
    session: AsyncSession,
    values: dict[str, Any],
    *,
    exclude_lesson_id: int | None = None,
) -> None:
    slot = await session.get(TimeSlot, values["timeslot_id"])
    if slot is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="timeslot not found")

    overlaps = (
        select(Lesson.id)
        .join(TimeSlot, Lesson.timeslot_id == TimeSlot.id)
        .where(
            Lesson.date == values["date"],
            TimeSlot.start_time < slot.end_time,
            TimeSlot.end_time > slot.start_time,
        )
    )
    if exclude_lesson_id is not None:
        overlaps = overlaps.where(Lesson.id != exclude_lesson_id)

    group_id = values["group_id"]
    subgroup = values.get("subgroup")
    group_conflicts = overlaps.where(Lesson.group_id == group_id)
    # A whole-group lesson conflicts with any subgroup; two different
    # subgroup lessons can run at the same time.
    if subgroup is not None:
        group_conflicts = group_conflicts.where(
            or_(Lesson.subgroup.is_(None), Lesson.subgroup == subgroup)
        )
    if await session.scalar(group_conflicts.limit(1)) is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="group has an overlapping lesson")

    if exclude_lesson_id is not None:
        teacher_ids = await session.scalars(
            select(TeacherLesson.teacher_id).where(TeacherLesson.lesson_id == exclude_lesson_id)
        )
        for teacher_id in teacher_ids:
            await validate_teacher_availability(
                session,
                teacher_id=teacher_id,
                lesson_date=values["date"],
                slot=slot,
                exclude_lesson_id=exclude_lesson_id,
            )


async def validate_lesson_create(session: AsyncSession, values: dict[str, Any]) -> None:
    await validate_lesson_values(session, values)


async def validate_lesson_update(
    session: AsyncSession,
    record: Lesson,
    changes: dict[str, Any],
) -> None:
    values = {
        "date": record.date,
        "group_id": record.group_id,
        "subgroup": record.subgroup,
        "classroom_id": record.classroom_id,
        "timeslot_id": record.timeslot_id,
    }
    values.update(changes)
    await validate_lesson_values(session, values, exclude_lesson_id=record.id)


async def validate_teacher_availability(
    session: AsyncSession,
    *,
    teacher_id: int,
    lesson_date: Any,
    slot: TimeSlot,
    exclude_lesson_id: int,
) -> None:
    conflict = (
        select(Lesson.id)
        .join(TimeSlot, Lesson.timeslot_id == TimeSlot.id)
        .join(TeacherLesson, TeacherLesson.lesson_id == Lesson.id)
        .where(
            TeacherLesson.teacher_id == teacher_id,
            Lesson.id != exclude_lesson_id,
            Lesson.date == lesson_date,
            TimeSlot.start_time < slot.end_time,
            TimeSlot.end_time > slot.start_time,
        )
        .limit(1)
    )
    if await session.scalar(conflict) is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="teacher has an overlapping lesson")


async def validate_teacher_lesson_create(session: AsyncSession, values: dict[str, Any]) -> None:
    lesson = await session.get(Lesson, values["lesson_id"])
    if lesson is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="lesson not found")
    slot = await session.get(TimeSlot, lesson.timeslot_id)
    if slot is None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="lesson references a missing timeslot")
    await validate_teacher_availability(
        session,
        teacher_id=values["teacher_id"],
        lesson_date=lesson.date,
        slot=slot,
        exclude_lesson_id=lesson.id,
    )


async def validate_teacher_lesson_update(
    session: AsyncSession,
    record: TeacherLesson,
    changes: dict[str, Any],
) -> None:
    values = {"teacher_id": record.teacher_id, "lesson_id": record.lesson_id}
    values.update(changes)
    await validate_teacher_lesson_create(session, values)
