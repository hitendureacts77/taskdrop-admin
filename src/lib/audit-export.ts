/**
 * The rows of the audit log spreadsheet (E14): the same plain words as the page. The raw before/after JSON stays on
 * screen under "Technical details" and is not put in the file, and contacts or payment accounts written inside a line
 * are masked for roles that may not see them. Pure, so it is unit-tested.
 */
import { auditArea, auditChanges, auditEventText, auditReason, auditSentence, type AuditWordsRow } from './audit-words.ts';
import { scrubText, staffSeesContacts } from './contact-mask.ts';
import { csvDateTime } from './csv.ts';
import { staffCan, type StaffRole } from './staff-roles.ts';

export const AUDIT_HEAD = ['When (India)', 'Who', 'Area', 'What happened', 'Before → after', 'Why', 'Note', 'About', 'Reference', 'Line id'];

export type ExportAuditRow = AuditWordsRow & { id: number; at: string; actorName: string; personName: string | null; taskTitle: string | null };

export function auditExportRows(rows: readonly ExportAuditRow[], events: Record<string, string>, role: StaffRole): unknown[][] {
  const may = { contacts: staffSeesContacts(role), pay: staffCan(role, 'money') };
  return rows.map((r) => {
    const why = auditReason(r);
    const words = [
      r.actorName,
      auditArea(r.table),
      auditSentence(r, events),
      auditChanges(r)
        .map((c) => `${c.label}: ${c.before} → ${c.after}`)
        .join(' | '),
      why ?? '',
      (r.table === 'event' ? auditEventText(r) : why ? null : r.detail) ?? '',
      r.personName ?? r.taskTitle ?? '',
      r.targetId ?? '',
    ];
    return [csvDateTime(r.at), ...words.map((w) => scrubText(w, may)), r.id];
  });
}
