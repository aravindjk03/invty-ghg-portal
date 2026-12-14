# Pilot playbook: 20 companies, 60 days

How to run the free pilot. The rules the product enforces are in
[plans-and-onboarding.md](../product/plans-and-onboarding.md); this page is
what you do around them.

## Before you send anything

- [ ] Go-live checklist steps 1–8 are done, including `APP_PUBLIC_URL`.
- [ ] A privacy notice and terms exist, written or reviewed by a lawyer, and
      the site is published with `VITE_TERMS_URL` and `VITE_PRIVACY_URL`.
- [ ] You have redeemed a test code yourself, end to end, and set that test
      company back to Free.

## Sending the codes

For each company:

1. Admin console, **Pilots**, **Create pilot codes**: label = company name,
   1 code, 60 days, redeem-by about 3 weeks out, and their email domain if you
   know who will sign up (this stops a forwarded code being used elsewhere).
2. Download the **gift card PDF**. It has the code, the redeem link and the
   redeem-by date.
3. Send it to your contact, with one line on what to do first (for example:
   "enter last year's diesel and electricity; it takes about 20 minutes").
4. Note the date sent and the contact in your own tracker (not in git).

A code works once, for one company. If it is lost, withdraw it in the Pilots
tab and make a new one.

## During the pilot

The Pilots tab shows, for each company: plan, days left, members, AI estimates
used, last active.

| When | What to do |
|---|---|
| Day 1–3 | If the code is not redeemed, a short nudge. |
| Day 7 | If nobody has signed in since redeeming, offer a 20-minute setup call. |
| Day 45 | Reminder: 15 days left. Book the feedback call (template below). |
| Day 53 | The app starts showing its own banner (7 days left). Send the upgrade conversation. |
| Day 59 | Last reminder: 1 day left. Confirm what happens next (Free, data kept). |
| Day 61 | They are on Free automatically. Their data is kept. |

Until an email provider is connected, the app's reminders are banners inside
the app at 7, 3 and 1 days left. The day 45, 53 and 59 messages above are
yours to send.

To give a company more time: Pilots tab, **Extend** (adds days). To move a
company to paid Premium after an agreement: **Change plan**, Premium, with or
without an end date. Every change is recorded in the console action log.

## What to measure

Per company, from the Pilots tab and your notes:

- Redeemed within 7 days of sending (yes/no)
- Members (more than 1 means it is being used as a team tool)
- Last active, and how often in the last 30 days
- AI estimates used (out of 15)
- Whether they produced a report (ask on the call)
- Feedback call held (yes/no), and the outcome: upgrade, extend, or stop

Across the pilot: how many of 20 redeemed, how many were active in the last
two weeks, how many asked for an upgrade.

Do not quote any of these numbers publicly without the company's permission.

## Feedback call (30 minutes, around day 45)

1. What did you use IINVTY for? Which report or deadline was it for?
2. Walk me through the last time you used it. Where did you get stuck?
3. Which page did you use most? Which did you never open?
4. Did the figures match what you expected? Where did they not?
5. Who else in the company saw the output? What did they say?
6. If IINVTY went away tomorrow, what would you use instead?
7. What would have to be true for you to pay for it?
8. Can we follow up in two weeks?

Write the answers down the same day.

## When the pilot ends

- Nothing is deleted. On Free, Scope 1 and 2, reports, backups and exports keep
  working; Scope 3 and Methods are read-only; CBAM, the Excel workbook, the
  audit trail and team invitations need Premium.
- If a company asks for their data to be deleted, an admin of that company can
  delete the company inventory from Settings, Your data, and each person can
  delete their account from Settings, Account.
