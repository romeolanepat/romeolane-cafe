/* Reserve page: live slip, slot picker, validation, WhatsApp hand-off (no backend). */
(() => {
  'use strict';
  const { $, $$ } = window.RL;
  const WA = '919199966935';
  const state = { date: '', time: '', guests: 2, occasion: '', floor: 'No preference' };

  /* today in IST, as yyyy-mm-dd */
  const istToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const dateEl = $('#date');
  dateEl.min = istToday();

  /* time slots every 30 min, 12:00 to 22:30 */
  const fmt = (h, m) => `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;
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
  /* arrow keys move through slots */
  slots.addEventListener('keydown', e => {
    if (!['ArrowRight', 'ArrowLeft'].includes(e.key)) return;
    const all = $$('.chip', slots), i = all.indexOf(document.activeElement); if (i < 0) return;
    const n = all[(i + (e.key === 'ArrowRight' ? 1 : -1) + all.length) % all.length]; n.focus(); n.click(); e.preventDefault();
  });

  /* occasion chips */
  const occ = $('#occ');
  ['Date night', 'Birthday', 'Anniversary', 'Family', 'Friends', 'Business', 'Other'].forEach(o => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'chip'; b.role = 'radio'; b.setAttribute('aria-checked', 'false'); b.textContent = o;
    b.addEventListener('click', () => { const on = b.getAttribute('aria-checked') === 'true'; state.occasion = on ? '' : o; $$('.chip', occ).forEach(c => c.setAttribute('aria-checked', String(!on && c === b))); paint(); });
    occ.appendChild(b);
  });

  /* floors */
  const floorPick = $('#floorPick');
  [['No preference', 'We will seat you where there is room'], ['First floor', 'Lounge, DJ station and the small dance floor'], ['Second floor', 'Balcony views and quieter corners']].forEach(([n, d], i) => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'floor-opt'; b.role = 'radio'; b.setAttribute('aria-checked', String(i === 0));
    b.innerHTML = `<b>${n}</b><span>${d}</span>`;
    b.addEventListener('click', () => { state.floor = n; $$('.floor-opt', floorPick).forEach(c => c.setAttribute('aria-checked', String(c === b))); paint(); });
    floorPick.appendChild(b);
  });

  /* guests */
  const gOut = $('#gOut');
  const setGuests = n => { state.guests = Math.max(1, Math.min(12, n)); gOut.textContent = state.guests; $('#gMinus').disabled = state.guests <= 1; $('#gPlus').disabled = state.guests >= 12; paint(); };
  $('#gMinus').addEventListener('click', () => setGuests(state.guests - 1));
  $('#gPlus').addEventListener('click', () => setGuests(state.guests + 1));

  /* live slip */
  const niceDate = v => v ? new Date(v + 'T12:00:00').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) : '';
  const bump = el => { el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); };
  const prev = {};
  function paint() {
    state.date = dateEl.value;
    const name = $('#name').value.trim();
    const rows = { sDate: niceDate(state.date) || 'Pick a date', sTime: state.time || 'Pick a time', sGuests: `${state.guests} ${state.guests === 1 ? 'guest' : 'guests'}`, sFloor: state.floor, sName: name || '—' };
    Object.entries(rows).forEach(([id, v]) => { const el = $('#' + id); if (prev[id] !== v) { el.textContent = v; bump(el); prev[id] = v; } });
    const ready = state.date && state.time && name && $('#phone').value.trim();
    $('#stamp').classList.toggle('on', !!ready);
  }
  ['date', 'name', 'phone', 'notes'].forEach(id => $('#' + id).addEventListener('input', () => { err('err' + id[0].toUpperCase() + id.slice(1), ''); paint(); }));

  /* validation and hand-off */
  function err(id, msg) { const el = $('#' + id); if (el) el.textContent = msg; }
  function validate() {
    let first = null, ok = true;
    const fail = (id, msg, focusEl) => { err(id, msg); ok = false; if (!first) first = focusEl; };
    if (!dateEl.value) fail('errDate', 'Choose a date.', dateEl);
    else if (dateEl.value < dateEl.min) fail('errDate', 'That date has passed. Choose today or later.', dateEl);
    if (!state.time) fail('errTime', 'Choose a time.', $('.chip', slots));
    if (!$('#name').value.trim()) fail('errName', 'Add your name.', $('#name'));
    const digits = $('#phone').value.replace(/\D/g, '');
    if (digits.length < 10) fail('errPhone', 'Add a phone number we can reach, at least 10 digits.', $('#phone'));
    if (first) first.focus();
    return ok;
  }
  function message() {
    const l = ['Hi Romeo Lane Patna, I would like to reserve a table.', '',
      `Name: ${$('#name').value.trim()}`, `Phone: ${$('#phone').value.trim()}`,
      `Date: ${niceDate(state.date)}`, `Time: ${state.time}`, `Guests: ${state.guests}`, `Floor: ${state.floor}`];
    if (state.occasion) l.push(`Occasion: ${state.occasion}`);
    const n = $('#notes').value.trim(); if (n) l.push(`Notes: ${n}`);
    return l.join('\n');
  }
  const sent = $('#sent'), form = $('#form'), side = $('.rv-side'), grid = $('.rv-grid');
  $('#form').addEventListener('submit', e => {
    e.preventDefault();
    if (!validate()) return;
    const text = message(), url = `https://wa.me/${WA}?text=${encodeURIComponent(text)}`;
    $('#msg').textContent = text; $('#waLink').href = url;
    grid.hidden = true; sent.hidden = false; sent.scrollIntoView({ block: 'start' });
    try { window.open(url, '_blank', 'noopener'); } catch (_) { /* the visible button is the fallback */ }
  });
  $('#editBtn').addEventListener('click', () => { sent.hidden = true; grid.hidden = false; window.scrollTo({ top: 0 }); });
  $('#copyBtn').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText($('#msg').textContent); $('#copyNote').textContent = 'Message copied.'; }
    catch (_) { $('#copyNote').textContent = 'Copying is blocked here. Select the message above and copy it.'; }
  });
  setGuests(2);
})();
