/**
 * Who may see a person's full phone number and email, and what everyone else gets instead (security hunt H33).
 *
 * Only the Admin and Support staff roles see or export full contacts; Finance, Sales and Viewer get masked values. The
 * masking happens on the server, where the contact is read (data layer, CSV builders), never only in a component, so a
 * hand-made request cannot get the full value. Pure and import-free so it can be unit-tested on its own.
 */

import type { StaffRole } from './staff-roles.ts';

/** The roles that work with customers' contact details day to day. */
export function staffSeesContacts(role: StaffRole): boolean {
  return role === 'admin' || role === 'support';
}

const DOT = '•';

/** "919845012345" or "+91 98450 12345" -> "+91 ••••• •2345". Anything else keeps only its last 4 digits. */
export function maskPhone(raw: string | null | undefined): string | null {
  if (raw == null) return null;
  const digits = String(raw).replace(/\D/g, '');
  if (!digits) return `+${DOT.repeat(5)}`;
  const last = digits.slice(-4);
  const local = digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits.length === 10 ? digits : null;
  if (local) return `+91 ${DOT.repeat(5)} ${DOT}${last}`;
  return `+${DOT.repeat(5)} ${DOT}${last}`;
}

/** "asha@gmail.com" -> "a•••@gmail.com". The first letter and the domain stay; the rest of the name goes. */
export function maskEmail(raw: string | null | undefined): string | null {
  if (raw == null) return null;
  const v = String(raw).trim();
  const at = v.lastIndexOf('@');
  if (at < 1) return `${DOT.repeat(3)}`;
  return `${v[0]}${DOT.repeat(3)}${v.slice(at)}`;
}

/**
 * A lead's contact is free text (a phone, an email or a link). Emails and phone-like text are masked as above; any
 * other text (a link, a handle) keeps only its first character.
 */
export function maskContactText(raw: string | null | undefined): string | null {
  if (raw == null) return null;
  const v = String(raw).trim();
  if (!v) return null;
  if (/^[^@\s]+@[^@\s]+$/.test(v)) return maskEmail(v);
  const digits = v.replace(/\D/g, '');
  if (digits.length >= 7 && /^[+\d\s().-]+$/.test(v)) return maskPhone(v);
  return `${v[0]}${DOT.repeat(3)}`;
}

const PLACEHOLDER = /^p(\d{6,15})@phone\.taskdrop\.app$/i;

/**
 * Phone sign-ups sit on a placeholder sign-in address, p<number>@phone.taskdrop.app (phone-auth), with no Auth phone.
 * That address is not an email to show, and the number inside it IS the phone, so it moves to the phone (to be masked
 * like any phone) and the email becomes null. Call this before phoneFor/emailFor/exportContactCells (B107).
 */
export function signInContacts(email: string | null | undefined, phone: string | null | undefined): { email: string | null; phone: string | null } {
  const e = email?.trim() || null;
  const p = phone?.trim() || null;
  if (e && /@phone\.taskdrop\.app$/i.test(e)) return { email: null, phone: p ?? e.match(PLACEHOLDER)?.[1] ?? null };
  return { email: e, phone: p };
}

/** The phone to hand to a screen or a spreadsheet: as stored for roles that may see it, masked for the rest. */
export function phoneFor(role: StaffRole, raw: string | null | undefined): string | null {
  if (raw == null) return null;
  return staffSeesContacts(role) ? raw : maskPhone(raw);
}

export function emailFor(role: StaffRole, raw: string | null | undefined): string | null {
  if (raw == null) return null;
  return staffSeesContacts(role) ? raw : maskEmail(raw);
}

export function contactTextFor(role: StaffRole, raw: string | null | undefined): string | null {
  if (raw == null) return null;
  return staffSeesContacts(role) ? raw : maskContactText(raw);
}

/** The Email and Phone cells of a People spreadsheet row: full for Admin and Support, masked for the other roles. */
export function exportContactCells(role: StaffRole, email: string | null | undefined, phone: string | null | undefined): [string, string] {
  return [emailFor(role, email) ?? '', phoneFor(role, phone) ?? ''];
}

/**
 * Free text on its way into a spreadsheet (audit log lines, a withdrawal's failure note): contacts written inside it
 * are masked for a role that may not see them, and payment accounts for a role that may not pay (E14, H33, S7-16).
 * `name@domain.tld` is an email and a mobile number is a phone (contacts); `name@bank` is a UPI id and any other long
 * number is taken for a bank account or reference (pay). Digits inside an id or a word are left alone.
 */
export function scrubText(text: string, may: { contacts: boolean; pay: boolean }): string {
  return text
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*/g, (m) => {
      const email = m.slice(m.lastIndexOf('@')).includes('.');
      return (email ? may.contacts : may.pay) ? m : (maskEmail(m) as string);
    })
    .replace(/(?<![\w-])(?:(?:\+?91[ -]?|0)?[6-9]\d{4}[ -]?\d{5}|\d{9,18})(?![\w-])/g, (m) => {
      const digits = m.replace(/\D/g, '');
      const phone = /^(?:91|0)?[6-9]\d{9}$/.test(digits);
      return (phone ? may.contacts : may.pay) ? m : `${DOT.repeat(5)}${digits.slice(-4)}`;
    });
}
