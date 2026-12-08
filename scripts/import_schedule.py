"""Импорт недельного расписания из xlsx-выгрузки через HTTP API.

Читает все листы файла (на листе одна или две группы), создаёт недостающие справочники
(отделение, специальности, группы, аудитории, преподаватели, дисциплины, сетки звонков)
и занятия. Повторный запуск ничего не дублирует: записи ищутся по естественным ключам,
занятие пропускается, если у группы (подгруппы) клетка уже занята.

    python scripts/import_schedule.py "Расписание СПО 07.12.2026 - 12.12.2026.xlsx" --dry-run
    python scripts/import_schedule.py "Расписание СПО 07.12.2026 - 12.12.2026.xlsx" --api http://localhost:8000

Даты берутся из имени файла (первый день недели) и дня недели в шапке.
Только стандартная библиотека Python 3.10+.
"""

import argparse
import json
import re
import sys
import urllib.error
import urllib.request
import zipfile
from collections import Counter
from datetime import date, timedelta
from xml.etree import ElementTree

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

# Звание из подписи преподавателя (без точек и пробелов) -> (код, название, сокращение).
# None — не звание, а роль на паре (куратор).
TEACHER_ROLES = {
    "преп": ("teacher", "Преподаватель", "преп."),
    "стпреп": ("senior_teacher", "Старший преподаватель", "ст. преп."),
    "куратор": None,
}

# Пометка в скобках после дисциплины -> (код вида занятия, название, если такого вида ещё нет).
TYPE_MARKS = {
    "лекция": ("lecture", None),
    "лекц.": ("lecture", None),
    "лек.": ("lecture", None),
    "практ.зан.": ("practice", None),
    "лаб.": ("lab", None),
    "лаб.раб.": ("lab", None),
    "конс.": ("consultation", None),
    "диф.зачет": ("diff_credit", "Дифференцированный зачёт"),
    "дфк": ("dfk", "ДФК"),
    "зачет": ("credit", "Зачёт"),
    "экзамен": ("exam", "Экзамен"),
}
# Занятия без дисциплины: начало текста -> вид занятия; сам текст идёт в подпись пары.
NAMED_LESSONS = {
    "кураторский час": "curator_hour",
    "консультация": "consultation",
    "защита": "defense",
}

WEEKDAYS = ["понедельник", "вторник", "среда", "четверг", "пятница", "суббота", "воскресенье"]
MONTHS = {
    "января": 1, "февраля": 2, "марта": 3, "апреля": 4, "мая": 5, "июня": 6,
    "июля": 7, "августа": 8, "сентября": 9, "октября": 10, "ноября": 11, "декабря": 12,
}
NS = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"

SUBGROUP = re.compile(r"\s*(\d+)\s*подгруппа\s*$", re.IGNORECASE)
TEACHER = re.compile(r"^(.*?)\s*([А-ЯЁ][а-яёА-ЯЁ-]+)\s+([А-ЯЁ])\.\s*(?:([А-ЯЁ])\.?)?$")


# ---------- Чтение xlsx ----------

def read_sheets(path: str) -> list[dict[int, dict[str, str]]]:
    """Все листы как [{номер строки: {буква колонки: текст}}]."""
    with zipfile.ZipFile(path) as z:
        strings = []
        if "xl/sharedStrings.xml" in z.namelist():
            for si in ElementTree.fromstring(z.read("xl/sharedStrings.xml")).iter(f"{NS}si"):
                strings.append("".join(t.text or "" for t in si.iter(f"{NS}t")))
        names = sorted(
            (n for n in z.namelist() if re.fullmatch(r"xl/worksheets/sheet\d+\.xml", n)),
            key=lambda n: int(re.search(r"\d+", n.rsplit("/", 1)[1]).group(0)),
        )
        sheets = []
        for name in names:
            rows: dict[int, dict[str, str]] = {}
            for row in ElementTree.fromstring(z.read(name)).iter(f"{NS}row"):
                cells = {}
                for c in row.iter(f"{NS}c"):
                    v = c.find(f"{NS}v")
                    if v is None or v.text is None:
                        continue
                    value = strings[int(v.text)] if c.get("t") == "s" else v.text
                    cells[re.match(r"[A-Z]+", c.get("r")).group(0)] = value
                rows[int(row.get("r"))] = cells
            sheets.append(rows)
    return sheets


def to_time(value: str) -> str:
    """'09:00' или доля суток (0.5) -> 'HH:MM:00'."""
    if ":" in value:
        h, m = value.split(":")[:2]
        return f"{int(h):02d}:{int(m):02d}:00"
    minutes = round(float(value) * 24 * 60)
    return f"{minutes // 60:02d}:{minutes % 60:02d}:00"


def clean(text: str) -> str:
    return " ".join(text.split())


def split_tail_parens(text: str) -> tuple[str, str | None]:
    """'Иностранный язык (второй) (Практ.зан.)' -> ('Иностранный язык (второй)', 'Практ.зан.')."""
    text = text.strip()
    if not text.endswith(")"):
        return text, None
    depth = 0
    for i in range(len(text) - 1, -1, -1):
        depth += {")": 1, "(": -1}.get(text[i], 0)
        if depth == 0:
            return text[:i].strip(), text[i + 1:-1].strip()
    return text, None


# ---------- Разбор ----------

def parse_teacher(line: str) -> dict | None:
    m = TEACHER.match(line)
    if not m:
        return None
    role, last, first, middle = m.groups()
    return {"role": role.strip() or None, "last_name": last, "first_name": first, "patronymic": middle}


def parse_subject(text: str) -> dict:
    """Дисциплина, вид занятия и подпись пары по тексту клетки."""
    lowered = text.lower()
    for prefix, code in NAMED_LESSONS.items():
        if lowered.startswith(prefix):
            return {"discipline": None, "display_name": text, "type_code": code, "type_name": None}

    head, mark = split_tail_parens(text)
    type_code, type_name = TYPE_MARKS.get((mark or "").lower().replace(" ", ""), (None, None))
    if type_code is None:
        head = text  # скобки — часть названия, а не вид занятия
    low = head.lower()
    if low.startswith("уп.") or "учебная практика" in low:
        type_code, type_name = "educational_practice", None
    elif low.startswith("пп.") or "производственная практика" in low:
        type_code, type_name = "industrial_practice", None
    elif type_code is None:
        print(f"  ! вид занятия не распознан, ставлю лекцию: {text}")
        type_code = "lecture"
    return {"discipline": head, "display_name": None, "type_code": type_code, "type_name": type_name}


def parse_cell(top: str, bottom: str) -> list[dict]:
    """Клетка пары (две строки листа) -> занятия. Обычно сверху предмет, снизу преподаватель;
    у подгрупп предмет и преподаватель бывают в одной ячейке, по подгруппе на строку."""
    lessons: list[dict] = []
    for row, raw in enumerate((top, bottom)):
        for line in filter(None, (clean(l) for l in raw.split("\n"))):
            if m := re.fullmatch(r"(\d+)\s*подгруппа", line, re.IGNORECASE):
                if lessons:
                    lessons[-1]["subgroup"] = int(m.group(1))
            elif all(teachers := [parse_teacher(clean(p)) for p in line.split(",")]):
                if lessons:  # 'ст.преп. Волков С. В., преп. Будаева В.Е.'
                    lessons[-1]["teachers"] += teachers
            else:
                subgroup = None
                if m := SUBGROUP.search(line):
                    subgroup, line = int(m.group(1)), line[: m.start()].strip()
                # row: из какой строки листа занятие — от неё зависит, где искать аудиторию
                lessons.append({**parse_subject(line), "subgroup": subgroup, "teachers": [], "row": row})
    return lessons


def parse(path: str) -> dict:
    period = re.search(r"(\d{2})\.(\d{2})\.(\d{4})", path)
    if not period:
        sys.exit("В имени файла нет даты начала недели (ДД.ММ.ГГГГ).")
    week_start = date(int(period.group(3)), int(period.group(2)), int(period.group(1)))
    week_start -= timedelta(days=week_start.weekday())

    data = {"department": None, "groups": {}, "days": {}, "lessons": []}
    stale_headers = set()
    for sheet_no, rows in enumerate(read_sheets(path)):
        columns: list[tuple[str, str, str]] = []  # (группа, колонка предмета, колонка аудитории)
        day = None
        course = None  # «для студентов 2 курса отделения СПО»
        for r in sorted(rows):
            cells = {k: v.strip() for k, v in rows[r].items()}
            a, b, c, e = (cells.get(k, "") for k in "ABCE")

            if course is None and (m := re.search(r"(\d+)\s+курса", a)):
                course = int(m.group(1))

            if not data["department"] and (m := re.search(r"отделения\s+(\S+)", a)):
                data["department"] = m.group(1)

            if day is None and not columns and c:
                header = [(col, *split_tail_parens(clean(cells[col]))) for col in "CE" if cells.get(col)]
                if header and all(spec for _, _, spec in header):
                    for col, code, spec in header:
                        data["groups"][code] = {"speciality": spec, "course": course}
                    if len(header) == 2:
                        columns = [(header[0][1], "C", "D"), (header[1][1], "E", "F")]
                    else:
                        columns = [(header[0][1], "C", "F")]
                    continue

            if c.lower() in WEEKDAYS:
                d = week_start + timedelta(days=WEEKDAYS.index(c.lower()))
                if (m := re.match(r"(\d{1,2})\s+(\S+)", e)) and (int(m.group(1)), MONTHS.get(m.group(2).lower())) != (d.day, d.month):
                    stale_headers.add(e)
                # Время пар дня берём с первого листа, где этот день встретился.
                day = data["days"].setdefault(d, {"date": d, "weekday": c.lower(), "slots": [], "sheet": sheet_no})
                continue

            if day is None or not (a.isdigit() and b):
                continue
            below = {k: v.strip() for k, v in rows.get(r + 1, {}).items()}
            number = int(a)
            if day["sheet"] == sheet_no:
                day["slots"].append((number, to_time(b), to_time(below.get("B") or b)))

            for group, subj_col, room_col in columns:
                for lesson in parse_cell(cells.get(subj_col, ""), below.get(subj_col, "")):
                    room = (below if lesson.pop("row") else cells).get(room_col) or cells.get(room_col) or None
                    data["lessons"].append({
                        **lesson,
                        "group": group,
                        "date": day["date"],
                        "number": number,
                        "classroom": room.replace("\\", "/") if room else None,
                    })

    if stale_headers:
        print(f"  ! даты в шапках ({', '.join(sorted(stale_headers))}) не совпадают с именем файла — "
              f"беру неделю с {min(data['days']):%d.%m.%Y}")
    if not data["groups"] or not data["days"]:
        sys.exit("Не нашёл группы или дни недели — формат файла не похож на выгрузку расписания.")
    return data


# ---------- API ----------

class ApiError(RuntimeError):
    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status = status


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
            detail = exc.read().decode(errors="replace")
            raise ApiError(exc.code, f"{method} {path}: {exc.code} {detail}") from None

    def list(self, path: str) -> list[dict]:
        items, offset = [], 0
        while True:
            page = self.call("GET", f"{path}?limit=500&offset={offset}")
            items += page
            if len(page) < 500:
                return items
            offset += 500

    def get_or_create(self, path: str, match: dict, extra: dict | None = None, label: str = "") -> dict:
        """Ищет запись по полям match, иначе создаёт её с match + extra."""
        for item in self.list(path):
            if all(item.get(k) == v for k, v in match.items()):
                return item
        created = self.call("POST", path, {**match, **(extra or {})})
        print(f"  + {label or path}: {created}")
        return created


TEACHERS = "/teachers/"  # коллекция зарегистрирована со слешем на конце


def import_schedule(api: Api, data: dict) -> None:
    print("Справочники")
    dep = data["department"] or "СПО"
    department = api.get_or_create(
        "/catalog/departments", {"abbreviation": dep}, {"name": f"Отделение {dep}"}, "отделение"
    )
    study_form = next(
        (s for s in api.list("/catalog/study-forms") if s["name"].lower() == STUDY_FORM[1].lower()), None
    ) or api.get_or_create("/catalog/study-forms", {"code": STUDY_FORM[0]}, {"name": STUDY_FORM[1]}, "форма обучения")

    specialities = {s["name"]: s for s in api.list("/catalog/specializations")}
    groups = {}
    for code, info in data["groups"].items():
        spec_name = info["speciality"]
        if spec_name not in specialities:
            specialities[spec_name] = api.get_or_create(
                "/catalog/specializations",
                {"code": SPEC_CODES.get(spec_name, code)},
                {
                    "name": spec_name,
                    "department_id": department["id"],
                    "duration_years": SPEC_DURATION_YEARS,
                    "study_weeks_count": SPEC_STUDY_WEEKS,
                },
                "специальность",
            )
        group = api.get_or_create(
            "/catalog/student-groups",
            {"code": code},
            {
                "specialization_id": specialities[spec_name]["id"],
                "study_form_id": study_form["id"],
                "course": info["course"] or 1,
            },
            "группа",
        )
        # Курс из шапки файла актуальнее сохранённого.
        if info["course"] and group.get("course") != info["course"]:
            group = api.call("PATCH", f"/catalog/student-groups/{group['id']}", {"course": info["course"]})
            print(f"  ~ группа {code}: {info['course']} курс")
        groups[code] = group

    print("Сетки звонков")
    bell_by_date = import_bells(api, data["days"])
    all_slots = api.list("/catalog/timeslots")

    print("Занятия")
    lesson_types = {t["code"]: t for t in api.list("/catalog/lesson-types")}
    classrooms: dict[str, dict] = {}
    disciplines: dict[str, dict] = {}
    teachers: dict[tuple, dict] = {}
    linked: set[tuple] = set()
    busy: dict[tuple, set] = {}
    created = skipped = failed = 0

    for item in data["lessons"]:
        group = groups[item["group"]]
        iso = item["date"].isoformat()
        slot = next((
            s for s in all_slots
            if s["bell_schedule_id"] == bell_by_date[item["date"]] and s["lesson_number"] == item["number"]
        ), None)
        if slot is None:
            failed += 1
            print(f"  ! нет {item['number']} пары в сетке на {iso} ({item['group']})")
            continue
        key = (group["id"], iso)
        if key not in busy:
            existing = api.call("GET", f"/schedule/day/{iso}?group_id={group['id']}&limit=500")
            busy[key] = {(l["timeslot_id"], l["subgroup"]) for l in existing}
        if (slot["id"], item["subgroup"]) in busy[key]:
            skipped += 1
            continue

        where = f"{item['group']}, {iso}, {item['number']} пара: {item['discipline'] or item['display_name']}"
        try:
            code = item["type_code"]
            if code not in lesson_types:
                lesson_types[code] = api.get_or_create(
                    "/catalog/lesson-types", {"code": code}, {"name": item["type_name"] or code}, "вид занятия"
                )
            name = item["discipline"]
            if name and name not in disciplines:
                disciplines[name] = api.get_or_create("/catalog/disciplines", {"name": name}, label="дисциплина")
            room = item["classroom"]
            if room and room not in classrooms:
                classrooms[room] = api.get_or_create(
                    "/catalog/classrooms", {"name": room}, {"seats": CLASSROOM_SEATS}, "аудитория"
                )
            lesson = api.call("POST", "/schedule/lessons", {
                "group_id": group["id"],
                "date": iso,
                "timeslot_id": slot["id"],
                "discipline_id": disciplines[name]["id"] if name else None,
                "lesson_type_id": lesson_types[code]["id"],
                "classroom_id": classrooms[room]["id"] if room else None,
                "subgroup": item["subgroup"],
                "display_name": item["display_name"],
            })
        except ApiError as exc:
            failed += 1
            print(f"  ! не поставлено ({where}): {exc}")
            continue
        busy[key].add((slot["id"], item["subgroup"]))
        created += 1

        for t in item["teachers"]:
            try:
                tkey = (t["last_name"], t["first_name"], t["patronymic"])
                if tkey not in teachers:
                    teachers[tkey] = find_or_create_teacher(api, t)
                teacher = teachers[tkey]
                api.call("POST", "/schedule/lesson-teachers", {"teacher_id": teacher["id"], "lesson_id": lesson["id"]})
                if name and (teacher["id"], disciplines[name]["id"]) not in linked:
                    api.get_or_create(
                        "/teachers/disciplines",
                        {"teacher_id": teacher["id"], "discipline_id": disciplines[name]["id"]},
                        label="дисциплина преподавателя",
                    )
                    linked.add((teacher["id"], disciplines[name]["id"]))
            except ApiError as exc:
                print(f"  ! преподаватель {t['last_name']} не назначен ({where}): {exc}")

    print(f"Готово: создано занятий {created}, пропущено занятых клеток {skipped}, ошибок {failed}.")


def import_bells(api: Api, days: dict[date, dict]) -> dict[date, int]:
    """Сетка звонков для каждой даты. Самая частая сетка недели становится основной,
    если основной ещё нет; дням с другой сеткой она назначается через day-schedules."""
    slots = api.list("/catalog/timeslots")
    bells = api.list("/catalog/bell-schedules")

    def times_of(bell_id: int) -> tuple:
        return tuple(sorted((s["lesson_number"], s["start_time"], s["end_time"])
                            for s in slots if s["bell_schedule_id"] == bell_id))

    variant = {d: tuple(sorted(day["slots"])) for d, day in days.items()}
    default = next((b for b in bells if b["is_default"]), None)
    bell_of: dict[tuple, int] = {}
    for times, _ in Counter(variant.values()).most_common():
        existing = next((b for b in bells if times_of(b["id"]) == times), None)
        if existing:
            bell_of[times] = existing["id"]
            continue
        dates = sorted(d for d, v in variant.items() if v == times)
        weekdays = ", ".join(days[d]["weekday"] for d in dates)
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
    for d in sorted(days):
        bell_id = bell_of[variant[d]]
        result[d] = bell_id
        iso = d.isoformat()
        try:
            current = api.call("GET", f"/catalog/day-schedules/{iso}")
        except ApiError as exc:
            if exc.status != 404:
                raise
            current = None
        if bell_id == default["id"]:
            if current:
                api.call("DELETE", f"/catalog/day-schedules/{iso}")
        elif current is None:
            api.call("POST", "/catalog/day-schedules", {"date": iso, "bell_schedule_id": bell_id})
            print(f"  + {iso}: своя сетка звонков")
        elif current["bell_schedule_id"] != bell_id:
            api.call("PATCH", f"/catalog/day-schedules/{iso}", {"bell_schedule_id": bell_id})
    return result


def find_or_create_teacher(api: Api, t: dict) -> dict:
    for item in api.list(TEACHERS):
        if (
            item["last_name"] == t["last_name"]
            and item["first_name"][:1] == t["first_name"]
            and (item["patronymic"] or "")[:1] == (t["patronymic"] or "")
        ):
            return item
    role_id = None
    if t["role"]:
        key = re.sub(r"[\s.]", "", t["role"].lower())
        role = TEACHER_ROLES.get(key, (key, t["role"], t["role"]))
        if role:
            code, name, abbreviation = role
            role_id = api.get_or_create(
                "/teachers/roles", {"code": code}, {"name": name, "abbreviation": abbreviation}, "звание"
            )["id"]
    created = api.call("POST", TEACHERS, {
        "last_name": t["last_name"],
        "first_name": t["first_name"],  # в файле только инициалы
        "patronymic": t["patronymic"],
        "default_teacher_role_id": role_id,
    })
    print(f"  + преподаватель: {t['last_name']} {t['first_name']}. {t['patronymic'] or ''}.")
    return created


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("xlsx", help="файл расписания")
    parser.add_argument("--api", default="http://localhost:8000", help="адрес API без /api/v1")
    parser.add_argument("--dry-run", action="store_true", help="только показать, что разобрано из файла")
    args = parser.parse_args()

    data = parse(args.xlsx)
    print(f"Отделение {data['department']}, групп {len(data['groups'])}, занятий {len(data['lessons'])}")
    for code, info in data["groups"].items():
        print(f"\n{code} ({info['speciality']}), {info['course'] or '?'} курс")
        for item in data["lessons"]:
            if item["group"] != code:
                continue
            who = ", ".join(f"{t['last_name']} {t['first_name']}.{t['patronymic'] or ''}" for t in item["teachers"]) or "—"
            sub = f", подгр. {item['subgroup']}" if item["subgroup"] else ""
            print(f"  {item['date']} {item['number']}. {item['discipline'] or item['display_name']} "
                  f"[{item['type_code']}{sub}] ауд. {item['classroom'] or '—'}; {who}")
    for d, day in sorted(data["days"].items()):
        times = ", ".join(f"{n}:{s[:5]}" for n, s, _ in day["slots"])
        print(f"{d} {day['weekday']}: {times}")
    if args.dry_run:
        return
    import_schedule(Api(args.api), data)


if __name__ == "__main__":
    main()
