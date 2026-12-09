# Area W: words, help, guide (plan task 1.41)

Written 9 Dec 2026 by the area W session. Admin repo only, no migration.

## What changed
- A "?" in the top bar of every v2 page (`components/v2/PageHelp.tsx`, texts in `lib/page-help.ts`, keyed by route). It shows what the page is for, what usually needs doing, who can change things, and a link to How your admin works. On the dashboard (`/`, left alone on purpose) the "?" goes straight to `/help`. `page-help.test.ts` fails if any page, menu item or settings tab has no text.
- New page `/help` "How your admin works" (`app/(dashboard)/help`, words in `lib/how-admin-works.ts`): everyday jobs, who can do what, what happens when..., words we use. Open to every role; Sales sees no money or settings jobs and no money words. Also in the account menu.
- Plain-words pass on v2 pages: "poster" -> "customer", "job(s)" -> "task(s)" (menu: Tasks, "Tasks & people"), "Earnings & escrow" -> "Earnings & held money", Integrations and System health no longer show key names, Supabase, raw errors. Routes, database names and behaviour are unchanged. About 250 lines of words changed.
- Copy-check (stutter) on the help texts: repeated terms removed from the lines under each heading.

## The 15 everyday jobs (click paths checked against the code)
1. Refund a customer: Tasks > open one > Cancel and refund (Admin, Finance). Old card refunds: Refunds > Send refund.
2. Decide a dispute: Disputes > open one > Your decision > Confirm decision (Admin, Finance).
3. Stop a promotion: Promotions > Stop (Admin, Finance).
4. Find a person by phone: People > Find by phone or email.
5. Suspend / let back in: People > open the person > Suspend / Let back in (Admin, Support, Sales).
6. Fix a wrong birth date: People > Fix a wrong birth date (Admin, Support).
7. Answer a help request: Help requests > open one > Reply, Resolve.
8. Hide a bad review or message: Flagged content > open the flag > Hide this message / Remove this review.
9. Take down a copyright photo: Copyright notices > Take down the photo.
10. Pause all money: Settings > App switches > Pause all money (Admin).
11. Turn a feature on or off (City Hunt, Big Days, tasks for more than one worker, repeating tasks, Emergency button, reviews): Settings > Web, Android & iOS (Admin). Note: these live there, not on App switches.
12. Change the service fee or timing: Settings > Money & timing > Change (Admin).
13. Add a staff member or change a role: Settings > Team & access (Admin).
14. See who changed what: Settings > Audit log (not Sales).
15. Check the money adds up: Money check > Mark explained (Admin, Finance).

## Left
- `/money` and `/money/entries` still render the old-look files `components/views/MoneyView.tsx` and `EntriesView.tsx`, whose heading says "Earnings & escrow" and which use the old "poster/job" words (area M item M15). Main session decides whether W may edit them. So "?" works there (it is in the top bar) but the page heading differs from the menu.
- Dashboard words and `WhoseMoney`, Payouts pages: not touched (other work in flight). `/payouts` has its "?" text.
- Not clicked through in a browser: no signed-in session here. Checked by unit tests, type check, lint and a full build. 375 px and dark mode use the shared top-bar menu styles (`wp11-help.css`); please look once on a phone.
- The `e2e` folder cannot type-check here because `@playwright/test` is not installed in this copy of node_modules (same on the main folder); the build was run with `e2e` excluded temporarily.
- Plan line to update in the user repo (`docs/ULTIMATE_PLAN.md` task 1.41, area W) was not touched from this session.
