/* Smart playlists, song radio and looping a part of a song. */

/* ---------- smart playlists ----------
   Kept with the other playlists as { name, items: [], smart: { any, r: [[field, how, value]…], by, max } }, and worked out when shown. */
const SMART = (() => {
  const DAY = 864e5, num = v => +v || 0, has = (t, v) => norm(t).includes(norm(String(v)).trim()), bpm = s => { const m = MIX[s.key], b = (m?.i || m?.o)?.[0]; return b ? Math.round(b) : 0; };
  // field: [name, kind of value, { how: [words, test(song, value)] }]
  const F = {
    liked: ['Liked', '', { yes: ['is liked', s => liked(s.key)], no: ['isn’t liked', s => !liked(s.key)] }],
    genre: ['Genre', 'genre', { is: ['is', (s, v) => s.genres.some(g => genreKey(g) === v)], not: ['isn’t', (s, v) => !s.genres.some(g => genreKey(g) === v)] }],
    artist: ['Artist', 'text', { is: ['includes', (s, v) => has(s.artist, v)], not: ['doesn’t include', (s, v) => !has(s.artist, v)] }],
    album: ['Album', 'text', { is: ['includes', (s, v) => has(s.album, v)], not: ['doesn’t include', (s, v) => !has(s.album, v)] }],
    title: ['Title', 'text', { is: ['includes', (s, v) => has(s.title, v)], not: ['doesn’t include', (s, v) => !has(s.title, v)] }],
    year: ['Year', 'year', { from: ['is or is after', (s, v) => s.year >= num(v)], to: ['is or is before', (s, v) => s.year > 0 && s.year <= num(v)] }],
    plays: ['Times played', 'count', { more: ['is at least', (s, v) => plays(s.key) >= num(v)], less: ['is at most', (s, v) => plays(s.key) <= num(v)] }],
    played: ['Last played', 'days', { in: ['in the last', (s, v) => Date.now() - lastPlay(s.key) <= num(v) * DAY], not: ['not in the last', (s, v) => Date.now() - lastPlay(s.key) > num(v) * DAY] }],
    added: ['Added', 'days', { in: ['in the last', (s, v) => Date.now() / 1000 - s.added <= num(v) * 86400], not: ['not in the last', (s, v) => Date.now() / 1000 - s.added > num(v) * 86400] }],
    len: ['Length', 'min', { less: ['is under', (s, v) => s.dur < num(v) * 6e4], more: ['is over', (s, v) => s.dur > num(v) * 6e4] }],
    label: ['Label', 'label', { is: ['is', (s, v) => (s.ex || 'N') === v], not: ['isn’t', (s, v) => (s.ex || 'N') !== v] }],
    tempo: ['Tempo', 'bpm', { more: ['is at least', (s, v) => bpm(s) >= num(v)], less: ['is at most', (s, v) => bpm(s) > 0 && bpm(s) <= num(v)] }]
  };
  const START = { genre: () => [...GENRES.values()].sort((a, b) => b.songs.length - a.songs.length)[0]?.k || '', text: () => '', year: () => 2020, count: () => 5, days: () => 30, min: () => 4, label: () => 'C', bpm: () => 120 };
  const day = () => Math.floor(Date.now() / DAY), BY = {
    added: ['Recently added', (a, b) => b.added - a.added], plays: ['Most played', (a, b) => plays(b.key) - plays(a.key)], old: ['Played longest ago', (a, b) => lastPlay(a.key) - lastPlay(b.key)], recent: ['Played recently', (a, b) => lastPlay(b.key) - lastPlay(a.key)],
    artist: ['Artist', byName(s => s.artist)], title: ['Title', byName(s => s.title)], year: ['Newest first', (a, b) => b.year - a.year], random: ['Shuffled, new every day', (a, b) => hash(a.key + day()) - hash(b.key + day())]
  };
  const usable = ([f, h, v]) => F[f]?.[2][h] && (F[f][1] !== 'text' || String(v ?? '').trim());
  function pick(q) {
    const R = (q.r || []).filter(usable).map(([f, h, v]) => { const t = F[f][2][h][1]; return s => t(s, v); });
    const L = SONGS.filter(s => !R.length || (q.any ? R.some(t => t(s)) : R.every(t => t(s)))), by = BY[q.by]?.[1]; if (by) L.sort(by); return q.max ? L.slice(0, q.max) : L;
  }
  let seen = new WeakMap(), stamp = 0; // a page asks for the same list many times over
  const songs = l => { const h = seen.get(l); if (h && h.of === SONGS && h.stamp === stamp && h.day === day()) return h.L; const L = pick(l.smart); seen.set(l, { L, of: SONGS, stamp, day: day() }); return L; };

  const IDEAS = [['Liked, not played lately', { r: [['liked', 'yes'], ['played', 'not', 90]], by: 'old', max: 50 }], ['Never played', { r: [['plays', 'less', 0]], by: 'random', max: 50 }], ['Added this month', { r: [['added', 'in', 30]], by: 'added' }], ['On repeat', { r: [['played', 'in', 30], ['plays', 'more', 5]], by: 'plays', max: 30 }], ['Quick songs', { r: [['len', 'less', 2.5]], by: 'random', max: 50 }], ['Upbeat', { r: [['tempo', 'more', 120]], by: 'random', max: 50 }]];
  let E = null; // what's being edited: { id, name, q }
  const opt = (v, n, on) => `<option value="${esc(v)}" ${String(v) === String(on) ? 'selected' : ''}>${n}</option>`;
  function value(i, [f, , v]) {
    const k = F[f][1], n = (unit, max, step = 1) => `<input type="number" inputmode="decimal" data-sm="v" data-i="${i}" min="0" max="${max}" step="${step}" value="${esc(v)}" aria-label="${F[f][0]}">${unit ? `<span class="mute">${unit}</span>` : ''}`;
    if (k === 'genre') return `<select data-sm="v" data-i="${i}" aria-label="Genre">${[...GENRES.values()].sort(byName(g => g.name)).map(g => opt(g.k, esc(g.name), v)).join('')}</select>`;
    if (k === 'label') return `<select data-sm="v" data-i="${i}" aria-label="Label">${[['E', 'Explicit'], ['C', 'Clean'], ['N', 'None']].map(([a, b]) => opt(a, b, v)).join('')}</select>`;
    if (k === 'text') return `<input data-sm="v" data-i="${i}" autocomplete="off" value="${esc(v)}" aria-label="${F[f][0]}">`;
    return { year: () => n('', 2999), count: () => n('times', 9999), days: () => n('days', 9999), min: () => n('minutes', 999, .5), bpm: () => n('beats a minute', 300) }[k]?.() || '';
  }
  const tally = () => { const L = pick(E.q), noBeat = E.q.r.some(r => r[0] === 'tempo') && !SONGS.some(bpm); return noBeat ? 'Runout learns tempos when Automix is on. Turn it on in Settings first.' : L.length ? `${plural(L.length, 'song')}, ${length(L.reduce((n, s) => n + s.dur, 0))}` : 'No songs match yet.'; };
  function draw() {
    const y = $('#sheet').dataset.kind === 'smart' ? $('#sheet').scrollTop : 0, { q } = E;
    sheet(`<div class="hd"><div><h2>${E.id ? 'Edit rules' : 'New smart playlist'}</h2><p class="mute">It fills itself from these rules, and changes as your library does.</p></div></div><form class="sm">${E.id ? '' : `<div class="idea">${IDEAS.map(([n], i) => `<button type="button" class="pill" data-act="sm-idea" data-i="${i}">${n}</button>`).join('')}</div>`}<label>Name<input class="nmx" name="name" required maxlength="80" autocomplete="off" value="${esc(E.name)}"></label>
<div class="two2"><label>Songs match<select data-sm="any">${opt('', 'All of these', q.any ? '1' : '')}${opt('1', 'Any of these', q.any ? '1' : '')}</select></label></div>${q.r.map((r, i) => `<div class="smr"><select data-sm="f" data-i="${i}" aria-label="What to look at">${Object.entries(F).map(([k, [n]]) => opt(k, n, r[0])).join('')}</select><select data-sm="h" data-i="${i}" aria-label="How">${Object.entries(F[r[0]][2]).map(([k, [n]]) => opt(k, n, r[1])).join('')}</select>${F[r[0]][1] ? `<div class="v">${value(i, r)}</div>` : ''}<button type="button" class="ib" data-act="sm-drop" data-i="${i}" aria-label="Remove this rule">${ico('x')}</button></div>`).join('')}<button type="button" class="btn" data-act="sm-add">${ico('plus')}Add a rule</button>
<div class="two2"><label>Order<select data-sm="by">${Object.entries(BY).map(([k, [n]]) => opt(k, n, q.by)).join('')}</select></label><label>At most<select data-sm="max">${[[0, 'No limit'], ...[10, 25, 50, 100, 200].map(n => [n, plural(n, 'song')])].map(([v, n]) => opt(v, n, q.max || 0)).join('')}</select></label></div><p class="smn" id="smn">${tally()}</p><div class="two cb"><button class="btn main">Save</button></div></form>`, 'smart');
    $('#sheet').scrollTop = y;
    onForm = f => { const n = f.name.value.trim(); if (!n) return; closeSheet(); const id = E.id || newList(n), l = DB.lists[id]; l.name = n; l.smart = E.q; l.items = []; touch(l); route().go === 'list' && route().arg === id ? render() : go('list', id); };
  }
  function open(id) { const l = id && DB.lists[id]; E = l ? { id, name: l.name, q: JSON.parse(JSON.stringify(l.smart)) } : { name: '', q: { r: [['liked', 'yes']], by: 'added', max: 0 } }; draw(); }
  document.addEventListener('input', e => { if (E && e.target.closest?.('.sm') && e.target.name === 'name') E.name = e.target.value; if (E && e.target.dataset?.sm === 'v' && e.target.tagName === 'INPUT') { E.q.r[e.target.dataset.i][2] = e.target.type === 'number' ? +e.target.value : e.target.value; $('#smn').textContent = tr(tally()); } });
  document.addEventListener('change', e => {
    const k = e.target.dataset?.sm, v = e.target.value; if (!k || !E) return; const r = E.q.r[e.target.dataset.i];
    if (k === 'f') { r[0] = v; r[1] = Object.keys(F[v][2])[0]; r[2] = START[F[v][1]]?.(); } else if (k === 'h') r[1] = v; else if (k === 'v') { if (e.target.tagName === 'INPUT') return; r[2] = v; } else if (k === 'any') E.q.any = !!v; else if (k === 'by') E.q.by = v; else if (k === 'max') E.q.max = +v;
    draw();
  });
  return { songs, pick, open, fresh: () => { stamp++; }, acts: {
    'new-smart': () => open(), 'sm-add': () => { E.q.r.push(['genre', 'is', START.genre()]); draw(); }, 'sm-drop': d => { E.q.r.splice(+d.i, 1); draw(); },
    'sm-idea': d => { const [n, q] = IDEAS[d.i]; E.name = tr(n); E.q = { any: false, max: 0, ...JSON.parse(JSON.stringify(q)) }; draw(); }
  } };
})();

/* ---------- song radio ----------
   Lines up songs that go with one you pick: by genre above all, then who's on it, playlists they share, era and tempo. */
const RADIO = (() => {
  const beat = s => { const m = MIX[s.key]; return (m?.i || m?.o)?.[0] || 0; };
  function next(seeds, n, not = new Set()) {
    const total = SONGS.length || 1, seedKeys = new Set(seeds.map(s => s.key)), G = new Map(), A = new Map(), add = (m, k, v) => m.set(k, (m.get(k) || 0) + v);
    for (const s of seeds) { for (const g of s.genres) add(G, genreKey(g), 1 / seeds.length); for (const p of people(s.artist)) add(A, norm(p), 1 / seeds.length); }
    const rare = k => Math.log(1 + total / (GENRES.get(k)?.songs.length || total)) / Math.log(1 + total); // sharing "Dream Pop" says more than sharing "Pop"
    const mates = new Map(); for (const l of lists()) if (!l.smart && l.items.length < 400 && l.items.some(k => seedKeys.has(k))) for (const k of l.items) add(mates, k, 1);
    const year = seeds.filter(s => s.year), y0 = year.length ? year.reduce((a, s) => a + s.year, 0) / year.length : 0, b0 = seeds.length === 1 ? beat(seeds[0]) : 0, near = (a, b) => { let d = 9; for (const f of [1, 2, .5]) d = Math.min(d, Math.abs(Math.log2(a / (b * f)))); return Math.max(0, 1 - d * 5); };
    const P0 = SONGS.filter(s => !seedKeys.has(s.key) && !not.has(s.key) && s.dur > 6e4 && s.dur < 9e5).map(s => {
      let v = 0; for (const g of s.genres) { const k = genreKey(g); if (G.has(k)) v += G.get(k) * (1.2 + 2.4 * rare(k)); }
      for (const p of people(s.artist)) if (A.has(norm(p))) v += 1.5 * A.get(norm(p));
      if (seeds.some(x => x.al && x.al === s.al)) v += .3; if (mates.has(s.key)) v += Math.min(1.6, .8 * mates.get(s.key));
      if (y0 && s.year) v += .8 * Math.max(0, 1 - Math.abs(s.year - y0) / 15); if (b0 && beat(s)) v += .7 * near(b0, beat(s));
      if (liked(s.key)) v += .35; v += Math.min(.3, plays(s.key) * .03); if (Date.now() - lastPlay(s.key) < 36e5 * 3) v -= .9;
      return { s, v: v + Math.random() * .9 }; // some luck, so it's different each time
    }).sort((a, b) => b.v - a.v);
    const out = [], count = new Map(), cap = Math.max(3, Math.ceil(n / Math.max(4, Math.min(12, ARTISTS.size)))), last = () => out.length ? norm(people(out.at(-1).artist)[0] || '') : norm(people(seeds[0]?.artist || '')[0] || '');
    for (let strict = 1; strict >= 0 && out.length < n; strict--) for (let i = 0; i < P0.length && out.length < n;) { const a = norm(people(P0[i].s.artist)[0] || ''); if (strict && (a === last() || (count.get(a) || 0) >= cap)) { i++; continue; } out.push(P0[i].s); count.set(a, (count.get(a) || 0) + 1); P0.splice(i, 1); if (strict) i = 0; }
    return out;
  }
  function start(seeds, name) {
    seeds = seeds.filter(s => !s.hid); if (!seeds.length) return toast('Every song here is hidden');
    const one = seeds.length === 1, L = next(seeds, 50); if (L.length < 3) return toast('There aren’t enough other songs for a radio yet');
    playSongs(one ? [seeds[0], ...L] : L, 0, { name: tt`${name} radio`, radio: seeds.slice(0, 60).map(s => s.key) }, false); toast('Radio started');
  }
  let busy = false;
  /** Keeps it going: more songs when the end is near. */
  function more() {
    const k = P.from?.radio; if (!k || busy || !P.playing || P.repeat || P.i < 0 || P.q.length - P.i > 6) return; busy = true;
    const seeds = k.map(x => BYKEY.get(x)).filter(Boolean), L = next([...seeds, ...P.q.slice(-3)], 25, new Set(P.q.slice(-400).map(s => s.key))); if (L.length) { P.q.push(...L); P.base?.push(...L); sendQueue(); } busy = false;
  }
  return { start, more, next };
})();

/* ---------- looping a part of a song ---------- */
const LOOP = (() => {
  let L = null, draft = null, timer = 0; // L: { id, a, b } in milliseconds
  const len = () => P.dur || cur()?.dur || 0, fine = t => { const s = Math.max(0, t) / 1000; return Math.floor(s / 60) + ':' + (s % 60).toFixed(1).padStart(4, '0'); };
  function set(v) { L = v; send('loop', v ? JSON.stringify({ i: v.id, a: Math.round(v.a), b: Math.round(v.b) }) : ''); if (v && (nowPos() < v.a || nowPos() > v.b)) ACT.line({ t: v.a }); playerChanged(true); }
  /** The song changed: a loop belongs to one song. */
  const check = () => { if (L && cur()?.id !== L.id) L = null; if (draft && cur()?.id !== draft.id) { draft = null; if ($('#sheet').dataset.kind === 'loop' && !$('#sheet').hidden) closeSheet(); } };
  const chip = () => L ? `<button class="lchip" data-act="loop" aria-label="Looping from ${clock(L.a)} to ${clock(L.b)}. Change">${ico('repeat')}${clock(L.a)}–${clock(L.b)}</button>` : '';
  function open() {
    const s = cur(); if (!s) return; if (len() < 3000) return toast('This song is too short to loop'); const p = nowPos();
    draft = L ? { ...L } : { id: s.id, a: Math.max(0, p), b: Math.min(len(), Math.max(0, p) + 15000), fresh: true }; if (draft.b - draft.a < 1000) draft.a = Math.max(0, draft.b - 15000); draw(); clearInterval(timer);
    timer = setInterval(() => { const e = $('#lpos'); if (!e || !draft) return clearInterval(timer); e.style.left = nowPos() / len() * 100 + '%'; }, 200);
  }
  const lyricLine = () => LY.key === cur()?.key && LY.lines?.length > 1 && LY.lines.some(l => l.t > 0);
  function draw() {
    const d = draft, T = len(), side = (k, name, verb) => `<div><span class="mute">${name}</span><b>${fine(d[k])}</b><button class="btn" data-act="loop-here" data-k="${k}">${verb}</button><div class="nud"><button class="btn" data-act="loop-nudge" data-k="${k}" data-by="-500" aria-label="Half a second earlier">−</button><button class="btn" data-act="loop-nudge" data-k="${k}" data-by="500" aria-label="Half a second later">+</button></div></div>`;
    sheet(`<div class="hd"><div><h2>Loop a section</h2><p class="mute">Let the song play, and press when the part starts and ends.</p></div></div><div class="lbar" aria-hidden="true"><i style="left:${d.a / T * 100}%;width:${(d.b - d.a) / T * 100}%"></i><b id="lpos" style="left:${nowPos() / T * 100}%"></b></div><div class="lse">${side('a', 'From', 'Start here')}${side('b', 'To', 'End here')}</div>${lyricLine() ? `<div style="padding:0 var(--pad) 12px"><button class="btn wide" data-act="loop-line">${ico('mic')}Use the line being sung</button></div>` : ''}<div class="two cb">${L ? '<button class="btn" data-act="loop-off">Stop looping</button>' : ''}<button class="btn main" data-act="loop-go">${L ? 'Save' : 'Loop it'}</button></div>`, 'loop');
  }
  const live = () => { if (L) set({ id: draft.id, a: draft.a, b: draft.b }); draw(); }, tidy = k => { const T = len(), d = draft; d.a = Math.max(0, Math.min(d.a, T - 1000)); d.b = Math.max(1000, Math.min(d.b, T)); if (d.b - d.a < 1000) k === 'a' ? d.b = Math.min(T, d.a + (d.fresh ? 15000 : 1000)) : d.a = Math.max(0, d.b - 1000); if (d.b - d.a < 1000) d.a = d.b - 1000; };
  return { check, chip, open, set, get on() { return L; }, acts: {
    loop: open, 'loop-here': d => { draft[d.k] = nowPos(); tidy(d.k); live(); }, 'loop-nudge': d => { draft[d.k] += +d.by; tidy(d.k); live(); }, 'loop-off': () => { set(null); closeSheet(); toast('Stopped looping'); },
    'loop-go': () => { const { id, a, b } = draft; set({ id, a, b }); if (!P.playing) ACT.toggle(); closeSheet(); toast(`Looping ${clock(a)} to ${clock(b)}`); },
    'loop-line': () => { const p = nowPos() + 200, T = LY.lines; let i = T.findIndex((l, j) => l.s && (T[j + 1]?.t ?? Infinity) > p); if (i < 0) return; draft.a = Math.max(0, T[i].t - 150); draft.b = Math.min(len(), T.slice(i + 1).find(l => l.t > T[i].t)?.t ?? len()); draft.fresh = false; tidy('b'); live(); }
  } };
})();
