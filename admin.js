/* Owner dashboard. Access is enforced by row-level security in the database; this page only presents it. */
(() => {
  'use strict';
  const { $, $$, esc } = window.RL;
  const A = window.RLauth, C = window.RL_CONFIG;
  const gate = $('#gate'), app = $('#app');
  const istToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
  const fmtDate = d => new Date(d + 'T12:00:00Z').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
  const fmtTime = t => { const [h, m] = t.split(':').map(Number); return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`; };
  const pub = p => `${C.url}/storage/v1/object/public/gallery/${p}`;
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
  const sb = A.sb;

  /* ----- resize and compress an image in the browser ----- */
  async function compress(file, max, q) {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const w = Math.round(bmp.width * k), h = Math.round(bmp.height * k);
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    cv.getContext('2d').drawImage(bmp, 0, 0, w, h);
    let type = 'image/webp';
    let blob = await new Promise(r => cv.toBlob(r, type, q));
    if (!blob || blob.type !== 'image/webp') { type = 'image/jpeg'; blob = await new Promise(r => cv.toBlob(r, type, q)); }
    return { blob, w, h, ext: type === 'image/webp' ? 'webp' : 'jpg', type };
  }

  (async () => {
    if (!sb) { gate.innerHTML = '<p class="err">The dashboard is unavailable right now.</p>'; return; }
    const user = await A.requireUser('admin.html'); if (!user) return;
    if (!(await A.isOwner())) { gate.innerHTML = '<h1 class="big">No access.</h1><p class="lead">This account is not set up as the owner. <a class="ul" href="account.html">Go to your account</a>.</p>'; return; }
    gate.hidden = true; app.hidden = false;
    $('#out').addEventListener('click', async () => { await sb.auth.signOut(); location.href = 'index.html'; });

    /* tabs */
    const loaders = { overview: loadOverview, bookings: loadBookings, cap: loadCap, events: loadEvents, gallery: loadGallery, enq: loadEnq, set: loadSettings };
    $('#adTabs').addEventListener('click', e => {
      const b = e.target.closest('button[data-t]'); if (!b) return;
      $$('#adTabs button').forEach(x => x.setAttribute('aria-selected', String(x === b)));
      $$('[data-p]').forEach(p => p.hidden = p.dataset.p !== b.dataset.t);
      loaders[b.dataset.t]();
    });

    /* ===== bookings ===== */
    let bookings = [];
    async function loadBookings() {
      const { data, error } = await sb.from('bookings').select('*, events(title)').order('booking_date', { ascending: true }).order('booking_time', { ascending: true }).limit(1000);
      if (error) { $('#bkList').innerHTML = '<p class="err">Could not load bookings.</p>'; return; }
      bookings = data; drawBookings();
    }
    function drawBookings() {
      const f = $('#bkFilter').value, q = $('#bkSearch').value.trim().toLowerCase(), t = istToday();
      let rows = bookings.filter(b => ({ upcoming: b.booking_date >= t && b.status !== 'cancelled', today: b.booking_date === t && b.status !== 'cancelled', pending: b.status === 'pending' && b.booking_date >= t, cancelled: b.status === 'cancelled', all: true }[f]));
      if (q) rows = rows.filter(b => b.name.toLowerCase().includes(q) || b.phone.replace(/\D/g, '').includes(q.replace(/\D/g, '') || '§'));
      if (f === 'cancelled' || f === 'all') rows = rows.slice().reverse();
      $('#bkCount').textContent = `${rows.length} ${rows.length === 1 ? 'booking' : 'bookings'}`;
      $('#bkList').innerHTML = rows.length ? rows.map(b => `<article class="bk"><div><b>${esc(fmtDate(b.booking_date))}, ${esc(fmtTime(b.booking_time))}</b><p><strong>${esc(b.name)}</strong> · ${b.party_size} ${b.party_size === 1 ? 'guest' : 'guests'} · ${esc(b.floor_pref)}${b.occasion ? ' · ' + esc(b.occasion) : ''}${b.events && b.events.title ? ' · Event: ' + esc(b.events.title) : ''}</p><p><a class="ul" href="tel:${esc(b.phone)}">${esc(b.phone)}</a>${b.email ? ' · <a class="ul" href="mailto:' + esc(b.email) + '">' + esc(b.email) + '</a>' : ''}${b.user_id ? ' · account' : ' · guest'}</p>${b.notes ? `<p class="note">“${esc(b.notes)}”</p>` : ''}</div><div class="bk-r"><span class="st ${esc(b.status)}">${esc(b.status)}</span>${b.status === 'pending' ? `<button class="btn btn-solid btn-sm" data-bk="confirmed" data-id="${esc(b.id)}" type="button">Confirm</button>` : ''}${b.status !== 'cancelled' ? `<button class="btn btn-line btn-sm" data-bk="cancelled" data-id="${esc(b.id)}" type="button">Cancel</button>` : `<button class="btn btn-line btn-sm" data-bk="pending" data-id="${esc(b.id)}" type="button">Restore</button>`}</div></article>`).join('') : '<p class="hint">Nothing here.</p>';
    }
    $('#bkList').addEventListener('click', async e => {
      const b = e.target.closest('[data-bk]'); if (!b) return;
      if (b.dataset.bk === 'cancelled' && !confirm('Cancel this booking?')) return;
      b.disabled = true;
      const { error } = await sb.from('bookings').update({ status: b.dataset.bk }).eq('id', b.dataset.id);
      if (error) alert('Could not update: ' + error.message);
      loadBookings();
    });
    ['bkFilter', 'bkSearch'].forEach(id => $('#' + id).addEventListener('input', drawBookings));
    $('#bkRefresh').addEventListener('click', loadBookings);
    setInterval(() => { if (!document.hidden && !$('[data-p=bookings]').hidden) loadBookings(); }, 60000);

    /* ===== limits, blackout dates, slot caps ===== */
    const SLOTS = []; for (let t = 12; t <= 22.5; t += .5) { const h = Math.floor(t), m = (t - h) * 60; SLOTS.push(`${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`); }
    const slotLabel = t => { const [h, m] = t.split(':').map(Number); return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`; };
    let cfg = { unit: 'tables', day: 30, slot: null }, openDay = null;
    async function loadCap() {
      const t = istToday(), end = new Date(Date.parse(t + 'T12:00:00Z') + 29 * 864e5).toISOString().slice(0, 10);
      const [st, caps, bk, sc, bo] = await Promise.all([
        sb.from('settings').select('key,value').in('key', ['default_daily_cap', 'cap_unit', 'default_slot_cap']),
        sb.from('booking_caps').select('*').gte('day', t).lte('day', end),
        sb.from('bookings').select('booking_date,booking_time,party_size,status').gte('booking_date', t).lte('booking_date', end).neq('status', 'cancelled'),
        sb.from('slot_caps').select('*').gte('day', t).lte('day', end),
        sb.from('blackout_dates').select('*').gte('day', t).order('day')]);
      const S = Object.fromEntries((st.data || []).map(r => [r.key, r.value]));
      cfg = { unit: S.cap_unit === 'guests' ? 'guests' : 'tables', day: S.default_daily_cap != null ? Number(S.default_daily_cap) : 30, slot: S.default_slot_cap == null ? null : Number(S.default_slot_cap) };
      $('#capUnit').value = cfg.unit; $('#capDefault').value = cfg.day; $('#slotDefault').value = cfg.slot == null ? '' : cfg.slot;
      const dayOver = Object.fromEntries((caps.data || []).map(r => [r.day, r.max_bookings]));
      const slotOver = {}; (sc.data || []).forEach(r => slotOver[r.day + ' ' + r.slot.slice(0, 5)] = r.max_count);
      const add = r => cfg.unit === 'guests' ? r.party_size : 1;
      const dayUsed = {}, slotUsed = {};
      (bk.data || []).forEach(r => { dayUsed[r.booking_date] = (dayUsed[r.booking_date] || 0) + add(r); const k = r.booking_date + ' ' + r.booking_time.slice(0, 5); slotUsed[k] = (slotUsed[k] || 0) + add(r); });
      const closedDays = new Set((bo.data || []).map(r => r.day));
      $('#boList').innerHTML = (bo.data || []).length ? bo.data.map(r => `<div class="bo"><span><b>${esc(fmtDate(r.day))}</b>${r.reason ? ' · ' + esc(r.reason) : ''}</span><button class="btn btn-line btn-sm" data-bodel="${esc(r.day)}" type="button">Remove</button></div>`).join('') : '<p class="hint">No blackout dates.</p>';
      const unit = cfg.unit === 'guests' ? 'guests' : 'tables';
      let html = '';
      for (let i = 0; i < 30; i++) {
        const d = new Date(Date.parse(t + 'T12:00:00Z') + i * 864e5).toISOString().slice(0, 10);
        const cap = dayOver[d] ?? cfg.day, n = dayUsed[d] || 0, closedD = closedDays.has(d), full = !closedD && n >= cap;
        html += `<div class="cap-day${full || closedD ? ' full' : ''}"><div class="cap-row"><span class="cd">${esc(fmtDate(d))}</span><span class="bar" aria-hidden="true"><i style="width:${cap ? Math.min(100, n / cap * 100) : 100}%"></i></span><span class="cn">${closedD ? 'closed' : `${n} / ${cap} ${unit}${full ? ' · full' : ''}`}</span><input type="number" min="0" max="1000" value="${dayOver[d] ?? ''}" placeholder="${cfg.day}" data-day="${d}" aria-label="Limit for ${esc(fmtDate(d))}"><button class="btn btn-line btn-sm" data-slots="${d}" type="button" aria-expanded="${openDay === d}">Time slots</button></div>`;
        if (openDay === d) {
          html += '<div class="slot-grid">' + SLOTS.map(sl => { const k = d + ' ' + sl, over = slotOver[k], c = over ?? cfg.slot, u = slotUsed[k] || 0, f = c != null && u >= c; return `<label class="sl${f ? ' full' : ''}"><span>${slotLabel(sl)}</span><small>${u}${c != null ? ' / ' + c : ''}</small><input type="number" min="0" max="1000" value="${over ?? ''}" placeholder="${cfg.slot ?? '–'}" data-sday="${d}" data-slot="${sl}" aria-label="Limit for ${slotLabel(sl)} on ${esc(fmtDate(d))}"></label>`; }).join('') + '</div>';
        }
        html += '</div>';
      }
      $('#capList').innerHTML = html;
    }
    $('#capForm').addEventListener('submit', async e => {
      e.preventDefault();
      const day = parseInt($('#capDefault').value, 10), slotRaw = $('#slotDefault').value.trim(), slot = slotRaw === '' ? null : parseInt(slotRaw, 10);
      if (!(day >= 0 && day <= 1000) || (slot !== null && !(slot >= 0 && slot <= 1000))) { $('#capOk').textContent = 'Enter numbers from 0 to 1000.'; return; }
      const { error } = await sb.from('settings').upsert([{ key: 'default_daily_cap', value: day }, { key: 'cap_unit', value: $('#capUnit').value }, { key: 'default_slot_cap', value: slot }]);
      $('#capOk').textContent = error ? 'Could not save.' : 'Saved.'; if (!error) loadCap();
    });
    $('#capList').addEventListener('change', async e => {
      const di = e.target.closest('input[data-day]'), si = e.target.closest('input[data-sday]');
      if (di) {
        const day = di.dataset.day, raw = di.value.trim();
        const { error } = raw === '' ? await sb.from('booking_caps').delete().eq('day', day) : await sb.from('booking_caps').upsert({ day, max_bookings: Math.max(0, Math.min(1000, parseInt(raw, 10) || 0)) });
        if (error) alert('Could not save: ' + error.message);
      }
      if (si) {
        const day = si.dataset.sday, slot = si.dataset.slot, raw = si.value.trim();
        const { error } = raw === '' ? await sb.from('slot_caps').delete().eq('day', day).eq('slot', slot) : await sb.from('slot_caps').upsert({ day, slot, max_count: Math.max(0, Math.min(1000, parseInt(raw, 10) || 0)) });
        if (error) alert('Could not save: ' + error.message);
      }
      loadCap();
    });
    $('#capList').addEventListener('click', e => { const b = e.target.closest('[data-slots]'); if (!b) return; openDay = openDay === b.dataset.slots ? null : b.dataset.slots; loadCap(); });
    $('#boDay').min = istToday();
    $('#boForm').addEventListener('submit', async e => {
      e.preventDefault(); const day = $('#boDay').value; if (!day) return;
      const { error } = await sb.from('blackout_dates').upsert({ day, reason: $('#boWhy').value.trim() || null });
      if (error) { alert('Could not save: ' + error.message); return; }
      $('#boDay').value = ''; $('#boWhy').value = ''; loadCap();
    });
    $('#boList').addEventListener('click', async e => { const b = e.target.closest('[data-bodel]'); if (!b) return; await sb.from('blackout_dates').delete().eq('day', b.dataset.bodel); loadCap(); });

    /* ===== overview ===== */
    async function loadOverview() {
      const t = istToday(), d14 = new Date(Date.parse(t + 'T12:00:00Z') - 13 * 864e5).toISOString().slice(0, 10), d30 = new Date(Date.parse(t + 'T12:00:00Z') - 29 * 864e5).toISOString().slice(0, 10);
      const [today, made, views, pend] = await Promise.all([
        sb.from('bookings').select('*, events(title)').eq('booking_date', t).neq('status', 'cancelled').order('booking_time'),
        sb.from('bookings').select('created_at').gte('created_at', d30 + 'T00:00:00+05:30'),
        sb.from('page_views').select('day,path,views,visits').gte('day', d30),
        sb.from('bookings').select('id', { count: 'exact', head: true }).eq('status', 'pending').gte('booking_date', t)]);
      const tb = today.data || [], guests = tb.reduce((a, r) => a + r.party_size, 0);
      const ist = iso => new Date(new Date(iso).getTime() + 5.5 * 36e5).toISOString().slice(0, 10);
      const byDayB = {}; (made.data || []).forEach(r => { const d = ist(r.created_at); byDayB[d] = (byDayB[d] || 0) + 1; });
      const byDayV = {}, pages = {}; (views.data || []).forEach(r => { byDayV[r.day] = (byDayV[r.day] || 0) + r.visits; pages[r.path] = (pages[r.path] || 0) + r.views; });
      const sum = (o, from) => Object.entries(o).filter(([d]) => d >= from).reduce((a, [, v]) => a + v, 0);
      const d7 = new Date(Date.parse(t + 'T12:00:00Z') - 6 * 864e5).toISOString().slice(0, 10);
      const v7 = sum(byDayV, d7), b7 = sum(byDayB, d7), v30 = sum(byDayV, d30), b30 = sum(byDayB, d30);
      const stat = (n, l, sub) => `<div class="stat"><b>${n}</b><span>${l}</span>${sub ? `<small>${sub}</small>` : ''}</div>`;
      $('#stats').innerHTML = stat(tb.length, "Today's bookings", `${guests} ${guests === 1 ? 'guest' : 'guests'}`) + stat(pend.count || 0, 'Waiting for confirmation', 'upcoming') + stat(v7, 'Visits, 7 days', `${v30} in 30 days`) + stat(b7, 'Bookings made, 7 days', `${b30} in 30 days${v30 ? ' · ' + (b30 / v30 * 100).toFixed(1) + '% of visits' : ''}`);
      $('#todayList').innerHTML = tb.length ? tb.map(b => `<article class="bk"><div><b>${esc(fmtTime(b.booking_time))}</b><p><strong>${esc(b.name)}</strong> · ${b.party_size} ${b.party_size === 1 ? 'guest' : 'guests'} · ${esc(b.floor_pref)}${b.events && b.events.title ? ' · ' + esc(b.events.title) : ''}</p><p><a class="ul" href="tel:${esc(b.phone)}">${esc(b.phone)}</a></p>${b.notes ? `<p class="note">“${esc(b.notes)}”</p>` : ''}</div><div class="bk-r"><span class="st ${esc(b.status)}">${esc(b.status)}</span>${b.status === 'pending' ? `<button class="btn btn-solid btn-sm" data-bk="confirmed" data-id="${esc(b.id)}" type="button">Confirm</button>` : ''}<button class="btn btn-line btn-sm" data-bk="cancelled" data-id="${esc(b.id)}" type="button">Cancel</button></div></article>`).join('') : '<p class="hint">No bookings for today.</p>';
      const days = Array.from({ length: 14 }, (_, i) => new Date(Date.parse(d14 + 'T12:00:00Z') + i * 864e5).toISOString().slice(0, 10));
      const mx = Math.max(1, ...days.map(d => Math.max(byDayV[d] || 0, byDayB[d] || 0)));
      $('#chart').innerHTML = days.map(d => `<div class="col" title="${esc(fmtDate(d))}: ${byDayV[d] || 0} visits, ${byDayB[d] || 0} bookings made"><div class="bars"><i class="v" style="height:${(byDayV[d] || 0) / mx * 100}%"></i><i class="b" style="height:${(byDayB[d] || 0) / mx * 100}%"></i></div><span>${new Date(d + 'T12:00:00Z').getUTCDate()}</span></div>`).join('');
      const top = Object.entries(pages).sort((a, b) => b[1] - a[1]).slice(0, 8), tm = Math.max(1, ...top.map(x => x[1]));
      $('#topPages').innerHTML = top.length ? top.map(([p, n]) => `<div class="tp"><span>${esc(p === '/' ? 'Home' : p.slice(1).replace(/-/g, ' '))}</span><span class="bar"><i style="width:${n / tm * 100}%"></i></span><b>${n}</b></div>`).join('') : '<p class="hint">Visit counts will appear here once people start visiting the site.</p>';
    }
    $('#todayList').addEventListener('click', async e => {
      const b = e.target.closest('[data-bk]'); if (!b) return;
      if (b.dataset.bk === 'cancelled' && !confirm('Cancel this booking?')) return;
      b.disabled = true; const { error } = await sb.from('bookings').update({ status: b.dataset.bk }).eq('id', b.dataset.id);
      if (error) alert('Could not update: ' + error.message); loadOverview();
    });

    /* ===== events ===== */
    let editing = null, evRows = [];
    const toLocal = iso => { if (!iso) return ''; const d = new Date(new Date(iso).getTime() + 5.5 * 36e5); return d.toISOString().slice(0, 16); };
    const fromLocal = v => v ? new Date(Date.parse(v + ':00Z') - 5.5 * 36e5).toISOString() : null;   // times are Patna time (IST)
    async function loadEvents() {
      const { data, error } = await sb.from('events').select('*').order('starts_at', { ascending: false, nullsFirst: true });
      if (error) { $('#evList').innerHTML = '<p class="err">Could not load events.</p>'; return; }
      evRows = data;
      $('#evList').innerHTML = data.length ? data.map(e => `<article class="bk"><div><b>${esc(e.title)}</b><p>${e.kind === 'offer' ? 'Offer' : 'Event'}${e.starts_at ? ' · ' + esc(new Date(e.starts_at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' })) : ''}${e.published ? '' : ' · hidden'}</p></div><div class="bk-r"><button class="btn btn-line btn-sm" data-ed="${esc(e.id)}" type="button">Edit</button><button class="btn btn-line btn-sm" data-del="${esc(e.id)}" type="button">Delete</button></div></article>`).join('') : '<p class="hint">No events yet. Add one above.</p>';
    }
    function resetEv() { editing = null; $('#evForm').reset(); $('#evPub').checked = true; $('#evFormTitle').textContent = 'Add an event or offer'; $('#evCancel').hidden = true; $('#errEv').textContent = ''; }
    $('#evCancel').addEventListener('click', resetEv);
    $('#evList').addEventListener('click', async e => {
      const ed = e.target.closest('[data-ed]'), del = e.target.closest('[data-del]');
      if (ed) { const r = evRows.find(x => x.id === ed.dataset.ed); editing = r; $('#evKind').value = r.kind; $('#evTitle').value = r.title; $('#evDesc').value = r.description || ''; $('#evStart').value = toLocal(r.starts_at); $('#evEnd').value = toLocal(r.ends_at); $('#evPub').checked = r.published; $('#evFormTitle').textContent = 'Edit event'; $('#evCancel').hidden = false; $('#evForm').scrollIntoView({ behavior: 'smooth', block: 'center' }); }
      if (del && confirm('Delete this event?')) { const r = evRows.find(x => x.id === del.dataset.del); if (r && r.image_path) await sb.storage.from('gallery').remove([r.image_path]); await sb.from('events').delete().eq('id', del.dataset.del); loadEvents(); }
    });
    $('#evForm').addEventListener('submit', async e => {
      e.preventDefault(); $('#errEv').textContent = '';
      const title = $('#evTitle').value.trim(); if (!title) { $('#errEv').textContent = 'Add a title.'; return; }
      const btn = $('#evSave'); btn.disabled = true;
      const row = { kind: $('#evKind').value, title, description: $('#evDesc').value.trim() || null, starts_at: fromLocal($('#evStart').value), ends_at: fromLocal($('#evEnd').value), published: $('#evPub').checked };
      try {
        const f = $('#evImg').files[0];
        if (f) { const c = await compress(f, 1400, .8); const path = `events/${uid()}.${c.ext}`; const up = await sb.storage.from('gallery').upload(path, c.blob, { contentType: c.type, cacheControl: '31536000' }); if (up.error) throw up.error; if (editing && editing.image_path) await sb.storage.from('gallery').remove([editing.image_path]); row.image_path = path; }
        const { error } = editing ? await sb.from('events').update(row).eq('id', editing.id) : await sb.from('events').insert(row);
        if (error) throw error; resetEv(); loadEvents();
      } catch (err) { $('#errEv').textContent = 'Could not save: ' + (err.message || err); }
      btn.disabled = false;
    });

    /* ===== gallery ===== */
    async function loadGallery() {
      const { data, error } = await sb.from('gallery_photos').select('*').order('created_at', { ascending: false });
      if (error) { $('#gaList').innerHTML = '<p class="err">Could not load photos.</p>'; return; }
      $('#gaList').innerHTML = data.length ? data.map(p => `<figure class="gai"><img src="${esc(pub(p.path.replace(/^full\//, 'thumb/')))}" alt="${esc(p.caption || '')}" loading="lazy"><figcaption>${esc(p.category)}${p.caption ? ' · ' + esc(p.caption) : ''}</figcaption><button class="btn btn-line btn-sm" data-gdel="${esc(p.id)}" data-path="${esc(p.path)}" type="button">Delete</button></figure>`).join('') : '<p class="hint">No photos yet.</p>';
    }
    $('#gaList').addEventListener('click', async e => {
      const b = e.target.closest('[data-gdel]'); if (!b || !confirm('Delete this photo?')) return;
      await sb.storage.from('gallery').remove([b.dataset.path, b.dataset.path.replace(/^full\//, 'thumb/')]);
      await sb.from('gallery_photos').delete().eq('id', b.dataset.gdel); loadGallery();
    });
    $('#gaForm').addEventListener('submit', async e => {
      e.preventDefault(); $('#errGa').textContent = '';
      const files = [...$('#gaFiles').files]; if (!files.length) { $('#errGa').textContent = 'Choose at least one photo.'; return; }
      if (!$('#gaCap').value.trim()) { $('#errGa').textContent = 'Add a short description of the photo. It helps people using screen readers and helps the photo show up in search.'; return; }
      const btn = e.target.querySelector('button[type=submit]'); btn.disabled = true; let done = 0;
      for (const f of files) {
        try {
          $('#gaProg').textContent = `Uploading ${done + 1} of ${files.length}…`;
          const full = await compress(f, 1600, .8), th = await compress(f, 640, .75), id = uid();
          const p1 = `full/${id}.${full.ext}`, p2 = `thumb/${id}.${th.ext}`;
          if (th.ext !== full.ext) throw new Error('format mismatch');
          const u1 = await sb.storage.from('gallery').upload(p1, full.blob, { contentType: full.type, cacheControl: '31536000' }); if (u1.error) throw u1.error;
          const u2 = await sb.storage.from('gallery').upload(p2, th.blob, { contentType: th.type, cacheControl: '31536000' }); if (u2.error) throw u2.error;
          const ins = await sb.from('gallery_photos').insert({ path: p1, caption: $('#gaCap').value.trim() || null, category: $('#gaCat').value, width: th.w, height: th.h }); if (ins.error) throw ins.error;
          done++;
        } catch (err) { $('#errGa').textContent = `Could not upload ${f.name}: ${err.message || err}`; }
      }
      $('#gaProg').textContent = done ? `Uploaded ${done} ${done === 1 ? 'photo' : 'photos'}.` : ''; $('#gaFiles').value = ''; btn.disabled = false; loadGallery();
    });

    /* ===== enquiries ===== */
    async function loadEnq() {
      const { data, error } = await sb.from('enquiries').select('*').order('created_at', { ascending: false }).limit(300);
      if (error) { $('#enqList').innerHTML = '<p class="err">Could not load enquiries.</p>'; return; }
      const n = data.filter(x => x.status === 'new').length; $('#enqBadge').hidden = !n; $('#enqBadge').textContent = n;
      $('#enqList').innerHTML = data.length ? data.map(x => `<article class="bk"><div><b>${esc(x.event_type)} · ${x.guests} guests${x.event_date ? ' · ' + esc(fmtDate(x.event_date)) : ''}${x.budget ? ' · Budget ' + esc(x.budget) : ''}</b><p><strong>${esc(x.name)}</strong> · <a class="ul" href="tel:${esc(x.phone)}">${esc(x.phone)}</a>${x.email ? ' · <a class="ul" href="mailto:' + esc(x.email) + '">' + esc(x.email) + '</a>' : ''}</p>${x.message ? `<p class="note">“${esc(x.message)}”</p>` : ''}<p class="hint">${esc(new Date(x.created_at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' }))}</p></div><div class="bk-r"><span class="st ${x.status === 'new' ? 'pending' : 'confirmed'}">${esc(x.status)}</span>${x.status === 'new' ? `<button class="btn btn-solid btn-sm" data-eh="${esc(x.id)}" type="button">Mark handled</button>` : ''}<button class="btn btn-line btn-sm" data-edel="${esc(x.id)}" type="button">Delete</button></div></article>`).join('') : '<p class="hint">No enquiries yet.</p>';
    }
    $('#enqList').addEventListener('click', async e => {
      const h = e.target.closest('[data-eh]'), d = e.target.closest('[data-edel]');
      if (h) { await sb.from('enquiries').update({ status: 'handled' }).eq('id', h.dataset.eh); loadEnq(); }
      if (d && confirm('Delete this enquiry?')) { await sb.from('enquiries').delete().eq('id', d.dataset.edel); loadEnq(); }
    });

    /* ===== settings ===== */
    async function loadSettings() {
      const { data } = await sb.from('settings').select('value').eq('key', 'notify_email').maybeSingle();
      $('#setEmail').value = data ? data.value : '';
    }
    $('#setForm').addEventListener('submit', async e => {
      e.preventDefault(); const v = $('#setEmail').value.trim();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) { $('#setOk').textContent = 'Enter a valid email.'; return; }
      const { error } = await sb.from('settings').upsert({ key: 'notify_email', value: v });
      $('#setOk').textContent = error ? 'Could not save.' : 'Saved.';
    });

    loadOverview();
    sb.from('enquiries').select('id', { count: 'exact', head: true }).eq('status', 'new').then(({ count }) => { if (count) { $('#enqBadge').hidden = false; $('#enqBadge').textContent = count; } });
  })();
})();
