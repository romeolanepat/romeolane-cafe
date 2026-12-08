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
3. Until a domain is verified in Resend, alerts can only go to the email address used to sign up to Resend.
   Use that address under Dashboard → Settings → Alert email. After verifying a domain, also add a secret
   `MAIL_FROM` such as `Romeo Lane <bookings@your-domain.com>`.
4. The same Resend account can be used as custom SMTP (Supabase → Authentication → SMTP) so sign-up and
   password-reset emails reach everyone.

## 4. Search (SEO)
- Page titles, descriptions, canonical links, local business structured data, `sitemap.xml` and `robots.txt` are in place.
- When the final web address is decided, run: `node scripts/set-site-url.mjs https://your-address/`
- **Google Business Profile**: claim or create the listing at business.google.com using the address and phone on the Location page.
- **Search Console**: add the site at search.google.com/search-console, verify it, then submit `sitemap.xml`.

## 5. Hosting
The site is static, so it works on GitHub Pages or Vercel with no build step. On Vercel, import the repo and deploy.
