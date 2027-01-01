/* The security check (Cloudflare Turnstile) and the tester code for the booking and enquiry forms.
   The server does the real checking; this only collects the two values. */
(() => {
  'use strict';
  const key = (window.RL_CONFIG || {}).turnstileSiteKey;
  const load = () => window.turnstile ? Promise.resolve(true) : new Promise(done => {
    const tag = document.createElement('script');
    tag.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    tag.onload = () => done(true);
    tag.onerror = () => { tag.remove(); done(false); };
    document.head.appendChild(tag);
  });
  window.RLguard = (box, action) => {
    let id = null, token = '', started = false, code = null;
    async function render() {
      if (started || !key) return;
      started = true;
      if (!(await load())) { started = false; return; }
      const slot = box.appendChild(document.createElement('div'));
      id = window.turnstile.render(slot, { sitekey: key, action, callback: t => { token = t; },
        'expired-callback': () => { token = ''; }, 'error-callback': () => { token = ''; } });
    }
    /* drawn when the box first comes into view: on phones it is on the last slide */
    new IntersectionObserver((seen, watch) => { if (seen.some(s => s.isIntersecting)) { watch.disconnect(); render(); } }).observe(box);
    return {
      available: Boolean(key),
      token: () => token,
      /* a token works once, so take a new one after every send */
      reset() { token = ''; if (id !== null) window.turnstile.reset(id); },
      /* shown only while bookings are closed to the public */
      askTestCode() {
        if (code) return;
        const field = document.createElement('div');
        field.className = 'field';
        field.innerHTML = '<label for="testCode">Tester code</label><input type="password" id="testCode" autocomplete="off">';
        box.prepend(field);
        code = field.querySelector('input');
      },
      testCode: () => code ? code.value.trim() : null
    };
  };
})();
