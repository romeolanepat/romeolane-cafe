/* Romeo Lane — scroll-driven lane scene and page motion. No dependencies. */
(() => {
  'use strict';
  const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const LITE = matchMedia('(max-width: 900px), (pointer: coarse)').matches;   // phones and tablets: draw less
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const sm = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
  const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
  const rgb = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
  const hash = (a, b = 0, c = 0, d = 0) => { let h = (a * 374761393 + b * 668265263 + c * 2147483647 + d * 1274126177) | 0; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };

  /* palette: cream, sage, peach, brick, charcoal */
  const CREAM = [255, 248, 202], BLUE = [205, 227, 232], GLOW = [255, 226, 140];

  /* ================= LANE SCENE ================= */
  const journey = $('#lane'), cv = $('#laneCanvas'), ctx = cv.getContext('2d');
  const chapters = $$('.chapter'), hero = $('#hero'), cue = $('#cue'), nav = $('#nav');
  let W = 0, H = 0, dpr = 1;
  const mouse = { x: 0, y: 0, tx: 0, ty: 0 };

  function resize(force) {
    const nw = cv.clientWidth, nh = cv.clientHeight;
    if (!force && Math.abs(nw - W) < 2 && Math.abs(nh - H) < 2) return;   // the address bar sliding in and out is not a real resize
    dpr = Math.min(window.devicePixelRatio || 1, LITE ? 1.25 : 2);
    W = nw; H = nh;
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
  const wallCols = [[66, 26, 22], [84, 34, 28], [52, 20, 17]];

  function render(p, time) {
    const night = sm(.04, .55, p);
    const f = H * .85;
    const walk = TRAVEL * lerp(p, sm(0, 1, p), .3);
    const ph = walk * .62;
    const mxs = mouse.x, mys = mouse.y;
    const sway = RM ? 0 : Math.sin(ph * .5) * W * .003;
    const cx = W / 2 + mxs * W * .025 + sway;
    const y0 = H * .46 + mys * 10 + (RM ? 0 : Math.abs(Math.sin(ph)) * -2);
    const X = (x, z) => cx + x / z * f;
    const Y = (y, z) => y0 + (1.6 - y) / z * f;
    const fog = z => Math.pow(clamp(z / 115), 1.1);

    /* sky */
    const top = mix([70, 20, 18], [22, 9, 7], night);
    const mid = mix([140, 44, 38], [58, 20, 16], night);
    const hor = mix([255, 230, 160], [214, 118, 76], night);
    let g = ctx.createLinearGradient(0, 0, 0, y0);
    g.addColorStop(0, rgb(top)); g.addColorStop(.62, rgb(mid)); g.addColorStop(1, rgb(hor));
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, y0 + 2);

    if (night > .05) {
      ctx.fillStyle = rgb(BLUE);
      for (const s of stars) {
        if (s.y > .88 || (LITE && s.r < .8)) continue;
        const tw = RM ? 1 : .6 + .4 * Math.sin(time * .0012 + s.t);
        ctx.globalAlpha = night * .7 * tw * (1 - s.y * .6);
        ctx.beginPath(); ctx.arc(s.x * W, s.y * y0, s.r, 0, 6.283); ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    if (night > .05) {                                   // pale-blue moon
      const mx = W * .8 + mxs * -8, my = y0 * .36, mr = Math.min(W, H) * .04;
      g = ctx.createRadialGradient(mx, my, mr * .6, mx, my, mr * 5);
      g.addColorStop(0, rgb(BLUE, .35 * night)); g.addColorStop(1, rgb(BLUE, 0));
      ctx.fillStyle = g; ctx.fillRect(mx - mr * 5, my - mr * 5, mr * 10, mr * 10);
      ctx.fillStyle = rgb(BLUE, .95 * night); ctx.beginPath(); ctx.arc(mx, my, mr, 0, 6.283); ctx.fill();
    }

    g = ctx.createRadialGradient(cx, y0, 0, cx, y0, W * .7);
    g.addColorStop(0, rgb([255, 214, 160], .55 * (1 - night * .5)));
    g.addColorStop(1, rgb([255, 214, 160], 0));
    ctx.fillStyle = g; ctx.fillRect(0, y0 - H * .5, W, H * .5);

    ctx.fillStyle = rgb(mix(hor, [45, 18, 13], .6));
    for (const b of skyline) {
      const bx = (b.x * 1.2 - .1) * W + mxs * -12;
      ctx.fillRect(bx, y0 - b.h * H * .1 - 6, b.w * W, b.h * H * .1 + 6);
    }

    /* ground */
    g = ctx.createLinearGradient(0, y0, 0, H);
    g.addColorStop(0, rgb(mix(hor, [70, 28, 22], .6))); g.addColorStop(1, rgb([26, 10, 8]));
    ctx.fillStyle = g; ctx.fillRect(0, y0, W, H - y0);

    const poly = (pts, fill) => {
      ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
      ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
    };
    const roadHalf = 3.3, walkHalf = 6.2;
    for (const sd of [-1, 1]) {
      g = ctx.createLinearGradient(0, y0, 0, H);
      g.addColorStop(0, rgb(mix(hor, [100, 44, 36], .5))); g.addColorStop(1, rgb([58, 24, 19]));
      poly([[X(sd * roadHalf, ZFAR), Y(0, ZFAR)], [X(sd * walkHalf, ZFAR), Y(0, ZFAR)], [X(sd * walkHalf, ZN), Y(0, ZN)], [X(sd * roadHalf, ZN), Y(0, ZN)]], g);
    }
    g = ctx.createLinearGradient(0, y0, 0, H);
    g.addColorStop(0, rgb(mix(hor, [56, 24, 19], .45))); g.addColorStop(.5, rgb([44, 19, 15])); g.addColorStop(1, rgb([24, 9, 7]));
    poly([[X(-roadHalf, ZFAR), Y(0, ZFAR)], [X(roadHalf, ZFAR), Y(0, ZFAR)], [X(roadHalf, ZN), Y(0, ZN)], [X(-roadHalf, ZN), Y(0, ZN)]], g);

    const d0 = Math.floor(walk / 4) * 4;
    for (let zd = d0; zd < walk + 100; zd += 4) {
      const za = zd - walk, zb = zd + 1.6 - walk;
      if (zb < ZN) continue;
      const a = Math.max(za, ZN);
      ctx.globalAlpha = (1 - fog(a)) * .55;
      poly([[X(-.07, a), Y(0, a)], [X(.07, a), Y(0, a)], [X(.07, zb), Y(0, zb)], [X(-.07, zb), Y(0, zb)]], rgb(CREAM));
    }
    ctx.globalAlpha = 1;

    /* buildings, far to near. Each stands a little forward or back, so its end wall shows and the street has depth */
    const WARM = [255, 190, 110], DARK = [14, 6, 6];
    const vert = (z, h, stops) => {                              // top-to-bottom shading for a wall at depth z
      const gg = ctx.createLinearGradient(0, Y(h, z), 0, Y(0, z));
      stops.forEach(([at, c]) => gg.addColorStop(at, rgb(c)));
      return gg;
    };
    for (let k = segs.length - 1; k >= 0; k--) {
      const sg = segs[k];
      const a = Math.max(sg.z0 - walk, ZN), b = sg.z1 - walk;
      if (b <= ZN || a > ZFAR) continue;
      const near = sg.z0 - walk >= ZN;                           // is the building's end wall still in front of us?
      for (const sd of [-1, 1]) {
        const h = sd < 0 ? sg.hL : sg.hR, cIdx = Math.floor((sd < 0 ? sg.cL : sg.cR) * 3);
        const haze = fog((a + b) / 2) * .85, tone = c => mix(c, hor, haze);
        const base = mix(wallCols[cIdx], DARK, sd < 0 ? .16 : 0);          // the moon is on the right, so the left side is in shade
        const x = sd * (walkHalf + hash(k, sd + 3, 17) * 1.1);
        const out = x + sd * 3;
        /* a quad on the wall plane, from height y1 to y2 between depths za and zb, `proud` metres in front of the wall */
        const face = (za, zb, y1, y2, fill, proud = 0) => {
          const px = x - sd * proud;
          poly([[X(px, za), Y(y1, za)], [X(px, zb), Y(y1, zb)], [X(px, zb), Y(y2, zb)], [X(px, za), Y(y2, za)]], fill);
        };

        /* end wall, facing us */
        if (near) {
          poly([[X(x, a), Y(0, a)], [X(out, a), Y(0, a)], [X(out, a), Y(h, a)], [X(x, a), Y(h, a)]],
            vert(a, h, [[0, tone(mix(base, DARK, .25))], [1, tone(mix(base, WARM, .2))]]));
        }
        /* street wall: dim near the roof, warmed by the lamps lower down, dark where it meets the pavement */
        face(a, b, 0, h, vert((a + b) / 2, h, [[0, tone(mix(base, DARK, .45))], [.55, tone(base)], [.93, tone(mix(base, WARM, .2))], [1, tone(mix(base, DARK, .3))]]));
        if (hash(k, sd + 3, 11) > .25) {                        // lit shop fronts, set back between stone piers
          const lit = (.14 + .46 * night) * (1 - fog(a));
          for (const [from, to] of [[.6, 3.6], [4.4, 7.4]]) {
            const za = sg.z0 + from - walk, zb = sg.z0 + to - walk;
            if (za < ZN) continue;
            face(za, zb, .25, 2.55, rgb(tone(DARK), .85));
            face(za + .12, zb, .25, 2.4, rgb(GLOW, lit));
            face(za + .12, zb, .25, .9, rgb(tone(DARK), .3));
          }
        }

        const rows = Math.floor((h - 3.6) / 3);
        for (let r = 0; r < rows; r++) for (let c = 0; c < 3; c++) {
          const wz = sg.z0 + 1.2 + c * 2.4;
          const za = wz - walk, zb = wz + 1.3 - walk;
          if (za < ZN) continue;
          if (LITE && za > 45) continue;
          const y = 3.6 + r * 3, on = hash(k, r, c, sd + 2) <= .22 + .5 * night;
          const close = za < (LITE ? 20 : 34);
          if (close) face(za - .12, zb + .06, y - .1, y + 1.62, rgb(tone(DARK), .7));        // the recess
          if (on) face(za, zb, y, y + 1.5, rgb(GLOW, (.35 + .45 * hash(k, r, c, 9)) * (1 - fog(za)) * (.5 + .5 * night)));
          else if (close) face(za, zb, y, y + 1.5, rgb(tone([60, 40, 46])));
          if (close) {
            face(za, za + .22, y, y + 1.5, rgb(tone(DARK), .55));                            // shadow inside the frame
            face(za - .2, zb + .14, y - .24, y - .08, rgb(tone(mix(base, CREAM, .3))), .16);  // stone sill
          }
        }

        /* ledges stick out from the wall: a pale front edge with its shadow below */
        const ledge = (y, thick, proud) => {
          face(a, b, y - thick * 1.1, y, rgb(tone(DARK), .5));
          face(a, b, y, y + thick, rgb(tone(mix(base, CREAM, .2))), proud);
          if (near) poly([[X(x, a), Y(y, a)], [X(x - sd * proud, a), Y(y, a)], [X(x - sd * proud, a), Y(y + thick, a)], [X(x, a), Y(y + thick, a)]], rgb(tone(mix(base, DARK, .2))));
        };
        ledge(2.75, .2, .22);
        ledge(h - .15, .42, .42);                                                             // roof cornice
      }
    }

    /* the door building across the end of the lane */
    const zd = ZDOOR - walk;
    const open = sm(.78, .91, p);
    if (zd > ZN * .5 && zd < ZFAR) {
      const fz = fog(zd);
      const L = X(-walkHalf, zd), R = X(walkHalf, zd), T = Y(15, zd), B = Y(0, zd);
      ctx.fillStyle = rgb(mix([72, 30, 25], hor, fz * .8)); ctx.fillRect(L, T, R - L, B - T);
      for (const row of [[6.4, 9.4], [10.6, 13.4]]) {
        for (const wx of [-4.6, -2.5, 2.5, 4.6]) {
          const wl = X(wx - .7, zd), wr = X(wx + .7, zd), wt = Y(row[1], zd), wb = Y(row[0], zd);
          const gg = ctx.createLinearGradient(0, wt, 0, wb);
          gg.addColorStop(0, rgb([255, 246, 190], .95 * (1 - fz))); gg.addColorStop(1, rgb([255, 206, 130], .9 * (1 - fz)));
          ctx.fillStyle = gg;
          ctx.beginPath(); ctx.moveTo(wl, wb); ctx.lineTo(wl, wt + (wr - wl) / 2);
          ctx.arc((wl + wr) / 2, wt + (wr - wl) / 2, (wr - wl) / 2, Math.PI, 0); ctx.lineTo(wr, wb); ctx.closePath(); ctx.fill();
        }
      }
      ctx.fillStyle = rgb(mix([30, 12, 9], hor, fz), .9);
      ctx.fillRect(L, Y(6.1, zd), R - L, Math.max(1, .18 / zd * f));

      const aw = 1.8, ah = 3.3;
      const cxA = X(0, zd), baseY = Y(0, zd), rx = aw / zd * f, ry = 1.4 / zd * f, shoulderY = Y(ah, zd);
      const archPath = () => {
        ctx.beginPath(); ctx.moveTo(cxA - rx, baseY); ctx.lineTo(cxA - rx, shoulderY);
        ctx.ellipse(cxA, shoulderY, rx, ry, 0, Math.PI, 0); ctx.lineTo(cxA + rx, baseY); ctx.closePath();
      };
      ctx.globalCompositeOperation = 'lighter';
      g = ctx.createRadialGradient(cxA, baseY - ah * .4 / zd * f, 0, cxA, baseY - ah * .4 / zd * f, 9 / zd * f);
      g.addColorStop(0, rgb(GLOW, (.5 + .3 * night) * (1 - fz * .5))); g.addColorStop(1, rgb(GLOW, 0));
      ctx.fillStyle = g; ctx.fillRect(cxA - 12 / zd * f, baseY - 14 / zd * f, 24 / zd * f, 18 / zd * f);
      ctx.globalCompositeOperation = 'source-over';
      ctx.save(); archPath(); ctx.clip();
      g = ctx.createLinearGradient(0, shoulderY - ry, 0, baseY);
      g.addColorStop(0, rgb([255, 250, 215])); g.addColorStop(.6, rgb([255, 228, 150])); g.addColorStop(1, rgb([240, 172, 100]));
      ctx.fillStyle = g; ctx.fillRect(cxA - rx, shoulderY - ry, rx * 2, baseY - shoulderY + ry);
      const leaf = rx * (1 - open);
      ctx.fillStyle = rgb([107, 11, 12]);                      // rosewood door leaves
      ctx.fillRect(cxA - rx, shoulderY - ry, leaf, baseY - shoulderY + ry);
      ctx.fillRect(cxA + rx - leaf, shoulderY - ry, leaf, baseY - shoulderY + ry);
      ctx.restore();
      ctx.strokeStyle = rgb(GLOW, .9 * (1 - fz)); ctx.lineWidth = Math.max(1, .09 / zd * f); archPath(); ctx.stroke();

      const fs = 1.5 / zd * f;
      if (fs > 22) {
        ctx.save();
        ctx.font = `300 ${fs}px "Fraunces",Georgia,serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.shadowColor = rgb([255, 226, 140], .95); ctx.shadowBlur = Math.min(40, fs * .6);
        ctx.fillStyle = rgb([255, 250, 215], 1 - fz * .6);
        ctx.fillText('Romeo Lane', cxA, Y(4.9, zd) - ry * .2);
        ctx.restore();
      }
    }

    /* lamps, far to near */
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
      ctx.strokeStyle = rgb([20, 8, 6], 1 - fog(Z) * .6); ctx.lineWidth = Math.max(1, .1 * k1);
      ctx.beginPath(); ctx.moveTo(px, pb); ctx.lineTo(px, pt); ctx.quadraticCurveTo(px, hy, hx, hy); ctx.stroke();
      if (lit > .01) {
        const fade = clamp((Z - .7) / 1.6);
        ctx.globalCompositeOperation = 'lighter';
        if (!LITE) {
        g = ctx.createLinearGradient(0, hy, 0, pb);
        g.addColorStop(0, rgb(GLOW, .18 * lit * fade)); g.addColorStop(1, rgb(GLOW, 0));
        poly([[hx - .05 * k1, hy], [hx + .05 * k1, hy], [hx + 1.7 * k1, pb], [hx - 1.7 * k1, pb]], g);
        g = ctx.createRadialGradient(hx, pb, 0, hx, pb, 2.8 * k1);
        g.addColorStop(0, rgb(GLOW, .4 * lit * fade)); g.addColorStop(1, rgb(GLOW, 0));
        ctx.save(); ctx.translate(hx, pb); ctx.scale(1, .22); ctx.translate(-hx, -pb);
        ctx.fillStyle = g; ctx.fillRect(hx - 3 * k1, pb - 3 * k1, 6 * k1, 6 * k1); ctx.restore();
        ctx.save(); ctx.translate(hx, pb + .4 * k1); ctx.scale(.45, 1);
        g = ctx.createRadialGradient(0, 0, 0, 0, 0, 2.6 * k1);
        g.addColorStop(0, rgb(GLOW, .28 * lit * fade)); g.addColorStop(1, rgb(GLOW, 0));
        ctx.fillStyle = g; ctx.fillRect(-2.6 * k1, -2.6 * k1, 5.2 * k1, 5.2 * k1); ctx.restore();
        }
        const R = (1.5 + 3 * lit) * k1;
        g = ctx.createRadialGradient(hx, hy, 0, hx, hy, R);
        g.addColorStop(0, rgb([255, 248, 215], .95 * lit * fade)); g.addColorStop(.18, rgb(GLOW, .5 * lit * fade)); g.addColorStop(1, rgb(GLOW, 0));
        ctx.fillStyle = g; ctx.fillRect(hx - R, hy - R, R * 2, R * 2);
        ctx.globalCompositeOperation = 'source-over';
      }
      ctx.fillStyle = lit > .3 ? rgb([255, 250, 225]) : rgb([96, 52, 44]);
      ctx.beginPath(); ctx.arc(hx, hy, Math.max(1, .22 * k1), 0, 6.283); ctx.fill();
    }

    g = ctx.createLinearGradient(0, y0 - H * .14, 0, y0 + H * .2);
    g.addColorStop(0, rgb(hor, 0)); g.addColorStop(.45, rgb(hor, .28)); g.addColorStop(1, rgb(hor, 0));
    ctx.fillStyle = g; ctx.fillRect(0, y0 - H * .14, W, H * .34);

    /* light floods out of the door, turning the screen cream */
    const flood = sm(.84, .95, p);
    if (flood > 0) {
      const fx = W / 2, fy = Y(1.8, Math.max(zd, 1));
      const R = lerp(0, Math.hypot(W, H), flood);
      g = ctx.createRadialGradient(fx, fy, 0, fx, fy, R);
      g.addColorStop(0, rgb(CREAM, Math.min(1, flood * 1.4))); g.addColorStop(.7, rgb([255, 240, 180], flood)); g.addColorStop(1, rgb([255, 215, 140], 0));
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    }

    const cAlpha = 1 - sm(.945, .985, p);
    if (cAlpha > .01) couple(ph, W / 2 + (cx - W / 2) * .4, H * .915, H * .36, cAlpha, night);

    const done = sm(.955, 1, p);                       // settle on the page's own cream
    if (done > 0) { ctx.fillStyle = rgb(CREAM, done); ctx.fillRect(0, 0, W, H); }

    if (!LITE) {
      g = ctx.createRadialGradient(W / 2, H * .5, Math.min(W, H) * .45, W / 2, H * .5, Math.hypot(W, H) * .62);
      g.addColorStop(0, 'rgba(20,8,6,0)'); g.addColorStop(1, `rgba(20,8,6,${.42 * (1 - flood)})`);
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    }
  }

  /* ---- two figures walking away, holding hands ---- */
  /* a soft tapered shape through three joints: [x, y, width] for shoulder, elbow, hand (or hip, knee, ankle) */
  function limb(a, b, c, fill, rim) {
    const side = (p, q, s, w) => { const dx = q[0] - p[0], dy = q[1] - p[1], d = Math.hypot(dx, dy) || 1; return [-dy / d * s * w / 2, dx / d * s * w / 2]; };
    const n1 = side(a, b, 1, 1), n2 = side(a, c, 1, 1), n3 = side(b, c, 1, 1);
    const at = (p, n, s) => [p[0] + n[0] * p[2] * s, p[1] + n[1] * p[2] * s];
    const A = at(a, n1, 1), B = at(b, n2, 1), C = at(c, n3, 1), D = at(c, n3, -1), E = at(b, n2, -1), F = at(a, n1, -1);
    ctx.beginPath();
    ctx.moveTo(A[0], A[1]);
    ctx.quadraticCurveTo(B[0], B[1], C[0], C[1]);
    ctx.quadraticCurveTo(c[0] + (C[1] - D[1]) * .5, c[1] - (C[0] - D[0]) * .5, D[0], D[1]);
    ctx.quadraticCurveTo(E[0], E[1], F[0], F[1]);
    ctx.closePath();
    ctx.fillStyle = fill; ctx.fill();
    if (rim) { ctx.strokeStyle = rim; ctx.lineWidth = .45; ctx.stroke(); }
  }
  /* light falls from the doorway ahead: cloth is brightest in the middle and turns darker at the sides */
  function shade(x0, x1, edge, lit) {
    const g = ctx.createLinearGradient(x0, 0, x1, 0);
    g.addColorStop(0, edge); g.addColorStop(.36, lit); g.addColorStop(.68, lit); g.addColorStop(1, edge);
    return g;
  }
  const oval = (x, y, rx, ry, fill, turn = 0) => { ctx.fillStyle = fill; ctx.beginPath(); ctx.ellipse(x, y, rx, ry, turn, 0, 6.283); ctx.fill(); };
  const stroke = (pts, color, width) => {
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.beginPath(); ctx.moveTo(pts[0], pts[1]);
    ctx.quadraticCurveTo(pts[2], pts[3], pts[4], pts[5]); ctx.stroke();
  };

  /* One stride of one leg, c = 0..1. The foot is planted for the first 60% and swings through for the rest.
     z: +1 ahead of the body, -1 behind. lift: how far the knee bends and the heel comes up. swing: 0..1..0 in the air */
  function gait(c) {
    if (RM) return { z: 0, lift: 0, swing: 0 };
    c -= Math.floor(c);
    if (c < .6) { const k = c / .6, off = clamp((k - .72) / .28); return { z: 1 - 2 * k, lift: .35 * off * off, swing: 0 }; }   // heel peels off at the end
    const k = (c - .6) / .4;
    return { z: -1 + 2 * sm(0, 1, k), lift: .35 * (1 - k) * (1 - k) + .92 * Math.sin(Math.PI * Math.pow(k, .7)), swing: Math.sin(Math.PI * k) };
  }
  /* the body rises over the standing leg, twice a stride, and shifts its weight onto it */
  const rise = c => RM ? 0 : -(1 - Math.cos(c * 12.566)) * .75;
  const weight = c => RM ? 0 : -Math.sin(c * 6.283) * 1.25;
  const lean = (px, py, shift, turn) => { ctx.translate(px + shift, py); ctx.rotate(turn); ctx.translate(-px, -py); };

  function couple(ph, x, feetY, h, alpha, night) {
    const u = h / 100;
    const SKIN = '#D9A27F', SKIN_D = '#A9705A', HAIR = '#1B0906';
    const drawAll = (reflect) => {
      ctx.save();
      ctx.translate(x, feetY);
      if (reflect) { ctx.scale(1, -.55); ctx.globalAlpha = alpha * .13; }
      else ctx.globalAlpha = alpha;
      ctx.scale(u, u);
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      const rim = reflect || LITE ? null : rgb([255, 232, 170], .55 + .25 * night);
      const edge = () => { if (rim) { ctx.strokeStyle = rim; ctx.lineWidth = .45; ctx.stroke(); } };
      const c = ph / 6.283, cw = c + .04;                          // they walk almost in step
      let bob = rise(c);
      const mx = -13.5, wx = 13.5;
      const hand = [(weight(c) + weight(cw)) * .5, -47.5 + bob * .6];

      /* ----- him: white shirt, teal waistcoat, brown trousers and boots ----- */
      {
        const hip = -47 + bob, sx = weight(c);
        const sway = RM ? 0 : Math.sin(c * 6.283) * .7;                          // hem of the shirt and waistcoat
        const legs = [[-3.7, gait(c)], [3.7, gait(c + .5)]].sort((p, q) => q[1].z - p[1].z);
        legs.forEach(([off, g]) => {
          const hx = mx + off + sx, hy = hip + g.swing * .9;                     // the hip drops a little on the free side
          const ax = mx + off * 1.04 - g.z * off * .05, ay = -3.4 - g.lift * 6.6 - g.z * 1.4;
          const knee = [(hx + ax) / 2 + off * (.04 + g.swing * .14), hip + 23.4 - g.lift * 1.9 - g.z * .6, 5.6 - g.z * .25];
          const mid = [(knee[0] + ax) / 2, (knee[1] + ay) / 2];
          limb([hx, hy, 7.8], knee, [ax, ay, 4.2], shade(hx - 4, hx + 4, '#3A2314', '#8A5A37'), rim);
          stroke([hx + .4, hy + 6, knee[0] + .3, knee[1], ax + .2, ay - 3], 'rgba(20,5,4,.35)', .55);   // crease
          if (g.lift > .2) stroke([knee[0] - 2.4, knee[1] - .4, knee[0], knee[1] + .9, knee[0] + 2.4, knee[1] - .4], `rgba(20,5,4,${g.lift * .55})`, .7);   // back of the bent knee
          limb([mid[0], mid[1], 5.6], [ax, ay - 3, 4.9], [ax, ay + 1.2, 4.6], shade(ax - 3, ax + 3, '#241208', '#5C351E'), rim);   // boot
          stroke([mid[0] - 2.8, mid[1] + .6, mid[0], mid[1] + 1.4, mid[0] + 2.8, mid[1] + .6], '#A77443', 1);   // boot top
          const size = 1 - g.z * .07;
          oval(ax, ay + 1.7, 3.1 * size, 2.1 * size, '#241208');
          oval(ax, ay + 2.9, 3.2 * size, (.9 + g.lift * 1.5) * size, '#4A2016');   // more of the sole shows as the heel comes up
          oval(ax - .9, ay + 1, 1, .55, 'rgba(255,226,170,.45)', -.4);             // shine
        });
        ctx.save();
        lean(mx, hip, sx, sx * .012);
        const cloth = shade(mx - 13, mx + 13, '#BDB5A6', '#FBF6EA');
        const za = gait(c + .5).z;                              // the free arm moves with the opposite leg
        /* outer arm swings from the elbow, inner arm reaches for her hand */
        const arm = (s, el, end) => {
          limb([s, -77.5 + bob, 7], [el[0], el[1], 6], [end[0], end[1], 2.6], shade(el[0] - 3.5, el[0] + 3.5, '#C2BAAB', '#F8F2E4'), rim);
          const cx = el[0] + (end[0] - el[0]) * .52, cy = el[1] + (end[1] - el[1]) * .52;
          limb([cx, cy, 3.3], [(cx + end[0]) / 2, (cy + end[1]) / 2, 2.8], [end[0], end[1], 2.3], SKIN, null);   // rolled sleeve, forearm
          oval(end[0], end[1] + 1.2, 1.6, 2.2, SKIN);
          oval(cx, cy, 2.7, 1.5, '#FFFDF5', Math.atan2(end[1] - el[1], end[0] - el[0]) + 1.571);   // rolled cuff
        };
        const fwd = Math.max(0, za), back = Math.max(0, -za);      // forward bends the elbow; back straightens it
        arm(mx - 9.6, [mx - 13.4 - back * .9 + fwd * .5, -63 + bob - fwd * .9], [mx - 13.2 + fwd * 2.6 - back * 1.7, -48.5 + bob - fwd * 4.2 - back * .9]);
        arm(mx + 9.6, [mx + 13.2, -61.5 + bob + za * .5], [hand[0] - 1 - sx, hand[1]]);
        /* shirt */
        ctx.beginPath();
        ctx.moveTo(mx - 3.4, -83.4 + bob);
        ctx.bezierCurveTo(mx - 7, -82 + bob, mx - 12.2, -81.5 + bob, mx - 12, -74 + bob);
        ctx.bezierCurveTo(mx - 9.6, -68 + bob, mx - 8.4, -59 + bob, mx - 8, -50 + bob);
        ctx.lineTo(mx - 9 + sway, -40.5 + bob);
        ctx.quadraticCurveTo(mx + sway, -37.8 + bob, mx + 9 + sway, -40.5 + bob);
        ctx.lineTo(mx + 8, -50 + bob);
        ctx.bezierCurveTo(mx + 8.4, -59 + bob, mx + 9.6, -68 + bob, mx + 12, -74 + bob);
        ctx.bezierCurveTo(mx + 12.2, -81.5 + bob, mx + 7, -82 + bob, mx + 3.4, -83.4 + bob);
        ctx.quadraticCurveTo(mx, -82 + bob, mx - 3.4, -83.4 + bob);
        ctx.closePath(); ctx.fillStyle = cloth; ctx.fill(); edge();
        /* waistcoat: narrow at the shoulders, so the shirt shows at the arms */
        ctx.beginPath();
        ctx.moveTo(mx - 4.2, -84.4 + bob);
        ctx.quadraticCurveTo(mx - 7.4, -82.4 + bob, mx - 10.2, -81 + bob);
        ctx.bezierCurveTo(mx - 7.8, -76 + bob, mx - 7.8, -71 + bob, mx - 11, -68.5 + bob);
        ctx.bezierCurveTo(mx - 9.4, -62 + bob, mx - 8.4, -55 + bob, mx - 8.6, -49 + bob);
        ctx.lineTo(mx - 10 + sway, -41.5 + bob);
        ctx.lineTo(mx - .9 + sway, -39.6 + bob); ctx.lineTo(mx + sway * .6, -44 + bob); ctx.lineTo(mx + .9 + sway, -39.6 + bob);   // split tail
        ctx.lineTo(mx + 10 + sway, -41.5 + bob);
        ctx.lineTo(mx + 8.6, -49 + bob);
        ctx.bezierCurveTo(mx + 8.4, -55 + bob, mx + 9.4, -62 + bob, mx + 11, -68.5 + bob);
        ctx.bezierCurveTo(mx + 7.8, -71 + bob, mx + 7.8, -76 + bob, mx + 10.2, -81 + bob);
        ctx.quadraticCurveTo(mx + 7.4, -82.4 + bob, mx + 4.2, -84.4 + bob);
        ctx.quadraticCurveTo(mx, -82.6 + bob, mx - 4.2, -84.4 + bob);
        ctx.closePath(); ctx.fillStyle = shade(mx - 11, mx + 11, '#132C33', '#3D6C74'); ctx.fill(); edge();
        stroke([mx - 9.6, -79.6 + bob, mx - 6.6, -74 + bob, mx - 9.6, -69.4 + bob], '#8A6A3C', .7);   // armhole trim
        stroke([mx + 9.6, -79.6 + bob, mx + 6.6, -74 + bob, mx + 9.6, -69.4 + bob], '#8A6A3C', .7);
        stroke([mx - 8, -77 + bob, mx, -72.5 + bob, mx + 8, -77 + bob], 'rgba(7,24,28,.6)', .6);      // back yoke
        [-4.4, 0, 4.4].forEach(k => {                                                              // stitched panels
          stroke([mx + k * .8, -73.4 + bob, mx + k * .7, -62 + bob, mx + k, -51 + bob], 'rgba(7,24,28,.5)', .55);
          stroke([mx + k * .8 + .7, -73.2 + bob, mx + k * .7 + .7, -62 + bob, mx + k + .7, -51 + bob], 'rgba(170,214,214,.22)', .4);
        });
        /* belt */
        ctx.fillStyle = shade(mx - 9.4, mx + 9.4, '#3E220F', '#9A6435'); ctx.fillRect(mx - 9.2, -50.6 + bob, 18.4, 3.6);
        stroke([mx - 9.2, -49.8 + bob, mx, -49.8 + bob, mx + 9.2, -49.8 + bob], 'rgba(255,220,160,.5)', .3);
        stroke([mx - 9.2, -47.8 + bob, mx, -47.8 + bob, mx + 9.2, -47.8 + bob], 'rgba(255,220,160,.35)', .3);
        [-5.6, 5.6].forEach(k => { ctx.fillStyle = '#2C170A'; ctx.fillRect(mx + k - .8, -51 + bob, 1.6, 4.4); });
        /* neck, collar, head */
        limb([mx, -82.6 + bob, 5.4], [mx, -85 + bob, 4.9], [mx, -88 + bob, 4.8], shade(mx - 3, mx + 3, SKIN_D, SKIN), null);
        stroke([mx - 4, -84.6 + bob, mx, -83 + bob, mx + 4, -84.6 + bob], '#3D6C74', 2.4);            // standing collar
        oval(mx - 5.2, -91.6 + bob, 1.1, 1.8, SKIN_D); oval(mx + 5.2, -91.6 + bob, 1.1, 1.8, SKIN_D);       // ears
        ctx.beginPath();
        ctx.moveTo(mx - 3.4, -86.6 + bob);
        ctx.bezierCurveTo(mx - 6.3, -89 + bob, mx - 6.4, -100.3 + bob, mx, -100.3 + bob);
        ctx.bezierCurveTo(mx + 6.4, -100.3 + bob, mx + 6.3, -89 + bob, mx + 3.4, -86.6 + bob);
        ctx.quadraticCurveTo(mx, -88.2 + bob, mx - 3.4, -86.6 + bob);
        ctx.closePath(); ctx.fillStyle = shade(mx - 6, mx + 6, HAIR, '#35150E'); ctx.fill(); edge();
        stroke([mx - 3.6, -97.4 + bob, mx - .5, -99.4 + bob, mx + 3, -98 + bob], 'rgba(255,214,150,.38)', .7);
        ctx.restore();
      }

      /* ----- her: flower braid, fitted dress that flares, heels ----- */
      {
        bob = rise(cw);
        const hip = -42 + bob, sx = weight(cw), turn = cw * 6.283;
        const flow = RM ? 0 : Math.sin(turn - .9) * 2.6;                        // the skirt follows the hips, a beat late
        const legs = [[-2.9, gait(cw)], [2.9, gait(cw + .5)]].sort((p, q) => q[1].z - p[1].z);
        legs.forEach(([off, g]) => {
          const hx = wx + off + sx, ax = wx + off * .72, ay = -5 - g.lift * 5 - g.z * 1.2;
          const knee = [(hx + ax) / 2 + off * g.swing * .1, -19 - g.lift * 1.5 - g.z * .5, 3.9 - g.z * .2];
          limb([hx, hip + 8 + g.swing * .7, 5.4], knee, [ax, ay, 1.9], shade(hx - 3, hx + 3, SKIN_D, '#E6B390'), rim);
          if (g.lift > .2) stroke([knee[0] - 1.4, knee[1], knee[0], knee[1] + .6, knee[0] + 1.4, knee[1]], `rgba(120,60,45,${g.lift * .6})`, .5);
          const size = 1 - g.z * .08;
          oval(ax, ay + .9, 1.7 * size, (1.7 + g.lift * .5) * size, '#8E1F24');          // shoe
          limb([ax, ay + 1.2, 1.1], [ax, ay + 3, .8], [ax, ay + 4.8 - g.lift * .8, .7], '#4A0C10');   // heel
        });
        const za = gait(cw).z, fwd = Math.max(0, za), back = Math.max(0, -za);
        ctx.save();
        lean(wx, hip, sx, sx * .014);
        const arm = (s, el, end) => {
          limb([s, -72.5 + bob, 4.2], [el[0], el[1], 2.9], [end[0], end[1], 1.8], shade(el[0] - 2, el[0] + 2, SKIN_D, '#E6B390'), rim);
          oval(end[0], end[1] + .9, 1.15, 1.8, SKIN);
        };
        arm(wx + 7.6, [wx + 10.8 + back * .7 - fwd * .4, -60 + bob - fwd * .7], [wx + 10.6 - fwd * 2.3 + back * 1.4, -47.5 + bob - fwd * 3.6 - back * .7]);
        arm(wx - 7.6, [wx - 11, -59.5 + bob - za * .4], [hand[0] + 1 - sx, hand[1]]);
        /* shoulders and back */
        ctx.beginPath();
        ctx.moveTo(wx - 2.6, -79 + bob);
        ctx.bezierCurveTo(wx - 4, -76 + bob, wx - 9.4, -77 + bob, wx - 8.8, -71 + bob);
        ctx.lineTo(wx - 6.4, -63 + bob); ctx.lineTo(wx + 6.4, -63 + bob);
        ctx.lineTo(wx + 8.8, -71 + bob);
        ctx.bezierCurveTo(wx + 9.4, -77 + bob, wx + 4, -76 + bob, wx + 2.6, -79 + bob);
        ctx.closePath(); ctx.fillStyle = shade(wx - 9, wx + 9, SKIN_D, '#E6B390'); ctx.fill(); edge();
        /* dress */
        const hem = -23 + bob * .3;
        ctx.beginPath();
        ctx.moveTo(wx - 7.2, -70 + bob);
        ctx.quadraticCurveTo(wx, -66.5 + bob, wx + 7.2, -70 + bob);
        ctx.bezierCurveTo(wx + 6.6, -64 + bob, wx + 4.9, -59 + bob, wx + 4.8, -54 + bob);
        ctx.bezierCurveTo(wx + 9.6, -48 + bob, wx + 11, -36 + bob, wx + 16.5 + flow, hem);
        ctx.quadraticCurveTo(wx + 10 + flow, hem + 3.4, wx + 5 + flow * .7, hem + 1.2);
        ctx.quadraticCurveTo(wx + flow * .5, hem + 4.6, wx - 5 + flow * .7, hem + 1.2);
        ctx.quadraticCurveTo(wx - 10 + flow, hem + 3.4, wx - 16.5 + flow, hem);
        ctx.bezierCurveTo(wx - 11, -36 + bob, wx - 9.6, -48 + bob, wx - 4.8, -54 + bob);
        ctx.bezierCurveTo(wx - 4.9, -59 + bob, wx - 6.6, -64 + bob, wx - 7.2, -70 + bob);
        ctx.closePath(); ctx.fillStyle = shade(wx - 17, wx + 17, '#D9AE55', '#FFF5B5'); ctx.fill(); edge();
        /* pleats catch the light */
        [[-.62, .3], [-.24, .22], [.2, .22], [.6, .3]].forEach(([k, a]) => {
          stroke([wx + k * 4.6, -52 + bob, wx + k * 9, -40 + bob, wx + k * 15 + flow, hem + 1], `rgba(158,104,30,${a})`, 1.15);
          stroke([wx + k * 4.6 + 1.2, -51 + bob, wx + k * 9 + 1.6, -40 + bob, wx + k * 15 + flow + 2.2, hem + .8], 'rgba(255,255,226,.5)', .55);
        });
        stroke([wx - 4.9, -54 + bob, wx, -52.2 + bob, wx + 4.9, -54 + bob], '#8E1F24', 1.6);        // sash
        stroke([wx - 5.6, -69.2 + bob, wx - 4.6, -74 + bob, wx - 3.4, -77 + bob], '#F4D985', .9);    // straps
        stroke([wx + 5.6, -69.2 + bob, wx + 4.6, -74 + bob, wx + 3.4, -77 + bob], '#F4D985', .9);
        /* neck and hair */
        limb([wx, -78 + bob, 3.8], [wx, -80 + bob, 3.5], [wx, -83 + bob, 3.5], SKIN, null);
        const lag = RM ? 0 : Math.sin(turn - 1.7) * 2.3;                 // the braid swings after the body
        /* hair drawn back from the head into the braid */
        ctx.beginPath();
        ctx.moveTo(wx, -94.6 + bob);
        ctx.bezierCurveTo(wx - 6.4, -94.6 + bob, wx - 6.8, -86 + bob, wx - 5.6, -81.5 + bob);
        ctx.quadraticCurveTo(wx - 4, -77.4 + bob, wx - 2.6, -77 + bob);
        ctx.lineTo(wx + 2.6, -77 + bob);
        ctx.quadraticCurveTo(wx + 4, -77.4 + bob, wx + 5.6, -81.5 + bob);
        ctx.bezierCurveTo(wx + 6.8, -86 + bob, wx + 6.4, -94.6 + bob, wx, -94.6 + bob);
        ctx.closePath(); ctx.fillStyle = shade(wx - 7, wx + 7, HAIR, '#43190F'); ctx.fill(); edge();
        stroke([wx - 3.8, -91.6 + bob, wx - .4, -94 + bob, wx + 3.4, -92.2 + bob], 'rgba(255,214,150,.45)', .8);
        [-4.2, -1.6, 1.6, 4.2].forEach(k => stroke([wx + k, -90.5 + bob, wx + k * 1.05, -83 + bob, wx + k * .25, -77.5 + bob], 'rgba(205,128,82,.4)', .5));
        /* the braid: crossed locks that get smaller towards the tip and swing as she walks */
        const N = 13, top = -77.4 + bob, step = 3.15;
        const at = i => wx + lag * Math.pow(i / N, 1.6);
        for (let i = 0; i < N; i++) {
          const size = 1 - i / N * .45, cx = at(i), cy = top + i * step;
          [-1, 1].forEach(side => {
            const ox = cx + side * 1.7 * size, oy = cy + (side > 0 ? 1.5 : 0);
            oval(ox, oy, 2.9 * size, 2.05 * size, shade(ox - 3 * size, ox + 3 * size, '#220B06', '#57200F'), side * .72);
            stroke([ox - side * 1.8 * size, oy - 1.1 * size, ox, oy - .5 * size, ox + side * 1.3 * size, oy + .9 * size], 'rgba(214,138,88,.6)', .45);
          });
        }
        /* jasmine and small roses woven in */
        [[1, -2.2, 'w'], [3, 2.1, 'r'], [5, -1.6, 'w'], [7, 1.8, 'w'], [9, -1.4, 'r'], [11, 1, 'w']].forEach(([i, dx, kind]) => {
          const fx = at(i) + dx, fy = top + i * step + 1;
          if (kind === 'r') { oval(fx, fy, 1.5, 1.5, '#C8323B'); oval(fx - .2, fy - .2, .65, .65, '#F08A86'); return; }
          for (let k = 0; k < 5; k++) oval(fx + Math.cos(k * 1.2566) * .95, fy + Math.sin(k * 1.2566) * .95, .72, .72, '#FFFDF2');
          oval(fx, fy, .5, .5, '#F2B33D');
        });
        /* ribbon and the loose end */
        const tx = at(N), ty = top + N * step;
        ctx.beginPath();
        ctx.moveTo(tx - 1.6, ty);
        ctx.quadraticCurveTo(tx - 2.8 + lag * .5, ty + 4, tx - 1.4 + lag * .8, ty + 7.4);
        ctx.quadraticCurveTo(tx + .2 + lag * .6, ty + 4.6, tx + 1.8 + lag * .7, ty + 6.4);
        ctx.quadraticCurveTo(tx + 2.4, ty + 3, tx + 1.6, ty);
        ctx.closePath(); ctx.fillStyle = shade(tx - 3, tx + 3, HAIR, '#43190F'); ctx.fill();
        stroke([tx - 1.9, ty + .2, tx, ty + 1, tx + 1.9, ty + .2], '#C8323B', 1.5);
        oval(wx + 4.6, -90 + bob, 1.3, 1.3, '#FFF3A8'); oval(wx + 4.6, -90 + bob, .55, .55, '#8E1F24');   // flower clip
        ctx.restore();
      }
      oval(hand[0], hand[1] + 1.1, 2, 2.1, SKIN);                                                        // clasped hands
      ctx.restore();
    };
    /* ground shadow and a warm halo, instead of a costly blur around every shape */
    ctx.save(); ctx.globalAlpha = alpha;
    let g = ctx.createRadialGradient(x, feetY - 55 * u, 8 * u, x, feetY - 55 * u, 62 * u);
    g.addColorStop(0, rgb(GLOW, .2 + .1 * night)); g.addColorStop(1, rgb(GLOW, 0));
    ctx.fillStyle = g; ctx.fillRect(x - 62 * u, feetY - 117 * u, 124 * u, 124 * u);
    ctx.fillStyle = 'rgba(12,4,3,.45)'; ctx.beginPath(); ctx.ellipse(x, feetY + 1, 36 * u, 4.6 * u, 0, 0, 6.283); ctx.fill();
    ctx.restore();
    if (!LITE) drawAll(true);
    drawAll(false);
  }

  /* ---- scene progress ---- */
  let target = 0, cur = 0, visible = true;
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
  let lastP = -1, lastT = 0, lastMx = 9;
  function loop(time) {
    if (visible || Math.abs(target - cur) > 1e-4) {
      cur = RM ? target : cur + (target - cur) * (LITE ? .14 : .085);
      if (Math.abs(target - cur) < 1e-4) cur = target;
      if (!LITE) { mouse.x += (mouse.tx - mouse.x) * .05; mouse.y += (mouse.ty - mouse.y) * .05; }
      const changed = cur !== lastP || Math.abs(mouse.x - lastMx) > .002;
      if (visible && changed && !(LITE && time - lastT < 30)) { render(cur, time); paintDom(cur); lastP = cur; lastMx = mouse.x; lastT = time; }
    }
    requestAnimationFrame(loop);
  }
  if (!LITE) window.addEventListener('pointermove', e => {
    mouse.tx = (e.clientX / innerWidth - .5) * 2; mouse.ty = (e.clientY / innerHeight - .5) * 2;
  }, { passive: true });

  /* ================= PAGE-WIDE SCROLL MOTION ================= */

  // split text into masked words
  function splitWords(el) {
    let i = 0;
    const walk = node => {
      [...node.childNodes].forEach(n => {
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
    };
    walk(el);
  }
  $$('[data-split]').forEach(el => { el.setAttribute('aria-label', el.textContent.trim()); splitWords(el); });

  // scrubbed paragraph: words ink in as you scroll
  const scrubEl = $('#scrub');
  const scrubWords = [];
  (function () {
    const words = scrubEl.textContent.trim().split(/\s+/);
    scrubEl.setAttribute('aria-label', words.join(' '));
    scrubEl.textContent = '';
    words.forEach((w, i) => { const s = document.createElement('span'); s.className = 'sw'; s.textContent = w; s.setAttribute('aria-hidden', 'true'); scrubEl.append(s, ' '); scrubWords.push(s); });
  })();

  // menu
  const V = 'veg', N = 'nonveg';
  const MENU = [
    ['Small plates, vegetarian', true, [
      ['Beetroot Tikki Chaat', V], ['Palak Patta Chaat', V], ['Falafel Mezze Platter', V],
      ['Stuffed Tandoori Mushroom', V, 'With truffle malai cream'], ['Rajma Galouti', V], ['Roghani Paneer Tikka', V],
      ['4 Cheese Tandoori Aloo', V], ['Pav Bhaji Bunny Chow', V], ['Mixed Bean & Avocado Tacos', V]]],
    ['Small plates, non-vegetarian', true, [
      ['Kashmiri Chicken Tikka', N], ['Delhi 6 Butter Chicken', N], ['Korean BBQ Chicken Wings', N], ['Lebanese Garlic Chicken', N],
      ['Parda Chicken Seekh', N], ['Mutton Shikampuri', N], ['Amritsari Fish & Chips', N], ['Lahori Jhinga', N, 'Prawns']]],
    ['Mains and global', false, [
      ['Alfredo Pasta'], ['Sushi'], ['Wood-fired Italian Pizzas'], ['Wok-tossed Asian Bowls'], ['Biryani'], ['Burgers'], ['Café classics']]],
    ['Soups, salads and sweets', false, [
      ['Tibetan Thukpa'], ['Tomato & Coriander Shorba'], ['Summer Melon Feta Salad'], ['RL Signature Caesar Salad'], ['Tres Leches'], ['Gulab Jamun']]],
    ['Coffee and mocktails', false, [
      ['Romeo Delight', '', 'Signature mocktail'], ['Handcrafted mocktails'], ['Smoothies'], ['Barista-style specialty coffees']]]
  ];
  const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  $('#menuList').innerHTML = MENU.map(([name, dots, items], c) =>
    `<div class="cat"><div class="cat-head"><span class="n">0${c + 1}</span><h3>${esc(name)}</h3></div><ul>${items.map(([n, d, note], i) =>
      `<li style="--d:${(i % 6) * 70}ms">${dots ? `<span class="dot ${d}" title="${d === V ? 'Vegetarian' : 'Non-vegetarian'}"></span>` : ''}<div><h4>${esc(n)}</h4>${note ? `<p>${esc(note)}</p>` : ''}</div></li>`).join('')}</ul></div>`).join('');

  // on phones the menu is an accordion, so the page stays short
  $$('.cat').forEach((c, i) => {
    if (i === 0) c.classList.add('open');
    const head = $('.cat-head', c); head.setAttribute('role', 'button'); head.tabIndex = 0; head.setAttribute('aria-expanded', String(i === 0));
    const toggle = () => {
      if (!matchMedia('(max-width: 900px)').matches) return;
      const o = !c.classList.contains('open');
      $$('.cat').forEach(x => { x.classList.remove('open'); $('.cat-head', x).setAttribute('aria-expanded', 'false'); });   // one section open at a time
      if (o) { c.classList.add('open'); head.setAttribute('aria-expanded', 'true'); setTimeout(() => c.scrollIntoView({ block: 'start', behavior: 'smooth' }), 60); }
    };
    head.addEventListener('click', toggle);
    head.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } });
  });

  // intersection reveals
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: .15, rootMargin: '0px 0px -8% 0px' });
  $$('[data-reveal],[data-split],.cat li').forEach(el => RM ? el.classList.add('in') : io.observe(el));

  // floors: tower lights follow the floor in view
  const slabs = $$('#tower .slab'), floors = $$('.floor');
  const fio = new IntersectionObserver(es => es.forEach(e => {
    if (!e.isIntersecting) return;
    floors.forEach(c => c.classList.toggle('active', c === e.target));
    slabs.forEach(s => s.classList.toggle('active', s.dataset.f === e.target.dataset.floor));
  }), { rootMargin: '-42% 0px -42% 0px' });
  floors.forEach(c => fio.observe(c));

  // ---- A day at Romeo Lane: one pinned scene, driven by the hour ----
  const day = $('#day'), dStage = $('#dayStage');
  const dSun = $('#dSun'), dMoon = $('#dMoon'), dStars = $('#dStars'), dBeams = $('#dBeams'), dBall = $('#dBall');
  const gDay = $('#gDay'), gEve = $('#gEve'), gDj = $('#gDj');
  const dClock = $('#dClock'), dAmpm = $('#dAmpm');
  const dCaps = $$('.d-cap'), dTicks = $$('.d-ticks li'), dGlows = $$('.d-glow');
  for (let i = 0; i < (LITE ? 26 : 70); i++) {
    const st = document.createElement('i');
    st.style.left = (hash(i, 31) * 100).toFixed(1) + '%'; st.style.top = (hash(i, 32) * 100).toFixed(1) + '%';
    st.style.animationDelay = (-hash(i, 33) * 3).toFixed(2) + 's';
    if (hash(i, 34) > .8) st.style.width = st.style.height = '3px';
    dStars.appendChild(st);
  }
  (function skyline() {                                   // little street skyline with windows that light at night
    const svg = $('#dSkyline'); let x = -10, html = '', wins = '', k = 0;
    while (x < 1210) {
      const w = 46 + hash(k, 41) * 60, h = 50 + hash(k, 42) * 100, y = 170 - h;
      html += `<rect class="b" x="${x.toFixed(0)}" y="${y.toFixed(0)}" width="${w.toFixed(0)}" height="${h.toFixed(0)}"/>`;
      for (let r = 0; r < Math.floor(h / 22); r++) for (let c = 0; c < Math.floor(w / 18); c++)
        if (hash(k, r, c, 43) > .55) wins += `<rect class="win" x="${(x + 8 + c * 18).toFixed(0)}" y="${(y + 10 + r * 22).toFixed(0)}" width="7" height="10"/>`;
      x += w + 4 + hash(k, 44) * 10; k++;
    }
    svg.innerHTML = html + '<g id="dWins" class="win-g">' + wins + '</g>';
  })();
  const dWins = $('#dWins');
  const STOPS = [
    [12, [205, 227, 232], [255, 248, 202]],
    [15, [255, 243, 180], [255, 214, 150]],
    [18.5, [107, 11, 12], [255, 170, 110]],
    [21, [45, 18, 13], [120, 30, 24]],
    [23.5, [26, 10, 8], [45, 18, 13]]
  ];
  const T_AT = [[0, 12], [.2, 14], [.4, 17], [.6, 22], [.8, 23], [1, 23.5]];   // scroll share -> hour
  function hourAt(p) {
    for (let i = 1; i < T_AT.length; i++) if (p <= T_AT[i][0]) return lerp(T_AT[i - 1][1], T_AT[i][1], (p - T_AT[i - 1][0]) / (T_AT[i][0] - T_AT[i - 1][0]));
    return 23.5;
  }
  function skyAt(t) {
    for (let i = 1; i < STOPS.length; i++) if (t <= STOPS[i][0]) {
      const k = (t - STOPS[i - 1][0]) / (STOPS[i][0] - STOPS[i - 1][0]);
      return [mix(STOPS[i - 1][1], STOPS[i][1], k), mix(STOPS[i - 1][2], STOPS[i][2], k)];
    }
    return [STOPS[4][1], STOPS[4][2]];
  }
  let lastCap = -1;
  function paintDay(p) {
    const t = hourAt(p), [top, bot] = skyAt(t);
    const fg = mix([45, 18, 13], [255, 248, 202], sm(16.6, 17.8, t));
    dStage.style.setProperty('--d-top', rgb(top)); dStage.style.setProperty('--d-bot', rgb(bot));
    dStage.style.setProperty('--d-fg', rgb(fg));
    dStage.style.setProperty('--d-line', rgb(mix(bot, [45, 18, 13], .5 + .35 * sm(17, 21, t))));
    const night = sm(18, 21, t);
    // sun and moon travel their arcs
    const vw = dStage.clientWidth, vh = dStage.clientHeight;
    const us = clamp((t - 12) / 7.6);
    const sx = lerp(.34, .96, us) * vw, sy = (.6 - Math.sin(Math.PI * us) * .42) * vh;
    dSun.style.transform = `translate3d(${sx}px,${sy}px,0)`;
    dSun.style.opacity = String(1 - sm(18.6, 19.6, t));
    const um = clamp((t - 19.2) / 4.3);
    dMoon.style.transform = `translate3d(${lerp(.4, .84, um) * vw}px,${(.5 - Math.sin(Math.PI * um) * .3) * vh}px,0)`;
    dMoon.style.opacity = String(sm(19.4, 20.6, t));
    dStars.style.opacity = String(night * .9);
    dWins.style.opacity = String(night * .9);
    dGlows.forEach(g => g.style.opacity = String(sm(17, 19.5, t)));
    // what is on the table
    const vDay = 1 - sm(16, 17.2, t), vEve = sm(16.6, 17.8, t) * (1 - sm(21, 22, t)), vDj = sm(21.7, 22.5, t);
    [[gDay, vDay], [gEve, vEve], [gDj, vDj]].forEach(([g, v]) => { g.style.opacity = v.toFixed(3); g.style.transform = `translateY(${((1 - v) * 38).toFixed(1)}px)`; });
    dBall.style.opacity = vDj.toFixed(3);
    dBeams.style.opacity = (vDj * .85 * (1 - sm(23.2, 23.5, t) * .8)).toFixed(3);
    // clock
    const hh = Math.floor(t), mm = Math.floor((t - hh) * 60);
    dClock.textContent = `${hh % 12 || 12}:${String(mm).padStart(2, '0')}`;
    dAmpm.textContent = hh >= 12 ? 'PM' : 'AM';
    const ci = Math.min(4, Math.floor(p * 5));
    if (ci !== lastCap) { dCaps.forEach((c, i) => c.classList.toggle('on', i === ci)); dTicks.forEach((c, i) => c.classList.toggle('on', i === ci)); lastCap = ci; }
  }

  const bar = $('#progressBar'), night = $('#night'), nightBg = $('#nightBg');
  const rowA = $('#rowA'), rowB = $('#rowB'), mark = $('#mark');
  const speeds = $$('[data-speed]');
  let lastY = scrollY, ticking = false;

  function onScroll() {
    readProgress();
    const y = scrollY, vh = innerHeight, max = document.documentElement.scrollHeight - vh;
    bar.style.transform = `scaleX(${max > 0 ? y / max : 0})`;

    // nav: transparent over the scene, solid cream afterwards, hides on the way down
    const inJourney = target < .96;
    nav.classList.toggle('solid', !inJourney);
    const dir = y - lastY;
    if (!inJourney && dir > 6) nav.classList.add('hide'); else if (dir < -6 || inJourney) nav.classList.remove('hide');
    lastY = y;

    // scrubbed words
    const sr = scrubEl.getBoundingClientRect();
    const sp = RM ? 1 : clamp((vh * .85 - sr.top) / (sr.height + vh * .3));
    const n = scrubWords.length;
    scrubWords.forEach((w, i) => { w.style.opacity = RM ? 1 : (.16 + .84 * clamp((sp * 1.15 - i / n) / .12)).toFixed(3); });

    if (!RM) {
      // the day scene
      const dr = day.getBoundingClientRect();
      if (dr.bottom > -50 && dr.top < vh + 50) paintDay(clamp(-dr.top / Math.max(1, day.offsetHeight - vh)));

      // night: circle opens from the lantern-lit centre, text bands drift
      const nr = night.getBoundingClientRect();
      const t = clamp((vh - nr.top) / (vh * 1.05));
      nightBg.style.clipPath = `circle(${(t * 135).toFixed(1)}% at 50% 62%)`;
      const drift = (vh - nr.top) * .32;
      rowA.style.transform = `translate3d(${-drift}px,0,0)`;
      rowB.style.transform = `translate3d(${drift - 1100}px,0,0)`;

      // parallax decor
      if (!LITE) speeds.forEach(el => {
        const r = el.getBoundingClientRect();
        el.style.transform = `translate3d(0,${((r.top + r.height / 2 - vh / 2) * -parseFloat(el.dataset.speed)).toFixed(1)}px,0)`;
      });

      // footer wordmark slides in
      const mr = mark.getBoundingClientRect();
      const mt = clamp((vh - mr.top) / (vh * .7));
      mark.style.transform = `translate3d(${((1 - mt) * 38).toFixed(1)}%,0,0)`;
    }
    ticking = false;
  }
  const queue = () => { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } };
  window.addEventListener('scroll', queue, { passive: true });
  window.addEventListener('resize', () => { resize(); readProgress(); queue(); });

  resize(true); readProgress(); cur = target; onScroll();
  requestAnimationFrame(loop);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { render(cur, 0); onScroll(); });
  window.addEventListener('load', onScroll);

  /* open / closed (IST) */
  (function () {
    const el = $('#status');
    const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date());
    const mins = (+parts.find(p => p.type === 'hour').value % 24) * 60 + +parts.find(p => p.type === 'minute').value;
    const isOpen = mins >= 12 * 60 && mins < 23 * 60 + 30;
    el.textContent = isOpen ? 'Open now' : 'Closed now';
    el.classList.add(isOpen ? 'open' : 'closed');
  })();
  $('#yr').textContent = new Date().getFullYear();
})();
