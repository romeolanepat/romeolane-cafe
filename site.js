/* Romeo Lane — shared behaviour for the inner pages (about, reserve, location). */
(() => {
  'use strict';
  const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const sm = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
  const LITE = matchMedia('(max-width: 900px), (pointer: coarse)').matches;
  const hooks = [];
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  window.RL = { RM, $, $$, clamp, lerp, sm, esc, onScroll: fn => hooks.push(fn) };

  /* masked word reveal */
  function splitWords(el) {
    let i = 0;
    const walk = node => [...node.childNodes].forEach(n => {
      if (n.nodeType === 3) {
        const frag = document.createDocumentFragment();
        n.textContent.split(/(\s+)/).forEach(t => {
          if (!t) return;
          if (/^\s+$/.test(t)) { frag.appendChild(document.createTextNode(' ')); return; }
          const w = document.createElement('span'); w.className = 'w';
          const s = document.createElement('span'); s.textContent = t; s.style.setProperty('--i', i++);
          w.appendChild(s); frag.appendChild(w);
        });
        n.replaceWith(frag);
      } else if (n.nodeType === 1) walk(n);
    });
    walk(el);
  }
  $$('[data-split]').forEach(el => { el.setAttribute('aria-label', el.textContent.trim()); splitWords(el); });

  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: .15, rootMargin: '0px 0px -8% 0px' });
  $$('[data-reveal],[data-split]').forEach(el => RM ? el.classList.add('in') : io.observe(el));

  /* scrubbed paragraphs */
  const scrubs = $$('.scrub').map(el => {
    const words = el.textContent.trim().split(/\s+/);
    el.setAttribute('aria-label', words.join(' ')); el.textContent = '';
    const spans = words.map(w => { const s = document.createElement('span'); s.className = 'sw'; s.textContent = w; s.setAttribute('aria-hidden', 'true'); el.append(s, ' '); return s; });
    return { el, spans };
  });

  const nav = $('#nav'), bar = $('#progressBar'), hero = $('[data-hero]'), mark = $('#mark');
  const speeds = $$('[data-speed]');
  const alwaysSolid = document.body.dataset.nav === 'solid';
  let lastY = scrollY, ticking = false;

  function frame() {
    const y = scrollY, vh = innerHeight, max = document.documentElement.scrollHeight - vh;
    bar.style.transform = `scaleX(${max > 0 ? y / max : 0})`;
    const overHero = !alwaysSolid && hero && y < hero.offsetHeight - 70;
    nav.classList.toggle('solid', !overHero);
    const dir = y - lastY;
    if (!overHero && y > 200 && dir > 6) nav.classList.add('hide'); else if (dir < -6 || overHero) nav.classList.remove('hide');
    lastY = y;

    scrubs.forEach(({ el, spans }) => {
      const r = el.getBoundingClientRect();
      const sp = RM ? 1 : clamp((vh * .85 - r.top) / (r.height + vh * .3));
      spans.forEach((w, i) => { w.style.opacity = RM ? 1 : (.16 + .84 * clamp((sp * 1.15 - i / spans.length) / .12)).toFixed(3); });
    });

    if (!RM) {
      if (!LITE) speeds.forEach(el => {
        const r = el.getBoundingClientRect();
        el.style.transform = `translate3d(0,${((r.top + r.height / 2 - vh / 2) * -parseFloat(el.dataset.speed)).toFixed(1)}px,0)`;
      });
      if (mark) { const mr = mark.getBoundingClientRect(); mark.style.transform = `translate3d(${((1 - clamp((vh - mr.top) / (vh * .7))) * 38).toFixed(1)}%,0,0)`; }
    }
    hooks.forEach(fn => fn(y, vh));
    ticking = false;
  }
  const queue = () => { if (!ticking) { ticking = true; requestAnimationFrame(frame); } };
  addEventListener('scroll', queue, { passive: true });
  addEventListener('resize', queue);
  addEventListener('load', frame);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(frame);
  frame();

  /* open / closed (IST) */
  const st = $('#status');
  if (st) {
    const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date());
    const mins = (+parts.find(p => p.type === 'hour').value % 24) * 60 + +parts.find(p => p.type === 'minute').value;
    const open = mins >= 720 && mins < 1410;
    st.textContent = open ? 'Open now' : 'Closed now'; st.classList.add(open ? 'open' : 'closed');
  }
  const yr = $('#yr'); if (yr) yr.textContent = new Date().getFullYear();
})();
