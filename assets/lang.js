'use strict';
/* Languages, and translating lyrics.

   The app is written in English. A language is a small file of its own, installed when someone picks it, that says what each
   English sentence becomes. While one is in use, everything the app puts on the screen passes through here first. What belongs
   to the listener (titles, names, notes) is marked by esc() on its way, so it is never mistaken for the app's own words.
   A sentence with no translation yet stays in English. languages/README.md says how to add one.

   Lyrics are translated on this device by the engine Firefox uses. Its models are downloaded when asked for, one language at a time. */
const local = { get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
const LANG = (() => {
  const A = '\uE000', B = '\uE001', RUN = /\uE000([^\uE000\uE001]*)\uE001|\d+(?:[.,:]\d+)*/g, strip = s => s.replace(/[\uE000\uE001]/g, ''), seen = window.__key;
  const OURS = new Set(['Unknown artist', 'Unknown album', 'Various artists', 'Liked songs', 'Haven’t played in a while', 'Most played', 'Instrumentals', 'Search', 'Songs', 'Hidden songs', 'Automatic', 'Your picture', 'Found by Runout', 'Same as album', 'All songs', 'Duplicates', 'Lyric search', 'Liner notes', 'Same as the rest', 'Black', 'A friend']); // names the app gives, that sit where a listener's would
  let P = null, rules = null;
  const html = s => s.replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';'), plainText = s => s.replace(/&#(\d+);/g, (_, n) => String.fromCharCode(n)).replace(/&nbsp;/g, '\u00a0').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
  /** Takes the listener's words and every number out, then looks up what is left a sentence at a time: "Added {0} to {1}". */
  function say(s) {
    if (!s.trim()) return s;
    const own = [], text = s.replace(RUN, (m, u) => { own.push(u ?? m); return `\uE002${String.fromCharCode(0xE100 + own.length - 1)}`; }), [, a, m, z] = text.match(/^(\s*)([^]*?)(\s*)$/);
    return (a + m.replace(/\s*\n\s*/g, ' ').replace(/[^]+?(?:[.?!…]+[”)]?(?=\s)|$)\s*/g, x => { const [, b, e] = x.match(/^([^]*?)(\s*)$/); return sentence(b) + e; }) + z).replace(/\uE002([^])/g, (_, c) => { const v = own[c.charCodeAt(0) - 0xE100] ?? ''; return OURS.has(v) ? P.s[v] || v : v; });
  }
  function sentence(s) {
    const at = [], key = s.replace(/\uE002[^]/g, m => { at.push(m); return `{${at.length - 1}}`; }); if (!/\p{L}/u.test(key.replace(/\{\d+\}/g, ''))) return s;
    seen?.(key); return P.s[key] ? P.s[key].replace(/\{(\d+)\}/g, (_, i) => at[i] ?? '') : s;
  }
  const safe = s => html(say(plainText(s)));
  const page = h => String(h).replace(/<[^>]*>|[^<]+/g, m => m[0] !== '<' ? safe(m) : strip(m.replace(/(\s(?:aria-label|placeholder|title|label)=")([^"]+)"/g, (_, n, v) => `${n}${safe(v)}"`)));
  // Everything the page is given as HTML goes through page(), whoever writes it. Only while a language is in use.
  const E = Element.prototype, inner = Object.getOwnPropertyDescriptor(E, 'innerHTML'), add = E.insertAdjacentHTML;
  function hook(on) {
    Object.defineProperty(E, 'innerHTML', on ? { ...inner, set(h) { inner.set.call(this, page(h)); } } : inner);
    E.insertAdjacentHTML = on ? function (w, h) { return add.call(this, w, page(h)); } : add;
  }
  // The few words that are in the page from the start. Their English is kept, to go back to.
  const fixed = [];
  function still() {
    if (!fixed.length) { const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT); for (let n; (n = w.nextNode());) { if (n.nodeType === 3) { if (n.data.trim() && !n.parentElement.closest('script,style,#view,#sheet,#now,#mini,#rec,#toast')) fixed.push([v => { n.data = v; }, n.data]); } else for (const a of ['aria-label', 'placeholder', 'title']) if (n.hasAttribute(a) && !n.closest('#view,#sheet,#now,#mini,#rec')) fixed.push([v => n.setAttribute(a, v), n.getAttribute(a)]); } }
    for (const [set, en] of fixed) set(P ? strip(say(en)) : en);
  }
  function use(pack) {
    P = pack && pack.s ? { ...pack, p: pack.p || {} } : null; api.on = !!P; api.code = P ? P.code : undefined; rules = P && new Intl.PluralRules(P.code);
    document.documentElement.lang = P ? P.code : 'en'; hook(api.on); if (document.body) still();
  }
  const api = {
    A, B, on: false, code: undefined, use, strip, page,
    /** "3 songs" */
    plural(n, w) { seen?.('#' + w); const f = P.p[w]; return A + (f ? (f[rules.select(n)] || f.other).replace('{0}', n.toLocaleString(P.code)) : `${n.toLocaleString()} ${w}${n === 1 ? '' : 's'}`) + B; },
    say: s => P ? strip(say(String(s))) : String(s)
  };
  return api;
})();
/** The app's own words, where they aren't written as HTML: tr('Off'), or tt`Added to ${name}` with the listener's words in the gaps. */
const tr = s => LANG.say(s);
const tt = (s, ...v) => LANG.on ? LANG.say(s.reduce((a, x, i) => a + LANG.A + LANG.strip(String(v[i - 1])) + LANG.B + x)) : s.reduce((a, x, i) => a + v[i - 1] + x);

/* ---------- installing ---------- */
const LANGS = { list: [], lyrics: {} }; // what there is: the copy that came with the app, then the newest one from the project's page
const LANG_HOME = window.LANG_AT || 'https://raw.githubusercontent.com/amejobo/runout/main/languages/', MODEL_HOME = window.MODEL_AT || 'https://firefox-settings-attachments.cdn.mozilla.net/';
async function online(url) { const t = await (await fetch('/net?u=' + encodeURIComponent(url))).text(), i = t.indexOf('\n'); if (+t.slice(0, i) !== 200) throw new Error('offline'); return JSON.parse(t.slice(i + 1)); }
const LANGREADY = (async () => {
  const p = local.get('langPack', null); if (p) LANG.use(p); // straight away, so nothing flashes by in English
  try { Object.assign(LANGS, await (await fetch('languages.json')).json()); } catch {}
  if (p && (LANGS.list.find(l => l.code === p.code)?.v || 0) > (p.v || 0)) installLang(p.code, true).catch(() => {}); // the app grew: so does its language
})();
async function newerLangs() { try { const d = await online(LANG_HOME + 'index.json'); if (Array.isArray(d.list) && d.lyrics) { Object.assign(LANGS, d); return true; } } catch {} return false; }
async function installLang(code, quiet) {
  const l = LANGS.list.find(x => x.code === code), d = await online(LANG_HOME + code + '.json');
  if (d.code !== code || typeof d.s !== 'object') throw new Error('not a language');
  for (const o of [d.s, ...Object.values(d.p || {})]) for (const k in o) if (typeof o[k] !== 'string') delete o[k];
  if (quiet && local.get('lang', 'en') !== code) return; // changed their mind meanwhile
  local.set('langPack', { ...d, v: l?.v || d.v || 1 }); local.set('lang', code); LANG.use(d); redrawAll();
}
function redrawAll() { if (!booted) return; build(); render(); playerChanged(true); if (!$('#now').hidden) drawNow?.(); }
let langBusy = '', langAsk = false;
const deviceLang = () => { for (const w of navigator.languages || [navigator.language || 'en']) { if (/^en\b/i.test(w)) return 'en'; const l = LANGS.list.find(l => l.code.toLowerCase() === w.toLowerCase()) || LANGS.list.find(l => l.code.split('-')[0] === w.toLowerCase().split('-')[0]); if (l) return l.code; } return 'en'; };
function langSheet(first) {
  langAsk = !!first; const now = local.get('lang', 'en'), mine = deviceLang(), L = [{ code: 'en', name: 'English', en: 'English' }, ...LANGS.list].sort((a, b) => (b.code === mine) - (a.code === mine) || (b.code === 'en') - (a.code === 'en') || a.name.localeCompare(b.name));
  sheet(`<div class="hd"><div><h2>${first ? 'Choose a language' : 'Language'}</h2><p class="mute">${first ? 'You can change it later in Settings.' : 'Each one is a small download. Your titles, names and lyrics stay as they are.'}</p></div></div><div class="langs">${L.map(l => `<button class="op ${l.code === now ? 'on' : ''}" aria-pressed="${l.code === now}" data-act="lang" data-code="${esc(l.code)}" lang="${esc(l.code)}" ${langBusy ? 'disabled' : ''}><span>${esc(l.name)}${l.en !== l.name ? `<small class="mute">${esc(l.en)}</small>` : ''}</span>${langBusy === l.code ? '<span class="mute lgr">Installing…</span>' : l.code === now ? ico('check') : ''}</button>`).join('')}</div>${first ? '<p class="mute lgn">Runout can also translate lyrics. Look for Translate beside a song’s lyrics.</p>' : '<p class="mute lgn">More are on the way. To translate a song’s words, use Translate beside its lyrics.</p>'}`, 'lang');
}
async function pickLang(code) {
  const first = langAsk; if (code === local.get('lang', '')) { closeSheet(); return; }
  if (code === 'en') { local.set('lang', 'en'); localStorage.removeItem('langPack'); LANG.use(null); redrawAll(); first ? closeSheet() : langSheet(); return; }
  langBusy = code; langSheet(first);
  try { await installLang(code); langBusy = ''; if ($('#sheet').dataset.kind === 'lang') first ? closeSheet() : langSheet(); }
  catch { langBusy = ''; if (first) { local.set('lang', local.get('lang', 'en')); } if (!$('#sheet').hidden && $('#sheet').dataset.kind === 'lang') langSheet(first); toast('Couldn’t download that language. Check your internet and try again.'); }
}
/** The first time Runout opens (or the first time it knows more than one language), it asks. */
async function firstLang() { await LANGREADY; if (local.get('lang', null) || !LANGS.list.length || window.__quiet) return; local.set('lang', 'en'); langSheet(true); }

/* ---------- lyrics in another language ---------- */
const WORDY = { // a few small words each: enough to tell which language a song is in
  es: 'que de no la el en y a los se un por con una mi te lo me tu si yo es para como pero más las del cuando sin ti al nunca quiero porque está eres muy amor', pt: 'que de não o a e eu você um para com uma os no se na por mais as dos como mas ao ele das meu é minha seu sua quando muito nos já está também só pelo isso ela até tudo amor saudade',
  fr: 'je de est pas le vous la tu que un il et à en ne les on ce mon une me dans nous elle si sur des mais pour te qui avec moi plus toi ma tout mes sans jamais comme quand', it: 'che di non la il un è per una in sono mi ho ma ha con lo si ti le se io no da cosa come ci questo hai sei del bene tu sì me più al mio perché lei solo te della quando anche mai sempre amore',
  de: 'ich sie das ist du nicht die es und der was wir zu er ein in ja mit wie den mir mich dich auf so eine wenn dass nur im dir auch noch kein mein für immer', nl: 'ik je het de dat is een niet en wat van we in ze op te hij zijn er maar me die heb voor met als ben was mijn jij nooit altijd', ca: 'que de no la el i en és un per amb una els però tu jo les aquest més si com quan res sempre ets meva',
  en: 'you i the to it and a that of is me what we in this for my your be no on do have are not know it’s can don’t so all was but just like get with up out if when love never', sv: 'jag det är du inte att en och har vi på i för han vad med mig som här om dig var den så till kan de ni ska ett men av vill när aldrig', da: 'jeg det er du ikke at en og har vi på i for han hvad med mig som her om dig var den så til kan de vil men af når aldrig hvor', nb: 'jeg det er du ikke at en og har vi på i for han hva med meg som her om deg var den så til kan de vil men av når aldri hvor',
  pl: 'nie to się w na i z że jest do co jak ja mnie tak ty ale mi za mam ci tylko już gdy nigdy moje ze jestem', tr: 'bir bu ve ne için ben sen mi o de da çok ama var yok gibi beni seni bana sana her ki aşk kadar değil', id: 'aku kau yang tidak ini itu dan di ku mu untuk dengan ada akan tak kita cinta hati dalam bisa saat hanya', vi: 'anh em không là và có một những cho của người yêu đã trong khi như đi này lòng nhau', tl: 'ang ng sa na ako ikaw ko mo ay hindi ka at mga lang kung pag ibig ba para', ro: 'nu să și e că de la în o mă un ce eu tu te cu sunt pentru mai am dar când iubire', cs: 'to je se já ne že na jsem v a co mi tak si do jen když ty jako', hu: 'a az nem hogy és is egy én te ez de van mi csak már ha mint vagyok szerelem', fi: 'on ei se ja en että hän mitä minä sinä oli niin kun mutta vain olen kuin', hr: 'je ja da ne i u se sam ti to na mi me za što kao bez samo nikad' };
function langOf(text) {
  const t = text.normalize('NFC'), n = r => (t.match(r) || []).length, all = n(/\p{L}/gu) || 1, most = (r, k = .25) => n(r) / all > k;
  if (most(/[\u3040-\u30ff]/g, .08)) return 'ja'; if (most(/[\uac00-\ud7af]/g, .15)) return 'ko'; if (most(/\p{sc=Han}/gu)) return n(/[们这说话爱时间样还没听过让觉]/g) >= n(/[們這說話愛時間樣還沒聽過讓覺]/g) ? 'zh-Hans' : 'zh-Hant';
  if (most(/[\u0400-\u04ff]/g)) return n(/[іїєґ]/gi) ? 'uk' : n(/ў/gi) ? 'be' : n(/[ђћџљњј]/gi) ? 'sr' : n(/[ыэё]/gi) ? 'ru' : 'bg';
  if (most(/[\u0600-\u06ff]/g)) return n(/[ٹڈڑےں]/g) ? 'ur' : n(/[پچژگ]/g) ? 'fa' : 'ar';
  for (const [r, c] of [[/[\u0590-\u05ff]/g, 'he'], [/[\u0370-\u03ff]/g, 'el'], [/[\u0e00-\u0e7f]/g, 'th'], [/[\u0900-\u097f]/g, 'hi'], [/[\u0980-\u09ff]/g, 'bn'], [/[\u0a80-\u0aff]/g, 'gu'], [/[\u0b80-\u0bff]/g, 'ta'], [/[\u0c00-\u0c7f]/g, 'te'], [/[\u0c80-\u0cff]/g, 'kn'], [/[\u0d00-\u0d7f]/g, 'ml']]) if (most(r)) return c;
  const w = t.toLowerCase().match(/[\p{L}’]+/gu) || []; let best = '', top = 0; for (const l in SETS) { let k = 0; for (const x of w) if (SETS[l].has(x.replace(/'/g, '’'))) k++; if (k > top) { top = k; best = l; } }
  return top >= 2 || top / w.length > .2 ? best : '';
}
const SETS = {}; for (const l in WORDY) SETS[l] = new Set(WORDY[l].split(' '));
const langName = c => { try { return new Intl.DisplayNames([LANG.code || 'en'], { type: 'language' }).of(c); } catch { return c; } };

const WORDS_IN = (() => {
  const SIZE = L => L.reduce((n, f) => n + f[1], 0);
  let S = local.get('lyTo', null), store = null, engine = null, job = 0, busy = null, have = new Set(); // S: { to, on }
  const wants = () => S?.on ? S.to : '';
  /** The steps from one language to another: straight there, or by way of English. */
  const way = (a, b) => { const D = LANGS.lyrics; return a === b || !a ? [] : D[a + '>' + b] ? [a + '>' + b] : D[a + '>en'] && D['en>' + b] ? [a + '>en', 'en>' + b] : []; };
  const targets = () => ['en', ...new Set(Object.keys(LANGS.lyrics).filter(k => k.startsWith('en>')).map(k => k.slice(3)))], sources = () => ['en', ...new Set(Object.keys(LANGS.lyrics).filter(k => k.endsWith('>en')).map(k => k.slice(0, -3)))];
  // Downloads are kept by the page itself, so every device works alike
  const db = () => store ||= new Promise((ok, no) => { const r = indexedDB.open('models', 1); r.onupgradeneeded = () => r.result.createObjectStore('f'); r.onsuccess = () => ok(r.result); r.onerror = () => { store = null; no(r.error); }; });
  const tx = async (mode, f) => { const d = await db(); return new Promise((ok, no) => { const t = d.transaction('f', mode), r = f(t.objectStore('f')); t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => no(t.error || r.error); }); };
  const kept = async () => { try { have = new Set(await tx('readonly', s => s.getAllKeys())); } catch { have = new Set(); } return have; };
  const missing = steps => steps.flatMap(k => LANGS.lyrics[k].filter(f => !have.has(f[2])));
  async function sha(buf) {
    if (globalThis.crypto?.subtle) return [...new Uint8Array(await crypto.subtle.digest('SHA-256', buf))].map(x => x.toString(16).padStart(2, '0')).join('');
    return onSide({ sha: buf.slice(0) }); // the iPhone's page isn't given the built-in one
  }
  async function fetchModel(steps, step) {
    const L = missing(steps), all = SIZE(L); let done = 0; navigator.storage?.persist?.().catch?.(() => {});
    for (const f of L) {
      const r = await fetch('/big?u=' + encodeURIComponent(MODEL_HOME + f[0])); if (!r.ok) throw new Error('offline'); const rd = r.body.getReader(), parts = []; let n = 0;
      for (;;) { const { done: end, value } = await rd.read(); if (end) break; parts.push(value); n += value.length; if (n > f[1]) break; step((done + n) / all); if (busy?.stop) throw new Error('stopped'); }
      const buf = await new Blob(parts).arrayBuffer(); if (n !== f[1] || await sha(buf) !== f[2]) throw new Error('offline');
      await tx('readwrite', s => s.put(buf, f[2])); have.add(f[2]); done += f[1];
    }
  }
  // The engine, on a thread of its own
  function side() {
    /* global Module */
    const K = [0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2];
    const sha256 = buf => { const n = buf.byteLength, m = new Uint8Array((n + 72 >> 6) << 6); m.set(new Uint8Array(buf)); m[n] = 128; const v = new DataView(m.buffer); v.setUint32(m.length - 8, Math.floor(n / 2 ** 29)); v.setUint32(m.length - 4, n * 8 >>> 0); const h = new Uint32Array([0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19]), w = new Int32Array(64), R = (x, k) => x >>> k | x << 32 - k;
      for (let p = 0; p < m.length; p += 64) { for (let i = 0; i < 16; i++) w[i] = v.getInt32(p + i * 4); for (let i = 16; i < 64; i++) { const a = w[i - 15], b = w[i - 2]; w[i] = w[i - 16] + (R(a, 7) ^ R(a, 18) ^ a >>> 3) + w[i - 7] + (R(b, 17) ^ R(b, 19) ^ b >>> 10) | 0; } let [a, b, c, d, e, f, g, q] = h; for (let i = 0; i < 64; i++) { const t = q + (R(e, 6) ^ R(e, 11) ^ R(e, 25)) + (e & f ^ ~e & g) + K[i] + w[i] | 0, u = (R(a, 2) ^ R(a, 13) ^ R(a, 22)) + (a & b ^ a & c ^ b & c) | 0; q = g; g = f; f = e; e = d + t | 0; d = c; c = b; b = a; a = t + u | 0; } [a, b, c, d, e, f, g, q].forEach((x, i) => { h[i] += x; }); }
      return [...h].map(x => x.toString(16).padStart(8, '0')).join(''); };
    let M = null, service = null; const models = new Map();
    const start = wasm => new Promise((ok, no) => {
      const F = { int8_prepare_a: 'int8PrepareAFallback', int8_prepare_b: 'int8PrepareBFallback', int8_prepare_b_from_transposed: 'int8PrepareBFromTransposedFallback', int8_prepare_b_from_quantized_transposed: 'int8PrepareBFromQuantizedTransposedFallback', int8_prepare_bias: 'int8PrepareBiasFallback', int8_multiply_and_add_bias: 'int8MultiplyAndAddBiasFallback', int8_select_columns_of_b: 'int8SelectColumnsOfBFallback' };
      self.Module = { print() {}, printErr() {}, onAbort: no, onRuntimeInitialized() { M = self.Module; service = new M.BlockingService({ cacheSize: 0 }); ok(); },
        instantiateWasm(info, accept) { WebAssembly.instantiate(wasm, { ...info, wasm_gemm: Object.fromEntries(Object.entries(F).map(([k, n]) => [k, (...a) => self.Module.asm[n](...a)])) }).then(r => accept(r.instance)).catch(no); return {}; } };
      self.glue();
    });
    const mem = (b, align) => { const m = new M.AlignedMemory(b.byteLength, align); m.getByteArrayView().set(new Int8Array(b)); return m; };
    function load(k, [model, lex, ...vocab]) {
      for (const [o, m] of models) if (!k.keep.includes(o)) { m.delete(); models.delete(o); } // two at most: they are large
      const V = new M.AlignedMemoryList(); vocab.map(v => mem(v, 64)).forEach(v => V.push_back(v));
      models.set(k.k, new M.TranslationModel('beam-size: 1\nnormalize: 1.0\nword-penalty: 0\ncpu-threads: 0\ngemm-precision: int8shiftAlphaAll\nskip-cost: true\nalignment: soft\nquiet: true\nquiet-translation: true\nmax-length-break: 128\nmini-batch-words: 1024\nworkspace: 128\nmax-length-factor: 2.0\n', mem(model, 256), mem(lex, 64), V, null));
    }
    function run(steps, texts) {
      const I = new M.VectorString(), O = new M.VectorResponseOptions(); for (const t of texts) { I.push_back(t); O.push_back({ alignment: false, html: false, qualityScores: false }); }
      const R = steps.map(k => models.get(k)), out = R.length > 1 ? service.translateViaPivoting(R[0], R[1], I, O) : service.translate(R[0], I, O), L = texts.map((_, i) => out.get(i).getTranslatedText()); I.delete(); O.delete(); out.delete(); return L;
    }
    self.onmessage = async ({ data: d }) => { try { let out; if (d.sha) out = sha256(d.sha); else if (d.has) out = [!!M, [...models.keys()]]; else if (d.wasm) await start(d.wasm); else if (d.load) load(d, d.load); else out = run(d.steps, d.texts); self.postMessage({ id: d.id, out }); } catch (e) { self.postMessage({ id: d.id, err: String(e?.message || e) }); } };
  }
  const waiting = new Map(); let rest = 0;
  async function onSide(msg, move) {
    if (!engine) engine = (async () => { const glue = await (await fetch('bergamot.js')).text(), w = new Worker(URL.createObjectURL(new Blob([`self.glue = function () { var Module = self.Module;\n${glue}\n};\n(${side})();`], { type: 'text/javascript' }))); w.onmessage = ({ data }) => { const f = waiting.get(data.id); waiting.delete(data.id); data.err != null ? f?.[1](new Error(data.err)) : f?.[0](data.out); }; w.onerror = () => quit('engine'); return w; })();
    const w = await engine; clearTimeout(rest); rest = setTimeout(() => quit(), 5 * 60000); // it holds a lot of memory: let go when idle
    return new Promise((ok, no) => { const id = ++job; waiting.set(id, [ok, no]); w.postMessage({ ...msg, id }, move || []); });
  }
  function quit(why) { const e = engine; engine = null; e?.then(w => w.terminate()).catch(() => {}); for (const [, no] of waiting.values()) no(new Error(why || 'stopped')); waiting.clear(); }
  async function translate(steps, lines) {
    const [up, loaded] = await onSide({ has: 1 }); if (!up) { const b = await (await fetch('bergamot.wasm')).arrayBuffer(); await onSide({ wasm: b }, [b]); }
    for (const k of steps) if (!up || !loaded.includes(k)) { const L = []; for (const f of LANGS.lyrics[k]) L.push(await tx('readonly', s => s.get(f[2]))); await onSide({ k, keep: steps, load: L }, L); }
    // Each different line once. A verse at a time gives the engine more to go on, but lines then run together: line by line keeps them in step.
    const all = [...new Set(lines.filter(x => /\p{L}/u.test(x)))], out = new Map(); for (let i = 0; i < all.length; i += 24) (await onSide({ steps, texts: all.slice(i, i + 24) })).forEach((t, j) => out.set(all[i + j], t.trim()));
    return lines.map(x => out.get(x) || '');
  }
  const linesOf = () => LY.lines?.length ? LY.lines.map(l => l.s) : LY.plain ? LY.plain.split(/\r?\n/) : [];
  const from = () => local.get('lyFrom', {})[LY.key] || (LY.from ??= langOf(linesOf().join('\n')));
  const done = new Map(); // this session's songs
  /** Shows the translation under each line, when it's wanted and everything for it is here. */
  async function show() {
    const to = wants(), me = LY; if (!to || me.wait || me.none || !linesOf().length) { return; }
    const a = from(), steps = way(a, to), k = [me.key, a, to].join('\n'); if (!steps.length) return;
    if (!done.has(k)) { await kept(); if (missing(steps).length || LY !== me) return; try { done.set(k, await translate(steps, linesOf())); } catch (e) { if (e.message !== 'stopped') toast('Couldn’t translate these lyrics'); return; } }
    if (LY === me && wants() === to) { me.tr = done.get(k); me.trTo = to; fillLyrics(); }
  }
  const opts = (L, on, first) => first + L.map(c => [c, langName(c)]).sort((x, y) => x[1].localeCompare(y[1])).map(([c, n]) => `<option value="${esc(c)}" ${c === on ? 'selected' : ''}>${esc(cap(n))}</option>`).join('');
  const to = () => { const a = from(), T = targets(); return [S?.to, LANG.code, LANG.code?.split('-')[0], navigator.language, (navigator.language || '').split('-')[0], 'en', 'es'].find(c => c && T.includes(c) && c !== a); };
  async function open() {
    await LANGREADY; if (!linesOf().length) return toast('No lyrics for this song yet'); await kept(); draw(); if (!LANGS.fresh) { LANGS.fresh = true; if (await newerLangs() && !$('#sheet').hidden && $('#sheet').dataset.kind === 'words' && !busy) draw(); }
  }
  let pick = null;
  function draw() {
    if (busy) return sheet(`<div class="hd"><div><h2>Downloading</h2><p class="mute">${esc(busy.name)}</p></div></div><div class="ins"><progress id="lyp" max="1" value="${busy.p}" aria-label="Progress"></progress><p class="mute" id="lypn">${Math.round(busy.p * 100)}%</p></div><div class="two cb"><button class="btn" data-act="words-stop">Stop</button><button class="btn main" data-act="close-sheet">Keep listening</button></div>`, 'words');
    const a = from(), b = pick || to(), steps = way(a, b), L = missing(steps), same = a === b, used = have.size;
    sheet(`<div class="hd"><div><h2>Translate lyrics</h2><p class="mute">Shows the meaning under each line. It’s an automatic translation, so expect mistakes, mostly with slang.</p></div></div><form class="wds"><label>These lyrics are in<select name="from">${opts(sources(), a, a ? '' : '<option value="" selected>Not sure</option>')}</select></label><label>Translate to<select name="to">${opts(targets(), b, '')}</select></label>
${same ? '<p class="mute">These lyrics are already in that language.</p>' : !a ? '<p class="mute">Pick the language these lyrics are in.</p>' : !steps.length ? '<p class="mute">There’s no translation between these two yet.</p>' : L.length ? `<p class="mute">Downloads ${Math.round(SIZE(L) / 1e6)} MB from Mozilla, once. After that it works offline, and lyrics never leave this device.</p>` : '<p class="mute">Works offline. Lyrics never leave this device.</p>'}
<div class="two">${S?.on ? '<button type="button" class="btn" data-act="words-off">Turn off</button>' : ''}<button class="btn main" ${steps.length ? '' : 'disabled'}>${L.length ? 'Download and translate' : 'Translate'}</button></div></form>${used ? `<button class="op" data-act="words-clear">${ico('x')}Remove downloaded languages<span class="mute lgr">${Math.round([...have].reduce((n, h) => n + (Object.values(LANGS.lyrics).flat().find(f => f[2] === h)?.[1] || 0), 0) / 1e6)} MB</span></button>` : ''}`, 'words');
    onForm = () => go();
  }
  async function go() {
    const a = from(), b = pick || to(), steps = way(a, b); if (!steps.length) return;
    S = { to: b, on: true }; local.set('lyTo', S); pick = null;
    if (missing(steps).length) {
      const me = busy = { p: 0, name: `${cap(langName(a))}, ${cap(langName(b))}` }; draw();
      try { await fetchModel(steps, p => { me.p = p; if ($('#lyp')) { $('#lyp').value = p; $('#lypn').textContent = Math.round(p * 100) + '%'; } }); busy = null; }
      catch (e) { busy = null; if ($('#sheet').dataset.kind === 'words') closeSheet(); return toast(e.message === 'stopped' ? 'Stopped' : /quota/i.test(e.name + e.message) ? 'There isn’t enough free space' : 'The download didn’t finish. Check your internet and try again.'); }
    }
    if ($('#sheet').dataset.kind === 'words') closeSheet(); show();
  }
  document.addEventListener('change', e => { if (e.target.closest?.('.wds')) { if (e.target.name === 'from') { const m = local.get('lyFrom', {}); m[LY.key] = e.target.value; local.set('lyFrom', m); } else pick = e.target.value; const n = e.target.name; draw(); $(`.wds [name=${n}]`)?.focus(); } });
  return { open: () => { pick = null; open(); }, show, on: () => !!S?.on, detect: langOf, test: { way, translate, sha, fetchModel, kept, onSide },
    off() { S = { ...S, on: false }; local.set('lyTo', S); LY.tr = null; closeSheet(); fillLyrics(); quit(); },
    stop() { if (busy) busy.stop = true; }, async clear() { quit(); await tx('readwrite', s => s.clear()); have.clear(); if (S) { S.on = false; local.set('lyTo', S); } LY.tr = null; closeSheet(); fillLyrics(); toast('Downloaded languages removed'); } };
})();
