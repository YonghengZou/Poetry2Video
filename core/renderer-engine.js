/* 确定性渲染引擎：任意一帧只由 (frameIndex, totalFrames, 分镜数据) 决定。
 * 无 Date.now / Math.random / 帧间累积状态；缓存内容全部由固定种子生成。 */
(function () {
  "use strict";
  const SB = window.STORYBOARD;
  const q = new URLSearchParams(location.search);
  const tall = (q.get("ratio") || window.RATIO || "16:9") === "9:16";
  const SS = Math.min(2, Math.max(1, Number(q.get("ss")) || 1));
  const W = tall ? 1080 : 1920, H = tall ? 1920 : 1080;
  const TAU = Math.PI * 2;

  /* ---------- 数学与随机 ---------- */
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (t) => { t = clamp(t); return t * t * (3 - 2 * t); };
  const outCubic = (t) => 1 - Math.pow(1 - clamp(t), 3);
  const rng = (seed) => () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const hash = (n) => rng(n * 2654435761)();
  const noise = (x, s) => { const i = Math.floor(x); return lerp(hash(i + s * 7919), hash(i + 1 + s * 7919), smooth(x - i)); };
  const fbm = (x, s) => noise(x, s) * 0.62 + noise(x * 2.3, s + 1) * 0.26 + noise(x * 5.1, s + 2) * 0.12;
  const rgba = (hex, a) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };

  /* ---------- 画布与缓存 ---------- */
  function makeCanvas(w, h) { const c = document.createElement("canvas"); c.width = Math.ceil(w); c.height = Math.ceil(h); return c; }
  const cache = new Map();
  const cached = (key, w, h, draw) => {
    let c = cache.get(key);
    if (!c) { c = makeCanvas(w, h); draw(c.getContext("2d"), c.width, c.height); cache.set(key, c); }
    return c;
  };
  const soft = (color) => cached("soft" + color, 128, 128, (g) => {
    const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    r.addColorStop(0, rgba(color, 1)); r.addColorStop(0.45, rgba(color, 0.55)); r.addColorStop(1, rgba(color, 0));
    g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  });
  function puff(g, color, x, y, rx, ry, a) {
    if (a <= 0 || rx <= 0) return;
    g.save(); g.globalAlpha *= a; g.drawImage(soft(color), x - rx, y - ry, rx * 2, ry * 2); g.restore();
  }

  /* ---------- 通用绘制 ---------- */
  function sky(g, p, y1 = H) {
    const l = g.createLinearGradient(0, 0, 0, y1);
    l.addColorStop(0, p.sky[0]); l.addColorStop(1, p.sky[1]);
    g.fillStyle = l; g.fillRect(-W * 0.2, -H * 0.2, W * 1.4, H * 1.4);
  }
  function layer(g, cam, depth, fn) {
    g.save();
    const z = 1 + (cam.z - 1) * depth;
    g.translate(W / 2 + cam.x * depth, H / 2 + cam.y * depth); g.scale(z, z); g.translate(-W / 2, -H / 2);
    fn(); g.restore();
  }
  function ridge(g, base, amp, seed, fill, freq = 4, bottom = H * 1.2) {
    g.beginPath(); g.moveTo(-W * 0.2, bottom);
    for (let x = -W * 0.2; x <= W * 1.2; x += 8) g.lineTo(x, base - fbm((x / W) * freq + 9, seed) * amp);
    g.lineTo(W * 1.2, bottom); g.closePath(); g.fillStyle = fill; g.fill();
  }
  function mist(g, t, y, seed, color, a, n = 14) {
    const r = rng(seed), span = W * 1.6;
    for (let i = 0; i < n; i++) {
      const x = ((r() * span + t * (8 + r() * 26)) % span) - W * 0.3;
      puff(g, color, x, y + (r() - 0.5) * 80 + Math.sin(t * 0.4 + i) * 8, 190 + r() * 300, 28 + r() * 55, a * (0.5 + r() * 0.5));
    }
  }
  function ripples(g, t, y0, y1, color, seed, n, a) {
    const r = rng(seed);
    g.save(); g.lineCap = "round";
    for (let i = 0; i < n; i++) {
      const d = Math.pow(r(), 1.5), y = lerp(y0, y1, d), len = 20 + d * 190;
      const x = ((r() * W * 1.4 + t * (10 + d * 70)) % (W * 1.4)) - W * 0.2;
      g.strokeStyle = rgba(color, a * (0.35 + 0.65 * Math.abs(Math.sin(t * 1.3 + r() * TAU))));
      g.lineWidth = 0.6 + d * 2.4;
      g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + len / 2, y + Math.sin(t * 2 + i) * 3 * d, x + len, y); g.stroke();
    }
    g.restore();
  }
  function leaves(g, t, seed, color, n, size) {
    const r = rng(seed);
    g.save();
    for (let i = 0; i < n; i++) {
      const sp = 30 + r() * 80, ph = r() * TAU, s = size * (0.4 + r());
      const x = ((r() * W * 1.3 + t * sp * 0.8 + Math.sin(t * 1.2 + ph) * 40) % (W * 1.3)) - W * 0.15;
      const y = ((r() * H * 1.2 + t * sp) % (H * 1.2)) - H * 0.1;
      g.save(); g.translate(x, y); g.rotate(t * (r() - 0.5) * 4 + ph); g.scale(1, 0.35 + 0.65 * Math.abs(Math.sin(t * 2 + ph)));
      g.fillStyle = rgba(color, 0.75);
      g.beginPath(); g.moveTo(0, -s); g.quadraticCurveTo(s * 0.8, 0, 0, s); g.quadraticCurveTo(-s * 0.8, 0, 0, -s); g.fill();
      g.restore();
    }
    g.restore();
  }
  function motes(g, t, seed, color, n, maxR = 4) {
    const r = rng(seed);
    g.save(); g.globalCompositeOperation = "lighter";
    for (let i = 0; i < n; i++) {
      const depth = r(), ph = r() * TAU;
      const x = r() * W + Math.sin(t * 0.35 + ph) * 40;
      const y = (((r() * H - t * (6 + depth * 22)) % H) + H) % H;
      const rad = 1 + depth * depth * maxR * 3;
      puff(g, color, x, y, rad * 2, rad * 2, (0.18 + 0.35 * Math.abs(Math.sin(t + ph))) * (1 - depth * 0.6));
    }
    g.restore();
  }
  function figure(g, x, y, s, color) {
    g.save(); g.translate(x, y); g.scale(s, s); g.fillStyle = color;
    g.beginPath(); g.arc(0, -62, 8, 0, TAU); g.fill();
    g.beginPath(); g.moveTo(-7, -53); g.quadraticCurveTo(-18, -26, -22, 0); g.lineTo(-6, -4); g.lineTo(0, 0);
    g.lineTo(9, -2); g.lineTo(20, -8); g.quadraticCurveTo(10, -36, 7, -53); g.closePath(); g.fill(); g.restore();
  }
  function seal(g, x, y, size, color, chars) {
    const img = cached("seal" + chars + size + color, size * SS, size * SS, (c, w) => {
      const r = rng(77); c.scale(w / size, w / size);
      c.fillStyle = color; c.beginPath(); c.roundRect(size * 0.03, size * 0.03, size * 0.94, size * 0.94, size * 0.08); c.fill();
      c.fillStyle = "#f6ead6"; c.textAlign = "center"; c.textBaseline = "middle";
      c.font = `${size * 0.39}px "Ma Shan Zheng", "Noto Serif SC", serif`;
      [...chars].slice(0, 4).forEach((ch, i) => c.fillText(ch, size * (i < 2 ? 0.71 : 0.29), size * (i % 2 ? 0.73 : 0.29)));
      c.globalCompositeOperation = "destination-out";
      for (let i = 0; i < 420; i++) { c.globalAlpha = r() * 0.8; c.beginPath(); c.arc(r() * size, r() * size, r() * size * 0.012, 0, TAU); c.fill(); }
    });
    g.drawImage(img, x - size / 2, y - size / 2, size, size);
  }

  /* ---------- 分镜 1：寒江橘洲 ---------- */
  function riverIsle(g, t, p, cam, pal) {
    const hz = H * 0.56;
    sky(g, pal, hz);
    puff(g, "#fff6de", W * 0.3, H * 0.22, 280, 280, 0.8);
    layer(g, cam, 0.25, () => { ridge(g, hz, H * 0.17, 3, rgba(pal.ink, 0.17), 3, hz); ridge(g, hz, H * 0.09, 11, rgba(pal.ink, 0.3), 5, hz); });
    layer(g, cam, 0.4, () => mist(g, t, hz - 20, 21, "#f4f1e8", 0.75));
    layer(g, cam, 0.6, () => {
      const w = g.createLinearGradient(0, hz, 0, H);
      w.addColorStop(0, "#cfd5cf"); w.addColorStop(1, "#4d666b");
      g.fillStyle = w; g.fillRect(-W * 0.2, hz, W * 1.4, H);
      ripples(g, t, hz + 6, H * 1.05, "#f5f3e8", 31, 260, 0.55);
    });
    layer(g, cam, 0.85, () => {
      const cx = W * (tall ? 0.44 : 0.4), y = H * 0.7, L = W * (tall ? 0.8 : 0.52), r = rng(41);
      g.fillStyle = pal.ink;
      g.beginPath(); g.moveTo(cx - L / 2, y);
      g.bezierCurveTo(cx - L * 0.25, y - 62, cx + L * 0.15, y - 48, cx + L / 2, y);
      g.bezierCurveTo(cx + L * 0.2, y + 16, cx - L * 0.2, y + 20, cx - L / 2, y); g.fill();
      for (let i = 0; i < 260; i++) {
        const u = r(), x = cx - L * 0.4 + u * L * 0.72, base = y - 36 * Math.sin(Math.PI * clamp(u));
        const s = 8 + r() * 24, sway = Math.sin(t * 0.8 + i) * 1.5;
        puff(g, r() < 0.28 ? pal.accent : pal.ink, x + sway, base - r() * 34, s, s * 0.8, 0.9);
      }
      /* 亭 */
      const px = cx + L * 0.2, py = y - 62;
      g.fillStyle = pal.ink;
      g.beginPath(); g.moveTo(px - 50, py - 34); g.quadraticCurveTo(px - 18, py - 42, px, py - 74); g.quadraticCurveTo(px + 18, py - 42, px + 50, py - 34); g.fill();
      for (const dx of [-27, -3, 21]) g.fillRect(px + dx, py - 36, 6, 38);
      figure(g, cx - L * 0.43, y - 8, 1.25, "#101b1e");
      g.save(); g.globalAlpha = 0.18; g.translate(0, y * 2 + 18); g.scale(1, -1);
      for (let i = 0; i < 40; i++) puff(g, pal.ink, cx - L * 0.4 + i * L * 0.019 + Math.sin(t * 2 + i) * 6, y - 14, 34, 22, 0.8);
      g.restore();
    });
    mist(g, t * 1.6, H * 0.79, 51, "#e9ebe2", 0.34, 9);
    leaves(g, t, 61, pal.accent, 26, 10);
  }

  /* ---------- 分镜 2：红山碧水百舸 ---------- */
  function forest(key, base, amp, seed, colors, dab, n) {
    return cached(key + tall, W * 1.4, H, (g) => {
      const r = rng(seed), top = (x) => base - fbm((x / W) * 3.5, seed) * amp;
      g.translate(W * 0.2, 0);
      ridge(g, base, amp, seed, colors[0], 3.5, H);
      for (let i = 0; i < n; i++) {
        const x = -W * 0.2 + r() * W * 1.4, y = lerp(top(x) - dab * 0.4, H * 0.66, Math.pow(r(), 1.3));
        puff(g, colors[1 + Math.floor(r() * (colors.length - 1))], x, y, dab * (0.5 + r()), dab * (0.35 + r() * 0.6), 0.85);
      }
    });
  }
  function sail(g, x, y, s, t, ph) {
    g.save(); g.translate(x, y + Math.sin(t * 1.7 + ph) * 2 * s); g.scale(s, s); g.rotate(Math.sin(t * 1.3 + ph) * 0.025);
    g.fillStyle = "#f6e8c9";
    g.beginPath(); g.moveTo(0, -92); g.quadraticCurveTo(38, -56, 30, -12); g.lineTo(0, -10); g.closePath(); g.fill();
    g.strokeStyle = "rgba(90,40,20,.45)"; g.lineWidth = 1.2;
    for (let i = 1; i < 5; i++) { g.beginPath(); g.moveTo(0, -92 + i * 18); g.quadraticCurveTo(18, -88 + i * 18, 30, -74 + i * 15); g.stroke(); }
    g.fillStyle = "#2a130c"; g.fillRect(-2, -96, 3, 92);
    g.beginPath(); g.moveTo(-42, -10); g.quadraticCurveTo(0, 6, 48, -12); g.lineTo(34, 3); g.lineTo(-28, 3); g.fill();
    g.strokeStyle = "rgba(255,246,220,.6)"; g.beginPath(); g.moveTo(-40, 8); g.lineTo(-110, 9); g.moveTo(-30, 14); g.lineTo(-76, 15); g.stroke();
    g.restore();
  }
  function mapleRiver(g, t, p, cam, pal) {
    const hz = H * 0.6;
    sky(g, pal, hz);
    puff(g, "#fff1c4", W * 0.32, H * 0.2, 340, 340, 0.9);
    const F = [
      [0.2, forest("m0", H * 0.48, H * 0.2, 101, ["#d9977a", "#cf7a5c", "#e2a878"], 22, 1500)],
      [0.45, forest("m1", H * 0.55, H * 0.2, 112, ["#a8432f", "#c13c24", "#d9662b", "#8e2a1f"], 26, 2000)],
      [0.75, forest("m2", H * 0.62, H * 0.13, 123, ["#681d13", "#a92416", "#d44a1e", "#4d100c", "#e2862c"], 28, 1800)],
    ];
    F.forEach(([d, img], i) => { layer(g, cam, d, () => g.drawImage(img, -W * 0.2 + Math.sin(t * 0.1) * 6 * d, 0, W * 1.4, H)); if (i < 2) mist(g, t, hz - 90 + i * 60, 131 + i, "#fbe8cc", 0.33, 8); });
    layer(g, cam, 0.75, () => {
      const w = g.createLinearGradient(0, hz, 0, H);
      w.addColorStop(0, "#6d9a89"); w.addColorStop(0.45, pal.water); w.addColorStop(1, "#0e3638");
      g.fillStyle = w; g.fillRect(-W * 0.2, hz, W * 1.4, H);
      /* 分条扰动倒影 */
      g.save(); g.globalAlpha = 0.34;
      const img = F[2][1], k = img.height / H;
      for (let y = 0; y < H * 0.22; y += 4)
        g.drawImage(img, 0, (hz - y - 4) * k, img.width, 4 * k, -W * 0.2 + Math.sin(y * 0.11 + t * 2.2) * (2 + y * 0.05), hz + y, W * 1.4, 4.6);
      g.restore();
      /* 波光焦散 */
      const r = rng(141);
      g.save(); g.globalCompositeOperation = "lighter"; g.lineWidth = 1.6;
      for (let i = 0; i < 420; i++) {
        const d = r(), x = r() * W * 1.2 - W * 0.1, y = hz + 14 + d * d * (H - hz), ph = r() * TAU;
        const a = Math.pow(Math.max(0, Math.sin(t * 2.4 + ph + x * 0.01)), 3);
        g.strokeStyle = rgba("#ffe9a8", a * 0.55);
        g.beginPath(); g.ellipse(x, y, 8 + d * 34, 2 + d * 6, 0, Math.PI * 0.1, Math.PI * 0.9); g.stroke();
      }
      g.restore();
    });
    layer(g, cam, 0.95, () => {
      const r = rng(151), boats = [];
      for (let i = 0; i < 16; i++) boats.push({ d: r(), x: r(), v: 0.5 + r(), ph: r() * TAU });
      boats.sort((a, b) => a.d - b.d).forEach((b) => {
        const span = W * 1.3, x = ((b.x * span + t * (14 + b.d * 60) * b.v) % span) - W * 0.15;
        sail(g, x, hz + 18 + Math.pow(b.d, 1.4) * H * 0.29, 0.3 + b.d * 1.05, t, b.ph);
      });
    });
    leaves(g, t, 161, "#b8301f", 38, 12);
  }

  /* ---------- 分镜 3：鹰与鱼 ---------- */
  function eagle(g, x, y, s, flap, color) {
    g.save(); g.translate(x, y); g.scale(s, s); g.fillStyle = color;
    for (const side of [-1, 1]) {
      g.save(); g.scale(side, 1);
      const tip = -30 - flap * 62;
      g.beginPath(); g.moveTo(6, -6); g.bezierCurveTo(50, -34 - flap * 34, 100, tip - 18, 168, tip);
      for (let i = 0; i < 6; i++) {
        const u = i / 6;
        g.lineTo(lerp(178, 60, u), lerp(tip + 16, 24, u));
        g.lineTo(lerp(150, 44, u), lerp(tip + 17, 14, u));
      }
      g.lineTo(6, 14); g.fill(); g.restore();
    }
    g.beginPath(); g.ellipse(0, 6, 11, 31, 0, 0, TAU); g.fill();
    g.beginPath(); g.arc(0, -27, 9, 0, TAU); g.fill();
    g.beginPath(); g.moveTo(-9, 30); g.lineTo(-22, 68); g.lineTo(0, 60); g.lineTo(22, 68); g.lineTo(9, 30); g.fill();
    g.restore();
  }
  function fish(g, x, y, s, ang, t, ph, color) {
    g.save(); g.translate(x, y); g.rotate(ang); g.scale(s, s); g.fillStyle = color;
    const pts = [];
    for (let i = 0; i <= 14; i++) {
      const u = i / 14;
      pts.push([40 - u * 96, Math.sin(t * 6 + ph - u * 4) * u * u * 17, Math.sin(Math.PI * Math.pow(u, 0.6)) * 14 + 1.5]);
    }
    g.beginPath(); pts.forEach(([px, py, w], i) => g[i ? "lineTo" : "moveTo"](px, py - w));
    for (let i = pts.length - 1; i >= 0; i--) g.lineTo(pts[i][0], pts[i][1] + pts[i][2]);
    g.fill();
    const [tx, ty] = pts[14];
    g.beginPath(); g.moveTo(tx + 4, ty); g.quadraticCurveTo(tx - 18, ty - 6, tx - 30, ty - 19); g.quadraticCurveTo(tx - 16, ty, tx - 30, ty + 19); g.quadraticCurveTo(tx - 18, ty + 6, tx + 4, ty); g.fill();
    g.restore();
  }
  function eagleFish(g, t, p, cam, pal) {
    const hz = H * 0.53;
    sky(g, pal, hz);
    layer(g, cam, 0.2, () => ridge(g, hz, H * 0.13, 201, rgba(pal.ink, 0.2), 3, hz));
    layer(g, cam, 0.4, () => { ridge(g, hz, H * 0.06, 207, rgba(pal.ink, 0.4), 6, hz); mist(g, t, hz - 130, 211, "#f2efe0", 0.6); });
    layer(g, cam, 0.6, () => {
      const w = g.createLinearGradient(0, hz, 0, H);
      w.addColorStop(0, "#6e969a"); w.addColorStop(0.3, pal.water); w.addColorStop(1, "#06181e");
      g.fillStyle = w; g.fillRect(-W * 0.2, hz, W * 1.4, H);
      g.save(); g.globalCompositeOperation = "lighter";
      for (let i = 0; i < 8; i++) {
        const x = W * (i / 7) + Math.sin(t * 0.5 + i * 2) * 60;
        const l = g.createLinearGradient(0, hz, 0, H * 0.96);
        l.addColorStop(0, "rgba(190,225,205,.15)"); l.addColorStop(1, "rgba(190,225,205,0)");
        g.fillStyle = l; g.beginPath(); g.moveTo(x, hz); g.lineTo(x + 40, hz); g.lineTo(x - 80, H); g.lineTo(x - 240, H); g.fill();
      }
      g.restore();
    });
    layer(g, cam, 0.85, () => {
      const r = rng(221);
      for (let i = 0; i < 15; i++) {
        const d = r(), dir = r() < 0.7 ? 1 : -1, span = W * 1.3, x0 = r() * span, v = 40 + d * 110;
        const x = ((((x0 + dir * t * v) % span) + span) % span) - W * 0.15;
        const ph = r() * TAU, y = hz + 80 + r() * (H - hz - 130) + Math.sin(t * 0.9 + ph) * 30;
        const ang = (dir < 0 ? Math.PI : 0) + Math.cos(t * 0.9 + ph) * 0.12 * dir;
        puff(g, "#9fd0c0", x, y, 90 * d, 34 * d, 0.16);
        fish(g, x, y, 0.45 + d * 1.1, ang, t, ph, d > 0.84 ? pal.accent : rgba("#04141a", 0.4 + d * 0.5));
      }
      ripples(g, t, hz + 3, hz + 120, "#e8f0e2", 231, 130, 0.5);
    });
    layer(g, cam, 1, () => {
      const path = (u) => [lerp(-0.12, tall ? 1.1 : 0.7, u) * W, H * ((tall ? 0.47 : 0.34) - (tall ? 0.04 : 0.17) * Math.sin(u * Math.PI) + 0.012 * Math.sin(u * 9))];
      const u = p * 0.92 + 0.04;
      for (let i = 60; i > 0; i--) {
        const v = u - i * 0.0042; if (v < 0) continue;
        const [x, y] = path(v); puff(g, "#f7f2dc", x, y + 8, 22 * (1 - i / 70), 7 * (1 - i / 70), 0.34 * (1 - i / 60));
      }
      const [x, y] = path(u), [x2, y2] = path(u + 0.01);
      g.save(); g.translate(x, y); g.rotate(Math.atan2(y2 - y, x2 - x) * 0.35 + 0.28);
      eagle(g, 0, 0, tall ? 1.05 : 1.3, Math.sin(t * 2.7) * 0.6 * smooth(Math.sin(t * 0.8) + 0.8) + 0.2, pal.ink);
      g.restore();
      eagle(g, W * ((tall ? 0.16 : 0.42) + p * 0.12), H * 0.16, 0.32, Math.sin(t * 3.4) * 0.5, rgba(pal.ink, 0.6));
    });
    motes(g, t, 241, "#fff0c0", 50, 3);
  }

  /* ---------- 分镜 4：苍茫留白 ---------- */
  function blot(seed, color) {
    return cached("blot" + seed + color, 640, 640, (g) => {
      const r = rng(seed);
      for (let i = 0; i < 420; i++) {
        const a = r() * TAU, d = Math.pow(r(), 0.7) * 215 * (0.65 + 0.55 * fbm(a * 2.4, seed));
        const s = 8 + r() * 58 * (1 - d / 340);
        puff(g, color, 320 + Math.cos(a) * d, 320 + Math.sin(a) * d, s, s, 0.085);
      }
    });
  }
  function inkVoid(g, t, p, cam, pal) {
    sky(g, pal);
    layer(g, cam, 0.5, () => {
      const spots = [[0.14, 0.24, 0.0, 1.0], [0.88, 0.66, 0.12, 1.35], [0.3, 0.86, 0.3, 0.85], [0.78, 0.14, 0.45, 0.6]];
      spots.forEach(([x, y, delay, s], i) => {
        const k = outCubic((p - delay) / 0.75), size = (180 + k * 620) * s;
        if (k <= 0) return;
        g.save(); g.globalAlpha = Math.min(1, k * 2.2) * (0.62 - k * 0.2); g.translate(W * x, H * y); g.rotate(i * 1.7 + k * 0.08);
        g.drawImage(blot(301 + i, pal.ink), -size / 2, -size / 2, size, size); g.restore();
      });
    });
    layer(g, cam, 0.8, () => {
      ridge(g, H * 0.82, H * 0.07, 311, rgba(pal.ink, 0.1), 3);
      ridge(g, H * 0.9, H * 0.08, 317, rgba(pal.ink, 0.22), 4);
      mist(g, t, H * 0.83, 321, "#f1ecdf", 0.9);
      ridge(g, H * 1.02, H * 0.1, 323, rgba(pal.ink, 0.82), 2.5);
      figure(g, W * 0.27, H * 1.02 - fbm(0.27 * 2.5 + 9, 323) * H * 0.1 + 4, 0.9, pal.ink);
      for (let i = 0; i < 7; i++) {
        const x = W * (0.62 + i * 0.022) + t * 9, y = H * (0.6 + 0.012 * Math.abs(i - 3)), f = Math.sin(t * 5 + i) * 4;
        g.strokeStyle = rgba(pal.ink, 0.6); g.lineWidth = 2;
        g.beginPath(); g.moveTo(x - 9, y - f); g.quadraticCurveTo(x - 3, y - 2, x, y + 2); g.quadraticCurveTo(x + 3, y - 2, x + 9, y - f); g.stroke();
      }
    });
    puff(g, "#ffdf8a", W * 0.5, H * (tall ? 0.34 : 0.4), W * 0.3, H * 0.24, 0.2 + 0.2 * smooth(p * 1.5));
    const r = rng(331);
    for (let i = 0; i < 130; i++) {
      const x = W * (0.5 + (r() - 0.5) * 0.7) + Math.sin(t + i) * 14, y = H * (0.1 + r() * 0.75) - t * (3 + r() * 14) % H;
      puff(g, pal.accent, x, y, 3 + r() * 6, 3 + r() * 6, (0.25 + 0.5 * Math.abs(Math.sin(t * 1.4 + i))) * smooth(p * 3));
    }
  }

  /* ---------- 分镜 5：胶片暖调与书卷 ---------- */
  function dryBrush(g, pts, width, k, color, seed) {
    if (k <= 0) return;
    const r = rng(seed), [a, b, c, d] = pts;
    const B = (u, i) => (1 - u) ** 3 * a[i] + 3 * (1 - u) ** 2 * u * b[i] + 3 * (1 - u) * u * u * c[i] + u ** 3 * d[i];
    g.save(); g.lineCap = "round";
    for (let h = 0; h < 46; h++) {
      const off = (r() - 0.5) * width, start = r() * 0.08, end = Math.min(k, 0.78 + r() * 0.22);
      g.strokeStyle = rgba(color, 0.16 + r() * 0.45); g.lineWidth = 0.7 + r() * 3.4;
      g.beginPath();
      let pen = false;
      for (let u = start; u <= end; u += 0.012) {
        const dry = u > 0.55 && noise(u * 28, seed + h) < (u - 0.55) * 1.3;
        const x = B(u, 0), y = B(u, 1) + off * (0.4 + Math.sin(Math.PI * u) * 0.8);
        if (dry) pen = false; else if (pen) g.lineTo(x, y); else { g.moveTo(x, y); pen = true; }
      }
      g.stroke();
    }
    g.restore();
  }
  function memories(g, t, p, cam, pal) {
    sky(g, pal);
    puff(g, "#ffd58a", W * 0.24, H * 0.18, W * 0.6, H * 0.6, 0.55 + 0.05 * Math.sin(t * 7) * Math.sin(t * 3.1));
    layer(g, cam, 0.5, () => {
      const cx = W / 2, cy = H * (tall ? 0.76 : 0.82), bw = W * (tall ? 0.46 : 0.34), bh = H * (tall ? 0.19 : 0.3);
      puff(g, "#000000", cx, cy + bh * 0.4, bw * 1.5, bh * 0.8, 0.55);
      for (const s of [-1, 1]) {
        g.fillStyle = "#c9a873";
        g.beginPath(); g.moveTo(cx, cy - bh * 0.42); g.quadraticCurveTo(cx + s * bw * 0.45, cy - bh * 0.62, cx + s * bw, cy - bh * 0.4);
        g.lineTo(cx + s * bw * 1.08, cy + bh * 0.46); g.quadraticCurveTo(cx + s * bw * 0.5, cy + bh * 0.28, cx, cy + bh * 0.5); g.fill();
        g.strokeStyle = "rgba(80,40,15,.35)"; g.lineWidth = 1.5;
        const r = rng(401 + s);
        for (let i = 1; i < 13; i++) {
          const u = i / 13, x = cx + s * bw * u, top = cy - bh * (0.42 + 0.19 * Math.sin(Math.PI * u)) + 18;
          g.beginPath(); g.moveTo(x, top); g.lineTo(x + s * bw * 0.06 * u, cy + bh * 0.26); g.stroke();
          g.fillStyle = "rgba(55,28,12,.5)";
          for (let y = top + 10; y < cy + bh * 0.2; y += 17) if (r() < 0.8) g.fillRect(x - s * bw * 0.04, y, 5 + r() * 8, 3 + r() * 9);
        }
      }
      const flip = (t / 3.4) % 1, a = Math.PI * smooth(flip * 1.8), ex = cx + Math.cos(a) * bw, lift = Math.sin(a) * bh * 0.55;
      g.fillStyle = "rgba(231,205,154,.92)";
      g.beginPath(); g.moveTo(cx, cy - bh * 0.42); g.quadraticCurveTo((cx + ex) / 2, cy - bh * 0.6 - lift, ex, cy - bh * 0.4 - lift);
      g.lineTo(ex + Math.cos(a) * 20, cy + bh * 0.46 - lift * 0.6); g.quadraticCurveTo((cx + ex) / 2, cy + bh * 0.3 - lift * 0.4, cx, cy + bh * 0.5); g.fill();
    });
    layer(g, cam, 0.9, () => {
      const P = (x, y) => [W * x, H * y];
      dryBrush(g, [P(-0.05, 0.62), P(0.2, 0.42), P(0.45, 0.72), P(0.72, 0.55)], 90, smooth(p * 2.4), pal.ink, 411);
      dryBrush(g, [P(1.05, 0.08), P(0.82, 0.02), P(0.62, 0.2), P(0.34, 0.08)], 56, smooth((p - 0.3) * 2.4), pal.ink, 431);
      dryBrush(g, [P(0.06, 0.2), P(0.1, 0.36), P(0.08, 0.5), P(0.17, 0.68)], 36, smooth((p - 0.55) * 3), pal.accent, 451);
    });
    motes(g, t, 461, "#ffcf80", 110, 6);
    /* 胶片：漏光与划痕 */
    g.save(); g.globalCompositeOperation = "screen";
    puff(g, "#ff7a30", W * (1.02 - 0.18 * Math.sin(t * 0.23)), H * 0.4, W * 0.22, H * 0.55, 0.3);
    g.restore();
    const f = Math.floor(t * 12), r = rng(9000 + f);
    g.strokeStyle = "rgba(255,238,200,.22)"; g.lineWidth = 1;
    for (let i = 0; i < 2; i++) if (r() < 0.55) { const x = r() * W; g.beginPath(); g.moveTo(x, 0); g.lineTo(x + (r() - 0.5) * 16, H); g.stroke(); }
  }

  /* ---------- 分镜 6：朱印与破浪线 ---------- */
  function sealWaves(g, t, p, cam, pal) {
    const HIT = 0.56; /* 印章落下时刻(分镜进度) */
    const since = (p - HIT) * 11;
    const shake = since > 0 ? Math.exp(-since * 7) * 16 : 0;
    g.save(); g.translate(Math.sin(t * 90) * shake, Math.cos(t * 77) * shake);
    sky(g, pal);
    layer(g, cam, 0.3, () => {
      ridge(g, H * 0.55, H * 0.24, 501, rgba(pal.ink, 0.09), 4);
      for (let i = 0; i < 5; i++) {
        g.strokeStyle = rgba(pal.ink, 0.13); g.lineWidth = 1.4; g.beginPath();
        for (let x = -100; x < W + 100; x += 12) g[x === -100 ? "moveTo" : "lineTo"](x, H * 0.55 - fbm((x / W) * 4 + 9, 501) * H * (0.24 - i * 0.04) + i * 26);
        g.stroke();
      }
    });
    layer(g, cam, 0.8, () => {
      for (let j = 0; j < 11; j++) {
        const d = j / 10, y0 = H * (0.6 + d * 0.44), amp = 18 + d * 46, L = 250 + d * 260, shift = t * (80 + d * 240);
        const front = outCubic(p * 2.6 - d * 0.5) * W * 1.4 - W * 0.2;
        const Y = (x) => { const ph = ((x - shift + j * 131) / L) * TAU; return y0 - Math.pow((Math.sin(ph) + 1) / 2, 3) * amp * 1.8 + Math.sin(ph * 0.5) * 8 - (x / W) * 60; };
        g.beginPath(); g.moveTo(-W * 0.2, H * 1.3);
        for (let x = -W * 0.2; x <= front; x += 9) g.lineTo(x, Y(x));
        g.lineTo(front, H * 1.3); g.closePath(); g.fillStyle = rgba(j % 2 ? "#e4d8bd" : "#d5c6a3", 0.9); g.fill();
        g.beginPath();
        for (let x = -W * 0.2; x <= front; x += 9) g[x === -W * 0.2 ? "moveTo" : "lineTo"](x, Y(x));
        g.strokeStyle = rgba(pal.ink, 0.35 + d * 0.55); g.lineWidth = 2 + d * 5; g.stroke();
        g.strokeStyle = rgba(pal.ink, 0.22); g.lineWidth = 1; g.save(); g.translate(0, 11); g.stroke(); g.restore();
      }
    });
    /* 按节拍泼墨 */
    [[0.1, 0.16, 0.2], [0.24, 0.42, 0.62], [0.4, 0.13, 0.5]].forEach(([at, x, y], i) => {
      const k = outCubic((p - at) * 9); if (k <= 0) return;
      const s = 120 + k * 250;
      g.save(); g.globalAlpha = 0.5; g.drawImage(blot(511 + i, pal.ink), W * x - s / 2, H * y - s / 2, s, s); g.restore();
      const r = rng(521 + i);
      g.fillStyle = rgba(pal.ink, 0.7);
      for (let n = 0; n < 34; n++) { const a = r() * TAU, d = k * (60 + r() * 210); g.beginPath(); g.arc(W * x + Math.cos(a) * d, H * y + Math.sin(a) * d * 0.7, 1 + r() * r() * 8, 0, TAU); g.fill(); }
    });
    const size = tall ? 190 : 200, sx = W * (tall ? 0.22 : 0.3), sy = H * (tall ? 0.6 : 0.4);
    const fall = clamp(1 + (since / 0.45));
    if (fall > 0) {
      const k = fall * fall * fall, sc = lerp(2.8, 1, k);
      if (since > 0) { g.strokeStyle = rgba(pal.accent, Math.max(0, 0.5 - since * 0.45)); g.lineWidth = 8; g.beginPath(); g.arc(sx, sy, size * (0.6 + since), 0, TAU); g.stroke(); puff(g, pal.accent, sx, sy, size * 0.95, size * 0.95, 0.22); }
      g.save(); g.globalAlpha = clamp(fall * 2); g.translate(sx, sy); g.rotate(-0.07); g.scale(sc, sc);
      seal(g, 0, 0, size, pal.accent, SB.seal); g.restore();
    }
    g.restore();
  }

  /* ---------- 分镜 7：巨浪定格 ---------- */
  function crest(g, ox, oy, s, t, fill, foam, seed) {
    g.save(); g.translate(ox, oy); g.scale(s, s);
    const br = Math.sin(t * 1.4) * 10;
    g.beginPath(); g.moveTo(-800, 700); g.lineTo(-800, 90);
    g.bezierCurveTo(-470, 40, -330, -420 - br, 30, -430 - br);
    g.bezierCurveTo(250, -436 - br, 390, -300, 370, -170);
    g.bezierCurveTo(320, -270, 190, -300, 100, -240);
    g.bezierCurveTo(-60, -130, 20, 120, 280, 170);
    g.bezierCurveTo(520, 220, 760, 130, 1500, 200); g.lineTo(1500, 700); g.closePath();
    g.fillStyle = fill; g.fill();
    g.save(); g.clip();
    for (let i = 0; i < 24; i++) {
      g.strokeStyle = rgba(foam, 0.07 + (i % 4) * 0.045); g.lineWidth = 2 + (i % 3) * 2;
      g.beginPath(); g.moveTo(-800, 110 + i * 24);
      g.bezierCurveTo(-430, 60 + i * 20, -310 + i * 9, -400 + i * 26 - br, 40 + i * 3, -415 + i * 24 - br);
      g.bezierCurveTo(220, -420 + i * 22, 330, -300 + i * 20, 350, -190 + i * 18); g.stroke();
    }
    g.restore();
    const r = rng(seed);
    for (let i = 0; i < 230; i++) {
      const u = r(), v = 1 - u;
      const top = u < 0.6;
      const x = top ? lerp(-190, 250, u / 0.6) : 250 + Math.sin((1 - v / 0.4) * Math.PI * 0.6) * 135;
      const y = top ? -360 - 72 * Math.sin((u / 0.6) * Math.PI * 0.75) : lerp(-385, -165, (u - 0.6) / 0.4);
      puff(g, foam, x + (r() - 0.5) * 70 + Math.sin(t * 3 + i) * 4, y + (r() - 0.3) * 56, 5 + r() * 26, 5 + r() * 22, 0.3 + r() * 0.55);
    }
    g.restore();
  }
  function boat(g, x, y, s, t) {
    g.save(); g.translate(x, y + Math.sin(t * 2) * 8); g.rotate(-0.13 + Math.sin(t * 1.6) * 0.06); g.scale(s, s);
    g.fillStyle = "#040c10";
    g.beginPath(); g.moveTo(-120, -14); g.quadraticCurveTo(0, 34, 130, -22); g.quadraticCurveTo(60, 8, -90, 6); g.fill();
    for (let i = 0; i < 3; i++) {
      const fx = -62 + i * 56, sw = Math.sin(t * 3 + i * 0.4);
      figure(g, fx, 2, 0.75, "#040c10");
      g.strokeStyle = "#040c10"; g.lineWidth = 5; g.beginPath(); g.moveTo(fx + 2, -30); g.lineTo(fx - 48 - sw * 22, 36); g.stroke();
    }
    g.restore();
  }
  function giantWave(g, t, p, cam, pal) {
    /* 时间重映射：后段减速至近乎定格 */
    const lt = p * 10;
    const wt = lt < 4 ? lt : 4 + (1 - Math.exp(-(lt - 4) * 1.6)) / 1.6 + (lt - 4) * 0.035;
    sky(g, pal);
    puff(g, "#f3d99a", W * 0.68, H * 0.3, 420, 420, 0.5);
    puff(g, "#fff3cf", W * 0.68, H * 0.3, 80, 80, 0.85);
    layer(g, cam, 0.3, () => { ridge(g, H * 0.62, H * 0.1, 601, "rgba(8,25,33,.6)", 4); mist(g, wt, H * 0.58, 603, "#9db4b6", 0.35); });
    layer(g, cam, 0.65, () => crest(g, W * 0.86, H * 0.74, (tall ? 0.75 : 0.95), wt + 2, "#1b4350", "#b9d2cf", 611));
    layer(g, cam, 0.9, () => {
      const rise = outCubic(p * 2.2);
      const ox = W * (tall ? 0.27 : 0.2) + wt * 16, oy = H * (0.8 + 0.25 * (1 - rise)), s = tall ? 1.0 : 1.22;
      const l = g.createLinearGradient(0, oy - 450 * s, 0, H);
      l.addColorStop(0, "#2a6a73"); l.addColorStop(0.4, "#103542"); l.addColorStop(1, pal.ink);
      crest(g, ox, oy, s, wt, l, "#eef4ea", 621);
      /* 飞溅水珠：抛体闭式解 */
      const r = rng(631);
      for (let i = 0; i < 520; i++) {
        const birth = 0.6 + r() * 3.4, a = -Math.PI * (0.05 + r() * 0.72), v = 90 + r() * 430, size = 1 + r() * r() * 7;
        const jx = r() * 190 - 40, jy = r() * 90, age = wt - birth;
        if (age <= 0 || age > 3.2) continue;
        const x = ox + (240 + jx) * s + Math.cos(a) * v * age, y = oy + (-340 + jy) * s + Math.sin(a) * v * age + 170 * age * age;
        const alpha = Math.min(1, age * 5) * clamp((3.2 - age) / 0.8);
        g.fillStyle = `rgba(232,244,240,${alpha * 0.85})`;
        g.beginPath(); g.ellipse(x, y, size * 1.5, size * 0.8, Math.atan2(Math.sin(a) * v + 340 * age, Math.cos(a) * v), 0, TAU); g.fill();
        if (size > 5) puff(g, "#ffffff", x, y, size * 4, size * 4, alpha * 0.25);
      }
    });
    layer(g, cam, 1, () => {
      boat(g, W * (tall ? 0.6 : 0.58) - (1 - outCubic(p * 1.5)) * 120, H * 0.81, tall ? 1.0 : 1.15, wt);
      for (let j = 0; j < 3; j++) {
        g.beginPath(); g.moveTo(-W * 0.2, H * 1.3);
        for (let x = -W * 0.2; x <= W * 1.2; x += 10) g.lineTo(x, H * (0.84 + j * 0.06) + Math.sin(x * 0.008 + wt * (1.6 + j * 0.5) + j * 2) * (16 + j * 8));
        g.lineTo(W * 1.2, H * 1.3); g.fillStyle = ["rgba(14,48,60,.9)", "#0a2633", "#05151d"][j]; g.fill();
        ripples(g, wt, H * (0.85 + j * 0.06), H * (0.9 + j * 0.06), "#cfe2dc", 641 + j, 50, 0.3);
      }
    });
    motes(g, wt, 651, "#ffe2a0", 60, 4);
  }

  const SCENES = { riverIsle, mapleRiver, eagleFish, inkVoid, memories, sealWaves, giantWave };

  /* ---------- 书法排版与水墨显现 ---------- */
  const FONT = '"Ma Shan Zheng", "Noto Serif SC", "STKaiti", "KaiTi", serif';
  const SERIF = '"Noto Serif SC", "Songti SC", "SimSun", serif';
  const columnsOf = (text) => text.split(/[，。；？！、：,.;?!:\s]+/).filter(Boolean).map((s) => [...s]);
  function glyph(ch, size, pal, gold) {
    const box = Math.ceil(size * 1.7);
    return cached(["g", ch, size, pal.text, gold].join("|"), box * SS, box * SS, (g) => {
      g.scale(SS, SS); g.font = `${size}px ${FONT}`; g.textAlign = "center"; g.textBaseline = "middle";
      g.shadowColor = rgba(pal.halo, 0.95); g.shadowBlur = size * 0.2 * SS;
      let fill = pal.text;
      if (gold) { fill = g.createLinearGradient(0, box * 0.2, 0, box * 0.8); fill.addColorStop(0, "#c99b3c"); fill.addColorStop(0.45, "#8f5f10"); fill.addColorStop(0.6, "#d8ae52"); fill.addColorStop(1, "#7a4d0b"); }
      g.fillStyle = fill; g.fillText(ch, box / 2, box / 2); g.fillText(ch, box / 2, box / 2);
    });
  }
  const scratch = makeCanvas(320 * SS, 320 * SS), sg = scratch.getContext("2d");
  function inkChar(g, img, x, y, box, k, seed) {
    if (k <= 0) return;
    if (k >= 1) { g.drawImage(img, x - box / 2, y - box / 2, box, box); return; }
    const w = img.width, r = rng(seed);
    sg.globalCompositeOperation = "source-over"; sg.clearRect(0, 0, scratch.width, scratch.height);
    const e = smooth(k);
    /* 自上而下的运笔 + 随机墨点晕开 */
    for (let i = 0; i < 16; i++) {
      const px = w * (0.22 + r() * 0.56), py = w * (0.18 + (i / 16) * 0.64), local = clamp(e * 1.9 - (i / 16) * 0.8);
      if (local <= 0) continue;
      const rad = w * (0.08 + 0.34 * local);
      sg.globalAlpha = Math.min(1, local * 1.6); sg.drawImage(soft("#000000"), px - rad, py - rad, rad * 2, rad * 2);
    }
    sg.globalAlpha = smooth((k - 0.7) / 0.3); sg.fillStyle = "#000"; sg.fillRect(0, 0, w, w);
    sg.globalAlpha = 1; sg.globalCompositeOperation = "source-in"; sg.drawImage(img, 0, 0);
    g.drawImage(scratch, 0, 0, w, w, x - box / 2, y - box / 2, box, box);
  }
  function drawText(g, scene, local) {
    const cols = columnsOf(scene.text); if (!cols.length) return;
    const [ax, ay, max] = scene.layout[tall ? "tall" : "wide"];
    const longest = Math.max(...cols.map((c) => c.length));
    const size = Math.floor(Math.min(max, (H * (tall ? 0.46 : 0.62)) / (longest * 1.08), (W * 0.82) / (cols.length * 1.45)));
    const colW = size * 1.42, total = colW * (cols.length - 1), box = Math.ceil(size * 1.7);
    const cx = clamp(W * ax, total / 2 + size, W - total / 2 - size);
    const count = cols.reduce((n, c) => n + c.length, 0);
    const step = (scene.durationSec * 0.55) / count;
    const gold = scene.sceneType === "inkVoid";
    let idx = 0;
    cols.forEach((col, c) => {
      const x = cx + total / 2 - c * colW, top = H * ay + (c % 2) * size * 0.35;
      col.forEach((ch, i) => {
        const k = (local - 0.5 - idx * step) / 0.95;
        const breathe = Math.sin(local * 1.1 + c * 0.7 + i * 0.25);
        const sc = 1 + 0.008 * breathe + (1 - outCubic(k)) * 0.06;
        inkChar(g, glyph(ch, size, scene.palette, gold), x, top + size * 0.55 + i * size * 1.08 + breathe * 1.5 - local * 0.8, box * sc, k, 700 + idx * 13);
        idx++;
      });
    });
  }
  function signature(g, scene, local) {
    const a = smooth((local - 7) / 1.2); if (a <= 0) return;
    const x = W * (tall ? 0.5 : 0.21), y = H * (tall ? 0.435 : 0.13);
    g.save(); g.globalAlpha = a; g.textAlign = "center"; g.textBaseline = "middle";
    g.fillStyle = scene.palette.text; g.shadowColor = rgba(scene.palette.halo, 1); g.shadowBlur = 18 * SS;
    g.font = `${tall ? 68 : 72}px ${FONT}`; g.fillText(SB.title, x, y);
    g.font = `400 ${tall ? 30 : 30}px ${SERIF}`; g.fillText(SB.signature, x, y + 76);
    g.shadowBlur = 0; seal(g, x, y + 170, 86, "#a92a1d", SB.seal); g.restore();
  }

  /* ---------- 合成 ---------- */
  const canvas = document.getElementById("stage");
  canvas.width = W; canvas.height = H;
  const out = canvas.getContext("2d", { alpha: false });
  const bufA = makeCanvas(W * SS, H * SS), ga = bufA.getContext("2d");
  const bufB = makeCanvas(W * SS, H * SS), gb = bufB.getContext("2d");
  const mask = makeCanvas(W / 4, H / 4), mg = mask.getContext("2d");
  const comp = SS > 1 ? makeCanvas(W * SS, H * SS) : null;
  const cg = comp ? comp.getContext("2d", { alpha: false }) : out;

  function paintScene(g, i, t) {
    const s = SB.scenes[i], local = t - s.startSec, p = clamp(local / s.durationSec);
    const e = lerp(p, smooth(p), 0.6), a = s.camera.from, b = s.camera.to;
    const cam = { z: lerp(a.z, b.z, e), x: lerp(a.x, b.x, e), y: lerp(a.y, b.y, e) };
    g.setTransform(SS, 0, 0, SS, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = "source-over";
    g.clearRect(0, 0, W, H); g.save();
    SCENES[s.sceneType](g, local, p, cam, s.palette);
    g.restore();
    drawText(g, s, local);
    if (i === SB.scenes.length - 1) signature(g, s, local);
  }
  const paper = () => cached("paper", W, H, (g) => {
    const r = rng(88);
    g.fillStyle = "#f7f2e6"; g.fillRect(0, 0, W, H);
    for (let i = 0; i < 700; i++) puff(g, r() < 0.5 ? "#c9bb9a" : "#ffffff", r() * W, r() * H, 20 + r() * 110, 20 + r() * 90, 0.12);
    for (let i = 0; i < 6500; i++) {
      const x = r() * W, y = r() * H, a = r() * TAU, l = 4 + r() * 22;
      g.strokeStyle = `rgba(105,88,58,${0.08 + r() * 0.2})`; g.lineWidth = 0.4 + r() * 0.8;
      g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a + 0.6) * l * 0.5, y + Math.sin(a + 0.6) * l * 0.5, x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
    }
  });
  const grain = (n) => cached("grain" + n, 384, 384, (g, w, h) => {
    const r = rng(1200 + n), d = g.createImageData(w, h);
    for (let i = 0; i < d.data.length; i += 4) { d.data[i] = d.data[i + 1] = d.data[i + 2] = 128 + (r() - 0.5) * 150; d.data[i + 3] = 255; }
    g.putImageData(d, 0, 0);
  });
  const vignette = () => cached("vig", W, H, (g) => {
    const v = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.42, W / 2, H / 2, Math.hypot(W, H) * 0.58);
    v.addColorStop(0, "rgba(10,8,6,0)"); v.addColorStop(1, "rgba(10,8,6,.5)"); g.fillStyle = v; g.fillRect(0, 0, W, H);
  });

  const TRANS = 1.0;
  function renderFrame(frameIndex, totalFrames = SB.fps * SB.totalSec) {
    const f = Math.round(clamp(frameIndex, 0, totalFrames - 1));
    const t = (f / totalFrames) * SB.totalSec;
    let i = SB.scenes.findIndex((s) => t < s.startSec + s.durationSec); if (i < 0) i = SB.scenes.length - 1;
    const local = t - SB.scenes[i].startSec;
    cg.setTransform(SS, 0, 0, SS, 0, 0); cg.globalAlpha = 1; cg.globalCompositeOperation = "source-over";
    if (i > 0 && local < TRANS) {
      /* 水墨晕染转场：上一镜定住末态，新镜从墨斑中洇出 */
      paintScene(ga, i - 1, t); cg.drawImage(bufA, 0, 0, W, H);
      paintScene(gb, i, t);
      const k = local / TRANS, r = rng(800 + i), mw = mask.width, mh = mask.height;
      mg.globalCompositeOperation = "source-over"; mg.globalAlpha = 1; mg.clearRect(0, 0, mw, mh);
      for (let n = 0; n < 46; n++) {
        const x = r() * mw, y = r() * mh, e = smooth(k * 1.8 - r() * 0.8), rad = e * Math.max(mw, mh) * (0.14 + r() * 0.2);
        if (rad > 0) { mg.globalAlpha = Math.min(1, e * 1.8); mg.drawImage(soft("#000000"), x - rad, y - rad, rad * 2, rad * 2); }
      }
      mg.globalAlpha = smooth((k - 0.65) / 0.35); mg.fillStyle = "#000"; mg.fillRect(0, 0, mw, mh);
      gb.save(); gb.setTransform(1, 0, 0, 1, 0, 0); gb.globalCompositeOperation = "destination-in"; gb.drawImage(mask, 0, 0, bufB.width, bufB.height); gb.restore();
      cg.drawImage(bufB, 0, 0, W, H);
    } else {
      paintScene(ga, i, t); cg.drawImage(bufA, 0, 0, W, H);
    }
    cg.globalCompositeOperation = "multiply"; cg.globalAlpha = 0.55; cg.drawImage(paper(), 0, 0, W, H);
    cg.globalCompositeOperation = "source-over"; cg.globalAlpha = 1; cg.drawImage(vignette(), 0, 0);
    /* 胶片颗粒：每 1/30s 换一次，偏移由帧号决定 */
    const g30 = Math.floor(f / 2), tile = grain(g30 % 4);
    cg.globalCompositeOperation = "overlay"; cg.globalAlpha = SB.scenes[i].sceneType === "memories" ? 0.2 : 0.075;
    const ox = Math.floor(hash(g30 + 5) * 384), oy = Math.floor(hash(g30 + 999) * 384);
    for (let x = -ox; x < W; x += 384) for (let y = -oy; y < H; y += 384) cg.drawImage(tile, x, y);
    cg.globalCompositeOperation = "source-over"; cg.globalAlpha = 1;
    const fadeIn = 1 - smooth(t / 1.2), fadeOut = smooth((t - (SB.totalSec - 0.9)) / 0.85);
    const black = Math.max(fadeIn, fadeOut);
    if (black > 0) { cg.fillStyle = `rgba(8,7,6,${black})`; cg.fillRect(0, 0, W, H); }
    if (comp) { out.imageSmoothingQuality = "high"; out.drawImage(comp, 0, 0, W, H); }
    return f;
  }

  /* ---------- 字体就绪 ---------- */
  async function loadFonts() {
    const chars = [...new Set(SB.scenes.map((s) => s.text).join("") + SB.title + SB.signature + SB.seal)].join("");
    const need = ['400 100px "Ma Shan Zheng"', '400 40px "Noto Serif SC"'];
    const attempt = () => Promise.all(need.map((f) => document.fonts.load(f, chars).then((r) => r.length > 0, () => false)));
    let ok = await attempt();
    if (ok.includes(false)) { /* 本地字体缺失时回退到 Google Fonts */
      await new Promise((res) => {
        const l = document.createElement("link"); l.rel = "stylesheet";
        l.href = "https://fonts.googleapis.com/css2?family=Ma+Shan+Zheng&family=Noto+Serif+SC&display=block";
        l.onload = l.onerror = res; document.head.appendChild(l); setTimeout(res, 8000);
      });
      ok = await attempt();
    }
    await document.fonts.ready;
    window.FONTS_OK = !ok.includes(false);
  }

  window.renderFrame = renderFrame;
  window.VIDEO = { width: W, height: H, fps: SB.fps, totalFrames: SB.fps * SB.totalSec };
  window.engineReady = loadFonts();
})();
