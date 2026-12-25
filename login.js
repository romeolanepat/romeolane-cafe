/* Sign in and create account with a phone number and a one-time code. No passwords. */
(() => {
  'use strict';
  const { $, $$ } = window.RL;
  const A = window.RLauth;
  const notice = $('#notice'), fPhone = $('#formPhone'), fCode = $('#formCode');
  const q = new URLSearchParams(location.search);
  const next = /^[a-z-]+\.html$/.test(q.get('next') || '') ? q.get('next') : '';
  const CODE_LIFE = 120;   // seconds. Must match Supabase → Authentication → Phone → SMS OTP Expiry
  const RESEND_WAIT = 60;  // seconds. Supabase refuses a second SMS to the same number sooner than this
  let mode = 'in', e164 = '', pretty = '', timer = null, busy = false, sentAt = 0;

  const say = (msg, bad) => { notice.hidden = !msg; notice.textContent = msg || ''; notice.className = 'notice' + (bad ? ' bad' : ''); };
  const friendly = m => /signups? not allowed|not allowed for otp|user not found/i.test(m) ? 'NO_ACCOUNT'
    : /rate limit|too many|security purposes|after \d+ seconds/i.test(m) ? 'Too many tries. Please wait a minute and try again.'
    : /expired|invalid/i.test(m) ? 'That code is not right, or it has expired. Check it and try again, or send a new code.'
    : /sms|send|provider|twilio|msg91|hook/i.test(m) ? 'We could not send the code just now. Please try again in a moment.'
    : /phone/i.test(m) ? 'Please check the phone number.' : 'Something went wrong. Please try again.';

  function setMode(m) {
    mode = m;
    $('#tabIn').setAttribute('aria-selected', String(m === 'in')); $('#tabUp').setAttribute('aria-selected', String(m === 'up'));
    $$('[data-up]').forEach(el => { el.hidden = m !== 'up'; });
    $('#sendBtn').textContent = m === 'up' ? 'Create account' : 'Send code';
    $('#why').textContent = m === 'up' ? 'We will text a 6-digit code to confirm your number. Name and email are optional.' : 'We will text a 6-digit code to this number.';
    say(''); $('#errPhone').textContent = '';
  }
  $('#tabIn').addEventListener('click', () => { showPhone(); setMode('in'); });
  $('#tabUp').addEventListener('click', () => { showPhone(); setMode('up'); });
  if (q.get('mode') === 'signup') setMode('up');

  function showPhone() { fCode.hidden = true; fPhone.hidden = false; $('.tabs2').hidden = false; clearInterval(timer); }
  function showCode() {
    fPhone.hidden = true; fCode.hidden = false; $('.tabs2').hidden = true; say('');
    $('#codeTo').textContent = `We sent a 6-digit code to ${pretty}.`; $('#errCode').textContent = ''; startClock(); $('#otp').focus();
  }
  const expired = () => Date.now() - sentAt >= CODE_LIFE * 1000;
  /* one clock for both countdowns, read from the send time so a background tab stays accurate */
  function startClock() {
    sentAt = Date.now(); clearInterval(timer);
    $('#otp').value = ''; $('#otp').disabled = false; $('#verifyBtn').disabled = false;
    tick(); timer = setInterval(tick, 500);
  }
  function tick() {
    const age = Math.floor((Date.now() - sentAt) / 1000), left = Math.max(CODE_LIFE - age, 0), wait = Math.max(RESEND_WAIT - age, 0);
    const b = $('#resend'); b.disabled = busy || wait > 0; b.textContent = wait > 0 ? `Resend code in ${wait}s` : 'Resend code';
    const text = left > 0 ? `Code expires in ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` : 'This code has expired. Tap “Resend code” to get a new one.';
    if ($('#expiry').textContent !== text) $('#expiry').textContent = text;
    if (left <= 0) { $('#otp').disabled = true; $('#verifyBtn').disabled = true; clearInterval(timer); }
  }

  /* 10-digit Indian mobile number into +91 form */
  function readPhone() {
    let d = $('#phone').value.replace(/\D/g, '');
    if (d.startsWith('91') && d.length > 10) d = d.slice(2);       // pasted with 91 in front
    d = d.replace(/^0+/, '');
    if (!/^[6-9]\d{9}$/.test(d)) return { err: 'Enter your 10-digit Indian mobile number.' };
    return { e164: '+91' + d, pretty: `+91 ${d.slice(0, 5)} ${d.slice(5)}` };
  }

  if (!A.sb) { say('Sign-in is unavailable right now. Please try again later.', true); fPhone.querySelector('button').disabled = true; return; }

  async function go() {
    const dest = next || ((await A.isOwner()) ? 'admin.html' : 'account.html');
    location.replace(dest);
  }
  A.sb.auth.getSession().then(({ data }) => { if (data.session) go(); });

  async function sendCode(resend) {
    const p = readPhone(); if (p.err) { $('#errPhone').textContent = p.err; return false; }
    if (busy) return false; busy = true;
    e164 = p.e164; pretty = p.pretty;
    const email = $('#upEmail').value.trim().toLowerCase();
    if (mode === 'up' && email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { busy = false; $('#errPhone').textContent = 'That email does not look right. You can leave it blank.'; return false; }
    const opts = { shouldCreateUser: mode === 'up', channel: 'sms' };
    if (mode === 'up') opts.data = { full_name: $('#upName').value.trim(), contact_email: email };
    const { error } = await A.sb.auth.signInWithOtp({ phone: e164, options: opts });
    busy = false;
    if (error) {
      const f = friendly(error.message);
      if (f === 'NO_ACCOUNT') { setMode('up'); say('There is no account with this number yet. Add your details and create one.', false); return false; }
      if (resend) { $('#errCode').textContent = f; } else { $('#errPhone').textContent = f; }
      return false;
    }
    return true;
  }

  fPhone.addEventListener('submit', async e => {
    e.preventDefault(); $('#errPhone').textContent = '';
    const btn = $('#sendBtn'), label = btn.textContent; btn.disabled = true; btn.textContent = 'Sending…';
    const ok = await sendCode(false);
    btn.disabled = false; btn.textContent = label;
    if (ok) showCode();
  });

  $('#resend').addEventListener('click', async () => { $('#errCode').textContent = ''; $('#resend').disabled = true; if (await sendCode(true)) { startClock(); say('A new code is on its way.'); $('#otp').focus(); } else $('#resend').disabled = false; });
  $('#change').addEventListener('click', () => { showPhone(); $('#phone').focus(); });

  async function verify() {
    const token = $('#otp').value.replace(/\D/g, '');
    if (expired()) { tick(); return; }
    if (token.length !== 6) { $('#errCode').textContent = 'Enter the 6-digit code.'; return; }
    if (busy) return; busy = true; $('#errCode').textContent = '';
    const btn = $('#verifyBtn'); btn.disabled = true; btn.textContent = 'Checking…';
    const { data, error } = await A.sb.auth.verifyOtp({ phone: e164, token, type: 'sms' });
    busy = false; btn.disabled = false; btn.textContent = 'Verify and continue';
    if (error || !data.session) { $('#errCode').textContent = friendly((error && error.message) || 'invalid'); $('#otp').select(); return; }
    // fill in name or email typed at sign-up if the profile does not have them yet (also covers an existing number)
    if (mode === 'up') {
      try {
        const name = $('#upName').value.trim(), email = $('#upEmail').value.trim().toLowerCase();
        if (name || email) {
          const { data: prof } = await A.sb.from('profiles').select('full_name,email').eq('id', data.session.user.id).maybeSingle();
          const patch = {}; if (name && !(prof && prof.full_name)) patch.full_name = name; if (email && !(prof && prof.email)) patch.email = email;
          if (Object.keys(patch).length) await A.sb.from('profiles').update(patch).eq('id', data.session.user.id);
        }
      } catch (_) { /* the account exists either way */ }
    }
    go();
  }
  fCode.addEventListener('submit', e => { e.preventDefault(); verify(); });
  $('#otp').addEventListener('input', e => { e.target.value = e.target.value.replace(/\D/g, '').slice(0, 6); if (e.target.value.length === 6) verify(); });
})();
