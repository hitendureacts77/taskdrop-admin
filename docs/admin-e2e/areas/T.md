# Area T: Today, team, security, health, shell (plan task 1.41)

Written 9 Dec 2026 by the area T session. Merged: user PR 964 (migration 364), admin PRs 122 and 123.

## Control map (area T rows)

| Thing | Admin sees it | Admin changes it | Undo? | Who | Status |
|---|---|---|---|---|---|
| Today's work (refunds, disputes, help, copyright, **worker payouts**) | `/needs-you`, dashboard | each item links to its page | n/a | all; money kinds not Sales | Covered (payouts added, PR 122) |
| Sidebar badges incl. **Payouts due/failed** | sidebar | n/a | n/a | money badges not Sales | Covered (PR 122) |
| Team alerts | `/alerts` | mark read / unread **for yourself** | Undo toast | every role (own marks only) | Covered (per person, 364 + PR 122) |
| Team performance | `/team/performance` | n/a | n/a | full admin: everyone; others: own row | Covered (364 + PR 122) |
| Staff list, roles, add/remove admin, end all sessions | `/settings/team` | yes (type to confirm) | add again | Admin only (DB triggers) | Covered |
| Audit log | `/settings/audit` | CSV | n/a | not Sales (DB) | Covered (Plan B words, PR 123) |
| System health / integrations | `/settings/health`, `/settings/integrations` | read only | n/a | not Sales | See only (by design) |
| Authenticator code switch | `/security` (truth in words), App switches | switch is area C's | switch back | Admin | See only here; words fixed (PR 123) |
| Own sign-in, idle sign-out (30 min), session length (12 h) | `/security` | sign out everywhere | n/a | self | Covered |
| Staff event log (`admin_log_event`) | audit log | n/a | n/a | every role writes own rows | Covered, decision recorded |

## Flows

### 1. Getting in
```mermaid
flowchart LR
  A[Open admin] --> B{Signed in?}
  B -- no --> L[/login: Google or @username/]
  B -- yes --> C{Staff?}
  C -- no --> N[/not-authorized/]
  C -- yes --> R[Role decides menu and buttons]
  R --> I{Idle 30 min or 12 h old?}
  I -- yes --> L
```
| Step | Admin stops | User acts too | Two staff | Wrong role | Nobody acts |
|---|---|---|---|---|---|
| Sign in | nothing saved | n/a | n/a | non-staff sent to not-authorized; DB `is_admin()` refuses too | n/a |
| Role | n/a | n/a | role changed while signed in: next request reads the new role | panel locks + DB `staff_can` | n/a |
| Idle | session ends at 30 min (panel) and DB `admin_session_ok` | n/a | n/a | n/a | signed out by itself |

### 2. Morning check
```mermaid
flowchart LR
  D[Dashboard] --> NY[Needs you: most late first]
  NY --> P[Open item page and act]
  D --> AL[Team alerts: mark read for me]
```
| Step | Admin stops | User acts too | Two staff | Wrong role | Nobody acts |
|---|---|---|---|---|---|
| Needs you | read only | item leaves list when done | both see it; first to act wins on its own page | Sales gets no money kinds (panel + DB 364) | stays, turns late after 24 h (48 h disputes) |
| Alerts | read only | n/a | each person has own read marks (no clash) | can't mark for others (RLS) | stays unread |

### 3. Team
```mermaid
flowchart LR
  T[Settings > Team] --> AD[Add admin] & CR[Change role] & RM[Remove] & ES[End all sessions]
```
| Step | Admin stops | User acts too | Two staff | Wrong role | Nobody acts |
|---|---|---|---|---|---|
| Add / change / remove | nothing half-done (one statement) | n/a | last write wins, both in audit log | DB trigger `require_staff_permission` refuses non-admins | n/a |

### 4. Health and audit: read only; Sales refused by DB (audit log restrictive rule).

## Ledger

| ID | Flow / step | Role | What happened | Should | Severity | Proof | Status |
|---|---|---|---|---|---|---|---|
| T1 | Money totals | Sales | `admin_escrow_totals` added up all held money for Sales (no Sales rule on assignments) | refused | money | SQL test `admin_money_totals` | fixed, 364 / PR 964 |
| T2 | Money totals | Sales | wallet/payout/ledger totals gave silent zeros | clear refusal | wrong | same | fixed, 364 |
| T3 | Team performance | Sales, Viewer, Support, Finance | saw every colleague's numbers (panel + DB) | own row only | wrong | `admin_roles_alerts.test.sql` | fixed, 364 + PR 122 |
| T4 | Alerts | all | one read state for the whole team | per person | wrong | same | fixed |
| T5 | Alerts | Sales | DB hid every alert, panel showed an always-empty page | help/system alerts only (allow-list) | wrong | same | fixed |
| T6 | Alerts | Viewer | DB let Viewer mark alerts read for the team (panel-only block) | own marks only | wrong | same | fixed |
| T7 | Needs you, badges | Admin, Finance | due/failed worker payouts shown nowhere | in Needs you + badge | money | `needs-you.test.ts` | fixed, PR 122 |
| T8 | Dashboard | all | "Workers available now" fed by a dead setting (0) | removed | confusing | parts.tsx | fixed, PR 123 |
| T9 | My security | all | said "planned for later" while the gate exists | truth: off on test copy, on before launch | confusing | SecurityV2 | fixed, PR 123 |
| T10 | Audit log | all | wallet/withdrawal words | say feature ended; payout labels | confusing | audit-words tests | fixed, PR 123 |
| T11 | `admin_log_event` | Viewer | callable by every staff role | keep: writes only own id; Viewer exports must be logged | n/a | comment on function | decided |
| T12 | Confirm boxes | all | no fixed "money / who is told / undo" lines | shared `consequence` prop | confusing | Confirm.tsx | shell fixed; adoption open (areas P, M, C) |
| T13 | Integrations | Admin | shows env var name and "service key" | plain words | looks | IntegrationsV2:56 | open (area W) |
| T14 | Deploy | n/a | `deploy-migrations.mjs` skips a file whose version is lower than the newest applied | number check only | wrong | script lines 75-87 | open, see notes |
| T15 | Assignments table | Sales | can still read per-job `escrow_minor` by direct select (equals public task price) | low | money (low) | pg_policies | open, low |
| T16 | Payouts menu, Needs you payout items | Admin, Finance, Support, Viewer | an old `next.config.mjs` redirect sent `/payouts` to `/money`: the Plan B Payouts page could not be opened (staging too) | `/payouts` opens; only old `/payouts/<id>` links go to the list | wrong | e2e `12-team-security` (Payouts is not redirected) | fixed, PR 129 |
| T17 | Needs you (P9) | Admin, Support, Sales | open flagged-content reports were not in Needs you | listed (kind `flag`, people, 24 h), filter chip "Flagged content"; menu badge already counted them | nobody acts | unit + e2e | fixed, PR 129 |
| T18 | Needs you, Copyright badge (P8) | Admin, Support, Sales | nothing prompted the restore once the counter-notice wait was over | "Restore material after a counter-notice" from the first day `restore_from` allows (India day); Copyright badge counts it | nobody acts | unit + e2e | fixed, PR 129 (no migration: data was there) |
| T19 | `admin_log_event` (P10) | Viewer | can write a `people.*` line under their own name | keep as T11: the row always carries the caller's real id, so it cannot blame anyone else; the panel itself logs `people.view_contact` and exports through it, so reserving prefixes would break that logging | low | function comment (364) | decided, no change |

## Asks for other areas
- **P:** delete `markAlertsReadV2` / `markAlertsUnreadV2` from `lib/v2/safety-actions.ts` (unused; they now fail).
- **P, M, C:** use `Confirm`'s new `consequence={{ money, told, undo }}` on every money, block and delete box.
- **M:** `TeamPerformanceV2` subtitle says "What each member of staff did"; for non-admins say "What you did".
- **C:** App switches: the authenticator switch is disabled "Off for now"; words should match My security (off on the test copy, turn on before launch).
- **W:** Integrations/Health: replace "Service key", "(SUPABASE_SERVICE_ROLE_KEY)", "PGRST" texts.

## For the payouts work
- `admin_worker_payout_queue/totals` use `assert_money_staff` (Admin, Finance only) while the panel shows `/payouts` to Support and Viewer: they get an error page. Either hide it for them or let them read the list without bank details (`admin_payouts_waiting` from 364 already does that).
- "Mark as sent" box: add `consequence` (who is told, cannot be undone).

## Questions for the owner (suggested answer)
1. A worker payout shows as late in Needs you after 24 hours. **Suggest: yes, 24 h.**
2. Viewer may mark alerts read for themselves (changes nothing for others). **Suggest: yes.**
3. Turn on the authenticator code on production at release. **Suggest: yes, as already planned for launch.**
4. Support and Viewer: see the Payouts list without bank details? **Suggest: yes; only Admin and Finance see details.**
5. Flagged content shows as late in Needs you after 24 hours (P9). **Suggest: yes, 24 h.**
6. Viewer keeps writing their own staff events, including `people.*` lines under their own name (P10; area P suggested no). **Suggest: keep; the real name is always on the line.**

## Tests
- SQL (staging, rolled back, and CI): `admin_roles_alerts` (new), `admin_money_totals`, `sales_money_block`, `role_doors`, `admin_growth`: pass.
- Admin unit tests: `npm test` pass (+ needs-you, roles, audit-words tests). Typecheck/lint/build green on both PRs.
- Playwright `e2e/v2/specs/12-team-security.e2e.ts`, 5 roles on port 3014 against staging (PR 129): per-person alerts, Sales never sees money alerts, own-row team numbers, Needs you payouts + menu, My security wording, no dead tile, Sales bounced from settings pages, 1280/375 px matrix, flagged report + copyright restore in Needs you. The first run found T16.
- Not done: the Chrome walk-through on admin.taskdrop.in (the tab did not respond).
