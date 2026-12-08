import { http } from '@/shared/api/http';
import type { ResourceDef } from '@/widgets/resource-editor';

const str = (v: unknown) => String(v ?? '');
const num = (v: unknown) => Number(v ?? 0);

export interface CatalogSection {
  title: string;
  items: ResourceDef[];
}

export const CATALOG_SECTIONS: CatalogSection[] = [
  {
    title: 'Учебная структура',
    items: [
      {
        slug: 'groups',
        path: '/catalog/student-groups',
        title: 'Группы',
        description: 'Группы, для которых составляется расписание и планируется нагрузка.',
        addLabel: 'Добавить группу',
        newTitle: 'Новая группа',
        rowTitle: (r) => `Группа ${str(r.code)}`,
        sort: (a, b) => num(a.course) - num(b.course) || str(a.code).localeCompare(str(b.code), 'ru'),
        bulkAction: {
          label: 'Перевести всех на следующий курс',
          confirmTitle: 'Перевести все группы на следующий курс?',
          confirmText:
            'Курс каждой группы увеличится на 1, включая выпускные. Обычно это делают раз в год, в начале учебного года. Отменить можно только правкой курса вручную.',
          run: () => http('/catalog/student-groups/promote', { method: 'POST' }),
        },
        fields: [
          { key: 'code', label: 'Код группы', kind: 'text', placeholder: 'ИС-21' },
          { key: 'course', label: 'Курс', kind: 'number', align: 'right', defaultValue: 1 },
          { key: 'specialization_id', label: 'Специальность', kind: 'ref', ref: '/catalog/specializations' },
          { key: 'study_form_id', label: 'Форма обучения', kind: 'ref', ref: '/catalog/study-forms' },
          { key: 'size', label: 'Студентов', kind: 'number', align: 'right', defaultValue: 0 },
        ],
      },
      {
        slug: 'specializations',
        path: '/catalog/specializations',
        title: 'Специальности',
        description: 'Специальности отделений; к ним привязываются группы.',
        addLabel: 'Добавить специальность',
        newTitle: 'Новая специальность',
        rowTitle: (r) => str(r.name),
        fields: [
          { key: 'code', label: 'Код', kind: 'text', placeholder: '09.02.07' },
          { key: 'name', label: 'Название', kind: 'text' },
          { key: 'department_id', label: 'Отделение', kind: 'ref', ref: '/catalog/departments' },
          { key: 'duration_years', label: 'Срок, лет', kind: 'number', align: 'right', defaultValue: 4 },
          { key: 'study_weeks_count', label: 'Учебных недель', kind: 'number', align: 'right', defaultValue: 40 },
          { key: 'is_active', label: 'Набор открыт', kind: 'bool', defaultValue: true, boolLabels: ['Открыт', 'Закрыт'] },
        ],
      },
      {
        slug: 'departments',
        path: '/catalog/departments',
        title: 'Отделения',
        description: 'Структурные подразделения, которым принадлежат специальности.',
        addLabel: 'Добавить отделение',
        newTitle: 'Новое отделение',
        rowTitle: (r) => str(r.name),
        fields: [
          { key: 'abbreviation', label: 'Сокращение', kind: 'text', placeholder: 'ИТ' },
          { key: 'name', label: 'Название', kind: 'text' },
        ],
      },
      {
        slug: 'study-forms',
        path: '/catalog/study-forms',
        title: 'Формы обучения',
        description: 'Очная, заочная и другие формы, в которых учатся группы.',
        addLabel: 'Добавить форму',
        newTitle: 'Новая форма обучения',
        rowTitle: (r) => str(r.name),
        fields: [
          { key: 'code', label: 'Код', kind: 'text', placeholder: 'ОФО' },
          { key: 'name', label: 'Название', kind: 'text' },
        ],
      },
    ],
  },
  {
    title: 'Занятия',
    items: [
      {
        slug: 'disciplines',
        path: '/catalog/disciplines',
        title: 'Дисциплины',
        description: 'Предметы, которые ставятся в расписание и в нагрузку преподавателей.',
        addLabel: 'Добавить дисциплину',
        newTitle: 'Новая дисциплина',
        rowTitle: (r) => str(r.name),
        sort: (a, b) => str(a.name).localeCompare(str(b.name), 'ru'),
        fields: [{ key: 'name', label: 'Название', kind: 'text' }],
      },
      {
        slug: 'lesson-types',
        path: '/catalog/lesson-types',
        title: 'Виды занятий',
        description: 'Лекции, практики и другие виды занятий; по ним планируется нагрузка и раскрашивается расписание.',
        addLabel: 'Добавить вид занятий',
        newTitle: 'Новый вид занятий',
        rowTitle: (r) => str(r.name),
        fields: [
          { key: 'name', label: 'Название', kind: 'text', placeholder: 'Лекция' },
          { key: 'code', label: 'Код', kind: 'text', placeholder: 'lecture', hint: 'Латиницей; известные коды получают свой цвет' },
        ],
      },
      {
        slug: 'classrooms',
        path: '/catalog/classrooms',
        title: 'Аудитории',
        description: 'Помещения для занятий. Неиспользуемые аудитории не предлагаются при составлении расписания.',
        addLabel: 'Добавить аудиторию',
        newTitle: 'Новая аудитория',
        rowTitle: (r) => `Аудитория ${str(r.name)}`,
        sort: (a, b) => str(a.name).localeCompare(str(b.name), 'ru', { numeric: true }),
        fields: [
          { key: 'name', label: 'Номер или название', kind: 'text', placeholder: '304' },
          { key: 'seats', label: 'Мест', kind: 'number', align: 'right', defaultValue: 30 },
          { key: 'computers', label: 'Компьютеров', kind: 'number', align: 'right', defaultValue: 0 },
          { key: 'is_active', label: 'Используется', kind: 'bool', defaultValue: true, boolLabels: ['Используется', 'Закрыта'] },
        ],
      },
      {
        slug: 'control-forms',
        path: '/catalog/control-forms',
        title: 'Формы контроля',
        description: 'Экзамен, зачёт и другие формы итогового контроля в нагрузке.',
        addLabel: 'Добавить форму контроля',
        newTitle: 'Новая форма контроля',
        rowTitle: (r) => str(r.name),
        fields: [
          { key: 'code', label: 'Код', kind: 'text', placeholder: 'exam' },
          { key: 'name', label: 'Название', kind: 'text' },
        ],
      },
      {
        slug: 'academic-periods',
        path: '/catalog/academic-periods',
        title: 'Учебные периоды',
        description: 'Семестры. По их датам считается выполнение нагрузки.',
        addLabel: 'Добавить период',
        newTitle: 'Новый учебный период',
        rowTitle: (r) => str(r.name),
        sort: (a, b) => str(a.start_date).localeCompare(str(b.start_date)),
        fields: [
          { key: 'name', label: 'Название', kind: 'text', placeholder: '1 семестр 2026/27' },
          { key: 'academic_year', label: 'Учебный год', kind: 'text', placeholder: '2026/27' },
          { key: 'semester', label: 'Семестр', kind: 'number', align: 'right', defaultValue: 1 },
          { key: 'start_date', label: 'Начало', kind: 'date' },
          { key: 'end_date', label: 'Окончание', kind: 'date' },
        ],
      },
    ],
  },
  {
    title: 'Звонки',
    items: [
      {
        slug: 'bell-schedules',
        path: '/catalog/bell-schedules',
        title: 'Сетки звонков',
        description: 'Наборы пар с временем начала и конца. Основная сетка используется в расписании на день.',
        addLabel: 'Добавить сетку',
        newTitle: 'Новая сетка звонков',
        rowTitle: (r) => str(r.name),
        fields: [
          { key: 'name', label: 'Название', kind: 'text', placeholder: 'Основное' },
          { key: 'is_default', label: 'Основная сетка', kind: 'bool', boolLabels: ['Основная', 'Дополнительная'] },
        ],
      },
      {
        slug: 'timeslots',
        path: '/catalog/timeslots',
        title: 'Пары',
        description: 'Время каждой пары внутри сетки звонков.',
        addLabel: 'Добавить пару',
        newTitle: 'Новая пара',
        rowTitle: (r) => `${num(r.lesson_number)} пара`,
        editNote: 'Время пары, которая уже стоит в расписании, изменить нельзя. Для новой сетки создайте новые пары.',
        sort: (a, b) => num(a.bell_schedule_id) - num(b.bell_schedule_id) || num(a.lesson_number) - num(b.lesson_number),
        fields: [
          { key: 'lesson_number', label: 'Номер пары', kind: 'number', align: 'right', defaultValue: 1 },
          { key: 'start_time', label: 'Начало', kind: 'time' },
          { key: 'end_time', label: 'Конец', kind: 'time' },
          { key: 'bell_schedule_id', label: 'Сетка звонков', kind: 'ref', ref: '/catalog/bell-schedules' },
        ],
      },
    ],
  },
  {
    title: 'Преподаватели',
    items: [
      {
        slug: 'teacher-roles',
        path: '/teachers/roles',
        title: 'Звания',
        description: 'Звания и должности преподавателей; выводятся рядом с фамилией в расписании.',
        addLabel: 'Добавить звание',
        newTitle: 'Новое звание',
        rowTitle: (r) => str(r.name),
        sort: (a, b) => num(a.display_order) - num(b.display_order),
        fields: [
          { key: 'name', label: 'Название', kind: 'text', placeholder: 'Доцент' },
          { key: 'abbreviation', label: 'Сокращение', kind: 'text', optional: true, placeholder: 'доц.' },
          { key: 'code', label: 'Код', kind: 'text', placeholder: 'docent' },
          { key: 'display_order', label: 'Порядок', kind: 'number', align: 'right', defaultValue: 0, hint: 'Меньше — выше в списках' },
        ],
      },
    ],
  },
];

export const ALL_RESOURCES = CATALOG_SECTIONS.flatMap((s) => s.items);
