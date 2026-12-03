from fastapi import APIRouter

from app.core.crud import build_crud_router
from app.modules.teachers.models import Teacher, TeacherDiscipline, TeacherRole
from app.modules.teachers.schemas import (
    TeacherCreate,
    TeacherDisciplineCreate,
    TeacherDisciplineRead,
    TeacherDisciplineUpdate,
    TeacherRead,
    TeacherRoleCreate,
    TeacherRoleRead,
    TeacherRoleUpdate,
    TeacherUpdate,
)

router = APIRouter(prefix="/teachers")

for path, model, create_schema, read_schema, update_schema in (
    ("/roles", TeacherRole, TeacherRoleCreate, TeacherRoleRead, TeacherRoleUpdate),
    (
        "/disciplines", TeacherDiscipline, TeacherDisciplineCreate,
        TeacherDisciplineRead, TeacherDisciplineUpdate,
    ),
    ("", Teacher, TeacherCreate, TeacherRead, TeacherUpdate),
):
    router.include_router(
        build_crud_router(
            model=model,
            create_schema=create_schema,
            read_schema=read_schema,
            update_schema=update_schema,
            prefix=path,
            tag="teachers",
        )
    )

