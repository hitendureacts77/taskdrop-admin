import { NextResponse } from 'next/server';
import { crossSiteRefusal } from '@/lib/sameSiteRequest';
import { checkAdmin } from '@/lib/auth';
import { csvResponse, toCsv } from '@/lib/csv';
import { getLedger } from '@/lib/data';
import { ENTRY_WHEN_KEYS, entryRange } from '@/lib/entry-range';
import { filterNames } from '@/lib/export-audit';
import { LEDGER_KIND, ledgerKind } from '@/lib/labels';
import { EXPORT_CAP, LEDGER_HEAD, cutNote, ledgerRows } from '@/lib/money-export';
import { TOO_FAST, withinRate } from '@/lib/rate-limit';
import { NOT_RECORDED, recordExport } from '@/lib/record-export';
import { staffCanSee } from '@/lib/staff-roles';
import { isTestRow } from '@/lib/test-data';
import { getHideTestData, getV2 } from '@/lib/v2-gate-server';

export const dynamic = 'force-dynamic';

/**
 * The company ledger ("Earnings entries") as a spreadsheet (admin v2, E14). Staff who may see money only, and the
 * download is recorded before anything is read.
 *
 *   ?when=today|7d|month|lastmonth|all&kind=<ledger kind>
 */
export async function GET(req: Request) {
  const crossSite = crossSiteRefusal(req);
  if (crossSite) return crossSite;
  if (!(await getV2())) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const who = await checkAdmin();
  if (who.status === 'unauthenticated') return NextResponse.json({ error: 'Sign in first' }, { status: 401 });
  if (who.status === 'forbidden') return NextResponse.json({ error: 'Admins only' }, { status: 403 });
  if (!staffCanSee(who.user.staffRole, 'money')) return NextResponse.json({ error: 'Your role does not include money records' }, { status: 403 });
  if (!(await withinRate(who.user.id, 'admin-export', 10))) return NextResponse.json({ error: TOO_FAST }, { status: 429 });

  const sp = new URL(req.url).searchParams;
  const when = ENTRY_WHEN_KEYS.find((k) => k === sp.get('when')) ?? 'all';
  const asked = sp.get('kind');
  const kind = asked && Object.hasOwn(LEDGER_KIND, asked) ? asked : undefined;
  if (!(await recordExport('ledger.export', `ledger:${when}${kind ? `:${kind}` : ''}`, `filters: ${filterNames(sp)}`))) return NextResponse.json({ error: NOT_RECORDED }, { status: 500 });

  const { since, until } = entryRange(when);
  const read: Awaited<ReturnType<typeof getLedger>> = [];
  let after: { at: string; id: string } | undefined;
  while (read.length <= EXPORT_CAP) {
    const page = await getLedger({ kind, since, before: until?.toISOString(), after, limit: 1000 });
    read.push(...page);
    const last = page[page.length - 1];
    if (page.length < 1000 || !last) break;
    after = { at: last.at, id: last.id };
  }
  const hide = await getHideTestData();
  const kept = read.slice(0, EXPORT_CAP).filter((l) => !hide || !isTestRow({ id: l.taskId, title: l.title }));
  const rows = ledgerRows(kept, (k) => ledgerKind(k).label);
  if (read.length > EXPORT_CAP) rows.push([cutNote(EXPORT_CAP)]);
  return csvResponse(toCsv(LEDGER_HEAD, rows), 'taskdrop-entries');
}
