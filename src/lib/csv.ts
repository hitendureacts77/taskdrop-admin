/**
 * Spreadsheet (CSV) building blocks shared by every export. Pure, so it is
 * unit-tested. A route handler that exports must still check for an admin and
 * record the export with admin_log_event before it builds any rows; see
 * api/crm/export/route.ts.
 */
import { istDayKey } from './days.ts';

/** An instant as its Indian calendar date (2026-11-05), the same day the screens show; empty when there is no valid date. */
export function csvDay(at: string | null | undefined): string {
  if (!at || Number.isNaN(new Date(at).getTime())) return '';
  return istDayKey(at);
}

/** An instant in Indian time as "2026-11-05 15:47", which spreadsheets read as a date; empty when there is none. */
export function csvDateTime(at: string | null | undefined): string {
  const ms = at ? Date.parse(at) : NaN;
  if (!Number.isFinite(ms)) return '';
  return new Date(ms + 330 * 60_000).toISOString().slice(0, 16).replace('T', ' ');
}

/** Paise as plain rupees ("1470.00"), so a spreadsheet can add them up. */
export const csvRupees = (minor: number | null | undefined): string => (minor == null ? '' : (Number(minor) / 100).toFixed(2));

export const csvCell = (v: unknown): string => {
  let s = String(v ?? '');
  // A spreadsheet runs a cell that starts with = + - @ (or their full-width forms, or after a tab or line break) as a
  // formula; defuse it. A plain negative number (-12.00) is not a formula and must stay a number, or sums skip it.
  if (/^[=+\-@\t\r\n＝＋－＠]/.test(s) && !/^-[0-9]+(\.[0-9]+)?$/.test(s)) s = `'${s}`;
  // ";" is quoted too: where it is the list separator, an unquoted one would start a new, undefused cell.
  return /[",;\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** Header plus rows as CRLF-separated CSV text, ending with a newline. */
export function toCsv(head: readonly unknown[], rows: readonly (readonly unknown[])[]): string {
  const lines = [head.map(csvCell).join(',')];
  for (const r of rows) lines.push(r.map(csvCell).join(','));
  return lines.join('\r\n') + '\r\n';
}

/** A download response; the BOM makes Excel read the rupee sign and names as UTF-8. */
export function csvResponse(csv: string, baseName: string): Response {
  const day = csvDay(new Date().toISOString());
  return new Response('﻿' + csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${baseName}-${day}.csv"`,
      'Cache-Control': 'no-store',
    },
  });
}
