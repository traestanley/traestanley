// ---------- ui.js : menus, franchise hub, play calling, controls, match runner ----------
const $ = s => document.querySelector(s);
const esc = v => String(v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const screenEl = $('#screen'), stageEl = $('#stage'), callEl = $('#callui'), cv = $('#cv');
const R = new Renderer(cv);
let game = null, myIdx = 0, snap = null, paused = false, net = null, guestMode = false, endHandled = false;
let L = null; // franchise league
let cur = null; // current screen fn
const ACT = {};
const ui = { hubTab: 'home', leadCat: 'py', leadCareer: false, rosterTeam: null, pbSlot: 0, pbFilter: 'all', pbLeft: false };

// ---------------- sound: effects, crowd, original chiptune music ----------------
// Everything is synthesized live with Web Audio; no audio files.
const n2f = m => 440 * Math.pow(2, (m - 69) / 12);
const NOTE = { C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, 'A#': 10, B: 11 };
const midi = t => { const m = t.match(/^([A-G]#?)(\d)$/); return m ? 12 * (+m[2] + 1) + NOTE[m[1]] : 0; };
// Songs: one token per eighth note. Note = play, "." = hold, "-" = rest. Bass roots are one per bar.
const SONGS = {
  menu: { bpm: 128, lead: 'square', bass: ['C3', 'A2m', 'F2', 'G2', 'C3', 'A2m', 'F2', 'C3'],
    mel: 'E5 . G5 . C6 . B5 A5  G5 . E5 . A5 . . -  F5 . A5 . C6 . A5 F5  G5 . . . D5 . G5 .  E5 G5 C6 . E6 . D6 C6  B5 . A5 . E5 . A5 .  A5 . F5 . B5 . G5 D5  C6 . . . - - - -' },
  game: { bpm: 152, lead: 'square', bass: ['A2m', 'F2', 'C3', 'G2', 'A2m', 'F2', 'G2', 'E2'],
    mel: 'A4 . C5 . E5 . A5 G5  F5 . E5 . C5 . A4 .  G4 . C5 . E5 . G5 .  F5 . D5 . B4 . G4 .  A5 . A5 G5 E5 . A5 .  C6 . A5 . F5 . A5 .  B5 . G5 . D5 . G5 B5  G#5 . . . E5 . B4 .' },
};
for (const k in SONGS) SONGS[k].steps = SONGS[k].mel.trim().split(/\s+/);
const Sound = {
  ctx: null, on: true, musicOn: true, want: 'menu', song: null, step: 0, next: 0, timer: null, level: 1,
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return; }
    const c = this.ctx;
    this.master = c.createGain(); this.master.connect(c.destination);
    this.sfx = c.createGain(); this.sfx.gain.value = 1; this.sfx.connect(this.master);
    this.mus = c.createGain(); this.mus.gain.value = 0; this.mus.connect(this.master);
    // 16-bit style music bus: a warm low-pass plus a short echo
    const dl = c.createDelay(1), fb = c.createGain(), wet = c.createGain(), lp = c.createBiquadFilter();
    dl.delayTime.value = 0.21; fb.gain.value = 0.3; wet.gain.value = 0.22; lp.type = 'lowpass'; lp.frequency.value = 2600;
    this.mus.connect(dl); dl.connect(lp); lp.connect(fb); fb.connect(dl); lp.connect(wet); wet.connect(this.master);
    // crowd bed: looping noise through band filters
    const len = c.sampleRate * 3, buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
    let b = 0; for (let i = 0; i < len; i++) { b = 0.97 * b + 0.03 * (Math.random() * 2 - 1); d[i] = b * 6 + (Math.random() * 2 - 1) * 0.15; }
    this.noiseBuf = buf;
    const src = c.createBufferSource(); src.buffer = buf; src.loop = true;
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 700; bp.Q.value = 0.6;
    this.crowd = c.createGain(); this.crowd.gain.value = 0;
    src.connect(bp); bp.connect(this.crowd); this.crowd.connect(this.master); src.start();
    this.crowdBase = 0; this.timer = setInterval(() => this.tick(), 40);
    this.setMode(this.want);
  },
  load() { try { const o = JSON.parse(localStorage.getItem('hh_sound') || '{}'); if (o.on === false) this.on = false; if (o.music === false) this.musicOn = false; } catch (e) {} },
  save() { try { localStorage.setItem('hh_sound', JSON.stringify({ on: this.on, music: this.musicOn })); } catch (e) {} },
  // mode: 'menu' (title + menus), 'game' (a match is on screen)
  setMode(m) {
    this.want = m; if (!this.ctx) return;
    const s = SONGS[m] || null;
    if (s !== this.song) { this.song = s; this.step = 0; this.next = this.ctx.currentTime + 0.08; }
    this.crowdBase = m === 'game' && this.on ? 0.05 : 0;
    this.ramp(this.crowd.gain, this.crowdBase, 0.6);
    this.applyMusic();
  },
  setLevel(x) { if (this.level !== x) { this.level = x; this.applyMusic(); } }, // duck music during live plays
  applyMusic() { if (this.ctx) this.ramp(this.mus.gain, this.musicOn && this.song ? 0.5 * this.level : 0, 0.4); },
  ramp(param, v, t) { const now = this.ctx.currentTime; param.cancelScheduledValues(now); param.setValueAtTime(param.value, now); param.linearRampToValueAtTime(v, now + t); },
  tick() { // music scheduler: queue notes a little ahead of time
    const c = this.ctx, s = this.song; if (!c || !s) return;
    if (!this.musicOn) { this.next = c.currentTime + 0.05; return; }
    const dur = 60 / s.bpm / 2;
    while (this.next < c.currentTime + 0.2) {
      const i = this.step % s.steps.length, t = this.next, tok = s.steps[i];
      if (tok !== '.' && tok !== '-') { let h = 1; while (s.steps[(i + h) % s.steps.length] === '.') h++; this.lead(n2f(midi(tok)), t, dur * h * 0.92); }
      const bar = Math.floor(i / 8), beat = i % 8, btok = s.bass[bar % s.bass.length], minor = btok.endsWith('m'), root = midi(btok.replace('m', ''));
      if (beat === 0) this.pad([root + 12, root + 12 + (minor ? 3 : 4), root + 19], t, dur * 8);
      const bl = [0, 0, 12, 0, 7, 0, 12, 10][beat];
      this.bass(n2f(root + bl), t, dur * (beat % 2 ? 0.8 : 1.4));
      if (beat === 0 || beat === 3 || beat === 4) this.drum(t, 'kick'); if (beat === 2 || beat === 6) this.drum(t, 'snare');
      this.drum(t, beat % 2 ? 'hat' : 'chat');
      this.step++; this.next += dur;
    }
  },
  lead(f, t, d) { // two detuned oscillators with delayed vibrato through a filter
    const c = this.ctx, g = c.createGain(), lp = c.createBiquadFilter(), vib = c.createOscillator(), vg = c.createGain();
    lp.type = 'lowpass'; lp.frequency.setValueAtTime(3800, t); lp.frequency.exponentialRampToValueAtTime(1800, t + Math.max(0.05, d)); lp.Q.value = 2;
    vib.frequency.value = 5.5; vg.gain.setValueAtTime(0, t); vg.gain.linearRampToValueAtTime(f * 0.006, t + Math.min(0.3, d)); vib.connect(vg);
    for (const [type, det, v] of [['square', -6, 0.028], ['sawtooth', 7, 0.022]]) { const o = c.createOscillator(); o.type = type; o.frequency.value = f; o.detune.value = det; vg.connect(o.frequency); const og = c.createGain(); og.gain.value = v; o.connect(og); og.connect(lp); o.start(t); o.stop(t + d + 0.08); }
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1, t + 0.012); g.gain.setValueAtTime(1, t + Math.max(0.02, d - 0.05)); g.gain.linearRampToValueAtTime(0, t + d + 0.06);
    lp.connect(g); g.connect(this.mus); vib.start(t); vib.stop(t + d + 0.08);
  },
  bass(f, t, d) { // plucky filtered saw
    const c = this.ctx, o = c.createOscillator(), lp = c.createBiquadFilter(), g = c.createGain();
    o.type = 'sawtooth'; o.frequency.value = f; lp.type = 'lowpass'; lp.Q.value = 6; lp.frequency.setValueAtTime(1400, t); lp.frequency.exponentialRampToValueAtTime(220, t + 0.18);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.13, t + 0.008); g.gain.exponentialRampToValueAtTime(0.03, t + d); g.gain.linearRampToValueAtTime(0, t + d + 0.03);
    o.connect(lp); lp.connect(g); g.connect(this.mus); o.start(t); o.stop(t + d + 0.05);
  },
  pad(notes, t, d) { // soft chord that swells in under the melody
    const c = this.ctx, g = c.createGain(), lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1100;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.022, t + 0.35); g.gain.setValueAtTime(0.022, t + d - 0.2); g.gain.linearRampToValueAtTime(0, t + d);
    for (const m of notes) for (const det of [-8, 8]) { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = n2f(m); o.detune.value = det; o.connect(lp); o.start(t); o.stop(t + d + 0.05); }
    lp.connect(g); g.connect(this.mus);
  },
  voice(f, t, d, type, vol, out) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.value = f;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.01); g.gain.setValueAtTime(vol, t + Math.max(0.02, d - 0.04)); g.gain.linearRampToValueAtTime(0, t + d);
    o.connect(g); g.connect(out || this.sfx); o.start(t); o.stop(t + d + 0.02);
  },
  drum(t, kind) {
    const c = this.ctx;
    if (kind === 'kick') { const o = c.createOscillator(), g = c.createGain(); o.frequency.setValueAtTime(170, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.14); g.gain.setValueAtTime(0.32, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.2); o.connect(g); g.connect(this.mus); o.start(t); o.stop(t + 0.21); return; }
    if (kind === 'snare') { const o = c.createOscillator(), og = c.createGain(); o.type = 'triangle'; o.frequency.setValueAtTime(210, t); o.frequency.exponentialRampToValueAtTime(140, t + 0.08); og.gain.setValueAtTime(0.09, t); og.gain.exponentialRampToValueAtTime(0.001, t + 0.1); o.connect(og); og.connect(this.mus); o.start(t); o.stop(t + 0.11); }
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noiseBuf;
    f.type = 'highpass'; f.frequency.value = kind === 'snare' ? 1200 : kind === 'chat' ? 9000 : 6500; const d = kind === 'hat' ? 0.09 : kind === 'chat' ? 0.03 : 0.16, v = kind === 'hat' ? 0.045 : kind === 'chat' ? 0.03 : 0.13;
    g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + d); s.connect(f); f.connect(g); g.connect(this.mus); s.start(t, Math.random() * 2); s.stop(t + d + 0.01);
  },
  tone(f, d, type, vol, when, f2) {
    const c = this.ctx; if (!c || !this.on) return; const t = c.currentTime + (when || 0), o = c.createOscillator(), g = c.createGain();
    o.type = type || 'square'; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + d);
    g.gain.setValueAtTime(vol || 0.05, t); g.gain.exponentialRampToValueAtTime(0.0001, t + d); o.connect(g); g.connect(this.sfx); o.start(t); o.stop(t + d + 0.02);
  },
  noise(d, vol, freq, when) {
    const c = this.ctx; if (!c || !this.on) return; const t = c.currentTime + (when || 0), s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noiseBuf; f.type = 'lowpass'; f.frequency.value = freq || 1200; g.gain.setValueAtTime(vol || 0.1, t); g.gain.exponentialRampToValueAtTime(0.001, t + d);
    s.connect(f); f.connect(g); g.connect(this.sfx); s.start(t, Math.random() * 2); s.stop(t + d + 0.02);
  },
  whistle(when) { // referee pea whistle: high tone with a fast warble
    const c = this.ctx; if (!c || !this.on) return; const t = c.currentTime + (when || 0);
    for (const [st, d] of [[0, 0.16], [0.2, 0.32]]) {
      const o = c.createOscillator(), lfo = c.createOscillator(), lg = c.createGain(), g = c.createGain();
      o.type = 'sine'; o.frequency.value = 2900; lfo.frequency.value = 38; lg.gain.value = 180; lfo.connect(lg); lg.connect(o.frequency);
      g.gain.setValueAtTime(0, t + st); g.gain.linearRampToValueAtTime(0.045, t + st + 0.02); g.gain.setValueAtTime(0.045, t + st + d - 0.04); g.gain.linearRampToValueAtTime(0, t + st + d);
      o.connect(g); g.connect(this.sfx); o.start(t + st); lfo.start(t + st); o.stop(t + st + d + 0.02); lfo.stop(t + st + d + 0.02);
    }
  },
  swell(peak, secs) { // crowd reaction rises then settles back to the bed level
    const c = this.ctx; if (!c || !this.on || !this.crowdBase) return; const g = this.crowd.gain, t = c.currentTime;
    g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(peak, t + 0.25); g.linearRampToValueAtTime(peak * 0.8, t + secs * 0.5); g.linearRampToValueAtTime(this.crowdBase, t + secs);
  },
  play(n) {
    if (!this.ctx || !this.on) return;
    switch (n) {
      case 'snap': this.tone(180, 0.07, 'square', 0.05); this.noise(0.05, 0.08, 600); break;
      case 'throw': this.tone(500, 0.18, 'triangle', 0.06, 0, 1100); break;
      case 'catch': this.tone(880, 0.07, 'square', 0.04); this.tone(1320, 0.07, 'square', 0.03, 0.06); this.swell(0.09, 1.2); break;
      case 'tackle': this.noise(0.2, 0.22, 500); this.tone(90, 0.12, 'sine', 0.12, 0, 50); break;
      case 'bump': this.noise(0.08, 0.12, 900); break;
      case 'sack': this.noise(0.3, 0.28, 400); this.tone(120, 0.25, 'sawtooth', 0.05, 0, 60); this.swell(0.16, 2.2); break;
      case 'td': [523, 659, 784, 1046, 784, 1046].forEach((f, i) => this.tone(f, i > 3 ? 0.3 : 0.14, 'square', 0.05, i * 0.11)); this.swell(0.32, 4.5); break;
      case 'blitz': [880, 660, 440].forEach((f, i) => this.tone(f, 0.1, 'square', 0.05, i * 0.07)); this.swell(0.12, 1.5); break;
      case 'int': this.tone(330, 0.12, 'square', 0.05); this.tone(220, 0.2, 'square', 0.05, 0.1); this.swell(0.2, 2.5); break;
      case 'cheer': this.swell(0.2, 2.6); break;
      case 'whistle': this.whistle(0.05); break;
      case 'kick': this.tone(160, 0.14, 'sine', 0.2, 0, 50); this.noise(0.06, 0.18, 2500); this.swell(0.1, 1.6); break;
      case 'buzzer': this.tone(220, 0.9, 'sawtooth', 0.05); this.tone(233, 0.9, 'square', 0.035); break;
      case 'tick': this.tone(1200, 0.03, 'square', 0.02); break;
      case 'cut': this.noise(0.22, 0.1, 2600); [392, 523, 659].forEach((f, i) => this.tone(f, 0.09, 'square', 0.035, 0.05 + i * 0.06)); break;
    }
  },
};
Sound.load();

// ---------------- generic screen plumbing ----------------
function show(fn) { Sound.setMode('menu'); cur = fn; callEl.innerHTML = ''; callEl.hidden = true; screenEl.hidden = false; stageEl.classList.remove('live'); screenEl.innerHTML = fn(); screenEl.scrollTop = 0; afterRender(); }
function rerender() { if (cur) { const y = screenEl.scrollTop; screenEl.innerHTML = cur(); screenEl.scrollTop = y; afterRender(); } }
function afterRender() {
  for (const c of screenEl.querySelectorAll('canvas[data-play]')) drawPlayDiagram(c, PLAYS[+c.dataset.play], cur === pbScreen && ui.pbLeft);
  const ta = screenEl.querySelector('canvas.titleart'); if (ta) drawTitleArt(ta);
}
addEventListener('resize', () => { const ta = screenEl.querySelector('canvas.titleart'); if (ta) drawTitleArt(ta); });
document.addEventListener('click', e => {
  Sound.init();
  const b = e.target.closest('[data-act]'); if (!b || b.disabled) return;
  const f = ACT[b.dataset.act]; if (f) { e.preventDefault(); f(b.dataset.arg, b); }
});
const btn = (act, label, arg, cls, dis) => `<button class="btn ${cls || ''}" data-act="${act}"${arg !== undefined ? ` data-arg="${esc(arg)}"` : ''}${dis ? ' disabled' : ''}>${label}</button>`;
const teamChip = t => `<span class="chip" style="--c1:${t.c1};--c2:${t.c2}">${esc(t.ab)}</span>`;
const fullName = p => esc(p.first + ' ' + p.last);
const potGrade = p => p.pot >= 85 ? 'A' : p.pot >= 75 ? 'B' : p.pot >= 65 ? 'C' : 'D';

// ---------------- exhibition team pool ----------------
let EXH = null;
function exhTeams() {
  if (EXH) return EXH;
  const keep = rng, keepPid = PID; rng = RNG(7); PID = 500000;
  EXH = TEAM_DEFS.map((d, i) => makeTeam(d, i, 66 + (i % 3) * 2));
  rng = keep; PID = keepPid;
  try { const pb = JSON.parse(localStorage.getItem('hh_exh_pb') || '{}'); for (const t of EXH) if (pb[t.ab] && pb[t.ab].length === 8) t.pb = pb[t.ab]; } catch (e) {}
  return EXH;
}
function saveExhPB() { try { const o = {}; for (const t of EXH) o[t.ab] = t.pb; localStorage.setItem('hh_exh_pb', JSON.stringify(o)); } catch (e) {} }
const exh = { me: 0, opp: 1, diff: 'pro', qlen: 150, weather: 'clear', pens: 0 };
try { Object.assign(exh, JSON.parse(localStorage.getItem('hh_exh') || '{}')); } catch (e) {}
const saveExh = () => { try { localStorage.setItem('hh_exh', JSON.stringify(exh)); } catch (e) {} };

// ---------------- title ----------------
function titleScreen() {
  const saved = peekSave(false), savedS = peekSave(true);
  return `<div class="title"><canvas class="titleart" aria-hidden="true"></canvas>
    <div class="logo"><span>HASHMARK</span><span>HEROES</span></div>
    <p class="tag">Football fun · call the play, read the blitz, run the franchise</p>
    <div class="menu">
      ${btn('exhSetup', 'Exhibition vs CPU', undefined, 'big')}
      ${saved ? btn('contFranchise', 'Continue franchise <small>' + esc(saved.ab) + ' · season ' + saved.season + ' of ' + MAX_SEASONS + '</small>', undefined, 'big') : ''}
      ${btn('newFranchise', saved ? 'New franchise' : 'Franchise mode', undefined, 'big' + (saved ? ' ghost' : ''))}
      ${savedS ? btn('contSeason', 'Continue season <small>' + esc(savedS.ab) + ' · ' + (savedS.phase === 'season' ? 'week ' + (savedS.week + 1) : savedS.phase === 'playoffs' ? 'playoffs' : 'season over') + '</small>', undefined, 'big') : ''}
      ${btn('newSeason', savedS ? 'New single season' : 'Single season', undefined, 'big' + (savedS ? ' ghost' : ''))}
      ${btn('wifi', 'Play a friend on Wi-Fi', undefined, 'big')}
      ${btn('howto', 'How to play', undefined, 'ghost')}
      ${btn('titleAudio', Sound.on && Sound.musicOn ? 'Sound and music: on' : 'Sound and music: off', undefined, 'ghost')}
    </div><p id="cloudNote" class="cloudnote ${Cloud.state}">${esc(Cloud.note())}</p></div>`;
}
ACT.home = () => { leaveNet(); show(titleScreen); };
ACT.howto = () => show(() => `<div class="page narrow"><h2>How to play</h2>
  <h3>Calling plays</h3>
  <p>Every team carries an 8-play playbook chosen from a library of 60. Before each snap the offense picks one of its 8 plays and the defense guesses which one is coming. <b>Guess right and your defense jumps it</b>: rushers ignore blocks, the defensive backs jump the routes, and the play almost always gets blown up.</p>
  <p>On defense you also call a coverage above the plays (or press M, N or B). <b>Man</b>: each defender sticks to a receiver, which takes away quick, short throws, but a fast receiver can get behind his man. <b>Zone</b>: defenders guard areas, three deep, which takes away the deep ball, but short passes underneath get open. <b>Blitz</b>: two linebackers rush the QB, so sacks come fast, but the running back and short routes are left open if the ball comes out quickly. Your call sticks until you change it. The computer mixes its calls by down, distance and score.</p>
  <h3>Offense</h3>
  <ul><li>After you call the play your team lines up. Nothing happens until you press <b>A</b> (Z or Space) to snap.</li>
  <li>Move: arrow keys / WASD, or the joystick (touch the left side of the screen and drag).</li>
  <li>Pass plays: your receivers show numbers 1–5 and the one you'll throw to has a <b>yellow ring</b>. Press <b>B</b> (X key) to move the ring to the next receiver, before or after the snap. Press <b>A</b> to throw to him. On a phone you can also tap a receiver directly.</li>
  <li>Run plays: the QB hands off by himself, then the runner is all yours. He only moves when you move him.</li>
  <li>Cross the line of scrimmage with the QB and he becomes a runner. While carrying the ball, mash <b>A</b> to break tackles.</li></ul>
  <h3>Defense</h3>
  <ul><li>You control the defender with the yellow marker. He plays on his own until you move him, then he's all yours. <b>B</b> switches to the defender nearest the ball. On your kickoffs and punts you take over a cover man as soon as the ball is in the air.</li>
  <li><b>A</b> dives. If you are locked up with a blocker, mash <b>A</b> to shed him.</li></ul>
  <h3>Franchise</h3>
  <p>Run a team for up to ${MAX_SEASONS} seasons: 32 teams, a 17-game schedule, an 8-team playoff, draft, free agency from a pool of 48, salary cap and a full depth chart. Every player in the league has stats tracked, so league leaders and awards cover everyone, not just your team.</p>
  <h3>Difficulty</h3>
  <p><b>Rookie</b>, <b>Pro</b> and <b>Legend</b> change how often the CPU guesses your play, its player ratings, how quickly and tightly its defenders cover, how hard it is to break tackles, and how smart its quarterback and runners are.</p>
  <h3>Single season</h3>
  <p>One season and the playoffs with the team of your choice, with no off-season. It saves separately from your franchise.</p>
  <h3>Contracts and the cap</h3>
  <p>In franchise mode every player is signed for 1 to 5 seasons at a fixed salary, and your payroll must stay under the <b>$${SALARY_CAP}M</b> cap. Each off-season, players whose deals run out ask for a new one on the <b>Re-sign</b> screen: pay his asking price for as many years as he'll accept (veterans take shorter deals), or let him go to free agency. Other teams re-sign most of their starters and bid on the best free agents. Draft picks get cheap rookie deals. Cutting a player frees his salary. You can't start a new season over the cap.</p>
  <h3>Trades</h3>
  <p>The <b>Trades</b> tab lets you swap players, and in franchise mode next draft's picks in rounds 1 to 3, with any team. Pick a team, tap + next to what you'd send and what you want, then <b>Propose trade</b>. They answer <b>Deal</b>, <b>Close</b> (add a little more) or <b>Not interested</b>. Teams want a bit more value back than they give: they value high ratings, youth and potential, fair contracts and early picks, and one star is worth more to them than a handful of backups. Both teams must stay under the cap and you can't go over ${ROSTER_MAX} players. Trading is open through week ${TRADE_DEADLINE} and again in the off-season after the draft. Computer teams don't trade with each other.</p>
  <h3>Awards and the Hall of Fame</h3>
  <p>When the season ends the league names its MVP, Offensive and Defensive Player of the Year, Offensive and Defensive Rookie of the Year and an All-Pro team, and each player's card lists his honors. In franchise mode, a player who retires after a great career (stats in your league, awards and titles) goes into the <b>Hall of Fame</b>, which has its own tab.</p>
  <h3>Injuries</h3>
  <p>Hard hits and sacks can hurt a player. A minor injury and he's helped to the sideline and sits out the rest of the game, sometimes a week or two more. A serious one (3 to 6 weeks) and he's helped off between two teammates; a season-ending one and he's carted off. His backup starts until he's healthy, and the roster shows an <b>INJ</b> tag with the weeks left. Simulated games have injuries too, and everyone heals over the off-season. Turn injuries off in the pause menu.</p>
  <h3>Saving</h3>
  <p>Your franchise and single season save after every game and every off-season step. When you play inside Claude while signed in, the save is kept in your Claude account, so you can pick it up in the Claude app, in a browser, or from an iPhone home-screen tile. Each person who opens the game gets their own private saves. A copy also stays on the device in case your account can't be reached.</p>
  <h3>Skipping games</h3>
  <p>In both modes, <b>Sim game</b> skips your next game. <b>Sim to this week</b> and <b>Sim to playoffs</b> skip several weeks at once, and <b>Sim rest of the playoffs</b> plays it out to a champion. Simulated games count for standings and stats.</p>
  <h3>Wi-Fi</h3>
  <p>Run <code>node server.js</code> on any computer on your Wi-Fi, open the address it prints on both phones, and pick Play a friend.</p>
  ${btn('home', 'Back')}</div>`);

// ---------------- exhibition ----------------
const DIFFS = [['rookie', 'Rookie'], ['pro', 'Pro'], ['legend', 'Legend']];
const QLENS = [[90, '1:30'], [150, '2:30'], [240, '4:00'], [300, '5:00'], [360, '6:00']];
const ONOFF = [[0, 'Off'], [1, 'On']];
const WEATHERS = [['clear', 'Clear'], ['rain', 'Rain'], ['snow', 'Snow'], ['random', 'Random']];
function teamPicker(act, sel, teams) { // tapping a team opens its card; "Pick this team" on the card selects it
  ui.pickTeams = teams;
  return `<div class="teams">${teams.map((t, i) => `<button class="team ${i === sel ? 'on' : ''}" style="--c1:${t.c1};--c2:${t.c2}" data-act="teamCard" data-arg="${act}|${i}"><img src="${helmetURL(t)}" alt=""><b>${esc(t.ab)}</b><span title="${esc(t.city + ' ' + t.name)}">${esc(t.name)}</span><i>${teamOvr(t)}</i></button>`).join('')}</div>`;
}
// ---------------- team and player cards ----------------
const modalEl = document.createElement('div'); modalEl.id = 'modal'; modalEl.hidden = true; document.body.appendChild(modalEl);
modalEl.addEventListener('click', e => { if (e.target === modalEl) closeModal(); });
function openModal(html) { modalEl.innerHTML = html; modalEl.hidden = false; modalEl.scrollTop = 0; }
function closeModal() { modalEl.hidden = true; modalEl.innerHTML = ''; }
ACT.closeModal = closeModal;
const attrCol = v => v >= 80 ? '#4cd964' : v >= 65 ? '#ffd23f' : '#ff7a5a';
function attrBars(p, long) {
  return posAttrs(p.pos).map(k => `<div class="ab${long ? ' long' : ''}"><span title="${ATTR_NAME[k][1]}">${ATTR_NAME[k][long ? 1 : 0]}</span><i><b style="width:${p[k]}%;background:${attrCol(p[k])}"></b></i><em>${p[k]}</em></div>`).join('');
}
const playerTile = p => `<div class="pc"><div class="pch"><span class="num">#${p.num}</span><b>${fullName(p)}</b><span class="pos">${p.pos}</span><span class="ovr">${ovr(p)}</span></div>${attrBars(p)}</div>`;
function teamCardHtml(t, pickAct, idx) {
  const Lu = lineup(t), top = a => a.filter(p => !p.temp).sort((x, y) => ovr(y) - ovr(x)).slice(0, 3), r = teamRatings(t);
  const off = top([...Lu.QB, ...Lu.RB, ...Lu.WR, ...Lu.TE, ...Lu.OL]), def = top([...Lu.DL, ...Lu.LB, ...Lu.CB, ...Lu.S]);
  const rt = [['Passing', r.pass], ['Running', r.run], ['Pass rush', r.rush], ['Coverage', r.cover], ['Run defense', r.runD], ['Kicking', r.k]];
  return `<div class="card"><div class="cardhead" style="--c1:${t.c1};--c2:${t.c2}"><img src="${helmetURL(t)}" alt=""><div><b>${esc(t.city + ' ' + t.name)}</b><span>Team overall</span></div><span class="tovr">${teamOvr(t)}</span></div>
  <div class="trat">${rt.map(([l, v]) => `<span>${l} <b>${Math.round(v)}</b></span>`).join('')}</div>
  <div class="cols2"><div><h4>Top offense</h4>${off.map(playerTile).join('')}</div><div><h4>Top defense</h4>${def.map(playerTile).join('')}</div></div>
  <div class="row">${pickAct ? btn('cardPick', 'Pick this team', pickAct + '|' + idx, 'go') : ''}${btn('closeModal', 'Close', undefined, 'ghost')}</div></div>`;
}
ACT.teamCard = a => { const [act, i] = a.split('|'); const t = (ui.pickTeams || exhTeams())[+i]; if (t) openModal(teamCardHtml(t, act, i)); };
ACT.cardPick = a => { const [act, i] = a.split('|'); closeModal(); if (ACT[act]) ACT[act](i); };
function cardPlayer(id) {
  if (!L) return null;
  for (const t of L.teams) { const p = pById(t, id); if (p) return [p, t]; }
  const O = L.offseason; if (O) for (const p of [...(O.draft || []), ...(O.fa || [])]) if (p.id === id) return [p, null];
  return null;
}
ACT.pCard = a => {
  const f = cardPlayer(+a); if (!f) return; const [p, t] = f, S = (L.phase === 'offseason' ? L.lastStats : L.stats) || {};
  const head = t ? `style="--c1:${t.c1};--c2:${t.c2}"` : 'style="--c1:#2a2f3d;--c2:#fff"';
  openModal(`<div class="card narrow"><div class="cardhead" ${head}>${t ? `<img src="${helmetURL(t)}" alt="">` : ''}<div><b>#${p.num || '–'} ${fullName(p)}</b><span>${p.pos} · ${p.age} years old · ${t ? esc(t.ab) : 'unsigned'} · $${p.sal}M a year, ${yrsText(p)} · potential ${potGrade(p)}</span></div><span class="tovr">${ovr(p)}</span></div>
  ${p.inj > 0 ? `<p class="warn small">Injured · ${injText(p.inj)}</p>` : ''}${honorsHtml(p)}<div class="abs">${attrBars(p, true)}</div>${statLine(p, S[p.id]) ? `<p class="muted small">This season: ${statLine(p, S[p.id])}</p>` : ''}
  <div class="row">${btn('closeModal', 'Close', undefined, 'ghost')}</div></div>`);
};
const yrsText = p => p.yrs > 0 ? p.yrs + (p.yrs === 1 ? ' yr' : ' yrs') : 'expiring';
const payCell = p => `$${p.sal}M · ${p.yrs > 0 ? p.yrs + 'y' : 'exp'}`;
function honorsHtml(p) {
  const A = p.aw || []; if (!A.length && !p.rings) return '';
  const g = {}; for (const a of A) (g[a.k] || (g[a.k] = [])).push(a.y);
  const parts = ['MVP', 'OPOY', 'DPOY', 'OROY', 'DROY', 'AP'].filter(k => g[k]).map(k => `${g[k].length > 1 ? g[k].length + '× ' : ''}${k === 'AP' ? 'All-Pro' : AWARD_NAMES[k]} (${g[k].join(', ')})`);
  if (p.rings) parts.push(p.rings + (p.rings > 1 ? ' championships' : ' championship'));
  return `<p class="honors small">🏆 ${parts.join(' · ')}</p>`;
}
const injTag = p => p.inj > 0 ? ` <span class="inj" title="Injured: ${injText(p.inj)}">INJ ${p.inj >= INJ_SEASON ? 'season' : p.inj + ' wk'}</span>` : '';
const nameBtn = p => `<button class="linkbtn" data-act="pCard" data-arg="${p.id}">${fullName(p)}</button>${injTag(p)}`;
function injuredHtml(t) {
  const hurt = t.players.filter(p => p.inj > 0).sort((a, b) => b.inj - a.inj);
  return hurt.length ? `<p class="small"><b>Injured:</b> ${hurt.map(p => `${p.pos} ${nameBtn(p).replace(injTag(p), '')} <span class="muted">(${injText(p.inj).replace('out ', '')})</span>`).join(', ')}. Backups start until they're healthy.</p>` : '';
}
function seg(act, opts, sel) { return `<div class="seg">${opts.map(([v, l]) => `<button class="${v == sel ? 'on' : ''}" data-act="${act}" data-arg="${v}">${l}</button>`).join('')}</div>`; }
ACT.exhSetup = () => show(() => {
  const T = exhTeams();
  return `<div class="page"><h2>Exhibition</h2>
  <h3>Your team</h3>${teamPicker('exhMe', exh.me, T)}
  <h3>Opponent</h3>${teamPicker('exhOpp', exh.opp, T)}
  <div class="opts"><div><h3>Difficulty</h3>${seg('exhDiff', DIFFS, exh.diff)}</div>
  <div><h3>Quarter length</h3>${seg('exhQ', QLENS, exh.qlen)}</div>
  <div><h3>Weather</h3>${seg('exhW', WEATHERS, exh.weather)}</div>
  <div><h3>Penalties</h3>${seg('exhPen', ONOFF, exh.pens ? 1 : 0)}</div></div>
  <p class="small muted">5:00 quarters add the two-minute warning and a hurry-up offense for the CPU. Penalties: false starts, offsides, holding and pass interference.</p>
  <div class="row">${btn('home', 'Back', undefined, 'ghost')}${btn('pbEdit', 'Edit ' + esc(T[exh.me].ab) + ' playbook', 'exh', 'ghost')}${btn('exhGo', 'Kick off', undefined, 'go')}</div></div>`;
});
ACT.exhMe = a => { exh.me = +a; if (exh.opp === exh.me) exh.opp = (exh.me + 1) % TEAM_DEFS.length; saveExh(); rerender(); };
ACT.exhOpp = a => { exh.opp = +a; if (exh.opp === exh.me) exh.me = (exh.opp + 1) % TEAM_DEFS.length; saveExh(); rerender(); };
ACT.exhDiff = a => { exh.diff = a; saveExh(); rerender(); };
ACT.exhQ = a => { exh.qlen = +a; saveExh(); rerender(); };
ACT.exhW = a => { exh.weather = a; saveExh(); rerender(); };
ACT.exhPen = a => { exh.pens = +a; saveExh(); rerender(); };
const rollWeather = w => w === 'random' ? (Math.random() < 0.6 ? 'clear' : Math.random() < 0.5 ? 'rain' : 'snow') : w;
ACT.exhGo = () => {
  const T = exhTeams();
  startMatch({ teams: [T[exh.me], T[exh.opp]], ctrl: ['human', 'cpu'], qlen: exh.qlen, diff: exh.diff, weather: rollWeather(exh.weather), penalties: !!exh.pens, injuries: !exh.injOff,
    onFinish: g => show(() => `<div class="page"><h2>Final</h2>${boxScoreHtml(g)}<div class="row">${btn('exhGo', 'Rematch', undefined, 'go')}${btn('exhSetup', 'Change teams', undefined, 'ghost')}${btn('home', 'Main menu', undefined, 'ghost')}</div></div>`) });
};

// ---------------- playbook editor ----------------
let pbCtx = null;
ACT.pbEdit = a => {
  if (a === 'exh') pbCtx = { team: exhTeams()[exh.me], back: ACT.exhSetup, save: saveExhPB };
  else pbCtx = { team: userTeam(L), back: () => { ui.hubTab = 'playbook'; showHub(); }, save: () => saveLeague(L) };
  ui.pbSlot = 0; show(pbScreen);
};
function playCard(id, extra, act, arg, on) {
  const p = PLAYS[id];
  return `<button class="play ${p.kind} ${on ? 'on' : ''}" data-act="${act}" data-arg="${arg}">${extra || ''}<canvas width="132" height="72" data-play="${id}"></canvas><b>${esc(p.name)}</b><span>${esc(p.form)} · ${p.kind}</span></button>`;
}
function pbScreen() {
  const t = pbCtx.team, inPb = new Set(t.pb);
  const lib = PLAYS.filter(p => ui.pbFilter === 'all' || p.kind === ui.pbFilter);
  return `<div class="page"><h2>${esc(t.city + ' ' + t.name)} playbook</h2>
  <p class="muted">Your 8 slots are what the defense guesses from. Pick a slot, then pick any of the 60 plays to put in it.</p>
  <div class="grid8">${t.pb.map((id, i) => playCard(id, `<em>${i + 1}</em>`, 'pbSlot', i, i === ui.pbSlot)).join('')}</div>
  <div class="row"><span class="muted small">Show plays driving:</span>${seg('pbDir', [['right', 'Right →'], ['left', '← Left']], ui.pbLeft ? 'left' : 'right')}</div>
  <div class="row between"><h3>Library: replacing slot ${ui.pbSlot + 1}</h3>${seg('pbFilter', [['all', 'All 60'], ['run', 'Runs'], ['pass', 'Passes']], ui.pbFilter)}</div>
  <div class="lib">${lib.map(p => playCard(p.id, inPb.has(p.id) ? '<em class="in">in book</em>' : '', 'pbPick', p.id)).join('')}</div>
  <div class="row sticky">${btn('pbBack', 'Done', undefined, 'go')}${btn('pbReset', 'Reset to default', undefined, 'ghost')}</div></div>`;
}
ACT.pbSlot = a => { ui.pbSlot = +a; rerender(); };
ACT.pbFilter = a => { ui.pbFilter = a; rerender(); };
ACT.pbDir = a => { ui.pbLeft = a === 'left'; rerender(); };
ACT.pbPick = a => {
  const t = pbCtx.team, id = +a, j = t.pb.indexOf(id);
  if (j >= 0) t.pb[j] = t.pb[ui.pbSlot]; // swap if already in the book
  t.pb[ui.pbSlot] = id; ui.pbSlot = (ui.pbSlot + 1) % 8; pbCtx.save(); rerender();
};
ACT.pbReset = () => { pbCtx.team.pb = defaultPlaybook(pbCtx.team.id); pbCtx.save(); rerender(); };
ACT.pbBack = () => pbCtx.back();

// ---------------- box score ----------------
function boxScoreHtml(g, noFinal) {
  const T = g.teams, find = id => { for (const t of T) { const p = t.players.find(x => x.id === +id); if (p) return p; } return null; };
  const rows = { pass: [], rush: [], rec: [], def: [] };
  for (const id in g.box) {
    const s = g.box[id], p = find(id); if (!p) continue; const ab = T[s.team].ab;
    if (s.pa) rows.pass.push([ab, p, `${s.pc || 0}/${s.pa}`, s.py || 0, s.ptd || 0, s.pint || 0]);
    if (s.ra) rows.rush.push([ab, p, s.ra, s.ry || 0, s.rtd || 0]);
    if (s.rec) rows.rec.push([ab, p, s.rec, s.rcy || 0, s.rctd || 0]);
    if (s.tk || s.sk || s.int) rows.def.push([ab, p, s.tk || 0, s.sk || 0, s.int || 0]);
  }
  const tbl = (title, head, r, sortI) => r.length ? `<h3>${title}</h3><div class="scroll"><table><thead><tr><th>Team</th><th class="l">Player</th>${head.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${r.sort((a, b) => b[sortI] - a[sortI]).map(x => `<tr><td>${esc(x[0])}</td><td class="l">${fullName(x[1])} <small>${x[1].pos}</small></td>${x.slice(2).map(v => `<td>${esc(v)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : '';
  return `${noFinal ? '' : `<div class="final">${T.map((t, i) => `<div style="--c1:${t.c1};--c2:${t.c2}"><b>${esc(t.ab)}</b><span>${g.score[i]}</span></div>`).join('')}</div>`}
  ${tbl('Passing', ['C/A', 'Yds', 'TD', 'INT'], rows.pass, 3)}${tbl('Rushing', ['Att', 'Yds', 'TD'], rows.rush, 3)}${tbl('Receiving', ['Rec', 'Yds', 'TD'], rows.rec, 3)}${tbl('Defense', ['Tkl', 'Sack', 'INT'], rows.def, 2)}`;
}

// ---------------- franchise ----------------
ACT.newFranchise = a => {
  const T = exhTeams(); const f = { team: 0, diff: 'pro', qlen: 150, pens: 0, single: a === 'single' };
  ui.nf = f;
  show(nfScreen);
};
ACT.newSeason = () => ACT.newFranchise('single');
function nfScreen() {
  const f = ui.nf, T = exhTeams();
  return `<div class="page"><h2>${f.single ? 'New single season' : 'New franchise'}</h2>
  <p class="muted">${f.single ? 'One 17-game season and the 8-team playoffs, then a champion is crowned. No off-season. It saves separately, so your franchise is safe.' : `You get ${MAX_SEASONS} seasons to build a dynasty.`} Rosters are freshly generated for your league.${peekSave(f.single) ? ` <b>Starting a new ${f.single ? 'season' : 'franchise'} replaces your saved one.</b>` : ''}</p>
  <h3>Pick your team</h3>${teamPicker('nfTeam', f.team, T)}
  <div class="opts"><div><h3>Difficulty</h3>${seg('nfDiff', DIFFS, f.diff)}</div><div><h3>Quarter length</h3>${seg('nfQ', QLENS, f.qlen)}</div><div><h3>Penalties</h3>${seg('nfPen', ONOFF, f.pens)}</div></div>
  <div class="row">${btn('home', 'Back', undefined, 'ghost')}${btn('nfGo', f.single ? 'Start season' : 'Start franchise', undefined, 'go')}</div></div>`;
}
ACT.nfTeam = a => { ui.nf.team = +a; rerender(); };
ACT.nfDiff = a => { ui.nf.diff = a; rerender(); };
ACT.nfQ = a => { ui.nf.qlen = +a; rerender(); };
ACT.nfPen = a => { ui.nf.pens = +a; rerender(); };
ACT.nfGo = () => { L = newLeague(ui.nf.team, { diff: ui.nf.diff, qlen: ui.nf.qlen }); L.pens = ui.nf.pens; if (ui.nf.single) L.single = true; rng = RNG(Date.now() & 0xffffffff); saveLeague(L); ui.hubTab = 'home'; showHub(); };
async function contSave(single) { // waits (up to 10 s) for the account check so a newer save from another device is used
  if (!(L && !!L.single === single) && !Cloud.synced && (Cloud.state === 'connecting')) { toast('Loading your save…'); await Cloud.ready(10000); }
  L = L && !!L.single === single ? L : loadLeague(single); if (!L) return show(titleScreen); ui.hubTab = 'home'; showHub();
}
ACT.contFranchise = () => contSave(false);
ACT.contSeason = () => contSave(true);
const contLeague = () => (L && L.single ? ACT.contSeason : ACT.contFranchise)();
function showHub() { show(hubScreen); }
ACT.tab = a => { ui.hubTab = a; rerender(); };
function hubScreen() {
  const t = userTeam(L), s = L.standings[t.id];
  const tabs = [['home', 'Home'], ['standings', 'Standings'], ['leaders', 'League leaders'], ['roster', 'Rosters'], ['trade', 'Trades'], ['playbook', 'Playbook'], ['history', 'History'], ...(L.single ? [] : [['hof', 'Hall of Fame']]), ['save', 'Save']];
  return `<div class="page wide"><div class="hubhead" style="--c1:${t.c1};--c2:${t.c2}">
    <div><b>${esc(t.city + ' ' + t.name)}</b><span>${L.year} · ${L.single ? 'Single season' : 'Season ' + L.season + ' of ' + MAX_SEASONS} · ${s.w}-${s.l}${s.t ? '-' + s.t : ''} · OVR ${teamOvr(t)}</span></div>
    ${btn('home', 'Menu', undefined, 'ghost small')}</div>
    <nav class="tabs">${tabs.map(([k, n]) => `<button class="${ui.hubTab === k ? 'on' : ''}" data-act="tab" data-arg="${k}">${n}</button>`).join('')}</nav>
    <div class="tabbody">${HUB[ui.hubTab]()}</div></div>`;
}
const HUB = {};
HUB.home = () => {
  if (L.phase === 'season') {
    const g = userGameThisWeek(L), H = teamById(L, g.h), A = teamById(L, g.a);
    const last = L.week > 0 ? L.schedule[L.week - 1] : null;
    return `<div class="next"><h3>Week ${L.week + 1} of ${L.schedule.length}</h3>
      <div class="matchup">${teamChip(A)} <span>${esc(A.city)} (${L.standings[A.id].w}-${L.standings[A.id].l})</span> <i>at</i> ${teamChip(H)} <span>${esc(H.city)} (${L.standings[H.id].w}-${L.standings[H.id].l})</span></div>
      <div class="row">${btn('playWeek', 'Play game', undefined, 'go')}${btn('simWeek', 'Sim game', undefined, 'ghost')}</div>
      ${injuredHtml(userTeam(L))}${simAheadHtml()}</div>
      ${last ? `<h3>Last week</h3>${scoresHtml(last)}` : ''}${miniStandings()}`;
  }
  if (L.phase === 'playoffs') {
    const games = currentPlayoffGames(L), mine = games.find(g => (g.h === L.user || g.a === L.user) && g.hs === null);
    const rname = roundName(games.length);
    return `<div class="next"><h3>Playoffs · ${rname}</h3>${bracketHtml()}${mine ? injuredHtml(userTeam(L)) : ''}
      <div class="row">${mine ? btn('playWeek', 'Play ' + rname.toLowerCase().replace(/s$/, '') + ' game', undefined, 'go') + btn('simWeek', 'Sim game', undefined, 'ghost') : btn('simRound', 'Sim ' + rname.toLowerCase(), undefined, 'go')}${btn('simPO', 'Sim rest of the playoffs', undefined, 'ghost')}</div></div>`;
  }
  if (L.phase === 'awards') {
    const h = L.history[L.history.length - 1];
    return `<div class="next"><h3>${L.year} season complete</h3>
      <div class="champ">Champions: <b>${esc(h.champName)}</b></div>${awardsHtml(h)}${bracketHtml()}
      <h3>Season leaders</h3><table><tbody>${LEADER_CATS.map(c => h.lead[c.k] ? `<tr><td class="l">${c.n}</td><td class="l">${esc(h.lead[c.k].name)} <small>${esc(h.lead[c.k].team)}</small></td><td>${h.lead[c.k].v}</td></tr>` : '').join('')}</tbody></table>
      <div class="row">${L.single ? btn('newSeason', 'Start a new season', undefined, 'go') + btn('home', 'Main menu', undefined, 'ghost') : L.season >= MAX_SEASONS ? btn('toDone', 'Finish career', undefined, 'go') : btn('startOff', 'Start the off-season', undefined, 'go')}</div></div>`;
  }
  if (L.phase === 'offseason') return offseasonHtml();
  if (L.phase === 'done') return doneHtml();
  return '';
};
function scoresHtml(wk) { return `<div class="scores">${wk.map(g => { const H = teamById(L, g.h), A = teamById(L, g.a); return `<div class="${g.h === L.user || g.a === L.user ? 'mine' : ''}">${teamChip(A)} ${g.as ?? '-'} <i>@</i> ${teamChip(H)} ${g.hs ?? '-'}</div>`; }).join('')}</div>`; }
function miniStandings() { return `<h3>Standings</h3>${standingsTable(true, 10)}`; }
function standingsTable(mini, limit) {
  let rows = sortedStandings(L).map((r, i) => ({ ...r, rank: i }));
  if (limit) { const me = rows.findIndex(r => r.t.id === L.user); rows = rows.filter((r, i) => i < limit || i === me); }
  return `<div class="scroll"><table><thead><tr><th>#</th><th class="l">Team</th><th>W</th><th>L</th><th>T</th>${mini ? '' : '<th>PF</th><th>PA</th><th>OVR</th>'}</tr></thead><tbody>${rows.map(r => `<tr class="${r.t.id === L.user ? 'me' : ''} ${r.rank === playoffSize(L) - 1 ? 'cut' : ''}"><td>${r.rank + 1}</td><td class="l">${teamChip(r.t)} ${esc(r.t.city)}</td><td>${r.s.w}</td><td>${r.s.l}</td><td>${r.s.t}</td>${mini ? '' : `<td>${r.s.pf}</td><td>${r.s.pa}</td><td>${teamOvr(r.t)}</td>`}</tr>`).join('')}</tbody></table></div><p class="muted small">Top ${playoffSize(L)} make the playoffs.</p>`;
}
function bracketHtml() {
  const P = L.playoffs; if (!P) return '';
  return `<div class="bracket">${P.rounds.map((r, i) => `<div><h4>${roundName(r.length)}</h4>${r.map(g => { const H = teamById(L, g.h), A = teamById(L, g.a); return `<div class="bg">${teamChip(H)} ${g.hs ?? ''}<br>${teamChip(A)} ${g.as ?? ''}</div>`; }).join('')}</div>`).join('')}</div>`;
}
HUB.standings = () => standingsTable(false);
HUB.leaders = () => {
  const career = ui.leadCareer;
  let statsObj = L.stats;
  if (career) { statsObj = {}; for (const t of L.teams) for (const p of t.players) { const c = { ...p.car }; const s = L.stats[p.id] || {}; if (L.phase === 'season' || L.phase === 'playoffs') for (const k of STAT_KEYS) if (s[k]) c[k] = (c[k] || 0) + s[k]; statsObj[p.id] = c; } }
  else if (L.phase === 'offseason' && L.lastStats) statsObj = L.lastStats;
  const cat = LEADER_CATS.find(c => c.k === ui.leadCat), rows = leaders(L, ui.leadCat, 15, statsObj);
  return `<div class="row between">${seg('leadMode', [['season', 'This season'], ['career', 'Career (active players)']], career ? 'career' : 'season')}</div>
  <div class="chips">${LEADER_CATS.map(c => `<button class="${c.k === ui.leadCat ? 'on' : ''}" data-act="leadCat" data-arg="${c.k}">${c.n}</button>`).join('')}</div>
  <div class="scroll"><table><thead><tr><th>#</th><th class="l">Player</th><th>Pos</th><th class="l">Team</th><th>GP</th><th>${cat.n}</th></tr></thead><tbody>
  ${rows.length ? rows.map((r, i) => `<tr class="${r.t.id === L.user ? 'me' : ''}"><td>${i + 1}</td><td class="l">${fullName(r.p)}</td><td>${r.p.pos}</td><td class="l">${teamChip(r.t)}</td><td>${r.s.gp || '-'}</td><td><b>${r.v}</b></td></tr>`).join('') : '<tr><td colspan="6" class="l muted">No stats yet. Play or sim a game.</td></tr>'}
  </tbody></table></div>`;
};
ACT.leadCat = a => { ui.leadCat = a; rerender(); };
ACT.leadMode = a => { ui.leadCareer = a === 'career'; rerender(); };
function statLine(p, s) {
  s = s || {};
  if (p.pos === 'QB') return `${s.pc || 0}/${s.pa || 0}, ${s.py || 0} yds, ${s.ptd || 0} TD, ${s.pint || 0} INT`;
  if (p.pos === 'RB') return `${s.ra || 0} car, ${s.ry || 0} yds, ${s.rtd || 0} TD · ${s.rec || 0} rec`;
  if (p.pos === 'WR' || p.pos === 'TE') return `${s.rec || 0} rec, ${s.rcy || 0} yds, ${s.rctd || 0} TD`;
  if (p.pos === 'K') return `${s.fgm || 0}/${s.fga || 0} FG`;
  if (p.pos === 'OL') return '';
  return `${s.tk || 0} tkl, ${s.sk || 0} sk, ${s.int || 0} INT`;
}
HUB.roster = () => {
  const tid = ui.rosterTeam ?? L.user, t = teamById(L, tid), mine = tid === L.user;
  fixDepth(t);
  const S = L.phase === 'offseason' ? (L.lastStats || {}) : L.stats;
  return `<div class="row between"><div class="chips">${L.teams.map(x => `<button class="${x.id === tid ? 'on' : ''}" data-act="rosterTeam" data-arg="${x.id}">${esc(x.ab)}</button>`).join('')}</div>
  <span class="muted small">${t.players.length}/${ROSTER_MAX} players · payroll $${payroll(t)}M of $${SALARY_CAP}M cap${payroll(t) > SALARY_CAP ? ' <b class="warn">· over the cap</b>' : ''}</span></div>
  ${mine ? '<p class="muted small">Order inside each position is your depth chart. Starters are highlighted. Use ▲ to move a player up.</p>' : ''}
  <p class="muted small">Tap a name for the player card. Each position shows its own ratings.</p>
  ${POS_LIST.map(pos => `<h3>${pos}</h3><div class="scroll"><table class="roster"><thead><tr><th></th><th class="l">Name</th><th>Age</th><th>OVR</th>${posAttrs(pos).map(k => `<th title="${ATTR_NAME[k][1]}">${ATTR_NAME[k][0]}</th>`).join('')}<th>Pot</th><th>Pay</th><th class="l">Stats</th><th></th></tr></thead><tbody>${t.depth[pos].map((id, i) => { const p = pById(t, id); return `<tr class="${i < STARTERS[pos] ? 'starter' : ''}"><td>#${p.num}</td><td class="l">${nameBtn(p)}</td><td>${p.age}y</td><td><b>${ovr(p)}</b></td>${posAttrs(pos).map(k => `<td class="attr" style="color:${attrCol(p[k])}">${p[k]}</td>`).join('')}<td>${potGrade(p)}</td><td class="nowrap">${payCell(p)}</td><td class="l small">${statLine(p, S[p.id])}</td><td class="act">${mine ? (i > 0 ? btn('promote', '▲', id, 'small') : '') + btn('release', 'Cut', id, 'small ghost') : ''}</td></tr>`; }).join('')}</tbody></table></div>`).join('')}`;
};
ACT.rosterTeam = a => { ui.rosterTeam = +a; rerender(); };
// ---------------- trades ----------------
function trState() {
  const T = ui.tr || (ui.tr = { team: null, give: [], get: [], giveP: [], getP: [], pos: 'all', msg: '', ans: '' });
  if (T.team == null || T.team === L.user || !teamById(L, T.team)) T.team = L.teams.find(t => t.id !== L.user).id;
  return T;
}
const trClear = T => { T.give = []; T.get = []; T.giveP = []; T.getP = []; };
function tradeLog() {
  const tr = (L.trades || []).slice(-8).reverse();
  return tr.length ? `<h4>Your trades</h4><div class="scroll"><table><tbody>${tr.map(x => `<tr><td class="l nowrap">${x.year}${x.week ? ' wk ' + x.week : ' off-season'}</td><td>${esc(x.team)}</td><td class="l small">Sent ${esc(x.gave)}<br>Got ${esc(x.got)}</td></tr>`).join('')}</tbody></table></div>` : '';
}
HUB.trade = () => {
  const w = tradeWindow(L);
  if (!w) {
    const why = L.phase === 'season' ? `The trade deadline (week ${TRADE_DEADLINE}) has passed.` : L.phase === 'offseason' ? 'Trading opens once the draft is done.' : 'Trades are closed for the rest of the season.';
    return `<p>${why} ${L.single ? '' : 'You can trade again in the off-season, after the draft.'}</p>${tradeLog()}`;
  }
  const T = trState(), me = userTeam(L), them = teamById(L, T.team), offer = { team: T.team, give: T.give, get: T.get, giveP: T.giveP, getP: T.getP };
  const sides = tradeSides(L, offer), prob = tradeProblem(L, offer), any = T.give.length + T.get.length + T.giveP.length + T.getP.length;
  const pay = (t, out, inn) => payroll(t) - out.reduce((x, p) => x + p.sal, 0) + inn.reduce((x, p) => x + p.sal, 0);
  const posOrd = p => POS_LIST.indexOf(p.pos) * 1000 - ovr(p);
  const rows = (t, sel, side) => t.players.filter(tradable).filter(p => T.pos === 'all' || p.pos === T.pos).sort((a, b) => posOrd(a) - posOrd(b)).map(p => {
    const on = sel.includes(p.id), st = (t.depth[p.pos] || []).indexOf(p.id) < (STARTERS[p.pos] || 1);
    return `<tr class="${on ? 'me' : ''} ${st ? 'starter' : ''}"><td>${btn('trTog', on ? '✓' : '+', side + '|' + p.id, 'small' + (on ? '' : ' ghost'))}</td><td class="l">${nameBtn(p)}</td><td>${p.pos}</td><td>${p.age}</td><td><b>${ovr(p)}</b></td><td>${potGrade(p)}</td><td class="nowrap">${payCell(p)}</td></tr>`;
  }).join('');
  const picks = (tid, sel, side) => { const ps = teamPicks(L, tid); return ps.length ? `<div class="chips">${ps.map(pk => `<button class="${sel.includes(pk.key) ? 'on' : ''}" data-act="trTog" data-arg="${side}|${pk.key}">${esc(pickLabel(L, pk))} <small>· proj. #${pk.n}</small></button>`).join('')}</div>` : ''; };
  const list = (ps, pks) => ps.map(p => `${p.pos} ${fullName(p)} (${ovr(p)})`).concat(pks.map(pk => pickLabel(L, pk) + ' pick')).join(', ') || '—';
  const head = `<tr><th></th><th class="l">Player</th><th>Pos</th><th>Age</th><th>OVR</th><th>Pot</th><th>Pay</th></tr>`;
  return `<p class="muted small">Trade players${L.single ? '' : ` and ${L.year + (pickSeason(L) - L.season)} draft picks (rounds 1–3)`} with any team. Teams want a little more value back than they give, and they like young, highly rated players on fair contracts${L.single ? '' : ' and early picks'}. ${w === 'season' ? `Deadline: week ${TRADE_DEADLINE}.` : 'Off-season trading is open until the season starts.'}</p>
  <div class="chips">${L.teams.filter(t => t.id !== L.user).map(t => `<button class="${t.id === T.team ? 'on' : ''}" data-act="trTeam" data-arg="${t.id}">${esc(t.ab)}</button>`).join('')}</div>
  <div class="trbox"><div><b>You send:</b> ${list(sides.give, sides.giveP)}</div><div><b>You get:</b> ${list(sides.get, sides.getP)}</div>
    <div class="muted small">After the trade: your payroll $${pay(me, sides.give, sides.get)}M of $${SALARY_CAP}M · roster ${me.players.length - sides.give.length + sides.get.length}/${ROSTER_MAX} · ${esc(them.ab)} payroll $${pay(them, sides.get, sides.give)}M</div>
    ${any && prob ? `<p class="warn">${esc(prob)}</p>` : ''}${T.msg ? `<p class="trans ${T.ans}">${esc(T.msg)}</p>` : ''}
    <div class="row">${btn('trPropose', 'Propose trade', undefined, 'go', !!prob)}${any ? btn('trClear', 'Clear', undefined, 'ghost') : ''}</div></div>
  <div class="chips">${[['all', 'All']].concat(POS_LIST.map(x => [x, x])).map(([k, n]) => `<button class="${T.pos === k ? 'on' : ''}" data-act="trPos" data-arg="${k}">${n}</button>`).join('')}</div>
  <div class="cols2"><div><h4>${teamChip(me)} You send</h4>${picks(me.id, T.giveP, 'gp')}<div class="scroll"><table>${head}<tbody>${rows(me, T.give, 'g')}</tbody></table></div></div>
  <div><h4>${teamChip(them)} ${esc(them.city)} sends</h4>${picks(them.id, T.getP, 'rp')}<div class="scroll"><table>${head}<tbody>${rows(them, T.get, 'r')}</tbody></table></div></div></div>
  <p class="muted small">If a trade leaves you without a starter at a position, a minimum-salary backup is signed to fill it.</p>${tradeLog()}`;
};
ACT.trTeam = a => { const T = trState(); T.team = +a; trClear(T); T.msg = ''; rerender(); };
ACT.trPos = a => { trState().pos = a; rerender(); };
ACT.trClear = () => { const T = trState(); trClear(T); T.msg = ''; rerender(); };
ACT.trTog = a => {
  const T = trState(), i = a.indexOf('|'), side = a.slice(0, i), v = a.slice(i + 1), key = { g: 'give', r: 'get', gp: 'giveP', rp: 'getP' }[side], val = side.length === 1 ? +v : v;
  const arr = T[key], j = arr.indexOf(val); if (j >= 0) arr.splice(j, 1); else arr.push(val);
  T.msg = ''; rerender();
};
ACT.trPropose = () => {
  const T = trState(), offer = { team: T.team, give: T.give, get: T.get, giveP: T.giveP, getP: T.getP }, prob = tradeProblem(L, offer);
  if (prob) { toast(prob); return; }
  const them = teamById(L, T.team), r = evaluateTrade(L, offer);
  if (r.answer === 'deal') { executeTrade(L, offer); trClear(T); saveLeague(L); T.ans = 'deal'; T.msg = 'Deal! ' + them.city + ' accepted. The players have joined their new teams.'; toast('Trade done with ' + them.city); }
  else if (r.answer === 'close') { T.ans = 'close'; T.msg = 'Close. ' + them.city + ' wants a little more before they say yes.'; }
  else { T.ans = 'no'; T.msg = 'Not interested. ' + them.city + ' thinks they would be giving up too much.'; }
  rerender();
};

ACT.promote = a => { const t = userTeam(L), id = +a, p = pById(t, id), d = t.depth[p.pos], i = d.indexOf(id); if (i > 0) { d[i] = d[i - 1]; d[i - 1] = id; } saveLeague(L); rerender(); };
ACT.release = a => { const t = userTeam(L), id = +a, p = pById(t, id); if (!p) return; if (ui.confirmCut !== id) { ui.confirmCut = id; toast('Tap Cut again to release ' + p.first + ' ' + p.last); return; } ui.confirmCut = null; t.players = t.players.filter(x => x.id !== id); fixDepth(t); if (L.offseason) L.offseason.fa.push(p); saveLeague(L); rerender(); };
HUB.playbook = () => { const t = userTeam(L); return `<p class="muted">The defense guesses from these 8 plays. Swap in any of the 60 plays in the library.</p><div class="grid8">${t.pb.map((id, i) => playCard(id, `<em>${i + 1}</em>`, 'pbEdit', 'fr')).join('')}</div><div class="row">${btn('pbEdit', 'Edit playbook', 'fr', 'go')}</div>`; };
function awardsHtml(h) {
  const A = h.awards; if (!A) return `<p>MVP: <b>${esc(h.mvp)}</b></p>`;
  const who = x => `${x.pid != null ? `<button class="linkbtn" data-act="pCard" data-arg="${x.pid}">${esc(x.name)}</button>` : esc(x.name)} <small>${esc(x.team)} ${x.pos}</small>`;
  const rows = ['MVP', 'OPOY', 'DPOY', 'OROY', 'DROY'].filter(k => A[k]).map(k => `<tr${A[k].team === userTeam(L).ab ? ' class="me"' : ''}><td class="l">${AWARD_NAMES[k]}</td><td class="l">${who(A[k])}</td></tr>`).join('');
  const ap = (A.AP || []).map(x => `<span class="apc${x.team === userTeam(L).ab ? ' me' : ''}"><b>${x.pos}</b> ${who(x)}</span>`).join('');
  return `<h3>Awards</h3><div class="scroll"><table><tbody>${rows}</tbody></table></div>${ap ? `<h3>All-Pro team</h3><div class="aplist">${ap}</div>` : ''}`;
}
HUB.hof = () => {
  const H = (L.hof || []).slice().reverse();
  const line = h => { const c = h.car || {}, bits = [];
    if (c.py) bits.push(c.py.toLocaleString() + ' pass yds, ' + (c.ptd || 0) + ' TD'); if (c.ry) bits.push(c.ry.toLocaleString() + ' rush yds'); if (c.rcy) bits.push(c.rcy.toLocaleString() + ' rec yds');
    if ((c.rtd || 0) + (c.rctd || 0) && !c.py) bits.push(((c.rtd || 0) + (c.rctd || 0)) + ' TD'); if (c.sk) bits.push(c.sk + ' sacks'); if (c.int) bits.push(c.int + ' INT'); if (c.tk && !c.sk && !c.int) bits.push(c.tk + ' tackles'); if (c.fgm) bits.push(c.fgm + ' FG');
    return bits.slice(0, 3).join(' · '); };
  const aw = h => { const n = {}; for (const a of h.aw || []) n[a.k] = (n[a.k] || 0) + 1; return ['MVP', 'OPOY', 'DPOY', 'OROY', 'DROY', 'AP'].filter(k => n[k]).map(k => (n[k] > 1 ? n[k] + '× ' : '') + (k === 'AP' ? 'All-Pro' : k)).concat(h.rings ? [h.rings + (h.rings > 1 ? ' titles' : ' title')] : []).join(', '); };
  return `<p class="muted">Great careers end up here. When a player retires, his stats in this league, his awards and his titles are weighed, and the best go in. Season awards: MVP, Offensive and Defensive Player of the Year, the two Rookie of the Year awards and the All-Pro team.</p>
  ${H.length ? `<div class="scroll"><table><thead><tr><th>Class</th><th class="l">Player</th><th>Pos</th><th>Seasons</th><th class="l">Career</th><th class="l">Honors</th></tr></thead><tbody>${H.map(h => `<tr${h.team === userTeam(L).ab ? ' class="me"' : ''}><td>${h.year}</td><td class="l"><b>${esc(h.name)}</b> <small>${esc(h.team)}</small></td><td>${h.pos}</td><td>${h.seasons}</td><td class="l small">${line(h)}</td><td class="l small">${aw(h)}</td></tr>`).join('')}</tbody></table></div>` : '<p>Nobody yet. The first players to retire after strong careers in your league will be the first class.</p>'}`;
};
HUB.history = () => {
  const c = L.career;
  return `<p>Career: <b>${c.w}-${c.l}${c.t ? '-' + c.t : ''}</b> · ${c.titles} championship${c.titles === 1 ? '' : 's'} · ${c.playoffs} playoff trip${c.playoffs === 1 ? '' : 's'}</p>
  ${L.history.length ? `<div class="scroll"><table><thead><tr><th>Year</th><th class="l">Champion</th><th class="l">MVP</th><th>Your record</th></tr></thead><tbody>${L.history.slice().reverse().map(h => `<tr><td>${h.year}</td><td class="l">${esc(h.champName)}</td><td class="l">${esc(h.mvp)}</td><td>${esc(h.rec)}${h.madePlayoffs ? ' ★' : ''}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">No finished seasons yet.</p>'}`;
};
HUB.save = () => `<p class="muted">The ${L.single ? 'season' : 'franchise'} saves itself on this device after every game. To move it to another device, copy the save code and paste it there.</p>
  <div class="row">${btn('exportSave', 'Copy save code', undefined, 'ghost')}${btn('importShow', 'Paste a save code', undefined, 'ghost')}${btn('abandon', L.single ? 'Delete this season' : 'Delete this franchise', undefined, 'danger')}</div>
  <textarea id="saveBox" class="savebox" ${ui.importing ? '' : 'hidden'} placeholder="Paste a save code here"></textarea>${ui.importing ? btn('importGo', 'Load save code', undefined, 'go') : ''}`;
ACT.exportSave = async () => { const s = JSON.stringify(L); try { await navigator.clipboard.writeText(s); toast('Save code copied'); } catch (e) { ui.importing = true; rerender(); const b = $('#saveBox'); b.value = s; b.select(); toast('Select all and copy the text below'); } };
ACT.importShow = () => { ui.importing = true; rerender(); };
ACT.importGo = () => { try { const x = JSON.parse($('#saveBox').value); if (!x.teams || !x.schedule) throw 0; const single = !!(L && L.single); L = x; if (single) L.single = true; else delete L.single; PID = L.nextPid || 99999; migrateLeague(L); saveLeague(L); ui.importing = false; toast('Franchise loaded'); ui.hubTab = 'home'; rerender(); } catch (e) { toast('That save code did not load'); } };
ACT.abandon = () => { if (!ui.confirmAbandon) { ui.confirmAbandon = true; toast('Tap Delete again to erase this ' + (L.single ? 'season' : 'franchise')); return; } ui.confirmAbandon = false; clearSave(L.single); L = null; show(titleScreen); };

// --- weekly games ---
function franchiseWeather() { const w = L.week; const r = Math.random(); return w >= 11 && r < 0.25 ? 'snow' : r < 0.15 ? 'rain' : 'clear'; }
function userGameNow() { return L.phase === 'playoffs' ? currentPlayoffGames(L).find(g => (g.h === L.user || g.a === L.user) && g.hs === null) : userGameThisWeek(L); }
ACT.playWeek = () => {
  const g = userGameNow(); if (!g) return; const playoff = L.phase === 'playoffs';
  const H = teamById(L, g.h), A = teamById(L, g.a);
  startMatch({ teams: [H, A], ctrl: [g.h === L.user ? 'human' : 'cpu', g.a === L.user ? 'human' : 'cpu'], qlen: L.qlen, diff: L.diff, weather: franchiseWeather(), playoff, penalties: !!L.pens, injuries: !L.injOff, league: true,
    onFinish: G => finishUserGame(g, G.score[0], G.score[1], G.box, playoff, G) });
};
ACT.simWeek = () => { const g = userGameNow(); if (!g) return; const playoff = L.phase === 'playoffs'; const r = simGame(L, teamById(L, g.h), teamById(L, g.a), playoff); finishUserGame(g, r.hs, r.as, r.box, playoff, null); };
function finishUserGame(g, hs, as, box, playoff, G) {
  recordGame(L, g, hs, as, box, playoff);
  const newInj = userTeam(L).players.filter(p => box[p.id] && box[p.id].inj > 0 && p.inj > 0);
  let wk;
  if (playoff) { wk = currentPlayoffGames(L); simOtherGames(L, wk, true); advancePlayoffs(L); }
  else { wk = L.schedule[L.week]; simOtherGames(L, wk, false); finishWeek(L); }
  saveLeague(L);
  const won = (g.h === L.user ? hs > as : as > hs);
  show(() => `<div class="page"><h2>${won ? 'Victory' : hs === as ? 'Tie game' : 'Defeat'}</h2>
    ${G ? boxScoreHtml(G) : `<div class="final">${[teamById(L, g.h), teamById(L, g.a)].map((t, i) => `<div style="--c1:${t.c1};--c2:${t.c2}"><b>${esc(t.ab)}</b><span>${i ? as : hs}</span></div>`).join('')}</div><p class="muted">Simulated. Box score is in League leaders and Rosters.</p>`}
    ${newInj.length ? `<p class="warn small">Injured in this game: ${newInj.map(p => `${p.pos} ${esc(fullName(p))} (${injText(p.inj)})`).join(', ')}</p>` : ''}
    <h3>Around the league</h3>${scoresHtml(wk)}
    <div class="row">${btn('contLeague', 'Continue', undefined, 'go')}</div></div>`);
}
ACT.contLeague = () => contLeague();
function simAheadHtml() { // skip ahead: every game is simulated, yours too
  const left = L.schedule.length - L.week; if (left < 2) return `<div class="row simahead">${btn('simPOs', 'Sim to playoffs', undefined, 'ghost small')}</div>`;
  const wk = Math.min(L.schedule.length, L.week + 5);
  const opts = []; for (let w = L.week + 2; w <= L.schedule.length; w++) opts.push(`<option value="${w}"${w === wk ? ' selected' : ''}>Week ${w}</option>`);
  return `<div class="row simahead"><span class="muted">Skip ahead:</span><select id="simTo">${opts.join('')}</select>${btn('simTo', 'Sim to this week', undefined, 'ghost small')}${btn('simPOs', 'Sim to playoffs', undefined, 'ghost small')}</div>`;
}
function simDone(what) { const s = L.standings[L.user]; saveLeague(L); toast(what + ' · you are ' + s.w + '-' + s.l + (s.t ? '-' + s.t : '')); rerender(); }
ACT.simTo = () => { const el = $('#simTo'), wk = el ? +el.value : L.week + 2; simToWeek(L, wk); simDone('Simulated to week ' + (L.phase === 'season' ? L.week + 1 : wk)); };
ACT.simPOs = () => { simToPlayoffs(L); simDone(L.playoffs.seeds.includes(L.user) ? 'Regular season done: you made the playoffs' : 'Regular season done: you missed the playoffs'); };
ACT.simPO = () => { simPlayoffs(L); saveLeague(L); toast('Champions: ' + teamById(L, L.playoffs.champ).city + ' ' + teamById(L, L.playoffs.champ).name); rerender(); };
ACT.simRound = () => { const wk = currentPlayoffGames(L); simOtherGames(L, wk, true); for (const g of wk) if (g.hs === null) { const r = simGame(L, teamById(L, g.h), teamById(L, g.a), true); recordGame(L, g, r.hs, r.as, r.box, true); } advancePlayoffs(L); saveLeague(L); rerender(); };

// --- offseason ---
ACT.startOff = () => { beginOffseason(L); saveLeague(L); rerender(); };
ACT.toDone = () => { L.phase = 'done'; saveLeague(L); rerender(); };
function offseasonHtml() {
  const O = L.offseason, t = userTeam(L);
  if (O.step === 'recap') {
    const mine = O.retired.filter(r => r.t === t.ab), others = O.retired.filter(r => r.t !== t.ab).sort((a, b) => ovr(b.p) - ovr(a.p)).slice(0, 8);
    return `<h3>Off-season · ${L.year + 1}</h3><p>Players got a year older. Young players developed and veterans slowed down.</p>
    ${O.retired.some(r => r.hof) ? `<h4>Hall of Fame class of ${L.year + 1}</h4><p>${O.retired.filter(r => r.hof).map(r => `<b>${fullName(r.p)}</b> (${esc(r.t)} ${r.p.pos})`).join(', ')}</p>` : ''}
    <h4>Retired from your team</h4><p>${mine.length ? mine.map(r => `${fullName(r.p)} (${r.p.pos}, ${r.p.age})${r.hof ? ' · Hall of Fame' : ''}`).join(', ') : 'Nobody.'}</p>
    <h4>Notable retirements</h4><p>${others.length ? others.map(r => `${fullName(r.p)} (${esc(r.t)} ${r.p.pos})${r.hof ? ' · Hall of Fame' : ''}`).join(', ') : 'None.'}</p>
    <p>Your team is now <b>${teamOvr(t)} OVR</b> with ${t.players.length} players.</p>
    <div class="row">${(O.expiring || []).length ? btn('toResign', 'Re-sign your players', undefined, 'go') : btn('toDraft', 'Go to the draft', undefined, 'go')}</div>`;
  }
  if (O.step === 'resign') {
    const exp = (O.expiring || []).map(id => pById(t, id)).filter(Boolean), room = SALARY_CAP - payroll(t);
    const starter = p => (t.depth[p.pos] || []).indexOf(p.id) < (STARTERS[p.pos] || 1);
    return `<h3>Re-sign your players</h3>
    <p>These contracts are up. Re-sign a player at his asking price for as many years as he'll accept, or let him go to free agency, where any team can sign him.</p>
    <p>Cap room <b>$${room}M</b> of $${SALARY_CAP}M (expiring deals aren't counted). Roster ${t.players.length}/${ROSTER_MAX}.</p>
    ${exp.length ? `<div class="scroll"><table><thead><tr><th class="l">Player</th><th>Pos</th><th>Age</th><th>OVR</th><th>Pot</th><th>Was</th><th>Asks</th><th>Years</th><th></th></tr></thead><tbody>${exp.map(p => `<tr><td class="l">${nameBtn(p)}${starter(p) ? ' <span class="muted small">starter</span>' : ''}</td><td>${p.pos}</td><td>${p.age}</td><td><b>${ovr(p)}</b></td><td>${potGrade(p)}</td><td>$${p.sal}M</td><td><b>$${p.ask}M</b></td><td><select id="yrs_${p.id}">${Array.from({ length: maxYrs(p) }, (_, i) => `<option${i + 1 === Math.min(3, maxYrs(p)) ? ' selected' : ''}>${i + 1}</option>`).join('')}</select></td><td class="act">${btn('resign', 'Re-sign', p.id, 'small', p.ask > room)}${btn('letGo', 'Let go', p.id, 'small ghost')}</td></tr>`).join('')}</tbody></table></div>` : '<p>All done.</p>'}
    <div class="row">${btn('toDraft', exp.length ? 'Let the rest go · go to the draft' : 'Go to the draft', undefined, 'go')}</div>`;
  }
  if (O.step === 'draft') {
    const onClock = draftOnTheClock(L);
    const mineNow = onClock && onClock.id === L.user;
    const round = Math.floor(O.pick / O.order.length) + 1;
    return `<h3>Draft · round ${Math.min(round, O.rounds)} of ${O.rounds}</h3>
    ${mineNow ? `<p><b>You are on the clock</b> (pick ${O.pick + 1}). Your roster: ${t.players.length}/${ROSTER_MAX}.</p>` : `<p>The draft is over.</p>`}
    <div class="row">${mineNow ? btn('autoDraft', 'Auto-draft my picks', undefined, 'ghost') : btn('toFA', 'Go to free agency', undefined, 'go')}</div>
    ${mineNow ? `<div class="scroll"><table><thead><tr><th class="l">Prospect</th><th>Pos</th><th>Age</th><th>OVR</th><th>Pot</th><th></th></tr></thead><tbody>${O.draft.slice(0, 24).map((p, i) => `<tr><td class="l">${nameBtn(p)}</td><td>${p.pos}</td><td>${p.age}</td><td><b>${ovr(p)}</b></td><td>${potGrade(p)}</td><td>${btn('draftPick', 'Draft', i, 'small')}</td></tr>`).join('')}</tbody></table></div>` : ''}
    <h4>Recent picks</h4><div class="scroll"><table><tbody>${O.picks.slice(-10).reverse().map(x => `<tr><td>${x.n}</td><td>${esc(x.team)}</td><td class="l">${esc(x.name)}</td><td>${x.pos}</td><td>${x.ovr}</td></tr>`).join('')}</tbody></table></div>`;
  }
  if (O.step === 'fa') {
    const room = SALARY_CAP - payroll(t);
    return `<h3>Free agency</h3><p>${O.fa.length} free agents available, including players other teams let go. Roster ${t.players.length}/${ROSTER_MAX} · cap room <b>$${room}M</b>. Cut players from the Rosters tab to free up a roster spot and his salary.</p>
    ${room < 0 ? `<p class="warn"><b>You're $${-room}M over the $${SALARY_CAP}M cap.</b> Cut players from the Rosters tab to get under it before the season starts.</p>` : ''}
    <div class="row">${btn('finishOff', 'Start season ' + (L.season + 1), undefined, 'go', room < 0)}</div>
    <div class="scroll"><table><thead><tr><th class="l">Player</th><th>Pos</th><th>Age</th><th>OVR</th><th>Pot</th><th>Contract</th><th></th></tr></thead><tbody>${O.fa.slice().sort((a, b) => ovr(b) - ovr(a)).map(p => `<tr><td class="l">${nameBtn(p)}</td><td>${p.pos}</td><td>${p.age}</td><td><b>${ovr(p)}</b></td><td>${potGrade(p)}</td><td class="nowrap">$${p.sal}M · ${yrsText(p)}</td><td>${btn('sign', 'Sign', p.id, 'small', t.players.length >= ROSTER_MAX || p.sal > room)}</td></tr>`).join('')}</tbody></table></div>`;
  }
  return '';
}
ACT.toResign = () => { L.offseason.step = 'resign'; saveLeague(L); rerender(); };
ACT.resign = a => { const O = L.offseason, t = userTeam(L), p = pById(t, +a); if (!p) return; const sel = $('#yrs_' + p.id), y = clamp(+(sel ? sel.value : 1) || 1, 1, maxYrs(p));
  if (p.ask > SALARY_CAP - payroll(t)) { toast('Not enough cap room'); return; }
  p.sal = p.ask; p.yrs = y; delete p.ask; O.expiring = O.expiring.filter(id => id !== p.id); saveLeague(L); toast(p.first + ' ' + p.last + ' re-signed: $' + p.sal + 'M for ' + yrsText(p)); rerender(); };
function letGoPlayer(t, p) { const O = L.offseason; t.players = t.players.filter(x => x.id !== p.id); fixDepth(t); faContract(p); O.fa.push(p); O.expiring = (O.expiring || []).filter(id => id !== p.id); }
ACT.letGo = a => { const t = userTeam(L), p = pById(t, +a); if (!p) return; letGoPlayer(t, p); saveLeague(L); rerender(); };
ACT.toDraft = () => { const O = L.offseason, t = userTeam(L), left = (O.expiring || []).map(id => pById(t, id)).filter(Boolean);
  if (O.step === 'resign' && left.length && !ui.confirmLetGo) { ui.confirmLetGo = true; toast('Tap again to let ' + left.length + ' unsigned player' + (left.length > 1 ? 's' : '') + ' go'); return; }
  ui.confirmLetGo = false; for (const p of left) letGoPlayer(t, p);
  L.offseason.step = 'draft'; runCpuDraftUntilUser(L); saveLeague(L); rerender(); };
ACT.draftPick = a => { const t = userTeam(L); draftPlayer(L, t, +a); runCpuDraftUntilUser(L); saveLeague(L); rerender(); };
ACT.autoDraft = () => { let t; while ((t = draftOnTheClock(L))) draftPlayer(L, t, cpuDraftPick(L, t)); saveLeague(L); rerender(); };
ACT.toFA = () => { L.offseason.step = 'fa'; saveLeague(L); rerender(); };
ACT.sign = a => { const O = L.offseason, t = userTeam(L), i = O.fa.findIndex(p => p.id === +a); if (i < 0) return; if (O.fa[i].sal > SALARY_CAP - payroll(t)) { toast('Not enough cap room'); return; } const p = O.fa.splice(i, 1)[0]; assignNumber(t, p); t.players.push(p); fixDepth(t); saveLeague(L); rerender(); };
ACT.finishOff = () => { if (payroll(userTeam(L)) > SALARY_CAP) { toast('Get under the cap first'); return; } finishOffseason(L); saveLeague(L); toast('Season ' + L.season + ' begins'); rerender(); };
function doneHtml() {
  const c = L.career, t = userTeam(L), pct = (c.w + c.l) ? Math.round(c.w / (c.w + c.l) * 1000) / 10 : 0;
  return `<h3>Career complete</h3><p>${MAX_SEASONS} seasons with the ${esc(t.city + ' ' + t.name)} are in the books.</p>
  <div class="final"><div style="--c1:${t.c1};--c2:${t.c2}"><b>Record</b><span>${c.w}-${c.l}</span></div><div style="--c1:#222;--c2:#ffe14d"><b>Titles</b><span>${c.titles}</span></div></div>
  <p>Win rate ${pct}% · ${c.playoffs} playoff trips.</p><div class="row">${btn('newFranchise', 'Start a new franchise', undefined, 'go')}</div>`;
}

// ---------------- Wi-Fi ----------------
let lan = null;
ACT.wifi = async () => {
  show(() => `<div class="page narrow"><h2>Play a friend on Wi-Fi</h2><p class="muted">Looking for the game server…</p></div>`);
  lan = await lanServerInfo();
  ui.wifiTeam = ui.wifiTeam ?? exh.me;
  show(wifiScreen);
};
function wifiScreen() {
  if (!lan) return `<div class="page narrow"><h2>Play a friend on Wi-Fi</h2>
    <p>Phones can't connect to each other directly from a web page, so one computer on your Wi-Fi acts as the stadium. It only takes a minute:</p>
    <ol><li>On a Mac or PC on the same Wi-Fi, install Node.js (nodejs.org).</li>
    <li>Download the <code>hashmark-heroes</code> folder and run <code>node server.js</code> inside it.</li>
    <li>It prints an address like <code>http://192.168.1.20:8080</code>. Open that on both phones.</li>
    <li>Come back to this screen: one of you hosts, the other joins with the 4-letter code.</li></ol>
    <p class="muted small">This copy of the game isn't running from that server, so Wi-Fi play is off here. Exhibition and franchise work fine.</p>${btn('home', 'Back')}</div>`;
  const T = exhTeams();
  return `<div class="page"><h2>Play a friend on Wi-Fi</h2><p class="muted">Server: ${esc((lan.urls || []).join('  ·  '))}</p>
    <h3>Your team</h3>${teamPicker('wifiTeam', ui.wifiTeam, T)}
    <div class="opts"><div><h3>Host a game</h3><p class="small muted">You pick the quarter length. Your friend joins with the code.</p>${seg('exhQ2', QLENS, exh.qlen)}<div class="row">${btn('host', 'Host', undefined, 'go')}</div></div>
    <div><h3>Join a game</h3><input id="code" class="code" maxlength="4" autocapitalize="characters" placeholder="CODE"><div class="row">${btn('join', 'Join', undefined, 'go')}</div></div></div>
    <div class="row">${btn('home', 'Back', undefined, 'ghost')}${btn('pbEditW', 'Edit ' + esc(T[ui.wifiTeam].ab) + ' playbook', undefined, 'ghost')}</div></div>`;
}
ACT.wifiTeam = a => { ui.wifiTeam = +a; exh.me = +a; saveExh(); rerender(); };
ACT.exhQ2 = a => { exh.qlen = +a; saveExh(); rerender(); };
ACT.pbEditW = () => { exh.me = ui.wifiTeam; pbCtx = { team: exhTeams()[exh.me], back: () => show(wifiScreen), save: saveExhPB }; ui.pbSlot = 0; show(pbScreen); };
function leaveNet() { if (net) { net.send({ t: 'bye' }); net.close(); net = null; } guestMode = false; }
ACT.host = () => {
  leaveNet();
  const code = Array.from({ length: 4 }, () => 'ABCDEFGHJKMNPQRSTUVWXYZ'[Math.floor(Math.random() * 23)]).join('');
  ui.lobby = { code, friend: null, friendTeam: null, pb: null };
  net = new Net(code, 'host', m => {
    if (m.t === 'hello') { ui.lobby.friend = true; ui.lobby.friendTeam = m.team; ui.lobby.pb = m.pb; if (cur === lobbyScreen) rerender(); }
    else if (m.t === 'peer' && !m.on) { ui.lobby.friend = false; if (game && !game.over) { toast('Your friend disconnected'); } if (cur === lobbyScreen) rerender(); }
    else if (game && m.t === 'in') { const I = game.inputs[1]; I.ax = m.ax; I.ay = m.ay; }
    else if (game && m.t === 'btn') { const I = game.inputs[1]; if (m.b === 'a') I.ap++; else I.bp++; }
    else if (game && m.t === 'tap') { game.inputs[1].tap = m.i; game.inputs[1].tapLob = m.lob !== false; }
    else if (game && m.t === 'ah') { game.inputs[1].a = !!m.v; }
    else if (game && m.t === 'pick') { game.submitPick(1, m.pick); }
    else if (game && m.t === 'to') { game.callTimeout(1); }
  });
  show(lobbyScreen);
};
function lobbyScreen() {
  const lb = ui.lobby, T = exhTeams();
  let ft = lb.friendTeam != null ? T[lb.friendTeam] : null;
  return `<div class="page narrow"><h2>Hosting</h2><p>Tell your friend this code:</p><div class="bigcode">${esc(lb.code)}</div>
    <p>${lb.friend ? `Friend connected${ft ? ' with ' + teamChip(ft) + ' ' + esc(ft.city + ' ' + ft.name) : ''}.` : 'Waiting for your friend to join…'}</p>
    <p class="muted small">You: ${teamChip(T[ui.wifiTeam])} · quarters ${QLENS.find(q => q[0] == exh.qlen)[1]}</p>
    <div class="row">${btn('wifi', 'Cancel', undefined, 'ghost')}${btn('hostStart', 'Kick off', undefined, 'go', !lb.friend)}</div></div>`;
}
ACT.hostStart = () => {
  const T = exhTeams(), lb = ui.lobby, me = T[ui.wifiTeam];
  let fi = lb.friendTeam ?? (ui.wifiTeam + 1) % TEAM_DEFS.length; if (fi === ui.wifiTeam) fi = (fi + 1) % TEAM_DEFS.length;
  const friend = JSON.parse(JSON.stringify(T[fi])); if (Array.isArray(lb.pb) && lb.pb.length === 8 && lb.pb.every(x => PLAYS[x])) friend.pb = lb.pb;
  net.send({ t: 'start' });
  startMatch({ teams: [me, friend], ctrl: ['human', 'remote'], qlen: exh.qlen, diff: 'pro', weather: 'clear', net: true, penalties: !!exh.pens, injuries: !exh.injOff,
    onFinish: g => { const html = boxScoreHtml(g); net && net.send({ t: 'end', html }); show(() => `<div class="page"><h2>Final</h2>${html}<div class="row">${btn('host', 'Host again', undefined, 'go')}${btn('home', 'Main menu', undefined, 'ghost')}</div></div>`); } });
};
ACT.join = () => {
  const code = ($('#code').value || '').trim().toUpperCase(); if (code.length !== 4) return toast('Enter the 4-letter code');
  leaveNet(); guestMode = true;
  const T = exhTeams();
  net = new Net(code, 'guest', m => {
    if (m.t === 'peer' && m.on) net.send({ t: 'hello', team: ui.wifiTeam, pb: T[ui.wifiTeam].pb });
    else if (m.t === 'peer' && !m.on && guestMode && game === null && cur !== guestWait) { toast('Host left the game'); }
    else if (m.t === 'start') startGuest();
    else if (m.t === 's') { guest.prev = guest.cur; guest.cur = m.s; guest.at = performance.now(); }
    else if (m.t === 'end') { guest.live = false; stopLoop(); show(() => `<div class="page"><h2>Final</h2>${m.html}<div class="row">${btn('wifi', 'Play again', undefined, 'go')}${btn('home', 'Main menu', undefined, 'ghost')}</div></div>`); }
  });
  show(guestWait);
};
function guestWait() { return `<div class="page narrow"><h2>Joined</h2><p>Waiting for the host to kick off…</p>${btn('wifi', 'Leave', undefined, 'ghost')}</div>`; }
const guest = { prev: null, cur: null, at: 0, live: false, lastIn: '', lastSend: 0 };
function startGuest() {
  game = null; myIdx = 1; guest.live = true; guest.prev = guest.cur = null; guest.fxSeen = null; R.weather = 'clear';
  enterStage(); startLoop();
}

// ---------------- match runner ----------------
let matchOpts = null, loopOn = false, lastT = 0, acc = 0, lastNetSend = 0, endTimer = 0;
const local = { ax: 0, ay: 0, ap: 0, bp: 0, tap: -1, tapLob: true, a: false, keys: {} };
function enterStage() {
  Sound.setMode('game');
  screenEl.hidden = true; stageEl.classList.add('live'); callEl.hidden = true; callEl.dataset.key = ''; paused = false; $('#pause').hidden = true;
  fitStage();
}
function startMatch(o) {
  matchOpts = o; endHandled = false; endTimer = 0;
  game = new Game({ teams: o.teams, ctrl: o.ctrl, qlen: o.qlen, diff: o.diff, playoff: o.playoff, sfx: n => Sound.play(n), weather: o.weather, penalties: o.penalties, injuries: o.injuries, league: o.league });
  myIdx = o.ctrl.indexOf('human'); R.weather = o.weather || 'clear'; R.fieldKey = null;
  enterStage(); startLoop();
}
function startLoop() { if (loopOn) return; loopOn = true; lastT = performance.now(); acc = 0; requestAnimationFrame(frame); }
function stopLoop() { loopOn = false; }
function frame(now) {
  if (!loopOn) return;
  const dt = Math.min(0.05, (now - lastT) / 1000); lastT = now;
  if (game && !guestMode) {
    if (!paused) {
      acc += dt;
      while (acc >= 1 / 60) {
        const I = game.inputs[myIdx]; I.ax = local.ax; I.ay = local.ay; I.a = local.a; I.ap += local.ap; I.bp += local.bp; if (local.tap >= 0) { I.tap = local.tap; I.tapLob = local.tapLob; }
        local.ap = 0; local.bp = 0; local.tap = -1;
        game.update(1 / 60); acc -= 1 / 60;
      }
    }
    snap = game.snapshot();
    if (net && matchOpts && matchOpts.net && now - lastNetSend > 50) { net.send({ t: 's', s: snap }); lastNetSend = now; }
    if (game.phase === 'over' && !endHandled) { endTimer += dt; if (endTimer > 2.6) { endHandled = true; stopLoop(); const g = game; game = null; matchOpts.onFinish(g); return requestAnimationFrame(() => {}); } }
  } else if (guestMode) {
    snap = guestSnap(now);
    if (snap && snap.fx) { if (guest.fxSeen == null) guest.fxSeen = snap.fx.length ? snap.fx[snap.fx.length - 1][0] : 0; for (const [id, n] of snap.fx) if (id > guest.fxSeen) { guest.fxSeen = id; Sound.play(n); } }
    const st = Math.round(local.ax * 20) + ',' + Math.round(local.ay * 20);
    if (net && st !== guest.lastIn && now - guest.lastSend > 33) { net.send({ t: 'in', ax: local.ax, ay: local.ay }); guest.lastIn = st; guest.lastSend = now; }
    if (local.a !== guest.lastA) { guest.lastA = local.a; net && net.send({ t: 'ah', v: local.a }); }
    for (; local.ap > 0; local.ap--) net && net.send({ t: 'btn', b: 'a' });
    for (; local.bp > 0; local.bp--) net && net.send({ t: 'btn', b: 'b' });
    if (local.tap >= 0) { net && net.send({ t: 'tap', i: local.tap, lob: local.tapLob }); local.tap = -1; }
  }
  Sound.setLevel(snap && (snap.ph === 'live' || snap.ph === 'kick') ? 0.3 : 1);
  R.draw(snap, myIdx, dt);
  updateCallUI(snap); updateButtons(snap);
  requestAnimationFrame(frame);
}
function guestSnap(now) {
  const a = guest.prev, b = guest.cur; if (!b) return null; if (!a || a.a.length !== b.a.length) return b;
  const f = clamp((now - guest.at) / 50, 0, 1), out = { ...b };
  out.a = b.a.map((x, i) => { const y = a.a[i].slice(); y[0] = a.a[i][0] + (x[0] - a.a[i][0]) * f; y[1] = a.a[i][1] + (x[1] - a.a[i][1]) * f; y[4] = x[4]; y[6] = x[6]; y[7] = x[7]; return y; });
  out.b = b.b.slice(); out.b[0] = a.b[0] + (b.b[0] - a.b[0]) * f; out.b[1] = a.b[1] + (b.b[1] - a.b[1]) * f; out.b[2] = a.b[2] + (b.b[2] - a.b[2]) * f;
  return out;
}

// ---------------- play-calling overlay ----------------
// the defense's coverage call; it sticks from play to play until you change it
let defCov = 'zone';
const COV_INFO = [['man', 'Man', 'Stick to receivers · tough on short throws'], ['zone', 'Zone', 'Cover areas · stops the deep ball'], ['blitz', 'Blitz', 'Send two linebackers · fast sacks, open receivers']];
function updateCallUI(s) {
  if (!s || s.ph !== 'call' || !s.call) { if (!callEl.hidden) { callEl.hidden = true; callEl.dataset.key = ''; } return; }
  const offense = s.pos === myIdx, picked = s.call.picks[myIdx];
  const key = [s.sc, s.q, s.clk, s.dn, s.x, s.pos, s.conv, s.dir, picked ? 'p' : 'n', s.to && s.to[myIdx], s.toOK && s.toOK[myIdx]].join('|');
  if (callEl.dataset.key === key) return;
  callEl.dataset.key = key; callEl.hidden = false;
  if (picked) { callEl.innerHTML = `<div class="waiting">Waiting for ${guestMode || (matchOpts && matchOpts.net) ? 'your friend' : 'the other sideline'}…</div>`; return; }
  const ord = ['', '1st', '2nd', '3rd', '4th'][s.dn], yt = s.x === 50 ? '50' : s.x < 50 ? 'own ' + Math.round(s.x) : 'opp ' + Math.round(100 - s.x);
  const drive = `<i class="drive">${s.dir < 0 ? '← Driving left' : 'Driving right →'}</i>`;
  const head = s.call.conv ? (offense ? `<b>Extra point</b><span>Kick it for 1 point, or run any play from the 2 for 2 points</span>`
    : `<b>Stop the try</b><span>If ${esc(s.tm[s.pos].ab)} goes for 2, guess the play and pick a coverage.</span>`)
    : offense ? `<b>Call your play</b><span>${ord} & ${s.fdx >= 100 ? 'goal' : s.tg} on the ${yt}</span>`
    : `<b>Guess their play</b><span>Pick a coverage, then the play you think ${esc(s.tm[s.pos].ab)} is running.</span>`;
  const sp = offense && s.call.conv ? `<div class="row">${btn('callSp', 'Kick the extra point', 'pat', 'go')}<span class="muted small">or go for 2:</span></div>` : offense && s.call.fourth ? `<div class="row">${btn('callSp', 'Punt', 'punt', 'ghost')}${s.call.fgd <= 60 ? btn('callSp', 'Field goal · ' + s.call.fgd + ' yds', 'fg', 'ghost') : ''}<span class="muted small">or go for it:</span></div>` : '';
  const clk = [];
  if (s.toOK && s.toOK[myIdx]) clk.push(btn('callTO', 'Timeout (' + s.to[myIdx] + ' left)', '', 'ghost'));
  if (offense && !s.call.conv && s.dn < 4 && s.call.spike) clk.push(btn('callSp', 'Spike it', 'spike', 'ghost'));
  if (offense && !s.call.conv && s.dn < 4) clk.push(btn('callSp', 'Kneel', 'kneel', 'ghost'));
  const cm = clk.length ? `<span class="clk">${clk.join('')}</span>` : '';
  const cov = offense ? '' : `<div class="covrow">${COV_INFO.map(([k, n, d]) => `<button class="cov ${k === defCov ? 'on' : ''}" data-act="callCov" data-arg="${k}"><b>${n}</b><span>${d}</span></button>`).join('')}</div>`;
  callEl.innerHTML = `<div class="callbox ${offense ? 'off' : 'def'}"><div class="callhead">${head}${cm}${drive}</div>${sp}${cov}<div class="grid8">${s.call.pb.map((id, i) => playCard(id, `<em>${i + 1}</em>`, 'callPlay', i)).join('')}</div></div>`;
  for (const c of callEl.querySelectorAll('canvas[data-play]')) drawPlayDiagram(c, PLAYS[+c.dataset.play], s.dir < 0);
}
callEl.addEventListener('click', e => {
  const b = e.target.closest('[data-act]'); if (!b) return; e.stopPropagation(); Sound.init();
  if (b.dataset.act === 'callCov') { defCov = b.dataset.arg; Sound.play('tick'); for (const c of callEl.querySelectorAll('.cov')) c.classList.toggle('on', c.dataset.arg === defCov); return; }
  if (b.dataset.act === 'callPlay') submitCall(snap && snap.pos !== myIdx ? { slot: +b.dataset.arg, cov: defCov } : { slot: +b.dataset.arg });
  else if (b.dataset.act === 'callSp') submitCall({ sp: b.dataset.arg });
  else if (b.dataset.act === 'callTO') callTimeout();
});
function callTimeout() {
  if (!snap || !snap.toOK || !snap.toOK[myIdx]) return;
  Sound.play('tick'); callEl.dataset.key = '';
  if (guestMode) net && net.send({ t: 'to' }); else if (game) game.callTimeout(myIdx);
}
function submitCall(pick) {
  Sound.play('tick');
  if (guestMode) { net && net.send({ t: 'pick', pick }); callEl.innerHTML = '<div class="waiting">Waiting for your friend…</div>'; callEl.dataset.key = 'sent'; }
  else if (game) game.submitPick(myIdx, pick);
}

// ---------------- controls ----------------
const KEYMAP = { ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r', ArrowUp: 'u', KeyW: 'u', ArrowDown: 'd', KeyS: 'd' };
function keyAxes() { const k = local.keys; local.ax = (k.r ? 1 : 0) - (k.l ? 1 : 0); local.ay = (k.d ? 1 : 0) - (k.u ? 1 : 0); }
addEventListener('keydown', e => {
  Sound.init();
  if (!modalEl.hidden) { if (e.code === 'Escape') closeModal(); return; }
  if (!stageEl.classList.contains('live')) return;
  if (KEYMAP[e.code]) { local.keys[KEYMAP[e.code]] = true; keyAxes(); e.preventDefault(); return; }
  if (e.repeat) return;
  if (['KeyZ', 'Space', 'KeyJ', 'Enter'].includes(e.code)) { local.ap++; local.a = true; e.preventDefault(); }
  else if (['KeyX', 'KeyK', 'ShiftLeft'].includes(e.code)) { local.bp++; e.preventDefault(); }
  else if (/^Digit[1-8]$/.test(e.code) && !callEl.hidden && callEl.querySelector('.grid8')) submitCall(snap && snap.pos !== myIdx ? { slot: +e.code.slice(5) - 1, cov: defCov } : { slot: +e.code.slice(5) - 1 });
  else if (['KeyM', 'KeyN', 'KeyB'].includes(e.code) && !callEl.hidden && callEl.querySelector('.covrow')) { defCov = { KeyM: 'man', KeyN: 'zone', KeyB: 'blitz' }[e.code]; for (const c of callEl.querySelectorAll('.cov')) c.classList.toggle('on', c.dataset.arg === defCov); }
  else if (e.code === 'KeyT') callTimeout();
  else if (e.code === 'Escape' || e.code === 'KeyP') ACT.pause();
});
addEventListener('keyup', e => { if (KEYMAP[e.code]) { local.keys[KEYMAP[e.code]] = false; keyAxes(); } if (['KeyZ', 'Space', 'KeyJ', 'Enter'].includes(e.code)) local.a = false; });
// touch: floating joystick on the left, A/B on the right, tap a receiver to throw
const joy = $('#joy'), knob = $('#knob'); let joyId = null, joyO = null;
stageEl.addEventListener('pointerdown', e => {
  Sound.init();
  if (!stageEl.classList.contains('live') || e.target.closest('#callui,#pause,.pbtn,#pauseBtn,#toBtn')) return;
  if (snap && (snap.cut || snap.brk)) { local.ap++; e.preventDefault(); return; } // tap skips a cut scene or the quarter break
  const r = stageEl.getBoundingClientRect();
  if (e.clientX - r.left < r.width * 0.42 && joyId === null) {
    joyId = e.pointerId; joyO = [e.clientX, e.clientY]; joy.hidden = false;
    joy.style.left = (e.clientX - r.left) + 'px'; joy.style.top = (e.clientY - r.top) + 'px'; knob.style.transform = 'translate(-50%,-50%)';
    stageEl.setPointerCapture(e.pointerId); e.preventDefault(); return;
  }
  // tap a receiver
  if (!snap) return;
  const cr = cv.getBoundingClientRect(), px = (e.clientX - cr.left) / cr.width * VW, py = (e.clientY - cr.top) / cr.height * VH;
  const [wx, wy] = R.toWorld(px, py); let best = -1, bd = 2.3;
  if (snap.ph !== 'live') return;
  snap.a.forEach((a, i) => { if (a[4] & 64) { const d = Math.hypot(a[0] - wx, a[1] - 1.0 - wy); if (d < bd) { bd = d; best = i; } } });
  if (best >= 0) tapRec = { i: best, t: performance.now(), id: e.pointerId };
});
let tapRec = null;
const tapRelease = e => { if (!tapRec || e.pointerId !== tapRec.id) return; local.tap = tapRec.i; local.tapLob = performance.now() - tapRec.t < 180; tapRec = null; };
stageEl.addEventListener('pointerup', tapRelease); stageEl.addEventListener('pointercancel', tapRelease);
stageEl.addEventListener('pointermove', e => {
  if (e.pointerId !== joyId) return;
  const dx = e.clientX - joyO[0], dy = e.clientY - joyO[1], m = Math.hypot(dx, dy), R0 = 44, k = Math.min(1, m / R0);
  local.ax = m ? dx / m * k : 0; local.ay = m ? dy / m * k : 0;
  knob.style.transform = `translate(calc(-50% + ${local.ax * R0}px), calc(-50% + ${local.ay * R0}px))`;
});
const joyEnd = e => { if (e.pointerId !== joyId) return; joyId = null; joy.hidden = true; local.ax = 0; local.ay = 0; keyAxes(); };
stageEl.addEventListener('pointerup', joyEnd); stageEl.addEventListener('pointercancel', joyEnd);
for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) $('#btnA').addEventListener(ev, () => { local.a = false; });
for (const [id, k] of [['#btnA', 'ap'], ['#btnB', 'bp']]) $(id).addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); Sound.init(); local[k]++; if (k === 'ap') local.a = true; $(id).classList.add('hit'); setTimeout(() => $(id).classList.remove('hit'), 90); });
function updateButtons(s) {
  if (!s) return; const offense = s.pos === myIdx;
  const passing = s.a.some(a => a[4] & 64);
  const mineHasBall = s.a.some(a => (a[4] & 1) && a[2] === myIdx);
  const inAir = s.b[3] === 1 && !s.km, live = s.ph === 'live';
  let la = offense ? (s.ph === 'pre' || s.ph === 'call' ? 'SNAP' : passing ? 'THROW' : 'BREAK') : mineHasBall ? 'BREAK' : 'DIVE';
  let lb = offense ? (live && inAir ? 'JUMP' : live && mineHasBall && !passing ? 'DIVE' : 'NEXT') : mineHasBall && live ? 'DIVE' : 'SWITCH';
  if (s.ph === 'dead' || s.ph === 'over' || s.ph === 'break') { la = '–'; lb = '–'; } // between plays: nothing to press until the next call
  if (s.km) {
    const st = s.km.st, place = s.km.ty === 'fg' || s.km.ty === 'pat', setting = ['sweep', 'meter', 'aim'].includes(st), away = st === 'air' || st === 'loose';
    if (offense) { // kicking team: aim and kick; once it's away nothing until the catch (then DIVE / SWITCH to cover)
      la = setting ? (st === 'sweep' ? 'AIM' : 'KICK') : '–';
      lb = setting && s.km.ty === 'ko' ? 'ONSIDE' : away && !place ? 'SWITCH' : '–';
    } else { // receiving team
      la = (place || s.km.ty === 'punt') && !away ? 'BLOCK' : '–';
      lb = (s.km.ty === 'punt' || (s.km.ty === 'ko' && !s.km.ons)) && !s.km.fc && (s.km.ty === 'punt' || away) ? 'FAIR' : '–';
    }
  }
  if (s.kn && mineHasBall) lb = 'KNEEL';
  if (s.cut) la = 'SKIP';
  const showTO = s.ph === 'dead' && !!(s.toOK && s.toOK[myIdx]); if ($('#toBtn').hidden === showTO) $('#toBtn').hidden = !showTO;
  updateHint(s, offense, passing, mineHasBall);
  if ($('#btnA').dataset.l !== la) { $('#btnA').dataset.l = la; $('#btnA').querySelector('small').textContent = la; }
  if ($('#btnB').dataset.l !== lb) { $('#btnB').dataset.l = lb; $('#btnB').querySelector('small').textContent = lb; }
}
function updateHint(s, offense, passing, mineHasBall) {
  const touch = document.body.classList.contains('touch'), A = touch ? 'A' : 'Z', B = touch ? 'B' : 'X', stick = touch ? 'the stick' : 'the arrows';
  let h = '';
  const km = s.km;
  if (s.brk) h = '';
  else if (s.cut) h = `<b>${A}</b> or tap to skip the replay`;
  else if (km && offense && (km.st === 'air' || km.st === 'loose') && km.ty !== 'fg' && km.ty !== 'pat') h = `Steer your cover man with ${stick} · <b>${B}</b> switches to the man nearest the ball`;
  else if (km && offense) h = km.st === 'sweep' ? `<b>${A}</b> locks the direction · <b>${B}</b> onside kick` : km.st === 'meter' ? `<b>${A}</b> sets the power${km.ty === 'punt' ? ' · stay out of the red' : ''}` : km.st === 'aim' ? `<b>${A}</b> stops the needle · the green zone is straight through` : '';
  else if (km) h = km.ty === 'fg' || km.ty === 'pat' ? `Mash <b>${A}</b> to block the kick` : km.ty === 'punt' ? (km.fc ? 'Fair catch called' : km.st === 'air' || km.st === 'loose' ? `<b>${B}</b> calls a fair catch` : `Mash <b>${A}</b> to block · <b>${B}</b> fair catch`) : km.ons ? 'Onside kick! Get to the ball' : km.fc ? 'Fair catch called' : km.st === 'air' || km.st === 'loose' ? `Get under it with ${stick} · <b>${B}</b> fair catch · catch it deep to kneel or run it out` : 'Get ready to return the kick';
  else if (s.ph === 'pre' && offense) h = s.pk === 'pass' ? `<b>${B}</b> picks your receiver · <b>${A}</b> snaps the ball` : `<b>${A}</b> snaps the ball`;
  else if (s.ph === 'pre') h = `<b>${B}</b> switch defender · move him with ${stick} before the snap`;
  else if (s.ph === 'live' && offense && passing) h = `<b>${B}</b> next receiver · tap <b>${A}</b> to lob, hold <b>${A}</b> to fire a dart${touch ? ' · or touch a receiver' : ''}`;
  else if (s.ph === 'live' && mineHasBall && s.kn) h = `In the end zone: <b>${B}</b> takes a knee for a touchback · or run it out`;
  else if (s.ph === 'live' && mineHasBall) h = `Steer with ${stick} · mash <b>${A}</b> to break tackles · flick sideways to juke · <b>${B}</b> dives`;
  else if (s.ph === 'live' && offense && s.b[3] === 1 && !km) h = `<b>${B}</b> to jump for the ball · time it just before it arrives`;
  else if (s.ph === 'live' && !offense) h = `Move to take over your defender · <b>${B}</b> switch · <b>${A}</b> dive`;
  const el = $('#hintbar');
  const now = performance.now();
  if (el.dataset.h !== h) { el.dataset.h = h; el.dataset.t = now; if (h) el.innerHTML = h; el.hidden = !h; }
  // tips fade away quickly so they never cover the play; each new tip shows once
  const seen = updateHint.seen || (updateHint.seen = {}), dur = s.ph === 'live' ? 1400 : s.cut ? 1800 : 2600;
  const fade = !h || (s.msg && !s.cut && s.ph !== 'pre') || now - el.dataset.t > dur || (seen[h] > 3 && now - el.dataset.t > 700);
  if (fade && !el.classList.contains('fade')) { el.classList.add('fade'); if (h) seen[h] = (seen[h] || 0) + 1; }
  else if (!fade && el.classList.contains('fade')) el.classList.remove('fade');
}
ACT.pause = () => {
  if (!stageEl.classList.contains('live')) return;
  const mp = guestMode || (matchOpts && matchOpts.net);
  if (!mp) paused = true;
  const p = $('#pause'); p.hidden = false;
  p.innerHTML = `<div class="pausebox"><h2>${mp ? 'Menu' : 'Paused'}</h2>
    ${!mp ? btn('resume', 'Resume', undefined, 'go') : btn('resume', 'Back to the game', undefined, 'go')}
    ${game ? btn('pauseStats', 'Stats', 'game', 'ghost') : ''}
    ${btn('sound', 'Sound effects: ' + (Sound.on ? 'on' : 'off'), undefined, 'ghost')}
    ${btn('music', 'Music: ' + (Sound.musicOn ? 'on' : 'off'), undefined, 'ghost')}
    ${btn('openToggle', 'Open-receiver colors: ' + (R.showOpen === false ? 'off' : 'on'), undefined, 'ghost')}
    ${!mp && game ? btn('penToggle', 'Penalties: ' + (game.pens ? 'on' : 'off'), undefined, 'ghost') : ''}
    ${!mp && game ? btn('injToggle', 'Injuries: ' + (game.injOn ? 'on' : 'off'), undefined, 'ghost') : ''}
    ${btn('quitMatch', mp ? 'Leave game' : matchOpts && matchOpts.onFinish && L && game && game.teams.includes(userTeam(L)) ? 'Quit (game will not count)' : 'Quit to menu', undefined, 'danger')}</div>`;
};
$('#pauseBtn').addEventListener('click', e => { e.stopPropagation(); ACT.pause(); });
$('#toBtn').addEventListener('click', e => { e.stopPropagation(); callTimeout(); });
ACT.penToggle = () => { if (!game) return; game.pens = !game.pens; if (matchOpts && matchOpts.penalties !== undefined) matchOpts.penalties = game.pens; if (L && game.teams.includes(userTeam(L))) { L.pens = game.pens ? 1 : 0; saveLeague(L); } else { exh.pens = game.pens ? 1 : 0; saveExh(); } ACT.pause(); };
// stats from the pause menu: this game's line score, team totals and box score; in a league, your season so far
ACT.pauseStats = tab => {
  if (!game) return;
  const g = game, T = g.teams, inLeague = L && T.includes(userTeam(L)), qs = (g.qsc || []).map((sc, i, a) => i ? [sc[0] - a[i - 1][0], sc[1] - a[i - 1][1]] : sc.slice());
  const last = (g.qsc || []).length ? g.qsc[g.qsc.length - 1] : [0, 0];
  if (qs.length < g.quarter && g.phase !== 'over') qs.push([g.score[0] - last[0], g.score[1] - last[1]]);
  const tot = [0, 1].map(() => ({ py: 0, ry: 0, pc: 0, pa: 0, ra: 0, sk: 0, to: 0 }));
  for (const id in g.box) { const b = g.box[id], t = tot[b.team]; if (!t) continue; t.py += b.py || 0; t.ry += b.ry || 0; t.pc += b.pc || 0; t.pa += b.pa || 0; t.ra += b.ra || 0; t.sk += b.sk || 0; t.to += b.pint || 0; }
  const ql = q => q > 4 ? 'OT' : 'Q' + q;
  const line = `<div class="scroll"><table><thead><tr><th class="l">Team</th>${qs.map((x, i) => `<th>${ql(i + 1)}</th>`).join('')}<th>Total</th></tr></thead><tbody>${T.map((t, k) => `<tr><td class="l">${esc(t.ab)}</td>${qs.map(x => `<td>${x[k]}</td>`).join('')}<td><b>${g.score[k]}</b></td></tr>`).join('')}</tbody></table></div>`;
  const totals = `<h3>Team totals</h3><div class="scroll"><table><thead><tr><th class="l"></th>${T.map(t => `<th>${esc(t.ab)}</th>`).join('')}</tr></thead><tbody>
    ${[['Total yards', t => t.py + t.ry], ['Passing', t => `${t.py} (${t.pc}/${t.pa})`], ['Rushing', t => `${t.ry} (${t.ra} car)`], ['Sacks made', t => t.sk], ['Interceptions thrown', t => t.to]].map(([n, f]) => `<tr><td class="l">${n}</td>${tot.map(t => `<td>${f(t)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  let body;
  if (tab === 'season' && inLeague) {
    const t = userTeam(L), S = L.stats || {};
    const ps = t.players.filter(p => S[p.id] && (S[p.id].pa || S[p.id].ra || S[p.id].rec || S[p.id].tk || S[p.id].fga)).sort((a, b) => POS_LIST.indexOf(a.pos) - POS_LIST.indexOf(b.pos) || ovr(b) - ovr(a));
    body = `<p class="muted small">${esc(t.city)} through week ${L.phase === 'playoffs' ? L.schedule.length : L.week} (this game isn't counted until it ends).</p><div class="scroll"><table><thead><tr><th class="l">Player</th><th>Pos</th><th>GP</th><th class="l">Season</th></tr></thead><tbody>${ps.map(p => `<tr><td class="l">${esc(fullName(p))}${injTag(p)}</td><td>${p.pos}</td><td>${S[p.id].gp || 0}</td><td class="l">${statLine(p, S[p.id])}</td></tr>`).join('') || '<tr><td colspan="4">No stats yet.</td></tr>'}</tbody></table></div>`;
  } else body = line + totals + boxScoreHtml(g, true);
  const tabs = inLeague ? `<div class="chips">${[['game', 'This game'], ['season', 'Season']].map(([k, n]) => `<button class="${(tab || 'game') === k ? 'on' : ''}" data-act="pauseStats" data-arg="${k}">${n}</button>`).join('')}</div>` : '';
  const p = $('#pause'); p.hidden = false;
  p.innerHTML = `<div class="pausebox wide"><div class="row between"><h2>Stats</h2>${btn('pause', '← Back', undefined, 'ghost small')}</div>${tabs}${body}</div>`;
};
ACT.injToggle = () => { if (!game) return; game.injOn = !game.injOn; if (matchOpts) matchOpts.injuries = game.injOn; if (L && game.teams.includes(userTeam(L))) { L.injOff = game.injOn ? 0 : 1; saveLeague(L); } else { exh.injOff = game.injOn ? 0 : 1; saveExh(); } ACT.pause(); };
ACT.openToggle = () => { R.showOpen = R.showOpen === false; try { localStorage.setItem('hh_open', R.showOpen ? '1' : '0'); } catch (e) {} ACT.pause(); };
try { if (localStorage.getItem('hh_open') === '0') R.showOpen = false; } catch (e) {}
ACT.resume = () => { paused = false; $('#pause').hidden = true; };
ACT.sound = () => { Sound.on = !Sound.on; Sound.save(); Sound.setMode(Sound.want); ACT.pause(); };
ACT.music = () => { Sound.musicOn = !Sound.musicOn; Sound.save(); Sound.applyMusic(); ACT.pause(); };
ACT.titleAudio = () => { const both = Sound.on && Sound.musicOn; Sound.on = Sound.musicOn = !both; Sound.save(); Sound.init(); Sound.setMode('menu'); rerender(); };
ACT.quitMatch = () => { stopLoop(); game = null; paused = false; $('#pause').hidden = true; const wasFr = L && cur && (cur === hubScreen); leaveNet(); if (wasFr) showHub(); else show(titleScreen); };
function toast(t) { const el = $('#toast'); el.textContent = t; el.hidden = false; clearTimeout(toast.h); toast.h = setTimeout(() => el.hidden = true, 2600); }
function fitStage() {
  const W = innerWidth, H = innerHeight;
  VW = Math.round(clamp(VH * W / Math.max(1, H), VH * 1.4, VH * 2.3)); R.resize();
  const s = Math.min(W / VW, H / VH);
  cv.style.width = Math.floor(VW * s) + 'px'; cv.style.height = Math.floor(VH * s) + 'px';
  const hb = $('#hintbar'); if (hb) hb.style.top = Math.round((H + VH * s) / 2 - FOOT * s / 2) + 'px'; // the hint sits in the strip under the field
  document.body.classList.toggle('portrait', H > W);
}
addEventListener('resize', fitStage);
document.body.classList.toggle('touch', matchMedia('(pointer:coarse)').matches || 'ontouchstart' in window);
if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { R.fieldKey = null; });
fitStage();
show(titleScreen);
Cloud.init();
window.__hh = { get game() { return game; }, R, get league() { return L; }, get sound() { return Sound; }, ACT, Cloud, drawPup, figSprite, setPants: s => { PANT_STYLE = s; }, setBodies: on => { FIG_BODY_ON = on; }, setFigX: o => { FIGX = Object.assign({ build: false, shade: false, swag: false }, o); }, art: { figPal, figSideR, figFrontR, setBody: b => { FIG_BODY = FIG_BODIES[b] || FIG_BODIES[0]; } } }; // handy for testing in the console
