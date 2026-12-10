// ---------- sprites.js : 16-bit look: shaded player sprites, textured field with stands, scoreboard ----------
// Player sprites are 14x22 pixel grids. Letters are palette slots, filled in with each team's colours.
//  o outline · H/h/L helmet / shadow / highlight · s helmet stripe · F facemask · S/z skin / shadow
//  J/j/K jersey / shadow / highlight · N jersey number block · P/p pants / shadow · O socks · B/b shoes
const SPR_W = 18, SPR_H = 24, SPK = 1.7; // sprite grid size and how much it's scaled up on the field
const SPR_HEAD = [
  '......ooooo.......',
  '....ooLLHHHoo.....',
  '...oLLHHsHHHHo....',
  '...oLHHHsHHHHHo...',
  '...oHHHHsHHHHFFo..',
  '...ohHHHHHHHoFoFo.',
  '...ohhHHHHHhoFFFo.',
  '....oohhhhozSSo...',
];
const SPR_ARMS = { // rows 8-15: shoulder pads, jersey number, belt
  side: ['..oooKKKJJJJJJjoo.', '.oKKKKJJJJJJJJjjo.', '.oKKJJJNNNNJJJjjo.', '.oKoJJJNJJNJJJjoo.', '.oKoJJJNNNNJJJjoSo', '.oSoJJJJJJJJJJjozo', '.ozooJJJJJJJJjjoo.', '...ooBBBBBBBBBoo..'],
  pump: ['..oooKKKJJJJJJjooo', '.oKKKKJJJJJJJJjjSo', 'ooKKJJJNNNNJJJjozo', 'oKKoJJJNJJNJJJjo..', 'oSooJJJNNNNJJJjo..', 'ozo.oJJJJJJJJJjo..', '....oJJJJJJJJjjo..', '...ooBBBBBBBBBoo..'],
};
const SPR_LEGS = { // rows 16-23: pants, socks with a white stripe, cleats
  stand: ['...oPPPPPPPPPpo...', '...oPPPPpoPPPpo...', '...oPPPPpoPPPpo...', '....oOOOooOOOo....', '....oWWWooWWWo....', '....oOOOooOOOo....', '...oBBBbooBBBbo...', '...oooooo.oooooo..'],
  stride: ['...oPPPPPPPPPpo...', '..oPPPPPpo.oPPPpo.', '.oPPPpo.....oPPpo.', 'oOOOo........oOOo.', 'oWWo.........oWWWo', 'oOOo.........oOOo.', 'oBbo........oBBBbo', 'ooo.........oooooo'],
  pass: ['...oPPPPPPPPPpo...', '....oPPPpoPPPpo...', '....oPPpo.oPPPo...', '.....oOOo.oOOOo...', '....oWWo...oWWo...', '...oOOo....oOOo...', '..oBBbo....oBBBbo.', '..oooo.....oooooo.'],
};
const SPR_FRAMES = { stand: ['side', 'stand'], run0: ['pump', 'stride'], run1: ['side', 'pass'], run2: ['side', 'stride'], run3: ['pump', 'pass'] };
function mixHex(hex, k, to) { // k < 1 darkens; `to` = 255 lightens toward white
  const n = parseInt(hex.slice(1), 16), f = v => clamp(Math.round(to === undefined ? v * k : v + (to - v) * k), 0, 255);
  return 'rgb(' + f(n >> 16) + ',' + f((n >> 8) & 255) + ',' + f(n & 255) + ')';
}
const SPRITES = {};
function playerSprite(c1, c2, frame, face) {
  const key = c1 + c2 + frame + face; if (SPRITES[key]) return SPRITES[key];
  const pal = { o: '#141418', H: c2, h: mixHex(c2, 0.7), L: mixHex(c2, 0.45, 255), s: c1, F: '#c4c8d0', S: '#c98d5e', z: '#93603c',
    J: c1, j: mixHex(c1, 0.66), K: mixHex(c1, 0.3, 255), N: c2, P: mixHex(c2, 0.15, 255), p: mixHex(c2, 0.68), O: c1, W: '#f4f4f4', B: '#1d1d22', b: '#62646e' };
  const [arms, legs] = SPR_FRAMES[frame], rows = SPR_HEAD.concat(SPR_ARMS[arms], SPR_LEGS[legs]);
  const cv = document.createElement('canvas'); cv.width = SPR_W; cv.height = SPR_H; const g = cv.getContext('2d');
  rows.forEach((r, y) => { for (let x = 0; x < SPR_W; x++) { const ch = r[x]; if (!ch || ch === '.') continue; g.fillStyle = pal[ch]; g.fillRect(face < 0 ? SPR_W - 1 - x : x, y, 1, 1); } });
  return (SPRITES[key] = cv);
}
function drawFootball(g, x, y, k, spin) { // shaded ball, k = size multiplier
  const w = Math.round(6 * k), h = Math.round(4 * k), x0 = Math.round(x - w / 2), y0 = Math.round(y - h / 2);
  g.fillStyle = '#141418'; g.fillRect(x0, y0 + 1, w, h - 2); g.fillRect(x0 + 1, y0, w - 2, h);
  g.fillStyle = '#7a3e17'; g.fillRect(x0 + 1, y0 + 1, w - 2, h - 2);
  g.fillStyle = '#a65a26'; g.fillRect(x0 + 1, y0 + 1, w - 3, Math.max(1, Math.floor((h - 2) / 2)));
  g.fillStyle = '#f4f4f4'; if (spin) g.fillRect(x0 + Math.floor(w / 2) - 1, y0 + 1, 2, 1); else g.fillRect(x0 + Math.floor(w / 2), y0 + 1, 1, h - 2);
}
Object.assign(Renderer.prototype, {
  buildField(snap) { // pre-render the field, sidelines and stands (two crowd frames so the fans bob)
    const key = snap.tm[0].ab + '|' + snap.tm[1].ab + '|' + SX; if (this.fieldKey === key) return; this.fieldKey = key;
    const W = Math.ceil(140 * SX), H = Math.ceil((FW + 32) * S), X = x => (x + 20) * SX, Y = y => (y + 16) * S;
    const base = document.createElement('canvas'); base.width = W; base.height = H; const g = base.getContext('2d');
    const home = snap.tm[0], away = snap.tm[1];
    // apron and track around the field
    g.fillStyle = '#1f4d22'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#7a5a3a'; g.fillRect(0, Y(-6.5), W, 2.5 * S); g.fillRect(0, Y(FW + 4), W, 2.5 * S);
    // mowed grass: 5-yard bands, each split in a light and dark half
    for (let i = -4; i < 24; i++) { g.fillStyle = i % 2 ? '#3d8f3a' : '#37833a'; g.fillRect(X(i * 5), Y(-4), 5 * SX, (FW + 8) * S); }
    // fine grass texture
    const im = g.getImageData(0, Y(-4), W, (FW + 8) * S), d = im.data;
    for (let i = 0; i < d.length; i += 4) { const px = (i / 4) % W, py = Math.floor(i / 4 / W), n = ((px * 7919 + py * 104729) ^ (px * py)) % 13; const v = n === 0 ? -16 : n === 1 ? 12 : n < 4 ? -6 : 0; if (v) { d[i] += v; d[i + 1] += v; d[i + 2] += v; } }
    g.putImageData(im, 0, Y(-4));
    // end zones with diagonal stripes
    for (const [t, x] of [[home, -10], [away, 100]]) {
      g.fillStyle = t.c1; g.fillRect(X(x), Y(0), 10 * SX, FW * S);
      g.save(); g.beginPath(); g.rect(X(x), Y(0), 10 * SX, FW * S); g.clip(); g.fillStyle = mixHex(t.c1, 0.82);
      for (let s = -FW * S; s < 10 * SX + FW * S; s += 14) { g.beginPath(); g.moveTo(X(x) + s, Y(0)); g.lineTo(X(x) + s + 7, Y(0)); g.lineTo(X(x) + s + 7 + FW * S, Y(FW)); g.lineTo(X(x) + s + FW * S, Y(FW)); g.fill(); }
      g.restore();
      g.save(); g.translate(X(x + 5), Y(CY)); g.rotate(x < 0 ? -Math.PI / 2 : Math.PI / 2);
      g.font = '30px ' + FONT; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillStyle = '#141418'; g.fillText(t.ab, 3, 5); g.fillStyle = t.c2; g.fillText(t.ab, 0, 2); g.restore();
    }
    // midfield logo
    g.fillStyle = '#141418'; g.beginPath(); g.arc(X(50), Y(CY), 4.6 * S, 0, 7); g.fill();
    g.fillStyle = home.c2; g.beginPath(); g.arc(X(50), Y(CY), 4.3 * S, 0, 7); g.fill();
    g.fillStyle = home.c1; g.beginPath(); g.arc(X(50), Y(CY), 3.8 * S, 0, 7); g.fill();
    g.font = '16px ' + FONT; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#141418'; g.fillText(home.ab, X(50) + 2, Y(CY) + 3); g.fillStyle = home.c2; g.fillText(home.ab, X(50), Y(CY) + 1);
    // lines, hash marks and numbers
    g.fillStyle = '#f4f4f0';
    for (let x = 0; x <= 100; x += 5) g.fillRect(X(x) - (x % 50 === 0 ? 1 : 0), Y(0), x % 10 === 0 ? 2 : 1, FW * S);
    g.fillRect(X(-10), Y(0) - 3, 120 * SX, 3); g.fillRect(X(-10), Y(FW), 120 * SX, 3); g.fillRect(X(-10) - 3, Y(0) - 3, 3, FW * S + 6); g.fillRect(X(110), Y(0) - 3, 3, FW * S + 6);
    for (let x = 1; x < 100; x++) if (x % 5) for (const y of [1.2, CY - 3.1, CY + 3.1, FW - 1.2]) g.fillRect(X(x), Y(y) - 2, 1, 4);
    g.font = '12px ' + FONT; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let x = 10; x < 100; x += 10) {
      const n = String(x <= 50 ? x : 100 - x);
      g.fillStyle = 'rgba(0,0,0,.35)'; g.fillText(n, X(x) + 1, Y(7) + 1); g.fillStyle = '#f4f4f0'; g.fillText(n, X(x), Y(7));
      g.save(); g.translate(X(x), Y(FW - 7)); g.rotate(Math.PI); g.fillStyle = 'rgba(0,0,0,.35)'; g.fillText(n, -1, -1); g.fillStyle = '#f4f4f0'; g.fillText(n, 0, 0); g.restore();
    }
    // padded walls in the home colours
    for (const y of [-7.6, FW + 6.5]) { g.fillStyle = '#141418'; g.fillRect(0, Y(y) - 1, W, 1.1 * S + 2); g.fillStyle = home.c1; g.fillRect(0, Y(y), W, 1.1 * S); g.fillStyle = mixHex(home.c1, 0.35, 255); g.fillRect(0, Y(y), W, 2); }
    g.font = '7px ' + FONT; g.fillStyle = home.c2; g.textBaseline = 'middle';
    for (let x = 0; x < W; x += 260) { g.fillText('HASHMARK HEROES', x + 80, Y(-7.6) + 4.5); g.fillText(home.n.toUpperCase(), x + 210, Y(FW + 6.5) + 4.5); }
    // stands with two crowd frames
    const shirts = [home.c1, home.c2, home.c1, away.c1, '#d8d8d8', home.c1, '#3a5f9a', home.c2];
    const skins = ['#f1c7a0', '#c98d5e', '#8f5b37', '#6b4027', '#e0ab80'];
    this.fields = [0, 1].map(fr => {
      const f = document.createElement('canvas'); f.width = W; f.height = H; const c = f.getContext('2d'); c.drawImage(base, 0, 0);
      for (const [ya, yb] of [[-16, -7.6], [FW + 7.6, FW + 16]]) {
        c.fillStyle = '#2a2d36'; c.fillRect(0, Y(ya), W, (yb - ya) * S);
        for (let row = 0, yy = Y(ya) + 4; yy < Y(yb) - 6; row++, yy += 9) {
          c.fillStyle = '#3a3e4a'; c.fillRect(0, yy + 7, W, 2);
          for (let xx = (row % 2) * 4; xx < W; xx += 8) {
            const h = (xx * 31 + row * 17) % 97, up = fr === 1 && h % 3 === 0 ? 1 : 0, arms = fr === 1 && h % 7 === 0;
            c.fillStyle = shirts[h % shirts.length]; c.fillRect(xx + 1, yy + 3 - up, 5, 4 + up);
            c.fillStyle = skins[h % skins.length]; c.fillRect(xx + 2, yy - up, 3, 3);
            if (arms) { c.fillRect(xx, yy - 3, 1, 3); c.fillRect(xx + 6, yy - 3, 1, 3); }
          }
        }
      }
      return f;
    });
    this.field = this.fields[0];
  },
  // a minor injury: the hurt player, a teammate and the trainer walk off together
  drawHelpers(snap) {
    const g = this.g, H = snap.hx, T = snap.tm[H.tm], K = SPK, FK = SPR_H * K / (FIGX.real ? 23.5 : 26), FW2 = FIG_W * FK, FH2 = FIG_H * FK, dx = -FW2 / 2, dy = -FIG_FOOT * FK;
    this.hxLast = this.hxLast || [];
    const order = H.f.map((h, i) => i).sort((i, j) => H.f[i][1] - H.f[j][1]);
    for (const i of order) {
      const [x, y, kind, down, anim, hnum, sk, hbd] = H.f[i], bd = kind === 2 ? 0 : hbd || 0, gr = hnum % 3, [px, py] = this.toScreen(x, y), lp = this.hxLast[i] || [x, y]; this.hxLast[i] = [x, y];
      const vx = x - lp[0], vy = y - lp[1], moving = Math.hypot(vx, vy) > 0.001;
      const c1 = kind === 2 ? 'TRN' : kitC1(snap.tm, H.tm), c2 = kind === 2 ? T.c1 : T.c2, face = vx < -0.001 ? -1 : 1;
      g.save(); g.translate(px, py);
      g.fillStyle = 'rgba(0,0,0,.32)'; g.beginPath(); g.ellipse(0, 0, 8 * K, 2.6 * K, 0, 0, 7); g.fill();
      if (down) { g.translate(-9 * FK, -3 * FK); g.rotate(-Math.PI / 2); g.drawImage(figSprite(c1, c2, 'side', 's', false, 1, sk, gr, bd), dx, dy, FW2, FH2); }
      else {
        const view = moving && Math.abs(vy) > Math.abs(vx) ? (vy > 0 ? 'front' : 'back') : 'side', frame = moving ? Math.floor(anim / 3.4 * RUN_FRAMES) % RUN_FRAMES : 's';
        const limp = kind === 0 && moving ? Math.abs(Math.sin(anim * 1.4)) * 1.5 : 0; // he favours one leg
        g.drawImage(figSprite(c1, c2, view, frame, false, face, sk, gr, bd), Math.round(dx), Math.round(dy + limp), FW2, FH2);
      }
      g.restore();
    }
  },
  drawPlayer(a, snap, me, i) {
    const [px, py] = this.toScreen(a[0], a[1]);
    this.g.save(); this.g.translate(px, py);
    try { this.drawSprite(a, snap, me, i); if (!(a[4] & (2 | 16384 | 32768))) this.drawMarks(a, snap, me); } finally { this.g.restore(); }
  },
  drawSprite(a, snap, me, i) {
    const g = this.g, [, , team, pc, f, num, face, anim, , sk, bd] = a, gr = num % 3, T = { c1: kitC1(snap.tm, team), c2: snap.tm[team].c2 }, K = SPK;
    if (f & 16384) return; // hurt, or helping him off: drawn by drawHelpers instead
    this.lastAnim = this.lastAnim || [];
    const moving = this.lastAnim[i] !== undefined && Math.abs(this.lastAnim[i] - anim) > 0.001; this.lastAnim[i] = anim;
    this.moveT = this.moveT || []; if (moving) this.moveT[i] = 0.12; else this.moveT[i] = Math.max(0, (this.moveT[i] || 0) - 1 / 60);
    g.fillStyle = 'rgba(0,0,0,.32)'; g.beginPath(); g.ellipse(0, 0, 8 * K, 2.6 * K, 0, 0, 7); g.fill();
    if ((f & 16) && (me === undefined || me < 0 || snap.pos === me)) {
      g.strokeStyle = '#141418'; g.lineWidth = 3; g.beginPath(); g.ellipse(0.5, 0.5, 11 * K, 4.8 * K, 0, 0, 7); g.stroke();
      g.strokeStyle = '#ffe14d'; g.lineWidth = 1.6; g.stroke();
    }
    const FK = SPR_H * K / (FIGX.real ? 23.5 : 26), FW2 = FIG_W * FK, FH2 = FIG_H * FK, dx = -FW2 / 2, dy = -FIG_FOOT * FK;
    this.kbT = this.kbT || []; if (f & 32768) this.kbT[i] = (this.kbT[i] || 0) + 1 / 60; else this.kbT[i] = 0;
    if ((f & 32768) && this.kbT[i] < 0.42) { // a big hit: he's lifted off his feet and spun to the turf
      const k = this.kbT[i] / 0.42, e = 1 - Math.pow(1 - k, 2), lift = Math.sin(k * Math.PI) * 9 * FK;
      g.save(); g.translate(0, -lift - 10 * FK * (1 - e)); g.rotate((face > 0 ? -1 : 1) * (Math.PI / 2 * e + Math.sin(k * Math.PI) * 0.6));
      g.drawImage(figSprite(T.c1, T.c2, 'side', 's', !!(f & 4096), face, sk, gr, bd), dx, dy + 10 * FK, FW2, FH2); g.restore(); return;
    }
    if (f & 2) { // knocked down: lying on his back
      g.save(); g.translate(face > 0 ? -9 * FK : 9 * FK, -3 * FK); g.rotate(face > 0 ? -Math.PI / 2 : Math.PI / 2);
      g.drawImage(figSprite(T.c1, T.c2, 'side', 's', !!(f & 4096), face, sk, gr, bd), dx, dy, FW2, FH2); g.restore(); return; // a tackled runner keeps the ball in his arms
    }
    if (a[8]) { // fixed poses (kicking, holding). A kicker is lined up so his toe meets the ball at contact
      const pose = POSE_CODES[a[8]]; this.kshift = this.kshift || [];
      if (snap.km && ['k1', 'k2', 'pd'].includes(pose)) {
        const toe = figToe('k2'), [bx] = this.toScreen(snap.b[0], snap.b[1]), [px] = this.toScreen(a[0], a[1]);
        this.kshift[i] = clamp(bx - (px + face * toe[0] * FK), -16, 16);
      } else if (pose !== 'k3') this.kshift[i] = 0;
      g.drawImage(figSprite(T.c1, T.c2, 'side', pose, false, face, sk, gr, bd), Math.round(dx + (this.kshift[i] || 0)), Math.round(dy), FW2, FH2); return;
    }
    if (this.kshift) this.kshift[i] = 0;
    // leaping for a pass (B), or celebrating a touchdown: arms up, off the ground
    this.jt = this.jt || []; this.jt[i] = (f & 128) ? (this.jt[i] || 0) + 1 / 60 : 0;
    if (f & (128 | 256)) {
      const lift = (f & 128) ? Math.sin(Math.min(1, this.jt[i] / 0.55) * Math.PI) * 15 * FK : Math.abs(Math.sin(performance.now() / 1000 * 7)) * 9 * FK;
      g.drawImage(figSprite(T.c1, T.c2, 'side', 'j', false, face, sk, gr, bd), Math.round(dx), Math.round(dy - lift), FW2, FH2); return;
    }
    // which way is he running? side view toward an end zone, front / back view toward a sideline
    this.vel = this.vel || []; this.view = this.view || [];
    const lp = this.lastPos && this.lastPos[i], v = this.vel[i] || (this.vel[i] = [0, 0]);
    if (lp) { const k = 0.25; v[0] += ((a[0] - lp[0]) * 60 - v[0]) * k; v[1] += ((a[1] - lp[1]) * 60 - v[1]) * k; }
    (this.lastPos || (this.lastPos = []))[i] = [a[0], a[1]];
    const sp = Math.hypot(v[0], v[1]); let view = this.view[i] || 'side';
    if (sp > 1.2) { const want = Math.abs(v[1]) > Math.abs(v[0]) * 1.35 ? (v[1] > 0 ? 'front' : 'back') : Math.abs(v[0]) > Math.abs(v[1]) * 1.1 ? 'side' : view; view = want; }
    else if (sp < 0.4 && !((this.moveT[i] || 0) > 0)) view = 'side';
    this.view[i] = view;
    const running = (this.moveT[i] || 0) > 0, frame = running ? Math.floor(anim / 3.4 * RUN_FRAMES) % RUN_FRAMES : 's';
    const spr = figSprite(T.c1, T.c2, view, frame, !!(f & 1), face, sk, gr, bd);
    if (f & 32) { g.save(); g.translate(0, -2); g.rotate(face * 1.0); g.drawImage(figSprite(T.c1, T.c2, 'side', 2, !!(f & 1), face, sk, gr, bd), dx, dy, FW2, FH2); g.restore(); }
    else {
      g.drawImage(spr, Math.round(dx), Math.round(dy), FW2, FH2);
      if (FIGX.real && view !== 'side' && num != null && !T.ref) { // the jersey number, drawn live so every player shows his own
        const N = figNumAt(view, frame, bd), C = this.numPal || (this.numPal = {}), pk = T.c1 + T.c2, P = C[pk] || (C[pk] = figPal(T.c1, T.c2, 3, 0));
        g.save(); g.translate(N.x * FK, N.y * FK); g.scale(FK * N.w, FK); frNumber(g, P, num, 0, 0, N.h); g.restore();
      }
    }
  },
  drawMarks(a, snap, me) { // the "you" arrow and receiver badges, drawn over the player whatever pose he's in
    const g = this.g, [, , , pc, f] = a, FK = SPR_H * SPK / (FIGX.real ? 23.5 : 26);
    let top = (FIGX.real ? -29 : -20) * FK;
    const mine = me === 0 ? f & 4 : me === 1 ? f & 8 : 0, other = me === 0 ? f & 8 : me === 1 ? f & 4 : (f & 12);
    if (mine || other) {
      const col = mine ? '#ffe14d' : '#ff5a8a', y = top - 10;
      g.fillStyle = '#141418'; g.fillRect(-5, y - 1, 11, 4); g.fillRect(-4, y + 3, 9, 2); g.fillRect(-2, y + 5, 5, 2); g.fillRect(-1, y + 7, 3, 1);
      g.fillStyle = col; g.fillRect(-4, y, 9, 2); g.fillRect(-3, y + 2, 7, 2); g.fillRect(-1, y + 4, 3, 2); g.fillRect(0, y + 6, 1, 1);
    }
    if ((f & 64) && (me === undefined || me < 0 || snap.pos === me)) {
      const idx = ['RB', 'WR1', 'WR2', 'TE', 'WR3'].indexOf(POSNAMES[pc]), on = f & 16;
      const oc = this.showOpen === false ? null : f & 512 ? '#22b14c' : f & 1024 ? '#f08a1c' : f & 2048 ? '#d8343a' : null; // open / tight / covered
      const [, py0] = this.toScreen(a[0], a[1]); top = Math.max(top, HUD + 18 - py0); // keep the badge below the scoreboard bar
      g.fillStyle = on ? '#ffe14d' : '#141418'; g.fillRect(-7, top - 17, 15, 14); // the selected receiver gets a yellow frame
      if (on && oc) { g.fillStyle = '#141418'; g.fillRect(-6, top - 16, 13, 12); }
      g.fillStyle = oc || (on ? '#ffe14d' : '#2a2d36'); g.fillRect(-5, top - 15, 11, 10);
      g.fillStyle = on && !oc ? '#141418' : '#fff'; g.font = '10px ' + FONT; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(idx + 1), 0.5, top - 9.5);
    }
  },
  drawHUD(s) {
    const g = this.g;
    const bev = (x, y, w, h, c) => { g.fillStyle = '#05060a'; g.fillRect(x - 1, y - 1, w + 2, h + 2); g.fillStyle = c; g.fillRect(x, y, w, h); g.fillStyle = 'rgba(255,255,255,.28)'; g.fillRect(x, y, w, 1); g.fillStyle = 'rgba(0,0,0,.3)'; g.fillRect(x, y + h - 2, w, 2); };
    const grd = g.createLinearGradient(0, 0, 0, HUD); grd.addColorStop(0, '#2a2f3d'); grd.addColorStop(1, '#0c0f16'); g.fillStyle = grd; g.fillRect(0, 0, VW, HUD);
    g.font = '8px ' + FONT; g.textBaseline = 'middle';
    for (const i of [0, 1]) {
      const T = s.tm[i], x = i === 0 ? 3 : 99;
      bev(x, 3, 92, HUD - 6, T.c1);
      g.textAlign = 'left'; g.fillStyle = '#05060a'; g.fillText(T.ab, x + 5, HUD / 2 + 2); g.fillStyle = T.c2; g.fillText(T.ab, x + 4, HUD / 2 + 1);
      g.fillStyle = '#05060a'; g.fillRect(x + 66, 4, 25, HUD - 8);
      g.textAlign = 'right'; g.fillStyle = '#ffe14d'; g.fillText(String(s.sc[i]), x + 89, HUD / 2 + 1);
      if (s.pos === i) drawFootball(g, x + 40, HUD / 2, 0.9);
      if (s.to) for (let k = 0; k < 3; k++) { g.fillStyle = '#05060a'; g.fillRect(x + 50 + k * 5, HUD / 2 - 2, 4, 4); g.fillStyle = k < s.to[i] ? '#ffe14d' : 'rgba(255,255,255,.18)'; g.fillRect(x + 51 + k * 5, HUD / 2 - 1, 2, 2); } // timeouts left
    }
    const q = s.q > 4 ? 'OT' : 'Q' + s.q, m = Math.floor(s.clk / 60), sec = String(s.clk % 60).padStart(2, '0');
    bev(VW / 2 - 40, 3, 80, HUD - 6, '#05060a');
    g.fillStyle = '#ff5a3a'; g.textAlign = 'center'; g.fillText(q + ' ' + m + ':' + sec, VW / 2, HUD / 2 + 1);
    const ord = ['', '1st', '2nd', '3rd', '4th'][s.dn] || '';
    const ytxt = s.x === 50 ? '50' : s.x < 50 ? 'OWN ' + Math.round(s.x) : 'OPP ' + Math.round(100 - s.x);
    const sp = s.km ? { ko: 'KICKOFF', punt: 'PUNT', fg: 'FIELD GOAL ' + s.km.d, pat: 'EXTRA POINT' }[s.km.ty] : s.pk === 'ret' ? 'RETURN' : s.conv ? 'TRY FOR 1 OR 2' : null;
    g.textAlign = 'right'; g.fillStyle = '#05060a'; const txt = sp || ord + ' & ' + (s.fdx >= 100 ? 'GOAL' : s.tg) + '  ' + ytxt;
    g.fillText(txt, VW - 55, HUD / 2 + 2); g.fillStyle = '#ffe14d'; g.fillText(txt, VW - 56, HUD / 2 + 1);
  },
});

// between-quarters card: END OF THE 1ST QUARTER, the score by quarter, and the top three players so far
Renderer.prototype.drawBreak = function (b, snap) {
  const g = this.g, T = snap.tm, ord = ['', '1ST', '2ND', '3RD', '4TH'][b.q];
  const k = Math.min(1, (b.t || 0) / 0.35), W = Math.min(VW - 24, 460), H = Math.min(VH - HUD - 12, 300), x = (VW - W) / 2, y = HUD + (VH - HUD - H) / 2 + (1 - k) * 30;
  g.save(); g.globalAlpha = 0.6 * k; g.fillStyle = '#05060a'; g.fillRect(0, HUD, VW, VH - HUD); g.globalAlpha = k;
  const panel = g.createLinearGradient(0, y, 0, y + H); panel.addColorStop(0, '#1c2340'); panel.addColorStop(1, '#0b0e1c');
  g.fillStyle = '#000'; g.fillRect(x - 3, y - 3, W + 6, H + 6); g.fillStyle = panel; g.fillRect(x, y, W, H);
  g.fillStyle = '#ffd23f'; g.fillRect(x, y, W, 3); g.fillRect(x, y + H - 3, W, 3);
  g.textBaseline = 'middle'; g.textAlign = 'center';
  g.font = '22px ' + FONT; g.fillStyle = '#000'; g.fillText('END OF THE ' + ord + ' QUARTER', VW / 2 + 1, y + 25);
  g.fillStyle = '#ffe14d'; g.fillText('END OF THE ' + ord + ' QUARTER', VW / 2, y + 24);
  if (b.q === 2) { g.font = '10px ' + FONT; g.fillStyle = '#9fb0d6'; g.fillText('HALFTIME', VW / 2, y + 44); }
  // scoreboard by quarter
  const sy = y + 56, cols = 4, cw = 34, nameW = 150, tw = nameW + cols * cw + 52, sx = (VW - tw) / 2;
  g.font = '9px ' + FONT; g.fillStyle = '#9fb0d6';
  for (let q = 0; q < cols; q++) g.fillText(String(q + 1), sx + nameW + q * cw + cw / 2, sy);
  g.fillText('T', sx + nameW + cols * cw + 26, sy);
  for (let t = 0; t < 2; t++) {
    const ry = sy + 12 + t * 26, lead = snap.sc[t] > snap.sc[1 - t];
    g.fillStyle = 'rgba(255,255,255,.06)'; g.fillRect(sx, ry, tw, 22);
    g.fillStyle = T[t].c1; g.fillRect(sx, ry, 6, 22); g.fillStyle = T[t].c2; g.fillRect(sx + 6, ry, 3, 22);
    g.textAlign = 'left'; g.font = '11px ' + FONT; g.fillStyle = '#fff';
    let nm = T[t].n; while (g.measureText(nm).width > nameW - 20 && nm.length > 4) nm = nm.slice(0, -1);
    g.fillText(nm === T[t].n ? nm : nm + '…', sx + 14, ry + 12);
    g.textAlign = 'center'; g.font = '11px ' + FONT;
    for (let q = 0; q < cols; q++) { g.fillStyle = q < b.qs.length ? '#dfe6f5' : '#4a5372'; g.fillText(q < b.qs.length ? String(b.qs[q][t]) : '-', sx + nameW + q * cw + cw / 2, ry + 12); }
    g.fillStyle = lead ? '#ffe14d' : '#fff'; g.font = '14px ' + FONT; g.fillText(String(snap.sc[t]), sx + nameW + cols * cw + 26, ry + 12);
  }
  // players having a good game
  let py = sy + 70; g.textAlign = 'center'; g.font = '10px ' + FONT; g.fillStyle = '#ffd23f';
  g.fillText(b.stars.length ? '★  PLAYERS OF THE GAME SO FAR  ★' : 'No standouts yet: still anyone\'s game', VW / 2, py); py += 14;
  const rw = Math.min(W - 30, 400), rx = (VW - rw) / 2, rh = Math.min(30, (y + H - 30 - py) / 3 - 4);
  b.stars.forEach((st, i) => {
    const ry = py + i * (rh + 4), C = T[st.tm];
    g.fillStyle = i ? 'rgba(255,255,255,.07)' : 'rgba(255,210,63,.16)'; g.fillRect(rx, ry, rw, rh);
    g.drawImage(figSprite(C.c1, C.c2, 'front', 's', false, 1), rx + 2, ry + rh / 2 - 17, FIG_W * 1.0, FIG_H * 1.0);
    g.textAlign = 'left'; g.font = '11px ' + FONT; g.fillStyle = '#fff';
    g.fillText('#' + st.num + ' ' + st.name, rx + 30, ry + rh * 0.34);
    const nw = g.measureText('#' + st.num + ' ' + st.name).width;
    g.font = '8px ' + FONT; g.fillStyle = '#9fb0d6'; g.fillText(C.ab + ' ' + (st.pos || ''), rx + 36 + nw, ry + rh * 0.34 + 1);
    g.fillStyle = '#ffe14d'; g.fillText(st.line, rx + 30, ry + rh * 0.74);
  });
  if ((b.t || 0) > 1.2) { g.textAlign = 'center'; g.font = '8px ' + FONT; g.fillStyle = Math.floor(performance.now() / 500) % 2 ? '#cfd6e6' : '#7d88a8'; g.fillText(document.body.classList.contains('touch') ? 'TAP OR PRESS A TO CONTINUE' : 'PRESS Z TO CONTINUE', VW / 2, y + H - 13); }
  g.restore();
};
