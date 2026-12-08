/* Reserve page: live slip, slot picker, availability, validation, and saving the booking to the database. */
(() => {
  'use strict';
  const { $, $$ } = window.RL;
  const A = window.RLauth, C = window.RL_CONFIG;
  const state = { date: '', time: '', guests: 2, occasion: '', floor: 'No preference' };
  const full = new Set();                 // dates that are fully booked
  const istToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const addDays = (iso, n) => new Date(Date.parse(iso + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
  const dateEl = $('#date');
  dateEl.min = istToday(); dateEl.max = addDays(istToday(), 90);

  const fmt = (h, m) => `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;
  const to24 = v => { const [t, ap] = v.split(' '); let [h, m] = t.split(':').map(Number); if (ap === 'PM' && h < 12) h += 12; if (ap === 'AM' && h === 12) h = 0; return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`; };
  const groups = [['Lunch', 12, 15.5], ['Evening', 16, 19.5], ['Night', 20, 22.5]];
  const slots = $('#slots');
  groups.forEach(([label, from, to]) => {
    const g = document.createElement('div'); g.className = 'slot-group';
    g.innerHTML = `<span class="slot-label">${label}</span>`;
    for (let t = from; t <= to; t += .5) {
      const h = Math.floor(t), m = (t - h) * 60, v = fmt(h, m);
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'chip'; b.role = 'radio'; b.setAttribute('aria-checked', 'false'); b.dataset.v = v;
      b.innerHTML = v + (t >= 22 ? ' <small>DJ</small>' : '');
      b.addEventListener('click', () => { state.time = v; $$('.chip', slots).forEach(c => c.setAttribute('aria-checked', String(c === b))); err('errTime', ''); paint(); });
      g.appendChild(b);
    }
    slots.appendChild(g);
  });
  slots.addEventListener('keydown', e => {
    if (!['ArrowRight', 'ArrowLeft'].includes(e.key)) return;
    const all = $$('.chip', slots), i = all.indexOf(document.activeElement); if (i < 0) return;
    const n = all[(i + (e.key === 'ArrowRight' ? 1 : -1) + all.length) % all.length]; n.focus(); n.click(); e.preventDefault();
  });
  /* hide slots that have already passed when booking for today */
  function syncSlots() {
    const today = dateEl.value === istToday();
    const now = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
    const nowM = now.getHours() * 60 + now.getMinutes();
    $$('.chip', slots).forEach(c => { const [h, m] = to24(c.dataset.v).split(':').map(Number); c.disabled = today && h * 60 + m <= nowM; if (c.disabled && state.time === c.dataset.v) { state.time = ''; c.setAttribute('aria-checked', 'false'); } });
  }

  const occ = $('#occ');
  ['Date night', 'Birthday', 'Anniversary', 'Family', 'Friends', 'Business', 'Other'].forEach(o => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'chip'; b.role = 'radio'; b.setAttribute('aria-checked', 'false'); b.textContent = o;
    b.addEventListener('click', () => { const on = b.getAttribute('aria-checked') === 'true'; state.occasion = on ? '' : o; $$('.chip', occ).forEach(c => c.setAttribute('aria-checked', String(!on && c === b))); paint(); });
    occ.appendChild(b);
  });
  const floorPick = $('#floorPick');
  [['No preference', 'We will seat you where there is room'], ['First floor', 'Lounge, DJ station and the small dance floor'], ['Second floor', 'Balcony views and quieter corners']].forEach(([n, d], i) => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'floor-opt'; b.role = 'radio'; b.setAttribute('aria-checked', String(i === 0));
    b.innerHTML = `<b>${n}</b><span>${d}</span>`;
    b.addEventListener('click', () => { state.floor = n; $$('.floor-opt', floorPick).forEach(c => c.setAttribute('aria-checked', String(c === b))); paint(); });
    floorPick.appendChild(b);
  });
  const gOut = $('#gOut');
  const setGuests = n => { state.guests = Math.max(1, Math.min(12, n)); gOut.textContent = state.guests; $('#gMinus').disabled = state.guests <= 1; $('#gPlus').disabled = state.guests >= 12; paint(); };
  $('#gMinus').addEventListener('click', () => setGuests(state.guests - 1));
  $('#gPlus').addEventListener('click', () => setGuests(state.guests + 1));

  const niceDate = v => v ? new Date(v + 'T12:00:00Z').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '';
  const bump = el => { el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); };
  const prev = {};
  function paint() {
    state.date = dateEl.value;
    const name = $('#name').value.trim();
    const rows = { sDate: niceDate(state.date) || 'Pick a date', sTime: state.time || 'Pick a time', sGuests: `${state.guests} ${state.guests === 1 ? 'guest' : 'guests'}`, sFloor: state.floor, sName: name || '—' };
    Object.entries(rows).forEach(([id, v]) => { const el = $('#' + id); if (prev[id] !== v) { el.textContent = v; bump(el); prev[id] = v; } });
    $('#stamp').classList.toggle('on', !!(state.date && state.time && name && $('#phone').value.trim() && !full.has(state.date)));
  }
  function err(id, msg) { const el = $('#' + id); if (el) el.textContent = msg; }

  /* which days are fully booked */
  async function loadAvailability() {
    if (!A.sb) return;
    const t = istToday();
    const { data } = await A.sb.rpc('booking_availability', { p_from: t, p_to: addDays(t, 90) });
    (data || []).forEach(r => { if (r.is_full) full.add(r.day); });
    checkFull();
  }
  function nextOpen(from) { for (let i = 1; i <= 90; i++) { const d = addDays(from, i); if (d <= dateEl.max && !full.has(d)) return d; } return ''; }
  function checkFull() {
    if (dateEl.value && full.has(dateEl.value)) { const n = nextOpen(dateEl.value); err('errDate', 'That day is fully booked.' + (n ? ` The next day with space is ${niceDate(n)}.` : '')); } else if ($('#errDate').textContent.includes('fully booked')) err('errDate', '');
    paint();
  }
  dateEl.addEventListener('input', () => { err('errDate', ''); syncSlots(); checkFull(); });

  /* prefill for signed-in guests */
  (async () => {
    if (!A.sb) return; const u = await A.getUser();
    if (!u) return;
    $('#acctNote').hidden = true;
    const { data } = await A.sb.from('profiles').select('full_name, phone').eq('id', u.id).maybeSingle();
    if (data) { if (!$('#name').value) $('#name').value = data.full_name || ''; if (!$('#phone').value) $('#phone').value = data.phone || ''; }
    if (!$('#email').value) $('#email').value = u.email || '';
    paint();
  })();

  ['name', 'phone', 'notes', 'email'].forEach(id => $('#' + id).addEventListener('input', () => { err('err' + id[0].toUpperCase() + id.slice(1), ''); paint(); }));

  function validate() {
    let first = null, ok = true;
    const fail = (id, msg, el) => { err(id, msg); ok = false; if (!first) first = el; };
    if (!dateEl.value) fail('errDate', 'Choose a date.', dateEl);
    else if (dateEl.value < dateEl.min || dateEl.value > dateEl.max) fail('errDate', 'Choose a date within the next 90 days.', dateEl);
    else if (full.has(dateEl.value)) fail('errDate', 'That day is fully booked. Please choose another date.', dateEl);
    if (!state.time) fail('errTime', 'Choose a time.', $('.chip:not(:disabled)', slots));
    if (!$('#name').value.trim()) fail('errName', 'Add your name.', $('#name'));
    if ($('#phone').value.replace(/\D/g, '').length < 10) fail('errPhone', 'Add a phone number we can reach, at least 10 digits.', $('#phone'));
    const em = $('#email').value.trim(); if (em && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)) fail('errEmail', 'That email does not look right.', $('#email'));
    if (first) first.focus();
    return ok;
  }
  const summary = () => [`Name: ${$('#name').value.trim()}`, `Date: ${niceDate(state.date)}`, `Time: ${state.time}`, `Guests: ${state.guests}`, `Floor: ${state.floor}`, state.occasion && `Occasion: ${state.occasion}`].filter(Boolean).join('\n');
  const sent = $('#sent'), grid = $('.rv-grid');

  $('#form').addEventListener('submit', async e => {
    e.preventDefault(); err('errForm', '');
    if (!validate()) return;
    if (!A.sb) { err('errForm', 'Booking is unavailable right now. Please message us on WhatsApp instead.'); return; }
    const btn = $('#submitBtn'); btn.disabled = true; btn.textContent = 'Sending…';
    const { error } = await A.sb.rpc('create_booking', { p_name: $('#name').value, p_phone: $('#phone').value, p_email: $('#email').value.trim() || null, p_date: state.date, p_time: to24(state.time), p_party: state.guests, p_floor: state.floor, p_occasion: state.occasion || null, p_notes: $('#notes').value || null });
    btn.disabled = false; btn.textContent = 'Request this table';
    if (error) {
      if (/full for this day/i.test(error.message)) { full.add(state.date); checkFull(); err('errForm', 'Sorry, that day just filled up. Please choose another date.'); }
      else if (/passed|within|between|valid|name|over 12|already/i.test(error.message)) err('errForm', error.message);
      else err('errForm', 'We could not save your request. Please try again, or message us on WhatsApp.');
      return;
    }
    const text = 'Hi Romeo Lane Patna, I have just requested a table on your website.\n' + summary();
    $('#msg').textContent = summary(); $('#waLink').href = `https://wa.me/${C.whatsapp}?text=${encodeURIComponent(text)}`;
    $('#acctBtn').hidden = !(await A.getUser());
    grid.hidden = true; sent.hidden = false; sent.scrollIntoView({ block: 'start' });
  });
  $('#againBtn').addEventListener('click', () => { sent.hidden = true; grid.hidden = false; window.scrollTo({ top: 0 }); });

  setGuests(2); syncSlots(); loadAvailability();
})();
