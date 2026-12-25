/* Sign in, create account, reset password (Supabase Auth). */
(() => {
  'use strict';
  const { $ } = window.RL;
  const A = window.RLauth;
  const notice = $('#notice');
  const forms = { in: $('#formIn'), up: $('#formUp'), nw: $('#formNew') };
  const tabs = { in: $('#tabIn'), up: $('#tabUp') };
  const q = new URLSearchParams(location.search);
  const next = /^[a-z-]+\.html$/.test(q.get('next') || '') ? q.get('next') : '';
  const here = location.href.split('#')[0].split('?')[0];

  function show(which) {
    Object.entries(forms).forEach(([k, f]) => { f.hidden = k !== which; });
    Object.entries(tabs).forEach(([k, t]) => t.setAttribute('aria-selected', String(k === which)));
    $('.tabs2').hidden = which === 'nw';
    say('');
  }
  function say(msg, bad) { notice.hidden = !msg; notice.textContent = msg || ''; notice.className = 'notice' + (bad ? ' bad' : ''); }
  const friendly = m => /invalid login/i.test(m) ? 'That email and password do not match.'
    : /not confirmed/i.test(m) ? 'Please confirm your email first. Check your inbox for the link.'
    : /already registered|already been registered/i.test(m) ? 'An account with this email already exists. Try signing in.'
    : /rate limit|too many/i.test(m) ? 'Too many attempts. Please wait a few minutes and try again.'
    : /password/i.test(m) ? m : 'Something went wrong. Please try again.';
  tabs.in.addEventListener('click', () => show('in'));
  tabs.up.addEventListener('click', () => show('up'));

  if (!A.sb) { say('Sign-in is unavailable right now. Please try again later.', true); return; }

  async function go() {
    const dest = next || ((await A.isOwner()) ? 'admin.html' : 'account.html');
    location.replace(dest);
  }
  A.sb.auth.getSession().then(({ data }) => { if (data.session && !location.hash.includes('type=recovery')) go(); });
  A.sb.auth.onAuthStateChange(ev => { if (ev === 'PASSWORD_RECOVERY') show('nw'); });
  if (location.hash.includes('type=recovery')) show('nw');

  forms.in.addEventListener('submit', async e => {
    e.preventDefault(); $('#errIn').textContent = '';
    const email = $('#inEmail').value.trim(), password = $('#inPass').value;
    if (!email || !password) { $('#errIn').textContent = 'Enter your email and password.'; return; }
    const { error } = await A.sb.auth.signInWithPassword({ email, password });
    if (error) { $('#errIn').textContent = friendly(error.message); return; }
    go();
  });

  forms.up.addEventListener('submit', async e => {
    e.preventDefault(); $('#errUp').textContent = '';
    const full_name = $('#upName').value.trim(), phone = $('#upPhone').value.trim(), email = $('#upEmail').value.trim(), password = $('#upPass').value;
    if (!full_name) { $('#errUp').textContent = 'Add your name.'; return; }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { $('#errUp').textContent = 'Add a valid email.'; return; }
    if (password.length < 8) { $('#errUp').textContent = 'Use at least 8 characters for your password.'; return; }
    const { data, error } = await A.sb.auth.signUp({ email, password, options: { data: { full_name, phone }, emailRedirectTo: here } });
    if (error) { $('#errUp').textContent = friendly(error.message); return; }
    if (data.session) { go(); return; }
    show('in'); say('Account created. Check your email for a confirmation link, then sign in.');
  });

  $('#forgot').addEventListener('click', async () => {
    const email = $('#inEmail').value.trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { $('#errIn').textContent = 'Type your email above, then press Forgot your password again.'; return; }
    const { error } = await A.sb.auth.resetPasswordForEmail(email, { redirectTo: here });
    $('#errIn').textContent = '';
    say(error ? friendly(error.message) : 'If that email has an account, a reset link is on its way.', !!error);
  });

  forms.nw.addEventListener('submit', async e => {
    e.preventDefault(); $('#errNew').textContent = '';
    const password = $('#newPass').value;
    if (password.length < 8) { $('#errNew').textContent = 'Use at least 8 characters.'; return; }
    const { error } = await A.sb.auth.updateUser({ password });
    if (error) { $('#errNew').textContent = friendly(error.message); return; }
    history.replaceState(null, '', here); go();
  });
})();
