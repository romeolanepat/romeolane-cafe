/* Counts page views and visits for the owner's overview. No cookies and no personal data. */
(() => {
  'use strict';
  if (navigator.doNotTrack === '1' || !window.RLauth || !window.RLauth.sb) return;
  const file = (location.pathname.split('/').pop() || 'index.html').toLowerCase();
  const path = '/' + (file === 'index.html' ? '' : file.replace(/\.html$/, ''));
  window.RLauth.ready.then(async () => {
    try {
      if (await window.RLauth.isOwner()) return;               // the owner's own visits are not counted
      let first = false;
      try { first = !sessionStorage.getItem('rl_v'); sessionStorage.setItem('rl_v', '1'); } catch (_) { /* private mode */ }
      await window.RLauth.sb.rpc('track_view', { p_path: path || '/', p_new_visit: first });
    } catch (_) { /* never get in the way of the page */ }
  });
})();
