'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { lockReason, type V2Area } from '../roles';
import { useV2 } from '../V2Frame';

/**
 * Wraps one of today's small forms (note, tag, owner, follow-up, message) on the v2 person page so a role that
 * may not act sees it greyed out with the reason, like a locked v2 Confirm button. UI only: the server
 * action still checks the role.
 *
 * The disabled fieldset already stops every control inside, but a button's own `disabled` and its accessible state
 * do not show that (test report B4: "Save note", "Add tag" read as enabled). So each button inside is also marked
 * aria-disabled with the reason, including buttons the form adds later.
 */
export function Lock({ area, children }: { area: V2Area; children: ReactNode }) {
  const { role } = useV2();
  const why = lockReason(role, area);
  const box = useRef<HTMLFieldSetElement | null>(null);

  useEffect(() => {
    const el = box.current;
    if (!why || !el) return;
    const mark = () =>
      el.querySelectorAll('button').forEach((b) => {
        if (b.getAttribute('aria-disabled') !== 'true') b.setAttribute('aria-disabled', 'true');
        if (!b.title) b.title = why;
      });
    mark();
    const watch = new MutationObserver(mark);
    watch.observe(el, { childList: true, subtree: true });
    return () => watch.disconnect();
  }, [why]);

  return (
    <fieldset ref={box} className="wp3-lock" disabled={Boolean(why)} title={why ?? undefined}>
      {why ? <p className="wp3-lock-why">{why}</p> : null}
      {children}
    </fieldset>
  );
}
