import * as v2 from '@/components/v2/ui';
import { type Tone as OldTone } from '@/lib/labels';

/** Today's label tones in the v2 colour words (jade = customer, blue = worker, gold = held money). */
export const TONE: Record<OldTone, v2.Tone> = { green: 'ok', blue: 'earn', gold: 'wait', red: 'danger', grey: 'mut' };

/** What each delete blocker means for the admin (same words as today's DeleteAccountCard). */
export const BLOCKER_FOR_ADMIN: Record<string, (first: string) => string> = {
  ADMIN: (f) => `${f} is an admin. Remove the admin role first.`,
  BALANCE: (f) => `${f} still has money held for them. Let it be paid out or settled first.`,
  CLEARING: (f) => `Some of ${f}’s earnings are still on their way to them.`,
  PAYOUT: (f) => `A payment is still on its way to ${f}.`,
  TASKS_ACTIVE: (f) => `A task ${f} posted is in progress or in dispute.`,
  TASKS_FUNDED: (f) => `An open task ${f} posted is already paid for. Cancel it so the money goes back to them.`,
  WORK_ACTIVE: (f) => `${f} is working on a task right now.`,
  PROMOTION: (f) => `A promotion of ${f}’s is still running or not settled yet.`,
  PAYMENT_PENDING: (f) => `A payment ${f} started in the last hour is still going through.`,
  // Plan B holds: the database's own sentence for these speaks to the person ("your jobs", "write to Help & support").
  HOLD_FAILED: (f) => `A payment on one of ${f}’s tasks did not go through. Finish it under Money first, then delete the account.`,
  HOLD_TO_YOU: (f) => `Money is on its way to ${f}. Wait until it arrives.`,
  HOLD_MOVING: (f) => `A payment on one of ${f}’s tasks is still being settled. Try again once it is done.`,
  HOLD_HELD: (f) => `Money is held for a task of ${f}’s that is not finished. Let the task finish or cancel it first.`,
  HOLD_PAYING: (f) => `A payment on one of ${f}’s tasks is still going through. Try again in a little while.`,
};

export const PLATFORM_LABEL: Record<string, string> = { android: 'Android', ios: 'iPhone / iPad', web: 'Web browser', windows: 'Windows', macos: 'Mac' };
