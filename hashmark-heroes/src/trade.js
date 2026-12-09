// ---------- trade.js : trades with CPU teams (players and next draft's picks) ----------
const TRADE_DEADLINE = 10; // you can trade through week 10 of the season
const POS_TRADE = { QB: 1.5, RB: 0.9, WR: 1, TE: 0.9, OL: 0.95, DL: 1, LB: 0.95, CB: 1, S: 0.9, K: 0.35 };
const TRADE_EDGE = { rookie: 1.05, pro: 1.12, legend: 1.22 }; // how much more the CPU wants back than it gives
// open during the regular season through the deadline, and in the off-season once the draft is done
function tradeWindow(L) {
  if (L.phase === 'season') return L.week < TRADE_DEADLINE ? 'season' : null;
  if (L.phase === 'offseason' && L.offseason && L.offseason.step === 'fa') return 'offseason';
  return null;
}
// picks for the coming draft: this season's during the season, next season's in the off-season
const pickSeason = L => L.phase === 'offseason' ? L.season + 1 : L.season;
function pickOwner(L, season, rd, orig) { const o = L.pickOwn && L.pickOwn[season + ':' + rd + ':' + orig]; return o != null ? o : orig; }
// projected draft slot (0 = first): worst record first during the season, weakest roster first in the off-season
function projectedOrder(L) {
  if (L.phase === 'season') return sortedStandings(L).map(x => x.t.id).reverse();
  return L.teams.slice().sort((a, b) => teamOvr(a) - teamOvr(b)).map(t => t.id);
}
function teamPicks(L, tid) {
  if (L.single) return [];
  const s = pickSeason(L), ord = projectedOrder(L), out = [];
  for (let rd = 1; rd <= 3; rd++) for (const t of L.teams) if (pickOwner(L, s, rd, t.id) === tid) {
    const n = (rd - 1) * L.teams.length + ord.indexOf(t.id) + 1;
    out.push({ key: s + ':' + rd + ':' + t.id, season: s, rd, orig: t.id, holder: tid, n });
  }
  return out.sort((a, b) => a.n - b.n);
}
function pickLabel(L, pk) { const o = teamById(L, pk.orig); return (L.year + (pk.season - L.season)) + ' round ' + pk.rd + (pk.orig === pk.holder ? '' : ' (' + o.ab + ')'); }
const pickValue = n => 12 * Math.exp(-(n - 1) / 30) + 1; // about 3/4 of what the drafted player turns out to be worth
// what a player is worth in a trade: rating (with room to grow for young players), age, position and contract
function tradeValue(L, p) {
  const o = ovr(p), grow = p.age <= 25 ? Math.max(0, (p.pot || o) - o) * (p.age <= 23 ? 0.45 : 0.25) : 0;
  let v = Math.pow(Math.max(0, o + grow - 45) / 10, 2.2);
  v *= (p.age <= 28 ? 1 : p.age <= 30 ? 0.85 : p.age <= 32 ? 0.65 : 0.4) * (POS_TRADE[p.pos] || 1);
  if (p.inj > 0) v *= p.inj >= INJ_SEASON ? 0.6 : p.inj >= 3 ? 0.85 : 0.95; // a hurt player is worth less for now
  if (!L.single) v += (salaryFor(p) - p.sal) * 0.12 * clamp(p.yrs || 1, 1, 3); // a bargain contract adds value, an overpaid one costs
  return v;
}
const tradable = p => p.yrs > 0 && !p.temp;
// the CPU counts the best piece it receives fully, and each extra piece for less: three backups don't buy a star
function packageValue(vals) { return vals.slice().sort((a, b) => b - a).reduce((s, v, i) => s + (v > 0 ? v * [1, 0.7, 0.5, 0.35][Math.min(i, 3)] : v), 0); }
function tradeSides(L, offer) { // offer: { team, give: [pid], get: [pid], giveP: [key], getP: [key] }
  const me = userTeam(L), them = teamById(L, offer.team);
  const give = offer.give.map(id => pById(me, id)).filter(Boolean), get = offer.get.map(id => pById(them, id)).filter(Boolean);
  const myPicks = teamPicks(L, me.id), theirPicks = teamPicks(L, them.id);
  const giveP = offer.giveP.map(k => myPicks.find(x => x.key === k)).filter(Boolean), getP = offer.getP.map(k => theirPicks.find(x => x.key === k)).filter(Boolean);
  return { me, them, give, get, giveP, getP };
}
// hard rules first (window, roster size, cap), as a reason string, or '' when the trade is allowed
function tradeProblem(L, offer) {
  if (!tradeWindow(L)) return 'Trades are closed right now.';
  const { me, them, give, get, giveP, getP } = tradeSides(L, offer);
  if (!give.length && !get.length && !giveP.length && !getP.length) return 'Pick something to trade.';
  if (!get.length && !getP.length) return 'Ask for something back.';
  if (!give.length && !giveP.length) return 'Offer something in return.';
  const pay = (t, out, inn) => payroll(t) - out.reduce((s, p) => s + p.sal, 0) + inn.reduce((s, p) => s + p.sal, 0);
  const myPay = pay(me, give, get), theirPay = pay(them, get, give), size = me.players.length - give.length + get.length;
  if (size > ROSTER_MAX) return 'You would have ' + size + ' players (max ' + ROSTER_MAX + '). Cut someone or take back fewer.';
  if (myPay > SALARY_CAP && myPay > payroll(me)) return 'That puts you $' + (myPay - SALARY_CAP) + 'M over the cap.';
  if (theirPay > SALARY_CAP && theirPay > payroll(them)) return them.city + " can't fit that salary under the cap ($" + (theirPay - SALARY_CAP) + 'M over).';
  return '';
}
// the CPU's answer: 'deal', 'close' or 'no', with the values for testing
function evaluateTrade(L, offer) {
  const { give, get, giveP, getP } = tradeSides(L, offer);
  const inV = give.map(p => tradeValue(L, p)).concat(giveP.map(pk => pickValue(pk.n)));
  const outV = get.map(p => tradeValue(L, p)).concat(getP.map(pk => pickValue(pk.n)));
  const gain = packageValue(inV), cost = outV.reduce((s, v) => s + Math.max(v, 0.3), 0), edge = TRADE_EDGE[L.diff] || 1.12;
  const need = cost * edge + 0.3;
  return { answer: gain >= need ? 'deal' : gain >= need * 0.85 ? 'close' : 'no', gain, need };
}
function executeTrade(L, offer) {
  const { me, them, give, get, giveP, getP } = tradeSides(L, offer);
  const move = (p, from, to) => { from.players.splice(from.players.indexOf(p), 1); assignNumber(to, p); to.players.push(p); };
  for (const p of give) move(p, me, them);
  for (const p of get) move(p, them, me);
  L.pickOwn = L.pickOwn || {};
  for (const pk of giveP) L.pickOwn[pk.key] = them.id;
  for (const pk of getP) L.pickOwn[pk.key] = me.id;
  for (const t of [me, them]) for (const pos of POS_LIST) { // a hole left by the trade gets a minimum-salary backup
    let n = t.players.filter(p => p.pos === pos).length;
    while (n++ < (t.id === me.id ? STARTERS[pos] : ROSTER_TEMPLATE[pos])) { const q = makePlayer(pos, 50, rng.int(23, 30)); q.sal = 1; q.yrs = 1; assignNumber(t, q); t.players.push(q); }
  }
  while (them.players.length > ROSTER_MAX) { const keep = new Set(give.map(p => p.id)), cut = them.players.filter(p => !keep.has(p.id)).sort((a, b) => ovr(a) - ovr(b))[0]; them.players.splice(them.players.indexOf(cut), 1); if (L.offseason) L.offseason.fa.push(cut); }
  fixDepth(me); autoDepth(them);
  const names = (ps, pks) => ps.map(p => p.pos + ' ' + p.first[0] + '. ' + p.last).concat(pks.map(pk => pickLabel(L, pk) + ' pick')).join(', ');
  (L.trades = L.trades || []).push({ year: L.year, week: L.phase === 'season' ? L.week + 1 : 0, team: them.ab, gave: names(give, giveP), got: names(get, getP) });
}
