// Hashmark Heroes Wi-Fi server. No installs needed: just Node.js.
//   node server.js            (port 8080)
//   PORT=9000 node server.js
// Then open the printed address on both phones (same Wi-Fi) and pick "Play a friend".
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os');
const PORT = +process.env.PORT || 8080;
const rooms = new Map(); // code -> { host: res|null, guest: res|null }

function lanUrls() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) for (const a of list || [])
    if (a.family === 'IPv4' && !a.internal) out.push(`http://${a.address}:${PORT}`);
  return out.length ? out : [`http://localhost:${PORT}`];
}
const other = r => (r === 'host' ? 'guest' : 'host');
function push(res, data) { if (res) res.write(`data: ${data}\n\n`); }
function validRoom(c) { return typeof c === 'string' && /^[A-Z]{4}$/.test(c); }

http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  if (u.pathname === '/' || u.pathname === '/index.html') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
    return fs.createReadStream(path.join(__dirname, 'index.html')).pipe(res);
  }
  if (u.pathname === '/api/info') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ app: 'hashmark-heroes', urls: lanUrls() }));
  }
  const room = (u.searchParams.get('room') || '').toUpperCase(), role = u.searchParams.get('role');
  if (!validRoom(room) || !['host', 'guest'].includes(role)) { res.writeHead(400); return res.end('bad room'); }
  if (u.pathname === '/events') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    res.write('retry: 1000\n\n');
    const r = rooms.get(room) || { host: null, guest: null }; rooms.set(room, r);
    if (r[role]) { try { r[role].end(); } catch (e) {} }
    r[role] = res;
    req.socket.setNoDelay(true);
    if (r[other(role)]) { push(res, JSON.stringify({ t: 'peer', on: true })); push(r[other(role)], JSON.stringify({ t: 'peer', on: true })); }
    const ping = setInterval(() => res.write(': ping\n\n'), 15000);
    req.on('close', () => {
      clearInterval(ping);
      if (r[role] === res) { r[role] = null; push(r[other(role)], JSON.stringify({ t: 'peer', on: false })); }
      if (!r.host && !r.guest) rooms.delete(room);
    });
    return;
  }
  if (u.pathname === '/send' && req.method === 'POST') {
    let body = '';
    req.on('data', c => { body += c; if (body.length > 256 * 1024) req.destroy(); });
    req.on('end', () => {
      const r = rooms.get(room);
      if (r && r[other(role)]) push(r[other(role)], body.replace(/\n/g, ''));
      res.writeHead(204); res.end();
    });
    return;
  }
  res.writeHead(404); res.end();
}).listen(PORT, '0.0.0.0', () => {
  console.log('\n  Hashmark Heroes Wi-Fi server is running.\n  Open this on both phones (same Wi-Fi):\n');
  for (const x of lanUrls()) console.log('    ' + x);
  console.log('\n  Press Ctrl+C to stop.\n');
});
