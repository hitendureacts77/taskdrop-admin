'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { helpFor } from '@/lib/page-help';

/**
 * The "?" in the top bar: three plain lines about the page you are on (lib/page-help.ts) and a link to
 * "How your admin works". On the dashboard it is just the link.
 */
export function PageHelp() {
  const path = usePathname() ?? '/';
  const help = helpFor(path);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent) {
        if (e.key === 'Escape') setOpen(false);
      } else if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('mousedown', close);
    window.addEventListener('keydown', close);
    return () => {
      window.removeEventListener('mousedown', close);
      window.removeEventListener('keydown', close);
    };
  }, [open]);

  if (!help) {
    return (
      <Link href="/help" className="v2-iconbtn v2-helpbtn" aria-label="How your admin works" title="How your admin works">
        ?
      </Link>
    );
  }
  return (
    <div className="v2-acct" ref={ref}>
      <button type="button" className="v2-iconbtn v2-helpbtn" aria-haspopup="dialog" aria-expanded={open} aria-label="Help for this page" title="Help for this page" onClick={() => setOpen((o) => !o)}>
        ?
      </button>
      {open ? (
        <div className="v2-acct-menu v2-helpbox" role="dialog" aria-label="Help for this page">
          <p>
            <b>What this page is for</b>
            <br />
            {help.what}
          </p>
          <p>
            <b>What usually needs doing</b>
            <br />
            {help.todo}
          </p>
          <p>
            <b>Who can change things</b>
            <br />
            {help.who}
          </p>
          <Link href="/help">How your admin works</Link>
        </div>
      ) : null}
    </div>
  );
}
