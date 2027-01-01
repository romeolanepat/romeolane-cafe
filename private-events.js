/* Private event enquiry form. */
(() => {
  'use strict';
  const { $, $$ } = window.RL;
  const A = window.RLauth;
  let type = '';
  const box = $('#types');
  ['Birthday', 'Party', 'Corporate', 'Anniversary', 'Other'].forEach(t => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'chip'; b.role = 'radio'; b.setAttribute('aria-checked', 'false'); b.textContent = t;
    b.addEventListener('click', () => { type = t; $$('.chip', box).forEach(c => c.setAttribute('aria-checked', String(c === b))); $('#errType').textContent = ''; });
    box.appendChild(b);
  });
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
  $('#edate').min = today;
  (async () => {   // prefill for signed-in guests
    if (!A.sb) return; const u = await A.getUser(); if (!u) return;
    const { data } = await A.sb.from('profiles').select('full_name, phone').eq('id', u.id).maybeSingle();
    if (data) { $('#peName').value = data.full_name || ''; $('#pePhone').value = data.phone || ''; }
    $('#peEmail').value = u.email || '';
  })();
  const guard = window.RLguard($('#guard'), 'enquiry');
  const call = async body => {
    const { data, error } = await A.sb.functions.invoke('enquiry', { body });
    if (!error) return { data };
    let message = 'Could not send your enquiry. Please try again or call us.';
    try { const info = await error.context.json(); if (info.error) message = info.error; } catch (_) { /* keep the general message */ }
    return { error: message };
  };
  (async () => {
    if (!A.sb) return;
    const { data } = await call({ action: 'mode' });
    if (data && !data.open) guard.askTestCode();
  })();
  $('#peForm').addEventListener('submit', async e => {
    e.preventDefault();
    ['errType', 'errGuests', 'errName', 'errPhone', 'errEmail', 'errForm'].forEach(id => $('#' + id).textContent = '');
    let bad = null; const fail = (id, m, el) => { $('#' + id).textContent = m; bad = bad || el; };
    if (!type) fail('errType', 'Choose the kind of event.', $('.chip', box));
    const g = parseInt($('#guests').value, 10); if (!(g >= 1 && g <= 500)) fail('errGuests', 'Add the number of guests.', $('#guests'));
    if (!$('#peName').value.trim()) fail('errName', 'Add your name.', $('#peName'));
    if ($('#pePhone').value.replace(/\D/g, '').length < 10) fail('errPhone', 'Add a phone number we can reach.', $('#pePhone'));
    const em = $('#peEmail').value.trim(); if (em && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)) fail('errEmail', 'That email does not look right.', $('#peEmail'));
    if (bad) { bad.focus(); return; }
    if (!A.sb) { $('#errForm').textContent = 'The form is unavailable right now. Please call us.'; return; }
    if (!guard.token()) { $('#errForm').textContent = 'Please wait for the security check to finish, then send again.'; return; }
    const btn = e.target.querySelector('button[type=submit]'); btn.disabled = true;
    const { error } = await call({ action: 'send', turnstile: guard.token(), test_code: guard.testCode(),
      enquiry: { name: $('#peName').value, phone: $('#pePhone').value, email: em || null, type, guests: g, date: $('#edate').value || null, message: $('#msg').value || null, budget: $('#budget').value || null } });
    btn.disabled = false; guard.reset();
    if (error) { $('#errForm').textContent = error; return; }
    $('.rv-head').hidden = true; $('.pe-grid').hidden = true; $('#peSent').hidden = false; scrollTo({ top: 0 });
  });
})();
