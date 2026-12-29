/* The owner's sections of the admin dashboard: events, gallery photos, and settings (booking limits, blackout dates).
   Only owner accounts can change these; the database enforces that. */
(() => {
  'use strict';
  const $ = s => document.querySelector(s);
  const $$ = s => [...document.querySelectorAll(s)];
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const C = window.RL_CONFIG;
  const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
  const fmtDay = d => new Date(d + 'T12:00:00Z').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  const fmtTime = t => { const [h, m] = t.split(':').map(Number); return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`; };
  const fmtStamp = s => new Date(s).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });
  const pub = p => `${C.url}/storage/v1/object/public/gallery/${p}`;
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
  /* event times are typed and shown as Patna time (IST) */
  const toLocal = iso => iso ? new Date(new Date(iso).getTime() + 5.5 * 36e5).toISOString().slice(0, 16) : '';
  const fromLocal = v => v ? new Date(Date.parse(v + ':00Z') - 5.5 * 36e5).toISOString() : null;

  let sb = null, tab = 'limits', events = [], photos = [], editing = null;

  const say = (id, msg, bad) => { const el = $(id); el.textContent = msg || ''; el.classList.toggle('bad', !!bad); };
  const failed = id => say(id, 'Could not save. Check the internet connection and try again.', true);
  const list = (id, items, empty) => { $(id).innerHTML = items.length ? items.join('') : `<p class="empty">${empty}</p>`; };
  const item = (title, sub, actions) => `<div class="item"><div><strong>${title}</strong><span class="muted small">${sub}</span></div><div class="item-act">${actions}</div></div>`;
  const remove = data => `<button type="button" class="link danger" ${data}>Delete</button>`;

  /* ---------- booking limits (always counted in guests) ---------- */
  const share = (capacity, percent) => Math.floor(capacity * percent / 100);
  const showResult = () => { $('#capResult').textContent = `Online bookings: ${share(+$('#capDay').value, +$('#capWeekday').value)} guests on a weekday (Mon to Fri), ${share(+$('#capDay').value, +$('#capWeekend').value)} at the weekend (Sat and Sun).`; };
  /* dates in a row with the same limit are shown, and deleted, as one period */
  function periods(rows, same) {
    const out = [];
    rows.forEach(r => {
      const last = out.find(p => same(p.row, r) && nextDay(p.to) === r.day);
      if (last) { last.to = r.day; last.days++; } else out.push({ row: r, from: r.day, to: r.day, days: 1 });
    });
    return out;
  }
  const periodName = p => p.days > 1 ? `${fmtDay(p.from)} to ${fmtDay(p.to)}` : fmtDay(p.from);
  async function loadLimits() {
    const t = today();
    const [st, days, slots] = await Promise.all([
      sb.from('settings').select('key,value').in('key', ['default_daily_cap', 'weekday_percent', 'weekend_percent', 'default_slot_cap']),
      sb.from('booking_caps').select('*').gte('day', t).order('day'),
      sb.from('slot_caps').select('*').gte('day', t).order('day').order('slot')]);
    if (st.error || days.error || slots.error) { say('#limitMsg', 'Could not load the limits.', true); return; }
    const S = Object.fromEntries(st.data.map(r => [r.key, r.value]));
    $('#capDay').value = S.default_daily_cap ?? 180;
    $('#capWeekday').value = S.weekday_percent ?? 70;
    $('#capWeekend').value = S.weekend_percent ?? 50;
    $('#capSlot').value = S.default_slot_cap ?? '';
    showResult();
    const special = [
      ...periods(days.data, (a, b) => a.max_bookings === b.max_bookings).map(p => ({ k: p.from, html: item(esc(periodName(p)),
        `${p.days > 1 ? p.days + ' days · ' : ''}Whole day: ${p.row.max_bookings} guests`, remove(`data-del="day" data-from="${esc(p.from)}" data-to="${esc(p.to)}"`)) })),
      ...periods(slots.data, (a, b) => a.slot === b.slot && a.max_count === b.max_count).map(p => ({ k: p.from + p.row.slot, html: item(esc(periodName(p)),
        `${p.days > 1 ? p.days + ' days · ' : ''}${esc(fmtTime(p.row.slot))}: ${p.row.max_count} guests`, remove(`data-del="slot" data-from="${esc(p.from)}" data-to="${esc(p.to)}" data-slot="${esc(p.row.slot)}"`)) }))
    ].sort((a, b) => a.k.localeCompare(b.k)).map(x => x.html);
    list('#specialList', special, 'No special limits. Every day uses the normal limit above.');
  }

  /* ---------- blackout dates ---------- */
  const nextDay = d => new Date(Date.parse(d + 'T12:00:00Z') + 864e5).toISOString().slice(0, 10);
  const daysFrom = (from, to) => { const out = []; for (let d = from; d <= to && out.length <= 366; d = nextDay(d)) out.push(d); return out; };
  async function loadClosed() {
    const { data, error } = await sb.from('blackout_dates').select('*').gte('day', today()).order('day');
    if (error) { say('#closedMsg', 'Could not load the dates.', true); return; }
    /* days in a row with the same reason are shown as one period */
    const periods = [];
    data.forEach(r => {
      const last = periods[periods.length - 1];
      if (last && nextDay(last.to) === r.day && (last.reason || '') === (r.reason || '')) { last.to = r.day; last.days++; }
      else periods.push({ from: r.day, to: r.day, reason: r.reason, days: 1 });
    });
    list('#closedList', periods.map(p => item(
      esc(p.days > 1 ? `${fmtDay(p.from)} to ${fmtDay(p.to)}` : fmtDay(p.from)),
      esc(`${p.days > 1 ? p.days + ' days · ' : ''}${p.reason || 'Closed for bookings'}`),
      remove(`data-del="closed" data-from="${esc(p.from)}" data-to="${esc(p.to)}"`))), 'No blackout dates. Bookings are open every day.');
  }

  /* ---------- events ---------- */
  async function loadEvents() {
    const { data, error } = await sb.from('events').select('*').order('starts_at', { ascending: false, nullsFirst: true });
    if (error) { say('#eventMsg', 'Could not load events.', true); return; }
    events = data;
    list('#eventList', data.map(e => item(esc(e.title),
      `${e.kind === 'offer' ? 'Offer' : 'Event'}${e.starts_at ? ' · ' + esc(fmtStamp(e.starts_at)) : ''}${e.published ? '' : ' · Hidden from website'}`,
      `<button type="button" class="link" data-edit="${esc(e.id)}">Edit</button>${remove(`data-del="event" data-id="${esc(e.id)}"`)}`)), 'No events yet.');
  }
  function eventForm(e) {
    editing = e || null;
    const f = $('#eventForm');
    f.reset(); f.hidden = false; $('#newEvent').hidden = true; say('#eventMsg', '');
    $('#eventHeading').textContent = e ? 'Edit event' : 'New event';
    $('#evKind').value = e ? e.kind : 'event';
    $('#evTitle').value = e ? e.title : '';
    $('#evDesc').value = (e && e.description) || '';
    $('#evStart').value = e ? toLocal(e.starts_at) : '';
    $('#evEnd').value = e ? toLocal(e.ends_at) : '';
    $('#evShow').checked = e ? e.published : true;
    f.scrollIntoView({ block: 'nearest' });
  }
  const closeEventForm = () => { editing = null; $('#eventForm').hidden = true; $('#newEvent').hidden = false; };

  /* ---------- gallery photos ---------- */
  async function compress(file, max, q) {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const w = Math.round(bmp.width * k), h = Math.round(bmp.height * k);
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    cv.getContext('2d').drawImage(bmp, 0, 0, w, h);
    let type = 'image/webp';
    let blob = await new Promise(r => cv.toBlob(r, type, q));
    if (!blob || blob.type !== type) { type = 'image/jpeg'; blob = await new Promise(r => cv.toBlob(r, type, q)); }
    return { blob, w, h, ext: type === 'image/webp' ? 'webp' : 'jpg', type };
  }
  async function loadPhotos() {
    const { data, error } = await sb.from('gallery_photos').select('*').order('created_at', { ascending: false });
    if (error) { say('#photoMsg', 'Could not load photos.', true); return; }
    photos = data;
    list('#photoList', data.map(p => `<figure><img src="${esc(pub(p.path.replace(/^full\//, 'thumb/')))}" alt="${esc(p.caption || '')}" loading="lazy"><figcaption><span>${esc(p.category)}${p.caption ? ' · ' + esc(p.caption) : ''}</span>${remove(`data-del="photo" data-id="${esc(p.id)}"`)}</figcaption></figure>`), 'No uploaded photos yet.');
  }
  async function upload(file, category, caption) {
    const full = await compress(file, 1600, .8), thumb = await compress(file, 640, .75), id = uid();
    const paths = [`full/${id}.${full.ext}`, `thumb/${id}.${full.ext}`];
    const opts = x => ({ contentType: x.type, cacheControl: '31536000' });
    try {
      for (const [i, x] of [full, thumb].entries()) { const r = await sb.storage.from('gallery').upload(paths[i], x.blob, opts(x)); if (r.error) throw r.error; }
      const r = await sb.from('gallery_photos').insert({ path: paths[0], caption, category, width: thumb.w, height: thumb.h }); if (r.error) throw r.error;
    } catch (err) { await sb.storage.from('gallery').remove(paths); throw err; }
  }

  /* ---------- tabs ---------- */
  const LOADERS = { limits: loadLimits, closed: loadClosed };
  let view = 'settings';
  /* next is a menu section (events, gallery, settings) or a tab inside settings; nothing means reload */
  function show(next) {
    if (next in LOADERS) { view = 'settings'; tab = next; } else view = next || view;
    if (view === 'events') { loadEvents(); return; }
    if (view === 'gallery') { loadPhotos(); return; }
    $$('[data-set]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.set === tab)));
    Object.keys(LOADERS).forEach(k => { $('#s-' + k).hidden = k !== tab; });
    LOADERS[tab]();
  }

  function wire() {
    $('#setTabs').addEventListener('click', e => { const b = e.target.closest('[data-set]'); if (b) show(b.dataset.set); });
    /* the same times guests can book, every hour and a half */
    for (let m = 12 * 60; m <= 22.5 * 60; m += 90) { const v = `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`; $('#spTime').add(new Option(fmtTime(v), v)); }
    $('#spDay').min = $('#spEnd').min = $('#clDay').min = $('#clEnd').min = today();
    $('#spDay').addEventListener('change', () => { $('#spEnd').min = $('#spDay').value || today(); });
    ['#capDay', '#capWeekday', '#capWeekend'].forEach(id => $(id).addEventListener('input', showResult));

    $('#limitForm').addEventListener('submit', async e => {
      e.preventDefault(); say('#limitMsg', '');
      const slot = $('#capSlot').value.trim();
      const { error } = await sb.from('settings').upsert([
        { key: 'cap_unit', value: 'guests' },
        { key: 'default_daily_cap', value: Number($('#capDay').value) },
        { key: 'weekday_percent', value: Number($('#capWeekday').value) },
        { key: 'weekend_percent', value: Number($('#capWeekend').value) },
        { key: 'default_slot_cap', value: slot === '' ? null : Number(slot) }]);
      if (error) { failed('#limitMsg'); return; }
      say('#limitMsg', 'Saved.'); loadLimits();
    });
    $('#specialForm').addEventListener('submit', async e => {
      e.preventDefault(); say('#specialMsg', '');
      const from = $('#spDay').value, to = $('#spEnd').value || from, slot = $('#spTime').value, max = Number($('#spMax').value);
      if (!from) { say('#specialMsg', 'Choose the first date.', true); return; }
      if (to < from) { say('#specialMsg', 'The last date is before the first date.', true); return; }
      const days = daysFrom(from, to);
      if (days.length > 366) { say('#specialMsg', 'Change one year at most at a time.', true); return; }
      const btn = $('#spSave'); btn.disabled = true;
      const { error } = slot
        ? await sb.from('slot_caps').upsert(days.map(day => ({ day, slot, max_count: max })))
        : await sb.from('booking_caps').upsert(days.map(day => ({ day, max_bookings: max })));
      btn.disabled = false;
      if (error) { failed('#specialMsg'); return; }
      e.target.reset(); say('#specialMsg', `Saved for ${days.length} ${days.length === 1 ? 'day' : 'days'}.`); loadLimits();
    });

    $('#clDay').addEventListener('change', () => { $('#clEnd').min = $('#clDay').value || today(); });
    $('#closedForm').addEventListener('submit', async e => {
      e.preventDefault();
      say('#closedMsg', '');
      const from = $('#clDay').value, to = $('#clEnd').value || from, reason = $('#clWhy').value.trim() || null;
      if (!from) { say('#closedMsg', 'Choose the first date.', true); return; }
      if (to < from) { say('#closedMsg', 'The last date is before the first date.', true); return; }
      const days = daysFrom(from, to);
      if (days.length > 366) { say('#closedMsg', 'Close one year at most at a time.', true); return; }
      const btn = $('#clSave'); btn.disabled = true;
      /* closing does not cancel bookings already made, so say how many there are */
      const made = await sb.from('bookings').select('id').gte('booking_date', from).lte('booking_date', to).neq('status', 'cancelled');
      const n = (made.data || []).length;
      if (n && !confirm(`${n} ${n === 1 ? 'booking is' : 'bookings are'} already made in these dates. Closing does not cancel ${n === 1 ? 'it' : 'them'}, so please contact the guests. Close the dates?`)) { btn.disabled = false; return; }
      const { error } = await sb.from('blackout_dates').upsert(days.map(day => ({ day, reason })));
      btn.disabled = false;
      if (error) { failed('#closedMsg'); return; }
      e.target.reset(); say('#closedMsg', `Saved. No one can book ${days.length === 1 ? 'that day' : `these ${days.length} days`}.`); loadClosed();
    });

    $('#newEvent').addEventListener('click', () => eventForm(null));
    $('#evCancel').addEventListener('click', closeEventForm);
    $('#eventForm').addEventListener('submit', async e => {
      e.preventDefault();
      const title = $('#evTitle').value.trim(), starts = fromLocal($('#evStart').value), ends = fromLocal($('#evEnd').value);
      if (!title) { say('#eventMsg', 'Add a title.', true); return; }
      if (starts && ends && ends < starts) { say('#eventMsg', 'The end time is before the start time.', true); return; }
      const btn = $('#evSave'); btn.disabled = true;
      const row = { kind: $('#evKind').value, title, description: $('#evDesc').value.trim() || null, starts_at: starts, ends_at: ends, published: $('#evShow').checked };
      try {
        const file = $('#evImg').files[0], old = editing && editing.image_path;
        if (file) {
          const c = await compress(file, 1400, .8), path = `events/${uid()}.${c.ext}`;
          const up = await sb.storage.from('gallery').upload(path, c.blob, { contentType: c.type, cacheControl: '31536000' });
          if (up.error) throw up.error;
          row.image_path = path;
        }
        const { error } = editing ? await sb.from('events').update(row).eq('id', editing.id) : await sb.from('events').insert(row);
        if (error) throw error;
        if (file && old) await sb.storage.from('gallery').remove([old]);
        closeEventForm(); say('#eventMsg', 'Saved.'); loadEvents();
      } catch (_) { failed('#eventMsg'); }
      btn.disabled = false;
    });

    $('#photoForm').addEventListener('submit', async e => {
      e.preventDefault();
      const files = [...$('#phFiles').files], caption = $('#phCap').value.trim(), category = $('#phCat').value;
      if (!files.length) { say('#photoMsg', 'Choose at least one photo.', true); return; }
      if (!caption) { say('#photoMsg', 'Add a short description of the photos.', true); return; }
      const btn = $('#phSave'); btn.disabled = true;
      let done = 0; const bad = [];
      for (const f of files) {
        say('#photoMsg', `Uploading ${done + bad.length + 1} of ${files.length}…`);
        try { await upload(f, category, caption); done++; } catch (_) { bad.push(f.name); }
      }
      btn.disabled = false; e.target.reset();
      say('#photoMsg', (done ? `Uploaded ${done} ${done === 1 ? 'photo' : 'photos'}. ` : '') + (bad.length ? `Could not upload: ${bad.join(', ')}. Use JPG or PNG photos.` : ''), bad.length > 0);
      loadPhotos();
    });

    $('.content').addEventListener('click', async e => {
      const edit = e.target.closest('[data-edit]');
      if (edit) { eventForm(events.find(x => x.id === edit.dataset.edit)); return; }
      const b = e.target.closest('[data-del]');
      if (!b) return;
      const { del, slot, id, from, to } = b.dataset;
      const what = { day: 'this special limit', slot: 'this special limit', closed: from === to ? 'this blackout date' : 'this whole closed period', event: 'this event', photo: 'this photo' }[del];
      if (!confirm(`Delete ${what}?`)) return;
      let r, files = [];
      if (del === 'day') r = await sb.from('booking_caps').delete().gte('day', from).lte('day', to);
      if (del === 'slot') r = await sb.from('slot_caps').delete().eq('slot', slot).gte('day', from).lte('day', to);
      if (del === 'closed') r = await sb.from('blackout_dates').delete().gte('day', from).lte('day', to);
      if (del === 'event') { const x = events.find(v => v.id === id); if (x && x.image_path) files = [x.image_path]; r = await sb.from('events').delete().eq('id', id); }
      if (del === 'photo') { const x = photos.find(v => v.id === id); if (x) files = [x.path, x.path.replace(/^full\//, 'thumb/')]; r = await sb.from('gallery_photos').delete().eq('id', id); }
      if (r.error) { alert('Could not delete. Please try again.'); return; }
      if (files.length) await sb.storage.from('gallery').remove(files);
      show();
    });
  }

  window.RLsettings = {
    start(client) { if (!sb) { sb = client; wire(); } },
    show
  };
})();
