import Link from 'next/link';
import type { MoneyHeld } from '@/lib/data';
import { CHART_COLORS } from '@/lib/labels';
import { Money, StackBar, Swatch } from './ui';

/**
 * TaskDrop's money, split by who it belongs to. Only the first line is
 * TaskDrop's; the rest is held for posters (each job is paid for on its own).
 */
export function WhoseMoney({
  ownMinor,
  escrowMinor,
  held,
}: {
  ownMinor: number;
  escrowMinor: number;
  held: MoneyHeld;
}) {
  const rows = [
    {
      label: "TaskDrop's own earnings",
      hint: 'Yours. Everything TaskDrop has earned since the start. Money you have moved out and Razorpay’s fees aren’t tracked here, so the bank balance will be lower by those.',
      value: ownMinor,
      color: CHART_COLORS.total,
      href: '/money',
    },
    { label: 'Customers’ money held for tasks', hint: 'Not yours yet. Released to the worker’s UPI or bank when the customer approves.', value: escrowMinor, color: CHART_COLORS.escrow, href: '/tasks?filter=escrow' },
    ...(held.refundsOwed !== null
      ? [{ label: 'Refunds owed to customers', hint: 'Customers’ money from cancelled tasks.', value: held.refundsOwed, color: '#E0A85A', href: '/refunds' }]
      : []),
  ];
  const total = rows.reduce((a, r) => a + r.value, 0);
  const notOurs = total - ownMinor;

  return (
    <div className="whose-block">
      <div className="whose-total">
        <Money minor={total} className="big-num" />
        <span className="muted">
          in total before anything is moved out, of which <Money minor={notOurs} /> belongs to customers
        </span>
      </div>
      <StackBar label="Money in TaskDrop's account, by owner" parts={rows.map((r) => ({ value: r.value, color: r.color, label: r.label }))} />
      <ul className="whose">
        {rows.map((r) => (
          <li key={r.label}>
            <Link href={r.href} className="whose-row">
              <Swatch color={r.color} />
              <span className="whose-text">
                <strong>{r.label}</strong>
                <span>{r.hint}</span>
              </span>
              <Money minor={r.value} />
            </Link>
          </li>
        ))}
      </ul>
      {held.refundsOwed === null ? (
        <p className="muted small">Refunds owed to customers aren’t counted: reading them needs SUPABASE_SERVICE_ROLE_KEY on the server.</p>
      ) : null}
    </div>
  );
}
