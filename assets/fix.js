'use strict';
/* Finding song info: asks look.js to look songs up, then shows every suggestion before changing anything. */
let FX = { mode: 'idle' }, fxTimer = 0;
const looked = new Set(local.get('looked', []));
const lookedAl = new Set(local.get('lookedAl', []));
async function findInfo(songs) {
  FX = { mode: 'run', done: 0, total: songs.length }; route().go === 'fix' ? render() : go('fix');
  await ask('/api/lookup', { songs: songs.map(s => { const e = DB.edits[s.key] || {}; return { key: s.key, title: s.title, artist: s.artist, album: s.album, dur: s.dur, genre: !s.genres.length, locked: !!(e.title || e.artist || e.album || e.ord), hasCover: !!e.cover }; }) });
  pollFix();
}
async function findLabels(songs) {
  FX = { mode: 'run', kind: 'labels', done: 0, total: songs.length }; route().go === 'fix' ? render() : go('fix');
  await ask('/api/lookup', { labelsOnly: true, songs: songs.map(s => ({ key: s.key, title: s.title, artist: s.artist, album: s.album, dur: s.dur })) });
  pollFix();
}
/** Labels are used right away, like lyrics. One that's already there, from you or from the file, is never replaced. */
function useLabels(rs) {
  const n = { E: 0, C: 0 }; for (const r of rs) { const s = BYKEY.get(r.key); if (!r.ex || !s || s.ex || DB.edits[r.key]?.ex) continue; DB.edits[r.key] = { ...DB.edits[r.key], ex: r.ex, u: Date.now() }; n[r.ex]++; }
  if (n.E + n.C) { save(true); build(); relink(); } return n;
}
async function findGenres(songs) {
  FX = { mode: 'run', kind: 'genres', done: 0, total: songs.length }; route().go === 'fix' ? render() : go('fix');
  await ask('/api/lookup', { genresOnly: true, songs: songs.map(s => ({ key: s.key, title: s.title, artist: s.artist, album: s.album, dur: s.dur })) });
  pollFix();
}
/** Only for songs with no genre. When a song can't be found, its artist's usual genre is used, if there is a clear one. */
function useGenres(rs) {
  let n = 0; const set = (s, g) => { DB.edits[s.key] = { ...DB.edits[s.key], genre: g, u: Date.now() }; s.genres = genresOf(g, true); n++; }, open = s => s && !s.genres.length && DB.edits[s.key]?.genre == null;
  for (const r of rs) { const s = BYKEY.get(r.key), g = genresOf(r.genre).join('; '); if (g && open(s)) set(s, g); }
  const by = {}; for (const s of SONGS) if (s.genres.length && s.artist !== 'Unknown artist') { const m = by[lead(s)] ||= { n: 0 }; m.n++; m[' ' + s.genres[0]] = (m[' ' + s.genres[0]] || 0) + 1; }
  for (const r of rs) { const s = BYKEY.get(r.key), m = open(s) && s.artist !== 'Unknown artist' && by[lead(s)]; if (!m) continue; const [g, c] = Object.entries(m).filter(([k]) => k !== 'n').sort((a, b) => b[1] - a[1])[0]; if (c / m.n >= .6) set(s, g.slice(1)); }
  if (n) { save(true); build(); relink(); } return n;
}
async function findAlternates(als) {
  FX = { mode: 'run', kind: 'covers', done: 0, total: als.length }; route().go === 'fix' ? render() : go('fix');
  await ask('/api/lookup', { albums: als.map(a => ({ key: a.k, artist: a.artist, album: a.name, titles: a.songs.map(s => s.title) })) });
  pollFix();
}
// Re-releases often carry the same art as a slightly different file: compare tiny versions of the pictures instead.
const tiny = new Map(), tinyBox = Object.assign(document.createElement('canvas'), { width: 8, height: 8 }).getContext('2d', { willReadFrequently: true });
async function glimpse(c) {
  if (!tiny.has(c)) { const im = new Image(); im.src = '/art/' + c; try { await im.decode(); tinyBox.drawImage(im, 0, 0, 8, 8); tiny.set(c, [...tinyBox.getImageData(0, 0, 8, 8).data]); } catch { tiny.set(c, null); } }
  return tiny.get(c);
}
const twins = (a, b) => a && b && a.reduce((n, v, i) => n + Math.abs(v - b[i]), 0) / a.length < 7;
async function distinct(list, against) {
  const have = []; for (const c of against) have.push(await glimpse(c));
  const out = []; for (const o of list) { const g = await glimpse(o.c); if (g && !have.some(h => twins(h, g))) { have.push(g); out.push(o); } }
  return out;
}
async function coversFound(rs) {
  const out = [], keep = [];
  for (const r of rs) {
    const a = ALBUMS.get(r.key); if (!a) continue;
    lookedAl.add(r.key);
    const d = DB.albums[r.key] || {}, found = (await distinct(r.found, [a.auto, a.cover, ...(d.covers || [])])).slice(0, 8);
    if (found.length) { out.push(r.key); keep.push([r.key, found]); }
  }
  if (keep.length && !await ask('/api/covers', keep.flatMap(([, f]) => f.map(o => o.c)))) { toast('Couldn’t save the covers'); return []; }
  for (const [k, f] of keep) { const d = DB.albums[k] || {}; DB.albums[k] = { ...d, covers: [...(d.covers || []), ...f.map(o => o.c)], names: { ...d.names, ...Object.fromEntries(f.map(o => [o.c, o.label])) }, u: Date.now() }; }
  if (keep.length) save();
  local.set('lookedAl', [...lookedAl]);
  return out;
}
async function pollFix() {
  clearTimeout(fxTimer);
  let s; try { s = await ask('/api/lookup'); } catch { s = null; }
  if (!s || s.running) { if (s) FX = { mode: 'run', ...s }; const b = $('#fxbar'); if (b) { b.value = FX.done; $('#fxn').textContent = tr(fxCount()); } fxTimer = setTimeout(pollFix, 700); return; }
  if (s.kind === 'covers') {
    const ks = await coversFound(s.results || []);
    ask('/api/lookup', {}); // saved: a reload of this window must not add them again
    FX = { mode: 'albums', ks, error: s.error, looked: (s.results || []).length, short: s.total - (s.results || []).length };
    route().go === 'fix' ? render() : toast(ks.length ? `Found other covers for ${plural(ks.length, 'album')}` : 'No other covers found'); return;
  }
  if (s.kind === 'labels') {
    const n = useLabels(s.results || []); ask('/api/lookup', {}); FX = { mode: 'idle' }; render(); playerChanged(true);
    toast((s.error ? 'Couldn’t reach Deezer. ' : '') + (n.E + n.C ? `Labeled ${n.E} explicit and ${n.C} clean` : s.error ? 'Check your internet and try again' : 'No new labels found')); return;
  }
  if (s.kind === 'genres') {
    const n = useGenres(s.results || []); ask('/api/lookup', {}); FX = { mode: 'idle' }; render();
    toast((s.error ? 'Couldn’t reach Deezer. ' : '') + (n ? `Found genres for ${plural(n, 'song')}` : s.error ? 'Check your internet and try again' : 'No new genres found')); return;
  }
  const rs = (s.results || []).filter(r => BYKEY.has(r.key)); useLabels(rs); useGenres(rs);
  rs.forEach(r => { looked.add(r.key); r.on = r.sure; r.changes = Object.keys(r.set).length > 0; });
  local.set('looked', [...looked]);
  LY = {};
  FX = { mode: 'review', rs, error: s.error, short: s.total - (s.results || []).length };
  if (route().go === 'fix') render(); else toast('Song info is ready to review');
}
const fxCount = () => `${FX.done.toLocaleString()} of ${plural(FX.total, FX.kind === 'covers' ? 'album' : 'song')}`;
const picked = () => FX.rs.filter(r => r.changes && r.on);
PAGES.fix = () => {
  const head = sub('Find titles, covers and lyrics') + `<div style="height:62px"></div><div class="fix"><h1>Find titles, covers and lyrics</h1>`;
  if (FX.mode === 'run') return head + `<progress id="fxbar" max="${FX.total}" value="${FX.done}"></progress><p class="mute"><span id="fxn">${fxCount()}</span>. You can keep listening while this runs.${DESK ? '' : ' Keep Runout open until it’s done.'}</p><button class="btn" data-act="fix-stop">Stop here</button></div>`;
  if (FX.mode === 'albums') return head + alternates() + '</div>';
  if (FX.mode === 'review') return head + review() + '</div>';
  const fresh = SONGS.filter(s => !looked.has(s.key));
  return head + `<p style="margin-top:12px">Runout looks up each song’s title, artist and length in Deezer’s catalog, and its lyrics on LRCLIB. You’ll see every suggested title and cover before it’s used. Lyrics, genres, and explicit or clean labels are added right away.</p><p class="mute">Your audio files aren’t changed. Everything found syncs to your other devices with your music.</p>
<div class="bts">${fresh.length ? `<button class="btn main" data-act="fix-go" data-new="1">${ico('wand')}Look up ${plural(fresh.length, fresh.length === SONGS.length ? 'song' : 'new song')}</button>` : ''}${fresh.length !== SONGS.length ? `<button class="btn" data-act="fix-go">Look up all ${plural(SONGS.length, 'song')} again</button>` : ''}</div>${genreBit()}${labels()}${others()}</div>`;
};
function genreBit() {
  const L = SONGS.filter(s => !s.genres.length); if (!SONGS.length) return '';
  return `<h2>Genres</h2><p style="margin-bottom:0;max-width:66ch">${L.length ? `${plural(SONGS.length - L.length, 'song')} with a genre, ${L.length} without. Runout reads genres from your files, and looks the rest up in Deezer’s catalog.` : 'Every song has a genre.'} Browse them in your library, under Genres.</p>${L.length ? `<div class="bts"><button class="btn main" data-act="genre-go">Find genres for ${plural(L.length, 'song')}</button></div>` : ''}`;
}
function labels() {
  const L = SONGS.filter(s => !s.ex && !DB.edits[s.key]?.ex), n = k => SONGS.filter(s => s.ex === k).length; if (!SONGS.length) return '';
  return `<h2>Explicit and clean labels</h2><p style="margin-bottom:0;max-width:66ch">${n('E')} explicit, ${n('C')} clean, ${L.length} with no label. Runout checks Deezer and the lyrics you have, and labels the songs it’s sure about. If a song could be either, it’s labeled explicit.</p>${L.length ? `<div class="bts"><button class="btn main" data-act="ex-go">Label ${plural(L.length, 'song')}</button></div>` : ''}`;
}
function others() {
  const als = shownAlbums(), fresh = als.filter(a => !lookedAl.has(a.k)); if (!als.length) return '';
  return `<h2>Other covers for your albums</h2><p style="margin-bottom:0;max-width:66ch">Finds art from other editions and from each album’s singles, and saves it so you can switch whenever you like. The covers you see now stay until you pick another.</p>
<div class="bts">${fresh.length ? `<button class="btn main" data-act="alt-go" data-new="1">${ico('img')}Find covers for ${plural(fresh.length, fresh.length === als.length ? 'album' : 'new album')}</button>` : ''}${fresh.length !== als.length ? `<button class="btn" data-act="alt-go">Search all ${plural(als.length, 'album')} again</button>` : ''}</div>`;
}
function alternates() {
  const als = FX.ks.map(k => ALBUMS.get(k)).filter(Boolean).sort(byName(a => a.name));
  return (FX.error ? `<p style="margin-top:12px">Runout couldn’t reach Deezer, so it stopped early. Check your internet, then search the rest.</p>` : FX.short ? `<p style="margin-top:12px">${plural(FX.short, 'album')} not searched yet.</p>` : '')
    + `<div class="fbar"><span>${als.length ? `Found other covers for ${plural(als.length, 'album')}. ${DESK ? 'Click' : 'Tap'} one to use it.` : FX.looked ? `No other covers for ${FX.looked === 1 ? 'this album' : `these ${FX.looked} albums`}.` : ''}</span><button class="btn main" data-act="fix-done">Done</button></div>`
    + als.map(a => { const d = DB.albums[a.k] || {}, now = d.cover || '', t = (v, c, l) => `<div class="cvt ${v === now ? 'on' : ''}"><button data-act="alt" data-k="${esc(a.k)}" data-v="${esc(v)}" aria-pressed="${v === now}">${cover(c, a.name)}<small class="cut">${esc(l)}</small></button></div>`;
      return `<section class="alt"><h3>${esc(a.name)}<small>${esc(a.artist)}</small></h3><div class="cvs">${t('', a.auto, 'Automatic')}${now.startsWith('k:') ? t(now, a.cover, 'In use') : ''}${(d.covers || []).filter(c => c !== a.auto).map(c => t(c, c, d.names?.[c] || 'Saved')).join('')}</div></section>`; }).join('');
}
function review() {
  const rs = FX.rs, sure = rs.filter(r => r.changes && r.sure), maybe = rs.filter(r => r.changes && !r.sure), none = rs.filter(r => !r.found), ok = rs.filter(r => r.found && !r.changes), ly = rs.filter(r => r.lyrics === 'synced' || r.lyrics === 'plain').length;
  const n = picked().length;
  return (FX.error ? `<p style="margin-top:12px">Runout couldn’t reach the song databases, so it stopped early. Check your internet, then look up the rest.</p>` : FX.short ? `<p style="margin-top:12px">${plural(FX.short, 'song')} not looked up yet.</p>` : '')
    + `<div class="fbar"><span>${[ly && `Lyrics added to ${plural(ly, 'song')}`, ok.length && `${plural(ok.length, 'song')} already fine`].filter(Boolean).join('. ') || (sure.length + maybe.length ? '' : 'Nothing to change')}</span>${sure.length + maybe.length ? `<button class="btn main" id="fxapply" data-act="fix-apply" ${n ? '' : 'disabled'}>Use ${plural(n, 'suggestion')}</button>` : ''}<button class="btn" data-act="fix-done">${sure.length + maybe.length ? 'Discard' : 'Done'}</button></div>`
    + (sure.length ? `<h2>Good matches</h2><p>Uncheck any that look wrong.</p>` + sure.map(fixRow).join('') : '')
    + (maybe.length ? `<h2>Check these</h2><p>The name or length didn’t quite line up. Check the ones that are right.</p>` + maybe.map(fixRow).join('') : '')
    + (none.length ? `<h2>No match</h2><p>Try fixing the title or artist by hand, then look it up again.</p>` + none.map(r => { const s = BYKEY.get(r.key); return `<div class="fr no"><div><div class="cut">${esc(s.title)}</div><small class="cut">${esc(s.artist)}</small></div><button class="btn" data-act="fix-edit" data-k="${esc(r.key)}">Edit details</button></div>`; }).join('') : '');
}
function fixRow(r) {
  const s = BYKEY.get(r.key), v = r.set, m = (k, was) => v[k] ? `<mark>${esc(v[k])}</mark>` : esc(was), al = v.album || s.album;
  return `<label class="fr"><input type="checkbox" data-fx="${esc(r.key)}" ${r.on ? 'checked' : ''}><div><div class="cut">${esc(s.title)}</div><small class="cut">${esc([s.artist, s.album].filter(Boolean).join(', '))}</small></div>${v.cover ? cover(v.cover, al || s.title) : cover(coverOf(s), s.al?.name || s.title)}<div class="new"><div class="cut">${m('title', s.title)}</div><small class="cut">${m('artist', s.artist)}${al ? ', ' + m('album', s.album) : ''}${v.year ? `, <mark>${v.year}</mark>` : ''}${v.cover ? ', <mark>new cover</mark>' : ''}</small></div></label>`;
}
document.addEventListener('change', e => { const k = e.target.dataset?.fx; if (!k) return; FX.rs.find(r => r.key === k).on = e.target.checked; const n = picked().length, b = $('#fxapply'); b.textContent = tr(`Use ${plural(n, 'suggestion')}`); b.disabled = !n; });
async function findCovers(q) {
  const mine = CV, a = cvAlbum(), s = CV.s; CV.busy = true; CV.online ||= []; CV.q = q ?? [a ? a.artist : s.artist, a ? a.name : s.title].filter(x => x && x !== 'Various artists').join(' '); if (q) CV.online = []; drawCovers();
  let r = null; try { r = await ask('/api/coversearch', q ? { q } : { artist: a ? a.artist : s.artist, album: a ? a.name : '', titles: (s ? [s] : a.songs).map(x => x.title) }); } catch {}
  if (CV !== mine) return;
  CV.busy = false; if (!r) { CV.online = null; toast('Couldn’t reach Deezer. Check your internet.'); } else CV.online = await distinct(r, [a ? a.auto : s.cover]);
  if (!$('#sheet').hidden && $('#sheet').dataset.kind === 'cover') drawCovers();
}
Object.assign(ACT, THEME.acts, SMART.acts, LOOP.acts, FORMS.acts, TONE.acts, VIZ.acts, ALARM.acts, DESK ? MINI.acts : {}, UPDATE.acts);
Object.assign(ACT, {
  'fix-go': d => findInfo(d.new ? SONGS.filter(s => !looked.has(s.key)) : SONGS),
  'genre-go': () => findGenres(SONGS.filter(s => !s.genres.length)),
  'ex-go': () => findLabels(SONGS.filter(s => !s.ex && !DB.edits[s.key]?.ex)),
  'alt-go': d => findAlternates(shownAlbums().filter(a => !d.new || !lookedAl.has(a.k))),
  alt: d => { CV = { al: ALBUMS.get(d.k), files: [], online: null }; setCover(d.v); },
  'fix-stop': () => ask('/api/lookup/stop'),
  'fix-done': () => { ask('/api/lookup', {}); FX = { mode: 'idle' }; render(); },
  'fix-edit': d => edit([BYKEY.get(d.k)]),
  'fix-apply': async () => {
    const rs = picked(), covers = [...new Set(rs.map(r => r.set.cover).filter(Boolean))];
    if (covers.length && !await ask('/api/covers', covers)) return toast('Couldn’t save the covers');
    for (const r of rs) DB.edits[r.key] = { ...DB.edits[r.key], ...r.set, u: Date.now() };
    FX = { mode: 'idle' }; ask('/api/lookup', {});
    save(true); build(); relink(); go('home'); if (P.i >= 0) sendQueue(); toast(`Updated ${plural(rs.length, 'song')}`);
  },
  'get-lyrics': async () => {
    const s = cur(); $('#lyr').innerHTML = '<p>Looking…</p>';
    await ask('/api/lookup', { songs: [{ key: s.key, title: s.title, artist: s.artist, album: s.album, dur: s.dur }], lyricsOnly: true });
    for (let i = 0; i < 60; i++) { await new Promise(r => setTimeout(r, 400)); const st = await ask('/api/lookup'); if (!st.running) { toast(st.error || !st.results?.length ? 'Couldn’t reach LRCLIB' : st.results[0].lyrics === 'none' ? 'LRCLIB has no lyrics for this song' : 'Lyrics added'); break; } }
    LY = {}; loadLyrics();
  }
});
// A lookup that outlived a reload of this window picks up where it was.
if (DESK) ask('/api/lookup').then(s => { if (s.total > 1) { FX = { mode: 'run', ...s }; const w = setInterval(() => { if (booted) { clearInterval(w); pollFix(); } }, 100); } });
