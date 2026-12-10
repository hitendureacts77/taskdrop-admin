/**
 * Words for the "How your admin works" page (/help). Plain language only; edit freely.
 * `need` says which jobs Sales never sees: 'money' (company money) and 'settings' (the Settings area) are
 * hidden from Sales (staff-roles.ts staffCanSee); 'all' is for everybody.
 */
import type { StaffRole } from './staff-roles.ts';

export type Need = 'all' | 'money' | 'settings';
export type Job = { job: string; how: string; path: string; who: string; need: Need };

export const JOBS: Job[] = [
  { job: 'Refund a customer', how: 'Before work has started: the whole price goes back by itself.', path: 'Tasks > open one > Cancel and refund', who: 'Admin, Finance', need: 'money' },
  { job: 'Send a worker their payout', how: 'Only one person sends payouts by hand. Agree who before you send any. Pay from the bank, then type the bank reference (UTR). Support and Viewer can look at the list, without bank details.', path: 'Payouts > Mark as sent', who: 'Admin, Finance', need: 'money' },
  { job: 'Decide a dispute', how: 'Read both sides, then pay the worker, give the money back or split it.', path: 'Disputes > open one > Your decision > Confirm decision', who: 'Admin, Finance', need: 'money' },
  { job: 'Stop a promotion', how: 'Ends it at once. Its money is not refunded.', path: 'Promotions > Stop on that row', who: 'Admin, Finance', need: 'money' },
  { job: 'Find a person by phone', how: 'Type the whole number or email.', path: 'People > Find by phone or email', who: 'Roles that may see contact details', need: 'all' },
  { job: 'Suspend a person, or let them back in', how: 'The box says exactly what happens to their tasks first.', path: 'People > open the person > Suspend (or Let them back in)', who: 'Admin, Support, Sales', need: 'all' },
  { job: 'Fix a wrong birth date', how: 'For someone locked out by the age check. Needs a reason, and they must be 18 or older.', path: 'People > Fix a wrong birth date (top of the page, or on their page)', who: 'Admin, Support', need: 'all' },
  { job: 'Answer a help request', how: 'Reply, add a private note, then Mark as resolved.', path: 'Help requests > open one > Reply', who: 'Admin, Support, Sales', need: 'all' },
  { job: 'Hide a bad review or message', how: 'Look at what was flagged, then decide.', path: 'Flagged content > open the flag > Hide this message (or Remove this review)', who: 'Admin, Support, Sales', need: 'all' },
  { job: 'Take down a copyright photo', how: 'It is hidden and the person is told.', path: 'Copyright notices > Take down the photo', who: 'Admin, Support, Sales', need: 'all' },
  { job: 'Pause all money', how: 'Stops every payment until you resume. Use in a real emergency only.', path: 'Settings > App switches > Pause all money', who: 'Admin', need: 'settings' },
  { job: 'Turn a feature on or off', how: 'City Hunt, Big Days, Together (tasks for more than one worker), repeating tasks, the Emergency button, reviews. Choose the place first: website, Android or iOS.', path: 'Settings > Web, Android & iOS > the switch', who: 'Admin', need: 'settings' },
  { job: 'Change the service fee or timing', how: 'The fee customers pay, the cancel fine, the days a customer has to approve.', path: 'Settings > Money & timing > Change', who: 'Admin', need: 'settings' },
  { job: 'Add a staff member or change their role', how: 'Pick the role carefully. Removing someone ends their access.', path: 'Settings > Team & access > Add admin (or the role next to a name)', who: 'Admin', need: 'settings' },
  { job: 'See who changed what', how: 'A record that cannot be edited.', path: 'Settings > Audit log', who: 'Everyone except Sales', need: 'settings' },
  { job: 'Check the money adds up', how: 'Open each line that does not add up and mark it explained with a reason.', path: 'Money check > Mark explained', who: 'Admin, Finance', need: 'money' },
];

type Part = { text: string; money?: boolean };
export type RoleRow = { role: string; change: Part[] };

/** What every role can look at; Sales gets the short version (no company money words). */
export const LOOK_ALL = 'Every role except Sales can look at every page. Settings can only be changed by Admin.';
export const LOOK_ALL_MONEY_NOTE = ' Sales does not see company money, Settings or business reports.';
export const LOOK_SALES = 'Sales can look at people, tasks, customers and leads.';

/** The five staff roles and what each can change (staff-roles.ts, and the area reports P, M, C, T). */
export const ROLE_ROWS: RoleRow[] = [
  { role: 'Admin', change: [{ text: 'Everything: people, settings, switches, the team, deleting accounts' }, { text: 'Refunds, disputes, payouts and promotions', money: true }] },
  { role: 'Finance', change: [{ text: 'Refunds, disputes, worker payouts, the money check, stopping a promotion', money: true }] },
  { role: 'Support', change: [{ text: 'Help requests, notes and tags, warn and suspend, flagged content, copyright, birth dates, saved replies, the feedback board, skills and categories' }] },
  { role: 'Sales', change: [{ text: 'The same as Support, except fixing a birth date' }] },
  { role: 'Viewer', change: [{ text: 'Nothing. Can only mark their own alerts as read' }] },
];

export type Situation = { when: string; answers: { text: string; money?: boolean }[] };

/** From the five-question tables in the area reports. */
export const SITUATIONS: Situation[] = [
  {
    when: 'You stop half-way',
    answers: [
      { text: 'Every button does all of its job or none of it. Closing a box before you confirm changes nothing.' },
      { text: 'A refund or a decision is saved in one go, so there is never a half-refunded task.', money: true },
    ],
  },
  {
    when: 'The customer or worker acts at the same moment',
    answers: [
      { text: 'If you cancel and the customer pays at that very moment, the payment is returned by itself.', money: true },
      { text: 'If you suspend someone while they work, their open offers are removed and any started task goes to Disputes with the money held.' },
      { text: 'A new message from a person re-opens a help request you just resolved.' },
    ],
  },
  {
    when: 'Two staff act at the same time',
    answers: [
      { text: 'For a refund or a dispute, the first decision counts. The second person is told someone already decided, and nothing moves twice.', money: true },
      { text: 'For a setting or a switch, the last save wins. Both are in the audit log.' },
      { text: 'Two replies to one help request both go out; the request shows who owns it.' },
    ],
  },
  {
    when: 'Nobody does anything',
    answers: [
      { text: 'Disputes have no timer. The money stays held until a person decides, so check Disputes every day.', money: true },
      { text: 'If a customer does not answer for 3 days after work is done, the worker is paid automatically.', money: true },
      { text: 'A suspension never ends by itself. Help requests and flagged content wait in Needs you and turn red when late.' },
      { text: 'A copyright takedown stays down until someone restores it after the waiting date.' },
    ],
  },
];

export const WORDS: { word: string; means: string; money?: boolean }[] = [
  { word: 'Task', means: 'A piece of work that a customer posts for someone to do.' },
  { word: 'Offer', means: 'A worker’s price and message to the customer.' },
  { word: 'Worker', means: 'The person who does the task and gets paid.' },
  { word: 'Customer', means: 'The person who posts the task and pays for it.' },
  { word: 'Held money (TaskDrop Guarantee)', means: 'Paid in before work starts and kept safe by TaskDrop until it is approved, then released to the worker.', money: true },
  { word: 'Payout', means: 'The worker’s share, sent to their bank or UPI once it is released.', money: true },
  { word: 'Refund', means: 'Held money going back, for example when a task is cancelled before it starts.', money: true },
  { word: 'Dispute', means: 'The two sides disagree. The money stays held until staff decide.', money: true },
];

/** Whether a role is kept away from a part of the admin (Sales never sees company money or Settings). */
export function hiddenFrom(role: StaffRole, need: Need): boolean {
  return role === 'sales' && need !== 'all';
}
