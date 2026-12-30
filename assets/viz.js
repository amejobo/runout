'use strict';
/* The visualizer. It reads the song's own file and works out, thirty times a second, how loud each part of the sound is, so it never needs a microphone.
   What's shown follows the clock, not the speakers, so it looks the same on every device. */
const VIZ = (() => {
  const N = 28, FPS = 30, FS = 22050, SIZE = 1024, LONGEST = 20 * 60000, KINDS = { bars: 'Bars', mirror: 'Mirror', curve: 'Curve' };
  const S = { on: false, kind: 'bars', ...local.get('viz', {}) }, kept = new Map(), v = new Float32Array(N); let busy = '', raf = 0, last = 0, stuck = '';
  // which steps of the spectrum each bar covers: even steps to the ear, from 45 to 10,000 Hz
  const EDGE = Array.from({ length: N + 1 }, (_, i) => 45 * (10000 / 45) ** (i / N) / (FS / SIZE)), hann = Float32Array.from({ length: SIZE }, (_, i) => .5 - .5 * Math.cos(2 * Math.PI * i / SIZE));
  const rev = new Uint16Array(SIZE), co = new Float32Array(SIZE / 2), si = new Float32Array(SIZE / 2), re = new Float32Array(SIZE), im = new Float32Array(SIZE);
  for (let i = 0, bits = Math.log2(SIZE); i < SIZE; i++) for (let b = 0; b < bits; b++) if (i >> b & 1) rev[i] |= 1 << bits - 1 - b;
  for (let i = 0; i < SIZE / 2; i++) { co[i] = Math.cos(2 * Math.PI * i / SIZE); si[i] = -Math.sin(2 * Math.PI * i / SIZE); }
  function frame(x, from, out, at) {
    for (let i = 0; i < SIZE; i++) { re[rev[i]] = (x[from + i] || 0) * hann[i]; im[i] = 0; }
    for (let h = 1; h < SIZE; h *= 2) for (let k = 0, st = SIZE / 2 / h; k < h; k++) { const c = co[k * st], s = si[k * st]; for (let i = k; i < SIZE; i += 2 * h) { const j = i + h, a = re[j] * c - im[j] * s, b = re[j] * s + im[j] * c; re[j] = re[i] - a; im[j] = im[i] - b; re[i] += a; im[i] += b; } }
    for (let b = 0; b < N; b++) { let p = 0; const lo = EDGE[b], hi = Math.max(EDGE[b + 1], lo + 1); for (let k = Math.floor(lo); k < hi; k++) p = Math.max(p, re[k] * re[k] + im[k] * im[k]); out[at + b] = Math.max(0, Math.min(255, (10 * Math.log10(p + 1e-9) + b * .75 + 22) * 4.2)); } // highs are always quieter, so they're lifted
  }
  const rest = () => new Promise(r => setTimeout(r));
  async function read(s) {
    if (busy || kept.has(s.key) || stuck === s.key) return; busy = s.key;
    try {
      if (s.dur > LONGEST) throw new Error('long');
      const get = async q => { const r = await fetch('/audio/' + s.id + q); if (!r.ok) throw new Error(r.status); return new OfflineAudioContext(1, 1, FS).decodeAudioData(await r.arrayBuffer()); };
      let b; try { b = await get(''); } catch (e) { if (!DESK) throw e; b = await get('?convert'); }
      const x = b.getChannelData(0), y = b.numberOfChannels > 1 ? b.getChannelData(1) : null, total = Math.ceil(b.duration * FPS), out = new Uint8Array(total * N), mono = new Float32Array(SIZE); kept.set(s.key, out); while (kept.size > 3) kept.delete(kept.keys().next().value);
      let i = Math.floor(nowPos() / 1000 * FPS), t = performance.now(); // from where the song is, then around to the start
      for (let n = 0; n < total; n++, i++) {
        const f = i % total, at = Math.round(f / FPS * FS) - SIZE / 2; for (let k = 0; k < SIZE; k++) { const a = x[at + k] || 0; mono[k] = y ? (a + (y[at + k] || 0)) / 2 : a; } frame(mono, 0, out, f * N);
        if (performance.now() - t > 7) { await rest(); t = performance.now(); if (cur()?.key !== s.key) { kept.delete(s.key); break; } }
      }
    } catch (e) { stuck = s.key; console.warn('visualizer', e.message); }
    busy = ''; const c = cur(); if (c && c.key !== s.key && seen().length) read(c);
  }
  const seen = () => [...document.querySelectorAll('canvas.vz')].filter(c => c.offsetWidth);
  function draw(now) {
    raf = 0; const L = seen(), s = cur(); if (!L.length || !s) { last = 0; return; }
    const D = kept.get(s.key), dt = Math.min(.1, last ? (now - last) / 1000 : .016), pos = nowPos() / 1000 * FPS, f = Math.floor(pos), k = pos - f; last = now; if (!D) read(s);
    let any = false; for (let b = 0; b < N; b++) { const a = D?.[f * N + b] || 0, z = D?.[(f + 1) * N + b] || 0, to = P.playing ? (a + (z - a) * k) / 255 : 0; v[b] = to > v[b] ? v[b] + (to - v[b]) * Math.min(1, dt * 28) : Math.max(to, v[b] - dt * 1.7); if (v[b] > .004) any = true; }
    for (const c of L) show(c); if (P.playing || any) raf = requestAnimationFrame(draw); else last = 0;
  }
  function show(c) {
    const r = Math.min(2, devicePixelRatio || 1), W = Math.round(c.offsetWidth * r), H = Math.round(c.offsetHeight * r); if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    const g = c.getContext('2d'); g.clearRect(0, 0, W, H); g.fillStyle = g.strokeStyle = getComputedStyle(c).color; g.lineCap = 'round'; g.lineJoin = 'round'; c.dataset.ring ? ring(g, W, H, r, +c.dataset.ring) : strip(g, W, H, r);
  }
  function strip(g, W, H, r) {
    const st = W / N, w = Math.max(2 * r, st * .56);
    if (S.kind === 'curve') { g.lineWidth = 2.5 * r; const y = b => H - 3 * r - v[b] * (H - 6 * r), xs = b => (b + .5) * st; g.beginPath(); g.moveTo(0, y(0)); for (let b = 0; b < N - 1; b++) g.quadraticCurveTo(xs(b), y(b), (xs(b) + xs(b + 1)) / 2, (y(b) + y(b + 1)) / 2); g.lineTo(W, y(N - 1)); g.stroke(); g.lineTo(W, H); g.lineTo(0, H); g.globalAlpha = .22; g.fill(); g.globalAlpha = 1; return; }
    g.lineWidth = w; g.beginPath(); for (let b = 0; b < N; b++) { const x = (b + .5) * st, h = v[b] * (H - w - 1); if (S.kind === 'mirror') { g.moveTo(x, H / 2 - h / 2); g.lineTo(x, H / 2 + h / 2 + .01); } else { g.moveTo(x, H - w / 2); g.lineTo(x, H - w / 2 - h - .01); } } g.stroke();
  }
  /** The same bars around what's playing, low sounds at the bottom and the two halves alike. */
  function ring(g, W, H, r, share) {
    const R = Math.min(W, H) * share, room = Math.min(W, H) / 2 - R - 4 * r, M = N * 2, at = i => { const b = i < N ? i : M - 1 - i, a = Math.PI / 2 + (i + .5) / M * 2 * Math.PI; return [v[b], Math.cos(a), Math.sin(a)]; }; g.translate(W / 2, H / 2);
    if (S.kind === 'curve') { const p = i => { const [h, c, s] = at((i + M) % M), q = R + h * room; return [c * q, s * q]; }; g.lineWidth = 3 * r; g.beginPath(); for (let i = 0; i <= M; i++) { const [x, y] = p(i), [u, w] = p(i + 1); i ? g.quadraticCurveTo(x, y, (x + u) / 2, (y + w) / 2) : g.moveTo((x + u) / 2, (y + w) / 2); } g.closePath(); g.stroke(); g.globalAlpha = .16; g.fill(); g.globalAlpha = 1; }
    else { g.lineWidth = Math.max(3 * r, R * 2 * Math.PI / M * .5); g.beginPath(); for (let i = 0; i < M; i++) { const [h, c, s] = at(i), a = S.kind === 'mirror' ? R - h * room * .35 : R, b = R + h * room + .01; g.moveTo(c * a, s * a); g.lineTo(c * b, s * b); } g.stroke(); }
    g.setTransform(1, 0, 0, 1, 0, 0);
  }
  const wake = () => { if (!raf && document.querySelector('canvas.vz')) raf = requestAnimationFrame(draw); if (!$('#viz').hidden) full(true); };
  const strips = () => S.on ? `<button class="vzb" data-act="viz-full" aria-label="Full screen visualizer"><canvas class="vz"></canvas></button>` : '';
  function set(o) { Object.assign(S, o); local.set('viz', S); shown = ''; playerChanged(true); if (route().go === 'lyrics') render(); wake(); }
  function open() {
    sheet(`<div class="hd"><div><h2>Visualizer</h2><p class="mute">Moves with the song. Runout reads the song itself, so it never uses your microphone.</p></div></div><div class="pills wrap">${[['off', 'Off'], ...Object.entries(KINDS)].map(([k, n]) => { const on = k === 'off' ? !S.on : S.on && S.kind === k; return `<button class="pill ${on ? 'on' : ''}" aria-pressed="${on}" data-act="viz-set" data-k="${k}">${n}</button>`; }).join('')}</div>${S.on ? '<div class="vzp"><canvas class="vz"></canvas></div>' : ''}<div class="two cb"><button class="btn main" data-act="viz-full">Full screen</button></div>`, 'viz'); wake();
  }
  // ---- filling the screen
  let sig = '';
  function full(again) {
    const s = cur(), e = $('#viz'); if (!s) return shut(); const k = [s.key, LOOK.now, LOOK.spin].join(); closeSheetIf(again); if (e.hidden) sig = ''; e.hidden = false;
    if (k !== sig) { sig = k; const c = coverOf(s), nm = s.al?.name || s.title, flat = !round(LOOK.now) && !['single', 'shellac', 'picdisc', 'bone', 'wire', 'ld', 'musicbox'].includes(LOOK.now); e.dataset.paint = c; e.dataset.name = nm; e.style.setProperty('--c', shade(paint(c, nm)[0])); e.innerHTML = `<div class="vzs ${flat ? 'flat' : ''}"><canvas class="vz" data-ring="${flat ? .345 : .315}"></canvas><div class="vza">${playingArt(s).replace('loading="lazy" ', '')}</div></div><div class="vzt"><h1 class="cut">${esc(ttl(s))}</h1><p class="cut">${esc(s.artist)}</p></div><button class="ib vzx" data-act="viz-shut" aria-label="Close">${ico('x')}</button>`; }
    e.querySelector('.spin')?.classList.toggle('still', !P.playing); if (!raf) raf = requestAnimationFrame(draw);
  }
  const closeSheetIf = again => { if (!again) closeSheet(); };
  function shut() { const e = $('#viz'); if (e.hidden) return false; e.hidden = true; e.innerHTML = ''; sig = ''; if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); return true; }
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && DESK) shut(); });
  let idle; document.addEventListener('pointermove', () => { const e = $('#viz'); if (e.hidden) return; e.classList.remove('idle'); clearTimeout(idle); idle = setTimeout(() => e.classList.add('idle'), 2500); });
  return { wake, strip: strips, open, shut, read, kept, get on() { return S.on; }, acts: { viz: open, 'viz-set': d => { set(d.k === 'off' ? { on: false } : { on: true, kind: d.k }); open(); }, 'viz-full': () => { if (!cur()) return toast('Play a song first'); full(); if (DESK && !document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {}); }, 'viz-shut': shut } };
})();
