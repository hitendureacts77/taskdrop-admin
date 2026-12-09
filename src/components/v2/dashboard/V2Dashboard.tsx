import Link from 'next/link';
import type { ReactNode } from 'react';
import { Icon } from '@/components/Icon';
import { LineChart } from '@/components/LineChart';
import { Delta } from '@/components/ui';
import { earningsChart, rangeTabs, versus } from '@/components/earningsChart';
import type { DashboardData } from '@/components/views/DashboardView';
import type { Movement } from '@/lib/data';
import { inr, istTime, pct, prettyDayKey, timeAgo } from '@/lib/format';
import { isTestTitle, isTestUserId } from '@/lib/test-data';
import * as v2 from '../ui';
import { BoxFailed, DevSignInBlocker, greeting, longDate, TodayStats } from './parts';
import { V2LiveFeed } from './V2LiveFeed';
import { V2LateBanner, V2NeedsCard } from './V2NeedsList';
import { V2RightNow } from './V2RightNow';
import { V2WhoseMoney } from './V2WhoseMoney';

/**
 * Admin v2 dashboard (07-build-plan-v2.md, WP4). Same reads as today's
 * DashboardView (page.tsx), laid out as the approved design: launch blocker, how
 * many items are late, Right now, Needs you + System health, the money tiles, today's
 * counts, earnings with ranges, where today's money came from, live feed,
 * devices and tools, whose money, latest money movements.
 */

const MOVE_TONE: Record<Movement['tone'], v2.Tone> = { green: 'ok', gold: 'wait', blue: 'earn', red: 'danger', grey: 'mut' };

/** A money movement is test data when its link points at a fake seed person or its line names an [e2e] job. */
function isTestMovement(m: Movement): boolean {
  const id = m.href?.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i)?.[0];
  return isTestTitle(m.detail) || (id ? isTestUserId(id) : false);
}

/** Each money read can fail on its own (null); the box that needs it then says so and the rest of the page renders. */
export type V2DashboardData = { [K in keyof DashboardData]: K extends 'now' ? string : DashboardData[K] | null };

export function V2Dashboard({
  d,
  health,
  devices,
  devSignIn,
  hideTest,
}: {
  d: V2DashboardData;
  health?: ReactNode;
  devices?: ReactNode;
  devSignIn: boolean | null;
  hideTest: boolean;
}) {
  const now = new Date(d.now);
  const e = d.earnings;
  const chart = e ? earningsChart(e, 'total') : null;

  // Lists respect "Hide test data"; the tiles built from them use the same filtered lists. The held-money figures
  // arrive already added up with the same choice.
  const movements = (d.movements ?? []).map((m) => ({ m, test: isTestMovement(m) })).filter((x) => !hideTest || !x.test);

  const { fundedCount, fundedMinor: escrowMinor, unfundedCount, unfundedMinor } = d.escrow ?? { fundedCount: 0, fundedMinor: 0, unfundedCount: 0, unfundedMinor: 0 };
  const commissionPct = d.settings ? pct(d.settings.commissionPct) : '';
  const feePct = d.settings ? pct(d.settings.posterFeePct) : '';
  const workerPct = d.settings ? pct(1 - d.settings.commissionPct) : '';
  const since = e?.firstEarningDay ? prettyDayKey(e.firstEarningDay) : null;
  const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-IN')} ${n === 1 ? one : many}`;

  const split = !e ? [] : [
    { k: 'worker_commission', label: 'Commission', hint: `${commissionPct} of each task price`, v: e.today.commission },
    { k: 'poster_fee', label: 'Service fee', hint: `${feePct} extra customers pay`, v: e.today.fee },
    { k: 'ad_revenue', label: 'Promotions', hint: 'customers paying to show higher', v: e.today.promotions },
    { k: 'adjustment', label: 'Corrections', hint: 'manual fixes', v: e.today.other },
  ];
  const splitMax = Math.max(1, ...split.map((s) => Math.abs(s.v)));

  return (
    <>
      <v2.PageHeader
        crumbs={[{ label: 'Dashboard' }]}
        title={greeting(now)}
        sub={longDate(now)}
        right={
          <span className="wp4-asof">
            Money figures as of {istTime(d.now)} ·{' '}
            <Link href="/" prefetch={false}>
              <Icon name="refresh" size={13} /> Refresh
            </Link>
          </span>
        }
      />

      <DevSignInBlocker on={devSignIn} />

      <V2LateBanner refundsUnknown={!d.held || d.held.refundsCount === null} />

      <V2RightNow />

      <v2.Grid cols="main" className="wp4-mt">
        <V2NeedsCard limit={6} />
        <div className="wp4-side">
          {health}
        </div>
      </v2.Grid>

      <v2.SectionTitle>Money</v2.SectionTitle>
      <v2.Grid cols={2} className="wp4-keep2">
        {e && d.allTime ? <v2.Tile
          tone="jade"
          label="TaskDrop’s earnings today"
          value={inr(e.today.total)}
          foot={
            <>
              <Delta current={e.today.total} previous={e.yesterday} versus="yesterday" />
              <br />
              In total{since ? ` since ${since}` : ''}: <b>{inr(d.allTime.total)}</b> from {plural(d.allTime.orders, 'finished task')}, plus promotions
              <br />
              <Link href="/money/entries?when=today">Today’s entries</Link> · <Link href="/money">All earnings</Link>
            </>
          }
        /> : <v2.Card title="TaskDrop’s earnings today"><BoxFailed /></v2.Card>}
        {d.escrow && d.settings ? <v2.Tile
          tone="gold"
          label="Held by TaskDrop now"
          value={inr(escrowMinor)}
          foot={
            <>
              {plural(fundedCount, 'task')}. Worker gets {workerPct}, TaskDrop keeps {commissionPct} + the {feePct} service fee.
              {unfundedCount ? (
                <>
                  <br />+ {plural(unfundedCount, 'hired task')} not paid for yet ({inr(unfundedMinor)})
                </>
              ) : null}
              <br />
              <Link href="/tasks?filter=escrow">See the {plural(fundedCount, 'task')}</Link>
            </>
          }
        /> : <v2.Card title="Held by TaskDrop now"><BoxFailed /></v2.Card>}
      </v2.Grid>

      {d.today ? <TodayStats today={d.today} order="money" /> : <v2.Card title="Today"><BoxFailed /></v2.Card>}

      <v2.Grid cols="main" className="wp4-mt">
        {e && chart && d.settings ? <>
        <v2.Card title="What TaskDrop earned" sub="Commission, service fees and promotions, added up. The dashed line is the period before, to compare.">
          <div className="wp4-chart-head">
            <span className="wp4-bignum">{inr(e.sum)}</span>
            {e.prevSum !== null ? <Delta current={e.sum} previous={e.prevSum} versus={versus(e.prevName)} /> : null}
          </div>
          <v2.Chips label="Time range" items={rangeTabs('/', e.range)} />
          <p className="wp4-small v2-muted">
            <b>{chart.name}</b> is {e.span}.{e.prevName && e.prevSpan ? ` ${e.prevName} is ${e.prevSpan}.` : ''}
          </p>
          <LineChart labels={chart.labels} ticks={chart.ticks} series={chart.series} summary={`TaskDrop's earnings, ${chart.name.toLowerCase()}.`} emptyText="Nothing earned in this range yet." />
        </v2.Card>

        <v2.Card title="Where today’s money came from" sub="Tap one to see its entries.">
          {split.map((s) => (
            <Link key={s.k} className="wp4-hbar" href={`/money/entries?when=today&kind=${s.k}`}>
              <span className="l">
                <b>{s.label}</b> <span className="v2-muted">· {s.hint}</span>
              </span>
              <span className="tr" aria-hidden="true">
                <span className="fi" style={{ width: `${Math.max(0, (Math.abs(s.v) / splitMax) * 100)}%` }} />
              </span>
              <span className="v">{inr(s.v)}</span>
            </Link>
          ))}
          <div className="wp4-split-total">
            <b>Earned today</b>
            <b>{inr(e.today.total)}</b>
          </div>
        </v2.Card>
        </> : <v2.Card title="What TaskDrop earned"><BoxFailed /></v2.Card>}
      </v2.Grid>

      <v2.Grid cols="main" className="wp4-mt">
        <V2LiveFeed />
        <div className="wp4-side">{devices}</div>
      </v2.Grid>

      <v2.Grid cols={2} className="wp4-mt">
        <v2.Card title="Whose money is in TaskDrop’s account" id="whose" sub="All of it sits in one account. Each line is who it belongs to.">
          {d.allTime && d.escrow && d.held ? <V2WhoseMoney ownMinor={d.allTime.total} escrowMinor={escrowMinor} held={d.held} /> : <BoxFailed />}
        </v2.Card>
        <v2.Card
          title="Latest money movements"
          sub="What TaskDrop earned and what workers were paid, newest first."
          right={
            <Link className="v2-btn ghost sm" href="/money/entries">
              All entries →
            </Link>
          }
        >
          {d.movements ? <v2.DataTable
            columns={[{ label: 'When' }, { label: 'What happened' }, { label: 'Task or person' }, { label: 'Amount', right: true }, { label: 'Status' }]}
            rows={movements.map(({ m, test }, i) => ({
              key: `${m.at}-${i}`,
              href: m.href ?? undefined,
              test,
              cells: [
                <span key="w" className="wp4-small">
                  {timeAgo(m.at, now)}
                </span>,
                m.what,
                m.href ? (
                  <Link key="l" href={m.href}>
                    {m.detail || 'Open'}
                  </Link>
                ) : (
                  m.detail
                ),
                <b key="a">{inr(m.amount)}</b>,
                <v2.Pill key="s" tone={MOVE_TONE[m.tone]}>
                  {m.status}
                </v2.Pill>,
              ],
            }))}
            empty="No money has moved yet. Earnings show up here as they happen."
          /> : <BoxFailed />}
        </v2.Card>
      </v2.Grid>

      {hideTest ? (
        <p className="wp4-foot">
          Test data is hidden from the lists and held money above. Earnings, today’s counts and the Right now numbers are added up by the database and still include it.
        </p>
      ) : null}
    </>
  );
}
