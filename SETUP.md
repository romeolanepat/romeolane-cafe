# Romeo Lane: Phase 1 setup checklist

The site is plain HTML, CSS and JavaScript. The database, logins, photo storage and email alerts run on Supabase
(project `gkbrxrcspzavnxzfbmpk`, Mumbai). Everything below is a one-time job for the owner.

## 1. Phone login (one-time code, no passwords)
Everyone signs in the same way: mobile number, then a 6-digit code by SMS. Email is an optional contact detail and is never used to sign in.

In Supabase (Dashboard → Authentication):
1. **Sign In / Providers → Phone**: turn it **on**. Set **SMS OTP Expiry** to `120` seconds and **SMS OTP Length** to `6`, to match the countdown on the sign-in page.
2. **Sign In / Providers → Email**: turn it **off**, so nobody can bypass the phone login. (The database also refuses any account without a phone number.)
3. **URL Configuration → Site URL**: the live address of the website.
4. **Rate Limits**: SMS messages per hour (default 30) can be raised once real guests arrive.

### Sending the SMS
Supabase generates and checks the code. An SMS provider has to deliver it. Pick one:
- **MSG91 (recommended for India).** Needs an MSG91 account, a DLT-registered sender ID and an approved OTP template containing `##OTP##`
  (DLT is required by TRAI for all SMS in India and can take a few days). Then:
  1. Supabase → Edge Functions → Secrets: add `MSG91_AUTHKEY` and `MSG91_TEMPLATE_ID`.
  2. Authentication → **Hooks → Send SMS** → choose the `send-sms` function. Supabase shows a secret that starts with `v1,whsec_`.
     Add it as the secret `SEND_SMS_HOOK_SECRET`.
- **Twilio, MessageBird or Vonage** work through Supabase's own Phone settings (Authentication → Sign In / Providers → Phone) with no hook.
  India still requires DLT-approved templates for these.
- **To try it before SMS is ready**: Phone settings → **Test Phone Numbers**. Add a number with a fixed code (for example `919876543210=123456`); it signs in with that code and sends no SMS.

## 2. Create the owner login
1. Open the website, go to **Sign in → Create account**, and register with the owner's mobile number.
2. Make that account the owner. In Supabase → SQL Editor run (use the number in international format without the plus):
   ```sql
   insert into public.owners (user_id) select id from auth.users where phone = '919876543210';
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
