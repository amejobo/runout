'use strict';
/* Finding titles, covers, lyrics and labels. On a computer runout.py does the looking (desktop/lookup.py). On a phone it happens
   here, the same way: keep the two in step, and run test/look.py after changing either. Only a song's title, artist, album and
   length are sent, and only when someone asks. Phones can reach Deezer and LRCLIB, and nothing else. */
const FINDER = (() => {
  const wait = ms => new Promise(r => setTimeout(r, ms));
  /** The same text without accents, and exactly as long, so a place found in it is that place in the original. */
  const fold = s => [...(s || '')].map(c => { const d = c.normalize('NFKD').replace(/\p{Mn}/gu, ''); return d.length === c.length ? d : c; }).join('');
  const has = (r, s) => r.test(fold(s));
  const from = (r, s) => { const m = r.exec(fold(s)); return m ? s.slice(0, m.index) : s; };
  const NOISE = /\b(official|video|audio|lyrics?|letra|visuali[sz]er|hd|hq|4k|explicit|mv|m\/v|prod\.?|colou?r coded|full song|free download|con letra|video ?clip|music video)\b/i;
  const VERSIONS = { live: /\b(live|en vivo|ao vivo|unplugged)\b/i, remix: /\b(remix|rmx|mashup|bootleg)\b/i, acoustic: /\b(acoustic|acustic[oa])\b/i, instrumental: /\b(instrumental|karaoke|backing track)\b/i,
    cover: /\b(cover|tribute|made famous|originally performed)\b/i, speed: /\b(sped up|speed up|slowed|nightcore|reverb|8d|chopped)\b/i, demo: /\bdemo\b/i, extended: /\b(extended|a cappella|acapella)\b/i };
  const FILLER = /\b(greatest hits|best of|top \d+|hits|playlist|party|fiesta|workout|now that's|\d{4} mix)\b/i;
  const SWEARS = /\b(\w*fuck\w*|(bull|horse)?shit(s|ty|tin|ting|ted|head|heads|hole)?|bitch\w*|nigg(a|er)[sz]?|cunts?|puss(y|ies)|put[oa]s?|mierdas?|vergas?|cabron(es|as?)?|pendej[oa]s?|chinga\w*|culer[oa]s?)\b/i;
  const versions = s => Object.keys(VERSIONS).filter(k => has(VERSIONS[k], s)).join();
  const flat = s => (s || '').normalize('NFKD').toLowerCase().replace(/&/g, ' and ').replace(/\p{Mn}/gu, '').replace(/['’`]/g, '').replace(/[!"#$%()*+,\-./:;<=>?@[\\\]^_{|}~–—·•“”¿¡]/g, ' ').split(/\s+/).filter(Boolean).join(' ');
  function tidy(s) {
    if (!s.includes(' ')) s = s.replace(/_/g, ' ');
    s = s.replace(/[([【]([^()[\]【】]*)[)\]】]/g, (m, x) => has(NOISE, x) && !versions(x) || /^[\w-]{11}$/.test(x) && /[\d_-]|[a-z][A-Z]/.test(x) ? '' : m).replace(/\s*[|｜].*$/, '');
    s = from(/\s*[-–]?\s*\bofficial (music |lyric |hd )?(video|audio|visuali[sz]er)\b.*$/i, s).replace(/^\d{1,3}\s*[.\-_)]\s+|^0\d\s+(?=\D)/, '');
    return s.replace(/\s{2,}/g, ' ').replace(/^[ \-–_]+|[ \-–_]+$/g, '') || s;
  }
  const plain = s => from(/\s*[([]?\b(feat|ft|featuring|con|with)\b\.? .*$/i, s) || s;
  const tidyArtist = s => (s || '').replace(/\s*-\s*topic$|\s*vevo$|\s+official$/i, '').trim();
  const label = h => { const n = h.explicit_content_lyrics; return h.explicit_lyrics || n === 1 || n === 4 ? 'E' : n === 0 || n === 3 ? 'C' : ''; };
  /** How alike two strings are, 0 to 1: Python's difflib measure, so both sides agree. */
  function ratio(a, b) {
    const at = new Map(); for (let j = 0; j < b.length; j++) at.has(b[j]) ? at.get(b[j]).push(j) : at.set(b[j], [j]);
    let n = 0; const todo = [[0, a.length, 0, b.length]];
    while (todo.length) {
      const [al, ah, bl, bh] = todo.pop(); let bi = al, bj = bl, size = 0, len = new Map();
      for (let i = al; i < ah; i++) { const next = new Map(); for (const j of at.get(a[i]) || []) { if (j < bl) continue; if (j >= bh) break; const k = (len.get(j - 1) || 0) + 1; next.set(j, k); if (k > size) { bi = i - k + 1; bj = j - k + 1; size = k; } } len = next; }
      if (size) { n += size; if (al < bi && bl < bj) todo.push([al, bi, bl, bj]); if (bi + size < ah && bj + size < bh) todo.push([bi + size, ah, bj + size, bh]); }
    }
    return 2 * n / (a.length + b.length);
  }
  const sorted = s => s.split(' ').sort((x, y) => x < y ? -1 : x > y ? 1 : 0).join(' ');
  function alike(a, b) { a = flat(a); b = flat(b); return !a || !b ? 0 : a === b || a.replace(/ /g, '') === b.replace(/ /g, '') ? 1 : Math.max(ratio(a, b), ratio(sorted(a), sorted(b))); }
  function alikeArtist(a, b) {
    let best = alike(a, b), p = 0; const r = /\s*(?:;|,|&|\/|\bx\b|\bfeat\.?|\bft\.?|\by\b|\band\b)\s*/gi, f = fold(a);
    for (let m; (m = r.exec(f));) { best = Math.max(best, alike(a.slice(p, m.index), b)); p = r.lastIndex; }
    return Math.max(best, alike(a.slice(p), b));
  }
  function guesses(song) {
    const title = tidy(song.title), out = []; let artist = tidyArtist(song.artist); if (artist === 'Unknown artist') artist = '';
    const m = /\s+[-–—]\s+/.exec(title), parts = m ? [title.slice(0, m.index), title.slice(m.index + m[0].length)] : [title];
    if (m && !versions(parts[1])) {
      out.push([parts[0], parts[1], true]);
      if (artist && alike(parts[1], artist) > .8) out.unshift([parts[1], parts[0], true]); else if (!artist) out.push([parts[1], parts[0], true]);
    }
    if (artist) m ? out.push([artist, title, false]) : out.unshift([artist, title, false]);
    return out.length ? out : [['', title, false]];
  }
  function judge(artist, title, song, hit) {
    const full = hit.title, t = Math.max(alike(plain(title), plain(full)), alike(title, full)); let s = artist ? .6 * t + .4 * alikeArtist(artist, hit.artist.name) : .75 * t;
    if (versions(song.title + ' ' + (song.album || '')) !== versions(full + ' ' + hit.album.title)) s -= .3;
    const off = Math.abs(hit.duration - song.dur / 1000); return [s - (off <= 4 ? 0 : off <= 9 ? .06 : off <= 25 ? .2 : .45), off];
  }

  // ---- the two services, through the phone
  class Offline extends Error {}
  let next = 0;
  const lrclib = window.FINDER_AT?.[1] || 'https://lrclib.net', home = window.FINDER_AT?.[0] || 'https://api.deezer.com';
  /** The phone answers with one line, a status or 0 when there was no answer, and then the text. */
  async function get(path, url) {
    for (let n = 0; n < 3; n++) {
      try { const t = await (await fetch(path + '?u=' + encodeURIComponent(url))).text(), i = t.indexOf('\n'), code = +t.slice(0, i); if (code === 404) return null; if (code === 200) return path === '/net' ? JSON.parse(t.slice(i + 1)) : t.slice(i + 1); } catch {}
      await wait(1000 + n * 2000);
    }
    throw new Offline(url);
  }
  async function deezer(path, q) {
    for (let n = 0; n < 4; n++) {
      const now = Date.now(), at = Math.max(now, next); next = at + 140; if (at > now) await wait(at - now); // their limit is 50 requests in 5 seconds
      const d = await get('/net', home + path + (q ? '?' + new URLSearchParams(q) : '')), code = d?.error?.code;
      if (code === 4) { await wait(3000 + n * 3000); continue; } return code ? null : d;
    }
    throw new Offline('busy');
  }
  const pics = new Map();
  const picture = url => { if (!url) return Promise.resolve(null); if (!pics.has(url)) { const p = get('/pic', url).then(n => /^c[0-9a-f]{16}$/.test(n || '') ? n : null); pics.set(url, p); p.catch(() => pics.delete(url)); } return pics.get(url); };
  async function pool(n, list, run) { const out = []; let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < list.length) { const k = i++; out[k] = await run(list[k], k); } })); return out; }

  // ---- one song
  async function match(song) {
    let best = [null, null, 0, 0];
    for (const [artist, title, split] of guesses(song)) {
      const d = await deezer('/search', { q: [artist, plain(title)].filter(Boolean).join(' ').slice(0, 200), limit: 15 }), hits = [];
      for (const h of d?.data || []) if ((h.type || 'track') === 'track' && h.title && h.artist && h.album) {
        const [s, off] = judge(artist, title, song, h), own = song.album ? alike(song.album, h.album.title) : 0;
        hits.push([Math.round(s * 100) / 100 + .04 * (own > .85) - .04 * has(FILLER, h.album.title), h, off]);
      }
      if (hits.length) {
        let [s, h, off] = hits.reduce((a, b) => b[0] > a[0] ? b : a); // the first of equals: Deezer lists the best known first
        if (s > best[2]) {
          // The explicit and the clean release often look the same from here. When both fit, call it explicit.
          if (hits.some(([v, x, o]) => label(x) === 'E' && v >= s - .05 && o <= Math.max(4, off))) h = { ...h, explicit_lyrics: true };
          best = [h, [artist, title, split], s, off];
        }
      }
      if (best[2] >= .9) break;
    }
    return best;
  }
  /** What the file itself says. Phones fill gaps with the file's and folder's names, so those don't count. */
  function tagged(key) {
    const r = RAW.find(x => x[1] === key) || [], p = key.split('/'), stem = p.pop().replace(/\.[^.]+$/, ''), artist = !!r[3];
    return { title: !!r[2] && r[2] !== stem, artist, album: !!r[4] && (r[4] !== p.at(-1) || artist) && !(!artist && /^(downloads?|music)$/i.test(r[4])), track: r[6], year: r[8] };
  }
  const artOf = song => { const s = BYKEY.get(song.key); return s ? fetch('/art/' + s.file).then(r => r.ok, () => false) : false; };
  async function suggest(song, hit, read, albums) {
    const has = tagged(song.key), out = {}, name = hit.artist.name;
    if (!song.locked) {
      if (hit.title !== song.title && (!has.title || read[2] || tidy(song.title) !== song.title)) out.title = hit.title;
      if (name !== song.artist && (!has.artist || tidyArtist(song.artist) !== song.artist || alikeArtist(song.artist, name) < .7)) out.artist = name;
      const same = has.album && alike(song.album, hit.album.title) > .8;
      if (!has.album || same && !(has.track && has.year)) {
        const id = hit.album.id; if (!albums.has(id)) albums.set(id, deezer('/album/' + id)); const al = await albums.get(id) || {}, track = await deezer('/track/' + hit.id) || {};
        if (!has.album) { out.album = hit.album.title; out.aa = al.artist?.name || name; }
        if (track.track_position) { out.track = +track.track_position; out.disc = +track.disk_number || 1; }
        const y = parseInt(/^\d{4}/.exec(al.release_date || track.release_date || '')?.[0] || 0, 10); if (y) out.year = y;
      }
    }
    if (!song.hasCover && (!has.album || alike(song.album, hit.album.title) > .6 && !await artOf(song))) { const c = await picture(hit.album.cover_xl || hit.album.cover_big); if (c) out.cover = c; }
    return out;
  }
  const saved = key => fetch('/api/lyrics?k=' + encodeURIComponent(key)).then(r => r.json()).catch(() => ({}));
  async function lyrics(song, artist, title) {
    const have = await saved(song.key); if (have.synced || have.plain || have.instrumental) return 'had';
    const secs = Math.round(song.dur / 1000); title = title.trim(); if (!artist || !title) return 'none';
    let d = await get('/net', lrclib + '/api/get?' + new URLSearchParams({ artist_name: artist, track_name: title, duration: secs }));
    if (!d || !(d.syncedLyrics || d.plainLyrics || d.instrumental)) {
      const near = (await get('/net', lrclib + '/api/search?' + new URLSearchParams({ artist_name: artist, track_name: plain(title) })) || []).filter(x => (x.syncedLyrics || x.plainLyrics) && alike(plain(x.trackName || ''), plain(title)) > .8 && alikeArtist(x.artistName || '', artist) > .7 && versions(x.trackName || '') === versions(title));
      // Timed lyrics only fit a recording of the same length; words alone fit any.
      const timed = near.filter(x => x.syncedLyrics && Math.abs((x.duration || 0) - secs) <= 3).sort((a, b) => Math.abs(a.duration - secs) - Math.abs(b.duration - secs));
      d = timed[0] || (near[0] ? { ...near[0], syncedLyrics: null } : null); if (d && !d.syncedLyrics && !d.plainLyrics) d = null;
    }
    if (!d) return 'none';
    await Native.saveLyrics(song.key, JSON.stringify({ synced: d.syncedLyrics || '', plain: d.plainLyrics || '', instrumental: !!d.instrumental }));
    return d.syncedLyrics ? 'synced' : 'plain';
  }
  const genresIn = al => (al?.genres?.data || []).filter(g => g.name).map(g => g.name.replace(/;/g, ',')).slice(0, 2).join('; '); // what Deezer files an album under
  async function look(song, job) {
    const out = { key: song.key, set: {}, sure: false, found: false, lyrics: '', ex: '', genre: '' }, [hit, read, score, off] = job.lyricsOnly ? [null, null, 0, 0] : await match(song);
    if (hit && score >= .62) {
      out.found = true; out.sure = !!(score >= .86 && off <= 6 && read[0]);
      if (!job.labelsOnly && !job.genresOnly) out.set = await suggest(song, hit, read, job.albums);
      if (out.sure) out.ex = label(hit);
      if (out.sure && (song.genre || job.genresOnly)) { const id = hit.album.id; if (!job.albums.has(id)) job.albums.set(id, deezer('/album/' + id)); out.genre = genresIn(await job.albums.get(id)); }
    }
    if (job.genresOnly) return out;
    const [artist, title] = out.sure ? [hit.artist.name, hit.title] : guesses(song)[0];
    if (!job.labelsOnly) out.lyrics = await lyrics(song, artist, title);
    if (!job.lyricsOnly) { const h = await saved(song.key); if (has(SWEARS, (h.synced || '') + '\n' + (h.plain || ''))) out.ex = 'E'; } // the words themselves settle it
    return out;
  }

  // ---- covers, photos and track lists
  async function covers({ artist = '', album = '', titles = [], q = '' }, close) {
    const name = ['', 'Various artists', 'Unknown artist'].includes(artist) ? '' : artist;
    const asks = q ? [['/search/album', q, 0, ''], ['/search', q, 1, '']] : [...(album ? [['/search/album', (name + ' ' + album).trim(), 0, '']] : []), ...titles.slice(0, 24).map(t => ['/search', (name + ' ' + plain(tidy(t))).trim(), 1, tidy(t)]), ...(name && !close ? [['/search/album', name, 2, '']] : [])];
    const lists = await pool(6, asks, async ([path, text, rank, title]) => {
      const out = [];
      for (const h of (await deezer(path, { q: text.slice(0, 200), limit: 25 }))?.data || []) {
        const al = path === '/search/album' ? h : h.album || {}, who = h.artist?.name || '', url = al.cover_xl || al.cover_big; if (!al.title || !url) continue;
        if (!q && (name && alikeArtist(who, artist) < .7 && alikeArtist(artist, who) < .7 || title && alike(plain(title), plain(h.title)) < .75)) continue;
        const near = album ? alike(al.title, album) : 0, single = title && alike(plain(title), plain(al.title)) > .75, kind = rank === 0 && (q || near > .6) ? 0 : single || q ? 1 : near > .6 ? 2 : 3;
        if (kind < 3 || !close) out.push([kind, url, al.title]); // close: only this album and its singles
      }
      return out;
    });
    const urls = new Set(), found = lists.flat().sort((a, b) => a[0] - b[0]).filter(h => !urls.has(h[1]) && urls.add(h[1])).slice(0, close ? 16 : 36);
    return keep(found.map(h => ({ url: h[1], label: h[2] })));
  }
  /** Brings the pictures in, leaving out any that turn out to be the same file. */
  async function keep(list) {
    const cs = await pool(6, list, h => picture(h.url).catch(() => null)), names = new Set();
    return list.map(({ url, ...h }, i) => ({ c: cs[i], ...h })).filter(h => h.c && !names.has(h.c) && names.add(h.c));
  }
  async function photos({ name }) {
    const hits = ((await deezer('/search/artist', { q: name.slice(0, 200), limit: 20 }))?.data || []).map(h => ({ url: h.picture_xl || h.picture_big || '', label: h.name || '', same: flat(h.name) === flat(name), fans: h.nb_fan || 0 }))
      .filter(h => h.url && !h.url.includes('/artist//') && alike(h.label, name) >= .55).sort((a, b) => b.same - a.same || b.fans - a.fans).slice(0, 12); // "//": Deezer's grey stand-in for no photo
    return (await keep(hits)).map(({ c, label, same }) => ({ c, label, same }));
  }
  async function tracks({ artist, album, title, dur }) {
    const name = ['', 'Unknown artist', 'Various artists'].includes(artist || '') ? '' : tidyArtist(artist), wants = [], tried = new Set(); let best = null;
    for (let t of [album, title]) {
      t = tidy(t || '').replace(/[[(]?\b(full album|complete album|album completo|álbum completo|disco completo|full lp|full ep)\b[\])]?/gi, ' ').replace(/^[ \-|]+|[ \-|]+$/g, '');
      if (t && !['unknown album', 'download'].includes(t.toLowerCase())) wants.push((name + ' ' + t).trim(), ...(name ? [t] : []));
    }
    for (const q of new Set(wants)) {
      for (const h of (await deezer('/search/album', { q: q.slice(0, 200), limit: 8 }))?.data || []) {
        if (!h.id || tried.has(h.id)) continue; tried.add(h.id);
        const L = ((await deezer('/album/' + h.id))?.tracks?.data || []).map(t => [t.title, +t.duration || 0]), off = Math.abs(L.reduce((n, t) => n + t[1], 0) * 1000 - dur);
        if (L.length > 1 && off <= Math.max(20000, dur * .03) && (!best || off < best[0])) best = [off, L];
      }
      if (best) break;
    }
    let at = 0; return (best?.[1] || []).map(([t, d]) => { const r = [at, t]; at += d * 1000; return r; });
  }

  // ---- a batch in the background, answering the same questions runout.py does
  let job = null;
  function start(d) {
    const items = d.albums || d.songs, me = job = { kind: d.albums ? 'covers' : d.labelsOnly ? 'labels' : d.genresOnly ? 'genres' : 'songs', ...d, items, albums: new Map(), done: 0, running: true, stop: false, error: '', results: [] }; let bad = 0;
    pool(4, items, async (x, i) => {
      if (me.stop) return;
      try { me.results[i] = d.albums ? { key: x.key, found: await covers(x, true) } : await look(x, me); bad = 0; }
      catch (e) { if (!(e instanceof Offline)) console.warn('lookup', x.key, e); else if (++bad >= 4) { me.stop = true; me.error = 'offline'; } } // odd data for one song must not end the batch
      me.done++;
    }).then(() => { me.running = false; });
  }
  const state = () => job ? { kind: job.kind, running: job.running, done: job.done, total: job.items.length, error: job.error, ...(!job.running && { results: job.results.filter(Boolean) }) } : {};
  async function answer(p, d) {
    if (p === '/api/lookup') { if (d === undefined) return state(); if (job) job.stop = true; job = null; if (d?.albums || d?.songs) start(d); return true; }
    if (p === '/api/lookup/stop') { if (job) job.stop = true; return true; }
    if (p === '/api/covers') return !!await Native.keepCovers(JSON.stringify(d));
    const run = { '/api/coversearch': covers, '/api/photosearch': photos, '/api/tracklist': tracks }[p];
    try { return await run(d); } catch (e) { if (!(e instanceof Offline)) console.warn(p, e); return null; }
  }
  return { answer, match, look, parts: { fold, flat, tidy, plain, tidyArtist, versions, ratio, alike, alikeArtist, guesses, judge, swears: s => has(SWEARS, s) } };
})();
/** Asks whoever does the looking. Leave body out to just see how it's going. */
const ask = async (p, body) => DESK ? (await fetch(p, body === undefined ? {} : { method: 'POST', headers: { 'X-Crate': '1' }, body: JSON.stringify(body) })).json() : FINDER.answer(p, body);
const keepFound = c => ask('/api/covers', [c]).catch(() => false);
