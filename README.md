# INEB Schedule API

Основа API расписания на FastAPI, SQLAlchemy 2, PostgreSQL и Alembic.

## Запуск

```bash
cp .env.example .env
docker compose up --build
```

API: <http://localhost:8000>  
Swagger UI: <http://localhost:8000/docs>  
Проверка состояния: <http://localhost:8000/health>

При старте контейнера API применяет миграции Alembic перед запуском Uvicorn.

## Миграции

```bash
docker compose exec api alembic revision --autogenerate -m "describe change"
docker compose exec api alembic upgrade head
```

Для разработки зависимости можно установить через `pip install -r requirements.txt`, затем запускать приложение командой:

```bash
uvicorn app.main:app --reload
```

В этом случае укажи `DATABASE_URL` в `.env` или переменных окружения. Значения из `.env.example` предназначены только для локального запуска.

## Структура

- `app/core` — настройки, база, общие зависимости;
- `app/modules/catalog` — справочники и учебная структура;
- `app/modules/teachers` — преподаватели и их звания;
- `app/modules/scheduling` — пары, слоты и преподаватели на паре;
- `app/modules/workload` — плановая нагрузка;
- `app/api/v1` — сборка HTTP-маршрутов.

## Начальные API-маршруты

Для каталогов, преподавателей, ролей, нагрузки, занятий и связей преподавателей с занятиями доступны `GET` списка, `GET` по ID, `POST`, `PATCH` и `DELETE`. Для простых справочников используется общий CRUD-регистратор; правила расписания и учёта остаются в сервисах соответствующих модулей.

- `GET /health`
- `/api/v1/catalog/...` — отделения, специальности, дисциплины, группы, аудитории, сетки звонков и слоты;
- `/api/v1/teachers` и `/api/v1/teachers/roles`;
- `/api/v1/schedule/lessons` и `/api/v1/schedule/lesson-teachers`;
- `GET /api/v1/schedule/day/{YYYY-MM-DD}?group_id=...` — занятия за день, в порядке начала слота;
- `GET /api/v1/schedule/lessons/{id}/teachers` возвращает преподавателей пары и звание с учётом переопределения;
- `/api/v1/workload` и `GET /api/v1/workload/{id}/balance`.

Список `lesson_type`: `lecture`, `practice`, `lab`, `consultation`, `educational_practice`, `industrial_practice`, `defense`, `curator_hour`. В `teacher_lesson.teacher_role_id` передаётся переопределение звания; `null` означает использовать `teacher.default_teacher_role_id`.

Проверки расписания сравнивают временные интервалы слотов, поэтому занятия на соседних слотах разрешены, а пересекающиеся блокируют группу или преподавателя. Разные подгруппы могут заниматься одновременно; занятие для всей группы конфликтует с любым занятием этой группы. Разные группы могут быть записаны в одну аудиторию на одно время отдельными занятиями. Изменение уже используемого `timeslot` запрещено — для новой сетки звонков следует создать новый слот.

Занятия с несколькими преподавателями не включаются в баланс нагрузки автоматически. Каждая засчитанная пара пока считается за 2 часа; типы `defense` и `curator_hour` в баланс не входят.

