/* Full menu page: food or drinks, and veg only. Sections open and close by themselves (<details>). */
(() => {
  'use strict';
  const { $, $$ } = window.RL;
  const nav = $('#nav'), bar = $('.c-bar'), veg = $('#vegOnly');
  const secs = $$('.c-sec'), tabs = $$('.c-tabs button');
  let tab = 'food';

  const measure = () => document.documentElement.style.setProperty('--nav-h', nav.offsetHeight + 'px');

  function show() {
    const only = veg.checked;
    secs.forEach(s => {
      s.hidden = s.dataset.group !== tab || (only && (s.hasAttribute('data-nv') || s.hasAttribute('data-unmarked')));
      $$('li', s).forEach(li => { li.hidden = only && li.hasAttribute('data-nv'); });
      $('.c-count', s).textContent = $$('li', s).filter(li => !li.hidden).length;
    });
    tabs.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.tab === tab)));
    $('.c-body').classList.toggle('veg-only', only);
    $('#vegNote').hidden = !(only && tab === 'food');
  }

  const toTop = () => { const y = bar.nextElementSibling.offsetTop - bar.offsetHeight; if (scrollY > y) scrollTo({ top: y, behavior: 'instant' }); };
  tabs.forEach(b => b.addEventListener('click', () => { tab = b.dataset.tab; secs.forEach(s => { s.open = false; }); show(); toTop(); }));
  veg.addEventListener('change', show);

  // opening a section closes the one above it, so bring the new one back into view
  secs.forEach(s => $('summary', s).addEventListener('click', () => setTimeout(() => {
    if (s.open && s.getBoundingClientRect().top < bar.getBoundingClientRect().bottom) s.scrollIntoView();
  })));

  // links such as menu.html#coffee open that section
  function fromHash() {
    const s = secs.find(x => '#' + x.id === location.hash);
    if (s) tab = s.dataset.group;
    show();
    if (s && !s.hidden) { s.open = true; s.scrollIntoView(); }
  }
  addEventListener('hashchange', fromHash);
  addEventListener('resize', measure);
  measure(); fromHash();
})();
