import { PerformanceView } from '@/components/views/CrmGrowthViews';
import { addIstDays, istDayKey, startOfIstDay } from '@/lib/days';
import { requireAdmin } from '@/lib/data';
import { getStaffPerformance } from '@/lib/growth';
import { TeamPerformanceV2 } from '@/components/v2/reports/TeamPerformanceV2';
import * as v2ui from '@/components/v2/ui';
import { getHideTestData, getV2 } from '@/lib/v2-gate-server';

export const metadata = { title: 'Team performance' };

export default async function PerformancePage({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  const me = await requireAdmin();
  // A full admin sees every colleague; any other role sees only its own row (plan 1.41; the database decides too,
  // migration 364, and this filter keeps the page right even before that migration is there).
  const everyone = me.staffRole === 'admin';
  const raw = Number((await searchParams).days);
  const days = [7, 30, 90].includes(raw) ? raw : 30;
  const today = startOfIstDay();
  const from = addIstDays(today, -(days - 1));
  const to = addIstDays(today, 1);
  const read = await getStaffPerformance(from.toISOString(), to.toISOString());
  const rows = everyone ? read : { ...read, data: read.data.filter((r) => r.userId === me.id) };
  if (await getV2()) {
    return (
      <>
        {everyone ? null : (
          <v2ui.Note tone="blue" title="Only your own numbers">
            You see what you did yourself. Only a full admin sees every colleague.
          </v2ui.Note>
        )}
        <TeamPerformanceV2 rows={rows} days={days} from={from.toISOString()} to={istDayKey(addIstDays(to, -1))} hideTest={await getHideTestData()} />
      </>
    );
  }
  return <PerformanceView rows={rows} days={days} from={from.toISOString()} to={istDayKey(addIstDays(to, -1))} />;
}
