import { notFound } from 'next/navigation';
import { SavedRepliesV2 } from '@/components/v2/settings/SavedRepliesV2';
import { requireSeeing } from '@/lib/data';
import { getSavedReplies } from '@/lib/data/support';
import { getV2 } from '@/lib/v2-gate-server';

export const metadata = { title: 'Saved replies' };

export default async function SavedRepliesPage() {
  const me = await requireSeeing('settings');
  // Admin v2 only: with the gate off there is no reply box that could use them.
  if (!(await getV2())) notFound();
  return <SavedRepliesV2 saved={await getSavedReplies()} role={me.staffRole} />;
}
