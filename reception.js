/* Admin dashboard: today's overview, table bookings and event enquiries.
   The database decides who may read them (public.is_staff); this page only presents them. */
(() => {
  'use strict';
  const $ = s => document.querySelector(s);
  const $$ = s => [...document.querySelectorAll(s)];
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const C = window.RL_CONFIG;
  if (!window.supabase || !C) { $('#gate').hidden = false; $('#err').textContent = 'Could not load. Check the internet connection and refresh.'; return; }
  /* its own saved sign-in, separate from the public website */
  const sb = window.supabase.createClient(C.url, C.key, { auth: { storageKey: 'rl-reception' } });

  const isoIST = d => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(d);
  const today = () => isoIST(new Date());
  const addDays = (iso, n) => new Date(Date.parse(iso + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
  const onDay = (d, opts) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-IN', Object.assign({ timeZone: 'UTC' }, opts));
  const fmtDay = d => onDay(d, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  const fmtTime = t => { const [h, m] = t.split(':').map(Number); return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`; };
  const fmtStamp = s => new Date(s).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });
  const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  const people = n => count(n, 'person', 'people');
  const sum = list => list.reduce((n, b) => n + b.party_size, 0);
  const wa = phone => { let d = phone.replace(/\D/g, ''); if (d.length === 10) d = '91' + d; return 'https://wa.me/' + d; };
  const rupees = p => '₹' + (p / 100).toLocaleString('en-IN');
  const advance = b => b.payment_status === 'paid' ? `${rupees(b.advance_paise)} paid` + (b.refund_needed ? ' · refund needed' : b.refund_status ? ` · refund ${b.refund_status}${b.refunded_paise ? ' ' + rupees(b.refunded_paise) : ''}` : '') : b.payment_status === 'unpaid' ? 'Not paid' : '';
  /* the confirmation the guest receives: WhatsApp opens with it written, and staff press send */
  const confirmLink = b => wa(b.phone) + '?text=' + encodeURIComponent(
    `Hi ${b.name}, your table at Romeo Lane Patna is confirmed for ${fmtDay(b.booking_date)}, ${fmtTime(b.booking_time)}, ${people(b.party_size)}.`
    + (b.payment_status === 'paid' ? ` We have received your ₹${(b.advance_paise / 100).toLocaleString('en-IN')} advance (ref. ${b.razorpay_payment_id}).` : '')
    + ' Address: 1st & 2nd Floor, B-9, SK Puri, Boring Road. See you soon!');
  const cancelText = b => `your table booking for ${fmtDay(b.booking_date)}, ${fmtTime(b.booking_time)}, ${people(b.party_size)} has been cancelled.`
    + (b.payment_status === 'paid' ? ` About your ₹${(b.advance_paise / 100).toLocaleString('en-IN')} advance (ref. ${b.razorpay_payment_id}): please see our refund policy at https://www.romeolanepatna.in/refunds.html` : '');
  const cancelChat = b => wa(b.phone) + '?text=' + encodeURIComponent(
    `Hi ${b.name}, this is Romeo Lane Patna. We are writing to say that ${cancelText(b)} For any questions, reply here or call +91 91999 66935.`);
  const newestFirst = (a, b) => Date.parse(b.created_at) - Date.parse(a.created_at);
  /* opens a new message in Gmail in the browser, ready to send */
  const gmail = (to, subject, body) => 'https://mail.google.com/mail/?view=cm&fs=1&' + new URLSearchParams({ to, su: subject || '', body: body || '' });
  const SIGN = '\n\nWarm regards,\nTeam Romeo Lane Patna\n1st & 2nd Floor, B-9, SK Puri, Boring Road, Patna\n+91 91999 66935';
  const eventText = x => `your ${x.event_type === 'Other' ? 'private event' : x.event_type.toLowerCase() + ' event'} at Romeo Lane Patna is booked`
    + `${x.event_date ? ' for ' + fmtDay(x.event_date) : ''}, for ${people(x.guests)}.`;
  const acceptEmail = x => gmail(x.email, 'Your private event at Romeo Lane Patna is booked',
    `Dear ${x.name},\n\nThank you for choosing Romeo Lane. We are happy to tell you that your enquiry has been accepted and ${eventText(x)}`
    + '\n\nOur team will be in touch to plan the menu, timing and arrangements. If you need to change anything, reply to this email or message us on WhatsApp.' + SIGN);
  const tableEmail = b => gmail(b.email, 'Your table at Romeo Lane Patna is confirmed',
    `Dear ${b.name},\n\nYour table is confirmed for ${fmtDay(b.booking_date)}, ${fmtTime(b.booking_time)}, ${people(b.party_size)}.`
    + (b.payment_status === 'paid' ? ` We have received your ₹${(b.advance_paise / 100).toLocaleString('en-IN')} advance (ref. ${b.razorpay_payment_id}).` : '')
    + '\n\nWe look forward to seeing you.' + SIGN);
  const acceptChat = x => wa(x.phone) + '?text=' + encodeURIComponent(
    `Hi ${x.name}, this is Romeo Lane Patna. Your enquiry has been accepted and ${eventText(x)} We will be in touch to plan the details.`);
  const cancelEmail = b => gmail(b.email, 'Your table booking at Romeo Lane Patna is cancelled',
    `Dear ${b.name},\n\nWe are writing to say that ${cancelText(b)}\n\nFor any questions, reply to this email or message us on WhatsApp.` + SIGN);
  const matches = (x, q) => { const digits = q.replace(/\D/g, ''); return !q || x.name.toLowerCase().includes(q) || (!!digits && x.phone.replace(/\D/g, '').includes(digits)); };

  let view = 'today', bookings = [], enquiries = [], alerts = [], timer = null, open = null;   // open = [kind, id] shown in the side panel

  /* the database returns 1,000 rows at most per request, so read in pages */
  async function all(table, columns, order) {
    const out = [];
    for (let from = 0; ; from += 1000) {
      let q = sb.from(table).select(columns);
      order.forEach(([col, asc]) => { q = q.order(col, { ascending: asc }); });
      const { data, error } = await q.range(from, from + 999);
      if (error) throw error;
      out.push(...data);
      if (data.length < 1000) return out;
    }
  }

  async function load() {
    try {
      [bookings, enquiries] = await Promise.all([
        all('bookings', '*, events(title)', [['booking_date', true], ['booking_time', true], ['id', true]]),
        all('enquiries', '*', [['created_at', false], ['id', true]])
      ]);
      const money = await sb.from('payment_alerts').select('*').is('resolved_at', null).order('created_at', { ascending: false });
      alerts = money.error ? [] : money.data;
      $('#updated').textContent = 'Updated ' + new Date().toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });
      draw();
    } catch (_) { $('#updated').textContent = 'Could not update. Check the internet connection.'; }
  }

  /* ---------- drawing ---------- */
  const TITLES = { today: 'Today', bookings: 'Bookings', enquiries: 'Event enquiries', events: 'Events', gallery: 'Gallery', settings: 'Settings' };

  function draw() {
    const fresh = enquiries.filter(x => x.status === 'new').length;
    $('#badge').hidden = !fresh; $('#badge').textContent = fresh;
    $('#title').textContent = TITLES[view];
    $$('[data-view]').forEach(b => { if (b.dataset.view === view) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
    Object.keys(TITLES).forEach(v => { $('#v-' + v).hidden = v !== view; });
    /* events, gallery and settings are not redrawn by the minute timer, so half-typed forms are left alone */
    ({ today: drawToday, bookings: drawBookings, enquiries: drawEnquiries, events: live, gallery: live, settings: live })[view]();
    if (open) drawPanel();
  }

  function live() { $('#sub').textContent = 'Changes appear on the website straight away'; }

  const row = (b, dated) => `<div class="row is-${esc(b.status)}" data-kind="b" data-id="${esc(b.id)}">
    <strong>${dated === true ? esc(onDay(b.booking_date, { day: 'numeric', month: 'short' })) + '<br>' : ''}${esc(fmtTime(b.booking_time))}</strong>
    <div class="two"><button type="button" class="name">${esc(b.name)}</button><span class="muted small">${esc(b.phone)}</span>${dated === true ? `<br><span class="muted small">Booked ${esc(fmtStamp(b.created_at))}</span>` : ''}</div>
    <span>${people(b.party_size)}</span>
    <span class="two muted extra">${esc([b.floor_pref === 'No preference' ? '' : b.floor_pref, b.occasion, b.events && b.events.title, b.notes].filter(Boolean).join(' · '))}</span>
    <span class="extra"><span class="pill ${esc(b.status)}">${esc(b.status)}</span>${b.payment_status === 'paid' ? ' <span class="pill confirmed">paid</span>' : b.payment_status === 'unpaid' ? ' <span class="pill pending">not paid</span>' : ''}</span>
    <span class="extra"></span>
  </div>`;

  /* money that needs a person: shown on top of Today until marked done */
  const ALERTS = { refund_needed: 'Refund the advance: the table could not be given', duplicate_payment: 'Paid twice: refund one payment',
    unknown_order: 'Payment received with no booking', mismatch: 'Payment amount does not match the booking', refund_failed: 'A refund failed' };
  function drawAlerts() {
    $('#alertCard').hidden = !alerts.length;
    $('#alertList').innerHTML = alerts.map(a => {
      const b = bookings.find(x => x.id === a.booking_id);
      return `<div class="item"><div><strong>${esc(ALERTS[a.kind] || a.kind)}</strong><span class="muted small">${esc([b && b.name, b && b.phone, a.amount_paise && '₹' + (a.amount_paise / 100).toLocaleString('en-IN'), a.razorpay_payment_id, fmtStamp(a.created_at)].filter(Boolean).join(' · '))}</span></div><button type="button" class="btn" data-alert="${esc(a.id)}">Done</button></div>`;
    }).join('');
  }

  function drawToday() {
    drawAlerts();
    const t = today(), live = bookings.filter(b => b.status !== 'cancelled');
    const here = live.filter(b => b.booking_date === t);
    const later = live.filter(b => b.booking_date > t);
    const waiting = live.filter(b => b.status === 'pending' && b.booking_date >= t);
    const fresh = enquiries.filter(x => x.status === 'new').length;
    $('#sub').textContent = onDay(t, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    const stat = (n, label, attrs, alert) => `<${attrs ? 'button type="button" ' + attrs : 'div'} class="stat${alert ? ' alert' : ''}"><b>${n}</b><span>${label}</span></${attrs ? 'button' : 'div'}>`;
    $('#stats').innerHTML = stat(here.length, `Bookings today · ${people(sum(here))}`)
      + stat(later.length, `Upcoming bookings · ${people(sum(later))}`, 'data-go="bookings"')
      + stat(waiting.length, 'Waiting for confirmation', 'data-go="bookings" data-when="pending"', waiting.length > 0)
      + stat(fresh, 'New event enquiries', 'data-go="enquiries"', fresh > 0);
    $('#todayList').innerHTML = here.length ? here.map(b => row(b)).join('') : '<p class="empty">No bookings for today yet.</p>';
    const latest = live.filter(b => b.booking_date >= t).sort(newestFirst).slice(0, 8);
    $('#nextList').innerHTML = latest.length ? latest.map(b => row(b, true)).join('') : '<p class="empty">No bookings yet.</p>';
    const days = [...Array(7)].map((_, i) => addDays(t, i + 1)).map(d => ({ d, guests: sum(live.filter(b => b.booking_date === d)) }));
    const max = Math.max(1, ...days.map(x => x.guests));
    $('#week').innerHTML = days.map(x => `<li><button type="button" data-day="${x.d}"><span>${esc(onDay(x.d, { weekday: 'short', day: 'numeric', month: 'short' }))}</span><i style="--w:${Math.round(x.guests / max * 100)}%"></i><small>${x.guests ? people(x.guests) : '-'}</small></button></li>`).join('');
  }

  function shownBookings() {
    const t = today(), day = $('#day').value, when = $('#when').value, q = $('#q').value.trim().toLowerCase();
    const list = bookings.filter(b => (day ? b.booking_date === day : when === 'all' || (when === 'past' ? b.booking_date < t : b.booking_date >= t && (when !== 'pending' || b.status === 'pending'))) && matches(b, q));
    if (!day && (when === 'new' || when === 'pending')) return list.sort(newestFirst);
    return when === 'past' && !day ? list.reverse() : list;
  }

  function drawBookings() {
    const list = shownBookings(), live = list.filter(b => b.status !== 'cancelled');
    $('#sub').textContent = `${count(live.length, 'booking', 'bookings')}, ${people(sum(live))}`;
    const when = $('#when').value, byArrival = !$('#day').value && (when === 'new' || when === 'pending');
    if (byArrival) { $('#bookingList').innerHTML = list.length ? list.map(b => row(b, true)).join('') : '<p class="empty">No bookings to show.</p>'; return; }
    let last = '';
    $('#bookingList').innerHTML = list.length ? list.map(b => {
      let head = '';
      if (b.booking_date !== last) {
        last = b.booking_date;
        const same = live.filter(x => x.booking_date === last);
        head = `<div class="group">${esc(fmtDay(last))}${last === today() ? ' · Today' : ''}<span>${count(same.length, 'booking', 'bookings')} · ${people(sum(same))}</span></div>`;
      }
      return head + row(b);
    }).join('') : '<p class="empty">No bookings to show.</p>';
  }

  function drawEnquiries() {
    $('#sub').textContent = count(enquiries.length, 'enquiry', 'enquiries');
    $('#enquiryList').innerHTML = enquiries.length ? enquiries.map(x => `<div class="row" data-kind="e" data-id="${esc(x.id)}">
      <span class="small muted">${esc(fmtStamp(x.created_at))}</span>
      <div class="two"><button type="button" class="name">${esc(x.name)}</button><span class="muted small">${esc(x.phone)}</span></div>
      <span>${people(x.guests)}</span>
      <span class="two muted extra">${esc([x.event_type, x.event_date && fmtDay(x.event_date), x.budget && 'Budget ' + x.budget].filter(Boolean).join(' · '))}</span>
      <span class="pill ${esc(x.status)} extra">${esc(x.status)}</span><span class="extra"></span></div>`).join('') : '<p class="empty">No enquiries yet.</p>';
  }

  /* ---------- side panel with everything about one booking or enquiry ---------- */
  function drawPanel() {
    const [kind, id] = open;
    const x = (kind === 'b' ? bookings : enquiries).find(r => r.id === id);
    if (!x) { $('#panel').close(); return; }
    const info = rows => '<dl>' + rows.filter(([, v]) => v).map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('') + '</dl>';
    const link = (url, label) => `<a class="btn" href="${esc(url)}" target="_blank" rel="noopener">${label}</a>`;
    const mail = !x.email ? '<button type="button" class="btn" disabled>No email given</button>'
      : kind === 'e' ? link(acceptEmail(x), 'Email acceptance') : '';
    const details = kind === 'b'
      ? [['Date', esc(fmtDay(x.booking_date))], ['Time', esc(fmtTime(x.booking_time))], ['People', x.party_size], ['Seating', esc(x.floor_pref)], ['Occasion', esc(x.occasion)], ['Event', esc(x.events && x.events.title)], ['Notes', esc(x.notes)], ['Advance', advance(x)], ['Payment ID', esc(x.razorpay_payment_id)]]
      : [['Event', esc(x.event_type)], ['Date wanted', x.event_date && esc(fmtDay(x.event_date))], ['People', x.guests], ['Budget', esc(x.budget)], ['Message', esc(x.message)]];
    const tell = (by, label, off) => `<button type="button" class="btn wide go" data-confirm="${by}" data-id="${esc(x.id)}"${off ? ' disabled' : ''}>${label}</button>`;
    const actions = kind === 'b'
      ? tell('wa', 'Send confirmation on WhatsApp') + tell('mail', x.email ? 'Send confirmation on email' : 'No email given', !x.email)
        + `<button type="button" class="btn wide stop" data-cancel="${esc(x.id)}">Cancel and notify on WhatsApp or email</button>`
      : mail + link(acceptChat(x), 'WhatsApp') + (x.status === 'new' ? `<button type="button" class="btn primary wide" data-done="${esc(x.id)}">Mark as handled</button>` : '');
    $('#panelBody').innerHTML = `<span class="pill ${esc(x.status)}">${esc(x.status)}</span><h2 id="pName">${esc(x.name)}</h2>`
      + info([['Phone', esc(x.phone)], ['Email', x.email && `<a href="mailto:${esc(x.email)}">${esc(x.email)}</a>`], ...details, ['Received', esc(fmtStamp(x.created_at))]])
      + `<div class="actions">${actions}</div>`;
  }

  function download() {
    /* a leading = + - @ would run as a formula in Excel, so it is written as plain text */
    const cell = v => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; };
    const rows = [['Date', 'Time', 'Name', 'Phone', 'Email', 'People', 'Seating', 'Occasion', 'Event', 'Notes', 'Status', 'Booked on', 'Advance', 'Payment ID'],
      ...shownBookings().map(b => [b.booking_date, fmtTime(b.booking_time), b.name, b.phone, b.email, b.party_size, b.floor_pref, b.occasion, b.events && b.events.title, b.notes, b.status, fmtStamp(b.created_at), advance(b), b.razorpay_payment_id])];
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\ufeff' + rows.map(r => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
    a.download = `romeo-lane-bookings-${today()}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  /* ---------- sign in and events ---------- */
  async function show(session) {
    clearInterval(timer);
    let staff = false;
    if (session) { const { data, error } = await sb.rpc('is_staff'); staff = !error && data === true; }
    if (session && !staff) { await sb.auth.signOut(); $('#err').textContent = 'This account does not have admin access.'; }
    $('#gate').hidden = staff; $('#app').hidden = !staff;
    if (!staff) { bookings = []; enquiries = []; open = null; $('#panel').close(); ['#todayList', '#nextList', '#bookingList', '#enquiryList', '#panelBody'].forEach(s => { $(s).innerHTML = ''; }); return; }
    $('#email').textContent = session.user.email;
    const owner = await sb.rpc('is_owner');           // only owners can change the website
    const isOwner = !owner.error && owner.data === true;     // Events, Gallery and Settings
    $$('[data-owner]').forEach(b => { b.hidden = !isOwner; });
    if (isOwner) window.RLsettings.start(sb); else if (['events', 'gallery', 'settings'].includes(view)) view = 'today';
    await load();
    timer = setInterval(load, 60000);                // new bookings appear by themselves
  }

  $('#login').addEventListener('submit', async e => {
    e.preventDefault(); $('#err').textContent = '';
    const { data, error } = await sb.auth.signInWithPassword({ email: $('#em').value.trim(), password: $('#pw').value });
    if (error) { $('#err').textContent = /invalid login/i.test(error.message) ? 'That email and password do not match.' : 'Could not sign in. Please try again.'; return; }
    $('#pw').value = '';
    show(data.session);
  });
  $('#out').addEventListener('click', async () => { await sb.auth.signOut(); show(null); });
  $('#nav').addEventListener('click', e => { const b = e.target.closest('[data-view]'); if (!b) return; view = b.dataset.view; draw(); if (['events', 'gallery', 'settings'].includes(view)) window.RLsettings.show(view); });
  $('#q').addEventListener('input', draw);
  $('#when').addEventListener('change', () => { $('#day').value = ''; draw(); });
  $('#day').addEventListener('change', draw);
  $('#csv').addEventListener('click', download);
  $('#close').addEventListener('click', () => $('#panel').close());
  $('#askNo').addEventListener('click', () => $('#ask').close());
  $('#panel').addEventListener('close', () => { open = null; });
  $('#panel').addEventListener('click', e => { if (e.target === $('#panel')) $('#panel').close(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !$('#app').hidden) load(); });

  /* saves the new status, then opens the written message; staff press send there */
  async function tellGuest(booking, status, url, button) {
    button.disabled = true;
    /* the tab has to be opened during the click itself, or the browser blocks it */
    const tab = window.open('', '_blank');
    if (tab) tab.opener = null;
    if (booking.status !== status) {
      const { error } = await sb.rpc('staff_set_booking_status', { p_id: booking.id, p_status: status });
      if (error) { if (tab) tab.close(); alert('Could not save the change. Please try again.'); button.disabled = false; return; }
    }
    if (tab) tab.location.href = url; else window.location.href = url;
    button.disabled = false;
    load();
  }
  const found = id => bookings.find(x => x.id === id);
  let cancelling = null;                                          // the booking the pop-up is about

  document.addEventListener('click', async e => {
    const yes = e.target.closest('[data-confirm]');
    if (yes) {
      const b = found(yes.dataset.id);
      if (!b || (b.status === 'cancelled' && !confirm('This booking was cancelled. Confirm it again?'))) return;
      tellGuest(b, 'confirmed', yes.dataset.confirm === 'wa' ? confirmLink(b) : tableEmail(b), yes);
      return;
    }
    const no = e.target.closest('[data-cancel]');
    if (no) {
      cancelling = found(no.dataset.cancel);
      if (!cancelling) return;
      $('#askWho').textContent = `${cancelling.name} · ${fmtDay(cancelling.booking_date)}, ${fmtTime(cancelling.booking_time)}`;
      $('#askMail').disabled = !cancelling.email;
      $('#askMail').textContent = cancelling.email ? 'Notify on email' : 'No email given';
      $('#ask').showModal();
      return;
    }
    const how = e.target.closest('[data-notify]');
    if (how) {
      const b = cancelling;
      $('#ask').close();
      if (b) tellGuest(b, 'cancelled', how.dataset.notify === 'wa' ? cancelChat(b) : cancelEmail(b), how);
      return;
    }
    const done = e.target.closest('[data-alert]');
    if (done) {
      done.disabled = true;
      const { error } = await sb.rpc('staff_resolve_alert', { p_id: Number(done.dataset.alert) });
      if (error) { alert('Could not save the change. Please try again.'); done.disabled = false; return; }
      load();
      return;
    }
    const save = e.target.closest('[data-done]');
    if (save) {
      save.disabled = true;
      const { error } = await sb.rpc('staff_mark_enquiry_handled', { p_id: save.dataset.done });
      if (error) { alert('Could not save the change. Please try again.'); save.disabled = false; return; }
      load();
      return;
    }
    const go = e.target.closest('[data-go],[data-day]');
    if (go) {
      view = go.dataset.go || 'bookings';
      $('#q').value = ''; $('#when').value = go.dataset.when || 'upcoming'; $('#day').value = go.dataset.day || '';
      draw();
      return;
    }
    const line = e.target.closest('.row');
    if (line) { open = [line.dataset.kind, line.dataset.id]; drawPanel(); $('#panel').showModal(); }
  });

  sb.auth.getSession().then(({ data }) => show(data.session));
})();
