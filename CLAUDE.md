# Romeo Lane Patna: project handoff

Read this first. It records where the project stands, as of 29 December 2026. Update it when something here changes.
This repository is **public**: never write keys, passwords, personal emails or client fees into it.

## How the owner of this work likes to go
- Building the website for a client (café, lounge and fine dining on Boring Road, Patna). Reply in short, plain English.
- Make the change, test it, push to the session branch, then **ask before publishing** to the live site.
- Publishing = cherry-pick the commit(s) onto `origin/main` in a `git worktree` and push `HEAD:main`. Vercel deploys `main`
  in about a minute. Confirm on the live site before saying it is live.
- Say so when any change makes a policy page out of date.
- Decided on 31 December 2026: the advance **comes off the final bill**; the website is only for advance booking (no food
  charge, no service charge); Friday is a weekday; the home page dishes are examples, never call them bestsellers.

## THE SITE IS CLOSED to the public (since 31 December 2026)
A booking from someone the owner did not know arrived, so the owner asked to close the site. `middleware.js` sends everyone
to `closed.html` (admin stays open) unless they opened the private test link (`?preview=<secret>`, which sets a cookie for
30 days; `?preview=off` removes it). Only the secret's hash is in the repo. If the owner loses the link, make a new secret
and replace `KEY_HASH`. For final testing the database lock on new bookings and enquiries was removed.
To open the site, **only when the owner asks**: delete `middleware.js` (and drop `public.site_closed()` if unused).

## Live setup
| What | Where |
|---|---|
| Website | https://www.romeolanepatna.in (apex redirects to www). Vercel **Hobby**, project `romeolane-cafe`, branch `main` |
| Domain | Hostinger, `romeolanepatna.in`, auto-renewal off, expires 25 December 2029 |
| Database, auth, file storage, functions | Supabase project `gkbrxrcspzavnxzfbmpk` (Mumbai), **free plan** |
| Payments | Razorpay, account activated, website uses **test keys** |
| Old site | GitHub Pages is off. Branch `claude/vigilant-hamilton-x5yzdv` is obsolete |

- Plain HTML/CSS/JS, no build step. `.vercelignore` keeps notes, `supabase/` and `.claude/` off the website.
- `vercel.json` sends `X-Robots-Tag: noindex` to hide the site from search engines **until launch**. Remove it at launch and
  add the website to the Google Business listing. The owner does not want real guests on the site before that.
- Vercel Hobby is for non-commercial use, and a private repository may block deploys of commits authored by Claude.
  The client plans to buy Vercel Pro and Supabase Pro (upgrade the existing projects; do not create new ones).
- Design skills and style references are only on branch `claude/tender-feynman-fxfvc3`, under `.claude/`.

## What is built
- **Public site:** home (scroll-driven lane scene drawn on canvas in `app.js`: couple, walk, buildings), story, menu (`menu.html`),
  events, gallery (photos in `photos/` plus uploads), location (Leaflet map), private events enquiry, reserve, and
  terms, privacy, refunds and contact pages. Public login is switched off (`login: false` in `config.js`).
- **Menu:** `menu.html` is the full priced food and drinks menu (static HTML, from the client's two menu PDFs). The home page
  shows five picks in each of five sections (`MENU` in `app.js`); they are examples, never call them bestsellers. Change both together.
- **Admin, the only one:** `reception.html` (`reception.js`, `settings.js`), linked as "Login as admin" in the footer.
  Today, bookings (newest first), enquiries, events, gallery, settings (limits and blackout date ranges).
  Confirming a booking opens WhatsApp with the message written; enquiries have ready email and WhatsApp replies.
  Staff accounts need a row in `public.staff`; Events, Gallery and Settings need a row in `public.owners`.
- **Booking rules** (enforced in the database):
  - A booking, paid or not, is **pending until the receptionist confirms it**. In the booking panel of `reception.html` there
    are three buttons: confirm on WhatsApp, confirm on email, and cancel and notify (a pop-up asks WhatsApp or email). Each
    saves the status and opens the written message for staff to send. Refunds are made by hand in Razorpay.
  - Times every 90 minutes: 12:00, 1:30, 3:00, 4:30, 6:00, 7:30, 9:00, 10:30 PM. Café hours 12:00 PM to 11:30 PM.
  - Limit is **per day, in guests**: capacity 180, weekdays 70% (126), Saturday and Sunday 50% (90). **No per-slot limit.**
  - Online up to 12 guests, up to 90 days ahead.
- **Advance:** ₹500 for one guest, otherwise guests × 500 − 1 (₹999, ₹1,499, …). **Non-refundable**, with refunds only if the
  café cancels or money is taken twice or without a booking. The same formula is in `reserve.js` and in
  `supabase/functions/payments/index.ts`; change both together.
- Every guest is asked to pay on `reserve.html`, with test keys too (the owner's choice while the site has no real visitors;
  no real money is taken and the form says TEST MODE). Live keys (`rzp_live_…`) must be in before launch.
- Supabase secrets are saved as `Razorpay_KEY_ID` and `Razorpay_key_secret` (the function accepts either capitalisation).

## Still to do
**Before taking real money**
1. Done in test mode; repeat in live mode: URL `https://gkbrxrcspzavnxzfbmpk.supabase.co/functions/v1/payments`, events
   `payment.captured` and `order.paid`, secret saved as `RAZORPAY_WEBHOOK_SECRET`. Without it, a payment completed after the
   guest's browser closes is not recorded. Never tested with a real event.
2. Make the database refuse unpaid online bookings once live keys are in (the form asks for payment, but that is in the browser).
3. Live keys and live webhook, with the client's go-ahead, then one real payment as a test.
4. Bookings, enquiries and page views were cleared on 31 December 2026 at the owner's request. Clear any new test rows before launch.

**Not working or not built**
- No booking or enquiry emails are sent (Resend is not set up). The reserve form still says the email is "for your confirmation".
- Business email mailbox on the domain is not set up.
- In the client proposal but not built: digital menu with QR code, gift vouchers, event tickets, newsletter.
- Phone OTP (MSG91) was dropped: no DLT registration.

**To confirm with the client**
- 10:30 PM leaves one hour before closing.

## Backend notes
- Only the `payments` function's source is in this repo. `notify` (emails) and `send-sms` (unused) live only in Supabase.
- The database schema and policies live only in Supabase (see its migration list). Read current definitions there before
  changing them.
- Test with Playwright and a stubbed `supabase-js`; the CDN it loads from is not reachable from the cloud sandbox.

## Security work (started January 2027)
Phases with the owner's approval after each; do not push to `main`, deploy or migrate without it. Phase 1 (booking and
enquiry API behind Edge Functions, server switch `private.app_config.bookings_open`, tester code, Turnstile, limits) is
**live since 1 January 2027** (migration 1a, both functions, website). `bookings_open` is **true** for the owner's testing
behind the private link; set it to false when testing ends. Migration 1b was run on 1 January 2027: only the server can create bookings and enquiries.
The client address comes from `cf-connecting-ip` (checked in the logs: forged headers do not replace it). Before the first migration the owner takes a database backup kept outside the repo.
Phase 2 (payments: one `apply_payment` function, Razorpay checked before any hold is cancelled, webhook processed once,
refunds and alerts shown in admin, 5-minute `pg_cron` check) is **live since 1 January 2027** (migrations 2a, 2b, 2c and the
function). The Razorpay test-mode webhook is set up and was seen working (1 January 2027). Live keys will need their own
live-mode webhook.
Tests: `tests/run.sh` (server) and `node tests/phase1/forms.test.js`.
