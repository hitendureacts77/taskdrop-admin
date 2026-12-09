# Admin end to end: final report (plan task 1.41)

Written 9 Dec 2026 for the owner. Plain words. PR numbers only in the "Where it is" columns and the appendix.

## 1. In one minute

- We went through every admin page, every button and every role (Admin, Finance, Support, Sales, Viewer), in the panel and in the database, in four areas plus a words and help pass.
- You can now do every job from admin in plain words, and each job is drawn below with "what if nobody acts" and "what if two staff act at once".
- Real holes found and fixed: Sales could lift the age check and see all held money, Viewer and Finance could download people lists, Payouts could not be opened, and the dashboard crashed 30 to 60 minutes after sign-in (all fixed; the dashboard fix was checked live after the deploy).
- Wrong words fixed: money screens still described the old money flow and a promotion box promised a refund that never happens. About 250 wording fixes, a "?" on every page and a new page "How your admin works".
- A walk-through as the owner (Admin role) on admin.taskdrop.in: all 37 pages load, no error text.
- 40 problems were logged: 27 fixed, 1 decided, 12 still open (mostly small, section 5). 19 decisions are waiting for you (section 6, also alone in its own file).

## 2. What you can control now

Roles: Admin does everything. Finance does money. Support and Sales work with people. Viewer only looks. Sales never sees company money.

### People

| Area | What you can do | Where to click | Who can do it |
|---|---|---|---|
| People | Find and open a person | People, Search | All staff (Finance and Viewer see less) |
| People | Download the people list | People > Download | Admin, Support, Sales |
| People | Verify, warn, tag, add a note | People > open the person | Admin, Support, Sales |
| People | Suspend or let back in | People > open the person > Suspend | Admin, Support, Sales |
| People | Delete an account | People > open the person > Delete | Admin only |
| People | Fix a wrong birth date | People > Fix a wrong birth date | Admin, Support |
| People | Lift an age refusal (no button yet, database only) | Not on screen | Admin, Support |
| Safety | Review, hide or dismiss reported content | Flagged content | Admin, Support, Sales |
| Safety | Take down, reject, restore a copyright notice | Copyright notices | Admin, Support, Sales |
| Support | Reply to and resolve a help request | Help requests > open one | Admin, Support, Sales |
| Support | Assign, set priority, internal note, reopen | Help requests > open one | Admin, Support, Sales |
| Support | Keep ready-made replies | Help requests > Replies | Admin, Support, Sales |
| Community | Change status, hide or reply on the feedback board | Feedback | Admin, Support, Sales |
| Community | Rename, hide or remove a catalog phrase | Catalog | Admin, Support, Sales |
| Look-up | See devices and sign-ins | Devices | All staff (read only) |

### Money and tasks

| Area | What you can do | Where to click | Who can do it |
|---|---|---|---|
| Tasks | See every task and its story | Tasks | All staff (money hidden from Sales) |
| Tasks | Cancel a task before work starts, full refund | Tasks > open one > Cancel and refund | Admin, Finance |
| Tasks | Hide or show a task, change its category | Tasks > open one | Admin, Support, Sales |
| Tasks | Cancel an Overdue task with full refund (not possible yet, decision 1) | Not on screen | Nobody |
| Tasks | Reopen a hired task for new offers (not possible yet, decision 2) | Not on screen | Nobody |
| Disputes | See disputes waiting and the money frozen | Disputes | Admin, Finance (others see the list) |
| Disputes | Decide: pay worker, refund customer, or split | Disputes > open one > Your decision | Admin, Finance |
| Money | See money held, earnings and entries | Money, Money entries | Admin, Finance, Support, Viewer (not Sales) |
| Money | Download money lists (every download is logged) | Money, Reports | Not Sales |
| Money | Retry a failed money move | Money > Pay per task moves > Retry now | Admin, Finance |
| Money | Send an old card refund | Refunds > Send refund | Admin, Finance |
| Money | Mark a money-check line as explained | Money check | Admin, Finance |
| Promotions | Stop a promotion (promotion money is never refunded) | Promotions > Stop | Admin, Finance |
| Reports | Business reports, funnel, retention | Reports | Not Sales |
| Payouts | Mark a worker payout sent or failed | Payouts | Admin, Finance |

### App controls and growth

| Area | What you can do | Where to click | Who can do it |
|---|---|---|---|
| Switches | Maintenance mode and message, per place | Settings > Web, Android & iOS | Admin |
| Switches | Minimum app version, update link, banner | Settings > Web, Android & iOS | Admin |
| Switches | Sign-up and sign-in methods | Settings > Web, Android & iOS | Admin |
| Switches | Posting, offers, promotions, chat photos | Settings > Web, Android & iOS | Admin |
| Switches | Require a confirmed phone | Settings > Web, Android & iOS | Admin |
| Switches | City Hunt on or off | Settings > Web, Android & iOS | Admin |
| Switches | Big Days planner on or off | Settings > Web, Android & iOS | Admin |
| Switches | Tasks for more than one worker on or off | Settings > Web, Android & iOS | Admin |
| Switches | Repeating tasks on or off | Settings > Web, Android & iOS | Admin |
| Switches | Emergency button on or off | Settings > Web, Android & iOS | Admin |
| Switches | Reviews (writing new ones) on or off | Settings > Web, Android & iOS | Admin |
| Switches | Launch areas and their message | Settings > Web, Android & iOS | Admin |
| Switches | Walkthrough video link | Settings > Web, Android & iOS | Admin |
| Switches | Developer sign-in (any phone number signs in) | Settings > App switches | Admin |
| Switches | Pause all money | Settings > App switches > Pause all money | Admin |
| Switches | AI helper, its limits, a blocked person, AI chat checks | Settings > App switches | Admin |
| Switches | Nearby task alerts | Settings > App switches | Admin |
| Money settings | Service fee, cancel fine, days to approve, new-account and promotion limits | Settings > Money & timing > Change | Admin |
| Money settings | Worker commission, longest video, money provider (read only) | Settings > Money & timing, App switches | Nobody (see only) |
| Customers | Notes, tags, follow-ups, owners | Customers, Follow-ups | Admin, Support, Sales |
| Customers | Add and edit leads | Leads | Admin, Support, Sales |
| Customers | Download people or leads lists | Segments, Leads > Download | Admin, Support, Sales |
| Customers | Send a message to an audience (up to 5,000, cannot be unsent) | Segments > Message them > Messages | Admin, Support, Sales |
| Customers | Automatic follow-up rules | Settings > Rules | Admin |

### Today, team, alerts and payouts

| Area | What you can do | Where to click | Who can do it |
|---|---|---|---|
| Today | See what needs you today, most late first (refunds, disputes, help, copyright, flagged content, payouts) | Needs you, Dashboard | All staff (money items not for Sales) |
| Today | Sidebar badges for work waiting | Sidebar | All staff (money badges not for Sales) |
| Alerts | Mark team alerts read or unread for yourself | Alerts | Every role |
| Team | See what each person did | Team performance | Admin sees everyone; others see own row |
| Team | Add or remove staff, change a role, end all sessions | Settings > Team & access | Admin only |
| Team | See who changed what, download the log | Settings > Audit log | Not Sales |
| Health | System health and integrations | Settings > System health, Integrations | Not Sales (read only) |
| Security | Own sign-in, idle sign-out (30 minutes), sign out everywhere | My security | Everyone, for themselves |
| Security | Authenticator code (off on the test copy, on at release) | My security, App switches | See only here |
| Help | "?" on every page and the page How your admin works | Top bar "?", account menu | All roles |

## 3. The flows, drawn

### Refund a customer (cancel before work starts)

```mermaid
flowchart LR
  A[Open the task] --> B[Cancel and refund]
  B --> C[Box shows the amount and who is told]
  C --> D[Write why]
  D --> E[Task cancelled, promotion stopped, both told]
  E --> F[Refund goes back by itself]
```

- If nobody acts: the money stays held until work starts or someone cancels.
- If two staff act at once: the second press is refused ("already closed"); nothing moves twice.

### Decide a dispute

```mermaid
flowchart LR
  A[Customer or worker reports a problem] --> B[Money frozen, alert, Needs you]
  B --> C[Read both sides]
  C --> D{Your decision}
  D --> E[Pay the worker]
  D --> F[Refund the customer]
  D --> G[Split]
  E --> H[Both told with the reason]
  F --> H
  G --> H
```

- If nobody acts: it sits in Needs you; after 48 hours it is marked late (the one-time team alert waits for decision 3).
- If two staff act at once: the first decision wins; the second sees "Someone already decided this one".

### Pay a worker by hand

```mermaid
flowchart LR
  A[Task done and approved] --> B[Worker's share added to Payouts]
  B --> C[Send the money from TaskDrop's bank]
  C --> D{Did it go?}
  D --> E[Mark as sent]
  D --> F[Mark as failed]
```

- If nobody acts: a due or failed payout shows in Needs you and the Payouts badge; late after 24 hours (decision 5).
- If two staff act at once: checked in the database (9 Dec): the payout row is locked, so it is marked paid once and the second press changes nothing. The real risk is outside the app: two people could each send the bank transfer by hand. Agree who sends payouts (one person, or Finance only) until RazorpayX sends them automatically.

### Suspend a person

```mermaid
flowchart LR
  A[Open the person] --> B[Suspend]
  B --> C[Box lists what happens]
  C --> D[Signed out, offers removed]
  D --> E[Their tasks handled, money held]
```

- If nobody acts: a suspension has no timer; it stays until someone lets the person back in.
- If two staff act at once: the second finds it already suspended and says so; one record only.

### Fix a wrong birth date (age gate)

```mermaid
flowchart LR
  A[Person refused at sign-up] --> B[Support opens Fix a wrong birth date]
  B --> C[Write why, must be 18 or over]
  C --> D[Person let in, told, logged]
  D --> E[Next sign-in passes]
```

- If nobody acts: the person stays locked out; they can still write to Help and support.
- If two staff act at once: the same fix twice is harmless.

### Switch a feature off or on

```mermaid
flowchart LR
  A[Settings > Web, Android and iOS] --> B[Read what changes and who notices]
  B --> C[Click the switch, write why]
  C --> D[Saved and logged]
  D --> E[App obeys within about a minute]
  E --> F[Turn back on any time]
```

- If nobody acts: it stays off until someone turns it on (no timer); the page shows it and the history.
- If two staff act at once: the same value twice does nothing; opposite values: the last one wins, both are logged.

### Pause all money

```mermaid
flowchart LR
  A[Settings > App switches] --> B[Pause all money]
  B --> C[Type PAUSE]
  C --> D[Saved and logged]
  D --> E[Type RESUME to start again]
```

- If nobody acts: it stays paused until someone resumes (no timer, as for every switch). Use it for emergencies instead of a dispute switch.
- If two staff act at once: as for every switch, the last one wins and both are logged.

### Add a staff member or change a role

```mermaid
flowchart LR
  A[Settings > Team and access] --> B[Add admin or change role]
  B --> C[Type to confirm]
  C --> D[Database checks you are Admin]
  D --> E[Saved and logged]
  E --> F[Their next request uses the new role]
```

- If nobody acts: nothing changes; no half-done state.
- If two staff act at once: the last write wins and both are in the audit log.

## 4. What was found and fixed

"How bad": High = money or safety at risk, or something broken. Medium = wrong or risky but contained. Low = looks, words, tests.

| Problem | How bad | Fixed? | Where it is |
|---|---|---|---|
| Dashboard failed 30 to 60 minutes after every sign-in: money figures said "Admins only" because the idle check was shorter than the sign-in refresh | High | Yes, checked live | User PR [980](https://github.com/hitendureacts77/taskdrop/pull/980), admin PR [131](https://github.com/hitendureacts77/taskdrop-admin/pull/131) |
| Sales could lift the age check and set a birth date | High | Yes | User PR [970](https://github.com/hitendureacts77/taskdrop/pull/970), admin PR [126](https://github.com/hitendureacts77/taskdrop-admin/pull/126) |
| Lifting an age refusal left no log line | Medium | Yes | User PR [970](https://github.com/hitendureacts77/taskdrop/pull/970) |
| Sales could see all held money totals; wallet and payout totals showed silent zeros | High | Yes | User PR [964](https://github.com/hitendureacts77/taskdrop/pull/964), admin PR [122](https://github.com/hitendureacts77/taskdrop-admin/pull/122) |
| Payouts page could not be opened (an old redirect sent it to Money) | High | Yes | Admin PR [129](https://github.com/hitendureacts77/taskdrop-admin/pull/129) |
| Due or failed worker payouts showed nowhere (no badge, not in Needs you) | High | Yes | Admin PR [122](https://github.com/hitendureacts77/taskdrop-admin/pull/122) |
| Disputes page showed only 60 of 170 open disputes, so a new one could not be reached | High | Yes (past 200 it still needs paging) | Admin PR [127](https://github.com/hitendureacts77/taskdrop-admin/pull/127) |
| People and leads lists could be downloaded by Viewer and Finance | High | Yes, panel and database | User PR [969](https://github.com/hitendureacts77/taskdrop/pull/969), admin PRs [125](https://github.com/hitendureacts77/taskdrop-admin/pull/125), [126](https://github.com/hitendureacts77/taskdrop-admin/pull/126) |
| Promotion "Stop" box promised a refund that never happens | High | Yes | Admin PRs [127](https://github.com/hitendureacts77/taskdrop-admin/pull/127), [128](https://github.com/hitendureacts77/taskdrop-admin/pull/128) |
| Cancel and refund box had no amount and said the refund came from the Refunds page (risk of a second refund) | Medium | Yes | Admin PR [127](https://github.com/hitendureacts77/taskdrop-admin/pull/127) |
| Money screens described the old money flow (Razorpay holding money, worker paid to bank) | Medium | Yes | Admin PR [127](https://github.com/hitendureacts77/taskdrop-admin/pull/127) |
| Dispute box said the worker is paid to their bank; now says Payouts, sent by hand | Medium | Yes | Admin PR [127](https://github.com/hitendureacts77/taskdrop-admin/pull/127) |
| Suspend box said jobs and money "stay as they are", which was false | Medium | Yes | Admin PR [126](https://github.com/hitendureacts77/taskdrop-admin/pull/126) |
| Team performance showed every colleague's numbers to everyone | Medium | Yes | User PR [964](https://github.com/hitendureacts77/taskdrop/pull/964), admin PR [122](https://github.com/hitendureacts77/taskdrop-admin/pull/122) |
| Viewer could mark team alerts read for everyone | Medium | Yes (own marks only) | User PR [964](https://github.com/hitendureacts77/taskdrop/pull/964) |
| Alerts had one read state for the whole team; Sales saw an always empty page | Low | Yes | User PR [964](https://github.com/hitendureacts77/taskdrop/pull/964), admin PR [122](https://github.com/hitendureacts77/taskdrop-admin/pull/122) |
| Six features had no switch (City Hunt, Big Days, crew tasks, repeating tasks, Emergency button, reviews) | Medium | Yes | User PR [969](https://github.com/hitendureacts77/taskdrop/pull/969), admin PR [125](https://github.com/hitendureacts77/taskdrop-admin/pull/125) |
| Nothing reminded staff to restore material after the counter-notice wait | Medium | Yes | Admin PR [129](https://github.com/hitendureacts77/taskdrop-admin/pull/129) |
| Open flagged-content reports were not in Needs you | Medium | Yes | Admin PR [129](https://github.com/hitendureacts77/taskdrop-admin/pull/129) |
| Delete-account blocker texts spoke to the user; tech words on the person page | Low | Yes | Admin PR [126](https://github.com/hitendureacts77/taskdrop-admin/pull/126) |
| Two cards on App switches said "could not be read" for a signed-in Admin (same cause as the dashboard crash) | Medium | Yes | User PR [980](https://github.com/hitendureacts77/taskdrop/pull/980), admin PR [125](https://github.com/hitendureacts77/taskdrop-admin/pull/125) |
| "Longest video" looked editable but the server ignores it | Low | Yes (now read only) | Admin PR [125](https://github.com/hitendureacts77/taskdrop-admin/pull/125) |
| Ended features (top-ups, withdrawals, wallet rules) still looked live | Low | Yes (one plain line) | Admin PR [125](https://github.com/hitendureacts77/taskdrop-admin/pull/125) |
| Technical error text ("The database said...", setup steps) on money pages; "poster/job" words | Low | Yes, about 250 lines | Admin PRs [127](https://github.com/hitendureacts77/taskdrop-admin/pull/127), [132](https://github.com/hitendureacts77/taskdrop-admin/pull/132) |
| Dashboard tile fed by a dead setting; My security said "planned for later"; audit log used wallet words | Low | Yes | Admin PR [123](https://github.com/hitendureacts77/taskdrop-admin/pull/123) |
| Integrations and System health showed key names and raw errors | Low | Yes | Admin PR [132](https://github.com/hitendureacts77/taskdrop-admin/pull/132) |
| Test checks out of date or blocked (promotion stop, split, paid-task helper) | Low | Yes | Admin PR [127](https://github.com/hitendureacts77/taskdrop-admin/pull/127) |
| Admin cannot cancel an Overdue task with full refund | Medium | No | See section 5 |
| Admin cannot reopen a hired task for new offers | Medium | No | See section 5 |
| Money pages Money and Money entries still in the old look and old words | Low | No | See section 5 |
| Phone app still shows the six buttons when a switch is off | Low | No | See section 5 |
| Confirm boxes: the shared "money, who is told, undo" lines exist, not every box uses them yet | Low | Partly | Admin PR [123](https://github.com/hitendureacts77/taskdrop-admin/pull/123) |
| Migration deploy script skips a file numbered lower than the newest applied | Medium | No | See section 5 |
| Sales can read per-task held amount by direct database read (equals the public price) | Low | No | See section 5 |
| Support and Viewer get an error page on Payouts | Medium | No (decision 8) | See section 5 |
| Payouts: bank and UPI details shown to every money role with no "viewed" log; "Mark as sent" has no undo | Medium | No | See section 5 |
| Launch message stored in settings still says "jobs" | Low | No | See section 5 |
| Viewer can write a staff event line under their own name | Low | Decided: keep (decision 10) | See section 5 |
| Payment ids visible to Support and Viewer | Low | No (decision 4) | See section 5 |
| Disputes nobody decides: no alert after 48 hours | Medium | Partly (late mark yes, alert waits for decision 3) | See section 5 |

## 5. Left open

| Item | Why it is open |
|---|---|
| Cancel an Overdue task | Needs your yes (decision 1), then a small build. |
| Reopen for new offers | Needs your yes (decision 2); a small follow-up. |
| One-time team alert for late disputes | Waits for decision 3. |
| Money and Money entries in the new look | Old files were held back until you decide (decision 15). |
| Phone app buttons for the six switches | Needs an app update (decision 12); until then the server refuses politely. |
| Hide payment ids from Viewer | Your call (decision 4). |
| Support and Viewer on Payouts | Your call (decision 8); the list without bank details already exists. |
| Payouts details log and undo | Belongs to the payouts work, not done here. |
| Migration deploy script check | Needs a careful fix; nothing wrong today. |
| Per-task held amount readable by Sales | Low risk (same as the public price); not changed. |
| Stored launch message says "jobs" | It is a value you typed in settings; left for you. |
| Disputes list past 200 open | Still needs paging. |
| Last old words on dashboard, alerts and money pages | A follow-up PR is in progress. |
| Not clicked through yet | Phone width (375 px) read-through of the people and safety pages, and the "?" on a phone. The Admin walk-through covered all 37 pages in light and dark for the "?". |
| Notes, not problems | Old wallet tasks in dispute still settle to the old wallet by design. Test tasks may show failed refund moves for made-up payments. |

## 6. Your decisions

Each line: the question, the suggested answer in bold, and one line why. Reply "yes" or change any.

1. **Cancel an Overdue task with a full refund (worker is past the agreed date)?** **Yes.** The customer can already do this alone since 7 Dec; staff should be able to help the one who does not know how.
2. **Add "Reopen for new offers" (end the hire, refund anything paid, task gets offers again)?** **Yes, later, as a small follow-up.** It helps a customer whose worker vanished; today staff can only cancel the whole task.
3. **Disputes nobody decides: after 48 hours mark them late in Needs you and alert the team once?** **Yes.** The 48 hour promise to customers is only words today; the late mark is in Needs you, the one alert waits for your yes.
4. **Razorpay payment ids on Refunds, Disputes and Promotions: hide from Viewer, keep for Support?** **Yes.** Viewer cannot act there; Support needs them to answer customers.
5. **A worker payout shows as late in Needs you after 24 hours?** **Yes, 24 hours.** A worker waiting longer than a day is a trust problem.
6. **Viewer may mark alerts read for themselves?** **Yes.** It changes nothing for anyone else; each person has their own read marks.
7. **Turn the authenticator code on in production at release?** **Yes, as already planned for launch.** It is off on the test copy so testing stays easy.
8. **Support and Viewer see the Payouts list without bank details (only Admin and Finance see details)?** **Yes.** Today they get an error page; the list without details is safe and useful.
9. **Flagged content shows as late in Needs you after 24 hours?** **Yes, 24 hours.** Bad content should not sit longer than a day.
10. **Viewer keeps writing their own staff events (the real name is always on the line)?** **Keep.** It cannot blame anyone else, and the panel uses it to log downloads and contact views. (Area P suggested no; area T showed removing it would break that logging.)
11. **A switch for disputes (report a problem)?** **Agree: no switch.** While money is held, switching it off would leave customers no way to stop a release. Use "Pause all money" in an emergency.
12. **The phone app update for the six new switches goes in the next app update?** **Agree.** Until then phones still show the buttons, and the server refuses politely.
13. **Repeating tasks do not restart while repeats are switched off (the customer is told and can post again)?** **Agree.** Simple, and nothing is lost.
14. **The service fee is read when an offer is picked and again when paid. Leave as is?** **Agree, until a fee change is planned.** Then we check the amount shown at pick time equals the amount charged.
15. **Move the two old-look money pages (Money, Money entries) to the new look?** **Yes.** They still say "escrow", "poster" and "job"; this needs the old files edited, which was held back until you say.
16. **Switch production to the new admin look and retire the old look?** **Yes, at the next release.** The new look is the one that was checked end to end; keeping two means two sets of bugs.
17. **Sales may lift the age check?** **No (already done): Admin and Support only.** Sales could before; that was a safety gap.
18. **Who may download the people list?** **Admin, Support, Sales; not Viewer or Finance (already done).** They work with people; the other two do not need it.
19. **A counter-notice starts a visible 14-day timer in Needs you?** **Yes (already built).** Without it nothing reminds staff to restore the material on day 14.
20. **Who sends payouts by hand until RazorpayX does it?** **One named person (you, or Finance only).** The app records each payout once, but it cannot stop two people each sending the same bank transfer.
