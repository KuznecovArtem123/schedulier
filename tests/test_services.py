from datetime import date
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from fastapi import HTTPException

from app.modules.scheduling.service import (
    validate_teacher_lesson_create,
    validate_teacher_lesson_update,
)
from app.modules.workload.service import calculate_balance
from app.modules.workload.models import Workload


@pytest.mark.asyncio
async def test_workload_balance_reports_missing_workload():
    session = AsyncMock()
    session.get.return_value = None

    with pytest.raises(HTTPException) as error:
        await calculate_balance(session, 404)

    assert error.value.status_code == 404


@pytest.mark.asyncio
async def test_workload_balance_reports_missing_academic_period():
    session = AsyncMock()
    workload = Workload(
        id=1,
        discipline_id=2,
        academic_period_id=3,
        group_id=4,
        teacher_id=5,
        control_form_id=6,
    )
    session.get.side_effect = [workload, None]

    with pytest.raises(HTTPException) as error:
        await calculate_balance(session, workload.id)

    assert error.value.status_code == 409


@pytest.mark.asyncio
async def test_teacher_lesson_rejects_missing_lesson():
    session = AsyncMock()
    session.get.return_value = None

    with pytest.raises(HTTPException) as error:
        await validate_teacher_lesson_create(session, {"teacher_id": 1, "lesson_id": 99})

    assert error.value.status_code == 404


@pytest.mark.asyncio
async def test_teacher_lesson_rejects_missing_slot_reference():
    session = AsyncMock()
    lesson = SimpleNamespace(id=7, date=date(2026, 12, 7), timeslot_id=8)
    session.get.side_effect = [lesson, None]

    with pytest.raises(HTTPException) as error:
        await validate_teacher_lesson_create(session, {"teacher_id": 1, "lesson_id": lesson.id})

    assert error.value.status_code == 409


@pytest.mark.asyncio
async def test_teacher_lesson_update_validates_changed_lesson_id():
    session = AsyncMock()
    record = SimpleNamespace(teacher_id=1, lesson_id=2)
    session.get.return_value = None

    with pytest.raises(HTTPException) as error:
        await validate_teacher_lesson_update(session, record, {"lesson_id": 99})

    assert error.value.status_code == 404
