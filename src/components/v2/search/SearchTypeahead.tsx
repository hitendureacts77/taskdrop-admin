'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useId, useRef, useState, type RefObject } from 'react';
import { Icon } from '@/components/Icon';
import { staffSeesContacts } from '@/lib/contact-mask';
import { contactQuery, isPrivateQuery } from '@/lib/contact-query';
import { findByContact } from '@/lib/v2/find-contact-actions';
import { useV2 } from '../V2Frame';
import type { TypeaheadGroup, TypeaheadResponse } from './typeahead-types';

const MIN = 2;
const WAIT_MS = 200;

/**
 * Admin v2 top-bar search with instant results (people, jobs, help
 * requests) from /api/search. Still a plain GET form to /search, so Enter (and
 * a browser without scripts) opens the full search page. Arrow keys move
 * through the results, Enter opens the highlighted one, Escape closes the list.
 *
 * A phone number or email address (E1) is never sent as a search or put in an
 * address: Enter hands a whole one to the audited server action, which opens
 * the person. Only Admin and Support may do that.
 */
export function SearchTypeahead({ inputRef }: { inputRef: RefObject<HTMLInputElement | null> }) {
  const router = useRouter();
  const listId = useId();
  const [q, setQ] = useState('');
  const [groups, setGroups] = useState<TypeaheadGroup[]>([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [hl, setHl] = useState(-1);
  const boxRef = useRef<HTMLFormElement>(null);
  const { role } = useV2();

  const term = q.trim();
  const secret = isPrivateQuery(term);
  const allHref = `/search?q=${encodeURIComponent(term)}`;
  const items = secret ? [] : [...groups.flatMap((g) => g.items.map((i) => i.href)), allHref];

  useEffect(() => {
    if (secret) {
      setGroups([]);
      setNote(null);
      setBusy(false);
      setHl(-1);
      return;
    }
    if (term.length < MIN) {
      setGroups([]);
      setNote(null);
      setBusy(false);
      return;
    }
    const ctrl = new AbortController();
    setBusy(true);
    const t = window.setTimeout(() => {
      void (async () => {
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(term)}`, { signal: ctrl.signal, headers: { Accept: 'application/json' } });
        const out = (await res.json().catch(() => ({ ok: false }))) as TypeaheadResponse;
        if (ctrl.signal.aborted) return;
        if (out.ok) {
          setGroups(out.groups);
          setNote(null);
        } else {
          setGroups([]);
          setNote(res.status === 429 ? (out.error ?? 'Going too fast. Wait a moment.') : res.status === 401 ? 'Your session ended. Sign in again.' : 'Instant results are not available. Press Enter to search.');
        }
        setHl(-1);
      } catch {
        if (!ctrl.signal.aborted) {
          setGroups([]);
          setNote('Could not reach the server. Press Enter to search.');
        }
      } finally {
        if (!ctrl.signal.aborted) setBusy(false);
      }
      })();
    }, WAIT_MS);
    return () => {
      ctrl.abort();
      window.clearTimeout(t);
    };
  }, [term, secret]);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('mousedown', close);
    return () => window.removeEventListener('mousedown', close);
  }, [open]);

  const go = (href: string) => {
    setOpen(false);
    setQ('');
    inputRef.current?.blur();
    router.push(href);
  };

  const byContact = async () => {
    if (busy) return;
    if (!staffSeesContacts(role)) return setNote('Only Admin and Support can find a person by phone or email.');
    if (!contactQuery(term)) return setNote('Type the whole phone number or email address, then press Enter.');
    setBusy(true);
    const fd = new FormData();
    fd.set('contact', term);
    try {
      const out = await findByContact(null, fd);
      const only = out?.people.length === 1 ? out.people[0] : null;
      if (only) go(`/users/${only.id}`);
      else if (out?.people.length) {
        setGroups([{ title: 'People', items: out.people.map((p) => ({ href: `/users/${p.id}`, label: p.name, note: p.username ? `@${p.username}` : '', test: false })) }]);
        setNote(out.message);
      } else setNote(out?.message ?? 'Could not look them up. Try again.');
    } catch {
      setNote('Could not reach the server. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const showList = open && term.length >= MIN;
  const starts = groups.map((_, gi) => groups.slice(0, gi).reduce((sum, g) => sum + g.items.length, 0));
  const optId = (i: number) => `${listId}-o${i}`;

  return (
    <form
      ref={boxRef}
      action="/search"
      method="get"
      className="v2-search"
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        if (!term) return;
        if (secret) {
          setOpen(true);
          void byContact();
          return;
        }
        go(hl >= 0 && hl < items.length ? items[hl]! : allHref);
      }}
    >
      <Icon name="search" size={16} />
      <input
        ref={inputRef}
        type="search"
        name="q"
        value={q}
        autoComplete="off"
        placeholder="Search people, tasks, help requests"
        aria-label="Search people, tasks and help requests"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={showList}
        aria-controls={listId}
        aria-activedescendant={showList && hl >= 0 ? optId(hl) : undefined}
        onChange={(e) => {
          if (isPrivateQuery(e.target.value) || secret) {
            setGroups([]);
            setNote(null);
          }
          setQ(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            setOpen(false);
            return;
          }
          if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
          e.preventDefault();
          setOpen(true);
          const len = items.length;
          if (!len) return;
          setHl((h) => (e.key === 'ArrowDown' ? (h + 1) % len : h <= 0 ? len - 1 : h - 1));
        }}
      />
      <kbd aria-hidden="true">/</kbd>
      <div className={`v2-sres${showList ? ' show' : ''}`} id={listId} role="listbox" aria-label="Search results" aria-busy={busy}>
        {showList
          ? groups.map((g, gi) => (
              <div key={g.title} role="group" aria-label={g.title}>
                <h6 aria-hidden="true">{g.title}</h6>
                {g.items.map((it, ii) => {
                  const i = starts[gi]! + ii;
                  return (
                    <a
                      key={it.href}
                      id={optId(i)}
                      href={it.href}
                      role="option"
                      aria-selected={hl === i}
                      className={hl === i ? 'hl' : undefined}
                      onMouseEnter={() => setHl(i)}
                      onClick={(e) => {
                        e.preventDefault();
                        go(it.href);
                      }}
                    >
                      <span>
                        {it.label}
                        {it.test ? <span className="v2-tag-test">TEST</span> : null}
                      </span>
                      {it.note ? <small>{it.note}</small> : null}
                    </a>
                  );
                })}
              </div>
            ))
          : null}
        {showList && secret ? (
          <>
            <p className="v2-sres-note">{busy ? 'Looking…' : (note ?? (staffSeesContacts(role) ? 'Press Enter to find the person with this phone number or email. The search is written to the audit log.' : 'Only Admin and Support can find a person by phone or email.'))}</p>
          </>
        ) : null}
        {showList && !secret ? (
          <>
            {busy && !groups.length ? <p className="v2-sres-note">Searching…</p> : null}
            {note ? <p className="v2-sres-note">{note}</p> : null}
            <a
              id={optId(items.length - 1)}
              href={allHref}
              role="option"
              aria-selected={hl === items.length - 1}
              className={`all${hl === items.length - 1 ? ' hl' : ''}`}
              onMouseEnter={() => setHl(items.length - 1)}
              onClick={(e) => {
                e.preventDefault();
                go(allHref);
              }}
            >
              <span>
                {groups.length || busy ? 'See all results' : 'Nothing matches yet. Open the search page'} for “{term}”
              </span>
              <small>Enter</small>
            </a>
          </>
        ) : null}
      </div>
    </form>
  );
}
