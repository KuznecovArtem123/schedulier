import './Meter.css';

interface MeterProps {
  value: number;
  max: number;
  label: string;
  size?: 'sm' | 'md';
}

/**
 * Полоска выполнения плана. Один оттенок на нейтральной дорожке;
 * превышение плана показывается статусным цветом и подписью рядом, не только цветом.
 */
export function Meter({ value, max, label, size = 'md' }: MeterProps) {
  const over = max > 0 && value > max;
  const ratio = max > 0 ? Math.min(value / max, 1) : 0;
  return (
    <div
      className={`meter meter-${size} ${over ? 'is-over' : ''}`}
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={value}
      title={`${label}: ${value} из ${max} ч`}
    >
      <span className="meter-fill" style={{ width: `${ratio * 100}%` }} />
    </div>
  );
}
