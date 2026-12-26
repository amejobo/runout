'use strict';
/* Things to write, draw, make and share: liner notes, lyric cards, vinyl designs, covers made of covers, and
   listening together. Nothing here needs a server: what goes to a friend travels as text in whatever chat they use. */

/* ---------- messages for friends ----------
   runout1 + kind + z: + deflated JSON. Kinds: none for a playlist, n for a note, p for an invitation. */
const b64 = u => { let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const unb64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const through = async (u, S) => new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(S)).arrayBuffer());
async function pack(kind, o) { const u = new TextEncoder().encode(JSON.stringify(o)); return typeof CompressionStream === 'function' ? `runout1${kind}z:` + b64(await through(u, new CompressionStream('deflate-raw'))) : `runout1${kind}:` + b64(u); }
async function unpack(text) {
  const m = String(text).match(/(?:runout|crate)1([np]?)(z?):([\w\s-]{8,})/); if (!m) return null;
  try { let u = unb64(m[3].replace(/\s+/g, '')); if (m[2]) u = await through(u, new DecompressionStream('deflate-raw')); return u.length > 2e6 ? null : { kind: m[1], o: JSON.parse(new TextDecoder().decode(u)) }; } catch { return null; }
}
const str = (v, n) => String(v ?? '').slice(0, n), num = v => Number.isFinite(+v) ? +v : 0;
const tag = s => [s.title, s.artist, s.album, Math.round(s.dur / 1000)], untag = s => ({ t: str(s?.[0], 300), a: str(s?.[1], 300), l: str(s?.[2], 300), d: num(s?.[3]) });
const packList = (name, songs) => pack('', { n: name, s: songs.map(tag) });
async function unpackList(text) { const r = await unpack(text); return r && !r.kind && Array.isArray(r.o.s) ? { name: str(r.o.n, 80) || 'From a friend', songs: r.o.s.slice(0, 2000).map(untag).filter(s => s.t) } : null; }
const HOWTO = 'To add it in Runout: open Settings, tap Add something from a friend, and paste this whole message.';
function messageSheet(title, sub, text, extra = '') {
  sheet(`<div class="hd"><div><h2>${title}</h2><p class="mute">${sub}</p></div></div>${extra}<div class="ptw"><textarea id="ptxt" rows="7" readonly aria-label="Message">${esc(text)}</textarea></div><div class="bts"><button class="btn main" data-act="copy-list">Copy</button>${DESK ? '' : `<button class="btn" data-act="share-list">${ico('send')}Share</button>`}${CD?.note && extra ? `<button class="btn" data-act="note-card">${ico('img')}Send as a picture</button>` : ''}</div>`, 'note');
}
async function sendList(x) {
  CD = null; const songs = x.songs.filter(s => !s.hid), code = await packList(x.name, songs);
  messageSheet('Send to a friend', 'Paste this into any chat. It holds song names, not the music.', `${x.name}, ${plural(songs.length, 'song')}\n${songs.slice(0, 8).map(s => `${s.title} by ${s.artist}`).join('\n')}${songs.length > 8 ? `\nand ${songs.length - 8} more` : ''}\n\n${HOWTO}\n${code}`);
}
function takeForm(text = '') {
  onForm = f => takeText(f.text.value).then(ok => { if (!ok) toast('There’s nothing for Runout in that. Paste the whole message.'); });
  sheet(`<div class="hd"><div><h2>Add something from a friend</h2><p class="mute">Paste the message they sent: a playlist, a note or an invitation to listen together.${DESK || APPLE ? '' : ' You can also share it to Runout straight from your chat app.'}</p></div></div><form><textarea name="text" rows="7" required aria-label="Message">${esc(text)}</textarea><button class="btn main">Add</button></form>`, 'note'); $('#sheet textarea').focus();
}
async function takeText(text) {
  const r = await unpack(text); if (!r) return false;
  if (r.kind === 'n') return takeNote(r.o); if (r.kind === 'p') return takeInvite(r.o);
  const o = await unpackList(text); if (!o) return false;
  const find = matcher(), got = [], want = []; for (const w of o.songs) { const s = find(w); s ? got.includes(s.key) || got.push(s.key) : want.push(w); }
  const id = newList(o.name); Object.assign(DB.lists[id], { items: got, want, u: Date.now() }); save(); go('list', id); toast(want.length ? `You have ${got.length} of ${plural(o.songs.length, 'song')}` : `You have all ${plural(got.length, 'song')}`); return true;
}
function takeShared() { const t = Native.takeIncoming?.(); if (t) takeText(t).then(ok => { if (!ok) toast('There’s nothing for Runout in that message'); }); }

/* ---------- liner notes ----------
   "a:album" and "s:song" hold your own note on each. "n:…" are the rest: pinned to a moment or a line, or from a friend. */
const noteOf = k => k[1] === ':' && k[0] !== 'n' ? DB.notes[k]?.text || '' : '';
const day = t => new Date(t).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
const stamp = t => new Date(t).toLocaleString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const loose = () => Object.entries(DB.notes).filter(([k, n]) => k[0] === 'n' && n.text).map(([id, n]) => ({ id, ...n }));
// A friend's note names its song; which file that is here gets worked out as needed, so it can arrive before the music does.
function settleNotes() { let find, any = 0; for (const n of Object.values(DB.notes)) if (n.text && n.from && n.of && !n.k && !n.a) { find ||= matcher(); if (n.of.al) { const a = [...ALBUMS.values()].find(a => norm(a.name) === norm(n.of.l) && (lead({ artist: a.artist }) === lead({ artist: n.of.a }) || !n.of.a)); if (a) { n.a = a.k; n.u = Date.now(); any++; } } else { const s = find(n.of); if (s) { n.k = s.key; n.u = Date.now(); any++; } } } if (any) save(); }
let NIX = null, NIXu = -1;
function noteIndex() { const u = Object.keys(DB.notes).length + ':' + Object.values(DB.notes).reduce((m, n) => Math.max(m, n.u || 0), 0); if (u !== NIXu) { NIXu = u; NIX = new Map(); for (const n of loose()) for (const k of [n.k && 's' + n.k, n.a && 'a' + n.a]) if (k) (NIX.get(k) || NIX.set(k, []).get(k)).push(n); } return NIX; }
const notesOn = k => (noteIndex().get('s' + k) || []).slice().sort((a, b) => (a.at ?? -1) - (b.at ?? -1));
const noted = k => !!noteOf('s:' + k) || noteIndex().has('s' + k);
const noteHtml = (k, n, more = '') => `<button class="note ${n.from ? 'pal' : ''}" data-act="note" data-k="${esc(k)}">${n.line ? `<q>${esc(n.line)}</q>` : ''}<span>${esc(n.text)}</span><small>${[n.from && 'From ' + esc(n.from), n.at != null && (n.from ? 'at ' : 'At ') + clock(n.at), stamp(n.made), more].filter(Boolean).join(', ')}</small></button>`;
const noteBlock = k => (noteOf(k) ? noteHtml(k, DB.notes[k]) : '') + (noteIndex().get('a' + k.slice(2)) || []).map(n => noteHtml(n.id, n)).join('');
const lineNotes = (t, next = Infinity) => LY.key ? notesOn(LY.key).filter(n => n.at != null && n.at >= t - 1 && n.at < next - 1).map(n => noteHtml(n.id, n)).join('') : '';
const subject = k => { const n = DB.notes[k] || {}, a = k[0] === 'a' ? k.slice(2) : n.a, s = k[0] === 's' ? k.slice(2) : n.k; return { al: a && ALBUMS.get(a), s: s && BYKEY.get(s), of: n.of }; };
function noteChanged(msg) { save(); closeSheet(); render(); if (P.i >= 0) playerChanged(true); fillLyrics(); pushWidget(); toast(msg); }
/** init: {at, line} for a new note pinned to a moment. */
function editNote(k, init) {
  const old = DB.notes[k] || init || {}, { al, s, of } = subject(k), song = s || init?.s, name = al?.name || song?.title || of?.t || of?.l || '', mine = !old.from;
  onForm = f => { const text = f.text.value.trim(), was = DB.notes[k]; if (!text && !was) return closeSheet(); if (text !== (was?.text || '')) DB.notes[k] = { ...was, ...(init ? { k: init.s.key, at: init.at, ...(init.line ? { line: init.line } : {}) } : {}), text, made: was?.text ? was.made : Date.now(), u: Date.now() }; noteChanged(text ? 'Note saved' : 'Note removed'); };
  const at = old.at != null ? `At ${clock(old.at)} in ` : '';
  if (!mine) return sheet(`<div class="hd"><div><h2>From ${esc(old.from)}</h2><p class="mute cut">${at}${esc(name)}</p></div></div><div class="nfull">${old.line ? `<q>${esc(old.line)}</q>` : ''}<p>${esc(old.text)}</p><small class="mute">${stamp(old.made)}</small></div><div class="bts">${s ? `<button class="btn main" data-act="note-play" data-k="${esc(k)}">${ico('play')}Play${old.at != null ? ' from here' : ''}</button>` : ''}${pinButton(k)}<button class="btn" data-act="note-drop" data-k="${esc(k)}">Remove</button></div>`, 'note');
  sheet(`<div class="hd"><div><h2>${k[0] === 'a' ? 'Liner notes' : 'Note'}</h2><p class="mute cut">${at}${esc(name)}</p></div></div>${old.line ? `<div class="nfull"><q>${esc(old.line)}</q></div>` : ''}<form><label>${old.at != null ? 'What about this moment?' : 'Where you found it, who showed you, what it brings back'}<textarea name="text" rows="6" maxlength="6000">${esc(old.text || '')}</textarea></label>${old.made ? `<small class="mute">Written ${stamp(old.made)}</small>` : ''}<button class="btn main">Save</button></form>${DB.notes[k]?.text ? `<div class="bts"><button class="btn" data-act="note-send" data-k="${esc(k)}">${ico('send')}Send to a friend</button>${s && old.at != null ? `<button class="btn" data-act="note-play" data-k="${esc(k)}">${ico('play')}Play from here</button>` : ''}${pinButton(k)}<button class="btn" data-act="note-drop" data-k="${esc(k)}">Remove</button></div>` : ''}`, 'note');
  if (!old.text) $('#sheet textarea').focus();
}
const pinButton = k => !Native.widget ? '' : `<button class="btn" data-act="note-pin" data-k="${esc(k)}">${local.get('pinned', '') === k ? 'Unpin from widget' : 'Pin to widget'}</button>`;
function noteHere() { const s = cur(); if (!s) return; const at = Math.max(0, Math.round(nowPos())), l = LY.key === s.key && LY.lines?.length && LY.at >= 0 ? LY.lines[LY.at] : null; editNote('n:' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), { s, at: l ? Math.round(l.t) : at, line: l?.s || '' }); }
function songNotes(s) {
  const own = noteOf('s:' + s.key), L = notesOn(s.key); if (!own && !L.length && cur() !== s) return editNote('s:' + s.key);
  sheet(`<div class="hd"><div><h2>Notes</h2><p class="mute cut">${esc(s.title)}</p></div></div>${own ? noteHtml('s:' + s.key, DB.notes['s:' + s.key]) : ''}${L.map(n => noteHtml(n.id, n)).join('')}<div class="bts">${own ? '' : `<button class="btn main" data-act="note" data-k="${esc('s:' + s.key)}">Write about the song</button>`}${cur() === s ? `<button class="btn" data-act="note-here">Add a note at ${clock(nowPos())}</button>` : ''}</div>`, 'note');
}
PAGES.notes = () => {
  settleNotes(); const all = [...Object.entries(DB.notes)].filter(([, n]) => n.text).map(([k, n]) => ({ k, n, ...subject(k) })).filter(x => x.al || x.s || x.k[0] === 'n').sort((a, b) => (b.n.got || b.n.made) - (a.n.got || a.n.made));
  return sub('Liner notes') + `<div style="height:62px"></div><div class="empty" style="padding-top:0"><h1>Liner notes</h1><p>${all.length ? 'Yours, and the ones friends have sent you.' : 'Write one from any album or song’s menu, or open a song’s lyrics and tap the pen to pin a note to a line.'}</p></div>` + all.map(({ k, n, al, s, of }) => { const c = al ? al.cover : s ? coverOf(s) : '', name = al?.name || s?.title || of?.t || of?.l || 'No longer in your library'; return `<div class="nrow">${cover(c, name)}<div>${al || s?.al ? `<button class="nm" data-act="go" data-go="album" data-arg="${esc(al ? al.k : s.al.k)}">${esc(name)}</button>` : `<span class="nm">${esc(name)}</span>`}<small class="mute">${esc(al?.artist || s?.artist || of?.a || '')}${of && !al && !s ? ' (not in your library yet)' : ''}</small>${noteHtml(k, n)}</div></div>`; }).join('');
};
// A pinned note comes up when its moment does, unless the lyrics are already showing it.
let nbAt = 0, nbKey = '', nbTimer;
function noteTick() {
  const s = cur(), p = nowPos(); if (!s || !P.playing) return;
  if (nbKey !== s.key || p < nbAt - 1500 || p > nbAt + 4000) { nbKey = s.key; nbAt = p > 1500 ? p : -1; return; }
  const n = notesOn(s.key).find(n => n.at != null && n.at > nbAt && n.at <= p); nbAt = p; if (!n || $('#lyr')?.offsetParent) return;
  if (!$('#sheet').hidden) return; const e = $('#nb'); e.innerHTML = noteHtml(n.id, n); e.hidden = false; clearTimeout(nbTimer); nbTimer = setTimeout(() => { e.hidden = true; }, 7000);
}
const myName = () => local.get('me', '');
async function sendNote(k) {
  const n = DB.notes[k], { al, s } = subject(k), of = al ? ['', al.artist, al.name, 0, 1] : s ? tag(s) : null; if (!of) return;
  CD = { note: k }; const make = async () => { const me = myName(), what = al ? `${al.name} by ${al.artist}` : `${s.title} by ${s.artist}`; return `A note on ${what}${n.at != null ? `, at ${clock(n.at)}` : ''}\n${n.line ? `“${n.line}”\n` : ''}${n.text}${me ? `\n${me}` : ''}\n\n${HOWTO}\n${await pack('n', { of, x: n.text, at: n.at, li: n.line, m: n.made, by: me })}`; };
  messageSheet('Send this note', 'Paste it into any chat. In their Runout, it attaches to their copy of the song.', await make(), `<form class="byf"><label>Your name<input id="byname" maxlength="40" autocomplete="off" value="${esc(myName())}" placeholder="So they know who it’s from"></label></form>`);
  let t; $('#byname').oninput = e => { local.set('me', e.target.value.trim()); clearTimeout(t); t = setTimeout(async () => { const v = await make(); if ($('#ptxt')) $('#ptxt').value = v; }, 200); }; onForm = () => {};
}
function takeNote(o) {
  const f = untag(o.of), text = str(o.x, 6000).trim(); if (!text || !(f.t || f.l)) return false;
  const made = num(o.m) || Date.now(), from = str(o.by, 40).trim() || 'A friend', id = 'n:r' + sha1(made + from + text + f.t + f.l).slice(0, 12); // the same note twice is one note
  DB.notes[id] = { text, made, got: Date.now(), from, of: { ...f, al: o.of[4] ? 1 : 0 }, ...(o.at != null ? { at: Math.max(0, num(o.at)) } : {}), ...(o.li ? { line: str(o.li, 500) } : {}), u: Date.now() };
  settleNotes(); save(); go('notes'); render(); pushWidget(); toast(`Note from ${from}`); return true;
}
function pushWidget() {
  if (!Native.widget) return; const pin = local.get('pinned', ''), all = Object.entries(DB.notes).filter(([, n]) => n.text), k = DB.notes[pin]?.text ? pin : (all.filter(([, n]) => n.from).sort((a, b) => b[1].got - a[1].got)[0] || all.sort((a, b) => b[1].made - a[1].made)[0])?.[0];
  if (!k) return Native.widget('{}'); const n = DB.notes[k], { al, s, of } = subject(k), c = al ? al.cover : s ? coverOf(s) : '';
  Native.widget(JSON.stringify({ text: n.text, song: al?.name || s?.title || of?.t || of?.l || '', from: (n.from ? 'From ' + n.from + ', ' : '') + day(n.made), ...(c && !bad.has(c) ? { cover: c } : {}) }));
}

/* ---------- lyric and note cards ---------- */
let CD = null;
const CX = { date: false, sign: 'none', text: '', ink: [], ...local.get('card', {}) }; // extras stay as they were last time
function openCard() {
  if (!cardable()) return toast('This song has no lyrics yet');
  const s = cur(), L = (LY.lines.length ? LY.lines.map(l => l.s) : LY.plain.split(/\r?\n/)).map(x => x.trim()).filter(Boolean); if (!L.length) return;
  const at = LY.lines.length ? Math.max(0, L.indexOf(LY.lines[Math.max(0, LY.at)]?.s)) : 0;
  CD = { s, al: s.al, L, a: at, b: at, style: 'color', name: s.title + ' lyrics', t1: s.title, t2: s.artist, when: Date.now() }; drawCardSheet(); $('.cln .on')?.scrollIntoView({ block: 'center' });
}
function noteCard(k) { const n = DB.notes[k], { al, s } = subject(k); CD = { s, al: al || s?.al, L: n.text.split(/\n+/).filter(Boolean), a: 0, b: 99, note: k, quote: n.line, style: 'paper', name: 'Note on ' + (al?.name || s?.title), t1: al?.name || s.title, t2: al?.artist || s.artist, when: n.made }; if (n.from && CX.sign === 'none') CD.by = n.from; else if (CX.sign === 'none') CD.by = myName(); drawCardSheet(); }
function drawCardSheet() {
  const y = $('.cln')?.scrollTop, top = $('#sheet').scrollTop, pill = (on, act, v, n) => `<button class="pill ${on ? 'on' : ''}" aria-pressed="${on}" data-act="${act}" data-s="${v}">${n}</button>`;
  sheet(`<div class="hd"><div><h2>${CD.note ? 'Note card' : 'Lyric card'}</h2>${CD.note ? '' : '<p class="mute">Pick up to 4 lines in a row.</p>'}</div></div><div class="cgr ${CD.note ? 'solo' : ''} ${CX.sign === 'none' ? '' : 'low'}">${CD.note ? '' : `<div class="cln">${CD.L.map((l, i) => `<button class="${i >= CD.a && i <= CD.b ? 'on' : ''}" aria-pressed="${i >= CD.a && i <= CD.b}" data-act="card-line" data-i="${i}">${esc(l)}</button>`).join('')}</div>`}<div class="cpv"><canvas id="card" width="1080" height="1350" role="img" aria-label="Preview"></canvas></div></div>
<div class="pills">${[['color', 'Color'], ['cover', 'Cover'], ['paper', 'Paper']].map(([k, n]) => pill(CD.style === k, 'card-style', k, n)).join('')}</div>
<label class="ck"><input type="checkbox" id="cdate" ${CX.date ? 'checked' : ''}><span>Date</span></label><div class="disc">Signature</div><div class="pills">${[['none', 'None'], ['type', 'Type it'], ['draw', 'Draw it']].map(([k, n]) => pill(CX.sign === k, 'card-sign', k, n)).join('')}</div>
${CX.sign === 'type' ? `<div class="ptw"><input id="csign" class="tin" maxlength="28" autocomplete="off" aria-label="Signature" placeholder="Your name" value="${esc(CX.text)}"></div>` : CX.sign === 'draw' ? '<div class="ptw"><canvas id="pad" width="720" height="240" aria-label="Sign here"></canvas><button class="lk" data-act="card-wipe">Clear and sign again</button></div>' : ''}
<div class="bts"><button class="btn main" data-act="card-save">${ico('send')}${DESK ? 'Save picture' : 'Share'}</button></div>`, 'card');
  if (y != null && $('.cln')) $('.cln').scrollTop = y; $('#sheet').scrollTop = top; paintCard(); if ($('#pad')) signPad();
}
const cardSave = () => local.set('card', CX);
function inkOnto(g, ink, x, y, w, h, color, weight) { // the signature, trimmed to its edges and fitted into a box, right-aligned
  const P2 = ink.flat(); if (!P2.length) return; const xs = P2.map(p => p[0]), ys = P2.map(p => p[1]), a = Math.min(...xs), b = Math.min(...ys), W = Math.max(...xs) - a || 1, H = Math.max(...ys) - b || 1, k = Math.min(w / W, h / H, 1.4), ox = x + w - W * k, oy = y + (h - H * k) / 2;
  g.strokeStyle = g.fillStyle = color; g.lineWidth = weight; g.lineCap = g.lineJoin = 'round'; for (const L of ink) { g.beginPath(); if (L.length < 2) { g.arc(ox + (L[0][0] - a) * k, oy + (L[0][1] - b) * k, weight * .6, 0, 7); g.fill(); continue; } L.forEach((p, i) => { const X = ox + (p[0] - a) * k, Y = oy + (p[1] - b) * k; i ? g.lineTo(X, Y) : g.moveTo(X, Y); }); g.stroke(); }
}
function strokes(cv, onMove, onEnd) { // drawing on a canvas, in its own pixels
  cv.style.touchAction = 'none'; let L = null; const at = e => { const r = cv.getBoundingClientRect(); return [Math.round((e.clientX - r.left) / r.width * cv.width), Math.round((e.clientY - r.top) / r.height * cv.height)]; };
  cv.onpointerdown = e => { e.preventDefault(); cv.setPointerCapture(e.pointerId); L = [at(e)]; onMove(L, true); };
  cv.onpointermove = e => { if (!L) return; for (const x of e.getCoalescedEvents?.() || [e]) { const p = at(x), q = L.at(-1); if (Math.hypot(p[0] - q[0], p[1] - q[1]) > 3) L.push(p); } onMove(L, false); };
  cv.onpointerup = cv.onpointercancel = () => { if (L) onEnd(L); L = null; };
}
function signPad() {
  const cv = $('#pad'), g = cv.getContext('2d'), draw = extra => { g.clearRect(0, 0, 720, 240); g.strokeStyle = g.fillStyle = '#f0f5f1'; g.lineWidth = 6; g.lineCap = g.lineJoin = 'round'; for (const L of [...CX.ink, ...(extra ? [extra] : [])]) { g.beginPath(); if (L.length < 2) { g.arc(...L[0], 4, 0, 7); g.fill(); } else { L.forEach((p, i) => i ? g.lineTo(...p) : g.moveTo(...p)); g.stroke(); } } };
  draw(); strokes(cv, L => draw(L), L => { CX.ink = [...CX.ink, L].slice(-60); cardSave(); draw(); paintCard(); });
}
const picture = c => new Promise(ok => { if (!c) return ok(null); const im = new Image(); im.onload = () => ok(im); im.onerror = () => ok(null); im.src = '/art/' + c; });
function wrapText(g, text, w) { const out = []; let l = ''; for (const x of text.split(' ')) { if (l && g.measureText(l + ' ' + x).width > w) { out.push(l); l = x; } else l = l ? l + ' ' + x : x; } return [...out, l]; }
function fit(g, im, x, y, w, h) { const k = Math.max(w / im.width, h / im.height), a = w / k, b = h / k; g.drawImage(im, (im.width - a) / 2, (im.height - b) / 2, a, b, x, y, w, h); }
const SCRIPT = '"Snell Roundhand","Dancing Script","Apple Chancery","URW Chancery L",cursive';
async function paintCard() {
  const me = CD, cv = $('#card'), g = cv.getContext('2d'), W = 1080, H = 1350, nm = me.al?.name || me.t1, c = me.s ? coverOf(me.s) : me.al?.cover || '', im = await picture(c); await Promise.all(['700 60px Display', '500 34px Text'].map(f => document.fonts.load(f)));
  if (CD !== me || !cv.isConnected) return;
  const base = me.al ? albumPaint(me.al)[0] : paint(c, nm)[0], bg = me.style === 'paper' ? '#efe6d2' : shade(base), ink = me.style === 'paper' ? '#1d2a2c' : '#fff';
  g.globalAlpha = 1; g.fillStyle = bg; g.fillRect(0, 0, W, H);
  if (me.style === 'cover' && im) { fit(g, im, 0, 0, W, H); const d = g.createLinearGradient(0, 0, 0, H); d.addColorStop(0, '#0009'); d.addColorStop(1, '#000d'); g.fillStyle = d; g.fillRect(0, 0, W, H); }
  if (me.style === 'color') { g.strokeStyle = '#ffffff16'; g.lineWidth = 3; for (let r = 260; r < 900; r += 26) { g.beginPath(); g.arc(W + 60, H + 40, r, 0, 7); g.stroke(); } } // a record's grooves, off the corner
  g.textBaseline = 'alphabetic'; g.fillStyle = ink; let y0 = 110;
  if (me.quote) { g.font = 'italic 500 40px Text'; g.globalAlpha = .75; for (const l of wrapText(g, `“${me.quote}”`, W - 176).slice(0, 4)) { g.fillText(l, 88, y0 + 34); y0 += 52; } g.globalAlpha = 1; y0 += 30; }
  const signed = CX.sign === 'draw' ? CX.ink.length : CX.sign === 'type' ? CX.text.trim() : me.by, room = H - 300 - y0 - (signed ? 130 : 0), lines = me.L.slice(me.a, me.b + 1); let size = me.note ? 66 : 92, rows;
  for (; size > 26; size -= 2) { g.font = `${me.note ? 600 : 700} ${size}px ${me.note ? 'Text' : 'Display'}`; rows = lines.map(l => wrapText(g, l, W - 176)); if (rows.flat().length * size * 1.18 + (lines.length - 1) * size * .3 < room && rows.flat().every(l => g.measureText(l).width <= W - 170)) break; }
  let y = y0 + size; for (const r of rows) { for (const l of r) { if (y < y0 + room + size) g.fillText(l, 88, y); y += size * 1.18; } y += size * .3; }
  const by = H - 210; if (im) { g.save(); g.beginPath(); g.roundRect ? g.roundRect(88, by, 122, 122, 8) : g.rect(88, by, 122, 122); g.clip(); fit(g, im, 88, by, 122, 122); g.restore(); } else { g.fillStyle = paint(c, nm)[0]; g.fillRect(88, by, 122, 122); }
  const cut = (t, w) => { if (g.measureText(t).width <= w) return t; while (t && g.measureText(t + '…').width > w) t = t.slice(0, -1); return t.trim() + '…'; }, o = CX.date ? [34, 76, 116] : [54, 102];
  g.fillStyle = ink; g.font = '700 38px Text'; g.fillText(cut(me.t1, W - 340), 240, by + o[0]); g.globalAlpha = .8; g.font = '500 32px Text'; g.fillText(cut(me.t2, W - 340), 240, by + o[1]); if (CX.date) { g.font = '400 28px Text'; g.fillText(day(me.when), 240, by + o[2]); } g.globalAlpha = 1;
  if (CX.sign === 'draw') inkOnto(g, CX.ink, W - 88 - 420, by - 150, 420, 116, ink, 5);
  else if (signed) { g.fillStyle = ink; g.textAlign = 'right'; g.font = CX.sign === 'type' ? `64px ${SCRIPT}` : '600 38px Text'; g.fillText(cut(CX.sign === 'type' ? CX.text.trim() : me.by, 620), W - 92, by - 62); g.textAlign = 'left'; }
}
async function savePicture(cv, name) {
  const ok = await Native.savePicture(cv.toDataURL('image/png').split(',')[1], name.replace(/[^\p{L}\p{N} _-]+/gu, '').trim().slice(0, 60) || 'Runout');
  if (DESK) toast(ok ? 'Saved in Pictures, in the Runout folder' : 'Couldn’t save the picture');
}
document.addEventListener('input', e => { if (e.target.id === 'csign') { CX.text = e.target.value; cardSave(); paintCard(); } });
document.addEventListener('change', e => { if (e.target.id === 'cdate') { CX.date = e.target.checked; cardSave(); paintCard(); } });

/* ---------- vinyl designs ----------
   A design is drawn once into a picture that syncs like a cover, and keeps its recipe so it can be changed later.
   Any design can go on any record. DB.albums["*"] says what the rest wear. */
const designs = () => Object.entries(DB.designs).filter(([, d]) => d.img && !d.del).map(([id, d]) => ({ id, ...d })).sort((a, b) => b.u - a.u);
const everyVinyl = () => DB.albums['*']?.vinyl || 'none';
const vinylId = al => (al && DB.albums[al.k]?.vinyl) || everyVinyl();
const vinylFor = al => { const d = DB.designs[vinylId(al)]; return d && !d.del ? d.img : ''; };
let VN = null;
function openVinyls(al) { VN = { al }; const own = al && DB.albums[al.k]?.vinyl || '', now = own || (al ? '' : everyVinyl()), c = al?.cover || cur() && coverOf(cur()) || '', nm = al?.name || 'Record';
  const t = (id, img, label) => `<div class="cvt ${id === now ? 'on' : ''}"><button data-act="vinyl" data-v="${id}" aria-pressed="${id === now}">${disc(c, nm, 'vinyl', false, img)}<small class="cut">${esc(label)}</small></button>${img && id ? `<button class="ib cvx" data-act="vinyl-edit" data-v="${id}" aria-label="Change ${esc(label)}">${ico('pen')}</button>` : ''}</div>`;
  sheet(`<div class="hd"><div><h2>Vinyl design</h2><p class="mute cut">${al ? `For ${esc(al.name)}` : 'For every record'}</p></div></div><div class="cvs">${al ? t('', DB.designs[everyVinyl()]?.img || '', 'Same as the rest') : ''}${t('none', '', 'Black')}${designs().map(d => t(d.id, d.img, d.name)).join('')}</div><div class="bts"><button class="btn main" data-act="vinyl-new">${ico('plus')}New design</button>${al ? '<button class="btn" data-act="vinyl-all">Use this on every record</button>' : ''}</div>`, 'cover'); }
function wear(k, id) { DB.albums[k] = { ...DB.albums[k], vinyl: id, u: Date.now() }; save(); render(); if (P.i >= 0) playerChanged(true); }

const random = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
function noise(rnd, n) { const g = Array.from({ length: (n + 2) ** 2 }, rnd), s = t => t * t * (3 - 2 * t); return (x, y) => { x *= n; y *= n; const i = Math.floor(x), j = Math.floor(y), a = s(x - i), b = s(y - j), v = (p, q) => g[(q % (n + 2)) * (n + 2) + p % (n + 2)]; return (v(i, j) * (1 - a) + v(i + 1, j) * a) * (1 - b) + (v(i, j + 1) * (1 - a) + v(i + 1, j + 1) * a) * b; }; }
function contours(g, S, rnd, color, amount) { // lines of equal height across made-up hills
  const a = noise(rnd, 4), b = noise(rnd, 9), N = 130, h = (i, j) => a(i / N, j / N) * .78 + b(i / N, j / N) * .22, H = Array.from({ length: N + 1 }, (_, j) => Array.from({ length: N + 1 }, (_, i) => h(i, j))), k = S / N, levels = Math.round(6 + amount * 12);
  g.strokeStyle = color; g.lineCap = 'round'; g.lineWidth = S * .0085 * (1.25 - amount * .5);
  for (let l = 1; l < levels; l++) { const v = .18 + .64 * l / levels; g.beginPath(); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const q = [H[j][i], H[j][i + 1], H[j + 1][i + 1], H[j + 1][i]], c = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]], pts = []; for (let e = 0; e < 4; e++) { const f = (e + 1) % 4; if (q[e] > v !== q[f] > v) { const t = (v - q[e]) / (q[f] - q[e]); pts.push([(c[e][0] + (c[f][0] - c[e][0]) * t) * k, (c[e][1] + (c[f][1] - c[e][1]) * t) * k]); } } for (let e = 0; e + 1 < pts.length; e += 2) { g.moveTo(...pts[e]); g.lineTo(...pts[e + 1]); } } g.stroke(); }
}
function sprig(g, x, y, r, a, rnd, fill) { // one plant: a fern, a leafy branch or a flower
  g.save(); g.translate(x, y); g.rotate(a); const kind = Math.floor(rnd() * 3), leaf = (px, py, ang, len, w) => { g.save(); g.translate(px, py); g.rotate(ang); g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(len * .45, -w, len, 0); g.quadraticCurveTo(len * .45, w, 0, 0); if (fill) { g.fillStyle = fill; g.fill(); } g.stroke(); g.beginPath(); g.moveTo(0, 0); g.lineTo(len * .8, 0); g.stroke(); g.restore(); };
  if (kind === 2) { const n = 5 + Math.floor(rnd() * 2); for (let i = 0; i < n; i++) leaf(0, 0, i / n * 6.283, r * .62, r * .3); for (let i = 0; i < 7; i++) { const t = i * .9; g.beginPath(); g.arc(Math.cos(t) * r * .11, Math.sin(t) * r * .11, r * .03, 0, 7); g.stroke(); } leaf(r * .3, r * .4, .9, r * .6, r * .16); leaf(-r * .3, r * .4, 2.2, r * .6, r * .16); }
  else { const bend = (rnd() - .5) * .7, n = kind ? 7 : 12; g.beginPath(); g.moveTo(-r, 0); g.quadraticCurveTo(0, bend * r, r, 0); g.stroke(); for (let i = 1; i < n; i++) { const t = i / n, px = -r + 2 * r * t, py = 2 * t * (1 - t) * bend * r, len = r * (kind ? .42 : .75) * Math.sin(Math.PI * (t * .8 + .15)); for (const s of [-1, 1]) leaf(px, py, s * (kind ? .8 : .95), len, len * (kind ? .3 : .1)); } leaf(r * .92, 0, 0, r * .3, r * .07); }
  g.restore();
}
function leaves(g, S, rnd, color, amount, back) { g.strokeStyle = color; g.lineWidth = S * .0032; g.lineJoin = 'round'; const put = [], n = Math.round(9 + amount * 20); for (let i = 0; i < n * 14 && put.length < n; i++) { const r = S * (.055 + rnd() * .06), a = rnd() * 6.283, d = S * (.29 + rnd() * .17), x = S / 2 + Math.cos(a) * d, y = S / 2 + Math.sin(a) * d; if (put.some(p => Math.hypot(p[0] - x, p[1] - y) < (p[2] + r) * .95)) continue; put.push([x, y, r]); sprig(g, x, y, r, rnd() * 6.283, rnd, back); } }
function paintVinyl(cv, d, pic, live) {
  const S = cv.width, g = cv.getContext('2d'), rnd = random(d.seed || 1); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.fillStyle = d.c1; g.fillRect(0, 0, S, S);
  if (d.base === 'splatter') { g.fillStyle = d.c2; for (let i = 0; i < 620; i++) { const a = rnd() * 6.283, q = S * .56 * Math.sqrt(rnd()), r = S * (.0015 + rnd() ** 7 * .03); g.save(); g.translate(S / 2 + Math.cos(a) * q, S / 2 + Math.sin(a) * q); g.rotate(a); g.beginPath(); g.ellipse(0, 0, r * (1 + rnd() * 1.8), r, 0, 0, 7); g.fill(); g.restore(); } }
  if (d.base === 'marble') { const a = noise(rnd, 3), b = noise(rnd, 7), n = 420, t = document.createElement('canvas'); t.width = t.height = n; const x = t.getContext('2d'), I = x.createImageData(n, n), p = rgb(d.c1), q = rgb(d.c2); for (let i = 0; i < n * n; i++) { const u = i % n / n, v = Math.floor(i / n) / n, w = (Math.sin((u + v) * 9 + a(u, v) * 16 + b(u, v) * 7) + 1) / 2, m = Math.min(1, Math.max(0, (w - .45) * 3)) * .8 + w * .2; for (let c = 0; c < 3; c++) I.data[i * 4 + c] = p[c] + (q[c] - p[c]) * m; I.data[i * 4 + 3] = 255; } x.putImageData(I, 0, 0); g.imageSmoothingQuality = 'high'; g.drawImage(t, 0, 0, S, S); }
  if (d.base === 'half') { const a = rnd() * 6.283; g.fillStyle = d.c2; g.beginPath(); g.arc(S / 2, S / 2, S, a, a + Math.PI); g.fill(); }
  if (d.base === 'rays') { const n = 12 + Math.floor(rnd() * 4) * 4; g.fillStyle = d.c2; for (let i = 0; i < n; i += 2) { g.beginPath(); g.moveTo(S / 2, S / 2); g.arc(S / 2, S / 2, S, i / n * 6.283, (i + 1) / n * 6.283); g.fill(); } }
  if (pic) { const z = (d.zoom || 100) / 100, k = Math.max(S / pic.width, S / pic.height) * z; g.drawImage(pic, (S - pic.width * k) / 2, (S - pic.height * k) / 2, pic.width * k, pic.height * k); }
  if (d.art === 'lines' || d.art === 'both') contours(g, S, rnd, d.c3, (d.amount ?? 50) / 100);
  if (d.art === 'leaves' || d.art === 'both') leaves(g, S, rnd, d.c3, (d.amount ?? 50) / 100, d.art === 'both' && d.base === 'solid' && !pic ? d.c1 : null);
  g.lineCap = g.lineJoin = 'round'; for (const s of [...(d.ink || []), ...(live ? [live] : [])]) { g.strokeStyle = g.fillStyle = s.c; g.lineWidth = s.w / 1000 * S; for (let r = 0; r < s.n; r++) { g.save(); g.translate(S / 2, S / 2); g.rotate(r / s.n * 6.283); g.beginPath(); const q = s.p.map(p => [(p[0] / 1000 - .5) * S, (p[1] / 1000 - .5) * S]); if (q.length < 2) { g.arc(...q[0], g.lineWidth / 2, 0, 7); g.fill(); } else { q.forEach((p, i) => i ? g.lineTo(...p) : g.moveTo(...p)); g.stroke(); } g.restore(); } }
}
let VD = null;
function newDesign(al) { VD = { id: 'v' + Date.now().toString(36), al, d: { name: `Design ${designs().length + 1}`, base: 'solid', c1: '#101013', c2: '#d9503f', c3: '#f0f5f1', art: 'both', amount: 45, seed: Math.floor(Math.random() * 1e6), ink: [] }, pen: { on: false, c: '#f7c948', w: 14, n: 1 }, fresh: true }; go('design'); }
async function editDesign(id, al) { const { img, u, ...d } = DB.designs[id]; VD = { id, al, d: { ...d, ink: d.ink || [] }, pen: { on: false, c: '#f7c948', w: 14, n: 1 }, pic: d.pic ? await picture(d.pic) : null }; go('design'); }
const INKS2 = ['#101013', '#f0f5f1', '#d9503f', '#ef8f5b', '#f7c948', '#7fae62', '#2f7f86', '#3e5fa8', '#7b4b94', '#c94f7c', '#8fb8c9', '#e9dcc0'];
PAGES.design = () => {
  if (!VD) return; const { d, pen } = VD, sws = (k, v) => `<div class="sws">${[...new Set([...INKS2, v])].map(c => `<button class="sw ${c === v ? 'on' : ''}" style="background:${c}" data-act="vd-color" data-f="${k}" data-c="${c}" aria-label="${c}" aria-pressed="${c === v}"></button>`).join('')}<label class="sw any" aria-label="Another color"><input type="color" data-vdc="${k}" value="${v}"></label></div>`, pills = (k, v, L) => `<div class="pills">${L.map(([a, n]) => `<button class="pill ${a === v ? 'on' : ''}" aria-pressed="${a === v}" data-act="vd-set" data-f="${k}" data-v="${a}">${n}</button>`).join('')}</div>`;
  setTimeout(readyDesign);
  return sub(d.name) + `<div style="height:62px"></div><div class="vd"><div class="vdp"><div class="vdisc ${pen.on ? 'pen' : ''}"><canvas id="vdc" width="1000" height="1000" role="img" aria-label="Your design"></canvas><i class="vdg"></i><span class="vdl">${cover(VD.al?.cover || (cur() ? coverOf(cur()) : ''), VD.al?.name || 'Record', 'round')}</span></div><div class="bts"><button class="btn" data-act="vd-seed">${ico('shuffle')}Shuffle</button><button class="btn ${pen.on ? 'main' : ''}" data-act="vd-pen" aria-pressed="${pen.on}">${ico('pen')}${pen.on ? 'Stop drawing' : 'Draw on it'}</button></div></div>
<div class="vdo">${pen.on ? `<h2>Pen</h2>${sws('pen', pen.c)}<label class="vr">Thickness<input type="range" data-vdr="w" min="3" max="60" value="${pen.w}" style="--v:${(pen.w - 3) / .57}%"></label><h3>Repeat around the record</h3>${pills('n', String(pen.n), [['1', 'Once'], ['4', '4 times'], ['8', '8 times'], ['12', '12 times']])}<div class="bts"><button class="btn" data-act="vd-undo" ${d.ink.length ? '' : 'disabled'}>Undo</button><button class="btn" data-act="vd-clear" ${d.ink.length ? '' : 'disabled'}>Clear drawing</button></div>`
    : `<h2>Vinyl</h2>${pills('base', d.base, [['solid', 'Solid'], ['splatter', 'Splatter'], ['marble', 'Marble'], ['half', 'Split'], ['rays', 'Rays']])}${sws('c1', d.c1)}${d.base === 'solid' ? '' : `<h3>Second color</h3>${sws('c2', d.c2)}`}<h2>Pattern</h2>${pills('art', d.art, [['none', 'None'], ['lines', 'Contours'], ['leaves', 'Leaves'], ['both', 'Both']])}${d.art === 'none' ? '' : `${sws('c3', d.c3)}<label class="vr">Amount<input type="range" data-vdr="amount" min="0" max="100" value="${d.amount}" style="--v:${d.amount}%"></label>`}<h2>Picture</h2><div class="bts"><label class="btn fl">${ico('img')}${VD.pic ? 'Change picture' : 'Add a picture'}<input type="file" id="vdfile" accept="image/*"></label>${VD.pic ? '<button class="btn" data-act="vd-nopic">Remove</button>' : ''}</div>${VD.pic ? `<label class="vr">Zoom<input type="range" data-vdr="zoom" min="100" max="300" value="${d.zoom || 100}" style="--v:${((d.zoom || 100) - 100) / 2}%"></label>` : ''}`}
<h2>Name</h2><input class="tin" id="vdname" maxlength="40" autocomplete="off" aria-label="Name" value="${esc(d.name)}"><div class="bts last"><button class="btn main" data-act="vd-save">${VD.al ? 'Save and use on this album' : 'Save'}</button>${VD.fresh ? '' : '<button class="btn" data-act="vd-delete">Delete design</button>'}</div></div></div>`;
};
let vdRaf = 0;
function drawDesign(live) { cancelAnimationFrame(vdRaf); vdRaf = requestAnimationFrame(() => { const c = $('#vdc'); if (c && VD) paintVinyl(c, VD.d, VD.pic, live); }); }
function readyDesign() { const c = $('#vdc'); if (!c) return; drawDesign(); if (!VD.pen.on) return; const { pen } = VD, s = p => ({ c: pen.c, w: pen.w, n: pen.n, p }); strokes(c, L => drawDesign(s(L)), L => { const n = VD.d.ink.reduce((t, x) => t + x.p.length, 0); if (n + L.length > 5000) return toast('That’s as much drawing as one design can hold'), drawDesign(); VD.d.ink = [...VD.d.ink, s(L)]; render(); }); }
async function loadPicture(file) { const u = URL.createObjectURL(file), im = new Image(); im.src = u; try { await im.decode(); } catch { URL.revokeObjectURL(u); toast('That picture couldn’t be opened. Try a JPG or PNG.'); return null; } const k = Math.min(1, 1400 / Math.min(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas'); c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k); const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(u); return c; }
const jpeg = c => c.toDataURL('image/jpeg', .9).split(',')[1];
async function saveDesign() {
  const { id, d, al } = VD; paintVinyl($('#vdc'), d, VD.pic); const img = await Native.addCover(jpeg($('#vdc'))); if (VD.newPic) { d.pic = await Native.addCover(jpeg(VD.newPic)); VD.newPic = null; }
  if (!img) return toast('Couldn’t save the design'); bad.delete(img); DB.designs[id] = { ...d, name: d.name.trim() || 'Design', img, u: Date.now() };
  VD = null; back(); if (al) wear(al.k, id); else { save(); render(); } if (!round(LOOK.now) || LOOK.now === 'cd') { toast('Saved. Set the player to Vinyl to see it.'); } else toast('Design saved');
}
document.addEventListener('input', e => { const t = e.target; if (!VD) return; if (t.dataset.vdr) { const k = t.dataset.vdr, v = +t.value; if (k === 'w') VD.pen.w = v; else { VD.d[k] = v; drawDesign(); } t.style.setProperty('--v', (v - t.min) / (t.max - t.min) * 100 + '%'); } if (t.id === 'vdname') VD.d.name = t.value; if (t.dataset.vdc) { t.dataset.vdc === 'pen' ? VD.pen.c = t.value : VD.d[t.dataset.vdc] = t.value; drawDesign(); } });
document.addEventListener('change', async e => { if (!VD) return; if (e.target.dataset.vdc) render(); if (e.target.id === 'vdfile' && e.target.files[0]) { const c = await loadPicture(e.target.files[0]); if (c && VD) { VD.pic = VD.newPic = c; if (VD.fresh && VD.d.art === 'both') VD.d.art = 'none'; render(); } } });

/* ---------- a cover made of covers ---------- */
let MO = null; const tiles = new Map(); // cover -> {c: small picture, v: its colors in a 3 by 3 grid}
async function tileOf(c) { if (!tiles.has(c)) { const im = await picture(c); if (!im) { tiles.set(c, null); return null; } const t = Object.assign(document.createElement('canvas'), { width: 90, height: 90 }), g = t.getContext('2d'); fit(g, im, 0, 0, 90, 90); const s = Object.assign(document.createElement('canvas'), { width: 3, height: 3 }).getContext('2d', { willReadFrequently: true }); s.imageSmoothingQuality = 'high'; const h = Object.assign(document.createElement('canvas'), { width: 24, height: 24 }).getContext('2d'); h.drawImage(t, 0, 0, 24, 24); s.drawImage(h.canvas, 0, 0, 3, 3); tiles.set(c, { c: t, v: [...s.getImageData(0, 0, 3, 3).data].filter((_, i) => i % 4 < 3) }); } return tiles.get(c); }
PAGES.mosaic = k => {
  const als = shownAlbums().filter(a => !bad.has(a.cover)); if (als.length < 4) return sub('Cover made of covers') + `<div style="height:62px"></div><div class="empty"><h2>Not enough covers yet</h2><p>This needs at least 4 albums with cover art.</p></div>`;
  const al = ALBUMS.get(k) || (MO && ALBUMS.get(MO.k)) || als[Math.floor(Math.random() * als.length)], n = new Set(als.map(a => a.cover)).size; if (!MO || MO.k !== al.k) MO = { k: al.k, grid: MO?.grid || (n < 60 ? 32 : 44), tint: MO?.tint ?? (n < 40 ? 45 : n < 150 ? 32 : 20) }; setTimeout(makeMosaic);
  return sub('Cover made of covers') + `<div style="height:62px"></div><div class="mo"><div class="moh">${cover(al.cover, al.name)}<div><h1>${esc(al.name)}</h1><p class="mute" id="mon">Reading your covers…</p></div></div><div class="mow"><canvas id="mos" width="1980" height="1980" role="img" aria-label="${esc(al.name)}, made of your other covers"></canvas></div><div class="moo"><label class="vr">Tiles<input type="range" data-mo="grid" min="16" max="66" step="2" value="${MO.grid}" style="--v:${(MO.grid - 16) * 2}%"></label><label class="vr">Help from the original<input type="range" data-mo="tint" min="0" max="80" value="${MO.tint}" style="--v:${MO.tint / .8}%"></label></div><div class="bts"><button class="btn" data-act="mo-pick">Choose an album</button><button class="btn" data-act="mo-next">${ico('shuffle')}Another album</button><button class="btn main" data-act="mo-save">${ico('send')}${DESK ? 'Save picture' : 'Share'}</button></div></div>`;
};
async function makeMosaic() {
  const me = MO, al = ALBUMS.get(me.k), cv = $('#mos'); if (!cv || !al) return; const all = new Map(); for (const a of shownAlbums()) { all.set(a.cover, a); for (const c of DB.albums[a.k]?.covers || []) if (!all.has(c)) all.set(c, a); } all.delete(al.cover);
  const target = await picture(al.cover), T = []; let i = 0; for (const [c, a] of all) { const t = await tileOf(c); if (MO !== me || !cv.isConnected) return; if (t) T.push({ ...t, a, n: 0 }); if (++i % 12 === 0) { $('#mon').textContent = `Reading your covers: ${i} of ${all.size}`; await new Promise(r => setTimeout(r)); } }
  if (!target || !T.length) { $('#mon').textContent = 'This album has no cover to copy.'; return; }
  const paintIt = () => {
    const G = me.grid, S = cv.width, g = cv.getContext('2d'), q = S / G, s = Object.assign(document.createElement('canvas'), { width: G * 3, height: G * 3 }).getContext('2d', { willReadFrequently: true }); s.imageSmoothingQuality = 'high'; fit(s, target, 0, 0, G * 3, G * 3); const D = s.getImageData(0, 0, G * 3, G * 3).data, map = new Int32Array(G * G), order = [...map.keys()], R = random(7); for (const t of T) t.n = 0;
    for (let j = order.length - 1; j > 0; j--) { const k = Math.floor(R() * (j + 1)); [order[j], order[k]] = [order[k], order[j]]; } map.fill(-1); const fair = G * G / T.length; // each cover gets a fair number of turns before repeats cost it
    for (const at of order) { const x = at % G, y = Math.floor(at / G), w = []; for (let b = 0; b < 3; b++) for (let a = 0; a < 3; a++) { const o = ((y * 3 + b) * G * 3 + x * 3 + a) * 4; w.push(D[o], D[o + 1], D[o + 2]); } const near = new Set(); for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const m = map[(y + dy) * G + x + dx]; if (x + dx >= 0 && x + dx < G && y + dy >= 0 && y + dy < G && m >= 0) near.add(m); }
      let best = 0, low = Infinity; for (let t = 0; t < T.length; t++) { let e = 0; const v = T[t].v; for (let z = 0; z < 27; z++) e += (v[z] - w[z]) ** 2; e = e / 27 + 1800 * T[t].n / fair + (near.has(t) ? 2600 : 0); if (e < low) { low = e; best = t; } } T[best].n++; map[at] = best; }
    g.imageSmoothingQuality = 'high'; g.globalAlpha = 1; for (let at = 0; at < G * G; at++) { const x = at % G, y = Math.floor(at / G), X = Math.round(x * q), Y = Math.round(y * q); g.drawImage(T[map[at]].c, X, Y, Math.round((x + 1) * q) - X, Math.round((y + 1) * q) - Y); }
    g.globalAlpha = me.tint / 100; fit(g, target, 0, 0, S, S); g.globalAlpha = 1; me.at = (x, y) => T[map[Math.floor(y * G) * G + Math.floor(x * G)]]?.a; const used = T.filter(t => t.n).length; $('#mon').textContent = `${(G * G).toLocaleString()} tiles from ${plural(used, 'cover')}`;
  };
  me.paint = paintIt; paintIt();
}
let moT; document.addEventListener('input', e => { const k = e.target.dataset?.mo; if (!k || !MO) return; MO[k] = +e.target.value; e.target.style.setProperty('--v', (e.target.value - e.target.min) / (e.target.max - e.target.min) * 100 + '%'); clearTimeout(moT); moT = setTimeout(() => MO.paint?.(), 90); });
document.addEventListener('click', e => { if (e.target.id !== 'mos' || !MO?.at) return; const r = e.target.getBoundingClientRect(), a = MO.at((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height); if (a) menu(headOf(cover(a.cover, a.name), a.name, a.artist), [['lib', 'Go to album', () => go('album', a.k)], ['grid', 'Make this one out of covers', () => { route().arg = a.k; MO = { ...MO, k: '' }; render(); }]]); });

/* ---------- listening together ----------
   An invitation says which songs and what time they start. Everyone's Runout then works out from the clock which second
   of which song it should be on, so nobody has to stay connected to anybody. */
let PT = null, ptTimer = 0;
function planParty(x) {
  const songs = x.songs.filter(s => !s.hid).slice(0, 300); if (!songs.length) return;
  menu(`<div><h2>Listen together</h2><p class="mute">You’ll get a message to send. Everyone plays their own copy, starting at the same moment. When should it start?</p></div>`, [1, 2, 5, 15, 30].map(m => ['twins', `In ${plural(m, 'minute')}`, () => { invite(x.name, songs, Math.ceil((Date.now() + m * 6e4) / 1000) * 1000); }]));
}
async function invite(name, songs, t0) {
  const text = `Listen to ${name} with me in Runout at ${new Date(t0).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}.\n${plural(songs.length, 'song')}, ${length(songs.reduce((n, s) => n + s.dur, 0))}\n\n${HOWTO}\n${await pack('p', { n: name, t: t0, by: myName(), s: songs.map(s => [s.title, s.artist, s.album, s.dur / 1000]) })}`;
  CD = null; joinParty({ name, t0, songs: songs.map(s => ({ s, t: s.title, dur: s.dur })) }); messageSheet('Send the invitation', 'Paste this into your chat. They can join late too: Runout catches them up.', text);
}
function takeInvite(o) {
  const t0 = num(o.t), L = Array.isArray(o.s) ? o.s.slice(0, 300).map(untag).filter(s => s.t && s.d > 0) : []; if (!t0 || !L.length) return false;
  const find = matcher(), songs = L.map(w => ({ s: find(w), t: w.t, a: w.a, dur: w.d * 1000 })), end = t0 + songs.reduce((n, s) => n + s.dur, 0), have = songs.filter(x => x.s).length;
  if (Date.now() > end) { closeSheet(); toast('That one’s already over'); return true; } if (!have) { closeSheet(); toast('You don’t have any of those songs'); return true; }
  joinParty({ name: str(o.n, 80) || 'Listening together', by: str(o.by, 40), t0, songs }); closeSheet(); toast(have < songs.length ? `You have ${have} of ${plural(songs.length, 'song')}. It’s quiet during the others.` : 'You’re in'); return true;
}
function joinParty(o) { PT = { ...o, left: false, fixed: 0 }; if (P.playing) ACT.toggle(); if (P.repeat) { P.repeat = 0; send('repeat', 0); } send('set', JSON.stringify({ fade: 0, auto: false, seam: true, even: SND.even, long: 1 })); clearInterval(ptTimer); ptTimer = setInterval(partyTick, 500); partyTick(); }
function leaveParty(quiet) { if (!PT) return; PT = null; clearInterval(ptTimer); $('#party').hidden = true; setSound({}); if (!quiet && P.playing) ACT.toggle(); }
function partyAt(now = Date.now()) { let t = now - PT.t0; if (t < 0) return { j: -1, off: t }; for (let j = 0; j < PT.songs.length; j++) { if (t < PT.songs[j].dur) return { j, off: t }; t -= PT.songs[j].dur; } return null; }
function partyTick() {
  if (!PT) return; const w = partyAt(), e = $('#party'); if (!w) { leaveParty(true); toast('That was the last song'); return; }
  const x = PT.songs[w.j], show = (t, more = '') => { const h = `<div class="tx"><b class="cut">${esc(PT.name)}${PT.by ? ` with ${esc(PT.by)}` : ''}</b><small>${t}</small></div>${more}<button class="btn" data-act="party-leave">Leave</button>`; if (e.dataset.h !== h) { e.dataset.h = h; e.innerHTML = h; } e.hidden = false; };
  if (w.j < 0) return show(`Starts in ${clock(-w.off + 999)}`);
  if (PT.left) return show('You paused', '<button class="btn main" data-act="party-back">Catch up</button>');
  if (!x.s) { if (P.playing && PT.on !== w.j) { PT.mute = true; ACT.toggle(); } PT.on = w.j; return show(`You don’t have ${esc(x.t)}. Back in ${clock(x.dur - w.off)}`); }
  show('Listening together'); PT.mute = false; const now = performance.now(), drift = nowPos() - w.off;
  if (cur()?.key !== x.s.key || (!P.playing && PT.on !== w.j)) { if (w.off > x.s.dur - 1500 || (cur() && P.playing && PT.songs[w.j + 1]?.s === cur() && x.dur - w.off < 4000)) return; PT.on = w.j; PT.fixed = now; const run = [x.s]; for (let j = w.j + 1; j < PT.songs.length && PT.songs[j].s; j++) run.push(PT.songs[j].s); playSongs(run, 0, { name: PT.name }, false, w.off < 400 ? 0 : Math.round(w.off + 120)); return; }
  PT.on = w.j; if (P.playing && Math.abs(drift) > 350 && now - PT.fixed > 4000 && w.off < x.s.dur - 2000) { PT.fixed = now; P.pos = w.off + 60; P.at = now; send('seek', Math.round(w.off + 60)); }
}
// Stopping counts as stepping out, unless this copy of the song just ran out a little early.
function partyWatch() { const over = cur() && P.pos > cur().dur - 1500; if (PT && !over && !PT.mute && PT.on === partyAt()?.j && PT.on >= 0 && !P.playing && performance.now() - PT.fixed > 1500 && PT.songs[PT.on]?.s) PT.left = true; else if (PT?.left && P.playing) { PT.left = false; PT.fixed = 0; } }

Object.assign(ACT, {
  take: () => takeForm(), note: d => { const n = d.k; $('#nb').hidden = true; editNote(n); }, 'note-here': noteHere, 'note-send': d => sendNote(d.k), 'note-card': () => noteCard(CD.note),
  'note-drop': d => { DB.notes[d.k] = { text: '', u: Date.now() }; noteChanged('Note removed'); }, 'note-pin': d => { local.set('pinned', local.get('pinned', '') === d.k ? '' : d.k); pushWidget(); closeSheet(); toast(local.get('pinned', '') ? 'Pinned to your widget' : 'Unpinned'); },
  'note-play': d => { const n = DB.notes[d.k], { s } = subject(d.k); closeSheet(); if (cur() === s && n.at != null) { P.pos = n.at; P.at = performance.now(); send('seek', Math.max(0, n.at - 300)); if (!P.playing) ACT.toggle(); tick(); } else playSongs([s], 0, { name: 'Liner notes' }, false, Math.max(0, (n.at || 0) - 300)); },
  card: openCard, 'card-style': d => { CD.style = d.s; drawCardSheet(); }, 'card-save': () => savePicture($('#card'), CD.name), 'card-sign': d => { CX.sign = d.s; cardSave(); drawCardSheet(); }, 'card-wipe': () => { CX.ink = []; cardSave(); drawCardSheet(); },
  'card-line': d => { const i = +d.i, { a, b } = CD; if (i === a - 1 && b - a < 3) CD.a = i; else if (i === b + 1 && b - a < 3) CD.b = i; else if (i === b && b > a) CD.b--; else if (i === a && b > a) CD.a++; else CD.a = CD.b = i; drawCardSheet(); },
  vinyl: d => { const al = VN.al; wear(al ? al.k : '*', d.v); openVinyls(al); }, 'vinyl-all': () => { const id = vinylId(VN.al); DB.albums['*'] = { vinyl: id, u: Date.now() }; for (const [k, a] of Object.entries(DB.albums)) if (k !== '*' && a.vinyl) DB.albums[k] = { ...a, vinyl: '', u: Date.now() }; wear('*', id); openVinyls(VN.al); toast('Every record has it now'); },
  'vinyl-new': () => newDesign(VN.al), 'vinyl-edit': d => editDesign(d.v, VN.al),
  'vd-color': d => { d.f === 'pen' ? VD.pen.c = d.c : VD.d[d.f] = d.c; render(); }, 'vd-set': d => { d.f === 'n' ? VD.pen.n = +d.v : VD.d[d.f] = d.v; render(); }, 'vd-seed': () => { VD.d.seed = Math.floor(Math.random() * 1e6); drawDesign(); }, 'vd-pen': () => { VD.pen.on = !VD.pen.on; render(); },
  'vd-undo': () => { VD.d.ink = VD.d.ink.slice(0, -1); render(); }, 'vd-clear': () => { VD.d.ink = []; render(); }, 'vd-nopic': () => { VD.pic = VD.newPic = null; delete VD.d.pic; render(); }, 'vd-save': saveDesign, 'vd-delete': () => { DB.designs[VD.id] = { del: 1, u: Date.now() }; VD = null; save(); back(); toast('Design deleted'); },
  'mo-pick': () => menu('<h2>Choose an album</h2>', shownAlbums().filter(a => !bad.has(a.cover)).sort(byName(a => a.name)).map(a => ['', a.name, () => { route().arg = a.k; render(); }])), 'mo-next': () => { const L = shownAlbums().filter(a => !bad.has(a.cover) && a.k !== MO.k); route().arg = L[Math.floor(Math.random() * L.length)].k; render(); }, 'mo-save': () => savePicture($('#mos'), ALBUMS.get(MO.k).name + ' made of covers'),
  'party-leave': () => leaveParty(), 'party-back': () => { PT.left = false; PT.on = -1; PT.fixed = 0; partyTick(); }
});
document.addEventListener('contextmenu', e => { const b = e.target.closest?.('#lyr [data-act=line]'), s = cur(); if (!b || !s) return; const l = LY.lines.find(l => l.t === +b.dataset.t); e.preventDefault(); editNote('n:' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), { s, at: Math.round(l.t), line: l.s }); });

/* ---------- artist photos ----------
   DB.artists[name] = {img: the one in use, saved: [...], names}. Without one, the newest album's cover stands in. */
let PH = null, PHR = null;
const shot = k => DB.artists[k] || {};
function setPhoto(k, img, label) { const o = shot(k), saved = o.saved || []; DB.artists[k] = { ...o, img, saved: img && !saved.includes(img) ? [...saved, img] : saved, names: label ? { ...o.names, [img]: label } : o.names || {}, u: Date.now() }; const x = ARTISTS.get(k); if (x) x.cover = img || x.auto; }
function openPhotos(x) { if (!x) return; PH = { x, online: null }; drawPhotos(); }
function drawPhotos() {
  const { x, online, busy } = PH, o = shot(x.k), now = o.img || '', y = $('#sheet').scrollTop, saved = o.saved || [];
  const t = (v, c, label, drop) => `<div class="cvt ${v === now ? 'on' : ''}"><button data-act="photo" data-v="${v}" aria-pressed="${v === now}">${cover(c, x.name, 'round')}<small class="cut">${esc(label)}</small></button>${drop && v !== now ? `<button class="ib cvx" data-act="photo-drop" data-v="${v}" aria-label="Remove this photo">${ico('x')}</button>` : ''}</div>`;
  sheet(`<div class="hd"><div><h2>Choose photo</h2><p class="mute cut">${esc(x.name)}</p></div></div><div class="cvs">${t('', x.auto, 'From an album')}${saved.map(c => t(c, c, o.names?.[c] || 'Saved', true)).join('')}</div>
<div class="bts"><label class="btn fl ${DESK ? '' : 'main'}">${ico('plus')}Add a picture<input type="file" id="phfile" accept="image/*"></label>${DESK && !online ? `<button class="btn main" data-act="photo-find" ${busy ? 'disabled' : ''}>${ico('search')}${busy ? 'Searching…' : 'Find photos online'}</button>` : ''}</div>
${online ? `<form class="cvq"><input name="q" value="${esc(PH.q || x.name)}" aria-label="Artist name" autocomplete="off"><button class="btn" ${busy ? 'disabled' : ''}>${busy ? 'Searching…' : 'Search'}</button></form>${online.length ? `<div class="cvs">${online.filter(p => !saved.includes(p.c)).map(p => t(p.c, p.c, p.label)).join('')}</div>` : busy ? '' : '<p class="mute" style="padding:0 var(--pad) 12px">No photos found. Try another spelling.</p>'}` : ''}
${DESK ? '' : '<p class="mute" style="padding:4px var(--pad) 8px">Runout on your computer can also find photos online.</p>'}`, 'cover');
  $('#sheet').scrollTop = y; onForm = f => { const q = f.q.value.trim(); if (q) findPhotos(q); };
}
const askPhotos = name => fetch('/api/photosearch', { method: 'POST', headers: { 'X-Crate': '1' }, body: JSON.stringify({ name }) }).then(r => r.json()).catch(() => null);
async function findPhotos(q) { const me = PH; me.busy = true; me.q = q; if (me.online) me.online = []; drawPhotos(); const r = await askPhotos(q); if (PH !== me) return; me.busy = false; me.online = r; if (!r) toast('Couldn’t reach Deezer. Check your internet.'); if (!$('#sheet').hidden && $('#sheet').dataset.kind === 'cover') drawPhotos(); }
async function usePhoto(v) { const o = PH.online?.find(p => p.c === v); if (o && !(shot(PH.x.k).saved || []).includes(v) && !(await Native.keepCover(v))) return toast('Couldn’t save that photo'); setPhoto(PH.x.k, v, o?.label); photoDone(); }
function photoDone() { save(); render(); if (!$('#sheet').hidden) drawPhotos(); }
document.addEventListener('change', async e => { if (e.target.id !== 'phfile' || !e.target.files[0]) return; const me = PH, c = await loadPicture(e.target.files[0]); if (!c) return; const v = await Native.addCover(jpeg(c)); if (!v) return toast('Couldn’t save that picture'); bad.delete(v); setPhoto(me.x.k, v, 'Your picture'); if (PH === me) photoDone(); });
// For everyone at once: only exact names count, and photos you chose stay.
const noPhoto = () => [...ARTISTS.values()].filter(x => !shot(x.k).img && !shot(x.k).saved?.length && x.name !== 'Unknown artist');
const photoBar = () => { if (!DESK) return ''; const n = noPhoto().length; return PHR ? `<div class="pb"><button class="btn" data-act="photos-stop">Stop</button><span class="mute" id="phn">Finding photos: ${PHR.i} of ${PHR.n}</span></div>` : n ? `<div class="pb"><button class="btn" data-act="photos-all">${ico('img')}Find photos for ${plural(n, 'artist')}</button></div>` : ''; };
async function allPhotos() {
  const L = noPhoto(), me = PHR = { i: 0, n: L.length }; let got = 0; render();
  for (const x of L) { const r = await askPhotos(x.name); if (PHR !== me) break; if (!r) { toast('Couldn’t reach Deezer. Check your internet.'); break; } const p = r.find(p => p.same); if (p && await Native.keepCover(p.c)) { setPhoto(x.k, p.c, p.label); got++; save(); } me.i++; if ($('#phn')) $('#phn').textContent = `Finding photos: ${me.i} of ${me.n}`; }
  const done = PHR === me && me.i === me.n; PHR = null; render(); if (done) toast(got ? `Found photos for ${plural(got, 'artist')}` : 'No photos found');
}

/* ---------- tracks inside one long file ----------
   A whole album in a single file gets a list of where each track starts. The file itself stays as it is. */
const partsOf = k => { const L = DB.parts[k]?.L; return L?.length ? L : null; };
const partAt = (L, p) => { let i = -1; while (i + 1 < L.length && L[i + 1][0] <= p + 250) i++; return i; };
const ttl = s => { const L = s === cur() && partsOf(s.key); return L && L[partAt(L, nowPos())]?.[1] || s.title; };
const partLine = s => { const L = partsOf(s.key); if (!L) return ''; const i = partAt(L, nowPos()); return `<button class="pt cut" data-act="parts">${i < 0 ? plural(L.length, 'track') : `${i + 1} of ${L.length}`} in ${esc(s.title)}</button>`; };
let ptWas = '';
function partTick() { const s = cur(), L = s && partsOf(s.key), now = L ? s.key + partAt(L, nowPos()) : ''; if (now === ptWas || dragging) return; ptWas = now; markPart(); playerChanged(true); }
function markPart() { const s = cur(), L = s && partsOf(s.key), i = L ? partAt(L, nowPos()) : -1; document.querySelectorAll('[data-act=part]').forEach(e => e.classList.toggle('cur', !!L && e.dataset.k === s.key && +e.dataset.i === i)); }
const partRow = (s, p, i, sub) => { const c = cur() === s && partAt(partsOf(s.key), nowPos()) === i; return `<button class="row ${c ? 'cur' : ''}" data-act="part" data-k="${esc(s.key)}" data-i="${i}">${sub ? cover(coverOf(s), s.al?.name || s.title) : `<span class="n">${i + 1}</span>`}<span class="tx"><span class="cut">${esc(p[1])}</span>${sub ? `<small class="cut">In ${esc(s.title)}</small>` : ''}</span><span class="pl">${clock(p[0])}</span></button>`; };
const partList = s => { const L = partsOf(s.key); return s.hid ? '' : L ? `<div class="sec"><h2 class="cut">Tracks in ${esc(s.title)}</h2><button class="btn" data-act="parts-edit" data-k="${esc(s.key)}">Edit</button></div>${L.map((p, i) => partRow(s, p, i)).join('')}` : s.dur > 9e5 ? `<div class="pb"><button class="btn" data-act="parts-edit" data-k="${esc(s.key)}">${ico('queue')}List the tracks in ${esc(s.title)}</button></div>` : ''; };
function inParts(hit) { const out = []; for (const s of SONGS) { const L = partsOf(s.key); if (L) L.forEach((p, i) => { if (out.length < 20 && hit(norm(p[1] + ' ' + s.artist))) out.push(partRow(s, p, i, true)); }); } return out.length ? `<div class="sec"><h2>Inside long files</h2></div>${out.join('')}` : ''; }
function openParts(s) { const L = partsOf(s.key); if (!L) return editParts(s); sheet(`<div class="hd"><div style="flex:1;min-width:0"><h2>Tracks</h2><p class="mute cut">${esc(s.title)}</p></div><button class="btn" data-act="parts-edit" data-k="${esc(s.key)}">Edit</button></div>${L.map((p, i) => partRow(s, p, i)).join('')}`, 'parts'); $('#sheet .cur')?.scrollIntoView({ block: 'center' }); }
/** Reads a pasted track list: one line each, with a time anywhere in it. Times can be starting points or lengths. */
function readParts(text, dur) {
  const T = /(?:\d{1,2}:)?\d{1,3}:\d{2}(?![\d:])/g, L = []; let n = 0;
  for (const line of text.split(/\r?\n/)) { const m = line.match(T); if (!m) continue; n++; const at = m[0].split(':').reduce((a, b) => a * 60 + +b, 0) * 1000, t = line.replace(T, ' ').replace(/\(\s*\)|\[\s*\]/g, ' ').replace(/\s+/g, ' ').replace(/^[\s\-–—|:.,•*]+|[\s\-–—|:,•*]+$/g, '').replace(/^\d{1,2}\s*[.)\-–]\s*/, '').trim(); L.push([at, (t || 'Track ' + n).slice(0, 200)]); }
  if (L.some((p, i) => i && p[0] <= L[i - 1][0])) { let at = 0; for (const p of L) { const d = p[0]; p[0] = at; at += d; } }
  return L.filter(p => p[0] < dur).slice(0, 200);
}
function editParts(s, text) {
  const L = partsOf(s.key), here = cur() === s;
  onForm = f => { const R = readParts(f.text.value, s.dur); if (!R.length && f.text.value.trim()) return toast('No times found. Each line needs one, like 3:45.'); DB.parts[s.key] = { L: R, u: Date.now() }; save(); closeSheet(); ptWas = ''; render(); if (here) playerChanged(true); toast(R.length ? plural(R.length, 'track') + ' listed' : 'Track list removed'); };
  sheet(`<div class="hd"><div><h2>Tracks in this file</h2><p class="mute">${esc(s.title)}, ${clock(s.dur)}. One track per line with its starting time. You can paste a list from a video’s description.</p></div></div><form><textarea name="text" rows="10" spellcheck="false" aria-label="Track list" placeholder="0:00 First song&#10;3:45 Second song">${esc(text ?? (L || []).map(p => clock(p[0]) + ' ' + p[1]).join('\n'))}</textarea><button class="btn main">Save</button></form><div class="bts">${DESK ? `<button class="btn" data-act="parts-find" data-k="${esc(s.key)}">${ico('search')}Look up the track list</button>` : ''}${here ? `<button class="btn" data-act="parts-mark">Add ${clock(nowPos())}</button>` : ''}</div>`, 'note');
}
function seekTo(ms) { P.pos = ms; P.at = performance.now(); send('seek', ms); tick(); }
function playPart(s, i) { const at = partsOf(s.key)[i][0]; if (cur() === s) { seekTo(at); if (!P.playing) ACT.toggle(); } else playSongs([s], 0, { name: s.album || s.title, go: s.al ? 'album:' + s.al.k : '' }, false, at); }
const next0 = ACT.next, prev0 = ACT.prev;
Object.assign(ACT, {
  photos: d => openPhotos(ARTISTS.get(d.k)), photo: d => usePhoto(d.v), 'photo-find': () => findPhotos(PH.x.name), 'photos-all': allPhotos, 'photos-stop': () => { PHR = null; render(); },
  'photo-drop': d => { const o = shot(PH.x.k); DB.artists[PH.x.k] = { ...o, saved: o.saved.filter(c => c !== d.v), u: Date.now() }; photoDone(); },
  part: d => playPart(BYKEY.get(d.k), +d.i), parts: () => openParts(cur()), 'parts-edit': d => editParts(BYKEY.get(d.k)),
  'parts-mark': () => { const t = $('#sheet textarea'); t.value = (t.value.trim() ? t.value.trimEnd() + '\n' : '') + clock(nowPos()) + ' '; t.focus(); },
  'parts-find': async (d, e) => { const s = BYKEY.get(d.k); toast('Looking…'); const r = await fetch('/api/tracklist', { method: 'POST', headers: { 'X-Crate': '1' }, body: JSON.stringify({ artist: s.artist, album: s.album, title: s.title, dur: s.dur }) }).then(r => r.json()).catch(() => null); if ($('#sheet').hidden) return; if (!r) return toast('Couldn’t reach Deezer. Check your internet.'); if (!r.length) return toast('No album of that length found. Paste a list instead.'); editParts(s, r.map(p => clock(p[0]) + ' ' + p[1]).join('\n')); toast('Check it, then save'); },
  // Next and previous move through the tracks of a long file before leaving it.
  next: () => { const s = cur(), L = s && partsOf(s.key), i = L ? partAt(L, nowPos()) : 0; L && i < L.length - 1 ? seekTo(L[i + 1][0]) : next0(); },
  prev: () => { const s = cur(), L = s && partsOf(s.key), p = nowPos(), i = L ? partAt(L, p) : -1; if (!L || i < 0 || (i === 0 && p - L[0][0] < 3000)) return prev0(); seekTo(p - L[i][0] > 3000 ? L[i][0] : L[i - 1][0]); }
});
