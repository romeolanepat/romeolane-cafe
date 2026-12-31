/* The site is closed to the public. Someone who opens the private test link (?preview=<secret>) gets a cookie and sees the
   whole site; everyone else goes to closed.html. Only the secret's SHA-256 is kept here, because this repository is public.
   ?preview=off removes the cookie. Delete this file to open the site to everyone. */
const KEY_HASH = '79dec11b76964ad01b320dc6834e28013cee3aae39fdaa0679c4c090ad60b9af';
const COOKIE = 'rl_preview';
/* always open: the closed page and what it needs, and the admin page (it has its own sign-in) */
const OPEN = /^\/(closed\.html|reception|settings\.js|config\.js|admin|favicon|logo|photos\/)/;

const sha256 = async text => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))]
  .map(b => b.toString(16).padStart(2, '0')).join('');
const carryOn = () => new Response(null, { headers: { 'x-middleware-next': '1' } });
const go = (url, cookie) => new Response(null, { status: 307, headers: Object.assign(
  { location: url, 'cache-control': 'private, no-store' }, cookie ? { 'set-cookie': cookie } : {}) });
const cookieFor = (value, days) => `${COOKIE}=${value}; Path=/; Max-Age=${days * 86400}; HttpOnly; Secure; SameSite=Lax`;

export default async function middleware(request) {
  const url = new URL(request.url);
  const asked = url.searchParams.get('preview');
  if (asked !== null) {
    url.searchParams.delete('preview');
    if (asked === 'off') return go(url.toString(), cookieFor('', 0));
    if (await sha256(asked) === KEY_HASH) return go(url.toString(), cookieFor(asked, 30));
  }
  if (OPEN.test(url.pathname)) return carryOn();
  const saved = (request.headers.get('cookie') || '').split(/;\s*/).find(c => c.startsWith(COOKIE + '='));
  if (saved && await sha256(saved.slice(COOKIE.length + 1)) === KEY_HASH) return carryOn();
  return go(new URL('/closed.html', url).toString());
}
