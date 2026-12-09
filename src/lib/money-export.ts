/**
 * The rows of the money spreadsheets (E14): refunds owed and earnings entries. Pure, so what each file
 * holds (and what a role that cannot pay never gets) is unit-tested. Cells are made safe by toCsv (csv.ts).
 */
import { csvDateTime, csvRupees } from './csv.ts';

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
