/* Phone menu sheet and browser colour. Loaded on every page. */
(() => {
  'use strict';
  const nav = document.getElementById('nav');
  const root = document.documentElement;

  /* ---------- full-screen menu for phones ---------- */
  if (nav) {
    const burger = document.createElement('button');
    burger.className = 'nav-burger'; burger.type = 'button';
    burger.setAttribute('aria-label', 'Open menu'); burger.setAttribute('aria-expanded', 'false'); burger.setAttribute('aria-controls', 'sheet');
    burger.innerHTML = '<i></i><i></i>';
    nav.appendChild(burger);

    const acct = document.getElementById('navAcct');
    const sheet = document.createElement('div');
    sheet.className = 'sheet'; sheet.id = 'sheet'; sheet.setAttribute('aria-label', 'Menu'); sheet.inert = true;
    const links = [['Home', 'index.html'], ['Our story', 'about.html'], ['Menu', 'index.html#menu'], ['Events', 'events.html'], ['Gallery', 'gallery.html'], ['Private events', 'private-events.html'], ['Location', 'location.html']];
    sheet.innerHTML = '<nav aria-label="Menu">' + links.map(([t, h], i) => `<a href="${h}" style="--i:${i}">${t}</a>`).join('') + '<a class="acct" id="sheetAcct" href="login.html" style="--i:7">Sign in</a></nav>' +
      '<div class="sheet-foot"><a class="btn btn-solid" href="reserve.html">Reserve a table</a><p>Open daily, 12 PM to 11:30 PM<br>Boring Road, Patna</p></div>';
    document.body.appendChild(sheet);

    const syncAcct = () => { const a = $('#sheetAcct'); if (acct && a) { a.textContent = acct.textContent; a.getAttribute('href') !== acct.getAttribute('href') && a.setAttribute('href', acct.getAttribute('href')); } };
    function $(s) { return document.querySelector(s); }
    if (acct) new MutationObserver(syncAcct).observe(acct, { childList: true, characterData: true, subtree: true, attributes: true });
    syncAcct();

    let open = false;
    function set(v) {
      open = v; sheet.classList.toggle('open', v); nav.classList.toggle('menu-open', v); root.classList.toggle('menu-open', v);
      burger.setAttribute('aria-expanded', String(v)); burger.setAttribute('aria-label', v ? 'Close menu' : 'Open menu'); sheet.inert = !v;
      if (v) nav.classList.remove('hide');
      theme();
    }
    burger.addEventListener('click', () => set(!open));
    sheet.addEventListener('click', e => { if (e.target.closest('a')) set(false); });
    addEventListener('keydown', e => { if (e.key === 'Escape' && open) { set(false); burger.focus(); } });
    matchMedia('(min-width: 901px)').addEventListener('change', e => { if (e.matches && open) set(false); });
  }

  /* ---------- browser colour follows what is under the top edge ---------- */
  const meta = document.querySelector('meta[name="theme-color"]');
  let last = '', tick = false;
  const solid = c => { const m = /rgba?\(([^)]+)\)/.exec(c); if (!m) return false; const p = m[1].split(',').map(Number); return p.length < 4 || p[3] > .95; };
  const hex = c => '#' + c.match(/\d+(\.\d+)?/g).slice(0, 3).map(n => Math.round(+n).toString(16).padStart(2, '0')).join('');
  function theme() {
    tick = false; if (!meta) return;
    if (root.classList.contains('menu-open')) { paintMeta('#FFF8CA'); return; }
    const els = document.elementsFromPoint(Math.round(innerWidth / 2), 4);
    for (const el of els) {
      if (el.closest && el.closest('#nav') && !(nav && nav.classList.contains('solid'))) continue;    // see through the transparent bar
      if (el.closest && el.closest('.d-stage')) { const v = getComputedStyle(el.closest('.d-stage')).getPropertyValue('--d-top').trim(); if (v) { paintMeta(hex(v)); return; } }
      const bg = getComputedStyle(el).backgroundColor;
      if (solid(bg)) { paintMeta(hex(bg)); return; }
    }
  }
  function paintMeta(c) { if (c !== last) { meta.setAttribute('content', c); last = c; } }
  const queue = () => { if (!tick) { tick = true; setTimeout(theme, 120); } };
  addEventListener('scroll', queue, { passive: true });
  addEventListener('load', theme);
  setTimeout(theme, 400);
})();
