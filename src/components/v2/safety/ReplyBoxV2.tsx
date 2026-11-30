'use client';

import Link from 'next/link';
import { useActionState, useEffect, useId, useRef, useState } from 'react';
import type { FormAction } from '@/components/ConfirmAction';
import { insertReply } from '@/lib/insert-reply';
import { useV2 } from '../V2Frame';
import { lockReason } from '../roles';

const MAX = 4000;

/**
 * Reply box for one help request (v2): 4,000 characters with a counter; sends with today's reply action.
 * "Send and resolve" sends `then=resolve` with the same form (E5), Ctrl+Enter (Cmd+Enter on a Mac) sends, and a
 * saved reply (E7) is only put into the box: nothing goes out until a person presses Send.
 */
export function ReplyBoxV2({
  action,
  ticketId,
  saved = null,
  canEditSaved = false,
  next = null,
}: {
  action: FormAction;
  ticketId: string;
  saved?: { id: string; title: string; body: string }[] | null;
  canEditSaved?: boolean;
  next?: { id: string } | null;
}) {
  const { role } = useV2();
  const locked = lockReason(role, 'people');
  const [state, formAction, pending] = useActionState(action, null);
  const [len, setLen] = useState(0);
  const ref = useRef<HTMLFormElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const id = useId();
  useEffect(() => {
    if (state?.ok) {
      ref.current?.reset();
      setLen(0);
    }
  }, [state]);

  const insert = (replyId: string) => {
    const reply = saved?.find((r) => r.id === replyId);
    const el = box.current;
    if (!reply || !el) return;
    const out = insertReply(el.value, reply.body, el.selectionStart, el.selectionEnd, MAX);
    el.value = out.text;
    setLen(out.text.length);
    el.focus();
    el.setSelectionRange(out.caret, out.caret);
  };

  return (
    <form action={formAction} ref={ref} className="wp5-form">
      <input type="hidden" name="ticketId" value={ticketId} />
      {saved && !locked ? (
        <div className="wp5-saved">
          {saved.length ? (
            <select aria-label="Insert a saved reply" value="" onChange={(e) => insert(e.target.value)} disabled={pending}>
              <option value="" disabled>
                Insert a saved reply…
              </option>
              {saved.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.title}
                </option>
              ))}
            </select>
          ) : (
            <span className="wp5-hint">No saved replies yet.</span>
          )}
          {canEditSaved ? (
            <Link className="wp5-hint" href="/settings/replies">
              Edit saved replies
            </Link>
          ) : null}
        </div>
      ) : null}
      <label htmlFor={`${id}-body`} className="sr-only">
        Your reply
      </label>
      <textarea
        id={`${id}-body`}
        ref={box}
        name="body"
        rows={4}
        maxLength={MAX}
        required
        placeholder="Write your reply…"
        disabled={Boolean(locked)}
        onChange={(e) => setLen(e.target.value.length)}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' || !(e.ctrlKey || e.metaKey)) return;
          e.preventDefault();
          if (!pending && !locked) ref.current?.requestSubmit();
        }}
      />
      <div className="wp5-hint">
        {len.toLocaleString('en-IN')}/4,000 · Ctrl+Enter sends
      </div>
      {state ? (
        <p className={state.ok ? 'wp5-ok' : 'wp5-err'} role={state.ok ? 'status' : 'alert'}>
          {state.message}
        </p>
      ) : null}
      <div className="v2-row wp5-sendrow">
        <button type="submit" className="v2-btn pri sm" disabled={pending || Boolean(locked)} title={locked ?? undefined}>
          {pending ? 'Sending…' : 'Send reply'}
        </button>
        <button type="submit" name="then" value="resolve" className="v2-btn sm" disabled={pending || Boolean(locked)} title={locked ?? undefined}>
          Send and resolve
        </button>
        {state?.ok && next ? (
          <Link className="v2-btn sm wp5-nextbtn" href={`/support/${next.id}`}>
            Next waiting request →
          </Link>
        ) : null}
      </div>
    </form>
  );
}
