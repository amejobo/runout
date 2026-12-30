/* New versions of Runout: looks at its releases on GitHub once a day, unless that's turned off, and installs one when asked. */
const UPDATE = (() => {
  let VERSION = '3.0.1', busy = null, checking = false;
  const PAGE = window.RELEASE_AT || 'https://api.github.com/repos/amejobo/runout/releases/latest', FILE = window.IOS ? '' : !window.DESKTOP ? 'Runout.apk' : DESKTOP.win ? 'Runout-Setup.exe' : DESKTOP.mac ? 'runout-mac.zip' : 'runout-linux.zip';
  const S = { auto: true, t: 0, ...local.get('update', {}) }, keep = () => local.set('update', S);
  const newer = (a, b) => { const [x, y] = [a, b].map(v => v.split('.').map(Number)); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };
  const ready = () => S.v && newer(S.v, VERSION) ? S : null;
  async function check() {
    const d = await online(PAGE), v = String(d.tag_name || '').replace(/^v/, ''); if (!/^\d+(\.\d+){1,2}$/.test(v)) throw new Error('unreadable');
    const f = (d.assets || []).find(a => a.name === FILE), sha = /^sha256:([0-9a-f]{64})$/.exec(f?.digest || '')?.[1];
    Object.assign(S, { t: Date.now(), v, notes: String(d.body || '').slice(0, 6000), file: f && sha ? { name: f.name, url: f.browser_download_url, size: f.size, sha } : null }); keep();
  }
  /** On opening: quietly, and at most once a day. */
  async function wake() { if (!S.auto || window.__quiet || Date.now() - S.t < 20 * 36e5) return; try { await check(); if (ready() && route().go === 'home') render(); } catch {} }
  const words = t => { // the release notes, as plain headings and lists
    let out = '', list = false; const line = s => esc(s.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/[*_`]+/g, ''));
    for (const l of t.split(/\r?\n/)) { const m = /^\s*[-*] (.*)$/.exec(l); if (m) { out += (list ? '' : '<ul>') + `<li>${line(m[1])}</li>`; list = true; continue; } if (list) { out += '</ul>'; list = false; } if (/^\*\*Which file/i.test(l) || /^#+ *Which file/i.test(l)) break; if (l.trim()) out += /^(#+ |\*\*.+\*\*$)/.test(l) ? `<h3>${line(l.replace(/^#+ /, ''))}</h3>` : `<p>${line(l)}</p>`; }
    return out + (list ? '</ul>' : '');
  };
  const card = () => { const r = ready(); return r && r.later !== r.v ? `<div class="upc" role="status"><b>${tr(`Runout ${r.v} is ready`)}</b><span class="mute">You have ${VERSION}.</span><div class="bts2"><button class="btn main" data-act="up-open">See what’s new</button><button class="btn" data-act="up-later">Later</button></div></div>` : ''; };
  const row = () => `<div class="disc">Version</div><p class="mute" style="padding:0 var(--pad) 6px">Runout ${VERSION}</p>${ready() ? `<button class="op on" data-act="up-open">${ico('down')}Update to ${S.v}</button>` : `<button class="op" data-act="up-check">${ico('search')}Check for a new version</button>`}<label class="ck"><input type="checkbox" data-up="auto" ${S.auto ? 'checked' : ''}><span>Tell me about new versions<small class="mute">Asks GitHub once a day. It sends nothing about you or your music.</small></span></label>`;
  function sheetUp() {
    const r = ready(); if (!r) return;
    sheet(`<div class="hd"><h2>Runout ${esc(r.v)}</h2></div><div class="upn">${words(r.notes || '')}${busy ? `<p class="mute" id="upt">${busy.installing ? 'Installing. ' + (window.DESKTOP ? 'Runout closes and opens again by itself.' : 'Android asks you to confirm.') : 'Downloading'}</p><progress max="1" id="upp" ${busy.installing ? '' : `value="${busy.p}"`} aria-label="Progress"></progress>` : ''}${window.IOS ? '<p class="mute">On an iPhone or iPad, install the new version the same way as the first one.</p>' : !busy && !window.DESKTOP ? '<p class="mute">Android asks you to confirm. Your music, likes and playlists stay.</p>' : !busy ? '<p class="mute">Runout closes for a moment, then opens again. Your music, likes and playlists stay.</p>' : ''}</div><div class="two cb">${busy ? '' : window.IOS || !r.file ? '<button class="btn main" data-act="up-page">Open the download page</button>' : `<button class="btn main" data-act="up-go">Update now</button>`}</div>`, 'update');
  }
  const fail = why => { busy = null; if ($('#sheet').dataset.kind === 'update' && !$('#sheet').hidden) sheetUp(); toast(why === 'no' ? 'The update was cancelled' : 'The update didn’t work. Check your internet and try again.'); };
  function said(d) { // from whatever does the installing
    if (d.state === 'failed' || d.state === 'no') return fail(d.state); const was = busy?.installing; busy = { p: d.p || 0, installing: d.state === 'installing' };
    if ($('#sheet').dataset.kind !== 'update' || $('#sheet').hidden) return; if (was !== busy.installing || !$('#upp')) sheetUp(); else if (!busy.installing) $('#upp').value = busy.p;
  }
  async function go() {
    const f = S.file; if (!f || busy) return; busy = { p: 0 }; sheetUp();
    if (!window.DESKTOP) return Native.update(f.url, f.sha, f.size);
    try {
      if (!await (await fetch('/api/update', { method: 'POST', headers: { 'X-Crate': '1' }, body: JSON.stringify(f) })).json()) return fail();
      for (let gone = 0; busy;) { await new Promise(r => setTimeout(r, 400)); let d; try { d = await (await fetch('/api/update')).json(); gone = 0; } catch { if (++gone > 60) return fail(); continue; } if (d.state === 'idle') return location.reload(); said(d); } // idle: the new one answered
    } catch { fail(); }
  }
  document.addEventListener('change', e => { if (e.target.dataset?.up) { S.auto = e.target.checked; keep(); } });
  return { wake, card, state: S, row, said, newer, get v() { return VERSION; }, test: v => { VERSION = v; }, acts: {
    'up-open': sheetUp, 'up-go': go, 'up-later': () => { S.later = S.v; keep(); render(); }, 'up-page': () => { const u = 'https://github.com/amejobo/runout/releases/' + (window.IOS ? 'tag/iphone-beta' : 'latest'); Native.openPage ? Native.openPage(u) : window.open(u); },
    'up-check': async () => { if (checking) return; checking = true; toast('Checking'); try { await check(); ready() ? sheetUp() : toast('You have the newest version'); } catch { toast('Couldn’t reach GitHub. Check your internet.'); } checking = false; },
    topbar: async () => {
      const add = !DESKTOP.topbar; let ok = false; try { ok = await (await fetch('/api/topbar', { method: 'POST', headers: { 'X-Crate': '1' }, body: add ? 'add' : 'remove' })).json(); } catch {}
      if (!ok) return toast('Couldn’t change the top bar.'); DESKTOP.topbar = add; if (!add) { settings(); return toast('Removed from the top bar'); }
      sheet(`<div class="hd"><h2>Added to the top bar</h2></div><div class="upn"><p>Log out of your computer and back in once. After that, it shows up whenever Runout has a song.</p><ul><li>Click to play or pause.</li><li>Scroll to change the song.</li><li>Click with the middle button to like it.</li><li>Right-click for more, like showing the lyrics.</li></ul></div><div class="two cb"><button class="btn main" data-act="close-sheet">Done</button></div>`, 'update');
    },
    waybar: async () => { const d = await (await fetch('/api/waybar')).json(); sheet(`<div class="hd"><div><h2>Show in Waybar</h2><p class="mute">Click plays and pauses, scrolling changes the song, a middle click likes it, and a right click opens Runout.</p></div></div><div class="upn"><p>In Waybar’s config.jsonc, add "custom/runout" to a module list. Then paste this in at the top level:</p><textarea id="wb-config" rows="5" readonly aria-label="Module">${esc(d.config)}</textarea><button class="btn" data-act="wb-copy" data-k="config">Copy the module</button><p style="margin-top:14px">For the colors, paste this in its style.css:</p><textarea id="wb-css" rows="4" readonly aria-label="Style">${esc(d.css)}</textarea><button class="btn" data-act="wb-copy" data-k="css">Copy the style</button><p class="mute" style="margin-top:14px">To see lyrics in the bar instead of the title, add --lyrics after waybar in the exec line.</p></div>`, 'update'); },
    'wb-copy': async d => toast(await copyText($('#wb-' + d.k).value, $('#wb-' + d.k)) ? 'Copied' : 'Couldn’t copy. Select the text and copy it yourself.')
  } };
})();
