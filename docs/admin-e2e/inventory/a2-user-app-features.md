# TaskDrop user app: feature inventory for admin coverage (read-only pass, 9 Dec 2026)

Sources: `apps/mobile/src/navigation/registry.tsx` (screen registry, 56 names), tabs in `src/app/(tabs)` (index, explore, my-tasks, money, profile), `supabase/functions/api/routes.ts` (api groups/ops), `supabase/functions/_shared/controls.ts` (admin switches), settings keys from migrations, plan section "Understand your app" (part c flows), AGENTS.md.

Two switch families exist:
- **A. app_controls** (admin panel, per platform and version, via `get_app_controls`, read by api + `app-config`): maintenance, min_version/update_required, signups_open, signin_phone/google/apple/password/whatsapp, posting, bidding, topups (dead under pay-per-task), withdrawals (dead), promotions, chat_photos, require_phone_verified, environment, banner_text/level/link, public_cache_memo/snapshots/app, walkthrough_url, launch_areas.
- **B. `settings` table** (key/value): see list at the bottom.

"Op" = api op (`POST /api/<group>/<op>`). "Stuck state" = something an admin may need to fix by hand.

## 1. Sign-in and account

| # | Feature | Op / RPC / table | Switch / setting | Stuck state to fix by hand |
|---|---|---|---|---|
| 1 | Sign in with phone code (WhatsApp only, no SMS) | `phone-auth` function | `signin_phone`, `signin_whatsapp`, `signups_open`, settings `dev_otp_for_all`, `whatsapp_signins` (guest_* limits) | locked-out user, wrong linked phone, test code left on |
| 2 | Sign in with Google / Apple / username+password | `password-auth` function, Supabase auth | `signin_google`, `signin_apple`, `signin_password` | duplicate accounts, password reset |
| 3 | Intro / splash / welcome / demo videos | screens intro, welcome, signup, splash | `walkthrough_url` | none |
| 4 | New-account setup + pick username | `updateProfile`, `usernameAvailable` (profiles) | `signups_open` | taken/offensive username |
| 5 | Phone must be confirmed before posting/offers | refusalFor PHONE_REQUIRED | `require_phone_verified` | user stuck unable to confirm |
| 6 | Presence ("Active now") and device record | `touchPresence`, `recordDevice` | always allowed in maintenance | none |
| 7 | Sign out everywhere | `endMySessions` | none | none |
| 8 | Maintenance mode, forced update, banner | `app-config` function | `maintenance`, `maintenance_message`, `min_version`, `update_url`, `banner_*` | wrong min_version locks everyone out |
| 9 | Referral codes | `applyReferralCode`, `countMyReferrals` (referrals) | none found | abusive/self referrals |
| 10 | Account deletion (self; admin can also delete) | `accountDeletionCheck`, `deleteMyAccount` (RPC `delete_my_account`) | none | deletion blocked by open tasks/money; half-deleted account |
| 11 | Age gate 18+ | `ageStatus`, `recordBirthDate`, `useAgeFix` (age_checks) | none found | wrong birth date, user blocked under 18 |

## 2. Profile and verification

| # | Feature | Op / RPC / table | Switch | Stuck state |
|---|---|---|---|---|
| 12 | Edit profile, photo, about, extras | `updateProfile`, `updateProfileExtras` (profiles) | none | abusive photo/text |
| 13 | Public profile, stats, reviews, proof photos | `publicProfileStats`, `listReviewsAbout`, `workerProofPhotos` | none | fake reviews |
| 14 | Worker setup (skills, services, payee: UPI/bank checked by Razorpay) | `workerSetup` screen, RPC `plan_b_save_payee`, `plan_b_payee_status` | `money_flow`, `money_provider` | payee rejected / not verified, worker cannot be paid |
| 15 | Gold "verified" badge / ID check | profiles fields (verification) | none found | wrong verified state |
| 16 | Skills learned, "Work for you" | `workForYou`, `myLearnedSkills`, `hideLearnedSkill` (worker_learned_skills) | none | wrong skill matches |
| 17 | Streaks, weekly goal, Regulars | `myStreaks`, `setWeeklyGoal`, `myRegulars`, `removeRegular` | none | wrong streak |
| 18 | Earn goal (why they earn) | `updateProfileExtras` | none | none |
| 19 | Saved tasks | `setSaved`, `listSavedTasks` (saved_tasks) | none | none |
| 20 | Block / unblock users | `blockUser`, `unblockUser` (blocks) | none | wrongful block |

## 3. Posting a task (all kinds)

| # | Feature | Op / RPC / table | Switch | Stuck state |
|---|---|---|---|---|
| 21 | Post a normal local task | `createTask` (tasks) | `posting`, `launch_areas` (+ message), `require_phone_verified` | task in wrong status, hidden task, wrong location/price |
| 22 | Remote (online) task, no place | `createTask` (remote) | `posting` (launch areas do not apply: no place) | same |
| 23 | AI helper writes the post (rules first, AI only on "Enhance") | `ai-helper` function, RPC `take_ai_check` | settings `ai_helper_on`, `ai_daily_credits`, `ai_daily_cap`, `ai_user_daily_cap`, `ai_chat_daily_cap` | user out of credits |
| 24 | Post wizard: details, photos, price, due date, address | `PostDetails`, `setTaskDue`, RPC `set_task_address`, media ops | `chat_photos` not involved | orphan uploads |
| 25 | Repeat task | `setRepeat` (RPC `set_task_repeat`) | none found | repeat stuck posting/never stopping |
| 26 | Hunt (find a specific item; finds, asks, accept/decline) | `huntSendFind`, `huntFinds`, `huntCounts`, `huntLook`, `huntAcceptFind`, `huntDeclineFind`, `huntAskPart` | `bidding` (a find is an offer) | find stuck open, hunt window not closing |
| 27 | Big Days (event-day task bundles) | `bigDay` screen, `lib/bigDays.ts` (tasks) | none found | none known |
| 28 | Together / Crew (group chat with people) | `crewOverview`, `listCrewMessages`, `sendCrewMessage` (crew_messages) | none found | abusive crew messages |
| 29 | Emergency button (red pill, own flag `emergency`) | `createTask` with emergency flag | `posting` | fake emergency tasks |
| 30 | Edit / remove listing, close task | `updateListing`, `removeListing`, `setTaskClosed` | none | remove task already hired |
| 31 | Promote a task (ads) | `startPromotion`, `activatePromotion`, `cancelPromotion`, `promotionTiers` (task_promotions) | `promotions`, settings `promotion_bidding`, `promotion_daily_budgets_minor`, `promotion_durations_days` | promotion paid not active / running after cancel |
| 32 | Task questions (public Q&A) | `askTaskQuestion`, `answerTaskQuestion` | none | abusive questions |

## 4. Offers and hiring

| # | Feature | Op / table | Switch | Stuck state |
|---|---|---|---|---|
| 33 | Send/update offer (price, date) | `placeBid`, `updateBid` (bids) | `bidding`, `require_phone_verified` | none |
| 34 | Withdraw / decline offer | `withdrawOffer`, `declineOffer` (offer_declines) | none | none |
| 35 | Compare offers, my offers | `listTaskOffers`, `listMyBids` | none | none |
| 36 | Pick an offer (lock), auto-hire | `lockBid` (assignments) | none found | hired but never paid |
| 37 | Unpaid hire drops after N hours | `dropUnpaidHire`, pg_cron | settings `plan_b_unpaid_hours` (24 h) | hire stuck unpaid |
| 38 | Invite workers (pay first, first to accept) | `inviteHelpers`, `acceptInvite`, `declineInvite`, `cancelInvite` | settings `plan_b_invite_hours`, `plan_b_max_invites` | invite never accepted, funds held |
| 39 | Notify a helper/regulars about my task | `notifyHelperAboutTask`, `notifyRegularsAboutTask` | none | spam |

## 5. Paying (Plan B, Razorpay, TaskDrop Guarantee hold)

| # | Feature | Op / RPC / table | Switch | Stuck state |
|---|---|---|---|---|
| 40 | Pay for hired task (offer + 3% fee; Razorpay holds) | `escrow` screen, `razorpay` + `razorpay-webhook` + `money`, RPC `plan_b_set_order`, `plan_b_mark_paid`, `plan_b_checkout_terms` | settings `money_flow` (plan_b), `money_provider`, `money_paused` | paid on Razorpay but task shows unpaid; webhook missed |
| 41 | Top-up funding of a task (add more) | `raiseTopUp` (RPC `raise_task_topup`), `plan_b_fund_terms`, `plan_b_fund_authorized` | `topups` | topup order pending |
| 42 | Money held, task hold view, ledger | `getTaskHold`, `getMoneyLedger`, `getMoneyMode`, `getEscrowHeld`, RPC `my_task_money` | `money_paused` | ledger vs Razorpay mismatch |
| 43 | Release to worker's bank/UPI on approval | `confirmRelease`, `money-webhook`, `money_released` events | `money_paused`, `payout_method` | release failed/retrying (money_move_failed, money_move_retry) |
| 44 | Refund (cancel, late worker, dispute) | `money_refunded` event | `money_paused` | refund stuck |
| 45 | TaskDrop Guarantee launch-day hold | PR 957 hold on payments | settings `money_paused` (confirm name when checked) | held payments to release |
| 46 | Pay-per-task: old wallet ops answer "nothing here" | `getWallet`, `payTaskFromWallet`, `requestWithdrawal`, payout destinations | `topups`, `withdrawals` (dead) | none |
| 47 | Spending, orders, analytics | `spending`, `orders`, `analytics` screens | none | none |
| 48 | Fees view, pricing page | `platformFees`, `feesSince`, `pricing` screen | settings `worker_commission_pct` (10%) | wrong commission |

## 6. Working, proof, approve

| # | Feature | Op / table | Switch | Stuck state |
|---|---|---|---|---|
| 49 | Worker starts the task (address and contacts unlock) | `startTask` (assignments), `taskContactPhone` | none | task stuck "hired" |
| 50 | Mark work done + submit proof (text + photos, required) | `markWorkDone`, `submitProof` (task_proofs) | `chat_photos` no | proof missing/duplicate |
| 51 | Customer approves | `confirmRelease` | none | stuck waiting |
| 52 | Ask for changes | `requestRevision` | none | loop |
| 53 | Auto-complete after 3 days | pg_cron `auto_complete_due`, assignments.auto_complete_at | none found (3 days in rules) | task not auto-completed, auto_locked rows |
| 54 | Cancel task (5% fine after work starts; free if worker late, migration 335) | `cancelTask` | none found | fine wrong, refund not sent |
| 55 | Leave / withdraw after hire (worker) | `jobs` ops, leave penalty (waits owner) | none found | worker leaves with money held |

## 7. Disputes, reviews, safety

| # | Feature | Op / table | Switch | Stuck state |
|---|---|---|---|---|
| 56 | Report a problem / open dispute | `openDispute`, `listDisputeReasons` (task_disputes) | none | dispute open, funds frozen; needs admin decision |
| 57 | Reviews both ways (once each) | `submitReview`, `myTaskPeople` (reviews) | none | abusive review |
| 58 | Report content/user | `reportContent` | none | unreviewed reports |
| 59 | Copyright (DMCA) page | `copyright` screen | legal open item | none |

## 8. Chat and notifications

| # | Feature | Op / table | Switch | Stuck state |
|---|---|---|---|---|
| 60 | Chat (threads, messages, photos) | `listThreads`, `listMessages`, `sendMessage` (messages) | `chat_photos` | abusive messages |
| 61 | Chat check (rules first, AI second opinion; flags off-platform contact/phone) | RPC `flag_chat_message`, `chatGuard.ts`, `ai-helper` | `ai_helper_on`, `ai_chat_daily_cap` | falsely flagged/held message |
| 62 | Inbox | `inbox` screen, `listNotifications` | none | none |
| 63 | Push notifications | `registerPushToken` (push_tokens), Inngest | settings `push_via_inngest` | dead tokens |
| 64 | WhatsApp notifications/sign-in | `whatsapp-webhook` function | `signin_whatsapp` | undelivered |
| 65 | Email sequences (Loops, via Inngest) | outbox events | none found | none |
| 66 | Notification settings | `getNotificationSettings`, `setNotificationSettings` | none | none |
| 67 | Task alerts (nearby tasks for workers) | alerts engine (Inngest/db) | settings `task_alerts_on`, `task_alerts_radius_km`, `task_alerts_per_task`, `task_alerts_holdback_pct`, `task_alerts_day_ceiling`, `task_alerts_active_days`, `task_alerts_quiet_from`, `task_alerts_quiet_to` | alert flood |
| 68 | Promo alerts opt-in | `setPromoAlerts` | none | none |

## 9. Map, explore, find work

| # | Feature | Op / table | Switch | Stuck state |
|---|---|---|---|---|
| 69 | Explore / Find work list + filters | `listOpenTasks`, `searchTasks`, `searchSuggest`, `recommendedTasks` | settings `search_semantic_min`, `places_daily_cap`, `places_user_daily_cap` | search missing new tasks |
| 70 | Map of tasks, circles, clusters | `tasksNear`, `nearbyPulse`, `nearMap` screen, `places-search` function | `places_*` caps | wrong pin |
| 71 | My people layer on map | `mapPeople`, `setMapSharing`, `setMapAudience`, `clearMapSpot` (map_sharing) | none | person stuck visible |
| 72 | Helpers near me / active workers | `workersNear`, `listActiveWorkers`, `topEarners` | none | none |
| 73 | Home feed, trending, highlights, live counts | `homeFeed`, `trendingCategories`, `platformHighlights`, `liveCounts` | settings `trending`, `highlights`, `public_cache` / `public_cache_memo`, `_snapshots`, `_app` | stale snapshots |
| 74 | Catalog of task phrases | `listCatalog`, `addCatalogTerm` (catalog_phrases) | none | bad phrases |
| 75 | My Tasks / My Work, manage task | `listMyTasks`, `listMyAssignments`, `taskManage` | none | none |

## 10. Support, feedback, guest, legal

| # | Feature | Op / table | Switch | Stuck state |
|---|---|---|---|---|
| 76 | Help centre + articles | `help`, `helpArticle` | none | none |
| 77 | Support tickets | `openTicket`, `replyTicket`, `resolveTicket`, `rateTicket` (support_tickets) | none | open tickets |
| 78 | Contact / contact-us | `contact`, `contact-us` screens | none | none |
| 79 | Ideas and feedback board | `listFeedbackBoard`, `postFeedbackIdea`, `voteFeedbackIdea`, `commentFeedbackIdea` (feedback) | none | abusive posts, status of ideas |
| 80 | Guest mode (browse before sign-in) | `guest.ts`, RPC `guest_profile`, `guest_helpers` | settings guest limits (`guest_all`, `guest_net`) | none |
| 81 | Settings: theme, language, notification | `account`, `notificationSettings` | none | none |
| 82 | Legal pages (terms, privacy, refunds, shipping) | `LegalScreens` | none | lawyer review open |
| 83 | Walkthrough / tour guide ("How TaskDrop works") | `intro` | `walkthrough_url`, settings `walkthrough_video_url` | none |
| 84 | Launch areas (post only inside circles) | refusalFor createTask | `launch_areas_on`, `launch_areas_message`, areas list | wrongly closed area |

## Switches and settings found (names)

**app_controls:** maintenance, maintenance_message, min_version, update_required, update_url, signups_open, signin_phone, signin_google, signin_apple, signin_password, signin_whatsapp, posting, bidding, topups, withdrawals, promotions, chat_photos, require_phone_verified, environment, banner_text, banner_level, banner_link, public_cache_memo, public_cache_snapshots, public_cache_app, walkthrough_url, launch_areas (on/message/areas).

**settings keys:** dev_otp_for_all, whatsapp_signins, money_flow, money_paused, money_provider, payout_method, plan_b, plan_b_unpaid_hours, plan_b_invite_hours, plan_b_max_invites, worker_commission_pct, clearing_period_days, ai_helper_on, ai_daily_credits, ai_daily_cap, ai_user_daily_cap, ai_chat_daily_cap, promotion_bidding, promotion_daily_budgets_minor, promotion_durations_days, task_alerts_on, task_alerts_radius_km, task_alerts_per_task, task_alerts_holdback_pct, task_alerts_day_ceiling, task_alerts_active_days, task_alerts_quiet_from, task_alerts_quiet_to, search_semantic_min, places_daily_cap, places_user_daily_cap, places_backup_daily_cap, sms_daily_cap, sms_phone_daily_cap, sms_account_reserve_pct, push_via_inngest, public_cache, trending, highlights, walkthrough_video_url, launch_areas_on, launch_areas_message, banner_ends_at, admin_require_mfa, admin_session_idle_minutes, admin_session_hours, n8n_enabled (legacy), cron_health_reported_at and public_snapshots_last_ok (status).

Notes and gaps: no switch found for Hunt, Big Days, Crew/Together, repeat, emergency, reviews, disputes, auto-complete days, cancel fine %, service fee % (those sit in `packages/rules` or SQL constants, not admin-editable as far as read). Auto-complete (3 days), fine 5%, fee 3% should be checked in admin. Rows marked "none found" mean a grep of the api/functions and migrations found no switch read, not proof of none.
