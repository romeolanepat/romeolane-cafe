/* Reception desk: every table booking and event enquiry in one list.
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

  const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
  const fmtDay = d => new Date(d + 'T12:00:00Z').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  const fmtTime = t => { const [h, m] = t.split(':').map(Number); return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`; };
  const fmtStamp = s => new Date(s).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });
  const people = n => `${n} ${n === 1 ? 'person' : 'people'}`;

  let tab = 'bookings', when = 'upcoming', bookings = [], enquiries = [], timer = null;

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
      draw();
    } catch (_) { $('#sum').textContent = 'Could not load. Press Refresh to try again.'; }
  }

  function shownBookings() {
    const t = today(), day = $('#day').value;
    const q = $('#q').value.trim().toLowerCase(), digits = q.replace(/\D/g, '');
    const list = bookings.filter(b => {
      if (day) { if (b.booking_date !== day) return false; }
      else if (when === 'today' && b.booking_date !== t) return false;
      else if (when === 'upcoming' && b.booking_date < t) return false;
      else if (when === 'past' && b.booking_date >= t) return false;
      return !q || b.name.toLowerCase().includes(q) || (digits && b.phone.replace(/\D/g, '').includes(digits));
    });
    return when === 'past' && !day ? list.reverse() : list;
  }
  const shownEnquiries = () => {
    const q = $('#q').value.trim().toLowerCase(), digits = q.replace(/\D/g, '');
    return enquiries.filter(x => !q || x.name.toLowerCase().includes(q) || (digits && x.phone.replace(/\D/g, '').includes(digits)));
  };

  const phoneCell = p => `<td class="nowrap"><a class="ul" href="tel:${esc(p)}">${esc(p)}</a></td>`;
  const button = (label, data) => `<button type="button" ${data}>${label}</button>`;

  function draw() {
    const fresh = enquiries.filter(x => x.status === 'new').length;
    $('#newN').textContent = fresh ? `(${fresh} new)` : '';
    $('#filters').hidden = tab !== 'bookings';
    tab === 'bookings' ? drawBookings() : drawEnquiries();
  }

  function drawBookings() {
    const list = shownBookings(), live = list.filter(b => b.status !== 'cancelled');
    const guests = live.reduce((n, b) => n + b.party_size, 0);
    $('#sum').textContent = `${live.length} ${live.length === 1 ? 'booking' : 'bookings'} · ${people(guests)}` + (list.length > live.length ? ` · ${list.length - live.length} cancelled` : '');
    $('#head').innerHTML = '<tr><th>Time</th><th>Name</th><th>Phone</th><th>People</th><th>Seating</th><th>Occasion / event</th><th>Notes</th><th>Booked on</th><th>Status</th><th>Action</th></tr>';
    let last = '';
    $('#rows').innerHTML = list.length ? list.map(b => {
      let head = '';
      if (b.booking_date !== last) {
        last = b.booking_date;
        const same = live.filter(x => x.booking_date === last);
        head = `<tr class="rc-day"><td colspan="10">${esc(fmtDay(last))}${last === today() ? ' (today)' : ''} — ${same.length} ${same.length === 1 ? 'booking' : 'bookings'}, ${people(same.reduce((n, x) => n + x.party_size, 0))}</td></tr>`;
      }
      const act = (b.status === 'pending' ? button('Confirm', `data-id="${esc(b.id)}" data-status="confirmed"`) : '')
        + (b.status !== 'cancelled' ? button('Cancel', `data-id="${esc(b.id)}" data-status="cancelled"`) : button('Restore', `data-id="${esc(b.id)}" data-status="pending"`));
      return head + `<tr class="${b.status === 'cancelled' ? 'rc-off' : ''}"><td class="nowrap">${esc(fmtTime(b.booking_time))}</td><td><strong>${esc(b.name)}</strong>${b.email ? '<br><small>' + esc(b.email) + '</small>' : ''}</td>${phoneCell(b.phone)}<td>${b.party_size}</td><td>${esc(b.floor_pref)}</td><td>${esc([b.occasion, b.events && b.events.title].filter(Boolean).join(' · ') || '-')}</td><td>${esc(b.notes || '-')}</td><td class="nowrap">${esc(fmtStamp(b.created_at))}</td><td><span class="st ${esc(b.status)}">${esc(b.status)}</span></td><td><div class="rc-act">${act}</div></td></tr>`;
    }).join('') : '<tr><td colspan="10">No bookings to show.</td></tr>';
  }

  function drawEnquiries() {
    const list = shownEnquiries();
    $('#sum').textContent = `${list.length} ${list.length === 1 ? 'enquiry' : 'enquiries'}`;
    $('#head').innerHTML = '<tr><th>Received</th><th>Name</th><th>Phone</th><th>Event</th><th>People</th><th>Date wanted</th><th>Budget</th><th>Message</th><th>Status</th></tr>';
    $('#rows').innerHTML = list.length ? list.map(x => `<tr><td class="nowrap">${esc(fmtStamp(x.created_at))}</td><td><strong>${esc(x.name)}</strong>${x.email ? '<br><small>' + esc(x.email) + '</small>' : ''}</td>${phoneCell(x.phone)}<td>${esc(x.event_type)}</td><td>${x.guests}</td><td class="nowrap">${x.event_date ? esc(fmtDay(x.event_date)) : '-'}</td><td>${esc(x.budget || '-')}</td><td>${esc(x.message || '-')}</td><td>${x.status === 'new' ? `<div class="rc-act">${button('Mark handled', `data-done="${esc(x.id)}"`)}</div>` : '<span class="st confirmed">handled</span>'}</td></tr>`).join('') : '<tr><td colspan="9">No enquiries yet.</td></tr>';
  }

  function download() {
    /* a leading = + - @ would run as a formula in Excel, so it is written as plain text */
    const cell = v => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; };
    const rows = tab === 'bookings'
      ? [['Date', 'Time', 'Name', 'Phone', 'Email', 'People', 'Seating', 'Occasion', 'Event', 'Notes', 'Status', 'Booked on'],
        ...shownBookings().map(b => [b.booking_date, fmtTime(b.booking_time), b.name, b.phone, b.email, b.party_size, b.floor_pref, b.occasion, b.events && b.events.title, b.notes, b.status, fmtStamp(b.created_at)])]
      : [['Received', 'Name', 'Phone', 'Email', 'Event', 'People', 'Date wanted', 'Budget', 'Message', 'Status'],
        ...shownEnquiries().map(x => [fmtStamp(x.created_at), x.name, x.phone, x.email, x.event_type, x.guests, x.event_date, x.budget, x.message, x.status])];
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\ufeff' + rows.map(r => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
    a.download = `romeo-lane-${tab}-${today()}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  async function show(session) {
    clearInterval(timer);
    let staff = false;
    if (session) { const { data, error } = await sb.rpc('is_staff'); staff = !error && data === true; }
    if (session && !staff) { await sb.auth.signOut(); $('#err').textContent = 'This account does not have reception access.'; }
    $('#gate').hidden = staff; $('#app').hidden = !staff; $('#who').hidden = !staff;
    if (!staff) { bookings = []; enquiries = []; $('#rows').innerHTML = ''; return; }
    $('#email').textContent = session.user.email;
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
  $('#tabs').addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (!b) return; tab = b.dataset.tab; $$('[data-tab]').forEach(x => x.setAttribute('aria-pressed', String(x === b))); draw(); });
  $('#when').addEventListener('click', e => { const b = e.target.closest('[data-when]'); if (!b) return; when = b.dataset.when; $('#day').value = ''; $$('[data-when]').forEach(x => x.setAttribute('aria-pressed', String(x === b))); draw(); });
  $('#day').addEventListener('change', () => { $$('[data-when]').forEach(x => x.setAttribute('aria-pressed', String(!$('#day').value && x.dataset.when === when))); draw(); });
  $('#q').addEventListener('input', draw);
  $('#reload').addEventListener('click', load);
  $('#csv').addEventListener('click', download);
  $('#print').addEventListener('click', () => window.print());
  $('#rows').addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.status === 'cancelled' && !confirm('Cancel this booking?')) return;
    b.disabled = true;
    const { error } = b.dataset.done
      ? await sb.rpc('staff_mark_enquiry_handled', { p_id: b.dataset.done })
      : await sb.rpc('staff_set_booking_status', { p_id: b.dataset.id, p_status: b.dataset.status });
    if (error) alert('Could not save the change. Please try again.');
    load();
  });

  sb.auth.getSession().then(({ data }) => show(data.session));
})();
