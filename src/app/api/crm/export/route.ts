import { NextResponse } from 'next/server';
import { checkAdmin } from '@/lib/auth';
import { csvResponse } from '@/lib/csv';
import { parseOwnerFilter } from '@/lib/crm-calc';
import { applyOwnerFilter } from '@/lib/crm-owners';
import { filterNames } from '@/lib/export-audit';
import { exportCsv, idsForCriteria, idsSuspended, idsWithTag, parseCriteria } from '@/lib/crm';
import { getUsers, isUuid, parseUserFilter } from '@/lib/data';
import { staffCan } from '@/lib/staff-roles';
import { TOO_FAST, withinRate } from '@/lib/rate-limit';
import { createClient } from '@/lib/supabase/server';
import { isTestUserId } from '@/lib/test-data';
import { getHideTestData } from '@/lib/v2-gate-server';

export const dynamic = 'force-dynamic';

/**
 * A spreadsheet of people. A route handler does not inherit the dashboard's
 * sign-in check, so this checks for an admin itself and answers 401 or 403 to
 * anyone else, before any person is read.
 *
 *   ?segment=1&role=worker&…   the people matching the Segments filters
 *   ?filter=workers&tag=<id>&q=…   the People page's current view
 */
export async function GET(req: Request) {
  const who = await checkAdmin();
  if (who.status === 'unauthenticated') return NextResponse.json({ error: 'Sign in first' }, { status: 401 });
  if (who.status === 'forbidden') return NextResponse.json({ error: 'Admins only' }, { status: 403 });

  // A spreadsheet of everyone is a bulk copy of personal details: only the roles that work with people may take one
  // (Admin, Support, Sales -- Sales gets phone and email partly hidden). Viewer and Finance may look, not copy.
  if (!staffCan(who.user.staffRole, 'people')) {
    return NextResponse.json({ error: 'Your staff role cannot download the people list. Ask a full admin.' }, { status: 403 });
  }

  if (!(await withinRate(who.user.id, 'admin-export', 10))) return NextResponse.json({ error: TOO_FAST }, { status: 429 });

  const sp = new URL(req.url).searchParams;
  // Admin v2 "Hide test data" (only ever on with the v2 gate): the spreadsheet matches the list on screen.
  const hideTest = await getHideTestData();
  let ids: string[];
  if (sp.get('segment') === '1') {
    ids = await applyOwnerFilter(await idsForCriteria(parseCriteria(Object.fromEntries(sp))), parseOwnerFilter(sp.get('owner') ?? undefined), who.user.id);
    if (hideTest) ids = ids.filter((id) => !isTestUserId(id));
  } else {
    const parsedFilter = parseUserFilter(sp.get('filter') ?? undefined);
    const filter = parsedFilter;
    const tag = sp.get('tag') ?? '';
    let restrict: string[] | null = null;
    if (filter === 'suspended') restrict = await idsSuspended();
    if (tag && isUuid(tag)) {
      const tagged = await idsWithTag(tag);
      restrict = restrict ? restrict.filter((id) => tagged.includes(id)) : tagged;
    }
    ids = [];
    for (let page = 0; page < 40; page++) {
      const { rows, total } = await getUsers(filter, (sp.get('q') ?? '').slice(0, 80), page, 500, restrict, hideTest);
      ids.push(...rows.map((r) => r.id));
      if (ids.length >= total || !rows.length) break;
    }
  }

  // Test people are dropped while the file is built (their phone is only known then), so the record counts the file's rows.
  const file = await exportCsv(ids, { role: who.user.staffRole, hideTest });

  // Every export of people's details is recorded: who, which view, how many.
  // A failure to record it stops the export -- an unaudited download of personal
  // data is worse than a failed one.
  const supabase = await createClient();
  // `as never`: the generated types predate migration 076, like admin_money_position in data.ts.
  const { error: auditError } = await supabase.rpc(
    'admin_log_event' as never,
    {
      p_action: 'crm.export',
      p_target: sp.get('segment') === '1' ? 'segment' : `people:${sp.get('filter') ?? 'all'}`,
      p_detail: `${file.count} people; filters: ${filterNames(sp)}`.slice(0, 480),
    } as never,
  );
  if (auditError) {
    return NextResponse.json({ error: 'Could not record this export, so it was not produced' }, { status: 500 });
  }

  return csvResponse(file.csv, 'taskdrop-people');
}
