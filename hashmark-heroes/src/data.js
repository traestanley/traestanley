// ---------- data.js : RNG, names, teams, players, the 60-play library ----------
function RNG(seed) {
  let s = seed >>> 0 || 1;
  const r = () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  r.int = (a, b) => a + Math.floor(r() * (b - a + 1));
  r.pick = arr => arr[Math.floor(r() * arr.length)];
  r.norm = (m, sd) => { let u = 0, v = 0; while (!u) u = r(); while (!v) v = r(); return m + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
  r.state = () => s; r.setState = v => { s = v >>> 0 || 1; };
  return r;
}
let rng = RNG(Date.now() & 0xffffffff);
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

const FIRST = ['Marcus','Deshawn','Tyler','Jaylen','Cody','Andre','Brandon','Malik','Trevor','Darius','Kyle','Isaiah','Logan','Xavier','Jamal','Austin','Terrell','Chase','Devin','Reggie','Colt','Lamar','Mason','Tre','Jordan','Elijah','Grant','Rashad','Bryce','Quentin','Hunter','Dante','Caleb','Omar','Wyatt','Keon','Luke','Shane','Marquise','Nolan','Zion','Rex','Damon','Tavon','Blake','Cedric','Owen','Javon','Riley','Corey','Ezra','Felix','Gus','Hank','Ivan','Jett','Kobe','Leon','Miles','Nate'];
const LAST = ['Johnson','Williams','Brooks','Carter','Hayes','Reed','Turner','Mitchell','Coleman','Bryant','Foster','Simmons','Patterson','Jenkins','Perry','Butler','Barnes','Fisher','Henderson','Wallace','Graham','Hudson','Sullivan','Porter','Holland','Kerr','Lowe','Maddox','Nash','Ortega','Pryor','Quinn','Rhodes','Stokes','Tatum','Upton','Vance','Webb','Yates','Zeller','Ames','Bishop','Crane','Dorsey','Ellis','Flowers','Gaines','Harper','Ingram','Jordan','Knox','Lyons','Mack','Norris','Oakes','Pace','Ruiz','Shaw','Toomer','Underwood'];

const TEAM_DEFS = [
  { city: 'Harbor City', name: 'Hammers', ab: 'HCH', c1: '#1d3c78', c2: '#ff8a1f', hl: '#ff8a1f' },
  { city: 'Mesa', name: 'Rattlers', ab: 'MES', c1: '#7a1f2b', c2: '#e8c98a', hl: '#e8c98a' },
  { city: 'Northfield', name: 'Lumberjacks', ab: 'NOR', c1: '#1f6b3a', c2: '#f2f2f2', hl: '#f2f2f2' },
  { city: 'Bayou', name: 'Gators', ab: 'BAY', c1: '#4b2a7b', c2: '#f5c518', hl: '#f5c518' },
  { city: 'Iron Valley', name: 'Forge', ab: 'IRV', c1: '#3c4148', c2: '#e0352b', hl: '#e0352b' },
  { city: 'Coastline', name: 'Comets', ab: 'CST', c1: '#0f8a8a', c2: '#ffffff', hl: '#ffffff' },
  { city: 'Summit', name: 'Yetis', ab: 'SUM', c1: '#e9eef5', c2: '#2a5bd7', hl: '#2a5bd7' },
  { city: 'Capital', name: 'Monarchs', ab: 'CAP', c1: '#b3122e', c2: '#f3d36b', hl: '#f3d36b' },
];

const POS_LIST = ['QB','RB','WR','TE','OL','DL','LB','CB','S','K'];
const ROSTER_TEMPLATE = { QB: 2, RB: 2, WR: 4, TE: 2, OL: 3, DL: 3, LB: 3, CB: 3, S: 2, K: 1 };
const ROSTER_MAX = 28;
const SALARY_CAP = 165;
const STARTERS = { QB: 1, RB: 1, WR: 2, TE: 1, OL: 2, DL: 2, LB: 2, CB: 2, S: 1, K: 1 };
// main attributes each position cares about
const POS_ATTR = {
  QB: { thr: .65, spd: .2, str: .15 }, RB: { spd: .45, str: .3, hnd: .25 }, WR: { spd: .5, hnd: .5 },
  TE: { spd: .3, hnd: .35, blk: .35 }, OL: { blk: .7, str: .3 }, DL: { str: .5, spd: .3, tkl: .2 },
  LB: { tkl: .4, spd: .3, cov: .3 }, CB: { cov: .5, spd: .5 }, S: { cov: .4, spd: .3, tkl: .3 }, K: { kck: 1 },
};
const ATTRS = ['spd','str','hnd','thr','blk','tkl','cov','kck'];
function ovr(p) { const w = POS_ATTR[p.pos]; let s = 0; for (const k in w) s += p[k] * w[k]; return Math.round(s); }
function salaryFor(p) { const o = ovr(p); return Math.max(1, Math.round((o * o) / 650 - 2 + (p.age < 25 ? -1 : 0))); }

let PID = 1;
function makePlayer(pos, q, age) {
  const p = { id: PID++, pos, age: age || rng.int(21, 31), first: rng.pick(FIRST), last: rng.pick(LAST), num: 0 };
  const w = POS_ATTR[pos];
  for (const a of ATTRS) p[a] = clamp(Math.round(w[a] ? rng.norm(q, 7) : rng.norm(q - 22, 10)), 25, 99);
  if (pos === 'K') { for (const a of ATTRS) if (a !== 'kck') p[a] = clamp(Math.round(rng.norm(40, 8)), 20, 60); }
  p.pot = clamp(Math.round(q + rng.norm(6, 6) - (p.age - 22) * 1.5), 40, 99);
  p.sal = salaryFor(p);
  p.car = {}; // career stats
  return p;
}
const NUM_RANGES = { QB: [1, 19], RB: [20, 39], WR: [10, 19, 80, 89], TE: [80, 89], OL: [60, 79], DL: [90, 99], LB: [40, 59], CB: [20, 39], S: [20, 49], K: [1, 9] };
function assignNumber(team, p) {
  const used = new Set(team.players.map(x => x.num));
  const r = NUM_RANGES[p.pos]; const opts = [];
  for (let i = 0; i < r.length; i += 2) for (let n = r[i]; n <= r[i + 1]; n++) if (!used.has(n)) opts.push(n);
  p.num = opts.length ? rng.pick(opts) : rng.int(1, 99);
}
function makeTeam(def, idx, strength) {
  const t = { id: idx, ...def, players: [], depth: {}, pb: [] };
  for (const pos of POS_LIST) for (let i = 0; i < ROSTER_TEMPLATE[pos]; i++) {
    const q = strength + (i === 0 ? 6 : -6) + rng.norm(0, 5);
    const p = makePlayer(pos, q); assignNumber(t, p); t.players.push(p);
  }
  autoDepth(t);
  t.pb = defaultPlaybook(idx);
  return t;
}
function autoDepth(t) {
  for (const pos of POS_LIST) t.depth[pos] = t.players.filter(p => p.pos === pos).sort((a, b) => ovr(b) - ovr(a)).map(p => p.id);
}
function fixDepth(t) { // keep existing order, drop missing, append new
  for (const pos of POS_LIST) {
    const ids = new Set(t.players.filter(p => p.pos === pos).map(p => p.id));
    const cur = (t.depth[pos] || []).filter(id => ids.has(id));
    for (const p of t.players.filter(p => p.pos === pos).sort((a, b) => ovr(b) - ovr(a))) if (!cur.includes(p.id)) cur.push(p.id);
    t.depth[pos] = cur;
  }
}
function pById(t, id) { return t.players.find(p => p.id === id); }
// Starting lineup with fallbacks so a thin roster can still take the field
function lineup(t) {
  fixDepth(t);
  const used = new Set(), L = {};
  const take = (pos, n, fallback) => {
    const out = [];
    for (const id of t.depth[pos]) { if (out.length >= n) break; if (!used.has(id)) { out.push(pById(t, id)); used.add(id); } }
    for (const fp of fallback) for (const id of (t.depth[fp] || [])) { if (out.length >= n) break; if (!used.has(id)) { out.push(pById(t, id)); used.add(id); } }
    while (out.length < n) { const p = makePlayer(pos, 45, 30); p.first = 'Walk-on'; p.temp = true; out.push(p); }
    return out;
  };
  L.QB = take('QB', 1, ['RB', 'WR']); L.RB = take('RB', 1, ['WR', 'TE']); L.WR = take('WR', 2, ['TE', 'RB', 'CB']); L.TE = take('TE', 1, ['WR', 'OL']);
  L.OL = take('OL', 2, ['DL', 'TE']); L.DL = take('DL', 2, ['LB', 'OL']); L.LB = take('LB', 2, ['S', 'DL']); L.CB = take('CB', 2, ['S', 'WR']);
  L.S = take('S', 1, ['CB', 'LB']); L.K = take('K', 1, ['QB', 'WR']);
  return L;
}
function teamRatings(t) {
  const L = lineup(t);
  const avg = a => a.reduce((s, x) => s + x, 0) / a.length;
  return {
    pass: avg([L.QB[0].thr, L.QB[0].thr, ovr(L.WR[0]), ovr(L.WR[1]), ovr(L.TE[0]), ovr(L.OL[0]), ovr(L.OL[1])]),
    run: avg([ovr(L.RB[0]), ovr(L.RB[0]), ovr(L.OL[0]), ovr(L.OL[1]), L.TE[0].blk]),
    rush: avg([ovr(L.DL[0]), ovr(L.DL[1]), ovr(L.LB[0])]),
    cover: avg([ovr(L.CB[0]), ovr(L.CB[1]), ovr(L.S[0]), L.LB[1].cov]),
    runD: avg([ovr(L.DL[0]), ovr(L.DL[1]), ovr(L.LB[0]), ovr(L.LB[1]), L.S[0].tkl]),
    k: L.K[0].kck, L,
  };
}
function teamOvr(t) { const r = teamRatings(t); return Math.round((r.pass + r.run + r.rush + r.cover + r.runD) / 5); }

// ---------------- Play library: 36 pass + 24 run = 60 plays ----------------
// Formation offsets: [dx behind LOS (negative), dy from field center (+ = bottom)]
const FORMS = {
  'Shotgun':    { QB: [-5, 0], RB: [-5, 2], TE: [-1, 5], WR1: [-0.6, -17], WR2: [-0.6, 17] },
  'Trips':      { QB: [-5, 0], RB: [-5, -2], TE: [-1, 11], WR1: [-1, 6.5], WR2: [-0.6, 18] },
  'Singleback': { QB: [-1.4, 0], RB: [-6, 0], TE: [-0.8, 4], WR1: [-0.6, -17], WR2: [-0.6, 15] },
  'I-Form':     { QB: [-1.4, 0], RB: [-7, 0], TE: [-0.8, 4], WR1: [-0.6, -16], WR2: [-0.6, 16] },
  'Pistol':     { QB: [-4, 0], RB: [-7, 0], TE: [-0.8, -4], WR1: [-0.6, -17], WR2: [-0.6, 17] },
};
const OL_POS = [[-0.6, -1.6], [-0.6, 1.6]];
// Routes: waypoints [downfield, toward-sideline]; "cont" = keep running after last point
const ROUTES = {
  go: { w: [[32, 0]], cont: 1 }, slant: { w: [[3, 0], [14, -9]], cont: 1 }, out: { w: [[8, 0], [8, 10]], cont: 0 },
  in: { w: [[10, 0], [10, -14]], cont: 1 }, post: { w: [[11, 0], [32, -10]], cont: 1 }, corner: { w: [[11, 0], [24, 10]], cont: 1 },
  curl: { w: [[12, 0], [10, -1]], cont: 0 }, flat: { w: [[2, 4], [3, 12]], cont: 0 }, wheel: { w: [[2, 6], [6, 12], [32, 12]], cont: 1 },
  screen: { w: [[-2, 4], [-1.5, 6]], cont: 0 }, drag: { w: [[3, 0], [4, -22]], cont: 1 }, seam: { w: [[28, -2]], cont: 1 },
  hitch: { w: [[7, 0], [5.5, 0]], cont: 0 }, block: { w: [], cont: 0 },
};
const PASS_CONCEPTS = [
  ['Four Verts', 'go', 'go', 'seam', 'flat', 'WR1'], ['Slants', 'slant', 'slant', 'drag', 'block', 'WR2'],
  ['Smash', 'hitch', 'hitch', 'corner', 'flat', 'TE'], ['Mesh', 'drag', 'in', 'hitch', 'flat', 'WR1'],
  ['Post Wheel', 'post', 'curl', 'block', 'wheel', 'RB'], ['Flood', 'corner', 'out', 'flat', 'block', 'WR2'],
  ['Curl Flat', 'curl', 'curl', 'flat', 'block', 'WR1'], ['Max Post', 'post', 'post', 'block', 'block', 'WR2'],
  ['Outs', 'out', 'out', 'seam', 'flat', 'WR1'], ['RB Screen', 'go', 'go', 'block', 'screen', 'RB'],
  ['PA Boot', 'corner', 'drag', 'flat', 'block', 'TE', 1], ['Sluggo', 'corner', 'post', 'curl', 'block', 'WR1'],
];
const PASS_FORMS = ['Shotgun', 'Trips', 'Singleback'];
const RUN_TYPES = [
  ['Dive', 'RB', [[0, 1], [14, 1]], 0], ['Sweep R', 'RB', [[-3, 8], [1, 15], [22, 16]], 0],
  ['Sweep L', 'RB', [[-3, -8], [1, -15], [22, -16]], 0], ['Counter', 'RB', [[-5, -3], [-2, 2], [3, 4], [22, 5]], 0],
  ['Draw', 'RB', [[-1, -1], [14, -1]], 0.8], ['QB Keeper', 'QB', [[-2, -6], [2, -12], [22, -14]], 0],
];
const RUN_FORMS = ['I-Form', 'Singleback', 'Pistol', 'Shotgun'];
const PLAYS = [];
for (const f of PASS_FORMS) for (const c of PASS_CONCEPTS)
  PLAYS.push({ id: PLAYS.length, name: c[0], form: f, kind: 'pass', routes: { WR1: c[1], WR2: c[2], TE: c[3], RB: c[4] }, primary: c[5], pa: !!c[6] });
for (const f of RUN_FORMS) for (const r of RUN_TYPES)
  PLAYS.push({ id: PLAYS.length, name: r[0], form: f, kind: 'run', who: r[1], path: r[2], delay: r[3] });
function defaultPlaybook(i) {
  const runs = PLAYS.filter(p => p.kind === 'run'), passes = PLAYS.filter(p => p.kind === 'pass');
  const r = RNG(1000 + i * 77), pb = [];
  while (pb.length < 4) { const p = r.pick(runs); if (!pb.some(id => PLAYS[id].name === p.name)) pb.push(p.id); }
  while (pb.length < 8) { const p = r.pick(passes); if (!pb.some(id => PLAYS[id].name === p.name)) pb.push(p.id); }
  return pb;
}
function playLabel(p) { return p.form + ' ' + p.name; }
