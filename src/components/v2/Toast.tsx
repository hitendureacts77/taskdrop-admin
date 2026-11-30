'use client';

import { useEffect } from 'react';

/** One v2 toast message. `onUndo` adds an Undo button (tier 1 actions). */
export type ToastMsg = { ok: boolean; message: string; onUndo?: () => void };

/**
 * The v2 toast. The shell (V2Frame) shows it, so a toast outlives the button that asked for it: after an action the
 * page refreshes and the row or button that held the Confirm is often gone (test report B5).
 */
export function Toast({ result, onClose }: { result: ToastMsg; onClose: () => void }) {
  // A message that offers Undo stays longer.
  const ms = result.ok && result.onUndo ? 12_000 : 6000;
  useEffect(() => {
    const t = window.setTimeout(onClose, ms);
    return () => window.clearTimeout(t);
  }, [onClose, ms]);
  return (
    <div className={`v2-toast${result.ok ? '' : ' bad'}`} role="status" aria-live="polite">
      <span>{result.message}</span>
      {result.ok && result.onUndo ? (
        <button type="button" onClick={result.onUndo}>
          Undo
        </button>
      ) : null}
      <button type="button" onClick={onClose} aria-label="Close">
        ×
      </button>
    </div>
  );
}
