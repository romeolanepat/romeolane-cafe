# Romeo Lane: Phase 1 setup checklist

The site is plain HTML, CSS and JavaScript. The database, logins, photo storage and email alerts run on Supabase
(project `gkbrxrcspzavnxzfbmpk`, Mumbai). Everything below is a one-time job for the owner.

## 1. Supabase Auth settings (Dashboard → Authentication)
- **URL Configuration → Site URL**: the live address of the website (for example `https://romeolanepat.github.io/romeolane-cafe/`).
- **URL Configuration → Redirect URLs**: add the same address with `/login.html` on the end, plus the Vercel address if used.
- **Sign In / Providers → Email**: leave Email on. For launch, turn **Confirm email** off, because Supabase's built-in
  mailer only sends a few emails an hour. Turn it back on once custom SMTP is set up (step 3).

## 2. Create the owner login
1. Open the website, go to **Sign in → Create account**, and register with the owner's email and a strong password.
2. Make that account the owner. In Supabase → SQL Editor run (change the email):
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
5. The same Resend account can be used as custom SMTP (Supabase → Authentication → SMTP) so sign-up and
   password-reset emails reach everyone.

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
