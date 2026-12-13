/**
 * Audit log rows for the page, masked for the staff role that opens it (task 2.25 finding F2).
 *
 * The database triggers store whole rows in before/after (a payout's destination account, a copyright
 * notice's email), and staff actions write free text in detail. The spreadsheet export already masks
 * contacts and payment accounts per role (audit-export.ts); the page showed them raw to Finance, Support
 * and Viewer. This masks them on the server, before either view (classic or v2) gets the rows:
 *   - every string goes through scrubText (emails and phones for roles without contacts; UPI ids and long
 *     account numbers for roles without money), the export's own rule;
 *   - bank fields by name (IFSC, holder name, account number, UPI id) for roles without bank details;
 *   - Razorpay ids (pay_, order_, rfnd_, plink_, pout_) for Viewer (owner decision 4).
 * Pure, so it is unit-tested.
 */
import { scrubText, staffSeesContacts } from './contact-mask.ts';
import { canSeeBankDetails, canSeePaymentIds } from './role-hiding.ts';
import { staffCan, type StaffRole } from './staff-roles.ts';

type May = { contacts: boolean; pay: boolean; bank: boolean; ids: boolean };

const BANK_KEY = /^(?:ifsc|ifsc_code|holder_name|account_holder|account_name|account_number|bank_account|upi|upi_id|vpa)$/i;
const RAZORPAY_ID = /\b(?:pay|order|rfnd|plink|pout)_[A-Za-z0-9]{6,}\b/g;
const HIDDEN = '••••';

function scrubString(s: string, may: May): string {
  const out = scrubText(s, may);
  return may.ids ? out : out.replace(RAZORPAY_ID, HIDDEN);
}

function scrubDeep(v: unknown, may: May, key = ''): unknown {
  if (typeof v === 'string') return !may.bank && v && BANK_KEY.test(key) ? HIDDEN : scrubString(v, may);
  if (Array.isArray(v)) return v.map((x) => scrubDeep(x, may, key));
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, scrubDeep(x, may, k)]));
  return v;
}

export function auditRowsFor<T extends { before: unknown; after: unknown; detail: string | null }>(role: StaffRole, rows: T[]): T[] {
  const may: May = { contacts: staffSeesContacts(role), pay: staffCan(role, 'money'), bank: canSeeBankDetails(role), ids: canSeePaymentIds(role) };
  if (may.contacts && may.pay && may.bank && may.ids) return rows;
  return rows.map((r) => ({
    ...r,
    before: scrubDeep(r.before, may),
    after: scrubDeep(r.after, may),
    detail: r.detail == null ? null : scrubString(r.detail, may),
  }));
}
