# Romeo Lane: Phase 1 setup checklist

The site is plain HTML, CSS and JavaScript. The database, logins, photo storage and email alerts run on Supabase
(project `gkbrxrcspzavnxzfbmpk`, Mumbai). Everything below is a one-time job for the owner.

## 1. Email and password login (switched off)
Sign-in is hidden from the site. To bring it back, set `login: true` in `config.js`. The owner dashboard is
unavailable while it is off; view bookings in Supabase → Table Editor → `bookings`.

When switching it on:
In Supabase (Dashboard → Authentication):
1. **Sign In / Providers → Email**: turn it **on**, and turn **Confirm email** **off**.
2. **URL Configuration → Site URL**: the live address of the website.

Before launch, set up custom SMTP (Authentication → Emails) and turn **Confirm email** back on. Until then, password
reset emails only reach members of the Supabase project team.

Phone OTP login is paused. Its code is in git history, and the `send-sms` function (MSG91) is still deployed.

## 2. Create the owner login
1. Open the website, go to **Sign in → Create account**, and register with the owner's email. Do this straight away,
   while email confirmation is off.
2. Make that account the owner. In Supabase → SQL Editor run:
   ```sql
   insert into public.owners (user_id) select id from auth.users where email = 'owner@example.com';
   ```
3. Sign in again. The nav shows **Dashboard**, which opens `admin.html`.

## 3. Email alerts for bookings and enquiries (Resend)
1. Create a free account at resend.com and make an API key.
2. Supabase → Edge Functions → Secrets → add `RESEND_API_KEY` with that key. Never put it in the website code.
3. Until a domain is verified in Resend, only the owner alerts work, and they can only go to the email address used to sign up
   to Resend. Use that address under Dashboard → Settings → Alert email.
4. **Guest emails** ("we have your booking request" and "your table is confirmed") start working once the domain
   (`romeolanecafe.in`) is verified in Resend and a secret `MAIL_FROM` is added, for example
   `Romeo Lane <bookings@romeolanecafe.in>`. Until then guests see their confirmation on the website only.

## 4. Search (SEO)
- Page titles, descriptions, canonical links, local business structured data, `sitemap.xml` and `robots.txt` are in place.
- When the final web address is decided, run: `node scripts/set-site-url.mjs https://your-address/`
- **Google Business Profile**: claim or create the listing at business.google.com using the address and phone on the Location page.
- **Search Console**: add the site at search.google.com/search-console, verify it, then submit `sitemap.xml`.

## 5. Hosting
The site is static, so it works on GitHub Pages or Vercel with no build step. On Vercel, import the repo and deploy.

## 6. Booking limits (Dashboard → Limits & dates)
- Choose whether limits count **tables** (one booking = one table) or **guests**.
- Set a default limit per day and, optionally, per time slot. Any day, and any slot on any day, can be overridden.
- **Blackout dates** close booking completely for a day (holidays, private buyouts).
- All limits are enforced in the database, so the café cannot be overbooked even if two guests book at the same moment.

## 7. Google Business Profile checklist
1. Create or claim the listing at business.google.com. Category: Restaurant (add Cafe and Bar as secondary).
2. Name: Romeo Lane. Address: 1st & 2nd Floor, B-9, SK Puri, Boring Road, Sri Krishna Puri, Patna, Bihar 800001.
3. Hours: every day, 12:00 PM to 11:30 PM. Phone: +91 91999 66935. Website: the live address.
4. Booking link: the Reserve page. Add the Instagram and Facebook links.
5. Upload the same photos used in the gallery and post upcoming events.
6. Describe the venue with the words guests search for, such as "restaurant on Boring Road, Patna".

## Admin page (the only one)
`reception.html` is the admin dashboard: today, all bookings and event enquiries. `admin.html` forwards to it. It is not linked from the public site and works while
public login is off. To give someone access: Supabase → Authentication → Users → **Add user** (email, password,
auto confirm), then in SQL Editor:
```sql
insert into public.staff (user_id, note) select id, 'reception' from auth.users where email = 'desk@example.com';
```
Remove access by deleting that row. Keep "Allow new users to sign up" off.
The **Settings** section (booking limits, blackout dates, events, gallery photos) shows only for owner accounts:
`insert into public.owners (user_id) select id from auth.users where email = 'owner@example.com';`
