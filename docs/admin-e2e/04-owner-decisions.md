# Admin end to end: your decisions (plan 1.41)

**Answered 9 Dec 2026: the owner took all 20 suggested answers.**

9 Dec 2026. Taken from the final report (docs/admin-e2e/03-report.md, section 6).

Each line: the question, the suggested answer in bold, and one line why. Reply "yes" or change any.

1. **Cancel an Overdue task with a full refund (worker is past the agreed date)?** **Yes.** The customer can already do this alone since 7 Dec; staff should be able to help the one who does not know how.
   **Status: being built.**
2. **Add "Reopen for new offers" (end the hire, refund anything paid, task gets offers again)?** **Yes, later, as a small follow-up.** It helps a customer whose worker vanished; today staff can only cancel the whole task.
   **Status: later (a follow-up task).**
3. **Disputes nobody decides: after 48 hours mark them late in Needs you and alert the team once?** **Yes.** The 48 hour promise to customers is only words today; the late mark is in Needs you, the one alert waits for your yes.
   **Status: built (admin PR ADMIN_PRNUM, user PR USER_PR): the 48 hours were already in Needs you; one alert per late dispute is added.**
4. **Razorpay payment ids on Refunds, Disputes and Promotions: hide from Viewer, keep for Support?** **Yes.** Viewer cannot act there; Support needs them to answer customers.
   **Status: built (admin PR ADMIN_PRNUM).**
5. **A worker payout shows as late in Needs you after 24 hours?** **Yes, 24 hours.** A worker waiting longer than a day is a trust problem.
   **Status: built (admin PR ADMIN_PRNUM): the 24 hours were already in; the comment now says owner confirmed.**
6. **Viewer may mark alerts read for themselves?** **Yes.** It changes nothing for anyone else; each person has their own read marks.
   **Status: already done: Viewer can mark their own alerts read (checked, no change).**
7. **Turn the authenticator code on in production at release?** **Yes, as already planned for launch.** It is off on the test copy so testing stays easy.
   **Status: at the next release.**
8. **Support and Viewer see the Payouts list without bank details (only Admin and Finance see details)?** **Yes.** Today they get an error page; the list without details is safe and useful.
   **Status: built (admin PR ADMIN_PRNUM, user PR USER_PR).**
9. **Flagged content shows as late in Needs you after 24 hours?** **Yes, 24 hours.** Bad content should not sit longer than a day.
   **Status: built (admin PR ADMIN_PRNUM): the 24 hours were already in; the comment now says owner confirmed.**
10. **Viewer keeps writing their own staff events (the real name is always on the line)?** **Keep.** It cannot blame anyone else, and the panel uses it to log downloads and contact views. (Area P suggested no; area T showed removing it would break that logging.)
   **Status: no change.**
11. **A switch for disputes (report a problem)?** **Agree: no switch.** While money is held, switching it off would leave customers no way to stop a release. Use "Pause all money" in an emergency.
   **Status: no change.**
12. **The phone app update for the six new switches goes in the next app update?** **Agree.** Until then phones still show the buttons, and the server refuses politely.
   **Status: next app update.**
13. **Repeating tasks do not restart while repeats are switched off (the customer is told and can post again)?** **Agree.** Simple, and nothing is lost.
   **Status: no change.**
14. **The service fee is read when an offer is picked and again when paid. Leave as is?** **Agree, until a fee change is planned.** Then we check the amount shown at pick time equals the amount charged.
   **Status: no change.**
15. **Move the two old-look money pages (Money, Money entries) to the new look?** **Yes.** They still say "escrow", "poster" and "job"; this needs the old files edited, which was held back until you say.
   **Status: being built.**
16. **Switch production to the new admin look and retire the old look?** **Yes, at the next release.** The new look is the one that was checked end to end; keeping two means two sets of bugs.
   **Status: at the next release.**
17. **Sales may lift the age check?** **No (already done): Admin and Support only.** Sales could before; that was a safety gap.
   **Status: already done.**
18. **Who may download the people list?** **Admin, Support, Sales; not Viewer or Finance (already done).** They work with people; the other two do not need it.
   **Status: already done.**
19. **A counter-notice starts a visible 14-day timer in Needs you?** **Yes (already built).** Without it nothing reminds staff to restore the material on day 14.
   **Status: already done.**
20. **Who sends payouts by hand until RazorpayX does it?** **One named person (you, or Finance only).** The app records each payout once, but it cannot stop two people each sending the same bank transfer.
   **Status: built (admin PR ADMIN_PRNUM): the rule is now the top line of Payouts and in the help page; no code enforcement.**
