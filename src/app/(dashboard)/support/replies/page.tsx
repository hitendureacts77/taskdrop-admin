import { notFound } from 'next/navigation';
import { SavedRepliesV2 } from '@/components/v2/settings/SavedRepliesV2';
import { requireAdmin } from '@/lib/data';
import { getSavedReplies } from '@/lib/data/support';
import { getV2 } from '@/lib/v2-gate-server';

export const metadata = { title: 'Saved replies' };

/** Saved replies under Help requests: the same list and the same audited actions as before, reachable by every role that answers. */
export default async function SupportRepliesPage() {
  const me = await requireAdmin();
  if (!(await getV2())) notFound();
  return <SavedRepliesV2 saved={await getSavedReplies()} role={me.staffRole} under="support" />;
}
