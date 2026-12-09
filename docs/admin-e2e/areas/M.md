# Area M: jobs, disputes, money (plan task 1.41)

Written 9 Dec 2026 by the area M session. Pages: `/tasks`, `/tasks/[id]`, `/disputes`, `/money`, `/money/entries`,
`/money/reconcile`, `/refunds`, `/promotions`, `/reports`. Not `/payouts` (see "For the payouts work").

**Short version.** The database side of money is sound: every money action is one locked transaction, refuses
Support, Sales and Viewer in the database (proof below), writes an audit row, and cannot pay or refund twice. What
was wrong was on the admin screens: they still described the old money flow (Razorpay holding the money, the worker
paid straight to the bank, refunds "from the Refunds page", promotion refunds that no longer happen), and some showed
tech words. Those are fixed. No migration was needed; migration numbers 354-357 are unused and free.

## 1. How money works now (what the screens must say)

Current Plan B (user repo migration 341, `docs/design/plan-b-money/DESIGN.md`), one hold per paid job (`task_holds`):

- The customer pays the agreed price + 3% service fee by Razorpay. With provider **`taskdrop_account`** (the
  current plan) the payment settles in **TaskDrop's own bank account**. With **`razorpay_route`** ("Razorpay Plan B")
  Razorpay holds it. On staging the provider is **`simulated`** (no real money).
- On approval (or a dispute decided for the worker, or 3 days with no answer) the hold is **released**. With
  `taskdrop_account` that adds a row to **Payouts** and staff send the worker's share by hand (UTR); with Route,
  Razorpay sends it.
- On cancel before work starts, or a dispute decided for the customer, the hold is **refunded** in full by Razorpay,
  by itself. A late payment for a hire that already ended is refunded by itself too (`plan_b_mark_paid`).
- Promotion money is **never refunded**, a staff stop included (owner, 3 Dec, migration 309).
- Older jobs paid by card before pay per task use the old escrow refund (Refunds page). Old wallet jobs in dispute
  are still settled to the old wallet balance on purpose (migration 339 keeps that path).

The admin now says this per provider through one helper, `moneyPlace()` in `src/lib/money-calc.ts` (unit-tested).

## 2. Control map rows (area M)

| Thing | Where admin sees it | Where admin changes it | Undo? | Who (panel + database) | Status |
|---|---|---|---|---|---|
| Every job and its state | `/tasks` (11 filters incl. Overdue, Disputed, Money held), search | none | n/a | all see; money hidden from Sales | Covered |
| One job's story, money, photos | `/tasks/[id]` (timeline, quotes, money card, "Where the money is now") | below | n/a | all see; money hidden from Sales | Covered (words fixed, M3) |
| Cancel a job before work starts, full refund | `/tasks/[id]` "Cancel this job" | Cancel and refund (tier 2, reason) | No (money moves) | Admin, Finance; DB `assert_money_staff` | Covered (box fixed M5, e2e added M10) |
| Cancel a late job (worker past the agreed date) with full refund | job page shows Overdue | **none** (customer can do it free since 335) | No | - | **Missing** (Q1) |
| Pick someone else (end the hire, reopen for offers) | job page | **none** (customer does it in the app) | No | - | **Missing** (Q2) |
| Hide a job / change category | job page cards | Hide / Show (undo), Change category | Yes | Admin, Support, Sales | Covered (area P/C words) |
| Disputes waiting, money frozen | `/disputes`, Needs you, badge | decide on the job page | n/a | money roles see | Covered |
| Decide a dispute: pay worker / refund customer / split | job page "Your decision" | Confirm decision (tier 3, DECIDE, reason) | No | Admin, Finance; DB `assert_money_staff` + not money-blind | Covered (words fixed M4) |
| Disputes nobody decides | `/disputes` "Waiting" column | none, no timer | n/a | - | **See only** (Q3) |
| Pay per task moves (release, refund, split), failed moves | `/money` "Pay per task moves" | Retry now (tier 3, RETRY) | No | Admin, Finance; DB checks hold is `failed` | Covered (words fixed M8) |
| Money held, earnings, entries, CSV | `/money`, `/money/entries` | CSV download (audited) | n/a | not Sales | Covered (v1 view words, M15) |
| Old card-escrow refunds owed | `/refunds` | Send refund (tier 3, type amount) | No | Admin, Finance; edge fn `check_money_staff` + claim | Covered (box fixed M6) |
| Money check (lines that don't add up), nightly runs | `/money/reconcile` | Mark explained (reason; no money moves) | Note can be rewritten | Admin, Finance | Covered (words fixed M7) |
| Promotions: list, stop | `/promotions` | Stop (tier 3, STOP, reason); Send refund (old promotions only) | No | Admin, Finance; DB `assert_money_staff` | Covered (toast fixed; box words: ask P, M2) |
| Business reports, funnel, retention, promotion results, CSV | `/reports` | CSV (audited) | n/a | not Sales | Covered (setup words fixed M6) |
| Worker payouts sent by hand | `/payouts` | Mark as sent / failed | No | Admin, Finance | Payouts work (not M) |

## 3. Flows (each step with the five questions)

Legend for the tables: **Stops** = admin closes the tab or the network drops at this step; **User** = the customer
or worker acts at the same moment; **Two staff** = two staff members act on the same thing; **Role** = Support,
Sales or Viewer tries it (panel AND database); **Nobody** = nobody does anything.

### 3.1 Life of a paid job, seen from admin

```mermaid
flowchart LR
  A[Posted: getting quotes] --> B[Customer picks a worker]
  B --> C{Customer pays?}
  C -- no, 24 h --> X[Hire ends by itself: no money taken]
  C -- yes --> D[Money held]
  D --> E[Work started]
  E --> F[Worker says done]
  F --> G{Customer approves?}
  G -- yes, or 3 days pass --> H[Released: worker's share to Payouts or bank]
  G -- reports a problem --> I[Disputed: money frozen]
  E -- agreed date passes --> O[Overdue]
  O -- customer cancels: everything back --> R[Refunded]
  B -- admin: Cancel and refund --> R
  D -- admin: Cancel and refund --> R
  I -- admin decides --> H
  I -- admin decides --> R
  I -- admin: split --> S[Split: part to worker, rest back]
```

| Step | Stops | User | Two staff | Role | Nobody |
|---|---|---|---|---|---|
| Hired, not paid | nothing started | customer pays while admin cancels: the payment is refunded by itself (`plan_b_mark_paid` locks the job first, sees it ended) | n/a | n/a | hire ends after 24 h (pg_cron sweep), shown under "Unpaid jobs that expired" |
| Money held | nothing started | n/a | n/a | n/a | sits until work starts or someone cancels; listed under Money held |
| Work done | n/a | n/a | n/a | n/a | auto-approve after 3 days (`auto-complete-due` cron) releases the money |
| Overdue | n/a | customer may cancel free (migration 335) | n/a | n/a | **sits until the customer acts**; admin has no control (Q1) |
| Released / refunded | money moves are queued in the same transaction, sent by the mover with a fixed key | n/a | n/a | n/a | failed move retried 5 times by itself, then stays in the list and alerts the team |

### 3.2 Cancel and refund (admin, job page)

```mermaid
flowchart LR
  A[Open job: OPEN or LOCKED] --> B[Box: amount, who is told, can't be undone]
  B --> C[Write why] --> D[Cancel the job]
  D --> E[Job cancelled, hold refund asked, promotion stopped, both told, audit row]
  E --> F[Mover refunds by Razorpay, customer told when it lands]
```

| Step | Stops | User | Two staff | Role | Nobody |
|---|---|---|---|---|---|
| Box open | nothing sent | the job may start meanwhile: the database refuses ("Work on this task has already started") | n/a | button locked for Support, Sales, Viewer | n/a |
| Confirm | one transaction: all or nothing | customer cancels or pays at the same moment: both lock the job row first, the second sees it closed (no double refund; a late payment is refunded by itself) | second press refused "already closed", nothing more moves (e2e 12) | DB refuses Support/Sales/Viewer (proof 5) | n/a |
| Refund moving | the mover owns it now | n/a | Retry is refused while not failed | n/a | failed refund retried 5 times, then Retry now |

### 3.3 Dispute: opened by either side, decided, money after

```mermaid
flowchart LR
  A[Customer or worker reports a problem] --> B[Job DISPUTED, money frozen, team alert, Needs you]
  B --> C[Admin reads both sides on the job page]
  C --> D{Decision}
  D -- work stands --> E[Release: worker's share to Payouts or bank]
  D -- not done --> F[Refund everything to customer, job cancelled]
  D -- part done --> G[Split: worker part after commission, rest back]
  E & F & G --> H[Both told with the reason, audit row from the trigger]
```

| Step | Stops | User | Two staff | Role | Nobody |
|---|---|---|---|---|---|
| Open | n/a | n/a | n/a | n/a | **no timer**: the 48 h promise is only words (Q3) |
| Decide | one transaction | customer/worker can't change a disputed job meanwhile | job row locked; second decision refused "not disputed" → "Someone already decided this one" | DB refuses Support/Sales/Viewer (proof 5) | n/a |
| Money after | moves queued with fixed keys | n/a | n/a | n/a | as 3.2 |

### 3.4 Promotion stop

| Step | Stops | User | Two staff | Role | Nobody |
|---|---|---|---|---|---|
| Stop (STOP, reason) | one transaction | customer cancels the promotion meanwhile: row locked, second gets "already finished" | same | DB refuses (proof 5) | promotion ends on its end date; `settle-finished-campaigns` cron books it |
| Money | none: promotion money is not refunded (309); customer told | n/a | n/a | n/a | n/a |
| Send refund (old promotions with money still owed) | refund only written after Razorpay accepts; payment claimed first | n/a | claim: sent once | edge fn `check_money_staff` | n/a |

### 3.5 Money check (reconciliation mismatch)

| Step | Stops | User | Two staff | Role | Nobody |
|---|---|---|---|---|---|
| Nightly run (IST 02:30) lists lines that don't add up | n/a | n/a | n/a | n/a | lines stay in the list and in the badge until explained |
| Mark explained (reason) | upsert, no money moves | n/a | last note wins, both in audit | DB refuses Support/Sales/Viewer | n/a |

### 3.6 Old card refund (Refunds page)

| Step | Stops | User | Two staff | Role | Nobody |
|---|---|---|---|---|---|
| Send refund (type amount) | Razorpay result unknown → claim kept forever, a person must record it (shows in Money check) | the customer's own refund button: same claim, sent once | sent once | edge fn refuses non-money staff | stays in the list and the badge |

## 4. Proof

1. **Dispute audit rows exist.** `dispute_decisions` has trigger `audit_dispute_decisions` (`private.audit_change`);
   staging has 30 `INSERT dispute_decisions` rows by staff (latest 29 Nov). Audit words show "Decided a dispute: …".
2. **Other money actions audited:** `cancel_task_with_refund`, `pause_promotion`, `money_move_retry`,
   `money_check_explained`, `escrow_refund`, `promotion_refund` via `admin_log_event` (rows on staging).
3. **Staging settings:** `money_flow = plan_b`, `money_provider = simulated`, `admin_require_mfa = false`.
4. **Every DISPUTED job on staging has a held hold** (175: 138 card, 37 old wallet), so the Plan B branch decides them.
5. **Wrong role, database:** a rolled-back run on staging called all six money RPCs (cancel, dispute, split,
   stop promotion, retry move, mark explained) as each test staff member. Admin and Finance reached the row checks;
   Support and Viewer got "Your staff role (…) can't do this"; Sales got "does not include company money".
6. **Late payment after admin cancel** is refunded by itself (`plan_b_mark_paid`, task row locked first).
7. Tests: admin `npm test` 378 pass (incl. the new `moneyPlace` test); build + typecheck + lint clean; e2e on my local
   build (port 3012) against staging: page looks for money, disputes and reports pages for all 5 roles (no layout,
   crash or role problems; Sales bounced from money pages); disputes two-way: pay the worker and refund the customer
   PASS both sides (hold released / refunded 10,300 paise exact, both people told, job state right), Viewer cannot hide
   a job PASS; split PASS (release 4,500 / refund 5,300 paise); cancel and refund (spec 12, `taskdrop_account`) PASS:
   the box names ₹103 and says it can't be undone, refund asked 10,300 paise = charged, release 0, job CANCELLED, both
   people told, audited, Support and Viewer refused in the panel and the database, a second press refused "already
   closed"; a dispute opened in the app shows on Disputes and on the job page (after M24).
8. **Providers tested:** `simulated` (existing [e2e] disputes) and `taskdrop_account` (jobs made by the helper after
   staging moved to it). `razorpay_route` is covered by the `moneyPlace` unit test only (no Route holds are made
   any more on staging).

## 5. Ledger

| ID | Flow | Step | Role | What happened | What should happen | Severity | Proof | Status |
|---|---|---|---|---|---|---|---|---|
| M1 | Dispute | decide | Admin/Finance | Known problem said no audit row | Audit row | - | proof 1 | **Not a bug** (trigger) |
| M2 | Promotion | Stop | Admin/Finance | Box and toast promised the unused part back; the database refunds nothing (309) | Say promotion money is not refunded | money (wrong promise) | `PromotionsV2.tsx:122`, `actions.ts` stopPromotion | Fixed (toast PR 127; box, page note and code comment after P agreed) |
| M3 | Job page | Where the money is | all | "Held by the payment company", "went to their bank or UPI" for every provider | Per provider: TaskDrop's account / Razorpay / staging test; with TaskDrop's account the share goes to Payouts | wrong | `TaskPageV2.tsx` holdWords | Fixed |
| M4 | Dispute | box + toast | Admin/Finance | Worker's share "sent to their bank or UPI" | Current Plan B: added to Payouts, sent by hand | wrong | `DecideDispute` workerWhen, `resolveDispute` | Fixed |
| M5 | Cancel and refund | box + toast | Admin/Finance | Box had no amount; toast said "refunded from the Refunds page" (Plan B refunds go by themselves) | Box: exact amount, who is told, promotion stops, can't be undone; toast: goes back by itself | confusing (risk of a second refund attempt) | `TaskPageV2.tsx`, `cancelTaskWithRefund` | Fixed |
| M6 | all money pages | errors, setup | all | "The database said: …", "Apply migration 066", RPC names and env key names on screen | Plain words; technical detail only in code | confusing | `actions.ts friendly`, `jobs-actions splitError`, `money-actions plain`, Reconcile/Refunds/Reports/job photos | Fixed |
| M7 | Money check | line | all | "Not linked to a job or withdrawal" | "Not linked to a job" | looks (removed feature) | `ReconcileV2.tsx:124` | Fixed |
| M8 | Money moves | intro, tile, Retry box | all / money | "through Razorpay", "Held at Razorpay"; Retry box did not say who is told or that the share goes to Payouts | Per provider words; who is told; can't be undone | wrong | `PlanBMovesV2.tsx` | Fixed |
| M9 | Promotions e2e | Stop | Finance | Spec expected the unused part refunded (stale since 309), so it would fail | Expect nothing refunded, the toast says so | test | `10-catalog-feedback-promotions.e2e.ts` | Fixed |
| M10 | Cancel and refund | all | all | No e2e check | Two-sided check incl. wrong roles and second press | test | new `12-cancel-refund.e2e.ts` | Added |
| M11 | Dispute | nobody acts | - | No timer or alert after the 48 h promise | "Late" mark in Needs you + team alert after 48 h | confusing | `needs-you` (area T) | Open: Q3 + ask T |
| M12 | Late worker | Overdue | Admin/Finance | Admin cannot cancel an overdue job with full refund; only the customer can | Allow admin to do what the customer may | missing | job page shows Cancel only for OPEN/LOCKED | Open: Q1 |
| M13 | Pick someone else | Locked | Admin/Finance | Admin can only cancel the whole job | "Reopen for new offers" | missing | - | Open: Q2 |
| M14 | Roles | money RPCs | Support/Sales/Viewer | - | refused in panel and DB | - | proof 5 | OK |
| M15 | `/money`, `/money/entries` | page | all | v2 pages render the v1 view files (`components/views/MoneyView.tsx`, `EntriesView.tsx`), which the brief says not to edit; words like "escrow" stay | v2 words | looks | page files | Open: ask main session |
| M16 | my pages | words | all | "poster" on screen; product rule says "customer" | "customer" | looks | many | Changed where I rewrote text; rest for area W |
| M17 | Refunds/Disputes/Promotions | list | Support/Viewer | see Razorpay payment ids though they can't act | owner's call | safety (low) | inventory a1 #15 | Open: Q4 |
| M18 | Dispute | old wallet job | Admin/Finance | Decision credits the old wallet balance | Kept on purpose by 339 for old wallet jobs | - | `no_wallet_339.test.sql` | Note only |
| M19 | Dispute | hold not held | Admin/Finance | A DISPUTED job whose hold is not `held` would fall into the old path | Unreachable today (0 rows) | low | proof 4 | Note only |
| M20 | Dispute | toast | Admin/Finance | The first fix read the hold with the staff session, which the table rules refuse, so the toast fell back to words without the money place | Read it with the server key (`getTaskHold`) | wrong | e2e run 1 toast | Fixed |
| M21 | Disputes e2e | split | Finance | The split check opened the customer Wallet page, which no longer exists (339) | Customer side checked through the job wording | test | e2e run 1 | Fixed |
| M22 | e2e helper | make a paid job | - | Staging moved to `taskdrop_account` today, so the simulated test payment is refused and every spec that makes a paid job was BLOCKED | Record the payment as the webhook does (`plan_b_mark_paid` with the hold's own order and amount, service key, fake seed people) | test | `e2e/v2/lib/make.ts` | Fixed; the later Razorpay refund of that made-up payment fails by design and shows as a failed move on [e2e] jobs |
| M23 | all my pages (local run) | load | all | One console error per page, "ERR_SSL_PROTOCOL_ERROR" | Local only: the security header upgrades requests to https and the local server is http. Not on staging | - | render results | Not a bug |
| M24 | Disputes | list | Admin/Finance | The list showed only the 60 oldest of 170 open disputes, so a new dispute could not be reached from the page | Show every loaded row (the read caps at 200); the "Showing the N oldest of M" line only when some are left out | wrong | e2e "Customer opens a dispute" | Fixed; past 200 open disputes the list still needs paging (read is in `lib/data/disputes.ts`) |

## 6. Asks for other areas

- **P (owner of `components/v2/catalog/PromotionsV2.tsx`):** DONE. P agreed M may edit the confirm words; M made this change: line 12 comment and line 73 sub → "Stopping one ends it at once. Promotion money is not refunded.";
  Stop box line 122 → `<li>Promotion money is not refunded; what it already delivered stays as TaskDrop’s earnings.</li>`;
  Send refund box (old promotions only) keep, add `<li>This can’t be undone.</li>`.
- **T (`lib/needs-you*`, alerts):** mark disputes older than 48 h as late in Needs you and send one team alert (Q3).
- **Main session:** may M (or W) edit `components/views/MoneyView.tsx` and `EntriesView.tsx`, which the v2 `/money`
  and `/money/entries` pages still render (M15)?
- **W:** "poster" → "customer" on `/tasks`, `/tasks/[id]`, `/disputes`, `/money`, `/refunds`, `/promotions`
  (labels, column heads, box text); "Earnings & escrow" menu name.

## 7. For the payouts work

- `friendly()` in `src/lib/actions.ts` (used by `payoutFriendly`) no longer prints "The database said: …": a
  technical database message becomes "That didn’t work and nothing was changed…", a plain one is shown as is.
- The job page and the dispute box now tell staff that, with `taskdrop_account`, a released share "is on the Payouts
  page"; Payouts should link back to the job (check it does).
- From the inventory, still open there: due and failed payouts have no badge and no Needs you item (a1 #2); full UPI
  and bank details shown to every money role with no "viewed" audit row (a1 #3); "Mark as sent" says nothing about undo
  and has no reverse; no e2e for Payouts.

## 8. Questions for the owner (with suggested answers)

1. **Late worker:** may Admin and Finance cancel an Overdue job (worker past the agreed date) with everything back to
   the customer, the same as the customer can do themself since 7 Dec? *Suggested: yes.*
2. **Pick someone else:** add "Reopen for new offers" on a hired job (ends the hire, refunds anything paid, the job
   gets offers again) so staff can help a customer whose worker vanished? *Suggested: yes, small follow-up.*
3. **Disputes nobody decides:** after 48 hours, mark them late in Needs you and alert the team once?
   *Suggested: yes.*
4. **Payment ids:** Support and Viewer see Razorpay payment ids on Refunds, Disputes and Promotions though they can't
   act there. Hide them? *Suggested: hide for Viewer, keep for Support (they answer customers).*
