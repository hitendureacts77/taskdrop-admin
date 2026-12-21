# Admin v2: two-way test report, pass 1 and pass 2 (29 Nov 2026)

What was tested: every admin v2 area against **staging** (`wjxvingpfbfvkfqhrguj`), with the admin run on this computer as a
production build with the gate on (`NEXT_PUBLIC_ADMIN_V2=on`, `next start` on port 3001) and the customer web app as a
local export of `redesigned-2.0` (port 8131). Harness and how to run it: `e2e/v2/README.md`.

- **(a) Pages per role:** every page of the area, for Admin (1280 and 375 px, light and dark), Viewer (1280 light, 375 dark)
  and Finance, Support, Sales (1280 light). Checked: no console error, no sideways scroll, v2 look on, Sales bounced from
  money and settings pages, Viewer has no enabled action button. Full screenshots are in `e2e/v2/shots/<area>/` on this
  computer (not committed); a small key set was committed in `e2e/v2/shots/key/` (removed 21 Dec 2026, in git history).
- **(b) Admin → customer:** the admin action is clicked in the real admin page (signed in by an injected session), then
  the customer side is read through the user app's API Edge Function as the fake person, and, where useful, the
  customer web page is opened and screenshotted.
- **(c) Customer → admin:** the customer action goes through the API as a fake person, then the admin page is opened.

Sign-in: nobody typed a password. Five test staff sign-ins were created on staging (README lists them); sessions are minted
on the server and written as cookies. Every switch a check turned was put back (pause money, developer sign-in, launch
areas, walkthrough link, iOS wording and posting switch, clearing days, a staff role, a CRM rule); the database was read
afterwards to confirm the starting values (`dev_otp_for_all` true, `money_paused` false, `launch_areas_on` false, no launch
area, walkthrough link empty, clearing 7 days, iOS app controls as before, Viewer role back to viewer).

**How "pass 1" was run.** The page matrix (55 role runs, 367 page looks) and all 46 two-way checks ran once. Twelve checks failed or
stalled in that run because of the harness itself (a wrong API argument, the 30-second switch cache in the api, a regex,
a timeout, a view filter); those were fixed in the harness and run again, and the tables show that second result. Two
Viewer write checks were added after the page matrix showed enabled buttons (48 checks in all). Three page looks hit a
network blip and were rendered again. Nothing in the admin or user app was changed.

## Pass 2 (29 Nov 2026, after the fixes)

What changed since pass 1: B1 and B2 fixed in the user repo (PR 646, migration 256 on staging), B9 fixed in the user app
(PR 647), B3 to B8 fixed in the admin (PR 95). Pass 2 ran on `origin/redesigned-2.0` of both repos: the admin as a local
production build with `NEXT_PUBLIC_ADMIN_V2=on` (`next start`, port 3041) and a fresh customer web export (port 8141), against
staging only. The final full run (`npx playwright test -c e2e/v2`, 111 tests, 50 min) gives the tables at the end of
this file; one check added after it (audit event rows, B8) was run on its own.

**Counts: 100 PASS, 6 FAIL, 0 BLOCKED** (pass 1: 94 PASS, 6 FAIL, 3 BLOCKED). Every PASS of pass 1 still passes,
except the page looks of one payout page (see B12: a new page state, not a change). The 6 FAILs are three new bugs,
B10 to B12; nothing of B1 to B9 fails.

| Area | PASS | FAIL | BLOCKED |
|---|---|---|---|
| money | 9 | 5 | 0 |
| disputes | 10 | 0 | 0 |
| people | 11 | 0 | 0 |
| dashboard | 9 | 0 | 0 |
| safety | 10 | 0 | 0 |
| crm | 8 | 0 | 0 |
| reports | 8 | 0 | 0 |
| settings | 10 | 0 | 0 |
| rules-audit | 8 | 0 | 0 |
| catalog-feedback-promotions | 7 | 1 | 0 |
| search-badges-signin | 10 | 0 | 0 |
| **All** | **100** | **6** | **0** |

(The money FAILs are 4 page-matrix rows that are all B12, plus B10.)

### Bugs B1 to B9: status

| Bug | Fixed in | Pass 2 | How it was checked |
|---|---|---|---|
| B1 withdrawal while money paused | user PR 646, migration 256 | **Fixed** | Pause all money on; as fake worker `…0019`, `wallet/requestWithdrawal` is refused with code `MONEY_PAUSED` ("Withdrawals are paused for a few minutes…"); payouts 6 → 6, wallet 27 000 → 27 000 paise; Razorpay `create-link` answers **409 MONEY_PAUSED**. Resumed: the same ₹100 withdrawal goes through. Note: the api answers every refused op with HTTP 200 and `{ ok: false, error: { code } }` (only sign-in problems use 401), so the refusal is the code, not a 400. |
| B2 "pay the worker" notices | user PR 646 | **Fixed** | Pay the worker: poster "The problem was decided: the worker is paid", worker "The problem was decided: you are paid", both with the admin's reason, no "approved your work". Refund: both "The problem was decided: refund" with the reason. |
| B3 CSV ignores Hide test data | admin PR 95 | **Fixed** | People and segment CSVs with Hide test data on: no fake ids, `[e2e]` names or 98880 phones. |
| B4 Viewer buttons enabled | admin PR 95 | **Fixed** | Viewer page looks: no enabled change button on the job or person page; "Hide this job" is locked. |
| B5 no toast | admin PR 95 | **Fixed** | Toast seen after Record paid, Give back, Send refund, Retry now, Mark explained, all three dispute decisions, Warn. |
| B6 job page wording after a decision | admin PR 95 | **Fixed** | Split: "An admin split the money: … got ₹45.00, … got ₹53.00 back." Pay the worker: "An admin decided the work stands: … is being paid ₹90.00." Refund: "An admin refunded …: ₹103.00 went back." |
| B7 search by name misses withdrawals | admin PR 95 | **Fixed** | `/search` finds the withdrawal by the person's name and by amount. |
| B8 audit events without before → after | admin PR 95 | **Fixed** | New check: event rows (launch areas, feedback status, pause money) show as "on → off", "open → planned" on the audit log. |
| B9 worker cannot see withdrawal states | user PR 647 | **Fixed** | Worker's Wallet (Earn) on the web export shows a Withdrawals list: "Paid · Sent 29 Nov · UPI · <UTR>" after Record paid, "Returned · Given back 29 Nov · <note>" after Give back. |

### Unblocked in pass 2

All three pass 1 BLOCKED rows now run, on test data made by `e2e/v2/lib/make.ts` (fake seed people only; see the README):

- **Send refund (F130): PASS.** An `[e2e] admin v2 refund …` job of the empty-wallet fake poster `…000a` was paid through a
  Razorpay escrow Payment Link on the **current** test account (`rzp_test_U2pY82…`, checked by prefix only, never printed),
  test mode, demo bank "Success"; the poster cancelled; Finance pressed **Send refund**: toast "Razorpay accepted ₹103.00
  back to … (ref rfnd_…)", the payment row is marked refunded with the Razorpay refund id, the job leaves the refund list,
  an `escrow_refund` audit row is written. One step uses a helper: since Plan B no app flow leaves a hired job unpaid for
  a Payment Link (Plan B opens a hold, the wallet flow pays from the wallet), so the hire is written by the service key
  the way `lock_bid` writes it. The poster side is the new bug B10.
- **Retry a stuck Plan B move (F104): PASS.** An `[e2e] admin v2 stuck move …` job of the Plan B test pair (simulated hold):
  the poster approved, then `plan_b_record_move(ok = false)` (the call the money mover makes when the provider refuses)
  marked the release failed. On Earnings & escrow the row shows "Failed" with **Retry now**; Finance retried (toast
  "Sent again: the release goes out on the next run…"), a `money_move_retry` audit row was written and the hold landed
  as `released`.
- **Promotions: Stop (F310/F312): FAIL (B11), no longer blocked.** A one-day ₹20 promotion on an `[e2e]` post of the test
  poster, paid on the Razorpay test account. Finance pressed **Stop**: the app's `listPromotions` turns from
  `active` to `cancelled` (the badge is gone). But no money came back.
- **A waiting withdrawal for Record paid / B5:** made through the api for `…0019` when none is waiting; one ₹100
  withdrawal is left waiting on staging on purpose for the next run.

### New bugs found in pass 2

#### B10 (Low, legacy money). A refund sent by staff is invisible to the poster
After **Send refund** (Razorpay accepted, payment marked refunded), the poster has no notification, and nothing in
`wallet/listWalletActivity` or `wallet/getMoneyLedger` mentions it; the app only flashes "… is on its way back to you" when
the poster presses refund themselves. Only jobs paid by a Razorpay escrow link before Plan B can reach this page.
- Likely files: user repo `supabase/functions/razorpay/index.ts` (`refund-escrow`, no notice when staff send it) and
  `supabase/functions/api/reads.ts` `listWalletActivity` (escrow payments with `refunded_minor` are skipped).
- **Status: Fixed 29 Nov** (user PR 653, migration 257). Any rise of `payments.refunded_minor` now sends the payer a
  "Refund sent" notice (amount, back to the account they paid from) and adds one `refunded` line to their money record;
  `listWalletActivity` lists it as "Refunded". Re-test (`-g "Send refund"`): **PASS** both checks: Razorpay test refund
  ₹103 accepted, and the poster sees it ("activity shows it; notifications 1"). The refund poster `…000a` had been given
  ₹5,000 by a later reseed, so its wallet was set to 0 for this run and put back (₹5,000 + ₹200 credits) right after.

#### B11 (Medium, money promise). Stopping a promotion promises the unused part back, but nothing comes back
The Stop box, the toast ("What it had not used is back in the advertiser's wallet") and the poster's notice ("Whatever it
had not used is back in your wallet") all promise a refund. The test promotion was ₹20, ₹0 spent, stopped: ₹0 came back
(wallet balance and credits unchanged). The current `private.settle_campaign` books the whole paid amount as ad revenue and
returns nothing. Decide: give the unused part back (to what, now that Plan B has no wallet?) or change the words.
- Likely files: user repo `private.settle_campaign` / `admin_pause_promotion` (latest migration that defines them); admin
  `src/lib/actions.ts` `stopPromotion` message and `src/components/v2/catalog/PromotionsV2.tsx` card text.
- **Status: Fixed 29 Nov** (user PR 653, migration 257; this admin PR). Decision 6 kept: Stop owes back paid minus spent
  (`task_promotions.refund_due_minor`), only the used part is ad revenue, and the razorpay function's staff-only
  `refund-promotion` sends it as a partial Razorpay refund of the promotion's own payment (Plan B holds no balance, so no
  wallet credit), once only. A natural end still keeps what is left, as the Promote screen says. Words now match: Stop box,
  toast and notice say "refunded to the card or UPI they paid with"; a refund that did not go through gets **Send refund**
  on its row. Re-test: **PASS**: ₹20 promotion, ₹0 spent, Stop → toast "Razorpay accepted ₹20.00 back to the advertiser's
  payment (ref rfnd_U5wk…)", payment refunded ₹20, wallet unchanged, notices "Your promotion was stopped" and "Promotion
  refund sent", one ledger line.

#### B12 (Low, layout). A given-back payout's page scrolls sideways at 1280 px
`/payouts/<id>` of a withdrawal that was given back: the pill "Didn't go through · back in …'s earnings" does not wrap and
pushes the page 10 px wider than the window (1290 > 1280), for every role. Pass 1 looked at a waiting payout, so it did
not show.
- Likely file: `src/components/v2/money/` payout detail header (the status pill needs `white-space: normal` / wrap).
- **Status: Fixed (29 Nov, branch `fix/admin-v2-b12`).** `[data-v2]` rules in `src/app/v2/wp1-money.css` let the pills in the
  page header, the Details rows and the other-withdrawals list wrap (gate off unchanged). Re-run of `01-money -g render`:
  5 of 5 role rows PASS at 1280 and 375 px, light and dark, no sideways scroll; the same matrix on two given-back payouts
  (`f3cbd72a-…`, `a29d68ff-…`) also passes for every role.

### The flaky Sales `/disputes` check: harness timing, not an app race

The server refuses Sales before reading any data (`requireSeeing('money')` is the first line of the page), but the
`(dashboard)/loading.tsx` boundary makes the refusal a **streamed** redirect: HTTP 200 with only the "Loading the latest
numbers…" shell and `<meta http-equiv="refresh" content="1;url=/">`, no page content. The address changes once the browser
acts on it, 4 to 10 s later under load; pass 1 read the address after network-idle and sometimes got there first. Fixed in
the harness (`lib/render.ts` waits for the bounce) and covered by a new check that reads the raw server answer for Sales on
seven money and settings pages: redirect present, no table, amounts or action buttons. Optional app polish: checking the
role in the proxy/middleware would turn this into an instant 307.

### Harness changes in pass 2

- Ports from `ADMIN_V2_URL` / `CUSTOMER_V2_URL` (3001 and 8131 were taken).
- `lib/make.ts`: the test data makers above; the money, promotions and refund checks make their own data when none exists.
- Stronger checks: B1 (code, payout rows, wallet, create-link, resume), B2 (both notices with the reason, no "approved"),
  B5 (toast asserted; brief toasts are caught too), B6 (job page wording), B8 (new), B9 (Withdrawals list on the web app).
- `buttonNear` waits for a row that streams in late; the chat-message check uses the open report's own words (a second
  report of the same message by the same person is not a new row).

### Switches and settings put back (read from the database after the last run)

`money_paused` false, `dev_otp_for_all` true, `money_flow` plan_b, `money_provider` simulated, `launch_areas_on` false
(0 launch areas), walkthrough link empty, `clearing_period_days` 7, iOS app controls back to defaults (posting on, no banner,
no minimum version), the five test staff in their roles (Viewer is viewer), the CRM rule off, no fake person suspended, no
`[e2e]` promotion running, no failed `[e2e]` hold.

## What the owner can now control from the admin

In plain words, everything below was clicked in the admin and seen on the customer side in pass 1 or pass 2:

- **Money:** see what TaskDrop holds and earns; pay a waiting withdrawal (with the bank reference, which the worker now
  sees as "Paid · UTR …") or give it back (the worker sees "Returned"); send an old job's refund through Razorpay; retry a
  pay-per-task payment that failed; mark a money check as explained; **pause all money** in one switch (withdrawals, new
  payments and releases stop; nothing is taken) and resume it.
- **Disputes:** decide a problem three ways (pay the worker, refund the poster, split), with both people told and the job
  page saying what was decided.
- **People:** warn, message, suspend and let back in, delete an account; notes, tags and owners for staff only; see each
  person's devices.
- **Safety and support:** reply to and close help requests, hide or show a reported message, review or job, take down a
  post for copyright and restore it, see every report and team alert.
- **Customers and growth:** customer hub and pipeline, send a message to a segment, export people (test data left out when
  "Hide test data" is on), follow-up rules.
- **Promotions, feedback, catalog:** stop a promotion (see B11 about the money), answer and sort the Ideas board, rename,
  merge and hide skills and categories.
- **App settings:** switch features off per platform (iOS, Android, web) with a message and update link, show a banner,
  set launch areas, the walkthrough video link, the clearing period and other money settings, developer sign-in; every
  change is in the audit log with before → after.
- **Team:** five staff roles (Admin, Finance, Support, Sales, Viewer); Sales cannot open money or settings pages and the
  server sends them nothing; Viewer can look at everything and change nothing.

## Pass 1 results

Counts: one row per role for the page matrix (a), plus one row per two-way check (b)/(c).

| Area | PASS | FAIL | BLOCKED |
|---|---|---|---|
| money | 9 | 1 | 2 |
| disputes | 8 | 2 | 0 |
| people | 10 | 1 | 0 |
| dashboard | 9 | 0 | 0 |
| safety | 10 | 0 | 0 |
| crm | 7 | 1 | 0 |
| reports | 8 | 0 | 0 |
| settings | 10 | 0 | 0 |
| rules-audit | 7 | 0 | 0 |
| catalog-feedback-promotions | 7 | 0 | 1 |
| search-badges-signin | 9 | 1 | 0 |
| **All** | **94** | **6** | **3** |

## Bugs found in pass 1

Ordered by how much they matter. "Likely file" is where to start, not a confirmed root cause. The `user` repo is
`../Taskdrop user`; everything else is this repo.

### B1 (High, money). A withdrawal is accepted while "Pause all money" is on
1. Admin → Settings → App switches → **Pause all money** (type PAUSE). `getMoneyMode` now says `paused: true`.
2. As a fake worker with money ready and a payout destination (e.g. `fa4e0001-…-0019`), call
   `POST /functions/v1/api/wallet/requestWithdrawal {amountMinor: 10000, destinationId}`.
3. It succeeds and a `requested` payout row is written (seen 29 Nov 04:14 UTC, payout `c3df3e3b-…`, cancelled again by the
   test). Expected: refused with a "paused" message.
- Likely file: user repo, the `request_withdrawal` SQL function (confirmed on staging: its body never reads `money_paused`; the pause from migration 195
  guards the Plan B holds only) and `supabase/functions/api/writes.ts` `requestWithdrawal`.

### B2 (Medium, disputes). "Pay the worker": the poster is never told, and the worker is told the poster approved
1. Open an `[e2e] planb dispute` job (simulated hold) as Finance, choose **The work stands: pay …**, type DECIDE.
2. Notifications for that job after the decision: worker gets one, kind `released`, "Lakshmi approved your work"; the
   poster gets **none** (task `8f4ce9d7-…`, decision 04:18:05 UTC). The confirm box says "Both people are told".
- Split and Refund both notify both people correctly.
- Likely file: user repo `supabase/migrations/20261121120000_195_plan_b_money.sql`, `admin_resolve_dispute` (worker
  outcome reuses the normal release notice and skips the poster).

### B3 (Medium, data protection). People CSV ignores "Hide test data"
1. Turn on Hide test data (account menu). 2. `GET /api/crm/export?filter=all` (the People / hub export).
3. The file still holds 249 fake-seed ids/phones (same 255 people as with it off). The segment export
   (`?segment=1`) drops the fake ids but keeps 2 rows with `98880…` phones.
- Likely file: `src/app/api/crm/export/route.ts` (the `else` branch, lines ~41–55, never calls `getHideTestData`; the
  segment branch filters by id only, not by `isTestRow`/phone).

### B4 (Low, roles). Viewer sees some change buttons enabled
- Job page: **Hide this job** and **Change category** are enabled for Viewer (clicking Hide opens nothing and writes nothing,
  so the server holds; the button should be locked like the others).
- Person page: **Save note**, **Save** and **Add tag** buttons are enabled for Viewer (the note box itself is disabled and a
  save writes nothing).
- Likely files: `src/components/v2/jobs/TaskPageV2.tsx` (Visibility and Category cards not behind `Confirm`/`Lock`),
  `src/components/v2/people/PersonPage.tsx` (notes and tags forms).

### B5 (Low, UX). No confirmation toast after most successful actions
Record payout, Give back, Mark explained, every dispute decision, Set status, Retry: the box closes but no toast appears
(the harness saw "box closed, no toast" every time). The action did work. The toast lives inside the `Confirm` that the
refreshed page removes (the row or button is gone after the change), so it unmounts with it.
- Likely file: `src/components/v2/Confirm.tsx` (move the toast to the shell, or keep it after unmount).

### B6 (Low, wording). Job page after a split says the worker was simply paid
After **Split**, the job header reads "Finished · Approved. The worker was paid and TaskDrop took its share." next to the
"Split by an admin" pill. Same for an admin "pay the worker" decision.
- Likely file: `src/lib/labels.ts` (the `COMPLETED` hint) used by `src/components/v2/jobs/TaskPageV2.tsx`; use the dispute
  decision when there is one.

### B7 (Low). Search page does not find a withdrawal by the person's name
`/search?q=<first name>` (e.g. "heloooo") shows the person but not their withdrawal, while the typeahead for the same name
lists 5 payouts. By amount (`/search?q=1600`) works.
- Likely file: `src/lib/data/search.ts` / `src/components/v2/search/SearchPageV2.tsx` (payouts matched by amount only on
  the full page).

### B8 (Low, audit). Many staff actions have no before → after in the audit log
Table changes (`UPDATE settings`, `UPDATE admin_staff`, `UPDATE payouts`) carry before/after and the audit page shows
them. Actions written through `admin_log_event` (warn, feedback status, review hide, launch areas, money paused, rule
saved, help reply) are stored as `event` rows with the change only in the text, e.g. "open to planned",
"launch areas: off -> on".
- Likely file: user repo `admin_log_event` callers; admin `src/components/v2/settings-tools` audit view could at least parse
  the "a -> b" text.

### B9 (Gap, owner decision). A worker cannot see a withdrawal's Paid/UTR or Returned state on the web app
The API has it (`listPayouts`: `paid` with reference `UPI · …`; give back = `failed` with the note), but the Plan B
**Wallet** screen shows only "Your money, task by task" and no withdrawals, so a fake worker with an old wallet withdrawal
sees nothing. Also the customer status for "give back" is `failed`, not "returned".
- Likely file: user repo `apps/mobile` Wallet screen (Plan B branch). Decide whether old withdrawals should show.

### Observations (not bugs)
- Rename in Skills & categories takes 45–90 s to answer (it refreshes embeddings); the harness waits 90 s.
- A new rule follow-up shows under **Follow-ups → All**, not the default **Mine** view (by design).
- A catalog name with 4+ digits is refused as a contact detail ("That name can't be used (contact)").
- Needs you lists the oldest late items first, so a brand-new dispute can be below the first screen (59 disputes open).
- The api keeps app switches for up to 30 s, so a switch reaches the app within half a minute, not at once.
- Once, under heavy load, `/money` for Sales showed the dashboard while the address stayed `/money`; on the re-check every
  money page sent Sales to `/` correctly.

## Pass 1: blocked, and why

- **Send refund (F130).** The only refund waiting on staging is for a fake seed poster, but its payment was taken on the old
  Razorpay test account (staging moved to a new test account on 21 Nov), so Razorpay refused it. The admin showed the
  refusal clearly. Needs a fresh Plan B-era refund row (a wallet-era cancellation on the new test account) to test end to end.
- **Retry a stuck Plan B move (F104).** No stuck move on an `[e2e]` test job; the Retry buttons on other holds were left
  alone on purpose.
- **Promotions: new + Stop (F310/F312).** No active promotion by a fake person (the one active promotion belongs to a non-test
  account and was left alone); starting one needs a paid promotion.
- **Copyright notice in Needs you.** No copyright notice was open when Needs you was read; the takedown/restore check itself
  passed.

## Pass 1 per-area tables

`(a)` rows: one per role, with the problem pages if any (screenshot paths are under `e2e/v2/`). Other rows: the two-way checks.

### money

| Feature | F-ID | Direction | Result | Evidence |
|---|---|---|---|---|
| Pages render as admin | (a) | admin | PASS | 6 pages × 4 looks, no problem; e.g. `shots/money/admin-money-1280-light.png` |
| Pages render as finance | (a) | admin | PASS | 6 pages × 1 looks, no problem; e.g. `shots/money/finance-money-1280-light.png` |
| Pages render as sales | (a) | role | PASS | 6 pages × 1 looks, no problem; e.g. `shots/money/sales-money-1280-light.png` |
| Pages render as support | (a) | admin | PASS | 6 pages × 1 looks, no problem; e.g. `shots/money/support-money-1280-light.png` |
| Pages render as viewer | (a) | role | PASS | 6 pages × 4 looks, no problem; e.g. `shots/money/viewer-money-1280-light.png` |
| Record payout paid (UTR) | F120 | admin→customer | PASS | toast "box closed, no toast"; listPayouts → paid with reference 695925301045; shots/money/flows/record-paid-admin.png; shots/money/flows/record-paid-customer-wallet.png |
| Give back a withdrawal | F121 | admin→customer | PASS | toast "box closed, no toast"; listPayouts → failed; shots/money/flows/give-back-admin.png |
| Withdrawal request shows in Payouts + Needs you + badge | F090/F040 | customer→admin | PASS | payout 83674f15-daf1-4c6e-bc22-1e3cdb38754e: on /payouts, on /needs-you; sidebar Payouts "Payouts 17"; shots/money/flows/withdrawal-in-needs-you.png |
| Retry a stuck Plan B move | F104 | admin→customer | BLOCKED | no stuck move on an [e2e] test job (0 Retry buttons on other holds left alone); shots/money/flows/planb-moves.png |
| Money check: Mark explained | F140 | admin | PASS | toast "box closed, no toast"; audit row money_check_explained target finished_without_commission:task:fa4e0002-0000-4000-8000-000000000121; shots/money/flows/reconcile-explained.png |
| Pause all money | F402 | admin→customer | FAIL | a withdrawal went through while money was paused |
| Send refund | F130 | admin→customer | BLOCKED | The only refund row on staging is for a fake seed poster (job "Paint one bedroom wall", ₹1,470), but its payment was made on the old Razorpay test account (staging switched accounts on 21 Nov), so Razorpay refused: "Razorpay didn’t take the refund: Could not find the Razorpay payment behind this escrow. Refund it from the dashboard.". The admin showed the refusal clearly and nothing moved. shots/money/flows/refund-sent.png |

### disputes

| Feature | F-ID | Direction | Result | Evidence |
|---|---|---|---|---|
| Pages render as admin | (a) | admin | PASS | 3 pages × 4 looks, no problem; e.g. `shots/disputes/admin-disputes-1280-light.png` |
| Pages render as finance | (a) | admin | PASS | 3 pages × 1 looks, no problem; e.g. `shots/disputes/finance-disputes-1280-light.png` |
| Pages render as sales | (a) | role | PASS | 3 pages × 1 looks, no problem; e.g. `shots/disputes/sales-disputes-1280-light.png` |
| Pages render as support | (a) | admin | PASS | 3 pages × 1 looks, no problem; e.g. `shots/disputes/support-disputes-1280-light.png` |
| Pages render as viewer | (a) | role | FAIL | /tasks/1d1384c2-bf15-4a2e-8621-5701358e4009 1280/light: Viewer has enabled actions: Hide this job \| Change category<br>/tasks/1d1384c2-bf15-4a2e-8621-5701358e4009 375/dark: Viewer has enabled actions: Hide this job \| Change category |
| Decide dispute: split | F157 | admin→customer | PASS | task c99e3d6a-9a49-4e8f-b5db-91d66adde901: toast "box closed, no toast"; hold split release 4500 / refund 5300; job COMPLETED; notices poster 2, worker 3; shots/disputes/flows/decided-split.png; shots/disputes/flows/split-poster-wallet.png |
| Decide dispute: refund the poster | F156 | admin→customer | PASS | task f9a2244d-e21b-4085-8d52-91fef8b4d8ea: toast "box closed, no toast"; hold refunded 10300; job CANCELLED; ledger line {"kind":"refunded","task_id":"f9a2244d-e21b-4085-8d52-91fef8b4d8ea","created_at":"2026-11-29T04:21:12.595522+00:00","tas |
| Customer opens a dispute | F155 | customer→admin | PASS | task 116dcde4-a5a7-4f3c-867e-614586d2cc79: on /disputes, decision box on the job page, Needs you NO; shots/disputes/flows/dispute-in-list.png; shots/disputes/flows/dispute-job-page.png |
| Decide dispute: pay the worker | F156 | admin→customer | FAIL | the poster got no notification about the decision (the box says both people are told) |
| Viewer cannot hide a job | F210 | role | PASS | button enabled for Viewer: true; result "no box and no toast"; nothing written; shots/disputes/flows/viewer-hide-job.png |

### people

| Feature | F-ID | Direction | Result | Evidence |
|---|---|---|---|---|
| Pages render as admin | (a) | admin | PASS | 3 pages × 4 looks, no problem; e.g. `shots/people/admin-users-1280-light.png` |
| Pages render as finance | (a) | admin | PASS | 3 pages × 1 looks, no problem; e.g. `shots/people/finance-users-1280-light.png` |
| Pages render as sales | (a) | role | PASS | 3 pages × 1 looks, no problem; e.g. `shots/people/sales-users-1280-light.png` |
| Pages render as support | (a) | admin | PASS | 3 pages × 1 looks, no problem; e.g. `shots/people/support-users-1280-light.png` |
| Pages render as viewer | (a) | role | FAIL | /users/fa4e0001-0000-4000-8000-000000000001 1280/light: Viewer has enabled actions: Save note \| Save \| Add tag<br>/users/fa4e0001-0000-4000-8000-000000000001 375/dark: Viewer has enabled actions: Save note \| Save \| Add tag |
| Warn a person | F240 | admin→customer | PASS | toast "Warning sent. They will see it in their notifications."; notification kind admin_warning "A warning from TaskDrop"; shots/people/flows/warned-customer-notifications.png |
| New device appears in Devices | F260 | customer→admin | PASS | app_devices row 6768fac3-a7e3-4807-9038-b78abe631308 android; on person page; /devices rendered (true); shots/people/flows/device-person.png; shots/people/flows/devices.png |
| Delete an account | F255 | admin→customer | PASS | throwaway fa4e0001-0000-4000-8000-0000b6429515: banner shown; its old session now gets 401 UNAUTHENTICATED; shots/people/flows/deleted-banner.png |
| Suspend and let back in | F242/F243 | admin→customer | PASS | suspended: API answered 401 "Your session has expired. Please sign in again."; let back in: a new session works (true); shots/people/flows/suspended-person.png |
| Message a person | F250 | admin→customer | PASS | notification "e2e v2 note 1795928079367" (announcement); shots/people/flows/message-sent.png |
| Viewer cannot save a customer note | F245 | role | PASS | note box enabled for Viewer: false; server refused (no row), message "Live "; shots/people/flows/viewer-note.png |

### dashboard

| Feature | F-ID | Direction | Result | Evidence |
|---|---|---|---|---|
| Pages render as admin | (a) | admin | PASS | 2 pages × 4 looks, no problem; e.g. `shots/dashboard/admin-home-1280-light.png` |
| Pages render as finance | (a) | admin | PASS | 2 pages × 1 looks, no problem; e.g. `shots/dashboard/finance-home-1280-light.png` |
| Pages render as sales | (a) | role | PASS | 2 pages × 1 looks, no problem; e.g. `shots/dashboard/sales-home-1280-light.png` |
| Pages render as support | (a) | admin | PASS | 2 pages × 1 looks, no problem; e.g. `shots/dashboard/support-home-1280-light.png` |
| Pages render as viewer | (a) | role | PASS | 2 pages × 2 looks, no problem; e.g. `shots/dashboard/viewer-home-1280-light.png` |
| Needs you: kinds and promise hours | F060 | customer→admin | PASS | kinds {"Withdrawal":true,"Dispute":true,"Help request":true,"Copyright":false} (no copyright notice is open on staging if false); promises {"24 h":true,"48 h":true}; new help ticket d8cd278f-4315-43f7-b5e0-a2c897a49d6a; shots/dashboard/flows/needs-you.png |
| Post shows in Right now + live feed | F045/F050 | customer→admin | PASS | job bb8de67d-faf2-4332-98bb-1b4fb4afeddd: arrived live without reload; shots/dashboard/flows/live-feed-post.png |
| Escrow tile rises after a payment | F041 | customer→admin | PASS | escrow Held in escrow now ₹57,371.00 91 jobs. Worker gets 90%, TaskDrop keeps 10% + the 3% service fee. + 2 hired jobs not paid for yet (₹2,266.00) See the 91 jobs → Held in escrow now ₹57,474.00 92 jobs. Worker gets 90%, TaskDrop keeps 10% + the 3% service fee. + 2 hired jobs not paid for yet (₹2,266.00) See the 92 jobs after a ₹100 simulated hold; shots/dashboard/flows/escrow-tile-113.png |
| Developer sign-in switch and blocker | F070/F410 | admin→customer | PASS | blocker before 1, after 0; dev_otp_for_all false while off; shots/dashboard/flows/dev-signin-off-dashboard.png |

### safety

| Feature | F-ID | Direction | Result | Evidence |
|---|---|---|---|---|
| Pages render as admin | (a) | admin | PASS | 5 pages × 4 looks, no problem; e.g. `shots/safety/admin-support-1280-light.png` |
| Pages render as finance | (a) | admin | PASS | 5 pages × 1 looks, no problem; e.g. `shots/safety/finance-support-1280-light.png` |
| Pages render as sales | (a) | role | PASS | 5 pages × 1 looks, no problem; e.g. `shots/safety/sales-support-1280-light.png` |
| Pages render as support | (a) | admin | PASS | 5 pages × 1 looks, no problem; e.g. `shots/safety/support-support-1280-light.png` |
| Pages render as viewer | (a) | role | PASS | 5 pages × 2 looks, no problem; e.g. `shots/safety/viewer-support-1280-light.png` |
| Help request reply + resolve | F270/F272 | admin→customer | PASS | ticket 42aef190-45a3-4395-8d72-9d09cc3f4e58: reply in getTicket messages, status resolved; reply on the customer screen: false; shots/safety/flows/help-replied-resolved.png; shots/safety/flows/help-thread-customer.png |
| Copyright takedown + restore | F290/F295 | admin→customer | PASS | notice 13626724-68fb-46ac-aa85-2cc22cbce979 on job 1d0e3a74-6a21-45cf-a4e8-1c42620280d8: visible → gone → back; shots/safety/flows/copyright-taken-down.png; shots/safety/flows/copyright-restored.png |
| Report → Flagged + team alert link | F280/F298 | customer→admin | PASS | report on job fa4e0002-0000-4000-8000-00000000000d listed; newest report alert: none written; 83 alert links to reports/jobs; shots/safety/flows/alerts.png |
| Hide / show a chat message | F283 | admin→customer | PASS | message fa4e0006-0001-4000-8000-000000000169: in chat → hidden → shown; shots/safety/flows/flagged-message.png |
| Report review → Flagged; hide/show review | F280/F284 | customer→admin | PASS | review fa4e0006-0002-4000-8000-000000000030: flagged; profile list 1 → 0 → 1; shots/safety/flows/flagged-review.png |

### crm

| Feature | F-ID | Direction | Result | Evidence |
|---|---|---|---|---|
| Pages render as admin | (a) | admin | PASS | 5 pages × 4 looks, no problem; e.g. `shots/crm/admin-crm-1280-light.png` |
| Pages render as finance | (a) | admin | PASS | 5 pages × 1 looks, no problem; e.g. `shots/crm/finance-crm-1280-light.png` |
| Pages render as sales | (a) | role | PASS | 5 pages × 1 looks, no problem; e.g. `shots/crm/sales-crm-1280-light.png` |
| Pages render as support | (a) | admin | PASS | 5 pages × 1 looks, no problem; e.g. `shots/crm/support-crm-1280-light.png` |
| Pages render as viewer | (a) | role | PASS | 5 pages × 2 looks, no problem; e.g. `shots/crm/viewer-crm-1280-light.png` |
| Sign-up shows in hub + pipeline | F320 | customer→admin | PASS | new person Signup E2e 7154216: hub NO, People yes; shots/crm/flows/hub-signup.png |
| CSV export respects Hide test data | F340 | admin | FAIL | /api/crm/export?filter=all still has 249 test markers with Hide test data on; /api/crm/export?segment=1&role=any still has 2 test markers with Hide test data on |
| Broadcast to a segment | F330 | admin→customer | PASS | segment of 3 fake people ("e2e v2 fake segment 59570 (3)" → "Send to 3 people"); all 3 have the notification; shots/crm/flows/broadcast-sent.png |

### reports

| Feature | F-ID | Direction | Result | Evidence |
|---|---|---|---|---|
| Pages render as admin | (a) | admin | PASS | 2 pages × 4 looks, no problem; e.g. `shots/reports/admin-reports-1280-light.png` |
| Pages render as finance | (a) | admin | PASS | 2 pages × 1 looks, no problem; e.g. `shots/reports/finance-reports-1280-light.png` |
| Pages render as sales | (a) | role | PASS | 2 pages × 1 looks, no problem; e.g. `shots/reports/sales-reports-1280-light.png` |
| Pages render as support | (a) | admin | PASS | 2 pages × 1 looks, no problem; e.g. `shots/reports/support-reports-1280-light.png` |
| Pages render as viewer | (a) | role | PASS | 2 pages × 2 looks, no problem; e.g. `shots/reports/viewer-reports-1280-light.png` |
| New jobs change the tiles | F170 | customer→admin | PASS | "Jobs posted 503" → "Jobs posted 504"; shots/reports/flows/reports-after-job.png |
| Report CSV download | F175 | admin | PASS | 200 text/csv, 32 lines, header "﻿Day,New people,Jobs posted,Jobs finished,Cancellations,Disputes decided,Paid in" |
| Sales cannot see Business reports | F170 | role | PASS | /reports → /; export → 403; not in the Sales menu |

### settings

| Feature | F-ID | Direction | Result | Evidence |
|---|---|---|---|---|
| Pages render as admin | (a) | admin | PASS | 5 pages × 4 looks, no problem; e.g. `shots/settings/admin-settings-1280-light.png` |
| Pages render as finance | (a) | admin | PASS | 5 pages × 1 looks, no problem; e.g. `shots/settings/finance-settings-1280-light.png` |
| Pages render as sales | (a) | role | PASS | 5 pages × 1 looks, no problem; e.g. `shots/settings/sales-settings-1280-light.png` |
| Pages render as support | (a) | admin | PASS | 5 pages × 1 looks, no problem; e.g. `shots/settings/support-settings-1280-light.png` |
| Pages render as viewer | (a) | role | PASS | 5 pages × 2 looks, no problem; e.g. `shots/settings/viewer-settings-1280-light.png` |
| Walkthrough link | F406 | admin→customer | PASS | get_app_controls carries https://www.youtube.com/watch?v=e2eV2test01 (the app's How TaskDrop works reads cfg.walkthroughUrl) |
| Settings values reach the app | F370 | admin→customer | PASS | clearing_period_days 7 → 8; platformFees.clearingDays 8 |
| Role change audit row | F415 | admin | PASS | audit UPDATE admin_staff: {"staff_role":"viewer","updated_by":null} → {"staff_role":"support","updated_by":"fa4e0001-0000-4000-8000-00000000a001"}; shots/settings/flows/team-role-changed.png |
| Launch areas | F405 | admin→customer | PASS | app controls launchAreas on with 1 area(s); post in Delhi refused: "TaskDrop is coming to your area soon. You can look around, but posting jobs opens here later."; the refusal is the launch-areas message; the Explore note itself was not seen because the test person sits inside Hyderabad (inside the area); shots/settings/flows/launch-areas-explore.png |
| Per-platform switches, wording and banner | F380/F385 | admin→customer | PASS | {"maintenanceMessage":true,"minVersion":true,"updateLink":true,"banner":true,"postingRefusedOnIos":true,"webUntouched":true,"historyShows":true,"auditRows":2}; iOS post → "Posting new tasks is switched off for now. Please try again later."; shots/settings/flows/switch-history.png |

### rules-audit

| Feature | F-ID | Direction | Result | Evidence |
|---|---|---|---|---|
| Pages render as admin | (a) | admin | PASS | 4 pages × 4 looks, no problem; e.g. `shots/rules-audit/admin-settings-rules-1280-light.png` |
| Pages render as finance | (a) | admin | PASS | 4 pages × 1 looks, no problem; e.g. `shots/rules-audit/finance-settings-rules-1280-light.png` |
| Pages render as sales | (a) | role | PASS | 4 pages × 1 looks, no problem; e.g. `shots/rules-audit/sales-settings-rules-1280-light.png` |
| Pages render as support | (a) | admin | PASS | 4 pages × 1 looks, no problem; e.g. `shots/rules-audit/support-settings-rules-1280-light.png` |
| Pages render as viewer | (a) | role | PASS | 4 pages × 2 looks, no problem; e.g. `shots/rules-audit/viewer-settings-rules-1280-light.png` |
| Audit log before → after | F440 | admin | PASS | 13 recent staff rows with before/after (e.g. UPDATE admin_staff); page shows 37 "→"; shots/rules-audit/flows/audit-log.png |
| Rule creates a follow-up | F420 | customer→admin | PASS | 16 follow-up(s) made, e.g. "Dispute opened: follow up with the person"; on /crm/tasks: true; shots/rules-audit/flows/rule-follow-ups.png |

### catalog-feedback-promotions

| Feature | F-ID | Direction | Result | Evidence |
|---|---|---|---|---|
| Pages render as admin | (a) | admin | PASS | 3 pages × 4 looks, no problem; e.g. `shots/catalog-feedback-promotions/admin-catalog-1280-light.png` |
| Pages render as finance | (a) | admin | PASS | 3 pages × 1 looks, no problem; e.g. `shots/catalog-feedback-promotions/finance-catalog-1280-light.png` |
| Pages render as sales | (a) | role | PASS | 3 pages × 1 looks, no problem; e.g. `shots/catalog-feedback-promotions/sales-catalog-1280-light.png` |
| Pages render as support | (a) | admin | PASS | 3 pages × 1 looks, no problem; e.g. `shots/catalog-feedback-promotions/support-catalog-1280-light.png` |
| Pages render as viewer | (a) | role | PASS | 3 pages × 2 looks, no problem; e.g. `shots/catalog-feedback-promotions/viewer-catalog-1280-light.png` |
| Promotions: new + Stop | F310/F312 | admin→customer | BLOCKED | no active promotion by a fake seed person (the only active one belongs to a non-test account, left alone); starting one needs a payment (promotableTasks ok=true); shots/catalog-feedback-promotions/flows/promotions.png |
| Feedback: new post, status, reply, hide | F300/F305 | admin→customer | PASS | idea 11efcdbf-6b2e-4c54-8f8b-e0b778c95618: in admin; status planned, team reply and hide all reach the app; shots/catalog-feedback-promotions/flows/feedback-new.png; shots/catalog-feedback-promotions/flows/ideas-board-customer.png |
| Catalog: new term, rename, merge, hide | F166/F168 | admin→customer | PASS | customer addCatalogTerm ok=true (kept as own skill); test terms "Zeppelin polishing xkprh" + "Airship waxing xkprh" → in admin; rename → app shows "Zeppelin polishing xkprh pro"; merge → "Airship waxing xkprh" gone; hide → gone; shots/catalog-feedback-promotions/flows/catalog-new-terms.png; shots/catalog-feedback-promotions/flows/catalog-after.png |

### search-badges-signin

| Feature | F-ID | Direction | Result | Evidence |
|---|---|---|---|---|
| Pages render as admin | (a) | admin | PASS | 2 pages × 4 looks, no problem; e.g. `shots/search-badges-signin/admin-search-q-kiran-1280-light.png` |
| Pages render as finance | (a) | admin | PASS | 2 pages × 1 looks, no problem; e.g. `shots/search-badges-signin/finance-search-q-kiran-1280-light.png` |
| Pages render as sales | (a) | role | PASS | 2 pages × 1 looks, no problem; e.g. `shots/search-badges-signin/sales-search-q-kiran-1280-light.png` |
| Pages render as support | (a) | admin | PASS | 2 pages × 1 looks, no problem; e.g. `shots/search-badges-signin/support-search-q-kiran-1280-light.png` |
| Pages render as viewer | (a) | role | PASS | 2 pages × 2 looks, no problem; e.g. `shots/search-badges-signin/viewer-search-q-kiran-1280-light.png` |
| Sidebar badge rises after a customer action | F030 | customer→admin | PASS | Help requests badge 3 → 4; shots/search-badges-signin/flows/badge-after.png |
| Search finds withdrawals by name / amount | F193 | admin | FAIL | found by name false, by amount true |
| Typeahead by role | F194 | role | PASS | "heloooo": admin People(1), Payouts(5); sales People(1) |
| Hide test data in search | F020 | admin | PASS | fake people for "kiran": shown 4, hidden 0 |
| /login gate attribute | F001 | admin | PASS | data-v2="on"; signed-out /payouts → /login; console errors 0; shots/search-badges-signin/flows/login.png |

## Pass 2 per-area tables

Final pass 2 run (plus the B8 audit-event check run after it). `(a)` rows: one per role. Screenshot paths are under `e2e/v2/` on this computer; key ones were in `e2e/v2/shots/key/` (removed 21 Dec 2026, in git history).


### money

| Feature | F-ID | Direction | Result | Evidence |
|---|---|---|---|---|
| Pages render as admin | (a) | admin | FAIL | /payouts/f3cbd72a-2af4-4c63-b12c-64c7710e39f2 1280/light: sideways scroll 1290 > 1280<br>/payouts/f3cbd72a-2af4-4c63-b12c-64c7710e39f2 1280/dark: sideways scroll 1290 > 1280 |
| Pages render as finance | (a) | admin | FAIL | /payouts/f3cbd72a-2af4-4c63-b12c-64c7710e39f2 1280/light: sideways scroll 1290 > 1280 |
| Pages render as sales | (a) | role | PASS | 6 pages × 1 looks, no problem; e.g. `shots/money/sales-money-1280-light.png` |
| Pages render as support | (a) | admin | FAIL | /payouts/f3cbd72a-2af4-4c63-b12c-64c7710e39f2 1280/light: sideways scroll 1290 > 1280 |
| Pages render as viewer | (a) | role | FAIL | /payouts/f3cbd72a-2af4-4c63-b12c-64c7710e39f2 1280/light: sideways scroll 1290 > 1280 |
| Record payout paid (UTR) | F120 | admin→customer | PASS | toast "Recorded: ₹100.00 sent to Nandini Singh by upi."; listPayouts → paid with reference 695940106217; Money screen Withdrawals shows Paid + 695940106217; shots/money/flows/record-paid-admin.png; shots/money/flows/record-paid-customer-wallet.png |
| Give back a withdrawal | F121 | admin→customer | PASS | toast "₹100.00 is back in Nandini Singh's TaskDrop wallet. They can withdraw it again."; listPayouts → failed; Money screen shows Returned/Given back; shots/money/flows/give-back-admin.png; shots/money/flows/give-back-customer-wallet.png |
| Withdrawal request shows in Payouts + Needs you + badge | F090/F040 | customer→admin | PASS | payout 9cbc1dd2-5aea-419b-b91a-1b7df1712178: on /payouts, on /needs-you; sidebar Payouts "Payouts 17"; shots/money/flows/withdrawal-in-needs-you.png |
| Send refund | F130 | admin→customer | PASS | job "[e2e] admin v2 refund mx1kegf1" ₹103: toast "Razorpay accepted ₹103.00 back to Sandeep Sharma (ref rfnd_U5vDQN6STMn1F3). It usually reaches them in 5–7 working days."; Razorpay test refund rfnd_U5vD… for ₹103; off the refunds list; 1 escrow_refund audit row; shots/money/flows/refund-sent.png |
| Sent refund shows for the poster | F130 | admin→customer | FAIL | the poster of "[e2e] admin v2 refund mx1kegf1" sees nothing: no line in wallet activity or the money ledger, and no notification about the refund |
| Retry a stuck Plan B move | F104 | admin→customer | PASS | job "[e2e] admin v2 stuck move mx1kfvp1": hold failed → toast "Sent again: the release goes out on the next run. It stays in the list if it fails again." → 1 money_move_retry audit row → hold released; shots/money/flows/planb-move-failed.png |
| Money check: Mark explained | F140 | admin | PASS | toast "Marked explained. The note is in the audit log."; audit row money_check_explained target paid_not_credited:payment:fa4e0006-0007-4000-8000-000000000006; shots/money/flows/reconcile-explained.png |
| Sales refused by the server on money pages | F010 | role | PASS | streamed redirect to /, no page content: /money 200, /money/entries 200, /money/reconcile 200, /payouts 200, /refunds 200, /disputes 200, /settings 200 |
| Pause all money | F402 | admin→customer | PASS | getMoneyMode.paused=true; requestWithdrawal → 200 MONEY_PAUSED "Withdrawals are paused for a few minutes. Nothing was taken from your earnings. Please try again soon."; payouts 8→8; wallet 17000→17000; create-link → 409 MONEY_PAUSED; confirmRelease → "Task not found"; wallet page says paused: false; after Resume the same withdrawal works (payout 1924ee57-ee67-44ee-b7b4-9727d60008b8, kept for Record paid); shots/money/flows/paused-customer-wallet.png |

### disputes

| Feature | F-ID | Direction | Result | Evidence |
|---|---|---|---|---|
| Pages render as admin | (a) | admin | PASS | 3 pages × 4 looks, no problem; e.g. `shots/disputes/admin-disputes-1280-light.png` |
| Pages render as finance | (a) | admin | PASS | 3 pages × 1 looks, no problem; e.g. `shots/disputes/finance-disputes-1280-light.png` |
| Pages render as sales | (a) | role | PASS | 3 pages × 1 looks, no problem; e.g. `shots/disputes/sales-disputes-1280-light.png` |
| Pages render as support | (a) | admin | PASS | 3 pages × 1 looks, no problem; e.g. `shots/disputes/support-disputes-1280-light.png` |
| Pages render as viewer | (a) | role | PASS | 3 pages × 2 looks, no problem; e.g. `shots/disputes/viewer-disputes-1280-light.png` |
| Decide dispute: split | F157 | admin→customer | PASS | task f7e67634-06a9-454b-b0c2-2c55a6ed0dc4: toast "Split decided. ₹50.00 of the price counts as done; the rest goes back to the poster. Both people were told."; hold split release 4500 / refund 5300; job COMPLETED; notices poster 2, worker 2; job page: "An admin split the money: Ravi (seed worker) got ₹45.00, Lakshmi got ₹53.00 back."; shots/disputes/flows/job-after-split.png; shots/disputes/flows/decided-split.png; shots/disputes/flows/split-poster-wallet.png |
| Decide dispute: pay the worker | F156 | admin→customer | PASS | task 344f25c5-1bab-4431-aef4-77803b35575b: toast "Decided for the worker. Their share is released to them and the job is finished."; hold release_asked; job COMPLETED; poster "The problem was decided: the worker is paid", worker "The problem was decided: you are paid", both with the reason; no "approved your work"; job page: "An admin decided the work stands: Ravi (seed worker) is being paid ₹90.00. Lakshmi gets nothing back."; shots/disputes/flows/job-after-pay-worker.png; shots/disputes/flows/decided-worker.png |
| Decide dispute: refund the poster | F156 | admin→customer | PASS | task 38e9be6c-c617-4333-bcef-aaf5186b1523: toast "Decided for the poster. What they paid, service fee included, goes back to them and the job is cancelled."; hold refunded 10300; job CANCELLED; poster "The problem was decided: refund", worker "The problem was decided: refund", both with the reason; no "approved your work"; job page: "An admin refunded Lakshmi: ₹103.00 went back. Ravi (seed worker) got nothing."; shots/disputes/flows/job-after-refund.png; ledger line {"kind":"refunded","task_id":"38e9be6c-c617-4333-bcef-aaf5186b1523","created_at":"2026-11-29T08:21:29.238675+00:00","tas |
| Customer opens a dispute | F155 | customer→admin | PASS | task 91528d62-de63-419d-a735-737c04952d41: on /disputes, decision box on the job page, Needs you yes; shots/disputes/flows/dispute-in-list.png; shots/disputes/flows/dispute-job-page.png |
| Viewer cannot hide a job | F210 | role | PASS | button enabled for Viewer: false; result "button not enabled"; nothing written; shots/disputes/flows/viewer-hide-job.png |

### people

| Feature | F-ID | Direction | Result | Evidence |
|---|---|---|---|---|
| Pages render as admin | (a) | admin | PASS | 3 pages × 4 looks, no problem; e.g. `shots/people/admin-users-1280-light.png` |
| Pages render as finance | (a) | admin | PASS | 3 pages × 1 looks, no problem; e.g. `shots/people/finance-users-1280-light.png` |
| Pages render as sales | (a) | role | PASS | 3 pages × 1 looks, no problem; e.g. `shots/people/sales-users-1280-light.png` |
| Pages render as support | (a) | admin | PASS | 3 pages × 1 looks, no problem; e.g. `shots/people/support-users-1280-light.png` |
| Pages render as viewer | (a) | role | PASS | 3 pages × 2 looks, no problem; e.g. `shots/people/viewer-users-1280-light.png` |
| Warn a person | F240 | admin→customer | PASS | toast "Warning sent. They will see it in their notifications."; notification kind admin_warning "A warning from TaskDrop"; shots/people/flows/warned-customer-notifications.png |
| Suspend and let back in | F242/F243 | admin→customer | PASS | suspended: API answered 401 "Your session has expired. Please sign in again."; let back in: a new session works (true); shots/people/flows/suspended-person.png |
| Message a person | F250 | admin→customer | PASS | notification "e2e v2 note 1795940731394" (announcement); shots/people/flows/message-sent.png |
| New device appears in Devices | F260 | customer→admin | PASS | app_devices row 7bdaf72f-b814-4e09-a2dc-056e2aebeb55 android; on person page; /devices rendered (true); shots/people/flows/device-person.png; shots/people/flows/devices.png |
| Delete an account | F255 | admin→customer | PASS | throwaway fa4e0001-0000-4000-8000-0000b0750048: banner shown; its old session now gets 401 UNAUTHENTICATED; shots/people/flows/deleted-banner.png |
| Viewer cannot save a customer note | F245 | role | PASS | note box enabled for Viewer: false; server refused (no row), message "Live "; shots/people/flows/viewer-note.png |

### dashboard

| Feature | F-ID | Direction | Result | Evidence |
|---|---|---|---|---|
| Pages render as admin | (a) | admin | PASS | 2 pages × 4 looks, no problem; e.g. `shots/dashboard/admin-home-1280-light.png` |
| Pages render as finance | (a) | admin | PASS | 2 pages × 1 looks, no problem; e.g. `shots/dashboard/finance-home-1280-light.png` |
| Pages render as sales | (a) | role | PASS | 2 pages × 1 looks, no problem; e.g. `shots/dashboard/sales-home-1280-light.png` |
| Pages render as support | (a) | admin | PASS | 2 pages × 1 looks, no problem; e.g. `shots/dashboard/support-home-1280-light.png` |
| Pages render as viewer | (a) | role | PASS | 2 pages × 2 looks, no problem; e.g. `shots/dashboard/viewer-home-1280-light.png` |
| Needs you: kinds and promise hours | F060 | customer→admin | PASS | kinds {"Withdrawal":true,"Dispute":true,"Help request":true,"Copyright":false} (no copyright notice is open on staging if false); promises {"24 h":true,"48 h":true}; new help ticket 6984a785-6093-4cb2-a58e-8d2bfff17336; shots/dashboard/flows/needs-you.png |
| Post shows in Right now + live feed | F045/F050 | customer→admin | PASS | job 46faa3de-b4f3-4bbb-82fe-e446c4fa290c: arrived live without reload; shots/dashboard/flows/live-feed-post.png |
| Escrow tile rises after a payment | F041 | customer→admin | PASS | escrow Held in escrow now ₹57,371.00 91 jobs. Worker gets 90%, TaskDrop keeps 10% + the 3% service fee. + 2 hired jobs not paid for yet (₹2,266.00) See the 91 jobs → Held in escrow now ₹57,474.00 92 jobs. Worker gets 90%, TaskDrop keeps 10% + the 3% service fee. + 2 hired jobs not paid for yet (₹2,266.00) See the 92 jobs after a ₹100 simulated hold; shots/dashboard/flows/escrow-tile-164.png |
| Developer sign-in switch and blocker | F070/F410 | admin→customer | PASS | blocker before 1, after 0; dev_otp_for_all false while off; shots/dashboard/flows/dev-signin-off-dashboard.png |

### safety

| Feature | F-ID | Direction | Result | Evidence |
|---|---|---|---|---|
| Pages render as admin | (a) | admin | PASS | 5 pages × 4 looks, no problem; e.g. `shots/safety/admin-support-1280-light.png` |
| Pages render as finance | (a) | admin | PASS | 5 pages × 1 looks, no problem; e.g. `shots/safety/finance-support-1280-light.png` |
| Pages render as sales | (a) | role | PASS | 5 pages × 1 looks, no problem; e.g. `shots/safety/sales-support-1280-light.png` |
| Pages render as support | (a) | admin | PASS | 5 pages × 1 looks, no problem; e.g. `shots/safety/support-support-1280-light.png` |
| Pages render as viewer | (a) | role | PASS | 5 pages × 2 looks, no problem; e.g. `shots/safety/viewer-support-1280-light.png` |
| Help request reply + resolve | F270/F272 | admin→customer | PASS | ticket db3d83b0-14dd-446a-a914-47b55c34267b: reply in getTicket messages, status resolved; reply on the customer screen: true; shots/safety/flows/help-replied-resolved.png; shots/safety/flows/help-thread-customer.png |
| Report review → Flagged; hide/show review | F280/F284 | customer→admin | PASS | review fa4e0006-0002-4000-8000-00000000002a: flagged; profile list 1 → 0 → 1; shots/safety/flows/flagged-review.png |
| Hide / show a chat message | F283 | admin→customer | PASS | message fa4e0006-0001-4000-8000-000000000169: in chat → hidden → shown; shots/safety/flows/flagged-message.png |
| Copyright takedown + restore | F290/F295 | admin→customer | PASS | notice 1fe115d5-0aec-4603-ac28-8ca93f35a8d5 on job b1ef7a1c-68a9-48a2-9bfc-9fbeeb06916d: visible → gone → back; shots/safety/flows/copyright-taken-down.png; shots/safety/flows/copyright-restored.png |
| Report → Flagged + team alert link | F280/F298 | customer→admin | PASS | report on job fa4e0002-0000-4000-8000-000000000003 listed; newest report alert: none written; 85 alert links to reports/jobs; shots/safety/flows/alerts.png |

### crm

| Feature | F-ID | Direction | Result | Evidence |
|---|---|---|---|---|
| Pages render as admin | (a) | admin | PASS | 5 pages × 4 looks, no problem; e.g. `shots/crm/admin-crm-1280-light.png` |
| Pages render as finance | (a) | admin | PASS | 5 pages × 1 looks, no problem; e.g. `shots/crm/finance-crm-1280-light.png` |
| Pages render as sales | (a) | role | PASS | 5 pages × 1 looks, no problem; e.g. `shots/crm/sales-crm-1280-light.png` |
| Pages render as support | (a) | admin | PASS | 5 pages × 1 looks, no problem; e.g. `shots/crm/support-crm-1280-light.png` |
| Pages render as viewer | (a) | role | PASS | 5 pages × 2 looks, no problem; e.g. `shots/crm/viewer-crm-1280-light.png` |
| Broadcast to a segment | F330 | admin→customer | PASS | segment of 3 fake people ("e2e v2 fake segment 94612 (3)" → "Send to 3 people"); all 3 have the notification; shots/crm/flows/broadcast-sent.png |
| Sign-up shows in hub + pipeline | F320 | customer→admin | PASS | new person Signup E2e 1507064: hub NO, People yes; shots/crm/flows/hub-signup.png |
| CSV export respects Hide test data | F340 | admin | PASS | /api/crm/export?filter=all: test rows shown 251 / hidden 0; /api/crm/export?segment=1&role=any: test rows shown 251 / hidden 0; /api/crm/leads/export: test rows shown 0 / hidden 0 |

### reports

| Feature | F-ID | Direction | Result | Evidence |
|---|---|---|---|---|
| Pages render as admin | (a) | admin | PASS | 2 pages × 4 looks, no problem; e.g. `shots/reports/admin-reports-1280-light.png` |
| Pages render as finance | (a) | admin | PASS | 2 pages × 1 looks, no problem; e.g. `shots/reports/finance-reports-1280-light.png` |
| Pages render as sales | (a) | role | PASS | 2 pages × 1 looks, no problem; e.g. `shots/reports/sales-reports-1280-light.png` |
| Pages render as support | (a) | admin | PASS | 2 pages × 1 looks, no problem; e.g. `shots/reports/support-reports-1280-light.png` |
| Pages render as viewer | (a) | role | PASS | 2 pages × 2 looks, no problem; e.g. `shots/reports/viewer-reports-1280-light.png` |
| New jobs change the tiles | F170 | customer→admin | PASS | "Jobs posted 531" → "Jobs posted 532"; shots/reports/flows/reports-after-job.png |
| Report CSV download | F175 | admin | PASS | 200 text/csv, 32 lines, header "﻿Day,New people,Jobs posted,Jobs finished,Cancellations,Disputes decided,Paid in" |
| Sales cannot see Business reports | F170 | role | PASS | /reports → /; export → 403; not in the Sales menu |

### settings

| Feature | F-ID | Direction | Result | Evidence |
|---|---|---|---|---|
| Pages render as admin | (a) | admin | PASS | 5 pages × 4 looks, no problem; e.g. `shots/settings/admin-settings-1280-light.png` |
| Pages render as finance | (a) | admin | PASS | 5 pages × 1 looks, no problem; e.g. `shots/settings/finance-settings-1280-light.png` |
| Pages render as sales | (a) | role | PASS | 5 pages × 1 looks, no problem; e.g. `shots/settings/sales-settings-1280-light.png` |
| Pages render as support | (a) | admin | PASS | 5 pages × 1 looks, no problem; e.g. `shots/settings/support-settings-1280-light.png` |
| Pages render as viewer | (a) | role | PASS | 5 pages × 2 looks, no problem; e.g. `shots/settings/viewer-settings-1280-light.png` |
| Launch areas | F405 | admin→customer | PASS | app controls launchAreas on with 1 area(s); post in Delhi refused: "TaskDrop is coming to your area soon. You can look around, but posting jobs opens here later."; Explore note shown: true; shots/settings/flows/launch-areas-explore.png |
| Walkthrough link | F406 | admin→customer | PASS | get_app_controls carries https://www.youtube.com/watch?v=e2eV2test01 (the app's How TaskDrop works reads cfg.walkthroughUrl) |
| Per-platform switches, wording and banner | F380/F385 | admin→customer | PASS | {"maintenanceMessage":true,"minVersion":true,"updateLink":true,"banner":true,"postingRefusedOnIos":true,"webUntouched":true,"historyShows":true,"auditRows":2}; iOS post → "Posting new tasks is switched off for now. Please try again later."; shots/settings/flows/switch-history.png |
| Settings values reach the app | F370 | admin→customer | PASS | clearing_period_days 7 → 8; platformFees.clearingDays 8 |
| Role change audit row | F415 | admin | PASS | audit UPDATE admin_staff: {"staff_role":"viewer"} → {"staff_role":"support"}; shots/settings/flows/team-role-changed.png |

### rules-audit

| Feature | F-ID | Direction | Result | Evidence |
|---|---|---|---|---|
| Pages render as admin | (a) | admin | PASS | 4 pages × 4 looks, no problem; e.g. `shots/rules-audit/admin-settings-rules-1280-light.png` |
| Pages render as finance | (a) | admin | PASS | 4 pages × 1 looks, no problem; e.g. `shots/rules-audit/finance-settings-rules-1280-light.png` |
| Pages render as sales | (a) | role | PASS | 4 pages × 1 looks, no problem; e.g. `shots/rules-audit/sales-settings-rules-1280-light.png` |
| Pages render as support | (a) | admin | PASS | 4 pages × 1 looks, no problem; e.g. `shots/rules-audit/support-settings-rules-1280-light.png` |
| Pages render as viewer | (a) | role | PASS | 4 pages × 2 looks, no problem; e.g. `shots/rules-audit/viewer-settings-rules-1280-light.png` |
| Rule creates a follow-up | F420 | customer→admin | PASS | 28 follow-up(s) made, e.g. "Dispute opened: follow up with the person"; on /crm/tasks: true; shots/rules-audit/flows/rule-follow-ups.png |
| Audit log before → after | F440 | admin | PASS | 13 recent staff rows with before/after (e.g. UPDATE admin_staff); page shows 47 "→"; shots/rules-audit/flows/audit-log.png |
| Audit: event rows read as before → after | F440 | admin | PASS | 10 event row(s) (e.g. feedback.status); the page shows them as before → after; shots/rules-audit/flows/audit-events.png |

### catalog-feedback-promotions

| Feature | F-ID | Direction | Result | Evidence |
|---|---|---|---|---|
| Pages render as admin | (a) | admin | PASS | 3 pages × 4 looks, no problem; e.g. `shots/catalog-feedback-promotions/admin-catalog-1280-light.png` |
| Pages render as finance | (a) | admin | PASS | 3 pages × 1 looks, no problem; e.g. `shots/catalog-feedback-promotions/finance-catalog-1280-light.png` |
| Pages render as sales | (a) | role | PASS | 3 pages × 1 looks, no problem; e.g. `shots/catalog-feedback-promotions/sales-catalog-1280-light.png` |
| Pages render as support | (a) | admin | PASS | 3 pages × 1 looks, no problem; e.g. `shots/catalog-feedback-promotions/support-catalog-1280-light.png` |
| Pages render as viewer | (a) | role | PASS | 3 pages × 2 looks, no problem; e.g. `shots/catalog-feedback-promotions/viewer-catalog-1280-light.png` |
| Catalog: new term, rename, merge, hide | F166/F168 | admin→customer | PASS | customer addCatalogTerm ok=true (kept as own skill); test terms "Zeppelin polishing yhbfj" + "Airship waxing yhbfj" → in admin; rename → app shows "Zeppelin polishing yhbfj pro"; merge → "Airship waxing yhbfj" gone; hide → gone; shots/catalog-feedback-promotions/flows/catalog-new-terms.png; shots/catalog-feedback-promotions/flows/catalog-after.png |
| Feedback: new post, status, reply, hide | F300/F305 | admin→customer | PASS | idea 4e508ab0-1461-472d-bc6b-8516e141f2c9: in admin; status planned, team reply and hide all reach the app; shots/catalog-feedback-promotions/flows/feedback-new.png; shots/catalog-feedback-promotions/flows/ideas-board-customer.png |
| Promotions: new + Stop | F310/F312 | admin→customer | FAIL | unused part ₹20 expected back in the wallet, saw ₹0 |

### search-badges-signin

| Feature | F-ID | Direction | Result | Evidence |
|---|---|---|---|---|
| Pages render as admin | (a) | admin | PASS | 2 pages × 4 looks, no problem; e.g. `shots/search-badges-signin/admin-search-q-kiran-1280-light.png` |
| Pages render as finance | (a) | admin | PASS | 2 pages × 1 looks, no problem; e.g. `shots/search-badges-signin/finance-search-q-kiran-1280-light.png` |
| Pages render as sales | (a) | role | PASS | 2 pages × 1 looks, no problem; e.g. `shots/search-badges-signin/sales-search-q-kiran-1280-light.png` |
| Pages render as support | (a) | admin | PASS | 2 pages × 1 looks, no problem; e.g. `shots/search-badges-signin/support-search-q-kiran-1280-light.png` |
| Pages render as viewer | (a) | role | PASS | 2 pages × 2 looks, no problem; e.g. `shots/search-badges-signin/viewer-search-q-kiran-1280-light.png` |
| Sidebar badge rises after a customer action | F030 | customer→admin | PASS | Help requests badge 7 → 8; shots/search-badges-signin/flows/badge-after.png |
| Search finds withdrawals by name / amount | F193 | admin | PASS | withdrawal 1924ee57-ee67-44ee-b7b4-9727d60008b8: by name "Nandini" true, by amount "100" true; shots/search-badges-signin/flows/search-amount.png |
| Typeahead by role | F194 | role | PASS | "Nandini": admin People(2), Payouts(5); sales People(2) |
| Hide test data in search | F020 | admin | PASS | fake people for "kiran": shown 4, hidden 0 |
| /login gate attribute | F001 | admin | PASS | data-v2="on"; signed-out /payouts → /login; console errors 0; shots/search-badges-signin/flows/login.png |
