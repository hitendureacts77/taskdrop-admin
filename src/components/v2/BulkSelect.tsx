'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import type { FormAction } from '@/components/ConfirmAction';
import { Confirm } from './Confirm';

/** The checkbox name every selectable row uses. A value may hold several ids, comma separated (grouped alerts). */
const NAME = 'bulk';

/**
 * Tick several rows of a list and act on them together (E6). Only for actions that change no money and can be undone:
 * the toast that follows offers Undo with exactly the ids the server says it changed. The rows (with a
 * <BulkTick/> each) are the children; the server action receives `ids` and checks everything again.
 */
export function BulkSelect({
  enabled,
  action,
  undo,
  area,
  label,
  suffix = '',
  title,
  body,
  confirmLabel,
  reason,
  max,
  children,
}: {
  /** False (a view-only role, or nothing to tick): the children are shown as they are. */
  enabled: boolean;
  action: FormAction;
  undo: FormAction;
  area: 'people' | 'any' | 'self';
  /** The button: "Dismiss" becomes "Dismiss 3 selected"; with suffix " as read", "Mark 3 selected as read". */
  label: string;
  suffix?: string;
  /** Box title, e.g. "Dismiss the selected reports?". */
  title: string;
  body: ReactNode;
  confirmLabel: string;
  reason?: { label?: string; optional?: boolean };
  /** At most this many in one go. */
  max: number;
  children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [picked, setPicked] = useState<{ ids: string; rows: number; all: number }>({ ids: '', rows: 0, all: 0 });

  const ticks = useCallback(() => Array.from(box.current?.querySelectorAll<HTMLInputElement>(`input[name="${NAME}"]`) ?? []), []);
  const read = useCallback(() => {
    const every = ticks();
    const on = every.filter((t) => t.checked);
    const next = { ids: on.map((t) => t.value).join(','), rows: on.length, all: every.length };
    setPicked((old) => (old.ids === next.ids && old.rows === next.rows && old.all === next.all ? old : next));
  }, [ticks]);
  // After every render too: rows leave the list when an action has run, and their ticks go with them.
  useEffect(read);

  const count = picked.ids ? picked.ids.split(',').length : 0;
  if (!enabled) return <>{children}</>;
  return (
    <div ref={box} onChange={read}>
      {picked.all ? (
        <div className="v2-bulk">
          <label>
            <input
              type="checkbox"
              checked={picked.rows > 0 && picked.rows === picked.all}
              onChange={(e) => {
                // Stops at the limit, in the order on screen.
                let n = 0;
                for (const t of ticks()) {
                  n += t.value.split(',').length;
                  t.checked = e.target.checked && n <= max;
                }
                e.stopPropagation();
                read();
              }}
            />{' '}
            Select all
          </label>
          <span className="v2-muted" role="status">
            {picked.rows} selected
          </span>
          {count > max ? (
            <span className="v2-bulk-over">At most {max} at a time. Untick some.</span>
          ) : count ? (
            <Confirm
              action={action}
              hidden={{ ids: picked.ids }}
              label={`${label} ${picked.rows} selected${suffix}`}
              tier={2}
              area={area}
              small
              title={title}
              body={body}
              reason={reason}
              confirmLabel={confirmLabel}
              undo={{ action: undo }}
            />
          ) : null}
        </div>
      ) : null}
      {children}
    </div>
  );
}

/** One row's tick box. `what` names the row for a screen reader. */
export function BulkTick({ value, what }: { value: string; what: string }) {
  return <input type="checkbox" className="v2-tick" name={NAME} value={value} aria-label={`Select ${what}`} />;
}
