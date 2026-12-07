from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.crud import build_crud_router
from app.core.db import get_session
from app.modules.workload.models import Workload, WorkloadHours
from app.modules.workload.schemas import (
    WorkloadBalance, WorkloadCreate, WorkloadRead, WorkloadUpdate,
    WorkloadHoursCreate, WorkloadHoursRead, WorkloadHoursUpdate,
)
from app.modules.workload.service import calculate_balance

router = APIRouter(prefix="/workload")

router.include_router(
    build_crud_router(
        model=WorkloadHours,
        create_schema=WorkloadHoursCreate,
        read_schema=WorkloadHoursRead,
        update_schema=WorkloadHoursUpdate,
        prefix="/hours",
        tag="workload",
    )
)

router.include_router(
    build_crud_router(
        model=Workload,
        create_schema=WorkloadCreate,
        read_schema=WorkloadRead,
        update_schema=WorkloadUpdate,
        prefix="",
        tag="workload",
    )
)


@router.get("/{workload_id}/balance", response_model=WorkloadBalance, tags=["workload"])
async def get_workload_balance(
    workload_id: int,
    session: AsyncSession = Depends(get_session),
) -> WorkloadBalance:
    return await calculate_balance(session, workload_id)

