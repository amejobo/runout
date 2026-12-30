/* Themes. Loaded before anything is drawn, so the app never opens in the wrong colors.
   Everything follows from two colors, a background and an accent; the rest is worked out so that text stays readable. */
const THEME = (() => {
  const root = document.documentElement, NAMES = ['bg', 'deep', 'card', 'lift', 'ink', 'mute', 'sun', 'onsun', 'acc', 'accd', 'coral', 'wood', 'wood2', 'line', 'bar', 'field', 'fieldt', 'fieldm', 'pl'];
  const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, keep = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch {} };
  const num = c => c[0] === '#' ? [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)) : c.match(/\d+/g).slice(0, 3).map(Number);
  const hex = v => '#' + v.map(x => Math.round(Math.max(0, Math.min(255, x))).toString(16).padStart(2, '0')).join('');
  const light = c => num(c).reduce((n, v, i) => { v /= 255; return n + (v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4) * [.2126, .7152, .0722][i]; }, 0);
  const mix = (a, b, t) => { const x = num(a), y = num(b); return hex(x.map((v, i) => v + (y[i] - v) * t)); };
  const apart = (a, b) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };
  /** Moves a color towards black or white until it stands out from all of these. */
  const clear = (c, on, least, to) => { for (let i = 0; i < 40 && on.some(o => apart(c, o) < least); i++) c = mix(c, to, .07); return c; };

  function make(bg, ac) {
    const L = light(bg) > .25; // in between, neither black nor white text reads well: move to the nearer side
    for (let i = 0; i < 40 && (L ? light(bg) < .42 : light(bg) > .095); i++) bg = mix(bg, L ? '#ffffff' : '#000000', .06);
    const far = L ? '#000000' : '#ffffff', deep = mix(bg, '#000000', L ? .06 : .25), card = L ? mix(bg, '#ffffff', .5) : mix(bg, '#ffffff', .06), lift = mix(bg, far, L ? .1 : .13), all = [bg, card, lift];
    const ink = clear(mix(bg, far, L ? .87 : .93), all, 7, far), first = clear(ac, [bg], 1.5, far);
    let sun = first; const text = apart('#10181a', sun) > apart('#ffffff', sun) ? '#10181a' : '#ffffff'; sun = clear(sun, [text], 4, text === '#ffffff' ? '#000000' : '#ffffff');
    return { light: L, bg, deep, card, lift, ink, mute: clear(mix(ink, bg, .34), all, 4.5, far), sun, onsun: text, acc: clear(ac, all, 4.5, far), accd: clear(ac, ['#5f5f5f'], 3.2, '#ffffff'), coral: clear(L ? '#d23a2a' : '#ff8a7a', all, 3, far),
      wood: mix(bg, '#000000', L ? .34 : .4), wood2: mix(bg, '#ffffff', L ? .3 : .1), line: mix(bg, far, L ? .12 : .05), bar: mix(bg, far, L ? .3 : .2), field: L ? mix(bg, '#ffffff', .8) : ink, fieldt: L ? ink : bg, fieldm: L ? clear(mix(ink, bg, .3), [mix(bg, '#ffffff', .8)], 4.5, far) : clear(mix(bg, ink, .3), [ink], 4.5, '#000000'), pl: L ? '#0d1d21' : deep };
  }
  const LIGHT = { ...make('#eef3f1', '#f7c948'), sun: '#f7c948', wood: '#a9bbb9', ink: '#12262b', mute: '#48626a', acc: '#17656d', accd: '#f7c948', coral: '#c4392b' };

  // The look in app.css, for when high contrast has to start from it
  const OURS = { light: false, bg: '#12262b', deep: '#0d1d21', card: '#1b343a', lift: '#274349', ink: '#f0f5f1', mute: '#a3baba', sun: '#f7c948', onsun: '#1c2413', acc: '#f7c948', accd: '#f7c948', coral: '#ff8a7a', wood: '#0a171a', wood2: '#2b4a50', line: '#1d383e', bar: '#3a5960', field: '#f0f5f1', fieldt: '#12262b', fieldm: '#4c6468', pl: '#0d1d21' };
  function strong(v) {
    const L = v.light, far = L ? '#000000' : '#ffffff', near = L ? '#ffffff' : '#000000', d = n => mix(v[n], near, .55), all = [d('bg'), d('card'), d('lift')];
    return { ...v, bg: all[0], deep: d('deep'), card: all[1], lift: all[2], ink: far, mute: clear(mix(far, all[0], .18), all, 7.5, far), acc: clear(v.acc, all, 7, far), coral: clear(v.coral, all, 5, far), line: mix(all[0], far, .34), bar: mix(all[0], far, .5), field: L ? '#ffffff' : '#ffffff', fieldt: '#000000', fieldm: '#3a3a3a', pl: '#000000', accd: clear(v.accd, ['#5f5f5f'], 4.5, '#ffffff') };
  }
  const R = { size: 1, font: '', hc: false, ...read('reading', {}) };
  function reading(o) {
    Object.assign(R, o); if (o) keep('reading', R);
    root.style.setProperty('--fs', R.font === 'dys' ? +(R.size * .9).toFixed(3) : R.size); root.style.setProperty('--fh', (1 + (R.size - 1) * .8).toFixed(3));
    for (const [c, on] of [['big', R.size > 1], ['dys', R.font === 'dys'], ['clr', R.font === 'clr'], ['hc', R.hc]]) root.classList.toggle(c, on);
  }
  reading();

  let T = { kind: 'runout', ...read('theme', {}) }, V = null, plain = null;
  function put(v) {
    plain = v; keep('themeNow', v); if (R.hc) v = strong(v || OURS);
    const was = !!V?.light; V = v; root.classList.toggle('th', !!v); root.classList.toggle('light', !!v?.light);
    for (const n of NAMES) v ? root.style.setProperty('--' + n, v[n]) : root.style.removeProperty('--' + n);
    if (document.readyState !== 'loading') { frame(); if (was !== !!v?.light && booted) render(); }
  }

  // What's outside the page: the strips around it on a phone, the window's edge on a computer
  let told = '';
  function frame() {
    const top = ['rec', 'now'].map(i => document.getElementById(i)).find(e => e && !e.hidden), get = n => getComputedStyle(root).getPropertyValue('--' + n).trim();
    if (window.IOS) return; // ios.js does its own
    let bar = get('bg'), foot = get('deep'), L = !!V?.light;
    if (L && top && !window.DESKTOP) { bar = hex(num(top.style.getPropertyValue('--c') || '#0d1d21')); foot = get('pl') || '#0d1d21'; L = false; }
    if (told === (told = [bar, foot, L].join())) return;
    if (window.DESKTOP) { window.chrome?.webview?.postMessage(`tint:${foot}:${L ? 1 : 0}`); window.webkit?.messageHandlers?.tint?.postMessage(`${foot}:${bar}:${L ? 1 : 0}`); }
    else window.Native?.tint?.(bar, foot, L);
  }
  addEventListener('load', () => { frame(); if (!window.DESKTOP && !window.IOS) { const w = new MutationObserver(frame); for (const i of ['now', 'rec']) w.observe(document.getElementById(i), { attributes: true, attributeFilter: ['hidden', 'style'] }); } });

  // Colors from a cover: the one there's most of for the background, the liveliest other one for the accent
  const seen = new Map(); let following = '';
  const hue = (a, b) => { const d = Math.abs(a - b) % 360; return Math.min(d, 360 - d); };
  function fromPalette(pal, L) {
    const P = pal.map((c, i) => { const [h, s, l] = toHsl(c); return { c, h, s, l, i, live: s / 100 * (1 - Math.abs(2 * l / 100 - 1)) }; });
    const base = P[0], gray = base.live < .06;
    const ac = [...P].sort((a, b) => b.live * (1 + hue(b.h, base.h) / 120) - a.live * (1 + hue(a.h, base.h) / 120))[0];
    const bg = fromHsl([gray && ac.live > .1 ? ac.h : base.h, gray ? 7 : Math.max(L ? 30 : 24, Math.min(base.s, L ? 55 : 48)), L ? 91 : 13]);
    return make(bg, ac.live < .1 ? (L ? '#2b3032' : '#e6e6e2') : fromHsl([ac.h, Math.max(45, Math.min(ac.s, 85)), Math.max(L ? 40 : 55, Math.min(ac.l, L ? 55 : 68))]));
  }
  async function ofCover(c, name, L) {
    const k = c + (L ? '+' : ''); if (seen.has(k)) return seen.get(k);
    const pal = bad.has(c) ? [] : await coverPalette(c), v = fromPalette(pal.length ? pal : [toHex(rgb(paint(c, name)[0]))], L); seen.set(k, v); return v;
  }
  const subjectOf = () => { const a = T.al && ALBUMS.get(T.al); if (a) return [a.cover, a.name]; const s = cur(); return s ? [coverOf(s), s.al?.name || s.title] : null; };
  /** Called whenever the song changes. */
  async function follow() {
    if (T.kind !== 'cover') return; const s = subjectOf(); if (!s) { if (!plain) put(LIGHTorDark()); return; }
    const k = s[0] + s[1] + !!T.light; if (k === following && plain) return; following = k;
    const v = await ofCover(...s, !!T.light); if (following === k && T.kind === 'cover') { put(v); if ($('#sheet').dataset.kind === 'theme' && !$('#sheet').hidden) sheetNow(); }
  }
  const LIGHTorDark = () => T.light ? LIGHT : null;
  function set(o) {
    T = { ...T, ...o }; keep('theme', T); following = '';
    if (T.kind === 'cover') follow(); else put(T.kind === 'light' ? LIGHT : T.kind === 'own' ? make(T.bg || '#7b4b94', T.ac || '#f7c948') : null);
  }
  put(T.kind === 'runout' ? null : T.kind === 'light' ? LIGHT : T.kind === 'own' ? make(T.bg, T.ac) : read('themeNow', null));

  // Settings
  const SW = ['#101013', '#f0f5f1', '#d9503f', '#ef8f5b', '#f7c948', '#7fae62', '#2f7f86', '#3e5fa8', '#7b4b94', '#c94f7c', '#8fb8c9', '#e9dcc0'];
  const KINDS = { runout: 'Runout', light: 'Light', cover: 'Album cover', own: 'Your colors' };
  const look = k => k === 'runout' ? OURS : k === 'light' ? LIGHT : k === 'own' ? make(T.bg || '#7b4b94', T.ac || '#f7c948') : T.kind === 'cover' && plain || (subjectOf() && seen.get(subjectOf()[0] + (T.light ? '+' : ''))) || null;
  function sheetNow() {
    const y = $('#sheet').dataset.kind === 'theme' ? $('#sheet').scrollTop : 0, a = T.al && ALBUMS.get(T.al);
    const card = k => { const v = look(k), s = v ? ['bg', 'deep', 'lift', 'ink', 'mute', 'sun'].map(n => `--${n}:${v[n]}`).join(';') : ''; return `<button class="thc ${k === T.kind ? 'on' : ''}" data-act="theme-set" data-k="${k}" aria-pressed="${k === T.kind}"><span class="thp ${v ? '' : 'any'}" style="${s}"><i></i><i></i><i></i><b></b></span><span>${KINDS[k]}</span></button>`; };
    const sws = (f, v) => `<div class="sws">${[...new Set([...SW, v])].map(c => `<button class="sw ${c === v ? 'on' : ''}" style="background:${c}" data-act="theme-color" data-f="${f}" data-c="${c}" aria-label="Color ${c}" aria-pressed="${c === v}"></button>`).join('')}<label class="sw any" aria-label="Another color"><input type="color" data-thc="${f}" value="${v}"></label></div>`;
    sheet(`<div class="hd"><h2>Theme</h2></div><div class="ths">${Object.keys(KINDS).map(card).join('')}</div>${T.kind === 'cover' ? `<div class="pills">${[[0, 'Dark'], [1, 'Light']].map(([v, n]) => `<button class="pill ${v == !!T.light ? 'on' : ''}" aria-pressed="${v == !!T.light}" data-act="theme-light" data-v="${v}">${n}</button>`).join('')}</div><button class="op ${a ? '' : 'on'}" data-act="theme-follow" aria-pressed="${!a}">${ico('play')}Follow the song that’s playing</button><button class="op ${a ? 'on' : ''}" data-act="theme-pick" aria-pressed="${!!a}">${ico('lib')}${a ? `<span class="cut">${esc(a.name)}</span>` : 'Choose an album'}</button>`
      : T.kind === 'own' ? `<div class="thx"><h3>Background</h3>${sws('bg', T.bg)}<h3>Accent</h3>${sws('ac', T.ac)}<p class="mute">Runout darkens or lightens these a little where text would be hard to read.</p></div>` : ''}`, 'theme');
    $('#sheet').scrollTop = y;
  }
  const SIZES = [[1, 'Normal'], [1.15, 'Large'], [1.3, 'Larger'], [1.5, 'Largest']], FONTS = [['', 'Standard', 'Runout’s own letters.'], ['clr', 'Easy to tell apart', 'Made with low vision in mind: l, I and 1 look different.'], ['dys', 'For dyslexia', 'OpenDyslexic, with heavier bottoms and more room.']];
  function readSheet() {
    const y = $('#sheet').dataset.kind === 'reading' ? $('#sheet').scrollTop : 0;
    sheet(`<div class="hd"><h2>Reading</h2></div><div class="disc">Text size</div><div class="szs">${SIZES.map(([v, n]) => `<button class="${v === R.size ? 'on' : ''}" data-act="read-size" data-v="${v}" aria-pressed="${v === R.size}" aria-label="${n}" style="font-size:${17 * v}px">Aa</button>`).join('')}</div><div class="disc">Letters</div><div class="fts">${FONTS.map(([v, n, d]) => `<button class="${v === R.font ? 'on' : ''}" data-act="read-font" data-v="${v}" aria-pressed="${v === R.font}" style="font-family:${v === 'dys' ? 'Dyslexic' : v === 'clr' ? 'Clear' : 'Text'}"><b>${n}</b><span class="mute">${d}</span></button>`).join('')}</div><label class="ck"><input type="checkbox" data-read="hc" ${R.hc ? 'checked' : ''}><span>High contrast<small class="mute">Darker or lighter backgrounds, stronger text and visible edges. Works with any theme.</small></span></label>`, 'reading');
    $('#sheet').scrollTop = y;
  }
  const reread = o => { reading(o); render(); playerChanged(true); if (!$('#now').hidden) drawNow(); readSheet(); };
  document.addEventListener('change', e => { if (e.target.dataset?.read) { reading({ hc: e.target.checked }); put(plain); reread({}); } });
  document.addEventListener('input', e => { const f = e.target.dataset?.thc; if (f) set({ [f]: e.target.value }); });
  document.addEventListener('change', e => { if (e.target.dataset?.thc) sheetNow(); });
  const acts = {
    reading: readSheet, 'read-size': d => reread({ size: +d.v }), 'read-font': d => reread({ font: d.v }),
    themes: () => { sheetNow(); const s = subjectOf(); if (s && T.kind !== 'cover') ofCover(...s, !!T.light).then(() => $('#sheet').dataset.kind === 'theme' && !$('#sheet').hidden && sheetNow()); },
    'theme-set': d => { set({ kind: d.k, ...(d.k === 'own' && !T.bg ? { bg: '#7b4b94', ac: '#f7c948' } : {}) }); sheetNow(); },
    'theme-color': d => { set({ [d.f]: d.c }); sheetNow(); }, 'theme-light': d => { set({ light: d.v === '1' }); sheetNow(); }, 'theme-follow': () => { set({ al: '' }); sheetNow(); },
    'theme-pick': () => menu('<h2>Choose an album</h2>', shownAlbums().filter(a => !bad.has(a.cover)).sort(byName(a => a.name)).map(a => ['', a.name, () => { set({ al: a.k }); setTimeout(sheetNow); }]))
  };
  return { acts, follow, make, apart, get kind() { return T.kind; }, get name() { return KINDS[T.kind]; }, get light() { return !!V?.light; }, get now() { return V; }, get read() { return R.size === 1 && !R.font && !R.hc ? 'Standard' : 'Changed'; },
    /** The wash behind an album's page: dark under white text, pale under dark text. */
    wash: c => { if (!V?.light) return shade(c); c = hex(num(c)); for (let i = 0; i < 40 && light(c) < .52; i++) c = mix(c, '#ffffff', .07); return c; } };
})();
