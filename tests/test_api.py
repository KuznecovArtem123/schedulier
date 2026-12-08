from datetime import date

import pytest
from httpx import AsyncClient

API = "/api/v1"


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
