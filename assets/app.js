'use strict';
/* Runout: the whole interface. The phone side (Java) supplies files, playback and storage through
   GET /api/library, /api/data, /api/player and the Native object; a computer version can supply the same. */
const $ = (s, r = document) => r.querySelector(s);
const esc = s => { s = (LANG.on ? LANG.strip(String(s)) : String(s)).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';'); return LANG.on ? LANG.A + s + LANG.B : s; }; // marked as the listener's own words: see lang.js
const mine = s => LANG.on ? LANG.A + s + LANG.B : s; // the same, for text that isn't HTML
const norm = s => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
const ico = n => `<svg aria-hidden="true"><use href="#i-${n}"/></svg>`;
const cap = s => s[0].toUpperCase() + s.slice(1);
const plural = (n, w) => LANG.on ? LANG.plural(n, w) : `${n.toLocaleString()} ${w}${n === 1 ? '' : 's'}`;
const clock = ms => { const s = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s % 60).padStart(2, '0'); };
const length = ms => { const m = Math.round(ms / 60000); return mine(tr(m < 60 ? `${m} min` : `${Math.floor(m / 60)} hr ${m % 60} min`)); };
const coll = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
const bare = s => s.replace(/^(the|a|an|el|la|los|las)\s+/i, '');
const byName = f => (a, b) => coll.compare(bare(f(a)), bare(f(b)));
const APPLE = window.IOS, DESK = window.DESKTOP, HERE = DESK ? 'computer' : 'phone';

/* ---------- saved data: likes, playlists, edits, plays ----------
   Every entry carries the time it last changed (u). Merging keeps the newest of each, so files
   from several devices combine the same way in any order. */
const DB = { v: 1, likes: {}, lists: {}, edits: {}, albums: {}, hidden: {}, notes: {}, designs: {}, artists: {}, parts: {}, plays: {} };
const MF = () => Native.musicFolder?.() || 'Runout Music'; // the phone's own folder
let ME = 'browser', saveTimer = 0;
function merge(o) {
  if (!o || o.v !== 1) return;
  for (const part of ['likes', 'lists', 'edits', 'albums', 'hidden', 'notes', 'designs', 'artists', 'parts'])
    for (const [k, v] of Object.entries(o[part] || {})) if (!DB[part][k] || (v.u || 0) > (DB[part][k].u || 0)) DB[part][k] = v;
  for (const [dev, m] of Object.entries(o.plays || {})) {
    const mine = DB.plays[dev] ||= {};
    for (const [k, v] of Object.entries(m)) if (!mine[k] || v[0] > mine[k][0]) mine[k] = v;
  }
}
function save(now) {
  SMART.fresh();
  clearTimeout(saveTimer);
  const go = () => { saveTimer = 0; Native.save(JSON.stringify(DB)); };
  if (now) go(); else saveTimer = setTimeout(go, 400);
}
const liked = k => !!DB.likes[k]?.on;
const isHidden = k => !!DB.hidden[k]?.on;
const lastPlay = k => { let t = 0; for (const d in DB.plays) t = Math.max(t, DB.plays[d][k]?.[1] || 0); return t; };
const plays = k => { let n = 0; for (const d in DB.plays) n += DB.plays[d][k]?.[0] || 0; return n; };
const lists = () => Object.entries(DB.lists).filter(([, l]) => !l.del).map(([id, l]) => ({ id, ...l })).sort((a, b) => b.u - a.u);
function takePlays() {
  const got = JSON.parse(Native.takePlays() || '[]');
  if (!got.length) return;
  const m = DB.plays[ME] ||= {};
  const months = {};
  for (const [k, t] of got) { m[k] = [(m[k]?.[0] || 0) + 1, t]; const d = new Date(t), mo = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); months[mo] = (months[mo] || '') + t + '\t' + k + '\n'; }
  for (const mo in months) Native.own('history', months[mo], mo); // when each song was played, a file per month
  save();
}

/* ---------- library ---------- */
let RAW = [], SONGS = [], ALBUMS = new Map(), ARTISTS = new Map(), GENRES = new Map(), BYID = new Map(), BYKEY = new Map(), denied = false, ONLY = false, rawText = '';
const people = s => s.split(/\s*;\s*|\s+[([]?(?:feat|ft|featuring)\.?\s+/i).map(x => x.replace(/[)\]]$/, m => x.includes(m === ')' ? '(' : '[') ? m : '').trim()).filter(Boolean);
/* Genres. Files write the same one many ways, so they're matched by their letters alone and the common ones share a name. */
const ID3 = "Blues|Classic Rock|Country|Dance|Disco|Funk|Grunge|Hip-Hop|Jazz|Metal|New Age|Oldies|Other|Pop|R&B|Rap|Reggae|Rock|Techno|Industrial|Alternative|Ska|Death Metal|Pranks|Soundtrack|Euro-Techno|Ambient|Trip-Hop|Vocal|Jazz+Funk|Fusion|Trance|Classical|Instrumental|Acid|House|Game|Sound Clip|Gospel|Noise|Alt. Rock|Bass|Soul|Punk|Space|Meditative|Instrumental Pop|Instrumental Rock|Ethnic|Gothic|Darkwave|Techno-Industrial|Electronic|Pop-Folk|Eurodance|Dream|Southern Rock|Comedy|Cult|Gangsta Rap|Top 40|Christian Rap|Pop/Funk|Jungle|Native American|Cabaret|New Wave|Psychedelic|Rave|Showtunes|Trailer|Lo-Fi|Tribal|Acid Punk|Acid Jazz|Polka|Retro|Musical|Rock & Roll|Hard Rock|Folk|Folk-Rock|National Folk|Swing|Fast-Fusion|Bebop|Latin|Revival|Celtic|Bluegrass|Avantgarde|Gothic Rock|Progressive Rock|Psychedelic Rock|Symphonic Rock|Slow Rock|Big Band|Chorus|Easy Listening|Acoustic|Humour|Speech|Chanson|Opera|Chamber Music|Sonata|Symphony|Booty Bass|Primus|Porn Groove|Satire|Slow Jam|Club|Tango|Samba|Folklore|Ballad|Power Ballad|Rhythmic Soul|Freestyle|Duet|Punk Rock|Drum Solo|A Cappella|Euro-House|Dance Hall|Goa|Drum & Bass|Club-House|Hardcore|Terror|Indie|BritPop|Afro-Punk|Polsk Punk|Beat|Christian Gangsta Rap|Heavy Metal|Black Metal|Crossover|Contemporary Christian|Christian Rock|Merengue|Salsa|Thrash Metal|Anime|JPop|Synthpop|Abstract|Art Rock|Baroque|Bhangra|Big Beat|Breakbeat|Chillout|Downtempo|Dub|EBM|Eclectic|Electro|Electroclash|Emo|Experimental|Garage|Global|IDM|Illbient|Industro-Goth|Jam Band|Krautrock|Leftfield|Lounge|Math Rock|New Romantic|Nu-Breakz|Post-Punk|Post-Rock|Psytrance|Shoegaze|Space Rock|Trop Rock|World Music|Neoclassical|Audiobook|Audio Theatre|Neue Deutsche Welle|Podcast|Indie Rock|G-Funk|Dubstep|Garage Rock|Psybient".split('|'); // what the numbers in older files stand for
const SAME = Object.fromEntries(Object.entries({ 'Hip-Hop/Rap': 'hiphop rap raphiphop hiphoprap hiphopandrap rapandhiphop urban', 'R&B': 'randb rnb rb rbsoul randbsoul rhythmandblues contemporaryrandb', Soundtrack: 'soundtracks ost filmsgames filmgames filmsandgames originalsoundtrack moviesoundtrack', Electronic: 'electronica electronicmusic', Latin: 'latinmusic musicalatina', Alternative: 'alternativemusic', 'Soul & Funk': 'soulfunk funksoul soulandfunk', 'Singer/Songwriter': 'singersongwriter', Reggaeton: 'reggaeton reggaetón', 'K-Pop': 'kpop', 'J-Pop': 'jpop', 'Lo-Fi': 'lofi', 'Drum & Bass': 'drumandbass dnb', Children: 'childrensmusic kids childrens' }).flatMap(([n, v]) => v.split(' ').map(k => [k, n])));
const NOGENRE = new Set(['', 'other', 'unknown', 'unknowngenre', 'genre', 'none', 'misc', 'miscellaneous', 'undefined', 'music', 'entertainment', 'peopleandblogs', 'filmandanimation', 'education', 'gaming', 'various']); // blanks, and the categories video sites put on downloads
const genreKey = n => norm(n).replace(/&/g, 'and').replace(/[^\p{L}\p{N}]+/gu, '');
/** The genres in a tag, or in something typed (which is kept as it was typed). */
function genresOf(t, typed) {
  const out = new Map(), put = n => { n = n.trim(); let k = genreKey(n); if (!typed) { if (NOGENRE.has(k)) return; n = SAME[k] || (n === n.toLowerCase() ? n.replace(/(^|[\s/&-])\p{L}/gu, c => c.toUpperCase()) : n); k = genreKey(n); } if (k && !out.has(k)) out.set(k, n); };
  for (let p of String(t || '').replace(/folk, world, & country/gi, 'Folk World & Country').split(/[;\0,]/)) { p = p.trim(); if (!typed) { const m = p.match(/^((?:\(\d+\))+)(.*)$/); if (m) { if (m[2].trim()) put(m[2]); else for (const [, i] of m[1].matchAll(/\((\d+)\)/g)) put(ID3[i] || ''); continue; } if (/^\d+$/.test(p)) p = ID3[p] || ''; } put(p); }
  return [...out.values()];
}
const folderOf = k => { const p = k.split('/'); p.pop(); return p.join('/'); };
function build() {
  const off = new Set(ONLY ? [] : local.get('foldersOff', []));
  SONGS = []; ALBUMS = new Map(); ARTISTS = new Map(); GENRES = new Map(); BYID = new Map(); BYKEY = new Map();
  for (const [id, key, t, a, l, aa, tr, dur, year, added, mod, kbps = 0, flag = 0, gen = ''] of RAW) {
    if (off.has(topFolder(key))) continue;
    const parts = key.split('/'), file = parts.pop().replace(/\.[^.]+$/, '');
    let dir = parts.join('/'), title = t, artist = a, album = l;
    if (/^(cd|disc|disk)\s*\d+$/i.test(parts.at(-1) || '')) dir = parts.slice(0, -1).join('/');
    if (!artist) { // untagged: the file name is the best clue
      const m = file.replace(/^\d{1,3}[\s.\-_]+/, '').split(/\s+[-–]\s+/);
      if (m.length > 1) { artist = m[0]; title = m.slice(1).join(' - '); } else if (t === file) title = m[0];
      if (/^(downloads?|music)$/i.test(album)) album = ''; // Android fills in the folder name
    }
    const e = DB.edits[key] || {};
    const s = { id, key, title: e.title || title || file, artist: e.artist || artist || 'Unknown artist', album: e.album ?? album, aa: e.aa || aa, art: !!e.cover,
      disc: (e.disc ?? Math.floor(tr / 1000)) || 1, // most single-disc albums don't say
       track: e.track ?? tr % 1000, dur, year: e.year || year, added, file: id + '-' + mod, cover: e.cover || id + '-' + mod, dir, kbps, hid: isHidden(key), genres: e.genre == null ? genresOf(gen) : genresOf(e.genre, true), said: genresOf(gen).length > 0, ex: { E: 'E', C: 'C', N: '' }[e.ex] ?? (flag === 1 ? 'E' : flag === 2 ? 'C' : said(t) || said(file) || said(l)) };
    if (!s.hid) SONGS.push(s);
    BYID.set(id, s); BYKEY.set(key, s);
    if (s.album) {
      const k = norm(s.album) + '|' + (s.aa ? norm(s.aa) : 'dir:' + dir);
      let al = ALBUMS.get(k);
      if (!al) ALBUMS.set(k, al = { k, name: s.album, songs: [] });
      al.songs.push(s); s.al = al;
    }
  }
  for (const al of ALBUMS.values()) {
    al.songs.sort((x, y) => x.disc - y.disc || x.track - y.track || coll.compare(x.key, y.key));
    const f = al.songs[0], main = new Set(al.songs.map(s => people(s.artist)[0]));
    al.artist = f.aa || (main.size === 1 ? [...main][0] : 'Various artists');
    al.auto = (al.songs.find(s => s.art) || f).cover; al.cover = seen(DB.albums[al.k]?.cover) || al.auto; al.color = DB.albums[al.k]?.color || ''; al.shown = al.songs.some(s => !s.hid); al.year = Math.max(...al.songs.map(s => s.year)) || 0;
    al.added = Math.max(...al.songs.map(s => s.added)); al.dur = al.songs.reduce((n, s) => n + s.dur, 0);
  }
  for (const s of BYID.values()) s.own = seen(DB.edits[s.key]?.own);
  const who = n => { const k = norm(n); let x = ARTISTS.get(k); if (!x) ARTISTS.set(k, x = { k, name: n, songs: [], albums: [] }); return x; };
  for (const s of SONGS) { s.find = norm(s.title + ' ' + s.artist + ' ' + s.album); for (const n of new Set(people(s.artist))) who(n).songs.push(s); }
  for (const s of SONGS) for (const n of s.genres) { const k = genreKey(n); let g = GENRES.get(k); if (!g) GENRES.set(k, g = { k, name: n, songs: [] }); g.songs.push(s); }
  for (const al of ALBUMS.values()) if (al.shown && al.artist !== 'Various artists') who(people(al.artist)[0] || al.artist).albums.push(al);
  for (const x of ARTISTS.values()) { x.albums.sort((a, b) => b.year - a.year || coll.compare(a.name, b.name)); x.auto = (x.albums[0] || x.songs[0]).cover; x.cover = DB.artists[x.k]?.img || x.auto; }
}
// A chosen cover is a saved picture ("c…") or the one inside some song's file ("k:" and that song).
const seen = v => !v ? '' : v.startsWith('k:') ? BYKEY.get(v.slice(2))?.file || '' : v;
const coverOf = s => s.own || s.al?.cover || s.cover;
const shownAlbums = () => [...ALBUMS.values()].filter(a => a.shown);
const topFolder = k => { const p = k.split('/'); return p[0] === '..' ? (p.length > 2 ? p[1] : 'Phone storage') : 'Music'; };
async function loadLibrary() {
  const txt = await (await fetch('/api/library')).text();
  if (txt === rawText) return false;
  rawText = txt;
  const o = JSON.parse(txt);
  denied = !!o.denied; ONLY = !!o.only; RAW = o.songs || [];
  return true;
}

/* ---------- covers and their colours ---------- */
const INKS = [['#d9503f', '#fff4e6'], ['#f7c948', '#2b2205'], ['#2f7f86', '#f2fbf8'], ['#e9dcc0', '#2b2a22'], ['#7b4b94', '#fbeffd'], ['#ef8f5b', '#2c1407'], ['#3e5fa8', '#f1f5ff'], ['#7fae62', '#12220b'], ['#c94f7c', '#fff0f5'], ['#8fb8c9', '#0f2430']];
const hash = s => { let h = 7; for (const c of s) h = (h * 31 + c.codePointAt(0)) >>> 0; return h; };
const colors = local.get('colors', {}); let colorTimer = 0;
const paint = (cover, name) => colors[cover] || INKS[hash(name) % INKS.length];
const inkOn = c => { const [r, g, b] = rgb(c); return lum(r, g, b) > .18 ? '#10181a' : '#fff'; };
const rgb = c => c[0] === '#' ? [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)) : c.match(/\d+/g).map(Number);
const albumPaint = al => al.color ? [al.color, inkOn(al.color)] : paint(al.cover, al.name);
const albumVars = al => { const [c, t] = albumPaint(al); return `--c:${c};--t:${t}`; };
const vars = (cover, name) => { const [c, t] = paint(cover, name); return `--c:${c};--t:${t}`; };
function cover(c, name, cls = '') {
  return `<span class="cv ${cls}" style="${vars(c, name)}"><i></i><b>${esc(name)}</b>${bad.has(c) ? '' : `<img src="/art/${c}" loading="lazy" decoding="async" alt="" data-c="${c}">`}</span>`;
}
const bad = new Set();
document.addEventListener('error', e => { if (e.target.dataset?.c) { bad.add(e.target.dataset.c); e.target.remove(); } }, true);
document.addEventListener('load', e => { const c = e.target.dataset?.c; if (c && !colors[c]) sample(e.target, c); }, true);
const px = Object.assign(document.createElement('canvas'), { width: 24, height: 24 }).getContext('2d', { willReadFrequently: true });
const lum = (r, g, b) => [r, g, b].reduce((n, v, i) => { v /= 255; return n + (v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4) * [.2126, .7152, .0722][i]; }, 0);
function sample(img, c) {
  let d; try { px.drawImage(img, 0, 0, 24, 24); d = px.getImageData(0, 0, 24, 24).data; } catch { return; }
  const bins = {};
  for (let i = 0; i < d.length; i += 4) {
    const [r, g, b] = [d[i], d[i + 1], d[i + 2]], mx = Math.max(r, g, b), sat = mx ? (mx - Math.min(r, g, b)) / mx : 0;
    const k = (r >> 5) + ',' + (g >> 5) + ',' + (b >> 5), w = .25 + sat * (mx / 255) * 2, o = bins[k] ||= [0, 0, 0, 0];
    o[0] += r * w; o[1] += g * w; o[2] += b * w; o[3] += w;
  }
  const o = Object.values(bins).sort((a, b) => b[3] - a[3])[0], [r, g, b] = o.slice(0, 3).map(v => Math.round(v / o[3])), L = lum(r, g, b);
  colors[c] = [`rgb(${r},${g},${b})`, L > .18 ? '#10181a' : '#fff'];
  clearTimeout(colorTimer);
  colorTimer = setTimeout(() => { local.set('colors', colors); recolor(); }, 250);
}
function recolor() {
  document.querySelectorAll('[data-paint]').forEach(e => { const [c, n] = [e.dataset.paint, e.dataset.name]; if (colors[c]) { const [a, b] = colors[c]; e.style.setProperty('--c', e.id === 'now' || e.classList.contains('lypage') ? shade(a) : e.classList.contains('hero') ? THEME.wash(a) : a); e.style.setProperty('--t', b); } });
}
// White text sits on these, so light covers are darkened.
function shade(c) {
  let [r, g, b] = rgb(c);
  while (lum(r, g, b) > .12) { r *= .92; g *= .92; b *= .92; }
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}
// Spines need colours before anyone has seen the covers: read them quietly in the background.
let warming = false;
async function warm(als) {
  if (warming) return; warming = true;
  for (const al of als) {
    if (colors[al.cover] || bad.has(al.cover)) continue;
    await new Promise(done => { const im = new Image(); im.onload = () => { sample(im, al.cover); done(); }; im.onerror = () => { bad.add(al.cover); done(); }; im.src = '/art/' + al.cover; });
  }
  warming = false;
}

/* ---------- playback ---------- */
const P = { q: [], base: null, i: -1, playing: false, pos: 0, at: 0, dur: 0, rate: 1, repeat: 0, sleep: 0, from: local.get('from', null) };
const cur = () => P.q[P.i];
const nowPos = () => Math.min(P.pos + (P.playing ? (performance.now() - P.at) * P.rate : 0), P.dur || cur()?.dur || 0);
const wire = (s, j, q) => ({ m: q && planMix(s, q[j + 1] || q[0]) || undefined, i: s.id, k: s.key, t: s.title, a: s.artist, l: s.album, c: coverOf(s), d: s.dur, b: s.al?.k || '', o: s.disc * 1000 + s.track, g: gainFor(s.key) });
const send = (cmd, arg = '') => Native.player(cmd, String(arg));
const mix = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
function keepBase() { local.set('base', P.base && P.base.map(s => s.id)); local.set('from', P.from); }
function playSongs(songs, at, from, shuffle, pos = 0) {
  if (!songs.length) return;
  const want = at == null ? null : songs[at];
  songs = songs.filter(s => !s.hid);
  if (!songs.length) return toast('Every song here is hidden');
  if (want) at = Math.max(0, songs.indexOf(want));
  shuffle ??= !!P.base;
  if (shuffle) { const first = at == null ? null : songs[at]; P.base = songs.slice(); P.q = first ? [first, ...mix(songs.filter((_, i) => i !== at))] : mix(songs); P.i = 0; }
  else { P.base = null; P.q = songs.slice(); P.i = at || 0; }
  P.from = from; P.playing = true; P.pos = pos; P.dur = cur().dur; P.at = performance.now();
  keepBase();
  send('play', JSON.stringify({ q: P.q.map(wire), i: P.i, at: pos }));
  if (from?.go) { const r = local.get('recent', []).filter(x => x.go !== from.go); r.unshift(from); local.set('recent', r.slice(0, 12)); }
  playerChanged(true);
}
function sendQueue() { keepBase(); send('queue', JSON.stringify({ q: P.q.map(wire), i: P.i })); playerChanged(true); }
function toggleShuffle() {
  const c = cur(); if (!c) return;
  if (P.base) { P.q = P.base; P.base = null; P.i = Math.max(0, P.q.indexOf(c)); }
  else { P.base = P.q.slice(); P.q = [c, ...mix(P.q.filter((_, i) => i !== P.i))]; P.i = 0; }
  sendQueue(); toast(P.base ? 'Shuffle on' : 'Shuffle off');
}
function enqueue(songs, soon) {
  songs = songs.filter(s => !s.hid); if (!songs.length) return toast('Every song here is hidden');
  if (P.i < 0) return playSongs(songs, 0, null, false);
  soon ? P.q.splice(P.i + 1, 0, ...songs) : P.q.push(...songs);
  P.base?.push(...songs);
  sendQueue(); toast(soon ? 'Playing next' : 'Added to queue');
}
function dequeue(i) {
  const [s] = P.q.splice(i, 1); if (i < P.i) P.i--;
  if (P.base) { const j = P.base.indexOf(s); if (j >= 0) P.base.splice(j, 1); }
  sendQueue();
}

/* ---------- looks: covers, books, vinyl, CDs, cassettes ---------- */
const LOOKS = { covers: ['Covers', 'grid'], books: ['Books', 'spines'], vinyl: ['Vinyl', 'vinyl'], cd: ['CDs', 'cd'], cassette: ['Cassettes', 'tape'] };
const LOOK = { lib: local.get('spines', true) ? 'books' : 'covers', now: 'covers', spin: !matchMedia('(prefers-reduced-motion:reduce)').matches, ...local.get('look', {}) };
const round = k => k === 'vinyl' || k === 'cd';
const turns = k => round(k) || k === 'cassette' || FORMS.moves(k);
const SPIN = { ms: 0, at: 0, on: false }; // how long the disc has turned, so redrawing never makes it jump
function spinClock() { const n = performance.now(); if (SPIN.on) SPIN.ms += n - SPIN.at; SPIN.at = n; SPIN.on = P.playing; return Math.round(SPIN.ms); }
const disc = (c, nm, type, live, vin) => `<span class="dk ${type} ${type === 'vinyl' && vin ? 'dz' : ''} ${live && LOOK.spin ? 'spin' + (P.playing ? '' : ' still') : ''}" style="${live ? `--sd:-${spinClock()}ms;` : ''}${vin ? `--vin:url(/art/${vin})` : ''}"><span class="rot">${cover(c, nm, 'round')}</span><i class="sheen"></i></span>`;
// The tape winds from the left reel to the right as the song goes. What's wound grows by area, so the reels' sizes go by square roots.
const reels = p => [1 - p, p].map(x => Math.sqrt(64 + x * 512).toFixed(1)), tapeAt = () => { const d = P.dur || cur()?.dur; return d ? Math.min(1, Math.max(0, nowPos() / d)) : 0; };
const tape = (c, nm, v) => { const [a, b] = reels(tapeAt()); return `<span class="tape ${LOOK.spin ? 'spin' + (P.playing ? '' : ' still') : ''}" style="${v};--sd:-${spinClock()}ms;--ra:${a};--rb:${b}"><span class="tb"><span class="tl"><span class="tn"><b>${esc(nm)}</b></span>${cover(c, nm)}</span><span class="tw"><i class="pk"></i><i class="pk"></i><i class="hb"></i><i class="hb"></i></span><i class="tf"></i></span></span>`; };
function playingArt(s, small) {
  const c = coverOf(s), nm = s.al?.name || s.title, k = LOOK.now;
  if (round(k)) return disc(c, nm, k, true, vinylFor(s.al));
  if (k === 'cassette') return tape(c, nm, s.al ? albumVars(s.al) : vars(c, nm));
  if (FORMS.has(k)) return FORMS.draw(k, s);
  if (k === 'books' && !small) return `<span class="book" style="${s.al ? albumVars(s.al) : vars(c, nm)}"><span class="bk">${cover(c, nm)}<span class="bs"><b>${esc(nm)}</b></span></span></span>`;
  return cover(c, nm);
}
function setLook(o) { Object.assign(LOOK, o); local.set('look', LOOK); $('#now').dataset.cover = ''; if (route().go === 'lyrics') render(); playerChanged(true); }

/* ---------- spine colors ---------- */
let CO = null;
const toHex = v => '#' + v.map(x => Math.round(Math.max(0, Math.min(255, x))).toString(16).padStart(2, '0')).join('');
function toHsl(c) { const [r, g, b] = rgb(c).map(v => v / 255), M = Math.max(r, g, b), m = Math.min(r, g, b), d = M - m, l = (M + m) / 2; return [d ? Math.round(((M === r ? (g - b) / d + 6 : M === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60) % 360) : 0, Math.round(d ? d / (1 - Math.abs(2 * l - 1)) * 100 : 0), Math.round(l * 100)]; }
function fromHsl([h, s, l]) { s /= 100; l /= 100; const a = s * Math.min(l, 1 - l), f = n => { const k = (n + h / 30) % 12; return (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255; }; return toHex([f(0), f(8), f(4)]); }
async function coverPalette(c) { // the cover's main colors, no two alike
  const im = new Image(); im.src = '/art/' + c; try { await im.decode(); } catch { return []; }
  const x = Object.assign(document.createElement('canvas'), { width: 40, height: 40 }).getContext('2d'); x.drawImage(im, 0, 0, 40, 40); const d = x.getImageData(0, 0, 40, 40).data, bins = {};
  for (let i = 0; i < d.length; i += 4) { const k = (d[i] >> 5) + ',' + (d[i + 1] >> 5) + ',' + (d[i + 2] >> 5), o = bins[k] ||= [0, 0, 0, 0]; o[0] += d[i]; o[1] += d[i + 1]; o[2] += d[i + 2]; o[3]++; }
  const out = []; for (const o of Object.values(bins).sort((a, b) => b[3] - a[3])) { const v = o.slice(0, 3).map(x => x / o[3]); if (!out.some(w => Math.hypot(...w.map((y, i) => y - v[i])) < 52)) out.push(v); if (out.length === 7) break; }
  return out.map(toHex);
}
async function openColor(al) { const c = toHex(rgb(albumPaint(al)[0])), mine = CO = { al, c, hsl: toHsl(c), pal: [] }; drawColor(); const p = await coverPalette(al.cover); if (CO === mine && $('#sheet').dataset.kind === 'color') { CO.pal = p; drawColor(); } }
function drawColor() {
  const { al, c, hsl, pal } = CO, sw = x => `<button class="sw ${x === c ? 'on' : ''}" style="background:${x}" data-act="color-pick" data-c="${x}" aria-label="Color ${x}" aria-pressed="${x === c}"></button>`, sl = (id, label, max, i) => `<label>${label}<input type="range" class="hs${id}" data-hsl="${i}" min="0" max="${max}" value="${hsl[i]}"></label>`;
  sheet(`<div class="hd"><h2>Spine color</h2></div><div class="cop"><span class="spine" id="copv" style="--c:${c};--t:${inkOn(c)};--w:46px;--h:190px"><span><b>${esc(al.name)}</b><small>${esc(al.artist)}</small></span></span><div class="cor">${pal.length ? `<p class="mute">From the cover</p><div class="sws">${pal.map(sw).join('')}</div>` : ''}<p class="mute">More</p><div class="sws">${INKS.map(x => sw(x[0])).join('')}</div></div></div><div class="cosl" id="cosl" style="--h:${hsl[0]};--s:${hsl[1]}%;--l:${hsl[2]}%">${sl('h', 'Color', 359, 0)}${sl('s', 'Strength', 100, 1)}${sl('l', 'Brightness', 100, 2)}</div><div class="bts">${al.color ? '<button class="btn" data-act="color-auto">Use cover’s color</button>' : ''}<button class="btn main" data-act="color-save">Save</button></div>`, 'color');
}
document.addEventListener('input', e => { const i = e.target.dataset?.hsl; if (i == null) return; CO.hsl[i] = +e.target.value; CO.c = fromHsl(CO.hsl); const v = $('#copv').style, b = $('#cosl').style; v.setProperty('--c', CO.c); v.setProperty('--t', inkOn(CO.c)); b.setProperty('--h', CO.hsl[0]); b.setProperty('--s', CO.hsl[1] + '%'); b.setProperty('--l', CO.hsl[2] + '%'); document.querySelectorAll('.sw').forEach(x => x.classList.toggle('on', x.dataset.c === CO.c)); });
function saveColor(c) { const k = CO.al.k; DB.albums[k] = { ...DB.albums[k], color: c, u: Date.now() }; closeSheet(); changed(c ? 'Color saved' : 'Using the cover’s color'); }

/* ---------- sound: crossfade, even volume and Automix ----------
   Loudness is measured the way broadcasters do (ITU-R BS.1770), once per song, and shared between devices.
   A player can only turn songs down, so louder ones come down to LEVEL and quieter ones stay as they are. */
const SND = { fade: 0, seam: true, even: false, auto: false, long: 10, ...local.get('sound', {}) }, LEVEL = -16, LOUD = {}, MINE = {}, MIX = {}, MYMIX = {};
const gainFor = k => LOUD[k] == null ? 1 : Math.min(1, 10 ** ((LEVEL - LOUD[k]) / 20));
if (!SND.mode) { SND.mode = SND.auto ? 'auto' : SND.fade ? 'fade' : 'off'; SND.fade ||= 6000; }
const tooLong = s => s.dur > SND.long * 60000; // whole albums in one file and the like: never mixed
function setSound(o) { Object.assign(SND, o); if (o.auto != null && !o.mode) SND.mode = o.auto ? 'auto' : 'off'; if (o.fade != null && !o.mode && !SND.auto) SND.mode = o.fade ? 'fade' : 'off'; SND.auto = SND.mode === 'auto'; local.set('sound', SND); send('set', JSON.stringify({ fade: SND.mode === 'fade' ? SND.fade : 0, auto: SND.auto, seam: SND.seam, even: SND.even, long: SND.long * 60000 })); if (SND.auto) sendPlans(); if (SND.even || SND.auto) measureAhead(); }
/* Automix. For each song: where the music starts and ends, and the tempo and bar line near each end.
   Two songs whose tempos are close enough are lined up beat on beat, the new one played slightly faster or slower at first. */
/* Everything below runs on its own thread, so it must not use anything outside itself. It takes a song in pieces and
   keeps only a few numbers per moment, so a long song costs no more memory than a short one. */
function meterKit() {
  function beatNear(on, low, rate, t0, t1) {
    const a = Math.max(0, Math.round(t0 * rate)), n = Math.min(on.length, Math.round(t1 * rate)) - a; if (n < rate * 12) return null;
    const e = on.subarray(a, a + n), ac = []; let mean = 0; for (const v of e) mean += v; mean /= n; if (!mean) return null;
    const lo = Math.floor(rate * 60 / 190), hi = Math.ceil(rate * 60 / 62);
    for (let L = lo; L <= hi; L++) { let s = 0; for (let i = L; i < n; i++) s += (e[i] - mean) * (e[i - L] - mean); const bpm = 60 * rate / L; ac.push([s / (n - L) * Math.exp(-.5 * (Math.log2(bpm / 118) / .75) ** 2), L]); }
    const peaks = ac.filter((x, i) => i && i < ac.length - 1 && x[0] > ac[i - 1][0] && x[0] >= ac[i + 1][0]).sort((x, y) => y[0] - x[0]).slice(0, 4);
    // Fold the song at each candidate tempo: at the right one, the hits pile up in one place.
    let best = null; const B = 48;
    for (const [w, L] of peaks) for (let per = L * .978; per <= L * 1.022; per += L * .00035) {
      const h = new Float64Array(B); for (let i = 0; i < n; i++) h[Math.floor(i / per % 1 * B)] += e[i];
      let m = 0, at = 0; for (let b = 0; b < B; b++) { const v = h[b] + .6 * (h[(b + 1) % B] + h[(b + B - 1) % B]); if (v > m) { m = v; at = b; } }
      const sharp = m / (mean * n / B * 2.2), sc = sharp * (w / peaks[0][0]) ** .35;
      if (!best || sc > best.sc) { const l = h[(at + B - 1) % B], c = h[at], r = h[(at + 1) % B]; best = { sc, sharp, per, ph: (at + .5 + (r - l) / (2 * Math.max(1e-9, 2 * c - l - r)) * .5) / B * per }; }
    }
    if (!best) return null;
    const bars = [0, 0, 0, 0]; for (let k = 0, x = best.ph; x < n - 3; x += best.per, k++) for (let j = -2; j <= 3; j++) bars[k % 4] += low[a + Math.round(x) + j] || 0;
    const one = bars.indexOf(Math.max(...bars));
    return [Math.round(6000 * rate / best.per) / 100, Math.round((a + best.ph + one * best.per) / rate * 1000), Math.round(best.sharp * 100) / 100]; // tempo, a bar line (ms), how clear the beat is
  }
  return function meter(fs) {
    // Loudness, by ITU-R BS.1770
    let K = Math.tan(Math.PI * 1681.974450955533 / fs), Q = .7071752369554196; const Vh = 10 ** (3.999843853973347 / 20), Vb = Vh ** .4996667741545416; let d = 1 + K / Q + K * K;
    const p = [(Vh + Vb * K / Q + K * K) / d, 2 * (K * K - Vh) / d, (Vh - Vb * K / Q + K * K) / d, 2 * (K * K - 1) / d, (1 - K / Q + K * K) / d];
    K = Math.tan(Math.PI * 38.13547087602444 / fs); Q = .5003270373238773; d = 1 + K / Q + K * K;
    const h1 = 2 * (K * K - 1) / d, h2 = (1 - K / Q + K * K) / d, st = [new Float64Array(6), new Float64Array(6)], step = Math.round(fs / 10), e = []; let acc = 0, cnt = 0;
    // Beats: how much each of three bands jumps, 200 times a second
    const hop = Math.round(fs / 200), k1 = 1 - Math.exp(-2 * Math.PI * 150 / fs), k2 = 1 - Math.exp(-2 * Math.PI * 2500 / fs), on = [], low = [], lv = [];
    let l1 = 0, l2 = 0, m = 0, pl = -9, pm = -9, ph = -9, a = 0, b = 0, c = 0, hc = 0; const f = v => Math.log10(v / hop + 1e-6);
    return {
      push(L, R, n) {
        for (let i = 0; i < n; i++) {
          for (let ch = 0; ch < 2; ch++) {
            const x = ch ? R[i] : L[i], s = st[ch], y = p[0] * x + s[0], z = y + s[2];
            s[0] = p[1] * x - p[3] * y + s[1]; s[1] = p[2] * x - p[4] * y; s[2] = -2 * y - h1 * z + s[3]; s[3] = y - h2 * z; acc += z * z;
          }
          if (++cnt === step) { e.push(acc / step); acc = 0; cnt = 0; }
          const x = (L[i] + R[i]) / 2; l1 += k1 * (x - l1); l2 += k1 * (l1 - l2); m += k2 * (x - m); a += l2 * l2; b += (m - l1) ** 2; c += (x - m) ** 2;
          if (++hc === hop) { lv.push((a + b + c) / hop); const la = f(a), lb = f(b), lc = f(c), j = Math.max(0, la - pl); low.push(j); on.push(j * 1.3 + Math.max(0, lb - pm) + Math.max(0, lc - ph) * .8); pl += .5 * (la - pl); pm += .5 * (lb - pm); ph += .5 * (lc - ph); a = b = c = hc = 0; }
        }
      },
      end() {
        const db = v => -.691 + 10 * Math.log10(v), mean = q => q.reduce((s, v) => s + v, 0) / q.length, bl = []; for (let i = 0; i + 4 <= e.length; i++) bl.push((e[i] + e[i + 1] + e[i + 2] + e[i + 3]) / 4);
        let g = bl.filter(v => db(v) > -70), loud = null; if (g.length) { const rel = db(mean(g)) - 10; g = g.filter(v => db(v) > rel); loud = Math.round(db(mean(g)) * 10) / 10; }
        const n = on.length; if (!n) return { loud, mix: { e: 0 } };
        const rate = fs / hop, O = Float32Array.from(on), W = Float32Array.from(low), srt = Float32Array.from(lv).sort(), gate = (srt[Math.floor(n * .7)] || 1e-9) * 10 ** -2.6; let s = 0, z = n - 1; while (s < z && lv[s] < gate) s++; while (z > s && lv[z] < gate) z--;
        const S = s / rate, E = (z + 1) / rate; return { loud, mix: { s: Math.round(S * 1000), e: Math.round(E * 1000), i: beatNear(O, W, rate, S, Math.min(E, S + 45)), o: beatNear(O, W, rate, Math.max(S, E - 45), E) } };
      }
    };
  };
}
const meterWork = `const meter = (${meterKit})();
onmessage = async ({ data: { id, url, fs, L, R } }) => {
  try {
    if (!url) { const m = meter(fs), N = 65536; for (let i = 0; i < L.length; i += N) m.push(L.subarray(i, i + N), R.subarray(i, i + N), Math.min(N, L.length - i)); return postMessage({ id, out: m.end() }); }
    const r = await fetch(url); if (!r.ok) return postMessage({ id, status: r.status });
    const ch = +r.headers.get('X-Channels'), m = meter(+r.headers.get('X-Rate')), rd = r.body.getReader(); let rest = new Uint8Array(0);
    for (;;) {
      const { done, value } = await rd.read(); if (done) break;
      const b = new Uint8Array(rest.length + value.length); b.set(rest); b.set(value, rest.length);
      const n = Math.floor(b.length / 2 / ch), p = new Int16Array(b.buffer, 0, n * ch), l = new Float32Array(n), q = ch > 1 ? new Float32Array(n) : l;
      for (let i = 0; i < n; i++) { l[i] = p[i * ch] / 32768; if (ch > 1) q[i] = p[i * ch + 1] / 32768; }
      m.push(l, q, n); rest = b.slice(n * ch * 2);
    }
    postMessage({ id, out: m.end() });
  } catch (e) { postMessage({ id, status: -1 }); }
};`;
let worker = null, jobs = 0; const waiting = new Map();
function onWorker(job, move = []) {
  if (!worker) {
    worker = new Worker(URL.createObjectURL(new Blob([meterWork], { type: 'text/javascript' })));
    worker.onmessage = ({ data }) => { waiting.get(data.id)?.(data); waiting.delete(data.id); };
    worker.onerror = () => { for (const f of waiting.values()) f({ status: -1 }); waiting.clear(); worker = null; };
  }
  return new Promise(ok => { const id = ++jobs, t = setTimeout(() => { waiting.delete(id); worker?.terminate(); worker = null; ok({ status: -2 }); }, 120000); waiting.set(id, d => { clearTimeout(t); ok(d); }); worker.postMessage({ ...job, id }, move); });
}
const CLEAR = 1.7;
function planMix(a, b) {
  const x = MIX[a.key], y = MIX[b.key]; if (!SND.auto || tooLong(a) || tooLong(b) || !x || !y || !x.e || !y.e || a.dur < 25000 || b.dur < 25000) return null;
  const o = x.o, i = y.i;
  if (o && i && o[2] >= CLEAR && i[2] >= CLEAR) {
    let r = 0; for (const f of [1, 2, .5]) { const v = o[0] / (i[0] * f); if (Math.abs(v - 1) < Math.abs((r || 9) - 1)) r = v; } // half and double time line up too
    if (r > .925 && r < 1.08) {
      const beat = 60000 / o[0], bars = [2, 4, 8].reduce((m, k) => Math.abs(k * 4 * beat - 9000) < Math.abs(m * 4 * beat - 9000) ? k : m), bar = beat * 4, len = bars * bar, ib = 240000 / i[0];
      const at = o[1] + Math.floor((x.e - len - o[1]) / bar) * bar, from = i[1] + Math.ceil((y.s - 30 - i[1]) / ib) * ib;
      if (at > a.dur * .4 && from < 12000) return { n: b.id, at: Math.round(at), len: Math.round(len), from: Math.max(0, Math.round(from)), rate: Math.round(r * 1e4) / 1e4, beat: 1 };
    }
  }
  const len = 5000; return { n: b.id, at: Math.max(0, x.e - len), len, from: Math.max(0, y.s - 20), rate: 1, beat: 0 }; // no shared beat: skip the silence and blend
}
const nextOf = j => P.q[j + 1] || P.q[0];
function sendPlans() { const out = []; for (let j = Math.max(0, P.i - 1); j < Math.min(P.q.length, P.i + 5); j++) { const m = planMix(P.q[j], nextOf(j)); if (m) out.push({ i: P.q[j].id, m }); } if (out.length) send('mix', JSON.stringify(out)); }
let measuring = false, saveSoon = 0;
const SKIP = new Set(), unread = s => !tooLong(s) && s.dur >= 1000 && !SKIP.has(s.key) && ((SND.even && LOUD[s.key] == null) || (SND.auto && !MIX[s.key]));
// If Runout went down while reading a song, that song is noted here: leave it alone from now on.
function skipCrashed() { const k = local.get('trying', null); if (!k) return; learned(k, null); localStorage.removeItem('trying'); }
function keepLearned() { clearTimeout(saveSoon); saveSoon = 0; Native.own('loudness', JSON.stringify(MINE), ''); Native.own('mix', JSON.stringify(MYMIX), ''); }
function learned(k, out) {
  if (LOUD[k] == null) LOUD[k] = MINE[k] = out?.loud ?? LEVEL; // one that can't be read plays as it is, and isn't tried again and again
  MIX[k] = MYMIX[k] = out?.mix || { e: 0 };
  saveSoon ||= setTimeout(keepLearned, DESK ? 3000 : 10000); // a steady rhythm, so progress is never far behind
}
async function measure(s) {
  local.set('trying', s.key);
  let r = DESK ? await onWorker({ url: `${location.origin}/pcm/${s.id}` }) : { status: 415 };
  if (r.status === 415) try { // nothing here can unpack it piece by piece: let the web view do it whole
    const f = await fetch('/audio/' + s.id); if (!f.ok) r = { status: f.status };
    else { const fs = !DESK || s.dur > 8 * 60000 ? 22050 : 32000, b = await new OfflineAudioContext(2, 1, fs).decodeAudioData(await f.arrayBuffer()), L = b.getChannelData(0).slice(), R = b.numberOfChannels > 1 ? b.getChannelData(1).slice() : L.slice(); r = await onWorker({ fs: b.sampleRate, L, R }, [L.buffer, R.buffer]); }
  } catch { r = { out: null }; }
  localStorage.removeItem('trying');
  if (r.status && r.status !== -2) { SKIP.add(s.key); return; } // gone, or busy: maybe next time
  learned(s.key, r.out);
  send('gain', JSON.stringify({ i: s.id, g: gainFor(s.key) })); if (SND.auto) sendPlans();
}
// What's about to play goes first. A computer then works through the rest; a phone doesn't, to save battery.
async function measureAhead() {
  if (measuring || !(SND.even || SND.auto)) return; measuring = true;
  try {
    for (;;) {
      const s = P.q.slice(Math.max(0, P.i), P.i + 3).find(x => BYID.has(x.id) && unread(x)) || (DESK && SONGS.find(unread));
      if (!s || (!DESK && document.hidden)) break;
      await measure(s);
      const e = $('#evn'); if (e) e.textContent = tr(evenNote()); if ($('#aun')) $('#aun').textContent = tr(autoNote());
      await new Promise(r => setTimeout(r, DESK ? 60 : 400));
    }
  } finally { measuring = false; }
}
const counted = m => { const all = SONGS.filter(s => !tooLong(s) && s.dur >= 1000 && !SKIP.has(s.key)); return [all.filter(s => m[s.key] != null).length, all.length]; };
const evenNote = () => { const [n, all] = counted(LOUD); return !SND.even ? 'Turns loud songs down to match quieter ones.' : n < all && DESK ? `Measured ${n.toLocaleString()} of ${plural(all, 'song')} so far.` : 'Loud songs are turned down to match quieter ones.'; };
const autoNote = () => { const [n, all] = counted(MIX); return n < all && DESK ? `Learned the beat of ${n.toLocaleString()} of ${plural(all, 'song')} so far.` : 'Mixes into the next song on the beat when their tempos are close, and blends them when they aren’t.' + (DESK && all ? ` All ${plural(all, 'song')} learned.` : ''); };
const longNote = () => { const n = SONGS.filter(tooLong).length; return `Longer songs play from start to finish, with no mixing.${n ? ` That’s ${plural(n, 'song')} right now.` : ''}`; };
const SPACES = { off: ['Off', 'Songs as they were made.'], room: ['In the room', 'Like good speakers in front of you, instead of inside your head.'], wide: ['Wide', 'Opens the song out to your sides.'], orbit: ['Orbit', 'The song slowly circles your head, once every 10 seconds.'] };
const spaceUI = () => `<div class="pills seg" role="group" aria-label="3D sound">${Object.entries(SPACES).map(([k, [n]]) => `<button class="pill ${(SND.space || 'off') === k ? 'on' : ''}" aria-pressed="${(SND.space || 'off') === k}" data-act="space" data-m="${k}">${n}</button>`).join('')}</div><p class="mute nt">${SPACES[SND.space || 'off'][1]}${SND.space && SND.space !== 'off' ? ' Use headphones.' : ''}</p>`;
const betweenUI = () => `<div class="pills seg" role="group" aria-label="Between songs">${[['off', 'Nothing'], ['fade', 'Crossfade'], ['auto', 'Automix']].map(([k, n]) => `<button class="pill ${SND.mode === k ? 'on' : ''}" aria-pressed="${SND.mode === k}" data-act="between" data-m="${k}">${n}</button>`).join('')}</div>${SND.mode === 'fade' ? `<div class="set"><label for="fade">Length<span id="fadev">${fadeText()}</span></label><input type="range" id="fade" min="1" max="12" step="1" value="${SND.fade / 1000}" style="--v:${(SND.fade / 1000 - 1) / .11}%"><p class="mute">Fades the end of each song into the start of the next.</p></div>` : SND.mode === 'auto' ? `<p class="mute nt" id="aun">${autoNote()}</p>` : '<p class="mute nt">Each song ends before the next one starts.</p>'}${SND.mode === 'off' ? '' : `<div class="set"><label for="long">Longest song to mix<span id="longv">${SND.long} min</span></label><input type="range" id="long" min="3" max="30" step="1" value="${SND.long}" style="--v:${(SND.long - 3) / .27}%"><p class="mute" id="longn">${longNote()}</p></div><label class="ck"><input type="checkbox" data-snd="seam" ${SND.seam ? 'checked' : ''}><span>Play albums straight through<small class="mute">No mixing between songs that follow each other on an album.</small></span></label>`}`;
const shared = async dir => { try { return await (await fetch('/api/shared/' + dir)).json(); } catch { return []; } };
async function loadLoudness() { for (const [n, t] of await shared('loudness')) try { const o = JSON.parse(t); if (n === ME + '.json') Object.assign(MINE, o); for (const k in o) LOUD[k] ??= o[k]; } catch {}
  for (const [n, t] of await shared('mix')) try { const o = JSON.parse(t); if (n === ME + '.json') Object.assign(MYMIX, o); for (const k in o) MIX[k] ??= o[k]; } catch {}
  if (SND.auto && booted) sendPlans(); }

/* ---------- picking up where another device left off ---------- */
let OFFER = null;
async function findOffer() {
  let best = null, mine = 0;
  for (const [n, t] of await shared('now')) try { const o = JSON.parse(t); if (n === ME + '.json') mine = o.t; else if (!best || o.t > best.t) best = o; } catch {}
  const had = OFFER?.t; OFFER = null;
  if (best && best.t > mine && best.t > local.get('offerDone', 0) && Date.now() - best.t < 7 * 864e5 && !P.playing) { const q = best.q.map(k => BYKEY.get(k)).filter(s => s && !s.hid); if (q.length && q[0].key === best.q[0]) OFFER = { ...best, songs: q }; }
  if (OFFER?.t !== had && route().go === 'home') render();
  pushWidget();
}
const offerCard = () => { if (!OFFER || P.playing) return ''; const s = OFFER.songs[0]; return `<div class="offer">${cover(coverOf(s), s.al?.name || s.title)}<button class="tx" data-act="offer"><b class="cut">${esc(s.title)}</b><small class="cut">Continue from ${esc(OFFER.label)}${OFFER.pos > 5000 ? ' at ' + clock(OFFER.pos) : ''}</small></button><button class="ib" data-act="offer" aria-label="Continue">${ico('play')}</button><button class="ib" data-act="offer-no" aria-label="Dismiss">${ico('x')}</button></div>`; };

/* ---------- searching lyrics ---------- */
let WORDS = null, wordsBusy = false;
function sha1(str) {
  const b = new TextEncoder().encode(str), n = b.length, w = new Uint32Array(((n + 8 >> 6) + 1) * 16), rot = (x, c) => x << c | x >>> 32 - c; let h = [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476, 0xc3d2e1f0];
  for (let i = 0; i < n; i++) w[i >> 2] |= b[i] << 24 - i % 4 * 8; w[n >> 2] |= 0x80 << 24 - n % 4 * 8; w[w.length - 1] = n * 8;
  for (let i = 0; i < w.length; i += 16) { const x = new Int32Array(80); let [a, c, d, e, f] = h; for (let j = 0; j < 80; j++) { x[j] = j < 16 ? w[i + j] : rot(x[j - 3] ^ x[j - 8] ^ x[j - 14] ^ x[j - 16], 1); const t = rot(a, 5) + f + x[j] + (j < 20 ? (c & d | ~c & e) + 0x5a827999 : j < 40 ? (c ^ d ^ e) + 0x6ed9eba1 : j < 60 ? (c & d | c & e | d & e) + 0x8f1bbcdc : (c ^ d ^ e) + 0xca62c1d6) | 0; f = e; e = d; d = rot(c, 30); c = a; a = t; } h = [h[0] + a | 0, h[1] + c | 0, h[2] + d | 0, h[3] + e | 0, h[4] + f | 0]; }
  return h.map(v => (v >>> 0).toString(16).padStart(8, '0')).join('');
}
const spoken = s => ' ' + norm(s).replace(/['’`]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim() + ' ';
async function loadWords() {
  if (wordsBusy) return; wordsBusy = true;
  const by = new Map([...BYKEY.values()].map(s => [sha1(s.key).slice(0, 16) + '.json', s.key])), out = [];
  for (const [n, t] of await shared('lyrics')) { const k = by.get(n); if (!k) continue; try { const o = JSON.parse(t), L = o.synced ? timed(o.synced) : []; out.push({ k, lines: (L.length ? L : (o.plain || '').split(/\r?\n/).map(s => ({ s }))).filter(l => l.s).map(l => ({ ...l, n: spoken(l.s) })) }); } catch {} }
  WORDS = out; wordsBusy = false;
  if (route().go === 'search' && query) { $('#found').innerHTML = found(); mark(); }
}
function inLyrics(skip) {
  const q = spoken(query).trim(); if (q.length < 4 || !(q.includes(' ') || q.length > 5)) return '';
  if (!WORDS) { loadWords(); return ''; }
  const hits = [];
  for (const w of WORDS) {
    const s = BYKEY.get(w.k); if (!s || s.hid) continue;
    let at = w.lines.findIndex(l => l.n.includes(' ' + q)), sure = 0;
    if (at < 0) { at = w.lines.findIndex((l, i) => (l.n + (w.lines[i + 1]?.n.slice(1) || '')).includes(' ' + q)); sure = 1; } // running over a line break
    if (at < 0 && q.includes(' ')) { const ws = q.split(' '); at = w.lines.findIndex(l => ws.every(x => l.n.includes(' ' + x))); sure = 2; }
    if (at >= 0) hits.push({ s, l: w.lines[at], sure });
  }
  hits.sort((a, b) => a.sure - b.sure || plays(b.s.key) - plays(a.s.key)); LYH = hits.slice(0, 25);
  return LYH.length ? `<div class="sec"><h2>In the lyrics</h2></div>` + LYH.map(({ s, l }, i) => `<div class="row" data-id="${s.id}">${cover(coverOf(s), s.al?.name || s.title)}<button class="tx" data-act="lyric-hit" data-i="${i}"><span class="cut">“${esc(l.s)}”</span><small class="cut">${esc(s.title)} by ${esc(s.artist)}</small></button></div>`).join('') : '';
}
let LYH = [];

/* ---------- pulling a record ---------- */
let pulled = [];
function pull() {
  const als = shownAlbums().map(a => ({ a, t: Math.max(...a.songs.map(s => lastPlay(s.key))) })), from = als.filter(x => !pulled.includes(x.a.k));
  if (!from.length) { if (!als.length) return; pulled = als.length > 1 ? pulled.slice(-1) : []; return pull(); } // been through them all: start over, but not with the same one
  from.sort((x, y) => x.t - y.t); // longest unplayed first, then luck
  const { a, t } = from[Math.floor(Math.random() ** 1.6 * Math.max(1, Math.ceil(from.length * .5)))]; pulled.push(a.k);
  const days = Math.floor((Date.now() - t) / 864e5), ago = !t ? 'You haven’t played this one yet' : days < 1 ? 'Last played today' : days < 60 ? `Last played ${plural(days, 'day')} ago` : days < 700 ? `Last played ${Math.round(days / 30)} months ago` : `Last played ${Math.round(days / 365)} years ago`;
  const side = mix(shownAlbums().filter(x => x !== a)).slice(0, 10), sp = x => `<span class="spine" style="${albumVars(x)};--w:${thick(x)}px;--h:${180 + hash(x.k) % 4 * 6}px"></span>`;
  sheet(`<div class="pull"><div class="pshelf" aria-hidden="true"><div>${side.slice(0, 5).map(sp).join('')}</div><i></i><div>${side.slice(5).map(sp).join('')}</div></div><div class="pcv">${cover(a.cover, a.name).replace('loading="lazy" ', '')}</div><h2>${esc(a.name)}</h2><p>${esc(a.artist)}</p><p class="mute">${ago}</p><div class="two"><button class="btn" data-act="pull">Pull another</button><button class="btn main" data-act="pull-play" data-ref="${esc('album:' + a.k)}">${ico('play')}Play</button></div><button class="btn wide" data-act="open" data-to="${esc('album:' + a.k)}">See the album</button></div>`, 'pull');
}

/* ---------- pages ---------- */
const PAGES = {}; let stack = [{ go: 'home' }]; const scrolls = new Map();
const route = () => stack.at(-1);
const isTab = r => ['home', 'search', 'library'].includes(r.go);
function go(name, arg) {
  closeSheet(); closeNow(); ordering = null;
  const r = { go: name, arg };
  if (isTab(r)) stack = name === 'home' ? [r] : [{ go: 'home' }, r];
  else if (route().go === name && route().arg === arg) return; else { route().y = $('#view').scrollTop; stack.push(r); }
  render(); $('#view').scrollTop = 0;
}
function back() { if (!$('#alm').hidden) return true; if (!$('#viz').hidden && $('#sheet').hidden) return VIZ.shut(); if (!$('#sheet').hidden) { closeSheet(); return true; } if (!$('#rec').hidden) { closeRecord(); return true; } if (!$('#now').hidden) { closeNow(); return true; } if (ordering) { ordering = null; render(); return true; } if (stack.length < 2) return false; stack.pop(); render(); $('#view').scrollTop = route().y || 0; return true; }
function render() {
  const v = $('#view'), r = route(), y = v.scrollTop;
  document.querySelectorAll('#tabs button').forEach(b => { const on = b.dataset.go === stack.filter(isTab).at(-1).go; b.classList.toggle('on', on); on ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'); });
  ROWS = {};
  v.innerHTML = denied ? welcome() : PAGES[r.go](r.arg) ?? missing();
  v.scrollTop = y; v.onscroll = () => v.classList.toggle('stuck', v.scrollTop > 200); v.onscroll();
  const on = v.querySelector('.pills .on'), row = on?.parentElement; if (row && row.scrollWidth > row.clientWidth) row.scrollLeft = on.offsetLeft - (row.clientWidth - on.offsetWidth) / 2;
  sideLists(); mark(); recolor();
}
function sideLists() {
  const e = $('#sidelists'), r = route(); if (!e) return;
  e.innerHTML = `<button class="sl ${r.go === 'liked' ? 'on' : ''}" data-act="go" data-go="liked" title="Liked songs">${heartCover}<span class="cut">Liked songs</span></button>` + lists().map(l => `<button class="sl ${r.go === 'list' && r.arg === l.id ? 'on' : ''}" data-act="go" data-go="list" data-arg="${esc(l.id)}" data-list="${esc(l.id)}" title="${esc(l.name)}">${listCover(l)}<span class="cut">${esc(l.name)}</span></button>`).join('');
}
const missing = () => sub('') + `<div class="empty"><h2>No longer here</h2><p>These files were moved, renamed or deleted.</p></div>`;
const sub = (t, right = '') => `<div class="top sub"><button class="ib" data-act="back" aria-label="Back">${ico('back')}</button><span class="cut">${esc(t)}</span>${right}</div>`;

let ROWS = {}; // list id -> {songs, from}
/* Explicit or clean: a choice made here, else what the file says, else what its name says. No label means nobody has said. */
const said = t => { const m = /[([]\s*(explicit|clean|edited|censored)(?:\s+(?:version|edit|album|lyrics|audio))?\s*[)\]]/i.exec(t || ''); return m ? (/^ex/i.test(m[1]) ? 'E' : 'C') : ''; };
const exb = s => s?.ex && local.get('labels', true) ? `<i class="ex" role="img" aria-label="${s.ex === 'E' ? 'Explicit' : 'Clean'}" title="${s.ex === 'E' ? 'Explicit' : 'Clean'}">${s.ex}</i>` : '';
function rows(id, songs, from, o = {}) {
  ROWS[id] = { songs, from };
  return `<div class="rows" ${o.sort ? `data-sort="${id}"` : ''}>` + songs.map((s, i) => (o.heads?.[i] ? `<div class="disc">${o.heads[i]}</div>` : '') + songRow(s, i, id, o)).join('') + '</div>';
}
const songRow = (s, i, id, o = {}) => `<div class="row ${s.hid ? 'hid' : ''}" data-id="${s.id}">${o.num ? `<span class="n">${o.sort && s.disc > 1 ? s.disc + '.' : ''}${s.track || i + 1}</span>` : cover(coverOf(s), s.al?.name || s.title)}<button class="tx" data-act="row" data-l="${id}" data-i="${i}"><span class="cut">${esc(s.title)}</span><small class="cut">${s.hid ? 'Hidden. ' : ''}${noted(s.key) ? `<svg class="h nn" aria-label="Has a note"><use href="#i-pen"/></svg>` : ''}${liked(s.key) ? `<svg class="h" aria-label="Liked"><use href="#i-heart"/></svg>` : ''}${exb(s)}${esc(o.sub ? o.sub(s) : s.artist)}</small></button>${DESK && id !== 'queue' && id !== 'cur' ? `${o.num ? '' : s.al ? `<button class="col cut" data-act="go" data-go="album" data-arg="${esc(s.al.k)}">${esc(s.album)}</button>` : '<span class="col"></span>'}<span class="len">${clock(s.dur)}</span>` : ''}<button class="ib" data-act="song" data-l="${id}" data-i="${i}" aria-label="More for ${esc(s.title)}">${ico('more')}</button>${o.sort ? `<span class="ib grip" data-grip>${ico('grip')}</span>` : ''}</div>`;
const albumCard = (al, year) => `<button class="al" data-act="go" data-go="album" data-arg="${esc(al.k)}">${cover(al.cover, al.name)}<span class="nm cut">${esc(al.name)}</span><small class="cut">${esc(year ? al.year || al.artist : al.artist)}</small></button>`;
// How a record stands on the shelf: books are as thick as the album is long, sleeves are slim and tall, CD and cassette cases all alike.
const thick = (al, look) => FORMS.has(look) ? FORMS.spine(look)[1] : look === 'vinyl' ? Math.round(Math.min(40, Math.max(28, 22 + al.dur / 60000 * .2))) : look === 'cd' ? (al.dur > 80 * 60000 ? 46 : 32) : look === 'cassette' ? 30 : Math.round(Math.min(58, Math.max(32, 20 + al.dur / 60000 * .42)));
const tall = (al, look) => FORMS.has(look) ? FORMS.spine(look)[2] : look === 'vinyl' ? 212 : look === 'cd' ? 164 : look === 'cassette' ? 146 : 180 + hash(al.k) % 4 * 6;
const shelfLook = () => LOOK.lib === 'covers' ? 'books' : LOOK.lib;
const spine = (al, look) => `<button class="spine sp-${FORMS.has(look) ? FORMS.spine(look)[0] + ' on-' + look : look}" ${look === 'cassette' ? `data-len="${al.dur > 90 * 60000 ? 120 : al.dur > 60 * 60000 ? 90 : 60}"` : ''} data-act="go" data-go="album" data-arg="${esc(al.k)}" ${al.color ? '' : `data-paint="${al.cover}" data-name="${esc(al.name)}"`} style="${albumVars(al)};--w:${thick(al, look)}px;--h:${tall(al, look)}px" aria-label="${esc(al.name)} by ${esc(al.artist)}"><span><b>${esc(al.name)}</b><small>${esc(al.artist)}</small></span></button>`;
function shelves(als, look) {
  const room = $('#view').clientWidth - (DESK ? 64 : 36); let out = '', line = [], w = 0;
  const flush = () => { out += `<div class="shelf">${line.map(a => spine(a, look)).join('')}</div>`; line = []; w = 0; };
  for (const al of als) { const t = thick(al, look) + 2; if (w + t > room && line.length) flush(); line.push(al); w += t; }
  if (line.length) flush();
  return out;
}

const spineRow = () => `<div class="shelf" aria-hidden="true">${[44, 32, 38, 54, 32, 46, 36].map((w, i) => `<span class="spine" style="--w:${w}px;--h:${230 - i % 3 * 14}px;--c:${INKS[i][0]}"></span>`).join('')}</div>`;
const welcome = () => DESK ? `<div class="welcome">${spineRow()}<h1>Where should your music live?</h1><p class="mute">Runout plays everything in one folder. To share it with your phone, use a folder that holds only music for Runout, not your ${DESK.win ? 'iTunes' : 'Apple Music'} library.</p><button class="btn main" data-act="folder" data-how="suggested">Use ${esc(DESK.suggest)}</button><button class="btn" data-act="folder" data-how="choose">${ico('folder')}Choose another folder</button></div>` : `<div class="welcome">${spineRow()}<h1>Your music, already on your phone</h1><p class="mute">Runout plays the audio files you keep in Music and Download. It needs permission to read them. Nothing leaves your phone.</p><button class="btn main" data-act="allow">Allow access</button><button class="btn" data-act="settings-app" ${asked ? '' : 'hidden'}>Open phone settings</button></div>`;
let asked = false;
const otherFolder = c => DESK.other ? `<button class="${c}" data-act="folder" data-how="suggested">${ico('folder')}Use ${esc(DESK.suggest)}</button>` : '';
// iPhone apps can only see their own folder, or one that's been handed to them.
const appleFolder = () => `<button class="op" data-act="add-music">${ico('plus')}Add music</button><div class="disc">Music folder</div><p style="padding:0 var(--pad) 6px" class="mute">${APPLE.own ? `In the Files app: On My ${APPLE.ipad ? 'iPad' : 'iPhone'}, then Runout. Copy whole albums there.` : `${esc(APPLE.folder)}, from another app.`}</p><button class="op" data-act="apple-folder">${ico('folder')}Use a folder from another app</button>${APPLE.own ? '' : `<button class="op" data-act="apple-own">${ico('lib')}Use Runout’s own folder</button>`}`;
const noMusic = () => APPLE ? `<div class="empty"><h2>No music yet</h2><p>Pick songs from the Files app. For whole albums, copy their folders in Files to On My ${APPLE.ipad ? 'iPad' : 'iPhone'}, then Runout. MP3, M4A, FLAC and WAV all work.</p><button class="btn main" data-act="add-music">${ico('plus')}Add music</button><button class="btn" data-act="rescan">Look again</button></div>` : DESK ? `<div class="empty"><h2>No music found yet</h2><p>Put albums in ${esc(DESK.folder)}, or let your phone sync them there. They show up here within a few seconds.</p><button class="btn main" data-act="show-folder">${ico('folder')}Open the folder</button>${otherFolder('btn')}<button class="btn" data-act="folder" data-how="choose">Choose another folder</button></div>` : `<div class="empty"><h2>No music found yet</h2><p>Copy albums into your phone’s ${ONLY ? MF() : 'Music'} folder, by USB cable or any file app. MP3, M4A, FLAC, OGG, Opus and WAV all work. Then look again.</p><button class="btn main" data-act="rescan">Look again</button></div>`;

/** Songs you've played, but not for two weeks or more, then ones you never have. The pick changes once a day, and leans toward songs you like. */
const WHILE = 14 * 864e5;
function forgotten() {
  const now = Date.now(), day = new Date().toDateString(), old = [], never = [];
  const luck = (s, w) => Math.pow((hash(day + s.key) % 9973 + 1) / 9974, 1 / w);
  for (const s of SONGS) { const t = lastPlay(s.key); if (!t) never.push([luck(s, liked(s.key) ? 3 : 1), s]); else if (now - t > WHILE) old.push([luck(s, 1 + Math.min(plays(s.key), 12) / 3 + (liked(s.key) ? 3 : 0)), s]); }
  const pick = L => L.sort((a, b) => b[0] - a[0]).map(x => x[1]);
  return [...pick(old), ...pick(never)].slice(0, 8);
}
const agoText = s => { const t = lastPlay(s.key); if (!t) return tr('not played yet'); const d = Math.floor((Date.now() - t) / 864e5); return tr('last played ' + (d < 60 ? plural(Math.floor(d / 7), 'week') : d < 730 ? plural(Math.floor(d / 30.4), 'month') : plural(Math.floor(d / 365), 'year')) + ' ago'); };
PAGES.home = () => {
  const head = `<div class="top"><h1>${DESK ? 'Home' : 'Runout'}</h1><button class="ib" data-act="settings" aria-label="Settings">${ico('gear')}</button></div>`;
  if (!SONGS.length) return head + noMusic();
  const rec = local.get('recent', []).map(r => { const x = target(r.go); return x && `<button class="tile" data-act="open" data-to="${esc(r.go)}">${x.cover}<span>${esc(x.name)}</span></button>`; }).filter(Boolean).slice(0, 6);
  const top = SONGS.map(s => [plays(s.key), s]).filter(x => x[0] > 0).sort((a, b) => b[0] - a[0]).slice(0, 8).map(x => x[1]);
  const fresh = shownAlbums().sort((a, b) => b.added - a.added).slice(0, 24), old = forgotten();
  warm(fresh);
  return head + UPDATE.card() + offerCard()
    + (rec.length ? `<div class="tiles">${rec.join('')}</div>` : '')
    + `<div style="padding:${rec.length ? 16 : 0}px var(--pad) 0"><button class="btn main wide" data-act="shuffle-all">${ico('shuffle')}Shuffle all ${plural(SONGS.length, 'song')}</button>${DESK ? `<button class="btn" data-act="go" data-go="fix" style="margin-left:10px">${ico('wand')}Find titles, covers and lyrics</button>` : ''}</div>`
    + (fresh.length ? `<div class="sec"><h2>New on the shelf</h2><button class="btn" data-act="pull">Pull a record</button></div><div class="shelf scroll">${fresh.map(a => spine(a, shelfLook())).join('')}</div>` : '')
    + (old.length ? `<div class="sec"><h2>Haven’t played in a while</h2></div>` + rows('while', old, { name: 'Haven’t played in a while' }, { sub: s => `${s.artist}, ${agoText(s)}` }) : '')
    + (top.length ? `<div class="sec"><h2>Most played</h2></div>` + rows('top', top, { name: 'Most played' }) : '');
};

/** A place that can be opened or played: "album:key", "artist:key", "list:id", "liked:" */
function target(ref) {
  const at = ref.indexOf(':'), kind = ref.slice(0, at), arg = ref.slice(at + 1);
  if (kind === 'album') { const a = ALBUMS.get(arg); return a && { kind, arg, name: a.name, cover: cover(a.cover, a.name), songs: a.songs }; }
  if (kind === 'artist') { const a = ARTISTS.get(arg); return a && { kind, arg, name: a.name, cover: cover(a.cover, a.name, 'round'), songs: a.songs }; }
  if (kind === 'genre') { const g = GENRES.get(arg); return g && { kind, arg, name: g.name, cover: quad(g.songs, g.name), songs: g.songs }; }
  if (kind === 'list') { const l = DB.lists[arg]; return l && !l.del && { kind, arg, name: l.name, cover: listCover(l), songs: listSongs(l) }; }
  if (kind === 'liked') return { kind, arg, name: 'Liked songs', cover: heartCover, songs: likedSongs() };
}
const heartCover = `<span class="cv heart">${ico('heart')}</span>`;
const likedSongs = () => SONGS.filter(s => liked(s.key)).sort((a, b) => DB.likes[b.key].u - DB.likes[a.key].u);
const listSongs = l => l.smart ? SMART.songs(l) : l.items.map(k => BYKEY.get(k)).filter(Boolean);
const listCover = l => quad(listSongs(l), l.name);
function quad(songs, name) {
  const cs = [...new Map(songs.map(s => [coverOf(s), s])).entries()];
  if (cs.length < 4) return cs.length ? cover(cs[0][0], cs[0][1].al?.name || cs[0][1].title) : `<span class="cv" style="${vars('', name)}"><i></i><b>${esc(name)}</b></span>`;
  return `<span class="cv quad">${cs.slice(0, 4).map(([c, s]) => cover(c, s.al?.name || s.title)).join('')}</span>`;
}

PAGES.search = () => `<div class="top"><h1>Search</h1></div><div class="find">${ico('search')}<input id="q" type="text" enterkeyhint="search" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Songs, albums, artists, lyrics" aria-label="Search your music" value="${esc(query)}"><button class="ib" data-act="clear" aria-label="Clear search" ${query ? '' : 'hidden'}>${ico('x')}</button></div><div id="found">${found()}</div>`;
let query = '';
function found() {
  const ws = norm(query).split(/\s+/).filter(Boolean);
  if (!ws.length) return `<div class="empty"><p>Type a song, an artist, part of an album name, or a line from the lyrics.</p></div>`;
  const hit = t => ws.every(w => t.includes(w)), first = t => t.startsWith(ws[0]) ? 0 : 1;
  const rank = (a, f) => a.sort((x, y) => first(norm(f(x))) - first(norm(f(y))));
  const ar = rank([...ARTISTS.values()].filter(x => hit(x.k)), x => x.name).slice(0, 8);
  const al = rank(shownAlbums().filter(x => hit(norm(x.name + ' ' + x.artist))), x => x.name).slice(0, 12);
  const pl = lists().filter(l => hit(norm(l.name))), ge = [...GENRES.values()].filter(g => hit(norm(g.name))).sort((a, b) => b.songs.length - a.songs.length).slice(0, 3);
  const ly = inLyrics(), pt = inParts(hit);
  const so = rank(SONGS.filter(s => hit(s.find)), s => s.title).slice(0, 60);
  if (!ar.length && !al.length && !pl.length && !ge.length && !so.length && !ly && !pt) return `<div class="empty"><h2>Nothing matches “${esc(query)}”</h2><p>Check the spelling, or try one word.</p></div>`;
  return (ar.length ? ar.slice(0, 3).map(artistRow).join('') : '') + ge.map(genreRow).join('') + pl.map(listRow).join('')
    + (so.length ? `<div class="sec"><h2>Songs</h2></div>` + rows('found', so, { name: 'Search' }) : '') + pt + (so.length > 5 ? '' : ly)
    + (al.length ? `<div class="sec"><h2>Albums</h2></div><div class="hs">${al.map(a => albumCard(a)).join('')}</div>` : '') + (so.length > 5 ? ly : '');
}
const artistRow = x => `<button class="row" data-act="go" data-go="artist" data-arg="${esc(x.k)}">${cover(x.cover, x.name, 'round')}<span class="tx"><span class="cut">${esc(x.name)}</span><small class="cut">${[x.albums.length && plural(x.albums.length, 'album'), plural(x.songs.length, 'song')].filter(Boolean).join(', ')}</small></span></button>`;
const genreRow = g => `<button class="row" data-act="go" data-go="genre" data-arg="${esc(g.k)}">${quad(g.songs, g.name)}<span class="tx"><span class="cut">${esc(g.name)}</span><small>${plural(g.songs.length, 'song')}</small></span></button>`;
const listRow = l => `<button class="row" data-act="go" data-go="list" data-arg="${esc(l.id)}">${listCover(l)}<span class="tx"><span class="cut">${esc(l.name)}</span><small>${l.smart ? 'Smart playlist, ' : ''}${plural(listSongs(l).length, 'song')}</small></span></button>`;

// Around the color wheel from red, then the greys from light to dark.
function rainbow(al) {
  const [r, g, b] = rgb(albumPaint(al)[0]).map(v => v / 255), M = Math.max(r, g, b), d = M - Math.min(r, g, b);
  if (d < .09 || M < .13) return 1000 - M * 100;
  const h = ((M === r ? (g - b) / d : M === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60 + 375) % 360; return h + M / 10;
}
const SORTS = {
  albums: { artist: ['Artist', (a, b) => byName(x => x.artist)(a, b) || a.year - b.year], name: ['Title', byName(x => x.name)], added: ['Recently added', (a, b) => b.added - a.added], year: ['Year', (a, b) => b.year - a.year], color: ['Color', (a, b) => rainbow(a) - rainbow(b)] },
  songs: { title: ['Title', byName(x => x.title)], artist: ['Artist', (a, b) => byName(x => x.artist)(a, b) || coll.compare(a.album, b.album) || a.track - b.track], added: ['Recently added', (a, b) => b.added - a.added], plays: ['Most played', (a, b) => plays(b.key) - plays(a.key)] },
  artists: { name: ['Name', byName(x => x.name)], songs: ['Most songs', (a, b) => b.songs.length - a.songs.length] },
  genres: { songs: ['Most songs', (a, b) => b.songs.length - a.songs.length || byName(x => x.name)(a, b)], name: ['Name', byName(x => x.name)] }
};
const sorting = t => { const k = local.get('sort-' + t, Object.keys(SORTS[t])[0]); return SORTS[t][k] ? k : Object.keys(SORTS[t])[0]; };
PAGES.library = () => {
  const tab = local.get('tab', 'albums'), T = { playlists: 'Playlists', albums: 'Albums', artists: 'Artists', songs: 'Songs', genres: 'Genres' };
  let h = `<div class="top"><h1>Library</h1><button class="ib" data-act="new-list" aria-label="New playlist">${ico('plus')}</button></div><div class="pills">${Object.entries(T).map(([k, n]) => `<button class="pill ${k === tab ? 'on' : ''}" aria-pressed="${k === tab}" data-act="tab" data-t="${k}">${n}</button>`).join('')}</div>`;
  if (tab === 'playlists') return h + `<button class="row" data-act="go" data-go="liked">${heartCover}<span class="tx"><span>Liked songs</span><small>${plural(likedSongs().length, 'song')}</small></span></button>` + lists().map(listRow).join('') + `<div style="padding:16px var(--pad)"><button class="btn" data-act="new-list">${ico('plus')}New playlist</button> <button class="btn" data-act="new-smart">${ico('bolt')}New smart playlist</button> <button class="btn" data-act="take">${ico('send')}Add from a friend</button></div>`;
  if (!SONGS.length) return h + noMusic();
  const k = sorting(tab), sp = LOOK.lib !== 'covers', n = tab === 'albums' ? shownAlbums().length : tab === 'artists' ? ARTISTS.size : tab === 'genres' ? GENRES.size : SONGS.length;
  h += `<div class="bar"><button class="sort" data-act="sort" data-t="${tab}" aria-label="Sort by ${SORTS[tab][k][0]}">${SORTS[tab][k][0]}${ico('down')}</button><span style="flex:1;text-align:right;padding-right:10px">${plural(n, tab.slice(0, -1))}</span>${tab === 'albums' ? `<button class="ib" data-act="look-lib" aria-label="Show albums as ${LOOKS[LOOK.lib][0].toLowerCase()}. Change">${ico(LOOKS[LOOK.lib][1])}</button>` : tab === 'songs' ? `<button class="ib" data-act="shuffle-all" aria-label="Shuffle all songs">${ico('shuffle')}</button>` : ''}</div>`;
  if (tab === 'albums') { if (k === 'color' && !warming && shownAlbums().some(x => !colors[x.cover] && !bad.has(x.cover))) warm(shownAlbums()).then(() => route().go === 'library' && render()); const a = shownAlbums().sort(SORTS.albums[k][1]); if (!a.length) return h + `<div class="empty"><p>None of your songs name an album. Open a song’s menu and choose Edit details to add one.</p></div>`; warm(a); return h + (sp ? shelves(a, LOOK.lib) : `<div class="grid">${a.map(x => albumCard(x)).join('')}</div>`); }
  if (tab === 'genres') { const none = SONGS.filter(s => !s.genres.length).length; return h + [...GENRES.values()].sort(SORTS.genres[k][1]).map(genreRow).join('') + (none ? `<div class="empty"><p>${none === SONGS.length ? 'None of your songs name a genre yet.' : `${plural(none, 'song')} ${none === 1 ? 'has' : 'have'} no genre yet.`} Runout can look ${none === 1 ? 'it' : 'them'} up.</p><button class="btn main" data-act="genre-go">${ico('wand')}Find genres</button></div>` : ''); }
  if (tab === 'artists') return h + photoBar() + [...ARTISTS.values()].sort(SORTS.artists[k][1]).map(artistRow).join('');
  const hid = hiddenSongs().length;
  return h + rows('all', SONGS.slice().sort(SORTS.songs[k][1]), { name: 'All songs' }) + (hid ? `<div style="padding:16px var(--pad)"><button class="btn" data-act="go" data-go="hidden">${ico('hide')}${plural(hid, 'hidden song')}</button></div>` : '');
};

function hero(ref, x, info, more, tint, own) {
  return `<div class="hero" ${tint && !own ? `data-paint="${tint}" data-name="${esc(x.name)}"` : ''} style="--c:${THEME.wash(own || (tint) ? own || paint(tint, x.name)[0] : '#2f7f86')}">${x.cover}<div class="hd"><h1>${esc(x.name)}</h1>${info}</div><div class="acts">${more}<span class="sp"></span><button class="ib" data-act="shuffle" data-ref="${esc(ref)}" aria-label="Shuffle">${ico('shuffle')}</button><button class="go" data-act="play" data-ref="${esc(ref)}" aria-label="Play">${ico('play')}</button></div></div>`;
}
PAGES.album = k => {
  const a = ALBUMS.get(k); if (!a) return;
  const ref = 'album:' + k, discs = new Set(a.songs.map(s => s.disc)).size > 1, heads = {};
  const sorting = ordering === k, gone = a.songs.filter(s => s.hid).length;
  if (discs && !sorting) a.songs.forEach((s, i) => { if (!i || a.songs[i - 1].disc !== s.disc) heads[i] = 'Disc ' + s.disc; });
  const who = ARTISTS.get(norm(people(a.artist)[0] || ''));
  return sub(a.name) + hero(ref, target(ref), (who ? `<button data-act="go" data-go="artist" data-arg="${esc(who.k)}">${esc(a.artist)}</button>` : `<b>${esc(a.artist)}</b>`) + `<p class="mute">${[esc(GENRES.get(albumGenre(a))?.name || ''), a.year || '', plural(a.songs.length, 'song'), length(a.dur), gone && gone + ' hidden'].filter(Boolean).join(', ')}</p>`,
    `<button class="ib" data-act="menu" data-ref="${esc(ref)}" aria-label="More for this album">${ico('more')}</button>`, a.cover, a.color) + noteBlock('a:' + k) + (sorting ? `<div class="obar"><span>Drag songs into the order you want.</span><button class="btn main" data-act="order-done">Done</button></div>` : '') + rows('album', a.songs, { name: a.name, go: ref }, { num: true, heads, sort: sorting }) + (sorting ? '' : a.songs.map(partList).join(''));
};
let ordering = null;
const hiddenSongs = () => [...BYKEY.values()].filter(s => s.hid).sort(byName(s => s.title));
PAGES.hidden = () => {
  const all = hiddenSongs();
  return sub('Hidden songs') + `<div style="height:62px"></div><div class="empty" style="padding-top:0"><h1>Hidden songs</h1><p>${all.length ? 'These don’t play or show up in your library until you unhide them.' : 'Nothing is hidden. To hide a song, open its menu and choose Hide.'}</p>${all.length > 1 ? `<button class="btn" data-act="unhide-all">Unhide all</button>` : ''}</div>` + rows('hidden', all, { name: 'Hidden songs' }, { sub: s => [s.artist, s.album].filter(Boolean).join(', ') });
};
PAGES.artist = k => {
  const x = ARTISTS.get(k); if (!x) return;
  const ref = 'artist:' + k, top = x.songs.slice().sort((a, b) => plays(b.key) - plays(a.key) || byName(s => s.title)(a, b));
  return sub(x.name) + hero(ref, target(ref), `<p class="mute">${plural(x.songs.length, 'song')}</p>`, `<button class="ib" data-act="menu" data-ref="${esc(ref)}" aria-label="More for this artist">${ico('more')}</button><button class="ib" data-act="photos" data-k="${esc(k)}" aria-label="Choose photo">${ico('img')}</button>`, x.cover)
    + (x.albums.length ? `<div class="sec"><h2>Albums</h2></div><div class="hs">${x.albums.map(a => albumCard(a, true)).join('')}</div>` : '') + `<div class="sec"><h2>Songs</h2></div>` + rows('artist', top, { name: x.name, go: ref }, { sub: s => s.album || s.artist });
};
PAGES.genre = k => {
  const g = GENRES.get(k); if (!g) return;
  const ref = 'genre:' + k, als = shownAlbums().filter(a => albumGenre(a) === k).sort(byName(a => a.artist)), top = g.songs.slice().sort((a, b) => plays(b.key) - plays(a.key) || byName(s => s.artist)(a, b) || byName(s => s.title)(a, b));
  return sub(g.name) + hero(ref, target(ref), `<p class="mute">${plural(g.songs.length, 'song')}</p>`, `<button class="ib" data-act="menu" data-ref="${esc(ref)}" aria-label="More for this genre">${ico('more')}</button>`)
    + (als.length ? `<div class="sec"><h2>Albums</h2></div><div class="hs">${als.map(a => albumCard(a)).join('')}</div>` : '') + `<div class="sec"><h2>Songs</h2></div>` + rows('genre', top, { name: g.name, go: ref });
};
/** The genre most of an album's songs share. */
function albumGenre(a) { const n = {}; for (const s of a.songs) for (const g of s.genres) { const k = genreKey(g); n[k] = (n[k] || 0) + 1; } const b = Object.entries(n).sort((x, y) => y[1] - x[1])[0]; return b && b[1] * 2 >= a.songs.length ? b[0] : ''; }
PAGES.liked = () => {
  const x = target('liked:');
  return sub(x.name) + hero('liked:', x, `<p class="mute">${plural(x.songs.length, 'song')}</p>`, '') + (x.songs.length ? rows('liked', x.songs, { name: x.name, go: 'liked:' }) : `<div class="empty"><p>Tap the heart on a playing song and it’s kept here.</p></div>`);
};
PAGES.list = id => {
  const x = target('list:' + id); if (!x) return;
  const smart = !!DB.lists[id].smart, gone = smart ? 0 : DB.lists[id].items.length - x.songs.length;
  const want = DB.lists[id].want || [];
  return sub(x.name) + hero('list:' + id, x, `${smart ? '<p class="mute">Smart playlist</p>' : ''}<p class="mute">${plural(x.songs.length, 'song')}${x.songs.length ? ', ' + length(x.songs.reduce((n, s) => n + s.dur, 0)) : ''}${gone ? `. ${gone} not on this ${HERE}` : ''}</p>`, `<button class="ib" data-act="menu" data-ref="${esc('list:' + id)}" aria-label="More for this playlist">${ico('more')}</button>`)
    + (x.songs.length ? rows('list', x.songs, { name: x.name, go: 'list:' + id }, { sort: !smart }) : smart ? `<div class="empty"><p>No songs match its rules right now.</p><button class="btn" data-act="smart-edit" data-id="${esc(id)}">Edit rules</button></div>` : `<div class="empty"><p>Nothing here yet. Open any song or album’s menu and choose Add to playlist.</p></div>`)
    + (want.length ? `<div class="sec"><h2>Not in your library yet</h2></div><p class="mute" style="padding:0 var(--pad) 8px">These join the playlist by themselves once you have them.</p>${want.map(w => `<div class="row want"><span class="tx"><span class="cut">${esc(w.t)}</span><small class="cut">${esc([w.a, w.l].filter(Boolean).join(', '))}</small></span></div>`).join('')}` : '');
};

/* ---------- mini player and now playing ---------- */
function mark() { const id = cur()?.id; document.querySelectorAll('.row[data-id]').forEach(e => e.classList.toggle('cur', +e.dataset.id === id)); }
let shown = '';
function playerChanged(full) {
  THEME.follow(); LOOP.check(); RADIO.more();
  const s = cur(), m = $('#mini'); mark();
  m.hidden = !s; document.documentElement.style.setProperty('--dock', `calc(${s ? 128 : 66}px*var(--fh))`);
  if (!s) { closeNow(); return; }
  const c = coverOf(s), nm = s.al?.name || s.title;
  const sig = [s.id, P.playing, liked(s.key), !!P.base, P.repeat, P.sleep, full ? Math.random() : 0].join();
  if ((SND.even || SND.auto) && P.q.slice(P.i, P.i + 4).some(unread)) measureAhead();
  if (sig === shown) return tick(); shown = sig;
  m.dataset.paint = c; m.dataset.name = nm; m.style.cssText = vars(c, nm);
  if (DESK) { if (!dragging) m.innerHTML = deskBar(s, c, nm); if (route().go === 'lyrics') { if (LY.key !== s.key) render(); else $('.lyart .spin')?.classList.toggle('still', !P.playing); } document.title = P.playing ? tt`${s.title} by ${s.artist}` : 'Runout'; } else
  m.innerHTML = `${playingArt(s, true)}<button class="tx" data-act="now" aria-label="Open player, ${esc(s.title)}"><span class="cut">${esc(ttl(s))}</span><small class="cut">${exb(s)}${esc(s.artist)}</small></button><button class="ib" data-act="toggle" aria-label="${P.playing ? 'Pause' : 'Play'}">${ico(P.playing ? 'pause' : 'play')}</button><button class="ib" data-act="next" aria-label="Next">${ico('next')}</button><span class="pr"><i></i></span>`;
  if (!$('#now').hidden) drawNow();
  if (!$('#rec').hidden) drawRecord();
  if (!$('#sheet').hidden && $('#sheet').dataset.kind === 'queue') openQueue(true);
  partyWatch(); VIZ.wake(); ALARM.refresh(); if (DESK) MINI.draw();
  tick();
}
const deskBar = (s, c, nm) => { const L = liked(s.key); return `<div class="l"><button class="pa" data-act="lyrics" aria-label="Show what’s playing">${playingArt(s, true)}</button><div class="tx"><button class="cut" ${s.al ? `data-act="go" data-go="album" data-arg="${esc(s.al.k)}"` : 'disabled'}>${esc(ttl(s))}</button><button class="cut" data-act="go" data-go="artist" data-arg="${esc(norm(people(s.artist)[0] || ''))}">${exb(s)}${esc(s.artist)}</button></div><button class="ib ${L ? 'liked' : ''}" data-act="like" aria-pressed="${L}" aria-label="Like">${ico('heart')}</button></div>
<div class="m"><div class="ct"><button class="ib ${P.base ? 'on' : ''}" data-act="shuffle-mode" aria-pressed="${!!P.base}" aria-label="Shuffle">${ico('shuffle')}</button><button class="ib" data-act="prev" aria-label="Previous">${ico('prev')}</button><button class="pp" data-act="toggle" aria-label="${P.playing ? 'Pause' : 'Play'}">${ico(P.playing ? 'pause' : 'play')}</button><button class="ib" data-act="next" aria-label="Next">${ico('next')}</button><button class="ib ${P.repeat ? 'on' : ''}" data-act="repeat" aria-label="Repeat ${['off', 'all', 'one'][P.repeat]}">${ico('repeat')}${P.repeat === 2 ? '<em>1</em>' : ''}</button></div><div class="sk2"><span id="t0"></span><input type="range" id="seek" min="0" max="1000" value="0" aria-label="Position in song"><span id="t1"></span>${LOOP.chip()}${TONE.chip()}</div></div>
<div class="r"><button class="ib ${route().go === 'lyrics' ? 'on' : ''}" data-act="lyrics" aria-label="Lyrics">${ico('mic')}</button><button class="ib" data-act="queue" aria-label="Queue">${ico('queue')}</button><button class="ib ${P.sleep ? 'on' : ''}" data-act="sleep" aria-label="Sleep timer">${ico('moon')}</button><button class="ib ${TONE.on ? 'on' : ''}" data-act="tone" aria-label="Speed, pitch and equalizer">${ico('gear')}</button>${MINI.can() ? `<button class="ib" data-act="mini" aria-label="Mini player">${ico('mini')}</button>` : ''}${ico('vol')}<input type="range" id="vol" min="0" max="100" value="${Native.volume() * 100}" style="--v:${Native.volume() * 100}%" aria-label="Volume"></div>`; };
function drawNow() {
  const s = cur(), n = $('#now'), c = coverOf(s), nm = s.al?.name || s.title, L = liked(s.key);
  n.dataset.paint = c; n.dataset.name = nm; n.style.setProperty('--c', shade(paint(c, nm)[0]));
  if (dragging) return;
  const ly = n.querySelector('#lyr'), top = ly?.scrollTop;
  const old = n.querySelector('.big .ob'), key = c + LOOK.now + LOOK.spin + vinylFor(s.al), keep = old && n.dataset.cover === key ? old : null; n.dataset.cover = key;
  n.innerHTML = `<div class="hdr"><button class="ib" data-act="close-now" aria-label="Close player">${ico('down')}</button><button class="src cut" ${P.from?.go ? `data-act="open" data-to="${esc(P.from.go)}"` : 'disabled'}>${esc(P.from?.name || s.album)}</button><button class="ib" data-act="now-more" aria-label="More for this song">${ico('more')}</button></div><div class="big">${lyr ? '<div id="lyr" tabindex="0"></div>' : keep ? '' : `<button class="ob" data-act="look-now" aria-label="Change how this looks">${playingArt(s).replace('loading="lazy" ', '')}</button>`}</div>${lyr ? '' : VIZ.strip()}
<div class="ti"><div><h1 class="cut">${esc(ttl(s))}</h1><button class="ar cut" data-act="go" data-go="artist" data-arg="${esc(norm(people(s.artist)[0] || ''))}">${exb(s)}${esc(s.artist)}</button>${partLine(s)}</div><button class="ib ${L ? 'liked' : ''}" data-act="like" aria-pressed="${L}" aria-label="Like">${ico('heart')}</button></div>
<div><input type="range" id="seek" min="0" max="1000" value="0" aria-label="Position in song"><div class="tm"><span id="t0"></span>${LOOP.chip()}${TONE.chip()}<span id="t1"></span></div></div>
<div class="ct"><button class="ib ${P.base ? 'on' : ''}" data-act="shuffle-mode" aria-pressed="${!!P.base}" aria-label="Shuffle">${ico('shuffle')}</button><button class="ib sk" data-act="prev" aria-label="Previous">${ico('prev')}</button><button class="pp" data-act="toggle" aria-label="${P.playing ? 'Pause' : 'Play'}">${ico(P.playing ? 'pause' : 'play')}</button><button class="ib sk" data-act="next" aria-label="Next">${ico('next')}</button><button class="ib ${P.repeat ? 'on' : ''}" data-act="repeat" aria-label="Repeat ${['off', 'all', 'one'][P.repeat]}">${ico('repeat')}${P.repeat === 2 ? '<em>1</em>' : ''}</button></div>
<div class="ft"><button class="ib ${P.sleep ? 'on' : ''}" data-act="sleep" aria-label="Sleep timer">${ico('moon')}</button>${lyr ? '' : `<button class="ib ${TONE.on ? 'on' : ''}" data-act="tone" aria-label="${APPLE ? 'Speed' : 'Speed, pitch and equalizer'}">${ico('gear')}</button>`}<button class="ib ${lyr ? 'on' : ''}" data-act="lyrics" aria-pressed="${lyr}" aria-label="Lyrics">${ico('mic')}</button>${lyr ? `<button class="ib" data-act="card" aria-label="Make a lyric card">${ico('send')}</button><button class="ib" data-act="note-here" aria-label="Add a note here">${ico('pen')}</button><button class="ib" data-act="words" aria-label="Translate lyrics">${ico('globe')}</button>` : ''}<button class="ib" data-act="queue" aria-label="Queue">${ico('queue')}</button></div>`;
  if (lyr) { loadLyrics(); if (ly && LY.key === s.key) $('#lyr').scrollTop = top; } else if (keep) { n.querySelector('.big').append(keep); keep.querySelector('.spin')?.classList.toggle('still', !P.playing); spinClock(); }
}
function openNow() { if (!cur() || DESK) return; $('#now').hidden = false; drawNow(); tick(); }
function closeNow() { $('#now').hidden = true; }
let dragging = false;
function tick() {
  const s = cur(); if (!s) return;
  tickLyrics(); noteTick(); partTick();
  const d = P.dur || s.dur, p = nowPos(), bar = $('#mini .pr i'); if (bar) bar.style.transform = `scaleX(${d ? p / d : 0})`;
  if (FORMS.has(LOOK.now)) FORMS.tick();
  if (LOOK.now === 'cassette') { const [a, b] = reels(tapeAt()); for (const e of document.querySelectorAll('.tape')) { e.style.setProperty('--ra', a); e.style.setProperty('--rb', b); } }
  const k = $('#seek'); if (!k || (!DESK && $('#now').hidden)) return;
  const v = dragging ? k.value / 1000 * d : p;
  if (!dragging) k.value = d ? p / d * 1000 : 0;
  k.style.setProperty('--v', k.value / 10 + '%'); k.setAttribute('aria-valuetext', clock(v));
  $('#t0').textContent = clock(v); $('#t1').textContent = clock(d);
}
document.addEventListener('change', e => { if (DESK && e.target.id === 'seek') e.target.blur(); });
setInterval(() => { if (P.playing && !document.hidden) tick(); }, 250);
setInterval(() => { if (HIST && route().go !== 'recap') HIST = null; }, 60000); // read afresh next time
document.addEventListener('input', e => { if (e.target.id === 'seek') { dragging = true; tick(); } if (e.target.id === 'fade') { SND.fade = e.target.value * 1000; $('#fadev').textContent = tr(fadeText()); e.target.style.setProperty('--v', (e.target.value - 1) / .11 + '%'); } if (e.target.id === 'long') { SND.long = +e.target.value; $('#longv').textContent = SND.long + ' min'; $('#longn').textContent = longNote(); e.target.style.setProperty('--v', (SND.long - 3) / .27 + '%'); } if (e.target.id === 'vol') { Native.volume(e.target.value / 100); e.target.style.setProperty('--v', e.target.value + '%'); } if (e.target.id === 'q') { query = e.target.value; $('.find .ib').hidden = !query; ROWS = {}; $('#found').innerHTML = found(); mark(); } });
document.addEventListener('change', e => {
  if (e.target.id === 'seek') { const ms = Math.round(e.target.value / 1000 * (P.dur || cur().dur)); dragging = false; P.pos = ms; P.at = performance.now(); send('seek', ms); tick(); }
  if (e.target.id === 'fade') setSound({ fade: e.target.value * 1000 });
  if (e.target.id === 'long') { setSound({ long: +e.target.value }); if (P.i >= 0) sendPlans(); if ($('#aun')) $('#aun').textContent = tr(autoNote()); }
  if (e.target.dataset.snd) { setSound({ [e.target.dataset.snd]: e.target.checked }); $('#evn').textContent = tr(evenNote()); }
  if (e.target.dataset.labels) { local.set('labels', e.target.checked); render(); playerChanged(true); }
  if (e.target.dataset.folder) { const s = new Set(local.get('foldersOff', [])); e.target.checked ? s.delete(e.target.dataset.folder) : s.add(e.target.dataset.folder); local.set('foldersOff', [...s]); build(); render(); }
});

/* ---------- lyrics ---------- */
let LY = {}, lyr = false, lyHold = 0;
async function loadLyrics() {
  const s = cur(); if (!s) return;
  if (LY.key === s.key) return fillLyrics();
  const mine = LY = { key: s.key, wait: true }; fillLyrics();
  let d = {}; try { d = await (await fetch('/api/lyrics?k=' + encodeURIComponent(s.key))).json(); } catch {}
  if (LY !== mine) return;
  LY = { key: s.key, at: -1, lines: timed(d.synced || ''), plain: d.plain || '', instrumental: d.instrumental };
  LY.none = !LY.lines.length && !LY.plain && !LY.instrumental;
  fillLyrics(); WORDS_IN.show();
}
function timed(t) {
  const out = [], shift = +(t.match(/^\[offset:\s*([+-]?\d+)/mi)?.[1] || 0);
  for (const l of t.split(/\r?\n/)) {
    const m = l.match(/^((?:\[\d+:\d+(?:[.:]\d+)?\]\s*)+)(.*)$/); if (!m) continue;
    for (const [, a, b] of m[1].matchAll(/\[(\d+):(\d+(?:[.:]\d+)?)\]/g)) out.push({ t: Math.max(0, (a * 60 + parseFloat(b.replace(':', '.'))) * 1000 - shift), s: m[2].replace(/<\d+:[\d.]+>/g, '').trim() });
  }
  return out.sort((a, b) => a.t - b.t);
}
const cardable = () => LY.lines?.length || LY.plain;
const under = i => LY.tr?.[i] ? `<span class="ltr" dir="auto" lang="${LY.trTo}">${esc(LY.tr[i])}</span>` : '';
function fillLyrics() {
  const e = $('#lyr'); if (!e) return;
  e.className = LY.lines?.length ? 'timed' : '';
  e.innerHTML = LY.wait ? '' : LY.lines?.length ? LY.lines.map((l, i) => `<button data-act="line" data-t="${l.t}" ${l.s ? '' : 'aria-label="Instrumental break"'}>${esc(l.s) || '♪'}${under(i)}</button>${lineNotes(l.t, LY.lines[i + 1]?.t)}`).join('')
    : LY.plain ? LY.plain.split(/\r?\n/).map((l, i) => `<p>${esc(l) || '&nbsp;'}${under(i)}</p>`).join('') : LY.instrumental ? '<p>This one’s instrumental.</p>'
    : `<div class="nolyr"><h2>No lyrics for this song yet</h2><button class="btn main" data-act="get-lyrics">${ico('search')}Look for lyrics</button></div>`;
  LY.at = -1; tickLyrics(true);
}
function tickLyrics(jump) {
  const e = $('#lyr'), L = LY.lines; if (!e || !L?.length || LY.key !== cur()?.key) return;
  const p = nowPos() + 200; let i = -1; while (i + 1 < L.length && L[i + 1].t <= p) i++;
  if (i === LY.at && !jump) return; LY.at = i;
  const kids = [...e.querySelectorAll('[data-act=line]')]; kids.forEach((c, j) => { c.classList.toggle('on', j === i); c.classList.toggle('past', j < i); });
  if (Date.now() < lyHold && !jump) return;
  const box = DESK ? $('#view') : e, line = kids[Math.max(0, i)], a = box.getBoundingClientRect(), b = line.getBoundingClientRect();
  box.scrollTo({ top: box.scrollTop + b.top - a.top - a.height * .38, behavior: jump || matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
}
for (const t of ['wheel', 'touchmove']) document.addEventListener(t, e => { if (e.target.closest?.('#lyr')) lyHold = Date.now() + 4000; }, { passive: true }); // reading ahead: don't pull back
PAGES.lyrics = () => { const s = cur(); if (!s) return `<div class="empty"><p>Play a song to see its lyrics.</p></div>`; const c = coverOf(s), nm = s.al?.name || s.title; setTimeout(loadLyrics); return `<div class="lypage" data-paint="${c}" data-name="${esc(nm)}" style="--c:${shade(paint(c, nm)[0])}"><div class="lyart"><button class="ob" data-act="look-now" aria-label="Change how this looks">${playingArt(s).replace('loading="lazy" ', '')}</button>${VIZ.strip()}<h1>${esc(s.title)}</h1><p>${exb(s)}${esc(s.artist)}</p><button class="btn" data-act="card" style="margin-top:18px">${ico('send')}Make a lyric card</button> <button class="btn" data-act="note-here" style="margin-top:10px">${ico('pen')}Add a note here</button> <button class="btn" data-act="words" style="margin-top:10px">${ico('globe')}Translate</button></div><div id="lyr"></div></div>`; };

/* ---------- sheets ---------- */
let sheetActs = [], lastFocus = null, spot = { x: 200, y: 200 };
if (DESK) for (const t of ['click', 'contextmenu']) document.addEventListener(t, e => { if (!e.clientX && !e.clientY) { const b = e.target.getBoundingClientRect(); spot = { x: b.left, y: b.bottom }; } else spot = { x: e.clientX, y: e.clientY }; }, true);
function sheet(html, kind = '') { const s = $('#sheet'); if (s.hidden) lastFocus = document.activeElement; s.dataset.kind = kind; s.innerHTML = html; s.hidden = $('#scrim').hidden = false; s.scrollTop = 0; s.style.left = s.style.top = ''; $('#scrim').classList.toggle('clear', kind === 'menu' || kind === 'queue'); if (DESK && kind === 'menu') { s.style.left = Math.max(8, Math.min(innerWidth - s.offsetWidth - 8, spot.x)) + 'px'; s.style.top = Math.max(8, Math.min(innerHeight - s.offsetHeight - 8, spot.y)) + 'px'; } $('#toast').classList.remove('on'); }
function closeSheet() { if ($('#sheet').hidden) return; $('#sheet').hidden = $('#scrim').hidden = true; $('#sheet').innerHTML = ''; lastFocus?.isConnected && lastFocus.focus({ preventScroll: true }); }
function menu(head, ops) {
  sheetActs = ops.filter(Boolean);
  sheet((head ? `<div class="hd">${head}</div>` : '') + sheetActs.map(([ic, name, , on], i) => `<button class="op ${on ? 'on' : ''}" data-act="op" data-i="${i}">${ic ? ico(ic) : ''}${esc(tr(name))}</button>`).join(''), 'menu');
}
const headOf = (cv, a, b) => `${cv}<div><div class="cut"><b>${esc(a)}</b></div><div class="cut mute">${esc(b)}</div></div>`;
function songMenu(s, list, i) {
  const inList = route().go === 'list' && list === 'list' && !DB.lists[route().arg].smart ? DB.lists[route().arg] : null, L = liked(s.key), a = ARTISTS.get(norm(people(s.artist)[0] || ''));
  menu(headOf(cover(coverOf(s), s.al?.name || s.title), s.title, s.artist), [
    ['heart', L ? 'Remove from liked songs' : 'Like', () => like(s)],
    ['plus', 'Add to playlist', () => pickList([s])],
    ['next', 'Play next', () => enqueue([s], true)],
    ['queue', 'Add to queue', () => enqueue([s])],
    ['radio', 'Start radio', () => RADIO.start([s], s.title)],
    s === cur() && ['repeat', 'Loop a section', () => setTimeout(LOOP.open)],
    s === cur() && ['gear', APPLE ? 'Speed' : 'Speed, pitch and equalizer', () => setTimeout(TONE.open)],
    s === cur() && ['chart', 'Visualizer', () => setTimeout(VIZ.open)],
    inList && ['x', 'Remove from this playlist', () => { inList.items.splice(inList.items.indexOf(s.key), 1); touch(inList); render(); }],
    s.al && ['lib', 'Go to album', () => go('album', s.al.k)],
    a && ['search', 'Go to artist', () => go('artist', a.k)],
    (s.dur > 6e5 || partsOf(s.key)) && ['queue', 'Tracks in this file', () => openParts(s)],
    ['gear', 'Edit details', () => edit([s])],
    ['img', 'Choose cover', () => openCovers({ s })],
    ['pen', notesOn(s.key).length || noteOf('s:' + s.key) ? 'Notes' : 'Write a note', () => songNotes(s)],
    ['hide', s.hid ? 'Unhide' : 'Hide', () => hide([s], !s.hid)],
    DESK && ['wand', 'Find title, cover and lyrics', () => findInfo([s])],
    DESK && INST.can(s) && ['mic', 'Make instrumental', () => INST.open([s])]
  ]);
}
function refMenu(ref) {
  const x = target(ref);
  menu(headOf(x.cover, x.name, plural(x.songs.length, 'song')), [
    ['next', 'Play next', () => enqueue(x.songs, true)],
    ['queue', 'Add to queue', () => enqueue(x.songs)],
    x.songs.length > 0 && ['radio', 'Start radio', () => RADIO.start(x.songs, x.name)],
    x.kind === 'list' && DB.lists[x.arg].smart && ['gear', 'Edit rules', () => setTimeout(() => SMART.open(x.arg))],
    (x.kind === 'list' || x.kind === 'liked') && x.songs.length && ['send', 'Send to a friend', () => sendList(x)],
    ['plus', x.kind === 'list' ? 'Add to another playlist' : 'Add to playlist', () => pickList(x.songs, x.kind === 'list' && x.arg)],
    x.kind === 'album' && ['gear', 'Edit details', () => edit(x.songs)],
    x.kind === 'artist' && ['img', 'Choose photo', () => openPhotos(ARTISTS.get(x.arg))],
    x.kind === 'album' && ['img', 'Choose cover', () => openCovers({ al: ALBUMS.get(x.arg) })],
    x.kind === 'album' && ['pen', noteOf('a:' + x.arg) ? 'Edit liner notes' : 'Write liner notes', () => editNote('a:' + x.arg)],
    x.kind === 'album' && x.songs.filter(s => !s.hid).length > 1 && ['vinyl', 'Play as a record', () => openRecord(ALBUMS.get(x.arg))],
    x.kind === 'album' && ['vinyl', 'Vinyl design', () => openVinyls(ALBUMS.get(x.arg))],
    x.kind === 'album' && ['grid', 'Cover made of covers', () => go('mosaic', x.arg)],
    x.songs.some(s => !s.hid) && ['twins', 'Listen together', () => planParty(x)],
    x.kind === 'album' && ['drop', 'Spine color', () => openColor(ALBUMS.get(x.arg))],
    ['album', 'list', 'liked'].includes(x.kind) && x.songs.some(s => s.ex === 'E') && ['clean', 'Make a clean version', () => cleanVersion(x)],
    x.kind === 'album' && x.songs.length > 1 && ['grip', 'Change song order', () => { go('album', x.arg); ordering = x.arg; render(); }],
    x.kind === 'album' && x.songs.some(s => DB.edits[s.key]?.ord) && ['back', 'Use original song order', () => { for (const s of x.songs) { const e = { ...DB.edits[s.key], u: Date.now() }; delete e.track; delete e.disc; delete e.ord; DB.edits[s.key] = e; } changed('Original order restored'); }],
    x.kind === 'album' && ['hide', x.songs.some(s => !s.hid) ? 'Hide album' : 'Unhide album', () => hide(x.songs, x.songs.some(s => !s.hid))],
    DESK && x.songs.length && ['wand', 'Find titles, covers and lyrics', () => findInfo(x.songs)],
    DESK && x.kind === 'album' && x.songs.some(s => !s.hid && INST.can(s)) && ['mic', 'Make instrumentals', () => INST.open(x.songs)],
    x.kind === 'list' && ['gear', 'Rename', () => nameList('Rename playlist', x.name, 'Rename', n => { DB.lists[x.arg].name = n; touch(DB.lists[x.arg]); render(); })],
    x.kind === 'list' && ['x', 'Delete playlist', () => menu(headOf(x.cover, tt`Delete “${x.name}”?`, tr(`The songs stay on your ${HERE}.`)), [['x', 'Delete playlist', () => { const l = DB.lists[x.arg]; l.del = 1; l.items = []; touch(l); closeSheet(); if (route().go === 'list' && route().arg === x.arg) back(); else render(); toast('Playlist deleted'); }], ['back', 'Keep it', () => {}]])]
  ]);
}
/** After a change to what songs are called, how they're ordered or which show: rebuild and tell the player. */
function changed(msg) { save(); build(); relink(); render(); if (P.i >= 0) sendQueue(); if (msg) toast(msg); }
function hide(songs, on) {
  for (const s of songs) DB.hidden[s.key] = { on: on ? 1 : 0, u: Date.now() };
  save(); build(); relink();
  if (on && P.i >= 0) {
    const c = cur(), keep = s => !s.hid, left = P.q.slice(0, P.i).filter(keep).length;
    if (P.base) P.base = P.base.filter(s => keep(s) || s === c);
    if (c.hid && P.playing) { // it's playing right now: move on
      P.q = P.q.filter(keep); if (P.base) P.base = P.base.filter(keep);
      P.i = P.q.length > left ? left : -1;
      if (P.i < 0) { P.q = []; P.base = null; P.playing = false; sendQueue(); }
      else { P.pos = 0; P.dur = cur().dur; P.at = performance.now(); keepBase(); send('play', JSON.stringify({ q: P.q.map(wire), i: P.i })); playerChanged(true); }
    } else { P.q = P.q.filter(s => keep(s) || s === c); P.i = left; sendQueue(); }
  }
  if (on && route().go === 'album' && !ALBUMS.get(route().arg)?.shown) back(); else render();
  toast(on ? (songs.length > 1 ? `${plural(songs.length, 'song')} hidden` : 'Hidden. Unhide it in Settings') : songs.length > 1 ? `${plural(songs.length, 'song')} back in your library` : 'Back in your library');
}
const touch = o => { o.u = Date.now(); save(); };
function like(s) { DB.likes[s.key] = { on: liked(s.key) ? 0 : 1, u: Date.now() }; save(); render(); playerChanged(true); toast(liked(s.key) ? 'Added to liked songs' : 'Removed from liked songs'); }
function pickList(songs, not) {
  menu('<h2>Add to playlist</h2>', [['plus', 'New playlist', () => nameList('New playlist', '', 'Create', n => addTo(newList(n), songs))], ...lists().filter(l => l.id !== not && !l.smart).map(l => ['queue', mine(l.name), () => addTo(l.id, songs)])]);
}
function newList(name) { const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6); DB.lists[id] = { name, items: [], u: Date.now() }; save(); return id; }
function addTo(id, songs) {
  const l = DB.lists[id], have = new Set(l.items), add = songs.map(s => s.key).filter(k => !have.has(k));
  l.items.push(...add); touch(l); render();
  toast(!add.length ? tt`Already in ${l.name}` : add.length > 1 ? tt`Added ${plural(add.length, 'song')} to ${l.name}` : tt`Added to ${l.name}`);
}
let onForm = null;
function nameList(title, val, verb, done) {
  onForm = f => { const n = f.name.value.trim(); if (!n) return; closeSheet(); done(n); };
  sheet(`<div class="hd"><h2>${title}</h2></div><form><label>Name<input name="name" required maxlength="80" autocomplete="off" value="${esc(val)}"></label><button class="btn main">${verb}</button></form>`);
  $('#sheet input').focus();
}
const exPick = songs => { const all = songs.every(s => s.ex === songs[0].ex) ? songs[0].ex || 'N' : ''; return `<fieldset class="exs"><legend>${songs.length > 1 ? 'Label on every song' : 'Label'}</legend>${[['E', 'Explicit'], ['C', 'Clean'], ['N', 'None']].map(([v, n]) => `<label><input type="radio" name="ex" value="${v}" ${all === v ? 'checked' : ''}><span>${n}</span></label>`).join('')}</fieldset>${all ? '' : '<p class="mute">These songs have different labels now. Pick one to use it for all of them.</p>'}`; };
/* A clean version is a playlist: explicit songs give way to a clean copy you have, or are left out. */
function cleanVersion(x) {
  const clean = new Map(); for (const s of SONGS) if (s.ex === 'C') { const k = lead(s) + '|' + plainTitle(s.title); clean.has(k) ? clean.get(k).push(s) : clean.set(k, [s]); }
  const kind = s => (s.title.match(/\b(live|en vivo|remix|acoustic|ac[uú]stico|instrumental|demo)\b/i) || [''])[0].toLowerCase(); // a live clean copy doesn't stand in for the studio one
  const L = x.songs.filter(s => !s.hid).map(s => s.ex === 'C' ? { s, to: s } : s.ex === 'E' ? { s, to: (clean.get(lead(s) + '|' + plainTitle(s.title)) || []).filter(c => kind(c) === kind(s)).sort((a, b) => Math.abs(a.dur - s.dur) - Math.abs(b.dur - s.dur))[0], e: 1 } : { s, to: s, q: 1 });
  const has = L.filter(r => !r.e && !r.q).length, swap = L.filter(r => r.e && r.to), out = L.filter(r => r.e && !r.to), ask = L.filter(r => r.q);
  const list = (h, rs, f) => rs.length ? `<div class="disc">${h}</div><ul class="cln">${rs.map(r => `<li class="cut">${f(r)}</li>`).join('')}</ul>` : '';
  sheet(`<div class="hd"><div><h2>Clean version</h2><p class="mute">Makes a playlist from “${esc(x.name)}” without its explicit songs. The original stays as it is.</p></div></div>
${has ? `<p class="cn">${plural(has, 'song')} already labeled clean.</p>` : ''}${list('Swapped for your clean copy', swap, r => esc(r.to.title))}${list('Left out: explicit, and no clean copy in your library', out, r => esc(r.s.title))}${list('No label yet', ask, r => esc(r.s.title))}
${ask.length ? `<label class="ck"><input type="checkbox" id="cq"><span>Include songs with no label<small class="mute">Runout doesn’t know if these are clean.</small></span></label>` : ''}<div class="two cb"><button class="btn main" data-act="clean-go">Make playlist</button></div>`);
  CLN = { L, name: x.kind === 'liked' ? 'Liked songs' : x.name.replace(/\s*[([]\s*explicit[^)\]]*[)\]]/i, '') };
}
let CLN = null;
function edit(songs) {
  const one = songs.length === 1, s = songs[0], same = f => songs.every(x => x[f] === s[f]) ? s[f] : '';
  const inp = (n, label, v, ph = '') => `<label>${label}<input name="${n}" autocomplete="off" value="${esc(v)}" placeholder="${esc(ph)}"></label>`;
  const nums = (n, label, v) => `<label>${label}<input name="${n}" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="4" autocomplete="off" value="${v || ''}"></label>`;
  const gen = x => x.genres.join(', '), shared = songs.every(x => gen(x) === gen(s)) ? gen(s) : ''; // left empty for songs that differ, and then nothing changes
  onForm = f => {
    const from = songs[0].al, whole = from && songs.length === from.songs.length && DB.albums[from.k];
    for (const x of songs) {
      const e = { ...DB.edits[x.key], u: Date.now() }, put = (k, v) => { if (v && v !== x[k]) e[k] = v; };
      if (one) put('title', f.title.value.trim());
      put('artist', f.artist.value.trim());
      put('album', f.album.value.trim()); put('aa', f.aa.value.trim());
      if (one && !f.album.value.trim() && x.album) e.album = '';
      const num = (k, lo, hi) => { const v = Math.round(+f[k]?.value); if (f[k]?.value && v >= lo && v <= hi && v !== x[k]) { e[k] = v; if (k !== 'year') e.ord = 1; } };
      num('year', 1000, 2999); if (one) { num('track', 1, 999); num('disc', 1, 99); }
      const g = genresOf(f.genre.value, true).join('; '); if (g !== x.genres.join('; ') && (g || shared)) e.genre = g;
      if (f.ex.value && (f.ex.value === 'N' ? '' : f.ex.value) !== x.ex) e.ex = f.ex.value;
      DB.edits[x.key] = e;
    }
    if (whole) { build(); const to = BYKEY.get(songs[0].key).al; if (to && to.k !== from.k) { DB.albums[to.k] = { ...whole, u: Date.now() }; } }
    if (from && songs.length === from.songs.length) { build(); const to = BYKEY.get(songs[0].key).al; if (to && to.k !== from.k) { if (noteOf('a:' + from.k)) DB.notes['a:' + to.k] = { ...DB.notes['a:' + from.k], u: Date.now() }; for (const n of Object.values(DB.notes)) if (n.a === from.k) { n.a = to.k; n.u = Date.now(); } } } // its covers follow a renamed album
    after('Details saved', songs);
  };
  const edited = songs.some(x => { const e = DB.edits[x.key]; return e && Object.keys(e).some(k => k !== 'u' && k !== 'ex' && (k !== 'genre' || x.said)); });
  sheet(`<div class="hd"><div><h2>Edit ${one ? 'song' : 'album'}</h2><p class="mute">Changes how it’s filed in Runout. Your audio files aren’t altered.</p></div></div><form>${one ? inp('title', 'Title', s.title) : ''}${inp('artist', one ? 'Artist' : 'Artist on every song', same('artist'), one ? '' : 'Different on each song')}${inp('album', 'Album', same('album'))}${inp('aa', 'Album artist', same('aa') || (s.al?.artist === 'Various artists' ? '' : s.al?.artist || ''), 'Various artists')}<div class="three">${one ? nums('track', 'Track', s.track) + nums('disc', 'Disc', s.disc) : ''}${nums('year', 'Year', same('year'))}</div>${inp('genre', 'Genre', shared, one || songs.every(x => gen(x) === gen(s)) ? 'Separate more than one with commas' : 'Different on each song').replace('<input', '<input list="gl"')}<datalist id="gl">${[...GENRES.values()].map(g => `<option value="${esc(g.name)}">`).join('')}</datalist>${exPick(songs)}${one ? '' : '<p class="mute">To join two albums, give both the same name and album artist.</p>'}<div class="two">${edited ? '<button type="button" class="btn" data-act="unedit">Use file’s tags</button>' : ''}<button class="btn main">Save</button></div></form>`);
  editing = songs;
}
let editing = [];
function after(msg, songs) {
  save(); closeSheet();
  const key = songs[0].key, wasAlbum = route().go === 'album';
  build(); relink();
  if (wasAlbum) { const al = BYKEY.get(key)?.al; if (al && !ALBUMS.has(route().arg)) route().arg = al.k; }
  render(); if (P.i >= 0) sendQueue(); toast(msg);
}
function openQueue(keep) {
  const y = $('#sheet').scrollTop; if (!cur()) return; const up = P.q.slice(P.i + 1), cap = 300; ROWS.queue = { songs: up };
  sheet(`<div class="hd"><h2 style="flex:1">Queue</h2>${up.length ? `<button class="btn" data-act="queue-save">Save</button><button class="btn" data-act="clear-queue">Clear</button>` : ''}</div>${songRow(cur(), 0, 'cur').replace(/<button class="ib".*$/s, '</div>')}<div class="disc">${up.length ? `Next${P.from?.name ? ' from ' + esc(P.from.name) : ''}` : 'Nothing after this song.'}</div><div class="rows" data-sort="queue">${up.slice(0, cap).map((s, i) => songRow(s, i, 'queue', { sort: true }).replace('data-act="song"', 'data-act="unqueue"').replace('#i-more', '#i-x').replace('aria-label="More for', 'aria-label="Remove')).join('')}</div>${up.length > cap ? `<p class="disc">and ${plural(up.length - cap, 'more song')}</p>` : ''}`, 'queue');
  if (keep) $('#sheet').scrollTop = y; mark();
}
const fadeText = () => SND.fade ? `${SND.fade / 1000} sec` : 'Off';
let sharedOk = null;
function settings() {
  const fs = {}; for (const r of RAW) fs[topFolder(r[1])] = (fs[topFolder(r[1])] || 0) + 1;
  const off = new Set(local.get('foldersOff', []));
  sheet(`<div class="hd"><h2>Settings</h2></div><button class="op" data-act="langs">${ico('globe')}Language<span class="mute" style="margin-left:auto">${esc(LANGS.list.find(l => l.code === LANG.code)?.name || 'English')}</span></button><button class="op" data-act="themes">${ico('paint')}Theme<span class="mute" style="margin-left:auto">${THEME.name}</span></button><button class="op" data-act="reading">${ico('letters')}Reading</button><button class="op" data-act="tone">${ico('gear')}${APPLE ? 'Speed' : 'Speed, pitch and equalizer'}</button><button class="op" data-act="viz">${ico('chart')}Visualizer</button>${ALARM.row()}<button class="op" data-act="rescan">${ico('search')}Look for new music</button>${DESK ? '' : `<button class="op" data-act="go" data-go="fix">${ico('wand')}Find titles, covers and lyrics</button>`}<button class="op" data-act="go" data-go="recap">${ico('chart')}Your year in music</button><button class="op" data-act="go" data-go="dupes">${ico('twins')}Find duplicates</button><button class="op" data-act="go" data-go="notes">${ico('pen')}Liner notes</button><button class="op" data-act="go" data-go="mosaic">${ico('grid')}Cover made of covers</button><button class="op" data-act="take">${ico('send')}Add something from a friend</button>${hiddenSongs().length ? `<button class="op" data-act="go" data-go="hidden">${ico('hide')}Hidden songs<span class="mute" style="margin-left:auto">${hiddenSongs().length}</span></button>` : ''}${APPLE ? appleFolder() : ''}${DESK || APPLE ? '' : `<div class="disc">Where Runout looks</div><button class="op ${ONLY ? 'on' : ''}" aria-pressed="${ONLY}" data-act="only" data-on="1">${ico('folder')}Only the ${esc(MF())} folder</button><button class="op ${ONLY ? '' : 'on'}" aria-pressed="${!ONLY}" data-act="only">${ico('lib')}All music on this phone</button>`}${Object.keys(fs).length && !DESK && !ONLY ? `<div class="disc">Folders to include</div>${Object.entries(fs).sort((a, b) => b[1] - a[1]).map(([f, n]) => `<label class="ck"><input type="checkbox" data-folder="${esc(f)}" ${off.has(f) ? '' : 'checked'}><span class="cut">${esc(f)}</span><span class="mute" style="flex:none">${plural(n, 'song')}</span></label>`).join('')}` : ''}${DESK ? `<div class="disc">Music folder</div><p style="padding:0 var(--pad) 6px" class="mute">${esc(DESK.folder)}</p><button class="op" data-act="show-folder">${ico('folder')}Open the folder</button>${otherFolder('op')}<button class="op" data-act="folder" data-how="choose">${ico('gear')}Choose another folder</button>` : ''}<div class="disc">Labels</div><label class="ck"><input type="checkbox" data-labels="1" ${local.get('labels', true) ? 'checked' : ''}><span>Explicit and clean labels<small class="mute">Shows E or C under each song. To set one yourself, use Edit details.</small></span></label><div class="disc">Between songs</div><div id="betw">${betweenUI()}</div>${Native.space ? `<div class="disc">3D sound</div><div id="space">${spaceUI()}</div>` : ''}${DESK ? DISCORD.settings() + INST.settings() : ''}${DESK?.gnome ? `<div class="disc">Top bar</div><button class="op" data-act="topbar">${ico('lib')}${DESK.topbar ? 'Remove Runout from the top bar' : 'Show the song in the top bar'}</button>` : DESK?.linux ? `<div class="disc">Waybar</div><button class="op" data-act="waybar">${ico('lib')}Show in Waybar</button>` : ''}<div class="disc">Volume</div><label class="ck"><input type="checkbox" data-snd="even" ${SND.even ? 'checked' : ''}><span>Even volume<small class="mute" id="evn">${evenNote()}</small></span></label><div class="disc">Your likes, playlists and edits</div><p style="padding:0 var(--pad) 10px" class="mute">${sharedOk === false ? 'Saved inside the app only. Runout couldn’t write to the music folder, so these won’t sync.' : DESK ? 'Kept in the Runout folder inside your music, one file per device. Sync the music folder and they go with it.' : `Kept in ${ONLY ? MF() : 'Music'}/Crate as well as in the app. Sync your ${ONLY ? MF() : 'Music'} folder to a computer and they go with it.`}</p>${UPDATE.row()}`);
}

/* ---------- choosing covers ----------
   For an album, or for one song on its own. Pictures live in Crate/covers and sync; which one is in use is saved data. */
let CV = null;
const cvAlbum = () => CV.al || CV.s.al;
const cvNow = () => (CV.al ? DB.albums[CV.al.k]?.cover : DB.edits[CV.s.key]?.own) || '';
const cvSaved = () => { const a = cvAlbum(); return [...new Set([...((a && DB.albums[a.k]?.covers) || []), ...(a ? a.songs : [CV.s]).map(s => DB.edits[s.key]?.cover), ...(CV.s ? DB.edits[CV.s.key]?.covers || [] : [])].filter(Boolean))]; };
async function openCovers(what) {
  const mine = CV = { ...what, files: [], online: null, busy: false };
  drawCovers();
  // The pictures inside the files, each once.
  const seenHash = new Set();
  for (const s of (cvAlbum()?.songs || [CV.s]).slice(0, 60)) {
    try {
      const r = await fetch('/art/' + s.file); if (!r.ok) continue;
      const b = new Uint8Array(await r.arrayBuffer()); let h = b.length; for (let i = 0; i < b.length; i += 7) h = (h * 31 + b[i]) >>> 0;
      if (seenHash.has(h)) continue; seenHash.add(h);
    } catch { continue; }
    if (CV !== mine) return;
    CV.files.push({ v: 'k:' + s.key, c: s.file, label: s.title });
  }
  if (CV === mine && !$('#sheet').hidden) drawCovers();
}
function drawCovers() {
  const now = cvNow(), a = cvAlbum(), y = $('#sheet').scrollTop, name = CV.al ? CV.al.name : CV.s.title;
  const tile = (v, c, label, x) => `<div class="cvt ${v === now ? 'on' : ''}"><button data-act="cover" data-v="${esc(v)}" aria-pressed="${v === now}">${cover(c, name)}<small class="cut">${esc(label)}</small></button>${x && v !== now ? `<button class="ib cvx" data-act="cover-drop" data-v="${esc(v)}" aria-label="Remove this cover">${ico('x')}</button>` : ''}</div>`;
  const auto = CV.al ? a.auto : a ? '' : CV.s.cover, saved = cvSaved().filter(c => c !== auto || c === now), names = Object.assign({}, a && DB.albums[a.k]?.names, CV.s && DB.edits[CV.s.key]?.names), extra = CV.files.length > 1 || (saved.length && CV.files.length) ? CV.files : [];
  sheet(`<div class="hd"><div><h2>Choose cover</h2><p class="mute cut">${esc(name)}</p></div></div>
<div class="cvs">${CV.al ? tile('', a.auto, 'Automatic') : tile('', a ? a.cover : CV.s.cover, a ? 'Same as album' : 'Automatic')}${saved.map(c => tile(c, c, names[c] || 'Found by Runout', true)).join('')}${extra.map(f => tile(f.v, f.c, `From “${f.label}”`)).join('')}</div>
<div class="bts"><label class="btn ${DESK ? '' : 'main'}">${ico('plus')}Add a picture<input type="file" id="cvfile" accept="image/*"></label>${!CV.online ? `<button class="btn main" data-act="cover-find" ${CV.busy ? 'disabled' : ''}>${ico('search')}${CV.busy ? 'Searching…' : 'Find covers online'}</button>` : ''}</div>
${CV.online ? `<form class="cvq"><input name="q" value="${esc(CV.q || '')}" placeholder="Search for an album or single" aria-label="Search for covers" autocomplete="off"><button class="btn" ${CV.busy ? 'disabled' : ''}>${CV.busy ? 'Searching…' : 'Search'}</button></form>${CV.online.length ? `<div class="cvs">${CV.online.filter(o => !saved.includes(o.c)).map(o => tile(o.c, o.c, o.label)).join('')}</div>` : CV.busy ? '' : '<p class="mute" style="padding:0 var(--pad) 12px">No covers found. Try the name of a single from the album.</p>'}` : ''}
`, 'cover');
  $('#sheet').scrollTop = y; recolor();
  onForm = f => { const q = f.q.value.trim(); if (q) findCovers(q); };
}
async function setCover(v, label) {
  const c = cvAlbum(), o = CV.online?.find(x => x.c === v);
  if (o && !(await keepFound(v))) return toast('Couldn’t save that cover');
  const add = L => v[0] === 'c' && !cvSaved().includes(v) ? [...(L || []), v] : L || [];
  const now = Date.now(), tag = N => (label ||= o?.label) ? { ...N, [v]: label } : N || {};
  if (c) { const a = DB.albums[c.k] || {}; DB.albums[c.k] = { ...a, covers: add(a.covers), names: tag(a.names), ...(CV.al ? { cover: v } : {}), u: now }; }
  if (CV.s) { const e = DB.edits[CV.s.key] || {}; DB.edits[CV.s.key] = { ...e, own: v, ...(c ? {} : { covers: add(e.covers), names: tag(e.names) }), u: now }; }
  coverChanged();
}
function dropCover(v) {
  const c = cvAlbum(), now = Date.now(), cut = L => (L || []).filter(x => x !== v);
  if (c && DB.albums[c.k]) DB.albums[c.k] = { ...DB.albums[c.k], covers: cut(DB.albums[c.k].covers), u: now, ...(DB.albums[c.k].cover === v ? { cover: '' } : {}) };
  for (const s of c ? c.songs : [CV.s]) { const e = DB.edits[s.key]; if (e && (e.cover === v || e.own === v || e.covers?.includes(v))) { const n = { ...e, u: now, covers: cut(e.covers) }; if (n.cover === v) delete n.cover; if (n.own === v) delete n.own; DB.edits[s.key] = n; } }
  coverChanged();
}
function coverChanged() {
  changed();
  if (CV.al) CV.al = ALBUMS.get(CV.al.k) || CV.al; else CV.s = BYKEY.get(CV.s.key) || CV.s;
  if (!$('#sheet').hidden) drawCovers();
}
async function addPicture(file) {
  const im = new Image(), u = URL.createObjectURL(file);
  try { im.src = u; await im.decode(); } catch { URL.revokeObjectURL(u); return toast('That picture couldn’t be opened. Try a JPG or PNG.'); }
  const k = Math.min(1, 1000 / Math.min(im.naturalWidth, im.naturalHeight), 2400 / Math.max(im.naturalWidth, im.naturalHeight)), cv = document.createElement('canvas');
  cv.width = Math.max(1, Math.round(im.naturalWidth * k)); cv.height = Math.max(1, Math.round(im.naturalHeight * k));
  const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(im, 0, 0, cv.width, cv.height); URL.revokeObjectURL(u);
  const name = await Native.addCover(cv.toDataURL('image/jpeg', .9).split(',')[1]);
  if (!name) return toast('Couldn’t save that picture');
  bad.delete(name); setCover(name, 'Your picture');
}
document.addEventListener('change', e => { if (e.target.id === 'cvfile' && e.target.files[0]) addPicture(e.target.files[0]); });

/* ---------- drag to reorder ---------- */
document.addEventListener('pointerdown', e => {
  const g = e.target.closest?.('[data-grip]'); if (!g) return;
  e.preventDefault();
  const row = g.closest('.row'), box = row.parentElement, all = [...box.children], from = all.indexOf(row), H = row.offsetHeight, sc = box.closest('#sheet,#view'), y0 = e.clientY + sc.scrollTop;
  let to = from, y = e.clientY, raf = 0;
  g.setPointerCapture(e.pointerId); row.classList.add('drag'); box.classList.add('sorting');
  const place = () => { const d = y + sc.scrollTop - y0; row.style.transform = `translateY(${d}px)`; to = Math.max(0, Math.min(all.length - 1, from + Math.round(d / H))); all.forEach((r, i) => { if (r !== row) r.style.transform = i > from && i <= to ? `translateY(${-H}px)` : i < from && i >= to ? `translateY(${H}px)` : ''; }); };
  const auto = () => { const b = sc.getBoundingClientRect(), low = b.bottom - (sc.id === 'view' ? 190 : 60); if (y < b.top + 70) sc.scrollTop -= 9; else if (y > low) sc.scrollTop += 9; place(); raf = requestAnimationFrame(auto); };
  raf = requestAnimationFrame(auto);
  const move = ev => { y = ev.clientY; };
  const end = ev => {
    cancelAnimationFrame(raf); g.removeEventListener('pointermove', move); g.removeEventListener('pointerup', end); g.removeEventListener('pointercancel', end);
    if (ev.type === 'pointercancel') to = from;
    all.forEach(r => r.style.transform = ''); row.classList.remove('drag'); box.classList.remove('sorting');
    if (to !== from) reorder(box.dataset.sort, from, to);
  };
  g.addEventListener('pointermove', move); g.addEventListener('pointerup', end); g.addEventListener('pointercancel', end);
});
function reorder(kind, from, to) {
  if (kind === 'queue') { const [s] = P.q.splice(P.i + 1 + from, 1); P.q.splice(P.i + 1 + to, 0, s); sendQueue(); return; }
  if (kind === 'album') {
    const L = ALBUMS.get(route().arg).songs.slice(), [m] = L.splice(from, 1); L.splice(to, 0, m);
    const disc = (L[to - 1] || L[to + 1]).disc || 1, n = {}; // a song joins the disc it lands on
    for (const s of L) { const d = s === m ? disc : s.disc || 1; n[d] = (n[d] || 0) + 1; DB.edits[s.key] = { ...DB.edits[s.key], disc: d, track: n[d], ord: 1, u: Date.now() }; }
    return changed();
  }
  const l = DB.lists[route().arg], here = l.items.map((k, i) => i).filter(i => BYKEY.has(l.items[i])), mark = l.items[here[to]], [k] = l.items.splice(here[from], 1);
  l.items.splice(l.items.indexOf(mark) + (to > from ? 1 : 0), 0, k); // songs missing from this phone keep their places
  touch(l); render();
}

/* ---------- playing an album as a record ----------
   Its own screen. Each disc has two sides, split where the lengths come out closest. Side A stops when it ends, as a record does. */
let RC = null;
function sidesOf(al) {
  const out = [], live = al.songs.filter(s => !s.hid);
  for (const d of new Set(live.map(s => s.disc))) {
    const L = live.filter(s => s.disc === d), all = L.reduce((n, s) => n + s.dur, 0); let t = 0, best = 1, gap = Infinity;
    L.forEach((s, i) => { t += s.dur; if (i < L.length - 1 && Math.abs(all - 2 * t) < gap) { gap = Math.abs(all - 2 * t); best = i + 1; } });
    out.push(L.slice(0, best)); if (L.length > 1) out.push(L.slice(best));
  }
  return out;
}
const sideName = i => 'Side ' + String.fromCharCode(65 + i);
function openRecord(al) { RC = { al, sides: sidesOf(al), n: 0, over: false, was: false, auto: local.get('autoflip', false) }; closeSheet(); closeNow(); $('#rec').hidden = false; $('#rec').innerHTML = ''; if (P.repeat) { P.repeat = 0; send('repeat', 0); } playSide(0); }
function playSide(n) { RC.n = n; RC.over = false; RC.was = false; const q = RC.auto ? RC.sides.slice(n).flat() : RC.sides[n]; playSongs(q, 0, { name: `${RC.al.name}, ${tr(sideName(n))}`, go: 'album:' + RC.al.k }, false); drawRecord(); }
function closeRecord() { $('#rec').hidden = true; RC = null; }
function flip(n = (RC.n + 1) % RC.sides.length) { const e = $('#rec .plat'); e?.classList.add('flip'); setTimeout(() => { if (!RC) return; playSide(n); $('#rec .plat')?.classList.remove('flip'); }, matchMedia('(prefers-reduced-motion:reduce)').matches ? 0 : 420); }
function drawRecord() {
  if (!RC) return; const s = cur(), side = RC.sides[RC.n], at = s ? side.findIndex(x => x.key === s.key) : -1;
  if (at < 0 && s) { const m = RC.sides.findIndex(q => q.some(x => x.key === s.key)); if (m < 0) return closeRecord(); RC.n = m; const e = $('#rec .plat'); e?.classList.add('flip'); setTimeout(() => e?.classList.remove('flip'), 450); return drawRecord(); } // it flipped itself, or something else is playing
  if (P.playing) { RC.was = true; RC.over = false; } else if (RC.was && P.i === 0 && P.pos < 300 && RC.last === side.length - 1 && !RC.auto) RC.over = true; // rewound by itself: the side is done
  if (P.playing) RC.last = at;
  const al = RC.al, e = $('#rec'), live = e.querySelector('.plat'), next = (RC.n + 1) % RC.sides.length;
  e.style.setProperty('--c', shade(albumPaint(al)[0]));
  if (!live || e.dataset.k !== al.k) { e.dataset.k = al.k; e.innerHTML = `<div class="hdr"><button class="ib" data-act="rec-close" aria-label="Close">${ico('down')}</button><b class="cut">${esc(al.name)}</b><label class="af"><input type="checkbox" id="autoflip" ${RC.auto ? 'checked' : ''}>Flip by itself</label></div><div class="deck"><div class="plat"><span class="dk vinyl spin ${vinylFor(al) ? 'dz' : ''}" style="--vin:url(/art/${vinylFor(al)})"><span class="rot">${cover(al.cover, al.name, 'round')}</span><i class="sheen"></i></span></div><svg class="arm" viewBox="0 0 100 220" aria-hidden="true"><g><circle cx="78" cy="24" r="17" class="a1"/><path d="M78 24v118l-30 46" class="a2"/><path d="m53 180-12 19 9 6 12-19z" class="a3"/><circle cx="78" cy="24" r="7" class="a3"/></g></svg></div><div class="rin"></div>`; }
  e.querySelector('.dk').classList.toggle('still', !P.playing);
  e.querySelector('.rin').innerHTML = `<h1>${sideName(RC.n)}</h1><ol>${side.map((x, i) => `<li><button class="${i === at && !RC.over ? 'on' : ''}" data-act="rec-song" data-i="${i}"><span class="cut">${esc(x.title)}</span><span>${clock(x.dur)}</span></button></li>`).join('')}</ol><div class="two">${RC.over ? '' : `<button class="btn" data-act="toggle">${ico(P.playing ? 'pause' : 'play')}${P.playing ? 'Pause' : 'Play'}</button>`}<button class="btn ${RC.over ? 'main' : ''}" data-act="rec-flip">${ico('repeat')}${RC.over ? `Flip to ${sideName(next)}` : `Flip`}</button></div>`;
  tickRecord();
}
function tickRecord() { // the arm crosses the record as the side plays
  const g = $('#rec .arm g'); if (!RC || !g) return; const side = RC.sides[RC.n], at = Math.max(0, side.findIndex(x => x.key === cur()?.key)), all = side.reduce((n, s) => n + s.dur, 0), t = side.slice(0, at).reduce((n, s) => n + s.dur, 0) + nowPos();
  g.style.transform = `rotate(${RC.over || (!P.playing && !RC.was) ? -6 : 6 + 18 * Math.min(1, t / all)}deg)`;
}
setInterval(() => { if (RC && !document.hidden) tickRecord(); }, 500);
document.addEventListener('change', e => { if (e.target.id === 'autoflip') { RC.auto = e.target.checked; local.set('autoflip', RC.auto); const rest = RC.sides.slice(RC.n + 1).flat(); if (RC.auto) P.q.push(...rest); else P.q = P.q.filter((s, i) => i <= P.i || RC.sides[RC.n].includes(s)); sendQueue(); } });

/* ---------- the year in music ---------- */
let HIST = null, RY = { span: 'year' };
async function loadHistory() { const out = []; for (const [, t] of await shared('history')) for (const l of t.split('\n')) { const i = l.indexOf('\t'); if (i > 0 && +l.slice(0, i)) out.push([+l.slice(0, i), l.slice(i + 1)]); } out.sort((a, b) => a[0] - b[0]); HIST = out; if (route().go === 'recap') render(); }
function recap(span) {
  const now = new Date(), y = now.getFullYear(), from = span === 'year' ? +new Date(y, 0, 1) : span === 'last' ? +new Date(y - 1, 0, 1) : span === 'month' ? Date.now() - 30 * 864e5 : 0, to = span === 'last' ? +new Date(y, 0, 1) : Infinity;
  const H = HIST.filter(([t, k]) => t >= from && t < to && BYKEY.has(k)), tally = f => { const m = new Map(); for (const [t, k] of H) for (const x of f(BYKEY.get(k), t)) m.set(x, (m.get(x) || 0) + 1); return [...m].sort((a, b) => b[1] - a[1]); };
  const days = tally((s, t) => [new Date(t).toDateString()]), hours = Array(24).fill(0), seen = new Set(HIST.filter(([t]) => t < from).map(x => x[1])); for (const [t] of H) hours[new Date(t).getHours()]++;
  return { n: H.length, ms: H.reduce((n, [, k]) => n + BYKEY.get(k).dur, 0), songs: tally(s => [s]), albums: tally(s => s.al ? [s.al] : []), artists: tally(s => people(s.artist)), day: days[0], days: days.length, hours, fresh: new Set(H.map(x => x[1]).filter(k => !seen.has(k))).size, first: H[0], since: HIST[0]?.[0] };
}
const spanName = { year: () => String(new Date().getFullYear()), last: () => String(new Date().getFullYear() - 1), month: () => 'Last 30 days', all: () => 'All time' };
const hourName = h => new Date(2026, 0, 1, h).toLocaleTimeString(LANG.code, { hour: 'numeric' });
PAGES.recap = () => {
  if (!HIST) { loadHistory(); return sub('Your year in music') + '<div style="height:62px"></div>'; }
  const r = recap(RY.span), old = HIST.length && new Date(HIST[0][0]).getFullYear() < new Date().getFullYear(), spans = ['year', ...(old ? ['last'] : []), 'month', 'all'], min = Math.round(r.ms / 60000);
  const head = sub('Your year in music') + `<div style="height:62px"></div><div class="rc"><div class="pills" style="padding:0 0 18px">${spans.map(k => `<button class="pill ${k === RY.span ? 'on' : ''}" aria-pressed="${k === RY.span}" data-act="span" data-s="${k}">${spanName[k]()}</button>`).join('')}</div>`;
  if (!r.n) return head + `<h1>Nothing here yet</h1><p class="mute" style="margin-top:8px">Runout counts a song once you’ve heard half of it, or 30 seconds. Play some music and come back.</p></div>`;
  const top = r.albums.slice(0, 9), most = top[0]?.[1] || 1, peak = r.hours.indexOf(Math.max(...r.hours)), rowsOf = (L, f) => `<ol class="rk">${L.slice(0, 5).map(([x, n]) => `<li>${f(x)}<span class="mute">${plural(n, 'play')}</span></li>`).join('')}</ol>`;
  return head + `<h1 class="big1">${min.toLocaleString()} ${min === 1 ? 'minute' : 'minutes'}</h1><p>${cap(`${plural(r.n, 'play')} of ${plural(r.songs.length, 'song')} by ${plural(r.artists.length, 'artist')}, across ${plural(r.days, 'day')}.`)}</p>
${top.length > 1 ? `<h2>Your shelf, by plays</h2></div><div class="shelf rsh">${top.map(([a, n]) => spine(a, 'books').replace(/--h:\d+px/, `--h:${Math.round(70 + 170 * n / most)}px`).replace(/--w:\d+px/, '--w:clamp(30px,9vw,56px)')).join('')}</div><div class="rc">` : ''}
<h2>Top songs</h2>${rowsOf(r.songs, s => `${cover(coverOf(s), s.al?.name || s.title)}<div><b class="cut">${esc(s.title)}</b><small class="cut mute">${esc(s.artist)}</small></div>`)}
<h2>Top artists</h2>${rowsOf(r.artists, a => { const x = ARTISTS.get(norm(a)); return `${cover(x?.cover || '', a, 'round')}<div><b class="cut">${esc(a)}</b></div>`; })}
<h2>When you listen</h2><div class="hrs" role="img" aria-label="Plays by hour. The most are around ${hourName(peak)}">${r.hours.map((n, h) => `<i style="height:${Math.max(3, n / Math.max(...r.hours) * 100)}%" class="${h === peak ? 'on' : ''}"></i>`).join('')}</div><div class="hrl mute"><span>${hourName(0)}</span><span>${hourName(6)}</span><span>${hourName(12)}</span><span>${hourName(18)}</span><span>${hourName(23)}</span></div><p>Mostly around ${hourName(peak)}. Your biggest day was ${day(+new Date(r.day[0]))}, with ${plural(r.day[1], 'play')}.</p>
<div class="bts" style="padding:18px 0"><button class="btn main" data-act="recap-list">${ico('plus')}Make a playlist of these</button><button class="btn" data-act="recap-card">${ico('send')}${DESK ? 'Save as a picture' : 'Share as a picture'}</button></div><p class="mute">Counting since ${day(r.since)}, on every device that shares this library.</p></div>`;
};
async function recapPicture() {
  const r = recap(RY.span), cv = Object.assign(document.createElement('canvas'), { width: 1080, height: 1920 }), g = cv.getContext('2d'), W = 1080, top = r.albums.slice(0, 8), hi = top[0]?.[1] || 1; await Promise.all(['800 60px Display', '600 34px Text', '400 34px Text'].map(f => document.fonts.load(f)));
  g.fillStyle = '#12262b'; g.fillRect(0, 0, W, 1920); const T = (t, x, y, f, c = '#f0f5f1', w = 900) => { g.font = f; g.fillStyle = c; while (g.measureText(t).width > w && t.length > 3) t = t.slice(0, -2).trim() + '…'; g.fillText(t, x, y); };
  T(tr(RY.span === 'month' ? 'My last 30 days' : RY.span === 'all' ? 'My music' : 'My ' + spanName[RY.span]()), 88, 170, '800 74px Display'); T(Math.round(r.ms / 60000).toLocaleString(), 82, 390, '800 210px Display', '#f7c948'); T(tr('minutes of music'), 88, 455, '600 44px Text');
  const w = Math.min(104, (W - 176 - (top.length - 1) * 8) / Math.max(1, top.length)); let x = 88; const base = 1010;
  for (const [a, n] of top) { const h = 150 + 330 * n / hi, [c, t] = albumPaint(a); g.fillStyle = c; g.fillRect(x, base - h, w, h); g.fillStyle = '#ffffff22'; g.fillRect(x, base - h, 7, h); g.save(); g.translate(x + w / 2, base - h + 22); g.rotate(Math.PI / 2); g.font = '700 34px Display'; g.fillStyle = t; g.textBaseline = 'middle'; let s = a.name; while (g.measureText(s).width > h - 44 && s.length > 2) s = s.slice(0, -2).trim() + '…'; g.fillText(s, 0, 2); g.restore(); x += w + 8; }
  g.textBaseline = 'alphabetic'; g.fillStyle = '#0a171a'; g.fillRect(0, base, W, 16);
  T(tr('Top songs'), 88, 1110, '700 46px Display'); r.songs.slice(0, 5).forEach(([s, n], i) => { T(s.title, 88, 1180 + i * 88, '600 40px Text', '#f0f5f1', 860); T(s.artist, 88, 1218 + i * 88, '400 30px Text', '#a3baba', 860); });
  T(tr('Top artists'), 88, 1680, '700 46px Display'); T(r.artists.slice(0, 3).map(x => x[0]).join(', '), 88, 1744, '600 40px Text'); T(tr('Made with Runout'), 88, 1850, '400 30px Text', '#a3baba');
  return cv;
}

/* ---------- finding duplicates ---------- */
const plainTitle = s => norm(s).replace(/[([][^)\]]*\b(official|video|audio|lyrics?|letra|visuali[sz]er|hd|hq|4k|explicit|clean|edited|censored|feat|ft)\b[^)\]]*[)\]]/g, '').replace(/\s(feat|ft)\.? .*$/, '').replace(/[^\p{L}\p{N}]+/gu, '');
const lead = s => norm(people(s.artist)[0] || '').replace(/\s*-\s*topic$|vevo$/, '').replace(/[^\p{L}\p{N}]+/gu, '');
function duplicates() {
  const by = new Map(), no = new Set(local.get('notDupes', [])); for (const s of SONGS) { const t = plainTitle(s.title); if (!t) continue; const k = lead(s) + '|' + t; by.has(k) ? by.get(k).push(s) : by.set(k, [s]); }
  for (const [k, L] of [...by]) if (L.some(s => s.ex === 'E') && L.some(s => s.ex === 'C')) { by.set(k, L.filter(s => s.ex !== 'C')); by.set(k + '|clean', L.filter(s => s.ex === 'C')); } // an explicit and a clean copy are two different things
  const out = []; for (const [k, L] of by) { if (L.length < 2 || no.has(k)) continue; L.sort((a, b) => a.dur - b.dur); let g = [L[0]]; const done = () => { if (g.length > 1) out.push({ k, L: g.sort((a, b) => worth(b) - worth(a)) }); }; for (const s of L.slice(1)) { if (s.dur - g.at(-1).dur <= 4000) g.push(s); else { done(); g = [s]; } } done(); }
  return out.sort((a, b) => coll.compare(a.L[0].title, b.L[0].title));
}
const lossless = s => /\.(flac|wav|aiff?)$/i.test(s.key) || s.kbps > 500;
const worth = s => (lossless(s) ? 1000 : Math.min(400, s.kbps)) + (s.al ? 60 + Math.min(40, s.al.songs.length * 4) : 0) + (liked(s.key) ? 30 : 0) + Math.min(20, plays(s.key));
const quality = s => [s.key.split('.').pop().toUpperCase(), s.kbps && Math.round(s.kbps) + ' kbps', s.album || 'No album'].filter(Boolean).join(', ');
PAGES.dupes = () => {
  const all = duplicates(); DP = all;
  return sub('Duplicates') + `<div style="height:62px"></div><div class="empty" style="padding-top:0"><h1>Duplicates</h1><p>${all.length ? `${plural(all.length, 'song')} you have more than once. Pick the copy to keep, and the others are hidden, not deleted. Likes and playlists move to the one you keep.` : 'No song shows up twice. Different versions, like live ones, remixes and clean versions, don’t count.'}</p>${all.length > 1 ? `<button class="btn" data-act="dupe-all">Keep the best copy of each</button>` : ''}</div>`
    + all.map((d, i) => `<section class="dup"><h3>${esc(d.L[0].title)}<small>${esc(d.L[0].artist)}</small></h3>${d.L.map((s, j) => `<div class="dr">${cover(coverOf(s), s.al?.name || s.title)}<span class="tx"><span class="cut">${esc(quality(s))}</span><small class="cut">${exb(s)}${esc(s.key.split('/').pop())}${j ? '' : ' (best copy)'}</small></span><button class="ib" data-act="dupe-play" data-i="${i}" data-j="${j}" aria-label="Listen">${ico('play')}</button><button class="btn ${j ? '' : 'main'}" data-act="dupe-keep" data-i="${i}" data-j="${j}">Keep</button></div>`).join('')}<button class="lk" data-act="dupe-no" data-i="${i}">These aren’t duplicates</button></section>`).join('');
};
let DP = [];
function keepCopy(d, j) {
  const best = d.L[j], rest = d.L.filter(s => s !== best), now = Date.now();
  for (const s of rest) {
    if (liked(s.key) && !liked(best.key)) DB.likes[best.key] = { on: 1, u: now };
    for (const l of Object.values(DB.lists)) if (!l.del && l.items.includes(s.key)) { l.items = l.items.includes(best.key) ? l.items.filter(k => k !== s.key) : l.items.map(k => k === s.key ? best.key : k); l.u = now; }
  }
  return rest;
}

/* ---------- swapping playlists ----------
   A playlist travels as text, so it fits in any chat: titles, artists and lengths, no music. */
function matcher() {
  const m = new Map(); for (const s of BYKEY.values()) { const k = plainTitle(s.title); m.has(k) ? m.get(k).push(s) : m.set(k, [s]); }
  return w => { const L = (m.get(plainTitle(w.t)) || []).map(s => { const names = people(s.artist).map(norm), q = people(w.a).map(norm), same = q.some(a => names.some(n => n === a || n.includes(a) || a.includes(n))); return { s, v: (same ? 10 : 0) - (w.d ? Math.min(6, Math.abs(s.dur / 1000 - w.d) / 5) : 0) - (s.hid ? 2 : 0) }; }).filter(x => x.v > 3).sort((a, b) => b.v - a.v); return L[0]?.s; };
}
function fillWanted() { // songs a friend's playlist was missing, now that they're here
  let find, any = 0; for (const l of Object.values(DB.lists)) if (!l.del && l.want?.length) { find ||= matcher(); const left = []; for (const w of l.want) { const s = find(w); if (s) { if (!l.items.includes(s.key)) l.items.push(s.key); any++; } else left.push(w); } if (left.length < l.want.length) { l.want = left; l.u = Date.now(); } } if (any) save(); return any;
}
async function copyText(t, el) { try { await navigator.clipboard.writeText(t); return true; } catch { el.focus(); el.select(); return document.execCommand('copy'); } }

/* ---------- taps ---------- */
const refSongs = r => target(r)?.songs || [];
const ACT = {
  langs: () => langSheet(), lang: d => pickLang(d.code), 'close-sheet': () => closeSheet(), words: () => WORDS_IN.open(), 'words-off': () => WORDS_IN.off(), 'words-stop': () => WORDS_IN.stop(), 'words-clear': () => WORDS_IN.clear(),
  back, go: d => go(d.go, d.arg), open: d => { const t = target(d.to); if (t) go(t.kind, t.arg); },
  tab: d => { local.set('tab', d.t); render(); $('#view').scrollTop = 0; },
  row: d => { if (d.l === 'cur') return; if (d.l === 'queue') { P.i += 1 + +d.i; P.pos = 0; P.playing = true; send('jump', P.i); playerChanged(true); return; } const r = ROWS[d.l]; if (r.songs[d.i].hid) return songMenu(r.songs[d.i], d.l, +d.i); if (r.songs[d.i].id === cur()?.id && P.from?.go && P.from.go === r.from?.go) return openNow(); playSongs(r.songs, +d.i, r.from); },
  song: d => songMenu(ROWS[d.l].songs[d.i], d.l, +d.i), unqueue: d => dequeue(P.i + 1 + +d.i),
  menu: d => refMenu(d.ref),
  play: d => playSongs(refSongs(d.ref), P.base ? null : 0, { name: target(d.ref).name, go: d.ref }, !!P.base),
  shuffle: d => playSongs(refSongs(d.ref), null, { name: target(d.ref).name, go: d.ref }, true),
  'shuffle-all': () => playSongs(SONGS, null, { name: 'All songs' }, true),
  toggle: () => { P.pos = nowPos(); P.at = performance.now(); P.playing = !P.playing; send('toggle'); playerChanged(); },
  next: () => send('next'), prev: () => send('prev'), 'shuffle-mode': toggleShuffle,
  repeat: () => { P.repeat = (P.repeat + 1) % 3; send('repeat', P.repeat); playerChanged(); toast(['Repeat off', 'Repeating everything', 'Repeating this song'][P.repeat]); },
  lyrics: () => { if (!DESK) { lyr = !lyr; drawNow(); } else { route().go === 'lyrics' ? back() : go('lyrics'); playerChanged(true); } },
  line: d => { P.pos = +d.t; P.at = performance.now(); lyHold = 0; send('seek', Math.round(d.t)); tick(); },
  now: openNow, 'close-now': closeNow, like: () => like(cur()), 'now-more': () => songMenu(cur()), queue: () => openQueue(),
  'clear-queue': () => { P.q.length = P.i + 1; if (P.base) P.base = P.q.slice(); sendQueue(); },
  sleep: () => menu('<h2>Stop playing after</h2>', [...[15, 30, 45, 60].map(m => ['moon', m + ' minutes', () => { P.sleep = Date.now() + m * 6e4; send('sleep', m); playerChanged(true); toast(`Stopping in ${m} minutes`); }]), P.sleep && ['x', 'Turn off timer', () => { P.sleep = 0; send('sleep', 0); playerChanged(true); }]]),
  sort: d => menu('<h2>Sort by</h2>', Object.entries(SORTS[d.t]).map(([k, [n]]) => ['', n, () => { local.set('sort-' + d.t, k); render(); }, k === sorting(d.t)])),
  'rec-close': closeRecord, 'rec-flip': () => flip(), 'rec-song': d => { const s = RC.sides[RC.n][d.i], j = P.q.indexOf(s); if (j < 0) return; RC.over = false; P.i = j; P.pos = 0; P.at = performance.now(); P.playing = true; send('jump', j); playerChanged(true); },
  span: d => { RY.span = d.s; render(); }, 'recap-card': async () => savePicture(await recapPicture(), 'My music ' + spanName[RY.span]()),
  'recap-list': () => { const r = recap(RY.span), id = newList('Top songs, ' + spanName[RY.span]()); DB.lists[id].items = r.songs.slice(0, 50).map(x => x[0].key); save(); go('list', id); },
  'dupe-play': d => playSongs([DP[d.i].L[d.j]], 0, { name: 'Duplicates' }, false), 'dupe-keep': d => hide(keepCopy(DP[d.i], +d.j), true), 'dupe-all': () => hide(DP.flatMap(x => keepCopy(x, 0)), true), 'dupe-no': d => { local.set('notDupes', [...local.get('notDupes', []), DP[d.i].k]); render(); },
  'copy-list': async () => toast(await copyText($('#ptxt').value, $('#ptxt')) ? 'Copied' : 'Couldn’t copy. Select the text and copy it yourself.'), 'share-list': () => Native.shareText($('#ptxt').value),
  space: async d => { SND.space = d.m; local.set('sound', SND); $('#space').innerHTML = spaceUI(); if (!await Native.space(d.m) && P.playing) app.flat(); },
  between: d => { setSound({ mode: d.m }); $('#betw').innerHTML = betweenUI(); },
  'color-pick': d => { CO.c = d.c; CO.hsl = toHsl(d.c); drawColor(); }, 'color-save': () => saveColor(CO.c), 'color-auto': () => saveColor(''),
  'new-list': () => { nameList('New playlist', '', 'Create', n => go('list', newList(n))); $('#sheet form').insertAdjacentHTML('beforeend', `<button type="button" class="btn" data-act="new-smart">${ico('bolt')}Make a smart playlist instead</button>`); },
  'smart-edit': d => SMART.open(d.id), 'queue-save': () => { const L = P.q.slice(Math.max(0, P.i)); nameList('Save as a playlist', P.from?.radio ? P.from.name : '', 'Save', n => { const id = newList(n); DB.lists[id].items = [...new Set(L.map(s => s.key))]; touch(DB.lists[id]); go('list', id); }); },
  op: d => { const f = sheetActs[d.i][2], h = $('#sheet').innerHTML; f(); if ($('#sheet').innerHTML === h) closeSheet(); },
  'clean-go': () => {
    const q = $('#cq')?.checked, songs = CLN.L.filter(r => r.to && (!r.q || q)).map(r => r.to), no = CLN.L.length - songs.length; if (!songs.length) return toast('No clean songs to put in it yet');
    closeSheet(); const id = newList(CLN.name + ' (Clean)'); DB.lists[id].items = [...new Set(songs.map(s => s.key))]; touch(DB.lists[id]); go('list', id); toast(`Made with ${plural(songs.length, 'song')}${no ? `, ${no} left out` : ''}`);
  },
  unedit: () => { for (const s of editing) { const { ex, genre } = DB.edits[s.key] || {}; DB.edits[s.key] = { ...(ex && { ex }), ...(genre != null && !s.said && { genre }), u: Date.now() }; } after('Using the file’s tags', editing); },
  'add-music': () => { closeSheet(); APPLE.music(); }, 'apple-folder': () => { closeSheet(); APPLE.pick(); }, 'apple-own': () => { closeSheet(); APPLE.home(); },
  only: d => { closeSheet(); if (!!d.on !== ONLY) Native.only(!!d.on); },
  folder: d => { closeSheet(); Native.folder(d.how); }, 'show-folder': () => Native.show(),
  pull, 'pull-play': d => { closeSheet(); ACT.play(d); },
  offer: () => { const o = OFFER; OFFER = null; local.set('offerDone', o.t); playSongs(o.songs, 0, { name: o.label }, false, o.pos); render(); },
  'offer-no': () => { local.set('offerDone', OFFER.t); OFFER = null; render(); },
  'lyric-hit': d => { const { s, l } = LYH[d.i], L = LYH.map(h => h.s); playSongs(L, +d.i, { name: 'Lyric search' }, false, l.t ? Math.max(0, Math.round(l.t) - 400) : 0); },
  'order-done': () => { ordering = null; render(); toast('Order saved'); },
  'unhide-all': () => hide(hiddenSongs(), false),
  cover: d => setCover(d.v), 'cover-drop': d => dropCover(d.v), 'cover-find': () => findCovers(),
  clear: () => { query = ''; render(); $('#q').focus(); }, settings,
  allow: () => { asked = true; Native.askPermission(); }, 'settings-app': () => Native.openSettings(),
  rescan: () => { closeSheet(); toast('Looking for new music'); Native.rescan(); }
};
document.addEventListener('click', e => {
  if (e.target.id === 'scrim') return closeSheet();
  const b = e.target.closest('[data-act],[data-go]'); if (!b) return;
  ACT[b.dataset.act || 'go'](b.dataset);
  if (b.dataset.go === 'search' && !b.dataset.act && !query) $('#q')?.focus();
});
document.addEventListener('submit', e => { e.preventDefault(); onForm?.(e.target.elements); });
document.addEventListener('contextmenu', e => { if (e.target.closest('input,textarea')) return; e.preventDefault(); const r = e.target.closest('.row[data-id]')?.querySelector('[data-act=song]'); if (r) ACT.song(r.dataset); const l = e.target.closest('[data-list]'); if (l) refMenu('list:' + l.dataset.list); const a = e.target.closest('.al,.spine'); if (a?.dataset.arg) refMenu('album:' + a.dataset.arg); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') { if (!DESK || !$('#sheet').hidden) back(); return; } if (DESK && keys(e)) return e.preventDefault(); if (e.key === 'Enter' && e.target.id === 'q') e.target.blur(); });
let tabbed = false; // Space presses a button only if Tab chose it; otherwise it plays and pauses
document.addEventListener('pointerdown', () => { tabbed = false; }, true);
function keys(e) {
  if (e.key === 'Tab') tabbed = true;
  const typing = e.target.matches?.('textarea,input:not([type=range]):not([type=checkbox])'), cmd = e.metaKey || e.ctrlKey;
  if (cmd && (e.key === 'f' || e.key === 'k')) { go('search'); $('#q').focus(); $('#q').select(); return true; }
  if (typing || !$('#sheet').hidden) return false;
  if (e.key === ' ' && !(tabbed && e.target.matches?.('button'))) { if (cur()) ACT.toggle(); return true; }
  if (cmd && e.key === 'ArrowRight') { ACT.next(); return true; }
  if (cmd && e.key === 'ArrowLeft') { ACT.prev(); return true; }
  return e.altKey && e.key === 'ArrowLeft' ? (back(), true) : false;
}
let resizeTimer; let wide = innerWidth; addEventListener('resize', () => { if (innerWidth === wide) return; wide = innerWidth; clearTimeout(resizeTimer); resizeTimer = setTimeout(render, 120); });
document.addEventListener('visibilitychange', () => { if (document.hidden && saveTimer) save(true); if (document.hidden && saveSoon) keepLearned(); });
addEventListener('pagehide', () => { if (saveSoon) keepLearned(); });
let toastTimer; function toast(t) { const e = $('#toast'); e.textContent = tr(t); e.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => e.classList.remove('on'), 2200); }

/* ---------- start, and calls from the phone ---------- */
function relink() { // after a rebuild, point the queue at the fresh song objects
  const f = s => BYID.get(s.id) || s; P.q = P.q.map(f); if (P.base) P.base = P.base.map(f);
}
async function refresh(quiet) {
  const n = SONGS.length, changed = await loadLibrary();
  for (const c of bad) if (c[0] === 'c') bad.delete(c); // a synced cover may have landed since
  if (LY.none) LY = {};
  const files = JSON.stringify(DB); for (const o of await (await fetch('/api/data')).json()) merge(o);
  if (changed || JSON.stringify(DB) !== files) { build(); relink(); if (!(route().go === 'search' && document.activeElement?.id === 'q')) render(); playerChanged(true); }
  WORDS = null; await loadLoudness(); findOffer(); if (fillWanted()) render();
  if (!quiet) toast(SONGS.length > n ? `Found ${plural(SONGS.length - n, 'new song')}` : 'No new music found');
}
/** The phone started something by itself: take over its queue. */
async function requeue() { const st = await fetch('/api/player').then(r => r.json()); P.q = (st.q || []).map(w => BYID.get(w.i) || { id: w.i, key: w.k, title: w.t, artist: w.a, album: w.l, cover: w.c, dur: w.d }); P.base = null; P.from = null; keepBase(); app.state({ i: st.i ?? -1, playing: !!st.playing, pos: st.pos || 0, dur: st.dur || 0, repeat: st.repeat || 0, sleep: st.sleep || 0 }); }
let booted = false;
window.app = {
  back,
  resumed() { if (booted) { takePlays(); refresh(true); ALARM.wake(); } },
  permission() { refresh(true).then(() => { if (denied) render(); else Native.save(JSON.stringify(DB)); }); },
  rescanned() { refresh(false); },
  incoming() { if (booted) takeShared(); },
  async switched(ok) {
    if (!ok) return toast(tt`Couldn’t make the ${MF()} folder`);
    P.q = []; P.base = null; P.i = -1; P.playing = false; sendQueue(); // the old queue may hold songs from elsewhere
    await refresh(true); save(true); render();
    toast(ONLY ? tt`Showing only ${MF()}` : 'Showing all music on this phone');
  },
  saved(ok) { sharedOk = ok; }, update: d => UPDATE.said(d),
  played() { if (!document.hidden) takePlays(); },
  flat() { const eq = TONE.state.eq || TONE.state.pitch; SND.space = 'off'; local.set('sound', SND); if ($('#space')) $('#space').innerHTML = spaceUI(); if (eq) TONE.flat(); toast(eq ? 'This computer can’t change the sound, so 3D sound, pitch and the equalizer are off' : '3D sound doesn’t work on this computer, so it’s off'); },
  alarm() { if (booted) requeue().then(ALARM.wake); },
  failed(t) { toast(t ? tt`Couldn’t play ${t}` : 'Couldn’t play that file'); },
  state(s) { if (!booted) return; P.i = s.i; P.playing = s.playing; P.pos = s.pos; P.at = performance.now(); P.dur = s.dur; P.repeat = s.repeat; P.sleep = s.sleep; playerChanged(); }
};
(async () => {
  ME = Native.device(); // a language that's in use is already in place: lang.js runs first
  const [, data, st] = await Promise.all([loadLibrary(), fetch('/api/data').then(r => r.json()), Native.snapshot ? Native.snapshot() : fetch('/api/player').then(r => r.json())]);
  data.forEach(merge); build(); await loadLoudness();
  const old = w => BYID.get(w.i) || { id: w.i, key: w.k, title: w.t, artist: w.a, album: w.l, cover: w.c, dur: w.d };
  P.q = (st.q || []).map(old);
  const base = local.get('base', null); if (base && P.q.length) { const m = new Map(P.q.map(s => [s.id, s])); P.base = base.map(i => m.get(i)).filter(Boolean); }
  booted = true; TONE.wake();
  render(); app.state({ i: st.i ?? -1, playing: !!st.playing, pos: st.pos || 0, dur: st.dur || 0, repeat: st.repeat || 0, sleep: st.sleep || 0 });
  send('loop', ''); skipCrashed(); setSound({}); if (Native.space && SND.space && SND.space !== 'off') Native.space(SND.space); takePlays(); findOffer(); takeShared(); THEME.follow(); if (!ALARM.up) firstLang(); UPDATE.wake(); ALARM.wake();
})();
