# Admin end to end (plan task 1.41): shared brief for every area session

Written 9 Dec 2026 by the main session. **Read all of this before you start.** The owner's prompt is
`Taskdrop user/docs/ADMIN_END_TO_END_PROMPT.md` (read it too); this file says how the work is split.

## What we know already (Part A inventories, in `inventory/`)

- `a1-admin-app.md`: every admin page, action, role rule, confirm box, e2e spec, and 15 problems.
- `a2-user-app-features.md`: 84 user-app features, the op behind each, the switch that controls it.
- `a3-backend.md`: Edge Functions, 186 api ops, 18 pg_cron jobs, 16 Inngest functions, settings + app_controls,
  87 `admin_*` RPCs and who may call them at database level.

**Checked by the main session, do not "fix" again:** `admin_set_staff` / `admin_set_admin` look open in their
bodies, but tables `admin_staff` and `user_roles` have triggers `require_staff_permission` (refuses anyone below
full admin) and `audit_change` (writes `admin_audit_log`). Lesson: **before you call a database hole real, check
the table's triggers** (`pg_trigger`) and prove it with a rolled-back SQL test as the role.

## Decisions taken for now (owner may change them; build so they are easy to change)

1. Work on the **new look (v2) only**. Do not edit the old look (`src/components/views/*`, v1 menu). Whether v1 is
   removed is the owner's call at the end.
2. Features that no longer exist (wallet, top-ups, withdrawals, RazorpayX payouts; migration 339) are not shown as
   live controls. Where a page or switch for them remains, it says in one plain line that the feature has ended.
   Do not delete data or database objects.
3. Missing controls are added where the user app has a feature with no admin switch (for example Hunt, Big Days,
   Together/Crew, repeat tasks, the Emergency button, reviews). Area C owns this.
4. Role rules: Viewer sees but changes nothing; Sales never sees company money; only full admin changes team,
   settings and switches; contact details and bank/UPI details only for the roles that need them.
5. `/payouts` (Payouts screen, `PayoutsV2.tsx`, `markPayoutSent` / `markPayoutFailed`) belongs to **another
   session's money work** (user PR 958 "money held in TaskDrop's own account", admin PR 120). **Do not edit it.**
   Write its problems into your area file under "For the payouts work".

## The areas (one session each; never edit files another area owns)

| Area | Pages (v2) | Owns these files (admin repo `src/`) | Migration numbers (user repo) | Port |
|---|---|---|---|---|
| **P** People, safety, support | `/users`, `/users/[id]`, `/reports-queue`, `/copyright`, `/support`, `/support/[id]`, `/support/replies`, `/settings/replies`, `/search`, `/devices`, `/feedback`, `/catalog` | `components/v2/{people,search,catalog}/*`, `components/v2/safety/*` **except** `AlertsV2.tsx`, `components/v2/settings/SavedRepliesV2.tsx`, `lib/v2/{people,safety,reply,find-contact,bulk,search-data}-actions.ts`, `lib/{copyright*,feedback*,catalog*,support-calc*,find-person*,contact-*,user360,devices-calc*,photos,age-lock,insert-reply*}`, their `app/(dashboard)` pages, `/api/users/*` exports | 350-353 | 3011 |
| **M** Jobs, disputes, money | `/tasks`, `/tasks/[id]`, `/disputes`, `/money`, `/money/entries`, `/money/reconcile`, `/refunds`, `/promotions`, `/reports` | `components/v2/{jobs,reports}/*`, `components/v2/money/*` **except** `PayoutsV2.tsx`, `lib/v2/{jobs,money}-actions.ts` (not the payout actions), `lib/{earnings,money-calc*,money-export*,entry-range,ops*,settled-summary*,task-timeline*,growth*}`, their pages, money CSV routes | 354-357 | 3012 |
| **C** App controls and growth | `/settings` (Money & timing), `/settings/switches`, `/settings/controls`, `/settings/rules`, `/crm`, `/crm/tasks`, `/crm/leads`, `/crm/segments`, `/crm/messages` | `components/v2/settings/*` **except** `TeamV2.tsx`, `SecurityV2.tsx`, `SavedRepliesV2.tsx`; `components/v2/settings-tools/{RulesV2,RuleAddV2}.tsx`, `components/v2/crm/*`, `lib/v2/settings-actions.ts`, `lib/{controls*,rules*,crm*,leads*,admin-config,setting-input*,ai-helper-types*,task-alerts-types*,environment*,version}`, their pages, `/api/crm/*` exports. **Plus** the user-app side of new switches (user repo: migration + where the app reads the switch). | 358-363 | 3013 |
| **T** Today, team, security, health, shell | `/`, `/needs-you`, `/alerts`, `/team/performance`, `/settings/team`, `/settings/audit`, `/settings/health`, `/settings/integrations`, `/security`, `/login`, `/not-authorized` | `components/v2/dashboard/*`, `components/v2/safety/AlertsV2.tsx`, `components/v2/settings/{TeamV2,SecurityV2}.tsx`, `components/v2/settings-tools/{AuditV2,HealthV2,IntegrationsV2,SettingsToolsHead,reads}.*`, **the shared shell**: `components/v2/{nav.ts,V2Shell,V2Sidebar,V2TopBar,V2BottomBar,V2Frame,Confirm,Toast,BulkSelect,ui,roles.ts}`, `lib/{staff*,staff-roles*,auth,mfa*,audit-*,alerts*,live*,needs-you*,security-*,session-*,sign-out,middleware-scope*,action-guard,action-limits*,rate-*,v2-gate*,labels*,format,page-titles*}`, `middleware.ts`, layouts. Database: role checks on read RPCs (money totals readable by Sales; staff performance), `admin_log_event`. | 364-367 | 3014 |
| **W** Words, help, guide (starts after P, M, C, T merge) | every page | a "?" help on each page, the page **"How your admin works"**, plain-words pass on all v2 pages | none | 3015 |

**Shared files:** if you need a change in a file another area owns (most often the shell: `Confirm.tsx`, `nav.ts`,
`roles.ts`, `ui.tsx`), do not edit it. Write the exact change you need under "Asks for other areas" in your area file
and tell the main session in your report. Area T makes shell changes early, so ask early.

**Database functions:** each area owns the SQL of the RPCs behind its own pages (for example M owns
`admin_resolve_dispute*`, P owns `admin_copyright_*` and `admin_clear_age_refusal`). Never redefine a function owned
by another area. Use only your migration numbers; check `supabase/migrations` and open user-repo PRs first, because
other sessions also add migrations (341 is taken by PR 958).

## How each area works (Parts A to E of the prompt, for your pages)

1. **Control map rows:** for every user-app feature and backend part that belongs to your area (use the
   inventories), one row: thing, where admin sees it, where admin changes it, undo?, who (role), status
   (Covered / See only / Missing / Broken).
2. **Flows:** draw each admin flow of your area as a small mermaid flowchart in plain words. For every step answer:
   admin stops here; the user acts at the same time; two staff act at once; wrong role (panel AND database); nobody
   does anything. Short table under each drawing.
3. **Check like a person:** run every flow on staging with the 5 test roles (see "Testing") and check **both
   sides**: after each admin action, the user side (user app / API as the seed person) and the database row and
   the `admin_audit_log` row.
4. **Easy to understand (your pages):** plain words, no tech words or setting keys or migration numbers on screen;
   each page says at the top what it is and what needs attention; every changing button says what will happen
   before the confirm (amount, who is told, can it be undone), undo where possible; empty / loading / error states
   say what happened and what to do; each fact once per screen; works at 375 px. Use the
   `ui-ux-behaves:review` and `ui-ux-behaves:walkthrough` skills.
5. **Build and fix:** every change has the role check in the database (not only the panel), an audit log row, a
   test (SQL test in `supabase/tests` for RPCs, a spec in `e2e/v2` for flows), and is checked on staging after merge.

## Testing

- **Claude in Chrome** (owner's choice): use it for the full-admin walk-throughs on `https://admin.taskdrop.in` (the
  owner signs in there in Chrome; never type a password, never sign out) and on `https://taskdrop.in` for the user
  side. Open your own tab; close it when done.
- **The five roles:** the Playwright harness `npx playwright test -c e2e/v2` (see `e2e/v2/README.md`), which mints
  sessions for `test-{admin,finance,support,sales,viewer}@taskdrop.test` with no password, against **your own local
  build on your port** (`next build` then `next start -p <port>`, `NEXT_PUBLIC_ADMIN_V2=on`, `E2E_PORT=<port>`). Build
  `.env.local` from the names in `../Taskdrop user/.env.all-secrets` (staging values only; never print a value).
- Staging only. The harness refuses any other Supabase project. Put every switch back in a `finally`.

## Rules (from the owner; break none)

- Short branches from `redesigned-2.0` in your own worktree; PR into `redesigned-2.0`; never touch `main`. Before
  merging run the `security-review` skill on the diff and fix Critical/High. Merge your own PR once checks are
  green (`gh pr merge N --merge`, **without** `--delete-branch` while a worktree holds the branch; delete the remote
  branch after). Leave no open PRs. Keep to about 5 PRs per area (Vercel allows 100 deploys a day for everyone).
- Never run many `npm ci` at once; copy one good `node_modules` (robocopy) and never `npm ci` through a junction.
- Staging database: migrations and test data are fine. **Ask the main session first** (it asks the owner) before:
  deleting real data, any money amount or fee, outside accounts, anything on production, an app update (OTA/APK).
- Keep every feature. Change only what your area needs. Never rotate keys; never print secrets, phones or emails.
- Do **not** edit `docs/ULTIMATE_PLAN.md`; the main session ticks plan task 1.41 from your report.
- Model split: Opus for money, roles, security, migrations; hand regular steps to `sonnet-worker` subagents.
- Both repos have `graphify-out/`: run `graphify query "<question>"` before your first grep or file read, put that
  rule in every subagent prompt, and run `graphify update .` after code changes.

## What to hand back

Your area file `docs/admin-e2e/areas/<P|M|C|T|W>.md` (merged with your work), holding: control-map rows, flow
drawings with the five-question tables, the ledger (IDs `P1`, `M1`, `C1`, `T1`, `W1` ...: flow, step, role, what
happened, what should happen, severity money/safety/wrong/confusing/looks, proof, status fixed + PR or open),
"Asks for other areas", "For the payouts work", and "Questions for the owner" (each with your suggested answer).
Final report to the main session: at most 10 lines (PRs merged, migrations applied, tests run and result, what is
open, questions).
