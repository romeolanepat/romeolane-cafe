# Romeo Lane: owner's setup notes

Project status and remaining work are in `CLAUDE.md`. This page covers one-time and admin tasks.
Website: https://www.romeolanepatna.in. Database: Supabase project `gkbrxrcspzavnxzfbmpk` (Mumbai).

## Admin page
`reception.html` is the only admin page (`admin.html` forwards to it). To give someone access: Supabase → Authentication →
Users → **Add user** (email, password, auto confirm), then in SQL Editor:
```sql
insert into public.staff (user_id, note) select id, 'reception' from auth.users where email = 'desk@example.com';
```
For Events, Gallery and Settings, also make them an owner:
```sql
insert into public.owners (user_id) select id from auth.users where email = 'owner@example.com';
```
Remove access by deleting those rows. Keep "Allow new users to sign up" off.

## Booking limits (Admin → Settings)
Full capacity in guests, the share accepted on weekdays and weekends, a different limit for one date or a range, and
blackout dates. Limits are enforced in the database.

## Razorpay
Keys go in Supabase → Edge Functions → Secrets, never in the website code or a chat. Switching to live keys makes every
guest pay the advance, so finish the list in `CLAUDE.md` first.

## Emails (not set up)
Create a Resend account, add `RESEND_API_KEY` in Supabase secrets, verify `romeolanepatna.in` in Resend, then add
`MAIL_FROM`, for example `Romeo Lane <bookings@romeolanepatna.in>`.

## Google (at launch)
- Remove `vercel.json`'s `noindex` header.
- Business listing: add the website and the Reserve page as the booking link.
- Search Console: add the site and submit `sitemap.xml`.

## Public login (switched off)
Set `login: true` in `config.js` to bring back guest accounts, and turn the Email provider on in Supabase.
