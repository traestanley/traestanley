// ---------- engine.js : on-field game simulation (host-authoritative) ----------
const FW = 53.33, CY = FW / 2;
const KNEEL_RUN = 30;
const KICK_Z = 0.38; // a ball on the tee / spotted by the holder sits at the height of the kicker's toe
const POSE_CODES = ['', 'j', 'k1', 'k2', 'k3', 'kn', 'ph', 'pd', 'hh', 'sw', 'ct', 's3', 's2', 'sx', 'sq'];
// pre-snap stances: linemen in a three-point stance, backs and linebackers in a two-point crouch, receivers and corners split, the QB ready
const stanceOf = k => /^(OL|DL|TE)/.test(k) ? 's3' : /^(RB|LB|S)/.test(k) ? 's2' : /^(WR|CB)/.test(k) ? 'sx' : k === 'QB' ? 'sq' : ''; // fixed body poses sent to the renderer
const POSCODE = { QB: 0, RB: 1, WR1: 2, WR2: 3, TE: 4, OL1: 5, OL2: 6, DL1: 7, DL2: 8, LB1: 9, LB2: 10, CB1: 11, CB2: 12, S: 13, WR3: 14, OL3: 15, OL4: 16, OL5: 17, DL3: 18, DL4: 19, LB3: 20, S2: 21, K: 22, P: 23, H: 24, KR: 25 };
for (let i = 1; i <= 11; i++) { POSCODE['C' + i] = 25 + i; POSCODE['R' + i] = 36 + i; }
const ELIG = ['RB', 'WR1', 'WR2', 'TE', 'WR3'];
const COVS = ['man', 'zone', 'blitz'];
const WIDE_Y = 4.6; // outside receivers line up this far from the sideline
const DLS = ['DL1', 'DL2', 'DL3', 'DL4'], OLS = ['OL1', 'OL2', 'OL3', 'OL4', 'OL5'];
// difficulty: what changes for the CPU team when it plays a human
//  guess: how often the CPU defense guesses your play    rat: CPU player ratings +/-
//  react: how fast CPU defenders break on the ball / stick to receivers    brk: harder to break tackles for you
//  read: CPU QB (0 forces it, 1 reads the open man, 2 also rarely throws into coverage)    run: CPU runner looks for cutback lanes
//  cov: how tightly CPU defenders run with receivers in man coverage
//  edge: setting the edge and pursuit angles    help: how early a safety picks up a back running deep
const DIFF = {
  rookie: { guess: 0.10, rat: -4, cov: 0.97, react: 0.85, brk: -0.06, read: 0, run: 0, edge: 0.6, help: 0.6, shed: 1.3, dsk: 0.70, slide: 0, hot: 0.15, hotD: 2.2 },
  pro:    { guess: 0.22, rat: 2,  cov: 1.04, react: 1.0,  brk: 0.03,  read: 1, run: 1, edge: 1.0, help: 1.0, shed: 1.0, dsk: 0.60, slide: 0.3, hot: 0.3, hotD: 2.4 },
  legend: { guess: 0.35, rat: 6,  cov: 1.07, react: 1.15, brk: 0.07,  read: 2, run: 2, edge: 1.2, help: 1.3, shed: 0.75, dsk: 0.52, slide: 0.6, hot: 0.5, hotD: 2.6 },
};
const DIFF_CPU = { guess: 0.125, rat: 0, cov: 1, react: 1.0, brk: 0, read: 1, run: 1, edge: 1.0, help: 1.0, shed: 1.0, dsk: 0.60, slide: 0, hot: 0, hotD: 3.4 }; // CPU vs CPU
function newInput() { return { ax: 0, ay: 0, a: false, b: false, ap: 0, bp: 0, tap: -1, tapLob: false }; }
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

class Game {
  constructor(o) {
    this.teams = o.teams; this.ctrl = o.ctrl; this.qlen = o.qlen || 150; this.diff = o.diff || 'pro';
    this.playoff = !!o.playoff; this.weather = o.weather || 'clear'; this.pens = !!o.penalties;
    this.injOn = o.injuries !== false; this.league = !!o.league; this.out = new Set(); this.injList = []; this.helpOff = null;
    this.tos = [3, 3]; this.lastRunoff = 0; this.tmw = {}; this.flag = null; this.onEnd = o.onEnd || (() => {}); const play = o.sfx || (() => {});
    this.fx = []; this.fxId = 0;
    this.sfx = n => { this.fxId++; this.fx.push([this.fxId, n]); if (this.fx.length > 16) this.fx.shift(); play(n); };
    this.inputs = [newInput(), newInput()];
    this.score = [0, 0]; this.quarter = 1; this.clock = this.qlen;
    this.box = {}; // pid -> stats for this game
    this.PANC = 0.1;
    this.vsHuman = this.ctrl.some(c => c !== 'cpu') && this.ctrl.some(c => c === 'cpu');
    this.D = this.vsHuman ? (DIFF[this.diff] || DIFF.pro) : DIFF_CPU; this.adjC = {};
    this.recvFirst = rng() < 0.5 ? 0 : 1;
    this.userDef = ['LB1', 'LB1'];
    this.target = [0, 0];
    this.actors = []; this.ball = { x: 0, y: CY, z: 0, s: 2 }; this.ballY = CY;
    this.msg = null; this.log = []; this.conv = null; this.kick = null; this.cut = null; this.cutId = 0;
    this.kickoffTo(this.recvFirst, 'Kickoff');
  }
  // ---------- flow helpers ----------
  setMsg(t, s, time) { this.msg = { t, s: s || '', time: time || 1.6 }; }
  kickoffTo(team, label) { // `team` receives; the other side kicks off from its own 35
    this.poss = 1 - team; this.x = 35; this.down = 1; this.togo = 10; this.ballY = CY;
    this.startKick('ko', label || 'Kickoff');
  }
  yardText(x) { x = Math.round(x); return x === 50 ? '50' : x < 50 ? 'own ' + x : 'opp ' + (100 - x); }
  startCall() {
    this.flag = null;
    this.phase = 'call'; this.picks = [null, null]; this.callT = 0; this.matched = false;
    this.setupFormationPreview();
  }
  // CPU decisions during play-calling
  cpuOffensePick() {
    const t = this.teams[this.poss];
    if (this.conv) { // extra point, or go for two when the scoreboard says so
      const diff = this.score[this.poss] - this.score[1 - this.poss];
      const go2 = this.quarter >= 4 && this.clock < 420 && [-2, -5, -10, 1, 5].includes(diff);
      return go2 ? { slot: this.cpuSlot(t) } : { sp: 'pat' };
    }
    const lead = this.score[this.poss] - this.score[1 - this.poss];
    const kn = 4 - this.down, burn = Math.max(0, kn - this.tos[1 - this.poss]) * KNEEL_RUN + kn * 2;
    if (kn > 0 && lead > 0 && ((this.quarter >= 4 && this.clock <= burn) || (this.quarter === 2 && this.clock < 20 && this.x < 60))) return { sp: 'kneel' };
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
    const p = humanOff ? this.D.guess : 0.125, cov = this.cpuCoverage();
    if (offSlot == null) return { slot: rng.int(0, 7), cov };
    if (rng() < p) return { slot: offSlot, cov };
    let s; do { s = rng.int(0, 7); } while (s === offSlot);
    return { slot: s, cov };
  }
  // the CPU's coverage call: zone on long downs and to protect a late lead, man or a blitz in short yardage
  cpuCoverage() {
    const lead = this.score[1 - this.poss] - this.score[this.poss], late = this.quarter >= 4 && this.clock < 240;
    let w = this.togo >= 8 ? [0.25, 0.55, 0.2] : this.togo <= 3 ? [0.45, 0.2, 0.35] : [0.38, 0.42, 0.2]; // man, zone, blitz
    if (late && lead > 0) w = [0.2, 0.7, 0.1]; else if (late && lead < 0) w = [0.4, 0.2, 0.4];
    const x = rng() * (w[0] + w[1] + w[2]); return x < w[0] ? 'man' : x < w[0] + w[1] ? 'zone' : 'blitz';
  }
  submitPick(team, pick) { if (this.phase === 'call' && !this.picks[team]) this.picks[team] = pick; }

  // ---------- the main loop ----------
  update(dt) {
    if (this.phase === 'over') return;
    this.gt = (this.gt || 0) + dt;
    if (this.incFx) this.stepIncFx(dt);
    if (this.msg) { this.msg.time -= dt; if (this.msg.time <= 0 && this.phase !== 'dead') this.msg = null; }
    if (this.helpOff) { if (this.phase === 'live' || this.phase === 'kick' || this.phase === 'over') this.helpOff = null; else this.stepHelpOff(dt); }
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
      const o = this.poss, d = 1 - o, inp = this.inputs[o], human = this.isHuman(o);
      if (human && inp.bp && this.play.play.kind === 'pass') { this.target[o] = (this.target[o] + inp.bp) % ELIG.length; this.sfx('tick'); }
      if (human && inp.ap) this.snapReq = true; // an early press snaps as soon as everyone is set
      if (this.isHuman(d)) this.preSnapDefense(d, dt);
      if (this.preT <= 0 && (!human || this.snapReq || this.preWait > 15)) { this.snapReq = false; if (!this.preSnapFlag()) { this.phase = 'live'; this.protect(); this.play.clk0 = this.clock; this.play.hold = this.pens && !this.conv && rng() < (this.play.play.kind === 'run' ? 0.035 : 0.028); this.sfx('snap'); } }
    } else if (this.phase === 'live') {
      this.step(dt);
    } else if (this.phase === 'kick') {
      this.stepKick(dt);
    } else if (this.phase === 'break') {
      this.brk.t += dt;
      const humans = [0, 1].filter(t => this.isHuman(t));
      if ((this.brk.t > 1.2 && humans.some(t => this.inputs[t].ap)) || this.brk.t > (humans.length ? 9 : 0.5)) this.endBreak();
    } else if (this.phase === 'dead') {
      this.deadT -= dt;
      if (this.cut && !this.cut.skip && this.cut.age > 1.3 && [0, 1].some(t => this.isHuman(t) && this.inputs[t].ap)) { this.cut.skip = true; this.deadT = Math.min(this.deadT, 0.9); }
      if (this.cut) { const was = this.cut.age; this.cut.age += dt; if (was < 1 && this.cut.age >= 1 && !this.cut.skip) this.sfx(this.cut.k === 'inj2' || this.cut.k === 'inj3' ? 'cheer' : 'cut'); }
      for (const a of this.actors) { a.vx *= 0.9; a.vy *= 0.9; a.x += a.vx * dt; a.y += a.vy * dt; if (a.dive > 0) { a.dive -= dt; if (a.dive <= 0 && a.diveMiss) { a.diveMiss = false; a.down = 2; } } } // a receiver who laid out for it ends up on the turf
      if (this.deadT <= 0) { this.msg = null; this.cut = null; this.afterDead(); }
    }
    for (const inp of this.inputs) { inp.ap = 0; inp.bp = 0; inp.tap = -1; }
  }
  preSnapDefense(t, dt) {
    const inp = this.inputs[t], P = this.play; if (!P) return;
    if (inp.bp) { // cycle through the defenders, nearest the ball first
      const D = this.actors.filter(a => !a.off).sort((a, b) => dist(a, this.ball) - dist(b, this.ball));
      const i = D.findIndex(a => a.k === this.userDef[t]); const nx = D[(i + 1) % D.length]; if (nx) this.userDef[t] = nx.k; this.sfx('tick');
    }
    const me = this.get(this.userDef[t]), m = Math.hypot(inp.ax, inp.ay); if (!me) return;
    const fl = this.flipped() ? -1 : 1;
    if (m > 0.2) {
      const sp = 4.5 * dt / Math.max(1, m);
      me.x = Math.max(P.los + 1, me.x + fl * inp.ax * sp); me.y = clamp(me.y + fl * inp.ay * sp * 1.2, 1, FW - 1);
      me.anim += 4.5 * dt; me.touched = true; me.x0 = me.x; me.y0 = me.y;
    }
  }
  afterDead() {
    const a = this.after; this.after = null;
    if (a === 'call') this.startCall();
    else if (typeof a === 'function') a();
  }
  resolveCall() {
    const o = this.poss, d = 1 - o, op = this.picks[o], dp = this.picks[d];
    if (op.sp === 'punt') return this.startKick('punt', 'Punt');
    if (op.sp === 'fg') return this.startKick('fg', 'Field goal try');
    if (op.sp === 'pat') { this.x = 85; this.ballY = CY; return this.startKick('pat', 'Extra point'); }
    if (op.sp === 'spike' || op.sp === 'kneel') return this.clockPlay(op.sp);
    const playId = this.teams[o].pb[op.slot];
    this.matched = dp.slot === op.slot;
    this.setupPlay(PLAYS[playId], this.matched, false, COVS.includes(dp.cov) ? dp.cov : 'zone');
    this.phase = 'pre'; this.preT = this.isHuman(d) && !this.isHuman(o) ? 2.7 : 0.7; this.preWait = 0; this.snapReq = false;
    if (this.matched) { this.setMsg('CALLED IT!', 'Defense read ' + PLAYS[playId].name, 1.0); this.sfx('blitz'); }
  }

  // ---------- play setup ----------
  // ---------- clock management ----------
  // a timeout during the dead ball stops the runoff before it happens; called at the line it gives back the last runoff
  canTimeout(t) {
    if (this.tos[t] <= 0 || this.conv) return false;
    if (this.phase === 'dead' && this.play && this.play.runoff > 0 && !this.play.toUsed && this.after) return true;
    return this.phase === 'call' && this.lastRunoff > 0 && !this.picks[t];
  }
  callTimeout(t) {
    if (!this.canTimeout(t)) return false;
    this.tos[t]--;
    if (this.phase === 'dead') { this.play.runoff = 0; this.play.toUsed = true; }
    else { this.clock = Math.min(this.qlen, this.clock + this.lastRunoff); this.lastRunoff = 0; }
    this.setMsg('TIMEOUT ' + this.teams[t].ab, this.tos[t] + ' left this half', 1.6); this.sfx('whistle');
    return true;
  }
  // CPU teams use their timeouts when the clock matters: trailing late in a half (or tied near the end of the game)
  cpuTimeout() {
    if (!this.play || !(this.play.runoff > 0) || this.conv) return;
    const late = (this.quarter === 2 || this.quarter >= 4) && this.clock < Math.min(115, this.qlen * 0.4), o = this.poss, d = 1 - o;
    if (!late) return;
    const lead = this.score[o] - this.score[d];
    if (!this.isHuman(o) && this.tos[o] > 0 && (lead < 0 || (lead === 0 && this.quarter >= 4) || (this.quarter === 2 && this.x > 50))) return this.callTimeout(o);
    if (!this.isHuman(d) && this.tos[d] > 0 && this.quarter >= 4 && lead > 0 && lead <= 16) return this.callTimeout(d);
  }
  clockPlay(kind) {
    const P = this.play, o = this.poss; this.phase = 'dead'; this.deadT = 1.3; this.ball.s = 2;
    if (kind === 'spike') {
      this.clock = Math.min(this.qlen, this.clock + Math.max(0, this.lastRunoff - 3)); this.lastRunoff = 0;
      this.setMsg('Spiked', 'Clock stopped · ' + ['', '2nd', '3rd', '4th'][this.down] + ' down', 1.3); this.sfx('whistle');
      this.after = () => { this.down++; this.nextSnap(); };
    } else {
      const run = this.hurry(o) ? 5 : KNEEL_RUN; this.lastRunoff = 0;
      this.clock = Math.max(0, this.clock - 2); this.setMsg('Victory formation', 'QB takes a knee', 1.3); this.sfx('whistle');
      if (P) { P.runoff = run; P.ended = true; }
      this.after = () => {
        this.applyRunoff(P);
        this.x = Math.max(1, this.x - 1); this.down++; this.togo = this.togo + 1;
        if (this.down > 4) { this.setMsg('Turnover on downs', '', 1.4); return this.changePoss(100 - this.x, true); }
        this.nextSnap();
      };
      this.cpuTimeout();
    }
  }
  // two-minute warning (5-minute quarters only): the clock stops at 2:00 in the 2nd and 4th quarters
  twoMinute(end) { // end: the clock before the runoff came off
    const q = this.quarter;
    if (this.qlen !== 300 || !(q === 2 || q === 4) || this.tmw[q] || this.clock > 120 || (end !== undefined ? end : this.clock) <= 0) return;
    if (end !== undefined) this.clock = Math.min(end, 120); // passed 2:00 during the runoff: stop right at 2:00
    this.tmw[q] = true; this.lastRunoff = 0;
    this.setMsg('TWO-MINUTE WARNING', '', 1.8); this.sfx('whistle');
  }
  applyRunoff(P) { const end = this.clock; this.clock = Math.max(0, end - (P && P.runoff || 0)); this.lastRunoff = end - this.clock; this.twoMinute(end); }
  // the offense hurries to the line in the last two minutes (5-minute quarters) when the CPU needs points
  hurry(t) {
    if (this.qlen !== 300 || this.isHuman(t) || !(this.quarter === 2 || this.quarter >= 4) || this.clock > 120) return false;
    const lead = this.score[t] - this.score[1 - t]; return this.quarter === 2 ? this.x > 30 : lead <= 0;
  }
  // ---------- penalties (optional) ----------
  preSnapFlag() {
    if (!this.pens || this.conv || this.play.preview) return false;
    const x = rng(), P = this.play;
    if (x > 0.026) return false;
    const off = x < 0.013, o = this.poss, team = off ? o : 1 - o;
    const who = off ? rng.pick(this.actors.filter(a => a.off && OLS.includes(a.k))) : rng.pick(this.actors.filter(a => !a.off && DLS.includes(a.k)));
    if (who) { who.x += off ? 0.8 : -0.8; }
    this.throwFlag(who || this.ball, off ? 'FALSE START' : 'OFFSIDE', (off ? 'Offense' : 'Defense') + ' · 5 yards', team);
    this.phase = 'dead'; this.deadT = 2.2;
    this.after = () => {
      if (off) { this.x = Math.max(1, this.x - Math.min(5, this.x / 2)); this.togo += Math.min(5, Math.round(this.x / 2)); }
      else { const yd = Math.min(5, (100 - this.x) / 2); this.x += yd; this.togo -= yd; if (this.togo <= 0) { this.down = 1; this.togo = Math.min(10, Math.ceil(100 - this.x)); } }
      this.x = Math.round(this.x * 2) / 2; this.togo = Math.max(1, Math.round(this.togo));
      this.startCall();
    };
    return true;
  }
  throwFlag(at, call, sub, team) {
    this.flag = { x: at.x + (rng() - 0.5) * 2, y: clamp(at.y + (rng() - 0.5) * 2, 1, FW - 1), call, team };
    this.setMsg('FLAG: ' + call, sub, 2.2); this.sfx('whistle');
  }
  adjP(p, team) { // the CPU team's players get the difficulty's rating bump (a copy: the league's players are untouched)
    if (!p || !this.vsHuman || this.isHuman(team) || !this.D.rat) return p;
    const k = team + ':' + p.id; if (this.adjC[k]) return this.adjC[k];
    const q = { ...p }; for (const a of ATTRS) if (typeof q[a] === 'number') q[a] = clamp(q[a] + this.D.rat, 25, 99);
    return (this.adjC[k] = q);
  }
  cpuDef(a) { return !a.off && !this.isHuman(a.team); }
  setupFormationPreview() {
    const pb = this.teams[this.poss].pb;
    this.setupPlay(PLAYS[pb[0]], false, true);
  }
  setupPlay(play, match, preview, cov) {
    const o = this.poss, d = 1 - o, Lo = lineup(this.teams[o], this.out), Ld = lineup(this.teams[d], this.out);
    const los = this.x, cy = clamp(this.ballY, CY - 7, CY + 7), F = FORMS[play.form];
    const A = [];
    const mk = (k, team, p, x, y) => {
      const a = { k, team, off: team === o, p: this.adjP(p, team), x, y: clamp(y, 1, FW - 1), vx: 0, vy: 0, eng: null, shed: 0, shedCD: 0, down: 0, dive: 0, wi: 0, face: team === o ? 1 : -1, anim: 0, mash: [] };
      a.x0 = a.x; a.y0 = a.y; a.sgn = a.y0 >= cy ? 1 : -1; a.touched = false; a.assign = null; A.push(a); return a;
    };
    mk('QB', o, Lo.QB[0], los + F.QB[0], cy + F.QB[1]);
    mk('RB', o, Lo.RB[0], los + F.RB[0], cy + F.RB[1]);
    // receivers line up by the field, not the ball: outside receivers on the numbers, slots halfway in
    const wide = dy => dy < 0 ? WIDE_Y : FW - WIDE_Y;
    const wrY = dy => Math.abs(dy) >= 15 ? wide(dy) : Math.abs(dy) >= 9 ? cy + Math.sign(dy) * Math.max(7, Math.abs(wide(dy) - cy) * 0.45) : cy + dy;
    mk('WR1', o, Lo.WR[0], los + F.WR1[0], wrY(F.WR1[1]));
    mk('WR2', o, Lo.WR[1], los + F.WR2[0], wrY(F.WR2[1]));
    const runSide = play.kind === 'run' ? (play.path.find(w => w[0] >= 0) || play.path[play.path.length - 1])[1] : 0;
    const teY = Math.abs(runSide) >= 6 && Math.sign(runSide) !== Math.sign(F.TE[1]) ? -F.TE[1] : F.TE[1]; // the tight end lines up on the side of an outside run
    mk('TE', o, Lo.TE[0], los + F.TE[0], cy + teY);
    mk('WR3', o, Lo.WR[2], los + F.WR3[0], wrY(F.WR3[1]));
    OLS.forEach((k, i) => mk(k, o, Lo.OL[i], los + OL_POS[i][0], cy + OL_POS[i][1]));
    // 4-3 defence: CBs on the two widest receivers, LB3 on the TE, S on the other inside receiver, S2 deep
    const recs = A.filter(a => ['WR1', 'WR2', 'WR3', 'TE'].includes(a.k)).sort((a, b) => a.y - b.y);
    const left = recs[0], right = recs[recs.length - 1], mids = recs.slice(1, -1);
    const teMid = mids.find(r => r.k === 'TE') || mids[1], other = mids.find(r => r !== teMid);
    const blitzGap = match ? 2.0 : 2.6; // a clear yard of grass between the lines even when they guessed the play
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
    this.play.cov = cov || 'man';
    if (cov === 'blitz') for (const k of ['LB1', 'LB2']) { const a = g(k); a.man = null; a.blitz = true; a.x = a.x0 = los + 2.2; } // two linebackers creep up and come after the QB
    if (cov === 'zone') { // cover 3: corners and the deep safety split the deep thirds, four defenders sit underneath
      const deep = [g('CB1'), g('CB2')].sort((u, v) => u.y - v.y), tw = FW / 3;
      deep[0].zone = { deep: true, y: tw / 2 + 1, w: tw / 2 + 2.5 }; deep[1].zone = { deep: true, y: FW - tw / 2 - 1, w: tw / 2 + 2.5 };
      g('S2').zone = { deep: true, y: CY, w: tw / 2 + 2.5 };
      const under = ['LB1', 'LB2', 'LB3', 'S'].map(g).sort((u, v) => u.y - v.y), spots = [clamp(cy - 13, 7, FW - 7), cy - 4.5, cy + 4.5, clamp(cy + 13, 7, FW - 7)];
      under.forEach((a, i) => { a.zone = { deep: false, y: spots[i], w: i === 0 || i === 3 ? 7 : 5, flat: i === 0 || i === 3 }; });
      for (const k of ['CB1', 'CB2']) { const a = g(k); a.x = a.x0 = los + 7.5; }
    }
    if (match) for (const a of A) if (!a.off) { a.noBlock = DLS.includes(a.k) || (a.k === 'LB1'); a.boost = 1.18; }
    // pick a sensible default defender for human defenders
    for (const t of [0, 1]) if (t === d) this.userDef[t] = 'LB1';
  }
  get(k) { return this.actors.find(a => a.k === k); }
  // team 0 drives to the right in odd quarters; ends switch every quarter
  attacksRight(team) { return (this.quarter % 2 === 1) === (team === 0); }
  flipped() { return !this.attacksRight(this.poss); }
  speed(a) { let s = 5.0 + a.p.spd * 0.045; if (a.boost) s *= a.boost; if (a === this.play.carrier) s *= a.k === 'RB' && this.play.t - (this.play.handT || 0) < 1.6 ? 1.04 : 0.96; if (this.weather === 'snow') s *= 0.93; return s; }

  // which actor does a human on `team` control right now?
  controlled(team) {
    const P = this.play; if (!P) return null;
    if (this.phase === 'kick') return this.koCtl != null && team === this.poss ? this.get(this.koCtl) : null;
    const car = P.carrier;
    if (car && car.team === team && this.ball.s === 0) {
      if (!P.handed) return P.play.kind === 'run' && P.play.who === 'RB' ? null : car;
      return car;
    }
    if (this.ball.s === 1 && team === this.poss) return this.eligibles()[this.target[team]];
    if (this.ball.s === 3 && team === this.poss) { let b = null, bd = 1e9; for (const a of this.actors) if (a.off && a.down <= 0) { const d = dist(a, this.ball); if (d < bd) { bd = d; b = a; } } return b; }
    if (team !== this.poss) return this.get(this.userDef[team]);
    return null;
  }
  eligibles() { return ELIG.map(k => this.get(k)); }
  isHuman(t) { return this.ctrl[t] !== 'cpu'; }

  // ---------- one physics step ----------
  step(dt) {
    const P = this.play; P.t += dt;
    if (!this.conv) this.clock = Math.max(0, this.clock - dt);
    const o = this.poss, d = 1 - o, A = this.actors;
    for (const a of A) { if (a.down > 0) a.down -= dt; if (a.shedCD > 0) a.shedCD -= dt; if (a.dive > 0) a.dive -= dt; if (a.juke > 0) a.juke -= dt; if (a.jukeCD > 0) a.jukeCD -= dt; if (a.jump > 0) a.jump -= dt; a.tx = a.x; a.ty = a.y; a.mult = 1; a.hold = false; }
    // human button handling
    for (const t of [0, 1]) {
      if (!this.isHuman(t)) continue;
      const inp = this.inputs[t];
      const pocket = P.carrier.k === 'QB' && P.carrier.off && !P.thrown && P.play.kind === 'pass' && !P.crossed && this.ball.s === 0;
      if (t === o && pocket) {
        if (inp.bp) { this.target[t] = (this.target[t] + inp.bp) % ELIG.length; this.sfx('tick'); }
        if (inp.tap >= 0 && P.t > 0.2) { const el = this.eligibles(); const i = el.indexOf(A[inp.tap]); if (i >= 0) { this.target[t] = i; this.throwTo(el[i], inp.tapLob); } }
        else if (inp.ap && P.t > 0.35 && P.aHold == null) { if (!inp.a) this.throwTo(this.eligibles()[this.target[t]], true); else P.aHold = P.t; } // quick tap: lob
        else if (P.aHold != null && (!inp.a || P.t - P.aHold > 0.45)) { this.throwTo(this.eligibles()[this.target[t]], P.t - P.aHold < 0.16); P.aHold = null; } // held: dart
      } else if (t === d && this.ball.s !== 2 && !(P.carrier.team === d)) {
        if (inp.bp) { // switch: the ball in the air goes to the man nearest where it comes down; quick repeat presses walk out to the next man
          const B = this.ball, rx = B.s === 1 && B.lx != null ? B.lx : B.x, ry = B.s === 1 && B.ly != null ? B.ly : B.y;
          const nx = this.nextSwitch(A.filter(a => !a.off && a.down <= 0), rx, ry, this.userDef[t], t, B.s !== 1 ? a => /^(CB|S)/.test(a.k) ? 0 : /^LB/.test(a.k) ? 1 : 2 : null);
          if (nx) this.userDef[t] = nx.k; this.sfx('tick');
        }
        const me = this.get(this.userDef[t]);
        if (inp.ap && me) {
          if (me.eng) {
            me.mashT = (me.mashT || []).filter(x => x > P.t - 1);
            for (let i = 0; i < inp.ap && me.mashT.length < 5; i++) {
              me.mashT.push(P.t);
              const bl = me.eng, br = bl.k.startsWith('OL') ? (P.play.kind === 'run' ? bl.p.rbk : bl.p.pbk) : bl.p.blk;
              me.shed -= 0.25 * clamp(((P.play.kind === 'run' ? me.p.rst : me.p.prs) + 30) / (br + 30), 0.7, 1.35) * this.D.shed;
            }
          }
          else if (me.dive <= 0 && me.down <= 0) { me.dive = 0.38; this.sfx('tick'); }
        }
      }
      // B in the air: your receiver leaps for the ball. B with the ball: dive forward for the last couple of yards
      const me = this.controlled(t), B = this.ball;
      if (inp.bp && B.s === 1 && t === o && me && me.off && !(me.jump > 0) && me.jumpAt == null) { me.jump = 0.55; me.jumpAt = B.t; this.sfx('tick'); }
      if (B.s === 0 && !pocket && me && me === P.carrier && me.down <= 0) {
        const inEZ = P.ret ? me.x <= 0 : !me.off && me.x >= 100;
        if (inp.bp && inEZ && !P.ended) { me.pose = 'kn'; me.vx = 0; me.vy = 0; me.tx = me.x; me.ty = me.y; P.knelt = true; this.sfx('whistle'); return this.endPlay(P.ret ? { type: 'tackle', spot: 0 } : { type: 'intend', spot: me.x }); }
        if (inp.bp && !me.cdive) { me.cdive = true; me.dive = 0.3; me.juke = 0; this.sfx('tick'); }
        // juke: flick the stick sideways while running
        const lat = inp.ay, prev = me.jkPrev || 0; me.jkPrev = lat;
        if (Math.abs(lat) > 0.75 && Math.abs(prev) < 0.3 && !(me.jukeCD > 0) && !me.cdive && Math.hypot(me.vx, me.vy) > 3) this.juke(me, Math.sign(lat) * (this.flipped() ? -1 : 1));
      }
      // break-tackle mashing for whoever carries
      if (P.carrier.team === t && inp.ap) for (let i = 0; i < inp.ap; i++) P.carrier.mash.push(P.t);
    }
    if (this.phase !== 'live') return;
    // AI for everyone
    if (P.ret) { // kick / punt return: blockers form a wall, the cover team chases
      for (const a of A) {
        if (!a.off) { this.pursue(a, P.carrier, 0.85); a.mult = 1.04; }
        else if (a === P.carrier) this.aiRunner(a, false);
        else { a.blocker = true; this.aiBlock(a); }
      }
    } else for (const a of A) a.off ? this.aiOff(a, dt) : this.aiDef(a, dt);
    if (this.ball.s === 3) for (const a of A) { a.eng = null; a.tx = this.ball.x; a.ty = this.ball.y; a.mult = 1.05; } // everyone goes for the loose ball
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
    // a juke snaps him sideways; a carrier's dive goes straight ahead
    for (const a of A) {
      const fwd = a.off ? 1 : -1;
      if (a.juke > 0) { a.tx = a.x + fwd * 1.5; a.ty = a.y + a.jukeDir * 3; a.mult = 1.2; }
      if (a.cdive && a.dive > 0) { a.tx = a.x + fwd * 3; a.ty = a.y; a.mult = 0.55; }
      if (a.jump > 0) a.mult = Math.min(a.mult, 0.55);
    }
    // blocking engagement
    if (this.ball.s !== 3) this.blocking(dt);
    this.move(dt);
    // ball follow / flight
    const B = this.ball;
    if (B.s === 0) { B.x = P.carrier.x + 0.3 * P.carrier.face; B.y = P.carrier.y; B.z = 0.8; }
    else if (B.s === 1) {
      B.t += dt; const f = Math.min(1, B.t / B.T);
      B.x = B.fx + (B.lx - B.fx) * f; B.y = B.fy + (B.ly - B.fy) * f; B.z = 0.8 + Math.sin(f * Math.PI) * B.h;
      if (f >= 1) this.resolveCatch(); else this.checkLane();
    } else if (B.s === 3) this.looseBall(dt);
    if (P.ended) return;
    this.handoff();
    this.checkCarrier(dt);
    const c = P.carrier;
    if (!P.ended && this.ball.s === 0 && c.cdive && c.dive <= 0) { c.down = 9; c.vx *= 0.3; c.vy *= 0.3; this.endPlay(c.off ? { type: 'tackle', spot: c.x } : { type: 'intend', spot: c.x }); }
    if (P.ended) return;
    // safety valve for a play that never ends; an interception return is still the defense's ball
    if (P.t > 25) this.endPlay(P.carrier.off ? { type: 'tackle', spot: P.carrier.x } : { type: 'intend', spot: P.carrier.x });
  }

  move(dt) {
    const A = this.actors, P = this.play;
    for (const a of A) {
      if (a.down > 0) { a.vx *= 0.8; a.vy *= 0.8; }
      else {
        let dx = a.tx - a.x, dy = a.ty - a.y, dd = Math.hypot(dx, dy);
        let sp = this.speed(a) * a.mult; if (a.eng) sp *= 0.15; if (a.dive > 0) sp *= 1.75;
        const arrive = Math.min(1, dd / 0.6);
        const dvx = dd > 0.05 ? dx / dd * sp * arrive : 0, dvy = dd > 0.05 ? dy / dd * sp * arrive * 1.2 : 0; // cross-field moves are a little quicker
        const k = Math.min(1, dt * (a.dive > 0 ? 14 : 8));
        a.vx += (dvx - a.vx) * k; a.vy += (dvy - a.vy) * k;
      }
      a.x += a.vx * dt; a.y += a.vy * dt;
      if (!P || a !== P.carrier) { if (a.x < -11.5) { a.x = -11.5; a.vx = Math.max(0, a.vx); } else if (a.x > 111.5) { a.x = 111.5; a.vx = Math.min(0, a.vx); } } // nobody else wanders off past the end lines
      if (Math.abs(a.vx) > 0.3) a.face = a.vx > 0 ? 1 : -1;
      a.anim += Math.hypot(a.vx, a.vy) * dt;
      if (a !== P.carrier) a.y = clamp(a.y, -1, FW + 1);
    }
    // keep bodies from stacking
    for (let i = 0; i < A.length; i++) for (let j = i + 1; j < A.length; j++) {
      const a = A[i], b = A[j]; const dx = b.x - a.x, dy = b.y - a.y, dd = Math.hypot(dx, dy);
      if (dd < 0.7 && dd > 0.001 && a.eng !== b) { const push = (0.7 - dd) / 2; a.x -= dx / dd * push; a.y -= dy / dd * push; b.x += dx / dd * push; b.y += dy / dd * push; }
    }
  }
  juke(c, dir) {
    c.juke = 0.22; c.jukeDir = dir; c.jukeCD = 1.3; c.vy = dir * this.speed(c) * 1.15; c.vx *= 0.55; this.sfx('tick');
    for (const a of this.actors) {
      if (a.off === c.off || a.down > 0 || a.eng || dist(a, c) > 2.6) continue;
      if (rng() < clamp(0.32 + (c.p.elu - a.p.tkl) * 0.006, 0.12, 0.6)) { a.down = 0.5; a.dive = 0; } // bit on the fake and stumbled
    }
  }
  fumble(c, a) {
    const P = this.play, B = this.ball;
    Object.assign(B, { s: 3, x: c.x, y: c.y, z: 0.8, vz: 3.2, vx: c.vx * 0.5 + (rng() - 0.5) * 5, vy: c.vy * 0.5 + (rng() - 0.5) * 5, lt: 0 });
    c.down = 1.1; a.down = 0.8; a.dive = 0; c.cdive = false; P.loose = true;
    for (const x of this.actors) x.eng = null;
    this.stat(c, 'fum', 1); this.stat(a, 'ff', 1); this.sfx('bump'); this.setMsg('FUMBLE!', '', 1.2);
  }
  looseBall(dt) {
    const B = this.ball, P = this.play; B.lt += dt;
    B.x += B.vx * dt; B.y += B.vy * dt; B.vx *= 0.97; B.vy *= 0.97; B.vz -= 30 * dt; B.z += B.vz * dt;
    if (B.z < 0.15) { B.z = 0.15; B.vz = Math.abs(B.vz) * 0.45; if (B.vz > 1) this.sfx('bump'); }
    if (B.y < 0 || B.y > FW) return this.endPlay({ type: 'oob', spot: clamp(B.x, 0.5, 99.5) }); // the fumbling team keeps it at the sideline
    if (B.x >= 100) return this.endPlay({ type: 'intend', spot: 80, tb: true }); // out the back of the end zone: touchback
    if (B.x <= 0) return this.endPlay({ type: 'tackle', spot: 0 }); // safety
    if (B.lt < 0.3 || B.z > 1.4) return;
    let best = null, bd = 0.9; for (const a of this.actors) if (a.down <= 0) { const d = dist(a, B); if (d < bd) { bd = d; best = a; } }
    if (!best && B.lt > 4) best = this.nearestTo(B, rng() < 0.5);
    if (best) this.recover(best);
  }
  recover(a) {
    const P = this.play, B = this.ball, def = a.team !== this.poss; B.s = 0; P.carrier = a; P.loose = false; a.dive = 0;
    if (def) { P.intBy = a; P.fumRec = a; a.face = -1; this.stat(a, 'fr', 1); for (const t of [0, 1]) if (t !== this.poss) this.userDef[t] = a.k; this.sfx('int'); }
    else this.sfx('catch');
    this.setMsg('FUMBLE!', def ? this.teams[a.team].ab + ' recovers!' : this.teams[a.team].ab + ' falls on it', 1.3);
    // in a crowd the recovery ends the play right there; in the open he can pick it up and run
    if (rng() < 0.55 || this.actors.some(x => x.team !== a.team && x.down <= 0 && dist(x, a) < 2.5)) { a.down = 9; this.endPlay(def ? { type: 'intend', spot: a.x } : { type: 'tackle', spot: a.x }); }
  }
  handoff() {
    const P = this.play; if (P.handed) return;
    const rb = this.get('RB'), qb = this.get('QB');
    if (P.t >= 0.45 + (P.play.delay || 0) || dist(rb, qb) < 0.9 && P.t > 0.25) {
      P.handed = true; P.handT = P.t; P.carrier = rb; this.sfx('tick');
    }
  }
  throwTo(r, lob) {
    const P = this.play, qb = P.carrier; if (P.thrown || !r) return;
    if (lob === undefined) lob = this.cpuLob(qb, r);
    const thr = qb.p.acc, bs = (19 + qb.p.arm * 0.07) * (lob ? 0.74 : 1.12);
    let lx = r.x, ly = r.y, T = 0;
    for (let i = 0; i < 3; i++) { T = Math.hypot(lx - qb.x, ly - qb.y) / bs + 0.12; lx = r.x + r.vx * T; ly = r.y + r.vy * T; }
    // accuracy: rating, distance, pressure
    let pressure = 0; for (const a of this.actors) if (!a.off && dist(a, qb) < 2.2) pressure++;
    const err = (((100 - thr) / 100) * (0.6 + Math.hypot(lx - qb.x, ly - qb.y) * 0.035) + pressure * 0.7 * (1.45 - qb.p.poi / 110) + (Math.hypot(qb.vx, qb.vy) > 3 ? 0.5 : 0)) * (lob ? 1.12 : 0.92);
    const ang = rng() * Math.PI * 2, mag = Math.abs(rng.norm(0, err));
    lx += Math.cos(ang) * mag; ly += Math.sin(ang) * mag;
    const d = Math.hypot(lx - qb.x, ly - qb.y), h = lob ? 3 + d * 0.3 : 0.9 + d * 0.11; // a 50-yard lob peaks about 18 yards up
    const B = this.ball; Object.assign(B, { s: 1, fx: qb.x, fy: qb.y, lx, ly, t: 0, T, h, lob: !!lob, tipped: {}, tgt: r });
    P.thrown = true; P.throwSpotX = qb.x; P.carrier = r; P.intended = r;
    if (r.rname === 'screen' || r.rname === 'bubble') { // screen: the two linemen nearest it let their man go and lead the way
      const ol = OLS.map(k => this.get(k)).filter(Boolean).sort((a, b) => Math.abs(a.y - r.y) - Math.abs(b.y - r.y)).slice(0, 2);
      for (const b of ol) { if (b.eng) { b.eng.eng = null; b.eng.shedCD = 0.4; b.eng = null; } b.assign = null; b.passAssign = null; }
    }
    this.stat(qb, 'pa', 1);
    this.sfx('throw');
  }
  cpuLob(qb, r) { // the CPU floats it over the top on deep balls with a defender trailing, otherwise fires it in
    const d = Math.hypot(r.x - qb.x, r.y - qb.y); if (d < 16) return false;
    let trail = false; for (const a of this.actors) if (!a.off && dist(a, r) < 3 && a.x < r.x + 1) trail = true;
    return d > 30 || trail;
  }
  // a dart can be tipped or picked by a defender standing in the throwing lane
  checkLane() {
    const B = this.ball, P = this.play; if (B.s !== 1 || B.lob) return;
    const f = B.t / B.T; if (f < 0.12 || f > 0.82 || B.z > 2.6) return;
    for (const a of this.actors) {
      if (a.off || a.down > 0 || a.eng || B.tipped[a.k] || dist(a, B) > 0.7) continue;
      B.tipped[a.k] = true;
      const x = rng(), pInt = 0.06 + a.p.bsk * 0.001, pTip = 0.12 + a.p.bsk * 0.0012;
      if (x < pInt) { B.lx = a.x; B.ly = a.y; B.s = 0; P.carrier = a; P.intBy = a; a.face = -1; this.stat(P.passer, 'pint', 1); this.stat(a, 'int', 1); this.sfx('int'); for (const t of [0, 1]) if (t !== this.poss) this.userDef[t] = a.k; this.setMsg('INTERCEPTED!', '', 1.2); return; }
      if (x < pInt + pTip) { this.sfx('bump'); return this.endPlay({ type: 'inc' }); }
    }
  }
  resolveCatch() {
    const P = this.play, B = this.ball, pt = { x: B.lx, y: B.ly };
    let r = B.tgt, dr = dist(r, pt);
    // a leap (B) timed in the last half second before the ball arrives reaches higher and wins more jump balls; leaving too early costs a little
    const jt = r.jumpAt != null ? B.T - r.jumpAt : null, good = jt != null && jt <= 0.5, early = jt != null && jt > 0.5, reach = good ? 2.3 : 1.6;
    if (dr > reach) { for (const e of this.eligibles()) { const de = dist(e, pt); if (de < dr) { dr = de; r = e; } } }
    const lp = r === B.tgt ? (good ? 1 : early ? -1 : 0) : 0, rr = lp > 0 ? reach : 1.6;
    let df = null, dd = 1e9;
    for (const a of this.actors) if (!a.off && a.down <= 0) { const x = dist(a, pt); if (x < dd) { dd = x; df = a; } }
    const qb = P.passer;
    if (pt.y < 0 || pt.y > FW || pt.x > 110) { this.incAnim('over', r, df, pt); return this.endPlay({ type: 'inc' }); }
    let outcome = 'inc', why = 'over';
    if (dr <= rr) {
      why = 'drop';
      const base = clamp(0.6 + r.p.hnd * 0.0045 - (dr > 0.9 ? (lp > 0 ? 0.05 : 0.18) : 0) - (this.weather === 'rain' ? 0.07 : 0) + lp * 0.07, 0.3, 0.97);
      if (dd < 1.1) {
        const fight = r.p.hnd * 0.5 + r.p.jmp * 0.5, dbBall = df.p.cov * 0.4 + df.p.bsk * 0.6;
        const pInt = clamp(0.07 + (dbBall - fight) * 0.004 + (P.match ? 0.1 : 0), 0.03, 0.3) * (lp > 0 ? 0.5 : 1);
        const pBrk = clamp(0.13 + (df.p.cov - fight) * 0.004 + (P.match ? 0.08 : 0), 0.08, 0.5) * (lp > 0 ? 0.45 : lp < 0 ? 1.2 : 1);
        const top = P.cov === 'zone' && df.zone && df.zone.deep && df.x > pt.x - 0.2 ? 1 : 0; // a deep zone defender sitting on top of the route sees it all the way
        const x = rng(); outcome = x < pInt + top * 0.03 ? 'int' : x < pInt + pBrk + top * 0.2 ? 'inc' : rng() < base ? 'catch' : 'inc';
        if (x >= pInt + top * 0.03 && x < pInt + pBrk + top * 0.2) why = 'swat';
        // now and then a big hit arrives with the ball and jars it loose
        if (outcome === 'catch' && rng() < 0.06 + Math.max(0, df.p.tkl - 70) * 0.002) { outcome = 'inc'; why = 'jar'; }
        // a defender all over a receiver on an incompletion can draw a flag
        if (outcome === 'inc' && this.pens && !this.conv && pt.x > P.los + 1 && rng() < 0.12) return this.endPlay({ type: 'dpi', spot: Math.min(99, pt.x), by: df });
      } else outcome = rng() < base ? 'catch' : 'inc';
    } else if (dd < 1.3) outcome = rng() < 0.3 + df.p.bsk * 0.002 ? 'int' : 'inc';
    if (outcome === 'catch') {
      B.s = 0; P.carrier = r; P.caught = { r, x: r.x }; this.stat(qb, 'pc', 1); this.stat(r, 'rec', 1); this.sfx('catch');
      r.react = { pose: 'ct', from: this.gt, to: this.gt + 0.24 }; // hands in, ball to the chest, then he tucks it and runs
      this.target[this.poss] = this.eligibles().indexOf(r);
    } else if (outcome === 'int') {
      B.s = 0; P.carrier = df; P.intBy = df; df.face = -1; this.stat(qb, 'pint', 1); this.stat(df, 'int', 1); this.sfx('int');
      for (const t of [0, 1]) if (t !== this.poss) this.userDef[t] = df.k;
      this.setMsg('INTERCEPTED!', '', 1.2);
    } else { this.incAnim(why, r, df, pt); this.endPlay({ type: 'inc' }); }
  }
  // ---------- what an incompletion looks like ----------
  // drop: off his hands and up; swat: the defender knocks it away; over: overthrown, it skips along the grass
  // (a receiver who was close lays out for it); jar: a big hit as the ball arrives pops it loose
  incAnim(why, r, df, pt) {
    const B = this.ball, m = Math.hypot(B.lx - B.fx, B.ly - B.fy) || 1, ux = (B.lx - B.fx) / m, uy = (B.ly - B.fy) / m, side = rng() < 0.5 ? -1 : 1;
    let vx, vy, vz;
    const hh = (a, d) => { if (a && a.down <= 0) a.react = { pose: 'hh', from: this.gt + d, to: this.gt + d + 1.4 }; };
    if (why === 'drop') { vx = ux * 2.5 - uy * side * 2; vy = uy * 2.5 + ux * side * 2; vz = 5; hh(r, 0.45); }
    else if (why === 'swat' && df) { const dx = B.x - df.x, dy = B.y - df.y, dm = Math.hypot(dx, dy) || 1; vx = dx / dm * 6 + ux * 2; vy = dy / dm * 6 + uy * 2; vz = 3.5; df.react = { pose: 'sw', from: this.gt, to: this.gt + 0.45 }; hh(r, 0.6); }
    else if (why === 'jar' && df) { vx = -ux * 2 + side * uy * 2; vy = -uy * 2 - side * ux * 2; vz = 6; this.knock(r, df); }
    else { // overthrown or off target
      vx = ux * 11; vy = uy * 11; vz = -1.5;
      if (r && dist(r, pt) < 4.5 && r.down <= 0) { r.dive = 0.45; r.diveMiss = true; r.vx = (pt.x - r.x) * 2.2; r.vy = (pt.y - r.y) * 2.2; } else hh(r, 0.5);
    }
    this.incFx = { t: 0, vx, vy, vz, b: 0 }; B.z = Math.max(B.z, 0.9);
  }
  stepIncFx(dt) {
    const F = this.incFx, B = this.ball; F.t += dt;
    if (F.t > 1.6 || this.phase === 'call' || this.phase === 'live') { this.incFx = null; B.z = 0.1; return; }
    B.x += F.vx * dt; B.y += F.vy * dt; B.z += F.vz * dt; F.vz -= 16 * dt;
    if (B.z <= 0.1) { B.z = 0.1; if (F.vz < -1.5) { F.vz = -F.vz * 0.42; F.vx *= 0.6; F.vy *= 0.6; if (!F.b++) this.sfx('bump'); } else { F.vz = 0; F.vx *= 0.9; F.vy *= 0.9; } }
  }
  // a big hit: the ball carrier gets knocked back a yard or two and spins to the turf
  knock(c, a) {
    const dx = c.x - a.x, dy = c.y - a.y, m = Math.hypot(dx, dy) || 1, sp = 8 + rng() * 4;
    c.vx = dx / m * sp + a.vx * 0.4; c.vy = dy / m * sp + a.vy * 0.4; c.kb = this.gt; c.down = Math.max(c.down, 9);
    this.boom = { x: c.x, y: c.y, at: this.gt }; this.sfx('sack');
  }
  checkCarrier(dt) {
    const P = this.play, c = P.carrier, B = this.ball; if (B.s !== 0 || P.ended) return;
    const offCar = c.off;
    if (offCar && c.x > P.los + 0.3) P.crossed = true;
    // scores / boundaries
    if (offCar && c.x >= 100) return this.endPlay({ type: 'td', spot: 100 });
    if (!offCar && c.x <= 0) return this.endPlay({ type: 'deftd' });
    if (c.y < 0 || c.y > FW) return this.endPlay({ type: offCar ? 'oob' : 'intend', spot: c.x });
    // out the back of an end zone (the end line is 10 yards deep): a returner or interception return is a touchback, an offensive carrier driven out of his own is a safety
    if (offCar && c.x < -10) return this.endPlay({ type: 'tackle', spot: P.ret ? 0 : -1 });
    if (!offCar && c.x > 110) return this.endPlay({ type: 'intend', spot: 105 });
    // tackles
    const mashes = c.mash.filter(t => t > P.t - 1).length;
    for (const a of this.actors) {
      if (a.off === offCar || a.down > 0 || a.eng) continue;
      const humanDive = a.dive > 0 && this.isHuman(a.team) && !this.isHuman(c.team) && c.k === 'QB' && !P.thrown && offCar;
      const r = a.dive > 0 ? (humanDive ? 1.45 : 1.8) : 0.95; if (dist(a, c) > r) continue;
      a.tkT = (a.tkT || 0) - dt; if (a.tkT > 0) continue; a.tkT = 0.18;
      const sackish = c.k === 'QB' && !P.thrown && offCar && c.x < P.los;
      let p = 0.71 + (a.p.tkl - breakRating(c.p)) * 0.006 + (a.dive > 0 ? 0.15 : 0) - Math.min(6, mashes) * 0.055 + (P.match ? 0.15 : 0) + (sackish ? (P.match ? 0.2 : -0.05) : 0);
      if (!offCar) p += 0.15;
      if (sackish && a.dive > 0) p = humanDive ? clamp(this.D.dsk + (a.p.tkl - breakRating(c.p)) * 0.004, 0.35, 0.8) : Math.max(p, 0.8);
      if (c.juke > 0) p -= 0.2;
      if (this.isHuman(c.team) && !this.isHuman(a.team)) p += this.D.brk;
      if (rng() < clamp(p, 0.1, 0.96)) {
        this.stat(a, 'tk', 1);
        // big hits (a diving tackle, a strip sack, a carrier fighting for yards) can knock the ball loose
        const pf = 0.011 + (a.dive > 0 ? 0.02 : 0) + Math.min(6, mashes) * 0.004 + (sackish ? 0.025 : 0) + Math.max(0, 75 - c.p.bsc) * 0.0005;
        if (offCar && !P.ret && !this.conv && rng() < pf) return this.fumble(c, a);
        const bigHit = offCar && rng() < 0.07 + (a.dive > 0 ? 0.18 : 0) + (Math.hypot(c.vx, c.vy) > 6 ? 0.06 : 0) + Math.max(0, a.p.tkl + a.p.str * 0.3 - 100) * 0.003;
        if (offCar && !P.ret) this.rollInjury(c, a, a.dive > 0 || sackish || mashes >= 3 || bigHit);
        if (bigHit) this.knock(c, a);
        c.down = 9; a.down = 9; a.dive = 0; c.cdive = false; // both end up on the turf
        if (sackish) { this.stat(a, 'sk', 1); return this.endPlay({ type: 'sack', spot: c.x, by: a }); }
        if (!offCar) return this.endPlay({ type: 'intend', spot: c.x });
        return this.endPlay({ type: 'tackle', spot: c.x });
      } else { a.down = humanDive ? 1.2 : 0.75; a.dive = 0; this.sfx('bump'); }
    }
  }

  blocking(dt) {
    const A = this.actors, P = this.play;
    for (const b of A) {
      if (b.eng) { // engaged pair
        const dfn = b.off ? b.eng : b;
        if (!dfn.off) {
          dfn.shed -= dt; if (dfn.shed <= 0 || P.carrier === dfn.eng || this.ball.s === 1 && P.t > 0) { const bl = dfn.eng; if (bl) bl.eng = null; dfn.eng = null; dfn.shedCD = 1.1; continue; }
          // the winner of the block moves the pair: a blocker who wins drives his man back (and off the hole on runs);
          // a defender who wins walks the blocker into the backfield (into the hole, or into the QB's lap)
          const bl = dfn.eng, adv = dfn.blkAdv || 0, push = adv * dt;
          // a dominant blocker can put his man on the ground (a pancake) and go find someone at the next level
          if (bl && adv > 0.25 && bl.k[0] === "O" && DLS.includes(dfn.k) && rng() < (adv - 0.25) * this.PANC * dt) { dfn.down = 1.3; dfn.eng = null; bl.eng = null; bl.assign = null; bl.passAssign = null; dfn.shedCD = 1.5; continue; }
          // a dominant defender sheds faster
          if (adv < -0.25) dfn.shed -= dt * (-adv - 0.25) * 0.35;
          if (bl && Math.abs(adv) > 0.01) {
            let dx, dy;
            if (P.play.kind === 'run' && !P.ret) { const s = dfn.y >= P.holeY ? 1 : -1; dx = adv > 0 ? 1 : -1; dy = adv > 0 ? s * 0.6 : -s * 0.4; }
            else { const q = P.carrier, vx = dfn.x - q.x, vy = dfn.y - q.y, m = Math.hypot(vx, vy) || 1; dx = vx / m; dy = vy / m; }
            const m = Math.hypot(dx, dy) || 1; dfn.x += dx / m * push; dfn.y += dy / m * push; bl.x += dx / m * push; bl.y += dy / m * push;
          }
        }
        continue;
      }
    }
    for (const b of A) {
      if (!b.off || b.eng || b === P.carrier || !b.blocker) continue;
      const asg = b.assign || b.passAssign, mine = asg && !asg.eng && asg.down <= 0 && asg !== P.carrier && !this.inCoverage(asg) ? asg : null;
      for (const dfn of A) {
        if (dfn.off || dfn.eng || dfn.noBlock || dfn.shedCD > 0 || dfn.down > 0 || dfn === P.carrier) continue;
        if (mine && dfn !== mine) continue;
        if (this.inCoverage(dfn)) continue; // pass protection blocks rushers, not a defender running with a receiver
        if (dist(b, dfn) < 1.15) {
          // on runs the line holds its blocks; linebackers often slip a block and shed quickly to fill the hole
          const lb = P.play.kind === 'run' && dfn.k.startsWith('LB');
          const run = P.play.kind === 'run' || P.ret, bl = b.k.startsWith('OL') ? (run ? b.p.rbk : b.p.pbk) : b.p.blk;
          const dr = run ? dfn.p.rst * 0.6 + dfn.p.str * 0.4 : dfn.p.prs * 0.6 + dfn.p.str * 0.2 + dfn.p.spd * 0.2;
          // a good blocker gets his hands on a linebacker; a poor one lets him slip by
          if (lb && rng() < clamp(0.3 - (bl - dr) * 0.009, 0.05, 0.6)) { dfn.shedCD = 0.6; continue; }
          // how long the block holds follows the matchup closely, with no cap hiding an elite blocker
          const ratio = (bl * 1.1) / dr, hold = ratio * Math.pow(ratio / 1.1, 1.3);
          dfn.shed = clamp((3.0 + rng() * 2.8) * hold, 0.8, 12) * (P.play.kind === 'run' ? (lb ? 0.4 : DLS.includes(dfn.k) ? 0.95 : 0.6) : P.ret ? 0.7 : 1);
          dfn.blkAdv = P.ret ? 0 : clamp((bl - dr) / 30, -1, 1) * (run ? 1.1 : 0.8); // yards a second the winner moves the pile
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
      const fr = this.hotRusher(a);
      if (fr && fr.d < 5 && P.t > 0.5 && this.D.slide > 0 && P.slideRoll !== false) {
        if (P.slideRoll == null) P.slideRoll = rng() < this.D.slide; if (!P.slideRoll) { P.slideRoll = false; } else { // step up or slide away from the free man
        const dx = a.x - fr.a.x, dy = a.y - fr.a.y, dd = Math.hypot(dx, dy) || 1;
        a.tx = Math.min(los - 2, a.x + dx / dd * 3 + 1); a.ty = clamp(a.y + dy / dd * 3, 3, FW - 3); a.mult = 0.55 + this.D.read * 0.1; }
      }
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
    this.runRoute(a, dt); this.spaceOut(a);
    if (B.s === 0 && P.carrier !== a && (P.carrier.k !== 'QB' || P.crossed)) { a.blocker = true; this.aiBlock(a); }
  }
  spaceOut(a) { // two receivers within 5 yards: the one on the shorter route slides away into open grass
    const P = this.play; a.spaced = false; if (P.t < 0.9 || P.thrown) return;
    for (const e of this.eligibles()) {
      if (e === a || e.route === ROUTES.block || !e.route) continue;
      const dd = dist(a, e); if (dd >= 5 || a.x > e.x + 0.5) continue;
      const s = Math.sign(a.y - e.y) || (a.y < P.cy ? -1 : 1); a.ty = clamp(a.ty + s * (5 - dd) * 0.9, 2, FW - 2); a.spaced = true;
    }
  }
  runRoute(a) {
    const W = a.route.w;
    if (a.wi < W.length) {
      const w = W[a.wi], tx = a.x0 + w[0], ty = a.y0 + w[1] * a.sgn;
      a.tx = Math.min(tx, 108.6); a.ty = clamp(ty, 2, FW - 2); if (Math.hypot(a.tx - a.x, a.ty - a.y) < 0.7 || (a.spaced && Math.abs(a.tx - a.x) < 0.8 && Math.abs(a.ty - a.y) < 5)) a.wi++; // never run out the back of the end zone (or out of bounds)
      if (a.k === 'RB' && this.play.play.pa && this.play.t < 0.5) { a.tx = this.play.los; a.ty = a.y0; }
    } else if (a.route.cont) {
      const p0 = W.length > 1 ? W[W.length - 2] : [0, 0], p1 = W[W.length - 1];
      const dx = p1[0] - p0[0], dy = (p1[1] - p0[1]) * a.sgn, dd = Math.hypot(dx, dy) || 1;
      a.tx = Math.min(108.6, a.x + dx / dd * 3); a.ty = a.y + dy / dd * 3;
      if (a.ty < 2 || a.ty > FW - 2) a.ty = a.y;
      if (a.x > 106.5) a.ty = a.y + (a.y < this.play.cy ? -1.5 : 1.5); // drift along the back line looking for space
    } else { // settle and find a little space
      let nx = 0, ny = 0; for (const d of this.actors) if (!d.off) { const dd = dist(a, d); if (dd < 4) { nx += (a.x - d.x) / (dd + 0.1); ny += (a.y - d.y) / (dd + 0.1); } }
      a.tx = a.x + clamp(ny, -1, 1) * 0 + 0; a.ty = clamp(a.y + clamp(ny, -1.5, 1.5), 2, FW - 2); a.mult = 0.35;
    }
  }
  inCoverage(d) { // a defender covering a receiver on a pass play (before the catch) isn't a pass-protection target
    const P = this.play; if (P.play.kind !== 'pass' || P.caught || P.ret || P.scramble || P.crossed) return false;
    const m = d.man; if (!(m && m.route && m.route !== ROUTES.block && !(P.match && d.k === 'LB1'))) return false;
    // a human-controlled defender who goes after the QB instead of his man is a rusher, and gets blocked like one
    if (this.isHuman(d.team) && d.k === this.userDef[d.team] && P.carrier.k === 'QB' && dist(d, P.carrier) < dist(d, m)) return false;
    return true;
  }
  protect() { // pass pro: each lineman takes the rusher in front of him, by where they lined up (after any pre-snap shift)
    const P = this.play; if (!P || P.play.kind !== 'pass' || !this.isHuman(1 - this.poss)) return;
    const ol = OLS.map(k => this.get(k)).filter(Boolean), los = P.los;
    const rush = this.actors.filter(d => !d.off && !this.inCoverage(d) && d.x < los + 3.5 && Math.abs(d.y - P.cy) < 9);
    // the man the human controls is picked up first, then the rest by distance
    const me = this.get(this.userDef[1 - this.poss]);
    rush.sort((x, y) => (y === me) - (x === me) || Math.abs(x.y - P.cy) - Math.abs(y.y - P.cy));
    const free = ol.slice(); for (const b of ol) b.passAssign = null;
    for (const d of rush) { if (!free.length) break; let bi = 0, bd = 1e9; free.forEach((b, i) => { const dd = Math.abs(b.y - d.y); if (dd < bd) { bd = dd; bi = i; } }); free.splice(bi, 1)[0].passAssign = d; }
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
    const pa = a.passAssign; // pass pro vs a human rusher: stay between your man and the QB
    if (!runBlock && pa && !pa.eng && pa.down <= 0 && !this.inCoverage(pa) && P.carrier.k === 'QB' && !P.thrown) {
      const prot = P.carrier, dx = pa.x - prot.x, dy = pa.y - prot.y, dd = Math.hypot(dx, dy) || 1; a.tx = pa.x - dx / dd * 0.7; a.ty = pa.y - dy / dd * 0.7; return;
    }
    // nearest threatening defender not already engaged (on runs, the ones closest to the hole first)
    let best = null, bd = 1e9;
    for (const d of this.actors) if (!d.off && !d.eng && d.down <= 0 && !this.inCoverage(d)) {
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
        let threat = false; for (const d of this.actors) if (!d.off && !d.eng && d.down <= 0 && d.x > a.x - 0.5 && dist(a, d) < 1.7) threat = true;
        if (!threat || a.pw === 0) return;
      }
    }
    // open-field running: forward + avoid defenders
    let fx = 1, fy = 0;
    for (const d of this.actors) {
      if (d.off === a.off || d.down > 0) continue;
      const dx = a.x - d.x, dy = a.y - d.y, dd = Math.hypot(dx, dy);
      if (dd < 5 && (d.x > a.x - 1 || !a.off)) { const w = (5 - dd) / 5; fy += (dy / (dd + 0.01)) * w * 1.3; fx -= w * 0.22; }
    }
    if (!a.off) fx = -1; // INT return heads the other way
    if (a.off && this.vsHuman && !this.isHuman(a.team) && this.D.run > 0) { // find the open lane: look a few yards ahead and lean toward the emptiest spot
      let by = 0, bsp = -1;
      for (const oy of [-4, -2, 0, 2, 4]) { const px = a.x + 4, py = clamp(a.y + oy, 2, FW - 2); let near = 9; for (const d of this.actors) if (!d.off && d.down <= 0 && !d.eng) near = Math.min(near, Math.hypot(d.x - px, d.y - py)); const sc = near - Math.abs(oy) * 0.15; if (sc > bsp) { bsp = sc; by = oy; } }
      fy += by * 0.12 * this.D.run;
    }
    if (a.y < 4) fy += 0.8; if (a.y > FW - 4) fy -= 0.8;
    const m = Math.hypot(fx, fy) || 1; a.tx = a.x + fx / m * 3; a.ty = a.y + fy / m * 3;
  }
  hotRusher(qb) { // the nearest unblocked defender bearing down on a CPU QB, in a game against a human
    if (!this.vsHuman || this.isHuman(qb.team) || !this.D.hot) return null;
    let b = null; for (const d of this.actors) if (!d.off && !d.eng && d.down <= 0 && !this.inCoverage(d) && d.x < this.play.los - 0.5) { const dd = dist(d, qb); if (!b || dd < b.d) b = { a: d, d: dd }; }
    return b;
  }
  throwAway(qb) { // throw it out of bounds over everyone's head
    const P = this.play, side = qb.y < CY ? -3 : FW + 3, B = this.ball, lx = Math.max(qb.x + 6, P.los + 2);
    Object.assign(B, { s: 1, fx: qb.x, fy: qb.y, lx, ly: side, t: 0, T: Math.hypot(lx - qb.x, side - qb.y) / 20 + 0.1, h: 5, lob: true, tipped: {}, tgt: this.eligibles()[0] });
    P.thrown = true; P.throwSpotX = qb.x; P.carrier = B.tgt; P.intended = null; this.stat(qb, 'pa', 1); this.sfx('throw');
  }
  cpuQB(qb) {
    const P = this.play; if (P.thrown || P.scramble) return;
    const fr = this.hotRusher(qb);
    if (fr && fr.d < this.D.hotD && P.t > 0.45 && P.hotRoll == null) P.hotRoll = rng() < this.D.hot * clamp(0.55 + qb.p.poi / 200, 0.6, 1.05);
    if (fr && fr.d < this.D.hotD && P.hotRoll) { // he sees the free rusher: get it out now
      let best = null, bo = 0.9;
      for (const r of this.eligibles()) { if (r.route === ROUTES.block || r === qb) continue; let open = 99; for (const d of this.actors) if (!d.off && d.down <= 0) open = Math.min(open, dist(d, r)); if (open > bo) { bo = open; best = r; } }
      if (best) return this.throwTo(best);
      return this.throwAway(qb);
    }
    if (P.t < P.readT) return;
    if (P.t < P.nextRead) return; P.nextRead = P.t + 0.18;
    let pressure = 99; for (const d of this.actors) if (!d.off) pressure = Math.min(pressure, dist(d, qb));
    let best = null, bs = -1e9;
    for (const r of this.eligibles()) {
      if (r.route === ROUTES.block) continue;
      let open = 99; for (const d of this.actors) if (!d.off && d.down <= 0) open = Math.min(open, dist(d, r));
      let s = Math.min(open, 6) + (r.x - P.los) * 0.025 + (P.play.primary === r.k ? 0.6 : 0) - (r.x < P.los && this.togo > 5 ? 1 : 0);
      if (r.rname === 'screen' || r.rname === 'bubble') s -= pressure < 3 || P.play.primary === r.k ? 0.3 : 2.4; // a screen is the outlet, or the called play
      if (!this.isHuman(qb.team) && this.vsHuman && this.D.read === 0) s += rng() * 3; // rookie: the CPU QB doesn't always find the open man
      r._open = open; if (s > bs) { bs = s; best = r; }
    }
    if (!best) return;
    const careful = this.vsHuman && !this.isHuman(qb.team) && this.D.read >= 2; // legend: won't throw into a crowd unless he has to
    if (careful && best._open < 1.4 && P.t < 3.6 && pressure > 1.4) return;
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
      const rx = this.cpuDef(a) ? this.D.react : 1;
      const po = this.passOff(), mine = (a.man === B.tgt && !(P.cov === 'zone' && a.zone && !a.zone.deep)) || (po && po.by === a.k && po.r === B.tgt);
      const reach = B.T ? Math.max(9, this.speed(a) * Math.max(0, B.T - B.t) * 0.9) : 9; // a long lob gives far-off defenders time to get there
      const zu = P.cov === 'zone' && a.zone && !a.zone.deep && B.lx < P.los + 8 ? 0.6 : 1; // short stuff in front of an underneath zone is a step slow
      if (dl < reach * rx * zu || mine) { a.tx = B.lx; a.ty = B.ly; a.mult = (0.95 + a.p.cov / 1000) * (0.9 + 0.1 * rx); return; }
      a.tx = B.lx; a.ty = B.ly; a.mult = 0.7; return;
    }
    const runnerLoose = P.handed && (play.kind === 'run' || P.caught || P.crossed || P.scramble || P.intBy);
    if (P.intBy) { // offense chasing an interception: the defenders block
      let best = null, bd = 1e9; for (const o of this.actors) if (o.off && o.down <= 0) { const dd = dist(o, c); if (dd < bd) { bd = dd; best = o; } }
      if (best) { a.tx = best.x; a.ty = best.y; } return;
    }
    if (play.kind === 'run' && !P.handed && !P.match && !DLS.includes(a.k) && !a.blitz) { // read step: linebackers and DBs fill toward the hole
      a.tx = P.los + (a.k.startsWith('LB') ? 3.5 : 7); a.ty = a.y + (P.holeY - a.y) * 0.3; a.mult = 0.35; return;
    }
    if (play.kind === 'run' && P.handed && !P.crossed && !P.caught && a === this.edgeMan()) { // set the edge: stay outside the runner and turn him back inside
      const side = Math.sign(P.holeY - P.cy), E = this.D.edge;
      a.tx = Math.max(c.x + 0.8, P.los + 0.3); a.ty = clamp(c.y + side * (0.6 + 1.2 * E), 1, FW - 1); a.mult = 0.9 + 0.12 * E; return;
    }
    if (runnerLoose || (play.kind === 'run' && !P.handed)) { this.pursue(a, c, 0.85 + 0.15 * (this.D.edge - 1), 1.2 + 0.5 * (this.D.edge - 1)); if (a.x > c.x + 4) a.mult = 1.05; return; } // take good angles, deep help comes downhill
    // pass play, ball held by QB
    const qb = this.get('QB');
    if (DLS.includes(a.k)) { this.pursue(a, qb, 0.0); if (!P.match) a.mult = 0.9; return; }
    if (a.blitz) { if (P.t < 0.3) { a.tx = a.x; a.ty = a.y; return; } this.pursue(a, qb, 0.0); a.mult = 0.9; return; } // a beat to read the snap, then go
    if (P.cov === 'zone' && a.zone) return this.aiZone(a, qb);
    const po = this.passOff();
    if (po && a.k === po.by) { // switched onto the back running up the sideline: stay on top of him
      const r = po.r, lag = 0.3 / this.D.react; a.tx = r.x + r.vx * lag + 1.0; a.ty = r.y + r.vy * lag; a.mult = 1.0 + 0.2 * (this.D.react - 1); return;
    }
    if (po && a.k === po.lb && dist(this.get(po.by), po.r) < 3.5) { a.tx = P.los + 7; a.ty = clamp(qb.y + (P.cy - qb.y) * 0.4, 4, FW - 4); a.mult = 0.7; return; } // passed him off; drop underneath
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
      const press = P.cov === 'blitz' ? 0.75 : 1; // behind a blitz the corners press and sit on the short routes
      const lag = (P.match ? 0.15 : (0.3 + (100 - a.p.cov) / 250 - (r.p.rte - 65) / 250) * press) / (this.cpuDef(a) ? this.D.react : 1); // crisp routes leave the defender guessing
      const cushion = P.match ? 0.3 : (a.k === 'S' ? 2 : a.k === 'LB3' ? 1 : 1.2) * press;
      a.tx = r.x + r.vx * lag + (r.x < a.x0 - 1 ? 0 : cushion); a.ty = r.y + r.vy * lag;
      a.mult = ((P.match ? 1.1 : 0.97) + a.p.cov / 1200) * (this.cpuDef(a) ? this.D.cov : 1);
    }
  }
  // zone: drop to a landmark, then play the most dangerous receiver who comes into the zone.
  // Deep defenders stay on top of everything; underneath defenders sit under the routes and let the deep ones go
  aiZone(a, qb) {
    const P = this.play, Z = a.zone, rx = this.cpuDef(a) ? this.D.react : 1, lag = 0.28 / rx;
    const zx = Z.deep ? P.los + Math.min(15, 10 + P.t * 2.5) : P.los + (Z.flat ? 7.5 : 10.5);
    let best = null, bs = -1e9;
    for (const e of this.eligibles()) {
      if (!e || e.route === ROUTES.block || e.down > 0 || Math.abs(e.y - Z.y) > Z.w || e.x < P.los - 1) continue;
      if (Z.deep ? e.x < P.los + 9 : e.x > P.los + 15) continue;
      const sc = Z.deep ? e.x : -Math.hypot(e.x - zx, e.y - Z.y);
      if (sc > bs) { bs = sc; best = e; }
    }
    const qbShade = (qb.y - P.cy) * 0.25; // eyes on the quarterback: the zone shifts where he looks
    if (best) {
      const ex = best.x + best.vx * lag, ey = best.y + best.vy * lag;
      if (Z.deep) { a.tx = Math.max(zx, ex + 1.5); a.ty = ey * 0.85 + Z.y * 0.15; }
      else { a.tx = clamp(ex + 2, zx - 1, zx + 3); a.ty = ey * 0.55 + Z.y * 0.45; } // underneath: hold the depth and wall off, don't chase
    } else { a.tx = zx; a.ty = clamp(Z.y + qbShade, 2, FW - 2); }
    a.mult = (0.93 + a.p.cov / 1200) * (this.cpuDef(a) ? this.D.cov : 1);
  }
  passOff() { // a back (or tight end) on a linebacker who heads up the sideline gets switched to a defensive back:
    // the corner on that side if his receiver broke inside, otherwise the deep safety
    const P = this.play; if (P.po) return P.po; if (P.match || P.cov === 'zone' || P.play.kind !== 'pass' || P.caught) return null;
    for (const lb of ['LB1', 'LB3']) {
      const a = this.get(lb), r = a && a.man; if (!r || r.route === ROUTES.block || !['RB', 'TE', 'FB'].includes(r.k)) continue;
      const side = Math.sign(r.y - P.cy) || 1, wide = Math.abs(r.y - P.cy) > 6;
      if (!(r.x > P.los + 2.5 / this.D.help && wide && r.vx > 2) && !(r.x > P.los + 10 / this.D.help && r.x > a.x - 0.5)) continue;
      let by = null;
      for (const k of ['CB1', 'CB2', 'S']) { // a DB on that side whose own man went inside is free to switch
        const d = this.get(k); if (!d || d.eng || d.down > 0 || Math.sign(d.y0 - P.cy) !== side) continue;
        const m = d.man; if (!m || m.route === ROUTES.block || Math.abs(m.y - P.cy) < Math.abs(m.y0 - P.cy) - 2.5) { by = k; break; }
      }
      if (!by && r.x > P.los + 5 / this.D.help && r.x > a.x - 1) by = 'S2'; // the deep safety comes over the top
      if (by) { P.po = { r, by, lb: lb }; return P.po; }
    }
    return null;
  }
  edgeMan() { // on an outside run, the defender lined up widest on that side (a DE or OLB) sets the edge
    const P = this.play; if (P.edgeK !== undefined) return P.edgeK && this.get(P.edgeK);
    P.edgeK = null; if (Math.abs(P.holeY - P.cy) < 8) return null;
    const side = Math.sign(P.holeY - P.cy); let best = null;
    for (const a of this.actors) if (!a.off && (DLS.includes(a.k) || a.k.startsWith('LB')) && (!best || (a.y0 - best.y0) * side > 0)) best = a;
    P.edgeK = best ? best.k : null; return best;
  }
  pursue(a, c, lead, cap) {
    lead = lead === undefined ? 0.45 : lead;
    const sp = this.speed(a), dd = dist(a, c), t = Math.min(cap || 1.2, dd / sp) * lead;
    a.tx = c.x + c.vx * t; a.ty = c.y + c.vy * t;
  }

  // ---------- results ----------
  endPlay(r) {
    const P = this.play; if (P.ended) return; P.ended = true;
    if (P.ret) return this.endReturn(r);
    if (this.conv) return this.endConv(r);
    const o = this.poss, d = 1 - o, B = this.ball;
    B.s = 2; this.phase = 'dead'; this.deadT = 1.7;
    const c = P.carrier, los = P.los;
    // offensive holding wipes out a gain; the defense declines it when the play went badly for the offense
    if (P.hold && (r.type === 'td' || ((r.type === 'tackle' || r.type === 'oob') && r.spot - los > 0))) {
      const who = rng.pick(this.actors.filter(a => a.off && (OLS.includes(a.k) || a.k === 'TE')));
      this.throwFlag(who, 'HOLDING', 'Offense · 10 yards · replay ' + ['', '1st', '2nd', '3rd', '4th'][this.down] + ' down', o);
      this.deadT = 2.3; this.sfx('whistle');
      this.after = () => { const yd = Math.min(10, Math.floor(los / 2)); this.x = Math.round((los - yd) * 2) / 2; this.togo = Math.max(1, Math.round(this.togo + yd)); this.ballY = clamp(P.carrier.y, CY - 7, CY + 7); this.nextSnap(); };
      return;
    }
    let text = '', sub = '';
    const gain = r.spot !== undefined ? Math.round(r.spot - los) : 0;
    // stats for the play
    const isRun = P.play.kind === 'run' || (P.carrier.k === 'QB' && !P.thrown);
    const credit = (yds, td) => {
      if (P.caught) { this.stat(P.passer, 'py', yds); this.stat(P.caught.r, 'rcy', yds); if (td) { this.stat(P.passer, 'ptd', 1); this.stat(P.caught.r, 'rctd', 1); } }
      else if (isRun && r.type !== 'sack') { this.stat(c, 'ra', 1); this.stat(c, 'ry', yds); if (td) this.stat(c, 'rtd', 1); }
    };
    let clockRun = true, next;
    if (r.type === 'td' || r.type === 'deftd') P.cel = c; // he celebrates in the end zone before the replay
    if (r.type === 'dpi') {
      this.throwFlag(r.by || { x: r.spot, y: c.y }, 'PASS INTERFERENCE', 'Defense · automatic first down', d);
      this.setMsg('FLAG: PASS INTERFERENCE', 'Defense · ball at the ' + this.yardText(r.spot) + ' · 1st down', 2.3); this.deadT = 2.3; this.sfx('whistle');
      this.after = () => { this.x = clamp(Math.round(r.spot), 1, 99); this.down = 1; this.togo = Math.min(10, Math.ceil(100 - this.x)); this.ballY = clamp(c.y, CY - 7, CY + 7); this.nextSnap(); };
      return;
    } else if (r.type === 'td') {
      credit(Math.round(100 - los), true);
      this.score[o] += 6; text = 'TOUCHDOWN!'; sub = this.teams[o].ab + ' ' + (P.caught ? P.caught.r.p.last + ' catch' : c.p.last + ' run');
      clockRun = false; this.sfx('td'); next = () => this.afterScore(o, true);
      this.cutScene('td', P.caught ? P.caught.r : c, Math.round(100 - los) + (P.caught ? '-yard catch' : '-yard run'));
    } else if (r.type === 'deftd') {
      this.score[d] += 6; text = P.fumRec ? 'SCOOP AND SCORE!' : 'PICK SIX!'; sub = c.p.last + ' takes it back';
      if (P.intBy) this.stat(P.intBy, 'dtd', 1);
      clockRun = false; this.sfx('td'); next = () => this.afterScore(d, true);
      this.cutScene('pick6', c, P.fumRec ? 'Scoops it up and scores' : 'Takes it back for six');
    } else if (r.type === 'intend') {
      const ez = !r.tb && r.spot >= 100, nx = ez ? 20 : 100 - clamp(r.spot, 0.5, 99.5);
      text = r.tb || ez ? 'Touchback' : P.fumRec ? 'FUMBLE RECOVERED' : 'INTERCEPTED'; sub = this.teams[d].ab + ' ball on the ' + this.yardText(nx);
      clockRun = false; next = () => this.changePoss(nx);
      if (P.intBy && !P.fumRec) this.cutScene('pick', P.intBy, 'Picks off ' + P.passer.p.last, P.passer);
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
      if (spot <= 0) { text = 'SAFETY!'; this.score[d] += 2; next = () => this.changePoss(35); this.sfx('sack'); this.cutScene('safety', r.by || this.nearestTo(c, false), 'Two points for ' + this.teams[d].ab, c); }
      else {
        next = () => this.advance(spot, r.type);
        if (r.type === 'sack') this.cutScene('sack', r.by || this.nearestTo(c, false), 'Drops ' + c.p.last + ' for a loss of ' + Math.abs(gain), c);
        else if (gain >= 35) this.cutScene('big', c, gain + '-yard ' + (P.caught ? 'catch and run' : 'run'));
      }
      if (r.type === 'tackle') this.sfx('tackle');
    }
    if (clockRun && !P.preview) { P.runoff = this.hurry(o) ? 6 : 16; }
    this.sfx('whistle');
    if (r.type !== 'td' && r.type !== 'deftd' && (gain >= 15 || r.type === 'intend')) this.sfx('cheer');
    this.setMsg(text, sub, 1.7);
    this.rollTrenchInjury();
    if (P.inj) this.applyInjury(P.inj);
    this.after = () => { const nn = next; this.applyRunoff(P); this.ballY = clamp(P.carrier.y, CY - 7, CY + 7); nn(); };
    this.cpuTimeout();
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
    if (this.quarter > 4) return this.endGame();
    if (td) { // try for one (kick) or two (any play from the 2)
      this.conv = { team }; this.poss = team; this.x = 98; this.down = 1; this.togo = 2; this.ballY = CY;
      return this.startCall();
    }
    this.checkClockThen(() => this.kickoffTo(1 - team, 'Kickoff'));
  }
  finishConv() { const t = this.conv.team; this.conv = null; this.checkClockThen(() => this.kickoffTo(1 - t, 'Kickoff')); }
  endConv(r) {
    const o = this.poss; this.ball.s = 2; this.phase = 'dead'; this.deadT = 1.7; this.sfx('whistle');
    if (r.type === 'td') { this.score[o] += 2; this.setMsg('Two-point try is GOOD!', '', 1.7); this.sfx('td'); }
    else { this.setMsg('Two-point try fails', '', 1.7); if (r.type === 'sack') this.sfx('sack'); }
    this.after = () => this.finishConv();
  }
  // ---------- injuries ----------
  // a hard hit can hurt the ball carrier (or, less often, the tackler). Big hits and sacks are the riskiest
  rollInjury(c, a, big) {
    const P = this.play; if (!this.injOn || this.conv || P.preview || P.inj) return;
    if (rng() >= (big ? 0.043 : 0.021)) return; // a little under the old rate, since the trenches now take some injuries too
    const v = rng() < 0.7 ? c : a; if (!v || !v.p || v.p.temp) return; // 70% the ball carrier, 30% the tackler
    P.inj = { a: v, ...injuryRoll() };
  }
  // the trenches: now and then a lineman or linebacker gets hurt blocking, rushing or taking on a block
  rollTrenchInjury() {
    const P = this.play; if (!this.injOn || this.conv || P.preview || P.inj || P.ret) return;
    if (rng() >= 0.006) return;
    const pool = this.actors.filter(a => /^(OL|DL|LB)/.test(a.k) && a.p && !a.p.temp && !this.out.has(a.p.id)); if (!pool.length) return;
    P.inj = { a: pool[Math.floor(rng() * pool.length)], ...injuryRoll() };
  }
  applyInjury(I) {
    const a = I.a, p = a.p; this.out.add(p.id);
    this.stat(a, 'injS', I.sev); this.box[p.id].inj = I.weeks;
    const who = (p.pos || a.k) + ' ' + p.last, how = this.league ? injText(I.weeks) : 'out for the game';
    this.injList.push({ pid: p.id, team: a.team, name: (p.first ? p.first[0] + '. ' : '') + p.last, pos: p.pos || a.k, sev: I.sev, weeks: I.weeks });
    if (this.msg) this.msg.s = who + ' is hurt · ' + how;
    if (I.sev === 1) this.startHelpOff(a);
    else { a.down = 99; this.cutScene(I.sev === 2 ? 'inj2' : 'inj3', a, (I.sev === 2 ? 'Helped off · ' : 'Carted off · ') + how); this.deadT = Math.max(this.deadT, I.sev === 3 ? 5.6 : 5.0); }
  }
  // minor injury: he stays down, a trainer and a teammate jog out and help him limp to the nearer sideline.
  // They are drawn as extra figures, so the next play can be called while they walk off
  startHelpOff(a) {
    const side = a.y < CY ? -1 : 1, edge = side < 0 ? -2.5 : FW + 2.5, mate = this.actors.filter(x => x.team === a.team && x !== a).sort((u, v) => dist(u, a) - dist(v, a))[0];
    a.hide = true; if (mate) mate.hide = true;
    this.helpOff = { t: 0, team: a.team, side, x: a.x, y: a.y, num: a.p.num, face: a.face,
      f: [{ x: a.x, y: a.y, kind: 0, anim: 0, sk: skinOf(a.p), bd: bodyOf(a.p) }, { x: mate ? mate.x : a.x - 3, y: mate ? mate.y : a.y, kind: 1, anim: 0, num: mate ? mate.p.num : 0, sk: mate ? skinOf(mate.p) : 2, bd: mate ? bodyOf(mate.p) : 0 }, { x: a.x + 2, y: edge, kind: 2, anim: 0, sk: (a.p.id || 0) % 6 }] };
    this.deadT = Math.max(this.deadT, 5.2);
  }
  stepHelpOff(dt) {
    const H = this.helpOff; if (!H) return; H.t += dt;
    const [inj, mate, tr] = H.f, walk = (f, tx, ty, sp) => { const dx = tx - f.x, dy = ty - f.y, m = Math.hypot(dx, dy); if (m < 0.05) return; const s = Math.min(m, sp * dt); f.x += dx / m * s; f.y += dy / m * s; f.anim += s * 0.9; };
    if (H.t < 1.7) { walk(mate, inj.x - 0.9, inj.y - H.side * 0.2, 5); walk(tr, inj.x + 0.9, inj.y + H.side * 0.2, 6.5); inj.down = true; return; }
    inj.down = false; // up on his feet, an arm over each of them, and a slow walk to the sideline
    const sp = 3.2, ty = H.side < 0 ? -3.5 : FW + 3.5;
    walk(inj, inj.x, ty, sp); mate.x = inj.x - 0.9; mate.y = inj.y - H.side * 0.15; tr.x = inj.x + 0.9; tr.y = inj.y + H.side * 0.15; mate.anim = tr.anim = inj.anim;
    if (Math.abs(inj.y - ty) < 0.1 || H.t > 20) this.helpOff = null;
  }
  nearestTo(c, off) { let best = null, bd = 1e9; for (const a of this.actors) if (a.off === off) { const d = dist(a, c); if (d < bd) { bd = d; best = a; } } return best; }
  // big moments get a cut scene; it plays during the dead-ball time and can be skipped with A or a tap
  cutScene(k, hero, sub, victim) {
    if (!hero || !hero.p) return;
    this.cut = { id: ++this.cutId, k, tm: hero.team, num: hero.p.num, name: (hero.p.first ? hero.p.first[0] + '. ' : '') + hero.p.last, sub: sub || '', vt: victim ? victim.team : 1 - hero.team, sk: skinOf(hero.p), vsk: victim && victim.p ? skinOf(victim.p) : (hero.p.num * 3 + 1) % 6, age: 0, skip: false };
    this.deadT = Math.max(this.deadT, 4.4); if (this.msg) this.msg.time = Math.max(this.msg.time, 4.4); // 1 s to see the end of the play, then the scene
  }
  nextSnap() { this.checkClockThen(() => { this.startCall(); }); }
  checkClockThen(fn) {
    if (this.clock > 0) { this.twoMinute(); return fn(); }
    this.sfx('buzzer');
    // quarter over
    if (this.quarter === 2) { this.quarter = 3; this.clock = this.qlen; this.tos = [3, 3]; return this.beginBreak(2, () => this.kickoffTo(1 - this.recvFirst, 'Second half')); }
    if (this.quarter < 4) { this.quarter++; this.clock = this.qlen; return this.beginBreak(this.quarter - 1, () => { this.setMsg('Teams switch ends', '', 1.2); fn(); }); }
    if (this.score[0] !== this.score[1] || (!this.playoff && this.quarter >= 5)) return this.endGame();
    // overtime: sudden death
    this.quarter++; this.clock = this.qlen; this.tos = [2, 2];
    this.setMsg('Overtime', 'Next score wins', 1.5);
    return this.kickoffTo(rng() < 0.5 ? 0 : 1, 'Overtime');
  }
  // between quarters: a scoreboard by quarter and the players having the best games so far
  beginBreak(q, fn) {
    this.qsc = this.qsc || []; this.qsc.push(this.score.slice());
    this.brk = { q, t: 0, qs: this.qsc.map((sc, i) => i ? [sc[0] - this.qsc[i - 1][0], sc[1] - this.qsc[i - 1][1]] : sc.slice()), stars: this.gameStars(3) };
    this.brkFn = fn; this.phase = 'break'; this.msg = null; this.cut = null; this.sfx('cheer');
  }
  endBreak() { const fn = this.brkFn; this.brk = null; this.brkFn = null; this.phase = 'dead'; this.deadT = 0; this.after = null; fn(); }
  gameStars(n) {
    const g = (b, k) => b[k] || 0, rows = [], pl = (n, w) => n + ' ' + w + (n === 1 ? '' : w.endsWith('ch') ? 'es' : 's');
    for (const id in this.box) {
      const b = this.box[id]; if (!b.nm) continue;
      const v = g(b, 'py') / 25 + g(b, 'ptd') * 4 - g(b, 'pint') * 2.5 + (g(b, 'ry') + g(b, 'rcy')) / 10 + (g(b, 'rtd') + g(b, 'rctd')) * 6 + g(b, 'rec') * 0.5
        + g(b, 'tk') + g(b, 'sk') * 3 + g(b, 'int') * 5 + g(b, 'dtd') * 6 + g(b, 'fgm') * 3;
      if (v < 1) continue;
      const parts = [];
      if (g(b, 'pa')) parts.push(g(b, 'pc') + '/' + g(b, 'pa') + ' passing, ' + g(b, 'py') + ' yds' + (g(b, 'ptd') ? ', ' + g(b, 'ptd') + ' TD' : '') + (g(b, 'pint') ? ', ' + g(b, 'pint') + ' INT' : ''));
      if (g(b, 'ra')) parts.push((g(b, 'ra') === 1 ? '1 carry, ' : g(b, 'ra') + ' carries, ') + '' + g(b, 'ry') + ' yds' + (g(b, 'rtd') ? ', ' + g(b, 'rtd') + ' TD' : ''));
      if (g(b, 'rec')) parts.push(pl(g(b, 'rec'), 'catch') + ', ' + g(b, 'rcy') + ' yds' + (g(b, 'rctd') ? ', ' + g(b, 'rctd') + ' TD' : ''));
      if (g(b, 'tk') || g(b, 'sk') || g(b, 'int')) parts.push([g(b, 'tk') && pl(g(b, 'tk'), 'tackle'), g(b, 'sk') && pl(g(b, 'sk'), 'sack'), g(b, 'int') && g(b, 'int') + ' INT', g(b, 'dtd') && g(b, 'dtd') + ' TD'].filter(Boolean).join(', '));
      if (g(b, 'fga')) parts.push(g(b, 'fgm') + '/' + g(b, 'fga') + ' field goals');
      rows.push({ v, tm: b.team, num: b.num, name: b.nm, pos: b.pos, line: parts.slice(0, 2).join(' · ') });
    }
    return rows.sort((a, b) => b.v - a.v).slice(0, n).map(({ v, ...r }) => r);
  }
  // ---------- special teams: kickoffs, punts, field goals, extra points ----------
  // The kicking team is always `poss` while the ball is in the air and kicks toward x = 100.
  // When the return man gets the ball the field is mirrored and the return becomes a normal live play.
  stPlayers(t, n, score, used) {
    const out = t.players.filter(p => p.pos !== 'QB' && p.pos !== 'K' && !used.has(p.id) && !(p.inj > 0) && !this.out.has(p.id)).sort((a, b) => score(b) - score(a)).slice(0, n);
    for (const p of out) used.add(p.id);
    while (out.length < n) { const p = makePlayer('LB', 45, 30); p.first = 'Walk-on'; p.temp = true; p.num = 90 + out.length; out.push(p); }
    return out;
  }
  startKick(type, label) {
    this.lastRunoff = 0; this.flag = null; this.koCtl = null;
    const o = this.poss, d = 1 - o, To = this.teams[o], Td = this.teams[d], Lo = lineup(To, this.out), Ld = lineup(Td, this.out);
    const uo = new Set([Lo.K[0].id, Lo.QB[0].id]), ud = new Set(), A = [];
    const mk = (k, team, p, x, y) => {
      const a = { k, team, off: team === o, p: this.adjP(p, team), x, y: clamp(y, 1, FW - 1), vx: 0, vy: 0, eng: null, shed: 0, shedCD: 0, down: 0, dive: 0, wi: 0, face: team === o ? 1 : -1, anim: 0, mash: [], tx: 0, ty: 0, mult: 1 };
      a.x0 = a.x; a.y0 = a.y; a.touched = false; a.assign = null; A.push(a); return a;
    };
    const cover = p => p.spd + p.tkl * 0.7, block = p => p.blk + p.spd * 0.5 + p.str * 0.3, rush = p => p.str + p.spd * 0.6 + (p.pos === 'DL' ? 30 : p.pos === 'LB' ? 15 : 0);
    const retScore = p => (['RB', 'WR', 'CB'].includes(p.pos) ? 40 : 0) + p.spd * 1.5 + p.hnd * 0.5;
    let los = this.x, cy = clamp(this.ballY, CY - 6, CY + 6);
    if (type === 'ko') {
      los = 35; cy = CY;
      mk('K', o, Lo.K[0], los - 6, cy);
      this.stPlayers(To, 10, cover, uo).forEach((p, i) => mk('C' + (i + 1), o, p, los - 0.5, 4 + (i < 5 ? i : i + 1) * (FW - 8) / 10));
      const kr = this.stPlayers(Td, 1, retScore, ud)[0];
      this.stPlayers(Td, 10, block, ud).forEach((p, i) => i < 5 ? mk('R' + (i + 1), d, p, los + 12, 8 + i * 9.3)
        : i < 9 ? mk('R' + (i + 1), d, p, los + 30, 12 + (i - 5) * 9.8) : mk('R10', d, p, los + 54, cy + 7));
      mk('KR', d, kr, los + 62, cy - 3);
    } else if (type === 'punt') {
      mk('P', o, Lo.K[0], Math.max(los - 13, -8.5), cy); // backed up: he stays inside the end zone
      const gun = this.stPlayers(To, 2, cover, uo);
      const line = Lo.OL.filter(p => !uo.has(p.id)); line.forEach(p => uo.add(p.id));
      const rest = this.stPlayers(To, 8 - line.length, block, uo), L8 = line.concat(rest);
      [-6.6, -4.4, -2.2, 0, 2.2, 4.4, 6.6].forEach((dy, i) => mk('C' + (i + 1), o, L8[i], los, cy + dy));
      mk('C8', o, gun[0], los, 4); mk('C9', o, gun[1], los, FW - 4); mk('C10', o, L8[7], los - 6, cy + 1);
      const kr = this.stPlayers(Td, 1, retScore, ud)[0];
      this.stPlayers(Td, 6, rush, ud).forEach((p, i) => mk('R' + (i + 1), d, p, los + 1.2, cy + [-5.5, -3.3, -1.1, 1.1, 3.3, 5.5][i]));
      this.stPlayers(Td, 2, cover, ud).forEach((p, i) => mk('R' + (i + 7), d, p, los + 1.5, i ? FW - 6 : 6));
      this.stPlayers(Td, 2, block, ud).forEach((p, i) => mk('R' + (i + 9), d, p, los + 14, cy + (i ? 8 : -8)));
      mk('KR', d, kr, Math.min(los + 42, 96), cy);
    } else { // field goal or extra point: snap to the holder 7 yards back
      mk('K', o, Lo.K[0], los - 9.5, cy - 2); mk('H', o, Lo.QB[0], los - 7, cy).pose = 'kn';
      const line = Lo.OL.concat(Lo.TE).filter(p => !uo.has(p.id)); line.forEach(p => uo.add(p.id));
      const L9 = line.concat(this.stPlayers(To, Math.max(0, 9 - line.length), block, uo));
      for (let i = 0; i < 9; i++) mk('C' + (i + 1), o, L9[i], los, cy + (i - 4) * 2.2);
      const front = Ld.DL.concat(Ld.LB); front.forEach(p => ud.add(p.id));
      const R = front.concat(this.stPlayers(Td, 11 - front.length, rush, ud));
      for (let i = 0; i < 10; i++) mk('R' + (i + 1), d, R[i], los + 1.1, cy + (i - 4.5) * 2);
      mk('R11', d, R[10], los + 8, cy);
    }
    this.x = los;
    this.actors = A;
    this.ball = { x: los, y: cy, z: KICK_Z, s: 2 };
    this.kick = { type, stage: 'ready', t: 0, pw: 0, aim: 0, pwSet: null, aimSet: null, mash: 0, onside: false, fc: false, fl: null, side: 0, stickY: 0 };
    this.play = { play: { kind: 'kick', name: type }, t: 0, los, cy, holeY: cy, fdx: 100, handed: false, carrier: A[0], kick: true, preview: false };
    this.phase = 'kick';
    for (const t of [0, 1]) this.userDef[t] = t === d ? (type === 'ko' || type === 'punt' ? 'KR' : 'R5') : 'C5';
    const sub = type === 'fg' ? Math.round(117 - los) + ' yards' : type === 'ko' ? this.teams[o].ab + ' kicks to ' + this.teams[d].ab : '';
    this.setMsg(label, sub, 1.1);
  }
  cpuPower() {
    const K = this.kick, k = this.get(K.type === 'punt' ? 'P' : 'K').p.kpw;
    if (K.type === 'ko') return clamp(rng.norm(0.8 + k * 0.001, 0.14), 0.35, 0.97);
    return clamp(rng.norm(0.85, 0.08), 0.4, 0.95);
  }
  cpuOnside() {
    const o = this.poss, diff = this.score[o] - this.score[1 - o];
    return this.quarter >= 4 && this.clock < 150 && diff < 0 && diff >= -16;
  }
  stepKick(dt) {
    const K = this.kick, P = this.play, o = this.poss, d = 1 - o;
    K.t += dt; P.t += dt;
    const human = this.isHuman(o), inp = this.inputs[o], dinp = this.inputs[d], place = K.type === 'fg' || K.type === 'pat';
    for (const a of this.actors) { a.tx = a.x; a.ty = a.y; a.mult = 1; if (a.down > 0) a.down -= dt; }
    if (K.stage === 'ready') { if (K.t > 0.9) { K.stage = human && K.type === 'ko' ? 'sweep' : 'meter'; K.t = 0; } }
    else if (K.stage === 'sweep') { // kickoff: the arrow sweeps sideline to sideline, A locks the direction, B kicks it onside
      K.side = Math.sin(K.t * 2.1);
      if (inp.bp) { K.onside = true; K.side = 0; K.pwSet = 0.2; K.stage = 'go'; K.t = 0; this.sfx('tick'); }
      else if (inp.ap || K.t > 15) { this.sfx('tick'); K.stage = 'meter'; K.t = 0; }
    }
    else if (K.stage === 'meter') { // A sets the power (the bar sweeps up and back down)
      const ph = (K.t * 0.95) % 2; K.pw = ph < 1 ? ph : 2 - ph;
      if (human) {
        if (K.type === 'ko' && inp.bp) { K.onside = true; K.pwSet = 0.2; K.stage = 'go'; K.t = 0; this.sfx('tick'); }
        else if (inp.ap || K.t > 15) { K.pwSet = K.pw; this.sfx('tick'); K.stage = place ? 'aim' : 'go'; K.t = 0; }
      } else if (K.t > 0.8) { K.pwSet = this.cpuPower(); K.onside = K.type === 'ko' && this.cpuOnside(); if (K.type === 'ko') K.side = clamp(rng.norm(0, 0.6), -1, 1); K.stage = place ? 'aim' : 'go'; K.t = 0; }
    } else if (K.stage === 'aim') { // A stops the needle; the middle is straight through the uprights
      K.aim = Math.sin(K.t * (3.0 + (117 - P.los) * 0.045));
      if (human) { if (inp.ap || K.t > 15) { K.aimSet = K.aim; this.sfx('tick'); K.stage = 'go'; K.t = 0; } }
      else if (K.t > 0.7) { K.aimSet = 0; K.stage = 'go'; K.t = 0; }
    } else if (K.stage === 'go') this.kickGo();
    else if (K.stage === 'air') this.kickAir(dt);
    else if (K.stage === 'loose') this.kickLoose();
    if ((place || K.type === 'punt') && this.isHuman(d) && dinp.ap && (K.stage === 'go' || K.stage === 'aim')) K.mash += dinp.ap; // mash A to get a hand on it
    if ((K.type === 'punt' || (K.type === 'ko' && !K.onside)) && this.isHuman(d) && dinp.bp && !K.fc && (K.stage === 'air' || K.stage === 'go')) { K.fc = true; this.sfx('tick'); }
    for (const a of this.actors) if (a.kickT != null) { // contact, then the follow-through with the leg up high
      a.kickT += dt; a.pose = a.kickT < 0.1 ? 'k2' : a.kickT < 0.7 ? 'k3' : ''; a.tx = a.x; a.ty = a.y;
      if (a.kickT >= 0.7) a.kickT = null;
    }
    this.coverControl(o, dt);
    this.move(dt);
  }
  // kickoffs and punts: once the ball is in the air the kicking team's human runs a cover man
  // (the one nearest where it will come down), and B switches to whoever is closest to the ball
  coverControl(o) {
    const K = this.kick; if (!K || this.phase !== 'kick' || !this.isHuman(o) || K.type === 'fg' || K.type === 'pat' || (K.stage !== 'air' && K.stage !== 'loose')) return;
    const inp = this.inputs[o], cover = this.actors.filter(a => a.k[0] === 'C' && a.down <= 0), F = K.fl, B = this.ball;
    const near = (x, y) => cover.slice().sort((u, v) => Math.hypot(u.x - x, u.y - y) - Math.hypot(v.x - x, v.y - y))[0];
    if (this.koCtl == null) { const c = near(F.lx, F.ly); if (c) this.koCtl = c.k; }
    if (inp.bp) { const c = this.nextSwitch(cover, B.x, B.y, this.koCtl, o); if (c) { this.koCtl = c.k; this.sfx('tick'); } }
    const me = this.get(this.koCtl); if (!me || me.down > 0) return;
    const m = Math.hypot(inp.ax, inp.ay), fl = this.flipped() ? -1 : 1;
    if (m > 0.2) { me.tx = me.x + fl * inp.ax / Math.max(1, m) * 3; me.ty = me.y + fl * inp.ay / Math.max(1, m) * 3; me.mult = 1; me.touched = true; }
  }
  // the next man to control: sorted by distance to (x, y); a fresh press takes the nearest one you don't already have, a quick repeat press the next one out
  // tier (optional): repeat presses run through the low tiers first (on pass defense: corners and safeties, then linebackers)
  nextSwitch(pool, x, y, cur, t, tier) {
    if (!pool.length) return null;
    const d = a => Math.hypot(a.x - x, a.y - y), near = pool.slice().sort((u, v) => d(u) - d(v));
    const L = tier ? [near[0], ...near.slice(1).sort((u, v) => tier(u) - tier(v) || d(u) - d(v))] : near;
    this.swT = this.swT || [0, 0]; this.swL = this.swL || [null, null]; const rep = this.gt - this.swT[t] < 1.6; this.swT[t] = this.gt;
    if (rep && this.swL[t]) { // keep walking the order fixed on the first press, so players moving around don't shuffle it
      const keys = this.swL[t].filter(k => pool.some(a => a.k === k)), i = keys.indexOf(cur);
      const k = keys[(i + 1) % keys.length]; return pool.find(a => a.k === k) || null;
    }
    this.swL[t] = L.map(a => a.k);
    return L[0].k !== cur ? L[0] : L[1] || L[0];
  }
  kickGo() {
    const K = this.kick, P = this.play, B = this.ball, los = P.los, cy = P.cy;
    if (K.type === 'ko') {
      const k = this.get('K'); k.tx = los - 0.9; k.ty = cy; k.mult = 0.8;
      const d = Math.hypot(k.tx - k.x, k.ty - k.y); if (d < 1.1) k.pose = 'k1'; // plant foot, leg back
      for (const a of this.actors) if (a.k[0] === 'C' && K.t > 0.25) { a.tx = a.x + 2; a.mult = 0.5; }
      if (d < 0.15 || K.t > 3) this.launch(); // contact only once he reaches the ball
      return;
    }
    const holder = this.get(K.type === 'punt' ? 'P' : 'H'), snapT = K.type === 'punt' ? 0.45 : 0.35;
    const spot = K.type === 'punt' ? holder.x : holder.x + 0.6; // the holder spots it just in front of him
    const f = Math.min(1, K.t / snapT); B.s = 1; B.x = los + (spot - los) * f; B.y = cy + (holder.y - cy) * f; B.z = f < 1 ? 0.6 : KICK_Z;
    if (K.t === 0 || P.snapped !== true) { P.snapped = true; this.sfx('snap'); }
    for (const a of this.actors) if (a.k[0] === 'R' && a.k !== 'R11') { a.tx = holder.x; a.ty = holder.y; a.mult = 0.3; }
    if (K.type === 'punt') {
      for (const k of ['C8', 'C9']) { const g = this.get(k); g.tx = g.x + 3; }
      for (const [r, g] of [['R7', 'C8'], ['R8', 'C9']]) { const a = this.get(r), b = this.get(g); a.tx = b.x + 0.8; a.ty = b.y; a.mult = 0.8; }
      if (K.t >= snapT) { // catch, two steps holding the ball out, drop it onto the foot
        holder.tx = holder.x + 2; holder.ty = holder.y; holder.mult = 0.3; holder.pose = K.t < 1.0 ? 'ph' : 'pd';
        B.x = holder.x + 0.55; B.y = holder.y; B.z = K.t < 1.0 ? 0.9 : 0.9 - Math.min(1, (K.t - 1.0) / 0.15) * (0.9 - KICK_Z);
      }
      if (K.t > 1.15) this.launch();
    } else {
      const k = this.get('K'); if (K.t > 0.2) { k.tx = B.x - 0.9; k.ty = holder.y + 0.3; k.mult = 0.75; }
      const d = K.t > 0.2 ? Math.hypot(k.tx - k.x, k.ty - k.y) : 9; if (d < 1.1) k.pose = 'k1';
      if ((K.t > 0.85 && d < 0.4) || K.t > 1.6) { this.kickAt = K.t; this.launch(); }
    }
  }
  launch() {
    const K = this.kick, P = this.play, B = this.ball, los = P.los, cy = P.cy, o = this.poss, d = 1 - o, human = this.isHuman(o);
    const kicker = this.get(K.type === 'punt' ? 'P' : 'K'), kck = kicker.p.kpw, kac = kicker.p.kac; // power sets distance, accuracy the spray
    const F = { t: 0 }; K.fl = F; K.stage = 'air'; K.t = 0; this.sfx('kick'); kicker.kickT = 0; kicker.pose = 'k2';
    if (K.type === 'fg' || K.type === 'pat') {
      const dist2 = 117 - los, hold = this.get('H');
      F.fx = B.x; F.fy = B.y; // off the toe, from where the holder spotted it
      const blocked = rng() < (this.isHuman(d) ? 0.012 + Math.min(K.mash, 16) * 0.011 : 0.025);
      let lat, short;
      if (human) {
        const range = (0.55 + 0.45 * K.pwSet) * (48 + kck * 0.14);
        short = range < dist2; K.range = range;
        lat = K.aimSet * 8 * (1.3 - kac / 200) + rng.norm(0, (0.35 + dist2 * 0.01) * (1.45 - kac / 160)) + (K.pwSet > 0.95 ? rng.norm(0, 2.2) : 0);
      } else {
        const p = clamp(1.08 - (dist2 - 20) * 0.014 + (kac - 70) * 0.003 + (kck - 70) * 0.002, 0.03, 0.99);
        if (rng() < p) { lat = clamp(rng.norm(0, 1.2), -2.6, 2.6); short = false; }
        else if (dist2 > 44 && rng() < 0.5) { short = true; lat = rng.norm(0, 1.5); }
        else { lat = (rng() < 0.5 ? -1 : 1) * (3.4 + rng() * 3); short = false; }
        K.range = short ? dist2 - 3 - rng() * 6 : dist2 + 12;
      }
      K.res = blocked ? 'block' : short ? 'short' : Math.abs(lat) < 3.08 ? 'good' : lat < 0 ? 'left' : 'right';
      if (blocked) { F.lx = F.fx + 3 + rng() * 3; F.ly = F.fy + rng.norm(0, 3); F.T = 0.7; F.h = 2.5; this.sfx('bump'); }
      else {
        const tr = short ? K.range : dist2 + 6, k2 = tr / dist2;
        F.lx = F.fx + (110 - F.fx) * k2; F.ly = F.fy + (CY + lat - F.fy) * k2; F.T = 0.6 + tr / 24; F.h = short ? 6 + tr * 0.1 : 17;
      }
      if (K.type === 'fg') this.clock = Math.max(0, this.clock - 5);
    } else if (K.type === 'punt' && rng() < (this.isHuman(d) ? 0.012 + Math.min(K.mash, 16) * 0.011 : 0.01) + (P.los <= 5 ? 0.04 : 0)) {
      F.fx = B.x; F.fy = B.y; F.lx = Math.max(B.x - 1.5 - rng() * 4.5, rng() < 0.3 ? -13 : -9.5); /* in the end zone it's usually smothered; now and then it squirts out the back */ F.ly = clamp(B.y + rng.norm(0, 3), 3, FW - 3); F.T = 0.8; F.h = 2.2; K.res = 'pblock'; this.sfx('bump');
    } else if (K.type === 'punt') {
      let gross;
      if (human) gross = K.pwSet > 0.96 ? 18 + rng() * 12 : 28 + K.pwSet * (20 + kck * 0.1);
      else { gross = rng.norm(40 + kck * 0.08, 5); if (los + gross > 97 && rng() < 0.65) gross = 100 - los - rng.int(3, 12); }
      gross = Math.round(clamp(gross, 10, 75));
      F.fx = B.x; F.fy = B.y; F.lx = Math.min(110, los + gross); F.ly = clamp(cy + rng.norm(0, 6), 4, FW - 4);
      F.T = 3.0 + gross * 0.03; F.h = (8 + gross * 0.12) * 1.4;
      K.res = F.lx >= 100 ? 'tb' : 'ret';
    } else if (K.onside) {
      F.fx = los; F.fy = cy; F.lx = los + 10.5 + rng() * 3; F.ly = cy + (rng() < 0.5 ? -1 : 1) * (6 + rng() * 6); F.T = 1.75; F.h = 6.5; K.res = 'onside';
    } else {
      F.fx = los; F.fy = cy; F.lx = Math.min(110, los + 42 + K.pwSet * (22 + kck * 0.06)); F.ly = clamp(CY + K.side * 15 + rng.norm(0, 3.5), 5, FW - 5);
      F.T = (2.6 + (F.lx - los) * 0.015) * 1.15; F.h = (10 + (F.lx - los) * 0.1) * 1.4;
      K.res = F.lx >= 109.5 ? 'tb' : 'ret';
    }
    // return blockers each pick up a man on the cover team
    if (K.type === 'ko' || K.type === 'punt') {
      const cov = this.actors.filter(a => a.k[0] === 'C');
      for (const r of this.actors.filter(a => a.k[0] === 'R').sort((a, b) => b.x - a.x)) {
        let bi = -1, bd = 1e9; cov.forEach((c, i) => { const dd = dist(r, c); if (dd < bd) { bd = dd; bi = i; } });
        if (bi >= 0) r.assign = cov.splice(bi, 1)[0];
      }
    }
  }
  kickAir(dt) {
    const K = this.kick, F = K.fl, B = this.ball, P = this.play;
    F.t += dt; const f = Math.min(1, F.t / F.T);
    B.s = 1; B.x = F.fx + (F.lx - F.fx) * f; B.y = F.fy + (F.ly - F.fy) * f; B.z = KICK_Z + f * 0.42 + Math.sin(f * Math.PI) * F.h; // leaves the toe, comes down into the returner's arms
    if (K.res === 'onside') { // skips off the turf a few yards out, then pops high
      const hop = 0.26; B.z = f < hop ? 0.15 + 0.25 * (1 - f / hop) : 0.15 + Math.sin((f - hop) / (1 - hop) * Math.PI) * F.h;
      if (f >= hop && !F.hopped) { F.hopped = true; this.sfx('bump'); }
    }
    if (K.type === 'punt') this.clock = Math.max(0, this.clock - dt);
    const place = K.type === 'fg' || K.type === 'pat';
    for (const a of this.actors) {
      if (place) { if (a.k[0] === 'R') { a.tx = this.get('H').x; a.ty = this.get('H').y; a.mult = 0.25; } continue; }
      if (K.res === 'onside') { a.tx = F.lx; a.ty = F.ly; continue; }
      if (a.k === 'KR') {
        const d = 1 - this.poss, inp = this.inputs[d], m = inp ? Math.hypot(inp.ax, inp.ay) : 0, fl = this.flipped() ? -1 : 1;
        if (this.isHuman(d) && m > 0.2) { a.tx = a.x + fl * inp.ax / Math.max(1, m) * 3; a.ty = a.y + fl * inp.ay / Math.max(1, m) * 3; a.touched = true; }
        else if (!a.touched) { a.tx = Math.min(F.lx, 108); a.ty = F.ly; }
        continue;
      }
      if (a.k[0] === 'C') { a.tx = Math.min(F.lx + 2, 100); a.ty = a.y * 0.55 + F.ly * 0.45; continue; }
      if (a.k === 'K' || a.k === 'P' || a.k === 'H') { a.tx = a.x + 2; a.ty = a.y * 0.8 + F.ly * 0.2; a.mult = 0.5; continue; }
      if (a.k[0] === 'R' && a.assign && F.t > 0.3) { const m = a.assign; a.tx = Math.min(F.lx, 100) + (m.x - Math.min(F.lx, 100)) * 0.45; a.ty = F.ly + (m.y - F.ly) * 0.45; }
    }
    if (f >= 1) this.kickLand();
  }
  kickLand() {
    const K = this.kick, F = K.fl, B = this.ball, P = this.play, o = this.poss, d = 1 - o;
    B.s = 2; B.z = 0.2;
    if (K.type === 'fg' || K.type === 'pat') return this.placeResult();
    const dead = (t, s, time, fn) => { this.phase = 'dead'; this.deadT = time; this.setMsg(t, s, time); this.after = fn; this.sfx('whistle'); };
    if (K.res === 'pblock') { // blocked punt: the defense takes over where it stops; in the end zone it's six
      const sx = F.lx, by = this.nearestTo(this.get('P'), false); this.sfx('sack');
      if (sx < -10) { this.score[d] += 2; this.cutScene('block', by, 'Blocked out of the end zone'); return dead('SAFETY!', 'Blocked punt', 2.2, () => this.changePoss(35)); }
      if (sx <= 0) { this.score[d] += 6; if (by) this.stat(by, 'dtd', 1); this.sfx('td'); this.cutScene('block', by, 'Blocks it and falls on it for six'); return dead('BLOCKED! TOUCHDOWN!', this.teams[d].ab + ' recovers in the end zone', 2.4, () => this.afterScore(d, true)); }
      this.cutScene('block', by, 'Gets a hand on the punt');
      return dead('BLOCKED!', this.teams[d].ab + ' ball on the ' + this.yardText(100 - sx), 2.0, () => this.changePoss(100 - Math.round(sx)));
    }
    if (K.res === 'onside') {
      const kept = rng() < 0.22, lx = F.lx;
      if (kept) { this.sfx('cheer'); return dead('ONSIDE KICK!', this.teams[o].ab + ' recovers!', 1.8, () => { this.x = Math.round(lx); this.ballY = clamp(F.ly, CY - 7, CY + 7); this.down = 1; this.togo = 10; this.nextSnap(); }); }
      return dead('Onside kick', this.teams[d].ab + ' recovers', 1.6, () => this.changePoss(100 - Math.round(lx)));
    }
    if (K.res === 'tb') return dead('Touchback', this.teams[d].ab + ' ball on the own ' + (K.type === 'ko' ? 25 : 20), 1.4, () => this.changePoss(K.type === 'ko' ? 25 : 20));
    const kr = this.get('KR'), near = dist(kr, B) <= 2.2;
    if (near && K.res === 'ret') {
      const fc = this.isHuman(d) ? K.fc : K.type === 'punt' && this.actors.some(a => a.k[0] === 'C' && dist(a, B) < 4.5);
      if (fc) {
        const tb = K.type === 'ko' ? 25 : 20, sx = B.x >= 100 ? 100 - tb : K.type === 'ko' ? Math.min(B.x, 100 - tb) : B.x;
        return dead(B.x >= 100 ? 'Touchback' : 'Fair catch', this.teams[d].ab + ' ball on the ' + this.yardText(100 - sx), 1.4, () => this.changePoss(100 - Math.round(sx)));
      }
    }
    if (near) return this.catchKick();
    K.stage = 'loose';
  }
  kickLoose() { // the ball is on the ground: the returner scoops it up unless the cover team downs it first
    const K = this.kick, B = this.ball, kr = this.get('KR');
    for (const a of this.actors) { if (a.k[0] === 'C' || a.k === 'KR') { a.tx = B.x; a.ty = B.y; } }
    if (dist(kr, B) < 0.9) return this.catchKick();
    if (K.type === 'punt' && this.actors.some(a => a.k[0] === 'C' && dist(a, B) < 0.8)) {
      const sx = B.x, d = 1 - this.poss; this.phase = 'dead'; this.deadT = 1.4; this.sfx('whistle');
      this.setMsg('Downed', this.teams[d].ab + ' ball on the ' + this.yardText(100 - sx), 1.4);
      this.after = () => this.changePoss(100 - Math.round(sx));
    }
  }
  catchKick() {
    const K = this.kick, kr = this.get('KR'), B = this.ball;
    this.sfx('catch');
    // mirror the field so the returning team is the offence heading for x = 100
    for (const a of this.actors) { a.x = 100 - a.x; a.y = FW - a.y; a.vx = -a.vx; a.vy = -a.vy; a.face = -a.face; a.off = !a.off; a.mash = []; a.touched = false; }
    this.poss = 1 - this.poss;
    B.s = 0; B.x = kr.x; B.y = kr.y;
    this.play = { play: { kind: 'ret', name: K.type === 'ko' ? 'Kickoff return' : 'Punt return' }, ret: K.type, t: 0, los: kr.x, cy: kr.y, holeY: kr.y, fdx: 100, thrown: false, handed: true, crossed: true, carrier: kr, passer: null, readT: 0, nextRead: 0 };
    this.kick = null; this.phase = 'live';
    const d = 1 - this.poss, near = this.nearestTo(kr, false), mine = this.koCtl != null && this.get(this.koCtl);
    if (mine && this.isHuman(d)) this.userDef[d] = this.koCtl; else if (near) this.userDef[d] = near.k;
    this.koCtl = null;
    if (!this.isHuman(this.poss) && kr.x <= 0 && (kr.x < -4 || rng() < 0.5)) { kr.pose = 'kn'; kr.vx = 0; kr.vy = 0; this.play.knelt = true; this.endReturn({ type: 'tackle', spot: 0 }); }
  }
  placeResult() {
    const K = this.kick, P = this.play, o = this.poss, dist2 = Math.round(117 - P.los), pat = K.type === 'pat', k = this.get('K');
    this.phase = 'dead'; this.deadT = 1.8; this.sfx('whistle');
    if (!pat) this.stat(k, 'fga', 1);
    if (K.res === 'good') {
      this.score[o] += pat ? 1 : 3;
      if (!pat) { this.stat(k, 'fgm', 1); this.sfx('td'); } else this.sfx('cheer');
      this.setMsg("IT'S GOOD!", pat ? 'Extra point' : dist2 + '-yard field goal', 1.8);
      if (!pat && (dist2 >= 45 || (this.quarter >= 4 && this.clock < 20))) this.cutScene('fg', k, dist2 + '-yard field goal');
      this.after = pat ? () => this.finishConv() : () => this.afterScore(o, false);
      return;
    }
    const why = { block: 'Blocked!', short: 'Short', left: 'Wide left', right: 'Wide right' }[K.res];
    this.setMsg(K.res === 'block' ? 'BLOCKED!' : 'NO GOOD', K.res === 'block' ? '' : why, 1.8);
    if (K.res === 'block') { this.sfx('sack'); const by = this.nearestTo(this.get('H'), false); this.cutScene('block', by, 'Gets a hand on it'); }
    if (pat) { this.after = () => this.finishConv(); return; }
    const nx = K.res === 'block' ? 100 - (P.los - 7) : Math.max(20, 100 - (P.los - 7));
    this.after = () => this.changePoss(Math.round(nx));
  }
  endReturn(r) {
    const P = this.play, o = this.poss, c = P.carrier; this.ball.s = 2; this.phase = 'dead'; this.deadT = 1.7; this.sfx('whistle');
    const what = P.ret === 'ko' ? 'kickoff return' : 'punt return';
    if (r.type === 'td') {
      this.score[o] += 6; this.sfx('td'); P.cel = c;
      this.setMsg('TOUCHDOWN!', this.teams[o].ab + ' ' + c.p.last + ' ' + what, 1.8);
      this.cutScene('td', c, Math.round(100 - P.los) + '-yard ' + what);
      this.after = () => this.afterScore(o, true); return;
    }
    let spot = clamp(r.spot, 0, 99.5), text;
    if (spot <= 0.5) { spot = P.ret === 'ko' ? 25 : 20; text = P.knelt ? 'Takes a knee' : 'Touchback'; }
    else text = (P.ret === 'ko' ? 'Kick' : 'Punt') + ' return of ' + Math.max(0, Math.round(spot - Math.max(0, P.los)));
    if (spot - P.los >= 25) this.sfx('cheer'); else if (r.type === 'tackle') this.sfx('tackle');
    if (spot - Math.max(0, P.los) >= 40) this.cutScene('big', c, Math.round(spot - Math.max(0, P.los)) + '-yard ' + what);
    this.setMsg(text, this.teams[o].ab + ' ball on the ' + this.yardText(spot), 1.7);
    this.after = () => { this.x = Math.round(spot * 2) / 2; this.ballY = clamp(c.y, CY - 7, CY + 7); this.down = 1; this.togo = Math.min(10, Math.ceil(100 - this.x)); this.nextSnap(); };
  }
  endGame() { if (this.clock > 0) this.sfx('buzzer'); this.sfx('cheer'); this.phase = 'over'; this.msg = { t: 'FINAL', s: this.teams[0].ab + ' ' + this.score[0] + '  ' + this.teams[1].ab + ' ' + this.score[1], time: 99 }; this.onEnd(this); }
  stat(a, key, v) {
    if (!a || !a.p || a.p.temp) return;
    const s = this.box[a.p.id] || (this.box[a.p.id] = { team: a.team, nm: (a.p.first ? a.p.first + ' ' : '') + a.p.last, num: a.p.num, pos: a.p.pos || a.k });
    s[key] = (s[key] || 0) + v;
  }

  // ---------- snapshot for rendering / network ----------
  snapshot() {
    const o = this.poss, P = this.play; let openLive = false;
    const ctl = [this.controlled(0), this.controlled(1)];
    const tgt = P && this.ball.s === 0 && P.carrier.k === 'QB' && !P.thrown && P.play.kind === 'pass' ? this.eligibles() : null;
    const fl = this.flipped(), X = x => fl ? 100 - x : x, Y = y => fl ? FW - y : y, r2 = v => Math.round(v * 100) / 100;
    const S = {
      dir: fl ? -1 : 1,
      ph: this.phase, sc: this.score, q: this.quarter, clk: Math.ceil(this.clock), pos: o, dn: this.down, tg: this.togo, x: this.x,
      fdx: Math.min(100, this.x + this.togo),
      tm: this.teams.map(t => ({ ab: t.ab, c1: t.c1, c2: t.c2, hl: t.hl, n: t.city + ' ' + t.name })),
      a: (openLive = this.phase === 'live' && P && P.play.kind === 'pass' && !P.thrown && P.carrier && P.carrier.k === 'QB' && !P.crossed && !P.scramble, this.actors).map(a => {
        let f = 0; if (P && P.carrier === a && this.ball.s === 0) f |= 1; if (a.down > 0) f |= 2; if (ctl[0] === a) f |= 4; if (ctl[1] === a) f |= 8;
        if (tgt) { const i = tgt.indexOf(a); if (i >= 0) { f |= 64; if (this.target[o] === i) f |= 16;
          if (openLive && a.route && a.route !== ROUTES.block) { let n = 99; for (const d of this.actors) if (!d.off && d.down <= 0) n = Math.min(n, dist(a, d)); f |= n > 3 ? 512 : n > 1.5 ? 1024 : 2048; } } } // open / tight / covered
        if (P && P.carrier === a && this.ball.s === 2 && a.down > 0) f |= 4096; if (a.hide) f |= 16384; if (a.kb != null && this.gt - a.kb < 0.7) f |= 32768; if (a.dive > 0) f |= 32; if (a.jump > 0) f |= 128; if (P && P.cel === a && this.phase === 'dead') f |= 256;
        return [r2(X(a.x)), r2(Y(a.y)), a.team, POSCODE[a.k], f, a.p.num, fl ? -a.face : a.face, Math.round(a.anim * 10) / 10, a.react && this.gt >= a.react.from && this.gt < a.react.to ? POSE_CODES.indexOf(a.react.pose) : a.pose ? POSE_CODES.indexOf(a.pose) : this.phase === 'pre' && Math.hypot(a.vx || 0, a.vy || 0) < 0.8 ? POSE_CODES.indexOf(stanceOf(a.k)) : 0, skinOf(a.p), bodyOf(a.p)];
      }),
      b: [r2(X(this.ball.x)), r2(Y(this.ball.y)), r2(this.ball.z), this.ball.s],
      msg: this.msg ? { t: this.msg.t, s: this.msg.s } : null, fx: this.fx.slice(-8),
      snapWait: this.phase === 'pre' && this.preT <= 0 && this.isHuman(o), kn: !!(this.phase === 'live' && P && P.carrier && this.ball.s === 0 && (P.ret ? P.carrier.x <= 0 : !P.carrier.off && P.carrier.x >= 100)), pk: P ? P.play.kind : null,
      to: this.tos, toOK: [this.canTimeout(0), this.canTimeout(1)], flag: this.flag ? { x: r2(X(this.flag.x)), y: r2(Y(this.flag.y)) } : null,
      hx: this.helpOff ? { tm: this.helpOff.team, f: this.helpOff.f.map(h => [r2(X(h.x)), r2(Y(h.y)), h.kind, h.down ? 1 : 0, Math.round(h.anim * 10) / 10, h.kind === 0 ? this.helpOff.num : h.num || 0, h.sk || 0, h.bd || 0]) } : null,
      boom: this.boom && this.gt - this.boom.at < 0.7 ? [r2(X(this.boom.x)), r2(Y(this.boom.y)), r2(this.gt - this.boom.at)] : null,
      conv: !!this.conv, brk: this.brk ? { q: this.brk.q, qs: this.brk.qs, stars: this.brk.stars, t: Math.round(this.brk.t * 10) / 10 } : null,
      km: this.phase === 'kick' && this.kick ? { ty: this.kick.type, st: this.kick.stage, pw: r2(this.kick.pwSet != null ? this.kick.pwSet : this.kick.pw), aim: r2(this.kick.aimSet != null ? this.kick.aimSet : this.kick.aim), set: this.kick.pwSet != null, aset: this.kick.aimSet != null, k: o, d: Math.round(117 - this.x), ons: this.kick.onside, fc: this.kick.fc, side: this.flipped() ? -this.kick.side : this.kick.side } : null,
      cut: this.phase === 'dead' && this.cut && !this.cut.skip && this.cut.age >= 1.0 ? { id: this.cut.id, k: this.cut.k, tm: this.cut.tm, vt: this.cut.vt, num: this.cut.num, name: this.cut.name, sub: this.cut.sub, sk: this.cut.sk, vsk: this.cut.vsk } : null,
    };
    if (this.phase === 'call') {
      S.call = { spike: this.lastRunoff > 0, pb: this.teams[o].pb.slice(), picks: this.picks.map(p => !!p), fourth: this.down === 4 && !this.conv, conv: !!this.conv, fgd: Math.round(100 - this.x + 17) };
    }
    return S;
  }
}
