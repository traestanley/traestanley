// ---------- net.js : same-Wi-Fi play through the tiny LAN server (server.js) ----------
// The host's browser runs the real game; the guest sends inputs and draws the host's snapshots.
class Net {
  constructor(room, role, onMsg, onState) {
    this.room = room; this.role = role; this.onMsg = onMsg; this.onState = onState || (() => {});
    this.q = []; this.busy = false; this.closed = false;
    this.es = new EventSource('/events?room=' + encodeURIComponent(room) + '&role=' + role);
    this.es.onmessage = e => { let d; try { d = JSON.parse(e.data); } catch (err) { return; } for (const m of (Array.isArray(d) ? d : [d])) this.onMsg(m); };
    this.es.onerror = () => this.onState('reconnecting');
    this.es.onopen = () => this.onState('open');
  }
  send(obj) { // keep only the newest snapshot / stick state queued
    if (this.closed) return;
    if (obj.t === 's' || obj.t === 'in') this.q = this.q.filter(m => m.t !== obj.t);
    this.q.push(obj); this.flush();
  }
  flush() {
    if (this.busy || !this.q.length || this.closed) return;
    const batch = this.q; this.q = []; this.busy = true;
    fetch('/send?room=' + encodeURIComponent(this.room) + '&role=' + this.role, { method: 'POST', body: JSON.stringify(batch), headers: { 'Content-Type': 'application/json' } })
      .catch(() => {}).finally(() => { this.busy = false; if (this.q.length) this.flush(); });
  }
  close() { this.closed = true; try { this.es.close(); } catch (e) {} }
}
async function lanServerInfo() {
  try { const r = await fetch('/api/info', { cache: 'no-store' }); if (!r.ok) return null; const j = await r.json(); return j && j.app === 'hashmark-heroes' ? j : null; } catch (e) { return null; }
}
