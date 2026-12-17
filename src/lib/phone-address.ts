/**
 * Phone accounts sit on a placeholder sign-in address, p<number>@phone.taskdrop.invalid (a reserved name, never a real
 * email). Accounts made earlier used phone.taskdrop.app until the deploy moves them, so both forms are read. The user
 * app's server builds it in supabase/functions/_shared/phoneAddress.ts. No imports, so it can be unit-tested alone.
 */
const FORM = /^[^@]+@phone\.taskdrop\.(app|invalid)$/i;

export const isPhoneAddress = (email: string | null | undefined): boolean => FORM.test((email ?? '').trim());

/** The number inside a phone account's address, or null. */
export const phoneInAddress = (email: string | null | undefined): string | null =>
  isPhoneAddress(email) ? (/^p(\d{6,15})@/i.exec((email ?? '').trim())?.[1] ?? null) : null;
