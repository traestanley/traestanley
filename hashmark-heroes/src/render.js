// ---------- render.js : pixel-art field + players, drawn from a snapshot ----------
// The view always shows the whole field from sideline to sideline; its width follows the screen's shape.
const HUD = 18, S = 6, FOOT = 24; // FOOT: the message strip under the field
let VH = HUD + Math.round((FW + 4) * S) + FOOT, VW = Math.round(VH * 16 / 9);
// the field always fits sideline to sideline (S is the cross-field scale); along the field the camera
// shows about VIEW_YDS yards, so wide phone screens zoom in rather than showing the whole length
const VIEW_YDS = 65; let SX = Math.max(S, VW / VIEW_YDS);
const FONT = '"Russo One", "Arial Black", Impact, sans-serif';
const POSNAMES = ['QB', 'RB', 'WR1', 'WR2', 'TE', 'OL1', 'OL2', 'DL1', 'DL2', 'LB1', 'LB2', 'CB1', 'CB2', 'S', 'WR3', 'OL3', 'OL4', 'OL5', 'DL3', 'DL4', 'LB3', 'S2'];
class Renderer {
  constructor(canvas) {
    this.c = canvas; this.g = canvas.getContext('2d'); canvas.width = VW * 2; canvas.height = VH * 2;
    this.cam = { x: 30, y: CY }; this.field = null; this.weather = 'clear'; this.drops = [];
    for (let i = 0; i < 90; i++) this.drops.push([Math.random() * VW, Math.random() * VH, 0.5 + Math.random()]);
  }
  resize() { SX = Math.round(Math.max(S, VW / VIEW_YDS) * 10) / 10; if (this.c.width !== VW * 2) { this.c.width = VW * 2; this.c.height = VH * 2; } }
  toScreen(x, y) { return [Math.round((x - this.cam.x) * SX + VW / 2), Math.round((y - this.cam.y) * S + HUD + (VH - HUD - FOOT) / 2)]; }
  toWorld(px, py) { return [(px - VW / 2) / SX + this.cam.x, (py - HUD - (VH - HUD - FOOT) / 2) / S + this.cam.y]; }
  buildField(snap) { // pre-render the static field for the current possession
    const key = snap.tm[0].ab + '|' + snap.tm[1].ab; if (this.fieldKey === key) return; this.fieldKey = key;
    const W = 140 * S, H = Math.ceil((FW + 8) * S), f = document.createElement('canvas'); f.width = W; f.height = H;
    const g = f.getContext('2d'), X = x => (x + 20) * S, Y = y => (y + 4) * S;
    g.fillStyle = '#2d6a2b'; g.fillRect(0, 0, W, H);
    for (let i = 0; i < 20; i++) { g.fillStyle = i % 2 ? '#3b8b37' : '#367f33'; g.fillRect(X(i * 5), Y(0), 5 * S, FW * S); }
    const ends = [[snap.tm[0], -10], [snap.tm[1], 100]];
    for (const [t, x] of ends) {
      g.fillStyle = t.c1; g.fillRect(X(x), Y(0), 10 * S, FW * S);
      g.save(); g.translate(X(x + 5), Y(CY)); g.rotate(x < 0 ? -Math.PI / 2 : Math.PI / 2);
      g.fillStyle = t.c2; g.font = '24px ' + FONT; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t.ab, 0, 2); g.restore();
    }
    g.fillStyle = '#f4f4f0';
    for (let x = 0; x <= 100; x += 5) g.fillRect(X(x), Y(0), x % 50 === 0 ? 2 : 1, FW * S);
    g.fillRect(X(-10), Y(0), 120 * S, 2); g.fillRect(X(-10), Y(FW) - 2, 120 * S, 2); g.fillRect(X(-10), Y(0), 2, FW * S); g.fillRect(X(110) - 2, Y(0), 2, FW * S);
    for (let x = 1; x < 100; x++) for (const y of [1.2, CY - 3.1, CY + 3.1, FW - 1.2]) g.fillRect(X(x), Y(y) - 2, 1, 4);
    g.font = '10px ' + FONT; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let x = 10; x < 100; x += 10) { const n = String(x <= 50 ? x : 100 - x); g.fillText(n, X(x), Y(7)); g.save(); g.translate(X(x), Y(FW - 7)); g.rotate(Math.PI); g.fillText(n, 0, 0); g.restore(); }
    this.field = f;
  }
  draw(snap, me, dt) {
    const g = this.g; g.setTransform(2, 0, 0, 2, 0, 0); g.imageSmoothingEnabled = false;
    if (!snap) { g.fillStyle = '#10141c'; g.fillRect(0, 0, VW, VH); return; }
    this.buildField(snap);
    // camera follows the ball
    const bx = snap.hx ? snap.hx.f[0][0] : snap.b[0], by = snap.hx ? snap.hx.f[0][1] : snap.b[1]; // a hurt player being helped off gets the camera
    const dir = snap.dir || 1, ex = snap.km && (snap.km.ty === 'fg' || snap.km.ty === 'pat') ? 10 : 2;
    const hw = VW / 2 / SX, hh = (VH - HUD - FOOT) / 2 / S, fit = (v, lo, hi) => lo > hi ? (lo + hi) / 2 : clamp(v, lo, hi);
    const tx = fit(bx + 7 * dir, -10 + hw - ex, 110 - hw + ex), ty = 2 * hh >= FW + 3 ? FW / 2 + 0.6 : fit(by, hh - 6, FW - hh + 6);
    const k = Math.min(1, dt * 5); this.cam.x += (tx - this.cam.x) * k; this.cam.y += (ty - this.cam.y) * k;
    if (snap.boom && snap.boom[2] < 0.22) { this.cam.x += (Math.random() - 0.5) * 0.5; this.cam.y += (Math.random() - 0.5) * 0.5; } // the hit shakes the camera
    g.fillStyle = '#245a23'; g.fillRect(0, 0, VW, VH);
    this.crowdT = (this.crowdT || 0) + dt * (snap.cut || (snap.msg && /TOUCHDOWN|GOOD|INTERCEPT|PICK|SACK|SAFETY/.test(snap.msg.t)) ? 3 : 1);
    const [fx, fy] = this.toScreen(-20, -16); g.drawImage(this.fields ? this.fields[Math.floor(this.crowdT / 0.45) % 2] : this.field, fx, fy);
    // line of scrimmage + first down
    if (snap.ph !== 'over' && snap.ph !== 'kick' && !(snap.pk === 'ret')) {
      const DX = v => dir > 0 ? v : 100 - v;
      const [lx] = this.toScreen(DX(snap.x), 0), [ly0] = [this.toScreen(0, 0)[1]], ly1 = this.toScreen(0, FW)[1];
      g.fillStyle = 'rgba(80,150,255,.85)'; g.fillRect(lx, ly0, 2, ly1 - ly0);
      if (snap.fdx < 100 && !snap.conv) { const [fdx] = this.toScreen(DX(snap.fdx), 0); g.fillStyle = 'rgba(255,220,40,.9)'; g.fillRect(fdx, ly0, 2, ly1 - ly0); }
    }
    // players, back to front
    const order = snap.a.map((a, i) => i).sort((i, j) => snap.a[i][1] - snap.a[j][1]);
    for (const i of order) this.drawPlayer(snap.a[i], snap, me, i);
    if (snap.hx) this.drawHelpers(snap);
    if (snap.boom) { // impact burst for a big hit
      const [bx2, by2, age] = snap.boom, [sx, sy] = this.toScreen(bx2, by2), k = clamp(age / 0.18, 0, 1), fade = clamp(1 - (age - 0.35) / 0.35, 0, 1);
      g.save(); g.globalAlpha = fade; g.translate(sx, sy - 22); g.scale(0.4 + 0.6 * k, 0.4 + 0.6 * k);
      this.starBurst(0, 0, 26, 15, '#ffe14d', age); g.font = '11px ' + FONT; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 3; g.strokeStyle = '#111'; g.strokeText('BOOM', 0, 1); g.fillStyle = '#e8322b'; g.fillText('BOOM', 0, 1);
      g.restore();
    }
    if (snap.flag) this.drawFlag(snap.flag);
    this.drawPosts();
    // ball
    const [b0, b1, bz, bs] = snap.b;
    if ((bs === 1 || bs === 2 || !snap.a.some(a => a[4] & 1)) && !snap.a.some(a => a[4] & 4096)) {
      const [sx, sy] = this.toScreen(b0, b1);
      g.fillStyle = 'rgba(0,0,0,.35)'; g.beginPath(); g.ellipse(sx, sy + 1, 4.2, 1.7, 0, 0, 7); g.fill();
      // a ball in the air is drawn at the players' hands (about chest high), and rises from there
      const up = Math.max(0, bz - 0.8), hand = 25 * clamp((bz - 0.3) / 0.5, 0, 1), bk = 1.4 * (1 + Math.min(1.6, bz / 9)); // drawn a little bigger than life so it's easy to follow
      const by = Math.max(HUD + 8, sy - Math.round(hand + 135 * (1 - Math.exp(-up / 16)))); // high balls ease off so they stay on screen
      if (bs === 1 && snap.km && snap.km.st === 'air') { // kicks tumble end over end
        g.save(); g.translate(sx, by); g.rotate(performance.now() / 1000 * 13); drawFootball(g, 0, 0, bk, false); g.restore();
      } else drawFootball(g, sx, by, bk, bs === 1 && Math.floor(performance.now() / 70) % 2); // passes spiral
    }
    this.drawWeather(dt);
    this.drawHUD(snap);
    if (snap.km) { this.drawMeter(snap.km); if (snap.km.ty === 'ko' && !snap.km.ons && ['sweep', 'meter'].includes(snap.km.st)) this.drawKickAim(snap); }
    let cutOn = false;
    if (snap.cut) { if (this.cutId !== snap.cut.id) { this.cutId = snap.cut.id; this.cutT = 0; } this.cutT += dt; cutOn = this.drawCut(snap.cut, snap, this.cutT); }
    this.drawFoot(snap.msg && !cutOn && snap.ph !== 'pre' ? snap.msg : null);
    if (snap.brk) this.drawBreak(snap.brk, snap);
  }
  drawFlag(fl) { // the yellow flag on the turf and the referee standing over it
    const g = this.g, [fx, fy] = this.toScreen(fl.x, fl.y), [rx, ry] = this.toScreen(fl.x + 1.2, fl.y - 2);
    const K = SPK, FK = SPR_H * K / 26, W2 = FIG_W * FK, H2 = FIG_H * FK;
    g.fillStyle = 'rgba(0,0,0,.32)'; g.beginPath(); g.ellipse(rx, ry, 8 * K, 2.6 * K, 0, 0, 7); g.fill();
    g.drawImage(figSprite('REF', '', 'front', 's', false, 1), Math.round(rx - W2 / 2), Math.round(ry - FIG_FOOT * FK), W2, H2);
    g.save(); g.translate(fx, fy); g.rotate(0.3);
    g.fillStyle = '#141418'; g.fillRect(-5, -3, 10, 6); g.fillStyle = '#ffd400'; g.fillRect(-4, -2, 8, 4); g.fillStyle = '#fff6a0'; g.fillRect(-4, -2, 8, 1);
    g.restore();
  }
  drawPosts() { // goalposts at the back of each end zone, drawn with a little depth so the H reads
    const g = this.g;
    for (const x of [-10, 110]) {
      const [bx, by] = this.toScreen(x, CY); if (bx < -60 || bx > VW + 60) continue;
      const [, yf] = this.toScreen(x, CY - 3.08), [, yn] = this.toScreen(x, CY + 3.08), bar = 20, up = 52, sk = 7;
      const fx = bx - sk, nx = bx + sk, fy = yf - bar, ny = yn - bar;
      g.lineCap = 'round';
      for (const [w, c] of [[4, 'rgba(0,0,0,.6)'], [2, '#ffd23f']]) {
        g.strokeStyle = c; g.lineWidth = w; g.beginPath();
        g.moveTo(bx, by); g.lineTo(bx, (fy + ny) / 2); // post
        g.moveTo(fx, fy); g.lineTo(nx, ny); // crossbar
        g.moveTo(fx, fy); g.lineTo(fx, fy - up); g.moveTo(nx, ny); g.lineTo(nx, ny - up); // uprights
        g.stroke();
      }
    }
  }
  drawKickAim(snap) { // arrow from the tee toward where the kickoff is aimed
    const g = this.g, [sx, sy] = this.toScreen(snap.b[0], snap.b[1]), dir = snap.dir || 1, side = snap.km.side || 0;
    const ex = sx + dir * 70, ey = sy + side * 46 * (dir > 0 ? 1 : 1), ang = Math.atan2(ey - sy, ex - sx);
    const t = (performance.now() / 600) % 1;
    g.save(); g.lineCap = 'round';
    for (const [w, c] of [[6, 'rgba(0,0,0,.45)'], [3, '#ffe14d']]) { g.strokeStyle = c; g.lineWidth = w; g.setLineDash([7, 6]); g.lineDashOffset = -t * 13; g.beginPath(); g.moveTo(sx + Math.cos(ang) * 14, sy + Math.sin(ang) * 14); g.lineTo(ex, ey); g.stroke(); }
    g.setLineDash([]); g.fillStyle = '#ffe14d'; g.strokeStyle = '#141418'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(ex + Math.cos(ang) * 10, ey + Math.sin(ang) * 10); g.lineTo(ex + Math.cos(ang + 2.4) * 10, ey + Math.sin(ang + 2.4) * 10); g.lineTo(ex + Math.cos(ang - 2.4) * 10, ey + Math.sin(ang - 2.4) * 10); g.closePath(); g.stroke(); g.fill();
    g.restore();
  }
  drawMeter(m) {
    if (!['meter', 'aim', 'go'].includes(m.st) || m.ons) return;
    const g = this.g, place = m.ty === 'fg' || m.ty === 'pat', w = 150, h = place ? 44 : 28, x = (VW - w) / 2 - 20, y = VH - h - 26;
    g.fillStyle = 'rgba(10,12,20,.85)'; g.fillRect(x - 6, y - 4, w + 52, h + 6); g.fillStyle = '#ffe14d'; g.fillRect(x - 6, y - 4, w + 52, 1);
    g.font = '7px ' + FONT; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillStyle = '#fff';
    g.fillText('POWER', x, y + 6);
    const bx = x + 44, bw = w - 4, by = y + 2;
    g.fillStyle = '#222'; g.fillRect(bx, by, bw, 9);
    const fill = Math.round(bw * m.pw);
    g.fillStyle = '#3ec46d'; g.fillRect(bx, by, Math.min(fill, bw * 0.7), 9);
    if (fill > bw * 0.7) { g.fillStyle = '#ffe14d'; g.fillRect(bx + bw * 0.7, by, Math.min(fill, bw * 0.95) - bw * 0.7, 9); }
    if (fill > bw * 0.95) { g.fillStyle = '#ff4d4d'; g.fillRect(bx + bw * 0.95, by, fill - bw * 0.95, 9); }
    g.fillStyle = 'rgba(255,77,77,.5)'; g.fillRect(bx + bw * 0.95, by - 2, 1, 13);
    if (m.set) { g.fillStyle = '#fff'; g.fillRect(bx + fill - 1, by - 2, 2, 13); }
    if (place) {
      const ay = y + 22; g.fillStyle = '#fff'; g.fillText('AIM', x, ay + 6);
      g.fillStyle = '#222'; g.fillRect(bx, ay + 2, bw, 9);
      g.fillStyle = '#3ec46d'; g.fillRect(bx + bw / 2 - bw * 0.13, ay + 2, bw * 0.26, 9);
      g.fillStyle = '#ffd23f'; g.fillRect(bx + bw / 2, ay, 1, 13);
      if (m.st !== 'meter') { const nx = bx + bw / 2 + m.aim * bw / 2; g.fillStyle = m.aset ? '#fff' : '#ff8a3d'; g.fillRect(Math.round(nx) - 1, ay - 1, 3, 15); }
    }
  }
  drawPlayer(a, snap, me) { // players are drawn 1.5x bigger than the field scale
    const [px, py] = this.toScreen(a[0], a[1]);
    this.g.save(); this.g.translate(px, py);
    try { this.drawSprite(a, snap, me); } finally { this.g.restore(); }
  }
  drawSprite(a, snap, me) {
    const g = this.g, [x, y, team, pc, f, num, face, anim] = a;
    const T = snap.tm[team], sx = 0, sy = 0;
    const jersey = T.c1, trim = T.c2;
    g.fillStyle = 'rgba(0,0,0,.3)'; g.fillRect(sx - 4, sy, 9, 2);
    if ((f & 16) && (me === undefined || me < 0 || snap.pos === me)) { // ring under the receiver you'll throw to
      g.strokeStyle = '#ffe14d'; g.lineWidth = 1.5; g.beginPath(); g.ellipse(sx + 0.5, sy + 1, 8, 4, 0, 0, 7); g.stroke();
    }
    if (f & 2) { // knocked down
      g.fillStyle = jersey; g.fillRect(sx - 5, sy - 3, 8, 4); g.fillStyle = trim; g.fillRect(sx + (face > 0 ? 3 : -7), sy - 3, 4, 4); return;
    }
    const step = Math.sin(anim * 3.2) > 0 ? 1 : 0, dive = f & 32;
    const top = sy - 11 + (dive ? 3 : 0);
    // legs
    g.fillStyle = '#e8e8e8'; g.fillRect(sx - 3, top + 7, 2, 3 + step); g.fillRect(sx + 1, top + 7, 2, 4 - step);
    g.fillStyle = '#222'; g.fillRect(sx - 3, top + 10 + step, 2, 1); g.fillRect(sx + 1, top + 11 - step, 2, 1);
    // body
    g.fillStyle = jersey; g.fillRect(sx - 3, top + 3, 7, 5);
    g.fillStyle = trim; g.fillRect(sx - 3, top + 3, 7, 1); g.fillRect(sx - 4, top + 4, 1, 2); g.fillRect(sx + 4, top + 4, 1, 2);
    // helmet
    g.fillStyle = trim; g.fillRect(sx - 2, top - 1, 5, 4); g.fillStyle = '#111'; g.fillRect(sx + (face > 0 ? 2 : -2), top + 1, 1, 2);
    if (f & 1) { g.fillStyle = '#8a4b1f'; g.fillRect(sx + (face > 0 ? 3 : -5), top + 4, 3, 2); }
    // markers
    const mine = me === 0 ? f & 4 : me === 1 ? f & 8 : 0, other = me === 0 ? f & 8 : me === 1 ? f & 4 : (f & 12);
    if (mine) { g.fillStyle = '#ffe14d'; g.fillRect(sx - 2, top - 6, 5, 2); g.fillRect(sx - 1, top - 4, 3, 1); g.fillRect(sx, top - 3, 1, 1); }
    else if (other) { g.fillStyle = '#ff5a8a'; g.fillRect(sx - 2, top - 6, 5, 2); g.fillRect(sx, top - 4, 1, 1); }
    if ((f & 64) && (me === undefined || me < 0 || snap.pos === me)) {
      const idx = ['RB', 'WR1', 'WR2', 'TE', 'WR3'].indexOf(POSNAMES[pc]);
      const lab = String(idx + 1);
      const oc = this.showOpen === false ? null : f & 512 ? '#22b14c' : f & 1024 ? '#f08a1c' : f & 2048 ? '#d8343a' : null;
      g.fillStyle = f & 16 ? '#ffe14d' : 'rgba(0,0,0,.65)'; g.fillRect(sx - 4, top - 13, 9, 9); if (oc) { g.fillStyle = oc; g.fillRect(sx - 3, top - 12, 7, 7); }
      g.fillStyle = f & 16 && !oc ? '#111' : '#fff'; g.font = '7px ' + FONT; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(lab, sx + 1, top - 8);
    }
  }
  drawWeather(dt) {
    if (this.weather === 'clear') return;
    const g = this.g, snow = this.weather === 'snow';
    g.fillStyle = snow ? 'rgba(255,255,255,.85)' : 'rgba(180,200,255,.55)';
    for (const d of this.drops) {
      d[1] += (snow ? 30 : 260) * d[2] * dt; d[0] += (snow ? Math.sin(d[1] / 20) * 10 : -40) * dt;
      if (d[1] > VH) { d[1] = HUD; d[0] = Math.random() * VW; } if (d[0] < 0) d[0] += VW;
      if (snow) g.fillRect(d[0] | 0, d[1] | 0, 2, 2); else g.fillRect(d[0] | 0, d[1] | 0, 1, 4);
    }
  }
  drawHUD(s) {
    const g = this.g; g.fillStyle = '#0c0f16'; g.fillRect(0, 0, VW, HUD);
    g.font = '8px ' + FONT; g.textBaseline = 'middle';
    const box = (x, w, bg) => { g.fillStyle = bg; g.fillRect(x, 2, w, HUD - 4); };
    for (const i of [0, 1]) {
      const T = s.tm[i], x = i === 0 ? 2 : 98;
      box(x, 94, T.c1); g.fillStyle = T.c2; g.textAlign = 'left'; g.fillText(T.ab, x + 4, HUD / 2 + 1);
      g.textAlign = 'right'; g.fillText(String(s.sc[i]), x + 90, HUD / 2 + 1);
      if (s.pos === i) { g.fillStyle = '#8a4b1f'; g.fillRect(x + 36, 7, 5, 4); g.fillStyle = '#fff'; g.fillRect(x + 37, 8, 3, 1); }
    }
    const q = s.q > 4 ? 'OT' : 'Q' + s.q, m = Math.floor(s.clk / 60), sec = String(s.clk % 60).padStart(2, '0');
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.fillText(q + ' ' + m + ':' + sec, 240, HUD / 2 + 1);
    const ord = ['', '1st', '2nd', '3rd', '4th'][s.dn] || '';
    const ytxt = s.x === 50 ? '50' : s.x < 50 ? 'OWN ' + Math.round(s.x) : 'OPP ' + Math.round(100 - s.x);
    const sp = s.km ? { ko: 'KICKOFF', punt: 'PUNT', fg: 'FIELD GOAL ' + s.km.d, pat: 'EXTRA POINT' }[s.km.ty] : s.pk === 'ret' ? 'RETURN' : s.conv ? 'TRY FOR 1 OR 2' : null;
    g.fillStyle = '#ffe14d'; g.textAlign = 'right'; g.fillText(sp || ord + ' & ' + (s.fdx >= 100 ? 'GOAL' : s.tg) + '  ' + ytxt, VW - 30, HUD / 2 + 1);
  }
  drawFoot(m) { // play results live in a strip under the field so they never cover the players
    const g = this.g, y = VH - FOOT; g.fillStyle = '#0a0d14'; g.fillRect(0, y, VW, FOOT);
    if (!m) return;
    const inc = /^incomplete/i.test(m.t), t = inc ? m.t.toUpperCase() : m.t;
    g.fillStyle = inc ? '#ff4a4a' : '#ffe14d'; g.fillRect(0, y, VW, 2);
    g.textBaseline = 'middle'; g.font = '12px ' + FONT; const tw = g.measureText(t).width; g.font = '8px ' + FONT; const sw = m.s ? g.measureText(m.s).width + 14 : 0;
    const x0 = (VW - tw - sw) / 2; g.textAlign = 'left'; g.font = '12px ' + FONT; g.fillStyle = inc ? '#ff6a6a' : '#fff'; g.fillText(t, x0, y + FOOT / 2 + 1);
    if (m.s) { g.font = '8px ' + FONT; g.fillStyle = '#cfd6e6'; g.fillText(m.s, x0 + tw + 14, y + FOOT / 2 + 1); }
  }
  banner(t, s) {
    const g = this.g, w = Math.max(200, t.length * 14 + 40), h = s ? 48 : 34, x = (VW - w) / 2, y = 64;
    const inc = /^incomplete/i.test(t), edge = inc ? '#ff4a4a' : '#ffe14d'; // an incomplete pass gets a red banner so it reads at a glance
    g.fillStyle = inc ? 'rgba(120,14,18,.9)' : 'rgba(10,12,20,.82)'; g.fillRect(x, y, w, h); g.fillStyle = edge; g.fillRect(x, y, w, 2); g.fillRect(x, y + h - 2, w, 2);
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '14px ' + FONT; g.fillStyle = '#fff'; g.fillText(inc ? t.toUpperCase() : t, VW / 2, y + 17);
    if (s) { g.font = '8px ' + FONT; g.fillStyle = '#cfd6e6'; g.fillText(s, VW / 2, y + 36); }
  }
}
