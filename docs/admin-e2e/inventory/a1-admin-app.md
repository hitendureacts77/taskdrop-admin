# TaskDrop admin app: what staff can SEE and DO (inventory)

Repo: `C:\complete taskdrop\Taskdrop administrator`, branch `redesigned-2.0`, read 9 Dec 2026. Read-only; nothing edited.
Paths below are under `src/`. "v2" = new admin look, "v1" = old look.

## 0. How the rules work (read this first)

**Staff roles** (`lib/staff-roles.ts`): `admin`, `finance`, `support`, `sales`, `viewer`. No `admin_staff` row = full admin. A read error = refused. An unknown stored role = Viewer.

| Role | SEE | CHANGE (staffCan area) |
|---|---|---|
| admin | everything | money + people + admin |
| finance | everything | money only (payouts, refunds, disputes, promotions stop, money check, cancel-and-refund) |
| support | everything | people only (help requests, CRM, suspend/warn, copyright, flagged content, feedback, catalog, saved replies, leads) |
| sales | NOT money pages, NOT settings pages (`requireSeeing` redirects to `/`) | people only |
| viewer | everything | nothing (every button locked). Also cannot mark alerts read (`staffCanMarkAlerts`) |

- `staffCanSee(role, 'money'|'settings')` is only `role !== 'sales'`. "Money" pages = `/money`, `/money/entries`, `/money/reconcile`, `/payouts`, `/refunds`, `/disputes`, `/promotions`, `/reports`. "Settings" pages = all `/settings/*`.
- Every page starts with `requireAdmin()` (not signed in -> `/login`, not an admin -> `/not-authorized`). Pages Sales may not see use `requireSeeing('money'|'settings')` (lib/data/shared.ts:41).
- Every server action starts with `requireAdmin()` then `staffGate(area)` (lib/staff.ts:7, refusal text "Your staff role (X) can't do this. Ask a full admin." and a `staff_gate_refused` security event).
- Money and admin actions also call `moneyMfaGate()` (lib/mfa.ts:41): refused unless the session has an authenticator code, **only when** setting `admin_require_mfa` is on (it is ON when the row is missing). v2 screens say "no authenticator codes" and show the enrol button disabled ("later"); the switch itself is disabled ("Off for now").
- v2 buttons (`components/v2/Confirm.tsx`) lock themselves per role (`components/v2/roles.ts`, area money/people/admin/any); `any` = every role except Viewer. The server action checks again.
- Tiers in `Confirm`: tier 1 = runs at once with toast + optional Undo; tier 2 = box saying what happens (+ reason box); tier 3 = type a word or the amount. Box always shows STAGING or PRODUCTION. Undo exists only where an `undo=` is given (see section 4).
- The database checks the staff role again inside the RPCs (private.staff_can) and writes the audit log.

**v2 gate** (`lib/v2-gate.ts`, `lib/v2-gate-server.ts`): v2 shows only if build env `NEXT_PUBLIC_ADMIN_V2 === 'on'` AND the app control `environment` is exactly `"staging"`. Anything else (missing, "Staging", failed read) = v1. So **production (Vercel-made URL) runs v1**. Also v2 only: "Hide test data" cookie (`getHideTestData`, fake seed `fa4e0001-*` people and `[e2e]` jobs), theme cookie, new shell (`V2Shell`), CSV exports (refunds, money entries, audit return 404 when v2 is off).

**Old (v1) and new (v2) both exist** for almost every page. Pages with **v2 only**: `/payouts` (v1 shows one sentence: "Payouts are on the new admin look only. Switch to it to pay workers."), `/settings/replies`, `/support/replies` (both `notFound()` in v1). v1 `SupportView` has no assign / priority / notes / saved replies; v1 flagged content has no bulk dismiss.

## 1. Menu (side nav)

v2 menu (`components/v2/nav.ts`, in this order; Sales hides items marked money/admin):

| Group | Items (label -> route) |
|---|---|
| Today | Dashboard `/`; Needs you `/needs-you` (live badge) |
| Money (hidden from Sales) | Earnings & escrow `/money`; Payouts `/payouts` (NO badge); Refunds `/refunds` (badge); Disputes `/disputes` (badge); Money check `/money/reconcile` (badge); Promotions `/promotions` |
| Jobs & people | Jobs `/tasks`; People `/users`; Devices `/devices` |
| Help & safety | Help requests `/support` (badge); Flagged content `/reports-queue` (badge); Copyright notices `/copyright` (badge); Team alerts `/alerts` (badge); Feedback board `/feedback` (badge); Skills & categories `/catalog` (badge) |
| Customers | Customer hub `/crm`; Follow-ups & pipeline `/crm/tasks`; Leads `/crm/leads`; Segments `/crm/segments`; Messages `/crm/messages` |
| Reports & settings | Business reports `/reports` (hidden from Sales); Team performance `/team/performance`; Settings `/settings/team` (hidden from Sales; tabs below); My security `/security` |

Settings tabs (`components/v2/settings/SettingsHead.tsx`): Team & access `/settings/team`, Money & timing `/settings`, App switches `/settings/switches`, Rules `/settings/rules`, Web, Android & iOS `/settings/controls`, Saved replies `/settings/replies`, Integrations `/settings/integrations`, System health `/settings/health`, Audit log `/settings/audit`, My security `/security`.

Not in the menu but reachable: `/search` (top-bar box), `/money/entries` ("All entries" link), `/support/replies` (link from Help requests), `/tasks/[id]`, `/users/[id]`, `/support/[id]`.

v1 menu (`components/Sidebar.tsx`): Dashboard, Needs you now; Earnings & escrow, Refunds, Money check; Jobs, People, Devices, Disputes, Reports, Alerts, Help requests, Copyright notices, Feedback board, Skills & categories, Promotions; Customer hub, Follow-ups & pipeline, Leads, Segments, Messages; Business reports, Team performance, Admin & configuration, Security. **No Payouts entry in v1.**

Top bar (both looks): search box, live indicator, team-alerts toggle (this browser only), Money chip, "Unlock money actions" chip (when MFA required and not verified), date, your email -> `/security`, role chip, Sign out (`signOutAction`, `app/(dashboard)/layout.tsx:19`, `endPanelSession()`).

## 2. Pages: what each shows, who sees it, what it can do

Role columns: S = who SEES the page. D = who can DO its actions. (A admin, F finance, Su support, Sa sales, V viewer.) "money-see" = A F Su V (not Sales).

| # | Route | What it shows (plain words) | S | D | Actions on it (see section 3 for the code) |
|---|---|---|---|---|---|
| 1 | `/` Dashboard | Money held, earnings, today's counts, live feed, "right now", system health, device tools, launch blocker if developer sign-in is ON. Sales gets a customers-and-jobs dashboard with no money. | all | link-only | none (links only; developer sign-in blocker links to App switches) |
| 2 | `/needs-you` | Everything waiting on a person, most urgent first: refunds owed, disputes, help requests, copyright notices. Filter by kind. Updates by itself. | all (Sales sees only non-money kinds) | none | none (links to each item) |
| 3 | `/alerts` | Team alerts list (unread / all). Read state is ONE value for the whole team. Money alerts hidden from Sales. | all | A F Su Sa (not V) | Mark all as read, mark selected read/unread (undo) |
| 4 | `/catalog` | Skills and categories people typed, with use counts and phrases; filter; tabs skill/category. | all | A Su Sa | Rename, Add phrase, Remove phrase (x), Merge into..., Hide, Unhide |
| 5 | `/copyright` | Copyright takedown notices, status, deadlines. Log-a-notice form. | all | A Su Sa | Log a notice, Take down the photo, Close the whole post, Take down profile photo, Reject, Counter-notice received, Restore |
| 6 | `/crm` Customer hub | Customer counts, tags with counts, recent notes, funnel. | all | A Su Sa | Delete tag, Done (note), CSV export link |
| 7 | `/crm/tasks` Follow-ups & pipeline | Follow-ups (mine / all / done) and a pipeline board. | all | A Su Sa | Add follow-up, Finish / Reopen (undo) |
| 8 | `/crm/leads` | Leads list with stage and owner, filter, CSV. | all | A Su Sa | Add lead, Edit lead (stage, note, owner), CSV export |
| 9 | `/crm/segments` | People filtered by role/tag/etc, saved segments, owner filter, paging, bulk owner. | all | A Su Sa | Save segment, Delete segment, Assign owner (bulk), People CSV, "Message these people" link |
| 10 | `/crm/messages` | Audiences with counts, history of broadcasts sent (30). | all | A Su Sa | Review and send (broadcast to an audience) |
| 11 | `/devices` | Devices summary by platform with minimum app version per platform. Read-only for every role. | all | none | none |
| 12 | `/disputes` | Open disputes with held money. | money-see | A F | none on the list (decide is on the job page) |
| 13 | `/feedback` | Public ideas board (tabs) + private notes; counts. | all | A Su Sa | Set status, Reply as the TaskDrop team, Hide idea, Put back, Hide comment, Show comment |
| 14 | `/money` Earnings & escrow | Earnings, range chart, escrow list per job, whose money, latest entries, Plan B moves (v2). | money-see | A F (retry) | Retry a stuck Plan B move; link to entries / CSV |
| 15 | `/money/entries` | Earnings entries (filter by when and kind), keyset paging, CSV (v2). | money-see | none | CSV export (v2) |
| 16 | `/money/reconcile` | Money check: lines that don't add up (payment never completed, job funded without payment) + run history. | money-see | A F | Mark explained (reason) (v2) |
| 17 | `/needs-you` | (see row 2) | | | |
| 18 | `/payouts` | Workers' money to send by hand: tabs Due / Sent / Failed, four tiles, UPI or bank details, UTR. **v2 only.** | money-see | A F | Mark as sent (UTR), Mark failed |
| 19 | `/promotions` | Promotions bought by posters, status, amounts. | money-see | A F | Stop (type STOP), Send refund (failed promotion refund) |
| 20 | `/refunds` | Refunds owed to posters after cancellation, amounts, payment id. | money-see | A F | Send refund (type the amount), CSV export (v2) |
| 21 | `/reports` | Business reports: 7/30/90/365 days, funnel, retention, promotion ROI, marketplace numbers; CSV. | money-see | none | CSV export |
| 22 | `/reports-queue` Flagged content | Reports from people (open / handled). Detail cards for chat message, review, job, person. | all | A Su Sa | Hide/Show message, Remove/Put back review, Warn them, Mark acted on, Dismiss, Put back in Open, bulk Dismiss/Reopen |
| 23 | `/search` | Search jobs and people (and by phone/email via Find). | all | none | Find by contact (full phone/email only for A, Su; audited) |
| 24 | `/security` | Your sign-in, authenticator app status and setup; session length and idle time. | all | self | Authenticator set up / verify (`/api/auth/mfa`) |
| 25 | `/settings` Money & timing | Editable money settings (service fee %, cancel penalty %, review days, video seconds, SMS daily cap, promotion budgets/durations, new-account limits). | not Sales | A | Change (type CHANGE) |
| 26 | `/settings/audit` | Audit log: who changed what, before -> after, filters by area, search, paging, CSV (v2). | not Sales | none | CSV export |
| 27 | `/settings/controls` | Web / Android / iOS switches, maintenance, minimum version, update links, launch areas, walkthrough link, history. | not Sales | A (money switches: A F) | Turn on/off switch, Save text, Launch areas on/off, Add/Remove area, Walkthrough link |
| 28 | `/settings/health` | System health checks. Read-only. | not Sales | none | none |
| 29 | `/settings/integrations` | Which services are connected, sign-in allowlist (masked for roles other than A, Su), idle setting. Read-only. | not Sales | none | none |
| 30 | `/settings/replies` | Saved replies for help requests (v2 only, 404 in v1). | not Sales | A Su Sa | Add / Edit / Remove saved reply |
| 31 | `/settings/rules` | Automatic CRM rules (e.g. follow-up after N days). Old "topped up / wallet" rules tagged "may never fire". | not Sales | A | Add rule, Turn on/off, Edit, Delete |
| 32 | `/settings/switches` | App switches: developer sign-in, authenticator (disabled), AI helper, task alerts, AI chat checks, pause all money; shows money flow/provider/payout rail (read-only). | not Sales | A | Developer sign-in on/off, Pause/Resume money, AI helper, AI limits, AI chat on/off + cap, AI blocked person, Task alerts |
| 33 | `/settings/team` | Staff list with role, authenticator, last sign-in, alerts toggle; allowlist. | not Sales | A | Add admin, Change role, Staff alerts toggle (self allowed), Remove, End all staff sessions |
| 34 | `/support` | Help requests: tabs waiting/answered/resolved/all, filters, metrics, bulk select. | all | A Su Sa | Bulk Mark as resolved / Reopen |
| 35 | `/support/[id]` | One help request: thread, person summary, next waiting, saved replies. Full phone/email only for A, Su, and only after an audit row is written. | all | A Su Sa | Reply, Mark as resolved, Assign, Set priority, Add private note |
| 36 | `/support/replies` | Saved replies under Help requests (v2 only). | all | A Su Sa | Add / Edit / Remove saved reply |
| 37 | `/tasks` | Jobs list: filters (incl. escrow), search, paging 30, held-money tile (hidden for Sales). | all (money zeroed for Sales) | none | none (links) |
| 38 | `/tasks/[id]` | One job: status, people, money split, Plan B hold, photos, dispute, moderation state. Money emptied for Sales. | all | see right | Decide dispute (worker / poster / split, type DECIDE) A F; Cancel and refund (OPEN/LOCKED jobs) A F; Hide this job / Make visible again A Su Sa; Change category A Su Sa |
| 39 | `/team/performance` | Per staff member: what they handled in 7/30/90 days. | all | none | none (no role check; everyone sees everyone's numbers) |
| 40 | `/users` | People list: filters (workers, posters, suspended...), tag, search, paging, Hide-test-data; CSV; Find by contact. | all | link | CSV export (no role check, contacts masked by role), Find by contact |
| 41 | `/users/[id]` | One person with tabs Overview / Money / Follow-ups / Devices / Audit; timeline, notes, tags, warnings, owner. Money tab never for Sales. | all (contacts full only A, Su, audited) | A Su Sa (admin-only ones marked) | Warn, Suspend, Let back in, Fix a wrong birth date, Delete account (A), Sign out everywhere (A), Add/Edit/Delete note, Add/Remove tag, Assign owner, Add follow-up, Send message |

(Row 17 repeats row 2 so numbering matches the brief order. **Distinct pages: 40** `page.tsx` files under `(dashboard)`: 38 listed + home + `payouts/[id]` was NOT found at the time of the final check; a first `find` listing showed `payouts/[id]/page.tsx` and `not-found.tsx` but the folder was gone minutes later, branch was `redesigned-2.0`, so another session may be touching the tree. Not counted.)

Other `(dashboard)` files: `layout.tsx`, `loading.tsx`, `error.tsx`, `not-found.tsx`. Outside the dashboard: `/login`, `/not-authorized` (has a server action), `/auth/*`, `/api/*` (see section 3C).

## 3. Every action

### 3A. Server actions (name on screen -> function file:line -> what is behind it)

Gate column: `P`= staffGate('people'), `M`= staffGate('money'), `A`= staffGate('admin'); `MFA` = also `moneyMfaGate()`. All also call `requireAdmin()`.

**Money (`lib/actions.ts`, `lib/v2/*`)**

| On screen | Function | Gate | Behind it |
|---|---|---|---|
| Mark as sent (Payouts) | `markPayoutSent` actions.ts:91 | M, MFA | RPC `admin_mark_payout_sent` (utr, note) |
| Mark failed | `markPayoutFailed` actions.ts:112 | M, MFA | RPC `admin_mark_payout_failed` |
| Send refund (Refunds) | `sendRefund` actions.ts:236 | M, MFA | Edge function `razorpay` action `refund-escrow` (Razorpay sends money back) |
| Cancel and refund (job page) | `cancelTaskWithRefund` actions.ts:66 | M, MFA | RPC `admin_cancel_task_with_refund` |
| Final decision: worker / poster (v1 buttons and v2 via DecideDispute) | `resolveDispute` actions.ts:30 | M, MFA | RPC `admin_resolve_dispute` |
| Confirm decision (v2: split) | `decideDisputeV2` v2/jobs-actions.ts:21 | M, MFA, word DECIDE, reason >= 5 chars | worker/poster -> `resolveDispute`; split -> RPC `admin_resolve_dispute_split` |
| Stop (promotion) | `stopPromotion` actions.ts:172 | M, MFA | RPC `admin_pause_promotion`, then edge function `razorpay` `refund-promotion` for the unused part |
| Send refund (promotion) | `sendPromotionRefund` actions.ts:208 | M, MFA | edge function `razorpay` `refund-promotion` |
| Mark explained (Money check) | `markMoneyCheckExplained` v2/money-actions.ts:34 | M, MFA | RPC `admin_mark_money_check_explained` |
| Retry now (Plan B move) | `retryPlanBMove` v2/money-actions.ts:62 | M, MFA, word RETRY | RPC `admin_plan_b_retry_move` |
| Change (Money & timing) | `updateSetting` actions.ts:404 | A, MFA, type CHANGE | table write `settings` update, only 10 allowed keys with min/max |

**Help requests (`lib/actions.ts`, `lib/v2/bulk-actions.ts`, `lib/v2/reply-actions.ts`)** all gate `P`

| On screen | Function | Behind it |
|---|---|---|
| Reply | `replyTicket` actions.ts:283 | RPC `reply_support_ticket` (+ `resolve_support_ticket` if "reply and resolve") |
| Mark as resolved | `resolveTicket` actions.ts:311 | RPC `resolve_support_ticket` |
| Assign | `assignTicket` actions.ts:327 | RPC `assign_support_ticket` |
| Priority | `setTicketPriority` actions.ts:347 | RPC `set_support_priority` |
| Add private note | `addTicketNote` actions.ts:365 | RPC `add_support_note` |
| Bulk Mark as resolved | `resolveTicketsV2` bulk-actions.ts:74 | `support_tickets` read, RPC `resolve_support_ticket` each, `admin_log_event` |
| Bulk Reopen | `reopenTicketsV2` bulk-actions.ts:100 | RPC `admin_reopen_support_ticket` each |
| Add / Edit saved reply | `saveSavedReply` reply-actions.ts:28 | RPC `admin_save_support_reply` |
| Remove saved reply | `deleteSavedReply` reply-actions.ts:44 | RPC `admin_delete_support_reply` |

**Flagged content, jobs, follow-ups (`lib/growth-actions.ts`, `lib/v2/safety-actions.ts`, `lib/v2/people-actions.ts`)** all gate `P`

| On screen | Function | Behind it |
|---|---|---|
| Mark acted on / Dismiss | `resolveReport` growth:35; v2 `resolveReportV2` safety:43 | RPC `admin_resolve_report` |
| Warn them / Warn (person page) | `warnUser` growth:49 (rate-limited "warn"); v2 `warnPerson` people-actions:15 | RPC `admin_warn_user` |
| Hide / Show message | `hideMessage` growth:66, `unhideMessage` :79 | RPC `admin_hide_message`, `admin_unhide_message` |
| Remove / Put back review | `hideReview` :91, `unhideReview` :104 | RPC `admin_hide_review`, `admin_unhide_review` |
| Hide this job / Make visible again | `hideTask` :115, `unhideTask` :129 | RPC `admin_hide_task`, `admin_unhide_task` |
| Change category | `setTaskCategory` :141 | RPC `admin_set_task_category` |
| Add follow-up | `addFollowUp` :154 | RPC `crm_add_task` |
| Finish / Reopen | `finishFollowUp` :185 | RPC `crm_complete_task` |
| Bulk Dismiss / Put back in Open | `dismissReportsV2` bulk:51, `reopenReportsV2` :62 | RPC `admin_resolve_report` / `admin_reopen_report` per id |

**Alerts**

| On screen | Function | Gate | Behind it |
|---|---|---|---|
| Mark all as read (v1) | `markAlertsRead` alerts-actions.ts:17 | not Viewer | table write `admin_alerts.read_at` for the whole team |
| Mark read / unread (v2) | `markAlertsReadV2` safety:78, `markAlertsUnreadV2` safety:104 | not Viewer | same table, scoped to what the role may see |

**Copyright (`lib/copyright-actions.ts`, v2 wrappers)** all gate `P`

| On screen | Function | Behind it |
|---|---|---|
| Log a notice | `logNotice` :38 | RPC `admin_log_copyright_notice` |
| Take down photo / close post / profile photo | `takeDown` :68; v2 `takeDownV2` safety:50 | RPC `admin_copyright_takedown` |
| Reject | `rejectNotice` :81; `rejectNoticeV2` safety:57 | RPC `admin_copyright_reject` |
| Counter-notice received | `recordCounter` :94; `recordCounterV2` safety:64 | RPC `admin_copyright_counter` |
| Restore | `restoreNotice` :106 | RPC `admin_copyright_restore` |

**Catalog, feedback (`lib/catalog-actions.ts`, `lib/feedback-actions.ts`)** all gate `P`

| On screen | Function | Behind it |
|---|---|---|
| Rename / Add phrase / Remove phrase / Merge / Hide / Unhide | `renameCatalogTerm` :38, `addCatalogPhrase` :51, `removeCatalogPhrase` :64, `mergeCatalogTerm` :75, `hideCatalogTerm` :99, `unhideCatalogTerm` :103 | RPC `admin_catalog_rename`, `admin_catalog_add_phrase`, `admin_catalog_remove_phrase`, `admin_catalog_merge`, `admin_catalog_set_hidden` |
| Set status / Reply / Hide / Put back / Hide comment / Show comment | `setIdeaStatus` :35, `replyToIdea` :49, `hideIdea` :62, `unhideIdea` :75, `hideIdeaComment` :86, `showIdeaComment` :97 | RPC `admin_feedback_set_status`, `admin_feedback_reply`, `admin_feedback_hide`, `admin_feedback_hide_comment` |

**CRM and people (`lib/crm-actions.ts`, `lib/leads-actions.ts`)**

| On screen | Function | Gate | Behind it |
|---|---|---|---|
| Add / edit / delete note | `addNote` :42, `updateNote` :66, `deleteNote` :88 | P | RPC `crm_add_note`, `crm_update_note`, `crm_delete_note` (+ audit) |
| Add tag / Remove tag / Delete tag | `assignTag` :116, `removeTag` :134, `deleteTag` :151 | P | RPC `crm_assign_tag`, `crm_remove_tag`, `crm_delete_tag` (+ `crm_tags` read) |
| Suspend | `suspendUser` :168 | P | RPC `crm_suspend_user` |
| Let back in | `unsuspendUser` :187 | P | RPC `crm_unsuspend_user` |
| Fix a wrong birth date | `fixBirthDate` :217 | P | RPC `admin_fix_birth_date` |
| Delete account | `deleteAccount` :253 | A | RPC `admin_delete_account`, then deletes their files from storage bucket `task-media` with the service key |
| Save / Delete segment | `saveSegment` :301, `deleteSegment` :316 | P | RPC `crm_save_segment`, `crm_delete_segment` |
| Review and send | `sendBroadcast` :336 | P, rate limit + duplicate guard (`action-guard.ts`) | RPC `crm_send_broadcast` (max 5,000 people) |
| Assign owner | `assignOwners` :404 | P | RPC `crm_assign_owner` |
| Add lead / Edit lead | `addLead` leads:30, `updateLead` leads:44 | P | RPC `crm_add_lead`, `crm_update_lead` |
| Find by contact | `findByContact` v2/find-contact-actions.ts:22 | admin check only | RPC `admin_find_person_by_contact` |

**Settings / team (`lib/admin-actions.ts`, `lib/rules-actions.ts`, `lib/controls-actions.ts`, `lib/session-actions.ts`, `lib/v2/settings-actions.ts`)** all gate `A`, mostly + MFA

| On screen | Function | Behind it |
|---|---|---|
| Add admin | `addAdmin` admin-actions:96 | looks up account (service key), RPC `admin_set_admin` (on) |
| Remove (admin access) | `removeAdmin` :133 | RPC `admin_set_admin` (off) |
| Change role | `setStaffRole` :149 | RPC `admin_set_staff` |
| Staff alerts toggle | `setStaffNotify` :170 (self: any non-Viewer; others: A + MFA) | RPC `admin_set_staff` |
| App switches (v1 generic) | `setSwitch` :193 | `settings` upsert for `admin_require_mfa`, `dev_otp_for_all` |
| Developer sign-in | `v2SetDevOtp` settings-actions:45 (-> `setSwitch`) | `settings` upsert, type ON/OFF |
| Pause / Resume all money | `v2SetMoneyPaused` :63 | `settings` upsert `money_paused` (type PAUSE/RESUME) |
| Add / Remove launch area, Launch areas on/off | `v2SaveLaunchArea` :78, `v2DeleteLaunchArea` :106, `v2SetLaunchAreas` :118 | `settings` write |
| Walkthrough video link | `v2SetWalkthroughUrl` :130 | `settings` write (YouTube only) |
| AI helper / limits / chat switch / chat cap / blocked person | `v2SetAiHelper` :141, `v2SetAiLimits` :154, `v2SetAiChatSwitch` :184, `v2SetAiChatCap` :199, `v2SetAiBlocked` :213 | `settings` upsert |
| Task alerts | `v2SetTaskAlerts` :228 | `settings` write `task_alerts_on` |
| Switch / text per platform | `setControlSwitch` controls-actions:50, `setControlText` :59 | RPC `admin_set_app_control` (money rows need MFA; area money or admin) |
| Add / Edit rule, Turn on/off, Delete rule | `saveRule` rules-actions:30, `setRuleEnabled` :44, `deleteRule` :59 | RPC `admin_save_crm_rule`, `admin_delete_crm_rule` |
| Sign out everywhere (a person) | `signOutEverywhere` session-actions:14 | RPC `admin_sign_out_everywhere` |
| End all staff sessions | `endAllStaffSessions` session-actions:42 | RPC `admin_end_all_staff_sessions` |
| Sign out (top bar) | `signOutAction` (dashboard)/layout.tsx:19 | `endPanelSession()` |

Count: **99 exported server actions** in 21 files (13 + 5 + 1 + 6 + 2 + 5 + 14 + 6 + 11 + 2 + 3 + 2 in `lib/*-actions.ts` and `lib/actions.ts` = 70, plus 29 in `lib/v2/*-actions.ts`) + the sign-out action in the layout + 1 in `not-authorized`.

### 3B. Buttons by page, all using `Confirm` (v2): 85 `<Confirm>` uses in `components/v2` (list in the extract is in the table above by action name). v1 uses `ConfirmAction` / `Confirm` in `components/views/*` (about 58 uses).

### 3C. API routes (`app/api`, not server actions)

| Route | What | Role check |
|---|---|---|
| `/api/refunds/export` | CSV of refunds owed | v2 only (404 in v1), money-see, rate limit 10/min, audited (`refunds.export`) |
| `/api/money/entries/export` | CSV of earnings entries | money-see, audited `ledger.export` |
| `/api/reports/export` | CSV business report | money-see, audited |
| `/api/audit/export` | CSV audit log | v2 only, settings-see, audited |
| `/api/crm/export` | CSV of people | **only `checkAdmin`** (every role incl. Viewer/Sales), contacts masked by role inside `exportCsv`, audited `crm.export` |
| `/api/crm/leads/export` | CSV of leads | **only `checkAdmin`**, audited |
| `/api/auth/mfa`, `/api/auth/password`, `/api/auth/ping` | authenticator, username+password sign-in, session ping | rate limited |
| `/api/live`, `/api/live/token` | live feed and token | admin |
| `/api/search` | typeahead (Sales sees no money groups) | admin |

## 4. Confirm step and undo (v2; `Confirm` tiers)

All tier 2/3 boxes show a title, STAGING/PRODUCTION, and (where given) a plain "what happens" line. **Undo toasts exist only on:** alerts mark read, bulk select actions, follow-up Finish/Reopen, Hub note "Done". Everything else has no undo button; where a reverse action exists it is a separate button.

| Action | Tier | Says what happens? | Says if it can be undone? | Undo / reverse |
|---|---|---|---|---|
| Send refund (job) | 3, type amount | Yes: "Razorpay sends X back to the card or UPI" | Yes: "can't be undone" | none |
| Send refund (promotion) | 2 | body not found in the extract (custom JSX), check | check | none |
| Stop promotion | 3, type STOP, reason | body not captured, check | check | none |
| Mark as sent (payout) | 2, UTR | Yes: only after paying from bank, worker told | **No** (no sentence about reversal; no "mark unsent" exists) | none |
| Mark failed | 2, reason | Yes: moves to Failed tab | partly | row can still be marked sent from Failed tab |
| Confirm decision (dispute) | 3, type DECIDE, reason | in the custom box | check | none |
| Cancel and refund | 2, reason | Yes: "poster paid goes back, no fine, can't be undone" | Yes | none |
| Retry now (Plan B move) | 3, type RETRY, reason | custom | check | none |
| Mark explained | 2, reason | Yes: audit log, "No money moves" | no | none |
| Pause all money | 3, PAUSE/RESUME | Yes ("Nobody can pay for a new job...") | reversible by Resume | Resume button |
| Developer sign-in | 3, ON/OFF | Yes | reversible | toggle |
| Money & timing "Change" | 3, CHANGE | body not found in the extract | check | change again |
| Delete account | 3, DELETE, reason | custom, check | irreversible | none |
| Remove admin | 3, REMOVE | Yes | no | Add admin again |
| Suspend | 2, reason | body not found in the extract | | "Let back in" button |
| Take-down (3 variants), Reject, Counter-notice, Restore (copyright) | 2 | Yes, in detail | yes ("can be put back after a valid counter-notice") | Restore |
| Hide/Remove (message, review, job, idea, comment, catalog term) | 2 | Yes | Yes ("you can show it again") | Unhide buttons |
| Broadcast | 2 | Yes | Yes: "It can't be taken back" | none |
| Delete tag / segment / rule | 2 | Yes | rule/segment: re-add; tag: not restorable | none |
| Mark all alerts read | 2 | Yes ("whole team") | -- | Undo toast |

v1 buttons use `ConfirmAction` with a consequence line (e.g. `AdminConfigViews.tsx:382`).

## 5. v2 e2e specs (`e2e/v2`, staging only; refuses any Supabase URL other than staging project `wjxvingpfbfvkfqhrguj`)

Each spec has (a) each page per role at 1280 and 375 px, light and dark, no console errors, role rules; (b) admin action then customer side; (c) customer action then admin page.

| File | Flows covered |
|---|---|
| `e2e/v2/specs/00-smoke.e2e.ts` | Harness: staff signed in by injected session; customer API call as fake seed person; customer web export shows Home |
| `01-money.e2e.ts` | Pages per role; Send refund -> poster ledger; Retry stuck Plan B move; Mark explained -> audit row; Sales refused on money pages; Pause all money -> payment link refused, resumed |
| `02-disputes.e2e.ts` | Pages per role; Split -> refund + release lines; Pay the worker; Refund the poster; dispute opened in the app shows on Disputes; Viewer: Hide this job refused? |
| `03-people.e2e.ts` | Pages; Warn -> in-app notice; Suspend then Let back in; Message -> notification; new device shows in Devices; Delete account banner; Viewer note box vs server refusal |
| `04-dashboard.e2e.ts` | Needs you lists disputes/help/copyright; new post in Right now + live feed; payment on escrow tile; developer sign-in off removes blocker |
| `05-safety.e2e.ts` | Help reply + resolve in customer thread; reported review Remove/Put back; hide/show chat message; copyright takedown + restore; customer reports show in Flagged + alert link |
| `06-crm.e2e.ts` | Broadcast to a fake segment of 3; sign-up shows in Customer hub; people CSVs respect Hide test data |
| `07-reports.e2e.ts` | New job changes jobs tile; report CSV downloads; Sales bounced from reports and CSV |
| `08-settings.e2e.ts` | Launch areas; walkthrough link; per-platform switch/maintenance/version/banner; money settings saved; staff role change audit row |
| `09-rules-audit.e2e.ts` | A rule creates a follow-up; admin changes show before -> after in audit; event rows read as before -> after |
| `10-catalog-feedback-promotions.e2e.ts` | Catalog rename/merge/hide reach the app; feedback status/reply/hide on Ideas board; Promotions Stop returns unused part |
| `11-search-badges-signin.e2e.ts` | Help badge rises; typeahead (Sales no money groups); Hide test data drops fake people; `/login` carries v2 gate attribute |
| `e2e/smoke.spec.ts` (v1) | Signed out: login page, Google sign-in cookie, every menu page bounces to /login, script-injection in `?error` not rendered. Per role (needs ADMIN_E2E_<ROLE>_USERNAME/PASSWORD env; skipped otherwise): sign in, open every allowed page, refused pages, sign out |
| helpers | `e2e/v2/lib/{routes,act,fixtures,make,render,supa,env}.ts`, `global-setup.ts` (creates test staff, ids `fa4e0001-...`), `make-report.mjs` |

**Not covered by any e2e:** Payouts page and Mark as sent / Mark failed (no `payouts` in `lib/routes.ts`), Cancel and refund, Delete account is covered, promotions Send refund, bulk help/flag actions, saved replies, team add/remove admin, CSV exports other than people/report, Find by contact, `/settings/health` and `/integrations` content, and the v1 look in production for money actions.

## 6. Problems noticed (ordered roughly by importance)

1. **Production runs v1, and v1 has no Payouts.** The v2 gate needs environment `staging`; production URL = v1. In v1 `/payouts` is one sentence and the menu has no Payouts entry, and `markPayoutSent` / `markPayoutFailed` are wired only in v2 (`payouts/page.tsx:12`). Under Plan B (pay per task, workers paid by hand) staff on production cannot pay a worker from the panel.
2. **Money owed to workers is invisible.** Due payouts appear in no badge (`lib/data/nav.ts` counts only disputes, refunds, support), not in Needs you (kinds: refund, dispute, help, copyright; `lib/needs-you.ts`), and not on the dashboard. A worker's payout can wait unseen. Failed payouts too.
3. **Payouts shows full UPI id / account number / IFSC / holder name to every role that can see money (Admin, Finance, Support, Viewer).** The page does no masking and writes no "viewed" audit row (people pages do, `logContactView`). Only the database RPC decides; panel code relies on it. "Mark as sent" also says nothing about whether it can be undone, and no reverse exists.
4. **Tech words shown to the owner:** `SetupNotice` shows "migration 341", `SUPABASE_SERVICE_ROLE_KEY`, `admin_money_check_explained` (PayoutsV2:65, RefundsV2:28, ReconcileV2:167, PersonPage 425/570/650/670); grey setting keys beside switches (`money_paused`, `dev_otp_for_all`, `ai_helper_on`, `ai_chat_daily_cap`, `task_alerts_on`, `money_flow`...; SwitchesV2/AiHelperV2/MoneyTimingV2); dispute split error "The database said: ..." (jobs-actions.ts splitError); Integrations/Health speak of "service key", "Supabase", "PGRST"; v1 pages say "Apply migration 085", "migration 091 on the database"; "Ask the developer to add SUPABASE_SERVICE_ROLE_KEY".
5. **Removed features still named in the panel:** payout rail text still sells RazorpayX ("RazorpayX: it is sent automatically", `SwitchesV2.tsx:53,149`; `PayoutsV2` RAIL map shows "RazorpayX"); role descriptions say Finance does "wallet changes" (`staff-roles.ts:16,22`, shown on Team page); audit words keep "Wallet changes", "Withdrawal requested/changed/removed", "Days before earnings can be withdrawn", "Exported the withdrawals" (`lib/audit-words.ts`); Reconcile says "Not linked to a job or withdrawal" (ReconcileV2:124); v1 text "Posters pay for jobs, top-ups and promotions" (AdminConfigViews:446); live alert kinds `withdrawal_requested`, `wallet_adjustment` still wired (`staff-roles.ts:84`); rules page keeps "topped up / wallet" rules tagged "may never fire" (kept on purpose, owner decision 1).
6. **v1 and v2 differ in what staff can do** (see section 0). Anything shipping to production without the gate lacks saved replies, ticket assign/priority/notes, bulk flagged actions, Plan B move retry, split decisions (v1 only worker/poster), launch areas, AI settings, task alerts.
7. **Two export routes have no role check beyond "is admin":** `/api/crm/export` (people) and `/api/crm/leads/export`. Viewer and Sales can download the people list (contacts masked by role inside `exportCsv`, and every export is audited), unlike the money exports which refuse Sales.
8. **No undo anywhere on money moves or deletes** and several confirm boxes are custom JSX: I could not confirm they state the consequence for Stop promotion, Send promotion refund, Money & timing change, Suspend, Delete account, dispute decision, Retry (marked "check" in section 4). Read the source before relying on this.
9. **Role words and real checks do not match:** `components/v2/roles.ts` says tags and notes are "any role except Viewer" but the server uses the people area, so Finance is locked out of notes/tags even though the area label suggests otherwise; Support and Sales can change what Finance cannot see the effect of (e.g. suspend on a worker owed money) without a money check.
10. **Alerts read state is one value for the whole team.** One person clearing alerts clears them for everyone (documented in the confirm text, but a design risk). Support or Sales can clear money-less alerts for Finance.
11. **Team performance (`/team/performance`) has no role gate:** every staff member, including Sales and Viewer, sees every colleague's numbers.
12. **Authenticator story is inconsistent:** v2 screens say "no authenticator codes" and disable the switch and the "Set up" button, but server actions still call `moneyMfaGate()`, which refuses money actions when `admin_require_mfa` is on or the row is missing (default ON). On a fresh production database v2 would show the authenticator panel again, but v1 shows the "Unlock money actions" chip. Confirm what `admin_require_mfa` is set to on each environment.
13. **Dashboard keeps a metric the app no longer feeds:** "Available now" counts the old setting and shows an explanation that it is "often 0" (`dashboard/parts.tsx` AVAILABLE_HINT).
14. **Disabled-looking controls that are intentional but may read as dead:** authenticator switch and "Set up authenticator app (later)" (SecurityV2:56, SwitchesV2:95), per-platform switches "On via Everywhere", "Review and send" when nobody matches. No truly dead button found.
15. **Missing or thin states:** one `loading.tsx` and one `error.tsx` for the whole dashboard (no per-page ones); `/payouts` when migration missing shows a setup notice with a migration number; v1 `/payouts` and v1 saved-replies routes show a sentence or 404 instead of the page. Support and Viewer see Refunds, Disputes and Promotions lists with payment ids even though they can do nothing there (intended by `staffCanSee`, but worth owner's view).
16. **Test coverage gap:** no e2e for Payouts, the page that now pays real money. `e2e/v2` also cannot run against production by design.
17. **Working tree changed during the read:** a `find` showed `payouts/[id]/page.tsx` and `not-found.tsx` early on; later `ls` shows only `payouts/page.tsx`, `git status` clean at HEAD `84a9711` (merge of PR 120, payouts-queue). Re-check which branch/commit the owner is looking at.
