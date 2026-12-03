"""Catalog use cases and reference-data safeguards."""
from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.catalog.models import TimeSlot
from app.modules.scheduling.models import Lesson


async def protect_used_timeslot(session: AsyncSession, record: TimeSlot, changes: dict) -> None:
    if not changes:
        return
    lesson_id = await session.scalar(
        select(Lesson.id).where(Lesson.timeslot_id == record.id).limit(1)
    )
    if lesson_id is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="timeslot is used by existing lessons; create a new timeslot to preserve them",
        )
