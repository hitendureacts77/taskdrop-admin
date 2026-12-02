'use client';

import { useActionState, useEffect, useRef } from 'react';
import type { FormAction } from '@/components/ConfirmAction';
import { useV2 } from '../V2Frame';
import { lockReason } from '../roles';

type Result = { ok: boolean; message: string } | null;

function Msg({ state }: { state: Result }) {
  return state ? (
    <p className={state.ok ? 'wp5-ok' : 'wp5-err'} role={state.ok ? 'status' : 'alert'}>
      {state.message}
    </p>
  ) : null;
}

/** Who has it and how urgent it is: two small forms, each saves on its own button. */
export function TicketAssignV2({
  ticketId,
  assigneeId,
  staff,
  priority,
  assign,
  setPriority,
  meId,
}: {
  ticketId: string;
  assigneeId: string | null;
  staff: { id: string; name: string }[];
  priority: string;
  assign: FormAction;
  setPriority: FormAction;
  meId: string;
}) {
  const { role } = useV2();
  const locked = lockReason(role, 'people');
  const [aState, aAction, aPending] = useActionState(assign, null);
  const [pState, pAction, pPending] = useActionState(setPriority, null);
  return (
    <div className="wp5-stack">
      <form action={aAction} className="wp5-form">
        <input type="hidden" name="ticketId" value={ticketId} />
        <label htmlFor={`as-${ticketId}`}>Assigned to</label>
        <select id={`as-${ticketId}`} name="assignee" defaultValue={assigneeId ?? 'none'} disabled={Boolean(locked)} className="wp5-select">
          <option value="none" disabled>Nobody yet</option>
          {staff.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
              {s.id === meId ? ' (me)' : ''}
            </option>
          ))}
        </select>
        <div className="v2-row">
          <button type="submit" className="v2-btn sm" disabled={aPending || Boolean(locked)} title={locked ?? undefined}>
            {aPending ? 'Saving…' : 'Save'}
          </button>
          {assigneeId !== meId ? (
            <button type="submit" name="assignee" value="me" className="v2-btn sm pri" disabled={aPending || Boolean(locked)} title={locked ?? undefined}>
              Take it
            </button>
          ) : null}
        </div>
        <Msg state={aState} />
      </form>
      <form action={pAction} className="wp5-form">
        <input type="hidden" name="ticketId" value={ticketId} />
        <label htmlFor={`pr-${ticketId}`}>Priority</label>
        <select id={`pr-${ticketId}`} name="priority" defaultValue={priority} disabled={Boolean(locked)} className="wp5-select">
          <option value="normal">Normal</option>
          <option value="high">High</option>
          <option value="urgent">Urgent</option>
        </select>
        <button type="submit" className="v2-btn sm" disabled={pPending || Boolean(locked)} title={locked ?? undefined}>
          {pPending ? 'Saving…' : 'Save priority'}
        </button>
        <Msg state={pState} />
      </form>
    </div>
  );
}

/** "Add internal note": goes into the thread in yellow; the person never sees it and gets no notification. */
export function InternalNoteV2({ ticketId, action }: { ticketId: string; action: FormAction }) {
  const { role } = useV2();
  const locked = lockReason(role, 'people');
  const [state, formAction, pending] = useActionState(action, null);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok) ref.current?.reset();
  }, [state]);
  return (
    <form action={formAction} ref={ref} className="wp5-form">
      <input type="hidden" name="ticketId" value={ticketId} />
      <label htmlFor={`note-${ticketId}`} className="sr-only">
        Internal note
      </label>
      <textarea id={`note-${ticketId}`} name="body" rows={3} maxLength={4000} required placeholder="A note for the team. The person never sees it." disabled={Boolean(locked)} />
      <Msg state={state} />
      <button type="submit" className="v2-btn sm" disabled={pending || Boolean(locked)} title={locked ?? undefined}>
        {pending ? 'Saving…' : 'Add internal note'}
      </button>
    </form>
  );
}
