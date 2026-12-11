from datetime import date
from io import BytesIO

import openpyxl
import pytest
from httpx import AsyncClient

from app.modules.scheduling.export_service import (
    TEMPLATE_PATH,
    _extend_template_to_full_week,
    _fit_content_row_heights,
    _lesson_subject,
    _normalize_pair_layout,
    _set_signatory_names,
    _teacher_label,
)

API = "/api/v1"


def test_teacher_label_preserves_teacher_role_prefixes():
    assert _teacher_label("преп. Иванов И. И.", has_role=True) == "преп. Иванов И. И."
    assert _teacher_label("ст. преп. Федосеева В. Н.", has_role=True) == "ст. преп. Федосеева В. Н."
    assert _teacher_label("Иванов И. И.") == "преп. Иванов И. И."


def test_lesson_subject_uses_lesson_type_name_from_database():
    lesson = {
        "discipline": "История",
        "display_name": None,
        "lesson_type": "Practice",
        "subgroup": None,
    }
    assert _lesson_subject(lesson) == "История (Practice)"


def test_export_template_has_saturday_slots_without_sunday():
    workbook = openpyxl.load_workbook(TEMPLATE_PATH)
    for sheet_name in ("C5226", "C7126, C2126"):
        sheet = workbook[sheet_name]
        _extend_template_to_full_week(sheet)
        assert sheet.max_row == 98
        assert sheet["A98"].value.startswith("В расписании возможны изменения")
        assert not any(
            cell.value == "Воскресенье"
            for row in sheet.iter_rows()
            for cell in row
        )


def test_export_row_height_grows_for_wrapped_text():
    workbook = openpyxl.load_workbook(TEMPLATE_PATH)
    worksheet = workbook["C5226"]
    styles = workbook["_schedule_styles"]
    _normalize_pair_layout(worksheet, [8], styles, 1)
    base_height = styles.row_dimensions[1].height
    worksheet["C9"] = "Очень длинное название дисциплины " * 30
    worksheet["C10"] = None

    _fit_content_row_heights(worksheet, [8], styles, 1)

    assert worksheet.row_dimensions[9].height > base_height
    assert worksheet.row_dimensions[10].height == styles.row_dimensions[2].height


def test_export_signatory_names_optional_and_overridable():
    workbook = openpyxl.load_workbook(TEMPLATE_PATH)
    worksheet = workbook["C5226"]
    _extend_template_to_full_week(worksheet)

    _set_signatory_names(worksheet, None, None, None)
    assert worksheet["A3"].value == "_____________"
    assert worksheet["F3"].value == "_____________"
    assert worksheet["A98"].value == "В расписании возможны изменения. Диспетчер:  "

    _set_signatory_names(worksheet, "Замдиректор", "Директор", "Диспетчер")
    assert worksheet["A3"].value == "_____________Замдиректор"
    assert worksheet["F3"].value == "_____________Директор"
    assert worksheet["A98"].value == "В расписании возможны изменения. Диспетчер:  Диспетчер"


async def post(client: AsyncClient, path: str, payload: dict) -> dict:
    response = await client.post(f"{API}{path}", json=payload)
    assert response.status_code == 201, response.text
    return response.json()


async def create_group(client: AsyncClient, suffix: str) -> dict:
    department = await post(
        client,
        "/catalog/departments",
        {"abbreviation": f"D{suffix}", "name": f"Department {suffix}"},
    )
    study_form = await post(
        client,
        "/catalog/study-forms",
        {"code": f"form-{suffix}", "name": "Full time"},
    )
    specialization = await post(
        client,
        "/catalog/specializations",
        {
            "name": f"Specialization {suffix}",
            "code": f"spec-{suffix}",
            "department_id": department["id"],
            "duration_years": 4,
            "study_weeks_count": 34,
        },
    )
    return await post(
        client,
        "/catalog/student-groups",
        {
            "code": f"group-{suffix}",
            "specialization_id": specialization["id"],
            "study_form_id": study_form["id"],
            "size": 20,
        },
    )


@pytest.mark.asyncio
async def test_lesson_type_crud(client: AsyncClient):
    created = await post(
        client,
        "/catalog/lesson-types",
        {"code": "seminar", "name": "Seminar"},
    )

    fetched = await client.get(f"{API}/catalog/lesson-types/{created['id']}")
    assert fetched.status_code == 200
    assert fetched.json()["code"] == "seminar"

    updated = await client.patch(
        f"{API}/catalog/lesson-types/{created['id']}",
        json={"name": "Workshop"},
    )
    assert updated.status_code == 200
    assert updated.json()["name"] == "Workshop"

    listed = await client.get(f"{API}/catalog/lesson-types", params={"offset": 0, "limit": 1})
    assert listed.status_code == 200
    assert [item["id"] for item in listed.json()] == [created["id"]]

    duplicate = await client.post(
        f"{API}/catalog/lesson-types",
        json={"code": "seminar", "name": "Duplicate"},
    )
    assert duplicate.status_code == 409

    another = await post(
        client,
        "/catalog/lesson-types",
        {"code": "lab", "name": "Laboratory"},
    )
    duplicate_update = await client.patch(
        f"{API}/catalog/lesson-types/{another['id']}",
        json={"code": "seminar"},
    )
    assert duplicate_update.status_code == 409
    assert duplicate_update.json()["code"] == "integrity"

    missing_get = await client.get(f"{API}/catalog/lesson-types/9999")
    missing_patch = await client.patch(f"{API}/catalog/lesson-types/9999", json={"name": "Missing"})
    missing_delete = await client.delete(f"{API}/catalog/lesson-types/9999")
    assert missing_get.status_code == missing_patch.status_code == 404
    assert missing_delete.status_code == 404

    deleted = await client.delete(f"{API}/catalog/lesson-types/{created['id']}")
    assert deleted.status_code == 204


@pytest.mark.asyncio
async def test_classroom_and_association_crud(client: AsyncClient):
    group = await create_group(client, "relations")
    discipline = await post(client, "/catalog/disciplines", {"name": "Networks"})

    specialization_discipline = await post(
        client,
        "/catalog/specialization-disciplines",
        {
            "specialization_id": group["specialization_id"],
            "discipline_id": discipline["id"],
            "study_form_id": group["study_form_id"],
        },
    )
    specialization_discipline_list = await client.get(f"{API}/catalog/specialization-disciplines")
    specialization_discipline_get = await client.get(
        f"{API}/catalog/specialization-disciplines/{specialization_discipline['id']}"
    )
    assert specialization_discipline_list.status_code == specialization_discipline_get.status_code == 200
    duplicate_specialization_discipline = await client.post(
        f"{API}/catalog/specialization-disciplines",
        json={
            "specialization_id": group["specialization_id"],
            "discipline_id": discipline["id"],
            "study_form_id": group["study_form_id"],
        },
    )
    assert duplicate_specialization_discipline.status_code == 409
    specialization_discipline_patch = await client.patch(
        f"{API}/catalog/specialization-disciplines/{specialization_discipline['id']}",
        json={"study_form_id": group["study_form_id"]},
    )
    assert specialization_discipline_patch.status_code == 200
    specialization_discipline_delete = await client.delete(
        f"{API}/catalog/specialization-disciplines/{specialization_discipline['id']}"
    )
    assert specialization_discipline_delete.status_code == 204

    classroom = await post(
        client,
        "/catalog/classrooms",
        {"name": "Room 101", "seats": 24, "computers": 12},
    )
    classroom_get = await client.get(f"{API}/catalog/classrooms/{classroom['id']}")
    classroom_list = await client.get(f"{API}/catalog/classrooms")
    assert classroom_get.status_code == classroom_list.status_code == 200
    classroom_patch = await client.patch(
        f"{API}/catalog/classrooms/{classroom['id']}",
        json={"seats": 26, "is_active": False},
    )
    assert classroom_patch.status_code == 200
    assert classroom_patch.json()["seats"] == 26
    classroom_delete = await client.delete(f"{API}/catalog/classrooms/{classroom['id']}")
    assert classroom_delete.status_code == 204

    teacher = await post(client, "/teachers/", {"first_name": "Marie", "last_name": "Curie"})
    teacher_discipline = await post(
        client,
        "/teachers/disciplines",
        {"teacher_id": teacher["id"], "discipline_id": discipline["id"]},
    )
    teacher_discipline_get = await client.get(f"{API}/teachers/disciplines/{teacher_discipline['id']}")
    teacher_discipline_list = await client.get(f"{API}/teachers/disciplines")
    assert teacher_discipline_get.status_code == teacher_discipline_list.status_code == 200
    duplicate_teacher_discipline = await client.post(
        f"{API}/teachers/disciplines",
        json={"teacher_id": teacher["id"], "discipline_id": discipline["id"]},
    )
    assert duplicate_teacher_discipline.status_code == 409
    teacher_discipline_patch = await client.patch(
        f"{API}/teachers/disciplines/{teacher_discipline['id']}",
        json={"teacher_id": teacher["id"]},
    )
    assert teacher_discipline_patch.status_code == 200
    teacher_discipline_delete = await client.delete(
        f"{API}/teachers/disciplines/{teacher_discipline['id']}"
    )
    assert teacher_discipline_delete.status_code == 204

@pytest.mark.asyncio
async def test_day_schedule_crud_errors_and_no_default(client: AsyncClient):
    day = date(2026, 12, 8)

    no_default = await client.get(f"{API}/schedule/day/{day.isoformat()}")
    assert no_default.status_code == 409
    assert no_default.json()["code"] == "no_bell_schedule"

    missing = await client.get(f"{API}/catalog/day-schedules/{day.isoformat()}")
    missing_patch = await client.patch(f"{API}/catalog/day-schedules/{day.isoformat()}", json={})
    missing_delete = await client.delete(f"{API}/catalog/day-schedules/{day.isoformat()}")
    assert missing.status_code == missing_patch.status_code == 404
    assert missing_delete.status_code == 404

    duplicate_date = await post(
        client,
        "/catalog/bell-schedules",
        {"name": "Day schedule test", "is_default": False},
    )
    invalid_schedule = await client.post(
        f"{API}/catalog/day-schedules",
        json={"date": day.isoformat(), "bell_schedule_id": 987654},
    )
    assert invalid_schedule.status_code == 409

    created = await post(
        client,
        "/catalog/day-schedules",
        {"date": day.isoformat(), "bell_schedule_id": duplicate_date["id"]},
    )
    duplicate = await client.post(
        f"{API}/catalog/day-schedules",
        json={"date": day.isoformat(), "bell_schedule_id": duplicate_date["id"]},
    )
    assert duplicate.status_code == 409

    listed = await client.get(f"{API}/catalog/day-schedules")
    assert listed.status_code == 200
    assert [row["date"] for row in listed.json()] == [day.isoformat()]

    invalid_update = await client.patch(
        f"{API}/catalog/day-schedules/{day.isoformat()}",
        json={"bell_schedule_id": 987654},
    )
    assert invalid_update.status_code == 409
    assert created["bell_schedule_id"] == duplicate_date["id"]

    deleted = await client.delete(f"{API}/catalog/day-schedules/{day.isoformat()}")
    assert deleted.status_code == 204


@pytest.mark.asyncio
async def test_schedule_uses_date_override_and_default(client: AsyncClient):
    day = date(2026, 12, 7)
    group = await create_group(client, "sched")
    lesson_type = await post(
        client,
        "/catalog/lesson-types",
        {"code": "lecture", "name": "Lecture"},
    )
    default_schedule = await post(
        client,
        "/catalog/bell-schedules",
        {"name": "Default schedule", "is_default": True},
    )
    other_schedule = await post(
        client,
        "/catalog/bell-schedules",
        {"name": "Alternate schedule", "is_default": False},
    )
    slot = await post(
        client,
        "/catalog/timeslots",
        {
            "start_time": "08:30:00",
            "end_time": "10:00:00",
            "lesson_number": 1,
            "bell_schedule_id": default_schedule["id"],
        },
    )
    lesson = await post(
        client,
        "/schedule/lessons",
        {
            "group_id": group["id"],
            "timeslot_id": slot["id"],
            "date": day.isoformat(),
            "lesson_type_id": lesson_type["id"],
        },
    )

    referenced_type_delete = await client.delete(f"{API}/catalog/lesson-types/{lesson_type['id']}")
    assert referenced_type_delete.status_code == 409
    assert referenced_type_delete.json()["code"] == "in_use"

    protected_slot_update = await client.patch(
        f"{API}/catalog/timeslots/{slot['id']}",
        json={"start_time": "08:45:00"},
    )
    assert protected_slot_update.status_code == 409
    assert protected_slot_update.json()["code"] == "timeslot_in_use"
    empty_slot_update = await client.patch(f"{API}/catalog/timeslots/{slot['id']}", json={})
    assert empty_slot_update.status_code == 200

    fallback = await client.get(f"{API}/schedule/day/{day.isoformat()}")
    assert fallback.status_code == 200
    assert [item["id"] for item in fallback.json()] == [lesson["id"]]

    filtered = await client.get(
        f"{API}/schedule/day/{day.isoformat()}", params={"group_id": group["id"], "limit": 1}
    )
    assert filtered.status_code == 200
    assert [item["id"] for item in filtered.json()] == [lesson["id"]]
    no_group_lessons = await client.get(
        f"{API}/schedule/day/{day.isoformat()}", params={"group_id": 9999}
    )
    assert no_group_lessons.status_code == 200
    assert no_group_lessons.json() == []

    no_teachers = await client.get(f"{API}/schedule/lessons/{lesson['id']}/teachers")
    assert no_teachers.status_code == 200
    assert no_teachers.json() == []

    overlap = await client.post(
        f"{API}/schedule/lessons",
        json={
            "group_id": group["id"],
            "timeslot_id": slot["id"],
            "date": day.isoformat(),
            "lesson_type_id": lesson_type["id"],
        },
    )
    assert overlap.status_code == 409
    assert overlap.json()["code"] == "group_overlap"

    assignment = await post(
        client,
        "/catalog/day-schedules",
        {"date": day.isoformat(), "bell_schedule_id": other_schedule["id"]},
    )
    assignment_get = await client.get(f"{API}/catalog/day-schedules/{day.isoformat()}")
    assert assignment_get.status_code == 200
    assert assignment_get.json()["bell_schedule_id"] == other_schedule["id"]
    selected = await client.get(f"{API}/schedule/day/{day.isoformat()}")
    assert selected.status_code == 200
    assert selected.json() == []

    updated = await client.patch(
        f"{API}/catalog/day-schedules/{day.isoformat()}",
        json={"bell_schedule_id": default_schedule["id"]},
    )
    assert updated.status_code == 200
    assert updated.json()["bell_schedule_id"] == default_schedule["id"]

    deleted = await client.delete(f"{API}/catalog/day-schedules/{assignment['date']}")
    assert deleted.status_code == 204
    fallback_again = await client.get(f"{API}/schedule/day/{day.isoformat()}")
    assert [item["id"] for item in fallback_again.json()] == [lesson["id"]]


@pytest.mark.asyncio
async def test_group_overlap_subgroups_and_lesson_updates(client: AsyncClient):
    day = date(2026, 12, 9)
    subgroup_day = date(2026, 12, 10)
    group_a = await create_group(client, "overlap-a")
    group_b = await create_group(client, "overlap-b")
    lesson_type = await post(client, "/catalog/lesson-types", {"code": "lab", "name": "Lab"})
    schedule = await post(
        client,
        "/catalog/bell-schedules",
        {"name": "Overlap schedule", "is_default": True},
    )
    slots = []
    for number, start, end in (
        (1, "08:00:00", "09:30:00"),
        (2, "09:00:00", "10:30:00"),
        (3, "09:30:00", "10:30:00"),
    ):
        slots.append(
            await post(
                client,
                "/catalog/timeslots",
                {
                    "start_time": start,
                    "end_time": end,
                    "lesson_number": number,
                    "bell_schedule_id": schedule["id"],
                },
            )
        )

    async def lesson(group_id: int, slot_id: int, day_value: date, subgroup=None):
        return await post(
            client,
            "/schedule/lessons",
            {
                "group_id": group_id,
                "timeslot_id": slot_id,
                "date": day_value.isoformat(),
                "lesson_type_id": lesson_type["id"],
                "subgroup": subgroup,
            },
        )

    full_group = await lesson(group_a["id"], slots[0]["id"], day)
    other_group_overlap = await lesson(group_b["id"], slots[1]["id"], day)
    adjacent_lesson = await lesson(group_a["id"], slots[2]["id"], day)

    update_to_conflict = await client.patch(
        f"{API}/schedule/lessons/{other_group_overlap['id']}",
        json={"group_id": group_a["id"]},
    )
    assert update_to_conflict.status_code == 409
    update_display = await client.patch(
        f"{API}/schedule/lessons/{full_group['id']}",
        json={"display_name": "Updated lesson"},
    )
    assert update_display.status_code == 200
    assert update_display.json()["display_name"] == "Updated lesson"
    assert adjacent_lesson["id"] != full_group["id"]

    first_subgroup = await lesson(group_a["id"], slots[0]["id"], subgroup_day, 1)
    second_subgroup = await lesson(group_a["id"], slots[0]["id"], subgroup_day, 2)
    third_subgroup = await lesson(group_a["id"], slots[0]["id"], subgroup_day, 3)
    assert len({first_subgroup["id"], second_subgroup["id"], third_subgroup["id"]}) == 3

    same_subgroup = await client.post(
        f"{API}/schedule/lessons",
        json={
            "group_id": group_a["id"],
            "timeslot_id": slots[0]["id"],
            "date": subgroup_day.isoformat(),
            "lesson_type_id": lesson_type["id"],
            "subgroup": 1,
        },
    )
    assert same_subgroup.status_code == 409
    whole_group = await client.post(
        f"{API}/schedule/lessons",
        json={
            "group_id": group_a["id"],
            "timeslot_id": slots[0]["id"],
            "date": subgroup_day.isoformat(),
            "lesson_type_id": lesson_type["id"],
        },
    )
    assert whole_group.status_code == 409

    missing_slot = await client.post(
        f"{API}/schedule/lessons",
        json={
            "group_id": group_a["id"],
            "timeslot_id": 9999,
            "date": date(2026, 12, 11).isoformat(),
            "lesson_type_id": lesson_type["id"],
        },
    )
    assert missing_slot.status_code == 404
    assert missing_slot.json()["code"] == "timeslot_not_found"


@pytest.mark.asyncio
async def test_teacher_lesson_conflicts_and_effective_role(client: AsyncClient):
    day = date(2026, 12, 12)
    group_a = await create_group(client, "teacher-a")
    group_b = await create_group(client, "teacher-b")
    lesson_type = await post(client, "/catalog/lesson-types", {"code": "practice", "name": "Practice"})
    default_role = await post(
        client,
        "/teachers/roles",
        {"code": "lead", "name": "Lead teacher", "abbreviation": "LT"},
    )
    override_role = await post(
        client,
        "/teachers/roles",
        {"code": "assistant", "name": "Assistant", "abbreviation": "Asst"},
    )
    teacher_a = await post(
        client,
        "/teachers/",
        {"first_name": "Grace", "last_name": "Hopper", "default_teacher_role_id": default_role["id"]},
    )
    teacher_b = await post(client, "/teachers/", {"first_name": "Alan", "last_name": "Turing"})
    schedule = await post(
        client,
        "/catalog/bell-schedules",
        {"name": "Teacher conflicts", "is_default": True},
    )
    slots = []
    for number, start, end in (
        (1, "08:00:00", "09:00:00"),
        (2, "08:30:00", "09:30:00"),
        (3, "09:30:00", "10:30:00"),
    ):
        slots.append(
            await post(
                client,
                "/catalog/timeslots",
                {"start_time": start, "end_time": end, "lesson_number": number,
                 "bell_schedule_id": schedule["id"]},
            )
        )

    async def add_lesson(group_id: int, slot_id: int) -> dict:
        return await post(
            client,
            "/schedule/lessons",
            {"group_id": group_id, "timeslot_id": slot_id, "date": day.isoformat(),
             "lesson_type_id": lesson_type["id"]},
        )

    lesson_a = await add_lesson(group_a["id"], slots[0]["id"])
    lesson_b = await add_lesson(group_b["id"], slots[1]["id"])
    lesson_c = await add_lesson(group_b["id"], slots[2]["id"])
    teacher_lesson = await post(
        client,
        "/schedule/lesson-teachers",
        {"teacher_id": teacher_a["id"], "lesson_id": lesson_a["id"]},
    )

    default_display = await client.get(f"{API}/schedule/lessons/{lesson_a['id']}/teachers")
    assert default_display.status_code == 200
    assert default_display.json()[0]["effective_teacher_role_id"] == default_role["id"]
    assert default_display.json()[0]["teacher_role_abbreviation"] == "LT"

    role_patch = await client.patch(
        f"{API}/schedule/lesson-teachers/{teacher_lesson['id']}",
        json={"teacher_role_id": override_role["id"]},
    )
    assert role_patch.status_code == 200
    override_display = await client.get(f"{API}/schedule/lessons/{lesson_a['id']}/teachers")
    assert override_display.json()[0]["effective_teacher_role_id"] == override_role["id"]

    teacher_conflict = await client.post(
        f"{API}/schedule/lesson-teachers",
        json={"teacher_id": teacher_a["id"], "lesson_id": lesson_b["id"]},
    )
    assert teacher_conflict.status_code == 409
    assert teacher_conflict.json()["code"] == "teacher_overlap"
    teacher_b_link = await post(
        client,
        "/schedule/lesson-teachers",
        {"teacher_id": teacher_b["id"], "lesson_id": lesson_b["id"]},
    )
    update_conflict = await client.patch(
        f"{API}/schedule/lesson-teachers/{teacher_b_link['id']}",
        json={"teacher_id": teacher_a["id"]},
    )
    assert update_conflict.status_code == 409

    adjacent_assignment = await client.post(
        f"{API}/schedule/lesson-teachers",
        json={"teacher_id": teacher_a["id"], "lesson_id": lesson_c["id"]},
    )
    assert adjacent_assignment.status_code == 201
    missing_lesson_assignment = await client.post(
        f"{API}/schedule/lesson-teachers",
        json={"teacher_id": teacher_b["id"], "lesson_id": 9999},
    )
    assert missing_lesson_assignment.status_code == 404
    assert missing_lesson_assignment.json()["code"] == "lesson_not_found"
    missing_teacher_list = await client.get(f"{API}/schedule/lessons/9999/teachers")
    assert missing_teacher_list.status_code == 404

    lesson_update = await client.patch(
        f"{API}/schedule/lessons/{lesson_a['id']}",
        json={"display_name": "Teacher update check"},
    )
    assert lesson_update.status_code == 200

    teacher_list = await client.get(f"{API}/teachers/")
    assert teacher_list.status_code == 200
    assert {teacher["id"] for teacher in teacher_list.json()} == {teacher_a["id"], teacher_b["id"]}


@pytest.mark.asyncio
async def test_workload_hours_and_balance(client: AsyncClient):
    day = date(2026, 12, 7)
    group = await create_group(client, "work")
    discipline = await post(client, "/catalog/disciplines", {"name": "Databases"})
    period = await post(
        client,
        "/catalog/academic-periods",
        {
            "semester": 1,
            "academic_year": "2026/27",
            "name": "Fall 2026",
            "start_date": "2026-09-01",
            "end_date": "2027-01-31",
        },
    )
    teacher = await post(
        client,
        "/teachers/",
        {"first_name": "Ada", "last_name": "Lovelace"},
    )
    control_form = await post(
        client,
        "/catalog/control-forms",
        {"code": "exam", "name": "Exam"},
    )
    lesson_type = await post(
        client,
        "/catalog/lesson-types",
        {"code": "practice", "name": "Practice"},
    )
    workload = await post(
        client,
        "/workload/",
        {
            "discipline_id": discipline["id"],
            "academic_period_id": period["id"],
            "group_id": group["id"],
            "teacher_id": teacher["id"],
            "control_form_id": control_form["id"],
        },
    )
    planned = await post(
        client,
        "/workload/hours",
        {
            "workload_id": workload["id"],
            "lesson_type_id": lesson_type["id"],
            "hours": 4,
        },
    )
    for code, name, hours in (("defense", "Defense", 3), ("curator_hour", "Curator hour", 2)):
        non_counted_type = await post(client, "/catalog/lesson-types", {"code": code, "name": name})
        await post(
            client,
            "/workload/hours",
            {"workload_id": workload["id"], "lesson_type_id": non_counted_type["id"], "hours": hours},
        )
    schedule = await post(
        client,
        "/catalog/bell-schedules",
        {"name": "Workload test schedule", "is_default": True},
    )
    slot = await post(
        client,
        "/catalog/timeslots",
        {
            "start_time": "10:00:00",
            "end_time": "11:30:00",
            "lesson_number": 2,
            "bell_schedule_id": schedule["id"],
        },
    )
    lesson = await post(
        client,
        "/schedule/lessons",
        {
            "discipline_id": discipline["id"],
            "group_id": group["id"],
            "timeslot_id": slot["id"],
            "date": day.isoformat(),
            "lesson_type_id": lesson_type["id"],
            "workload_id": workload["id"],
        },
    )
    teacher_assignment = await post(
        client,
        "/schedule/lesson-teachers",
        {"teacher_id": teacher["id"], "lesson_id": lesson["id"]},
    )

    balance = await client.get(f"{API}/workload/{workload['id']}/balance")
    assert balance.status_code == 200
    assert balance.json()["planned_hours"]["practice"] == 4
    assert balance.json()["completed_hours"]["practice"] == 2
    assert balance.json()["remaining_hours"]["practice"] == 2
    assert "defense" not in balance.json()["planned_hours"]
    assert "curator_hour" not in balance.json()["completed_hours"]

    workload_list = await client.get(f"{API}/workload/")
    workload_read = await client.get(f"{API}/workload/{workload['id']}")
    assert workload_list.status_code == workload_read.status_code == 200
    assert workload_list.json()[0]["id"] == workload["id"]

    workload_patch = await client.patch(
        f"{API}/workload/{workload['id']}",
        json={"control_form_id": control_form["id"]},
    )
    assert workload_patch.status_code == 200
    blocked_workload_delete = await client.delete(f"{API}/workload/{workload['id']}")
    assert blocked_workload_delete.status_code == 409
    assert blocked_workload_delete.json()["code"] == "in_use"

    hours_list = await client.get(f"{API}/workload/hours")
    hours_read = await client.get(f"{API}/workload/hours/{planned['id']}")
    assert hours_list.status_code == hours_read.status_code == 200
    duplicate_hours = await client.post(
        f"{API}/workload/hours",
        json={"workload_id": workload["id"], "lesson_type_id": lesson_type["id"], "hours": 1},
    )
    assert duplicate_hours.status_code == 409

    missing_balance = await client.get(f"{API}/workload/9999/balance")
    assert missing_balance.status_code == 404
    assert missing_balance.json()["code"] == "not_found"

    updated = await client.patch(
        f"{API}/workload/hours/{planned['id']}",
        json={"hours": 6},
    )
    assert updated.status_code == 200
    assert updated.json()["hours"] == 6

    second_teacher = await post(client, "/teachers/", {"first_name": "Katherine", "last_name": "Johnson"})
    await post(
        client,
        "/schedule/lesson-teachers",
        {"teacher_id": second_teacher["id"], "lesson_id": lesson["id"]},
    )
    shared_lesson_balance = await client.get(f"{API}/workload/{workload['id']}/balance")
    assert shared_lesson_balance.status_code == 200
    assert shared_lesson_balance.json()["completed_hours"]["practice"] == 0
    assert shared_lesson_balance.json()["remaining_hours"]["practice"] == 6


@pytest.mark.asyncio
async def test_weekly_xlsx_export_renders_monday_to_saturday(client: AsyncClient):
    week_start = date(2026, 12, 14)
    group_one = await create_group(client, "export-one")
    group_two = await create_group(client, "export-two")
    lesson_type = await post(client, "/catalog/lesson-types", {"code": "lecture", "name": "Лекция"})
    discipline = await post(client, "/catalog/disciplines", {"name": "Алгебра"})
    biology = await post(client, "/catalog/disciplines", {"name": "Биология"})
    room = await post(client, "/catalog/classrooms", {"name": "Аудитория 101", "seats": 30})
    subgroup_room = await post(client, "/catalog/classrooms", {"name": "Аудитория 102", "seats": 30})
    role = await post(
        client,
        "/teachers/roles",
        {"code": "teacher", "name": "Преподаватель", "abbreviation": "преп."},
    )
    teacher_two = await post(
        client,
        "/teachers/",
        {"first_name": "Мария", "last_name": "Петрова", "patronymic": "Ивановна"},
    )
    teacher = await post(
        client,
        "/teachers/",
        {
            "first_name": "Иван",
            "last_name": "Иванов",
            "patronymic": "Иванович",
            "default_teacher_role_id": role["id"],
        },
    )
    schedule = await post(
        client,
        "/catalog/bell-schedules",
        {"name": "Export schedule", "is_default": True},
    )
    slots = []
    for number, start, end in (
        (1, "09:00:00", "10:20:00"),
        (2, "10:30:00", "11:50:00"),
        (6, "17:05:00", "18:25:00"),
        (7, "18:35:00", "19:55:00"),
    ):
        slots.append(
            await post(
                client,
                "/catalog/timeslots",
                {"start_time": start, "end_time": end, "lesson_number": number,
                 "bell_schedule_id": schedule["id"]},
            )
        )

    monday_lesson = await post(
        client,
        "/schedule/lessons",
        {
            "discipline_id": discipline["id"],
            "group_id": group_one["id"],
            "classroom_id": room["id"],
            "timeslot_id": slots[0]["id"],
            "date": week_start.isoformat(),
            "lesson_type_id": lesson_type["id"],
            "subgroup": 2,
        },
    )
    await post(
        client,
        "/schedule/lesson-teachers",
        {"teacher_id": teacher["id"], "lesson_id": monday_lesson["id"]},
    )
    subgroup_one_lesson = await post(
        client,
        "/schedule/lessons",
        {
            "discipline_id": discipline["id"],
            "group_id": group_one["id"],
            "classroom_id": subgroup_room["id"],
            "timeslot_id": slots[0]["id"],
            "date": week_start.isoformat(),
            "lesson_type_id": lesson_type["id"],
            "subgroup": 1,
        },
    )
    await post(
        client,
        "/schedule/lesson-teachers",
        {"teacher_id": teacher_two["id"], "lesson_id": subgroup_one_lesson["id"]},
    )
    tuesday = week_start.replace(day=15)
    for subgroup in (2, 1):
        await post(
            client,
            "/schedule/lessons",
            {
                "discipline_id": discipline["id"],
                "group_id": group_one["id"],
                "classroom_id": room["id"],
                "timeslot_id": slots[0]["id"],
                "date": tuesday.isoformat(),
                "lesson_type_id": lesson_type["id"],
                "subgroup": subgroup,
            },
        )
    await post(
        client,
        "/schedule/lessons",
        {
            "discipline_id": biology["id"],
            "group_id": group_one["id"],
            "timeslot_id": slots[1]["id"],
            "date": week_start.isoformat(),
            "lesson_type_id": lesson_type["id"],
        },
    )
    await post(
        client,
        "/schedule/lessons",
        {
            "discipline_id": discipline["id"],
            "group_id": group_two["id"],
            "timeslot_id": slots[0]["id"],
            "date": week_start.isoformat(),
            "lesson_type_id": lesson_type["id"],
        },
    )
    sunday = week_start.replace(day=20)
    saturday = week_start.replace(day=19)
    for slot_index in (2, 3):
        await post(
            client,
            "/schedule/lessons",
            {
                "discipline_id": discipline["id"],
                "group_id": group_one["id"],
                "timeslot_id": slots[slot_index]["id"],
                "date": saturday.isoformat(),
                "lesson_type_id": lesson_type["id"],
            },
        )
    await post(
        client,
        "/schedule/lessons",
        {
            "group_id": group_one["id"],
            "timeslot_id": slots[1]["id"],
            "date": sunday.isoformat(),
            "lesson_type_id": lesson_type["id"],
            "display_name": "Sunday-only marker",
        },
    )

    response = await client.post(
        f"{API}/schedule/export/xlsx",
        json={
            "week_start": week_start.isoformat(),
            "deputy_director_name": "Иванова И. И.",
            "director_name": "Петров П. П.",
            "dispatcher_name": "Сидорова С. С.",
            "sheets": [
                {"sheet_name": "Одна группа", "groups": [group_one["code"]]},
                {"sheet_name": "Две группы", "groups": [group_one["code"], group_two["code"]]},
            ],
        },
    )
    assert response.status_code == 200, response.text
    assert response.headers["content-type"].startswith(
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    )
    assert "schedule_2026-12-14.xlsx" in response.headers["content-disposition"]

    workbook = openpyxl.load_workbook(BytesIO(response.content), data_only=True, rich_text=True)
    assert workbook.sheetnames == ["Одна группа", "Две группы"]
    single = workbook["Одна группа"]
    paired = workbook["Две группы"]
    assert single.max_row == paired.max_row == 98
    assert single["A3"].value == "_____________Иванова И. И."
    assert single["F3"].value == "_____________Петров П. П."
    assert single["A98"].value == "В расписании возможны изменения. Диспетчер:  Сидорова С. С."
    assert single["C7"].value.startswith(group_one["code"])
    assert str(single["C9"].value) == "Алгебра 2 подгруппа (Лекция)\nпреп. Иванов И. И."
    assert str(single["C10"].value) == "Алгебра 1 подгруппа (Лекция)\nпреп. Петрова М. И."
    assert isinstance(single["C9"].value, str)
    assert isinstance(single["C10"].value, str)
    assert single["C9"].font.bold is True
    assert single["C10"].font.bold is True
    assert single["C9"].font.italic is False
    assert single["C10"].font.italic is False
    assert single["C9"].border.bottom.style == "thin"
    assert str(single["C11"].value) == "Биология (Лекция)"
    # Rows with content may grow above their empty-slot baseline for readability.
    assert single.row_dimensions[11].height >= single.row_dimensions[13].height
    assert single.row_dimensions[12].height >= single.row_dimensions[14].height
    assert single["C11"].border.bottom.style != "medium"
    assert single.row_dimensions[9].height == single.row_dimensions[10].height
    assert single.row_dimensions[9].height > single.row_dimensions[11].height
    assert single["F9"].value == "Аудитория 101"
    assert single["F10"].value == "Аудитория 102"
    assert single["F9"].font.name == single["F10"].font.name
    assert single["F9"].font.sz == single["F10"].font.sz
    assert single["F9"].font.bold == single["F10"].font.bold is True
    assert "F24:F25" not in {str(merged) for merged in single.merged_cells.ranges}
    assert single["F24"].value == "Аудитория 101"
    assert single["F25"].value == "Аудитория 101"
    assert str(paired["C9"].value) == "Алгебра 2 подгруппа (Лекция)\nпреп. Иванов И. И."
    assert str(paired["C10"].value) == "Алгебра 1 подгруппа (Лекция)\nпреп. Петрова М. И."
    assert paired["D9"].value == "Аудитория 101"
    assert paired["D10"].value == "Аудитория 102"
    assert paired["E9"].value == "Алгебра (Лекция)"
    assert paired["E9"].border.right.style == "thin"
    assert paired["E10"].border.right.style == "thin"
    assert single["A94"].value == 6
    assert single["C94"].value == "Алгебра (Лекция)"
    assert single["A96"].value == 7
    assert single["B94"].number_format == "hh:mm"
    assert single["C96"].value == "Алгебра (Лекция)"
    assert single["A98"].value.startswith("В расписании возможны изменения")
    assert not any(
        isinstance(cell.value, str) and "Воскресенье" in cell.value
        for sheet in workbook.worksheets for row in sheet.iter_rows() for cell in row
    )
    assert not any(
        isinstance(cell.value, str) and "Sunday-only marker" in cell.value
        for sheet in workbook.worksheets for row in sheet.iter_rows() for cell in row
    )
    assert monday_lesson["id"]


@pytest.mark.asyncio
async def test_weekly_xlsx_export_validates_mapping(client: AsyncClient):
    invalid_week = await client.post(
        f"{API}/schedule/export/xlsx",
        json={"week_start": "2026-12-15", "sheets": [{"groups": ["C7126"]}]},
    )
    assert invalid_week.status_code == 422

    unknown_group = await client.post(
        f"{API}/schedule/export/xlsx",
        json={"week_start": "2026-12-14", "sheets": [{"groups": ["UNKNOWN"]}]},
    )
    assert unknown_group.status_code == 404


@pytest.mark.asyncio
async def test_group_course_edit_and_promote(client: AsyncClient):
    first = await create_group(client, "course-1")
    assert first["course"] == 1
    second = await create_group(client, "course-2")

    updated = await client.patch(f"{API}/catalog/student-groups/{second['id']}", json={"course": 3})
    assert updated.status_code == 200
    assert updated.json()["course"] == 3

    invalid = await client.patch(f"{API}/catalog/student-groups/{second['id']}", json={"course": 0})
    assert invalid.status_code == 422

    promoted = await client.post(f"{API}/catalog/student-groups/promote")
    assert promoted.status_code == 200
    courses = {group["id"]: group["course"] for group in promoted.json()}
    assert courses == {first["id"]: 2, second["id"]: 4}
