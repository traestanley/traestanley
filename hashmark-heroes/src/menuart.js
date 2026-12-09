// ---------- menuart.js : 16-bit menu art: team helmets, the title stadium scene, crisp play diagrams ----------
const HELMETS = {};
function helmetURL(t) { // side view of a helmet in team colours (shell = c2, stripe = c1), drawn smooth at 2x
  const key = t.c1 + t.c2; if (HELMETS[key]) return HELMETS[key];
  const W = 96, H = 80, cv = document.createElement('canvas'); cv.width = W * 2; cv.height = H * 2;
  const g = cv.getContext('2d'); g.scale(2, 2); g.lineJoin = 'round';
  const shell = () => { g.beginPath(); g.moveTo(16, 58); g.bezierCurveTo(8, 30, 26, 6, 52, 6); g.bezierCurveTo(74, 6, 88, 22, 86, 42); g.lineTo(78, 46); g.lineTo(72, 60); g.bezierCurveTo(56, 66, 32, 66, 16, 58); g.closePath(); };
  g.save(); g.translate(1, 3); shell(); g.fillStyle = 'rgba(0,0,0,.45)'; g.fill(); g.restore();
  shell(); const gr = g.createLinearGradient(20, 6, 70, 66); gr.addColorStop(0, mixHex(t.c2, 0.5, 255)); gr.addColorStop(0.35, t.c2); gr.addColorStop(1, mixHex(t.c2, 0.55));
  g.fillStyle = gr; g.fill(); g.lineWidth = 3; g.strokeStyle = '#12131a'; g.stroke();
  g.save(); shell(); g.clip(); // centre stripe
  g.fillStyle = t.c1; g.beginPath(); g.moveTo(30, 4); g.bezierCurveTo(46, 2, 64, 6, 80, 22); g.lineTo(76, 27); g.bezierCurveTo(62, 14, 46, 10, 28, 12); g.closePath(); g.fill();
  g.fillStyle = 'rgba(255,255,255,.35)'; g.beginPath(); g.ellipse(40, 20, 14, 6, -0.4, 0, 7); g.fill(); // gloss
  g.restore();
  // ear hole and facemask
  g.fillStyle = '#12131a'; g.beginPath(); g.arc(46, 40, 4.5, 0, 7); g.fill(); g.fillStyle = mixHex(t.c2, 0.45); g.beginPath(); g.arc(46, 40, 2.5, 0, 7); g.fill();
  g.lineCap = 'round';
  for (const [w, c] of [[6, '#12131a'], [3.2, '#c9ced8']]) {
    g.strokeStyle = c; g.lineWidth = w; g.beginPath();
    g.moveTo(74, 40); g.lineTo(92, 40); g.moveTo(72, 50); g.lineTo(92, 50); g.moveTo(92, 36); g.lineTo(92, 58); g.lineTo(76, 62); g.moveTo(84, 38); g.lineTo(84, 56); g.stroke();
  }
  return (HELMETS[key] = cv.toDataURL());
}
// crisp, smooth play diagram; flip = the offense is driving right-to-left on the field
function drawPlayDiagram(cv, play, flip) {
  const LW = 132, LH = 72, k = 3;
  if (cv.width !== LW * k) { cv.width = LW * k; cv.height = LH * k; }
  const g = cv.getContext('2d'); g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, LW, LH);
  // turf with mowed bands and yard lines
  const pass = play.kind === 'pass';
  for (let i = 0; i < 6; i++) { g.fillStyle = i % 2 ? (pass ? '#24406e' : '#2a6b2c') : (pass ? '#1f3962' : '#255f28'); g.fillRect(i * 22, 0, 22, LH); }
  g.fillStyle = 'rgba(255,255,255,.12)'; for (let x = 11; x < LW; x += 22) g.fillRect(x, 0, 1, LH);
  if (flip) { g.translate(LW, LH); g.scale(-1, -1); }
  const sx = LW / 44, sy = LH / 40, X = dx => (dx + 10) * sx, Y = dy => (dy + 20) * sy;
  g.fillStyle = 'rgba(120,180,255,.55)'; g.fillRect(X(0), 0, 1.2, LH); // line of scrimmage
  const F = FORMS[play.form];
  const dot = (p, c, r) => { g.fillStyle = 'rgba(0,0,0,.4)'; g.beginPath(); g.arc(X(p[0]) + 0.6, Y(p[1]) + 0.8, r, 0, 7); g.fill(); g.fillStyle = c; g.beginPath(); g.arc(X(p[0]), Y(p[1]), r, 0, 7); g.fill(); g.strokeStyle = '#0b0d14'; g.lineWidth = 0.9; g.stroke(); };
  for (const o of OL_POS) { g.fillStyle = '#0b0d14'; g.fillRect(X(o[0]) - 2.6, Y(o[1]) - 2.6, 5.2, 5.2); g.fillStyle = '#c4cbd8'; g.fillRect(X(o[0]) - 1.9, Y(o[1]) - 1.9, 3.8, 3.8); }
  g.lineJoin = 'round'; g.lineCap = 'round';
  const path = (start, pts, color, sgn) => {
    if (!pts.length) return;
    const P = [start].concat(pts.map(w => [start[0] + w[0], start[1] + w[1] * sgn]));
    for (const [w, c] of [[3.2, 'rgba(0,0,0,.45)'], [1.7, color]]) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); P.forEach((p, i) => i ? g.lineTo(X(p[0]), Y(p[1])) : g.moveTo(X(p[0]), Y(p[1]))); g.stroke(); }
    const a = P[P.length - 2], b = P[P.length - 1], ang = Math.atan2(Y(b[1]) - Y(a[1]), X(b[0]) - X(a[0])), hx = X(b[0]), hy = Y(b[1]);
    g.fillStyle = color; g.strokeStyle = 'rgba(0,0,0,.5)'; g.lineWidth = 0.8; g.beginPath();
    g.moveTo(hx + Math.cos(ang) * 4.5, hy + Math.sin(ang) * 4.5); g.lineTo(hx + Math.cos(ang + 2.5) * 4, hy + Math.sin(ang + 2.5) * 4); g.lineTo(hx + Math.cos(ang - 2.5) * 4, hy + Math.sin(ang - 2.5) * 4); g.closePath(); g.fill(); g.stroke();
  };
  for (const kk of ['WR1', 'WR2', 'WR3', 'TE', 'RB']) {
    const p = F[kk], sgn = p[1] >= 0 ? 1 : -1;
    if (pass) { const r = ROUTES[play.routes[kk]]; path(p, r.w.map(w => [w[0] * 0.55, w[1] * 0.75]), play.primary === kk ? '#ffd23f' : '#f2f5fb', sgn); }
  }
  if (!pass) { const who = F[play.who]; path(who, play.path.map(w => [w[0] * 0.55 - who[0], w[1] - who[1]]), '#ff8a3d', 1); }
  for (const kk of ['WR1', 'WR2', 'WR3', 'TE', 'RB']) dot(F[kk], '#f2f5fb', 2.7);
  dot(F.QB, '#ffd23f', 2.9);
}
// title screen backdrop: a night stadium with light towers, a crowd and two players
function drawTitleArt(cv) {
  const dpr = Math.min(2, window.devicePixelRatio || 1), W = cv.clientWidth || innerWidth, H = cv.clientHeight || innerHeight;
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const hz = H * 0.5; // horizon where the stands meet the field
  const sky = g.createLinearGradient(0, 0, 0, hz); sky.addColorStop(0, '#060914'); sky.addColorStop(0.6, '#141d3d'); sky.addColorStop(1, '#2a2350'); g.fillStyle = sky; g.fillRect(0, 0, W, hz);
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 70; i++) { g.fillStyle = 'rgba(255,255,255,' + (0.2 + rnd() * 0.5) + ')'; g.fillRect(rnd() * W, rnd() * hz * 0.5, 1.5, 1.5); }
  // stands: tiers that rise to the sides, packed with fans
  const top = y => hz - H * 0.2 + Math.pow(Math.abs(y - W / 2) / (W / 2), 2) * -H * 0.08;
  g.fillStyle = '#10131f'; g.beginPath(); g.moveTo(0, hz); for (let x = 0; x <= W; x += 10) g.lineTo(x, top(x)); g.lineTo(W, hz); g.fill();
  const fanCols = ['#e84a3c', '#f4d03f', '#ffffff', '#3d7fd9', '#f28c28', '#9b59b6', '#2ecc71', '#d0d4de'];
  for (let y = 0; y < H * 0.2; y += 5) for (let x = 2; x < W; x += 5) {
    const yy = top(x) + y + 3; if (yy > hz - 3) continue;
    const lit = 0.35 + 0.65 * (y / (H * 0.2));
    g.globalAlpha = lit * (0.55 + rnd() * 0.45); g.fillStyle = fanCols[Math.floor(rnd() * fanCols.length)]; g.fillRect(x, yy, 3, 3);
  }
  g.globalAlpha = 1;
  g.fillStyle = '#1b2135'; g.fillRect(0, hz - 6, W, 6); g.fillStyle = '#ffd23f'; g.fillRect(0, hz - 6, W, 1);
  // light towers with glow
  for (const lx of [W * 0.1, W * 0.9]) {
    const ty = hz - H * 0.42;
    g.fillStyle = '#0b0e18'; g.fillRect(lx - 3, ty + 20, 6, H * 0.42 - 20);
    const glow = g.createRadialGradient(lx, ty + 10, 4, lx, ty + 10, H * 0.35); glow.addColorStop(0, 'rgba(255,248,220,.55)'); glow.addColorStop(0.25, 'rgba(255,240,200,.15)'); glow.addColorStop(1, 'rgba(255,240,200,0)');
    g.fillStyle = glow; g.fillRect(lx - H * 0.35, ty - H * 0.25, H * 0.7, H * 0.7);
    g.fillStyle = '#0b0e18'; g.fillRect(lx - 30, ty - 4, 60, 30);
    for (let r = 0; r < 3; r++) for (let c = 0; c < 6; c++) { g.fillStyle = '#fff8dc'; g.fillRect(lx - 27 + c * 9.5, ty + r * 9, 7, 6); }
  }
  // field in perspective
  const fld = g.createLinearGradient(0, hz, 0, H); fld.addColorStop(0, '#1f5a22'); fld.addColorStop(1, '#3c9a3a'); g.fillStyle = fld; g.fillRect(0, hz, W, H - hz);
  for (let i = 0; i < 14; i++) {
    const y0 = hz + Math.pow(i / 14, 1.8) * (H - hz), y1 = hz + Math.pow((i + 1) / 14, 1.8) * (H - hz);
    if (i % 2) { g.fillStyle = 'rgba(255,255,255,.05)'; g.fillRect(0, y0, W, y1 - y0); }
    g.fillStyle = 'rgba(255,255,255,' + (0.25 + i * 0.03) + ')'; g.fillRect(0, y0, W, Math.max(1, (y1 - y0) * 0.06));
  }
  const vg = g.createRadialGradient(W / 2, H * 0.55, H * 0.2, W / 2, H * 0.55, H * 0.9); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.55)'); g.fillStyle = vg; g.fillRect(0, 0, W, H);
  // two players flanking the menu
  const sc = Math.max(3.2, Math.min(6.5, H / 120));
  g.imageSmoothingEnabled = true;
  drawPup(g, 'spikeUp', '#1d4fa8', '#f4d03f', W * 0.15, H * 0.72 + 3.4 * sc, sc, 0, false, 4, true, 12, { skin: 4 });
  drawPup(g, 'run1', '#c0392b', '#f2f2f2', W * 0.85, H * 0.74 + 3.4 * sc, sc, 0, true, 4, true, 88, { skin: 1 });
}
