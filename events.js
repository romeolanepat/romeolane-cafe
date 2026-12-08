/* Public events and offers. */
(() => {
  'use strict';
  const { $, esc } = window.RL;
  const A = window.RLauth, C = window.RL_CONFIG;
  const img = p => `${C.url}/storage/v1/object/public/gallery/${p}`;
  const fmt = iso => iso ? new Date(iso).toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' }) : '';
  const card = e => `<article class="ev" data-reveal>
    ${e.image_path ? `<img src="${esc(img(e.image_path))}" alt="${esc(e.title)}" loading="lazy" decoding="async">` : ''}
    <div class="ev-b"><span class="kick2">${e.kind === 'offer' ? 'Offer' : 'Event'}</span><h2>${esc(e.title)}</h2>${e.starts_at ? `<p class="when">${esc(fmt(e.starts_at))}${e.ends_at ? ' to ' + esc(fmt(e.ends_at)) : ''}</p>` : ''}${e.description ? `<p>${esc(e.description).replace(/\n/g, '<br>')}</p>` : ''}${e.starts_at ? `<a class="btn btn-solid btn-sm" href="reserve.html?event=${encodeURIComponent(e.id)}">Book this night</a>` : `<a class="btn btn-line btn-sm" href="reserve.html">Reserve a table</a>`}</div></article>`;
  (async () => {
    const up = $('#upcoming');
    if (!A.sb) { up.innerHTML = '<p class="hint">Events are unavailable right now.</p>'; return; }
    const { data, error } = await A.sb.from('events').select('*').eq('published', true).order('starts_at', { ascending: true, nullsFirst: false });
    if (error) { up.innerHTML = '<p class="err">Could not load events.</p>'; return; }
    const now = Date.now() - 6 * 3600e3;
    const isPast = e => (e.ends_at || e.starts_at) && new Date(e.ends_at || e.starts_at).getTime() < now;
    const upcoming = data.filter(e => !isPast(e)), past = data.filter(isPast).reverse();
    up.innerHTML = upcoming.length ? upcoming.map(card).join('') : '<p class="hint">Nothing is scheduled right now. Follow <a class="ul" href="https://www.instagram.com/romeolanepatna/" target="_blank" rel="noopener">@romeolanepatna</a> for the latest.</p>';
    if (past.length) { $('#pastH').hidden = false; $('#past').innerHTML = past.slice(0, 12).map(card).join(''); }
    document.querySelectorAll('.ev').forEach(el => requestAnimationFrame(() => el.classList.add('in')));
  })();
})();
