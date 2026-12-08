import { Segmented } from '@/shared/ui';
import type { useWeekFilter } from '../model/useWeekFilter';

interface GroupFilterProps {
  filter: ReturnType<typeof useWeekFilter>;
  /** Вызывается перед сменой выбора. */
  onChange: () => void;
}

export function GroupFilter({ filter, onChange }: GroupFilterProps) {
  const { department, course } = filter;
  if (!department || course == null) return null;
  return (
    <div className="week-filters">
      <Segmented
        label="Отделение"
        value={department.id}
        onChange={(id) => {
          onChange();
          filter.chooseDepartment(id);
        }}
        options={filter.departmentOptions.map((d) => ({ value: d.id, label: d.abbreviation }))}
      />
      <Segmented
        label="Курс"
        value={course}
        onChange={(value) => {
          onChange();
          filter.chooseCourse(value);
        }}
        options={filter.courses.map((c) => ({ value: c, label: `${c} курс` }))}
      />
      <select
        className="select week-group-select"
        value={filter.single?.id ?? ''}
        onChange={(e) => {
          onChange();
          filter.chooseGroup(Number(e.target.value) || null);
        }}
        aria-label="Группа"
      >
        <option value="">Все группы курса</option>
        {filter.courseGroups.map((g) => (
          <option key={g.id} value={g.id}>
            {g.code}
          </option>
        ))}
      </select>
    </div>
  );
}
