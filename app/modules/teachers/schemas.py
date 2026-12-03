from pydantic import BaseModel, ConfigDict


class ORMRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class TeacherRoleCreate(BaseModel):
    code: str
    name: str
    abbreviation: str | None = None
    display_order: int = 0


class TeacherRoleUpdate(BaseModel):
    code: str | None = None
    name: str | None = None
    abbreviation: str | None = None
    display_order: int | None = None


class TeacherRoleRead(ORMRead):
    id: int
    code: str
    name: str
    abbreviation: str | None
    display_order: int


class TeacherCreate(BaseModel):
    first_name: str
    last_name: str
    patronymic: str | None = None
    display_name: str | None = None
    is_active: bool = True
    default_teacher_role_id: int | None = None


class TeacherUpdate(BaseModel):
    first_name: str | None = None
    last_name: str | None = None
    patronymic: str | None = None
    display_name: str | None = None
    is_active: bool | None = None
    default_teacher_role_id: int | None = None


class TeacherRead(ORMRead):
    id: int
    first_name: str
    last_name: str
    patronymic: str | None
    display_name: str | None
    is_active: bool
    default_teacher_role_id: int | None


class TeacherDisciplineCreate(BaseModel):
    teacher_id: int
    discipline_id: int


class TeacherDisciplineUpdate(BaseModel):
    teacher_id: int | None = None
    discipline_id: int | None = None


class TeacherDisciplineRead(ORMRead):
    id: int
    teacher_id: int
    discipline_id: int

