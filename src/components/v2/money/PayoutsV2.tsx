import Link from 'next/link';
import * as v2 from '@/components/v2/ui';
import { Confirm } from '@/components/v2/Confirm';
import type { FormAction } from '@/components/ConfirmAction';
import { CopyButton } from '@/components/CopyButton';
import type { PayoutRow, PayoutStatus, PayoutTotals, V2Read } from '@/lib/data/money';
import { HIDDEN_FOR_ROLE } from '@/lib/role-hiding';
import { inr, istDateTime } from '@/lib/format';
import { payoutFileRows } from '@/lib/money-export';

const KIND: Record<string, string> = { release: 'Task payment', fine: 'Fine' };
const RAIL: Record<string, string> = { manual_bank: 'By hand', razorpayx: 'RazorpayX' };

function Where({ r, canPay }: { r: PayoutRow; canPay: boolean }) {
  // Support and Viewer: the database and the page already masked the values; no copy buttons, no IFSC or holder.
  if (!canPay) {
    const masked = r.method === 'upi' ? r.upi : r.accountNumber;
    return <span className="v2-muted small">{masked ? <>{r.method === 'upi' ? 'UPI' : 'Bank'} <code className="v2-mono">{masked}</code> · {HIDDEN_FOR_ROLE}</> : HIDDEN_FOR_ROLE}</span>;
  }
  if (r.method === 'upi' && r.upi) {
    return (
      <span className="small">
        UPI <code className="v2-mono">{r.upi}</code> <CopyButton value={r.upi} label="UPI ID" compact />
      </span>
    );
  }
  if (r.accountNumber) {
    return (
      <span className="small">
        Bank <code className="v2-mono">{r.accountNumber}</code> <CopyButton value={r.accountNumber} label="account number" compact />
        <br />
        IFSC <code className="v2-mono">{r.ifsc ?? '—'}</code>
        {r.ifsc ? <> <CopyButton value={r.ifsc} label="IFSC" compact /></> : null}
        <br />
        {r.holderName ?? '—'}
        {r.holderName ? <> <CopyButton value={r.holderName} label="holder name" compact /></> : null}
      </span>
    );
  }
  return <span className="v2-muted small">Details hidden</span>;
}

/** Every due payout in one file, for a bank's bulk payment upload or to pay from one list. */
function DueDownload({ rows }: { rows: PayoutRow[] }) {
  const file = payoutFileRows(rows);
  if (!file.rows.length && !file.left) return null;
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', margin: '12px 0' }}>
      {file.rows.length ? <a className="v2-btn" href="/api/payouts/export" download>Download due payouts ({file.rows.length})</a> : null}
      <p className="v2-muted small" style={{ flexBasis: '100%', margin: 0 }}>
        One file of every due payout, for your bank’s bulk payment upload or to pay from one list. Mark each one as sent here after it is paid. Left out: {file.left} (no saved details or worker suspended).
      </p>
    </div>
  );
}

/** Payouts (current Plan B, paid by hand): workers' money to send from the bank, then mark as sent with the UTR. */
export function PayoutsV2({
  tab,
  rows,
  totals,
  markSent,
  markFailed,
  canPay = true,
}: {
  tab: PayoutStatus;
  rows: V2Read<PayoutRow[]>;
  totals: V2Read<PayoutTotals>;
  markSent: FormAction;
  markFailed: FormAction;
  /** Admin and Finance: full bank details and the Mark as sent buttons. Others read a masked list. */
  canPay?: boolean;
}) {
  const t = totals.data;
  const tabs: v2.TabItem[] = [
    { href: '/payouts', label: 'Due', count: totals.setup ? undefined : t.dueCount, hot: t.dueCount > 0, active: tab === 'due' },
    { href: '/payouts?tab=sent', label: 'Sent', active: tab === 'sent' },
    { href: '/payouts?tab=failed', label: 'Failed', count: totals.setup ? undefined : t.failedCount, hot: t.failedCount > 0, active: tab === 'failed' },
  ];
  const actionable = tab !== 'sent' && canPay;
  return (
    <>
      <v2.PageHeader
        title="Payouts"
        sub="Workers’ money to send from TaskDrop’s bank account."
        crumbs={[{ label: 'Money', href: '/money' }, { label: 'Payouts' }]}
      />
      <v2.Note>Only one person sends payouts by hand. Agree who before you send any.</v2.Note>
      {rows.setup || totals.setup ? (
        <v2.SetupNotice what="Payouts need the latest database update" detail="migration 341" />
      ) : rows.error || totals.error ? (
        <v2.ErrorState detail={rows.error ?? totals.error ?? undefined} retryHref="/payouts" />
      ) : (
        <>
          <v2.Grid cols={4}>
            <v2.Tile label="Due now" value={<span className="v2-num">{inr(t.dueMinor)}</span>} foot={`${t.dueCount} payout${t.dueCount === 1 ? '' : 's'}`} tone={t.dueCount ? 'orange' : undefined} />
            <v2.Tile label="Due payouts" value={<span className="v2-num">{t.dueCount}</span>} />
            <v2.Tile label="Sent today" value={<span className="v2-num">{inr(t.sentTodayMinor)}</span>} />
            <v2.Tile label="Failed" value={<span className="v2-num">{t.failedCount}</span>} tone={t.failedCount ? 'red' : undefined} />
          </v2.Grid>
          <v2.Tabs items={tabs} label="Payout status" />
          {tab === 'due' && canPay ? <DueDownload rows={rows.data} /> : null}
          <v2.Card title={`${rows.data.length} ${tab} payout${rows.data.length === 1 ? '' : 's'}`}>
            <v2.DataTable
              columns={[
                { label: 'Task' },
                { label: 'Worker' },
                { label: 'Amount', right: true },
                { label: 'Kind' },
                { label: 'Method' },
                { label: 'Send to' },
                { label: tab === 'sent' ? 'Sent' : 'Created' },
                ...(tab === 'sent' ? [{ label: 'UTR' }] : [{ label: '' }]),
              ]}
              empty={tab === 'due' ? 'Nothing to pay. Every approved task has been paid out.' : 'Nothing here.'}
              rows={rows.data.map((r) => ({
                key: r.id,
                cells: [
                  <Link key="t" href={`/tasks/${r.taskId}`}>{r.title}</Link>,
                  <span key="w">
                    {r.workerId ? <Link href={`/users/${r.workerId}`}>{r.worker}</Link> : r.worker}
                    {r.suspended ? <> <v2.Pill tone="danger" title="This worker is suspended now.">Suspended</v2.Pill></> : null}
                  </span>,
                  <b key="a" className="v2-num" style={{ fontVariantNumeric: 'tabular-nums' }}>{inr(r.amountMinor)}</b>,
                  KIND[r.kind] ?? r.kind,
                  <span key="m">{r.method === 'upi' ? 'UPI' : r.method === 'bank' ? 'Bank' : '—'} · {RAIL[r.rail] ?? r.rail}</span>,
                  <Where key="d" r={r} canPay={canPay} />,
                  istDateTime(tab === 'sent' && r.sentAt ? r.sentAt : r.createdAt),
                  actionable ? (
                    <span key="x" className="v2-inline-form">
                      <Confirm
                        action={markSent}
                        hidden={{ payoutId: r.id }}
                        label="Mark as sent"
                        tier={2}
                        area="money"
                        small
                        title={`Mark ${inr(r.amountMinor)} to ${r.worker} as sent?`}
                        body={
                          <>
                            {r.suspended ? <p><b>This worker is suspended.</b> Check why on their page before you send money.</p> : null}
                            <p>Only do this after you paid it from the bank. Type the bank reference (UTR) so it can be found later. The worker is told it is on the way.</p>
                          </>
                        }
                        fields={
                          <>
                            <label htmlFor={`utr-${r.id}`}>UTR (6 to 40 letters or digits)</label>
                            <input id={`utr-${r.id}`} name="utr" required minLength={6} maxLength={40} pattern="[A-Za-z0-9]{6,40}" autoComplete="off" />
                            <label htmlFor={`note-${r.id}`}>Note (optional)</label>
                            <input id={`note-${r.id}`} name="note" maxLength={300} autoComplete="off" />
                          </>
                        }
                        confirmLabel="Mark as sent"
                      />
                      {tab === 'due' ? (
                        <Confirm
                          action={markFailed}
                          hidden={{ payoutId: r.id }}
                          label="Mark failed"
                          tier={2}
                          area="money"
                          small
                          tone="danger"
                          title={`Mark the payout to ${r.worker} as failed?`}
                          body={<p>Use this when the bank or UPI refused it, for example a wrong UPI ID. It moves to the Failed tab.</p>}
                          reason={{ label: 'What went wrong', placeholder: 'e.g. UPI ID not found' }}
                          confirmLabel="Mark failed"
                        />
                      ) : null}
                    </span>
                  ) : tab !== 'sent' ? (
                    <span key="n" className="v2-muted small">Admin or Finance sends it</span>
                  ) : (
                    <span key="u"><code className="v2-mono">{r.utr ?? '—'}</code>{r.utr ? <> <CopyButton value={r.utr} label="UTR" compact /></> : null}</span>
                  ),
                ],
              }))}
            />
          </v2.Card>
        </>
      )}
    </>
  );
}
