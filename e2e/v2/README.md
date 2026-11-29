# Admin v2 two-way tests (STAGING only)

Playwright specs that check every admin v2 area in both directions:

- **(a)** each page, for each staff role, at 1280 and 375 px in light and dark: screenshot, no console errors, no
  sideways scroll, role rules (Sales has no money or settings pages, Viewer has every action locked);
- **(b)** an admin action, then the customer side (the user app's API Edge Function as a fake seed person, and the
  customer web export where a page is worth seeing);
- **(c)** a customer action through that API, then the admin page.

The report of the first run is `docs/admin-redesign/08-test-report.md`.

## Safety rules built in

- `lib/env.ts` refuses to run unless the Supabase URL is the staging project `wjxvingpfbfvkfqhrguj`.
- Nobody types a password. Staff and customers are signed in with a session minted on the server
  (`auth.admin.generateLink` magiclink, then `verifyOtp` with the token hash; no email is sent). The admin gets
  `@supabase/ssr` cookies in the Playwright context; a customer gets the session in localStorage and as a Bearer token.
- Keys are read from git-ignored files only (`.env.local` here or in `../Taskdrop administrator`, and
  `../Taskdrop user/.env.all-secrets`, PROD_ names skipped). Nothing prints a key.
- Money: the simulated Plan B provider and fake seed people only. Every switch a spec turns (pause money, developer
  sign-in, launch areas, walkthrough link, iOS wording, a money setting, a staff role, a rule) is put back in a
  `finally`, with a direct database fallback. App-control changes are made on **iOS** (nobody uses it on staging).
- A broadcast goes only to a fake segment of three seed people; the spec refuses to send if the box shows another count.

## Test staff sign-ins (staging only)

Created by `global-setup.ts` (idempotent). No password is set; the harness mints a session for each.
Ids sit in the fake-seed range `fa4e0001-…`, so **Hide test data** drops them.

| Role | Email | User id | Database |
|---|---|---|---|
| Admin | `test-admin@taskdrop.test` | `fa4e0001-0000-4000-8000-00000000a001` | `user_roles` admin + `admin_staff` admin |
| Finance | `test-finance@taskdrop.test` | `fa4e0001-0000-4000-8000-00000000a002` | `user_roles` admin + `admin_staff` finance |
| Support | `test-support@taskdrop.test` | `fa4e0001-0000-4000-8000-00000000a003` | `user_roles` admin + `admin_staff` support |
| Sales | `test-sales@taskdrop.test` | `fa4e0001-0000-4000-8000-00000000a004` | `user_roles` admin + `admin_staff` sales |
| Viewer | `test-viewer@taskdrop.test` | `fa4e0001-0000-4000-8000-00000000a005` | `user_roles` admin + `admin_staff` viewer |

`notify` is off for all five so they get no staff alerts. Staging has no `ADMIN_EMAIL`/`ADMIN_PHONE` allowlist,
so the role decides; if one is added, list these five there too. Never create them on production.

Fake customers used: fake city seed `fa4e0001-0000-4000-8000-0000000000xx` (phones 98880…) and the Plan B
test pair `5eed0000-…-0001` (poster) and `…-0002` (worker). Throwaway accounts made by the delete and sign-up
checks use ids `fa4e0001-0000-4000-8000-0000b…` / `…-0000c…` and `@taskdrop.test` emails.

## Run

1. Build the admin with the gate on (the build reads `.env.local`; add `NEXT_PUBLIC_ADMIN_V2=on`):
   `npm run build` (never `npm ci`; copy `node_modules` from another worktree with robocopy).
2. Export the customer web build once: in `../Taskdrop user/apps/mobile`,
   `CI=1 npx expo export --platform web --output-dir <dir>`.
3. Run: `CUSTOMER_EXPORT_DIR=<dir> npx playwright test -c e2e/v2`
   (or `node node_modules/@playwright/test/cli.js test -c e2e/v2`). The config starts `next start --port 3001` and
   `serve-customer.mjs` on port 8131 unless they are already running.
   - only the two-way checks: `-g "\(b\)"`; only the page matrix: `-g render`; `SHOTS=quick` = one look per role.

Output: `shots/<area>/` (page matrix, ignored by git except `shots/key/`), `shots/<area>/flows/` (two-way evidence),
`results/flows.json` (one row per check: feature, F-ID, direction, PASS/FAIL/BLOCKED, evidence) and
`results/render-<area>.json` (one row per page look with its problems).
