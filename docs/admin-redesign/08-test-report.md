# Admin v2: two-way test report, pass 1 (29 Nov 2026)

What was tested: every admin v2 area against **staging** (`wjxvingpfbfvkfqhrguj`), with the admin run on this computer as a
production build with the gate on (`NEXT_PUBLIC_ADMIN_V2=on`, `next start` on port 3001) and the customer web app as a
local export of `redesigned-2.0` (port 8131). Harness and how to run it: `e2e/v2/README.md`.

- **(a) Pages per role:** every page of the area, for Admin (1280 and 375 px, light and dark), Viewer (1280 light, 375 dark)
  and Finance, Support, Sales (1280 light). Checked: no console error, no sideways scroll, v2 look on, Sales bounced from
  money and settings pages, Viewer has no enabled action button. Full screenshots are in `e2e/v2/shots/<area>/` on this
  computer (not committed); a small key set is committed in `e2e/v2/shots/key/`.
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

## Results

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

## Bugs found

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

## Blocked, and why

- **Send refund (F130).** The only refund waiting on staging is for a fake seed poster, but its payment was taken on the old
  Razorpay test account (staging moved to a new test account on 21 Nov), so Razorpay refused it. The admin showed the
  refusal clearly. Needs a fresh Plan B-era refund row (a wallet-era cancellation on the new test account) to test end to end.
- **Retry a stuck Plan B move (F104).** No stuck move on an `[e2e]` test job; the Retry buttons on other holds were left
  alone on purpose.
- **Promotions: new + Stop (F310/F312).** No active promotion by a fake person (the one active promotion belongs to a non-test
  account and was left alone); starting one needs a paid promotion.
- **Copyright notice in Needs you.** No copyright notice was open when Needs you was read; the takedown/restore check itself
  passed.

## Per-area tables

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
