/* Location page: scroll-driven zoom into an illustrated street map, then a pin drop and hand-off to Google Maps. */
(() => {
  'use strict';
  const { $, $$, clamp, lerp, sm, RM, onScroll } = window.RL;
  const NS = 'http://www.w3.org/2000/svg';
  const el = (n, a = {}, p) => { const e = document.createElementNS(NS, n); Object.entries(a).forEach(([k, v]) => e.setAttribute(k, v)); if (p) p.appendChild(e); return e; };

  /* ---------- the map, built from a few lines ---------- */
  const base = $('#mapBase');
  const SLOPE = -.48, B0 = 610;                       // Boring Road: y = 610 - .48x
  const dl = Math.hypot(1, SLOPE), D = [1 / dl, SLOPE / dl], N = [-D[1], D[0]];   // along / across the road
  el('rect', { x: -1400, y: -1400, width: 3800, height: 3600, fill: '#F3EAB4' }, base);
  const line = (px, py, v, w, c, extra = {}) => el('path', { d: `M${(px - v[0] * 1800).toFixed(1)} ${(py - v[1] * 1800).toFixed(1)}L${(px + v[0] * 1800).toFixed(1)} ${(py + v[1] * 1800).toFixed(1)}`, stroke: c, 'stroke-width': w, fill: 'none', 'stroke-linecap': 'butt', ...extra }, base);
  for (const off of [-640, -420, -210, 230, 440, 650]) line(500 + N[0] * off, (B0 + SLOPE * 500) + N[1] * off, D, 10, '#FFF8CA');       // parallel streets
  for (const x of [-100, 120, 300, 640, 840, 1040]) line(x, B0 + SLOPE * x, N, x === 300 ? 14 : 9, '#FFF8CA');                    // cross streets
  /* little blocks of buildings in the gaps, for texture */
  for (let i = 0; i < 70; i++) {
    const a = (Math.sin(i * 91.7) * 43758.5453) % 1, b = (Math.sin(i * 12.9) * 9631.123) % 1;
    const cx = -400 + Math.abs(a) * 1500, cy = -300 + Math.abs(b) * 1100;
    const r = Math.abs(Math.sin(i * 5.3)) * 14 + 10;
    const dist = Math.abs((cy - (B0 + SLOPE * cx)) * Math.cos(Math.atan(-SLOPE)));
    if (dist < 70 || Math.hypot(cx - 470, cy - 307) < 130 || Math.hypot(cx - 730, cy - 140) < 120) continue;
    el('rect', { x: cx, y: cy, width: r * 2.2, height: r * 1.5, fill: '#EBDD9C', transform: `rotate(-25.6 ${cx} ${cy})` }, base);
  }
  /* Boring Road */
  const road = el('path', { id: 'roadPath', d: `M-500 ${B0 + SLOPE * -500}L1500 ${B0 + SLOPE * 1500}`, stroke: '#6B0B0C', 'stroke-width': 40, fill: 'none' }, base);
  el('path', { d: road.getAttribute('d'), stroke: '#FFF8CA', 'stroke-width': 30, fill: 'none' }, base);
  /* park */
  const park = el('g', {}, base);
  el('path', { d: 'M640 150C640 90 700 62 760 70C820 78 842 118 826 160C812 196 744 214 690 200C654 190 640 172 640 150Z', fill: '#9FC3CD', stroke: '#6B0B0C', 'stroke-width': 3 }, park);
  [[680, 120], [724, 98], [776, 112], [806, 150], [748, 170], [696, 168], [782, 190]].forEach(([x, y]) => { el('circle', { cx: x, cy: y, r: 11, fill: '#CDE3E8' }, park); });
  /* Haldiram's, opposite */
  el('rect', { x: 480, y: 410, width: 120, height: 56, rx: 4, fill: '#FFF8CA', stroke: '#2D120D', 'stroke-width': 2, transform: 'rotate(-25.6 540 438)' }, base);
  /* Romeo Lane building, same side as the park */
  const bld = el('g', { transform: 'rotate(-25.6 470 307)' }, base);
  el('rect', { x: 405, y: 277, width: 130, height: 62, rx: 4, fill: '#6B0B0C' }, bld);
  [0, 1, 2, 3].forEach(i => el('rect', { x: 420 + i * 28, y: 289, width: 14, height: 18, rx: 7, fill: '#FFF8CA' }, bld));
  el('rect', { x: 405, y: 316, width: 130, height: 4, fill: '#FFF8CA', opacity: .6 }, bld);

  /* ---------- zoom engine ---------- */
  const loc = $('#loc'), stage = $('#locStage'), mapG = $('#mapG'), pin = $('#pin'), pulse = $('#pulse');
  const route = $('#routePath'), routeLen = route.getTotalLength();
  const lvs = $$('.lv'), zoomN = $('#zoomN'), card = $('#locCard'), cue = $('#locCue'), labels = $('#mapLabels');
  const ringsEl = $('#rings'), rings = Array.from({ length: 6 }, () => ringsEl.appendChild(document.createElement('i')));
  const STARTS = [0, .14, .28, .42, .58, .76];
  const bounce = t => { const n1 = 7.5625, d1 = 2.75; if (t < 1 / d1) return n1 * t * t; if (t < 2 / d1) return n1 * (t -= 1.5 / d1) * t + .75; if (t < 2.5 / d1) return n1 * (t -= 2.25 / d1) * t + .9375; return n1 * (t -= 2.625 / d1) * t + .984375; };
  const place = (px, py, s) => `translate(${px} ${py}) scale(${s}) translate(${-px} ${-py})`;
  route.style.strokeDashoffset = 0;

  function paint(p) {
    let li = 0; STARTS.forEach((s, i) => { if (p >= s) li = i; });
    lvs.forEach((l, i) => l.classList.toggle('on', i === li));
    const zp = sm(0, .86, p);
    zoomN.textContent = Math.round(Math.exp(lerp(0, Math.log(9000), zp))).toLocaleString('en-IN');
    const mp = sm(.28, .86, p), s = Math.exp(lerp(Math.log(.055), Math.log(1.1), mp));
    mapG.setAttribute('transform', place(470, 307, s));
    mapG.style.opacity = sm(.24, .44, p);
    labels.style.opacity = sm(.72, .86, p);
    rings.forEach((r, i) => {
      const u = ((p * 3.2) + i / rings.length) % 1;
      r.style.transform = `translate(-50%,-50%) scale(${(.1 + u * u * 4.2).toFixed(3)})`;
      r.style.opacity = (Math.sin(Math.PI * u) * .5 * (1 - sm(.55, .8, p))).toFixed(3);
    });
    route.style.strokeDasharray = `1 14`;
    route.style.opacity = sm(.74, .82, p);
    const d = sm(.78, .88, p);
    pin.setAttribute('transform', `translate(470 ${(300 - (1 - bounce(d)) * 280).toFixed(1)})`);
    pin.style.opacity = Math.min(1, d * 4);
    pulse.classList.toggle('on', d > .98);
    const c = sm(.88, .96, p);
    card.style.opacity = c; card.style.transform = `translate3d(0,${((1 - c) * 40).toFixed(1)}px,0)`; card.style.pointerEvents = c > .6 ? 'auto' : 'none';
    cue.style.opacity = 1 - sm(0, .03, p);
  }
  if (RM) {
    mapG.setAttribute('transform', place(470, 307, 1)); pin.setAttribute('transform', 'translate(470 300)'); pulse.classList.add('on');
    card.style.opacity = 1; card.style.pointerEvents = 'auto'; loc.classList.add('static');
  } else {
    onScroll((y, vh) => { const r = loc.getBoundingClientRect(); paint(clamp(-r.top / Math.max(1, loc.offsetHeight - vh))); });
  }

  /* ---------- the hand-off to the map ---------- */
  const wipe = $('#wipe');
  $$('[data-wipe]').forEach(a => a.addEventListener('click', () => {
    const r = a.getBoundingClientRect();
    wipe.style.setProperty('--x', (r.left + r.width / 2) + 'px'); wipe.style.setProperty('--y', (r.top + r.height / 2) + 'px');
    wipe.classList.add('on'); setTimeout(() => wipe.classList.remove('on'), 2400);
  }));

  $('#copyAddr').addEventListener('click', async () => {
    const note = $('#copyNote');
    try { await navigator.clipboard.writeText('Romeo Lane Patna, 1st & 2nd Floor, B-9, SK Puri, Boring Road, Sri Krishna Puri, Patna, Bihar 800001'); note.textContent = 'Address copied.'; }
    catch (_) { note.textContent = 'Copying is blocked here. Select the address above.'; }
  });
})();
