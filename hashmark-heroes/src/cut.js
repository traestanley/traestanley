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
  walk1:     { lean: 4,   fa: [-18, 8],   ba: [22, 38],    fl: [20, 8],    bl: [-16, -30] },
  walk2:     { lean: 4,   fa: [22, 38],   ba: [-18, 8],    fl: [-16, -30], bl: [20, 8] },
  // helping a hurt teammate off: one arm around his back, the other holding his wrist on the shoulder
  helpN:     { lean: 6,   fa: [40, 120],  ba: [-118, -100], fl: [18, 6],   bl: [-14, -28] },
  helpF:     { lean: 6,   fa: [118, 100], ba: [-40, -120], fl: [-14, -28], bl: [18, 6] },
  // the hurt player: head down, an arm over each shoulder, the bad leg held off the ground
  limp1:     { lean: 14,  fa: [94, 84],   ba: [-94, -84],  fl: [14, 4],    bl: [-20, -70] },
  limp2:     { lean: 10,  fa: [90, 82],   ba: [-90, -82],  fl: [-4, -6],   bl: [6, -62] },
  kneel:     { lean: 8,   fa: [40, 4],    ba: [12, 30],    fl: [92, 2],    bl: [-4, -92] },
  sit:       { lean: -4,  fa: [62, 88],   ba: [56, 82],    fl: [92, 4],    bl: [88, 2] },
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
// big, crisp player for cut scenes and menus: drawn as vector shapes straight onto the screen (no upscaled bitmap)
// origin is the hip; angles follow POSES (0 = down, 90 = the way he faces). num = jersey number to print
function drawPup(g, pose, c1, c2, x, y, sc, rot, flip, res, smooth, num, opt) {
  opt = opt || {};
  if (FIGX.real) return drawPupR(g, pose, c1, c2, x, y, sc, rot, flip, num, opt);
  const P = POSES[pose] || POSES.stand, R = Math.PI / 180, at = (p, a, l) => [p[0] + Math.sin(a * R) * l, p[1] + Math.cos(a * R) * l];
  g.save(); g.translate(x, y); if (rot) g.rotate(rot); g.scale(flip ? -sc : sc, sc); g.translate(0, -1.9); g.lineCap = 'round'; g.lineJoin = 'round';
  const OL = '#0c0d12', ow = 1.0, hip = [0, 0], ta = 180 - P.lean, sh = at(hip, ta, 7.6), neck = at(hip, ta, 8.7), hd = at(hip, ta, 11.1), low = at(hip, ta, 1.4);
  // opt.away = the white road uniform: white jersey and pants, trim and numbers in the team color, same helmet
  const HEL = c2, TR = opt.away ? (hexLum(c1) < 0.75 ? c1 : c2) : c2, HSTR = opt.away ? TR : c1;
  const PC = opt.away ? { pant: '#f1f2f4', pantD: '#bfc3cb', stripe: TR, sock: TR } : pantsOf(c1, c2, opt.pants), pant = PC.pant, pantD = PC.pantD, pstripe = PC.stripe, sock = opt.sock || PC.sock;
  if (opt.away) { c1 = '#f2f3f5'; c2 = TR; }
  const jerD = mixHex(c1, 0.62), jerL = mixHex(c1, 0.35, 255);
  const [skin, skinD] = SKIN_TONES[opt.skin != null ? opt.skin : 3] || SKIN_TONES[3], glove = opt.glove || '#1b1c22', tape = '#f1f1ec';
  const line = (a, b, w, c) => { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); };
  const dot = (p, r, c) => { g.fillStyle = c; g.beginPath(); g.arc(p[0], p[1], r, 0, 7); g.fill(); };
  const mid = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
  const taper = (a, b, wa, wb, c, grow) => { // a limb segment that narrows from a to b
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l, ga = wa / 2 + (grow || 0), gb = wb / 2 + (grow || 0);
    g.fillStyle = c; g.beginPath(); g.moveTo(a[0] + nx * ga, a[1] + ny * ga); g.lineTo(b[0] + nx * gb, b[1] + ny * gb); g.arc(b[0], b[1], gb, Math.atan2(ny, nx), Math.atan2(ny, nx) + Math.PI, false);
    g.lineTo(a[0] - nx * ga, a[1] - ny * ga); g.arc(a[0], a[1], ga, Math.atan2(-ny, -nx), Math.atan2(-ny, -nx) + Math.PI, false); g.fill();
  };
  const leg = (L, far) => {
    const knee = at(hip, L[0], 5.4), ank = at(knee, L[1], 5.5), toe = at(ank, L[1] + 90, 2.8), calf = at(knee, L[1], 1.8), pk = at(knee, L[1], 1.0);
    const P1 = far ? pantD : pant, S1 = far ? mixHex(sock, 0.62) : sock;
    taper(hip, knee, 5.0, 3.5, OL, ow / 2); taper(knee, ank, 3.4, 2.1, OL, ow / 2); line(ank, toe, 2.7 + ow, OL);
    taper(hip, knee, 5.0, 3.5, P1); // thigh, tapering to the knee
    taper(knee, pk, 3.5, 3.4, P1); // pants end just under the knee
    taper(pk, calf, 3.4, 3.4, S1); taper(calf, ank, 3.4, 2.1, S1); // sock over a calf muscle
    if (!far) { line(mid(hip, knee, 0.12), mid(hip, knee, 0.95), 0.75, pstripe); g.fillStyle = 'rgba(0,0,0,.14)'; g.beginPath(); g.arc(knee[0], knee[1], 1.4, 0, 7); g.fill(); } // pant stripe and knee pad
    line(at(ank, L[1], -0.6), at(ank, L[1], 0.3), 2.5, far ? '#bdbdb8' : tape); // ankle tape
    line(ank, toe, 2.7, '#1e1f26'); line(at(ank, L[1] + 90, 0.4), at(ank, L[1] + 90, 2.4), 0.6, far ? '#3a3c44' : '#6b6e78'); // cleat
  };
  const arm = (A, far) => {
    const elb = at(sh, A[0], 4.4), hand = at(elb, A[1], 4.2), wr = at(elb, A[1], 3.1);
    line(sh, elb, 3.6 + ow, OL); line(elb, hand, 2.7 + ow, OL); dot(hand, 1.45 + ow / 2, OL);
    line(sh, elb, 3.6, far ? jerD : c1); line(at(sh, A[0], 3.2), elb, 3.3, far ? shade(c2, 0.6) : c2); // sleeve band
    line(elb, wr, 2.7, far ? skinD : skin); line(at(elb, A[1], 0.2), at(elb, A[1], 0.9), 2.7, far ? jerD : mixHex(c1, 0.15)); // elbow sleeve
    line(wr, at(elb, A[1], 3.7), 2.7, far ? '#c4c4bf' : tape); // wrist tape
    dot(hand, 1.45, far ? shade(glove === '#1b1c22' ? '#2a2c35' : glove, 0.7) : glove);
    return hand;
  };
  arm(P.ba, true); leg(P.bl, true);
  // torso, belt and shoulder pads: wide up top, narrow at the waist
  const chest = at(low, ta, 4.2), tuck = at(low, ta, 1.0);
  taper(tuck, chest, 5.8, 8.0, OL, ow / 2); line(chest, sh, 8.4 + ow, OL);
  taper(tuck, chest, 5.8, 8.0, c1); line(chest, sh, 8.4, c1); line(at(low, ta + 90, 2.2), at(sh, ta + 90, 2.6), 1.5, jerL);
  line(at(low, ta - 90, 2.4), at(sh, ta - 90, 3.0), 1.3, jerD);
  taper(at(hip, ta, -0.6), at(low, ta, 0.6), 5.4, 6.0, OL, ow / 2); taper(at(hip, ta, -0.6), at(low, ta, 0.6), 5.4, 6.0, pant); // seat of the pants, slim
  g.lineCap = 'butt'; line(at(at(low, ta, 0.6), ta + 90, 3.0), at(at(low, ta, 0.6), ta - 90, 3.0), 0.9, '#16161b'); g.lineCap = 'round'; g.fillStyle = '#c9a43a'; { const bk = at(at(low, ta, 0.2), ta + 90, 1.6), bk2 = at(bk, ta, 0.8); g.fillRect(Math.min(bk[0], bk2[0]) - 0.4, Math.min(bk[1], bk2[1]) - 0.1, 0.8, 0.8); } // belt and buckle
  g.save(); g.translate(sh[0], sh[1]); g.rotate(-P.lean * R);
  g.fillStyle = OL; g.beginPath(); g.ellipse(0.4, 0.5, 6.0, 3.1, 0, 0, 7); g.fill(); g.fillStyle = c1; g.beginPath(); g.ellipse(0.4, 0.5, 5.3, 2.45, 0, 0, 7); g.fill();
  g.fillStyle = c2; g.fillRect(-4.6, -0.1, 9.8, 0.65); // shoulder stripe
  g.fillStyle = jerL; g.beginPath(); g.ellipse(-0.8, -0.8, 3.3, 1.0, 0, 0, 7); g.fill();
  if (num != null) { // jersey number on the side of the chest
    g.font = 'bold 5.2px ' + FONT; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 1.1; g.strokeStyle = OL;
    g.save(); g.translate(0.6, 4.4); if (flip) g.scale(-1, 1); g.strokeText(String(num), 0, 0); g.fillStyle = c2; g.fillText(String(num), 0, 0); g.restore();
  }
  g.restore();
  leg(P.fl, false);
  // neck roll, then the helmet (or bare head)
  line(sh, neck, 2.8, skinD);
  g.save(); g.translate(sh[0], sh[1]); g.rotate(-P.lean * R); g.fillStyle = OL; g.beginPath(); g.ellipse(0.2, -1.5, 2.5, 1.0, 0, 0, 7); g.fill(); g.fillStyle = shade(c1, 0.8); g.beginPath(); g.ellipse(0.2, -1.5, 1.9, 0.6, 0, 0, 7); g.fill(); g.restore();
  g.save(); g.translate(hd[0], hd[1]); g.rotate(-P.lean * R); g.scale(0.82, 0.82);
  if (opt.bare) { // helmet off: face, ear, short hair, eye black
    dot([0.4, 0.3], 3.4 + ow / 2, OL); dot([0.4, 0.3], 3.4, skin);
    g.fillStyle = skinD; g.beginPath(); g.ellipse(-0.2, 1.6, 2.6, 1.6, 0, 0, Math.PI); g.fill(); // jaw shadow
    g.fillStyle = opt.skin >= 4 ? '#0e0b09' : '#1d1510'; g.beginPath(); g.arc(0.2, 0.1, 3.45, Math.PI * 0.82, Math.PI * 1.9); g.fill();
    dot([-0.4, 0.9], 0.9, skinD); g.fillStyle = OL; g.fillRect(2.4, -0.1, 0.8, 0.7); g.fillRect(2.0, 2.1, 1.4, 0.45);
    g.fillStyle = '#111'; g.fillRect(2.0, 0.8, 1.6, 0.5); // eye black
  } else {
    dot([0, 0], 4.35 + ow / 2, OL); dot([0, 0], 4.35, HEL);
    g.fillStyle = shade(HEL, 0.72); g.beginPath(); g.arc(0, 0, 4.35, Math.PI * 0.35, Math.PI * 0.95); g.lineTo(0, 0); g.fill(); // shell shadow
    g.fillStyle = skin; g.beginPath(); g.ellipse(2.9, 1.0, 1.6, 2.0, 0, 0, 7); g.fill(); // face
    g.fillStyle = skinD; g.fillRect(2.0, 1.9, 2.0, 1.0);
    g.fillStyle = 'rgba(20,24,34,.88)'; g.fillRect(2.1, -0.75, 2.5, 1.35); // tinted visor
    g.fillStyle = 'rgba(160,220,255,.55)'; g.fillRect(3.4, -0.6, 0.9, 0.4);
    g.strokeStyle = HSTR; g.lineWidth = 1.4; g.beginPath(); g.arc(0, 0, 3.5, Math.PI * 1.05, Math.PI * 1.65); g.stroke(); // stripe
    g.fillStyle = mixHex(HEL, 0.55, 255); g.beginPath(); g.ellipse(-1.3, -2.0, 1.7, 0.85, -0.5, 0, 7); g.fill(); // shine
    dot([0.1, 0.7], 0.9, OL); dot([0.1, 0.7], 0.45, shade(HEL, 0.6)); // ear hole
    g.strokeStyle = OL; g.lineWidth = 1.6; g.beginPath(); // facemask cage
    g.moveTo(2.2, -1.1); g.lineTo(5.3, -1.0); g.moveTo(2.4, 0.9); g.lineTo(5.2, 1.1); g.moveTo(2.4, 2.6); g.lineTo(4.8, 2.9); g.moveTo(5.0, -1.5); g.lineTo(4.6, 3.3); g.stroke();
    g.strokeStyle = opt.mask || '#d2d6de'; g.lineWidth = 0.65; g.stroke();
    g.strokeStyle = OL; g.lineWidth = 0.7; g.beginPath(); g.moveTo(-0.6, 2.6); g.lineTo(2.4, 3.6); g.stroke(); // chin strap
  }
  g.restore();
  const football = b => {
    g.save(); g.translate(b[0], b[1]); g.rotate(-0.5);
    g.fillStyle = OL; g.beginPath(); g.ellipse(0, 0, 3.4, 2.2, 0, 0, 7); g.fill(); g.fillStyle = '#8a4b1f'; g.beginPath(); g.ellipse(0, 0, 2.7, 1.6, 0, 0, 7); g.fill();
    g.fillStyle = '#b8743e'; g.beginPath(); g.ellipse(-0.6, -0.6, 1.4, 0.5, 0, 0, 7); g.fill(); g.fillStyle = '#fff'; g.fillRect(-0.9, -0.3, 1.8, 0.45); g.restore();
  };
  // a tucked ball sits high and tight against the ribs, under the forearm: draw it first so the arm wraps over it
  if (P.ball === 'tuck') { const elb = at(sh, P.fa[0], 4.4); football(at(at(elb, P.fa[1], 1.9), P.fa[1] - 90, 1.5)); }
  const hand = arm(P.fa, false);
  if (P.ball === 'hand') football([hand[0] + 0.5, hand[1] - 0.2]);
  g.restore();
}
function shade(hex, k) {
  const n = parseInt(hex.slice(1), 16), f = v => clamp(Math.round(v * k), 0, 255);
  return 'rgb(' + f(n >> 16) + ',' + f((n >> 8) & 255) + ',' + f(n & 255) + ')';
}
const CUT_TEXT = { td: 'TOUCHDOWN!', pick: 'PICKED OFF!', pick6: 'PICK SIX!', sack: 'SACK!', safety: 'SAFETY!', fg: "IT'S GOOD!", block: 'BLOCKED!', big: 'BIG PLAY!' };
const CUT_LEN = 2.3, CH = 270; let CW = 480;
const cutLen = k => k === 'inj3' ? 3.9 : k === 'inj2' ? 3.4 : CUT_LEN; // the cut-scene box widens to fill wide phone screens
// returns true while the scene is still playing
Renderer.prototype.drawCut = function (cut, snap, t) {
  if (t > cutLen(cut.k)) return false;
  this.g.fillStyle = '#000'; this.g.fillRect(0, HUD, VW, VH - HUD);
  const ck = (VH - HUD) / (CH - HUD); CW = Math.max(400, Math.round(VW / ck));
  this.g.save(); this.g.translate((VW - CW * ck) / 2, HUD + (VH - HUD - (CH - HUD) * ck) / 2 - HUD * ck); this.g.scale(ck, ck);
  try { return this.drawCutBox(cut, snap, t); } finally { this.g.restore(); }
};
Renderer.prototype.drawCutBox = function (cut, snap, t) {
  const g = this.g, T = snap.tm[cut.tm], V = snap.tm[cut.vt], k = cut.k, LEN = cutLen(k), hurt = k === 'inj2' || k === 'inj3';
  const ease = v => 1 - Math.pow(1 - clamp(v, 0, 1), 3);
  const off = t < 0.18 ? (1 - ease(t / 0.18)) * CW : t > LEN - 0.16 ? -ease((t - (LEN - 0.16)) / 0.16) * CW : 0;
  const y0 = 30, y1 = CH - 6, h = y1 - y0;
  g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(0, HUD, CW, CH - HUD);
  const impact = k === 'sack' || k === 'safety' || k === 'block' || k === 'pick';
  const shake = impact && t > 0.4 && t < 0.62 ? [(Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6] : [0, 0];
  g.save(); g.translate(Math.round(off + shake[0]), Math.round(shake[1]));
  g.beginPath(); g.rect(6, y0, CW - 12, h); g.clip();
  // slow push-in toward the action
  const zoom = 1 + (hurt ? 0.03 : 0.07) * ease(t / LEN), cx = CW * 0.6, cy = y0 + h * 0.55;
  g.translate(cx, cy); g.scale(zoom, zoom); g.translate(-cx, -cy);
  // background: a bold burst in team colours (speed lines for a big run), kept simple so the players stand out
  const base = T.c1, dark = shade(T.c1, 0.42), fx = CW * 0.62, fy = y0 + h * 0.42;
  const bg = g.createRadialGradient(fx, fy, 10, fx, fy, CW * 0.7); bg.addColorStop(0, shade(T.c1, 0.8)); bg.addColorStop(1, dark);
  g.fillStyle = bg; g.fillRect(-40, y0 - 40, CW + 80, h + 80);
  if (hurt) { // a quiet moment: dark stands, stadium lights, no burst
    const sky = g.createLinearGradient(0, y0, 0, y1); sky.addColorStop(0, '#0b0f18'); sky.addColorStop(1, '#1c2433');
    g.fillStyle = sky; g.fillRect(-40, y0 - 40, CW + 80, h + 80);
    for (let i = 0; i < 4; i++) { const lx = 40 + i * (CW - 80) / 3; g.fillStyle = 'rgba(255,248,220,.9)'; g.fillRect(lx - 14, y0 + 10, 28, 6); g.fillStyle = 'rgba(255,248,220,.08)'; g.beginPath(); g.moveTo(lx - 14, y0 + 16); g.lineTo(lx - 70, y1); g.lineTo(lx + 70, y1); g.lineTo(lx + 14, y0 + 16); g.fill(); }
  } else if (k === 'big') {
    g.fillStyle = 'rgba(255,255,255,.18)';
    for (let i = 0; i < 22; i++) { const yy = y0 + ((i * 37) % h), len = 60 + (i * 53) % 110, xx = CW - ((t * 1100 + i * 131) % (CW + len)); g.fillRect(Math.round(xx), yy, len, 3); }
  } else {
    g.fillStyle = 'rgba(255,255,255,.07)'; const n = 24, rot = t * 0.25;
    for (let i = 0; i < n; i += 2) { const a0 = rot + i / n * Math.PI * 2, a1 = rot + (i + 1) / n * Math.PI * 2; g.beginPath(); g.moveTo(fx, fy); g.lineTo(fx + Math.cos(a0) * 700, fy + Math.sin(a0) * 700); g.lineTo(fx + Math.cos(a1) * 700, fy + Math.sin(a1) * 700); g.fill(); }
  }
  const S4 = 3.7, ground = y1 - 50, hy = ground - 9.2 * S4;
  // the field they stand on
  const turf = g.createLinearGradient(0, ground - 6, 0, y1); turf.addColorStop(0, '#3f9a3b'); turf.addColorStop(1, '#2a6d28');
  g.fillStyle = turf; g.fillRect(-40, ground - 4, CW + 80, y1 - ground + 44);
  g.fillStyle = 'rgba(255,255,255,.75)'; g.fillRect(-40, ground + 8, CW + 80, 3);
  if (k === 'td' || k === 'pick6') { g.fillStyle = shade(T.c1, 0.7); g.fillRect(-40, ground + 11, CW + 80, y1 - ground + 30); }
  // crowd and camera flashes for scores
  if (k === 'td' || k === 'pick6' || k === 'fg' || hurt) {
    for (let i = 0; i < 46; i++) { const xx = -10 + i * 12, bob = Math.sin(t * 9 + i) > 0.6 ? 3 : 0; g.fillStyle = 'rgba(10,12,18,.55)'; g.fillRect(xx, ground - 30 - bob, 9, 26); g.beginPath(); g.arc(xx + 4.5, ground - 33 - bob, 4.5, 0, 7); g.fill(); }
    if (!hurt) for (let i = 0; i < 6; i++) { const s = Math.floor(t * 14 + i * 7) % 40; if ((s * 7 + i) % 3 === 0) { g.fillStyle = '#fff'; const xx = 12 + s * 12, yy = ground - 44; g.fillRect(xx - 4, yy, 9, 1.5); g.fillRect(xx, yy - 4, 1.5, 9); } }
  }
  const ball = (bx, by, s, ang) => { g.save(); g.translate(bx, by); g.rotate(ang || 0); g.scale(s, s); g.fillStyle = '#111'; g.beginPath(); g.ellipse(0, 0, 8, 5.2, 0, 0, 7); g.fill(); g.fillStyle = '#8a4b1f'; g.beginPath(); g.ellipse(0, 0, 6.6, 4, 0, 0, 7); g.fill(); g.fillStyle = '#fff'; g.fillRect(-2.5, -0.8, 5, 1.4); g.restore(); };
  const aw = tm => kitC1(snap.tm, tm)[0] === '~'; // the road team wears white
  const num = cut.num, hs = { skin: cut.sk, away: aw(cut.tm) }, vs = { skin: cut.vsk, away: aw(cut.vt) }, mate = (n, tm) => ({ skin: (cut.num * 7 + n * 5) % 6, away: aw(tm == null ? cut.tm : tm) });
  // the players
  if (k === 'td' || k === 'pick6') {
    // goalpost behind the scorer
    const gx = CW * 0.78; g.fillStyle = '#111'; g.fillRect(gx - 4, ground - 150, 8, 150); g.fillRect(gx - 60, ground - 152, 120, 9); g.fillRect(gx - 60, ground - 250, 9, 104); g.fillRect(gx + 51, ground - 250, 9, 104);
    g.fillStyle = '#ffd23f'; g.fillRect(gx - 2, ground - 148, 4, 146); g.fillRect(gx - 58, ground - 150, 116, 5); g.fillRect(gx - 58, ground - 248, 5, 100); g.fillRect(gx + 53, ground - 248, 5, 100);
    const pose = t < 0.75 ? 'spikeUp' : t < 1.4 ? 'spikeDown' : 'armsUp';
    drawPup(g, pose, T.c1, T.c2, CW * 0.55, hy, S4, 0, false, 0, true, num, hs);
    if (t >= 0.75 && t < 1.6) { const bt = t - 0.75; ball(CW * 0.55 + 30 + bt * 70, ground + 4 - Math.abs(Math.sin(bt * 9)) * 34 * (1 - bt), 1.1, bt * 12); }
  } else if (k === 'pick') {
    // the pass comes in, the defender leaps in front of the receiver and takes it away
    const jump = Math.sin(clamp(t / 0.8, 0, 1) * Math.PI * 0.5) * 38;
    drawPup(g, 'reach', V.c1, V.c2, CW * 0.66, hy + 4, S4 * 0.95, 0.05, true, 0, true, null, vs);
    drawPup(g, t < 0.45 ? 'reach' : 'leap', T.c1, T.c2, CW * 0.5, hy - jump, S4, -0.12, false, 0, true, num, hs);
    if (t < 0.45) { const f = t / 0.45; ball(CW + 20 - f * (CW * 0.5 - 10), hy - 120 + f * 40 - jump, 1.1, 0.3); }
  } else if (k === 'sack' || k === 'safety') {
    const hit = clamp((t - 0.05) / 0.35, 0, 1), fall = ease((t - 0.35) / 0.5);
    drawPup(g, 'fall', V.c1, V.c2, CW * 0.66 - fall * 16, hy + fall * 26, S4, -fall * 1.2, false, 0, true, null, vs);
    drawPup(g, 'dive', T.c1, T.c2, CW * 0.18 + ease(hit) * CW * 0.38, hy + 4 + fall * 22, S4, 1.3 + fall * 0.25, false, 0, true, num, hs);
    if (t > 0.38) for (let i = 0; i < 8; i++) { const a2 = i / 8 * Math.PI * 2, r = 20 + (t - 0.38) * 70; g.fillStyle = 'rgba(230,214,170,' + clamp(0.9 - (t - 0.38) * 1.1, 0, 1) + ')'; g.beginPath(); g.arc(CW * 0.62 + Math.cos(a2) * r, ground + 2 + Math.sin(a2) * r * 0.3, 10 - (t - 0.38) * 4, 0, 7); g.fill(); }
  } else if (k === 'fg') {
    drawPup(g, t < 0.3 ? 'stand' : 'kick', T.c1, T.c2, CW * 0.3, hy, S4, 0, false, 0, true, num, hs);
    const px = CW * 0.8, py = ground - 120; g.fillStyle = '#111'; g.fillRect(px - 3, py + 40, 6, 80); g.fillRect(px - 40, py + 38, 80, 7); g.fillRect(px - 40, py - 40, 7, 82); g.fillRect(px + 33, py - 40, 7, 82);
    g.fillStyle = '#ffd23f'; g.fillRect(px - 1.5, py + 41, 3, 78); g.fillRect(px - 39, py + 39, 78, 4); g.fillRect(px - 39, py - 39, 4, 80); g.fillRect(px + 34, py - 39, 4, 80);
    if (t > 0.3) { const f = ease((t - 0.3) / 1.0), sx0 = CW * 0.3 + 30, bx = sx0 + (px - sx0) * f, by = ground - 8 - Math.sin(f * Math.PI * 0.8) * 150 - f * 20; ball(bx, by, 1.2 - f * 0.6, f * 14); }
  } else if (k === 'block') {
    drawPup(g, 'armsUp', T.c1, T.c2, CW * 0.55, hy, S4, 0, false, 0, true, num, hs);
    if (t > 0.38) { const f = t - 0.38, bx = CW * 0.55 + 30 + f * 150, by = y0 + 60 - f * 40 + f * f * 130; this.starBurst(bx, by, 18, 10, '#fff', t); ball(bx, by, 1, f * 10); }
  } else if (k === 'inj2') { // helped off: an arm over each teammate's shoulders, a slow walk toward the sideline
    const step = Math.floor(t / 0.34) % 2, bx = CW * 0.3 + t * 34, bob = step ? 1.5 : 0;
    drawPup(g, 'helpF', T.c1, T.c2, bx - 40, hy - 10, S4 * 0.94, 0, false, 0, true, null, mate(1));
    drawPup(g, step ? 'limp1' : 'limp2', T.c1, T.c2, bx, hy - 3 + bob, S4, 0, false, 0, true, num, { bare: true, skin: cut.sk, away: aw(cut.tm) });
    drawPup(g, 'helpN', T.c1, T.c2, bx + 40, hy + 6, S4 * 1.03, 0, false, 0, true, null, mate(2));
  } else if (k === 'inj3') { // carted off: both teams take a knee while the cart drives him away
    const kn = [[0.12, V], [0.3, T], [0.7, V], [0.86, T]];
    for (const [fx2, TT] of kn) drawPup(g, 'kneel', TT.c1, TT.c2, CW * fx2, ground - 12 - 4.7 * S4 * 0.72, S4 * 0.72, 0, fx2 > 0.5, 0, true, null, mate(Math.round(fx2 * 10), TT === T ? cut.tm : cut.vt));
    const cx0 = -230 + (t / LEN) * (CW + 300), cy0 = ground - 14, spin = t * 8;
    // flatbed with the player lying on it, cab up front
    g.fillStyle = '#111'; g.fillRect(cx0 - 4, cy0 - 30, 200, 26);
    g.fillStyle = '#f2f2f2'; g.fillRect(cx0, cy0 - 27, 192, 20); g.fillStyle = '#cfd3da'; g.fillRect(cx0, cy0 - 12, 192, 5);
    g.fillStyle = '#d8232a'; g.fillRect(cx0 + 150, cy0 - 25, 6, 16); g.fillRect(cx0 + 145, cy0 - 20, 16, 6); // red cross on the side
    drawPup(g, 'stand', T.c1, T.c2, cx0 + 70, cy0 - 36, S4 * 0.85, -Math.PI / 2, false, 0, true, num, { bare: true, skin: cut.sk, away: aw(cut.tm) });
    drawPup(g, 'sit', '#3a4150', '#dfe3ea', cx0 + 170, cy0 - 36, S4 * 0.85, 0, false, 0, true, null, { bare: true, skin: (cut.num + 2) % 6 }); // the driver
    g.fillStyle = '#111'; g.fillRect(cx0 + 140, cy0 - 92, 5, 66); g.fillRect(cx0 + 191, cy0 - 92, 5, 66); g.fillRect(cx0 + 132, cy0 - 98, 70, 9);
    g.fillStyle = '#f2f2f2'; g.fillRect(cx0 + 134, cy0 - 96, 66, 5);
    for (const wx of [cx0 + 30, cx0 + 165]) { g.fillStyle = '#111'; g.beginPath(); g.arc(wx, cy0, 14, 0, 7); g.fill(); g.fillStyle = '#555b66'; g.beginPath(); g.arc(wx, cy0, 7, 0, 7); g.fill(); g.strokeStyle = '#222'; g.lineWidth = 2; g.beginPath(); for (let i = 0; i < 3; i++) { const a = spin + i * 2.09; g.moveTo(wx, cy0); g.lineTo(wx + Math.cos(a) * 7, cy0 + Math.sin(a) * 7); } g.stroke(); }
  } else { // big play: breaking away, a defender diving and missing behind him
    const fr = Math.floor(t / 0.11) % 2;
    drawPup(g, 'dive', V.c1, V.c2, CW * 0.2 + ease(t / 0.8) * 40, hy + 30, S4 * 0.9, 1.35, false, 0, true, null, vs);
    drawPup(g, fr ? 'run1' : 'run2', T.c1, T.c2, CW * 0.55, hy + (fr ? 0 : -4), S4, 0, false, 0, true, num, hs);
  }
  // comic burst with the call
  const pop = hurt ? 0 : t < 0.2 ? 0 : t < 0.38 ? 1.35 - 0.35 * ((t - 0.2) / 0.18) : 1;
  if (hurt && t > 0.3) { g.fillStyle = '#c62828'; g.fillRect(14, y0 + 12, 112, 18); g.font = '8px ' + FONT; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillStyle = '#fff'; g.fillText('INJURY UPDATE', 22, y0 + 21.5); }
  if (pop > 0) {
    g.save(); g.translate(130, y0 + 58); g.rotate(-0.08); g.scale(pop, pop);
    this.starBurst(0, 0, 138, 60, '#ffe14d', t);
    const txt = CUT_TEXT[k] || '!', fs = txt.length > 9 ? 21 : 26;
    g.font = fs + 'px ' + FONT; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    g.strokeStyle = '#111'; g.lineWidth = 6; g.strokeText(txt, 0, 2); g.fillStyle = '#e8322b'; g.fillText(txt, 0, 2);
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
