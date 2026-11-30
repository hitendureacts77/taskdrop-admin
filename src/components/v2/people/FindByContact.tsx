'use client';

import Link from 'next/link';
import { useActionState, useId } from 'react';
import { staffSeesContacts } from '@/lib/contact-mask';
import { findByContact } from '@/lib/v2/find-contact-actions';
import { useV2 } from '../V2Frame';

/**
 * People page: find an account by its whole phone number or email (E1). Shown only to the roles that may see full
 * contacts. It posts to a server action, so the number never sits in the address bar, and every search is audited.
 */
export function FindByContact() {
  const { role } = useV2();
  const [state, formAction, pending] = useActionState(findByContact, null);
  const id = useId();
  if (!staffSeesContacts(role)) return null;
  return (
    <div className="wp3-find">
      <form action={formAction} className="v2-filters">
        <label htmlFor={`${id}-c`} className="small v2-muted">
          Find by phone or email
        </label>
        <input id={`${id}-c`} name="contact" type="text" inputMode="email" autoComplete="off" required maxLength={254} placeholder="Whole number or address" />
        <button type="submit" className="v2-btn sm" disabled={pending}>
          {pending ? 'Looking…' : 'Find'}
        </button>
        <span className="small v2-muted">Exact match only. Every search is written to the audit log.</span>
      </form>
      {state ? (
        <p className="small wp3-found" role={state.ok ? 'status' : 'alert'}>
          {state.message}{' '}
          {state.people.map((p) => (
            <Link key={p.id} className="v2-btn sm" href={`/users/${p.id}`}>
              {p.name}
              {p.username ? ` (@${p.username})` : ''}
              {p.deleted ? ' · deleted' : ''} →
            </Link>
          ))}
        </p>
      ) : null}
    </div>
  );
}
