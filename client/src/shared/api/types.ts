// DTO, повторяющие схемы FastAPI (app/modules/*/schemas.py).

export interface Department { id: number; abbreviation: string; name: string }
export interface StudyForm { id: number; code: string; name: string }
export interface Discipline { id: number; name: string }
export interface ControlForm { id: number; code: string; name: string }

/** Вид занятия; code — стабильный ключ (lecture, lab…), по нему выбирается цвет. */
export interface LessonType { id: number; code: string; name: string }

export interface AcademicPeriod {
  id: number;
  semester: number;
  academic_year: string;
  name: string;
  start_date: string; // YYYY-MM-DD
  end_date: string;
}

export interface Specialization {
  id: number;
  name: string;
  code: string;
  department_id: number;
  is_active: boolean;
  duration_years: number;
  study_weeks_count: number;
}

export interface Group {
  id: number;
  code: string;
  specialization_id: number;
  study_form_id: number;
  size: number;
  course: number;
}

export interface Classroom { id: number; seats: number; computers: number; name: string; is_active: boolean }

export interface BellSchedule { id: number; name: string; is_default: boolean }

/** Сетка звонков, назначенная на конкретную дату; ключ записи — дата. */
export interface DaySchedule { date: string; bell_schedule_id: number }

export interface TimeSlot {
  id: number;
  start_time: string; // HH:MM:SS
  end_time: string;
  lesson_number: number;
  bell_schedule_id: number;
}

export interface TeacherRole {
  id: number;
  code: string;
  name: string;
  abbreviation: string | null;
  display_order: number;
}

export interface Teacher {
  id: number;
  first_name: string;
  last_name: string;
  patronymic: string | null;
  display_name: string | null;
  is_active: boolean;
  default_teacher_role_id: number | null;
}

export interface TeacherDiscipline { id: number; teacher_id: number; discipline_id: number }

export interface Workload {
  id: number;
  discipline_id: number;
  academic_period_id: number;
  group_id: number;
  teacher_id: number;
  control_form_id: number;
}

/** Плановые часы строки нагрузки по одному виду занятий. */
export interface WorkloadHours { id: number; workload_id: number; lesson_type_id: number; hours: number }

/** Часы по кодам видов занятий; защиты и кураторские часы сервер не считает. */
export interface WorkloadBalance {
  workload_id: number;
  planned_hours: Record<string, number>;
  completed_hours: Record<string, number>;
  remaining_hours: Record<string, number>;
  planned_total: number;
  completed_total: number;
  remaining_total: number;
}

export interface ApiLesson {
  id: number;
  discipline_id: number | null;
  group_id: number;
  classroom_id: number | null;
  timeslot_id: number;
  date: string;
  lesson_type_id: number;
  workload_id: number | null;
  subgroup: number | null;
  display_name: string | null;
}

export interface TeacherLesson { id: number; teacher_id: number; lesson_id: number; teacher_role_id: number | null }

export interface LessonTeacherDisplay {
  id: number;
  teacher_id: number;
  lesson_id: number;
  first_name: string;
  last_name: string;
  patronymic: string | null;
  display_name: string | null;
  teacher_role_id: number | null;
  effective_teacher_role_id: number | null;
  teacher_role_name: string | null;
  teacher_role_abbreviation: string | null;
}

export type WithId = { id: number };

export interface WeeklyExportRequest {
  week_start: string;
  sheets: { sheet_name?: string; groups: string[] }[];
  deputy_director_name?: string;
  director_name?: string;
  dispatcher_name?: string;
}
