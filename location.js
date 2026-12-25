/* Location page: scroll-driven zoom from India to the café on a real map, then hand-off to Google Maps. */
(() => {
  'use strict';
  const { $, $$, clamp, lerp, sm, RM, onScroll } = window.RL;

  const CAFE = [25.611526, 85.115705];               // the café's entrance, as given by the owner
  const loc = $('#loc'), lvs = $$('.lv'), zoomN = $('#zoomN'), card = $('#locCard'), cue = $('#locCue');
  const STARTS = [0, .14, .28, .42, .58, .76];
  const showCard = c => { card.style.opacity = c; card.style.transform = `translate3d(0,${((1 - c) * 40).toFixed(1)}px,0)`; card.style.pointerEvents = c > .6 ? 'auto' : 'none'; };

  if (!window.L) { loc.classList.add('static'); showCard(1); lvs.forEach((l, i) => l.classList.toggle('on', i === lvs.length - 1)); }
  else startMap();

  function startMap() {
    const map = L.map('map', { zoomControl: false, attributionControl: false, zoomSnap: 0, dragging: false, touchZoom: false, scrollWheelZoom: false, doubleClickZoom: false, boxZoom: false, keyboard: false, fadeAnimation: false });
    L.control.attribution({ position: 'bottomleft', prefix: '<a href="https://leafletjs.com" target="_blank" rel="noopener">Leaflet</a>' }).addTo(map);
    const india = window.RL_INDIA && L.geoJSON(window.RL_INDIA, { interactive: false, style: { color: '#FFF8CA', weight: 2, fillColor: '#FFF8CA', fillOpacity: .08 } });
    const bounds = india ? india.getBounds() : L.latLngBounds([6.7, 68.1], [37.1, 97.4]);
    map.fitBounds(bounds, { animate: false });

    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxNativeZoom: 18, maxZoom: 19,
      attribution: 'Imagery © Esri, Maxar, Earthstar Geographics · <a href="https://github.com/datameet/maps" target="_blank" rel="noopener">India outline © DataMeet</a>' }).addTo(map);
    /* street names take over near the city. Kept to close zooms, where no national borders are in view */
    const streets = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { minZoom: 12, maxNativeZoom: 19, maxZoom: 19, opacity: 0,
      attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>' }).addTo(map);
    if (india) india.addTo(map);
    L.marker(CAFE, { interactive: false, keyboard: false, icon: L.divIcon({ className: 'loc-pin', iconSize: [48, 68], iconAnchor: [24, 68],
      html: '<i></i><svg viewBox="-27 -85 54 87" aria-hidden="true"><path d="M0 0C-6-20-24-34-24-58A24 24 0 1 1 24-58C24-34 6-20 0 0Z" fill="#6B0B0C" stroke="#FFF8CA" stroke-width="3"/><circle cy="-58" r="9" fill="#FFF8CA"/></svg><b>Romeo Lane</b>' }) }).addTo(map);

    let z0 = 4, size = '', settle = 0;
    /* zoom level at each step of the scroll, matched to the headings */
    const zoomAt = p => {
      const keys = [[0, z0], [.2, 7.2], [.36, 12], [.5, 14.5], [.66, 16], [.86, 17.8], [1, 17.8]];
      let i = 1; while (i < keys.length - 1 && p > keys[i][0]) i++;
      const [p0, a] = keys[i - 1], [p1, b] = keys[i];
      return lerp(a, b, sm(0, 1, clamp((p - p0) / (p1 - p0))));
    };
    function paint(p) {
      const s = map.getContainer(), now = s.clientWidth + 'x' + s.clientHeight;
      if (now !== size) { size = now; map.invalidateSize({ animate: false }); z0 = map.getBoundsZoom(bounds, false, s.clientWidth < 700 ? L.point(24, 330) : L.point(40, 190)); }
      let li = 0; STARTS.forEach((v, i) => { if (p >= v) li = i; });
      lvs.forEach((l, i) => l.classList.toggle('on', i === li));

      const z = zoomAt(p);
      /* glide from the middle of India to the café while zooming, without the café ever leaving the screen */
      const t = sm(0, .5, p), T = map.project(CAFE, 0), C0 = map.project(bounds.getCenter(), 0);
      const C = T.add(C0.subtract(T).multiplyBy(Math.pow(2, z0 - z) * (1 - t)));
      /* at the start, keep India clear of the menu bar and the heading box */
      const away = (1 - sm(0, .3, p)) / Math.pow(2, z);
      if (s.clientWidth < 700) C.y -= s.clientHeight * .13 * away; else { C.x -= s.clientWidth * .16 * away; C.y -= 44 * away; }
      /* on phones the address card covers the bottom, so lift the café above the middle */
      if (s.clientWidth < 700) C.y += s.clientHeight * .08 * sm(.76, .9, p) / Math.pow(2, z);
      map._move(map.unproject(C, 0), z);                 // smooth fractional zoom: old tiles stay until new ones arrive
      clearTimeout(settle);
      if (z < 8.5) map._moveEnd(true); else settle = setTimeout(() => map._moveEnd(true), 120);

      streets.setOpacity(sm(12.6, 14.2, z));
      if (india) india.setStyle({ opacity: 1 - sm(6.5, 8, z), fillOpacity: .08 * (1 - sm(5, 7, z)) });
      zoomN.textContent = Math.round(Math.pow(2, z - z0)).toLocaleString('en-IN');
      showCard(sm(.84, .93, p));
      cue.style.opacity = 1 - sm(0, .03, p);
    }
    if (RM) { loc.classList.add('static'); paint(1); }
    else onScroll((y, vh) => { const r = loc.getBoundingClientRect(); paint(clamp(-r.top / Math.max(1, loc.offsetHeight - vh))); });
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
