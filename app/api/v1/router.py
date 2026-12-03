from fastapi import APIRouter

from app.modules.catalog.api import router as catalog_router
from app.modules.scheduling.api import router as scheduling_router
from app.modules.teachers.api import router as teachers_router
from app.modules.workload.api import router as workload_router

router = APIRouter()
router.include_router(catalog_router)
router.include_router(teachers_router)
router.include_router(scheduling_router)
router.include_router(workload_router)

