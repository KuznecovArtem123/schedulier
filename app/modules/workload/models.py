from sqlalchemy import ForeignKey, Integer
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base


class Workload(Base):
    __tablename__ = "workload"

    id: Mapped[int] = mapped_column(primary_key=True)
    discipline_id: Mapped[int] = mapped_column(ForeignKey("discipline.id"))
    academic_period_id: Mapped[int] = mapped_column(ForeignKey("academic_period.id"))
    group_id: Mapped[int] = mapped_column(ForeignKey("group.id"))
    teacher_id: Mapped[int] = mapped_column(ForeignKey("teacher.id"))
    plan_lectures: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    plan_practices: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    plan_labs: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    plan_consultations: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    plan_educational_practice: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    plan_industrial_practice: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    control_form_id: Mapped[int] = mapped_column(ForeignKey("control_form.id"))

