// Keeps the whole website private while it is being tested: the browser asks for a password.
// The password is the SITE_PASSWORD environment variable in Vercel. To open the site to everyone, delete this file.
export const config = { matcher: '/:path*' };

export default function middleware(request) {
  const password = process.env.SITE_PASSWORD;
  const auth = request.headers.get('authorization') || '';
  if (password && auth.startsWith('Basic ')) {
    try {
      const given = atob(auth.slice(6));
      if (given.slice(given.indexOf(':') + 1) === password) return;   // carry on to the page
    } catch (_) { /* not valid base64 */ }
  }
  return new Response('This website is private while it is being tested.', {
    status: 401,
    headers: { 'WWW-Authenticate': 'Basic realm="Romeo Lane (private)", charset="UTF-8"', 'Cache-Control': 'no-store' },
  });
}
