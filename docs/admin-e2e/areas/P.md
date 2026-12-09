# Area P (people, safety, support): HAND-OVER, unfinished (usage limit reached 9 Dec 2026)

Status: PARTIAL. Nothing merged. Branches pushed: admin `feat/p-people-safety-support` (wt-p-admin), user `feat/p-people-safety-db` (wt-p-user, migration 350 + 2 SQL tests). Security-review skill NOT yet run on either diff; PRs NOT opened.

## Ledger (verified on staging)
| ID | Severity | Finding | Status |
|---|---|---|---|
| P1 | safety | Sales (and the code comments of migrations 308/335 say only Admin + Support) can call `admin_clear_age_refusal` and `admin_fix_birth_date` (age gate bypass). Proven by the new role test. | Fixed in migration 350 (`private.require_age_staff`), panel button locked + server action refuses; Opus review: PASS. Applied to staging only after merge. |
| P2 | safety | `admin_clear_age_refusal` wrote no audit row (no trigger on age_refusals/age_checks). | Fixed in 350 (row `people.clear_age_refusal`, no phone/email). |
| P3 | not a hole | `admin_copyright_*` audit: trigger `audit_copyright_notices` already writes rows. Suspend/unsuspend: trigger `audit_user_suspensions`. Support assign/priority/notes: the panel already writes audit lines (non-atomic). Reply/resolve for Finance/Viewer: refused by table triggers (proven with a real ticket in a rolled-back SQL test). | no change (migration 351 dropped as duplicate) |
| P4 | wrong | `/api/crm/export` (people CSV) had no role check: Viewer and Finance could download. | Fixed in panel: only Admin/Support/Sales (403 otherwise), download button hidden. NOTE: `/api/crm/leads/export` (area C) still open; Segments page (area C) link will 403 for Viewer/Finance. |
| P5 | confusing | Suspend box said "Their jobs and money stay exactly as they are". False: open offers withdrawn, invites removed, hired-not-started jobs reopen (+refund), started jobs go to Disputes (migration 332 trigger). | Box rewritten (also says they are not told). Delete box now says open unpaid jobs close, chat erased, not told. |
| P6 | confusing | Delete-account blocker texts HOLD_FAILED/HOLD_TO_YOU/HOLD_MOVING/HOLD_HELD/HOLD_PAYING showed the user's wording ("your jobs", "write to Help & support") to the admin. | Admin wording added. |
| P7 | confusing | Tech words on person page ("server key", SUPABASE_SERVICE_ROLE_KEY, "Warnings"/"Follow-ups" not set up). | Replaced with plain load-failed lines. |
| P8 | nobody acts | After a counter-notice nothing prompts anyone to restore on day 14 (Needs you lists only 'received'). | OPEN: ask area T (see below). |
| P9 | nobody acts | Flagged content (open reports) is not in Needs you. | OPEN: ask area T. |
| P10 | low | `admin_log_event` callable by any staff incl. Viewer (can write fake audit lines, in own name). Opus reviewer suggested reserving `people.%`/`support.%` actions. | OPEN, decision for main session. |

## Tests added
- `e2e/v2/specs/12-people-roles-db.e2e.ts`: 36 RPCs x 5 real role sessions (needs header x-taskdrop-gateway) and the CSV/button checks. Run on port 3011: 34 passed before migration 350 deploy; the 2 age-gate cases fail until 350 is on staging (expected); reply/resolve cases moved to SQL test. CSV 403 test timed out: `getUsers` is called with an empty `restrict` for the suspended filter; check whether an empty list exports everyone (users.ts:113-114 looks right, so likely just slow); rerun with a longer timeout.
- user repo `supabase/tests/age_gate_staff_350.test.sql` (passed on staging inside a rolled-back transaction), `support_desk_roles_p.test.sql` (not yet run).

## Asks for other areas
- T: add "Restore after counter-notice (day 14)" and "Flagged content" to Needs you / badges; consider a Confirm tier without a typed word for age fix.
- C: `/api/crm/leads/export` needs `staffCan(role,'people')` like the people export; Segments export link should hide for Viewer/Finance.

## For the payouts work
None found in area P.

## Questions for the owner (suggested answer)
1. Should Sales ever lift the age check? Suggest no (done).
2. Who may download the people list? Suggest Admin, Support, Sales (Sales sees contacts partly hidden); not Viewer/Finance (done).

## Not done (whole rest of the brief)
Flow drawings with the five-question tables, the control-map rows, Chrome walk-throughs on admin.taskdrop.in / taskdrop.in, user-side checks (suspended person cannot post, hidden review disappears, support reply reaches the person), reports-queue/copyright/catalog/feedback/devices/search page reviews at 375 px, security-review, PRs + merge + staging check, `graphify update .`.
