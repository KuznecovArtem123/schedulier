"""Domain errors and their HTTP mapping.

Services raise AppError subclasses and stay independent of HTTP. Every error response has the same
shape: {"code": "<stable machine code>", "detail": "<English text for logs and API users>"}.
Clients translate by code, never by detail text.
"""
from fastapi import FastAPI, Request, status
from fastapi.responses import JSONResponse
from sqlalchemy.exc import IntegrityError


class AppError(Exception):
    status_code = status.HTTP_400_BAD_REQUEST

    def __init__(self, code: str, detail: str):
        super().__init__(detail)
        self.code = code
        self.detail = detail


class NotFound(AppError):
    status_code = status.HTTP_404_NOT_FOUND

    def __init__(self, entity: str, code: str = "not_found"):
        super().__init__(code, f"{entity} not found")


class Conflict(AppError):
    status_code = status.HTTP_409_CONFLICT


def error_response(status_code: int, code: str, detail: str) -> JSONResponse:
    return JSONResponse(status_code=status_code, content={"code": code, "detail": detail})


async def handle_app_error(_: Request, exc: AppError) -> JSONResponse:
    return error_response(exc.status_code, exc.code, exc.detail)


async def handle_integrity_error(request: Request, _: IntegrityError) -> JSONResponse:
    # The request's session is closed (and rolled back) by get_session when the error leaves the endpoint.
    # On DELETE the only possible violation is a foreign key from another table.
    if request.method == "DELETE":
        return error_response(status.HTTP_409_CONFLICT, "in_use", "record is still referenced by other data")
    return error_response(
        status.HTTP_409_CONFLICT,
        "integrity",
        "record conflicts with existing data or references a missing record",
    )


def install_error_handlers(app: FastAPI) -> None:
    app.add_exception_handler(AppError, handle_app_error)
    app.add_exception_handler(IntegrityError, handle_integrity_error)
