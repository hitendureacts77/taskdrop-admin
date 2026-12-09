# Area P: people, safety, support (admin end to end, task 1.41)

Status 9 Dec 2026: code merged (app repo PR 970 = migration 350 + SQL tests; admin repo PR 126). Migration 350 is on staging. Checked with the 5 real test roles on staging: 38 of 38 checks pass (`e2e/v2/specs/12`). What is NOT done is listed at the bottom: no Chrome walk-through with the owner yet, and the flows below are drawn from the code and the database, not clicked through on the phone.

Pages: /users, /users/[id], /reports-queue, /copyright, /support, /support/[id], /support/replies, /settings/replies, /search, /devices, /feedback, /catalog.

## 1. Control map (who may do what, panel AND database)

Roles: Admin = everything; Support and Sales = people area; Finance = money only; Viewer = look only.

| Control | Panel check | Database check | Who may |
|---|---|---|---|
| Find / view a person | page gate | read policies | all staff (Finance/Viewer see less) |
| Download people list (CSV) | route 403 + button hidden | `admin_record_people_export` (migration 358) | Admin, Support, Sales |
| Verify, warn, tag, note a person | staffGate('people') | `require_people_staff` | Admin, Support, Sales |
| Suspend / let back in | staffGate('people') | `crm_suspend_user` + trigger `require_staff_permission('people')` + audit trigger | Admin, Support, Sales |
| Delete a person's account | Admin only | `admin_delete_account` (Admin only, blockers check) | Admin |
| Fix a wrong birth date | server action + locked button | `admin_fix_birth_date` -> `require_age_staff` (migration 350) | Admin, Support |
| Lift an age refusal | no panel button (database only) | `admin_clear_age_refusal` -> `require_age_staff`, audited (350) | Admin, Support |
| Reports queue: review / hide / dismiss | staffGate('people') | report RPCs, `require_people_staff` | Admin, Support, Sales |
| Copyright notice: takedown / reject / counter / restore | staffGate('people') | `admin_copyright_*` + table trigger + audit trigger | Admin, Support, Sales |
| Support: reply, resolve | staffGate('people') | table trigger `require_staff_permission('people')` on tickets/messages | Admin, Support, Sales |
| Support: assign, priority, internal note, reopen, delete reply | staffGate('people') | RPC guard, panel writes the audit line | Admin, Support, Sales |
| Canned replies | staffGate('people') | RPC guard | Admin, Support, Sales |
| Feedback board: status, hide, reply | staffGate('people') | `admin_feedback_*` guard | Admin, Support, Sales |
| Catalog: rename, hide, remove phrase | staffGate('people') | `admin_catalog_*` guard | Admin, Support, Sales |
| Search, Devices | read only | read policies | all staff |

Proof: `e2e/v2/specs/12-people-roles-db.e2e.ts` calls about 36 of these RPCs as each of the 5 real roles and expects exactly the table above. Support reply/resolve are proved by `supabase/tests/support_desk_roles_p.test.sql`, age gate by `age_gate_staff_350.test.sql` (both run in CI "money and access rules").

## 2. Flows and the five questions

Questions: (1) admin stops half-way, (2) the user acts at the same time, (3) two staff at once, (4) wrong role in panel AND database, (5) nobody acts.

### Flow A: Suspend a person
find -> open person -> Suspend (box says exactly what happens) -> database suspends -> person is signed out.

| Question | Answer |
|---|---|
| 1 Stops half-way | `crm_suspend_user` is one database call: either all of it happens (banned_until, sessions, tokens, push tokens, open offers deleted) or none. The panel then writes an extra audit line; if that fails the table audit trigger already wrote one. |
| 2 User acts at once | A request already in flight is refused by `standingOf` on the next call. Jobs: invites removed, hired-not-started job goes back to open (customer told, Plan B refund), started job goes to Disputes with the money held. |
| 3 Two staff | The second suspend finds an open suspension and says so (no second row). Let-back-in by one while the other suspends: last write wins, both audited. |
| 4 Wrong role | Finance/Viewer refused by the panel gate and by the table trigger. Tested. |
| 5 Nobody acts | A suspension has no timer by design; it stays until someone lifts it. Auto-created under-18 suspensions are lifted only by Fix birth date. |

Fixed here (P5): the old box said jobs and money "stay exactly as they are", which was false. Now it lists the effects above and says the person is not told.

### Flow B: Age gate and wrong birth date
refused at sign-up -> row in age_refusals -> Support fixes birth date (reason required, must be 18+) -> next sign-in passes.

| Question | Answer |
|---|---|
| 1 Stops half-way | Fix is one transaction (check, unsuspend, notify, audit). |
| 2 User acts | If the person signs up again before the fix, the refusal stands; fix by phone/email stores a one-time fix that expires. |
| 3 Two staff | Same fix twice is harmless (upsert). |
| 4 Wrong role | Sales could lift the check before (P1). Now Admin and Support only, panel and database. Tested for all 5 roles. |
| 5 Nobody acts | The person stays locked out; they can write to Help & support, which lands in the support desk. |

### Flow C: Delete an account (by admin; by the person)
open person -> Delete -> box lists blockers or what is erased -> `admin_delete_account` -> `private.delete_account`.

| Question | Answer |
|---|---|
| 1 Stops half-way | One database call; blockers (money held, jobs running, payouts moving) stop it before anything is erased. |
| 2 User acts | Open unpaid jobs they posted are closed, chat erased; if they start a job meanwhile the blocker check catches it or the delete waits. |
| 3 Two staff | Second call finds a deleted profile and refuses. |
| 4 Wrong role | Admin only in panel and database (MFA when `admin_require_mfa` is on; off on staging). |
| 5 Nobody acts | Person-requested deletion waits in their queue; only Admin can finish it. |

Fixed (P6): blocker texts spoke to the user ("your jobs"); now in admin words. Box also says: not told, chat erased.

### Flow D: Report, hide, and the reports queue
person reports content -> reports queue -> staff reviews -> hide or dismiss -> hidden content disappears for others.

| Question | Answer |
|---|---|
| 1 Stops half-way | Hide is one RPC; the report is marked in the same call. |
| 2 User acts | The author can edit meanwhile; the report points to the original id so the hide still lands. |
| 3 Two staff | Second reviewer sees the report already handled. |
| 4 Wrong role | Finance/Viewer refused (tested for report RPCs). |
| 5 Nobody acts | Open reports are NOT in "Needs you" (P9, ask for area T). They sit in the queue. |

### Flow E: Copyright notice to takedown, counter-notice, restore
notice received -> takedown (content hidden, author told) -> author counters -> restore after 14 days if no court action.

| Question | Answer |
|---|---|
| 1 Stops half-way | Each step is one RPC with an audit trigger. |
| 2 User acts | Counter-notice by the author while staff reviews: both visible on the notice. |
| 3 Two staff | State checks refuse a takedown of an already rejected notice. |
| 4 Wrong role | Finance/Viewer refused by table trigger; tested for takedown, reject, counter, restore. |
| 5 Nobody acts | NOTHING prompts the day-14 restore (P8, ask for area T). Content stays down until someone remembers. |

### Flow F: Support desk
person writes in Help & support -> ticket -> staff replies -> person sees the reply -> resolve.

| Question | Answer |
|---|---|
| 1 Stops half-way | Reply insert + ticket status are separate writes under triggers; a failed second write leaves the reply visible (safe side). |
| 2 User acts | A new user message re-opens a resolved ticket. |
| 3 Two staff | Both replies post; assignment shows who owns it. |
| 4 Wrong role | Finance/Viewer refused by table triggers (proved on a real ticket, rolled back). |
| 5 Nobody acts | Unanswered tickets are in Needs you and sorted by priority. |

### Flow G: Feedback board and Catalog
staff change status / hide a post or comment / reply; rename or hide a catalog phrase.

| Question | Answer |
|---|---|
| 1 Stops half-way | Single RPC each. |
| 2 User acts | A hidden post stays hidden even if the author edits it. |
| 3 Two staff | Last write wins, audited. |
| 4 Wrong role | Finance/Viewer refused (tested for all `admin_feedback_*` and `admin_catalog_*`). |
| 5 Nobody acts | Nothing breaks; the board shows posts as they are. |

### Flow H: WhatsApp sign-in
The panel only reads this (devices and sign-ins); no staff action changes it. Nothing found.

## 3. Ledger

| ID | Severity | Finding | Status |
|---|---|---|---|
| P1 | safety | Sales could lift the age check and set a birth date (comments of migrations 308/335 say Admin + Support). | FIXED: migration 350, panel lock + server refusal, tests. |
| P2 | safety | `admin_clear_age_refusal` left no audit row. | FIXED in 350 (no phone/email in the line). |
| P3 | not a hole | Copyright, suspension, support reply/resolve audit and role checks are done by table triggers. | verified, no change |
| P4 | wrong | People CSV had no role check (Viewer, Finance could download). | FIXED (area C added the same route check in parallel; mine now only hides the button). |
| P5 | confusing | Suspend box promised jobs/money stay as they are. | FIXED |
| P6 | confusing | Delete blocker texts in the user's voice. | FIXED |
| P7 | confusing | Tech words on the person page. | FIXED |
| P8 | nobody acts | No prompt for the day-14 restore after a counter-notice. | OPEN: ask area T |
| P9 | nobody acts | Open reports not in Needs you. | OPEN: ask area T |
| P10 | low | `admin_log_event` lets any staff incl. Viewer write an audit line under their own name (can fake a `people.*` entry). | OPEN: suggest reserving `people.%`/`support.%`/`money.%` actions to the server paths |

## 4. Asks for other areas
- T (shell/Needs you): add "Restore after counter-notice (day 14)" and "Open reports" to Needs you and the nav badges.
- C: Segments page export link must be hidden for Viewer/Finance (the route now answers 403).
- M: `PromotionsV2` confirm words (refund promise) are area M's, already agreed.

## 5. For the payouts work
Nothing from area P touches payouts.

## 6. Questions for the owner (suggested answer first)
1. Should Sales ever lift the age check? Suggested: no. Done: only Admin and Support.
2. Who may download the people list? Suggested: Admin, Support, Sales; not Viewer or Finance. Done.
3. Should a counter-notice start a visible 14-day timer in Needs you? Suggested: yes (P8).
4. Should Viewer be able to write audit lines (P10)? Suggested: no.

## 7. Not done
- Walk-through in Chrome on admin.taskdrop.in and taskdrop.in with the owner signed in; user-side checks (a suspended person cannot post or offer, a hidden review disappears, a support reply reaches the person) are covered by the database and standing checks above but were not clicked through.
- 375 px read-through of reports-queue, copyright, support, search, devices, catalog, feedback.
- A panel button to lift an age refusal (none exists; database function only).
