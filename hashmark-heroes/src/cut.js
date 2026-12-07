// ---------- cut.js : big-moment cut scenes (pixel-art close-ups with comic-book bursts) ----------
// Players are little posable puppets drawn at low resolution, snapped to hard pixels, then blown up 4x.
// Angles are in degrees: 0 points down, 90 points forward (the way the player faces), 180 points up.
const POSES = {
  stand:     { lean: 0,   fa: [-8, 8],    ba: [10, 22],    fl: [8, 4],     bl: [-8, -4] },
  run1:      { lean: 18,  fa: [35, 150],  ba: [-55, 10],   fl: [70, 5],    bl: [-40, -100], ball: 'tuck' },
  run2:      { lean: 18,  fa: [35, 150],  ba: [60, 135],   fl: [-40, -100], bl: [70, 5],    ball: 'tuck' },
  spikeUp:   { lean: -6,  fa: [165, 176], ba: [25, 45],    fl: [16, 6],    bl: [-16, -6],  ball: 'hand' },
  spikeDown: { lean: 16,  fa: [70, 35],   ba: [-35, 10],   fl: [28, 6],    bl: [-22, -12] },
  armsUp:    { lean: -3,  fa: [140, 165], ba: [218, 196],  fl: [14, 4],    bl: [-14, -4] },
  leap:      { lean: 24,  fa: [150, 166], ba: [132, 152],  fl: [55, -10],  bl: [-30, -85], ball: 'hand' },
  reach:     { lean: 8,   fa: [138, 150], ba: [118, 140],  fl: [22, 0],    bl: [-25, -45] },
  dive:      { lean: 0,   fa: [176, 182], ba: [168, 176],  fl: [-12, -25], bl: [12, -8] },
  fall:      { lean: 0,   fa: [140, 100], ba: [205, 232],  fl: [42, 28],   bl: [12, 0] },
  kick:      { lean: -16, fa: [-70, -58], ba: [80, 98],    fl: [112, 128], bl: [-6, -6] },
};
const SKIN = '#b07a4f', PANTS = '#ececec';
const PUP = {};
// res = detail multiplier (2 = finer 16-bit pixels); smooth = no pixel snapping (menu art)
function pupCanvas(pose, c1, c2, res, smooth) {
  res = res || 1; const key = pose + c1 + c2 + res + (smooth ? 's' : ''); if (PUP[key]) return PUP[key];
  const P = POSES[pose], cv = document.createElement('canvas'); cv.width = cv.height = 56 * res;
  const g = cv.getContext('2d'); g.scale(res, res); const R = Math.PI / 180, dir = a => [Math.sin(a * R), Math.cos(a * R)];
  const at = (p, a, len) => { const [dx, dy] = dir(a); return [p[0] + dx * len, p[1] + dy * len]; };
  const hip = [28, 32], ta = 180 - P.lean, sh = at(hip, ta, 9), hd = at(hip, ta, 13.6), low = at(hip, ta, 2);
  const limb = (from, ang, lens) => { const p1 = at(from, ang[0], lens[0]); return [from, p1, at(p1, ang[1], lens[1])]; };
  const fa = limb(sh, P.fa, [5, 5]), ba = limb(sh, P.ba, [5, 5]), fl = limb(hip, P.fl, [6, 6.5]), bl = limb(hip, P.bl, [6, 6.5]);
  const ball = P.ball === 'tuck' ? [(fa[1][0] + sh[0]) / 2 + 1.5, (fa[1][1] + sh[1]) / 2 + 1] : P.ball === 'hand' ? fa[2] : null;
  const line = (a, b, w, c) => { g.strokeStyle = c; g.lineWidth = w; g.lineCap = 'round'; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); };
  const dot = (p, r, c) => { g.fillStyle = c; g.beginPath(); g.arc(p[0], p[1], r, 0, 7); g.fill(); };
  const draw = o => { // o > 0 draws the dark outline pass
    const C = c => o ? '#111' : c;
    const arm = A => { line(A[0], A[1], 3.3 + o, C(c1)); line(A[1], A[2], 2.7 + o, C(SKIN)); dot(A[2], 1.5 + o / 2, C(SKIN)); };
    const leg = L => { line(L[0], L[1], 4.4 + o, C(PANTS)); line(L[1], L[2], 3.4 + o, C(PANTS)); line(at(L[2], 0, 0), at(L[1], 0, 0).map((v, i) => L[2][i] + (v - L[2][i]) * 0.35), 3.5 + o, C(c1)); dot([L[2][0] + 1, L[2][1] + 0.5], 1.9 + o / 2, C('#1a1a1a')); };
    arm(ba); leg(bl);
    dot(hip, 3.9 + o / 2, C(PANTS)); line(low, sh, 9 + o, C(c1)); dot(sh, 5 + o / 2, C(c1));
    leg(fl);
    dot(hd, 3.9 + o / 2, C(c2));
    if (!o) { g.fillStyle = c1; g.fillRect(Math.round(hd[0] - 1), Math.round(hd[1] - 4), 2, 3); g.fillStyle = '#9aa0a8'; g.fillRect(Math.round(hd[0] + 2), Math.round(hd[1]), 3, 3); g.fillStyle = '#111'; g.fillRect(Math.round(hd[0] + 1), Math.round(hd[1] - 1), 2, 1); }
    if (!o) { g.fillStyle = c2; const m = at(low, ta, 3.5); g.fillRect(Math.round(m[0] - 2), Math.round(m[1] - 1), 4, 3); } // chest number block
    arm(fa);
    if (ball) { g.fillStyle = o ? '#111' : '#8a4b1f'; g.beginPath(); g.ellipse(ball[0], ball[1], 3 + o / 2, 2 + o / 2, -0.4, 0, 7); g.fill(); if (!o) { g.fillStyle = '#fff'; g.fillRect(Math.round(ball[0] - 1), Math.round(ball[1] - 1), 2, 1); } }
  };
  draw(res > 1 ? 1.6 : 2); draw(0);
  // soft light from the upper left, then shadow to the lower right
  g.globalCompositeOperation = 'source-atop';
  const lit = g.createLinearGradient(16, 8, 40, 50); lit.addColorStop(0, 'rgba(255,255,255,.22)'); lit.addColorStop(0.45, 'rgba(255,255,255,0)'); lit.addColorStop(1, 'rgba(0,0,0,.32)');
  g.fillStyle = lit; g.fillRect(0, 0, 56, 56); g.globalCompositeOperation = 'source-over';
  if (!smooth) { // hard pixel edges
    const im = g.getImageData(0, 0, cv.width, cv.height), d = im.data;
    for (let i = 3; i < d.length; i += 4) d[i] = d[i] < 110 ? 0 : 255;
    g.putImageData(im, 0, 0);
  }
  return (PUP[key] = cv);
}
function drawPup(g, pose, c1, c2, x, y, sc, rot, flip, res, smooth) {
  g.save(); g.translate(Math.round(x), Math.round(y)); if (rot) g.rotate(rot); g.scale(flip ? -sc : sc, sc);
  g.drawImage(pupCanvas(pose, c1, c2, res || 2, smooth), -28, -32, 56, 56); g.restore();
}
function shade(hex, k) {
  const n = parseInt(hex.slice(1), 16), f = v => clamp(Math.round(v * k), 0, 255);
  return 'rgb(' + f(n >> 16) + ',' + f((n >> 8) & 255) + ',' + f(n & 255) + ')';
}
const CUT_TEXT = { td: 'TOUCHDOWN!', pick: 'PICKED OFF!', pick6: 'PICK SIX!', sack: 'SACK!', safety: 'SAFETY!', fg: "IT'S GOOD!", block: 'BLOCKED!', big: 'BIG PLAY!' };
const CUT_LEN = 2.3, CH = 270; let CW = 480; // the cut-scene box widens to fill wide phone screens
// returns true while the scene is still playing
Renderer.prototype.drawCut = function (cut, snap, t) {
  if (t > CUT_LEN) return false;
  this.g.fillStyle = '#000'; this.g.fillRect(0, HUD, VW, VH - HUD);
  const ck = (VH - HUD) / (CH - HUD); CW = Math.max(400, Math.round(VW / ck));
  this.g.save(); this.g.translate((VW - CW * ck) / 2, HUD + (VH - HUD - (CH - HUD) * ck) / 2 - HUD * ck); this.g.scale(ck, ck);
  try { return this.drawCutBox(cut, snap, t); } finally { this.g.restore(); }
};
Renderer.prototype.drawCutBox = function (cut, snap, t) {
  const g = this.g, T = snap.tm[cut.tm], V = snap.tm[cut.vt], k = cut.k;
  const ease = v => 1 - Math.pow(1 - clamp(v, 0, 1), 3);
  const off = t < 0.18 ? (1 - ease(t / 0.18)) * CW : t > CUT_LEN - 0.16 ? -ease((t - (CUT_LEN - 0.16)) / 0.16) * CW : 0;
  const y0 = 30, y1 = CH - 6, h = y1 - y0;
  g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(0, HUD, CW, CH - HUD);
  const impact = k === 'sack' || k === 'safety' || k === 'block' || k === 'pick';
  const shake = impact && t > 0.4 && t < 0.62 ? [(Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6] : [0, 0];
  g.save(); g.translate(Math.round(off + shake[0]), Math.round(shake[1]));
  g.beginPath(); g.rect(6, y0, CW - 12, h); g.clip();
  // background: radial comic burst in team colours, or speed streaks for a big run
  const base = T.c1, dark = shade(T.c1, 0.55), fx = 300, fy = y0 + h * 0.45;
  g.fillStyle = dark; g.fillRect(0, y0, CW, h);
  if (k === 'big') {
    g.fillStyle = 'rgba(255,255,255,.22)';
    for (let i = 0; i < 26; i++) { const yy = y0 + ((i * 37) % h), len = 40 + (i * 53) % 90, xx = CW - ((t * 900 + i * 131) % (CW + len)); g.fillRect(Math.round(xx), yy, len, 2); }
  } else {
    g.fillStyle = base; const n = 28, rot = t * 0.35;
    for (let i = 0; i < n; i += 2) { const a0 = rot + i / n * Math.PI * 2, a1 = rot + (i + 1) / n * Math.PI * 2; g.beginPath(); g.moveTo(fx, fy); g.lineTo(fx + Math.cos(a0) * 600, fy + Math.sin(a0) * 600); g.lineTo(fx + Math.cos(a1) * 600, fy + Math.sin(a1) * 600); g.fill(); }
  }
  // halftone dots fading in from the bottom-left corner
  g.fillStyle = 'rgba(0,0,0,.28)';
  for (let yy = y0 + 3; yy < y1; yy += 7) for (let xx = 6; xx < 260; xx += 7) { const r = 2.6 - (xx / 260) * 2.2 - ((y1 - yy) / h) * 1.6; if (r > 0.4) g.fillRect(xx - r, yy - r, r * 2, r * 2); }
  // crowd and camera flashes for scores
  if (k === 'td' || k === 'pick6' || k === 'fg') {
    for (let i = 0; i < 40; i++) { const xx = 6 + i * 12, bob = Math.sin(t * 9 + i) > 0.6 ? 2 : 0; g.fillStyle = '#12151d'; g.fillRect(xx, y1 - 22 - bob, 9, 22); g.beginPath(); g.arc(xx + 4.5, y1 - 25 - bob, 4.5, 0, 7); g.fill(); }
    for (let i = 0; i < 6; i++) { const s = Math.floor(t * 14 + i * 7) % 40; if ((s * 7 + i) % 3 === 0) { g.fillStyle = '#fff'; const xx = 12 + s * 12, yy = y1 - 30; g.fillRect(xx - 3, yy, 7, 1); g.fillRect(xx, yy - 3, 1, 7); g.fillRect(xx - 1, yy - 1, 3, 3); } }
  }
  // the players
  const S4 = 4, hy = y0 + h * 0.56;
  if (k === 'td' || k === 'pick6') {
    const pose = t < 0.75 ? 'spikeUp' : t < 1.4 ? 'spikeDown' : 'armsUp';
    drawPup(g, pose, T.c1, T.c2, 300, hy, S4);
    if (t >= 0.75 && t < 1.4) { const bt = t - 0.75, by = y1 - 30 - Math.abs(Math.sin(bt * 9)) * 30 * (1 - bt), bx = 330 + bt * 60; g.fillStyle = '#111'; g.fillRect(bx - 7, by - 5, 14, 10); g.fillStyle = '#8a4b1f'; g.fillRect(bx - 6, by - 4, 12, 8); g.fillStyle = '#fff'; g.fillRect(bx - 2, by - 1, 4, 2); }
  } else if (k === 'pick') {
    drawPup(g, 'reach', V.c1, V.c2, 272, hy + 22, S4 * 0.9);
    const jump = Math.sin(clamp(t / 0.9, 0, 1) * Math.PI * 0.5) * 34;
    drawPup(g, 'leap', T.c1, T.c2, 318, hy + 18 - jump, S4, -0.15);
  } else if (k === 'sack' || k === 'safety') {
    const hit = clamp((t - 0.05) / 0.35, 0, 1), fallA = -ease((t - 0.35) / 0.5) * 1.15;
    drawPup(g, 'fall', V.c1, V.c2, 360 - ease((t - 0.35) / 0.5) * 16, hy + 14, S4, fallA);
    drawPup(g, 'dive', T.c1, T.c2, 90 + ease(hit) * 185, hy + 10 + ease((t - 0.35) / 0.5) * 14, S4, 1.35 + ease((t - 0.35) / 0.5) * 0.25);
    if (t > 0.38) for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2, r = 18 + (t - 0.38) * 60; g.fillStyle = 'rgba(230,214,170,' + clamp(1 - (t - 0.38) * 1.2, 0, 1) + ')'; g.beginPath(); g.arc(320 + Math.cos(a) * r, hy + 50 + Math.sin(a) * r * 0.35, 9 - (t - 0.38) * 4, 0, 7); g.fill(); }
  } else if (k === 'fg') {
    drawPup(g, t < 0.3 ? 'stand' : 'kick', T.c1, T.c2, 170, hy + 10, S4);
    // the uprights in the distance
    const px = 400, py = y0 + 40; g.fillStyle = '#111'; g.fillRect(px - 2, py + 30, 5, 70); g.fillRect(px - 32, py + 28, 64, 6); g.fillRect(px - 32, py - 30, 6, 62); g.fillRect(px + 26, py - 30, 6, 62);
    g.fillStyle = '#ffd23f'; g.fillRect(px - 1, py + 31, 3, 68); g.fillRect(px - 31, py + 29, 62, 4); g.fillRect(px - 31, py - 29, 4, 60); g.fillRect(px + 27, py - 29, 4, 60);
    if (t > 0.3) { const f = ease((t - 0.3) / 1.0), bx = 205 + (px - 205) * f, by = hy + 40 - Math.sin(f * Math.PI * 0.8) * 120 + f * -10, s = 1 - f * 0.6; g.fillStyle = '#111'; g.fillRect(bx - 7 * s, by - 5 * s, 14 * s, 10 * s); g.fillStyle = '#8a4b1f'; g.fillRect(bx - 6 * s, by - 4 * s, 12 * s, 8 * s); }
  } else if (k === 'block') {
    drawPup(g, 'armsUp', T.c1, T.c2, 300, hy + 6, S4);
    if (t > 0.38) { const f = t - 0.38, bx = 300 + 30 + f * 140, by = y0 + 50 - f * 40 + f * f * 120; this.starBurst(bx, by, 16, 9, '#fff', t); g.fillStyle = '#8a4b1f'; g.fillRect(bx - 6, by - 4, 12, 8); }
  } else { // big play
    drawPup(g, Math.floor(t / 0.12) % 2 ? 'run1' : 'run2', T.c1, T.c2, 290, hy + (Math.floor(t / 0.12) % 2 ? 0 : -3), S4);
  }
  // comic burst with the call
  const pop = t < 0.2 ? 0 : t < 0.38 ? 1.35 - 0.35 * ((t - 0.2) / 0.18) : 1;
  if (pop > 0) {
    g.save(); g.translate(130, y0 + 58); g.rotate(-0.08); g.scale(pop, pop);
    this.starBurst(0, 0, 118, 52, '#ffe14d', t);
    const txt = CUT_TEXT[k] || '!', fs = txt.length > 9 ? 17 : 21;
    g.font = fs + 'px ' + FONT; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    g.strokeStyle = '#111'; g.lineWidth = 5; g.strokeText(txt, 0, 2); g.fillStyle = '#e8322b'; g.fillText(txt, 0, 2);
    g.restore();
  }
  // nameplate
  if (t > 0.3) {
    const nx = 14, ny = y1 - 46;
    g.fillStyle = '#111'; g.fillRect(nx - 2, ny - 2, 232, 40);
    g.fillStyle = T.c1; g.fillRect(nx, ny, 228, 22); g.fillStyle = T.c2; g.fillRect(nx, ny, 4, 22); g.fillRect(nx, ny + 22, 228, 2);
    g.font = '10px ' + FONT; g.textAlign = 'left'; g.textBaseline = 'middle';
    g.fillStyle = '#000'; g.fillText('#' + cut.num + ' ' + cut.name.toUpperCase(), nx + 11, ny + 12);
    g.fillStyle = '#fff'; g.fillText('#' + cut.num + ' ' + cut.name.toUpperCase(), nx + 10, ny + 11);
    g.fillStyle = '#0c0f16'; g.fillRect(nx, ny + 24, 228, 12);
    g.font = '7px ' + FONT; g.fillStyle = '#ffe14d'; g.fillText((T.ab + '  ' + cut.sub).toUpperCase().slice(0, 34), nx + 6, ny + 30);
  }
  g.restore();
  // letterbox frame
  g.fillStyle = '#000'; g.fillRect(0, HUD, CW, y0 - HUD); g.fillRect(0, y1, CW, CH - y1); g.fillRect(0, HUD, 6, CH); g.fillRect(CW - 6, HUD, 6, CH);
  return true;
};
Renderer.prototype.starBurst = function (x, y, rx, ry, col, t) {
  const g = this.g, n = 18; g.beginPath();
  for (let i = 0; i <= n * 2; i++) { const a = i / (n * 2) * Math.PI * 2, j = i % 2 ? 0.72 + ((i * 37) % 7) / 40 : 1.05 + Math.sin(t * 6 + i) * 0.03; g.lineTo(x + Math.cos(a) * rx * j, y + Math.sin(a) * ry * j); }
  g.closePath(); g.fillStyle = '#111'; g.lineWidth = 6; g.strokeStyle = '#111'; g.stroke(); g.fillStyle = col; g.fill();
};
