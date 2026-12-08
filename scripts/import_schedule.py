"""Импорт недельного расписания из xlsx-выгрузки через HTTP API.

Создаёт недостающие справочники (отделение, специальности, группы, аудитории, преподаватели,
дисциплины, виды занятий, сетки звонков) и занятия. Повторный запуск ничего не дублирует:
записи ищутся по естественным ключам, занятие пропускается, если клетка группы (подгруппы) занята.

    pip install openpyxl
    python scripts/import_schedule.py "Расписание СПО 07.12.2026 - 12.12.2026.xlsx" --dry-run
    python scripts/import_schedule.py "Расписание СПО 07.12.2026 - 12.12.2026.xlsx" --api http://localhost:8000

Неделя: --week, иначе дата в имени файла, иначе даты в шапках дней.
"""

import argparse
import json
import sys
import urllib.error
import urllib.request
from collections import Counter
from collections.abc import Callable
from datetime import date

from schedule_xlsx import Day, Schedule, ScheduleFormatError, TeacherRef, parse, title_of

# Чего нет в файле: значения для новых записей, поправьте потом в справочниках.
STUDY_FORM = ("ОФО", "Очная")
SPEC_CODES = {
    "Экономика и бухгалтерский учет (по отраслям)": "38.02.01",
    "Информационные системы и программирование": "09.02.07",
    "Туризм и гостеприимство": "43.02.16",
}  # для остальных кодом станет код первой группы
SPEC_DURATION_YEARS = 3
SPEC_STUDY_WEEKS = 40
CLASSROOM_SEATS = 0

TEACHERS = "/teachers/"  # коллекция зарегистрирована со слешем на конце
PAGE = 500


# ---------- API ----------

class ApiError(RuntimeError):
    def __init__(self, status: int, code: str | None, message: str):
        super().__init__(message)
        self.status = status
        self.code = code


class Api:
    def __init__(self, base: str):
        self.base = base.rstrip("/") + "/api/v1"

    def call(self, method: str, path: str, body: dict | None = None):
        request = urllib.request.Request(
            self.base + path,
            method=method,
            data=None if body is None else json.dumps(body).encode(),
            headers={"Content-Type": "application/json"},
        )
        try:
            with urllib.request.urlopen(request) as response:
                raw = response.read()
                return json.loads(raw) if raw else None
        except urllib.error.HTTPError as exc:
            raw = exc.read().decode(errors="replace")
            try:
                payload = json.loads(raw)
            except ValueError:
                payload = None
            code = payload.get("code") if isinstance(payload, dict) else None
            detail = payload.get("detail", raw) if isinstance(payload, dict) else raw
            raise ApiError(exc.code, code, f"{method} {path}: {exc.code} {detail}") from None

    def list(self, path: str) -> list[dict]:
        items: list[dict] = []
        while True:
            page = self.call("GET", f"{path}?limit={PAGE}&offset={len(items)}")
            items += page
            if len(page) < PAGE:
                return items


class Catalog:
    """Справочник, загруженный один раз: поиск по ключу и создание недостающих записей."""

    def __init__(self, api: Api, path: str, key: Callable[[dict], object], label: str):
        self.api, self.path, self.key, self.label = api, path, key, label
        self.items = {key(item): item for item in api.list(path)}

    def find(self, match: Callable[[dict], bool]) -> dict | None:
        return next((item for item in self.items.values() if match(item)), None)

    def ensure(self, body: dict) -> dict:
        key = self.key(body)
        if key not in self.items:
            self.items[key] = self.api.call("POST", self.path, body)
            print(f"  + {self.label}: {key}")
        return self.items[key]


class Teachers:
    """Преподаватели по фамилии и инициалам: в файле только инициалы."""

    def __init__(self, api: Api, roles: Catalog):
        self.api, self.roles = api, roles
        self.items = api.list(TEACHERS)

    def ensure(self, ref: TeacherRef) -> dict:
        for item in self.items:
            if (
                item["last_name"] == ref.last_name
                and item["first_name"][:1] == ref.first_initial
                and (item["patronymic"] or "")[:1] == (ref.patronymic_initial or "")
            ):
                return item
        title = title_of(ref.role)
        role = self.roles.ensure({"code": title[0], "name": title[1], "abbreviation": title[2]}) if title else None
        created = self.api.call("POST", TEACHERS, {
            "last_name": ref.last_name,
            "first_name": ref.first_initial,
            "patronymic": ref.patronymic_initial,
            "default_teacher_role_id": role["id"] if role else None,
        })
        self.items.append(created)
        print(f"  + преподаватель: {ref.short_name}")
        return created


# ---------- Импорт ----------

def import_groups(api: Api, data: Schedule) -> dict[str, dict]:
    abbreviation = data.department or "СПО"
    department = Catalog(api, "/catalog/departments", lambda d: d["abbreviation"], "отделение").ensure(
        {"abbreviation": abbreviation, "name": f"Отделение {abbreviation}"}
    )
    study_forms = Catalog(api, "/catalog/study-forms", lambda s: s["code"], "форма обучения")
    study_form = study_forms.find(lambda s: s["name"].lower() == STUDY_FORM[1].lower()) or study_forms.ensure(
        {"code": STUDY_FORM[0], "name": STUDY_FORM[1]}
    )
    specializations = Catalog(api, "/catalog/specializations", lambda s: s["code"], "специальность")
    groups = Catalog(api, "/catalog/student-groups", lambda g: g["code"], "группа")

    result = {}
    for code, info in data.groups.items():
        speciality = specializations.find(lambda s: s["name"] == info.speciality) or specializations.ensure({
            "code": SPEC_CODES.get(info.speciality, code),
            "name": info.speciality,
            "department_id": department["id"],
            "duration_years": SPEC_DURATION_YEARS,
            "study_weeks_count": SPEC_STUDY_WEEKS,
        })
        group = groups.ensure({
            "code": code,
            "specialization_id": speciality["id"],
            "study_form_id": study_form["id"],
            "course": info.course or 1,
        })
        # Курс из шапки файла актуальнее сохранённого.
        if info.course and group.get("course") != info.course:
            group = api.call("PATCH", f"/catalog/student-groups/{group['id']}", {"course": info.course})
            groups.items[code] = group
            print(f"  ~ группа {code}: {info.course} курс")
        result[code] = group
    return result


def import_bells(api: Api, days: dict[date, Day]) -> dict[date, int]:
    """Сетка звонков для каждой даты. Самая частая сетка недели становится основной,
    если основной ещё нет; дням с другой сеткой она назначается через day-schedules."""
    slots = api.list("/catalog/timeslots")
    bells = api.list("/catalog/bell-schedules")

    def times_of(bell_id: int) -> tuple:
        return tuple(sorted(
            (s["lesson_number"], s["start_time"], s["end_time"]) for s in slots if s["bell_schedule_id"] == bell_id
        ))

    variant = {d: tuple(sorted(day.slots)) for d, day in days.items() if day.slots}
    default = next((b for b in bells if b["is_default"]), None)
    bell_of: dict[tuple, int] = {}
    for times, _ in Counter(variant.values()).most_common():
        existing = next((b for b in bells if times_of(b["id"]) == times), None)
        if existing:
            bell_of[times] = existing["id"]
            continue
        dates = sorted(d for d, v in variant.items() if v == times)
        weekdays = ", ".join(days[d].weekday for d in dates)
        bell = api.call("POST", "/catalog/bell-schedules", {
            "name": f"Звонки с {dates[0]:%d.%m.%Y}: {weekdays}",
            "is_default": default is None,
        })
        print(f"  + сетка звонков: {bell['name']}")
        default = default or bell
        for number, start, end in times:
            api.call("POST", "/catalog/timeslots", {
                "bell_schedule_id": bell["id"], "lesson_number": number, "start_time": start, "end_time": end,
            })
        bell_of[times] = bell["id"]

    result = {}
    for d in sorted(variant):
        bell_id = bell_of[variant[d]]
        result[d] = bell_id
        iso = d.isoformat()
        try:
            current = api.call("GET", f"/catalog/day-schedules/{iso}")
        except ApiError as exc:
            if exc.status != 404:
                raise
            current = None
        if default and bell_id == default["id"]:
            if current:
                api.call("DELETE", f"/catalog/day-schedules/{iso}")
        elif current is None:
            api.call("POST", "/catalog/day-schedules", {"date": iso, "bell_schedule_id": bell_id})
            print(f"  + {iso}: своя сетка звонков")
        elif current["bell_schedule_id"] != bell_id:
            api.call("PATCH", f"/catalog/day-schedules/{iso}", {"bell_schedule_id": bell_id})
    return result


def import_schedule(api: Api, data: Schedule) -> None:
    print("Справочники")
    groups = import_groups(api, data)

    print("Сетки звонков")
    bell_by_date = import_bells(api, data.days)
    slot_of = {(s["bell_schedule_id"], s["lesson_number"]): s for s in api.list("/catalog/timeslots")}

    print("Занятия")
    lesson_types = Catalog(api, "/catalog/lesson-types", lambda t: t["code"], "вид занятия")
    disciplines = Catalog(api, "/catalog/disciplines", lambda d: d["name"], "дисциплина")
    classrooms = Catalog(api, "/catalog/classrooms", lambda c: c["name"], "аудитория")
    roles = Catalog(api, "/teachers/roles", lambda r: r["code"], "звание")
    links = Catalog(api, "/teachers/disciplines", lambda x: (x["teacher_id"], x["discipline_id"]), "дисциплина преподавателя")
    teachers = Teachers(api, roles)
    busy: dict[tuple[int, str], set[tuple[int, int | None]]] = {}
    stats: Counter[str] = Counter()

    for item in data.lessons:
        group = groups[item.group]
        iso = item.day.isoformat()
        where = f"{item.group}, {iso}, {item.number} пара: {item.discipline or item.display_name}"
        slot = slot_of.get((bell_by_date.get(item.day), item.number))
        if slot is None:
            stats["failed"] += 1
            print(f"  ! нет {item.number} пары в сетке на {iso} ({item.group})")
            continue
        key = (group["id"], iso)
        if key not in busy:
            existing = api.call("GET", f"/schedule/day/{iso}?group_id={group['id']}&limit={PAGE}")
            busy[key] = {(lesson["timeslot_id"], lesson["subgroup"]) for lesson in existing}
        if (slot["id"], item.subgroup) in busy[key]:
            stats["skipped"] += 1
            continue

        try:
            discipline = disciplines.ensure({"name": item.discipline}) if item.discipline else None
            lesson = api.call("POST", "/schedule/lessons", {
                "group_id": group["id"],
                "date": iso,
                "timeslot_id": slot["id"],
                "discipline_id": discipline["id"] if discipline else None,
                "lesson_type_id": lesson_types.ensure({"code": item.type_code, "name": item.type_name or item.type_code})["id"],
                "classroom_id": classrooms.ensure({"name": item.classroom, "seats": CLASSROOM_SEATS})["id"] if item.classroom else None,
                "subgroup": item.subgroup,
                "display_name": item.display_name,
            })
        except ApiError as exc:
            if exc.code == "group_overlap":  # клетку занимает пара всей группы или другой подгруппы
                stats["skipped"] += 1
                continue
            stats["failed"] += 1
            print(f"  ! не поставлено ({where}): {exc}")
            continue
        busy[key].add((slot["id"], item.subgroup))
        stats["created"] += 1

        for ref in item.teachers:
            try:
                teacher = teachers.ensure(ref)
                api.call("POST", "/schedule/lesson-teachers", {"teacher_id": teacher["id"], "lesson_id": lesson["id"]})
                if discipline:
                    links.ensure({"teacher_id": teacher["id"], "discipline_id": discipline["id"]})
            except ApiError as exc:
                print(f"  ! преподаватель {ref.short_name} не назначен ({where}): {exc}")

    print(
        f"Готово: создано занятий {stats['created']}, пропущено занятых клеток {stats['skipped']}, "
        f"ошибок {stats['failed']}."
    )


# ---------- CLI ----------

def print_parsed(data: Schedule) -> None:
    print(f"Отделение {data.department}, неделя с {data.week_start:%d.%m.%Y}, "
          f"групп {len(data.groups)}, занятий {len(data.lessons)}")
    for code, info in data.groups.items():
        print(f"\n{code} ({info.speciality}), {info.course or '?'} курс")
        for item in data.lessons:
            if item.group != code:
                continue
            who = ", ".join(t.short_name for t in item.teachers) or "—"
            sub = f", подгр. {item.subgroup}" if item.subgroup else ""
            print(f"  {item.day} {item.number}. {item.discipline or item.display_name} "
                  f"[{item.type_code}{sub}] ауд. {item.classroom or '—'}; {who}")
    print()
    for d, day in sorted(data.days.items()):
        times = ", ".join(f"{n}:{start[:5]}" for n, start, _ in day.slots)
        print(f"{d} {day.weekday}: {times}")
    if data.notes:
        print("\nНе занятия, не импортируются:")
        for note in data.notes:
            print(f"  {note.group}, {note.day:%d.%m}: {note.text}")
    if data.warnings:
        print("\nПроверьте:")
        for warning in dict.fromkeys(data.warnings):
            print(f"  ! {warning}")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("xlsx", help="файл расписания")
    parser.add_argument("--api", default="http://localhost:8000", help="адрес API без /api/v1")
    parser.add_argument("--week", type=date.fromisoformat, help="любой день недели расписания, ГГГГ-ММ-ДД")
    parser.add_argument("--dry-run", action="store_true", help="только показать, что разобрано из файла")
    args = parser.parse_args()

    try:
        data = parse(args.xlsx, week_start=args.week)
    except ScheduleFormatError as exc:
        sys.exit(str(exc))
    print_parsed(data)
    if not args.dry_run:
        import_schedule(Api(args.api), data)


if __name__ == "__main__":
    main()
