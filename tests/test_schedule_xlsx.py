from datetime import date, time

import pytest

openpyxl = pytest.importorskip("openpyxl")

from scripts.schedule_xlsx import (  # noqa: E402
    header_date,
    parse,
    parse_cell,
    parse_subject,
    split_rooms,
    title_of,
    week_from_name,
)


def brief(lessons):
    return [(x.text, x.subgroup, [t.short_name for t in x.teachers]) for x in lessons]


def test_subject_and_teacher_in_two_rows():
    lessons = parse_cell("Математика (Лекция)", "доцент, к.э.н. Иванов И. И.")

    assert brief(lessons) == [("Математика (Лекция)", None, ["Иванов И.И."])]
    assert lessons[0].teachers[0].role == "доцент, к.э.н."


def test_several_teachers_keep_their_titles():
    lessons = parse_cell("Иностранный язык (Практ.зан.)", "ст.преп. Волков С. В., преп. Будаева В.Е.")

    assert brief(lessons) == [("Иностранный язык (Практ.зан.)", None, ["Волков С.В.", "Будаева В.Е."])]
    assert [title_of(t.role)[0] for t in lessons[0].teachers] == ["senior_teacher", "teacher"]


def test_subgroups_one_per_row():
    lessons = parse_cell(
        "МДК.01.01. Разработка программных модулей (Практ.зан.) \n2 подгруппа\nпреп. Пискаев Д. Е.",
        "МДК.02.02 Инструментальные средства разработки (Практ.зан.) 1 подгруппа\nпреп. Рагалевич М. В.",
    )

    assert brief(lessons) == [
        ("МДК.01.01. Разработка программных модулей (Практ.зан.)", 2, ["Пискаев Д.Е."]),
        ("МДК.02.02 Инструментальные средства разработки (Практ.зан.)", 1, ["Рагалевич М.В."]),
    ]


def test_subgroups_with_second_subject_between_teachers():
    lessons = parse_cell(
        "Основы алгоритмизации и программирования (Практ.зан.) 2 подгруппа",
        "преп. Шиянов В.А. Основы проектирования баз данных (Практ.зан.) 1 подгруппа преп.Пискаев Д.Е.",
    )

    assert brief(lessons) == [
        ("Основы алгоритмизации и программирования (Практ.зан.)", 2, ["Шиянов В.А."]),
        ("Основы проектирования баз данных (Практ.зан.)", 1, ["Пискаев Д.Е."]),
    ]


def test_single_subgroup_and_marker_on_its_own_line():
    assert brief(parse_cell("Операционные системы и среды (Практ.зан.) 1 подгруппа", "преп Ланцов И. А.")) == [
        ("Операционные системы и среды (Практ.зан.)", 1, ["Ланцов И.А."]),
    ]
    assert brief(parse_cell("Физика (Лекция)", "2 подгруппа")) == [("Физика (Лекция)", 2, [])]


def test_marker_before_subject_and_duplicate_teacher():
    lessons = parse_cell("1 подгруппа Химия (Лаб.) Васильев Б.А. Васильев Б. А.", "2 подгруппа Биология (Лаб.)")

    assert brief(lessons) == [("Химия (Лаб.)", 1, ["Васильев Б.А."]), ("Биология (Лаб.)", 2, [])]


def test_teacher_without_subject_is_not_a_lesson():
    assert parse_cell("преп. Иванов И.И.") == []


def test_parse_subject():
    assert parse_subject("Иностранный язык (второй) (Практ.зан.)").discipline == "Иностранный язык (второй)"
    assert parse_subject("Иностранный язык (второй) (Практ.зан.)").type_code == "practice"
    assert parse_subject("Кураторский час").display_name == "Кураторский час"
    assert parse_subject("УП.01 Учебная практика").type_code == "educational_practice"
    assert parse_subject("День самостоятельной работы").type_code is None


def test_helpers():
    assert title_of("куратор") is None
    assert title_of("доцент, к.э.н.")[0] == "docent"
    assert split_rooms("105\n204") == ["105", "204"]
    assert split_rooms("3\\12") == ["3/12"]
    assert week_from_name("Расписание СПО 09.12.2026 - 12.12.2026.xlsx") == date(2026, 12, 7)
    assert header_date("2 января", today=date(2026, 12, 30)) == date(2027, 1, 2)
    assert header_date("8 декабря 2025", today=date(2026, 12, 30)) == date(2025, 12, 8)


@pytest.fixture
def workbook_path(tmp_path):
    book = openpyxl.Workbook()
    ws = book.active
    ws.title = "C7124Б, C7125Б"
    ws["A5"] = "Расписание занятий для студентов 2 курса отделения СПО"
    ws["C7"] = "C7124Б (Информационные системы и программирование)"
    ws["E7"] = "C7125Б (Экономика и бухгалтерский учет (по отраслям))"

    ws["C8"], ws["E8"] = "Понедельник", "7 декабря"
    ws["A9"] = "1 пара"
    ws.merge_cells("A9:A10")
    ws["B9"], ws["B10"] = time(9, 0), time(10, 30)
    ws["C9"], ws["C10"] = "Математика (Лекция)", "доцент, к.э.н. Иванов И. И."
    ws["D9"] = "204"
    ws.merge_cells("D9:D10")
    ws["E9"] = "Основы алгоритмизации (Практ.зан.) 2 подгруппа"
    ws["E10"] = "преп. Шиянов В.А. Основы проектирования баз данных (Практ.зан.) 1 подгруппа преп.Пискаев Д.Е."
    ws["F9"] = "105\n204"
    ws.merge_cells("F9:F10")
    ws["A11"], ws["B11"], ws["B12"] = "2 пара", "10:40", "12:10"
    ws["C11"] = "День самостоятельной работы"
    ws.merge_cells("C11:F12")

    # Во вторник время пар не заполнено, а практика занимает обе пары первой группы.
    ws["C13"], ws["E13"] = "Вторник", "8 декабря"
    ws["A14"], ws["A16"] = "1", "2"
    ws["C14"] = "УП.01 Учебная практика"
    ws.merge_cells("C14:D17")

    path = tmp_path / "schedule.xlsx"
    book.save(path)
    return path


def test_parse_workbook(workbook_path):
    data = parse(workbook_path, today=date(2026, 12, 9))

    assert data.week_start == date(2026, 12, 7)
    assert data.department == "СПО"
    assert {code: (g.speciality, g.course) for code, g in data.groups.items()} == {
        "C7124Б": ("Информационные системы и программирование", 2),
        "C7125Б": ("Экономика и бухгалтерский учет (по отраслям)", 2),
    }
    assert data.days[date(2026, 12, 8)].slots == [(1, "09:00:00", "10:30:00"), (2, "10:40:00", "12:10:00")]

    lessons = [
        (x.group, x.day.day, x.number, x.discipline, x.type_code, x.subgroup, x.classroom, [t.short_name for t in x.teachers])
        for x in data.lessons
    ]
    assert lessons == [
        ("C7124Б", 7, 1, "Математика", "lecture", None, "204", ["Иванов И.И."]),
        ("C7125Б", 7, 1, "Основы алгоритмизации", "practice", 2, "105", ["Шиянов В.А."]),
        ("C7125Б", 7, 1, "Основы проектирования баз данных", "practice", 1, "204", ["Пискаев Д.Е."]),
        ("C7124Б", 8, 1, "УП.01 Учебная практика", "educational_practice", None, None, []),
        ("C7124Б", 8, 2, "УП.01 Учебная практика", "educational_practice", None, None, []),
    ]
    assert [(n.group, n.text) for n in data.notes] == [
        ("C7124Б", "День самостоятельной работы"),
        ("C7125Б", "День самостоятельной работы"),
    ]
    assert data.warnings == []
