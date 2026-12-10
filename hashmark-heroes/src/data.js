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

// 32 pro-football cities with original team names and colours
const TEAM_DEFS = [
  { city: 'Arizona', name: 'Scorpions', ab: 'ARI', c1: '#b5451b', c2: '#f4d03f', hl: '#f4d03f' },
  { city: 'Atlanta', name: 'Firebirds', ab: 'ATL', c1: '#2b2b2b', c2: '#ff6b2c', hl: '#ff6b2c' },
  { city: 'Baltimore', name: 'Ironclads', ab: 'BAL', c1: '#4b5563', c2: '#f5c542', hl: '#f5c542' },
  { city: 'Buffalo', name: 'Blizzard', ab: 'BUF', c1: '#1e88e5', c2: '#ffffff', hl: '#ffffff' },
  { city: 'Carolina', name: 'Foxes', ab: 'CAR', c1: '#e8702a', c2: '#1b2a41', hl: '#1b2a41' },
  { city: 'Chicago', name: 'Gales', ab: 'CHI', c1: '#5b2c83', c2: '#e5e5e5', hl: '#e5e5e5' },
  { city: 'Cincinnati', name: 'Riverhawks', ab: 'CIN', c1: '#0b6e4f', c2: '#f2c14e', hl: '#f2c14e' },
  { city: 'Cleveland', name: 'Forge', ab: 'CLE', c1: '#7f1d1d', c2: '#e5e7eb', hl: '#e5e7eb' },
  { city: 'Dallas', name: 'Stampede', ab: 'DAL', c1: '#c0392b', c2: '#f5f5f5', hl: '#f5f5f5' },
  { city: 'Denver', name: 'Summit', ab: 'DEN', c1: '#e9eef5', c2: '#2a5bd7', hl: '#2a5bd7' },
  { city: 'Detroit', name: 'Gearheads', ab: 'DET', c1: '#374151', c2: '#7dd3fc', hl: '#7dd3fc' },
  { city: 'Green Bay', name: 'Lumberjacks', ab: 'GB', c1: '#b91c1c', c2: '#111827', hl: '#111827' },
  { city: 'Houston', name: 'Wildcatters', ab: 'HOU', c1: '#0f172a', c2: '#facc15', hl: '#facc15' },
  { city: 'Indianapolis', name: 'Speedsters', ab: 'IND', c1: '#f8fafc', c2: '#dc2626', hl: '#dc2626' },
  { city: 'Jacksonville', name: 'Barracudas', ab: 'JAX', c1: '#0891b2', c2: '#fde68a', hl: '#fde68a' },
  { city: 'Kansas City', name: 'Bison', ab: 'KC', c1: '#78350f', c2: '#fbbf24', hl: '#fbbf24' },
  { city: 'Las Vegas', name: 'High Rollers', ab: 'LV', c1: '#111111', c2: '#22c55e', hl: '#22c55e' },
  { city: 'Los Angeles', name: 'Quakes', ab: 'LAQ', c1: '#f59e0b', c2: '#1e1b4b', hl: '#1e1b4b' },
  { city: 'Los Angeles', name: 'Waves', ab: 'LAW', c1: '#38bdf8', c2: '#0c4a6e', hl: '#0c4a6e' },
  { city: 'Miami', name: 'Flamingos', ab: 'MIA', c1: '#f472b6', c2: '#ffffff', hl: '#ffffff' },
  { city: 'Minnesota', name: 'Moose', ab: 'MIN', c1: '#14532d', c2: '#fef3c7', hl: '#fef3c7' },
  { city: 'New England', name: 'Mariners', ab: 'NE', c1: '#1e3a8a', c2: '#cbd5e1', hl: '#cbd5e1' },
  { city: 'New Orleans', name: 'Krewe', ab: 'NO', c1: '#6d28d9', c2: '#facc15', hl: '#facc15' },
  { city: 'New York', name: 'Bridgemen', ab: 'NYB', c1: '#475569', c2: '#f97316', hl: '#f97316' },
  { city: 'New York', name: 'Skyliners', ab: 'NYS', c1: '#e2e8f0', c2: '#0f172a', hl: '#0f172a' },
  { city: 'Philadelphia', name: 'Liberty', ab: 'PHI', c1: '#1d4ed8', c2: '#fca5a5', hl: '#fca5a5' },
  { city: 'Pittsburgh', name: 'Rivets', ab: 'PIT', c1: '#fbbf24', c2: '#111827', hl: '#111827' },
  { city: 'San Francisco', name: 'Fog', ab: 'SF', c1: '#9ca3af', c2: '#b91c1c', hl: '#b91c1c' },
  { city: 'Seattle', name: 'Orcas', ab: 'SEA', c1: '#0f172a', c2: '#e2e8f0', hl: '#e2e8f0' },
  { city: 'Tampa Bay', name: 'Pelicans', ab: 'TB', c1: '#14b8a6', c2: '#ffffff', hl: '#ffffff' },
  { city: 'Tennessee', name: 'Thunder', ab: 'TEN', c1: '#312e81', c2: '#38bdf8', hl: '#38bdf8' },
  { city: 'Washington', name: 'Statesmen', ab: 'WAS', c1: '#991b1b', c2: '#fde68a', hl: '#fde68a' }
];

const POS_LIST = ['QB','RB','WR','TE','OL','DL','LB','CB','S','K'];
const ROSTER_TEMPLATE = { QB: 2, RB: 3, WR: 5, TE: 2, OL: 7, DL: 6, LB: 5, CB: 4, S: 3, K: 1 };
const ROSTER_MAX = 46;
const SALARY_CAP = 200;
// 11 on the field: QB, RB, 3 WR, TE, 5 OL  vs  4 DL, 3 LB, 2 CB, 2 S
const STARTERS = { QB: 1, RB: 1, WR: 3, TE: 1, OL: 5, DL: 4, LB: 3, CB: 2, S: 2, K: 1 };
// each position has its own attributes (in display order) and their weight in the overall rating.
// Every player still carries every attribute behind the scenes (a lineman can end up blocking on a return),
// but only his position's ones show and count.
const POS_ATTR = {
  QB: { acc: .4, arm: .3, poi: .15, spd: .15 },
  RB: { spd: .3, elu: .25, pow: .2, hnd: .15, bsc: .1 },
  WR: { spd: .35, hnd: .3, rte: .2, jmp: .15 },
  TE: { hnd: .3, blk: .35, spd: .2, pow: .15 },
  OL: { pbk: .4, rbk: .4, str: .2 },
  DL: { prs: .35, rst: .3, str: .2, spd: .15 },
  LB: { tkl: .35, rst: .25, cov: .2, spd: .2 },
  CB: { cov: .45, spd: .35, bsk: .12, tkl: .08 },
  S: { cov: .35, spd: .25, tkl: .25, bsk: .15 },
  K: { kpw: .5, kac: .5 },
};
const ATTRS = ['spd', 'str', 'hnd', 'arm', 'acc', 'poi', 'elu', 'pow', 'bsc', 'rte', 'jmp', 'blk', 'pbk', 'rbk', 'prs', 'rst', 'tkl', 'cov', 'bsk', 'kpw', 'kac'];
const ATTR_NAME = { spd: ['SPD', 'Speed'], str: ['STR', 'Strength'], hnd: ['HND', 'Hands'], arm: ['ARM', 'Arm'], acc: ['ACC', 'Accuracy'], poi: ['POI', 'Poise'],
  elu: ['ELU', 'Elusiveness'], pow: ['POW', 'Power'], bsc: ['BSC', 'Ball security'], rte: ['RTE', 'Route running'], jmp: ['JMP', 'Jumping'], blk: ['BLK', 'Blocking'],
  pbk: ['PBK', 'Pass block'], rbk: ['RBK', 'Run block'], prs: ['PRS', 'Pass rush'], rst: ['RST', 'Run stop'], tkl: ['TKL', 'Tackling'], cov: ['COV', 'Coverage'],
  bsk: ['BSK', 'Ball skills'], kpw: ['KPW', 'Kick power'], kac: ['KAC', 'Kick accuracy'] };
const posAttrs = pos => Object.keys(POS_ATTR[pos] || {});
const breakRating = p => p.pow * 0.6 + p.elu * 0.4; // how hard a ball carrier is to bring down
function ovr(p) { const w = POS_ATTR[p.pos]; let s = 0; for (const k in w) s += p[k] * w[k]; return Math.round(s); }
function salaryFor(p) { const o = ovr(p); return Math.max(1, Math.round((o * o) / 650 - 2 + (p.age < 25 ? -1 : 0))); }
// contracts: a salary fixed for 1-5 seasons. Young players sign long deals, veterans short ones
function contractYrs(p) { return p.age <= 25 ? rng.int(3, 5) : p.age <= 29 ? rng.int(2, 4) : p.age <= 32 ? rng.int(1, 2) : 1; }
function maxYrs(p) { return p.age >= 33 ? 1 : p.age >= 31 ? 2 : p.age >= 29 ? 3 : 5; }
function askingSalary(p) { return Math.max(1, Math.round(salaryFor(p) * (ovr(p) >= 75 ? 1.15 : 1.05))); }

let PID = 1;
// speed by position, relative to a player's overall quality: backs and receivers are the burners,
// quarterbacks vary (a few scramblers), linemen are slowest
const SPD_OFS = { QB: -5, RB: 11, WR: 10, TE: -4, OL: -22, DL: -5, LB: 6, CB: 9, S: 6 };
// six skin tones, [skin, shadow]; weighted toward the darker tones, like real rosters
const SKIN_TONES = [['#f2cba6', '#d2a27c'], ['#e0aa7e', '#bd875c'], ['#c68b5c', '#9f6a40'], ['#a3683f', '#7d4d2c'], ['#7c4a2a', '#5c341c'], ['#5a3420', '#3f2314']];
const SKIN_W = [0.1, 0.12, 0.14, 0.2, 0.24, 0.2];
function rollSkin() { let r = rng(); for (let i = 0; i < SKIN_W.length; i++) { r -= SKIN_W[i]; if (r <= 0) return i; } return 4; }
// players saved before skin tones existed get a fixed one from their id, so it never changes between visits
function bodyOf(p) { const q = p && p.pos; return q === 'QB' ? 2 : q === 'OL' || q === 'DL' ? 3 : q === 'WR' || q === 'CB' ? 4 : q === 'TE' || q === 'LB' || !q ? 0 : 1; } // body type for the on-field figure
function skinOf(p) { if (!p) return 3; if (p.skin == null) { let h = (p.id || 0) * 2654435761 % 4294967296, r = (h % 1000) / 1000; let i = 0; for (; i < SKIN_W.length - 1; i++) { r -= SKIN_W[i]; if (r <= 0) break; } p.skin = i; } return p.skin; }
function makePlayer(pos, q, age) {
  const p = { id: PID++, pos, age: age || rng.int(21, 31), first: rng.pick(FIRST), last: rng.pick(LAST), num: 0, skin: rollSkin() };
  const w = POS_ATTR[pos];
  for (const a of ATTRS) p[a] = clamp(Math.round(w[a] ? rng.norm(q, 7) : rng.norm(q - 22, 10)), 25, 99);
  if (pos === 'K') { for (const a of ATTRS) if (!w[a]) p[a] = clamp(Math.round(rng.norm(40, 8)), 20, 60); }
  else p.spd = clamp(Math.round(rng.norm(q + SPD_OFS[pos], pos === 'QB' ? 10 : 7)), 25, 99);
  p.pot = clamp(Math.round(q + rng.norm(6, 6) - (p.age - 22) * 1.5), 40, 99);
  p.sal = salaryFor(p); p.yrs = contractYrs(p);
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
function fillRoster(t, q) {
  for (const pos of POS_LIST) { let n = t.players.filter(p => p.pos === pos).length; while (n++ < ROSTER_TEMPLATE[pos]) { const p = makePlayer(pos, q || 58); assignNumber(t, p); t.players.push(p); } }
  fixDepth(t);
}
function pById(t, id) { return t.players.find(p => p.id === id); }
// Starting lineup with fallbacks so a thin roster can still take the field
// `hurt`: players hurt earlier in this game. Injured players (p.inj weeks) are skipped too.
function lineup(t, hurt) {
  fixDepth(t);
  const used = new Set(), L = {};
  const take = (pos, n, fallback) => {
    const out = [];
    const ok = id => { if (used.has(id)) return false; const p = pById(t, id); return p && !(p.inj > 0) && !(hurt && hurt.has(id)); };
    for (const id of t.depth[pos]) { if (out.length >= n) break; if (ok(id)) { out.push(pById(t, id)); used.add(id); } }
    for (const fp of fallback) for (const id of (t.depth[fp] || [])) { if (out.length >= n) break; if (ok(id)) { out.push(pById(t, id)); used.add(id); } }
    while (out.length < n) { const p = makePlayer(pos, 45, 30); p.first = 'Walk-on'; p.temp = true; out.push(p); }
    return out;
  };
  L.QB = take('QB', 1, ['RB', 'WR']); L.RB = take('RB', 1, ['WR', 'TE']); L.WR = take('WR', 3, ['TE', 'RB', 'CB']); L.TE = take('TE', 1, ['WR', 'OL']);
  L.OL = take('OL', 5, ['DL', 'TE']); L.DL = take('DL', 4, ['LB', 'OL']); L.LB = take('LB', 3, ['S', 'DL']); L.CB = take('CB', 2, ['S', 'WR']);
  L.S = take('S', 2, ['CB', 'LB']); L.K = take('K', 1, ['QB', 'WR']);
  return L;
}
// injuries: 1 = minor (helped off, out the game or a week or two), 2 = serious (3-6 weeks), 3 = out for the season (99)
const INJ_SEASON = 99;
function injuryRoll() {
  const x = rng();
  if (x < 0.6) return { sev: 1, weeks: rng.pick([0, 0, 1, 1, 2]) };
  if (x < 0.93) return { sev: 2, weeks: rng.int(3, 6) };
  return { sev: 3, weeks: INJ_SEASON };
}
const injText = w => w >= INJ_SEASON ? 'out for the season' : w > 0 ? 'out ' + w + (w === 1 ? ' week' : ' weeks') : 'out for the game';
function teamRatings(t) {
  const L = lineup(t);
  const avg = a => a.reduce((s, x) => s + x, 0) / a.length;
  const ol = avg(L.OL.map(ovr)), dl = avg(L.DL.map(ovr)), lb = avg(L.LB.map(ovr));
  return {
    pass: avg([L.QB[0].acc, (L.QB[0].arm + L.QB[0].poi) / 2, ovr(L.WR[0]), ovr(L.WR[1]), ovr(L.WR[2]), ovr(L.TE[0]), ol, ol]),
    run: avg([ovr(L.RB[0]), ovr(L.RB[0]), ol, ol, L.TE[0].blk]),
    rush: avg([dl, dl, lb]), dl, lb,
    cover: avg([ovr(L.CB[0]), ovr(L.CB[1]), ovr(L.S[0]), ovr(L.S[1]), L.LB[1].cov]),
    runD: avg([dl, dl, lb, lb, L.S[0].tkl]),
    k: (L.K[0].kpw + L.K[0].kac) / 2, L,
  };
}
function teamOvr(t) { const r = teamRatings(t); return Math.round((r.pass + r.run + r.rush + r.cover + r.runD) / 5); }

// ---------------- Play library: 36 pass + 24 run = 60 plays ----------------
// Formation offsets: [dx behind LOS (negative), dy from field center (+ = bottom)]
const FORMS = {
  'Shotgun':    { QB: [-5, 0], RB: [-5, 2], TE: [-1.5, 6.6], WR1: [-1.1, -19], WR2: [-1.1, 19], WR3: [-1.5, -12] },
  'Trips':      { QB: [-5, 0], RB: [-5, -2], TE: [-1.5, 6.6], WR1: [-1.5, 12], WR2: [-1.1, 19], WR3: [-1.1, -19] },
  'Singleback': { QB: [-1.9, 0], RB: [-6, 0], TE: [-1.3, 6.6], WR1: [-1.1, -18], WR2: [-1.1, 17], WR3: [-1.5, -11] },
  'I-Form':     { QB: [-1.9, 0], RB: [-7, 0], TE: [-1.3, 6.6], WR1: [-1.1, -17], WR2: [-1.1, 17], WR3: [-4.2, 0] },
  'Pistol':     { QB: [-4, 0], RB: [-7, 0], TE: [-1.3, -6.6], WR1: [-1.1, -18], WR2: [-1.1, 18], WR3: [-1.5, 11] },
};
// five linemen: LT, LG, C, RG, RT
const OL_POS = [[-1.1, -4.4], [-1.1, -2.2], [-1.1, 0], [-1.1, 2.2], [-1.1, 4.4]];
// Routes: waypoints [downfield, toward-sideline]; "cont" = keep running after last point
const ROUTES = {
  // four levels: screens (at or behind the line), short (4-8 yards), intermediate (15-20) and deep (25+).
  // waypoints are [downfield, toward-sideline] from where the receiver lines up; "cont" = keep running after the last point
  screen: { w: [[2.5, 4], [3, 6.5]], cont: 0 }, bubble: { w: [[-1.5, 2.5], [-1.5, 4.5]], cont: 0 },
  hitch: { w: [[6, 0], [5, 0]], cont: 0 }, qout: { w: [[6, 0], [6, 9]], cont: 0 }, slant: { w: [[2, 0], [7, -6]], cont: 0 },
  drag: { w: [[5, 0], [5.5, -18]], cont: 1 }, flat: { w: [[3, 4], [5, 13]], cont: 0 },
  in: { w: [[16, 0], [16, -11]], cont: 1 }, out: { w: [[17, 0], [17, 9]], cont: 0 }, curl: { w: [[18, 0], [16, -1]], cont: 0 },
  comeback: { w: [[19, 0], [17, 4]], cont: 0 }, corner: { w: [[14, 0], [21, 11]], cont: 0 },
  go: { w: [[32, 0]], cont: 1 }, post: { w: [[14, 0], [32, -7]], cont: 1 }, seam: { w: [[30, -1]], cont: 1 },
  wheel: { w: [[2, 6], [6, 12], [32, 12]], cont: 1 }, sluggo: { w: [[5, 0], [4.6, 0.3], [32, 0]], cont: 1 },
  block: { w: [], cont: 0 },
};
// every concept hits all four levels: a screen, something short, something at 15-20 and a deep shot
// [name, WR1, WR2, TE, RB, primary, play-action]
const PASS_CONCEPTS = [
  ['Verts', 'go', 'go', 'in', 'screen', 'WR1'], ['Slants', 'slant', 'slant', 'seam', 'screen', 'WR2'],
  ['Smash', 'hitch', 'corner', 'seam', 'screen', 'WR2'], ['Mesh', 'drag', 'drag', 'post', 'screen', 'WR1'],
  ['Post Wheel', 'post', 'curl', 'drag', 'wheel', 'RB'], ['Flood', 'go', 'out', 'flat', 'screen', 'WR2'],
  ['Curl Flat', 'curl', 'curl', 'seam', 'flat', 'WR1'], ['Post Dig', 'post', 'in', 'block', 'screen', 'WR2'],
  ['Outs', 'qout', 'out', 'seam', 'flat', 'WR2'], ['RB Screen', 'go', 'in', 'block', 'screen', 'RB'],
  ['PA Boot', 'post', 'drag', 'corner', 'block', 'TE', 1], ['Sluggo', 'sluggo', 'comeback', 'hitch', 'screen', 'WR1'],
];
const WR3_ROUTE = { 'Verts': 'hitch', 'Slants': 'in', 'Smash': 'hitch', 'Mesh': 'in', 'Post Wheel': 'bubble', 'Flood': 'corner', 'Curl Flat': 'bubble', 'Post Dig': 'hitch', 'Outs': 'bubble', 'RB Screen': 'hitch', 'PA Boot': 'bubble', 'Sluggo': 'slant' };
const PASS_FORMS = ['Shotgun', 'Trips', 'Singleback'];
const RUN_TYPES = [
  ['Dive', 'RB', [[0, 1], [14, 1]], 0], ['Sweep R', 'RB', [[-3, 8], [1, 15], [22, 16]], 0],
  ['Sweep L', 'RB', [[-3, -8], [1, -15], [22, -16]], 0], ['Counter', 'RB', [[-5, -3], [-2, 2], [3, 4], [22, 5]], 0],
  ['Draw', 'RB', [[-1, -1], [14, -1]], 0.8], ['QB Keeper', 'QB', [[-2, -6], [2, -12], [22, -14]], 0],
];
const RUN_FORMS = ['I-Form', 'Singleback', 'Pistol', 'Shotgun'];
const PLAYS = [];
for (const f of PASS_FORMS) for (const c of PASS_CONCEPTS)
  PLAYS.push({ id: PLAYS.length, name: c[0], form: f, kind: 'pass', routes: { WR1: c[1], WR2: c[2], TE: c[3], RB: c[4], WR3: WR3_ROUTE[c[0]] }, primary: c[5], pa: !!c[6] });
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
