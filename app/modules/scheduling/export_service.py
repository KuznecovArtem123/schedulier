"""Build weekly XLSX files from the configured group-to-sheet mapping."""
from __future__ import annotations

from copy import copy
from datetime import date, timedelta
from io import BytesIO
from math import ceil
from pathlib import Path

import openpyxl
from openpyxl.cell.cell import MergedCell
from openpyxl.utils import get_column_letter
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import Conflict, NotFound
from app.modules.catalog.models import Classroom, Discipline, Group, LessonType, Specialization, TimeSlot
from app.modules.scheduling.models import Lesson, TeacherLesson
from app.modules.scheduling.schemas import WeeklyScheduleExportRequest
from app.modules.teachers.models import Teacher, TeacherRole

TEMPLATE_PATH = Path(__file__).with_name("templates") / "weekly_schedule.xlsx"
TWO_GROUP_TEMPLATE = "C7126, C2126"
ONE_GROUP_TEMPLATE = "C5226"
STYLE_SAMPLE_SHEET = "_schedule_styles"
STYLE_SAMPLE_ROWS = {
    (1, False): (1, 2),
    (1, True): (3, 4),
    (2, False): (6, 7),
    (2, True, 0): (8, 9),
    (2, True, 1): (11, 12),
}
DAY_HEADER_ROWS = [8, 23, 38, 53, 68, 83]
WEEKDAY_NAMES = ("Понедельник", "Вторник", "Среда", "Четверг", "Пятница", "Суббота")
MONTH_NAMES = (
    "января", "февраля", "марта", "апреля", "мая", "июня",
    "июля", "августа", "сентября", "октября", "ноября", "декабря",
)


async def generate_weekly_schedule(
    session: AsyncSession,
    request: WeeklyScheduleExportRequest,
) -> tuple[BytesIO, str]:
    requested_codes = {code for sheet in request.sheets for code in sheet.groups}
    group_rows = (
        await session.execute(
            select(Group.id, Group.code, Group.course, Specialization.name)
            .join(Specialization, Specialization.id == Group.specialization_id)
            .where(Group.code.in_(requested_codes))
        )
    ).all()
    groups = {code: {"id": group_id, "code": code, "course": course, "speciality": speciality}
              for group_id, code, course, speciality in group_rows}
    missing = requested_codes - groups.keys()
    if missing:
        raise NotFound("student_group", "group_not_found")

    sheet_names = []
    for selection in request.sheets:
        name = selection.sheet_name or ", ".join(selection.groups)
        if len(name) > 31:
            raise Conflict("invalid_sheet_name", "sheet name exceeds Excel's 31 character limit")
        sheet_names.append(name)
    if len({name.casefold() for name in sheet_names}) != len(sheet_names):
        raise Conflict("duplicate_sheet_name", "generated sheet names must be unique")

    week_end = request.week_start + timedelta(days=5)
    group_ids = [groups[code]["id"] for code in requested_codes]
    rows = (
        await session.execute(
            select(
                Lesson.id,
                Lesson.date,
                Lesson.group_id,
                Group.code,
                Lesson.subgroup,
                Lesson.display_name,
                LessonType.code.label("lesson_type_code"),
                Discipline.name.label("discipline_name"),
                LessonType.name.label("lesson_type_name"),
                TimeSlot.lesson_number,
                TimeSlot.start_time,
                TimeSlot.end_time,
                Teacher.first_name,
                Teacher.last_name,
                Teacher.patronymic,
                TeacherRole.abbreviation.label("teacher_role"),
                Classroom.name.label("classroom_name"),
            )
            .join(Group, Group.id == Lesson.group_id)
            .join(TimeSlot, TimeSlot.id == Lesson.timeslot_id)
            .join(LessonType, LessonType.id == Lesson.lesson_type_id)
            .outerjoin(Discipline, Discipline.id == Lesson.discipline_id)
            .outerjoin(Classroom, Classroom.id == Lesson.classroom_id)
            .outerjoin(TeacherLesson, TeacherLesson.lesson_id == Lesson.id)
            .outerjoin(Teacher, Teacher.id == TeacherLesson.teacher_id)
            .outerjoin(
                TeacherRole,
                TeacherRole.id == func.coalesce(TeacherLesson.teacher_role_id, Teacher.default_teacher_role_id),
            )
            .where(
                Lesson.group_id.in_(group_ids),
                Lesson.date >= request.week_start,
                Lesson.date <= week_end,
            )
            .order_by(Lesson.date, TimeSlot.lesson_number, Lesson.id, TeacherLesson.id)
        )
    ).all()

    unsupported_slots = sorted({row.lesson_number for row in rows if row.lesson_number > 7})
    if unsupported_slots:
        raise Conflict("too_many_lessons", "the XLSX layout supports up to seven lessons per day")

    lessons = _collect_lessons(rows)
    workbook = openpyxl.load_workbook(TEMPLATE_PATH)
    original_sheets = list(workbook.worksheets)
    style_samples = workbook[STYLE_SAMPLE_SHEET]
    source_two = workbook[TWO_GROUP_TEMPLATE]
    source_one = workbook[ONE_GROUP_TEMPLATE]
    source_two.title = "_template_two_groups"
    source_one.title = "_template_one_group"

    for selection, sheet_name in zip(request.sheets, sheet_names, strict=True):
        source = source_one if len(selection.groups) == 1 else source_two
        worksheet = workbook.copy_worksheet(source)
        worksheet.title = sheet_name
        _populate_sheet(
            worksheet,
            selection.groups,
            groups,
            lessons,
            request.week_start,
            style_samples,
            request.deputy_director_name,
            request.director_name,
            request.dispatcher_name,
        )

    for template_sheet in original_sheets:
        workbook.remove(template_sheet)

    output = BytesIO()
    workbook.save(output)
    output.seek(0)
    return output, f"schedule_{request.week_start.isoformat()}.xlsx"


def _collect_lessons(rows) -> dict[tuple[date, int], list[dict]]:
    result: dict[tuple[date, int], dict[int, dict]] = {}
    for row in rows:
        key = (row.date, row.group_id)
        lesson = result.setdefault(key, {}).setdefault(
            row.id,
            {
                "code": row.code,
                "number": row.lesson_number,
                "start": row.start_time.strftime("%H:%M"),
                "end": row.end_time.strftime("%H:%M"),
                "discipline": row.discipline_name,
                "display_name": row.display_name,
                "lesson_type": row.lesson_type_name,
                "lesson_type_code": row.lesson_type_code,
                "subgroup": row.subgroup,
                "classroom": row.classroom_name,
                "teachers": [],
            },
        )
        if row.first_name or row.last_name:
            teacher_name = " ".join(
                part for part in (
                    row.last_name,
                    f"{row.first_name[:1]}." if row.first_name else "",
                    f"{row.patronymic[:1]}." if row.patronymic else "",
                ) if part
            )
            role = row.teacher_role or (
                "куратор" if row.lesson_type_code == "curator_hour" else None
            )
            if role:
                teacher_name = f"{role.strip()} {teacher_name}".strip()
            teacher = {"name": teacher_name, "has_role": bool(role)}
            if teacher not in lesson["teachers"]:
                lesson["teachers"].append(teacher)
    return {key: list(items.values()) for key, items in result.items()}


def _populate_sheet(
    worksheet,
    group_codes,
    groups,
    lessons,
    week_start,
    style_samples,
    deputy_director_name,
    director_name,
    dispatcher_name,
) -> None:
    _extend_template_to_full_week(worksheet)
    header_rows = DAY_HEADER_ROWS
    group_count = len(group_codes)
    _normalize_pair_layout(worksheet, header_rows, style_samples, group_count)
    _set_signatory_names(worksheet, deputy_director_name, director_name, dispatcher_name)

    for row in worksheet.iter_rows(min_row=7, max_row=worksheet.max_row, min_col=3, max_col=6):
        for cell in row:
            if not isinstance(cell, MergedCell):
                cell.value = None

    courses = sorted({groups[code]["course"] for code in group_codes})
    course_text = " и ".join(map(str, courses))
    _set_value(worksheet, "A6", f"для студентов {course_text} курса отделения СПО")
    for column, group_code in zip((3, 5), group_codes, strict=False):
        group = groups[group_code]
        _set_value(worksheet, worksheet.cell(7, column).coordinate,
                   f"{group_code} ({group['speciality']})")

    for day_offset, header_row in enumerate(header_rows):
        current_date = week_start + timedelta(days=day_offset)
        _set_value(worksheet, worksheet.cell(header_row, 3).coordinate, WEEKDAY_NAMES[day_offset])
        _set_value(
            worksheet,
            worksheet.cell(header_row, 5).coordinate,
            f"{current_date.day} {MONTH_NAMES[current_date.month - 1]}",
        )
        max_slots = 7
        for slot_number in range(1, max_slots + 1):
            lesson_row = header_row + 1 + (slot_number - 1) * 2
            teacher_row = lesson_row + 1
            if lesson_row > worksheet.max_row or teacher_row > worksheet.max_row:
                continue
            day_lessons = []
            for group_code in group_codes:
                group = groups[group_code]
                day_lessons.append(lessons.get((current_date, group["id"]), []))
            slot_lessons = [
                [item for item in group_lessons if item["number"] == slot_number]
                for group_lessons in day_lessons
            ]
            slot_sample = next((items[0] for items in slot_lessons if items), None)
            if slot_sample:
                _set_value(worksheet, f"B{lesson_row}", slot_sample["start"])
                _set_value(worksheet, f"B{teacher_row}", slot_sample["end"])
            _set_value(worksheet, f"A{lesson_row}", slot_number)
            for group_index, items in enumerate(slot_lessons):
                subject_column = 3 if group_index == 0 else 5
                classroom_column = 4 if len(group_codes) == 2 and group_index == 0 else 6
                if len(group_codes) == 1:
                    subject_column, classroom_column = 3, 6
                if not items:
                    continue
                # Preserve the order returned by the database query.
                subgroup_items = items
                if (
                    len(subgroup_items) == 2
                    and all(item["subgroup"] is not None for item in subgroup_items)
                    and subgroup_items[0]["subgroup"] != subgroup_items[1]["subgroup"]
                ):
                    split_classroom = True
                    _split_classroom_cells(worksheet, lesson_row, teacher_row, classroom_column)
                    _apply_subgroup_style(
                        worksheet,
                        lesson_row,
                        teacher_row,
                        style_samples,
                        group_count,
                        group_index,
                        split_classroom,
                    )
                    normal_top, _ = STYLE_SAMPLE_ROWS[(group_count, False)]
                    subject_font = style_samples.cell(normal_top, subject_column).font
                    for row_number, item in zip((lesson_row, teacher_row), subgroup_items, strict=True):
                        teacher_text = ", ".join(
                            _teacher_label(teacher["name"], teacher["has_role"])
                            for teacher in item["teachers"]
                        )
                        cell = worksheet.cell(row_number, subject_column)
                        text = _lesson_subject(item)
                        cell.value = f"{text}\n{teacher_text}" if teacher_text else text
                        # Keep subgroup cells as plain text: some mobile viewers
                        # fail to display Excel's inline rich-text runs.
                        cell.font = copy(subject_font)
                        if item["classroom"]:
                            _set_value(worksheet, worksheet.cell(row_number, classroom_column).coordinate,
                                       item["classroom"])
                    continue
                subjects = [_lesson_subject(item) for item in items]
                teachers = list({
                    (teacher["name"], teacher["has_role"])
                    for item in items for teacher in item["teachers"]
                })
                rooms = list(dict.fromkeys(item["classroom"] for item in items if item["classroom"]))
                _set_value(worksheet, worksheet.cell(lesson_row, subject_column).coordinate,
                           "\n".join(subjects))
                _set_value(worksheet, worksheet.cell(teacher_row, subject_column).coordinate,
                           "\n".join(_teacher_label(name, has_role) for name, has_role in teachers))
                _set_value(worksheet, worksheet.cell(lesson_row, classroom_column).coordinate,
                           "\n".join(rooms))

    _fit_content_row_heights(worksheet, header_rows, style_samples, group_count)


def _set_signatory_names(worksheet, deputy_director_name, director_name, dispatcher_name) -> None:
    _set_value(worksheet, "A3", f"_____________{deputy_director_name or ''}")
    _set_value(worksheet, "F3", f"_____________{director_name or ''}")
    footer_row = next(
        row for row in range(1, worksheet.max_row + 1)
        if isinstance(worksheet.cell(row, 1).value, str)
        and worksheet.cell(row, 1).value.startswith("В расписании возможны изменения")
    )
    _set_value(
        worksheet,
        f"A{footer_row}",
        f"В расписании возможны изменения. Диспетчер:  {dispatcher_name or ''}",
    )


def _lesson_subject(item: dict) -> str:
    subject = item["discipline"] or item["display_name"] or item["lesson_type"]
    lesson_type = item["lesson_type"]
    if item["subgroup"] is not None:
        subject = f"{subject} {item['subgroup']} подгруппа"
    if lesson_type and lesson_type.casefold() not in subject.casefold():
        subject = f"{subject} ({lesson_type})"
    return subject


def _teacher_label(name: str, has_role: bool = False) -> str:
    return name if has_role else f"преп. {name}"


def _normalize_pair_layout(worksheet, header_rows: list[int], style_samples, group_count: int) -> None:
    baseline_first, baseline_second = STYLE_SAMPLE_ROWS[(group_count, False)]
    for header_row in header_rows:
        for slot_number in range(1, 8):
            first_row = header_row + 1 + (slot_number - 1) * 2
            second_row = first_row + 1
            for column in range(1, worksheet.max_column + 1):
                worksheet.cell(first_row, column)._style = copy(
                    style_samples.cell(baseline_first, column)._style
                )
                worksheet.cell(second_row, column)._style = copy(
                    style_samples.cell(baseline_second, column)._style
                )
            worksheet.row_dimensions[first_row].height = style_samples.row_dimensions[baseline_first].height
            worksheet.row_dimensions[second_row].height = style_samples.row_dimensions[baseline_second].height


def _apply_subgroup_style(
    worksheet,
    first_row: int,
    second_row: int,
    style_samples,
    group_count: int,
    group_index: int,
    split_classroom: bool,
) -> None:
    sample_key = (1, True) if group_count == 1 else (2, True, group_index)
    sample_first, sample_second = STYLE_SAMPLE_ROWS[sample_key]
    classroom_column = 6 if group_count == 1 else (4 if group_index == 0 else 6)
    if group_count == 1:
        columns = list(range(3, 6))
    else:
        subject_column = 3 if group_index == 0 else 5
        columns = [subject_column]
    if split_classroom:
        columns.append(classroom_column)
    for row, sample_row in ((first_row, sample_first), (second_row, sample_second)):
        for column in columns:
            worksheet.cell(row, column)._style = copy(style_samples.cell(sample_row, column)._style)
    if split_classroom:
        first_classroom = worksheet.cell(first_row, classroom_column)
        second_classroom = worksheet.cell(second_row, classroom_column)
        second_classroom.font = copy(first_classroom.font)
        second_classroom.alignment = copy(first_classroom.alignment)


def _fit_content_row_heights(worksheet, header_rows: list[int], style_samples, group_count: int) -> None:
    """Grow timetable rows when wrapped or multi-line content needs more room."""
    base_first, base_second = STYLE_SAMPLE_ROWS[(group_count, False)]
    merged_by_anchor = {
        (merged.min_row, merged.min_col): merged
        for merged in worksheet.merged_cells.ranges
    }

    for header_row in header_rows:
        for slot_number in range(1, 8):
            first_row = header_row + 1 + (slot_number - 1) * 2
            for row, base_row in ((first_row, base_first), (first_row + 1, base_second)):
                required_height = style_samples.row_dimensions[base_row].height or 15
                for column in range(1, worksheet.max_column + 1):
                    cell = worksheet.cell(row, column)
                    if isinstance(cell, MergedCell) or cell.value is None:
                        continue
                    value = str(cell.value)
                    merged = merged_by_anchor.get((row, column))
                    end_column = merged.max_col if merged else column
                    width_points = sum(
                        _column_width_points(worksheet, col)
                        for col in range(column, end_column + 1)
                    )
                    font_size = cell.font.sz or 11
                    manual_lines = value.split("\n")
                    if cell.alignment.wrap_text:
                        line_count = sum(
                            _wrapped_line_count(line, width_points, font_size)
                            for line in manual_lines
                        )
                    else:
                        line_count = len(manual_lines)
                    needed = line_count * font_size * 1.15 + 2
                    required_height = max(required_height, needed)
                worksheet.row_dimensions[row].height = round(required_height, 1)


def _column_width_points(worksheet, column: int) -> float:
    width = worksheet.column_dimensions[get_column_letter(column)].width or 8.43
    return max(1.0, (width * 7 + 5) * 0.75)


def _wrapped_line_count(text: str, max_width: float, font_size: float) -> int:
    if not text:
        return 1
    max_width = max(1.0, max_width)
    lines = 1
    current_width = 0.0
    space_width = font_size * 0.28
    for word in text.split():
        word_width = sum(_character_width(char, font_size) for char in word)
        if current_width and current_width + space_width + word_width <= max_width:
            current_width += space_width + word_width
        else:
            if current_width:
                lines += 1
            if word_width > max_width:
                word_lines = ceil(word_width / max_width)
                lines += word_lines - 1
                current_width = word_width - (word_lines - 1) * max_width
            else:
                current_width = word_width
    return lines


def _character_width(char: str, font_size: float) -> float:
    if char.isspace():
        factor = 0.28
    elif char in "ilI.,:;!'|`":
        factor = 0.28
    elif char in "mwMWЖШЩФЮЫ":
        factor = 0.78
    elif char.isupper():
        factor = 0.63
    else:
        factor = 0.53
    return font_size * factor


def _split_classroom_cells(worksheet, first_row: int, second_row: int, column: int) -> None:
    for merged in list(worksheet.merged_cells.ranges):
        if merged.min_row == first_row and merged.max_row == second_row and merged.min_col == column:
            worksheet.unmerge_cells(str(merged))
            return


def _set_value(worksheet, coordinate: str, value) -> None:
    cell = worksheet[coordinate]
    if isinstance(cell, MergedCell):
        cell = next(
            worksheet.cell(merged.min_row, merged.min_col)
            for merged in worksheet.merged_cells.ranges
            if cell.coordinate in merged
        )
    cell.value = value


def _extend_template_to_full_week(worksheet) -> None:
    """Add Saturday slots six and seven before the footer."""
    footer_row = next(
        (row for row in range(1, worksheet.max_row + 1)
         if isinstance(worksheet.cell(row, 1).value, str)
         and worksheet.cell(row, 1).value.startswith("В расписании возможны изменения")),
        worksheet.max_row + 1,
    )
    added_rows = 4
    original_merges = list(worksheet.merged_cells.ranges)
    footer_merges = [merged for merged in original_merges if merged.min_row >= footer_row]
    for merged in footer_merges:
        worksheet.unmerge_cells(str(merged))
    worksheet.insert_rows(footer_row, amount=added_rows)
    for merged in footer_merges:
        worksheet.merge_cells(
            start_row=merged.min_row + added_rows,
            start_column=merged.min_col,
            end_row=merged.max_row + added_rows,
            end_column=merged.max_col,
        )
    _copy_block(worksheet, original_merges, source_start=19, source_end=22, target_start=footer_row)


def _copy_block(worksheet, original_merges, *, source_start: int, source_end: int, target_start: int) -> None:
    offset = target_start - source_start
    for merged in original_merges:
        if source_start <= merged.min_row and merged.max_row <= source_end:
            worksheet.merge_cells(
                start_row=merged.min_row + offset,
                start_column=merged.min_col,
                end_row=merged.max_row + offset,
                end_column=merged.max_col,
            )
    for source_row in range(source_start, source_end + 1):
        target_row = source_row + offset
        if source_row in worksheet.row_dimensions:
            worksheet.row_dimensions[target_row].height = worksheet.row_dimensions[source_row].height
        for column in range(1, 7):
            source = worksheet.cell(source_row, column)
            target = worksheet.cell(target_row, column)
            if not isinstance(source, MergedCell) and not isinstance(target, MergedCell):
                if source.has_style:
                    target._style = copy(source._style)
                target.alignment = copy(source.alignment)
                target.value = None
