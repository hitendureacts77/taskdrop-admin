# A3 Backend inventory (read-only, staging wjxvingpfbfvkfqhrguj, 9 Dec 2026)

Latest migration: 340 (`20261210090000_340_left_after_start.sql`); 280 files in supabase/migrations.

## 1. Edge Functions (supabase/functions)
| Folder | Purpose |
|---|---|
| api | One warm function, `POST /functions/v1/api/<group>/<op>` (+ `api/batch` reads only, `api/health`, legacy `api` with op in body). Sign-in check, rate limits, admin switches, repeat keys in front of every op. |
| inngest | Inngest serve endpoint (16 functions, see section 2). |
| money | Money-flow function (Razorpay Route move / payout handling for Plan B). |
| money-webhook | Razorpay Route webhook for Plan B (signature-verified, verify_jwt=false). |
| razorpay | Creates/verifies Razorpay payments (top-up / pay-per-task). |
| razorpay-webhook | Razorpay payment webhook (settles a payment even if payer never returns). |
| whatsapp-webhook | WhatsApp Cloud API webhook: WhatsApp sign-in codes/messages. |
| phone-auth | Phone/WhatsApp OTP sign-in. |
| password-auth | Username + password sign-in. |
| app-config | Public app switches (maintenance, min version, sign-in switches, banner) read by app/web. |
| app-download | Redirects /get Download button to newest Expo Android build. |
| app-media | 302 to signed link for onboarding demo videos. |
| places-search | Place search (Photon + Google Places, with quotas). |
| ai-helper | AI "Enhance my post" / chat check / morning brief calls. |
| _shared | Not a function: caller, controls, rateLimit, imagekit, whatsapp, appCheck, money/razorpayRoute, monitoring etc. |

### api routes (186 ops in 24 groups, all `/api/<group>/<op>`)
| Group | Ops (count) |
|---|---|
| tasks (31) | listOpenTasks, listMyTasks, searchTasks, searchTasksWithPosters, searchSuggest, searchFallbacks, attachPosters, getTask, getTaskDetail, getPosterStats, recommendedTasks, remoteTasks, tasksNear, urgentTasks, nearbyPulse, countNeedsAttention, taskContactPhone, createTask, updateListing, removeListing, cancelTask, setRepeat, setTaskDue, setTaskClosed, raiseTopUp, listSavedTaskIds, listSavedTasks, setSaved, homeFeed, listWithPosters, myPastCounts |
| questions (3) | listTaskQuestions, askTaskQuestion, answerTaskQuestion |
| bids (18) | listMyBids, listBidsForTask, listTaskOffers, countBidsByTask, myBidTaskIds, getMyBid, canQuoteOn, placeBid, updateBid, lockBid, dropUnpaidHire, inviteHelpers, cancelInvite, acceptInvite, declineInvite, getTaskInvites, withdrawOffer, declineOffer |
| jobs (8) | listMyAssignments, startTask, markWorkDone, submitProof, getProof, listProofs, requestRevision, confirmRelease |
| disputes (3) | listMyDisputes, listDisputeReasons, openDispute |
| profile (15) | getProfile, isAdmin, usernameAvailable, updateProfile, updateProfileExtras, ageStatus, recordBirthDate, useAgeFix, myStats, myStreaks, myRegulars, notifyHelperAboutTask, notifyRegularsAboutTask, removeRegular, setWeeklyGoal |
| reviews (5) | listReviewsAbout, publicProfileStats, workerProofPhotos, submitReview, myTaskPeople |
| workers (4) | listActiveWorkers, workersNear, workerServices, topEarners |
| map (5) | mapPeople, mapSharing, setMapSharing, setMapAudience, clearMapSpot |
| crew (3) | crewOverview, listCrewMessages, sendCrewMessage |
| hunt (7) | huntFinds, huntCounts, huntLook, huntSendFind, huntAcceptFind, huntDeclineFind, huntAskPart |
| wallet (16) | getWallet, getEscrowHeld, listWalletActivity, getMoneyMode, getTaskHold, getMoneyLedger, feesSince, settleClearedEarnings, payTaskFromWallet, listPayouts, requestWithdrawal, cancelWithdrawal, listPayoutDestinations, addPayoutDestination, removePayoutDestination, setDefaultPayoutDestination |
| promotions (15) | promotableTasks, promotableTasksPage, promotionTiers, listPromotions, adAuctionRanks, startPromotion, activatePromotion, cancelPromotion, recordAdImpression, recordAdClick, promotionQuote, promotedLive, promotionResults, recordPromoView, setPromoAlerts |
| platform (5) | platformFees, platformStats, platformHighlights, trendingCategories, liveCounts |
| messages (4) | listThreads, listMessages, chatState, sendMessage |
| notifications (10) | listNotifications, getNotification, countUnreadNotifications, countUnreadFor, notificationSides, markNotificationsRead, registerPushToken, forgetPushToken, getNotificationSettings, setNotificationSettings |
| account (5) | touchPresence, recordDevice, accountDeletionCheck, deleteMyAccount, endMySessions |
| safety (4) | listBlockedUsers, blockUser, unblockUser, reportContent |
| feedback (6) | listFeedbackBoard, getFeedbackPost, sendFeedback, postFeedbackIdea, voteFeedbackIdea, commentFeedbackIdea |
| support (7) | listTickets, getTicket, openTicket, replyTicket, resolveTicket, reopenTicket, rateTicket |
| referrals (2) | countMyReferrals, applyReferralCode |
| catalog (3) | listCatalog, checkCatalogTerm, addCatalogTerm |
| skills (3) | workForYou, myLearnedSkills, hideLearnedSkill |
| media (4) | createUpload, attachMedia, signMedia, removeMedia |

(Admin panel does not use api; it calls the `admin_*` RPCs directly.)

## 2. Background jobs
### pg_cron (18 jobs, all active; each runs `private.run_cron_job('<job>')`; job registry `private.cron_jobs` has 18 rows incl. selftest-ok/-fail and settle-cleared-often)
| cron job | schedule (UTC) | does |
|---|---|---|
| job-watchdog | 4-59/10 * * * * | checks every other job ran within its max_gap; reports misses |
| outbox-watchdog | 5-59/10 * * * * | checks outbox events are not stuck |
| housekeeping | 19 * * * * | hourly cleanup |
| outbox-prune / -catchup | 49 22 / 49 23 daily | prune sent outbox rows |
| user-sync-repair / -catchup | 40 21 / 40 22 daily | repair user_sync (auth <-> profile) |
| crm-rules | 0 */3 * * * | runs crm_rules (nudges by days inactive etc.) |
| overdue-tasks | 1-59/10 * * * * | marks overdue tasks |
| task-reminders | 2-59/15 * * * * | reminders for upcoming tasks |
| sms-pumping-watch | 8,26,38,56 * * * * | watches OTP/SMS abuse |
| daily-digest / -catchup | 30 3 / 30 4 daily | daily digest event |
| public-snapshots | 3-59/10 * * * * | refreshes public cached snapshots |
| auto-complete-due (money) | 12-59/15 * * * * | auto-completes tasks past due (releases pay) |
| settle-finished-campaigns (money) | 7 * * * * | settles ended promotions |
| chat-purge | 37 * * * * | purges old chat |
| task-alerts-morning | 52 2 * * * | morning task-alert push batch |

### Inngest functions (16, supabase/functions/inngest/index.ts)
outbox-sweeper (cron */15), job-failure-report (event taskdrop/job.failed), team-alert, nightly-reconcile (IST 02:30), push-send (notification.created), task-alerts-push (task_alerts.ready), push-receipts (cron 52 *), push-notification (retired event), account-files (user.deleted), media-purge (cron 41 *), stray-imagekit-files (Sun IST 03:30), safety-alarm (cron 23 *), money-moves (cron 12 * + event money.move), money-match (IST 02:30), morning-brief-note (IST 09:10/10:10 AI brief). App id "taskdrop".

### Outbox event types (`private.emit_event`)
money.move, user.signed_up, support.opened, notification.created, withdrawal.requested, user.deleted, payout.failed, money.move_failed, dispute.opened, user.updated, job.failed, task_alerts.ready, money.mismatch, digest.daily (14).

### Webhooks (Edge)
razorpay-webhook (payments), money-webhook (Razorpay Route, Plan B), whatsapp-webhook (WhatsApp Cloud, verify token + app secret), Inngest serve (signing key).

## 3. Controls (staging values now)
### public.settings (58 keys)
| key | value | what |
|---|---|---|
| money_flow | "plan_b" | pay-per-task flow |
| money_provider | "simulated" | money provider (not live Razorpay) |
| money_paused | false | global money stop |
| payout_method | "manual" | legacy; withdrawals closed |
| poster_service_fee_pct / worker_commission_pct | 0.03 / 0.10 | fees |
| clearing_period_days | 7 | earnings clearing |
| min_topup_minor / min_withdraw_minor / max_withdraw_minor | 5000 / 10000 / 10000000 | limits (paise) |
| post_start_cancel_penalty_pct | 0.05 | cancel after start penalty |
| plan_b_unpaid_hours | 24 | hold unpaid window |
| new_account_days/tasks/max_task_minor/max_withdraw_day_minor | 30 / 3 / 500000 / 500000 | new-account limits |
| review_window_days | 3 | review window |
| admin_require_mfa | **false** | admin MFA for money/destructive RPCs (OFF on staging) |
| admin_session_hours / admin_session_idle_minutes | 12 / 30 | admin session life |
| dev_otp_for_all | true | any phone signs in (staging) |
| sms_daily_cap / sms_phone_daily_cap / sms_account_reserve_pct | 500 / 10 / 0.2 | OTP caps |
| ai_helper_on / ai_brief_on / ai_chat_check_on | true | AI switches |
| ai_daily_cap / ai_user_daily_cap / ai_chat_daily_cap | 800 / 10 / 200 | AI caps |
| places_daily_cap / places_user_daily_cap | 3000 / 150 | place search caps |
| post_cap_day / post_cap_new_day | 200 / 5 | posting caps |
| feedback_cap_day / feedback_cap_new_day | 20 / 5 | feedback board caps |
| media_uploads_day / media_bytes_day / max_video_seconds | 300 / 524288000 / 60 | media limits |
| task_alerts_on, _per_task, _radius_km, _quiet_from/to, _active_days, _day_ceiling, _holdback_pct | true,10,10,22,8,7,5,10 | nearby task alerts |
| launch_areas_on / launch_areas_message | false / text | launch-area gate |
| promotion_bidding / promotion_daily_budgets_minor / promotion_durations_days | json | promotion auction rules |
| ad_* (cpm_divisor 1000, ctr_prior 0.05, ctr_smoothing 50, min_charge_minor 1, events_keep_days 180, impression/click viewer caps) | | ad tuning |
| search_semantic_min | 0.80 | semantic search cut-off |
| push_via_inngest | true | push through Inngest |
| public_cache | {app:false,memo:true,snapshots:true} | cache switches |
| walkthrough_video_url | "" | walkthrough link |
| cron_health_reported_at, public_snapshots_last_ok | timestamps | status stamps |

### public.app_controls (rows: all, web, android, ios; all values same on staging)
maintenance=false, signups_open, signin_phone/google/apple/password/whatsapp=true, posting, bidding, topups, withdrawals, promotions, chat_photos = true, require_phone_verified=false, min_version null, update_url null, banner_text null/level info, environment=staging. Edited by `admin_set_app_control` (full admin only).

## 4. State tables (public, 87 tables; business state)
| Table | Holds |
|---|---|
| profiles / profile_private / user_roles / admin_staff | users; private fields; roles; staff role (admin, finance, support, sales, viewer) |
| tasks / task_private / task_proofs / task_questions / task_invites / saved_tasks | jobs, private bits, proofs, Q&A, invites |
| bids / assignments / offer_declines | offers and hired assignments |
| payments / task_funds / task_holds / task_promotions | Razorpay payments, funds, Plan B holds, promotions |
| money_ledger / platform_ledger / wallets / wallet_adjustments | ledgers and balances |
| payouts / payout_accounts / payout_destinations / payout_profiles | worker payout state |
| money_match_runs / reconciliation_runs / money_webhook_events | reconciliation and webhook log |
| task_disputes / dispute_decisions | disputes and decisions |
| reports / user_warnings / user_suspensions / blocks / content_hidden / copyright_notices | moderation |
| support_tickets / support_messages / support_saved_replies | support desk |
| admin_audit_log / admin_alerts / admin_live_events | staff audit, alerts, live feed |
| reviews / messages / notifications / push_tokens / notification_settings | content and alerts |
| account_deletions / age_checks / auth_codes / whatsapp_signins / password_attempts / auth_send_log | account lifecycle and sign-in |
| crm_* (leads, notes, tasks, rules, segments, tags, broadcasts, owners) | CRM |
| feedback_posts / feedback_comments / feedback_votes / feedback | ideas board |
| launch_areas / app_controls / settings | controls |
| hunt_finds / hunt_lookers / map_sharing / map_spots / crew_messages / referrals / catalog_terms / catalog_phrases / worker_learned_skills / ad_events / media / app_devices / user_sync / cancellations_log / places_quota / task_embeddings | features and support data |

## 5. Admin RPC role checks (DB level)
Helpers: `private.is_admin()` = has admin role + live session (any staff incl. viewer) OR postgres OR service_role. `private.staff_can(user, area)`: admin=all; finance=money only; support=people; sales=people; viewer=nothing. `require_people_staff` = is_admin + staff_can 'people' (admin, support, sales). `assert_money_staff` = is_admin + staff_can 'money' (admin, finance) + MFA aal2 if admin_require_mfa (OFF on staging). `assert_not_money_blind` blocks sales. `require_admin_staff` = admin only. 87 `admin_*` functions in public, 84 callable by authenticated (3 not: admin_payout_queue_068, and revoked). No `admin_*` is callable by anon. Private `admin_live*`, `staff_*` are not callable by clients.

| Group | Functions | Who at DB level |
|---|---|---|
| Money (7) | admin_cancel_task_with_refund, admin_pause_promotion, admin_plan_b_retry_move, admin_resolve_dispute, admin_resolve_dispute_split, admin_mark_money_check_explained, admin_plan_b_overview | admin + finance only (assert_money_staff; +not-blind). Audit: cancel/pause/retry/mark log via admin_log_event; resolve_dispute(_split) no admin_audit_log write found |
| Money-switch / full-admin only (18) | admin_set_money_paused (MFA), admin_set_app_control (MFA), admin_delete_account (MFA, audit), admin_set_admin, admin_set_ai_blocked/helper/limits, admin_set_launch_areas, admin_save/delete_launch_area, admin_set_task_alerts, admin_set_walkthrough_url, admin_save/delete_crm_rule, admin_end_all_staff_sessions, admin_sign_out_everywhere | full admin only |
| People-staff (33) | admin_hide/unhide task, message, media, review; admin_warn_user, admin_resolve/reopen_report, admin_fix_birth_date, admin_clear_age_refusal, admin_copyright_* and admin_log_copyright_notice, admin_catalog_*, admin_feedback_*, admin_task_question_hide, admin_set_task_category, admin_save/delete_support_reply, admin_reopen_support_ticket | admin, support, sales (viewer and finance blocked). Most log via admin_log_event |
| Find person | admin_find_person_by_contact | admin + support only |
| Reads, is_admin() only | admin_account_deletion_check, ai_usage, devices_summary, live_counters, marketplace_numbers, pipeline_counts, task_alerts, user_stages, earned_since, escrow_totals, payout_totals, wallet_totals, people_with_money, staff_performance | ANY staff incl. viewer, sales |
| Reads, is_admin + not-money-blind | business_daily, earnings_daily, funnel, money_position, payout_queue, promotion_roi, retention, reconcile, reconciliation_runs, money_check_explained, plan_b_moves | any staff except sales |
| Disabled | admin_mark_payout, admin_set_payout_method (EXECUTE revoked, body raises "Withdrawals have closed") | nobody (old panel-only note is moot) |
| Staff mgmt | admin_set_staff | is_admin only (see hole 1) |
| Audit write | admin_log_event | any staff (see hole 4) |

### Holes
1. **admin_set_staff**: only `is_admin()`, no `staff_can('admin')`: Support, Sales, Viewer, Finance can set another person's staff role (promote anyone to full admin, demote the others; cannot change self; "last full admin" guard only). Privilege escalation. No admin_audit_log write.
2. **Money numbers readable by Support/Sales/Viewer**: admin_wallet_totals, admin_escrow_totals, admin_payout_totals, admin_people_with_money, admin_earned_since, admin_staff_performance are `is_admin()` only (no money-blind check), so sales can still read company-money figures (read-only).
3. **admin_require_mfa = false** on staging: MFA gate inside assert_money_staff, delete_account, set_money_paused, set_app_control is off (must be true in production).
4. **admin_log_event** callable by any staff incl. viewer: can forge audit rows.
5. Audit gaps: admin_resolve_dispute, admin_resolve_dispute_split, admin_set_staff, admin_set_admin, admin_copyright_*, admin_clear_age_refusal write no admin_audit_log row (no trigger on tables does either).
6. Support/Sales (people area) can call destructive-ish people RPCs by design: admin_copyright_takedown, admin_hide_*, admin_warn_user, admin_fix_birth_date, admin_clear_age_refusal (age gate bypass). Not money, but note.
No hole found for money-moving RPCs (cancel/refund, dispute, promotion pause, retry move): Support, Viewer, Sales are blocked.

## 6. Outside services
| Service | Used for | Secrets (names only) |
|---|---|---|
| Razorpay (+Route) | payments, Plan B transfers, webhooks | RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET |
| WhatsApp Cloud API (Meta) | sign-in codes, webhook | WHATSAPP_TOKEN, WHATSAPP_APP_SECRET, WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_VERIFY_TOKEN, WHATSAPP_NUMBER |
| MSG91 | SMS OTP (legacy / fallback) | MSG91_AUTHKEY, MSG91_TEMPLATE_ID |
| Inngest | jobs, push, outbox | INNGEST_EVENT_KEY, INNGEST_SIGNING_KEY |
| Expo push + Expo builds | push, APK download | EXPO_BUILDS_TOKEN |
| ImageKit | media storage/delivery, orphan cleanup | (imagekit.ts) |
| Sentry | error monitoring | SENTRY_DSN, SENTRY_ENVIRONMENT |
| Google (Maps/Places, Firebase App Check, Google sign-in) | places-search, App Check | GOOGLE_MAPS_API_KEY, FIREBASE_PROJECT_NUMBER |
| Photon (Komoot) | free place search | none |
| AI provider via OpenAI-style gateway | AI helper | AI_HELPER_API_KEY, AI_HELPER_BASE_URL, AI_HELPER_MODEL |
| Loops | email sequences: referenced only in `_shared/money/index.ts`; no sending code found in functions | n/a |
| Mapbox | no use in backend functions (front-end only) | n/a |
| Supabase | DB/Auth/Storage | SUPABASE_URL, ANON/SERVICE keys |
