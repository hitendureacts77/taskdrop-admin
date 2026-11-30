import { NextResponse } from 'next/server';
import { checkAdmin } from '@/lib/auth';
import { csvResponse, toCsv } from '@/lib/csv';
import { namesFor } from '@/lib/data/people';
import { getPayoutsForExport } from '@/lib/data/payouts';
import { filterNames } from '@/lib/export-audit';
import { EXPORT_CAP, PAYOUT_HEAD, cutNote, payoutRows } from '@/lib/money-export';
import { TOO_FAST, withinRate } from '@/lib/rate-limit';
import { NOT_RECORDED, recordExport } from '@/lib/record-export';
import { staffCan, staffCanSee } from '@/lib/staff-roles';
import { isTestUserId } from '@/lib/test-data';
import { getHideTestData, getV2 } from '@/lib/v2-gate-server';

export const dynamic = 'force-dynamic';

/**
 * Withdrawals as a spreadsheet (admin v2, E14). A route handler does not inherit the dashboard's sign-in check, so
 * this checks for staff who may see money and records the download before it reads anything. Only a role that may pay
 * gets full UPI ids and bank accounts.
 *
 *   ?status=paid|failed|cancelled   (none: every withdrawal)
 */
export async function GET(req: Request) {
  if (!(await getV2())) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const who = await checkAdmin();
  if (who.status === 'unauthenticated') return NextResponse.json({ error: 'Sign in first' }, { status: 401 });
  if (who.status === 'forbidden') return NextResponse.json({ error: 'Admins only' }, { status: 403 });
  if (!staffCanSee(who.user.staffRole, 'money')) return NextResponse.json({ error: 'Your role does not include money records' }, { status: 403 });
  if (!(await withinRate(who.user.id, 'admin-export', 10))) return NextResponse.json({ error: TOO_FAST }, { status: 429 });

  const sp = new URL(req.url).searchParams;
  const asked = sp.get('status');
  const status = asked === 'paid' || asked === 'failed' || asked === 'cancelled' ? asked : null;
  if (!(await recordExport('payouts.export', `payouts:${status ?? 'all'}`, `filters: ${filterNames(sp)}`))) return NextResponse.json({ error: NOT_RECORDED }, { status: 500 });

  const read = await getPayoutsForExport(status, EXPORT_CAP);
  const hide = await getHideTestData();
  const kept = read.slice(0, EXPORT_CAP).filter((p) => !hide || !isTestUserId(p.user_id));
  const names = await namesFor(kept.map((p) => p.user_id));
  const rows = payoutRows(kept, names, staffCan(who.user.staffRole, 'money'));
  if (read.length > EXPORT_CAP) rows.push([cutNote(EXPORT_CAP)]);
  return csvResponse(toCsv(PAYOUT_HEAD, rows), 'taskdrop-withdrawals');
}
