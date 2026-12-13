import { NextResponse } from 'next/server';
import { crossSiteRefusal } from '@/lib/sameSiteRequest';
import { EVENT_WORDS, type AuditRow } from '@/lib/admin-config';
import { AUDIT_HEAD, auditExportRows } from '@/lib/audit-export';
import { asAuditArea, getAuditLogV2 } from '@/lib/audit-log-v2';
import { asAuditScope } from '@/lib/audit-scope';
import { cleanSearch } from '@/lib/audit-words';
import { checkAdmin } from '@/lib/auth';
import { csvResponse, toCsv } from '@/lib/csv';
import { filterNames } from '@/lib/export-audit';
import { cutNote } from '@/lib/money-export';
import { TOO_FAST, withinRate } from '@/lib/rate-limit';
import { NOT_RECORDED, recordExport } from '@/lib/record-export';
import { staffCanSee } from '@/lib/staff-roles';
import { getHideTestData, getV2 } from '@/lib/v2-gate-server';

export const dynamic = 'force-dynamic';

/** Lines per read (each read also looks the people and jobs up by id, so it stays small) and per file. */
const PAGE = 150;
const CAP = 4_500;

/**
 * The audit log as a spreadsheet (admin v2, E14), with the page's filters. Only for roles that may open the settings
 * pages, and the download is itself written to the log before anything is read.
 *
 *   ?table=<area>&who=staff|all&q=<words>
 */
export async function GET(req: Request) {
  const crossSite = crossSiteRefusal(req);
  if (crossSite) return crossSite;
  if (!(await getV2())) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const who = await checkAdmin();
  if (who.status === 'unauthenticated') return NextResponse.json({ error: 'Sign in first' }, { status: 401 });
  if (who.status === 'forbidden') return NextResponse.json({ error: 'Admins only' }, { status: 403 });
  if (!staffCanSee(who.user.staffRole, 'settings')) return NextResponse.json({ error: 'Your role does not include the audit log' }, { status: 403 });
  if (!(await withinRate(who.user.id, 'admin-export', 10))) return NextResponse.json({ error: TOO_FAST }, { status: 429 });

  const sp = new URL(req.url).searchParams;
  const table = asAuditArea(sp.get('table') ?? undefined);
  const scope = asAuditScope(sp.get('who') ?? undefined);
  const q = cleanSearch(sp.get('q') ?? undefined);
  if (!(await recordExport('audit.export', `audit:${table ?? 'all'}`, `filters: ${filterNames(sp)}`))) return NextResponse.json({ error: NOT_RECORDED }, { status: 500 });

  const hideTest = await getHideTestData();
  const read: AuditRow[] = [];
  let cut = false;
  for (let page = 0; ; page++) {
    const { rows, total } = await getAuditLogV2({ table, page, pageSize: PAGE, scope, q, hideTest });
    read.push(...rows);
    if (rows.length < PAGE || read.length >= total) break;
    if (read.length >= CAP) {
      cut = true;
      break;
    }
  }
  // The download's own line is written while it runs, so a newer line can push one onto the next page: no line twice.
  const rows = auditExportRows([...new Map(read.map((r) => [r.id, r])).values()], EVENT_WORDS, who.user.staffRole);
  if (cut) rows.push([cutNote(CAP)]);
  return csvResponse(toCsv(AUDIT_HEAD, rows), 'taskdrop-audit-log');
}
