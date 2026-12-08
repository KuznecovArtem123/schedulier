import type {
  AcademicPeriod,
  ApiLesson,
  ApiLessonType,
  BellSchedule,
  Classroom,
  ControlForm,
  Department,
  Discipline,
  Group,
  Specialization,
  StudyForm,
  Teacher,
  TeacherDiscipline,
  TeacherLesson,
  TeacherRole,
  TimeSlot,
  Workload,
} from '../types';
import { addDays, startOfWeek, toIsoDate } from '@/shared/lib/date';

// Демо-данные: используются, только когда API не отвечает.

const departments: Department[] = [
  { id: 1, abbreviation: 'ИТ', name: 'Отделение информационных технологий' },
  { id: 2, abbreviation: 'ЭК', name: 'Экономическое отделение' },
];

const studyForms: StudyForm[] = [
  { id: 1, code: 'ОФО', name: 'Очная' },
  { id: 2, code: 'ЗФО', name: 'Заочная' },
];

const specializations: Specialization[] = [
  { id: 1, name: 'Информационные системы и программирование', code: '09.02.07', department_id: 1, is_active: true, duration_years: 4, study_weeks_count: 40 },
  { id: 2, name: 'Экономика и бухгалтерский учёт', code: '38.02.01', department_id: 2, is_active: true, duration_years: 3, study_weeks_count: 38 },
];

const groups: Group[] = [
  { id: 1, code: 'ИС-21', specialization_id: 1, study_form_id: 1 },
  { id: 2, code: 'ИС-22', specialization_id: 1, study_form_id: 1 },
  { id: 3, code: 'ПИ-21', specialization_id: 1, study_form_id: 1 },
  { id: 4, code: 'ЭБ-31', specialization_id: 2, study_form_id: 2 },
];

const disciplines: Discipline[] = [
  { id: 1, name: 'Математический анализ' },
  { id: 2, name: 'Программирование' },
  { id: 3, name: 'Физика' },
  { id: 4, name: 'Базы данных' },
  { id: 5, name: 'Алгоритмы и структуры данных' },
  { id: 6, name: 'Английский язык' },
  { id: 7, name: 'Дискретная математика' },
  { id: 8, name: 'Бухгалтерский учёт' },
  { id: 9, name: 'История' },
];

const classrooms: Classroom[] = [
  { id: 1, name: '304', seats: 60, computers: 0, is_active: true },
  { id: 2, name: '412', seats: 30, computers: 15, is_active: true },
  { id: 3, name: '101', seats: 80, computers: 0, is_active: true },
  { id: 4, name: '105', seats: 24, computers: 0, is_active: true },
  { id: 5, name: '415', seats: 30, computers: 30, is_active: true },
  { id: 6, name: '308', seats: 32, computers: 16, is_active: true },
  { id: 7, name: '205', seats: 20, computers: 0, is_active: true },
  { id: 8, name: 'Спортзал', seats: 50, computers: 0, is_active: false },
];

const bellSchedules: BellSchedule[] = [
  { id: 1, name: 'Основное', is_default: true },
  { id: 2, name: 'Сокращённое', is_default: false },
];

const timeslots: TimeSlot[] = [
  { id: 1, bell_schedule_id: 1, lesson_number: 1, start_time: '08:30:00', end_time: '10:00:00' },
  { id: 2, bell_schedule_id: 1, lesson_number: 2, start_time: '10:15:00', end_time: '11:45:00' },
  { id: 3, bell_schedule_id: 1, lesson_number: 3, start_time: '12:00:00', end_time: '13:30:00' },
  { id: 4, bell_schedule_id: 1, lesson_number: 4, start_time: '14:00:00', end_time: '15:30:00' },
  { id: 5, bell_schedule_id: 1, lesson_number: 5, start_time: '15:45:00', end_time: '17:15:00' },
  { id: 6, bell_schedule_id: 2, lesson_number: 1, start_time: '08:30:00', end_time: '09:30:00' },
  { id: 7, bell_schedule_id: 2, lesson_number: 2, start_time: '09:40:00', end_time: '10:40:00' },
  { id: 8, bell_schedule_id: 2, lesson_number: 3, start_time: '10:50:00', end_time: '11:50:00' },
];

const teacherRoles: TeacherRole[] = [
  { id: 1, code: 'docent', name: 'Доцент', abbreviation: 'доц.', display_order: 2 },
  { id: 2, code: 'professor', name: 'Профессор', abbreviation: 'проф.', display_order: 1 },
  { id: 3, code: 'senior', name: 'Старший преподаватель', abbreviation: 'ст. пр.', display_order: 3 },
  { id: 4, code: 'teacher', name: 'Преподаватель', abbreviation: 'пр.', display_order: 4 },
];

const teachers: Teacher[] = [
  { id: 1, last_name: 'Иванова', first_name: 'Мария', patronymic: 'Петровна', display_name: null, is_active: true, default_teacher_role_id: 1 },
  { id: 2, last_name: 'Смирнов', first_name: 'Алексей', patronymic: 'Викторович', display_name: null, is_active: true, default_teacher_role_id: 3 },
  { id: 3, last_name: 'Ким', first_name: 'Ольга', patronymic: 'Сергеевна', display_name: null, is_active: true, default_teacher_role_id: 4 },
  { id: 4, last_name: 'Белов', first_name: 'Дмитрий', patronymic: 'Андреевич', display_name: null, is_active: true, default_teacher_role_id: 2 },
  { id: 5, last_name: 'Орлова', first_name: 'Анна', patronymic: 'Игоревна', display_name: null, is_active: true, default_teacher_role_id: 4 },
  { id: 6, last_name: 'Фёдоров', first_name: 'Павел', patronymic: 'Ильич', display_name: null, is_active: false, default_teacher_role_id: 3 },
];

const teacherDisciplines: TeacherDiscipline[] = [
  [1, 1], [1, 7], [2, 2], [2, 5], [3, 6], [4, 3], [5, 4], [5, 2], [6, 9],
].map(([teacher_id, discipline_id], i) => ({ id: i + 1, teacher_id, discipline_id }));

const controlForms: ControlForm[] = [
  { id: 1, code: 'exam', name: 'Экзамен' },
  { id: 2, code: 'credit', name: 'Зачёт' },
  { id: 3, code: 'diff', name: 'Дифференцированный зачёт' },
];

const academicPeriods: AcademicPeriod[] = [
  { id: 1, semester: 1, academic_year: '2026/27', name: '1 семестр 2026/27', start_date: '2026-09-01', end_date: '2026-12-30' },
  { id: 2, semester: 2, academic_year: '2026/27', name: '2 семестр 2026/27', start_date: '2027-01-12', end_date: '2027-06-30' },
];

const plan = (p: Partial<Workload>): Omit<Workload, 'id'> => ({
  discipline_id: 0, academic_period_id: 1, group_id: 0, teacher_id: 0,
  plan_lectures: 0, plan_practices: 0, plan_labs: 0, plan_consultations: 0,
  plan_educational_practice: 0, plan_industrial_practice: 0, control_form_id: 1,
  ...p,
});

const workload: Workload[] = [
  plan({ discipline_id: 1, group_id: 1, teacher_id: 1, plan_lectures: 36, plan_practices: 18, plan_consultations: 4, control_form_id: 1 }),
  plan({ discipline_id: 2, group_id: 1, teacher_id: 2, plan_lectures: 18, plan_practices: 36, plan_labs: 18, control_form_id: 1 }),
  plan({ discipline_id: 6, group_id: 1, teacher_id: 3, plan_practices: 54, control_form_id: 2 }),
  plan({ discipline_id: 3, group_id: 2, teacher_id: 4, plan_lectures: 32, plan_labs: 16, control_form_id: 3 }),
  plan({ discipline_id: 4, group_id: 2, teacher_id: 5, plan_lectures: 24, plan_labs: 24, control_form_id: 1 }),
  plan({ discipline_id: 5, group_id: 3, teacher_id: 2, plan_lectures: 20, plan_practices: 30, control_form_id: 2 }),
  plan({ discipline_id: 7, group_id: 3, teacher_id: 1, plan_lectures: 30, plan_practices: 14, control_form_id: 1 }),
].map((w, i) => ({ id: i + 1, ...w }));

// Недельный шаблон: [день 0..5, номер пары, дисциплина, тип, аудитория, преподаватель]
type PatternRow = [number, number, number | null, ApiLessonType, number | null, number | null, string?];
const PATTERNS: Record<number, PatternRow[]> = {
  1: [
    [0, 1, 1, 'lecture', 1, 1], [0, 2, 2, 'practice', 2, 2], [1, 2, 6, 'practice', 7, 3],
    [2, 1, 1, 'practice', 1, 1], [2, 3, 2, 'lab', 5, 2], [3, 1, 2, 'lecture', 3, 2], [4, 2, 6, 'practice', 7, 3],
  ],
  2: [
    [0, 1, 3, 'lecture', 3, 4], [1, 1, 4, 'lecture', 5, 5], [1, 2, 4, 'lab', 5, 5],
    [3, 2, 3, 'lab', 4, 4], [4, 1, 4, 'lecture', 5, 5],
  ],
  3: [
    [0, 3, 5, 'lecture', 6, 2], [1, 1, 7, 'lecture', 1, 1], [2, 2, 5, 'practice', 6, 2],
    [3, 3, 7, 'practice', 1, 1], [4, 3, 5, 'practice', 6, 2],
  ],
  4: [
    [0, 2, 8, 'lecture', 3, null], [1, 3, 8, 'practice', 3, null], [2, 2, 9, 'lecture', 3, null],
    [3, 4, null, 'curator_hour', 7, null, 'Классный час'],
  ],
};

function buildLessons(): { lessons: ApiLesson[]; teacherLessons: TeacherLesson[] } {
  const lessons: ApiLesson[] = [];
  const teacherLessons: TeacherLesson[] = [];
  const thisWeek = startOfWeek(new Date());
  const firstWeek = addDays(thisWeek, -7 * 8);
  const periodStart = new Date('2026-09-01T00:00:00');

  // 8 прошедших недель (для баланса нагрузки), текущая и следующая.
  for (let week = 0; week <= 9; week++) {
    const monday = addDays(firstWeek, week * 7);
    for (const [groupId, rows] of Object.entries(PATTERNS)) {
      for (const [day, number, discipline, type, classroom, teacher, name] of rows) {
        const date = addDays(monday, day);
        if (date < periodStart) continue;
        const id = lessons.length + 1;
        lessons.push({
          id,
          group_id: Number(groupId),
          timeslot_id: number,
          date: toIsoDate(date),
          discipline_id: discipline,
          lesson_type: type,
          classroom_id: classroom,
          subgroup: null,
          display_name: name ?? null,
        });
        if (teacher) {
          teacherLessons.push({ id: teacherLessons.length + 1, teacher_id: teacher, lesson_id: id, teacher_role_id: null });
        }
      }
    }
  }
  return { lessons, teacherLessons };
}

export function createSeed(): Record<string, { id: number }[]> {
  const { lessons, teacherLessons } = buildLessons();
  return {
    '/catalog/departments': departments,
    '/catalog/study-forms': studyForms,
    '/catalog/disciplines': disciplines,
    '/catalog/control-forms': controlForms,
    '/catalog/academic-periods': academicPeriods,
    '/catalog/specializations': specializations,
    '/catalog/groups': groups,
    '/catalog/classrooms': classrooms,
    '/catalog/bell-schedules': bellSchedules,
    '/catalog/timeslots': timeslots,
    '/teachers/roles': teacherRoles,
    '/teachers/disciplines': teacherDisciplines,
    '/teachers': teachers,
    '/workload': workload,
    '/schedule/lessons': lessons,
    '/schedule/lesson-teachers': teacherLessons,
  };
}
