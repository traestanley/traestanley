// ---------- figreal.js : realistic on-field players (smooth, shaded, real proportions) ----------
// Drawn in the same figure units as runner.js (feet at 0, up is negative y, facing right), so poses and
// the sprite cache are shared. Limbs are tapered, muscled shapes with soft shading instead of thick lines.
const FR = { TH: 4.9, SH: 4.7, FOOT: 0.85, UA: 3.45, FA: 3.15 };
const FR_LIGHT = [0.35, -0.94]; // light from above and slightly in front
function frRGB(c) {
  if (c[0] === '#') { const n = parseInt(c.slice(1, 7), 16); return [n >> 16, (n >> 8) & 255, n & 255]; }
  const m = c.match(/\d+(\.\d+)?/g); return m ? m.slice(0, 3).map(Number) : [128, 128, 128];
}
function frShade(c, k) { // k < 0 darkens, k > 0 lightens
  const [r, g, b] = frRGB(c), f = v => Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k);
  return 'rgb(' + f(r) + ',' + f(g) + ',' + f(b) + ')';
}
// a smooth closed curve through the points (Catmull-Rom)
function frSpline(g, P) {
  const n = P.length; g.beginPath(); g.moveTo(P[0][0], P[0][1]);
  for (let i = 0; i < n; i++) {
    const p0 = P[(i - 1 + n) % n], p1 = P[i], p2 = P[(i + 1) % n], p3 = P[(i + 2) % n];
    g.bezierCurveTo(p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6, p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6, p2[0], p2[1]);
  }
  g.closePath();
}
// shade a filled shape: lit side lighter, the far side darker, a thin darker edge
function frPaint(g, col, a, b, o) {
  const gr = g.createLinearGradient(a[0], a[1], b[0], b[1]);
  gr.addColorStop(0, frShade(col, o && o.hi != null ? o.hi : 0.22)); gr.addColorStop(0.4, col); gr.addColorStop(1, frShade(col, o && o.lo != null ? o.lo : -0.38));
  g.fillStyle = gr; g.fill();
  g.strokeStyle = o && o.ol || frShade(col, -0.62); g.lineWidth = o && o.ow || 0.3; g.stroke();
}
// a limb: a tapered capsule from a (radius ra) to b (radius rb); p / q bulge the two sides (muscles)
function frLimbPath(g, a, b, ra, rb, p, q, at) {
  const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1e-3, d = [dx / len, dy / len], n = [-d[1], d[0]], th = Math.atan2(d[1], d[0]);
  at = at == null ? 0.4 : at; const rm = ra + (rb - ra) * at, m = [a[0] + dx * at, a[1] + dy * at];
  g.beginPath(); g.moveTo(a[0] + n[0] * ra, a[1] + n[1] * ra);
  g.quadraticCurveTo(m[0] + n[0] * (rm + p * 2), m[1] + n[1] * (rm + p * 2), b[0] + n[0] * rb, b[1] + n[1] * rb);
  g.arc(b[0], b[1], rb, th + Math.PI / 2, th - Math.PI / 2, true);
  g.quadraticCurveTo(m[0] - n[0] * (rm + q * 2), m[1] - n[1] * (rm + q * 2), a[0] - n[0] * ra, a[1] - n[1] * ra);
  g.arc(a[0], a[1], ra, th - Math.PI / 2, th + Math.PI / 2, true);
  return { m, n, rm };
}
function frLimb(g, a, b, ra, rb, col, o) {
  o = o || {};
  const { m, n, rm } = frLimbPath(g, a, b, ra, rb, o.p || 0, o.q || 0, o.at);
  const s = n[0] * FR_LIGHT[0] + n[1] * FR_LIGHT[1] > 0 ? 1 : -1, R = rm + 0.3;
  frPaint(g, col, [m[0] + n[0] * R * s, m[1] + n[1] * R * s], [m[0] - n[0] * R * s, m[1] - n[1] * R * s], o);
}
function frCleat(g, C, ankle, shin, far) {
  const f = shin + 90, u = shin + 180, b = figAt(ankle, shin, 0.35), k = 1.05;
  const P = [figAt(b, f, -1.05 * k), figAt(figAt(b, f, -1.0 * k), u, 1.15), figAt(figAt(b, u, 1.45), f, 0.35), figAt(figAt(b, f, 1.6 * k), u, 0.95), figAt(figAt(b, f, 2.75 * k), u, 0.45), figAt(figAt(b, f, 2.85 * k), u, 0.05), figAt(b, f, 2.2 * k), figAt(b, f, -0.6)];
  const col = far ? frShade(C.cleat, -0.25) : C.cleat;
  frSpline(g, P); frPaint(g, col, figAt(b, u, 1.6), b, { ol: C.cleat === '#1b1c22' ? '#050507' : frShade(col, -0.55) });
  if (!far) { g.strokeStyle = C.cleatA; g.lineWidth = 0.35; g.beginPath(); const s0 = figAt(figAt(b, f, -0.5), u, 0.55), s1 = figAt(figAt(b, f, 1.9), u, 0.85); g.moveTo(s0[0], s0[1]); g.lineTo(s1[0], s1[1]); g.stroke(); } // accent stripe
  g.strokeStyle = far ? '#8d8e93' : C.sole; g.lineWidth = 0.38; g.beginPath(); const h0 = figAt(figAt(b, f, -1.0), u, 0.12), h1 = figAt(figAt(b, f, 2.5), u, 0.12); g.moveTo(h0[0], h0[1]); g.lineTo(h1[0], h1[1]); g.stroke(); // sole
}
function frBall(g, c, ang, sc) {
  g.save(); g.translate(c[0], c[1]); g.rotate(ang); g.scale(sc || 1, sc || 1);
  g.beginPath(); g.moveTo(-1.6, 0); g.bezierCurveTo(-1.1, -1.05, 1.1, -1.05, 1.6, 0); g.bezierCurveTo(1.1, 1.05, -1.1, 1.05, -1.6, 0); g.closePath();
  const gr = g.createLinearGradient(0, -1, 0, 1); gr.addColorStop(0, '#a5622f'); gr.addColorStop(0.5, '#7e431c'); gr.addColorStop(1, '#4e2810');
  g.fillStyle = gr; g.fill(); g.strokeStyle = '#2a1508'; g.lineWidth = 0.22; g.stroke();
  g.strokeStyle = '#f4efe6'; g.lineWidth = 0.18; g.beginPath(); g.moveTo(-0.5, -0.55); g.lineTo(0.5, -0.55); for (const x of [-0.3, 0, 0.3]) { g.moveTo(x, -0.72); g.lineTo(x, -0.4); } g.stroke(); // laces
  g.restore();
}
// a sprinter's stride, keyframed: [thigh, shin] angles (0 = straight down, + = forward) through one cycle.
// The foot lands under him, the leg pushes off straight behind, the heel kicks up to the seat, the knee drives high, then the leg reaches out.
const FR_STRIDE = [[0.00, 28, 14], [0.14, 4, -30], [0.32, -34, -52], [0.46, -24, -128], [0.60, 22, -112], [0.74, 66, -26], [0.88, 48, 12], [1.00, 28, 14]];
function frStride(p) {
  const t = ((p / (Math.PI * 2)) % 1 + 1) % 1, K = FR_STRIDE;
  let i = 0; while (i < K.length - 2 && t > K[i + 1][0]) i++;
  const a = K[i], b = K[i + 1], u = (t - a[0]) / (b[0] - a[0]), e = (1 - Math.cos(u * Math.PI)) / 2; // ease between keys
  return [a[1] + (b[1] - a[1]) * e, a[2] + (b[2] - a[2]) * e];
}
// arms pump hard from the shoulder, elbows near 90 degrees: hand up by the face in front, back past the hip behind
function frPump(p) { const s = Math.sin(p); return [14 + 52 * s, 14 + 52 * s + 92 - 22 * Math.max(0, -s)]; }
// side view, facing right. Same angle conventions and poses as figSide in runner.js.
function figSideR(g, C, frame, carry, P0) {
  const pose = P0 || FIG_POSES[frame], run = !pose && frame !== 's', ph = run ? frame / RUN_FRAMES * Math.PI * 2 : 0;
  const k = 1 + FIG_BODY.t * 0.12, kt = FIG_BODY.tw; // limb thickness and torso depth by body type
  const legAng = p => {
    if (!run) return [p ? 8 : -8, p ? 0 : -12];
    return frStride(p);
  };
  const lean = pose ? pose.lean : run ? 17 : 3, TH = FR.TH, SH = FR.SH;
  const legs = pose ? [pose.near, pose.far] : [ph, ph + Math.PI].map(legAng);
  const footY = a => Math.cos(a[0] * D2R) * TH + Math.cos(a[1] * D2R) * SH;
  const grounded = -Math.max(footY(legs[0]), footY(legs[1])) - FR.FOOT, cruise = -(TH + SH) * 0.95 - FR.FOOT;
  const hip = pose && pose.hip0 ? [0, 0] : pose && pose.hip ? [0, pose.hip * 1.39] : [0, run ? Math.min(grounded + 0.25, grounded * 0.4 + cruise * 0.6) : grounded]; // a steady body: only a little bounce, feet leave the turf between strides
  const up = 180 - lean, fw = 90 - lean, L = (u, v) => figAt(figAt(hip, up, u), fw, v);
  const dk = (c, far) => far ? frShade(c, -0.42) : c; // the far leg and arm sit in shadow so you can tell the legs apart
  const leg = (a, far) => {
    const knee = figAt(hip, a[0], TH), ankle = figAt(knee, a[1], SH), cuff = figAt(knee, a[1], SH * 0.3);
    frCleat(g, C, ankle, a[1], far);
    frLimb(g, knee, ankle, 1.12 * k, 0.64 * k, dk(C.sock, far), { p: 0.4 * k, q: 0.1, at: 0.32 }); // calf and shin in the sock
    frLimb(g, figAt(knee, a[1], SH * 0.62), figAt(knee, a[1], SH * 0.72), 0.72 * k, 0.68 * k, far ? '#c4c5c9' : '#f2f2ef', { ow: 0.2 }); // tape band
    frLimb(g, knee, cuff, 1.22 * k, 1.14 * k, dk(C.pant, far), { p: 0.08 }); // pants over the knee
    frLimb(g, hip, knee, 1.62 * k, 1.24 * k, dk(C.pant, far), { p: 0.16 * k, q: 0.28 * k, at: 0.4 }); // thigh: hamstring behind, quad in front
    if (C.stripe && !far) { g.save(); frLimbPath(g, hip, knee, 1.62 * k, 1.24 * k, 0.16 * k, 0.28 * k, 0.4); g.clip(); g.strokeStyle = C.stripe; g.lineWidth = 0.32; g.beginPath(); const s0 = figAt(figAt(hip, a[0], -0.6), a[0] - 90, -0.2), s1 = figAt(figAt(knee, a[0], 0.3), a[0] - 90, -0.2); g.moveTo(s0[0], s0[1]); g.lineTo(s1[0], s1[1]); g.stroke(); g.restore(); }
  };
  let handAt = null;
  const arm = (ua, fa, far, ball) => {
    const sh = L(5.6, 0.2), elb = figAt(sh, ua, FR.UA), wr = figAt(elb, fa, FR.FA), hand = figAt(elb, fa, FR.FA + 0.55); if (!far) handAt = hand;
    if (ball) frBall(g, figAt(figAt(elb, fa, 1.55), fa - 90, 0.95 * k), (90 - fa) * D2R - 0.25, 1.05);
    const skin = dk(C.sk, far);
    frLimb(g, elb, wr, 0.98 * k, 0.55 * k, C.fore ? dk(C.fore, far) : skin, { p: 0.2 * k, q: 0.22 * k, at: 0.28 }); // forearm
    frLimb(g, wr, figAt(wr, fa, 0.32), 0.58 * k, 0.56 * k, far ? '#bdbec2' : '#f4f4f2', { ow: 0.2 }); // wrist tape
    // gloved hand with the thumb tucked over it
    g.save(); g.translate(hand[0], hand[1]); g.rotate(-fa * D2R); g.beginPath(); g.ellipse(0, 0, 0.68 * k, 0.85, 0, 0, 7);
    frPaint(g, dk(C.glove, far), [0.6, -0.6], [-0.6, 0.6], { ol: frShade(C.glove, -0.7) }); g.restore();
    frLimb(g, sh, elb, 1.28 * k, 0.9 * k, skin, { p: 0.2 * k, q: 0.36 * k, at: 0.55 }); // upper arm: triceps behind, biceps in front
    const hem = figAt(sh, ua, FR.UA * 0.42);
    frLimb(g, sh, hem, 1.36 * k, 1.26 * k, dk(C.jer, far), { at: 0.5, ol: dk(C.jer, far), ow: 0.01, hi: 0.15 }); // tight sleeve over the top of the arm, flowing out of the pad
    { const h0 = figAt(hem, ua + 90, 1.22 * k), h1 = figAt(hem, ua - 90, 1.22 * k); g.strokeStyle = frShade(C.jer, far ? -0.55 : -0.4); g.lineWidth = 0.22; g.beginPath(); g.moveTo(h0[0], h0[1]); g.lineTo(h1[0], h1[1]); g.stroke(); } // hem
    g.save(); frLimbPath(g, sh, hem, 1.4 * k, 1.3 * k, 0, 0, 0.5); g.clip(); // sleeve stripe, across the arm
    const st = figAt(sh, ua, FR.UA * 0.3), n0 = figAt(st, ua + 90, 2), n1 = figAt(st, ua - 90, 2); g.strokeStyle = far ? frShade(C.num || C.hel || C.jerL, -0.3) : (C.num || C.hel || C.jerL); g.lineWidth = 0.4;
    g.beginPath(); g.moveTo(n0[0], n0[1]); g.lineTo(n1[0], n1[1]); g.stroke(); g.restore();
  };
  const swing = run ? 44 * Math.sin(ph) : 0;
  const farArm = pose ? pose.fa : run ? frPump(ph) : [6, 26], nearArm = pose ? pose.na : carry ? [22, 128] : run ? frPump(ph + Math.PI) : [-4, 20];
  arm(farArm[0], farArm[1], true);
  leg(legs[1], true);
  // torso: big shoulder pads up top, a narrower waist tucked into the pants
  const T = [[0.9, -1.8], [2.6, -1.95], [4.4, -2.45], [5.9, -2.7], [6.9, -1.85], [7.2, 0.3], [6.75, 2.3], [5.1, 2.55], [3.0, 2.05], [1.0, 1.8]].map(([u, v]) => L(u, v * (u > 3 ? kt : 0.5 + kt * 0.5)));
  frSpline(g, T); frPaint(g, C.jer, L(7, 1.5), L(1, -2.5), { lo: -0.45 });
  g.save(); frSpline(g, T); g.clip();
  g.strokeStyle = frShade(C.jer, -0.3); g.lineWidth = 0.3; g.beginPath(); const s1 = L(4.8, -2.5 * kt), s2 = L(5.4, 0.2), s3 = L(4.9, 2.5 * kt); g.moveTo(s1[0], s1[1]); g.quadraticCurveTo(s2[0], s2[1], s3[0], s3[1]); g.stroke(); // edge of the pad
  g.strokeStyle = C.num || C.hel || C.jerL; g.lineWidth = 0.38; g.beginPath(); const sd = L(1.1, 0.15), sd2 = L(4.3, 0.35); g.moveTo(sd[0], sd[1]); g.lineTo(sd2[0], sd2[1]); g.stroke(); // side panel
  if (C.numTxt != null) { // close-ups: the number on the side of the jersey
    const nc = L(3.7, -1.25 * kt); g.save(); g.translate(nc[0], nc[1]); g.rotate(-lean * D2R); if (C.flipTxt) g.scale(-1, 1);
    g.font = 'bold 2.6px ' + (typeof FONT !== 'undefined' ? FONT : 'sans-serif'); g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 0.35; g.strokeStyle = frShade(C.jer, -0.6); g.strokeText(String(C.numTxt), 0, 0); g.fillStyle = C.num || C.hel; g.fillText(String(C.numTxt), 0, 0); g.restore();
  }
  g.restore();
  // shoulder number on the pad cap
  g.save(); g.translate(...L(5.95, 0.2)); g.rotate(-lean * D2R); g.fillStyle = C.num || C.hel; g.fillRect(-0.32, -0.5, 0.26, 1.0); g.fillRect(0.06, -0.5, 0.26, 1.0); g.restore();
  leg(legs[0], false);
  // hips and seat of the pants: the jersey tucks in at the waist, the butt rounds out behind, both thighs come out of it
  const PV = [[1.65, -1.95], [0.5, -2.3], [-0.6, -2.45], [-1.6, -1.75], [-1.9, -0.2], [-1.3, 1.45], [0.3, 1.9], [1.65, 1.85]].map(([u, v]) => L(u, v * k));
  frSpline(g, PV); const pg = g.createLinearGradient(...L(1.5, 1.5), ...L(-1.5, -2.2)); pg.addColorStop(0, frShade(C.pant, 0.18)); pg.addColorStop(0.45, C.pant); pg.addColorStop(1, frShade(C.pant, -0.32)); g.fillStyle = pg; g.fill();
  g.strokeStyle = frShade(C.pant, -0.62); g.lineWidth = 0.3; g.beginPath(); { const a0 = L(1.65, -1.95), c1 = L(0.3, -2.75), a1 = L(-1.0, -2.35), c2 = L(-1.85, -2.0), a2 = L(-1.85, -0.9); g.moveTo(...a0); g.quadraticCurveTo(...c1, ...a1); g.quadraticCurveTo(...c2, ...a2); } g.stroke(); // the curve of the butt
  g.strokeStyle = frShade(C.pant, -0.3); g.lineWidth = 0.18; g.beginPath(); { const c0 = L(-0.2, 1.85), c1 = L(-1.2, 1.0); g.moveTo(...c0); g.quadraticCurveTo(...L(-0.9, 1.7), ...c1); } g.stroke(); // hip crease
  // belt across the top of the pants, with a loop
  g.lineCap = 'butt'; g.strokeStyle = '#141418'; g.lineWidth = 0.6; g.beginPath(); { const b0 = L(1.45, -1.98 * k), b1 = L(1.45, 1.88 * k); g.moveTo(...b0); g.lineTo(...b1); } g.stroke();
  g.strokeStyle = '#3a3a42'; g.lineWidth = 0.14; g.beginPath(); { const b0 = L(1.6, -1.9 * k), b1 = L(1.6, 1.82 * k); g.moveTo(...b0); g.lineTo(...b1); } g.stroke();
  g.strokeStyle = frShade(C.pant, -0.4); g.lineWidth = 0.3; g.beginPath(); { const l0 = L(1.85, -0.6), l1 = L(1.05, -0.6); g.moveTo(...l0); g.lineTo(...l1); } g.stroke(); g.lineCap = 'round';
  if (FIGX.swag && C.gear === 1 && !C.ref && !C.bare) frLimb(g, L(1.45, 1.55), L(-0.35, 1.75), 0.36, 0.44, '#f6f6f2', { ow: 0.18 }); // towel
  // neck
  frLimb(g, L(6.6, 0.6), L(7.8, 0.85), 1.0, 0.95, C.skD);
  if (C.bare || C.ref) { // trainer / referee: head, hair or a cap
    const hc = L(8.55, 0.55); g.beginPath(); g.ellipse(hc[0], hc[1], 1.55, 1.75, -lean * D2R, 0, 7); frPaint(g, C.sk, L(9.5, 1.6), L(7.5, -0.8));
    const eye = L(8.7, 1.55); g.fillStyle = '#1a1210'; g.fillRect(eye[0] - 0.18, eye[1] - 0.15, 0.36, 0.3);
    g.save(); g.translate(hc[0], hc[1]); g.rotate(-lean * D2R); g.beginPath(); g.ellipse(-0.15, -0.55, 1.62, 1.3, 0, Math.PI * 0.92, Math.PI * 2.02); g.closePath();
    g.fillStyle = C.ref ? '#1a1a1e' : C.hel; g.fill(); if (C.ref) { g.fillRect(0.6, -0.75, 1.5, 0.32); } g.restore();
    arm(nearArm[0], nearArm[1], false, carry); if (C.ballHand && handAt) frBall(g, [handAt[0] + 0.3, handAt[1] - 0.2], -0.5, 1.1); return;
  }
  // helmet in profile: a glossy shell with the ear flap behind the face, the face inside, a two-bar mask in front
  const hc = L(8.95, 0.4), R = 2.25; const H = (u, v) => L(u + 0.2, v + 0.05);
  const shell = () => { g.beginPath(); g.arc(hc[0], hc[1], R, 0, 7); };
  shell(); const rg = g.createRadialGradient(...H(9.6, 0.9), 0.2, hc[0], hc[1], R * 1.05);
  rg.addColorStop(0, frShade(C.hel, 0.45)); rg.addColorStop(0.35, C.hel); rg.addColorStop(1, frShade(C.hel, -0.45)); g.fillStyle = rg; g.fill(); g.strokeStyle = frShade(C.hel, -0.7); g.lineWidth = 0.3; g.stroke();
  const flap = [H(7.85, -1.7), H(6.75, -1.25), H(6.55, 0.35), H(6.9, 1.2), H(7.9, 1.0)]; frSpline(g, flap); frPaint(g, C.hel, H(7.6, 1), H(6.6, -1.5)); // ear flap and jaw guard
  // the face in the opening
  const face = [H(8.6, 0.95), H(8.7, 2.05), H(8.2, 2.35), H(7.5, 2.3), H(7.0, 1.9), H(7.0, 1.05)];
  frSpline(g, face); frPaint(g, C.sk, H(8.6, 2.3), H(7, 1.0), { ol: frShade(C.sk, -0.65), hi: 0.12 });
  const eye = H(8.15, 2.0); g.fillStyle = '#1a1210'; g.beginPath(); g.ellipse(eye[0], eye[1], 0.2, 0.15, 0, 0, 7); g.fill();
  if (FIGX.swag && C.gear === 2) { g.save(); g.translate(...H(8.15, 2.0)); g.rotate(-lean * D2R); g.fillStyle = 'rgba(14,18,28,.9)'; g.beginPath(); g.ellipse(0.1, 0, 0.62, 0.42, 0, 0, 7); g.fill(); g.fillStyle = 'rgba(150,215,255,.7)'; g.fillRect(0.15, -0.3, 0.35, 0.14); g.restore(); } // tinted visor
  else if (FIGX.swag && C.gear === 0) { const eb = H(7.8, 2.0); g.fillStyle = '#0c0c0f'; g.fillRect(eb[0] - 0.3, eb[1] - 0.1, 0.55, 0.22); } // eye black
  // brow of the shell over the face and a stripe over the top
  g.save(); shell(); g.clip(); g.strokeStyle = C.jer; g.lineWidth = 0.55; g.beginPath(); g.arc(hc[0], hc[1], R - 0.05, Math.PI * (1.05 + lean / 180), Math.PI * (1.62 + lean / 180)); g.stroke(); g.restore();
  g.fillStyle = 'rgba(255,255,255,.55)'; g.beginPath(); const sp = H(9.95, 0.6); g.ellipse(sp[0], sp[1], 0.55, 0.22, -0.5 - lean * D2R, 0, 7); g.fill(); // gloss
  const ear = H(7.85, -0.25); g.fillStyle = frShade(C.hel, -0.6); g.beginPath(); g.arc(ear[0], ear[1], 0.3, 0, 7); g.fill();
  // facemask: two bars and one upright; the top bar runs back to the ear hole
  const bars = [[H(7.8, -0.2), H(7.8, 2.62)], [H(6.95, 0.85), H(6.95, 2.5)], [H(7.8, 2.62), H(6.95, 2.5)]];
  const mPath = () => { g.beginPath(); for (const [p0, p1] of bars) { g.moveTo(p0[0], p0[1]); g.lineTo(p1[0], p1[1]); } };
  g.lineCap = 'round'; mPath(); g.strokeStyle = '#2a2c33'; g.lineWidth = 0.5; g.stroke(); mPath(); g.strokeStyle = '#d4d8df'; g.lineWidth = 0.24; g.stroke();
  arm(nearArm[0], nearArm[1], false, carry);
  if (C.ballHand && handAt) frBall(g, [handAt[0] + 0.3, handAt[1] - 0.2], -0.5, 1.1);
}
// cut-scene close-ups: the same realistic player, posed from cut.js POSES (hip at the origin)
function drawPupR(g, pose, c1, c2, x, y, sc, rot, flip, num, opt) {
  opt = opt || {}; const P = POSES[pose] || POSES.stand;
  const C = figPal(opt.away ? '~' + c1 : c1, c2, opt.skin != null ? opt.skin : 3, opt.gear || 0);
  if (opt.glove) C.glove = opt.glove; if (opt.sock) C.sock = opt.sock;
  if (opt.bare) { C.bare = true; C.hel = opt.skin >= 4 ? '#0e0b09' : '#1d1510'; }
  C.numTxt = num; C.flipTxt = flip; C.ballHand = P.ball === 'hand';
  const old = FIG_BODY; FIG_BODY = FIG_BODIES[0];
  g.save(); g.translate(x, y); if (rot) g.rotate(rot); g.scale((flip ? -sc : sc) * 1.12, sc * 1.12); g.translate(0, -1.7); g.lineCap = 'round'; g.lineJoin = 'round';
  figSideR(g, C, null, P.ball === 'tuck', { lean: P.lean, near: P.fl, far: P.bl, na: P.fa, fa: P.ba, hip0: true });
  g.restore(); FIG_BODY = old;
}
// front / back view: knees drive toward (or away from) the camera, arms pump, the hips sway
function figFrontR(g, C, frame, carry, back) {
  const run = frame !== 's', ph = run ? frame / RUN_FRAMES * Math.PI * 2 : 0, k = 1 + FIG_BODY.t * 0.12;
  const lift = p => run ? Math.pow(Math.max(0, Math.sin(p)), 0.8) : 0;
  const LF = [lift(ph), lift(ph + Math.PI)], bob = run ? -0.5 * Math.abs(Math.cos(ph)) : 0, sway = run ? 0.35 * Math.cos(ph) : 0;
  const hipY = -(FR.TH + FR.SH + FR.FOOT) + 0.3 + bob, shY = hipY - 5.9, hc = [0, hipY - 9.1];
  const leg = (x, l) => {
    const footY = -0.55 - l * 2.5, far = false;
    if (l > 0.25 && !back) { // knee driving at the camera: a short, wide thigh, the shin tucked under it
      const kneeY = hipY + FR.TH * (1 - 0.5 * l);
      g.beginPath(); g.ellipse(x, footY + 0.45, 1.25 * k, 0.75, 0, 0, 7); frPaint(g, C.cleat, [x - 1, footY], [x + 1, footY + 1]);
      frLimb(g, [x, kneeY], [x, footY], 1.15 * k, 0.65 * k, C.sock, { p: 0.15, q: 0.15 });
      frLimb(g, [x, hipY - 0.3], [x, kneeY], 1.6 * k, 1.42 * k * (1 + l * 0.12), C.pant, { p: 0.1, q: 0.1 });
      return;
    }
    if (l > 0.25 && back) { // heel kicking up behind him: the sole of the cleat shows
      const kneeY = hipY + FR.TH * 0.95, ankY = kneeY + FR.SH * (1 - 1.25 * l);
      frLimb(g, [x, kneeY], [x, ankY], 1.15 * k, 0.65 * k, C.sock, { p: 0.15, q: 0.15 });
      frLimb(g, [x, hipY - 0.3], [x, kneeY], 1.6 * k, 1.22 * k, C.pant, { p: 0.12, q: 0.12 });
      g.beginPath(); g.ellipse(x, ankY + 0.6, 1.05, 1.3, 0, 0, 7); frPaint(g, '#3d3f47', [x - 1, ankY], [x + 1, ankY + 2]);
      return;
    }
    const kneeY = hipY + (footY - hipY) * 0.5;
    g.beginPath(); g.ellipse(x, footY + 0.3, 1.3 * k, 0.75, 0, 0, 7); frPaint(g, C.cleat, [x - 1, footY], [x + 1, footY + 1]);
    if (!back) { g.fillStyle = C.cleatA; g.fillRect(x - 0.6, footY - 0.05, 1.2, 0.28); }
    frLimb(g, [x, kneeY], [x, footY - 0.2], 1.12 * k, 0.64 * k, C.sock, { p: 0.2 * k, q: 0.2 * k, at: 0.32 });
    frLimb(g, [x, kneeY + (footY - kneeY) * 0.6], [x, kneeY + (footY - kneeY) * 0.68], 0.82 * k, 0.78 * k, '#f2f2ef', { ow: 0.2 });
    frLimb(g, [x, kneeY], [x, kneeY + 1.3], 1.24 * k, 1.14 * k, C.pant);
    frLimb(g, [x, hipY - 0.3], [x, kneeY], 1.6 * k, 1.24 * k, C.pant, { p: 0.14 * k, q: 0.14 * k, at: 0.4 });
    if (C.stripe) { g.strokeStyle = C.stripe; g.lineWidth = 0.32; g.beginPath(); const sx = x + Math.sign(x) * 1.35 * k; g.moveTo(sx, hipY + 0.3); g.lineTo(x + Math.sign(x) * 1.05 * k, kneeY + 0.6); g.stroke(); }
  };
  let handAt = null;
  const arm = (sx, p, ball) => {
    const pump = run ? Math.sin(p) * (back ? 0.45 : 1) : -0.3, elb = [sx * 1.1, shY + 3.3 - pump * 0.7];
    const hand = ball ? [sx * 0.25, shY + 4.0] : [sx * (back ? 1.08 : 0.95 - Math.max(0, pump) * 0.35), shY + (back ? 6.4 : 5.2) - pump * 3.2];
    const sh = [sx, shY + 0.7], wr = [elb[0] + (hand[0] - elb[0]) * 0.82, elb[1] + (hand[1] - elb[1]) * 0.82];
    frLimb(g, elb, wr, 0.95 * k, 0.55 * k, C.fore || C.sk, { p: 0.15 * k, q: 0.15 * k, at: 0.3 });
    g.beginPath(); g.arc(hand[0], hand[1], 0.75 * k, 0, 7); frPaint(g, C.glove, [hand[0] - 0.6, hand[1] - 0.6], [hand[0] + 0.6, hand[1] + 0.6], { ol: frShade(C.glove, -0.7) });
    frLimb(g, sh, elb, 1.25 * k, 0.9 * k, C.sk, { p: 0.2 * k, q: 0.2 * k, at: 0.5 });
    const hem = [sh[0] + (elb[0] - sh[0]) * 0.45, sh[1] + (elb[1] - sh[1]) * 0.45];
    frLimb(g, sh, hem, 1.36 * k, 1.28 * k, C.jer, { ol: C.jer, ow: 0.01, hi: 0.15 }); g.strokeStyle = frShade(C.jer, -0.4); g.lineWidth = 0.22; g.beginPath(); g.moveTo(hem[0] - 1.25 * k, hem[1] + 0.25); g.lineTo(hem[0] + 1.25 * k, hem[1] + 0.25); g.stroke();
    g.strokeStyle = C.num || C.hel || C.jerL; g.lineWidth = 0.4; g.beginPath(); g.moveTo(hem[0] - 1.25 * k, hem[1] - 0.35); g.lineTo(hem[0] + 1.25 * k, hem[1] - 0.35); g.stroke();
    handAt = hand;
  };
  g.translate(sway, 0);
  const lo = LF[0] >= LF[1] ? [1, 0] : [0, 1];
  for (const i of lo) leg(i ? 1.35 : -1.35, LF[i]);
  // torso: broad pads up top, a narrower waist
  const T = [[-2.3, hipY - 0.4], [-2.55, hipY - 2.6], [-3.25, shY + 1.6], [-4.0, shY + 0.1], [-3.0, shY - 1.0], [0, shY - 1.25], [3.0, shY - 1.0], [4.0, shY + 0.1], [3.25, shY + 1.6], [2.55, hipY - 2.6], [2.3, hipY - 0.4], [0, hipY - 0.3]];
  frSpline(g, T); frPaint(g, C.jer, [-3.5, shY], [3.5, hipY], { lo: -0.42 });
  g.save(); frSpline(g, T); g.clip();
  g.strokeStyle = frShade(C.jer, -0.28); g.lineWidth = 0.28; g.beginPath(); g.moveTo(-3.9, shY + 1.1); g.quadraticCurveTo(0, shY + 2.3, 3.9, shY + 1.1); g.stroke(); // bottom edge of the pads
  if (C.ref) { g.fillStyle = '#16161a'; for (const x of [-2.9, -1.2, 0.5, 2.2]) g.fillRect(x, shY - 1.5, 0.85, hipY - shY + 2); }
  else if (back) { // nameplate and a big number
    g.fillStyle = frShade(C.jer, -0.18); g.fillRect(-2.3, shY + 0.1, 4.6, 0.75);
    g.font = 'bold 3.6px ' + (typeof FONT !== 'undefined' ? FONT : 'sans-serif'); g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 0.35; g.strokeStyle = frShade(C.jer, -0.6);
    if (C.numTxt != null) frNumber(g, C, C.numTxt, 0, shY + 2.65, 3.0);
  } else if (C.numTxt != null) frNumber(g, C, C.numTxt, 0, shY + 2.15, 2.3);
  g.restore();
  // hips and seat of the pants over the tops of the thighs; the jersey tucks in at the waist
  const PV = [[-2.4, hipY - 0.95], [2.4, hipY - 0.95], [2.75, hipY + 0.5], [2.6, hipY + 1.9], [0.9, hipY + 1.55], [0, hipY + 1.2], [-0.9, hipY + 1.55], [-2.6, hipY + 1.9], [-2.75, hipY + 0.5]];
  frSpline(g, PV); const pg = g.createLinearGradient(-2.8, hipY - 1, 2.8, hipY + 2); pg.addColorStop(0, frShade(C.pant, 0.18)); pg.addColorStop(0.45, C.pant); pg.addColorStop(1, frShade(C.pant, -0.3)); g.fillStyle = pg; g.fill();
  g.strokeStyle = frShade(C.pant, -0.62); g.lineWidth = 0.3; g.beginPath(); g.moveTo(-2.45, hipY - 0.95); g.quadraticCurveTo(-2.85, hipY + 0.3, -2.62, hipY + 1.6); g.moveTo(2.45, hipY - 0.95); g.quadraticCurveTo(2.85, hipY + 0.3, 2.62, hipY + 1.6); g.stroke(); // outer hips
  g.strokeStyle = frShade(C.pant, -0.35); g.lineWidth = 0.2; g.beginPath();
  if (back) { g.moveTo(0, hipY - 0.6); g.lineTo(0, hipY + 1.2); g.moveTo(-0.15, hipY + 1.2); g.quadraticCurveTo(-1.4, hipY + 1.75, -2.4, hipY + 1.3); g.moveTo(0.15, hipY + 1.2); g.quadraticCurveTo(1.4, hipY + 1.75, 2.4, hipY + 1.3); } // seat seam and the butt
  else { g.moveTo(0.25, hipY - 0.6); g.quadraticCurveTo(0.35, hipY + 0.5, 0, hipY + 1.15); } // fly
  g.stroke();
  // belt with a buckle in front
  g.lineCap = 'butt'; g.strokeStyle = '#141418'; g.lineWidth = 0.6; g.beginPath(); g.moveTo(-2.48, hipY - 0.75); g.lineTo(2.48, hipY - 0.75); g.stroke(); g.lineCap = 'round';
  if (!back) { g.fillStyle = '#b9bcc4'; g.fillRect(-0.4, hipY - 1.02, 0.8, 0.55); g.fillStyle = '#141418'; g.fillRect(-0.2, hipY - 0.88, 0.4, 0.27); }
  else { g.fillStyle = frShade(C.pant, -0.4); for (const bx of [-1.2, 1.2]) g.fillRect(bx - 0.12, hipY - 1.05, 0.24, 0.6); } // belt loops
  if (FIGX.swag && C.gear === 1 && !C.ref && !C.bare && !back) frLimb(g, [-1.6, hipY - 0.75], [-1.65, hipY + 1.0], 0.42, 0.5, '#f6f6f2', { ow: 0.18 }); // towel
  if (carry && !back) frBall(g, [2.0, shY + 3.9], 0.35, 1.05); // the ball first, so the arm wraps over it
  arm(-3.75, ph, false); arm(3.75, ph + Math.PI, carry && !back);
  if (carry && back) { frBall(g, [4.8, shY + 3.4], 1.1, 0.9); arm(3.75, ph + Math.PI, false); }
  if (C.ballHand && handAt) frBall(g, [handAt[0], handAt[1] - 0.3], -0.5, 1.1);
  // neck and head
  frLimb(g, [0, shY - 0.6], [0, hc[1] + 1.4], 1.0, 0.95, C.skD);
  if (C.bare || C.ref) {
    g.beginPath(); g.ellipse(0, hc[1] + 0.3, 1.55, 1.8, 0, 0, 7); frPaint(g, back ? C.hel : C.sk, [-1, hc[1] - 1], [1.2, hc[1] + 1.5]);
    if (!back) { g.fillStyle = C.ref ? '#1a1a1e' : C.hel; g.beginPath(); g.ellipse(0, hc[1] - 0.45, 1.62, 1.2, 0, Math.PI, Math.PI * 2); g.fill(); if (C.ref) g.fillRect(-1.6, hc[1] - 0.6, 3.2, 0.35);
      g.fillStyle = '#1a1210'; g.fillRect(-0.75, hc[1] + 0.25, 0.4, 0.3); g.fillRect(0.35, hc[1] + 0.25, 0.4, 0.3); }
    return;
  }
  const R = 2.25; g.beginPath(); g.arc(hc[0], hc[1], R, 0, 7);
  const rg = g.createRadialGradient(hc[0] - 0.8, hc[1] - 1.0, 0.2, hc[0], hc[1], R * 1.05); rg.addColorStop(0, frShade(C.hel, 0.45)); rg.addColorStop(0.35, C.hel); rg.addColorStop(1, frShade(C.hel, -0.45));
  g.fillStyle = rg; g.fill(); g.strokeStyle = frShade(C.hel, -0.7); g.lineWidth = 0.3; g.stroke();
  g.save(); g.beginPath(); g.arc(hc[0], hc[1], R, 0, 7); g.clip(); g.fillStyle = C.jer; g.fillRect(-0.3, hc[1] - R, 0.6, back ? R * 2 : R * 0.9); g.restore(); // center stripe
  if (!back) {
    const face = [[-1.25, hc[1] - 0.05], [1.25, hc[1] - 0.05], [1.3, hc[1] + 1.2], [0.8, hc[1] + 2.15], [-0.8, hc[1] + 2.15], [-1.3, hc[1] + 1.2]];
    frSpline(g, face); frPaint(g, C.sk, [0, hc[1]], [0, hc[1] + 2.2], { ol: frShade(C.sk, -0.65), hi: 0.12 });
    g.fillStyle = '#1a1210'; g.fillRect(-0.75, hc[1] + 0.45, 0.42, 0.3); g.fillRect(0.33, hc[1] + 0.45, 0.42, 0.3);
    if (FIGX.swag && C.gear === 2) { g.fillStyle = 'rgba(14,18,28,.9)'; g.fillRect(-1.2, hc[1] + 0.15, 2.4, 0.85); g.fillStyle = 'rgba(150,215,255,.7)'; g.fillRect(-0.9, hc[1] + 0.25, 0.6, 0.22); }
    else if (FIGX.swag && C.gear === 0) { g.fillStyle = '#0c0c0f'; g.fillRect(-0.85, hc[1] + 0.95, 0.6, 0.22); g.fillRect(0.25, hc[1] + 0.95, 0.6, 0.22); }
    g.fillStyle = 'rgba(255,255,255,.55)'; g.beginPath(); g.ellipse(-0.9, hc[1] - 1.3, 0.55, 0.25, -0.5, 0, 7); g.fill();
    // facemask: two bars with one upright between them
    const mPath = () => { g.beginPath(); g.moveTo(-1.9, hc[1] + 0.95); g.lineTo(1.9, hc[1] + 0.95); g.moveTo(-1.3, hc[1] + 1.95); g.lineTo(1.3, hc[1] + 1.95); g.moveTo(0, hc[1] + 0.95); g.lineTo(0, hc[1] + 2.05); };
    g.lineCap = 'round'; mPath(); g.strokeStyle = '#2a2c33'; g.lineWidth = 0.5; g.stroke(); mPath(); g.strokeStyle = '#d4d8df'; g.lineWidth = 0.24; g.stroke();
  } else { g.fillStyle = frShade(C.hel, -0.5); g.fillRect(-1.6, hc[1] + 1.65, 3.2, 0.5); } // the back of the shell over the neck
}
// a jersey number: team-colored digits with a dark edge
function frNumber(g, C, n, x, y, h) {
  g.save(); g.font = 'bold ' + h + 'px ' + (typeof FONT !== 'undefined' ? FONT : 'sans-serif'); g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineJoin = 'round'; g.lineWidth = h * 0.16; g.strokeStyle = frShade(C.jer, -0.6); g.strokeText(String(n), x, y); g.fillStyle = C.num || C.hel; g.fillText(String(n), x, y); g.restore();
}
// where the number sits on a front / back sprite, in figure units from the feet (matches figFrontR)
function figNumAt(view, frame, body) {
  const B = FIG_BODIES[FIG_BODY_ON ? body || 0 : 0] || FIG_BODIES[0], run = frame !== 's', ph = run ? frame / RUN_FRAMES * Math.PI * 2 : 0;
  const bob = run ? -0.5 * Math.abs(Math.cos(ph)) : 0, sway = run ? 0.35 * Math.cos(ph) : 0, shY = -(FR.TH + FR.SH + FR.FOOT) + 0.3 + bob - 5.9;
  return { x: sway * B.w, y: (shY + (view === 'back' ? 2.65 : 2.15)) * B.h, h: (view === 'back' ? 3.0 : 2.3) * B.h, w: B.w };
}
