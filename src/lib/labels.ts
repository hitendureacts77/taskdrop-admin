/**
 * Plain-language names for database states. Shared by server and client code,
 * so nothing here may import server-only modules.
 */

import { inr } from './format.ts';

export type Tone = 'green' | 'gold' | 'blue' | 'red' | 'grey';

export const TASK_STATUS: Record<string, { label: string; tone: Tone; hint: string }> = {
  OPEN: { label: 'Getting quotes', tone: 'grey', hint: 'Posted. Workers are sending prices; nobody is hired yet.' },
  LOCKED: { label: 'Worker hired', tone: 'blue', hint: 'The customer picked a worker. Work has not started.' },
  TASK_STARTED: { label: 'In progress', tone: 'blue', hint: 'The worker has started.' },
  OVERDUE: { label: 'Running late', tone: 'red', hint: 'Past the agreed time and not marked done.' },
  WORK_DONE: { label: "Waiting for the customer's OK", tone: 'gold', hint: 'The worker says it is done. The customer has to approve.' },
  REVISION_REQUESTED: { label: 'Changes asked', tone: 'gold', hint: 'The customer asked the worker to fix something.' },
  COMPLETED: { label: 'Finished', tone: 'green', hint: 'Approved. The worker was paid and TaskDrop took its share.' },
  AUTO_COMPLETED: { label: 'Finished (auto)', tone: 'green', hint: 'The customer did not reply in time, so the money was released on its own.' },
  CANCELLED: { label: 'Cancelled', tone: 'grey', hint: 'Called off.' },
  DISPUTED: { label: 'Disputed', tone: 'red', hint: 'Customer and worker disagree. Money is frozen until an admin decides.' },
};

export function taskStatus(status: string) {
  return TASK_STATUS[status] ?? { label: status, tone: 'grey' as Tone, hint: '' };
}

/**
 * When an admin decided a dispute (the Plan B hold's release key starts "dispute:"), what the job header should say
 * instead of the plain "Finished" hint, and the pill beside the money card (test report B6). null when no admin
 * decided, so the header keeps taskStatus(...).hint.
 */
export function disputeOutcome(
  hold: { status: string; releaseKey: string | null; releaseMinor: number | null; refundMinor: number | null; workerShareMinor: number; chargedMinor: number } | null,
  names: { worker: string | null; poster: string },
  job?: { status: string; disputed: boolean },
): { pill: string; hint: string } | null {
  const worker = names.worker ?? 'The worker';
  const poster = names.poster;
  if (!hold?.releaseKey?.startsWith('dispute:')) {
    // "Pay the worker" and "Refund" reuse the normal release and refund keys: a job that had a dispute and has left
    // the Disputed state got there by an admin's decision (only an admin moves a disputed job on).
    if (!job?.disputed) return null;
    if (job.status === 'COMPLETED' || job.status === 'AUTO_COMPLETED') {
      const asked = hold?.status === 'release_asked';
      const paid = hold ? ` ${asked ? 'is being paid' : 'was paid'} ${inr(hold.releaseMinor ?? hold.workerShareMinor)}` : ' was paid';
      return { pill: 'Decided by an admin', hint: `An admin decided the work stands: ${worker}${paid}. ${poster} ${asked ? 'gets' : 'got'} nothing back.` };
    }
    if (job.status === 'CANCELLED' && hold && (hold.status === 'refunded' || hold.status === 'refund_asked')) {
      const asked = hold.status === 'refund_asked';
      return { pill: 'Refunded by an admin', hint: `An admin refunded ${poster}: ${inr(hold.refundMinor ?? hold.chargedMinor)} ${asked ? 'is going' : 'went'} back. ${worker} ${asked ? 'gets' : 'got'} nothing.` };
    }
    return null;
  }
  const toWorker = inr(hold.releaseMinor ?? hold.workerShareMinor);
  const toPoster = inr(hold.refundMinor ?? hold.chargedMinor);
  switch (hold.status) {
    case 'split':
      return { pill: 'Split by an admin', hint: `An admin split the money: ${worker} got ${inr(hold.releaseMinor ?? 0)}, ${poster} got ${inr(hold.refundMinor ?? 0)} back.` };
    case 'split_asked':
      return { pill: 'Split by an admin', hint: `An admin split the money: ${worker} gets ${inr(hold.releaseMinor ?? 0)}, ${poster} gets ${inr(hold.refundMinor ?? 0)} back (being sent).` };
    case 'released':
      return { pill: 'Decided by an admin', hint: `An admin decided the work stands: ${worker} was paid ${toWorker}. ${poster} got nothing back.` };
    case 'release_asked':
      return { pill: 'Decided by an admin', hint: `An admin decided the work stands: ${worker} is being paid ${toWorker}. ${poster} gets nothing back.` };
    case 'refunded':
      return { pill: 'Refunded by an admin', hint: `An admin refunded ${poster}: ${toPoster} went back. ${worker} got nothing.` };
    case 'refund_asked':
      return { pill: 'Refunded by an admin', hint: `An admin refunded ${poster}: ${toPoster} is going back. ${worker} gets nothing.` };
    default:
      return { pill: 'Decided by an admin', hint: 'An admin decided the dispute.' };
  }
}

export const LEDGER_KIND: Record<string, { label: string; short: string; tone: Tone; hint: string }> = {
  worker_commission: { label: 'Commission', short: 'Commission', tone: 'green', hint: "TaskDrop's cut of the task price, taken when a task is approved." },
  poster_fee: { label: 'Service fee', short: 'Service fee', tone: 'blue', hint: 'The small extra a customer pays on top of the task price.' },
  ad_revenue: { label: 'Promotions', short: 'Promotion', tone: 'gold', hint: 'Customers paying to show their task higher.' },
  adjustment: { label: 'Corrections', short: 'Correction', tone: 'grey', hint: 'A manual fix to the books.' },
};

export function ledgerKind(kind: string) {
  return LEDGER_KIND[kind] ?? { label: kind, short: kind, tone: 'grey' as Tone, hint: '' };
}

export const TICKET_STATUS: Record<string, { label: string; tone: Tone }> = {
  waiting: { label: 'Waiting for a reply', tone: 'gold' },
  answered: { label: 'Answered', tone: 'blue' },
  resolved: { label: 'Resolved', tone: 'green' },
};

export const PROMOTION_STATUS: Record<string, { label: string; tone: Tone }> = {
  pending: { label: 'Not paid yet', tone: 'grey' },
  active: { label: 'Showing now', tone: 'green' },
  expired: { label: 'Finished', tone: 'blue' },
  cancelled: { label: 'Cancelled', tone: 'grey' },
};

export function initials(name: string | null | undefined): string {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  return ((parts[0]![0] ?? '') + (parts.length > 1 ? parts[parts.length - 1]![0] ?? '' : '')).toUpperCase();
}

/** Chart colours: TaskDrop jade for its own money, blue and gold for the other two sources, grey for comparisons. */
export const CHART_COLORS = {
  total: '#0E8F72',
  commission: '#0E8F72',
  fee: '#2F5BEA',
  promotions: '#E0A85A',
  previous: '#8A8A8A',
  escrow: '#9A6A1F',
};
