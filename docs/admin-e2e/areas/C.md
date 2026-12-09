# Area C: app controls and growth (plan task 1.41)

Pages: Money & timing `/settings`, App switches `/settings/switches`, Web, Android & iOS `/settings/controls`,
Rules `/settings/rules`, Customer hub `/crm`, Follow-ups `/crm/tasks`, Leads `/crm/leads`, Segments `/crm/segments`,
Messages `/crm/messages`. Written 9 Dec 2026.

PRs (all merged 9 Dec): user [taskdrop#969](https://github.com/hitendureacts77/taskdrop/pull/969) (migration 358,
api switches, app hides switched-off features); admin [taskdrop-admin#125](https://github.com/hitendureacts77/taskdrop-admin/pull/125)
(switch words, new switches, export roles, plain words on area C pages, e2e spec 14); this report PR.

Checked on staging 9 Dec: migration `20261211100100_358_feature_switches` is in `schema_migrations`, six columns
there, all on. e2e (local build on port 3013 against staging): spec 14 (exports 200 admin/support/sales, 403
viewer/finance; Emergency off refuses only emergency tasks, restored), 06-crm (broadcast to the fake 3-person segment
reaches their notifications; sign-up shows; CSVs respect Hide test data), 08-settings (launch areas, walkthrough
link, per-platform switch + maintenance, money setting, staff role audit; all restored), 09-rules-audit: all pass.
Page renders (5 roles, 1280/375, light/dark): every page opens for its roles; the only flag was a local-only
`ERR_SSL_PROTOCOL_ERROR` (https asset on the http test server). Claude in Chrome on admin.taskdrop.in: controls,
switches and rules pages show the new words; every switch put back on.

## 1. Control map (area C rows)

Status: Covered / See only / Missing / Broken. "Before" is what Part A found; "now" is after this area's PRs.

| Thing in TaskDrop | Admin sees it | Admin changes it | Undo | Who (panel + database) | Before | Now |
|---|---|---|---|---|---|---|
| Maintenance mode, message | Web, Android & iOS | Switch per place + message | Turn off | Full admin | Covered | Covered (what/who/undo words) |
| Minimum app version, update link, banner | Web, Android & iOS | Text per place | Clear the box | Full admin | Covered | Covered |
| Sign-up, sign-in methods (phone, Google, Apple, password, WhatsApp) | Web, Android & iOS | Switch per place | Turn back on | Full admin | Covered | Covered |
| Posting, offers, promotions, chat photos | Web, Android & iOS | Switch per place | Turn back on | Full admin | Covered | Covered |
| Require a confirmed phone | Web, Android & iOS | Switch per place | Turn off | Full admin | Covered | Covered |
| **City Hunt** | Web, Android & iOS | Switch per place | Turn back on | Full admin | Missing | Covered (358) |
| **Big Days planner** | same | same | same | Full admin | Missing | Covered (358) |
| **Tasks for more than one worker (crew)** | same | same | same | Full admin | Missing | Covered (358) |
| **Repeating tasks** (new repeats + automatic re-post) | same | same | same | Full admin | Missing | Covered (358) |
| **Emergency button** | same | same | same | Full admin | Missing | Covered (358) |
| **Reviews** (writing new ones) | same | same | same | Full admin | Missing | Covered (358) |
| Disputes (reporting a problem) | Disputes page (area M) | no switch, on purpose | n/a | n/a | Missing | Written reason (question O1) |
| Top-ups, withdrawals (ended, migration 339) | one plain line on Web, Android & iOS | nothing (old switches kept, do nothing) | n/a | n/a | Old | Covered (shown as ended) |
| Launch areas (on/off, areas, message) | Web, Android & iOS | Switch, add/remove area | Turn off / add back | Full admin | Covered | Covered |
| Walkthrough video link | Web, Android & iOS | Link | Clear it | Full admin | Covered | Covered |
| Service fee (3%) | Money & timing | Type CHANGE | Change back | Full admin | Covered | Covered (value change = owner) |
| Cancel fine after start (5%) | Money & timing | Type CHANGE | Change back | Full admin | Covered | Covered, words fixed |
| Days to approve before auto-complete (3) = `review_window_days` | Money & timing | Type CHANGE | Change back | Full admin | "Missing" in A2 | Covered (it is this setting) |
| Worker commission (10%) | Money & timing | read only | n/a | n/a | See only | See only (owner decision 1 era) |
| Longest video (60 s) | Money & timing | was editable, server ignored it | n/a | n/a | Broken | See only, says "fixed, needs app update" |
| New-account limits, sign-in code cap, promotion budgets/lengths | Money & timing | Type CHANGE | Change back | Full admin | Covered | Covered |
| Developer sign-in (any phone signs in) | App switches | Type ON/OFF | Switch back | Full admin | Covered | Covered, words fixed (WhatsApp, not SMS) |
| Pause all money | App switches | Type PAUSE/RESUME | Resume | Full admin | Covered | Covered |
| Money flow, provider, payout rail | App switches | read only | n/a | n/a | See only | See only, RazorpayX shown as "later" |
| AI helper on/off, limits, blocked person; AI chat checks | App switches | switches + numbers | Switch back | Full admin | Covered | Covered |
| Nearby task alerts | App switches | switch | Switch back | Full admin | Covered | Covered |
| CRM rules (automatic follow-ups) | Rules | add, on/off, edit, delete | Turn off / edit | Full admin | Covered | Covered; wallet/top-up rules say "ended" |
| Customers: notes, tags, follow-ups, owners, segments | Customers pages | buttons | Undo where offered | Admin, support, sales | Covered | Covered |
| Leads | Leads | add, edit | Edit back | Admin, support, sales | Covered | Covered |
| People / leads spreadsheets | Segments, Leads (and People, area P) | Download | n/a | **Admin, support, sales** (was every staff incl. viewer, finance) | Broken | Covered (route + database) |
| Broadcast message to an audience | Messages | Review and send (max 5,000) | No (a sent message cannot be unsent) | Admin, support, sales | Covered | Covered (e2e on the fake 3-person segment) |

## 2. Flows

### F-C1. Turn a feature off (and back on)

```mermaid
flowchart TD
  A[Owner opens Web, Android and iOS] --> B[Reads the row: what changes, who notices, how to undo]
  B --> C[Clicks the switch for one place or Everywhere]
  C --> D[Box says what happens, who notices, undo; asks why]
  D -->|Confirm| E[Database checks full admin, saves, writes audit row]
  E --> F[App and api read the switch within about a minute]
  F --> G[Starting that thing is refused with a plain message; what is running finishes]
  G --> H[Owner turns it back on: the same steps; nothing was lost]
```

| Step | Admin stops here | User acts at the same time | Two staff at once | Wrong role | Nobody does anything |
|---|---|---|---|---|---|
| Click switch, box open | Nothing saved; switch unchanged | No effect | Each sees the old value; both boxes open | Panel hides switches from non-admins (settings page is full-admin only for changes) | Nothing changes |
| Confirm | Saved or not, never half: one database update | A request already past the api check finishes; the next one within ~60 s is refused (api keeps a 30 s copy, app re-checks every 60 s) | Second save of the same value is a no-op (no audit row); opposite values: last one wins, both in the audit log and switch history | Database refuses anyone but full admin (`admin_set_app_control`, staff_can 'admin'); tested in `feature_switches_358.test.sql` | n/a |
| Off for a long time | n/a | Phones on today's app still show the button until the next app update; pressing it shows "... is switched off for now" | n/a | n/a | Stays off until turned on; shown on the page and in the history (no timer) |
| Repeating tasks off | n/a | A repeating task that finishes while off is not posted again; the customer gets "Not posted again" | n/a | n/a | Repeats do not catch up when turned back on (the customer can post again) |

### F-C2. Change a money or timing setting

```mermaid
flowchart TD
  A[Money and timing] --> B[Row: plain name, current value, what it changes]
  B --> C[Change: type new value and CHANGE]
  C --> D[Server checks full admin, limits min-max, writes settings + audit]
  D --> E[Applies to new payments or new cancellations from now on]
```

| Step | Admin stops | User at same time | Two staff | Wrong role | Nobody |
|---|---|---|---|---|---|
| Typing | nothing saved | no effect | both edit; last save wins, both audited | panel: full admin only; server action checks role | nothing |
| Saved | one row update | the fee is read when an offer is picked and when it is paid (`lock_bid`, `plan_b_amounts`): tasks already paid keep their fee; a task picked but not yet paid may get the new one (see O4) | n/a | database refuses anyone but full admin (trigger `require_staff_permission('admin')` on `settings`) and audits every change (`audit_change`) | n/a |

Value changes of money amounts (fee, fine, commission) are the owner's decision; this area added no value change.

### F-C3. Download a people or leads spreadsheet

```mermaid
flowchart TD
  A[Segments or Leads] --> B{Role works with people? admin, support, sales}
  B -->|No: viewer, finance| X[No Download button; the address answers 403 with a plain line]
  B -->|Yes| C[Download]
  C --> D[Route checks role, reads the list, masks contacts by role]
  D --> E[Database checks role again and writes the audit row]
  E -->|refused or audit fails| X2[No file]
  E -->|ok| F[File]
```

| Step | Admin stops | User at same time | Two staff | Wrong role | Nobody |
|---|---|---|---|---|---|
| Download | no file, no audit row | a person who deletes their account mid-export may still be in the file (one moment's copy) | two files, two audit rows | 403 in the route AND in the database (`admin_record_people_export`) | n/a |

### F-C4. Send a broadcast to an audience

```mermaid
flowchart TD
  A[Segments: filter people] --> B[Message them]
  B --> C[Messages: audience and count]
  C --> D[Review and send: says who gets it, that it cannot be unsent]
  D --> E[crm_send_broadcast: max 5,000, rate limit, duplicate guard]
  E --> F[Each person gets an in-app notice; history shows it]
```

| Step | Admin stops | User at same time | Two staff | Wrong role | Nobody |
|---|---|---|---|---|---|
| Review | nothing sent | n/a | both open | database `crm_send_broadcast` runs `require_people_staff` (admin, support, sales); the panel action checks the same | nothing |
| Send | sent or not (one call) | a person who deletes their account at that moment is skipped or gets it, never half | the panel's duplicate guard (`action-guard.ts`) refuses the same send twice in a short window | refused in database | n/a |

### F-C5. Automatic CRM rules

```mermaid
flowchart TD
  A[Rules page] --> B[Add rule: when, then follow-up for whom]
  B --> C[cron crm-rules every 3 hours]
  C --> D[Follow-up appears in Follow-ups]
```

| Step | Admin stops | User | Two staff | Wrong role | Nobody |
|---|---|---|---|---|---|
| Add/edit | nothing saved | n/a | last save wins, audited | database: full admin only (`admin_save_crm_rule`) | rule runs every 3 h; follow-ups pile up in Follow-ups (shown on the hub) |
| Old wallet/top-up rules | n/a | n/a | n/a | n/a | never fire: page says "Ended" in one line |

## 3. Ledger

| ID | Flow | Step | Role | What happened | What should happen | Severity | Proof | Status |
|---|---|---|---|---|---|---|---|---|
| C1 | F-C1 | find the switch | Admin | No switch for Hunt, Big Days, crew, repeat, Emergency, reviews | One switch each, today's behaviour by default | wrong | A2 inventory notes; `controls.ts` OP_FEATURE | fixed: migration 358 + admin rows |
| C2 | F-C1 | disputes | Admin | No switch to stop people reporting a problem | Keep it that way (money held; harmful to switch off) | n/a | design | written reason; owner O1 |
| C3 | F-C2 | auto-complete, fine, fee | Admin | A2 said no control | They are `review_window_days`, `post_start_cancel_penalty_pct`, `poster_service_fee_pct`, read by `mark_work_done`, `cancel_task`, `plan_b_amounts`, `lock_bid` | n/a | SQL `pg_proc` search | covered |
| C4 | F-C3 | download | Viewer, Finance | People and leads lists downloadable (route checked only "is admin") | Admin, support, sales only; refused in the database too | safety | inventory a1 problem 7 | fixed: route + `admin_record_people_export`; SQL test + e2e 14 |
| C5 | F-C2 | Longest video | Admin | Editable, but the server uses a fixed 60 s | Shown as fixed | wrong | `MEDIA.MAX_VIDEO_SECONDS` | fixed (read only) |
| C6 | F-C1 | ended switches | Admin | Top-ups/withdrawals switches remain in the database | One plain line "ended"; nothing deleted | confusing | `app_controls` columns | fixed |
| C7 | F-C5 | old rules | Admin | "Topped up / wallet" rules never fire | One plain line "ended" | confusing | a1 problem 5 | fixed |
| C8 | all C pages | words | Admin | Grey setting keys, "SMS code", RazorpayX shown as live, "money waits at Razorpay" | Plain words, RazorpayX "later", provider-aware | confusing | a1 problem 4/5 | fixed |
| C9 | F-C1 | phone app | Customer | Today's phone app still shows the six buttons when off | Hidden after the next app update; until then the server refuses with a plain message | looks | app update needed | open: waits for an app update (owner) |
| C10 | all | full-admin cards | Admin (owner) | On `/settings/switches` the AI helper and Task alerts cards said "could not be read" for the signed-in owner | They load for a full admin who is using the panel | broken | DB log "Only a full admin can see task alerts"; `private.admin_session_ok`: session 38 min old, never refreshed, `admin_session_idle_minutes` = 30 | open: idle limit (30 min) is shorter than the sign-in token refresh (about 60 min), so for about half of each hour every full-admin-only database check refuses an active admin. Fix belongs to security (area T or owner): raise the idle limit to 60+ or count idle from the last request. Card wording now says "sign out and sign in again" instead of "try again" |
| C11 | F-C1 | launch areas | Admin | "Where people can post jobs" | "tasks" | words | page text | fixed; the stored "coming soon" message still says "jobs" (a setting value, left for the owner) |

## 4. Asks for other areas

- **P:** hide the "Download" button on `/users` (`components/v2/people/PeopleList.tsx` ~line 106) unless
  `staffCan(role, 'people')`. The route already answers 403 for viewer and finance.
- **All areas:** do not redefine `get_app_controls`, `admin_set_app_control`, `private.repeat_finished_task`
  without starting from the 358 body.

## 5. For the payouts work

- Switches page payout rail now says RazorpayX is "later, not set up"; when RazorpayX goes live, change that line
  (`SwitchesV2.tsx`) and the Payouts page together.

## 6. Questions for the owner (with suggested answers)

- **O1. Switch for disputes?** Suggested: **no**. While money is held, turning off "report a problem" would leave
  customers with no way to stop a release. Use "Pause all money" in an emergency instead.
- **O2. Phone app update for the six switches?** Today's phones still show the buttons while a switch is off (the
  server refuses with a plain line). Suggested: include it in the next app update; no separate update.
- **O3. Repeats while switched off:** a repeating task that finishes while repeats are off is not posted again later.
  Suggested: keep it so (the customer is told and can post again).
- **O4. Fee changes and tasks picked but not yet paid:** the service fee is read both when an offer is picked and
  when the customer pays. Suggested: leave as is until a fee change is planned; then check with area M that the
  amount shown at pick time is the amount charged.
