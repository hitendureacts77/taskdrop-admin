import Link from 'next/link';
import * as v2 from '@/components/v2/ui';
import { Confirm } from '@/components/v2/Confirm';
import type { FormAction } from '@/components/ConfirmAction';
import { CopyButton } from '@/components/CopyButton';
import type { PlanBRefund, RefundOwed } from '@/lib/data/money';
import { HIDDEN_FOR_ROLE } from '@/lib/role-hiding';
import { inr, istDateTime } from '@/lib/format';

/** Refunds (design v2). Same data and the same sendRefund action as today; the box asks to type the amount (tier 3). */
const PLAN_B_STATE: Record<PlanBRefund['state'], { tone: 'ok' | 'wait' | 'danger'; label: string }> = {
  sent: { tone: 'ok', label: 'Sent' },
  part: { tone: 'ok', label: 'Part refund' },
  sending: { tone: 'wait', label: 'Sending' },
  failed: { tone: 'danger', label: 'Failed' },
};

export function RefundsV2({
  rows,
  all,
  sendRefund,
  idsHidden = false,
  planB = null,
  planBHidden = 0,
}: {
  rows: RefundOwed[] | null;
  all: number;
  sendRefund: FormAction;
  idsHidden?: boolean;
  planB?: PlanBRefund[] | null;
  planBHidden?: number;
}) {
  const owed = (rows ?? []).reduce((a, r) => a + r.dueMinor, 0);
  const hidden = rows ? all - rows.length : 0;
  return (
    <>
      <v2.PageHeader
        title="Refunds"
        sub="Card refunds that still have to be sent, and pay per task refunds, which go back by themselves."
        crumbs={[{ label: 'Money', href: '/money' }, { label: 'Refunds' }]}
        right={
          rows === null ? null : (
            <a className="v2-btn sm" href="/api/refunds/export" download title="Every refund owed now. Each download is written to the audit log.">
              Download spreadsheet
            </a>
          )
        }
      />
      {rows === null ? (
        <v2.SetupNotice what="This list can’t be read on this server yet. Ask the developer to finish the admin server setup." />
      ) : (
        <>
          <details className="v2-how">
            <summary>How it works</summary>
            <ol>
              <li>When a paid task is cancelled, the customer is owed what they paid, minus what was kept for the worker (the cancel fee).</li>
              <li>
                <b>Send refund</b> asks Razorpay to return it to the card or UPI the customer paid with. The amount is worked out by the database, not typed in.
              </li>
              <li>It is marked refunded only after Razorpay accepts it. Money usually reaches the customer in 5–7 working days.</li>
            </ol>
          </details>
          {hidden ? <p className="v2-muted small">{hidden} refund{hidden === 1 ? '' : 's'} for test tasks hidden.</p> : null}
          <v2.Card title={`${rows.length} refund${rows.length === 1 ? '' : 's'} owed`} sub={rows.length ? `${inr(owed)} in total. Oldest first.` : undefined}>
            <v2.DataTable
              columns={[
                { label: 'Task' },
                { label: 'Customer' },
                { label: 'Paid', right: true },
                { label: 'Kept for worker', right: true },
                { label: 'Owed back', right: true },
                { label: 'Cancelled' },
                { label: 'Razorpay payment' },
                { label: '' },
              ]}
              empty="Nothing owed. Every cancelled task has been refunded."
              rows={rows.map((r) => ({
                key: r.taskId,
                cells: [
                  <Link key="j" href={`/tasks/${r.taskId}`}>{r.title}</Link>,
                  r.posterId ? <Link key="p" href={`/users/${r.posterId}`}>{r.poster}</Link> : r.poster,
                  inr(r.paidMinor),
                  inr(r.penaltyMinor),
                  <b key="o">{inr(r.dueMinor)}</b>,
                  r.cancelledAt ? istDateTime(r.cancelledAt) : '—',
                  r.providerPaymentId ? (
                    <span key="r" className="small">
                      <code className="v2-mono">{r.providerPaymentId}</code> <CopyButton value={r.providerPaymentId} label="payment id" compact />
                    </span>
                  ) : idsHidden ? (
                    <span key="r" className="v2-muted small">{HIDDEN_FOR_ROLE}</span>
                  ) : (
                    '—'
                  ),
                  <Confirm
                    key="c"
                    action={sendRefund}
                    hidden={{ taskId: r.taskId, poster: r.poster }}
                    label="Send refund"
                    tier={3}
                    area="money"
                    small
                    title={`Refund ${inr(r.dueMinor)} to ${r.poster}?`}
                    body={
                      <>
                        <ul>
                          <li>Razorpay sends {inr(r.dueMinor)} back to the card or UPI {r.poster} paid with (usually 5–7 working days).</li>
                          {r.penaltyMinor > 0 ? <li>The worker keeps the {inr(r.penaltyMinor)} already kept for their time.</li> : null}
                          <li>{r.poster} is told in the app once Razorpay accepts it.</li>
                          <li>If two people press this at once, it is sent only once.</li>
                          <li>This can’t be undone.</li>
                        </ul>
                      </>
                    }
                    word={(r.dueMinor / 100).toFixed(2).replace(/\.00$/, '')}
                    confirmLabel={`Refund ${inr(r.dueMinor)}`}
                  />,
                ],
              }))}
            />
          </v2.Card>
          {planB ? (
            <v2.Card
              title="Pay per task refunds"
              sub="Sent by themselves when a task is cancelled. Last 30 days, newest first; any still sending or failed are shown whatever their age."
            >
              {planBHidden ? <p className="v2-muted small">{planBHidden} for test tasks hidden.</p> : null}
              <v2.DataTable
                columns={[
                  { label: 'Task' },
                  { label: 'Customer' },
                  { label: 'Paid', right: true },
                  { label: 'Refunded', right: true },
                  { label: 'Status' },
                  { label: 'When' },
                  { label: 'Razorpay refund' },
                ]}
                empty="No pay per task refunds in the last 30 days."
                rows={planB.map((r) => {
                  const st = PLAN_B_STATE[r.state];
                  return {
                    key: r.holdId,
                    cells: [
                      <Link key="j" href={`/tasks/${r.taskId}`}>{r.title}</Link>,
                      r.posterId ? <Link key="p" href={`/users/${r.posterId}`}>{r.poster}</Link> : r.poster,
                      inr(r.chargedMinor),
                      <b key="o">{inr(r.refundMinor)}</b>,
                      <span key="s">
                        <v2.Pill tone={st.tone}>{st.label}</v2.Pill>
                        {r.state === 'failed' ? (
                          <>
                            {' '}
                            <Link className="small" href="/money#moves">Retry on Earnings &amp; held money</Link>
                          </>
                        ) : null}
                      </span>,
                      r.at ? istDateTime(r.at) : '—',
                      r.refundRef ? (
                        <span key="r" className="small">
                          <code className="v2-mono">{r.refundRef}</code> <CopyButton value={r.refundRef} label="refund id" compact />
                          {r.provider === 'simulated' ? <span className="v2-muted"> test</span> : null}
                        </span>
                      ) : idsHidden ? (
                        <span key="r" className="v2-muted small">{HIDDEN_FOR_ROLE}</span>
                      ) : (
                        <span key="r" className="v2-muted small">
                          —{r.provider === 'simulated' ? ' test' : ''}
                        </span>
                      ),
                    ],
                  };
                })}
              />
            </v2.Card>
          ) : null}
        </>
      )}
    </>
  );
}
