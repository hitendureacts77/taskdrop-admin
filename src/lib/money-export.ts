/**
 * The rows of the money spreadsheets (E14): withdrawals, refunds owed and earnings entries. Pure, so what each file
 * holds (and what a role that cannot pay never gets) is unit-tested. Cells are made safe by toCsv (csv.ts).
 */
import { scrubText } from './contact-mask.ts';
import { csvDateTime, csvRupees } from './csv.ts';
import { maskDestinationLabel } from './payout-dest.ts';

/** A spreadsheet stops here; the file's last line says so. */
export const EXPORT_CAP = 20_000;

export const cutNote = (cap: number): string => `Only the newest ${cap.toLocaleString('en-IN')} lines are in this file. Pick a narrower filter for the rest.`;

export const PAYOUT_HEAD = ['Asked on (India)', 'Withdrawal id', 'Person', 'Person id', 'Amount ₹', 'Status', 'Sent by', 'Paid to', 'Bank reference', 'Fee ₹', 'Tax ₹', 'Why it came back', 'Last change (India)'];

export type ExportPayout = {
  id: string;
  user_id: string;
  amount_minor: number;
  status: string;
  destination: string | null;
  reference: string | null;
  failure_note: string | null;
  created_at: string;
  updated_at: string;
  via: string | null;
  fee_minor: number | null;
  tax_minor: number | null;
};

/** `fullDestination` only for a role that may pay (Admin, Finance), as on the Payouts page (S7-16). */
export function payoutRows(rows: readonly ExportPayout[], names: ReadonlyMap<string, string>, fullDestination: boolean): unknown[][] {
  return rows.map((p) => [
    csvDateTime(p.created_at),
    p.id,
    names.get(p.user_id) ?? 'Someone',
    p.user_id,
    csvRupees(p.amount_minor),
    p.status,
    p.via ?? 'manual',
    (fullDestination ? p.destination : maskDestinationLabel(p.destination)) ?? '',
    p.reference ?? '',
    csvRupees(p.fee_minor),
    csvRupees(p.tax_minor),
    // The payment company's words can repeat the account.
    scrubText(p.failure_note ?? '', { contacts: fullDestination, pay: fullDestination }),
    csvDateTime(p.updated_at),
  ]);
}

export const REFUND_HEAD = ['Cancelled on (India)', 'Job', 'Job id', 'Poster', 'Poster id', 'Paid ₹', 'Kept for worker ₹', 'Already refunded ₹', 'Owed back ₹', 'Razorpay payment'];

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

export const LEDGER_HEAD = ['When (India)', 'Type', 'Job', 'Job id', 'Note', 'Amount ₹', 'Entry id'];

export type ExportEntry = { id: string; kind: string; amount: number; note: string | null; taskId: string | null; title: string | null; at: string };

export function ledgerRows(rows: readonly ExportEntry[], kindLabel: (kind: string) => string): unknown[][] {
  return rows.map((l) => [csvDateTime(l.at), kindLabel(l.kind), l.title ?? '', l.taskId ?? '', l.note ?? '', csvRupees(l.amount), l.id]);
}
