import { MoneyView } from '@/components/views/MoneyView';
import { EarningsV2 } from '@/components/v2/money/EarningsV2';
import { PlanBMovesV2 } from '@/components/v2/money/PlanBMovesV2';
import { getAllTimeEarnings, getEscrowJobs, getLedger, getMoneyHeld, getMoneySettings, getPlanBMoves, getPlanBOverview, requireSeeing } from '@/lib/data';
import { getEarningsSeries, parseRange } from '@/lib/earnings';
import { settle } from '@/lib/settle';
import { isTestRow } from '@/lib/test-data';
import { getHideTestData, getV2 } from '@/lib/v2-gate-server';

export const metadata = { title: 'Earnings and held money' };

type SP = Promise<Record<string, string | string[] | undefined>>;

export default async function MoneyPage({ searchParams }: { searchParams: SP }) {
  await requireSeeing('money');
  const sp = await searchParams;
  const range = parseRange(sp.range, 'month');
  const view = sp.view === 'types' ? 'types' : 'total';
  const [v2, hide] = await Promise.all([getV2(), getHideTestData()]);
  const hideEscrow = <T extends { taskId: string; posterId: string | null; workerId: string; title: string }>(rows: T[]) =>
    hide ? rows.filter((j) => !isTestRow({ id: j.taskId, posterId: j.posterId, userId: j.workerId, title: j.title })) : rows;

  if (v2) {
    // New look: each read stands alone, so one failure only blanks its own box.
    const [earnings, everything, allTime, settings, escrowAll, held, ledgerAll, overview, moves] = await Promise.all([
      settle('earnings', getEarningsSeries(range)),
      range === 'all' ? null : settle('earnings all time', getEarningsSeries('all')),
      settle('all time', getAllTimeEarnings()),
      settle('money settings', getMoneySettings()),
      settle('held tasks', getEscrowJobs()),
      settle('money held', getMoneyHeld()),
      settle('latest entries', getLedger({ limit: 10 })),
      getPlanBOverview(),
      getPlanBMoves(80),
    ]);
    return (
      <EarningsV2
        d={{
          now: new Date().toISOString(),
          view,
          earnings,
          allSplit: (everything ?? earnings)?.rangeSplit ?? null,
          allTime,
          settings,
          escrow: escrowAll && hideEscrow(escrowAll),
          held,
          ledger: ledgerAll && (hide ? ledgerAll.filter((l) => !isTestRow({ id: l.taskId, title: l.title })) : ledgerAll),
        }}
        afterEscrow={<PlanBMovesV2 overview={overview} moves={moves} hide={hide} />}
      />
    );
  }

  const [earnings, everything, allTime, settings, escrow, held, ledger] = await Promise.all([
    getEarningsSeries(range),
    range === 'all' ? null : getEarningsSeries('all'),
    getAllTimeEarnings(),
    getMoneySettings(),
    getEscrowJobs(),
    getMoneyHeld(),
    getLedger({ limit: 10 }),
  ]);
  return <MoneyView d={{ now: new Date().toISOString(), view, earnings, allSplit: (everything ?? earnings).rangeSplit, allTime, settings, escrow, held, ledger }} />;
}
