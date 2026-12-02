import { notFound } from 'next/navigation';
import { TicketView } from '@/components/views/QueuesViews';
import { TicketV2 } from '@/components/v2/safety/SupportV2';
import { addTicketNote, assignTicket, replyTicket, resolveTicket, setTicketPriority } from '@/lib/actions';
import { logContactView } from '@/lib/contact-audit';
import { staffSeesContacts } from '@/lib/contact-mask';
import { getTicket, requireAdmin } from '@/lib/data';
import { getPersonSummary, getSavedReplies, getSupportStaff, nextWaitingTicket } from '@/lib/data/support';
import { staffCan } from '@/lib/staff-roles';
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
    // Full phone and email only for Admin and Support, and only once the audit row is written (H33).
    const reveal = staffSeesContacts(me.staffRole) && (await logContactView(ticket.userId));
    const [next, saved, staff, person] = await Promise.all([
      getHideTestData().then((hide) => nextWaitingTicket(ticket.id, hide)),
      answers ? getSavedReplies() : null,
      getSupportStaff(),
      getPersonSummary(ticket.userId, ticket.id, me.staffRole, reveal),
    ]);
    return (
      <TicketV2
        t={ticket}
        reply={answers ? replyTicket : undefined}
        resolve={answers ? resolveTicket : undefined}
        assign={answers ? assignTicket : undefined}
        setPriority={answers ? setTicketPriority : undefined}
        addNote={answers ? addTicketNote : undefined}
        staff={staff}
        meId={me.id}
        person={person}
        now={new Date().toISOString()}
        next={next}
        saved={saved && !saved.setup ? saved.rows : null}
        canEditSaved={answers}
      />
    );
  }
  return <TicketView t={ticket} reply={answers ? replyTicket : undefined} resolve={answers ? resolveTicket : undefined} />;
}
