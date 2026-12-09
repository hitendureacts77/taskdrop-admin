import Link from 'next/link';
import * as v2 from '@/components/v2/ui';
import { Confirm } from '@/components/v2/Confirm';
import type { FormAction } from '@/components/ConfirmAction';
import type { PromotionRow } from '@/lib/data';
import { inr, istDate } from '@/lib/format';
import { isTestRow } from '@/lib/test-data';

/**
 * Admin v2 Promotions (WP9, F166–F169). Same data (getPromotions) and the same
 * stopPromotion server action as today. Since user repo migration 309 stopping refunds nothing: promotion money is
 * not refunded. Promotions stopped before 309 may still owe a refund; those keep the Send refund button.
 */

const STATUS: Record<string, { label: string; tone: v2.Tone }> = {
  pending: { label: 'Not paid yet', tone: 'wait' },
  active: { label: 'Showing now', tone: 'ok' },
  expired: { label: 'Finished', tone: 'mut' },
  cancelled: { label: 'Cancelled', tone: 'bad' },
};

function runs(r: PromotionRow): string {
  if (!r.startsAt) return 'Not started';
  return `${istDate(r.startsAt)} – ${r.endsAt ? istDate(r.endsAt) : '…'}`;
}

/** What a stopped promotion still owes back; null when it could not be read. */
function stillOwed(r: PromotionRow): number | null {
  if (r.refundDueMinor <= 0) return 0;
  if (r.refundedMinor === null) return null;
  return Math.max(r.refundDueMinor - r.refundedMinor, 0);
}

export function PromotionsV2({
  rows,
  stop,
  refund,
  hideTest,
}: {
  rows: PromotionRow[];
  stop: FormAction;
  refund?: FormAction;
  hideTest: boolean;
}) {
  const active = rows.filter((r) => r.status === 'active');
  const paid = rows.filter((r) => r.status === 'active' || r.status === 'expired');
  return (
    <>
      <v2.PageHeader
        title="Promotions"
        sub="Customers paying to show their task higher. What they pay is TaskDrop’s own earnings (the “Promotions” line)."
        crumbs={[{ label: 'Money', href: '/money' }, { label: 'Promotions' }]}
      />
      <v2.Grid cols={2}>
        <v2.Tile
          label="Showing now"
          value={active.length}
          tone="jade"
          foot={
            <>
              promoted {active.length === 1 ? 'task' : 'tasks'} · <a href="#promo-list">see them below →</a>
            </>
          }
        />
        <v2.Tile
          label={`Paid for (latest ${rows.length})`}
          value={inr(paid.reduce((a, r) => a + r.amountMinor, 0))}
          tone="gold"
          foot={<Link href="/money/entries?when=all&kind=ad_revenue">Promotion earnings →</Link>}
        />
      </v2.Grid>
      <div className="wp9-mt" id="promo-list">
        <v2.Card title="Latest promotions" sub="The latest 100, newest first. Stopping one ends it at once. Promotion money is not refunded.">
          <v2.DataTable
            caption="Latest promotions"
            columns={[{ label: 'Task' }, { label: 'Paid by' }, { label: 'Amount', right: true }, { label: 'For' }, { label: 'Status' }, { label: 'Runs' }, { label: '' }]}
            empty="No promotions yet"
            rows={rows.map((r) => {
              const st = STATUS[r.status] ?? { label: 'Other', tone: 'mut' as const };
              const canStop = r.status === 'active' || r.status === 'pending';
              const owed = stillOwed(r);
              return {
                key: r.id,
                href: `/tasks/${r.taskId}`,
                test: !hideTest && isTestRow({ userId: r.userId, title: r.title }),
                cells: [
                  r.title,
                  <Link key="u" href={`/users/${r.userId}`}>
                    {r.user}
                  </Link>,
                  inr(r.amountMinor),
                  `${r.days} day${r.days === 1 ? '' : 's'}`,
                  <span key="s">
                    <v2.Pill tone={st.tone}>{st.label}</v2.Pill>
                    {r.refundDueMinor > 0 ? (
                      <span className="wp9-small" style={{ display: 'block' }}>
                        {owed === 0
                          ? `${inr(r.refundDueMinor)} refunded`
                          : owed === null
                            ? `${inr(r.refundDueMinor)} owed back`
                            : `${inr(owed)} refund not sent yet`}
                      </span>
                    ) : null}
                  </span>,
                  <span key="d" className="wp9-small wp9-nowrap">
                    {runs(r)}
                  </span>,
                  canStop ? (
                    <Confirm
                      key="x"
                      action={stop}
                      hidden={{ promotionId: r.id }}
                      label="Stop"
                      tier={3}
                      area="money"
                      tone="danger"
                      small
                      title={`Stop the promotion on “${r.title}”?`}
                      body={
                        <ul>
                          <li>The task stops showing higher straight away.</li>
                          <li>Promotion money is not refunded; what it already delivered stays as TaskDrop’s earnings.</li>
                          <li>{r.user} is told, and sees the reason you write.</li>
                          <li>This can’t be undone.</li>
                        </ul>
                      }
                      reason={{ label: 'Reason (the advertiser sees it)', placeholder: 'e.g. misleading picture' }}
                      word="STOP"
                      confirmLabel="Stop promotion"
                    />
                  ) : refund && owed !== null && owed > 0 ? (
                    <Confirm
                      key="x"
                      action={refund}
                      hidden={{ promotionId: r.id }}
                      label="Send refund"
                      tier={2}
                      area="money"
                      small
                      title={`Send ${inr(owed)} back to ${r.user}?`}
                      body={
                        <ul>
                          <li>The unused part of the stopped promotion on “{r.title}” goes back through Razorpay to the card or UPI {r.user} paid with.</li>
                          <li>{r.user} is told when Razorpay accepts it.</li>
                          <li>This can’t be undone.</li>
                        </ul>
                      }
                      confirmLabel="Send refund"
                    />
                  ) : (
                    <span key="x" />
                  ),
                ],
              };
            })}
          />
        </v2.Card>
      </div>
    </>
  );
}
