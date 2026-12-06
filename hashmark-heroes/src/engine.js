// ---------- engine.js : on-field game simulation (host-authoritative) ----------
const FW = 53.33, CY = FW / 2;
const POSCODE = { QB: 0, RB: 1, WR1: 2, WR2: 3, TE: 4, OL1: 5, OL2: 6, DL1: 7, DL2: 8, LB1: 9, LB2: 10, CB1: 11, CB2: 12, S: 13, WR3: 14, OL3: 15, OL4: 16, OL5: 17, DL3: 18, DL4: 19, LB3: 20, S2: 21 };
const ELIG = ['RB', 'WR1', 'WR2', 'TE', 'WR3'];
const DLS = ['DL1', 'DL2', 'DL3', 'DL4'], OLS = ['OL1', 'OL2', 'OL3', 'OL4', 'OL5'];
const DIFF_GUESS = { rookie: 0.07, pro: 0.15, legend: 0.25 };
function newInput() { return { ax: 0, ay: 0, a: false, b: false, ap: 0, bp: 0, tap: -1 }; }
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

class Game {
  constructor(o) {
    this.teams = o.teams; this.ctrl = o.ctrl; this.qlen = o.qlen || 150; this.diff = o.diff || 'pro';
    this.playoff = !!o.playoff; this.weather = o.weather || 'clear'; this.onEnd = o.onEnd || (() => {}); const play = o.sfx || (() => {});
    this.fx = []; this.fxId = 0;
    this.sfx = n => { this.fxId++; this.fx.push([this.fxId, n]); if (this.fx.length > 16) this.fx.shift(); play(n); };
    this.inputs = [newInput(), newInput()];
    this.score = [0, 0]; this.quarter = 1; this.clock = this.qlen;
    this.box = {}; // pid -> stats for this game
    this.recvFirst = rng() < 0.5 ? 0 : 1;
    this.userDef = ['LB1', 'LB1'];
    this.target = [0, 0];
    this.actors = []; this.ball = { x: 0, y: CY, z: 0, s: 2 }; this.ballY = CY;
    this.msg = null; this.log = [];
    this.kickoffTo(this.recvFirst, 'Kickoff');
  }
  // ---------- flow helpers ----------
  setMsg(t, s, time) { this.msg = { t, s: s || '', time: time || 1.6 }; }
  kickoffTo(team, label) {
    this.poss = team; this.x = 25; this.down = 1; this.togo = 10; this.ballY = CY;
    if (rng() < 0.25) this.x = rng.int(18, 38);
    this.phase = 'dead'; this.deadT = 1.3; this.after = 'call';
    this.setMsg(label || 'Kickoff', this.teams[team].ab + ' ball on the ' + this.yardText(this.x), 1.3);
    this.sfx('kick');
    this.setupFormationPreview();
  }
  yardText(x) { x = Math.round(x); return x === 50 ? '50' : x < 50 ? 'own ' + x : 'opp ' + (100 - x); }
  startCall() {
    this.phase = 'call'; this.picks = [null, null]; this.callT = 0; this.matched = false;
    this.setupFormationPreview();
  }
  // CPU decisions during play-calling
  cpuOffensePick() {
    const t = this.teams[this.poss];
    if (this.down === 4) {
      const fgDist = 100 - this.x + 17, late = this.quarter >= 4 && this.clock < 90, diffS = this.score[this.poss] - this.score[1 - this.poss];
      if (late && diffS < 0 && !(diffS >= -3 && fgDist <= 50)) return { slot: this.cpuSlot(t) };
      if (fgDist <= 52 && this.x >= 60) return { sp: 'fg' };
      if (this.togo <= 2 && this.x >= 45) return { slot: this.cpuSlot(t) };
      return { sp: 'punt' };
    }
    return { slot: this.cpuSlot(t) };
  }
  cpuSlot(t) {
    const passW = this.togo >= 7 ? 0.75 : this.togo <= 2 ? 0.35 : 0.5;
    const want = rng() < passW ? 'pass' : 'run';
    const opts = t.pb.map((id, i) => [i, PLAYS[id]]).filter(([, p]) => p.kind === want);
    return (opts.length ? rng.pick(opts) : [rng.int(0, 7)])[0];
  }
  cpuDefensePick(offSlot) {
    const humanOff = this.ctrl[this.poss] !== 'cpu';
    const p = humanOff ? DIFF_GUESS[this.diff] : 0.125;
    if (offSlot == null) return { slot: rng.int(0, 7) };
    if (rng() < p) return { slot: offSlot };
    let s; do { s = rng.int(0, 7); } while (s === offSlot);
    return { slot: s };
  }
  submitPick(team, pick) { if (this.phase === 'call' && !this.picks[team]) this.picks[team] = pick; }

  // ---------- the main loop ----------
  update(dt) {
    if (this.phase === 'over') return;
    if (this.msg) { this.msg.time -= dt; if (this.msg.time <= 0 && this.phase !== 'dead') this.msg = null; }
    if (this.phase === 'call') {
      this.callT += dt;
      const o = this.poss, d = 1 - o;
      if (!this.picks[o] && this.ctrl[o] === 'cpu' && this.callT > 0.5) this.picks[o] = this.cpuOffensePick();
      if (!this.picks[d] && this.ctrl[d] === 'cpu' && this.callT > 0.6) {
        const op = this.picks[o]; this.picks[d] = this.cpuDefensePick(op && op.slot != null ? op.slot : null);
      }
      // defense doesn't matter on special teams
      if (this.picks[o] && this.picks[o].sp && !this.picks[d]) this.picks[d] = { slot: 0 };
      if (this.picks[o] && this.picks[d]) this.resolveCall();
    } else if (this.phase === 'pre') {
      this.preT -= dt; this.preWait += dt;
      const o = this.poss, inp = this.inputs[o], human = this.isHuman(o);
      if (human && inp.bp && this.play.play.kind === 'pass') { this.target[o] = (this.target[o] + inp.bp) % ELIG.length; this.sfx('tick'); }
      if (human && inp.ap) this.snapReq = true; // an early press snaps as soon as everyone is set
      if (this.preT <= 0 && (!human || this.snapReq || this.preWait > 15)) { this.phase = 'live'; this.snapReq = false; this.sfx('snap'); }
    } else if (this.phase === 'live') {
      this.step(dt);
    } else if (this.phase === 'dead') {
      this.deadT -= dt;
      for (const a of this.actors) { a.vx *= 0.9; a.vy *= 0.9; a.x += a.vx * dt; a.y += a.vy * dt; }
      if (this.deadT <= 0) { this.msg = null; this.afterDead(); }
    }
    for (const inp of this.inputs) { inp.ap = 0; inp.bp = 0; inp.tap = -1; }
  }
  afterDead() {
    const a = this.after; this.after = null;
    if (a === 'call') this.startCall();
    else if (typeof a === 'function') a();
  }
  resolveCall() {
    const o = this.poss, d = 1 - o, op = this.picks[o], dp = this.picks[d];
    if (op.sp === 'punt') return this.doPunt();
    if (op.sp === 'fg') return this.doFG();
    const playId = this.teams[o].pb[op.slot];
    this.matched = dp.slot === op.slot;
    this.setupPlay(PLAYS[playId], this.matched);
    this.phase = 'pre'; this.preT = 0.7; this.preWait = 0; this.snapReq = false;
    if (this.matched) { this.setMsg('BLITZ!', 'Defense called ' + PLAYS[playId].name, 1.0); this.sfx('blitz'); }
  }

  // ---------- play setup ----------
  setupFormationPreview() {
    const pb = this.teams[this.poss].pb;
    this.setupPlay(PLAYS[pb[0]], false, true);
  }
  setupPlay(play, match, preview) {
    const o = this.poss, d = 1 - o, Lo = lineup(this.teams[o]), Ld = lineup(this.teams[d]);
    const los = this.x, cy = clamp(this.ballY, CY - 7, CY + 7), F = FORMS[play.form];
    const A = [];
    const mk = (k, team, p, x, y) => {
      const a = { k, team, off: team === o, p, x, y: clamp(y, 1, FW - 1), vx: 0, vy: 0, eng: null, shed: 0, shedCD: 0, down: 0, dive: 0, wi: 0, face: team === o ? 1 : -1, anim: 0, mash: [] };
      a.x0 = a.x; a.y0 = a.y; a.sgn = a.y0 >= cy ? 1 : -1; a.touched = false; a.assign = null; A.push(a); return a;
    };
    mk('QB', o, Lo.QB[0], los + F.QB[0], cy + F.QB[1]);
    mk('RB', o, Lo.RB[0], los + F.RB[0], cy + F.RB[1]);
    mk('WR1', o, Lo.WR[0], los + F.WR1[0], cy + F.WR1[1]);
    mk('WR2', o, Lo.WR[1], los + F.WR2[0], cy + F.WR2[1]);
    mk('TE', o, Lo.TE[0], los + F.TE[0], cy + F.TE[1]);
    mk('WR3', o, Lo.WR[2], los + F.WR3[0], cy + F.WR3[1]);
    OLS.forEach((k, i) => mk(k, o, Lo.OL[i], los + OL_POS[i][0], cy + OL_POS[i][1]));
    // 4-3 defence: CBs on the two widest receivers, LB3 on the TE, S on the other inside receiver, S2 deep
    const recs = A.filter(a => ['WR1', 'WR2', 'WR3', 'TE'].includes(a.k)).sort((a, b) => a.y - b.y);
    const left = recs[0], right = recs[recs.length - 1], mids = recs.slice(1, -1);
    const teMid = mids.find(r => r.k === 'TE') || mids[1], other = mids.find(r => r !== teMid);
    const blitzGap = match ? 0.5 : 1.6;
    [-5.6, -1.9, 1.9, 5.6].forEach((dy, i) => mk(DLS[i], d, Ld.DL[i], los + blitzGap, cy + dy));
    mk('LB1', d, Ld.LB[0], los + 4.5, cy - 4.5);
    mk('LB2', d, Ld.LB[1], los + 4.8, cy);
    mk('LB3', d, Ld.LB[2], los + 4.5, cy + 4.5);
    mk('CB1', d, Ld.CB[0], los + 6, left.y);
    mk('CB2', d, Ld.CB[1], los + 6, right.y);
    mk('S', d, Ld.S[0], los + 8, other.y);
    mk('S2', d, Ld.S[1], los + 14, cy);
    const g = k => A.find(a => a.k === k);
    g('CB1').man = left; g('CB2').man = right; g('S').man = other; g('LB3').man = teMid; g('LB1').man = g('RB');
    // routes / assignments
    for (const k of ELIG) {
      const a = g(k);
      if (play.kind === 'pass') a.route = ROUTES[play.routes[k]];
      else a.route = ROUTES.block;
      a.rname = play.kind === 'pass' ? play.routes[k] : 'block';
    }
    this.actors = A;
    const hole = play.kind === 'run' ? (play.path.find(w => w[0] >= 0) || play.path[play.path.length - 1])[1] : 0;
    this.play = { play, match, t: 0, los, cy, holeY: cy + hole, fdx: Math.min(100, los + this.togo), thrown: false, handed: play.kind === 'pass' || play.who === 'QB', crossed: false, ended: false, carrier: g('QB'), passer: g('QB'), readT: 0.9 + rng() * 0.7, nextRead: 0, scramble: false, preview };
    const elig = ELIG.map(k => g(k));
    const pri = play.primary ? elig.findIndex(a => a.k === play.primary) : 0;
    this.target = [pri < 0 ? 0 : pri, pri < 0 ? 0 : pri];
    this.ball = { x: g('QB').x, y: g('QB').y, z: 0.8, s: 0 };
    if (play.kind === 'run') { // blocking assignments: man up the D-line, spare lineman + TE + lead blocker climb to the linebackers
      const free = OLS.map(g), holeY = this.play.holeY;
      for (const dl of DLS.map(g)) { let bi = 0, bd = 1e9; free.forEach((o, i) => { const dd = Math.abs(o.y - dl.y); if (dd < bd) { bd = dd; bi = i; } }); free.splice(bi, 1)[0].assign = dl; }
      // second level: pair linebackers (and the safety on outside runs) with the closest free blocker
      const outside = Math.abs(holeY - cy) >= 8;
      const pool = free.concat([g('TE'), play.who !== 'QB' ? g('WR3') : g('RB')]).filter(Boolean);
      if (play.form !== 'I-Form' && play.who !== 'QB') pool.pop(); // a split-out slot receiver blocks his DB instead
      const targets = ['LB1', 'LB2', 'LB3'].map(g).concat(outside ? [g('S')] : []);
      while (pool.length && targets.length) {
        let bi = 0, bj = 0, bd = 1e9;
        pool.forEach((b, i) => targets.forEach((d, j) => { const dd = dist(b, d) + Math.abs(d.y - holeY) * 0.1; if (dd < bd) { bd = dd; bi = i; bj = j; } }));
        pool.splice(bi, 1)[0].assign = targets.splice(bj, 1)[0];
      }
      for (const w of ['WR1', 'WR2', 'WR3']) { const r = g(w); if (!r.assign) r.assign = A.find(x => !x.off && x.man === r) || null; }
    }
    if (match) for (const a of A) if (!a.off) { a.noBlock = DLS.includes(a.k) || (a.k === 'LB1'); a.boost = 1.18; }
    // pick a sensible default defender for human defenders
    for (const t of [0, 1]) if (t === d) this.userDef[t] = 'LB1';
  }
  get(k) { return this.actors.find(a => a.k === k); }
  // team 0 drives to the right in odd quarters; ends switch every quarter
  attacksRight(team) { return (this.quarter % 2 === 1) === (team === 0); }
  flipped() { return !this.attacksRight(this.poss); }
  speed(a) { let s = 5.6 + a.p.spd * 0.035; if (a.boost) s *= a.boost; if (a === this.play.carrier) s *= 0.96; if (this.weather === 'snow') s *= 0.93; return s; }

  // which actor does a human on `team` control right now?
  controlled(team) {
    const P = this.play; if (!P) return null;
    const car = P.carrier;
    if (car && car.team === team && this.ball.s === 0) {
      if (!P.handed) return P.play.kind === 'run' && P.play.who === 'RB' ? null : car;
      return car;
    }
    if (this.ball.s === 1 && team === this.poss) return this.eligibles()[this.target[team]];
    if (team !== this.poss) return this.get(this.userDef[team]);
    return null;
  }
  eligibles() { return ELIG.map(k => this.get(k)); }
  isHuman(t) { return this.ctrl[t] !== 'cpu'; }

  // ---------- one physics step ----------
  step(dt) {
    const P = this.play; P.t += dt;
    this.clock = Math.max(0, this.clock - dt);
    const o = this.poss, d = 1 - o, A = this.actors;
    for (const a of A) { if (a.down > 0) a.down -= dt; if (a.shedCD > 0) a.shedCD -= dt; if (a.dive > 0) a.dive -= dt; a.tx = a.x; a.ty = a.y; a.mult = 1; a.hold = false; }
    // human button handling
    for (const t of [0, 1]) {
      if (!this.isHuman(t)) continue;
      const inp = this.inputs[t];
      if (t === o && P.carrier.k === 'QB' && P.carrier.off && !P.thrown && P.play.kind === 'pass' && !P.crossed && this.ball.s === 0) {
        if (inp.bp) { this.target[t] = (this.target[t] + inp.bp) % ELIG.length; this.sfx('tick'); }
        if (inp.tap >= 0 && P.t > 0.2) { const el = this.eligibles(); const i = el.indexOf(A[inp.tap]); if (i >= 0) { this.target[t] = i; this.throwTo(el[i]); } }
        else if (inp.ap && P.t > 0.35) this.throwTo(this.eligibles()[this.target[t]]);
      } else if (t === d && this.ball.s !== 2 && !(P.carrier.team === d)) {
        if (inp.bp) { // switch to defender closest to the ball
          let best = null, bd = 1e9; for (const a of A) if (!a.off) { const dd = Math.hypot(a.x - this.ball.x, a.y - this.ball.y); if (dd < bd) { bd = dd; best = a; } }
          if (best) this.userDef[t] = best.k; this.sfx('tick');
        }
        const me = this.get(this.userDef[t]);
        if (inp.ap && me) {
          if (me.eng) { me.shed -= 0.3 * inp.ap; }
          else if (me.dive <= 0 && me.down <= 0) { me.dive = 0.38; this.sfx('tick'); }
        }
      }
      // break-tackle mashing for whoever carries
      if (P.carrier.team === t && inp.ap) for (let i = 0; i < inp.ap; i++) P.carrier.mash.push(P.t);
    }
    if (this.phase !== 'live') return;
    // AI for everyone
    for (const a of A) a.off ? this.aiOff(a, dt) : this.aiDef(a, dt);
    // human steering overrides
    for (const t of [0, 1]) {
      if (!this.isHuman(t)) continue;
      const me = this.controlled(t); if (!me || me.down > 0) continue;
      const inp = this.inputs[t], m = Math.hypot(inp.ax, inp.ay);
      const fl = this.flipped() ? -1 : 1;
      if (m > 0.2) { me.tx = me.x + fl * inp.ax / Math.max(1, m) * 3; me.ty = me.y + fl * inp.ay / Math.max(1, m) * 3; me.mult = 1; me.touched = true; continue; }
      // no stick input: your ball carrier stands still; the QB still takes his drop; a receiver
      // tracking a pass keeps going to the ball; a defender plays on his own until you move him
      const qbDrop = me.k === 'QB' && me.off && !P.thrown && P.play.kind === 'pass' && !P.crossed;
      if (me === P.carrier && this.ball.s === 0 && !qbDrop) { me.tx = me.x; me.ty = me.y; }
      else if (qbDrop && me.touched) { me.tx = me.x; me.ty = me.y; }
      else if (!me.off && me !== P.carrier && me.touched) { me.tx = me.x; me.ty = me.y; }
    }
    // blocking engagement
    this.blocking(dt);
    // integrate
    for (const a of A) {
      if (a.down > 0) { a.vx *= 0.8; a.vy *= 0.8; }
      else {
        let dx = a.tx - a.x, dy = a.ty - a.y, dd = Math.hypot(dx, dy);
        let sp = this.speed(a) * a.mult; if (a.eng) sp *= 0.15; if (a.dive > 0) sp *= 1.55;
        const arrive = Math.min(1, dd / 0.6);
        const dvx = dd > 0.05 ? dx / dd * sp * arrive : 0, dvy = dd > 0.05 ? dy / dd * sp * arrive : 0;
        const k = Math.min(1, dt * (a.dive > 0 ? 14 : 8));
        a.vx += (dvx - a.vx) * k; a.vy += (dvy - a.vy) * k;
      }
      a.x += a.vx * dt; a.y += a.vy * dt;
      if (Math.abs(a.vx) > 0.3) a.face = a.vx > 0 ? 1 : -1;
      a.anim += Math.hypot(a.vx, a.vy) * dt;
      if (a !== P.carrier) a.y = clamp(a.y, -1, FW + 1);
    }
    // keep bodies from stacking
    for (let i = 0; i < A.length; i++) for (let j = i + 1; j < A.length; j++) {
      const a = A[i], b = A[j]; const dx = b.x - a.x, dy = b.y - a.y, dd = Math.hypot(dx, dy);
      if (dd < 0.7 && dd > 0.001 && a.eng !== b) { const push = (0.7 - dd) / 2; a.x -= dx / dd * push; a.y -= dy / dd * push; b.x += dx / dd * push; b.y += dy / dd * push; }
    }
    // ball follow / flight
    const B = this.ball;
    if (B.s === 0) { B.x = P.carrier.x + 0.3 * P.carrier.face; B.y = P.carrier.y; B.z = 0.8; }
    else if (B.s === 1) {
      B.t += dt; const f = Math.min(1, B.t / B.T);
      B.x = B.fx + (B.lx - B.fx) * f; B.y = B.fy + (B.ly - B.fy) * f; B.z = 0.8 + Math.sin(f * Math.PI) * B.h;
      if (f >= 1) this.resolveCatch();
    }
    if (P.ended) return;
    this.handoff();
    this.checkCarrier(dt);
    if (P.t > 14) this.endPlay({ type: 'tackle', spot: P.carrier.x });
  }

  handoff() {
    const P = this.play; if (P.handed) return;
    const rb = this.get('RB'), qb = this.get('QB');
    if (P.t >= 0.45 + (P.play.delay || 0) || dist(rb, qb) < 0.9 && P.t > 0.25) {
      P.handed = true; P.carrier = rb; this.sfx('tick');
    }
  }
  throwTo(r) {
    const P = this.play, qb = P.carrier; if (P.thrown || !r) return;
    const thr = qb.p.thr, bs = 19 + thr * 0.07;
    let lx = r.x, ly = r.y, T = 0;
    for (let i = 0; i < 3; i++) { T = Math.hypot(lx - qb.x, ly - qb.y) / bs + 0.12; lx = r.x + r.vx * T; ly = r.y + r.vy * T; }
    // accuracy: rating, distance, pressure
    let pressure = 0; for (const a of this.actors) if (!a.off && dist(a, qb) < 2.2) pressure++;
    const err = ((100 - thr) / 100) * (0.6 + Math.hypot(lx - qb.x, ly - qb.y) * 0.035) + pressure * 0.7 + (Math.hypot(qb.vx, qb.vy) > 3 ? 0.5 : 0);
    const ang = rng() * Math.PI * 2, mag = Math.abs(rng.norm(0, err));
    lx += Math.cos(ang) * mag; ly += Math.sin(ang) * mag;
    const B = this.ball; Object.assign(B, { s: 1, fx: qb.x, fy: qb.y, lx, ly, t: 0, T, h: Math.min(6, T * 3.2), tgt: r });
    P.thrown = true; P.throwSpotX = qb.x; P.carrier = r; P.intended = r;
    this.stat(qb, 'pa', 1);
    this.sfx('throw');
  }
  resolveCatch() {
    const P = this.play, B = this.ball, pt = { x: B.lx, y: B.ly };
    let r = B.tgt, dr = dist(r, pt);
    if (dr > 1.6) { for (const e of this.eligibles()) { const de = dist(e, pt); if (de < dr) { dr = de; r = e; } } }
    let df = null, dd = 1e9;
    for (const a of this.actors) if (!a.off && a.down <= 0) { const x = dist(a, pt); if (x < dd) { dd = x; df = a; } }
    const qb = P.passer;
    if (pt.y < 0 || pt.y > FW || pt.x > 110) return this.endPlay({ type: 'inc' });
    let outcome = 'inc';
    if (dr <= 1.6) {
      const base = clamp(0.52 + r.p.hnd * 0.0045 - (dr > 0.9 ? 0.18 : 0) - (this.weather === 'rain' ? 0.07 : 0), 0.3, 0.97);
      if (dd < 1.4) {
        const pInt = clamp(0.1 + (df.p.cov - r.p.hnd) * 0.004 + (P.match ? 0.1 : 0), 0.04, 0.35);
        const pBrk = clamp(0.24 + (df.p.cov - r.p.hnd) * 0.004 + (P.match ? 0.08 : 0), 0.08, 0.5);
        const x = rng(); outcome = x < pInt ? 'int' : x < pInt + pBrk ? 'inc' : rng() < base * 0.92 ? 'catch' : 'inc';
      } else outcome = rng() < base ? 'catch' : 'inc';
    } else if (dd < 1.3) outcome = rng() < 0.3 + df.p.cov * 0.002 ? 'int' : 'inc';
    if (outcome === 'catch') {
      B.s = 0; P.carrier = r; P.caught = { r, x: r.x }; this.stat(qb, 'pc', 1); this.stat(r, 'rec', 1); this.sfx('catch');
      this.target[this.poss] = this.eligibles().indexOf(r);
    } else if (outcome === 'int') {
      B.s = 0; P.carrier = df; P.intBy = df; df.face = -1; this.stat(qb, 'pint', 1); this.stat(df, 'int', 1); this.sfx('int');
      for (const t of [0, 1]) if (t !== this.poss) this.userDef[t] = df.k;
      this.setMsg('INTERCEPTED!', '', 1.2);
    } else this.endPlay({ type: 'inc' });
  }
  checkCarrier(dt) {
    const P = this.play, c = P.carrier, B = this.ball; if (B.s !== 0 || P.ended) return;
    const offCar = c.off;
    if (offCar && c.x > P.los + 0.3) P.crossed = true;
    // scores / boundaries
    if (offCar && c.x >= 100) return this.endPlay({ type: 'td', spot: 100 });
    if (!offCar && c.x <= 0) return this.endPlay({ type: 'deftd' });
    if (c.y < 0 || c.y > FW) return this.endPlay({ type: offCar ? 'oob' : 'intend', spot: c.x });
    // tackles
    const mashes = c.mash.filter(t => t > P.t - 1).length;
    for (const a of this.actors) {
      if (a.off === offCar || a.down > 0 || a.eng) continue;
      const r = a.dive > 0 ? 1.3 : 0.95; if (dist(a, c) > r) continue;
      a.tkT = (a.tkT || 0) - dt; if (a.tkT > 0) continue; a.tkT = 0.18;
      const sackish = c.k === 'QB' && !P.thrown && offCar && c.x < P.los;
      let p = 0.56 + (a.p.tkl - c.p.str) * 0.006 + (a.dive > 0 ? 0.15 : 0) - Math.min(6, mashes) * 0.055 + (P.match ? 0.15 : 0) + (sackish ? (P.match ? 0.2 : -0.05) : 0);
      if (!offCar) p += 0.15;
      if (rng() < clamp(p, 0.1, 0.96)) {
        this.stat(a, 'tk', 1);
        if (sackish) { this.stat(a, 'sk', 1); return this.endPlay({ type: 'sack', spot: c.x }); }
        if (!offCar) return this.endPlay({ type: 'intend', spot: c.x });
        return this.endPlay({ type: 'tackle', spot: c.x });
      } else { a.down = 0.75; a.dive = 0; this.sfx('bump'); }
    }
  }

  blocking(dt) {
    const A = this.actors, P = this.play;
    for (const b of A) {
      if (b.eng) { // engaged pair
        const dfn = b.off ? b.eng : b;
        if (!dfn.off) { dfn.shed -= dt; if (dfn.shed <= 0 || P.carrier === dfn.eng || this.ball.s === 1 && P.t > 0) { const bl = dfn.eng; if (bl) bl.eng = null; dfn.eng = null; dfn.shedCD = 1.1; } }
        continue;
      }
    }
    for (const b of A) {
      if (!b.off || b.eng || b === P.carrier || !b.blocker) continue;
      const mine = b.assign && !b.assign.eng && b.assign.down <= 0 && b.assign !== P.carrier ? b.assign : null;
      for (const dfn of A) {
        if (dfn.off || dfn.eng || dfn.noBlock || dfn.shedCD > 0 || dfn.down > 0 || dfn === P.carrier) continue;
        if (mine && dfn !== mine) continue;
        if (dist(b, dfn) < 1.15) {
          const ratio = (b.p.blk * 1.1) / (dfn.p.str * 0.6 + dfn.p.spd * 0.4);
          dfn.shed = clamp((3.0 + rng() * 2.8) * ratio, 1.6, 7) * (P.play.kind === 'run' ? 1.25 : 1);
          b.eng = dfn; dfn.eng = b; break;
        }
      }
    }
  }

  // ---------- offense AI ----------
  aiOff(a, dt) {
    const P = this.play, play = P.play, los = P.los, B = this.ball;
    a.blocker = false;
    if (a === P.carrier && B.s === 0 && P.handed && !(a.k === 'QB' && play.kind === 'pass' && !P.thrown && !P.scramble)) {
      return this.aiRunner(a, play.kind === 'run' && !P.caught && a.k === play.who);
    }
    if (a.k === 'QB') {
      if (play.kind === 'run' && play.who === 'QB') return this.aiRunner(a, true);
      if (play.kind === 'run' && !P.handed) { const rb = this.get('RB'); a.tx = rb.x; a.ty = rb.y; a.mult = 0.6; return; }
      if (play.kind === 'run') { a.tx = a.x0 - 2; a.ty = a.y0 + (play.path[1][1] > 0 ? -4 : 4); a.mult = 0.5; return; }
      if (P.thrown) { a.tx = a.x; a.ty = a.y; return; }
      // dropback
      const drop = a.x0 < los - 3 ? los - 6.5 : los - 7;
      if (P.t < 0.9) { a.tx = drop; a.ty = a.y0; a.mult = 0.8; if (play.pa && P.t < 0.4) { a.tx = a.x0; } }
      else { a.tx = a.x; a.ty = a.y; }
      if (!this.isHuman(a.team) && P.t > 0.3) this.cpuQB(a);
      return;
    }
    if (OLS.includes(a.k)) { a.blocker = true; return this.aiBlock(a); }
    if (play.kind === 'run' && play.who === a.k && !P.handed) return this.aiRunner(a, true);
    // eligible receivers
    if (B.s === 1 && a === B.tgt) { a.tx = B.lx; a.ty = B.ly; return; }
    if (a.route === ROUTES.block || !a.route) {
      a.blocker = true;
      if (play.kind === 'run' && a.k === 'RB' && play.who === 'QB') { a.tx = los + 2; a.ty = a.y0 + 1; return; } // fake dive
      return this.aiBlock(a);
    }
    if (play.kind === 'run') return;
    this.runRoute(a, dt);
    if (B.s === 0 && P.carrier !== a && (P.carrier.k !== 'QB' || P.crossed)) { a.blocker = true; this.aiBlock(a); }
  }
  runRoute(a) {
    const W = a.route.w;
    if (a.wi < W.length) {
      const w = W[a.wi], tx = a.x0 + w[0], ty = a.y0 + w[1] * a.sgn;
      a.tx = tx; a.ty = ty; if (Math.hypot(tx - a.x, ty - a.y) < 0.7) a.wi++;
      if (a.k === 'RB' && this.play.play.pa && this.play.t < 0.5) { a.tx = this.play.los; a.ty = a.y0; }
    } else if (a.route.cont) {
      const p0 = W.length > 1 ? W[W.length - 2] : [0, 0], p1 = W[W.length - 1];
      const dx = p1[0] - p0[0], dy = (p1[1] - p0[1]) * a.sgn, dd = Math.hypot(dx, dy) || 1;
      a.tx = a.x + dx / dd * 3; a.ty = a.y + dy / dd * 3;
      if (a.ty < 2 || a.ty > FW - 2) a.ty = a.y;
    } else { // settle and find a little space
      let nx = 0, ny = 0; for (const d of this.actors) if (!d.off) { const dd = dist(a, d); if (dd < 4) { nx += (a.x - d.x) / (dd + 0.1); ny += (a.y - d.y) / (dd + 0.1); } }
      a.tx = a.x + clamp(ny, -1, 1) * 0 + 0; a.ty = clamp(a.y + clamp(ny, -1.5, 1.5), 2, FW - 2); a.mult = 0.35;
    }
  }
  aiBlock(a) {
    const P = this.play;
    const runBlock = P.play.kind === 'run' && !P.caught;
    if (a.eng) {
      const d = a.eng;
      if (runBlock) { const s = d.y >= P.holeY ? 1 : -1; a.tx = d.x - 0.7; a.ty = d.y - s * 0.7; return; } // seal him off the hole
      const prot = P.carrier; const dx = d.x - prot.x, dy = d.y - prot.y, dd = Math.hypot(dx, dy) || 1; a.tx = d.x - dx / dd * 0.8; a.ty = d.y - dy / dd * 0.8; return;
    }
    if (runBlock && a.assign && !a.assign.eng && a.assign.down <= 0 && !a.assign.noBlock) { // go get your man, from the hole side
      const d = a.assign, s = d.y >= P.holeY ? 1 : -1; a.tx = d.x - 0.6; a.ty = d.y - s * 0.6; return;
    }
    // nearest threatening defender not already engaged (on runs, the ones closest to the hole first)
    let best = null, bd = 1e9;
    for (const d of this.actors) if (!d.off && !d.eng && d.down <= 0) {
      const dd = dist(a, d) + (d.x < a.x - 1 ? 6 : 0) + Math.abs(d.x - P.carrier.x) * 0.15 + (runBlock ? Math.abs(d.y - P.holeY) * 0.12 : 0);
      if (dd < bd) { bd = dd; best = d; }
    }
    if (!best || bd > 9) { a.tx = a.x + 1; a.ty = a.y; a.mult = 0.4; return; }
    const prot = P.carrier, dx = best.x - prot.x, dy = best.y - prot.y, dd = Math.hypot(dx, dy) || 1;
    a.tx = best.x - dx / dd * 0.7; a.ty = best.y - dy / dd * 0.7;
  }
  aiRunner(a, followPath) {
    const P = this.play, play = P.play;
    if (followPath && play.path) {
      if (P.t < (play.delay || 0) && a.k === 'RB') { a.tx = a.x; a.ty = a.y; return; }
      a.wi = a.wi || 0;
      const path = play.path;
      if (a.pw === undefined) a.pw = 0;
      if (a.pw < path.length) {
        const w = path[a.pw], tx = P.los + w[0], ty = P.cy + w[1];
        a.tx = tx; a.ty = clamp(ty, 1.5, FW - 1.5);
        if (Math.hypot(tx - a.x, a.ty - a.y) < 1) a.pw++;
        // bail off the path if someone is right in front
        let threat = false; for (const d of this.actors) if (!d.off && !d.eng && d.down <= 0 && d.x > a.x - 0.5 && dist(a, d) < 2.4) threat = true;
        if (!threat || a.pw === 0) return;
      }
    }
    // open-field running: forward + avoid defenders
    let fx = 1, fy = 0;
    for (const d of this.actors) {
      if (d.off === a.off || d.down > 0) continue;
      const dx = a.x - d.x, dy = a.y - d.y, dd = Math.hypot(dx, dy);
      if (dd < 5 && (d.x > a.x - 1 || !a.off)) { const w = (5 - dd) / 5; fy += (dy / (dd + 0.01)) * w * 1.6; fx -= w * 0.3; }
    }
    if (!a.off) fx = -1; // INT return heads the other way
    if (a.y < 4) fy += 0.8; if (a.y > FW - 4) fy -= 0.8;
    const m = Math.hypot(fx, fy) || 1; a.tx = a.x + fx / m * 3; a.ty = a.y + fy / m * 3;
  }
  cpuQB(qb) {
    const P = this.play; if (P.thrown || P.scramble) return;
    if (P.t < P.readT) return;
    if (P.t < P.nextRead) return; P.nextRead = P.t + 0.18;
    let pressure = 99; for (const d of this.actors) if (!d.off) pressure = Math.min(pressure, dist(d, qb));
    let best = null, bs = -1e9;
    for (const r of this.eligibles()) {
      if (r.route === ROUTES.block) continue;
      let open = 99; for (const d of this.actors) if (!d.off && d.down <= 0) open = Math.min(open, dist(d, r));
      const s = Math.min(open, 6) + (r.x - P.los) * 0.05 + (P.play.primary === r.k ? 0.6 : 0) - (r.x < P.los && this.togo > 5 ? 1 : 0);
      r._open = open; if (s > bs) { bs = s; best = r; }
    }
    if (!best) return;
    if (best._open > 2.8 || P.t > 3.0 || (pressure < 2.4 && best._open > 1.0)) this.throwTo(best);
    else if (pressure < 1.6 && P.t > 2.0) { P.scramble = true; }
  }

  // ---------- defense AI ----------
  aiDef(a) {
    const P = this.play, B = this.ball, play = P.play;
    if (a === P.carrier && B.s === 0) return this.aiRunner(a, false);
    if (a.eng) {
      const c = P.carrier;
      if (play.kind === 'run' && !P.caught) { const s = a.y >= P.holeY ? 1 : -1; a.tx = a.x + 0.6; a.ty = a.y + s * 2; return; } // being driven off the hole
      a.tx = c.x; a.ty = c.y; return;
    }
    const c = P.carrier;
    // ball in the air: break on it
    if (B.s === 1) {
      const dl = Math.hypot(a.x - B.lx, a.y - B.ly);
      if (dl < 9 || a.man === B.tgt) { a.tx = B.lx; a.ty = B.ly; a.mult = 0.95 + a.p.cov / 1000; return; }
      a.tx = B.lx; a.ty = B.ly; a.mult = 0.7; return;
    }
    const runnerLoose = P.handed && (play.kind === 'run' || P.caught || P.crossed || P.scramble || P.intBy);
    if (P.intBy) { // offense chasing an interception: the defenders block
      let best = null, bd = 1e9; for (const o of this.actors) if (o.off && o.down <= 0) { const dd = dist(o, c); if (dd < bd) { bd = dd; best = o; } }
      if (best) { a.tx = best.x; a.ty = best.y; } return;
    }
    if (play.kind === 'run' && !P.handed && !P.match && !DLS.includes(a.k)) { // read step: linebackers and DBs fill toward the hole
      a.tx = P.los + (a.k.startsWith('LB') ? 3.5 : 7); a.ty = a.y + (P.holeY - a.y) * 0.3; a.mult = 0.35; return;
    }
    if (runnerLoose || (play.kind === 'run' && !P.handed)) { this.pursue(a, c, 0.85); if (a.x > c.x + 4) a.mult = 1.05; return; } // take good angles, deep help comes downhill
    // pass play, ball held by QB
    const qb = this.get('QB');
    if (DLS.includes(a.k)) { this.pursue(a, qb, 0.0); if (!P.match) a.mult = 0.9; return; }
    if (a.k === 'S2') { // deep middle help on the deepest route
      let deep = null; for (const e of this.eligibles()) if (e.route !== ROUTES.block && (!deep || e.x > deep.x)) deep = e;
      a.tx = Math.max(deep ? deep.x + 5 : 0, P.los + 13); a.ty = deep ? deep.y * 0.6 + P.cy * 0.4 : P.cy; a.mult = 0.85; return;
    }
    if (a.k === 'LB1' && P.match) return this.pursue(a, qb, 0.0);
    if (a.k === 'LB2') {
      if (P.t > 3.8) return this.pursue(a, qb, 0);
      a.tx = P.los + 6; a.ty = clamp(qb.y + (P.cy - qb.y) * 0.3, 4, FW - 4); a.mult = 0.6; return;
    }
    if (a.man) {
      const r = a.man;
      if (r.route === ROUTES.block) { // nobody to cover: help deep / rush
        if (a.k === 'LB1') return this.pursue(a, qb, 0);
        let deep = null; for (const e of this.eligibles()) if (e.route !== ROUTES.block && (!deep || e.x > deep.x)) deep = e;
        if (deep) { a.tx = Math.max(deep.x + 4, P.los + 10); a.ty = deep.y; a.mult = 0.8; } return;
      }
      const lag = P.match ? 0.15 : 0.3 + (100 - a.p.cov) / 250;
      const cushion = P.match ? 0.3 : (a.k === 'S' ? 2 : a.k === 'LB3' ? 1 : 1.2);
      a.tx = r.x + r.vx * lag + (r.x < a.x0 - 1 ? 0 : cushion); a.ty = r.y + r.vy * lag;
      a.mult = (P.match ? 1.1 : 0.97) + a.p.cov / 1200;
    }
  }
  pursue(a, c, lead) {
    lead = lead === undefined ? 0.45 : lead;
    const sp = this.speed(a), dd = dist(a, c), t = Math.min(1.2, dd / sp) * lead;
    a.tx = c.x + c.vx * t; a.ty = c.y + c.vy * t;
  }

  // ---------- results ----------
  endPlay(r) {
    const P = this.play; if (P.ended) return; P.ended = true;
    const o = this.poss, d = 1 - o, B = this.ball;
    B.s = 2; this.phase = 'dead'; this.deadT = 1.7;
    const c = P.carrier, los = P.los;
    let text = '', sub = '';
    const gain = r.spot !== undefined ? Math.round(r.spot - los) : 0;
    // stats for the play
    const isRun = P.play.kind === 'run' || (P.carrier.k === 'QB' && !P.thrown);
    const credit = (yds, td) => {
      if (P.caught) { this.stat(P.passer, 'py', yds); this.stat(P.caught.r, 'rcy', yds); if (td) { this.stat(P.passer, 'ptd', 1); this.stat(P.caught.r, 'rctd', 1); } }
      else if (isRun && r.type !== 'sack') { this.stat(c, 'ra', 1); this.stat(c, 'ry', yds); if (td) this.stat(c, 'rtd', 1); }
    };
    let clockRun = true, next;
    if (r.type === 'td') {
      credit(Math.round(100 - los), true);
      this.score[o] += 6; text = 'TOUCHDOWN!'; sub = this.teams[o].ab + ' ' + (P.caught ? P.caught.r.p.last + ' catch' : c.p.last + ' run');
      clockRun = false; this.sfx('td'); next = () => this.afterScore(o, true);
    } else if (r.type === 'deftd') {
      this.score[d] += 6; text = 'PICK SIX!'; sub = c.p.last + ' takes it back';
      if (P.intBy) this.stat(P.intBy, 'dtd', 1);
      clockRun = false; this.sfx('td'); next = () => this.afterScore(d, true);
    } else if (r.type === 'intend') {
      const nx = 100 - clamp(r.spot, 0.5, 99.5);
      text = 'INTERCEPTED'; sub = this.teams[d].ab + ' ball on the ' + this.yardText(nx);
      clockRun = false; next = () => this.changePoss(nx);
    } else if (r.type === 'inc') {
      text = 'Incomplete'; clockRun = false; next = () => this.advance(los, 'inc');
    } else {
      const spot = r.spot;
      credit(gain, false);
      if (r.type === 'sack') { text = 'SACK!'; sub = 'Loss of ' + Math.abs(gain); this.stat(P.passer, 'sky', 1); this.sfx('sack'); }
      else if (r.type === 'oob') { text = gain >= 0 ? 'Gain of ' + gain : 'Loss of ' + -gain; sub = 'Out of bounds'; clockRun = false; }
      else text = gain > 0 ? 'Gain of ' + gain : gain === 0 ? 'No gain' : 'Loss of ' + -gain;
      if (spot >= P.fdx && r.type !== 'sack') sub = 'First down!';
      if (P.match && (r.type === 'sack' || gain <= 0)) sub = 'Called it! ' + sub;
      if (spot <= 0) { text = 'SAFETY!'; this.score[d] += 2; next = () => this.changePoss(35); this.sfx('sack'); }
      else next = () => this.advance(spot, r.type);
      if (r.type === 'tackle') this.sfx('tackle');
    }
    if (clockRun && !P.preview) { P.runoff = 16; }
    this.sfx('whistle');
    if (r.type !== 'td' && r.type !== 'deftd' && (gain >= 15 || r.type === 'intend')) this.sfx('cheer');
    this.setMsg(text, sub, 1.7);
    this.after = () => { const nn = next; if (P.runoff) this.clock = Math.max(0, this.clock - P.runoff); this.ballY = clamp(P.carrier.y, CY - 7, CY + 7); nn(); };
  }
  advance(spot, type) {
    const P = this.play;
    if (spot >= P.fdx) {
      this.x = spot; this.down = 1; this.togo = Math.min(10, Math.ceil(100 - spot)); if (type !== 'inc') this.flash = 'First down!';
    } else {
      this.x = spot; this.down++; this.togo = Math.max(1, Math.round((P.fdx - spot) * 10) / 10);
      if (this.down > 4) { this.setMsg('Turnover on downs', '', 1.4); return this.changePoss(100 - spot, true); }
    }
    this.togo = Math.max(1, Math.round(this.togo));
    this.x = Math.round(spot * 2) / 2;
    this.nextSnap();
  }
  changePoss(nx, keepMsg) {
    this.poss = 1 - this.poss; this.x = clamp(nx, 1, 99); this.down = 1; this.togo = Math.min(10, Math.ceil(100 - this.x)); this.ballY = CY;
    if (keepMsg) { this.phase = 'dead'; this.deadT = 1.4; this.after = () => this.nextSnap(); this.setupFormationPreview(); }
    else this.nextSnap();
  }
  afterScore(team, td) {
    if (td) { const k = lineup(this.teams[team]).K[0]; if (rng() < 0.92 + k.kck * 0.0007) this.score[team] += 1; }
    if (this.quarter > 4) return this.endGame();
    this.checkClockThen(() => this.kickoffTo(1 - team, 'Kickoff'));
  }
  nextSnap() { this.checkClockThen(() => { this.startCall(); }); }
  checkClockThen(fn) {
    if (this.clock > 0) return fn();
    this.sfx('buzzer');
    // quarter over
    if (this.quarter === 2) { this.quarter = 3; this.clock = this.qlen; this.setMsg('Halftime', '', 1.5); return this.kickoffTo(1 - this.recvFirst, 'Second half'); }
    if (this.quarter < 4) { this.quarter++; this.clock = this.qlen; this.setMsg('End of Q' + (this.quarter - 1), 'Teams switch ends', 1.4); return fn(); }
    if (this.score[0] !== this.score[1] || (!this.playoff && this.quarter >= 5)) return this.endGame();
    // overtime: sudden death
    this.quarter++; this.clock = this.qlen;
    this.setMsg('Overtime', 'Next score wins', 1.5);
    return this.kickoffTo(rng() < 0.5 ? 0 : 1, 'Overtime');
  }
  doPunt() {
    const o = this.poss, k = lineup(this.teams[o]).K[0];
    const net = Math.round(rng.norm(34 + k.kck * 0.1, 5)); this.sfx('kick');
    const land = this.x + net; const nx = land >= 100 ? 20 : 100 - land;
    this.clock = Math.max(0, this.clock - 12);
    this.phase = 'dead'; this.deadT = 1.6;
    this.setMsg('Punt', net + ' yards. ' + this.teams[1 - o].ab + ' ball on the ' + this.yardText(nx), 1.6);
    this.after = () => this.changePoss(nx);
  }
  doFG() {
    const o = this.poss, k = lineup(this.teams[o]).K[0], dist2 = Math.round(100 - this.x + 17);
    const p = clamp(1.08 - (dist2 - 20) * 0.014 + (k.kck - 70) * 0.004, 0.03, 0.99);
    const good = rng() < p; this.sfx('kick');
    this.clock = Math.max(0, this.clock - 6);
    this.phase = 'dead'; this.deadT = 1.6;
    this.stat(k, 'fga', 1);
    if (good) { this.score[o] += 3; this.stat(k, 'fgm', 1); this.setMsg('Field goal is GOOD', dist2 + ' yards', 1.6); this.sfx('td'); this.after = () => this.afterScore(o, false); }
    else { this.setMsg('No good', dist2 + ' yard try misses', 1.6); this.after = () => this.changePoss(Math.max(20, 100 - this.x)); }
  }
  endGame() { if (this.clock > 0) this.sfx('buzzer'); this.sfx('cheer'); this.phase = 'over'; this.msg = { t: 'FINAL', s: this.teams[0].ab + ' ' + this.score[0] + '  ' + this.teams[1].ab + ' ' + this.score[1], time: 99 }; this.onEnd(this); }
  stat(a, key, v) {
    if (!a || !a.p || a.p.temp) return;
    const s = this.box[a.p.id] || (this.box[a.p.id] = { team: a.team });
    s[key] = (s[key] || 0) + v;
  }

  // ---------- snapshot for rendering / network ----------
  snapshot() {
    const o = this.poss, P = this.play;
    const ctl = [this.controlled(0), this.controlled(1)];
    const tgt = P && this.ball.s === 0 && P.carrier.k === 'QB' && !P.thrown && P.play.kind === 'pass' ? this.eligibles() : null;
    const fl = this.flipped(), X = x => fl ? 100 - x : x, Y = y => fl ? FW - y : y, r2 = v => Math.round(v * 100) / 100;
    const S = {
      dir: fl ? -1 : 1,
      ph: this.phase, sc: this.score, q: this.quarter, clk: Math.ceil(this.clock), pos: o, dn: this.down, tg: this.togo, x: this.x,
      fdx: Math.min(100, this.x + this.togo),
      tm: this.teams.map(t => ({ ab: t.ab, c1: t.c1, c2: t.c2, hl: t.hl, n: t.city + ' ' + t.name })),
      a: this.actors.map(a => {
        let f = 0; if (P && P.carrier === a && this.ball.s === 0) f |= 1; if (a.down > 0) f |= 2; if (ctl[0] === a) f |= 4; if (ctl[1] === a) f |= 8;
        if (tgt) { const i = tgt.indexOf(a); if (i >= 0) { f |= 64; if (this.target[o] === i) f |= 16; } }
        if (a.dive > 0) f |= 32;
        return [r2(X(a.x)), r2(Y(a.y)), a.team, POSCODE[a.k], f, a.p.num, fl ? -a.face : a.face, Math.round(a.anim * 10) / 10];
      }),
      b: [r2(X(this.ball.x)), r2(Y(this.ball.y)), r2(this.ball.z), this.ball.s],
      msg: this.msg ? { t: this.msg.t, s: this.msg.s } : null, fx: this.fx.slice(-8),
      snapWait: this.phase === 'pre' && this.preT <= 0 && this.isHuman(o), pk: P ? P.play.kind : null,
    };
    if (this.phase === 'call') {
      S.call = { pb: this.teams[o].pb.slice(), picks: this.picks.map(p => !!p), fourth: this.down === 4, fgd: Math.round(100 - this.x + 17) };
    }
    return S;
  }
}
