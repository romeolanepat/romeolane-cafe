/* Romeo Lane — scroll-driven lane scene + page motion. No dependencies. */
(() => {
  'use strict';
  const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const sm = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
  const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
  const rgb = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
  const hash = (a, b = 0, c = 0, d = 0) => { let h = (a * 374761393 + b * 668265263 + c * 2147483647 + d * 1274126177) | 0; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };

  /* palette (from the brand card) */
  const OIL = [45, 30, 23], JUDGE = [82, 63, 49], COFFEE = [121, 98, 84], OYSTER = [157, 138, 124];
  const GLOW = [236, 200, 152], CREAM = [244, 231, 217];

  /* ================= LANE SCENE ================= */
  const journey = $('#lane'), cv = $('#laneCanvas'), ctx = cv.getContext('2d');
  const chapters = $$('.chapter'), hero = $('#hero'), cue = $('#cue');
  let W = 0, H = 0, dpr = 1;
  const mouse = { x: 0, y: 0, tx: 0, ty: 0 };

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = cv.clientWidth; H = cv.clientHeight;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  const ZDOOR = 78, TRAVEL = ZDOOR - 1.5, ZN = 0.4, ZFAR = 130;
  const stars = Array.from({ length: 110 }, (_, i) => ({ x: hash(i, 1), y: hash(i, 2), r: .4 + hash(i, 3) * 1.1, t: hash(i, 4) * 6.28 }));
  const skyline = Array.from({ length: 46 }, (_, i) => ({ x: i / 46, w: .018 + hash(i, 5) * .03, h: .25 + hash(i, 6) * .75 }));
  const NSEG = Math.ceil(ZDOOR / 8) + 1;
  const segs = Array.from({ length: NSEG }, (_, k) => ({
    z0: k * 8, z1: k * 8 + 8,
    hL: 9 + hash(k, 7) * 12, hR: 9 + hash(k, 8) * 12,
    cL: hash(k, 9), cR: hash(k, 10)
  }));
  const wallCols = [[50, 35, 27], [64, 47, 38], [42, 29, 23]];

  function render(p, time) {
    const night = sm(.04, .55, p);
    const f = H * .85;
    const walk = TRAVEL * lerp(p, sm(0, 1, p), .3);          // distance walked
    const ph = walk * .62;                                      // gait phase
    const mxs = mouse.x, mys = mouse.y;
    const sway = RM ? 0 : Math.sin(ph * .5) * W * .003;
    const cx = W / 2 + mxs * W * .025 + sway;
    const y0 = H * .46 + mys * 10 + (RM ? 0 : Math.abs(Math.sin(ph)) * -2);
    const X = (x, z) => cx + x / z * f;
    const Y = (y, z) => y0 + (1.6 - y) / z * f;
    const fog = z => Math.pow(clamp(z / 115), 1.1);

    /* sky */
    const top = mix([84, 62, 50], [22, 14, 10], night);
    const mid = mix([158, 126, 106], [62, 45, 36], night);
    const hor = mix([218, 188, 160], [132, 98, 78], night);
    let g = ctx.createLinearGradient(0, 0, 0, y0);
    g.addColorStop(0, rgb(top)); g.addColorStop(.62, rgb(mid)); g.addColorStop(1, rgb(hor));
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, y0 + 2);

    /* stars */
    if (night > .05) {
      ctx.fillStyle = rgb(CREAM);
      for (const s of stars) {
        if (s.y > .88) continue;
        const tw = RM ? 1 : .6 + .4 * Math.sin(time * .0012 + s.t);
        ctx.globalAlpha = night * .75 * tw * (1 - s.y * .6);
        ctx.beginPath(); ctx.arc(s.x * W, s.y * y0, s.r, 0, 6.283); ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    /* dusk sun-glow on horizon */
    g = ctx.createRadialGradient(cx, y0, 0, cx, y0, W * .7);
    g.addColorStop(0, rgb([255, 214, 160], .55 * (1 - night * .6)));
    g.addColorStop(1, rgb([255, 214, 160], 0));
    ctx.fillStyle = g; ctx.fillRect(0, y0 - H * .5, W, H * .5);

    /* far skyline */
    ctx.fillStyle = rgb(mix(hor, OIL, .6));
    for (const b of skyline) {
      const bx = (b.x * 1.2 - .1) * W + mxs * -12;
      ctx.fillRect(bx, y0 - b.h * H * .1 - 6, b.w * W, b.h * H * .1 + 6);
    }

    /* ground */
    const groundTop = mix(hor, [60, 44, 35], .6);
    g = ctx.createLinearGradient(0, y0, 0, H);
    g.addColorStop(0, rgb(groundTop)); g.addColorStop(1, rgb([22, 15, 11]));
    ctx.fillStyle = g; ctx.fillRect(0, y0, W, H - y0);

    const poly = (pts, fill) => {
      ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
      ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
    };
    const roadHalf = 3.3, walkHalf = 6.2;
    // pavements
    for (const sd of [-1, 1]) {
      g = ctx.createLinearGradient(0, y0, 0, H);
      g.addColorStop(0, rgb(mix(hor, [70, 52, 41], .5))); g.addColorStop(1, rgb([48, 35, 28]));
      poly([[X(sd * roadHalf, ZFAR), Y(0, ZFAR)], [X(sd * walkHalf, ZFAR), Y(0, ZFAR)], [X(sd * walkHalf, ZN), Y(0, ZN)], [X(sd * roadHalf, ZN), Y(0, ZN)]], g);
    }
    // road
    g = ctx.createLinearGradient(0, y0, 0, H);
    g.addColorStop(0, rgb(mix(hor, [44, 31, 24], .45))); g.addColorStop(.5, rgb([40, 28, 22])); g.addColorStop(1, rgb([26, 18, 14]));
    poly([[X(-roadHalf, ZFAR), Y(0, ZFAR)], [X(roadHalf, ZFAR), Y(0, ZFAR)], [X(roadHalf, ZN), Y(0, ZN)], [X(-roadHalf, ZN), Y(0, ZN)]], g);

    // centre dashes
    ctx.fillStyle = rgb(CREAM, .5);
    const d0 = Math.floor(walk / 4) * 4;
    for (let zd = d0; zd < walk + 100; zd += 4) {
      const za = zd - walk, zb = zd + 1.6 - walk;
      if (zb < ZN) continue;
      const a = Math.max(za, ZN);
      ctx.globalAlpha = (1 - fog(a)) * .55;
      poly([[X(-.07, a), Y(0, a)], [X(.07, a), Y(0, a)], [X(.07, zb), Y(0, zb)], [X(-.07, zb), Y(0, zb)]], ctx.fillStyle);
    }
    ctx.globalAlpha = 1;

    /* buildings, far to near */
    const lampLit = night * .3 + .7 * night;
    for (let k = segs.length - 1; k >= 0; k--) {
      const sg = segs[k];
      const a = Math.max(sg.z0 - walk, ZN), b = sg.z1 - walk;
      if (b <= ZN || a > ZFAR) continue;
      for (const sd of [-1, 1]) {
        const h = sd < 0 ? sg.hL : sg.hR, cIdx = Math.floor((sd < 0 ? sg.cL : sg.cR) * 3);
        const col = mix(wallCols[cIdx], hor, fog((a + b) / 2) * .85);
        const x = sd * walkHalf;
        poly([[X(x, a), Y(0, a)], [X(x, b), Y(0, b)], [X(x, b), Y(h, b)], [X(x, a), Y(h, a)]], rgb(col));
        // shopfront glow
        const lit = hash(k, sd + 3, 11) > .25;
        if (lit) {
          const sa = rgb(GLOW, (.18 + .55 * night) * (1 - fog(a)));
          poly([[X(x, a), Y(0, a)], [X(x, b), Y(0, b)], [X(x, b), Y(2.7, b)], [X(x, a), Y(2.7, a)]], sa);
        }
        // windows
        const rows = Math.floor((h - 3.6) / 3);
        for (let r = 0; r < rows; r++) for (let c = 0; c < 3; c++) {
          const wz = sg.z0 + 1.2 + c * 2.4;
          const za = wz - walk, zb = wz + 1.3 - walk;
          if (za < ZN) continue;
          if (hash(k, r, c, sd + 2) > .22 + .5 * night) continue;
          const y = 3.5 + r * 3;
          poly([[X(x, za), Y(y, za)], [X(x, zb), Y(y, zb)], [X(x, zb), Y(y + 1.5, zb)], [X(x, za), Y(y + 1.5, za)]],
            rgb(GLOW, (.35 + .45 * hash(k, r, c, 9)) * (1 - fog(za)) * (.5 + .5 * night)));
        }
      }
    }

    /* the door building across the end of the lane */
    const zd = ZDOOR - walk;
    const open = sm(.78, .91, p);
    if (zd > ZN * .5 && zd < ZFAR) {
      const fz = fog(zd);
      const face = rgb(mix([58, 42, 34], hor, fz * .8));
      const L = X(-walkHalf, zd), R = X(walkHalf, zd), T = Y(15, zd), B = Y(0, zd);
      ctx.fillStyle = face; ctx.fillRect(L, T, R - L, B - T);
      // upper-floor windows (balcony + lit arched windows)
      for (const row of [[6.4, 9.4], [10.6, 13.4]]) {
        for (const wx of [-4.6, -2.5, 2.5, 4.6]) {
          if (hash(Math.round(wx * 10), Math.round(row[0])) > .92) continue;
          const wl = X(wx - .7, zd), wr = X(wx + .7, zd), wt = Y(row[1], zd), wb = Y(row[0], zd);
          const gg = ctx.createLinearGradient(0, wt, 0, wb);
          gg.addColorStop(0, rgb(GLOW, .95 * (1 - fz))); gg.addColorStop(1, rgb([214, 150, 90], .9 * (1 - fz)));
          ctx.fillStyle = gg;
          ctx.beginPath(); ctx.moveTo(wl, wb); ctx.lineTo(wl, wt + (wr - wl) / 2);
          ctx.arc((wl + wr) / 2, wt + (wr - wl) / 2, (wr - wl) / 2, Math.PI, 0); ctx.lineTo(wr, wb); ctx.closePath(); ctx.fill();
        }
      }
      ctx.fillStyle = rgb(mix([30, 21, 16], hor, fz), .9);
      ctx.fillRect(L, Y(6.1, zd), R - L, Math.max(1, .18 / zd * f)); // balcony rail

      // arch geometry
      const aw = 1.8, ah = 3.3;
      const cxA = X(0, zd), baseY = Y(0, zd), rx = aw / zd * f, ry = 1.4 / zd * f, shoulderY = Y(ah, zd);
      const archPath = () => {
        ctx.beginPath(); ctx.moveTo(cxA - rx, baseY); ctx.lineTo(cxA - rx, shoulderY);
        ctx.ellipse(cxA, shoulderY, rx, ry, 0, Math.PI, 0); ctx.lineTo(cxA + rx, baseY); ctx.closePath();
      };
      // halo behind door
      ctx.globalCompositeOperation = 'lighter';
      g = ctx.createRadialGradient(cxA, baseY - ah * .4 / zd * f, 0, cxA, baseY - ah * .4 / zd * f, 9 / zd * f);
      g.addColorStop(0, rgb(GLOW, (.5 + .35 * night) * (1 - fz * .5))); g.addColorStop(1, rgb(GLOW, 0));
      ctx.fillStyle = g; ctx.fillRect(cxA - 12 / zd * f, baseY - 14 / zd * f, 24 / zd * f, 18 / zd * f);
      ctx.globalCompositeOperation = 'source-over';
      // interior light
      ctx.save(); archPath(); ctx.clip();
      g = ctx.createLinearGradient(0, shoulderY - ry, 0, baseY);
      g.addColorStop(0, rgb([255, 232, 190])); g.addColorStop(.6, rgb([245, 190, 120])); g.addColorStop(1, rgb([200, 130, 70]));
      ctx.fillStyle = g; ctx.fillRect(cxA - rx, shoulderY - ry, rx * 2, baseY - shoulderY + ry);
      // door leaves slide apart as we arrive
      const leaf = rx * (1 - open);
      ctx.fillStyle = rgb([34, 23, 18]);
      ctx.fillRect(cxA - rx, shoulderY - ry, leaf, baseY - shoulderY + ry);
      ctx.fillRect(cxA + rx - leaf, shoulderY - ry, leaf, baseY - shoulderY + ry);
      ctx.restore();
      ctx.strokeStyle = rgb(GLOW, .9 * (1 - fz)); ctx.lineWidth = Math.max(1, .09 / zd * f); archPath(); ctx.stroke();

      // neon sign
      const fs = 1.5 / zd * f;
      if (fs > 14) {
        ctx.save();
        ctx.font = `italic 500 ${fs}px "Cormorant Garamond",Georgia,serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.shadowColor = rgb(GLOW, .95); ctx.shadowBlur = Math.min(40, fs * .6);
        ctx.fillStyle = rgb([255, 240, 214], 1 - fz * .6);
        ctx.fillText('Romeo Lane', cxA, Y(4.9, zd) - ry * .2);
        ctx.restore();
      }
    }

    /* lamps and road reflections, far to near */
    const lamps = [];
    for (let k = 0; k < 9; k++) { lamps.push([-1, 6 + k * 9]); lamps.push([1, 10.5 + k * 9]); }
    lamps.sort((a, b) => b[1] - a[1]);
    ctx.lineCap = 'round';
    for (const [sd, zl] of lamps) {
      const Z = zl - walk;
      if (Z < .7 || Z > ZFAR) continue;
      const lit = sm(.04, .3, p + (60 - Z) * .003) * (.55 + .45 * night);
      const px = X(sd * 3.95, Z), pb = Y(0, Z), pt = Y(4.5, Z);
      const hx = X(sd * 3.1, Z), hy = Y(4.7, Z);
      const k1 = f / Z;
      ctx.strokeStyle = rgb([20, 13, 10], 1 - fog(Z) * .6); ctx.lineWidth = Math.max(1, .1 * k1);
      ctx.beginPath(); ctx.moveTo(px, pb); ctx.lineTo(px, pt); ctx.quadraticCurveTo(px, hy, hx, hy); ctx.stroke();
      if (lit > .01) {
        const fade = clamp((Z - .7) / 1.6);
        ctx.globalCompositeOperation = 'lighter';
        // light cone on the street
        g = ctx.createLinearGradient(0, hy, 0, pb);
        g.addColorStop(0, rgb(GLOW, .2 * lit * fade)); g.addColorStop(1, rgb(GLOW, 0));
        poly([[hx - .05 * k1, hy], [hx + .05 * k1, hy], [hx + 1.7 * k1, pb], [hx - 1.7 * k1, pb]], g);
        // pool of light + wet reflection
        g = ctx.createRadialGradient(hx, pb, 0, hx, pb, 2.8 * k1);
        g.addColorStop(0, rgb(GLOW, .42 * lit * fade)); g.addColorStop(1, rgb(GLOW, 0));
        ctx.save(); ctx.translate(hx, pb); ctx.scale(1, .22); ctx.translate(-hx, -pb);
        ctx.fillStyle = g; ctx.fillRect(hx - 3 * k1, pb - 3 * k1, 6 * k1, 6 * k1); ctx.restore();
        ctx.save(); ctx.translate(hx, pb + .4 * k1); ctx.scale(.45, 1);
        g = ctx.createRadialGradient(0, 0, 0, 0, 0, 2.6 * k1);
        g.addColorStop(0, rgb(GLOW, .3 * lit * fade)); g.addColorStop(1, rgb(GLOW, 0));
        ctx.fillStyle = g; ctx.fillRect(-2.6 * k1, -2.6 * k1, 5.2 * k1, 5.2 * k1); ctx.restore();
        // bulb halo
        const R = (1.5 + 3 * lit) * k1;
        g = ctx.createRadialGradient(hx, hy, 0, hx, hy, R);
        g.addColorStop(0, rgb([255, 240, 214], .95 * lit * fade)); g.addColorStop(.18, rgb(GLOW, .55 * lit * fade)); g.addColorStop(1, rgb(GLOW, 0));
        ctx.fillStyle = g; ctx.fillRect(hx - R, hy - R, R * 2, R * 2);
        ctx.globalCompositeOperation = 'source-over';
      }
      ctx.fillStyle = lit > .3 ? rgb([255, 244, 224]) : rgb([60, 44, 35]);
      ctx.beginPath(); ctx.arc(hx, hy, Math.max(1, .22 * k1), 0, 6.283); ctx.fill();
    }

    /* mist along the horizon */
    g = ctx.createLinearGradient(0, y0 - H * .14, 0, y0 + H * .2);
    g.addColorStop(0, rgb(hor, 0)); g.addColorStop(.45, rgb(hor, .3)); g.addColorStop(1, rgb(hor, 0));
    ctx.fillStyle = g; ctx.fillRect(0, y0 - H * .14, W, H * .34);

    /* flood of warm light as the door opens */
    const flood = sm(.84, .95, p);
    if (flood > 0) {
      const fx = W / 2, fy = Y(1.8, Math.max(zd, 1));
      const R = lerp(0, Math.hypot(W, H), flood);
      g = ctx.createRadialGradient(fx, fy, 0, fx, fy, R);
      g.addColorStop(0, rgb([255, 240, 214], Math.min(1, flood * 1.4))); g.addColorStop(.7, rgb([240, 196, 140], flood)); g.addColorStop(1, rgb([226, 170, 110], 0));
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    }

    /* the couple */
    const cAlpha = 1 - sm(.945, .985, p);
    if (cAlpha > .01) couple(ph, W / 2 + (cx - W / 2) * .4, H * .915, H * .36, cAlpha, night);

    /* dim into the lounge */
    const dim = sm(.955, 1, p);
    if (dim > 0) { ctx.fillStyle = rgb(OIL, dim); ctx.fillRect(0, 0, W, H); }

    /* vignette */
    g = ctx.createRadialGradient(W / 2, H * .5, Math.min(W, H) * .45, W / 2, H * .5, Math.hypot(W, H) * .62);
    g.addColorStop(0, 'rgba(15,9,6,0)'); g.addColorStop(1, `rgba(15,9,6,${.5 * (1 - flood * .8)})`);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }

  /* ---- two figures walking away, holding hands ---- */
  function couple(ph, x, feetY, h, alpha, night) {
    const u = h / 100;
    const body = '#150d09';
    const drawAll = (reflect) => {
      ctx.save();
      ctx.translate(x, feetY);
      if (reflect) { ctx.scale(1, -.55); ctx.globalAlpha = alpha * .14; }
      else ctx.globalAlpha = alpha;
      ctx.scale(u, u);
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.fillStyle = body; ctx.strokeStyle = body;
      if (!reflect) { ctx.shadowColor = rgb(GLOW, .55 + .2 * night); ctx.shadowBlur = Math.max(6, 16 * u); }
      const bob = RM ? 0 : -Math.abs(Math.sin(ph)) * 1.3;
      const mx = -14, wx = 14;                               // man left, woman right
      const handX = 0, handY = -51 + bob * .6;

      /* ---------- man ---------- */
      {
        const p1 = ph, hipY = -47 + bob;
        const leg = (off, a) => {
          const ang = Math.sin(p1 + a) * .33, lift = Math.max(0, Math.cos(p1 + a)) * 4;
          const hx = mx + off, fx = hx + Math.sin(ang) * 47, fy = hipY + Math.cos(ang) * 47 - lift;
          ctx.lineWidth = 7; ctx.beginPath(); ctx.moveTo(hx, hipY); ctx.lineTo(fx, Math.min(fy, 0)); ctx.stroke();
          ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(fx - 1, Math.min(fy, 0)); ctx.lineTo(fx - 1.5, Math.min(fy, 0)); ctx.stroke();
        };
        leg(-3.4, 0); leg(3.4, Math.PI);
        const sw = RM ? 0 : Math.sin(p1) * 1.4;
        ctx.lineWidth = 5;
        // outer arm swings
        ctx.beginPath(); ctx.moveTo(mx - 11.5, -80 + bob); ctx.quadraticCurveTo(mx - 15 + sw, -66 + bob, mx - 13 + sw * 1.4, -53 + bob); ctx.stroke();
        // inner arm to joined hands
        ctx.beginPath(); ctx.moveTo(mx + 11.5, -80 + bob); ctx.quadraticCurveTo(mx + 19, -64 + bob, handX - 1, handY); ctx.stroke();
        // coat
        ctx.beginPath();
        ctx.moveTo(mx - 11, -81 + bob);
        ctx.quadraticCurveTo(mx, -86 + bob, mx + 11, -81 + bob);
        ctx.lineTo(mx + 10, -53 + bob);
        ctx.lineTo(mx + 12 + sw * .5, -33 + bob);
        ctx.lineTo(mx - 12 + sw * .5, -33 + bob);
        ctx.lineTo(mx - 10, -53 + bob);
        ctx.closePath(); ctx.fill();
        // neck, head, hair
        ctx.lineWidth = 4.4; ctx.beginPath(); ctx.moveTo(mx, -83 + bob); ctx.lineTo(mx, -88 + bob); ctx.stroke();
        ctx.beginPath(); ctx.ellipse(mx, -93.5 + bob, 5.2, 6.2, 0, 0, 6.283); ctx.fill();
      }

      /* ---------- woman ---------- */
      {
        const p2 = ph + .5, hipY = -42 + bob, k = .93;
        const leg = (off, a) => {
          const ang = Math.sin(p2 + a) * .28, lift = Math.max(0, Math.cos(p2 + a)) * 3.2;
          const hx = wx + off, fx = hx + Math.sin(ang) * 31, fy = Math.min(0, hipY + 6 + Math.cos(ang) * 36 - lift);
          ctx.lineWidth = 3.6; ctx.beginPath(); ctx.moveTo(hx, hipY + 8); ctx.lineTo(fx, fy); ctx.stroke();
          ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(fx, fy); ctx.lineTo(fx - 1.6, fy); ctx.stroke();
        };
        leg(-2.6, 0); leg(2.6, Math.PI);
        const sw = RM ? 0 : Math.sin(p2) * 1.6;
        ctx.lineWidth = 4;
        ctx.beginPath(); ctx.moveTo(wx + 9.5, -75 * k + bob); ctx.quadraticCurveTo(wx + 14 - sw, -62 + bob, wx + 12 - sw * 1.4, -50 + bob); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(wx - 9.5, -75 * k + bob); ctx.quadraticCurveTo(wx - 17, -62 + bob, handX + 1, handY); ctx.stroke();
        // gown: fitted bodice into a flared skirt with a swaying hem
        const hs = RM ? 0 : Math.sin(p2 * 1) * 2.4;
        ctx.beginPath();
        ctx.moveTo(wx - 9.5, -75 * k + bob);
        ctx.quadraticCurveTo(wx, -79 * k + bob, wx + 9.5, -75 * k + bob);
        ctx.lineTo(wx + 6.2, -54 + bob);
        ctx.quadraticCurveTo(wx + 12, -44 + bob, wx + 16 + hs, -26 + bob * .3);
        ctx.quadraticCurveTo(wx + hs * .4, -22, wx - 16 + hs, -26 + bob * .3);
        ctx.quadraticCurveTo(wx - 12, -44 + bob, wx - 6.2, -54 + bob);
        ctx.closePath(); ctx.fill();
        // neck, head
        ctx.lineWidth = 3.6; ctx.beginPath(); ctx.moveTo(wx, -77 * k + bob); ctx.lineTo(wx, -81 * k + bob); ctx.stroke();
        ctx.beginPath(); ctx.ellipse(wx, -87 + bob, 4.7, 5.7, 0, 0, 6.283); ctx.fill();
        // long hair, drifting with the walk
        const hf = RM ? 0 : Math.sin(p2 - .6) * 1.8;
        ctx.beginPath();
        ctx.moveTo(wx - 5, -89 + bob);
        ctx.quadraticCurveTo(wx - 8.4, -76 + bob, wx - 6 + hf, -64 + bob);
        ctx.quadraticCurveTo(wx + hf * .6, -60 + bob, wx + 6 + hf, -65 + bob);
        ctx.quadraticCurveTo(wx + 8.6, -78 + bob, wx + 5, -89 + bob);
        ctx.closePath(); ctx.fill();
      }
      ctx.restore();
    };
    ctx.save(); drawAll(true); ctx.restore();   // wet-street reflection
    ctx.save(); drawAll(false); ctx.restore();
    // contact shadow
    ctx.save(); ctx.globalAlpha = alpha * .5; ctx.fillStyle = 'rgba(8,5,3,.8)';
    ctx.beginPath(); ctx.ellipse(x, feetY + 2, 38 * u, 5 * u, 0, 0, 6.283); ctx.fill(); ctx.restore();
  }

  /* ---- progress / chapters ---- */
  let target = 0, cur = 0, running = false, visible = true;
  function readProgress() {
    const r = journey.getBoundingClientRect();
    const total = journey.offsetHeight - window.innerHeight;
    target = clamp(-r.top / total);
    visible = r.bottom > -50 && r.top < window.innerHeight + 50;
  }
  function paintDom(p) {
    hero.style.opacity = String(1 - sm(.015, .085, p));
    hero.style.transform = `translate3d(0,${-p * 160}px,0)`;
    cue.style.opacity = String(1 - sm(0, .03, p));
    for (const c of chapters) c.classList.toggle('on', p >= +c.dataset.in && p <= +c.dataset.out);
  }
  function loop(time) {
    if (visible || Math.abs(target - cur) > 1e-4) {
      cur = RM ? target : cur + (target - cur) * .085;
      if (Math.abs(target - cur) < 1e-4) cur = target;
      mouse.x += (mouse.tx - mouse.x) * .05; mouse.y += (mouse.ty - mouse.y) * .05;
      if (visible) { render(cur, time); paintDom(cur); }
    }
    requestAnimationFrame(loop);
  }
  window.addEventListener('pointermove', e => {
    mouse.tx = (e.clientX / innerWidth - .5) * 2; mouse.ty = (e.clientY / innerHeight - .5) * 2;
  }, { passive: true });
  window.addEventListener('resize', () => { resize(); readProgress(); });
  resize(); readProgress(); cur = target;
  requestAnimationFrame(loop);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => render(cur, 0));

  /* ================= PAGE MOTION ================= */
  const nav = $('#nav'), bar = $('#progressBar');
  let lastY = scrollY;
  function onScroll() {
    readProgress();
    const y = scrollY, max = document.documentElement.scrollHeight - innerHeight;
    bar.style.transform = `scaleX(${max > 0 ? y / max : 0})`;
    const dir = y - lastY;
    if (y > 120 && dir > 6) nav.classList.add('hide'); else if (dir < -6 || y < 120) nav.classList.remove('hide');
    lastY = y;
    // marquee
    const n = $('#night').getBoundingClientRect();
    if (n.bottom > 0 && n.top < innerHeight) {
      const t = (innerHeight - n.top) * .35;
      $('#rowA').style.transform = `translate3d(${-t}px,0,0)`;
      $('#rowB').style.transform = `translate3d(${t - 900}px,0,0)`;
    }
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  // reveal on scroll, staggered inside [data-stagger]
  $$('[data-stagger]').forEach(g => $$('[data-reveal]', g).forEach((el, i) => el.style.setProperty('--d', i * 110 + 'ms')));
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: .15, rootMargin: '0px 0px -6% 0px' });
  $$('[data-reveal]').forEach(el => RM ? el.classList.add('in') : io.observe(el));

  // glass pointer spotlight
  document.addEventListener('pointermove', e => {
    const g = e.target.closest && e.target.closest('.glass');
    if (!g) return;
    const r = g.getBoundingClientRect();
    g.style.setProperty('--mx', (e.clientX - r.left) + 'px'); g.style.setProperty('--my', (e.clientY - r.top) + 'px');
  }, { passive: true });

  // tower lights follow the floor card in view
  const slabs = $$('#tower .slab'), fcards = $$('.floor-card');
  const fio = new IntersectionObserver(es => es.forEach(e => {
    if (!e.isIntersecting) return;
    fcards.forEach(c => c.classList.toggle('active', c === e.target));
    slabs.forEach(s => s.classList.toggle('active', s.dataset.f === e.target.dataset.floor));
  }), { rootMargin: '-40% 0px -40% 0px' });
  fcards.forEach(c => fio.observe(c));

  /* ================= MENU ================= */
  const V = 'veg', N = 'nonveg';
  const MENU = {
    'Small plates · Veg': { dots: true, items: [
      ['Beetroot Tikki Chaat', V], ['Palak Patta Chaat', V], ['Falafel Mezze Platter', V],
      ['Stuffed Tandoori Mushroom', V, 'With truffle malai cream'], ['Rajma Galouti', V], ['Roghani Paneer Tikka', V],
      ['4 Cheese Tandoori Aloo', V], ['Pav Bhaji Bunny Chow', V], ['Mixed Bean & Avocado Tacos', V]] },
    'Small plates · Non-veg': { dots: true, items: [
      ['Kashmiri Chicken Tikka', N], ['Delhi 6 Butter Chicken', N], ['Korean BBQ Chicken Wings', N], ['Lebanese Garlic Chicken', N],
      ['Parda Chicken Seekh', N], ['Mutton Shikampuri', N], ['Amritsari Fish & Chips', N], ['Lahori Jhinga', N, 'Prawns']] },
    'Mains & global': { items: [
      ['Alfredo Pasta'], ['Sushi'], ['Wood-fired Italian Pizzas'], ['Wok-tossed Asian Bowls'], ['Biryani'], ['Burgers'], ['Café classics']] },
    'Soups, salads & sweets': { items: [
      ['Tibetan Thukpa'], ['Tomato & Coriander Shorba'], ['Summer Melon Feta Salad'], ['RL Signature Caesar Salad'], ['Tres Leches'], ['Gulab Jamun']] },
    'Coffee & mocktails': { items: [
      ['Romeo Delight', '', 'Signature mocktail'], ['Handcrafted mocktails'], ['Smoothies'], ['Barista-style specialty coffees']] }
  };
  const tabs = $('#tabs'), panel = $('#panel'), legend = $('#legend');
  const names = Object.keys(MENU);
  function show(name) {
    $$('.tab', tabs).forEach(t => t.setAttribute('aria-selected', String(t.dataset.name === name)));
    const m = MENU[name];
    legend.hidden = !m.dots;
    panel.setAttribute('aria-label', name);
    panel.innerHTML = m.items.map(([n, d, note], i) =>
      `<div class="item" style="--i:${i}">${m.dots ? `<span class="dot ${d}" title="${d === V ? 'Vegetarian' : 'Non-vegetarian'}"></span>` : ''}<div><h4>${n.replace(/&/g, '&amp;')}</h4>${note ? `<p>${note}</p>` : ''}</div></div>`).join('');
  }
  names.forEach((n, i) => {
    const b = document.createElement('button');
    b.className = 'tab'; b.type = 'button'; b.role = 'tab'; b.dataset.name = n; b.textContent = n;
    b.addEventListener('click', () => show(n));
    b.addEventListener('keydown', e => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      const j = (i + (e.key === 'ArrowRight' ? 1 : -1) + names.length) % names.length;
      show(names[j]); $$('.tab', tabs)[j].focus();
    });
    tabs.appendChild(b);
  });
  show(names[0]);

  /* ================= OPEN / CLOSED (IST) ================= */
  (function status() {
    const el = $('#status');
    const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date());
    const mins = (+parts.find(p => p.type === 'hour').value % 24) * 60 + +parts.find(p => p.type === 'minute').value;
    const isOpen = mins >= 12 * 60 && mins < 23 * 60 + 30;
    el.textContent = isOpen ? 'Open now' : 'Closed now';
    el.classList.add(isOpen ? 'open' : 'closed');
  })();

  $('#yr').textContent = new Date().getFullYear();
})();
