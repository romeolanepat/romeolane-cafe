/* Full menu page: food or drinks, veg only, and which section is in view. */
(() => {
  'use strict';
  const { $, $$, onScroll } = window.RL;
  const nav = $('#nav'), bar = $('.c-bar'), veg = $('#vegOnly');
  const secs = $$('.c-sec'), chips = $$('.c-chips a'), tabs = $$('.c-tabs button');
  let tab = 'food', current = '';

  const measure = () => document.documentElement.style.setProperty('--nav-h', nav.offsetHeight + 'px');

  function show() {
    const only = veg.checked;
    secs.forEach(s => {
      s.hidden = s.dataset.group !== tab || (only && (s.hasAttribute('data-nv') || s.hasAttribute('data-unmarked')));
      $$('li', s).forEach(li => { li.hidden = only && li.hasAttribute('data-nv'); });
    });
    chips.forEach(c => { c.hidden = $(c.hash).hidden; });
    tabs.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.tab === tab)));
    $('#vegNote').hidden = !(only && tab === 'food');
    let n = 0; secs.forEach(s => { if (!s.hidden) $('.n', s).textContent = String(++n).padStart(2, '0'); });
    current = ''; spy();
  }

  function spy() {
    const line = bar.getBoundingClientRect().bottom + 60;
    const open = secs.filter(s => !s.hidden);
    const here = [...open].reverse().find(s => s.getBoundingClientRect().top <= line) || open[0];
    if (!here || here.id === current) return;
    current = here.id;
    chips.forEach(c => c.toggleAttribute('aria-current', c.hash === '#' + current));
    const chip = chips.find(c => c.hash === '#' + current), row = chip.parentElement;
    row.scrollTo({ left: chip.offsetLeft - 20, behavior: 'smooth' });
  }

  const toTop = () => { const y = bar.nextElementSibling.offsetTop - bar.offsetHeight; if (scrollY > y) scrollTo({ top: y, behavior: 'instant' }); };
  tabs.forEach(b => b.addEventListener('click', () => { tab = b.dataset.tab; show(); toTop(); }));
  veg.addEventListener('change', () => { show(); toTop(); });

  // links such as menu.html#coffee open the right tab first
  function fromHash() {
    const s = secs.find(x => '#' + x.id === location.hash);
    if (s) tab = s.dataset.group;
    show();
    if (s && !s.hidden) s.scrollIntoView();
  }
  addEventListener('hashchange', fromHash);
  chips.forEach(c => c.addEventListener('click', e => { if (location.hash === c.hash) { e.preventDefault(); $(c.hash).scrollIntoView(); } }));
  addEventListener('resize', measure);
  onScroll(spy);
  measure(); fromHash();
})();
