/* Phones: the booking form is one question per slide, then the booking card and payment. Computers keep the full form. */
(() => {
  'use strict';
  const { $, $$, RM } = window.RL;
  const form = $('#form'), grid = $('.rv-grid'), phone = matchMedia('(max-width: 900px)');
  const field = sel => $(sel).closest('.field');
  const filled = id => () => $('#' + id).value.trim() !== '';
  const need = (ok, id, msg) => () => { const good = ok(); if (!good) $('#' + id).textContent = msg; return good; };

  const steps = [
    { q: 'When are you coming?', el: field('#date'),
      ok: () => { const d = $('#date'); if (!d.value || d.value < d.min || d.value > d.max) { $('#errDate').textContent = 'Choose a date within the next 90 days.'; return false; }
        return !/fully booked|not taking bookings/.test($('#errDate').textContent); } },
    { q: 'What time?', el: field('#slots'), ok: need(() => !!$('#slots .chip[aria-checked=true]'), 'errTime', 'Choose a time.') },
    { q: 'How many guests?', el: field('#gOut') },
    { q: 'Is it a special occasion?', el: field('#occ'), optional: () => !$('#occ [aria-checked=true]') },
    { q: 'Where would you like to sit?', el: field('#floorPick') },
    { q: 'What is your name?', el: field('#name'), ok: need(filled('name'), 'errName', 'Add your name.') },
    { q: 'Your phone number?', el: field('#phone'), ok: need(() => $('#phone').value.replace(/\D/g, '').length >= 10, 'errPhone', 'Add a phone number we can reach, at least 10 digits.') },
    { q: 'Your email?', el: field('#email'), ok: need(() => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test($('#email').value.trim()), 'errEmail', 'Add a valid email.') },
    { q: 'Anything we should know?', el: field('#notes'), optional: () => !filled('notes')() },
    { q: 'Check your booking.' }                                   // the card and payment
  ];
  const total = steps.length - 1, last = total;

  const top = document.createElement('div');
  top.className = 'wz-top';
  top.innerHTML = '<p class="wz-count" id="wzCount"></p><div class="wz-bar" id="wzBar" role="progressbar" aria-label="Booking progress" aria-valuemin="0"><i></i></div><h2 class="wz-q" id="wzQ" tabindex="-1"></h2>';
  grid.prepend(top);
  const nav = document.createElement('div');
  nav.className = 'wz-nav';
  nav.innerHTML = '<button type="button" class="btn btn-line" id="wzBack">Back</button><button type="button" class="btn btn-solid" id="wzNext">Next</button>';
  form.appendChild(nav);

  let at = 0, timer = 0;
  function label() { const s = steps[at]; $('#wzNext').textContent = s.optional && s.optional() ? 'Skip' : 'Next'; }
  function go(n, move = true) {
    clearTimeout(timer);
    at = Math.max(0, Math.min(last, n));
    if (!phone.matches) return;
    steps.forEach((s, i) => { if (s.el) s.el.classList.toggle('now', i === at); });
    $$('.step', form).forEach(f => f.classList.toggle('has-now', !!$('.field.now', f)));
    grid.classList.toggle('review', at === last);
    const left = total - at;
    $('#wzCount').textContent = at === last ? 'All questions answered' : `Question ${at + 1} of ${total} · ${left === 1 ? 'last one' : left - 1 + ' more after this'}`;
    $('#wzBar').setAttribute('aria-valuemax', total); $('#wzBar').setAttribute('aria-valuenow', at);
    $('#wzBar i').style.width = `${(at / total) * 100}%`;
    $('#wzQ').textContent = steps[at].q;
    $('#wzBack').hidden = at === 0; $('#wzNext').hidden = at === last;
    label();
    if (move) {
      const y = grid.getBoundingClientRect().top + scrollY - $('#nav').offsetHeight - 8;
      if (scrollY > y) scrollTo({ top: y, behavior: RM ? 'auto' : 'instant' });
      $('#wzQ').focus({ preventScroll: true });
    }
  }
  const next = () => { const s = steps[at]; if (!s.ok || s.ok()) go(at + 1); };
  /* a tap that answers the question moves on by itself, after the choice has been seen */
  const answered = () => { if (!phone.matches) return; clearTimeout(timer); timer = setTimeout(next, 300); };

  $('#wzNext').addEventListener('click', next);
  $('#wzBack').addEventListener('click', () => go(at - 1));
  $('#days').addEventListener('click', e => { if (e.target.closest('.day-chip')) answered(); });
  $('#date').addEventListener('change', answered);
  $('#slots').addEventListener('click', e => { if (e.target.closest('.chip')) answered(); });
  $('#occ').addEventListener('click', e => { const c = e.target.closest('.chip'); if (!c) return; label(); if (c.getAttribute('aria-checked') === 'true') answered(); });
  $('#floorPick').addEventListener('click', e => { if (e.target.closest('.floor-opt')) answered(); });
  $('#notes').addEventListener('input', label);
  form.addEventListener('keydown', e => {                          // the keyboard's Go key means Next
    if (phone.matches && e.key === 'Enter' && e.target.matches('input:not([type=checkbox])')) { e.preventDefault(); next(); }
  });
  /* if paying finds a problem with an earlier answer, go back to that question */
  form.addEventListener('submit', () => {
    const bad = steps.findIndex(s => s.el && $('.err', s.el) && $('.err', s.el).textContent);
    if (bad >= 0) go(bad);
  });
  $('#againBtn').addEventListener('click', () => go(0));

  const mode = () => { form.classList.toggle('wizard', phone.matches); grid.classList.toggle('wizard', phone.matches); if (phone.matches) go(at, false); else grid.classList.remove('review'); };
  phone.addEventListener('change', mode);
  mode();
})();
