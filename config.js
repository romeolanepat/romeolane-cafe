/* Public settings. The publishable key is safe in the browser: every table is protected by row-level security. */
window.RL_CONFIG = {
  url: 'https://gkbrxrcspzavnxzfbmpk.supabase.co',
  key: 'sb_publishable_BZ7aOZglgqn1B0ga1UyMyA_K1UajbmF',
  whatsapp: '919199966935',
  login: false,     // sign-in is switched off. Set to true to bring it back
  turnstileSiteKey: ''   // Cloudflare Turnstile site key (public). Forms refuse to send until it is set.
};
if (window.RL_CONFIG.login) document.documentElement.classList.add('login-on');
