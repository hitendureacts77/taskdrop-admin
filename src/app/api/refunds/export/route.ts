import { NextResponse } from 'next/server';
import { crossSiteRefusal } from '@/lib/sameSiteRequest';
import { checkAdmin } from '@/lib/auth';
import { csvResponse, toCsv } from '@/lib/csv';
import { getRefundsOwed } from '@/lib/data';
import { withoutPaymentIds } from '@/lib/role-hiding';
import { REFUND_HEAD, refundRows } from '@/lib/money-export';
import { TOO_FAST, withinRate } from '@/lib/rate-limit';
import { NOT_RECORDED, recordExport } from '@/lib/record-export';
import { staffCanSee } from '@/lib/staff-roles';
import { isTestRow } from '@/lib/test-data';
import { getHideTestData, getV2 } from '@/lib/v2-gate-server';

export const dynamic = 'force-dynamic';

/**
 * Refunds owed to posters as a spreadsheet (admin v2, E14): the same list as the Refunds page. Staff who may see
 * money only, and the download is recorded before anything is read.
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

  if (!(await recordExport('refunds.export', 'refunds:owed', 'filters: none'))) return NextResponse.json({ error: NOT_RECORDED }, { status: 500 });

  const fetched = await getRefundsOwed();
  const owed = fetched ? withoutPaymentIds(who.user.staffRole, fetched) : fetched;
  if (!owed) return NextResponse.json({ error: 'Refunds owed need the server key, which this server does not have' }, { status: 409 });
  const hide = await getHideTestData();
  const kept = hide ? owed.filter((r) => !isTestRow({ id: r.taskId, posterId: r.posterId, title: r.title })) : owed;
  return csvResponse(toCsv(REFUND_HEAD, refundRows(kept)), 'taskdrop-refunds');
}
