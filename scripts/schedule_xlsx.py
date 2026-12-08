"""Разбор xlsx-выгрузки недельного расписания (без обращений к API).

Лист — одна или две группы:
- шапка: в C (и E для второй группы) «КОД (Специальность)», выше в A — «… 2 курса отделения СПО»;
- строка дня: в C день недели, в E дата («8 декабря»);
- пара — две строки: в A номер пары, в B начало и конец; предмет группы в C (E), аудитория в D (F),
  у листа с одной группой аудитория в F.
Объединённые ячейки читаются как их левая верхняя ячейка: блок на несколько пар или на обе группы
достаётся каждой паре и группе, которую накрывает.
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field
from datetime import date, datetime, time, timedelta
from pathlib import Path

import openpyxl

A, B, C, D, E, F = range(1, 7)

WEEKDAYS = ["понедельник", "вторник", "среда", "четверг", "пятница", "суббота", "воскресенье"]
MONTHS = {
    "января": 1, "февраля": 2, "марта": 3, "апреля": 4, "мая": 5, "июня": 6,
    "июля": 7, "августа": 8, "сентября": 9, "октября": 10, "ноября": 11, "декабря": 12,
}

# Пометка в скобках после дисциплины -> (код вида занятия, название, если такого вида ещё нет).
TYPE_MARKS = {
    "лекция": ("lecture", None),
    "лекц.": ("lecture", None),
    "лек.": ("lecture", None),
    "практ.зан.": ("practice", None),
    "пр.зан.": ("practice", None),
    "практ.": ("practice", None),
    "лаб.": ("lab", None),
    "лаб.раб.": ("lab", None),
    "лаб.зан.": ("lab", None),
    "конс.": ("consultation", None),
    "консультация": ("consultation", None),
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
# Звание из подписи преподавателя -> (код, название, сокращение). Степени и «куратор» званием не считаются.
TITLES = (
    (r"ст\.?\s*преп|старш", ("senior_teacher", "Старший преподаватель", "ст. преп.")),
    (r"преп", ("teacher", "Преподаватель", "преп.")),
    (r"доц", ("docent", "Доцент", "доц.")),
    (r"проф", ("professor", "Профессор", "проф.")),
    (r"асс", ("assistant", "Ассистент", "асс.")),
)

_LETTER = "А-Яа-яЁё"
# Должности, звания и степени перед фамилией: «ст. преп.», «доцент, к.э.н.», «куратор:».
_ROLE = (
    r"(?:ст\.?\s*преп(?:одаватель)?\.?|старший\s+преподаватель|преп(?:одаватель)?\.?"
    r"|доцент|доц\.|профессор|проф\.|ассистент|асс\.|руководитель|зав\.?\s*кафедрой"
    r"|зам\.?\s*директора|директор|куратор:?|[кд]\.\s?[а-я]{1,4}\.\s?н\.)"
)
ROLE_RE = re.compile(rf"(?<![{_LETTER}]){_ROLE}(?![{_LETTER}])", re.IGNORECASE)
# «2 подгруппа», «1-я подгруппа», «подгруппа 2», «2 п/г»
_SUBGROUP = (
    r"(?<!\w)(?:(?P<sub1>\d)\s*(?:-?\s*я\s+)?(?:подгрупп[аеы]?|п/?г\.?)"
    r"|(?:подгрупп[аеы]?|п/?г\.?)\s*№?\s*(?P<sub2>\d))(?![а-яё])"
)
# «Пискаев Д. Е.», «Пискаев Д.Е», «Смирнова-Ким А.»
_TEACHER = (
    rf"(?<![{_LETTER}])(?P<last>[А-ЯЁ][а-яё]+(?:-[А-ЯЁ][а-яё]+)?)\s+(?P<first>[А-ЯЁ])\s*\.\s*"
    r"(?:(?P<patr>[А-ЯЁ])(?:\s*\.|(?![а-яё])))?"
)
TOKEN_RE = re.compile(rf"(?P<sub>(?i:{_SUBGROUP}))|(?P<teacher>{_TEACHER})")


class ScheduleFormatError(ValueError):
    pass


@dataclass
class TeacherRef:
    last_name: str
    first_initial: str
    patronymic_initial: str | None = None
    role: str | None = None

    @property
    def key(self) -> tuple[str, str, str | None]:
        return self.last_name, self.first_initial, self.patronymic_initial

    @property
    def short_name(self) -> str:
        patronymic = f"{self.patronymic_initial}." if self.patronymic_initial else ""
        return f"{self.last_name} {self.first_initial}.{patronymic}"


@dataclass
class CellLesson:
    """Занятие из клетки пары: текст предмета без преподавателей и пометки подгруппы."""

    text: str
    subgroup: int | None = None
    teachers: list[TeacherRef] = field(default_factory=list)


@dataclass
class Subject:
    discipline: str | None
    display_name: str | None
    type_code: str | None
    type_name: str | None


@dataclass
class Lesson:
    group: str
    day: date
    number: int
    discipline: str | None
    display_name: str | None
    type_code: str
    type_name: str | None
    subgroup: int | None = None
    teachers: list[TeacherRef] = field(default_factory=list)
    classroom: str | None = None


@dataclass
class Note:
    """Текст в клетке, который не является занятием: «День самостоятельной работы» и т. п."""

    group: str
    day: date
    text: str


@dataclass
class GroupInfo:
    speciality: str
    course: int | None


@dataclass
class Day:
    day: date
    weekday: str
    sheet: int
    slots: list[tuple[int, str, str]] = field(default_factory=list)


@dataclass
class Schedule:
    week_start: date | None = None
    department: str | None = None
    groups: dict[str, GroupInfo] = field(default_factory=dict)
    days: dict[date, Day] = field(default_factory=dict)
    lessons: list[Lesson] = field(default_factory=list)
    notes: list[Note] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)
    # Время пар по номеру — для дней, где колонка B пустая.
    times_by_number: dict[int, tuple[str, str]] = field(default_factory=dict, repr=False)


# ---------- Текст ----------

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


def title_of(role: str | None) -> tuple[str, str, str] | None:
    if not role:
        return None
    lowered = role.lower()
    for pattern, title in TITLES:
        if re.search(pattern, lowered):
            return title
    return None


def split_rooms(text: str) -> list[str]:
    """'105\\n204' -> ['105', '204']; обратный слеш в номере заменяется прямым."""
    return [clean(part).replace("\\", "/") for part in re.split(r"[\n,;]|\s{2,}", text) if clean(part)]


def parse_cell(top: str, bottom: str = "") -> list[CellLesson]:
    """Клетка пары (две строки листа) -> занятия.

    Преподаватели и пометки подгрупп делят текст на куски; каждый непустой кусок — новое занятие.
    Преподаватель относится к последнему занятию перед ним, пометка подгруппы — к последнему занятию
    без подгруппы, иначе к следующему. Так разбираются и «предмет / преподаватель», и подгруппы
    в одной или в двух строках: «Предмет 1 2 подгруппа / преп. А Предмет 2 1 подгруппа преп. Б».
    """
    text = f"{top}\n{bottom}" if bottom else top
    lessons: list[CellLesson] = []
    pending_subgroup: int | None = None
    pending_teachers: list[TeacherRef] = []
    role: str | None = None

    def take_piece(piece: str) -> None:
        nonlocal pending_subgroup, role
        # Звание прямо перед фамилией: «доцент, к.э.н. Иванов И.И.»
        tail = len(piece)
        for m in reversed(list(ROLE_RE.finditer(piece))):
            if piece[m.end():tail].strip(" ,.:;\n"):
                break
            tail = m.start()
        role = clean(piece[tail:]).strip(" ,") or None

        subject = clean(ROLE_RE.sub(" ", piece)).strip(" ,.;:-–")
        # «и» между преподавателями, «(дистанционно)» после них — не занятия.
        if len(re.findall(r"[A-Za-zА-Яа-яЁё]", subject)) < 3 or (lessons and re.fullmatch(r"\(.*\)", subject)):
            return
        lessons.append(CellLesson(subject, pending_subgroup, pending_teachers.copy()))
        pending_subgroup = None
        pending_teachers.clear()

    pos = 0
    for m in TOKEN_RE.finditer(text):
        take_piece(text[pos:m.start()])
        pos = m.end()
        if m.group("sub"):
            number = int(m.group("sub1") or m.group("sub2"))
            if lessons and lessons[-1].subgroup is None:
                lessons[-1].subgroup = number
            else:
                pending_subgroup = number
            continue
        teacher = TeacherRef(m.group("last"), m.group("first"), m.group("patr"), role)
        target = lessons[-1].teachers if lessons else pending_teachers
        if all(t.key != teacher.key for t in target):
            target.append(teacher)
    take_piece(text[pos:])
    return lessons


def parse_subject(text: str) -> Subject:
    """Дисциплина, вид занятия и подпись пары; вид None — не распознан."""
    lowered = text.lower()
    for prefix, code in NAMED_LESSONS.items():
        if lowered.startswith(prefix):
            return Subject(None, text, code, None)

    head, mark = split_tail_parens(text)
    normalized = (mark or "").lower().replace(" ", "").replace("ё", "е")
    type_code, type_name = TYPE_MARKS.get(normalized, (None, None))
    if type_code is None:
        head = text  # скобки — часть названия, а не вид занятия
    low = head.lower()
    if low.startswith("уп.") or "учебная практика" in low:
        type_code, type_name = "educational_practice", None
    elif low.startswith("пп.") or "производственная практика" in low:
        type_code, type_name = "industrial_practice", None
    return Subject(head, None, type_code, type_name)


# ---------- Даты и время ----------

def week_from_name(name: str) -> date | None:
    """Понедельник недели по первой дате ДД.ММ.ГГГГ в имени файла."""
    m = re.search(r"(\d{2})\.(\d{2})\.(\d{4})", name)
    if not m:
        return None
    found = date(int(m.group(3)), int(m.group(2)), int(m.group(1)))
    return found - timedelta(days=found.weekday())


def header_date(value: object, today: date) -> date | None:
    """Дата из шапки дня: ячейка-дата или «8 декабря [2026]» (без года — ближайший к today)."""
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    m = re.match(r"\s*(\d{1,2})\s+([а-яё]+)(?:\s+(\d{4}))?", str(value or "").lower())
    if not m or m.group(2) not in MONTHS:
        return None
    years = [int(m.group(3))] if m.group(3) else [today.year - 1, today.year, today.year + 1]
    candidates = []
    for year in years:
        try:
            candidates.append(date(year, MONTHS[m.group(2)], int(m.group(1))))
        except ValueError:
            pass
    return min(candidates, key=lambda d: abs(d - today), default=None)


def _times_in(value: object) -> list[str]:
    if isinstance(value, datetime):
        value = value.time()
    if isinstance(value, time):
        return [f"{value.hour:02d}:{value.minute:02d}:00"]
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        if not 0 <= value < 1:
            return []
        minutes = round(value * 24 * 60)  # доля суток
        return [f"{minutes // 60:02d}:{minutes % 60:02d}:00"]
    return [
        f"{int(h):02d}:{m}:00"
        for h, m in re.findall(r"(?<!\d)(\d{1,2})[:.](\d{2})(?!\d)", str(value or ""))
        if int(h) < 24
    ]


def pair_times(top: object, bottom: object) -> tuple[str, str] | None:
    found = _times_in(top) + _times_in(bottom)
    if not found:
        return None
    return found[0], found[1] if len(found) > 1 else found[0]


# ---------- Лист ----------

class Grid:
    """Ячейки листа с учётом объединений."""

    def __init__(self, sheet):
        self.sheet = sheet
        self.max_row = sheet.max_row
        self._origin: dict[tuple[int, int], tuple[int, int]] = {}
        for rng in sheet.merged_cells.ranges:
            for row in range(rng.min_row, rng.max_row + 1):
                for col in range(rng.min_col, rng.max_col + 1):
                    self._origin[(row, col)] = (rng.min_row, rng.min_col)

    def origin(self, row: int, col: int) -> tuple[int, int]:
        return self._origin.get((row, col), (row, col))

    def is_origin(self, row: int, col: int) -> bool:
        return self.origin(row, col) == (row, col)

    def value(self, row: int, col: int) -> object:
        return self.sheet.cell(*self.origin(row, col)).value

    def text(self, row: int, col: int) -> str:
        return _text(self.value(row, col))

    def pair(self, row: int, col: int) -> tuple[object, object]:
        """Значения двух строк пары; если ячейка объединена на обе строки — нижнее None."""
        bottom = None if self.origin(row + 1, col) == self.origin(row, col) else self.value(row + 1, col)
        return self.value(row, col), bottom

    def pair_texts(self, row: int, col: int) -> tuple[str, str]:
        top, bottom = self.pair(row, col)
        return _text(top), _text(bottom)


def _text(value: object) -> str:
    return "" if value is None else str(value).strip()


def _group_header(grid: Grid, row: int) -> list[tuple[str, str]] | None:
    """[(код группы, специальность)] из строки «КОД (Специальность)» в C и E."""
    cells = [clean(grid.text(row, col)) for col in (C, E) if grid.is_origin(row, col) and grid.text(row, col)]
    parsed = [split_tail_parens(text) for text in cells]
    # Код группы — одно слово с цифрой: «ИС-21», «C7124Б».
    if not parsed or not all(spec and re.fullmatch(r"\S*\d\S*", code) for code, spec in parsed):
        return None
    return [(code, spec or "") for code, spec in parsed]


def _start_day(out: Schedule, grid: Grid, row: int, weekday: str, sheet_no: int, today: date) -> Day:
    index = WEEKDAYS.index(weekday)
    header = header_date(grid.value(row, E), today)
    if out.week_start is None:
        if header is None:
            raise ScheduleFormatError("Не удалось определить неделю: укажите --week или дату в имени файла (ДД.ММ.ГГГГ).")
        out.week_start = header - timedelta(days=index)
    day = out.week_start + timedelta(days=index)
    if header and (header.day, header.month) != (day.day, day.month):
        out.warnings.append(f"дата в шапке «{grid.text(row, E)}» не совпадает с {day:%d.%m.%Y} — беру неделю с {out.week_start:%d.%m.%Y}")
    return out.days.setdefault(day, Day(day, weekday, sheet_no))


def _parse_pair(grid: Grid, row: int, group: str, subj_col: int, room_col: int, day: date, number: int, out: Schedule) -> None:
    top, bottom = grid.pair_texts(row, subj_col)
    if not top and not bottom:
        return
    where = f"{group}, {day:%d.%m}, {number} пара"
    raw = clean(f"{top} {bottom}")
    rooms: list[str] = []
    if grid.origin(row, room_col) != grid.origin(row, subj_col):  # аудитория не внутри того же блока
        rooms = [room for text in grid.pair_texts(row, room_col) for room in split_rooms(text)]

    found = parse_cell(top, bottom)
    if not found:
        out.warnings.append(f"{where}: не разобрано «{raw}»")
        return
    subjects = [parse_subject(item.text) for item in found]
    if not rooms and not any(item.teachers for item in found) and all(s.type_code is None for s in subjects):
        note = Note(group, day, raw)
        if note not in out.notes:
            out.notes.append(note)
        return

    if len(rooms) > 1 and len(rooms) != len(found):
        out.warnings.append(f"{where}: аудиторий {len(rooms)}, занятий {len(found)} — проверьте «{', '.join(rooms)}»")
    for i, (item, subject) in enumerate(zip(found, subjects)):
        if subject.type_code is None:
            out.warnings.append(f"{where}: вид занятия не распознан, ставлю лекцию: {item.text}")
        out.lessons.append(Lesson(
            group=group,
            day=day,
            number=number,
            discipline=subject.discipline,
            display_name=subject.display_name,
            type_code=subject.type_code or "lecture",
            type_name=subject.type_name,
            subgroup=item.subgroup,
            teachers=item.teachers,
            classroom=rooms[0] if len(rooms) == 1 else (rooms[i] if i < len(rooms) else None),
        ))


def _parse_sheet(grid: Grid, sheet_no: int, today: date, out: Schedule) -> None:
    columns: list[tuple[str, int, int]] = []  # (группа, колонка предмета, колонка аудитории)
    course: int | None = None
    day: Day | None = None
    number = 0
    row = 1
    while row <= grid.max_row:
        a, c = grid.text(row, A), grid.text(row, C)
        if course is None and (m := re.search(r"(\d+)\s+курса", a)):
            course = int(m.group(1))
        if not out.department and (m := re.search(r"отделения\s+(\S+)", a)):
            out.department = m.group(1)

        if day is None and not columns and (header := _group_header(grid, row)):
            for code, speciality in header:
                out.groups[code] = GroupInfo(speciality, course)
            codes = [code for code, _ in header]
            columns = [(codes[0], C, D), (codes[1], E, F)] if len(codes) == 2 else [(codes[0], C, F)]
            row += 1
            continue

        if c.lower() in WEEKDAYS:
            day = _start_day(out, grid, row, c.lower(), sheet_no, today)
            number = 0
            row += 1
            continue

        times = pair_times(*grid.pair(row, B))
        m = re.match(r"\s*(\d+)", a)
        if day is None or not columns or not (m or times):
            row += 1
            continue

        number = int(m.group(1)) if m else number + 1
        if times:
            out.times_by_number.setdefault(number, times)
        times = times or out.times_by_number.get(number)
        # Время пар дня берём с первого листа, где этот день встретился.
        if day.sheet == sheet_no and all(n != number for n, _, _ in day.slots):
            if times:
                day.slots.append((number, *times))
            else:
                out.warnings.append(f"{day.day:%d.%m}: нет времени {number} пары")
        for group, subj_col, room_col in columns:
            _parse_pair(grid, row, group, subj_col, room_col, day.day, number, out)
        row += 2


def parse(path: str | Path, week_start: date | None = None, today: date | None = None) -> Schedule:
    """Неделя: week_start, иначе дата в имени файла, иначе даты в шапках дней."""
    path = Path(path)
    week_start = week_start or week_from_name(path.name)
    out = Schedule(week_start=week_start - timedelta(days=week_start.weekday()) if week_start else None)
    book = openpyxl.load_workbook(path, data_only=True)
    for sheet_no, sheet in enumerate(book.worksheets):
        _parse_sheet(Grid(sheet), sheet_no, today or date.today(), out)
    if not out.groups or not out.days:
        raise ScheduleFormatError("Не нашёл группы или дни недели — формат файла не похож на выгрузку расписания.")
    return out
