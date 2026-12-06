(() => {
  'use strict';

  const main = document.getElementById('scene');
  const mctx = main.getContext('2d');
  const off = document.createElement('canvas');
  const octx = off.getContext('2d');

  const MOTION = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0.4 : 1;
  const SW = 0.075; // how far the bouquet sways in the wind
  const N = 22;     // samples along each petal edge
  const TAU = Math.PI * 2;

  let W, H, DPR, U, OX, OY;
  let boost = 0;

  function rng(seed) {
    return function () {
      seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ---------- bouquet layout (units of U, origin = where the stems are tied) ---------- */
  const flowers = [
    { x: -0.30, y: -1.05, R: 0.36, rot: -0.5, tilt: 0.85, seed: 11, st: 0.7,  pal: 'pink' },
    { x:  0.30, y: -0.80, R: 0.36, rot:  0.3, tilt: 0.80, seed: 23, st: 2.6,  pal: 'pink' },
    { x:  0.40, y: -0.38, R: 0.22, rot:  0.2, tilt: 0.70, seed: 51, st: 1.2,  pal: 'faded', droop: true },
    { x: -0.12, y: -0.42, R: 0.36, rot:  0.9, tilt: 0.75, seed: 37, st: -0.3, pal: 'pink' }
  ];
  const leaves = [
    { bx: 0.00, by: -0.25, tx: -0.42, ty: -0.95, w: 0.07 },
    { bx: 0.02, by: -0.30, tx:  0.38, ty: -1.00, w: 0.07 },
    { bx: -0.02, by: -0.50, tx: -0.10, ty: -1.25, w: 0.06 }
  ];
  const bud = { x: 0.10, y: -1.38, len: 0.26 };

  flowers.forEach((f) => {
    const r = rng(f.seed);
    f.petals = [];
    for (let i = 0; i < 6; i++) {
      const spots = [];
      const n = f.pal === 'faded' ? 6 : 30;
      for (let k = 0; k < n; k++) {
        spots.push({ u: 0.1 + Math.pow(r(), 1.2) * 0.65, v: (r() * 2 - 1) * 0.75, r: 0.5 + r() * 1.1 });
      }
      const hairs = [];
      for (let k = 0; k < 2 * (N + 1); k++) hairs.push({ l: 1.5 + r() * 5, j: (r() - 0.5) * 1.6 });
      f.petals.push({
        spots, hairs,
        phase: r() * TAU,
        len: 0.9 + r() * 0.18,
        wid: 0.9 + r() * 0.2,
        curl: 0.1 + r() * 0.25
      });
    }
    f.stamen = [];
    for (let j = 0; j < 6; j++) {
      f.stamen.push({ a: f.st + (j - 2.5) * 0.25 + (r() - 0.5) * 0.12, l: 0.62 + r() * 0.2 });
    }
  });

  /* ---------- wind ---------- */
  function wind(t, x) {
    const tt = t - x * 0.4;
    const base =
      0.55 * Math.sin(tt * 1.7) +
      0.30 * Math.sin(tt * 3.1 + 1.3) +
      0.40 * Math.sin(tt * 0.6 + 2.0);
    return base * (0.75 + 0.25 * Math.sin(t * 0.5)) * MOTION + boost;
  }

  // world (U units) -> screen, with sway growing toward the top of the bouquet
  function P(x, y, t) {
    const h = -y;
    const w = wind(t, x);
    return [OX + (x + SW * w * h * h) * U, OY + y * U + Math.abs(w) * 0.012 * h * U];
  }

  /* ---------- petals ---------- */
  function petalGeo(u, L, Wd, curl, ph, flut) {
    const hw = Wd * Math.pow(Math.sin(Math.PI * Math.pow(u, 0.75)), 0.95) *
      (1 - 0.12 * u) * (1 + 0.1 * Math.sin(u * 15 + ph) * u);
    const c = curl + flut;
    return { x: L * u * (1 - 0.15 * c * u), yc: c * L * u * u, hw };
  }

  function petalGradient(c, L, inner, pal) {
    const g = c.createLinearGradient(0, 0, L, 0);
    if (pal === 'faded') {
      g.addColorStop(0, '#b9c97a');
      g.addColorStop(0.3, '#e6d99a');
      g.addColorStop(0.7, '#e8c9bd');
      g.addColorStop(1, '#f1d4d8');
    } else {
      g.addColorStop(0, '#9fc239');
      g.addColorStop(0.14, '#d6d63f');
      g.addColorStop(0.30, inner ? '#ea3a7c' : '#e0306f');
      g.addColorStop(0.62, inner ? '#dc2068' : '#d1155f');
      g.addColorStop(1, '#ff4f96');
    }
    return g;
  }

  function drawPetal(c, f, p, inner, t, s, wv) {
    const R = f.R * U;
    const L = R * (inner ? 0.92 : 1) * p.len;
    const Wd = R * (inner ? 0.40 : 0.30) * p.wid;
    const faded = f.pal === 'faded';
    const flut = (Math.sin(t * 3.6 + p.phase) * 0.05 * (0.5 + Math.abs(wv)) + wv * 0.06) * MOTION;
    const curl = p.curl + (f.droop ? 0.25 : 0);

    const top = [], bot = [];
    for (let k = 0; k <= N; k++) {
      const g = petalGeo(k / N, L, Wd, curl, p.phase, flut);
      top.push([g.x, g.yc - g.hw]);
      bot.push([g.x, g.yc + g.hw]);
    }

    c.beginPath();
    c.moveTo(top[0][0], top[0][1]);
    for (let k = 1; k <= N; k++) c.lineTo(top[k][0], top[k][1]);
    for (let k = N; k >= 0; k--) c.lineTo(bot[k][0], bot[k][1]);
    c.closePath();
    c.fillStyle = petalGradient(c, L, inner, f.pal);
    c.fill();

    // centre stripe along the petal
    const mid = [];
    for (let k = 0; k <= 16; k++) {
      const g = petalGeo(0.03 + (k / 16) * 0.65, L, Wd, curl, p.phase, flut);
      mid.push([g.x, g.yc]);
    }
    const sg = c.createLinearGradient(0, 0, L * 0.7, 0);
    const sc = faded ? '230,225,150' : '205,230,70';
    sg.addColorStop(0, 'rgba(' + sc + ',0.9)');
    sg.addColorStop(1, 'rgba(' + sc + ',0)');
    c.beginPath();
    c.moveTo(mid[0][0], mid[0][1]);
    for (let k = 1; k < mid.length; k++) c.lineTo(mid[k][0], mid[k][1]);
    c.lineCap = 'round'; c.lineJoin = 'round';
    c.strokeStyle = sg; c.lineWidth = Wd * 0.45; c.stroke();
    c.strokeStyle = 'rgba(90,0,45,0.28)'; c.lineWidth = Math.max(1, 1.2 * s); c.stroke();

    // dark spots
    c.fillStyle = faded ? 'rgba(150,90,100,0.5)' : 'rgba(90,5,60,0.75)';
    c.beginPath();
    for (const sp of p.spots) {
      const g = petalGeo(sp.u, L, Wd, curl, p.phase, flut);
      const x = g.x, y = g.yc + sp.v * g.hw, r = sp.r * 2.2 * s;
      c.moveTo(x + r, y);
      c.arc(x, y, r, 0, TAU);
    }
    c.fill();

    // glowing, fuzzy edge
    const edge = () => {
      c.beginPath();
      c.moveTo(top[0][0], top[0][1]);
      for (let k = 1; k <= N; k++) c.lineTo(top[k][0], top[k][1]);
      for (let k = N; k >= 0; k--) c.lineTo(bot[k][0], bot[k][1]);
      c.closePath();
    };
    edge(); c.strokeStyle = 'rgba(235,210,255,0.14)'; c.lineWidth = 6 * s; c.stroke();
    edge(); c.strokeStyle = 'rgba(235,210,255,0.30)'; c.lineWidth = 3 * s; c.stroke();
    edge(); c.strokeStyle = 'rgba(255,240,255,0.80)'; c.lineWidth = Math.max(1, 1.2 * s); c.stroke();

    // tiny hairs
    c.beginPath();
    let hi = 0;
    for (let side = 0; side < 2; side++) {
      const arr = side === 0 ? top : bot;
      const sign = side === 0 ? 1 : -1;
      for (let k = 1; k < N; k++) {
        const a = arr[k - 1], b = arr[k + 1];
        const tx = b[0] - a[0], ty = b[1] - a[1];
        const tl = Math.hypot(tx, ty) || 1;
        const nx = (ty / tl) * sign, ny = (-tx / tl) * sign;
        const h = p.hairs[hi++];
        const len = h.l * s;
        c.moveTo(arr[k][0], arr[k][1]);
        c.lineTo(arr[k][0] + nx * len + h.j * s, arr[k][1] + ny * len);
      }
    }
    c.strokeStyle = 'rgba(255,235,255,0.75)';
    c.lineWidth = Math.max(1, 0.9 * s);
    c.stroke();
  }

  function drawStamens(c, f, R, s, t, wv) {
    const faded = f.pal === 'faded';
    c.lineCap = 'round';
    for (let j = 0; j < 6; j++) {
      const sp = f.stamen[j];
      const a = sp.a + (Math.sin(t * 3 + j) * 0.05 + wv * 0.08) * MOTION;
      const ls = R * sp.l;
      const tx = Math.cos(a) * ls, ty = Math.sin(a) * ls;
      const mx = Math.cos(a) * ls * 0.5 - Math.sin(a) * ls * 0.12;
      const my = Math.sin(a) * ls * 0.5 + Math.cos(a) * ls * 0.12;
      c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(mx, my, tx, ty);
      c.strokeStyle = faded ? '#cfd69a' : '#c4e257';
      c.lineWidth = 2.6 * s; c.stroke();
      c.save(); c.translate(tx, ty); c.rotate(a + 0.3);
      c.fillStyle = faded ? '#a98a5a' : '#b8641f';
      c.beginPath(); c.ellipse(0, 0, R * 0.085, R * 0.032, 0, 0, TAU); c.fill();
      c.fillStyle = 'rgba(255,190,110,0.5)';
      c.beginPath(); c.ellipse(-R * 0.02, -R * 0.01, R * 0.05, R * 0.012, 0, 0, TAU); c.fill();
      c.restore();
    }
    // the longer pistil
    const a = f.st + 0.05 + wv * 0.06 * MOTION;
    const ls = R * 0.92;
    const tx = Math.cos(a) * ls, ty = Math.sin(a) * ls;
    c.beginPath(); c.moveTo(0, 0);
    c.quadraticCurveTo(Math.cos(a) * ls * 0.5 + Math.sin(a) * ls * 0.08, Math.sin(a) * ls * 0.5 - Math.cos(a) * ls * 0.08, tx, ty);
    c.strokeStyle = faded ? '#d8dca8' : '#b4d84a';
    c.lineWidth = 3.6 * s; c.stroke();
    c.fillStyle = faded ? '#e0e0b0' : '#c7e36a';
    c.beginPath(); c.arc(tx, ty, R * 0.035, 0, TAU); c.fill();
  }

  function drawLily(c, f, t) {
    const wv = wind(t, f.x);
    const [cx, cy] = P(f.x, f.y, t);
    const R = f.R * U;
    const s = R / 140;
    c.save();
    c.translate(cx, cy);
    c.rotate(f.rot + wv * 0.12);
    c.scale(1, f.tilt);

    // outer petals first, then inner ones
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < 3; i++) {
        const idx = pass ? i * 2 + 1 : i * 2;
        const p = f.petals[idx];
        c.save();
        c.rotate(idx * Math.PI / 3 + Math.sin(t * 2 + p.phase) * 0.03 * MOTION);
        drawPetal(c, f, p, pass === 1, t, s, wv);
        c.restore();
      }
    }

    // green-yellow throat
    const gr = c.createRadialGradient(0, 0, 0, 0, 0, R * 0.26);
    const tc = f.pal === 'faded' ? '210,220,150' : '190,230,70';
    gr.addColorStop(0, 'rgba(' + tc + ',0.95)');
    gr.addColorStop(1, 'rgba(' + tc + ',0)');
    c.fillStyle = gr;
    c.beginPath(); c.arc(0, 0, R * 0.26, 0, TAU); c.fill();

    drawStamens(c, f, R, s, t, wv);
    c.restore();
  }

  /* ---------- stems, leaves, bud ---------- */
  function drawStem(c, tx, ty, cx, cy, t, wd) {
    const a = P(0, 0, t), b = P(tx, ty, t), m = P(cx, cy, t);
    c.beginPath(); c.moveTo(a[0], a[1]); c.quadraticCurveTo(m[0], m[1], b[0], b[1]);
    c.lineCap = 'round';
    c.strokeStyle = '#17512a'; c.lineWidth = wd * U; c.stroke();
    c.strokeStyle = 'rgba(80,180,95,0.55)'; c.lineWidth = wd * U * 0.3; c.stroke();
  }

  function drawLeaf(c, l, t) {
    const b = P(l.bx, l.by, t), tip = P(l.tx, l.ty, t);
    const dx = tip[0] - b[0], dy = tip[1] - b[1];
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len, ny = dx / len, w = l.w * U;
    c.beginPath();
    c.moveTo(b[0], b[1]);
    c.quadraticCurveTo(b[0] + dx * 0.5 + nx * w, b[1] + dy * 0.5 + ny * w, tip[0], tip[1]);
    c.quadraticCurveTo(b[0] + dx * 0.5 - nx * w * 0.6, b[1] + dy * 0.5 - ny * w * 0.6, b[0], b[1]);
    const g = c.createLinearGradient(b[0], b[1], tip[0], tip[1]);
    g.addColorStop(0, '#1a5a2a'); g.addColorStop(1, '#2f8a3f');
    c.fillStyle = g; c.fill();
    c.strokeStyle = 'rgba(190,255,200,0.25)'; c.lineWidth = 1; c.stroke();
  }

  function drawBud(c, t) {
    const base = P(bud.x, bud.y, t);
    const w = wind(t, bud.x);
    const len = bud.len * U, bw = len * 0.28;
    c.save();
    c.translate(base[0], base[1]);
    c.rotate(0.12 + w * 0.14);
    const g = c.createLinearGradient(-bw, 0, bw, 0);
    g.addColorStop(0, '#c4e45e'); g.addColorStop(0.5, '#86b52d'); g.addColorStop(1, '#3f6e1a');
    c.beginPath();
    c.moveTo(0, 0);
    c.bezierCurveTo(-bw * 1.3, -len * 0.25, -bw * 1.1, -len * 0.8, 0, -len);
    c.bezierCurveTo(bw * 1.1, -len * 0.8, bw * 1.3, -len * 0.25, 0, 0);
    c.fillStyle = g; c.fill();
    c.strokeStyle = 'rgba(235,255,210,0.35)'; c.lineWidth = Math.max(1, U * 0.004); c.stroke();
    c.restore();
  }

  function drawScene(c, t) {
    c.globalCompositeOperation = 'source-over';
    c.globalAlpha = 1;
    c.fillStyle = '#000';
    c.fillRect(0, 0, W, H);

    leaves.forEach((l) => drawLeaf(c, l, t));
    flowers.forEach((f) => drawStem(c, f.x, f.y, f.x * 0.2, f.y * 0.6, t, 0.02));
    drawStem(c, bud.x, bud.y, 0.02, bud.y * 0.6, t, 0.016);

    // blue tie where the stems meet
    const o = P(0, 0, t);
    c.lineCap = 'round';
    c.strokeStyle = '#17512a'; c.lineWidth = 0.02 * U;
    [-0.03, 0, 0.03].forEach((dx) => {
      c.beginPath(); c.moveTo(o[0], o[1]); c.lineTo(o[0] + dx * U, o[1] + 0.07 * U); c.stroke();
    });
    c.fillStyle = 'rgba(45,108,223,0.9)';
    c.fillRect(o[0] - 0.045 * U, o[1] - 0.012 * U, 0.09 * U, 0.024 * U);

    drawBud(c, t);
    flowers.forEach((f) => drawLily(c, f, t));
  }

  /* ---------- the windy scanline look ---------- */
  const streaks = [];

  function composite(t) {
    const g = wind(t, 0.5);
    const ag = Math.min(1.4, Math.abs(g));
    const dir = g >= 0 ? 1 : -1;

    mctx.globalCompositeOperation = 'source-over';
    mctx.globalAlpha = 1;
    mctx.fillStyle = '#000';
    mctx.fillRect(0, 0, W, H);

    // sheared horizontal strips
    const sh = Math.max(2, Math.round(3 * DPR));
    const amp = W * 0.011 * (0.25 + ag) * MOTION;
    for (let y = 0; y < H; y += sh) {
      const yy = y / DPR;
      const dx = amp * (0.6 * Math.sin(yy * 0.05 + t * 8) + 0.8 * Math.sin(yy * 0.012 - t * 3.1));
      mctx.drawImage(off, 0, y, W, sh, dx, y, W, sh);
    }

    // ghost trail behind the motion
    const blur = W * 0.012 * ag * MOTION;
    mctx.globalCompositeOperation = 'lighter';
    mctx.globalAlpha = 0.09;
    for (let k = 1; k <= 3; k++) mctx.drawImage(off, -dir * blur * k, 0);
    mctx.globalAlpha = 1;

    // thin white streaks that appear in gusts
    if (MOTION && streaks.length < 160) {
      const n = Math.round(ag * 3 * Math.random() * 2);
      for (let i = 0; i < n; i++) {
        const f = flowers[(Math.random() * flowers.length) | 0];
        const p = P(f.x, f.y, t);
        const R = f.R * U;
        streaks.push({
          x: p[0] + (Math.random() - 0.5) * R * 2.2,
          y: Math.round((p[1] + (Math.random() - 0.5) * R * 1.8) / sh) * sh,
          l: (25 + Math.random() * 130) * DPR,
          life: 1,
          v: -dir * (2 + Math.random() * 6) * DPR
        });
      }
    }
    for (let i = streaks.length - 1; i >= 0; i--) {
      const s = streaks[i];
      s.life -= 0.05;
      s.x += s.v;
      if (s.life <= 0) { streaks.splice(i, 1); continue; }
      mctx.fillStyle = 'rgba(205,205,235,' + (s.life * 0.32).toFixed(3) + ')';
      mctx.fillRect(s.x, s.y, s.l, Math.max(1, DPR * 0.8));
    }
    mctx.globalCompositeOperation = 'source-over';
  }

  /* ---------- loop / sizing / input ---------- */
  function resize() {
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = Math.floor(window.innerWidth * DPR);
    H = Math.floor(window.innerHeight * DPR);
    main.width = off.width = W;
    main.height = off.height = H;
    U = Math.min(W, H * 0.5);
    OX = W / 2;
    OY = H * 0.82;
  }

  function frame(ts) {
    const t = ts / 1000;
    boost *= 0.93;
    drawScene(octx, t);
    composite(t);
    requestAnimationFrame(frame);
  }

  let lastX = null;
  window.addEventListener('pointermove', (e) => {
    if (lastX !== null) boost = Math.max(-1.6, Math.min(1.6, boost + (e.clientX - lastX) * 0.01));
    lastX = e.clientX;
  });
  window.addEventListener('pointerup', () => { lastX = null; });
  window.addEventListener('pointerleave', () => { lastX = null; });
  window.addEventListener('resize', resize);

  resize();
  requestAnimationFrame(frame);
})();
