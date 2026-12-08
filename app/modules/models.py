"""Import all model modules so Alembic sees the complete metadata."""

from app.modules.catalog.models import (  # noqa: F401
    AcademicPeriod,
    BellSchedule,
    Classroom,
    ControlForm,
    Department,
    Discipline,
    DaySchedule,
    Group,
    LessonType,
    Specialization,
    SpecializationDiscipline,
    StudyForm,
    TimeSlot,
)
from app.modules.scheduling.models import Lesson, TeacherLesson  # noqa: F401
from app.modules.teachers.models import Teacher, TeacherDiscipline, TeacherRole  # noqa: F401
from app.modules.workload.models import Workload, WorkloadHours  # noqa: F401

