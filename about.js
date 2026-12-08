/* About page: route that draws itself, stacked mood panels, room details, drifting rows */
(() => {
  'use strict';
  const { $, $$, clamp, lerp, sm, RM, onScroll } = window.RL;

  /* route: horizontal on wide screens, vertical on phones */
  const svg = $('#route'), draw = $('#routeDraw'), base = $('#routeBase'), nodesG = $('#routeNodes');
  const NS = 'http://www.w3.org/2000/svg';
  const places = [['Delhi', 0], ['Haryana', .24], ['Mussoorie', .5], ['Goa', .74], ['Patna', 1]];
  const D_WIDE = 'M60 210C230 40 380 270 560 150S900 40 1140 170', D_TALL = 'M90 50C330 150 70 330 230 450S330 720 130 850';
  let len = 0, nodes = [], narrow = null;
  function build() {
    const n = innerWidth < 700; if (n === narrow) return; narrow = n;
    svg.setAttribute('viewBox', n ? '0 0 400 900' : '0 0 1200 300');
    svg.style.setProperty('--tfs', n ? '15px' : '15px');
    [draw, base].forEach(p => p.setAttribute('d', n ? D_TALL : D_WIDE));
    len = draw.getTotalLength(); draw.style.strokeDasharray = len;
    nodesG.innerHTML = '';
    nodes = places.map(([name, f], i) => {
      const pt = draw.getPointAtLength(len * f), last = i === places.length - 1;
      const g = document.createElementNS(NS, 'g'); g.setAttribute('class', 'node' + (last ? ' last' : ''));
      const mk = (t, at) => { const e = document.createElementNS(NS, t); Object.entries(at).forEach(([k, v]) => e.setAttribute(k, v)); return e; };
      const ring = mk('circle', { class: 'ring', cx: pt.x, cy: pt.y, r: last ? 24 : 16 });
      const dot = mk('circle', { class: 'dot', cx: pt.x, cy: pt.y, r: last ? 12 : 8 });
      const label = last ? 'Patna · Boring Road' : name;
      let t;
      if (n) { const right = pt.x < 200; t = mk('text', { x: pt.x + (right ? 24 : -24), y: pt.y + 5, 'text-anchor': right ? 'start' : 'end' }); }
      else { const up = i % 2 === 0 && !last; t = mk('text', { x: last ? pt.x + 20 : pt.x, y: pt.y + (up ? -(last ? 36 : 28) : (last ? 52 : 44)), 'text-anchor': last ? 'end' : 'middle' }); }
      t.textContent = label; g.append(ring, dot, t); nodesG.appendChild(g);
      return { g, f };
    });
    draw.style.strokeDashoffset = RM ? 0 : len;
  }
  build(); addEventListener('resize', build);

  /* room details: each line inks in as it crosses the middle of the screen */
  const items = $$('#details li');

  /* stacked mood panels */
  const moods = $$('.mood');

  /* drifting rows */
  const fa = $('#forA'), fb = $('#forB'), forSec = $('.for');

  onScroll((y, vh) => {
    const rr = $('#route').getBoundingClientRect();
    const rp = RM ? 1 : clamp((vh * .8 - rr.top) / (vh * .55));
    draw.style.strokeDashoffset = (len * (1 - rp)).toFixed(1);
    nodes.forEach(n => n.g.classList.toggle('lit', rp >= n.f - .001));

    items.forEach(li => {
      const r = li.getBoundingClientRect();
      const k = RM ? 1 : 1 - clamp(Math.abs((r.top + r.height / 2) - vh * .55) / (vh * .3));
      li.style.setProperty('--k', k.toFixed(3));
    });

    if (!RM) {
      moods.forEach((m, i) => {
        const next = moods[i + 1];
        if (!next) return;
        const nr = next.getBoundingClientRect();
        const cover = clamp(1 - nr.top / vh);          // how far the next panel has risen over this one
        m.style.transform = `scale(${(1 - cover * .06).toFixed(4)})`;
        m.style.filter = `brightness(${(1 - cover * .35).toFixed(3)})`;
      });
      const r = forSec.getBoundingClientRect();
      const d = (vh - r.top) * .3;
      fa.style.transform = `translate3d(${-d}px,0,0)`;
      fb.style.transform = `translate3d(${d - 1300}px,0,0)`;
    }
  });
})();
