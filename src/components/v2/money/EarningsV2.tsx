import Link from 'next/link';
import type { ReactNode } from 'react';
import { LineChart } from '@/components/LineChart';
import { Delta } from '@/components/ui';
import { currentName, earningsChart, rangeTabs, versus } from '@/components/earningsChart';
import type { AllTime, EscrowJob, LedgerEntry, MoneyHeld, MoneySettings } from '@/lib/data';
import type { EarningsSeries, RangeKey, Split } from '@/lib/earnings';
import { inr, istDateTime, pct, prettyDayKey } from '@/lib/format';
import { ledgerKind, taskStatus, type Tone as OldTone } from '@/lib/labels';
import * as v2 from '../ui';
import { BoxFailed } from '../dashboard/parts';
import { V2WhoseMoney } from '../dashboard/V2WhoseMoney';

/** A read that failed arrives as null; that one box shows the small "couldn't load" line and the rest of the page still renders. */
export type EarningsV2Data = {
  now: string;
  view: 'total' | 'types';
  earnings: EarningsSeries | null;
  allSplit: Split | null;
  allTime: AllTime | null;
  settings: MoneySettings | null;
  escrow: EscrowJob[] | null;
  held: MoneyHeld | null;
  ledger: LedgerEntry[] | null;
};

const PILL: Record<OldTone, v2.Tone> = { green: 'ok', gold: 'wait', blue: 'earn', red: 'bad', grey: 'mut' };
const WHEN_FOR: Partial<Record<RangeKey, string>> = { '7d': '7d', month: 'month', lastmonth: 'lastmonth' };

function nextStep(j: EscrowJob, now: Date): string {
  if (!j.funded) return 'Customer hasn’t paid yet, so nothing is held.';
  if (j.taskStatus === 'DISPUTED') return 'Frozen until an admin decides the dispute.';
  if (j.taskStatus === 'WORK_DONE' && j.autoCompleteAt) {
    return new Date(j.autoCompleteAt) > now ? `Releases on its own ${istDateTime(j.autoCompleteAt)} unless the customer replies.` : 'Due to release automatically.';
  }
  if (j.taskStatus === 'OVERDUE') return 'Running late. Held until the work is done or the task is cancelled.';
  return 'Held until the worker finishes and the customer approves.';
}

/** Earnings & held money (design v2). Same data, range picker and links as the old page; `afterEscrow` is the Pay per task moves block. */
export function EarningsV2({ d, afterEscrow }: { d: EarningsV2Data; afterEscrow?: ReactNode }) {
  const now = new Date(d.now);
  const e = d.earnings;
  const s = d.settings;
  const chart = e ? earningsChart(e, d.view) : null;
  const funded = d.escrow?.filter((j) => j.funded) ?? [];
  const unfunded = d.escrow?.filter((j) => !j.funded) ?? [];
  const escrowMinor = funded.reduce((a, j) => a + j.escrowMinor, 0);
  const soon = funded.filter((j) => j.taskStatus === 'WORK_DONE' && j.autoCompleteAt && new Date(j.autoCompleteAt).getTime() - now.getTime() < 86400000);
  const soonMinor = soon.reduce((a, j) => a + j.escrowMinor, 0);
  const when = e ? (WHEN_FOR[e.range] ?? 'all') : 'all';
  const rangeName = e ? currentName(e.range, now) : '';
  const since = e?.firstEarningDay ? prettyDayKey(e.firstEarningDay) : null;

  const kinds: { k: string; key: keyof Split; hint: string }[] = [
    { k: 'worker_commission', key: 'commission', hint: s ? `${pct(s.commissionPct)} of the task price, taken when the customer approves` : 'Taken when the customer approves' },
    { k: 'poster_fee', key: 'fee', hint: s ? `${pct(s.posterFeePct)} extra that customers pay on top of the price` : 'Extra that customers pay on top of the price' },
    { k: 'ad_revenue', key: 'promotions', hint: 'Customers paying to show their task higher' },
    { k: 'adjustment', key: 'other', hint: 'Manual fixes to the books' },
  ];

  return (
    <>
      <v2.PageHeader
        title="Earnings & held money"
        sub="What TaskDrop has earned, the customers’ money it is holding, and who each held rupee belongs to."
        crumbs={[{ label: 'Money', href: '/money' }, { label: 'Earnings & held money' }]}
        right={
          <Link className="v2-btn sm" href={`/money/entries?when=${when}`}>
            All entries
          </Link>
        }
      />

      <details className="v2-how">
        <summary>How money moves through TaskDrop</summary>
        <ol>
          <li>
            A customer pays the task price plus {s ? <b>a {pct(s.posterFeePct)} service fee</b> : 'a service fee'}. TaskDrop holds it. This is called <b>held money</b>.
          </li>
          <li>The worker does the task and marks it done.</li>
          <li>
            The customer approves{s ? `, or ${s.reviewDays} days pass with no reply` : ''}. The worker is paid {s ? <b>{pct(1 - s.commissionPct)}</b> : 'their share'} of the price.
            TaskDrop keeps the commission plus the service fee.
          </li>
        </ol>
      </details>

      <v2.SectionTitle>1. What TaskDrop earned</v2.SectionTitle>
      {e && d.allTime ? (
        <v2.Grid cols={3} className="wp4-keep2">
          <v2.Tile href="/money/entries?when=today" label="Earned today" value={inr(e.today.total)} foot={<Delta current={e.today.total} previous={e.yesterday} versus="yesterday" />} />
          <v2.Tile
            href={`/money/entries?when=${when}`}
            label={rangeName}
            value={inr(e.sum)}
            foot={e.prevSum !== null ? <Delta current={e.sum} previous={e.prevSum} versus={versus(e.prevName)} /> : e.span}
          />
          <v2.Tile
            href="/money/entries?when=all"
            label="Earned in total"
            value={inr(d.allTime.total)}
            foot={`${since ? `Since ${since}` : 'Nothing yet'} · ${d.allTime.orders.toLocaleString('en-IN')} finished task${d.allTime.orders === 1 ? '' : 's'}`}
          />
        </v2.Grid>
      ) : (
        <v2.Card title="What TaskDrop earned">
          <BoxFailed />
        </v2.Card>
      )}

      <v2.Card title="Where the earnings came from">
        {e && d.allSplit && d.allTime ? (
          <v2.DataTable
            columns={[{ label: 'Type' }, { label: 'Today', right: true }, { label: rangeName, right: true }, { label: 'In total', right: true }]}
            rows={[
              ...kinds
                .filter((k) => k.key !== 'other' || d.allSplit!.other !== 0)
                .map((k) => ({
                  key: k.k,
                  cells: [
                    <span key="t">
                      <Link href={`/money/entries?when=${when}&kind=${k.k}`}>
                        <b>{ledgerKind(k.k).label}</b>
                      </Link>
                      <span className="v2-muted small"> · {k.hint}</span>
                    </span>,
                    <Link key="a" href={`/money/entries?when=today&kind=${k.k}`}>{inr(e.today[k.key])}</Link>,
                    <Link key="b" href={`/money/entries?when=${when}&kind=${k.k}`}>{inr(e.rangeSplit[k.key])}</Link>,
                    <Link key="c" href={`/money/entries?when=all&kind=${k.k}`}>{inr(d.allSplit![k.key])}</Link>,
                  ],
                })),
              { key: 'total', cells: [<b key="t">Total</b>, <b key="a">{inr(e.today.total)}</b>, <b key="b">{inr(e.sum)}</b>, <b key="c">{inr(d.allTime.total)}</b>] },
            ]}
          />
        ) : (
          <BoxFailed />
        )}
      </v2.Card>

      <v2.Card
        title="Earnings over time"
        sub={d.view === 'types' ? 'Commission, service fee and promotions shown separately.' : 'All three added up, with a comparison line.'}
        right={
          e ? (
            <>
              <v2.Tabs
                label="Chart view"
                items={[
                  { href: `/money?range=${e.range}`, label: 'Total', active: d.view === 'total' },
                  { href: `/money?range=${e.range}&view=types`, label: 'By type', active: d.view === 'types' },
                ]}
              />
              <v2.Chips label="Time range" items={rangeTabs('/money', e.range, { view: d.view === 'types' ? 'types' : undefined })} />
            </>
          ) : undefined
        }
      >
        {e && chart ? (
          <>
            <div className="wp4-chart-head">
              <span className="wp4-bignum">{inr(e.sum)}</span> <span className="v2-muted">earned · {e.span}</span>
            </div>
            {d.view === 'total' && e.prevName && e.prevSpan ? (
              <p className="wp4-small v2-muted">
                <b>{chart.name}</b> is {e.span}. {e.prevName} is {e.prevSpan}, so you can compare like with like.
              </p>
            ) : null}
            <LineChart labels={chart.labels} ticks={chart.ticks} series={chart.series} summary={`TaskDrop's earnings, ${chart.name.toLowerCase()}.`} emptyText="Nothing earned in this range yet." />
          </>
        ) : (
          <BoxFailed />
        )}
      </v2.Card>

      <v2.SectionTitle>2. Held money (held for customers)</v2.SectionTitle>
      {d.escrow ? (
        <>
          <v2.Note tone="blue" title="Is this TaskDrop’s money? Not yet.">
            Held money is not a separate bank account. It is the part of the money in TaskDrop’s account that still belongs to customers. When a customer approves, it becomes
            the worker’s{s ? ` (${pct(1 - s.commissionPct)})` : ''} and TaskDrop’s{s ? ` (${pct(s.commissionPct)} + fee)` : ''}. If the task is cancelled, it goes back to the customer.
          </v2.Note>
          <v2.Grid cols={3} className="wp4-keep2">
            <v2.Tile href="/tasks?filter=escrow" tone="gold" label="Held right now" value={inr(escrowMinor)} foot={`${funded.length} task${funded.length === 1 ? '' : 's'} the customer has paid for`} />
            <v2.Tile
              href="/tasks?filter=waiting"
              label="Releases in the next 24 hours"
              value={inr(soonMinor)}
              foot={`${soon.length} task${soon.length === 1 ? '' : 's'} where the customer hasn’t replied in time`}
            />
            <v2.Tile href="/tasks?filter=active" label="Hired, not paid for yet" value={unfunded.length.toLocaleString('en-IN')} foot="No money held for these until the customer pays." />
          </v2.Grid>
          <v2.Card id="escrow">
            <v2.DataTable
              columns={[{ label: 'Task' }, { label: 'Customer' }, { label: 'Worker' }, { label: 'Status' }, { label: 'Held', right: true }, { label: 'What happens next' }]}
              empty="Nothing is held right now. When a customer pays for a hired task, it shows up here until the work is approved."
              rows={[...funded, ...unfunded].map((j) => {
                const st = taskStatus(j.taskStatus);
                return {
                  key: j.assignmentId,
                  href: `/tasks/${j.taskId}`,
                  cells: [
                    j.title,
                    j.posterId ? <Link key="p" href={`/users/${j.posterId}`}>{j.poster}</Link> : j.poster,
                    <Link key="w" href={`/users/${j.workerId}`}>{j.worker}</Link>,
                    <v2.Pill key="s" tone={PILL[st.tone]} title={st.hint}>{st.label}</v2.Pill>,
                    j.funded ? inr(j.escrowMinor) : <span key="h" className="v2-muted">Not paid</span>,
                    <span key="n" className="small">{nextStep(j, now)}</span>,
                  ],
                };
              })}
            />
          </v2.Card>
        </>
      ) : (
        <v2.Card title="Held money">
          <BoxFailed />
        </v2.Card>
      )}

      {afterEscrow ?? null}

      <v2.Card id="whose" title="3. Who the held money belongs to" sub="Each task is paid for on its own and held until it is released to the worker or refunded to the customer.">
        {d.allTime && d.escrow && d.held ? <V2WhoseMoney ownMinor={d.allTime.total} escrowMinor={escrowMinor} held={d.held} /> : <BoxFailed />}
      </v2.Card>

      <v2.Card title="Latest earnings entries" sub="Each line is one earning booked to TaskDrop, with the task it came from." right={<Link href="/money/entries">All entries →</Link>}>
        {d.ledger ? (
          <v2.DataTable
            columns={[{ label: 'When' }, { label: 'Type' }, { label: 'Task' }, { label: 'Amount', right: true }]}
            empty="No earnings booked yet. The first line appears when a customer approves a finished task."
            rows={d.ledger.map((l) => {
              const k = ledgerKind(l.kind);
              return {
                key: l.id,
                href: l.taskId ? `/tasks/${l.taskId}` : `/money/entries?kind=${l.kind}`,
                cells: [istDateTime(l.at), <v2.Pill key="k" tone={PILL[k.tone]}>{k.label}</v2.Pill>, l.taskId ? (l.title ?? l.note ?? 'Task') : (l.note ?? '—'), inr(l.amount)],
              };
            })}
          />
        ) : (
          <BoxFailed />
        )}
      </v2.Card>
    </>
  );
}
