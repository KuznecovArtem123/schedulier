from collections.abc import Awaitable, Callable
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.db import get_session


def build_crud_router(
    *,
    model: Any,
    create_schema: type[BaseModel],
    read_schema: type[BaseModel],
    update_schema: type[BaseModel],
    prefix: str,
    tag: str,
    before_create: Callable[[AsyncSession, dict[str, Any]], Awaitable[None]] | None = None,
    before_update: Callable[[AsyncSession, Any, dict[str, Any]], Awaitable[None]] | None = None,
) -> APIRouter:
    """Register predictable CRUD routes for a simple reference entity."""
    router = APIRouter(prefix=prefix, tags=[tag])
    entity = model.__tablename__
    collection_path = "" if prefix else "/"

    async def get_or_404(session: AsyncSession, record_id: int) -> Any:
        record = await session.get(model, record_id)
        if record is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"{entity} not found")
        return record

    async def list_records(
        offset: int = Query(default=0, ge=0),
        limit: int = Query(default=100, ge=1, le=500),
        session: AsyncSession = Depends(get_session),
    ) -> list[Any]:
        result = await session.scalars(select(model).order_by(model.id).offset(offset).limit(limit))
        return list(result.all())

    list_records.__name__ = f"list_{entity}"
    router.add_api_route(collection_path, list_records, methods=["GET"], response_model=list[read_schema])

    async def get_record(record_id: int, session: AsyncSession = Depends(get_session)) -> Any:
        return await get_or_404(session, record_id)

    get_record.__name__ = f"get_{entity}"
    router.add_api_route("/{record_id}", get_record, methods=["GET"], response_model=read_schema)

    async def create_record(
        payload: create_schema,
        session: AsyncSession = Depends(get_session),
    ) -> Any:
        values = payload.model_dump()
        if before_create is not None:
            await before_create(session, values)
        record = model(**values)
        session.add(record)
        try:
            await session.commit()
        except IntegrityError as exc:
            await session.rollback()
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="record conflicts with existing data or references a missing record",
            ) from exc
        await session.refresh(record)
        return record

    create_record.__name__ = f"create_{entity}"
    router.add_api_route(
        collection_path, create_record, methods=["POST"], response_model=read_schema,
        status_code=status.HTTP_201_CREATED,
    )

    async def update_record(
        record_id: int,
        payload: update_schema,
        session: AsyncSession = Depends(get_session),
    ) -> Any:
        record = await get_or_404(session, record_id)
        values = payload.model_dump(exclude_unset=True)
        if before_update is not None:
            await before_update(session, record, values)
        for field, value in values.items():
            setattr(record, field, value)
        try:
            await session.commit()
        except IntegrityError as exc:
            await session.rollback()
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="record conflicts with existing data or references a missing record",
            ) from exc
        await session.refresh(record)
        return record

    update_record.__name__ = f"update_{entity}"
    router.add_api_route("/{record_id}", update_record, methods=["PATCH"], response_model=read_schema)

    async def delete_record(record_id: int, session: AsyncSession = Depends(get_session)) -> Response:
        record = await get_or_404(session, record_id)
        await session.delete(record)
        try:
            await session.commit()
        except IntegrityError as exc:
            await session.rollback()
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="record is still referenced by other data",
            ) from exc
        return Response(status_code=status.HTTP_204_NO_CONTENT)

    delete_record.__name__ = f"delete_{entity}"
    router.add_api_route(
        "/{record_id}", delete_record, methods=["DELETE"],
        status_code=status.HTTP_204_NO_CONTENT, response_model=None,
    )
    return router
