// ---------- league.js : franchise, schedule, sim engine, stats, offseason ----------
const MAX_SEASONS = 20;
const STAT_KEYS = ['gp','pa','pc','py','ptd','pint','ra','ry','rtd','rec','rcy','rctd','tk','sk','int','dtd','fga','fgm'];
const SAVE_KEY = 'hashmark_heroes_franchise_v1', SEASON_KEY = 'hashmark_heroes_season_v1'; // franchise and single season save separately
const saveKey = single => single ? SEASON_KEY : SAVE_KEY;

function newLeague(userTeam, opts) {
  rng = RNG((opts.seed || Date.now()) & 0xffffffff); PID = 1;
  const teams = TEAM_DEFS.map((d, i) => makeTeam(d, i, 64 + rng.norm(0, 3)));
  const L = { v: 5, season: 1, year: 2027, user: userTeam, teams, qlen: opts.qlen || 150, diff: opts.diff || 'pro',
    history: [], career: { w: 0, l: 0, t: 0, titles: 0, playoffs: 0 }, nextPid: PID };
  startSeason(L);
  for (const t of L.teams) enforceCap(t);
  return L;
}
function startSeason(L) {
  const n = L.teams.length, ids = L.teams.map(t => t.id), weeks = [];
  // circle method round robin, played twice (home/away swapped)
  const arr = ids.slice();
  for (let r = 0; r < n - 1; r++) {
    const wk = []; for (let i = 0; i < n / 2; i++) { const a = arr[i], b = arr[n - 1 - i]; wk.push(r % 2 ? [a, b] : [b, a]); }
    weeks.push(wk); arr.splice(1, 0, arr.pop());
  }
  const all = n <= 8 ? weeks.concat(weeks.map(w => w.map(([h, a]) => [a, h]))) : weeks.slice(0, 17);
  L.schedule = all.map(w => w.map(([h, a]) => ({ h, a, hs: null, as: null })));
  L.week = 0; L.phase = 'season'; L.stats = {}; L.standings = {};
  for (const t of L.teams) L.standings[t.id] = { w: 0, l: 0, t: 0, pf: 0, pa: 0 };
  L.playoffs = null; L.offseason = null;
  if (L.pickOwn) for (const k in L.pickOwn) if (+k.split(':')[0] < L.season) delete L.pickOwn[k]; // used picks
  for (const t of L.teams) { fixDepth(t); for (const p of t.players) { delete p.inj; if (!(p.yrs > 0)) { p.sal = salaryFor(p); p.yrs = contractYrs(p); } } } // the off-season heals everyone
}
function teamById(L, id) { return L.teams.find(t => t.id === id); }
function userTeam(L) { return teamById(L, L.user); }
function findPlayer(L, id) { for (const t of L.teams) { const p = t.players.find(x => x.id === id); if (p) return [p, t]; } return [null, null]; }

// ---- record a finished game (box: pid -> stats) ----
function recordGame(L, g, hs, as, box, isPlayoff) {
  g.hs = hs; g.as = as;
  if (!isPlayoff) {
    const H = L.standings[g.h], A = L.standings[g.a];
    H.pf += hs; H.pa += as; A.pf += as; A.pa += hs;
    if (hs > as) { H.w++; A.l++; } else if (as > hs) { A.w++; H.l++; } else { H.t++; A.t++; }
  }
  // injuries: anyone already hurt misses this game and is a week closer to returning; then this game's injuries
  for (const tid of [g.h, g.a]) for (const p of teamById(L, tid).players) if (p.inj > 0 && p.inj < INJ_SEASON) { if (--p.inj <= 0) delete p.inj; }
  if (!L.injOff) for (const pid in box) if (box[pid].inj > 0) { const [p] = findPlayer(L, +pid); if (p) p.inj = Math.max(p.inj || 0, box[pid].inj); }
  // everyone who dressed gets a game played
  for (const tid of [g.h, g.a]) for (const p of teamById(L, tid).players) { const s = L.stats[p.id] || (L.stats[p.id] = { team: tid }); s.gp = (s.gp || 0) + 1; s.team = tid; }
  for (const pid in box) {
    const s = L.stats[pid] || (L.stats[pid] = {}); const b = box[pid];
    for (const k of STAT_KEYS) if (k !== 'gp' && b[k]) s[k] = (s[k] || 0) + b[k];
  }
  if (g.h === L.user || g.a === L.user) {
    const us = g.h === L.user ? hs : as, them = g.h === L.user ? as : hs;
    if (us > them) L.career.w++; else if (us < them) L.career.l++; else L.career.t++;
  }
}

// ---- quick play-by-play sim, same clock model as the real game so stats line up ----
function simGame(L, home, away, playoff) {
  const T = [home, away], R = T.map(teamRatings), box = {}, score = [0, 0];
  const st = (p, k, v) => { if (!p || p.temp) return; const s = box[p.id] || (box[p.id] = {}); s[k] = (s[k] || 0) + v; };
  const qlen = L.qlen; let clock = qlen * 4, poss = rng() < 0.5 ? 0 : 1, x = 25, down = 1, togo = 10, half2 = false; const recv1 = poss;
  const pickW = (arr, w) => { let s = w.reduce((a, b) => a + b, 0), r = rng() * s; for (let i = 0; i < arr.length; i++) { r -= w[i]; if (r <= 0) return arr[i]; } return arr[0]; };
  const kickoff = to => { poss = to; x = rng() < 0.25 ? rng.int(18, 38) : 25; down = 1; togo = 10; };
  const turnover = nx => { poss = 1 - poss; x = clamp(nx, 1, 99); down = 1; togo = Math.min(10, 100 - x); };
  const scoreTD = () => { score[poss] += 6; if (rng() < 0.95) score[poss] += 1; kickoff(1 - poss); };
  let ot = false;
  for (let guard = 0; guard < 600; guard++) {
    if (clock <= 0) {
      if (score[0] !== score[1]) break;
      if (ot && !playoff) break;
      ot = true; clock = qlen; kickoff(rng() < 0.5 ? 0 : 1);
    }
    if (!half2 && !ot && clock <= qlen * 2) { half2 = true; kickoff(1 - recv1); }
    const o = poss, d = 1 - o, Ro = R[o], Rd = R[d], Lo = Ro.L, Ld = Rd.L;
    if (down === 4) {
      const fd = 100 - x + 17;
      if (fd <= 52 && x >= 60) {
        const k = Lo.K[0], p = clamp(1.08 - (fd - 20) * 0.014 + (k.kac - 70) * 0.003 + (k.kpw - 70) * 0.002, 0.03, 0.99);
        st(k, 'fga', 1); clock -= 6;
        if (rng() < p) { st(k, 'fgm', 1); score[o] += 3; kickoff(d); if (ot) break; } else turnover(Math.max(20, 100 - x));
        continue;
      }
      if (!(togo <= 3 && x >= 40)) { const net = Math.round(rng.norm(34 + Lo.K[0].kpw * 0.1, 5)); const land = x + net; turnover(land >= 100 ? 20 : 100 - land); clock -= 12; continue; }
    }
    const pass = rng() < (togo >= 7 ? 0.68 : togo <= 2 ? 0.35 : 0.52);
    const guessed = rng() < 0.125;
    let gain = 0, stop = false, td = false, carrier = null;
    const tackler = () => pickW([Ld.LB[0], Ld.LB[1], Ld.LB[2], Ld.S[0], Ld.S[1], Ld.CB[0], Ld.CB[1], Ld.DL[0], Ld.DL[1], Ld.DL[2], Ld.DL[3]], [5, 5, 4, 3, 2.5, 2.5, 2.5, 1.5, 1.5, 1.5, 1.5]);
    if (pass) {
      const qb = Lo.QB[0]; const sackP = 0.05 + (Rd.rush - Ro.pass) * 0.003 + (guessed ? 0.45 : 0);
      if (rng() < sackP) { gain = -rng.int(3, 9); const t = pickW([Ld.DL[0], Ld.DL[1], Ld.DL[2], Ld.DL[3], Ld.LB[0], Ld.LB[1]], [4, 3, 3, 4, 1.5, 1.5]); st(t, 'sk', 1); st(t, 'tk', 1); }
      else {
        st(qb, 'pa', 1);
        const r = pickW([Lo.WR[0], Lo.WR[1], Lo.WR[2], Lo.TE[0], Lo.RB[0]], [ovr(Lo.WR[0]) * 1.3, ovr(Lo.WR[1]), ovr(Lo.WR[2]) * 0.6, ovr(Lo.TE[0]) * 0.8, ovr(Lo.RB[0]) * 0.5]);
        const compP = clamp(0.68 + (qb.acc - 70) * 0.004 + (r.hnd - Rd.cover) * 0.003 - (guessed ? 0.15 : 0), 0.35, 0.85);
        const intP = clamp(0.03 + (Rd.cover - qb.acc) * 0.0012, 0.01, 0.07);
        const u = rng();
        if (u < intP) {
          const df = pickW([Ld.CB[0], Ld.CB[1], Ld.S[0], Ld.S[1], Ld.LB[1]], [3, 3, 2.5, 2.5, 1]); st(qb, 'pint', 1); st(df, 'int', 1);
          const spot = clamp(x + rng.int(5, 25), 1, 99); clock -= 7;
          if (rng() < 0.04) { st(df, 'dtd', 1); poss = d; scoreTD(); if (ot) break; continue; }
          turnover(100 - spot); continue;
        } else if (u < intP + compP) {
          gain = Math.round(8 + -Math.log(1 - rng()) * (12 + (r.spd - Rd.cover) * 0.1) + (r.pos === 'RB' ? -1 : 0));
          if (rng() < 0.24) gain += rng.int(15, 65);
          if (x + gain >= 100) { gain = 100 - x; td = true; }
          st(qb, 'pc', 1); st(qb, 'py', gain); st(r, 'rec', 1); st(r, 'rcy', gain);
          if (td) { st(qb, 'ptd', 1); st(r, 'rctd', 1); } else st(tackler(), 'tk', 1);
          carrier = r;
        } else { stop = true; }
      }
    } else {
      carrier = rng() < 0.85 ? Lo.RB[0] : rng() < 0.6 ? Lo.QB[0] : (Lo.RB[0]);
      gain = Math.round(rng.norm(7.5 + (Ro.run - Rd.runD) * 0.08 + (carrier.spd - 70) * 0.04, 4) - (guessed ? 5 : 0));
      if (!guessed && rng() < 0.22) gain += rng.int(10, 65);
      if (x + gain >= 100) { gain = 100 - x; td = true; }
      st(carrier, 'ra', 1); st(carrier, 'ry', gain); if (td) st(carrier, 'rtd', 1); else st(tackler(), 'tk', 1);
    }
    clock -= 5 + (stop ? 0 : 14);
    if (td) { scoreTD(); if (ot) break; continue; }
    x += gain;
    if (x <= 0) { score[d] += 2; if (ot) break; turnover(35); continue; }
    if (gain >= togo) { down = 1; togo = Math.min(10, Math.ceil(100 - x)); }
    else { down++; togo -= gain; if (down > 4) turnover(100 - x); }
  }
  // injuries: about one every two games per team, mostly to the players who carry the ball or make the hits, with the defense and the trenches getting their share
  if (!L.injOff) for (const i of [0, 1]) for (let n = (rng() < 0.45 ? 1 : 0) + (rng() < 0.06 ? 1 : 0); n > 0; n--) {
    const Lx = R[i].L, pool = [], w = [];
    for (const [pos, wt] of [['RB', 3], ['WR', 1.6], ['QB', 1.2], ['TE', 1.4], ['OL', 0.7], ['DL', 1.0], ['LB', 1.3], ['CB', 1.1], ['S', 1.1]]) for (const p of Lx[pos] || []) if (!p.temp) { pool.push(p); w.push(wt); }
    if (!pool.length) continue;
    const p = pickW(pool, w), r = injuryRoll(); if (r.weeks > 0) (box[p.id] || (box[p.id] = {})).inj = r.weeks;
  }
  return { hs: score[0], as: score[1], box };
}

// ---- week flow ----
function userGameThisWeek(L) { const wk = L.schedule[L.week]; return wk ? wk.find(g => g.h === L.user || g.a === L.user) : null; }
function simOtherGames(L, wk, isPlayoff) {
  for (const g of wk) if (g.hs === null && g.h !== L.user && g.a !== L.user) {
    const r = simGame(L, teamById(L, g.h), teamById(L, g.a), isPlayoff); recordGame(L, g, r.hs, r.as, r.box, isPlayoff);
  }
}
function finishWeek(L) {
  L.week++;
  if (L.week >= L.schedule.length) startPlayoffs(L);
}
function sortedStandings(L) {
  return L.teams.map(t => ({ t, s: L.standings[t.id] })).sort((a, b) => {
    const pa = (a.s.w + a.s.t / 2), pb = (b.s.w + b.s.t / 2);
    return pb - pa || (b.s.pf - b.s.pa) - (a.s.pf - a.s.pa) || b.s.pf - a.s.pf;
  });
}
function startPlayoffs(L) {
  const n = playoffSize(L), top = sortedStandings(L).slice(0, n).map(x => x.t.id);
  const order = n === 8 ? [[0, 7], [3, 4], [1, 6], [2, 5]] : [[0, 3], [1, 2]];
  L.phase = 'playoffs';
  L.playoffs = { round: 0, rounds: [order.map(([a, b]) => ({ h: top[a], a: top[b], hs: null, as: null }))], seeds: top };
  if (top.includes(L.user)) L.career.playoffs++;
}
function playoffSize(L) { return L.teams.length >= 16 ? 8 : 4; }
function roundName(n) { return n >= 4 ? 'Quarterfinals' : n === 2 ? 'Semifinals' : 'Championship'; }
function currentPlayoffGames(L) { return L.playoffs.rounds[L.playoffs.round]; }
function advancePlayoffs(L) {
  const P = L.playoffs, games = P.rounds[P.round];
  const winners = games.map(g => g.hs > g.as ? g.h : g.a);
  if (winners.length === 1) {
    P.champ = winners[0]; L.phase = 'awards';
    if (P.champ === L.user) L.career.titles++;
    closeSeason(L);
  } else { P.round++; const nx = []; for (let i = 0; i < winners.length; i += 2) nx.push({ h: winners[i], a: winners[i + 1], hs: null, as: null }); P.rounds.push(nx); }
}

// ---- leaders & awards ----
const LEADER_CATS = [
  { k: 'py', n: 'Passing yards', pos: ['QB'] }, { k: 'ptd', n: 'Passing TDs', pos: ['QB'] },
  { k: 'ry', n: 'Rushing yards' }, { k: 'rtd', n: 'Rushing TDs' },
  { k: 'rcy', n: 'Receiving yards' }, { k: 'rec', n: 'Receptions' }, { k: 'rctd', n: 'Receiving TDs' },
  { k: 'tk', n: 'Tackles' }, { k: 'sk', n: 'Sacks' }, { k: 'int', n: 'Interceptions' }, { k: 'fgm', n: 'Field goals' },
];
function leaders(L, key, n, statsObj) {
  const S = statsObj || L.stats, rows = [];
  for (const pid in S) { const v = S[pid][key] || 0; if (v > 0) rows.push({ pid: +pid, v, s: S[pid] }); }
  rows.sort((a, b) => b.v - a.v);
  return rows.slice(0, n || 10).map(r => { const [p, t] = findPlayer(L, r.pid); return { ...r, p, t }; }).filter(r => r.p);
}
function mvpScore(s) { return (s.py || 0) * 0.04 + (s.ptd || 0) * 4 - (s.pint || 0) * 3 + (s.ry || 0) * 0.1 + (s.rtd || 0) * 6 + (s.rcy || 0) * 0.1 + (s.rctd || 0) * 6 + (s.sk || 0) * 4 + (s.int || 0) * 5 + (s.tk || 0) * 0.4; }
// ---- season awards and the Hall of Fame ----
const AWARD_NAMES = { MVP: 'Most Valuable Player', OPOY: 'Offensive Player of the Year', DPOY: 'Defensive Player of the Year', OROY: 'Offensive Rookie of the Year', DROY: 'Defensive Rookie of the Year', AP: 'All-Pro' };
const offScore = s => (s.py || 0) * 0.04 + (s.ptd || 0) * 4 - (s.pint || 0) * 3 + (s.ry || 0) * 0.1 + (s.rtd || 0) * 6 + (s.rcy || 0) * 0.1 + (s.rctd || 0) * 6;
const defScore = s => (s.sk || 0) * 4 + (s.int || 0) * 5 + (s.tk || 0) * 0.5 + (s.dtd || 0) * 6;
const OFF_POS = ['QB', 'RB', 'WR', 'TE', 'OL', 'K'];
// All-Pro team: the best season at each spot (linemen, who have no stats, by rating among starters)
const ALL_PRO = [['QB', 1], ['RB', 1], ['WR', 2], ['TE', 1], ['OL', 2], ['DL', 2], ['LB', 2], ['CB', 2], ['S', 2], ['K', 1]];
function apScore(p, s) {
  s = s || {}; const o = ovr(p) * 0.15;
  switch (p.pos) {
    case 'QB': return offScore(s) + o; case 'RB': return (s.ry || 0) * 0.1 + (s.rcy || 0) * 0.08 + ((s.rtd || 0) + (s.rctd || 0)) * 6 + o;
    case 'WR': case 'TE': return (s.rcy || 0) * 0.1 + (s.rctd || 0) * 6 + (s.rec || 0) * 0.3 + o;
    case 'OL': return (s.gp || 0) >= 10 ? ovr(p) : 0; case 'K': return (s.fgm || 0) * 3 - ((s.fga || 0) - (s.fgm || 0)) * 2 + o;
    default: return defScore(s) + o;
  }
}
const isRookie = (L, p) => p.rook === L.season || (L.season === 1 && p.age <= 22);
function seasonAwards(L) {
  const all = []; for (const t of L.teams) for (const p of t.players) { const s = L.stats[p.id]; if (s && (s.gp || 0) >= 6) all.push({ p, t, s }); }
  const best = (list, f) => { let b = null, bv = -1e9; for (const x of list) { const v = f(x); if (v > bv) { bv = v; b = x; } } return bv > 0 ? b : null; };
  const off = all.filter(x => OFF_POS.includes(x.p.pos) && x.p.pos !== 'K'), def = all.filter(x => !OFF_POS.includes(x.p.pos)), rook = x => isRookie(L, x.p);
  const A = { MVP: best(all, x => mvpScore(x.s) + ovr(x.p) * 0.05), OPOY: best(off, x => offScore(x.s)), DPOY: best(def, x => defScore(x.s)),
    OROY: best(off.filter(rook), x => offScore(x.s) + ovr(x.p) * 0.1), DROY: best(def.filter(rook), x => defScore(x.s) + ovr(x.p) * 0.1) };
  const out = {}, tag = (x, k) => { (x.p.aw || (x.p.aw = [])).push({ s: L.season, y: L.year, k }); return { pid: x.p.id, name: x.p.first + ' ' + x.p.last, pos: x.p.pos, team: x.t.ab }; };
  for (const k in A) if (A[k]) out[k] = tag(A[k], k);
  out.AP = [];
  for (const [pos, n] of ALL_PRO) all.filter(x => x.p.pos === pos).sort((a, b) => apScore(b.p, b.s) - apScore(a.p, a.s)).slice(0, n).forEach(x => { if (apScore(x.p, x.s) > 0) out.AP.push(tag(x, 'AP')); });
  return out;
}
// a retiring player goes in if his career (in this league) adds up: stats by position plus awards and titles
function hofScore(p) {
  const c = p.car || {}, aw = k => (p.aw || []).filter(a => a.k === k).length;
  let v = { QB: (c.py || 0) / 1000 * 1.1 + (c.ptd || 0) * 0.25, RB: (c.ry || 0) / 1000 * 3 + ((c.rtd || 0) + (c.rctd || 0)) * 0.35, WR: (c.rcy || 0) / 1000 * 2.6 + (c.rctd || 0) * 0.4, TE: (c.rcy || 0) / 1000 * 3.2 + (c.rctd || 0) * 0.5,
    OL: (c.seasons || 0) * 0.6, DL: (c.sk || 0) * 0.35 + (c.tk || 0) * 0.02, LB: (c.sk || 0) * 0.3 + (c.tk || 0) * 0.03 + (c.int || 0) * 0.5, CB: (c.int || 0) * 0.8 + (c.tk || 0) * 0.02, S: (c.int || 0) * 0.7 + (c.tk || 0) * 0.025, K: (c.fgm || 0) * 0.12 }[p.pos] || 0;
  v /= HOF_DIV[p.pos] || 1; // put every position on the same scale
  return v + aw('MVP') * 6 + (aw('OPOY') + aw('DPOY')) * 4 + aw('AP') * 2.5 + (aw('OROY') + aw('DROY')) * 1 + (p.rings || 0) * 1;
}
const HOF_BAR = 23, HOF_DIV = { QB: 7.5, RB: 5.5, WR: 4.8, TE: 4.2, OL: 1, DL: 1.7, LB: 1.4, CB: 1.2, S: 1.25, K: 0.5 };
function closeSeason(L) {
  const awards = seasonAwards(L);
  const champ = teamById(L, L.playoffs.champ); for (const p of champ.players) p.rings = (p.rings || 0) + 1;
  // awards
  const mvp = awards.MVP ? awards.MVP.pid : null;
  const lead = {}; for (const c of LEADER_CATS) { const top = leaders(L, c.k, 1)[0]; if (top) lead[c.k] = { name: top.p.first + ' ' + top.p.last, team: top.t.ab, v: top.v }; }
  const [mp, mt] = findPlayer(L, mvp);
  const us = L.standings[L.user];
  L.history.push({ season: L.season, year: L.year, champ: teamById(L, L.playoffs.champ).ab, champName: teamById(L, L.playoffs.champ).city + ' ' + teamById(L, L.playoffs.champ).name,
    mvp: mp ? mp.first + ' ' + mp.last + ' (' + mt.ab + ' ' + mp.pos + ')' : '-', rec: us.w + '-' + us.l + (us.t ? '-' + us.t : ''), lead,
    madePlayoffs: L.playoffs.seeds.includes(L.user), awards });
  // fold season stats into careers
  for (const pid in L.stats) { const [p] = findPlayer(L, +pid); if (!p) continue; for (const k of STAT_KEYS) if (L.stats[pid][k]) p.car[k] = (p.car[k] || 0) + L.stats[pid][k]; p.car.seasons = (p.car.seasons || 0) + 1; }
  L.lastStats = L.stats;
}

// ---- offseason: progression, retirement, draft, free agency ----
function beginOffseason(L) {
  if (L.season >= MAX_SEASONS) { L.phase = 'done'; return; }
  const retired = [];
  for (const t of L.teams) {
    t.players = t.players.filter(p => {
      p.age++;
      const dev = p.age <= 24 ? rng.int(1, 6) + (p.pot > ovr(p) ? 2 : 0) : p.age <= 28 ? rng.int(-1, 3) : p.age <= 31 ? rng.int(-3, 1) : rng.int(-6, -1);
      for (const k of Object.keys(POS_ATTR[p.pos])) p[k] = clamp(p[k] + dev + rng.int(-1, 1), 25, 99);
      if (p.pos !== 'K') p.spd = clamp(p.spd - (p.age > 29 ? rng.int(0, 2) : 0), 25, 99);
      p.yrs = (p.yrs || 1) - 1; // a season of the contract is used up
      const retire = (p.age >= 35 && rng() < 0.6) || (p.age >= 33 && rng() < 0.25) || (ovr(p) < 45 && p.age > 27 && rng() < 0.5);
      if (retire) { const r = { p, t: t.ab }; if (!L.single && hofScore(p) >= HOF_BAR) { r.hof = true; (L.hof || (L.hof = [])).push({ id: p.id, name: p.first + ' ' + p.last, pos: p.pos, team: t.ab, year: L.year + 1, seasons: (p.car && p.car.seasons) || 0, car: { ...p.car }, aw: (p.aw || []).slice(), rings: p.rings || 0, score: Math.round(hofScore(p)) }); } retired.push(r); }
      return !retire;
    });
  }
  // draft class + free agent pool of 48
  const draft = [], fa = [];
  const posW = { QB: 3, RB: 4, WR: 6, TE: 3, OL: 4, DL: 5, LB: 5, CB: 5, S: 3, K: 1 };
  const posPick = () => { let s = 0; for (const k in posW) s += posW[k]; let r = rng() * s; for (const k in posW) { r -= posW[k]; if (r <= 0) return k; } return 'WR'; };
  for (let i = 0, nd = L.teams.length * 3 + 16; i < nd; i++) { const p = makePlayer(posPick(), rng.norm(58, 8), rng.int(21, 22)); p.pot = clamp(p.pot + rng.int(0, 10), 50, 99); draft.push(p); }
  for (let i = 0; i < 48; i++) { const p = makePlayer(posPick(), rng.norm(57, 9), rng.int(23, 32)); faContract(p); fa.push(p); }
  // expiring contracts: CPU teams decide now (who they let go hits free agency); the user decides on the Re-sign screen
  const expiring = [];
  for (const t of L.teams) {
    const exp = t.players.filter(p => p.yrs <= 0);
    if (t.id === L.user) { for (const p of exp) { p.ask = askingSalary(p); expiring.push(p.id); } continue; }
    for (const p of exp.sort((a, b) => ovr(b) - ovr(a))) {
      const ask = askingSalary(p), starter = t.depth[p.pos] && t.depth[p.pos].indexOf(p.id) < (STARTERS[p.pos] || 1) + 1;
      const keep = p.age < 33 && rng() < (ovr(p) >= 80 ? 0.95 : starter ? 0.85 : ovr(p) >= 60 ? 0.3 : 0.1) && payroll(t) + ask <= SALARY_CAP - 4;
      if (keep) { p.sal = ask; p.yrs = rng.int(1, maxYrs(p)); }
      else { t.players.splice(t.players.indexOf(p), 1); faContract(p); fa.push(p); }
    }
    fixDepth(t);
  }
  draft.sort((a, b) => (ovr(b) + b.pot) - (ovr(a) + a.pot));
  const order = sortedStandings(L).map(x => x.t.id).reverse();
  if (L.playoffs && L.playoffs.champ != null) { order.splice(order.indexOf(L.playoffs.champ), 1); order.push(L.playoffs.champ); }
  L.offseason = { step: 'recap', retired, draft, fa, order, pick: 0, rounds: 3, picks: [], expiring };
  L.phase = 'offseason';
}
function needScore(t, pos) { const have = t.players.filter(p => p.pos === pos).length; return Math.max(0, ROSTER_TEMPLATE[pos] - have); }
function cpuDraftPick(L, t) {
  const O = L.offseason; let best = 0, bs = -1e9;
  O.draft.forEach((p, i) => { const s = ovr(p) + p.pot * 0.5 + needScore(t, p.pos) * 12; if (s > bs) { bs = s; best = i; } });
  return best;
}
function draftPlayer(L, t, idx) {
  const O = L.offseason, p = O.draft.splice(idx, 1)[0]; assignNumber(t, p); t.players.push(p);
  const rd = Math.floor(O.pick / O.order.length); p.sal = Math.max(1, Math.round(salaryFor(p) * 0.7)); p.yrs = rd === 0 ? 4 : 3; // rookie deal
  p.rook = L.season + 1; // a rookie next season
  const orig = O.order[O.pick % O.order.length]; O.picks.push({ n: O.pick + 1, team: t.ab + (orig !== t.id ? ' (via ' + teamById(L, orig).ab + ')' : ''), name: p.first + ' ' + p.last, pos: p.pos, ovr: ovr(p) }); O.pick++;
}
function draftOnTheClock(L) { // the team holding the pick: traded picks go to their new owner
  const O = L.offseason; if (O.pick >= O.order.length * O.rounds) return null;
  const orig = O.order[O.pick % O.order.length], rd = Math.floor(O.pick / O.order.length) + 1, own = L.pickOwn && L.pickOwn[L.season + ':' + rd + ':' + orig];
  return teamById(L, own != null ? own : orig);
}
function runCpuDraftUntilUser(L) {
  let t;
  while ((t = draftOnTheClock(L)) && t.id !== L.user) draftPlayer(L, t, cpuDraftPick(L, t));
}
function payroll(t) { return t.players.reduce((s, p) => s + (p.yrs > 0 ? p.sal : 0), 0); } // expiring deals (0 years left) don't count
function faContract(p) { p.sal = Math.max(1, Math.round(askingSalary(p) * (0.9 + rng() * 0.2))); p.yrs = Math.min(maxYrs(p), contractYrs(p)); delete p.ask; }
// over the cap: release the worst-value backups, then fill holes with cheap depth
function enforceCap(t) {
  for (let guard = 0; payroll(t) > SALARY_CAP && guard < 40; guard++) {
    const starters = new Set(); for (const pos of POS_LIST) (t.depth[pos] || []).slice(0, STARTERS[pos] || 1).forEach(id => starters.add(id));
    const bench = t.players.filter(p => !starters.has(p.id) && p.yrs > 0).sort((a, b) => (b.sal - ovr(b) / 12) - (a.sal - ovr(a) / 12));
    const p = bench[0] || t.players.filter(p => p.yrs > 0).sort((a, b) => b.sal - a.sal)[0]; if (!p) break;
    t.players.splice(t.players.indexOf(p), 1);
    for (const pos of POS_LIST) { let n = t.players.filter(x => x.pos === pos).length; while (n++ < ROSTER_TEMPLATE[pos]) { const q = makePlayer(pos, 52, rng.int(23, 30)); q.sal = 1; assignNumber(t, q); t.players.push(q); } }
    fixDepth(t);
  }
}
function cpuFreeAgency(L) {
  const O = L.offseason;
  for (const t of L.teams) {
    if (t.id === L.user) continue;
    for (const pos of POS_LIST) while (needScore(t, pos) > 0) {
      const room = SALARY_CAP - payroll(t), opts = O.fa.filter(p => p.pos === pos && p.sal <= room - 2).sort((a, b) => ovr(b) - ovr(a));
      let p = opts[0]; if (p) O.fa.splice(O.fa.indexOf(p), 1); else { p = makePlayer(pos, 50, 28); p.sal = 1; }
      assignNumber(t, p); t.players.push(p);
    }
    autoDepth(t);
  }
  // then the market: the best free agents go to teams with the cap room and a starting spot he'd win
  for (const p of O.fa.slice().sort((a, b) => ovr(b) - ovr(a))) {
    if (ovr(p) < 62) break;
    const bids = L.teams.filter(t => {
      if (t.id === L.user || t.players.length >= ROSTER_MAX || SALARY_CAP - payroll(t) < p.sal + 3) return false;
      const st = (t.depth[p.pos] || []).slice(0, STARTERS[p.pos] || 1).map(id => t.players.find(x => x.id === id)).filter(Boolean);
      return st.length < (STARTERS[p.pos] || 1) || Math.min(...st.map(ovr)) < ovr(p) - 2;
    });
    if (!bids.length || rng() < 0.15) continue; // now and then a good player goes unsigned
    const t = rng.pick(bids); O.fa.splice(O.fa.indexOf(p), 1); assignNumber(t, p); t.players.push(p); autoDepth(t);
  }
  for (const t of L.teams) {
    if (t.id === L.user) continue;
    while (t.players.length > ROSTER_MAX) { t.players.sort((a, b) => ovr(a) - ovr(b)); t.players.shift(); }
    autoDepth(t); enforceCap(t);
  }
}
function finishOffseason(L) {
  cpuFreeAgency(L);
  { const t = teamById(L, L.user); // holes you left get filled with minimum-salary backups
    for (const pos of POS_LIST) { let n = t.players.filter(p => p.pos === pos).length; while (n++ < ROSTER_TEMPLATE[pos]) { const q = makePlayer(pos, 50, rng.int(23, 30)); q.sal = 1; assignNumber(t, q); t.players.push(q); } }
    fixDepth(t); }
  L.season++; L.year++;
  startSeason(L);
}

// ---- save / load ----
// the newest copy written this visit is kept in memory too, in case this browser won't store it
const SaveMem = {};
function readSlot(single) { const k = saveKey(single); if (k in SaveMem) return SaveMem[k]; try { return localStorage.getItem(k); } catch (e) { return null; } }
function writeSlot(single, s) { const k = saveKey(single); SaveMem[k] = s; try { localStorage.setItem(k, s); return true; } catch (e) { return false; } }
function dropSlot(single) { const k = saveKey(single); SaveMem[k] = null; try { localStorage.removeItem(k); } catch (e) {} }
function saveLeague(L) {
  L.nextPid = PID; L.savedAt = Date.now();
  let s; try { s = JSON.stringify(L); } catch (e) { return false; }
  const ok = writeSlot(L.single, s);
  if (typeof Cloud !== 'undefined') Cloud.push(!!L.single, s, L.savedAt);
  return ok;
}
// older saves: give speed ratings the same position spread new players get (contracts are left alone)
// v1 -> v2: speed spread by position. v2 -> v3: position-specific attributes
const OLD_POS_ATTR = { QB: { thr: .65, spd: .2, str: .15 }, RB: { spd: .45, str: .3, hnd: .25 }, WR: { spd: .5, hnd: .5 }, TE: { spd: .3, hnd: .35, blk: .35 },
  OL: { blk: .7, str: .3 }, DL: { str: .5, spd: .3, tkl: .2 }, LB: { tkl: .4, spd: .3, cov: .3 }, CB: { cov: .5, spd: .5 }, S: { cov: .4, spd: .3, tkl: .3 }, K: { kck: 1 } };
function upgradePlayer(p) {
  if (!p || !p.pos || p.acc !== undefined) return;
  const ow = OLD_POS_ATTR[p.pos] || {}, rel = POS_ATTR[p.pos] || {}; let o = 0; for (const k in ow) o += (p[k] || 50) * ow[k];
  const n = (m, sd) => clamp(Math.round(m + rng.norm(0, sd)), 25, 99), fresh = k => rel[k] ? n(o, 5) : n(o - 22, 8);
  const thr = p.thr || 40, kck = p.kck || 40;
  p.arm = n(thr, 4); p.acc = n(thr, 4); p.poi = p.pos === 'QB' ? n(thr - 2, 6) : fresh('poi');
  p.pow = n(p.str, 4); p.pbk = n(p.blk, 4); p.rbk = n(p.blk, 4); p.bsk = n(p.cov, 5);
  p.prs = p.pos === 'DL' ? n(o + 1, 5) : fresh('prs'); p.rst = ['DL', 'LB'].includes(p.pos) ? n((o + p.tkl) / 2, 5) : fresh('rst');
  for (const k of ['elu', 'bsc', 'rte', 'jmp']) p[k] = fresh(k);
  p.kpw = n(kck, 4); p.kac = n(kck, 4);
  delete p.thr; delete p.kck;
}
function migrateLeague(L) {
  const all = f => { for (const t of L.teams) t.players.forEach(f); if (L.offseason) { (L.offseason.draft || []).forEach(f); (L.offseason.fa || []).forEach(f); (L.offseason.retired || []).forEach(r => f(r.p)); } };
  if ((L.v || 1) < 2) all(p => { if (p && p.pos !== 'K' && p.pos !== 'OL' && SPD_OFS[p.pos] !== undefined) p.spd = clamp(p.spd + SPD_OFS[p.pos], 25, 99); });
  if ((L.v || 1) < 3) all(upgradePlayer);
  if ((L.v || 1) >= 2 && L.v < 4) all(p => { if (p && p.pos === 'LB') p.spd = clamp(p.spd + 2, 25, 99); }); // v4: linebackers got a little faster
  if ((L.v || 1) < 5) all(p => { if (p && !(p.yrs >= 0)) p.yrs = 1 + (p.id % 4); }); // v5: contracts. Existing deals run 1-4 more seasons at today's salary
  L.v = 5;
}
function loadLeague(single) { try { const s = readSlot(single); if (!s) return null; const L = JSON.parse(s); PID = L.nextPid || 99999; migrateLeague(L); for (const t of L.teams) fillRoster(t, 56); return L; } catch (e) { return null; } }
function clearSave(single) { dropSlot(single); if (typeof Cloud !== 'undefined') Cloud.drop(!!single); }
function peekSave(single) { // team and season of a save, for the title menu, without loading it
  try { const s = readSlot(single); if (!s) return null; const L = JSON.parse(s), t = L.teams.find(x => x.id === L.user);
    return { ab: t ? t.ab : '?', season: L.season, week: L.week, phase: L.phase }; } catch (e) { return null; }
}
// ---- simulating ahead: every game, the user's included ----
function simUserGame(L) { // sims the user's game this week (or this playoff round) and the rest of that week
  if (L.phase === 'season') {
    const wk = L.schedule[L.week], g = userGameThisWeek(L);
    if (g && g.hs === null) { const r = simGame(L, teamById(L, g.h), teamById(L, g.a), false); recordGame(L, g, r.hs, r.as, r.box, false); }
    simOtherGames(L, wk, false); finishWeek(L); return true;
  }
  if (L.phase === 'playoffs') {
    const wk = currentPlayoffGames(L);
    for (const g of wk) if (g.hs === null) { const r = simGame(L, teamById(L, g.h), teamById(L, g.a), true); recordGame(L, g, r.hs, r.as, r.box, true); }
    advancePlayoffs(L); return true;
  }
  return false;
}
function simToWeek(L, wk) { while (L.phase === 'season' && L.week < wk - 1) simUserGame(L); } // wk = the week (1-based) to stop at, unplayed
function simToPlayoffs(L) { while (L.phase === 'season') simUserGame(L); }
function simPlayoffs(L) { while (L.phase === 'playoffs') simUserGame(L); }
