/**
 * The money totals the database adds up (user repo migrations 276 and 277; full app review, E2 and E10). Pure, so it
 * is unit-tested: the shape of each answer, and the same sum over a job list for a database that does not have the
 * function yet.
 */
import { isTestRow } from '../test-data.ts';

/** True when the database does not have the function (yet): the caller then adds up the rows itself, as before. */
export function isMissingFunction(error: { code?: string } | null | undefined): boolean {
  return error?.code === 'PGRST202' || error?.code === '42883';
}

/** One number out of a database answer. A missing or unreadable one is an error, never a silent zero on a money card. */
export function figure(raw: unknown, key: string): number {
  const v = (raw as Record<string, unknown> | null | undefined)?.[key];
  const out = typeof v === 'number' || typeof v === 'string' ? Number(v) : NaN;
  if (v === '' || !Number.isFinite(out)) throw new Error(`The database total is missing ${key}`);
  return out;
}

export function figures<K extends string>(raw: unknown, keys: readonly K[]): Record<K, number> {
  return Object.fromEntries(keys.map((k) => [k, figure(raw, k)])) as Record<K, number>;
}

export type EscrowTotals = { fundedCount: number; fundedMinor: number; unfundedCount: number; unfundedMinor: number };
export const ESCROW_KEYS = ['fundedCount', 'fundedMinor', 'unfundedCount', 'unfundedMinor'] as const;

type HeldJob = { funded: boolean; escrowMinor: number; posterId: string | null; workerId: string; title: string };

/** The dashboard's held-money figures from the job list itself, leaving out test data when asked. */
export function escrowTotalsOf(jobs: readonly HeldJob[], hideTest: boolean): EscrowTotals {
  const out: EscrowTotals = { fundedCount: 0, fundedMinor: 0, unfundedCount: 0, unfundedMinor: 0 };
  for (const j of jobs) {
    if (hideTest && isTestRow({ posterId: j.posterId, userId: j.workerId, title: j.title })) continue;
    if (j.funded) {
      out.fundedCount += 1;
      out.fundedMinor += j.escrowMinor;
    } else {
      out.unfundedCount += 1;
      out.unfundedMinor += j.escrowMinor;
    }
  }
  return out;
}
