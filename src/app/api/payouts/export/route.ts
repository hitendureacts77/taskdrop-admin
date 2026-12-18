import { NextResponse } from 'next/server';
import { crossSiteRefusal } from '@/lib/sameSiteRequest';
import { checkAdmin } from '@/lib/auth';
import { csvResponse, toCsv } from '@/lib/csv';
import { getPayoutQueue } from '@/lib/data';
import { canSeeBankDetails } from '@/lib/role-hiding';
import { PAYOUT_HEAD, payoutFileRows } from '@/lib/money-export';
import { TOO_FAST, withinRate } from '@/lib/rate-limit';
import { NOT_RECORDED, recordExport } from '@/lib/record-export';
import { staffCanSee } from '@/lib/staff-roles';
import { isTestRow } from '@/lib/test-data';
import { getHideTestData, getV2 } from '@/lib/v2-gate-server';

export const dynamic = 'force-dynamic';

/**
 * All Due worker payouts in one file (admin v2), UPI and bank together. Admin and Finance
 * only, because the file holds full UPI and bank details; the download is recorded before anything is read.
 */
export async function GET(req: Request) {
  const crossSite = crossSiteRefusal(req);
  if (crossSite) return crossSite;
  if (!(await getV2())) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const who = await checkAdmin();
  if (who.status === 'unauthenticated') return NextResponse.json({ error: 'Sign in first' }, { status: 401 });
  if (who.status === 'forbidden') return NextResponse.json({ error: 'Admins only' }, { status: 403 });
  if (!staffCanSee(who.user.staffRole, 'money') || !canSeeBankDetails(who.user.staffRole)) {
    return NextResponse.json({ error: 'Only Admin and Finance can download bank details' }, { status: 403 });
  }
  if (!(await withinRate(who.user.id, 'admin-export', 10))) return NextResponse.json({ error: TOO_FAST }, { status: 429 });

  if (!(await recordExport('payouts.export', 'payouts:due', 'filters: due'))) return NextResponse.json({ error: NOT_RECORDED }, { status: 500 });

  // Always the full (unmasked) list; there is no fallback to masked data.
  const queue = await getPayoutQueue('due', false);
  if (queue.setup) return NextResponse.json({ error: 'Payouts need the latest database update' }, { status: 409 });
  if (queue.error) return NextResponse.json({ error: 'Could not read the due payouts. Try again.' }, { status: 502 });
  const hide = await getHideTestData();
  const kept = hide ? queue.data.filter((r) => !isTestRow({ userId: r.workerId, title: r.title })) : queue.data;
  const file = payoutFileRows(kept);
  return csvResponse(toCsv(PAYOUT_HEAD, file.rows), 'taskdrop-due-payouts');
}
