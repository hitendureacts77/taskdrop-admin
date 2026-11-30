import { notFound } from 'next/navigation';
import { TicketView } from '@/components/views/QueuesViews';
import { TicketV2 } from '@/components/v2/safety/SupportV2';
import { replyTicket, resolveTicket } from '@/lib/actions';
import { getTicket, requireAdmin } from '@/lib/data';
import { getSavedReplies, nextWaitingTicket } from '@/lib/data/support';
import { staffCan, staffCanSee } from '@/lib/staff-roles';
import { getHideTestData, getV2 } from '@/lib/v2-gate-server';

export const metadata = { title: 'Help request' };

export default async function TicketPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireAdmin();
  const { id } = await params;
  const ticket = await getTicket(id);
  if (!ticket) notFound();
  // Read-only for a role that may not answer; both actions refuse it on the server anyway (B133).
  const answers = staffCan(me.staffRole, 'people');
  if (await getV2()) {
    const [next, saved] = await Promise.all([getHideTestData().then((hide) => nextWaitingTicket(ticket.id, hide)), answers ? getSavedReplies() : null]);
    return (
      <TicketV2
        t={ticket}
        reply={answers ? replyTicket : undefined}
        resolve={answers ? resolveTicket : undefined}
        next={next}
        saved={saved && !saved.setup ? saved.rows : null}
        canEditSaved={staffCanSee(me.staffRole, 'settings')}
      />
    );
  }
  return <TicketView t={ticket} reply={answers ? replyTicket : undefined} resolve={answers ? resolveTicket : undefined} />;
}
