/**
 * The rows of the money spreadsheets (E14): refunds owed and earnings entries. Pure, so what each file
 * holds (and what a role that cannot pay never gets) is unit-tested. Cells are made safe by toCsv (csv.ts).
 */
import { csvDateTime, csvRupees } from './csv.ts';
import type { PayoutRow } from './data/money.ts';

/** A spreadsheet stops here; the file's last line says so. */
export const EXPORT_CAP = 20_000;

export const cutNote = (cap: number): string => `Only the newest ${cap.toLocaleString('en-IN')} lines are in this file. Pick a narrower filter for the rest.`;

export const REFUND_HEAD = ['Cancelled on (India)', 'Task', 'Task id', 'Customer', 'Customer id', 'Paid ₹', 'Kept for worker ₹', 'Already refunded ₹', 'Owed back ₹', 'Razorpay payment'];

export type ExportRefund = {
  taskId: string;
  title: string;
  posterId: string | null;
  poster: string;
  paidMinor: number;
  penaltyMinor: number;
  refundedMinor: number;
  dueMinor: number;
  cancelledAt: string | null;
  providerPaymentId: string | null;
};

export function refundRows(rows: readonly ExportRefund[]): unknown[][] {
  return rows.map((r) => [
    csvDateTime(r.cancelledAt),
    r.title,
    r.taskId,
    r.poster,
    r.posterId ?? '',
    csvRupees(r.paidMinor),
    csvRupees(r.penaltyMinor),
    csvRupees(r.refundedMinor),
    csvRupees(r.dueMinor),
    r.providerPaymentId ?? '',
  ]);
}

export const LEDGER_HEAD = ['When (India)', 'Type', 'Task', 'Task id', 'Note', 'Amount ₹', 'Entry id'];

export type ExportEntry = { id: string; kind: string; amount: number; note: string | null; taskId: string | null; title: string | null; at: string };

export function ledgerRows(rows: readonly ExportEntry[], kindLabel: (kind: string) => string): unknown[][] {
  return rows.map((l) => [csvDateTime(l.at), kindLabel(l.kind), l.title ?? '', l.taskId ?? '', l.note ?? '', csvRupees(l.amount), l.id]);
}

// ------------------------------------------------------------------ Due payouts file --

/** One file of every due payout, for a bank's bulk payment upload or to pay from one list. No phone or email. */
export const PAYOUT_HEAD = [
  'Payout reference',
  'Worker reference',
  'Beneficiary name',
  'Method',
  'UPI ID',
  'Account number',
  'IFSC',
  'Amount (INR)',
  'Mode',
  'Narration',
  'Task',
];

const IFSC = /^[A-Z]{4}0[A-Z0-9]{6}$/;

/** Letters, digits and single spaces only, at most 50 characters. */
export function payoutName(holderName: string | null, worker: string): string {
  const clean = (holderName ?? worker).replace(/[^\p{L}\p{N}]+/gu, ' ').trim().slice(0, 50).trim();
  return clean || 'TaskDrop worker';
}

/**
 * The Due payouts as rows of one file. A row is kept only when its details are complete and the worker is not
 * suspended; `left` counts the due UPI and bank rows that were dropped.
 */
export function payoutFileRows(rows: readonly PayoutRow[]): { rows: string[][]; left: number } {
  const out: string[][] = [];
  let left = 0;
  for (const r of rows) {
    if (r.method !== 'upi' && r.method !== 'bank') continue;
    const ok = r.amountMinor > 0 && r.suspended !== true;
    const name = payoutName(r.holderName, r.worker);
    const amount = csvRupees(r.amountMinor);
    if (r.method === 'upi') {
      const upi = (r.upi ?? '').trim();
      if (!ok || !upi) { left += 1; continue; }
      out.push([r.id, r.workerId, name, 'UPI', upi, '', '', amount, 'UPI', 'TaskDrop payout', r.taskId]);
    } else {
      const account = (r.accountNumber ?? '').trim();
      const ifsc = (r.ifsc ?? '').trim().toUpperCase();
      if (!ok || !account || !IFSC.test(ifsc)) { left += 1; continue; }
      out.push([r.id, r.workerId, name, 'BANK', '', account, ifsc, amount, 'IMPS', 'TaskDrop payout', r.taskId]);
    }
  }
  return { rows: out, left };
}
