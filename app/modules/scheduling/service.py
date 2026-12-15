from typing import Any

from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import Conflict, NotFound
from app.modules.catalog.models import TimeSlot
from app.modules.scheduling.models import Lesson


async def validate_lesson_values(
    session: AsyncSession,
    values: dict[str, Any],
    *,
    exclude_lesson_id: int | None = None,
) -> None:
    slot = await session.get(TimeSlot, values["timeslot_id"])
    if slot is None:
        raise NotFound("timeslot", code="timeslot_not_found")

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
        raise Conflict("group_overlap", "group has an overlapping lesson")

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


async def validate_teacher_lesson_create(session: AsyncSession, values: dict[str, Any]) -> None:
    lesson = await session.get(Lesson, values["lesson_id"])
    if lesson is None:
        raise NotFound("lesson", code="lesson_not_found")
    slot = await session.get(TimeSlot, lesson.timeslot_id)
    if slot is None:
        raise Conflict("lesson_timeslot_missing", "lesson references a missing timeslot")


async def validate_teacher_lesson_update(
    session: AsyncSession,
    record: Any,
    changes: dict[str, Any],
) -> None:
    values = {"teacher_id": record.teacher_id, "lesson_id": record.lesson_id}
    values.update(changes)
    await validate_teacher_lesson_create(session, values)
