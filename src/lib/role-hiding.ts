/**
 * Owner decisions 4 and 8 (plan task 1.41, 9 Dec 2026): what a role may not carry to the browser.
 *   - Razorpay payment ids (pay_, order_, rfnd_) are hidden from Viewer; Support keeps them.
 *   - Worker bank details (account number, IFSC, UPI id, holder name) are shown only to Admin and Finance;
 *     Support and Viewer get them masked or not at all.
 * Pure and applied to the data on the server, before a page is drawn, so the hidden values never reach the browser.
 */
import type { StaffRole } from './staff-roles.ts';

export const HIDDEN_FOR_ROLE = 'Hidden for your role';

export const canSeePaymentIds = (role: StaffRole): boolean => role !== 'viewer';
export const canSeeBankDetails = (role: StaffRole): boolean => role === 'admin' || role === 'finance';

/** Rows that carry a Razorpay payment id (refunds owed): the id is blanked for a role that may not see it. */
export function withoutPaymentIds<T extends { providerPaymentId: string | null }>(role: StaffRole, rows: T[]): T[] {
  return canSeePaymentIds(role) ? rows : rows.map((r) => ({ ...r, providerPaymentId: null }));
}

/** Pay per task refunds: both the refund id and the payment id are blanked for Viewer. */
export function withoutRefundIds<T extends { refundRef: string | null; providerPaymentId: string | null }>(role: StaffRole, rows: T[]): T[] {
  return canSeePaymentIds(role) ? rows : rows.map((r) => ({ ...r, refundRef: null, providerPaymentId: null }));
}

/** Plan B hold of one task. */
export function withoutHoldPaymentId<T extends { paymentId: string | null }>(role: StaffRole, hold: T | null): T | null {
  return hold && !canSeePaymentIds(role) ? { ...hold, paymentId: null } : hold;
}

/** The card payment of one task page. */
export function withoutTaskPaymentId<T extends { providerPaymentId: string | null }>(role: StaffRole, payment: T | null): T | null {
  return payment && !canSeePaymentIds(role) ? { ...payment, providerPaymentId: null } : payment;
}

/** Razorpay differences of a money check run: the payment id column. */
export function withoutDiffPaymentIds<T extends { kind: string }>(role: StaffRole, diffs: T[]): T[] {
  return canSeePaymentIds(role) ? diffs : diffs.map((d) => (d.kind === 'razorpay' ? { ...d, payment: '', ...('ref' in d ? { ref: '' } : {}) } : d));
}

export type PayoutDestination = { upi: string | null; accountNumber: string | null; ifsc: string | null; holderName: string | null };

const maskUpi = (v: string): string => (v.startsWith('•') ? v : `••••@${v.split('@')[1] ?? ''}`);
const maskAccount = (v: string): string => (v.startsWith('•') ? v : `••${v.slice(-4)}`);

/** A payout row for a role that may not see bank details: UPI id and account number masked, IFSC and holder name dropped. */
export function maskPayoutDestination<T extends PayoutDestination>(role: StaffRole, row: T): T {
  if (canSeeBankDetails(role)) return row;
  return {
    ...row,
    upi: row.upi ? maskUpi(row.upi) : null,
    accountNumber: row.accountNumber ? maskAccount(row.accountNumber) : null,
    ifsc: null,
    holderName: null,
  };
}
