import { WeeklyExport } from './WeeklyExport';
import './ReportsPage.css';

export function ReportsPage() {
  return (
    <div className="page reports-page">
      <header className="page-header">
        <div>
          <h1>Отчёты</h1>
          <p>Выгрузки расписания для печати и рассылки.</p>
        </div>
      </header>
      <WeeklyExport />
    </div>
  );
}
