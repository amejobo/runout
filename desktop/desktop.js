'use strict';
/* The computer's side of the Native object: playback through the browser, storage through crate.py. */
(() => {
  const post = (p, body = '') => fetch(p, { method: 'POST', headers: { 'X-Crate': '1' }, body }).then(r => r.json()).catch(() => false);
  const get = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  const set = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
  const chan = new BroadcastChannel('crate');
  const make = () => Object.assign(new Audio(), { preload: 'auto' });
  let A = make(), B = make(), armed = -1, want = false, counted = false, fails = 0, resumeAt = 0, sleepTimer = 0, sleepAt = 0, fade = 0, seam = true, even = false, blendAt = 0, blendLen = 0, blendTimer = 0, auto = false, long = 1e12, due = 0, easing = 0;
  let q = get('mac-q', []), { i = -1, pos = 0, repeat = 0 } = get('mac-pos', {}), vol = get('volume', 1);
  if (i >= q.length) i = q.length - 1;
  resumeAt = pos;
  const hard = new Set(); // songs this browser can't play as they are; asked for again as FLAC
  const url = n => '/audio/' + q[n].i + (hard.has(q[n].i) ? '?convert' : '');
  let loop = null, loopTimer = 0; // one part of a song, over and over: { i: its id, a, b }
  const looping = () => loop && q[i]?.i === loop.i;
  const after = () => looping() || repeat === 2 ? i : i + 1 < q.length ? i + 1 : repeat === 1 ? 0 : -1;
  const at = () => A.src ? (A.readyState ? A.currentTime * 1000 : resumeAt) : resumeAt;
  const state = () => ({ i, id: q[i]?.i || 0, playing: want, pos: at(), dur: A.src && isFinite(A.duration) ? A.duration * 1000 : 0, repeat, sleep: sleepAt });
  const gain = n => even ? Math.min(1, q[n]?.g ?? 1) : 1;
  let tone = { speed: 1, pitch: 0, link: false, eq: null }, up = 1, rising = 0; // speed 1, pitch 0 and no equalizer is how songs are, and nothing is done to them
  let cx = null, spot = null, ear = null; const knobs = new Map(); // once 3D sound is on, volume is turned there and not on the player
  const turn = (a, v) => { v *= up; const k = knobs.get(a); if (k) k.setTargetAtTime(v, cx.currentTime, .012); else a.volume = v; };
  const loud = () => { if (!blendAt) turn(A, vol * gain(i)); };
  // Crossfade: A becomes the song coming in; B is the one going out until the ramp ends.
  const blends = n => { const a = q[i], b = q[n]; return (fade > 0 || auto) && n >= 0 && n !== i && Math.max(a.d || 0, b.d || 0) <= long && !(seam && a.b && a.b === b.b && b.o === a.o + 1); };
  const planned = n => { const m = auto && q[i].m; return m && m.n === q[n].i ? m : null; };
  const speed = (a, r) => { a.preservesPitch = a.webkitPreservesPitch = !tone.link; a.defaultPlaybackRate = tone.speed; a.playbackRate = r * tone.speed; };
  function blend(n, ms, m) {
    const was = gain(i), out = A;
    [A, B] = [B, A]; i = n; counted = false; resumeAt = 0; armed = -1; turn(A, 0); if (!m) A.currentTime = 0;
    speed(A, m ? m.rate : 1); blendAt = performance.now(); blendLen = ms; go(); keep(); push(); handOff();
    blendTimer = setInterval(() => {
      const el = performance.now() - blendAt, t = el / blendLen; if (t >= 1) return endBlend(m?.rate);
      turn(A, vol * gain(i) * Math.sin(t * Math.PI / 2)); turn(B, vol * was * Math.cos(t * Math.PI / 2));
      if (m?.beat && el > 120 && !out.paused) { // starting takes a moment: catch up while it's still quiet, then hold the beat
        const off = m.from + (out.currentTime * 1000 - m.at) * m.rate - A.currentTime * 1000, lim = el < 1500 ? .1 : .012;
        window.MIXOFF = off; speed(A, m.rate * (1 + Math.max(-lim, Math.min(lim, off / (el < 1500 ? 500 : 2500)))));
      }
    }, 40);
  }
  function endBlend(rate) {
    clearInterval(easing); if (!blendAt) { speed(A, 1); return; }
    clearInterval(blendTimer); blendAt = 0; B.pause(); speed(B, 1); loud();
    if (!rate || rate === 1 || !want) { speed(A, 1); return; }
    let k = 0; easing = setInterval(() => { k += .025; if (k >= 1) { clearInterval(easing); speed(A, 1); push(); } else speed(A, rate + (1 - rate) * k); }, 200); // back to its own tempo over 8 seconds
  }
  setInterval(() => {
    if (!want || !(fade || auto) || blendAt || !isFinite(A.duration)) return;
    const n = after(); if (!blends(n)) return;
    const m = planned(n), now = A.currentTime * 1000, end = A.duration * 1000;
    if (m && now < m.at + 400) {
      const left = m.at - now;
      if (left < 15000) { arm(); if (armed === n && B.readyState >= 1 && Math.abs(B.currentTime * 1000 - m.from) > 5 && !B.seeking) B.currentTime = m.from / 1000; }
      if (left <= 320 && !due && armed === n && B.readyState >= 3) { const a = A; due = setTimeout(() => { due = 0; if (a === A && want && !blendAt && armed === n) blend(n, m.len / tone.speed, m); }, Math.max(0, (m.at - A.currentTime * 1000) / tone.speed)); }
      return;
    }
    const left = (end - now) / tone.speed, F = auto ? 5000 : fade; if (left < F + 15000) arm();
    const ms = Math.min(F, A.duration * 333 / tone.speed, (B.duration || 0) * 333 / tone.speed);
    if (armed === n && B.readyState >= 3 && left > 0 && left <= ms) blend(n, left);
  }, 100);
  function handOff() { if (q[i]) post('/api/own/now', JSON.stringify({ v: 1, t: Date.now(), label: DESKTOP.label, pos: Math.round(at()), playing: want, q: q.slice(i, i + 300).map(s => s.k) })); }
  const keep = () => set('mac-pos', { i, pos: at(), repeat });
  function push() { window.app?.state(state()); media(); }
  function start(n, from, play) {
    if (!q[n]) return;
    if (loop) q[n].i !== loop.i ? setLoop(null) : from = Math.max(loop.a, from >= loop.b ? 0 : from);
    clearTimeout(due); due = 0; endBlend(); A.pause(); if (spot && !needs()) unwire(); i = n; counted = false; resumeAt = from; want = play; armed = -1;
    A.src = url(n);
    if (from) A.addEventListener('loadedmetadata', function f() { A.removeEventListener('loadedmetadata', f); A.currentTime = from / 1000; });
    loud(); if (play) { go(); handOff(); }
    keep(); push();
  }
  function setLoop(o) {
    loop = o; clearInterval(loopTimer); armed = -1; if (!o) return; if (blendAt) endBlend(); clearTimeout(due); due = 0;
    loopTimer = setInterval(() => { if (!looping()) return setLoop(null); if (!want || A.seeking || !A.readyState) return; const d = A.duration * 1000, end = Math.min(loop.b, isFinite(d) ? d - 120 : loop.b); if (A.currentTime * 1000 >= end) { A.currentTime = loop.a / 1000; push(); } }, 20);
  }
  function go() { const a = A; want = true; chan.postMessage('playing'); a.play().catch(e => { if (a === A && e.name === 'NotAllowedError') { want = false; push(); } }); }
  function arm() { if (blendAt) return; const n = after(); if (n < 0) { armed = -1; return; } if (armed === n && B.src.endsWith(url(n))) return; armed = n; B.src = url(n); B.load(); }
  function hook(a) {
    turn(a, vol);
    a.addEventListener('ended', () => {
      if (a !== A) return;
      endBlend();
      const n = after();
      if (n < 0) return start(0, 0, false);
      if (armed === n && B.readyState >= 2) { [A, B] = [B, A]; i = n; counted = false; resumeAt = 0; armed = -1; if (A.currentTime) A.currentTime = 0; loud(); go(); keep(); push(); handOff(); }
      else start(n, 0, true);
    });
    a.addEventListener('error', () => {
      if (!a.getAttribute('src')) return;
      const k = +a.src.match(/audio\/(\d+)/)?.[1], first = !hard.has(k); hard.add(k);
      if (a !== A) { armed = -1; return; }
      if (first && q[i]?.i === k) return start(i, at(), want);
      const was = want; want = false; app.failed(q[i]?.t);
      if (was && ++fails < 5 && i + 1 < q.length) start(i + 1, 0, true); else push();
    });
    a.addEventListener('playing', () => { if (a === A) { fails = 0; push(); } });
    a.addEventListener('durationchange', () => { if (a === A) push(); });
    a.addEventListener('pause', () => { if (a === A && want && !a.ended && a.readyState > 2) { want = false; push(); } }); // paused by the system
    a.addEventListener('timeupdate', () => {
      if (a !== A || !want) return;
      const t = a.currentTime, d = a.duration;
      if (d - t < 20) arm();
      if (!counted && (t > 30 || t > d / 2)) { counted = true; const p = get('mac-plays', []); p.push([q[i].k, Date.now()]); set('mac-plays', p); app.played(); }
    });
  }
  hook(A); hook(B); speed(A, 1); speed(B, 1);
  /* 3D sound. Until someone turns it on, songs play exactly as before. After that both players go through SPACE. Off is a plain wire until the next song someone picks, which plays directly again. */
  let kind = 'off', wiring = null, checked = false, broken = false;
  const awake = () => cx.state === 'running' ? null : Promise.race([cx.resume(), new Promise((_, no) => setTimeout(no, 1500, new Error('asleep')))]);
  async function wire() {
    cx ||= new AudioContext({ latencyHint: 'playback' }); await awake(); if (cx.state !== 'running') throw new Error('asleep'); // never send songs into something that isn't running
    const bus = cx.createGain(), s = await SPACE(cx, bus, cx.destination); ear = cx.createAnalyser(); bus.connect(ear); front = cx.createGain(); front.connect(bus); back = bus; bands = null; pitcher = null;
    for (const a of [A, B]) { const g = cx.createGain(); g.gain.value = a.volume; cx.createMediaElementSource(a).connect(g).connect(front); knobs.set(a, g.gain); a.volume = 1; }
    spot = s;
  }
  /* The equalizer and the pitch sit between the players and the 3D sound. */
  let front = null, back = null, bands = null, pitcher = null, noPitch = false;
  const pitched = () => !tone.link && tone.pitch !== 0, needs = () => kind !== 'off' || !!tone.eq || pitched();
  async function shape() {
    if (pitched() && !pitcher && !noPitch) try {
      await cx.audioWorklet.addModule('/pitch.js'); const n = new AudioWorkletNode(cx, 'pitch', { outputChannelCount: [2] }), a = cx.createBiquadFilter(), b = cx.createBiquadFilter(); a.type = b.type = 'lowpass'; a.connect(b).connect(n); pitcher = { a, b, n };
    } catch (e) { console.warn('pitch', e); noPitch = true; }
    if (tone.eq && !bands) bands = [['lowshelf', 105], ['peaking', 230], ['peaking', 910], ['peaking', 3600], ['highshelf', 9000]].map(([type, f]) => { const b = cx.createBiquadFilter(); b.type = type; b.frequency.value = f; if (type === 'peaking') b.Q.value = .75; return b; }).concat(cx.createGain());
    front.disconnect(); if (pitcher) pitcher.n.disconnect(); if (bands) bands.forEach(b => b.disconnect());
    let at = front; const next = x => { at.connect(x); at = x; };
    if (pitched() && pitcher) { const k = 2 ** (tone.pitch / 12); pitcher.n.port.postMessage(k); pitcher.a.frequency.value = pitcher.b.frequency.value = Math.min(cx.sampleRate * .47, cx.sampleRate * .46 / Math.max(1, k)); at.connect(pitcher.a); at = pitcher.n; }
    if (tone.eq && bands) { bands.forEach(next); level(); }
    at.connect(back); return !(pitched() && noPitch);
  }
  /** Sets the bands, and turns the whole down by as much as the loudest part went up, so nothing distorts. */
  function level() {
    const F = Float32Array.from({ length: 60 }, (_, i) => 30 * (18000 / 30) ** (i / 59)), sum = new Float32Array(60).fill(1), m = new Float32Array(60), p = new Float32Array(60);
    tone.eq.forEach((g, i) => { bands[i].gain.setTargetAtTime(g, cx.currentTime, .03); const t = cx.createBiquadFilter(); t.type = bands[i].type; t.frequency.value = bands[i].frequency.value; t.Q.value = bands[i].Q.value; t.gain.value = g; t.getFrequencyResponse(F, m, p); m.forEach((v, j) => { sum[j] *= v; }); });
    bands[5].gain.setTargetAtTime(1 / Math.max(1, ...sum), cx.currentTime, .03);
  }
  const wired = async () => { if (!spot) await (wiring ||= wire().finally(() => { wiring = null; })); };
  async function toned(t) {
    if (t.link && !window.chrome) t = { ...t, link: false, pitch: 12 * Math.log2(t.speed) }; // WebKit keeps the pitch whatever it's asked, so it's moved here instead
    const was = tone, same = was.speed === t.speed && was.link === t.link, sound = pitched() + ':' + tone.pitch + ':' + !!tone.eq; tone = t;
    if (!same) { if (blendAt) endBlend(); clearInterval(easing); clearTimeout(due); due = 0; speed(A, 1); speed(B, 1); push(); }
    if (broken) return !(t.eq || pitched()); if (!needs() && !spot) return true;
    try { await wired(); if (tone !== t) return true; if (sound === pitched() + ':' + tone.pitch + ':' + !!tone.eq && bands) { if (tone.eq) level(); return true; } spot.set(kind); return await shape(); } catch (e) { console.warn('equalizer', e); if (e.message !== 'asleep') broken = true; return !broken; }
  }
  async function place(k) {
    kind = k; if (k === 'off' && !spot) return true; if (broken) return false;
    try { const fresh = !spot; await wired(); if (fresh) await shape(); spot.set(kind); return true; } catch (e) { console.warn('3D sound', e); if (e.message !== 'asleep') broken = true; return !broken; }
  }
  function unwire() { A.pause(); B.pause(); spot = front = bands = pitcher = null; knobs.clear(); A = make(); B = make(); hook(A); hook(B); speed(A, 1); speed(B, 1); armed = -1; cx.suspend().catch(() => {}); }
  let quiet = 0;
  setInterval(() => {
    if (!spot) { if (needs() && want && !wiring && !broken) place(kind); return; }
    spot.keep(); if (want && cx.state !== 'running') awake()?.catch(() => {});
    if (checked || !want || blendAt || !(vol > 0) || A.paused || A.readyState < 3) return;
    const d = new Float32Array(ear.fftSize); ear.getFloatTimeDomainData(d); if (d.some(v => v)) { checked = true; ear.disconnect(); return; }
    if (++quiet < 16) return; // four seconds of nothing: this computer won't let a song through, so go back to playing it directly
    broken = checked = true; const p = at(); unwire(); start(i, p, true); app.flat();
  }, 250);
  setInterval(() => { if (want) keep(); }, 5000);
  addEventListener('pagehide', keep);
  const cmds = {
    play(v) { const o = JSON.parse(v); q = o.q; set('mac-q', q); fails = 0; start(o.i, o.at || 0, true); },
    queue(v) { const o = JSON.parse(v); q = o.q; i = o.i; set('mac-q', q); armed = -1; if (i < 0) { A.pause(); A.removeAttribute('src'); want = false; } keep(); push(); },
    loop(v) { setLoop(v ? JSON.parse(v) : null); },
    toggle() { if (want) { want = false; endBlend(); A.pause(); keep(); push(); handOff(); } else if (!A.src || A.error) start(Math.max(0, i), resumeAt, true); else { go(); push(); } },
    next() { const n = i + 1 < q.length ? i + 1 : repeat === 1 ? 0 : -1; if (n >= 0) { fails = 0; start(n, 0, true); } },
    prev() { at() > 3000 || i <= 0 ? cmds.seek(0) : start(i - 1, 0, true); },
    jump(v) { fails = 0; start(+v, 0, true); },
    seek(v) { resumeAt = +v; if (A.readyState) A.currentTime = v / 1000; keep(); window.app?.state({ ...state(), pos: +v }); },
    tone(v) { toned(JSON.parse(v)).then(ok => { if (!ok) window.TONE_OFF?.(); }); },
    rise(v) { // an alarm that starts quietly
      clearInterval(rising); up = 1; if (!+v) return loud(); const t = Date.now(); up = .04; loud(); rising = setInterval(() => { up = Math.min(1, .04 + .96 * ((Date.now() - t) / v) ** 1.6); loud(); if (up >= 1) clearInterval(rising); }, 200);
    },
    repeat(v) { repeat = +v; armed = -1; keep(); push(); },
    mix(v) { for (const o of JSON.parse(v)) q.forEach((s, j) => { if (s.i === o.i && (q[j + 1] || q[0]).i === o.m.n) s.m = o.m; }); },
    set(v) { ({ fade, seam, even, auto, long = 1e12 } = JSON.parse(v)); armed = -1; loud(); },
    gain(v) { const o = JSON.parse(v); for (const s of q) if (s.i === o.i) s.g = o.g; loud(); },
    sleep(v) { clearTimeout(sleepTimer); sleepAt = +v ? Date.now() + v * 6e4 : 0; if (+v) sleepTimer = setTimeout(() => { sleepAt = 0; want = false; endBlend(); A.pause(); push(); }, v * 6e4); push(); }
  };
  function media() { // the Mac's media keys, Control Center and headphones
    const m = navigator.mediaSession, s = q[i]; if (!m) return;
    if (s && m.id !== s.i) { m.id = s.i; m.metadata = new MediaMetadata({ title: s.t, artist: s.a, album: s.l, artwork: [{ src: '/art/' + s.c, sizes: '512x512' }] }); }
    m.playbackState = !s ? 'none' : want ? 'playing' : 'paused';
    const d = A.duration; if (isFinite(d) && d > 0) try { m.setPositionState({ duration: d, position: Math.min(d, A.currentTime), playbackRate: tone.speed }); } catch {}
  }
  if (navigator.mediaSession) for (const [k, f] of Object.entries({ play: () => want || cmds.toggle(), pause: () => want && cmds.toggle(), nexttrack: cmds.next, previoustrack: cmds.prev, seekto: e => cmds.seek(e.seekTime * 1000) })) try { navigator.mediaSession.setActionHandler(k, f); } catch {}

  const pick = () => new Promise(done => { const w = chrome.webview; w.addEventListener('message', e => done(e.data.picked), { once: true }); w.postMessage('pick'); }); // the Windows app's own window asks
  if (DESKTOP.win && window.chrome?.webview) { let told = false; setInterval(() => { if (want !== told) { told = want; chrome.webview.postMessage(want ? 'playing' : 'quiet'); } }, 250); } // so closing its window knows whether to keep going
  window.Native = {
    device: () => DESKTOP.device,
    snapshot: async () => ({ ...state(), q }),
    player: (c, v) => cmds[c](v),
    takePlays() { const p = localStorage.getItem('mac-plays') || '[]'; localStorage.removeItem('mac-plays'); return p; },
    save: j => post('/api/save', j).then(ok => { app.saved(ok); chan.postMessage('saved'); }),
    rescan: () => post('/api/rescan').then(() => app.rescanned()),
    folder: async how => { if (DESKTOP.win && how === 'choose') { const p = await pick(); if (!p) return; how = 'path:' + p; } const r = await post('/api/folder', how); if (r) location.reload(); else if (r === null) toast('Couldn’t open the folder picker. Restart your computer and try again.'); },
    show: () => post('/api/show'),
    own: (name, text, month) => post('/api/own/' + name + (month ? '/' + month : ''), text),
    savePicture: (b, name) => post('/api/picture', JSON.stringify({ b, name })),
    addCover: b64 => post('/api/cover', b64),
    space: k => place(k),
    volume(v) { if (v != null) { vol = v; loud(); set('volume', v); } return vol; }
  };
  chan.onmessage = e => { if (e.data === 'saved') app.resumed(); else if (want) cmds.toggle(); }; // a second window: one plays at a time
  const ev = new EventSource('/api/events'); let lost = false;
  ev.onmessage = () => window.app?.resumed();
  ev.onopen = () => { lost = false; const look = () => typeof booted !== 'undefined' && booted ? window.app.resumed() : setTimeout(look, 200); look(); }; // the first time too: the folder may have changed before we were listening
  ev.onerror = () => { lost = true; };
  ev.addEventListener('do', e => { if (cur()) ({ toggle: () => ACT.toggle(), next: () => ACT.next(), prev: () => ACT.prev(), like: () => like(cur()) })[e.data]?.(); }); // a shortcut or a bar asked
  let said = ''; if (DESKTOP.linux) setInterval(() => { // what a bar shows
    if (typeof booted === 'undefined' || !booted) return; const s = cur(), start = Math.round((Date.now() - nowPos()) / 250) * 250, n = s ? { key: s.key, title: s.title, artist: s.artist === 'Unknown artist' ? '' : s.artist, album: s.album || '', playing: P.playing, liked: liked(s.key), dur: P.dur || s.dur } : {};
    const sig = JSON.stringify(n); if (sig === said.sig && (!P.playing || Math.abs(start - said.start) < 700)) return; said = { sig, start }; post('/api/now', JSON.stringify({ ...n, start }));
  }, 400);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) window.app?.resumed(); });
})();
