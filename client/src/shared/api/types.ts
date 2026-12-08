// DTO, повторяющие схемы FastAPI (app/modules/*/schemas.py).

export interface Department { id: number; abbreviation: string; name: string }
export interface StudyForm { id: number; code: string; name: string }
export interface Discipline { id: number; name: string }
export interface ControlForm { id: number; code: string; name: string }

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

export interface Group { id: number; code: string; specialization_id: number; study_form_id: number }

export interface Classroom { id: number; seats: number; computers: number; name: string; is_active: boolean }

export interface BellSchedule { id: number; name: string; is_default: boolean }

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
  plan_lectures: number;
  plan_practices: number;
  plan_labs: number;
  plan_consultations: number;
  plan_educational_practice: number;
  plan_industrial_practice: number;
  control_form_id: number;
}

export type CountedLessonType =
  | 'lecture'
  | 'practice'
  | 'lab'
  | 'consultation'
  | 'educational_practice'
  | 'industrial_practice';

export interface WorkloadBalance {
  workload_id: number;
  planned_hours: Record<CountedLessonType, number>;
  completed_hours: Record<CountedLessonType, number>;
  remaining_hours: Record<CountedLessonType, number>;
  planned_total: number;
  completed_total: number;
  remaining_total: number;
}

export type ApiLessonType = CountedLessonType | 'defense' | 'curator_hour';

export interface ApiLesson {
  id: number;
  discipline_id: number | null;
  group_id: number;
  classroom_id: number | null;
  timeslot_id: number;
  date: string;
  lesson_type: ApiLessonType;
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
