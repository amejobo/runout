'use strict';
/* Instrumentals, on computers: which songs, which of the two ways, and how it's going. desktop/instrumental.py does the work. */
const INST = (() => {
  const MADE = 'Instrumentals/', MB = b => Math.round(b / 1e6) + ' MB', ENGINE = 35e6; // about what NumPy and ONNX Runtime come to
  const WAYS = [['small', 'Standard', 'Best for most songs.'], ['big', 'Heavy mix', 'For heavier songs, where the vocals and instruments are layered together. Also worth a try when Standard takes some of the music out with the voice.']];
  const WHY = { offline: 'The download didn’t finish. Check your internet and try again. It carries on from where it stopped.', unsupported: 'This computer’s version of Python can’t run this yet.', full: 'There isn’t enough free space on this computer.', folder: 'Runout couldn’t reach your music folder.', engine: 'The part that separates the voice couldn’t start. Remove the downloads in Settings and try again.', trouble: 'Something went wrong. Try again.' };
  const WHYSONG = { read: 'couldn’t be read', gone: 'isn’t in the folder anymore', long: 'is longer than 20 minutes', memory: 'needs more memory than this computer has free', write: 'couldn’t be saved', trouble: 'didn’t work' };
  let S = { running: false, have: [], sizes: {} }, songs = [], way = local.get('instWay', 'small'), timer = 0, shown = '', mark = null, end = null, told = '';
  const base = t => t.replace(/\s*[([]\s*instrumental\s*[)\]]\s*$/i, '');
  const madeOf = s => SONGS.find(x => x.key.startsWith(MADE) && plainTitle(base(x.title)) === plainTitle(s.title) && lead(x) === lead(s));
  const can = s => !s.key.startsWith(MADE);
  const pct = () => S.stage === 'song' ? (S.n + S.part) / S.total : S.part;
  const what = () => S.stage === 'engine' ? 'Downloading what it needs, part 1 of 2' : S.stage === 'model' ? 'Downloading what it needs' + (S.first ? ', part 2 of 2' : '') : S.total > 1 ? tt`Song ${S.n + 1} of ${S.total}: ${S.title}` : mine(S.title);
  function left() {
    const k = S.stage + S.model, p = pct(); if (!mark || mark.k !== k || p < mark.p) mark = { k, p, t: Date.now() };
    const el = Date.now() - mark.t, d = p - mark.p; if (S.stage !== 'song' || el < 8000 || d < .01) return '';
    const m = el / d * (1 - p) / 6e4; return m < 1 ? 'Less than a minute left' : `About ${plural(Math.ceil(m), 'minute')} left`;
  }
  function side() {
    let e = $('#inst'); if (!S.running) { e?.remove(); return; }
    if (!e) { $('#sidelists').insertAdjacentHTML('afterend', '<button id="inst" data-act="inst-open"><b></b><span class="cut"></span><progress max="1" aria-label="Making an instrumental"></progress></button>'); e = $('#inst'); }
    e.querySelector('b').textContent = tr(S.stage === 'song' ? 'Making instrumental' : 'Getting ready'); e.querySelector('span').textContent = tr(S.stage === 'song' ? what() : `${Math.round(pct() * 100)}% downloaded`); e.querySelector('progress').value = pct();
  }
  const isOpen = () => !$('#sheet').hidden && $('#sheet').dataset.kind === 'inst';
  const head = (h, p) => `<div class="hd"><div><h2>${h}</h2>${p ? `<p class="mute">${p}</p>` : ''}</div></div>`;
  function draw(force) {
    const mode = S.running ? 'run' + S.stage + S.n : end ? 'end' : 'ask'; if (!force && !isOpen()) return;
    if (!force && shown === mode) { if (S.running) { $('#instp').value = pct(); $('#instl').textContent = tr(`${Math.round(pct() * 100)}%${left() ? '. ' + left() : ''}`); } return; }
    shown = mode; const pad = 'style="padding:0 var(--pad) 10px"';
    if (S.running) return sheet(head(S.stage === 'song' ? 'Making instrumental' : 'Getting ready', S.stage === 'song' ? esc(what()) : what()) + `<div class="ins"><progress id="instp" max="1" value="${pct()}" aria-label="Progress"></progress><p class="mute" id="instl">${Math.round(pct() * 100)}%${left() ? '. ' + left() : ''}</p></div><p class="mute" ${pad}>You can close this and keep listening. It stops if you quit Runout.</p><div class="two cb"><button class="btn" data-act="inst-stop">Stop</button><button class="btn main" data-act="close-sheet">Keep listening</button></div>`, 'inst');
    if (end) {
      const m = end.made.map(k => BYKEY.get(k)).filter(Boolean), f = end.failed;
      return sheet(head(m.length ? (m.length > 1 ? `${plural(m.length, 'instrumental')} ready` : 'Instrumental ready') : end.stop ? 'Stopped' : 'That didn’t work', m.length === 1 ? esc(m[0].title) : '')
        + (end.error ? `<p ${pad}>${WHY[end.error] || WHY.trouble}</p>` : '') + (f.length ? `<ul class="cln">${f.map(([t, w]) => `<li>“${esc(t)}” ${WHYSONG[w] || WHYSONG.trouble}.</li>`).join('')}</ul>` : '')
        + (m.length ? `<p class="mute" ${pad}>Saved in the ${MADE.slice(0, -1)} folder inside your music. It syncs to your other devices like any song.${end.model === 'small' ? ' If some of the music is missing, make it again with Heavy mix.' : ''}</p>` : '')
        + `<div class="two cb"><button class="btn" data-act="inst-again">${end.error ? 'Try again' : 'Make it again'}</button>${m.length ? '<button class="btn main" data-act="inst-play">Play</button>' : ''}</div>`, 'inst');
    }
    const one = songs.length === 1, old = one ? madeOf(songs[0]) : null, some = one ? 0 : songs.filter(madeOf).length, need = (S.engine ? 0 : ENGINE) + (S.have.includes(way) ? 0 : S.sizes[way] || 0);
    sheet(head(one ? 'Make instrumental' : 'Make instrumentals', `Makes ${one ? 'a copy' : `copies of ${plural(songs.length, 'song')}`} without the singing. ${one ? 'The song itself stays as it is.' : 'The songs themselves stay as they are.'}`)
      + `<fieldset class="ins" aria-label="How">${WAYS.map(([k, n, d]) => `<label><input type="radio" name="instway" value="${k}" ${way === k ? 'checked' : ''}><span><b>${n}</b><small>${d}</small></span></label>`).join('')}</fieldset>`
      + `<p class="mute" ${pad}>You may still hear a little of the voice. Each song takes a few minutes, longer on some computers. You can keep listening.</p>`
      + (need ? `<p ${pad}>Downloads about ${MB(need)} first, just this once, from PyPI and Hugging Face. After that it works offline. Your music never leaves this computer.</p>` : '')
      + (old ? `<p ${pad}>You already have an instrumental of this. The new one replaces it.</p>` : some ? `<p ${pad}>${plural(some, 'song')} already ${some === 1 ? 'has' : 'have'} an instrumental. The new ones replace them.</p>` : '')
      + `<div class="two cb"><button class="btn main" data-act="inst-go">${need ? 'Download and make' : one ? 'Make instrumental' : 'Make instrumentals'}</button></div>`, 'inst');
  }
  async function poll() {
    clearTimeout(timer); let s; try { s = await ask('/api/instrumental'); } catch { timer = setTimeout(poll, 2000); return; }
    const was = S; S = { ...s, first: s.stage === 'engine' || (was.running && was.first) };
    side();
    if (s.running) { end = null; draw(); timer = setTimeout(poll, 700); return; }
    if (s.model) { // it has just finished
      ask('/api/instrumental/clear', {}); end = s; mark = null; if (s.made.length) await refresh(true);
      const m = s.made.map(k => BYKEY.get(k)).filter(Boolean);
      if (isOpen()) { shown = ''; draw(); } else toast(m.length === 1 ? tt`“${m[0].title}” is ready` : m.length ? `${plural(m.length, 'instrumental')} ready` : s.stop ? 'Stopped' : 'The instrumental didn’t work. Open it from the song’s menu to see why.');
      if (!s.made.length && !s.stop && !isOpen()) told = songs[0]?.key; // so the menu shows what happened first
      else if (!isOpen()) end = null;
    }
  }
  async function open(list) {
    const L = list.filter(s => can(s) && !s.hid); await poll();
    if (S.running) { shown = ''; return draw(true); }
    if (!(end && told && L[0]?.key === told)) end = null; told = ''; songs = L; if (!L.length && !end) return; shown = ''; draw(true);
  }
  const send = async () => {
    end = null; mark = null; const list = songs.map(s => ({ key: s.key, title: s.title, artist: s.artist, album: s.album, aa: s.aa || (s.al?.artist === 'Various artists' ? '' : s.al?.artist) || '', track: s.track, disc: s.disc, year: s.year, genre: s.genres.join('; '), cover: coverOf(s) }));
    if (!await ask('/api/instrumental', { model: way, songs: list }).catch(() => false)) toast('Couldn’t start. Try again in a moment.'); shown = ''; await poll();
  };
  Object.assign(ACT, {
    'inst-open': () => open([]), 'inst-go': send, 'close-sheet': () => closeSheet(),
    'inst-stop': async () => { await ask('/api/instrumental/stop', {}); setTimeout(poll, 150); },
    'inst-again': () => { end = null; shown = ''; if (songs.length) draw(true); else closeSheet(); },
    'inst-play': () => { const m = end.made.map(k => BYKEY.get(k)).filter(Boolean); closeSheet(); end = null; playSongs(m, 0, { name: 'Instrumentals' }, false); },
    'inst-remove': async () => { if (await ask('/api/instrumental/remove', {}).catch(() => false)) { await poll(); closeSheet(); toast('Downloads removed. Your instrumentals are still here.'); } else toast('Wait until it’s done, then try again'); }
  });
  document.addEventListener('change', e => { if (e.target.name === 'instway') { way = e.target.value; local.set('instWay', way); shown = ''; draw(); $(`[name=instway][value=${way}]`)?.focus(); } });
  const w = setInterval(() => { if (booted) { clearInterval(w); poll(); } }, 200); // one that outlived a reload of this window
  return { can, open, settings: () => S.disk > 1e6 ? `<div class="disc">Instrumentals</div><button class="op" data-act="inst-remove">${ico('x')}Remove the downloads<span class="mute" style="margin-left:auto">${MB(S.disk)}</span></button>` : '' };
})();
