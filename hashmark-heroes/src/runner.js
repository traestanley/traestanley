// ---------- runner.js : on-field football players drawn as posable figures ----------
// Each figure is drawn once per team / view / frame into a small canvas and cached.
// view: 'side' (running toward an end zone), 'front' (running down the screen), 'back' (running up the screen)
// frame: 0-7 = the run cycle, 's' = standing. carry = tucks the ball.
// game pants: white, gray, team color or dark, with a stripe down the side and team socks
let FIGX = { build: true, shade: true, swag: true, real: true }; // real = smooth, realistic players (figreal.js) // look add-ons: athletic build, cel shading, swagger gear
// body types by position: 0 = standard (TE, LB), 1 = lean (RB, S, K), 2 = tall and skinny QB, 3 = big and tall (OL, DL), 4 = skinny (WR, CB)
// h = height, w = width (front and back views), t = extra limb thickness, tw = torso width (side view)
const FIG_BODIES = [{ h: 1, w: 1, t: 0, tw: 1 }, { h: 0.98, w: 0.9, t: -0.45, tw: 0.88 }, { h: 1.08, w: 0.88, t: -0.95, tw: 0.84 }, { h: 1.07, w: 1.17, t: 1.2, tw: 1.28 }, { h: 1.0, w: 0.86, t: -1.05, tw: 0.82 }];
let FIG_BODY = FIG_BODIES[0], FIG_BODY_ON = true;
let PANT_STYLE = 'kit'; // 'kit' = home and away uniforms; the other styles are only used for art previews
function hexLum(h) { if (!h || h[0] !== '#') return 0.5; const n = parseInt(h.slice(1, 7), 16); return (0.3 * (n >> 16) + 0.59 * ((n >> 8) & 255) + 0.11 * (n & 255)) / 255; }
// which jersey a team wears: the road team wears white, unless the home team's own jersey is already light
function kitC1(tm, team) { const T = tm[team]; return team === 1 && hexLum(tm[0].c1) < 0.8 ? '~' + T.c1 : T.c1; }
function pantsOf(c1, c2, style) {
  let PS = style || PANT_STYLE; if (PS === 'kit') PS = hexLum(c2) > 0.8 ? 'dark' : 'team'; // home: team-color pants, or dark ones if the second color is white
  const pant = PS === 'team' ? c2 : PS === 'gray' ? '#b9bdc6' : PS === 'dark' ? mixHex(c1, 0.55) : '#f1f2f4';
  const pantD = PS === 'white' ? '#bfc3cb' : PS === 'gray' ? '#8d929c' : PS === 'dark' ? mixHex(c1, 0.38) : mixHex(c2, 0.68);
  const sock = PS === 'dark' ? c2 : c1;
  return { pant, pantD, stripe: PS === 'dark' ? c2 : c1, sock, sockD: PS === 'dark' ? mixHex(c2, 0.62) : mixHex(c1, 0.62) };
}
const FIG = {}, FIG_RES = 3, FIG_W = 30, FIG_H = 31, FIG_FOOT = 29.5, RUN_FRAMES = 8;
function figSprite(c1, c2, view, frame, carry, face, skin, gear, body) {
  skin = skin == null ? 3 : skin; gear = gear || 0;
  const away = c1[0] === '~'; // '~' + color = the white road uniform
  const key = c1 + c2 + view + frame + (carry ? 'c' : '') + (face < 0 ? 'l' : 'r') + skin + PANT_STYLE + 'g' + gear + (FIGX.build ? 'B' : '') + (FIGX.shade ? 'S' : '') + (FIGX.swag ? 'W' : '') + (FIGX.real ? 'R' : '') + 'b' + (FIG_BODY_ON ? body || 0 : 0); if (FIG[key]) return FIG[key];
  const [FIG_SKIN, FIG_SKIN_D] = SKIN_TONES[skin] || SKIN_TONES[3];
  const real = FIGX.real, RES = real ? 5 : FIG_RES;
  const cv = document.createElement('canvas'); cv.width = FIG_W * RES; cv.height = FIG_H * RES;
  const g = cv.getContext('2d'); g.scale(RES, RES); g.lineCap = 'round'; g.lineJoin = 'round';
  FIG_BODY = FIG_BODIES[FIG_BODY_ON ? body || 0 : 0] || FIG_BODIES[0];
  g.translate(FIG_W / 2, FIG_FOOT); g.scale(view === 'side' ? 1 : FIG_BODY.w, FIG_BODY.h); if (face < 0 && view === 'side') g.scale(-1, 1);
  const pal = figPal(c1, c2, skin, gear);
  (real ? (view === 'side' ? figSideR : figFrontR) : view === 'side' ? figSide : figFront)(g, pal, frame, carry, view === 'back');
  if (real) return (FIG[key] = cv); // realistic figures keep their smooth edges
  // crisp edges: snap the alpha so the figure reads as clean 16-bit art
  const im = g.getImageData(0, 0, cv.width, cv.height), d = im.data;
  for (let i = 3; i < d.length; i += 4) d[i] = d[i] < 100 ? 0 : 255;
  g.putImageData(im, 0, 0);
  return (FIG[key] = cv);
}
function figPal(c1, c2, skin, gear) {
  skin = skin == null ? 3 : skin; gear = gear || 0; const away = c1[0] === '~';
  const pal = c1 === 'TRN' ? { jer: c2, jerD: mixHex(c2, 0.62), jerL: mixHex(c2, 0.3, 255), hel: '#2b1d14', helD: '#1c130d', helL: '#4a3426', pant: '#c9b68c', pantD: '#9c8a64', sock: '#eeeeee', sockD: '#bbbbbb', ol: '#121318', bare: true } // athletic trainer: team polo, khakis, no helmet
    : c1 === 'REF' ? { ref: true, jer: '#f4f4f4', jerD: '#c9c9c9', jerL: '#ffffff', hel: '#1a1a1e', helD: '#111', helL: '#4a4a52', pant: '#1e1f24', pantD: '#16161a', sock: '#1e1f24', sockD: '#16161a', ol: '#121318' }
    : away ? (() => { const k = c1.slice(1), tr = hexLum(k) < 0.75 ? k : c2; // road: white jersey and pants, numbers and trim in the team color
      return { jer: '#f2f3f5', jerD: '#c3c7ce', jerL: '#ffffff', hel: c2, helD: mixHex(c2, 0.6), helL: mixHex(c2, 0.5, 255), num: tr,
        pant: '#f1f2f4', pantD: '#bfc3cb', stripe: tr, sock: tr, sockD: mixHex(tr, 0.62), ol: '#121318' }; })()
    : { jer: c1, jerD: mixHex(c1, 0.62), jerL: mixHex(c1, 0.3, 255), hel: c2, helD: mixHex(c2, 0.6), helL: mixHex(c2, 0.5, 255),
    ...pantsOf(c1, c2), ol: '#121318' };
  const [FIG_SKIN, FIG_SKIN_D] = SKIN_TONES[skin] || SKIN_TONES[3]; pal.sk = FIG_SKIN; pal.skD = FIG_SKIN_D; pal.gear = gear;
  // gear: 0 = black gloves and cleats, 1 = white gloves and cleats, 2 = black arm sleeves and team gloves
  const acc = pal.hel || c2;
  pal.glove = gear === 1 ? '#f2f3f5' : gear === 2 ? acc : '#1b1c22'; pal.gloveD = gear === 1 ? '#c4c7cd' : gear === 2 ? mixHex(acc[0] === '#' ? acc : '#888888', 0.65) : '#101015';
  pal.fore = gear === 2 ? '#17181d' : null; pal.cleat = gear === 1 ? '#f2f3f5' : '#1b1c22'; pal.cleatD = gear === 1 ? '#c4c7cd' : '#121317';
  pal.cleatA = gear === 1 ? (c1 === 'TRN' || c1 === 'REF' ? '#555' : c1) : '#f2f3f5'; pal.sole = gear === 1 ? '#1b1c22' : '#e9eaee';
  if (pal.bare || pal.ref) { pal.glove = pal.sk; pal.gloveD = pal.skD; pal.fore = null; }
  return pal;
}
const D2R = Math.PI / 180;
// an arm: short tight sleeve with a stripe, a bare bicep, forearm (or a compression sleeve), wrist tape and a glove
function figArm(g, C, sh, elb, hand, far) {
  const m = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k], hem = m(sh, elb, 0.5), wr = m(elb, hand, 0.74);
  const B = (FIGX.build ? 1 : 0) + FIG_BODY.t * (FIG_BODY.t < 0 ? 1.2 : 0.8);
  figLine(g, sh, elb, 3.9 + B * 0.5, C.ol); figLine(g, elb, hand, 3.3 + B * 0.45, C.ol); figDot(g, hand, 1.75 + B * 0.15, C.ol); figDot(g, m(sh, elb, 0.72), 2.05 + B * 0.45, C.ol);
  figLine(g, sh, hem, 3.0, far ? C.jerD : C.jer); // sleeve over the pads
  figLine(g, m(sh, elb, 0.38), m(sh, elb, 0.46), 3.0, far ? C.gloveD : (C.num || C.hel || C.jerL)); // sleeve stripe
  figLine(g, hem, elb, 2.5 + B * 0.5, far ? C.skD : C.sk); figDot(g, m(sh, elb, 0.72), 1.5 + B * 0.45, far ? C.skD : C.sk); // bicep
  if (FIGX.shade && !far) figDot(g, m(m(sh, elb, 0.66), hand, 0.04), 0.6, 'rgba(255,255,255,.28)'); // shine on the bicep
  figLine(g, elb, wr, 2.2 + B * 0.4, C.fore ? (far ? '#0f1014' : C.fore) : far ? C.skD : C.sk); // forearm
  figLine(g, wr, m(elb, hand, 0.9), 2.2, far ? '#bdbec2' : '#f4f4f2'); // wrist tape
  figDot(g, hand, 1.2, far ? C.gloveD : C.glove);
}
// a low-cut cleat seen from the side: shaped upper, accent stripe, a sole and studs
function figCleat(g, C, ankle, shin, far) {
  const f = shin + 90, u = shin + 180, b = figAt(ankle, shin, 0.45);
  const heel = figAt(b, f, -1.0), heelT = figAt(heel, u, 1.3), col = figAt(figAt(b, u, 1.5), f, 0.2), toeT = figAt(figAt(b, f, 2.3), u, 0.75), tip = figAt(figAt(b, f, 2.9), u, 0.2), toeB = figAt(b, f, 2.7);
  const pts = [heel, heelT, col, toeT, tip, toeB];
  g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath();
  g.lineWidth = 1.1; g.strokeStyle = C.ol; g.stroke(); g.fillStyle = far ? C.cleatD : C.cleat; g.fill();
  if (!far) figLine(g, figAt(figAt(b, f, -0.4), u, 0.45), figAt(figAt(b, f, 1.7), u, 0.95), 0.45, C.cleatA); // accent swoosh
  g.lineCap = 'butt'; figLine(g, figAt(heel, u, 0.25), figAt(toeB, u, 0.25), 0.45, far ? '#9a9ba0' : C.sole); g.lineCap = 'round'; // sole
  g.fillStyle = C.ol; for (const k of [-0.6, 0.6, 1.9]) { const st = figAt(figAt(b, f, k), shin, 0.25); g.fillRect(st[0] - 0.25, st[1] - 0.1, 0.5, 0.45); } // studs
}
function figCleatFront(g, C, x, footY, back) {
  g.fillStyle = C.ol; g.beginPath(); g.ellipse(x, footY + 0.5, 1.95, 1.2, 0, 0, 7); g.fill();
  g.fillStyle = C.cleat; g.beginPath(); g.ellipse(x, footY + 0.25, 1.4, 0.8, 0, 0, 7); g.fill();
  g.fillStyle = C.sole; g.fillRect(x - 1.5, footY + 0.85, 3.0, 0.4); // sole edge
  if (!back) { g.fillStyle = C.cleatA; g.fillRect(x - 0.9, footY + 0.05, 1.8, 0.35); } // laces / accent
}
function figAt(p, deg, len) { return [p[0] + Math.sin(deg * D2R) * len, p[1] + Math.cos(deg * D2R) * len]; } // 0 = straight down, +90 = forward
function figLine(g, a, b, w, c) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); }
function figDot(g, p, r, c) { g.fillStyle = c; g.beginPath(); g.arc(p[0], p[1], r, 0, 7); g.fill(); }
// fixed poses: near / far leg [thigh, shin], near / far arm [upper, fore], body lean, optional hip height
const FIG_POSES = {
  j: { lean: 2, hip: -9.2, near: [92, 8], far: [-18, -75], na: [108, 132], fa: [118, 142] }, // leaping for a pass / celebrating
  k1: { lean: -6, near: [-45, -110], far: [8, 2], na: [-55, -30], fa: [75, 105] }, // kicker plants, kicking leg cocked back
  k2: { lean: -8, near: [38, 22], far: [6, -4], na: [-65, -45], fa: [95, 125] }, // contact: the leg swings through low and the toe meets the ball
  k3: { lean: -18, near: [128, 132], far: [2, -6], na: [-75, -55], fa: [140, 165] }, // follow-through, leg high
  kn: { lean: 14, near: [85, 2], far: [2, -92], na: [62, 98], fa: [70, 104] }, // holder down on one knee
  ph: { lean: 6, near: [18, -8], far: [-12, -30], na: [88, 92], fa: [84, 96] }, // punter: ball held out in front
  pd: { lean: 2, near: [-30, -95], far: [10, 4], na: [70, 60], fa: [64, 56] }, // punter drops the ball onto his foot
  hh: { lean: -4, near: [6, 2], far: [-6, -2], na: [150, 232], fa: [158, 238] }, // hands on his helmet after a miss
  sw: { lean: 10, near: [30, 8], far: [-24, -50], na: [168, 176], fa: [40, 70] }, // defender swats the ball away
  ct: { lean: 6, near: [28, 6], far: [-22, -48], na: [70, 150], fa: [78, 158] }, // hands in, ball to the chest
  s3: { lean: 94, near: [60, -16], far: [44, -32], na: [4, 0], fa: [-24, 36] }, // three-point stance: down hand on the turf
  s2: { lean: 34, near: [42, -38], far: [34, -46], na: [12, 72], fa: [6, 66] }, // two-point crouch, hands just above the knees
  sx: { lean: 26, near: [36, -22], far: [-24, -60], na: [-30, 60], fa: [30, 96] }, // split stance: one foot back, ready to burst
  sq: { lean: 20, near: [28, -28], far: [22, -34], na: [58, 82], fa: [52, 76] }, // QB ready for the snap
};
// where the toe of the kicking (near) foot is in a fixed pose, in figure units from the feet (x forward, y down)
function figToe(frame) {
  const P = FIG_POSES[frame], R = FIGX.real, TH = R ? FR.TH : 3.4, SH = R ? FR.SH : 3.5, fy = a => Math.cos(a[0] * D2R) * TH + Math.cos(a[1] * D2R) * SH;
  const hip = P.hip ? [0, P.hip * (R ? 1.39 : 1)] : [0, -Math.max(fy(P.near), fy(P.far)) - (R ? FR.FOOT : 1.1)];
  const knee = figAt(hip, P.near[0], TH), ank = figAt(knee, P.near[1], SH), toe = figAt(ank, P.near[1] + 90, R ? 2.8 : 2.4);
  return toe;
}
// side view, facing right. Angles in degrees: 0 = down, positive = toward the front.
function figSide(g, C, frame, carry) {
  const pose = FIG_POSES[frame], run = !pose && frame !== 's', ph = run ? frame / RUN_FRAMES * Math.PI * 2 : 0;
  const legAng = p => { // thigh and shin angles for a leg at phase p
    if (!run) return [p ? 8 : -8, p ? 0 : -14];
    const th = 42 * Math.sin(p), sw = Math.cos(p); // sw > 0: leg swinging forward
    const bend = 18 + 78 * Math.pow(Math.max(0, sw), 1.3) + 26 * Math.max(0, -Math.sin(p)) * Math.max(0, -sw);
    return [th, th - bend];
  };
  const lean = pose ? pose.lean : run ? 14 : 3, TH = 3.4, SH = 3.5; // stocky: short legs, big pads
  const legs = pose ? [pose.near, pose.far] : [ph, ph + Math.PI].map(legAng);
  // place the hip so the lowest foot touches the ground (gives a natural bounce)
  const footY = a => Math.cos(a[0] * D2R) * TH + Math.cos(a[1] * D2R) * SH;
  const hip = pose && pose.hip ? [0, pose.hip] : [0, -Math.max(footY(legs[0]), footY(legs[1])) - 1.1];
  const sh = figAt(hip, 180 - lean, 4.9), neck = figAt(hip, 180 - lean, 5.8), head = figAt(hip, 180 - lean, 8.0);
  const leg = (a, far) => {
    const knee = figAt(hip, a[0], TH), ankle = figAt(knee, a[1], SH), o = far ? 0.75 : 1;
    const pant = far ? C.pantD : C.pant, sock = far ? C.sockD : C.sock;
    const B = (FIGX.build ? 1 : 0) + FIG_BODY.t, calf = figAt(figAt(knee, a[1], SH * 0.32), a[1] - 90, 0.55);
    figLine(g, hip, knee, 4.6 + B * 0.8, C.ol); figLine(g, knee, ankle, 3.7 + B * 0.3, C.ol); if (B > 0) figDot(g, calf, 1.8 + B * 0.15, C.ol);
    figLine(g, hip, knee, 3.4 + B * 0.8, pant); figLine(g, knee, figAt(knee, a[1], SH * 0.42), 2.6 + B * 0.3, pant); if (B > 0) figDot(g, calf, 1.2 + B * 0.15, pant);
    if (FIGX.shade && !far) figLine(g, figAt(figAt(hip, a[0], 0.6), a[0] - 90, 1.2 + B * 0.4), figAt(figAt(hip, a[0], TH * 0.9), a[0] - 90, 1.0 + B * 0.4), 0.9, C.pantD); // shadow on the back of the thigh if (!far && C.stripe) figLine(g, figAt(hip, a[0], 0.6), figAt(hip, a[0], TH * 0.95), 0.6, C.stripe);
    figLine(g, figAt(knee, a[1], SH * 0.42), ankle, 2.4 + Math.min(0, B) * 0.35, sock);
    figLine(g, figAt(knee, a[1], SH * 0.62), figAt(knee, a[1], SH * 0.76), 2.4, far ? '#c8c8c8' : '#f4f4f4');
    figCleat(g, C, ankle, a[1], far);
    return o;
  };
  const arm = (up, fore, far, ball) => {
    const elb = figAt(sh, up, 2.8), hand = figAt(elb, fore, 2.6);
    if (ball) { // the ball is tucked high and tight against his ribs, under the forearm: draw it first so the arm wraps over it
      const b = figAt(figAt(elb, fore, 1.3), fore - 90, 1.15); g.save(); g.translate(b[0], b[1]); g.rotate(-0.55); g.fillStyle = C.ol; g.beginPath(); g.ellipse(0, 0, 3.0, 2.0, 0, 0, 7); g.fill(); g.fillStyle = '#8a4b1f'; g.beginPath(); g.ellipse(0, 0, 2.35, 1.35, 0, 0, 7); g.fill(); g.fillStyle = '#fff'; g.fillRect(1.0, -0.3, 0.9, 0.5); g.restore(); }
    figArm(g, C, sh, elb, hand, far);
  };
  // arms swing opposite the legs; the ball carrier tucks it in the near arm
  const swing = run ? 50 * Math.sin(ph) : 0;
  const farArm = pose ? pose.fa : run ? [-swing + 10, -swing + 95] : [6, 30], nearArm = pose ? pose.na : carry ? [18, 125] : run ? [swing + 10, swing + 95] : [-4, 24];
  arm(farArm[0], farArm[1], true);
  leg(legs[1], true);
  // torso: a shaped jersey (back, shoulder pads, chest), not a blob
  const up = 180 - lean, fw = 90 - lean, L = (u, v) => figAt(figAt(hip, up, u), fw, v);
  const seat = figAt(hip, up, -0.3), belt = figAt(hip, up, 1.3); // a slim seat of the pants under the jersey
  figLine(g, seat, belt, 4.3, C.ol); figLine(g, seat, belt, 3.1, C.pant);
  const BW = (FIGX.build ? 1.16 : 1) * FIG_BODY.tw, body = [[0.9, -2.3], [3.0, -2.7], [4.7, -3.2], [5.8, -2.6], [6.2, -0.6], [6.1, 1.2], [5.5, 2.8], [3.8, 3.0], [1.8, 2.4], [0.9, 2.3]].map(([u, v]) => L(u, u > 2.5 ? v * BW : v * (FIGX.build ? 0.92 : 1)));
  const poly = pts => { g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); for (const q of pts) g.lineTo(q[0], q[1]); g.closePath(); };
  g.lineJoin = 'round'; poly(body); g.strokeStyle = C.ol; g.lineWidth = 1.3; g.stroke(); g.fillStyle = C.jer; g.fill();
  if (FIGX.shade) { g.save(); poly(body); g.clip(); figLine(g, L(0.6, -2.6 * BW), L(5.4, -3.4 * BW), 2.0, C.jerD); figLine(g, L(5.9, -2.2), L(6.3, 1.0), 1.0, C.jerL); g.restore(); } // shadow down the back, light on the pads
  figLine(g, L(1.4, 1.5), L(3.9, 1.9), 1.1, C.jerL); // light down the chest
  g.strokeStyle = C.jerD; g.lineWidth = 0.55; g.beginPath(); const s1 = L(4.4, -2.5), s2 = L(4.9, 0), s3 = L(4.5, 2.4); g.moveTo(s1[0], s1[1]); g.quadraticCurveTo(s2[0], s2[1], s3[0], s3[1]); g.stroke(); // edge of the pads
  figLine(g, L(5.6, -1.7), L(5.8, 0.6), 0.8, C.jerL); // shine on top of the pads
  g.lineCap = 'butt'; figLine(g, L(1.2, -2.0), L(1.2, 2.0), 0.7, '#1d1d22'); g.lineCap = 'round'; // belt
  if (FIGX.swag && C.gear === 1 && !C.ref && !C.bare) { figLine(g, L(1.2, 1.4), L(-1.6, 1.7), 1.8, C.ol); figLine(g, L(1.2, 1.4), L(-1.6, 1.7), 1.0, '#f6f6f2'); } // towel tucked in the belt
  // sleeve number patch
  const num = L(4.3, -0.6); g.fillStyle = C.num || C.hel; g.fillRect(num[0] - 0.9, num[1] - 0.6, 1.8, 1.8);
  leg(legs[0], false);
  // helmet with stripe and facemask
  figLine(g, sh, neck, 2.4, C.skD);
  if (C.bare) { // no helmet: face, short hair
    figDot(g, head, 3.0, C.ol); figDot(g, head, 2.4, C.sk);
    g.fillStyle = C.hel; g.beginPath(); g.arc(head[0] - 0.3, head[1] - 0.2, 2.45, Math.PI * 0.95, Math.PI * 1.85); g.fill();
    const fc = figAt(head, 90 - lean, 1.4); g.fillStyle = C.ol; g.fillRect(fc[0] + 0.1, fc[1] - 0.5, 0.7, 0.6);
    arm(nearArm[0], nearArm[1], false, carry); return;
  }
  // helmet in profile: shell, the face set inside it, and a caged facemask that hangs down in front (not bars sticking out)
  const hc = L(8.1, -0.3);
  figDot(g, hc, 3.25, C.ol); figDot(g, hc, 2.65, C.hel);
  if (FIGX.shade) { g.fillStyle = C.helD; g.beginPath(); g.arc(hc[0], hc[1], 2.65, Math.PI * (0.55 + lean / 180), Math.PI * (1.05 + lean / 180)); g.lineTo(hc[0], hc[1]); g.fill(); } // shadow on the back of the shell
  g.fillStyle = C.helL; g.beginPath(); g.ellipse(hc[0] - 0.6, hc[1] - 1.4, 1.3, 0.7, -0.4, 0, 7); g.fill();
  g.strokeStyle = C.jer; g.lineWidth = 0.9; g.beginPath(); g.arc(hc[0], hc[1], 2.3, Math.PI * (1.1 + lean / 180), Math.PI * (1.55 + lean / 180)); g.stroke(); // stripe
  const fc = L(7.2, 1.3); // the face, set into the front of the helmet
  g.fillStyle = C.ol; g.beginPath(); g.ellipse(fc[0], fc[1], 1.9, 2.0, -lean * D2R, 0, 7); g.fill();
  g.fillStyle = C.sk; g.beginPath(); g.ellipse(fc[0], fc[1], 1.35, 1.5, -lean * D2R, 0, 7); g.fill();
  const eye = L(7.9, 1.6); g.fillStyle = C.ol; g.fillRect(eye[0] - 0.35, eye[1] - 0.3, 0.7, 0.6);
  if (FIGX.swag && C.gear === 2) { const vz = L(7.95, 1.9); g.fillStyle = 'rgba(14,18,28,.92)'; g.beginPath(); g.ellipse(vz[0], vz[1], 1.25, 0.75, -lean * D2R, 0, 7); g.fill(); g.fillStyle = 'rgba(150,215,255,.75)'; g.fillRect(vz[0] + 0.1, vz[1] - 0.45, 0.6, 0.3); } // tinted visor
  else if (FIGX.swag && C.gear === 0) { const eb = L(7.35, 1.7); g.fillStyle = '#0c0c0f'; g.fillRect(eb[0] - 0.5, eb[1] - 0.2, 1.0, 0.45); } // eye black
  // facemask like the front view: two bars with one upright between them; the top bar runs back to the ear hole
  const bars = [[L(7.45, -0.5), L(7.45, 2.75)], [L(6.15, 0.9), L(6.15, 2.75)], [L(7.45, 2.75), L(6.15, 2.75)]];
  const mPath = () => { g.beginPath(); for (const [p0, p1] of bars) { g.moveTo(p0[0], p0[1]); g.lineTo(p1[0], p1[1]); } };
  g.lineCap = 'round'; mPath(); g.strokeStyle = C.ol; g.lineWidth = 1.35; g.stroke(); mPath(); g.strokeStyle = '#c8ccd4'; g.lineWidth = 0.55; g.stroke();
  figDot(g, L(7.45, -0.6), 0.65, C.ol); // ear hole, where the top bar ends
  arm(nearArm[0], nearArm[1], false, carry);
}
// front / back view: knees drive up toward (or away from) the camera, arms pump, hips sway
function figFront(g, C, frame, carry, back) {
  const run = frame !== 's', ph = run ? frame / RUN_FRAMES * Math.PI * 2 : 0;
  const lift = p => run ? Math.pow(Math.max(0, Math.sin(p)), 0.8) : 0;
  const L = [lift(ph), lift(ph + Math.PI)], bob = run ? -0.9 * Math.abs(Math.cos(ph)) : 0, sway = run ? 0.5 * Math.cos(ph) : 0;
  const hipY = -7.4 + bob, shY = hipY - 4.9, headY = shY - 3.0;
  const leg = (x, l) => {
    const footY = -0.6 - l * 3.4, kneeY = hipY + 1.7 + (1 - l) * 1.6;
    if (l > 0.25 && !back) { // knee driving at the camera: big rounded knee, shin tucked below it
      figLine(g, [x, kneeY], [x, footY], 3.8, C.ol); figLine(g, [x, kneeY], [x, footY], 2.5, C.sock);
      figLine(g, [x, footY - 1.6], [x, footY - 0.8], 2.5, '#f4f4f4');
      g.fillStyle = C.ol; g.beginPath(); g.ellipse(x, footY + 0.4, 1.9, 1.2, 0, 0, 7); g.fill();
      figLine(g, [x, hipY], [x, kneeY], 4.8, C.ol); figDot(g, [x, kneeY], 2.7, C.ol);
      figLine(g, [x, hipY], [x, kneeY], 3.6, C.pant); figDot(g, [x, kneeY], 2.05, C.pant); figDot(g, [x - 0.6, kneeY - 0.6], 0.8, '#ffffff');
      return;
    }
    if (l > 0.25 && back) { // heel kicking up behind: sole of the cleat shows
      figLine(g, [x, hipY], [x, kneeY], 4.4, C.ol); figLine(g, [x, kneeY], [x, footY], 3.6, C.ol);
      figLine(g, [x, hipY], [x, kneeY], 3.3, C.pant); figLine(g, [x, kneeY], [x, footY], 2.5, C.sock);
      g.fillStyle = C.ol; g.fillRect(x - 1.8, footY - 1.2, 3.6, 2.4); g.fillStyle = '#5b5d66'; g.fillRect(x - 1.2, footY - 0.7, 2.4, 1.3);
      return;
    }
    const kY = hipY + (footY - hipY) * 0.48;
    const B = (FIGX.build ? 1 : 0) + FIG_BODY.t * 0.4;
    figLine(g, [x, hipY], [x, kY], 4.4 + B * 0.8, C.ol); figLine(g, [x, kY], [x, footY], 3.6 + B * 0.3, C.ol);
    figLine(g, [x, hipY], [x, kY], 3.3 + B * 0.8, C.pant); if (FIGX.shade) figLine(g, [x + 1.0 + B * 0.3, hipY + 0.3], [x + 0.9 + B * 0.3, kY - 0.2], 0.8, C.pantD); if (C.stripe) figLine(g, [x + Math.sign(x) * 1.1, hipY + 0.3], [x + Math.sign(x) * 1.1, kY], 0.55, C.stripe); figLine(g, [x, kY], [x, kY + (footY - kY) * 0.4], 2.6, C.pant);
    figLine(g, [x, kY + (footY - kY) * 0.4], [x, footY], 2.4, C.sock);
    figLine(g, [x, kY + (footY - kY) * 0.6], [x, kY + (footY - kY) * 0.75], 2.4, '#f4f4f4');
    figCleatFront(g, C, x, footY, back);
  };
  const arm = (sx, p, ball) => { // front: the hand swings from the hip up to chest height. back: arms stay down at his sides
    const pump = run ? Math.sin(p) * (back ? 0.45 : 1) : -0.3, elbY = shY + 2.6 - pump * 0.6, handY = ball ? shY + 3.1 : shY + (back ? 5.0 : 4.0) - pump * 2.6;
    const ex = sx * (back ? 1.18 : 1.12), hx = ball ? sx * 0.3 : sx * (back ? 1.12 : 0.95 - Math.max(0, pump) * 0.35);
    figArm(g, C, [sx, shY + 0.6], [ex, elbY], [hx, handY], false);
  };
  g.translate(sway, 0);
  // the planted leg first, then the moving one
  const lo = L[0] >= L[1] ? [1, 0] : [0, 1];
  for (const i of lo) leg(i ? 2 : -2, L[i]);
  // torso
  if (FIGX.build) { // V-taper: broad at the chest, narrow at the waist
    const tz = (w1, w2, y1, y2) => { g.beginPath(); g.moveTo(-w1, y1); g.lineTo(w1, y1); g.lineTo(w2, y2); g.lineTo(-w2, y2); g.closePath(); };
    tz(4.7, 3.7, shY - 0.5, hipY + 1.1); g.fillStyle = C.ol; g.fill(); tz(4.0, 3.0, shY, hipY + 0.6); g.fillStyle = C.jer; g.fill();
    g.save(); tz(4.0, 3.0, shY, hipY + 0.6); g.clip(); g.fillStyle = C.jerL; g.fillRect(-4, shY, 1.2, hipY - shY); if (FIGX.shade) { g.fillStyle = C.jerD; g.fillRect(1.9, shY, 2.4, hipY - shY + 1); } g.restore();
  } else {
    g.fillStyle = C.ol; g.fillRect(-4, shY - 0.5, 8, hipY - shY + 1.6);
    g.fillStyle = C.jer; g.fillRect(-3.3, shY, 6.6, hipY - shY + 0.6);
    g.fillStyle = C.jerL; g.fillRect(-3.3, shY, 1.1, hipY - shY); if (FIGX.shade) { g.fillStyle = C.jerD; g.fillRect(1.6, shY, 1.7, hipY - shY + 0.6); }
  }
  g.fillStyle = C.pant; g.fillRect(-3.0, hipY - 0.4, 6.0, 1.4); g.fillStyle = '#1d1d22'; g.fillRect(-3.1, hipY - 0.6, 6.2, 0.55);
  if (FIGX.swag && C.gear === 1 && !C.ref && !C.bare && !back) { g.fillStyle = C.ol; g.fillRect(-2.9, hipY - 0.6, 1.9, 3.4); g.fillStyle = '#f6f6f2'; g.fillRect(-2.6, hipY - 0.3, 1.3, 2.9); } // towel
  if (C.ref) { g.fillStyle = '#16161a'; for (const x of [-2.6, -0.5, 1.6]) g.fillRect(x, shY, 1, hipY - shY); } // referee stripes
  else if (back) { // the back: nameplate across the shoulders and a big number
    g.fillStyle = C.jerD; g.fillRect(-2.9, shY + 0.7, 5.8, 0.9);
    g.fillStyle = C.ol; g.fillRect(-3.0, shY + 1.8, 2.6, 3.4); g.fillRect(0.4, shY + 1.8, 2.6, 3.4);
    g.fillStyle = C.num || C.hel; g.fillRect(-2.6, shY + 2.05, 1.9, 2.9); g.fillRect(0.7, shY + 2.05, 1.9, 2.9);
    g.fillStyle = C.jer; g.fillRect(-1.95, shY + 2.7, 0.6, 1.6); g.fillRect(1.35, shY + 2.7, 0.6, 1.6);
  } else { g.fillStyle = C.num || C.hel; g.fillRect(-1.7, shY + 1.4, 1.2, 2.6); g.fillRect(0.5, shY + 1.4, 1.2, 2.6); } // small chest number
  // shoulder pads
  const PW = FIGX.build ? 0.7 : 0;
  g.fillStyle = C.ol; g.beginPath(); g.ellipse(0, shY + 0.4, 6 + PW, 2.6, 0, 0, 7); g.fill();
  g.fillStyle = C.jer; g.beginPath(); g.ellipse(0, shY + 0.4, 5.3 + PW, 2, 0, 0, 7); g.fill();
  if (FIGX.shade) { g.fillStyle = C.jerD; g.beginPath(); g.ellipse(2.6 + PW, shY + 0.7, 2.6, 1.5, 0, 0, 7); g.fill(); }
  g.fillStyle = C.jerL; g.beginPath(); g.ellipse(-2, shY - 0.2, 2.2, 0.7, 0, 0, 7); g.fill();
  if (carry && !back) { g.fillStyle = C.ol; g.beginPath(); g.ellipse(1.8, shY + 4.3, 2.85, 2.15, 0.3, 0, 7); g.fill(); g.fillStyle = '#8a4b1f'; g.beginPath(); g.ellipse(1.8, shY + 4.3, 2.15, 1.45, 0.3, 0, 7); g.fill(); g.fillStyle = '#fff'; g.fillRect(2.2, shY + 4.8, 0.9, 0.4); } // the ball first, so the arm wraps over it
  arm(-4.7 - PW, ph, false); arm(4.7 + PW, ph + Math.PI, carry && !back);
  if (carry && back) { // from behind you see the ball tucked at his side
    g.fillStyle = C.ol; g.beginPath(); g.ellipse(5.6, shY + 3.6, 2.0, 1.5, 0.5, 0, 7); g.fill(); g.fillStyle = '#8a4b1f'; g.beginPath(); g.ellipse(5.6, shY + 3.6, 1.4, 0.9, 0.5, 0, 7); g.fill();
    arm(4.7, ph + Math.PI, false);
  }
  // helmet
  if (C.bare) { // no helmet: face (or the back of his head) and short hair
    figDot(g, [0, headY + 0.3], 2.9, C.ol); figDot(g, [0, headY + 0.4], 2.3, back ? C.hel : C.sk);
    if (!back) { g.fillStyle = C.hel; g.beginPath(); g.arc(0, headY + 0.2, 2.35, Math.PI, Math.PI * 2); g.fill(); g.fillStyle = C.ol; g.fillRect(-1.1, headY + 0.6, 0.7, 0.8); g.fillRect(0.4, headY + 0.6, 0.7, 0.8); }
    return;
  }
  if (C.ref) { // cap and face
    figDot(g, [0, headY + 0.3], 2.9, C.ol); figDot(g, [0, headY + 0.4], 2.3, C.sk);
    g.fillStyle = C.hel; g.fillRect(-2.6, headY - 2.4, 5.2, 2); g.fillRect(-1.6, headY - 0.6, 3.2, 0.7);
    g.fillStyle = C.ol; g.fillRect(-1.1, headY + 0.6, 0.7, 0.8); g.fillRect(0.4, headY + 0.6, 0.7, 0.8); return;
  }
  figDot(g, [0, headY], 3.3, C.ol); figDot(g, [0, headY], 2.7, C.hel);
  if (FIGX.shade) { g.fillStyle = C.helD; g.beginPath(); g.arc(0, headY, 2.7, -Math.PI * 0.35, Math.PI * 0.5); g.lineTo(0, headY); g.fill(); } // shadow side of the shell
  if (!back) { // the face behind the facemask
    g.fillStyle = C.ol; g.beginPath(); g.ellipse(0, headY + 1.1, 2.3, 2.0, 0, 0, 7); g.fill();
    g.fillStyle = C.sk; g.beginPath(); g.ellipse(0, headY + 1.1, 1.75, 1.5, 0, 0, 7); g.fill();
    g.fillStyle = C.ol; g.fillRect(-1.1, headY + 0.4, 0.7, 0.8); g.fillRect(0.4, headY + 0.4, 0.7, 0.8);
    if (FIGX.swag && C.gear === 2) { g.fillStyle = 'rgba(14,18,28,.92)'; g.fillRect(-1.75, headY + 0.1, 3.5, 1.2); g.fillStyle = 'rgba(150,215,255,.75)'; g.fillRect(-1.3, headY + 0.25, 0.9, 0.35); } // tinted visor
    else if (FIGX.swag && C.gear === 0) { g.fillStyle = '#0c0c0f'; g.fillRect(-1.3, headY + 1.3, 0.95, 0.4); g.fillRect(0.35, headY + 1.3, 0.95, 0.4); } // eye black
    g.fillStyle = C.jer; g.fillRect(-0.45, headY - 2.85, 0.9, 1.9); // stripe over the top
    g.strokeStyle = C.ol; g.lineWidth = 1.2; g.beginPath(); g.moveTo(-2.2, headY + 1.4); g.lineTo(2.2, headY + 1.4); g.moveTo(-1.7, headY + 2.6); g.lineTo(1.7, headY + 2.6); g.moveTo(0, headY + 1.4); g.lineTo(0, headY + 2.9); g.stroke();
    g.strokeStyle = '#d6d9e0'; g.lineWidth = 0.5; g.stroke();
  } else { // the back of the helmet: a full stripe front to back, no facemask, and the neck roll
    g.fillStyle = C.jer; g.fillRect(-0.7, headY - 2.85, 1.4, 5.6);
    g.fillStyle = C.helL; g.beginPath(); g.ellipse(-1.5, headY - 1.2, 0.9, 0.7, 0, 0, 7); g.fill();
    g.fillStyle = C.ol; g.fillRect(-2.2, headY + 2.3, 4.4, 1.1);
  }
}
