// ---- cloud saves: the franchise and single season follow the player's Claude account ----
// Each save is one JSON string (~400-550K chars). Documents are capped at 256 KiB, so a save is split
// into chunks. Two chunk sets (g = 0 / 1) alternate: the new set is written first and the small meta doc
// last, so an interrupted upload never damages the save the meta doc points at.
// Paths (all private to the signed-in person): data/users/<id>/hh_<slot>  and  hh_<slot>_<g>_<i>
const Cloud = {
  state: 'local', // local: not inside Claude · connecting · slow · on · off: signed out · error
  db: null, uid: null, inited: false, meta: {}, lastTs: {}, pend: {}, busy: {}, timer: {}, synced: false, waiters: [],
  slot: single => single ? 'season' : 'franchise',
  ref(name) { return this.db.collection('data/users/' + this.uid).doc(name); },
  tsOf(s) { const m = s && /"savedAt":(\d+)/.exec(s); return m ? +m[1] : 0; },
  note() {
    switch (this.state) {
      case 'connecting': return 'Checking your account for saves…';
      case 'slow': return 'Still reaching your account. Your saves on this device work meanwhile.';
      case 'on': return '✓ Saved to your account';
      case 'off': return 'Saving on this device only. Sign in to Claude to keep saves in your account.';
      case 'error': return '⚠ ' + (this.err || 'Could not reach your account.') + ' Your progress is saved on this device.';
      default: return '';
    }
  },
  refresh(full) { if (typeof cur === 'undefined' || cur !== titleScreen) return; if (full) show(titleScreen); else { const el = $('#cloudNote'); if (el) { el.textContent = this.note(); el.className = 'cloudnote ' + this.state; } } },
  // resolves once the first sync is done (or after ms), so Continue never opens a stale copy
  ready(ms) { if (this.synced || this.state === 'local' || this.state === 'off') return Promise.resolve(); return new Promise(r => { this.waiters.push(r); setTimeout(r, ms); }); },
  done() { this.synced = true; for (const r of this.waiters.splice(0)) r(); },
  async init() {
    if (typeof window === 'undefined' || !window.claude || typeof window.claude.use !== 'function') return;
    this.state = 'connecting'; this.refresh();
    const slow = setTimeout(() => { if (this.state === 'connecting') { this.state = 'slow'; this.refresh(); this.done(); } }, 10000);
    try {
      const db = await window.claude.use('db'), user = db ? await window.claude.use('user') : null, id = user ? await user.id() : null;
      clearTimeout(slow);
      if (!db || !id) { this.state = 'off'; this.done(); this.refresh(true); return; }
      this.db = db; this.uid = id;
      await this.syncSlot(false); await this.syncSlot(true);
      this.state = 'on';
    } catch (e) { clearTimeout(slow); if (!this.db) { this.state = 'off'; } else this.fail(e); }
    this.inited = !!this.db;
    this.done(); this.refresh(true);
    for (const slot in this.pend) this.kick(slot, 0); // saves made while we were connecting
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') this.checkNewer(); });
  },
  fail(e) {
    const c = e && e.code;
    this.err = c === 'quota_exceeded' ? 'Your account storage for this game is full.' : c === 'revoked' || c === 'not_granted' ? 'This page lost access to your account.' : 'Could not save to your account.';
    const was = this.state; this.state = 'error'; this.refresh();
    if (was !== 'error' && typeof toast === 'function') toast('⚠ ' + this.err + ' Saved on this device.');
  },
  async read(name) { // one retry on a transient error
    try { return await this.ref(name).get(); } catch (e) { if (e && e.code === 'unavailable') { await new Promise(r => setTimeout(r, 600 + Math.random() * 900)); return this.ref(name).get(); } throw e; }
  },
  async write(name, body) {
    try { await this.ref(name).set(body); } catch (e) { if (e && e.code === 'unavailable') { await new Promise(r => setTimeout(r, 600 + Math.random() * 900)); return this.ref(name).set(body); } throw e; }
  },
  async download(slot, m) {
    const parts = await Promise.all(Array.from({ length: m.n }, (_, i) => this.read('hh_' + slot + '_' + m.g + '_' + i)));
    const s = parts.map(p => p.exists ? p.data().s : '').join('');
    if (s.length !== m.len) return null;
    try { JSON.parse(s); } catch (e) { return null; }
    return s;
  },
  // first look at the account: the newer copy wins; an older device save moves into the account
  async syncSlot(single) {
    const slot = this.slot(single), ms = await this.read('hh_' + slot), local = readSlot(single), lts = local ? (this.tsOf(local) || 1) : 0;
    if (ms.exists) {
      const m = ms.data(); this.meta[slot] = m;
      if (m.del) { if (lts && lts <= m.ts) dropSlot(single); else if (local) this.queue(slot, { s: local, ts: lts }); this.lastTs[slot] = m.ts; return; }
      if (m.ts > lts) { const s = await this.download(slot, m); if (s) { writeSlot(single, s); this.lastTs[slot] = m.ts; } else if (local) this.queue(slot, { s: local, ts: lts }); }
      else if (m.ts < lts) this.queue(slot, { s: local, ts: lts });
      else this.lastTs[slot] = m.ts;
    } else if (local && !ms.metadata.fromCache) this.queue(slot, { s: local, ts: lts });
  },
  // after the app comes back to the front: another device may have played since
  async checkNewer() {
    if (this.state !== 'on' && this.state !== 'error') return;
    if (typeof game !== 'undefined' && game) return;
    for (const single of [false, true]) {
      const slot = this.slot(single); if (this.busy[slot] || this.pend[slot]) continue;
      try {
        const ms = await this.read('hh_' + slot); if (!ms.exists || ms.metadata.fromCache) continue;
        const m = ms.data(); if (!(m.ts > (this.lastTs[slot] || 0)) || m.ts <= this.tsOf(readSlot(single))) continue;
        this.meta[slot] = m;
        if (m.del) { dropSlot(single); this.lastTs[slot] = m.ts; if (L && !!L.single === single) { L = null; show(titleScreen); } else this.refresh(true); continue; }
        const s = await this.download(slot, m); if (!s) continue;
        writeSlot(single, s); this.lastTs[slot] = m.ts;
        if (L && !!L.single === single && !game) { L = loadLeague(single); toast('Loaded your newer save from another device'); showHub(); }
        else this.refresh(true);
      } catch (e) { /* stay quiet: the next save reports problems */ }
    }
  },
  push(single, s, ts) { if (this.state === 'local' || this.state === 'off') return; const slot = this.slot(single); this.queue(slot, { s, ts }); },
  drop(single) { if (this.state === 'local' || this.state === 'off') return; this.queue(this.slot(single), { del: true, ts: Date.now() }); },
  queue(slot, job) { this.pend[slot] = job; if (this.inited) this.kick(slot, 1500); },
  kick(slot, ms) { clearTimeout(this.timer[slot]); this.timer[slot] = setTimeout(() => this.flush(slot), ms); },
  async flush(slot) { // one upload at a time per save; only the newest pending copy is sent
    if (this.busy[slot] || !this.pend[slot] || !this.inited) return;
    this.busy[slot] = true;
    try {
      while (this.pend[slot]) {
        const job = this.pend[slot]; delete this.pend[slot];
        const old = this.meta[slot] || {}, g = (old.g | 0) ^ 1;
        let m;
        if (job.del) m = { del: 1, ts: job.ts, g: old.g | 0, n: 0, len: 0 };
        else {
          const parts = splitSave(job.s);
          for (let i = 0; i < parts.length; i++) await this.write('hh_' + slot + '_' + g + '_' + i, { s: parts[i] });
          m = { ts: job.ts, g, n: parts.length, len: job.s.length };
        }
        await this.write('hh_' + slot, m);
        this.meta[slot] = m; this.lastTs[slot] = m.ts;
        if (this.state !== 'on') { this.state = 'on'; this.refresh(); }
      }
    } catch (e) { this.fail(e); }
    this.busy[slot] = false;
  },
};
// pieces of at most ~240 KB once stored (escaping can grow a piece, so oversized ones are split again)
function splitSave(s) {
  const out = [], enc = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null, size = c => enc ? enc.encode(JSON.stringify({ s: c })).length : JSON.stringify({ s: c }).length * 3;
  let i = 0, step = 150000;
  while (i < s.length) { let c = s.slice(i, i + step); while (size(c) > 240000) c = c.slice(0, c.length >> 1); out.push(c); i += c.length; }
  return out;
}
