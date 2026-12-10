/**
 * The "?" help on every admin page (plan task 1.41 W): three plain lines per page, keyed by route.
 * Edit the words here; nothing else needs to change. page-help.test.ts fails when a page has no text.
 *
 *   what = what the page is for
 *   todo = what usually needs doing here
 *   who  = who can change things (roles: Admin, Finance, Support, Sales, Viewer; see staff-roles.ts)
 * The dashboard ("/") has no text yet; its "?" goes straight to the "How your admin works" page.
 */
export type PageHelp = { what: string; todo: string; who: string };

const MONEY = 'Admin and Finance can change things. Support and Viewer can look. Sales cannot open this page.';
const PEOPLE = 'Admin, Support and Sales can change things. Finance and Viewer can look.';
const ADMIN_ONLY = 'Only a full Admin can do this. Everyone else can look.';

export const PAGE_HELP: Record<string, PageHelp> = {
  '/needs-you': {
    what: 'Everything waiting for a person on the team, oldest and most late first.',
    todo: 'Open the first one and do it on its own page. It then leaves this list. Late ones turn red.',
    who: 'Everyone sees what their role may act on. Sales does not see money items.',
  },
  '/money': {
    what: 'What TaskDrop earned, what is held for tasks in progress, and the payments that went out.',
    todo: 'Check the held total looks right. If a payment failed, press Retry now on it.',
    who: MONEY,
  },
  '/money/entries': {
    what: 'Every money line, newest first: earnings, held payments and refunds.',
    todo: 'Filter by dates or type, and download the list as a spreadsheet for your accountant.',
    who: 'Read only. Admin, Finance, Support and Viewer can look. Sales does not see money pages.',
  },
  '/payouts': {
    what: 'The share each worker has earned, waiting for TaskDrop to send it to them.',
    todo: 'Send it by bank or UPI, then press Mark as sent with the payment reference. If it bounced, choose Mark as failed.',
    who: 'Admin and Finance can do this. Others can look but never see bank details.',
  },
  '/refunds': {
    what: 'Old card payments, from before pay per task, that still owe the customer money.',
    todo: 'Press Send refund and type the amount to confirm. New ones are done from the task page.',
    who: MONEY,
  },
  '/disputes': {
    what: 'Tasks where the customer and the worker disagree. Their money stays held until someone decides.',
    todo: 'Open the task, read both sides and press Your decision: pay the worker, refund the customer, or split.',
    who: MONEY,
  },
  '/money/reconcile': {
    what: 'A nightly check that the books add up. Anything that does not is listed here.',
    todo: 'Open each one, find out why, and press Mark explained with a reason. Nothing is paid or refunded.',
    who: MONEY,
  },
  '/promotions': {
    what: 'Tasks that customers paid to show higher up, and how they are doing.',
    todo: 'Stop a promotion that is misleading. Promotion money is never refunded.',
    who: MONEY,
  },
  '/tasks': {
    what: 'Every task on TaskDrop and where it stands: open, hired, in progress, finished, disputed.',
    todo: 'Search or filter, then open one. The Overdue and Disputed filters show the ones that need a look.',
    who: 'Everyone can look. Money details are hidden from Sales. Changes are on the task page.',
  },
  '/tasks/[id]': {
    what: 'One task from start to finish: who asked, who offered, the chat photos, the money and the timeline.',
    todo: 'Cancel and refund before work starts, decide a dispute, hide it or change its category.',
    who: 'Admin and Finance handle money. Admin, Support and Sales can hide it. Viewer can only look.',
  },
  '/users': {
    what: 'Everyone with a TaskDrop account: customers and workers.',
    todo: 'Find a person by name, or by their whole phone number or email, and open them. Fix a wrong birth date if someone is locked out.',
    who: PEOPLE,
  },
  '/users/[id]': {
    what: 'One person: their tasks, reviews, notes, tags and any suspension.',
    todo: 'Add a note, warn, suspend or let them back in. Delete the account only when asked and there is nothing in progress.',
    who: 'Admin, Support and Sales can warn and suspend. Deleting an account is for full Admins only. Support can also fix birth dates.',
  },
  '/devices': {
    what: 'The phones and browsers people sign in from, and how they signed in.',
    todo: 'Look here when someone says they cannot sign in. Nothing to change on this page.',
    who: 'Read only for every role.',
  },
  '/support': {
    what: 'Help requests that customers and workers wrote to TaskDrop.',
    todo: 'Answer the oldest first. Anything waiting over 24 hours is past our promise.',
    who: PEOPLE,
  },
  '/support/[id]': {
    what: 'One help request and everything said so far.',
    todo: 'Write a reply (use a saved reply to go faster), add a private note for the team, then Mark as resolved.',
    who: PEOPLE,
  },
  '/support/replies': {
    what: 'Ready-made answers you can drop into a reply.',
    todo: 'Add a reply for any question you answer often, or fix the words of one.',
    who: PEOPLE,
  },
  '/reports-queue': {
    what: 'Things people flagged as wrong: a person, a task, a chat message or a review.',
    todo: 'Open the flag, look at the content, then hide it, warn the person, or dismiss the flag.',
    who: PEOPLE,
  },
  '/copyright': {
    what: 'Notices from people who say a photo on TaskDrop is theirs.',
    todo: 'Take it down if the notice is fair, or reject it. If the owner objects, wait for the date shown, then restore.',
    who: PEOPLE,
  },
  '/alerts': {
    what: 'Automatic warnings for the team: failed money moves, new help requests, problems.',
    todo: 'Open new ones and mark them read. This only changes what you see, not your colleagues.',
    who: 'Every role, Viewer included, for their own alerts.',
  },
  '/feedback': {
    what: 'The public Ideas and feedback board where people suggest things.',
    todo: 'Reply, set a status (planned, done), or hide a post or comment that breaks the rules.',
    who: PEOPLE,
  },
  '/catalog': {
    what: 'The skills and categories people choose from when posting or offering.',
    todo: 'Rename a wrong one, hide one that should not show, or remove a bad phrase.',
    who: PEOPLE,
  },
  '/crm': {
    what: 'Customer hub: your people, notes, tags and follow-ups in one place.',
    todo: 'Work through today’s follow-ups, then look at who has gone quiet.',
    who: PEOPLE,
  },
  '/crm/tasks': {
    what: 'Follow-ups you or the team set on people, and where each one stands.',
    todo: 'Do the ones due today, mark them done, or move them on.',
    who: PEOPLE,
  },
  '/crm/leads': {
    what: 'People who may want to use TaskDrop but have not signed up yet.',
    todo: 'Add a lead, update how it went, or download the list.',
    who: PEOPLE,
  },
  '/crm/segments': {
    what: 'Groups of people picked by a rule, for example customers who posted this month.',
    todo: 'Open a group to see who is in it, or download it for a message.',
    who: PEOPLE,
  },
  '/crm/messages': {
    what: 'Messages sent to a whole group of people at once.',
    todo: 'Pick a group, write it, check the preview, then send. Once sent, it cannot be taken back.',
    who: PEOPLE,
  },
  '/reports': {
    what: 'How the business is doing: sign-ups, tasks, earnings, promotions.',
    todo: 'Pick a date range and look for what moved. Download a spreadsheet if you need it.',
    who: 'Read only. Sales does not see this page.',
  },
  '/team/performance': {
    what: 'What each person on the team did lately: replies, decisions, refunds.',
    todo: 'Use it to see who needs help. Nothing to change here.',
    who: 'A full Admin sees everyone. Everyone else sees only their own row.',
  },
  '/settings/team': {
    what: 'Who works on the admin and what each person may do.',
    todo: 'Add a staff member, change a role, remove access, or sign everyone else out.',
    who: ADMIN_ONLY,
  },
  '/settings': {
    what: 'The numbers TaskDrop runs on: service fee, cancel fine, days to approve, limits for new accounts.',
    todo: 'Press Change only when you mean it: type the word to confirm and give a reason.',
    who: ADMIN_ONLY,
  },
  '/settings/switches': {
    what: 'Big on and off switches for the whole app, like Pause all money.',
    todo: 'Flip one only in a real emergency. Each change is saved in the history with your reason.',
    who: ADMIN_ONLY,
  },
  '/settings/rules': {
    what: 'Automatic follow-up rules, for example "message a customer who has not posted in 30 days".',
    todo: 'Add a rule, turn one off, or fix its words.',
    who: ADMIN_ONLY,
  },
  '/settings/controls': {
    what: 'Switches for each place people use TaskDrop (website, Android, iOS): new features, sign-in methods, maintenance, minimum app version.',
    todo: 'Turn a feature on or off for one place, or put up a maintenance message.',
    who: ADMIN_ONLY,
  },
  '/settings/replies': {
    what: 'Ready-made answers for help requests (same list as Help requests > Saved replies).',
    todo: 'Add or edit a saved reply.',
    who: PEOPLE,
  },
  '/settings/integrations': {
    what: 'The outside services TaskDrop depends on and whether each one is connected.',
    todo: 'Look only. If one shows a problem, tell your developer.',
    who: 'Read only. Sales does not see this page.',
  },
  '/settings/health': {
    what: 'Whether TaskDrop itself is running well: the app, its background jobs that run on a timer, and errors.',
    todo: 'Look only. If something is red for a long time, tell your developer.',
    who: 'Read only. Sales does not see this page.',
  },
  '/settings/audit': {
    what: 'A record of who changed what, and when. Nothing here can be edited.',
    todo: 'Search it when you need to know who did something. Download it if asked.',
    who: 'Read only. Sales does not see this page.',
  },
  '/security': {
    what: 'Your own sign-in: how long you stay signed in and whether a code is asked for money actions.',
    todo: 'Sign out everywhere if you lost a device. Enter your code if money actions are locked.',
    who: 'Every role, for their own account only.',
  },
  '/search': {
    what: 'Search results across people, tasks and help requests.',
    todo: 'Pick the right result. Use the search box at the top to try other words.',
    who: 'Read only. Everyone sees only what their role may see.',
  },
  '/help': {
    what: 'This page explains your admin in plain words.',
    todo: 'Find the job you need, follow the clicks, and check who may do it.',
    who: 'Open to every role.',
  },
};

/** The help for a page path, or null (the dashboard has none yet). /users/abc and /tasks/abc share one text. */
export function helpFor(pathname: string): PageHelp | null {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  if (PAGE_HELP[path]) return PAGE_HELP[path]!;
  const cut = path.lastIndexOf('/');
  const generic = cut > 0 ? `${path.slice(0, cut)}/[id]` : '';
  return PAGE_HELP[generic] ?? null;
}
