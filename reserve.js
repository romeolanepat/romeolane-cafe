/* Reserve page: live slip, slot picker, availability, validation, and saving the booking to the database. */
(() => {
  'use strict';
  const { $, $$ } = window.RL;
  const A = window.RLauth, C = window.RL_CONFIG;
  const state = { date: '', time: '', guests: 2, occasion: '', floor: 'No preference' };
  const full = new Set(), closed = new Set(), fullSlots = new Map();   // fully booked days, blackout days, full slots per day
  let eventId = null, eventTitle = '';
  const istToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const addDays = (iso, n) => new Date(Date.parse(iso + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
  const dateEl = $('#date');
  dateEl.min = istToday(); dateEl.max = addDays(istToday(), 90);

  const fmt = (h, m) => `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;
  const to24 = v => { const [t, ap] = v.split(' '); let [h, m] = t.split(':').map(Number); if (ap === 'PM' && h < 12) h += 12; if (ap === 'AM' && h === 12) h = 0; return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`; };
  const groups = [['Lunch', 12, 15], ['Evening', 16.5, 19.5], ['Night', 21, 22.5]];   // a time every hour and a half
  const slots = $('#slots');
  groups.forEach(([label, from, to]) => {
    const g = document.createElement('div'); g.className = 'slot-group';
    g.innerHTML = `<span class="slot-label">${label}</span>`;
    const row = document.createElement('div'); row.className = 'slot-row'; g.appendChild(row);
    for (let t = from; t <= to; t += 1.5) {
      const h = Math.floor(t), m = (t - h) * 60, v = fmt(h, m);
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'chip'; b.role = 'radio'; b.setAttribute('aria-checked', 'false'); b.dataset.v = v;
      b.innerHTML = v + (t >= 22 ? ' <small>DJ</small>' : '');
      b.addEventListener('click', () => { state.time = v; $$('.chip', slots).forEach(c => c.setAttribute('aria-checked', String(c === b))); err('errTime', ''); paint(); });
      row.appendChild(b);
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
    const fs = fullSlots.get(dateEl.value) || new Set();
    $$('.chip', slots).forEach(c => {
      const t = to24(c.dataset.v), [h, m] = t.split(':').map(Number);
      const isFull = fs.has(t);
      c.classList.toggle('is-full', isFull); c.title = isFull ? 'Fully booked' : '';
      c.disabled = (today && h * 60 + m <= nowM) || isFull || closed.has(dateEl.value) || full.has(dateEl.value);
      if (c.disabled && state.time === c.dataset.v) { state.time = ''; c.setAttribute('aria-checked', 'false'); }
    });
  }

  /* phones: tap one of the next few days instead of opening the calendar */
  const days = $('#days');
  for (let i = 0; i < 5; i++) {
    const d = addDays(istToday(), i), at = new Date(d + 'T12:00:00Z'), part = o => at.toLocaleDateString('en-IN', { ...o, timeZone: 'UTC' });
    const b = document.createElement('button'); b.type = 'button'; b.className = 'day-chip'; b.dataset.d = d; b.setAttribute('aria-pressed', 'false');
    b.innerHTML = `<span>${i === 0 ? 'Today' : part({ weekday: 'short' })}</span><b>${part({ day: 'numeric' })}</b><span>${part({ month: 'short' })}</span>`;
    b.addEventListener('click', () => { dateEl.value = d; dateEl.dispatchEvent(new Event('input')); });
    days.appendChild(b);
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
  /* must match advancePaise in the payments function, which is what is really charged */
  const advance = n => `₹${(n === 1 ? 500 : n * 500 - 1).toLocaleString('en-IN')}`;
  let payment = false, live = false;                            // is payment switched on for this visitor
  function paintPrice() {
    if (!payment) return;
    const amount = advance(state.guests), who = `${state.guests} ${state.guests === 1 ? 'guest' : 'guests'}`;
    $('#submitBtn').textContent = `Pay ${amount} and book table`;
    $('#agreeSum').textContent = amount;
    $('#payNote').textContent = (live ? '' : 'TEST MODE: no real money is taken. ') + `A ${amount} advance for ${who} holds your table. You pay securely through Razorpay, and your table is confirmed as soon as you pay.`;
  }
  function paint() {
    paintPrice();
    state.date = dateEl.value;
    $$('.day-chip', days).forEach(b => { b.disabled = full.has(b.dataset.d) || closed.has(b.dataset.d); b.setAttribute('aria-pressed', String(b.dataset.d === state.date)); });
    const name = $('#name').value.trim();
    const rows = { sDate: niceDate(state.date) || 'Pick a date', sTime: state.time || 'Pick a time', sGuests: `${state.guests} ${state.guests === 1 ? 'guest' : 'guests'}`, sFloor: state.floor, sName: name || '—' };
    Object.entries(rows).forEach(([id, v]) => { const el = $('#' + id); if (prev[id] !== v) { el.textContent = v; bump(el); prev[id] = v; } });
    $('#stamp').classList.toggle('on', !!(state.date && state.time && name && $('#phone').value.trim() && !full.has(state.date) && !closed.has(state.date)));
    $('#sumLine').textContent = [niceDate(state.date) || 'Pick a date', state.time || 'pick a time', `${state.guests} ${state.guests === 1 ? 'guest' : 'guests'}`].join(' · ');
    $('#sEventRow').hidden = !eventTitle; $('#sEvent').textContent = eventTitle;
  }
  function err(id, msg) { const el = $('#' + id); if (el) el.textContent = msg; }

  /* which days are fully booked */
  async function loadAvailability() {
    if (!A.sb) return;
    const t = istToday();
    const { data } = await A.sb.rpc('booking_availability', { p_from: t, p_to: addDays(t, 90) });
    (data || []).forEach(r => { if (r.is_full) full.add(r.day); if (r.is_closed) closed.add(r.day); if (r.full_slots && r.full_slots.length) fullSlots.set(r.day, new Set(r.full_slots)); });
    checkFull();
  }
  function nextOpen(from) { for (let i = 1; i <= 90; i++) { const d = addDays(from, i); if (d <= dateEl.max && !full.has(d) && !closed.has(d)) return d; } return ''; }
  function checkFull() {
    const v = dateEl.value, n = v ? nextOpen(v) : '';
    if (v && closed.has(v)) err('errDate', 'We are not taking bookings on that date.' + (n ? ` The next open day is ${niceDate(n)}.` : ''));
    else if (v && full.has(v)) err('errDate', 'That day is fully booked.' + (n ? ` The next day with space is ${niceDate(n)}.` : ''));
    else if (/fully booked|not taking bookings/.test($('#errDate').textContent)) err('errDate', '');
    syncSlots(); paint();
  }
  dateEl.addEventListener('input', () => { err('errDate', ''); checkFull(); });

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
    else if (closed.has(dateEl.value)) fail('errDate', 'We are not taking bookings on that date. Please choose another date.', dateEl);
    else if (full.has(dateEl.value)) fail('errDate', 'That day is fully booked. Please choose another date.', dateEl);
    if (!state.time) fail('errTime', 'Choose a time.', $('.chip:not(:disabled)', slots));
    if (!$('#name').value.trim()) fail('errName', 'Add your name.', $('#name'));
    if ($('#phone').value.replace(/\D/g, '').length < 10) fail('errPhone', 'Add a phone number we can reach, at least 10 digits.', $('#phone'));
    const em = $('#email').value.trim(); if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)) fail('errEmail', 'Add a valid email so we can send your confirmation.', $('#email'));
    if (first) first.focus();
    return ok;
  }
  const summary = () => [eventTitle && `Event: ${eventTitle}`, `Name: ${$('#name').value.trim()}`, `Date: ${niceDate(state.date)}`, `Time: ${state.time}`, `Guests: ${state.guests}`, `Floor: ${state.floor}`, state.occasion && `Occasion: ${state.occasion}`].filter(Boolean).join('\n');
  function refused(error) {
    if (/full for this day|not enough space/i.test(error.message)) { full.add(state.date); checkFull(); err('errForm', error.message); }
    else if (/time is full/i.test(error.message)) { const set = fullSlots.get(state.date) || new Set(); set.add(to24(state.time)); fullSlots.set(state.date, set); state.time = ''; $$('.chip', slots).forEach(c => c.setAttribute('aria-checked', 'false')); syncSlots(); paint(); err('errForm', error.message); }
    else if (payment || /not taking bookings|passed|within|between|valid|name|over 12|already/i.test(error.message)) err('errForm', error.message);
    else err('errForm', 'We could not save your request. Please try again, or message us on WhatsApp.');
  }
  async function finish(confirmed, paid) {
    $('#sentKicker').textContent = confirmed ? 'Table confirmed' : 'Request received';
    const text = `Hi Romeo Lane Patna, I have just ${confirmed ? 'booked' : 'requested'} a table on your website.\n` + summary();
    $('#dDate').textContent = niceDate(state.date); $('#dTime').textContent = state.time;
    $('#dWho').textContent = [`${state.guests} ${state.guests === 1 ? 'guest' : 'guests'}`, state.floor !== 'No preference' && state.floor, state.occasion].filter(Boolean).join(' · ');
    $('#dName').textContent = [$('#name').value.trim(), eventTitle].filter(Boolean).join(' · ');
    $('#dPay').hidden = !paid; $('#dPay').textContent = paid ? `${paid.amount} advance paid · Ref. ${paid.ref}` : '';
    if (confirmed) $('#sentLead').textContent = '';
    $('#waLink').href = `https://wa.me/${C.whatsapp}?text=${encodeURIComponent(text)}`;
    $('#acctBtn').hidden = !(await A.getUser());
    grid.hidden = true; sent.hidden = false; sent.scrollIntoView({ block: 'start' });
    sent.classList.remove('play'); void sent.offsetWidth; sent.classList.add('play');   // start the letter from the beginning
  }

  /* ---------- advance payment ---------- */
  /* Every guest is asked to pay, with test keys too (no real money is taken, and the form says TEST MODE). */
  (async () => {
    if (!A.sb) return;
    const { data } = await pay({ action: 'mode' });
    if (!data || !data.ready) return;
    payment = true; live = data.live;
    $('#agreeBox').hidden = false;
    paintPrice();
  })();
  async function pay(body) {
    const { data, error } = await A.sb.functions.invoke('payments', { body });
    if (!error) return { data };
    let message = 'We could not reach the booking system. Please try again, or message us on WhatsApp.';
    try { const info = await error.context.json(); if (info.error) message = info.error; } catch (_) { /* keep the general message */ }
    return { error: { message } };
  }
  /* Razorpay's payment window is loaded only when someone is about to pay */
  const checkoutReady = () => window.Razorpay ? Promise.resolve(true) : new Promise(done => {
    const tag = document.createElement('script');
    tag.src = 'https://checkout.razorpay.com/v1/checkout.js';
    tag.onload = () => done(true);
    tag.onerror = () => { tag.remove(); done(false); };
    document.head.appendChild(tag);
  });
  const checkout = (order, booking) => new Promise(done => {
    const box = new window.Razorpay({
      key: order.key_id, order_id: order.order_id, amount: order.amount, currency: 'INR',
      name: 'Romeo Lane Patna', description: `Table advance · ${niceDate(state.date)}, ${state.time}`,
      prefill: { name: booking.name, contact: booking.phone, email: booking.email || '' },
      theme: { color: '#6B0B0C' },
      handler: done,
      modal: { ondismiss: () => done(null), confirm_close: true }
    });
    box.open();
  });

  const sent = $('#sent'), grid = $('.rv-grid');

  $('#form').addEventListener('submit', async e => {
    e.preventDefault(); err('errForm', '');
    if (!validate()) return;
    if (!A.sb) { err('errForm', 'Booking is unavailable right now. Please message us on WhatsApp instead.'); return; }
    const btn = $('#submitBtn'), label = btn.textContent;
    if (!payment) {                                            // payment not switched on: request the table as before
      btn.disabled = true; btn.textContent = 'Sending…';
      const { error } = await A.sb.rpc('create_booking', { p_name: $('#name').value, p_phone: $('#phone').value, p_email: $('#email').value.trim() || null, p_date: state.date, p_time: to24(state.time), p_party: state.guests, p_floor: state.floor, p_occasion: state.occasion || null, p_notes: $('#notes').value || null, p_event: eventId });
      btn.disabled = false; btn.textContent = label;
      if (error) { refused(error); return; }
      return finish();
    }
    if (!$('#agree').checked) { err('errForm', 'Please tick the box to accept that the advance is non-refundable.'); $('#agree').focus(); return; }
    const reset = () => { btn.disabled = false; btn.textContent = label; };
    btn.disabled = true; btn.textContent = 'Opening payment…';
    const booking = { name: $('#name').value, phone: $('#phone').value, email: $('#email').value.trim() || null, date: state.date, time: to24(state.time), party: state.guests, floor: state.floor, occasion: state.occasion || null, notes: $('#notes').value || null, event: eventId };
    if (!(await checkoutReady())) { reset(); err('errForm', 'The payment window could not load. Check your internet and try again.'); return; }
    const { data: order, error } = await pay({ action: 'start', booking });
    if (error) { reset(); refused(error); return; }
    const paid = await checkout(order, booking);
    if (!paid) { pay({ action: 'release', order_id: order.order_id }); reset(); err('errForm', 'Payment was not completed, so no table has been booked.'); return; }
    btn.textContent = 'Confirming payment…';
    const check = await pay({ action: 'verify', order_id: paid.razorpay_order_id, payment_id: paid.razorpay_payment_id, signature: paid.razorpay_signature });
    reset();
    if (check.error) $('#sentLead').textContent = `We received your payment (reference ${paid.razorpay_payment_id}) but could not confirm it on screen. Please send us this reference on WhatsApp. Do not pay again.`;
    finish(!check.error, !check.error && { amount: `₹${(order.amount / 100).toLocaleString('en-IN')}`, ref: paid.razorpay_payment_id });
  });
  $('#againBtn').addEventListener('click', () => { $('#sentLead').textContent = 'We have your request and will confirm it with you.'; sent.hidden = true; grid.hidden = false; window.scrollTo({ top: 0 }); });

  /* "Book this night" deep link: reserve.html?event=<id> */
  (async () => {
    const q = new URLSearchParams(location.search), id = q.get('event');
    if (!id || !/^[0-9a-f-]{36}$/i.test(id) || !A.sb) return;
    const { data } = await A.sb.from('events').select('id,title,starts_at').eq('id', id).eq('published', true).maybeSingle();
    if (!data) return;
    eventId = data.id; eventTitle = data.title;
    if (data.starts_at && !dateEl.value) {
      const d = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date(data.starts_at));
      if (d >= dateEl.min && d <= dateEl.max) { dateEl.value = d; checkFull(); }
    }
    paint();
  })();

  setGuests(2); syncSlots(); loadAvailability();
})();
