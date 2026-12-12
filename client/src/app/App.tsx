import { CatalogPage } from '@/pages/catalog';
import { ReportsPage } from '@/pages/reports';
import { TeachersPage } from '@/pages/teachers';
import { WeekPage } from '@/pages/week';
import { WorkloadPage } from '@/pages/workload';
import { usePath } from '@/shared/lib/router';
import { AppShell } from '@/widgets/app-shell';

function Route({ path }: { path: string }) {
  if (path.startsWith('/workload')) return <WorkloadPage />;
  if (path.startsWith('/teachers')) return <TeachersPage />;
  if (path.startsWith('/reports')) return <ReportsPage />;
  if (path.startsWith('/catalog')) return <CatalogPage slug={path.split('/')[2]} />;
  return <WeekPage />;
}

export function App() {
  const path = usePath();
  return (
    <AppShell>
      <Route path={path} />
    </AppShell>
  );
}

export default App;
