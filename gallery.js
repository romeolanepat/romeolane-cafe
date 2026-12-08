/* Public gallery with filter and viewer. Grid uses small thumbnails; the viewer loads the full photo. */
(() => {
  'use strict';
  const { $, esc } = window.RL;
  const A = window.RLauth, C = window.RL_CONFIG;
  const url = p => `${C.url}/storage/v1/object/public/gallery/${p}`;
  const thumb = p => p.replace(/^full\//, 'thumb/');
  let photos = [], shown = [], idx = 0;
  const cats = [['all', 'All'], ['food', 'Food'], ['interiors', 'Interiors'], ['events', 'Events']];
  const filter = $('#galFilter'), grid = $('#grid'), lb = $('#lb');
  cats.forEach(([k, label], i) => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'chip'; b.textContent = label; b.setAttribute('aria-pressed', String(i === 0));
    b.addEventListener('click', () => { $$('.chip', filter).forEach(c => c.setAttribute('aria-pressed', String(c === b))); draw(k); });
    filter.appendChild(b);
  });
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  function draw(cat) {
    shown = photos.filter(p => cat === 'all' || p.category === cat);
    if (!shown.length) { grid.innerHTML = '<p class="hint">' + (photos.length ? 'No photos in this category yet.' : 'Photos are coming soon.') + '</p>'; return; }
    grid.innerHTML = shown.map((p, i) => `<button type="button" class="gp" data-i="${i}" aria-label="${esc(p.caption || 'Open photo')}"><img src="${esc(url(thumb(p.path)))}" ${p.width && p.height ? `width="${p.width}" height="${p.height}"` : ''} alt="${esc(p.caption || '')}" loading="lazy" decoding="async"></button>`).join('');
  }
  function open(i) { idx = (i + shown.length) % shown.length; const p = shown[idx]; $('#lbImg').src = url(p.path); $('#lbImg').alt = p.caption || ''; $('#lbCap').textContent = p.caption || ''; if (!lb.open) lb.showModal(); }
  grid.addEventListener('click', e => { const b = e.target.closest('.gp'); if (b) open(+b.dataset.i); });
  $('#lbX').addEventListener('click', () => lb.close());
  $('#lbP').addEventListener('click', () => open(idx - 1));
  $('#lbN').addEventListener('click', () => open(idx + 1));
  lb.addEventListener('click', e => { if (e.target === lb) lb.close(); });
  lb.addEventListener('keydown', e => { if (e.key === 'ArrowRight') open(idx + 1); if (e.key === 'ArrowLeft') open(idx - 1); });
  (async () => {
    if (!A.sb) { grid.innerHTML = '<p class="hint">The gallery is unavailable right now.</p>'; return; }
    const { data, error } = await A.sb.from('gallery_photos').select('*').order('sort', { ascending: true }).order('created_at', { ascending: false });
    if (error) { grid.innerHTML = '<p class="err">Could not load photos.</p>'; return; }
    photos = data; draw('all');
  })();
})();
