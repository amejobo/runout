'use strict';
/* The mini player: the same window, made small and kept above the others by the program around the page. */
const MINI = (() => {
  const hook = window.webkit?.messageHandlers?.mini, w = DESKTOP.win && window.chrome?.webview; let on = false, sig = '';
  const can = () => !!(hook || w), tell = v => hook ? hook.postMessage(v ? '1' : '0') : w?.postMessage('mini:' + (v ? 1 : 0));
  function set(v) { if (!can() || v === on) return; on = v; sig = ''; closeSheet(); document.documentElement.classList.toggle('minip', on); tell(on); draw(); if (!on) { render(); playerChanged(true); } }
  function draw() {
    const e = document.getElementById('mp'); if (!on) { if (e) e.remove(); return; } const s = cur(); if (!s) return set(false);
    const m = e || document.body.appendChild(Object.assign(document.createElement('section'), { id: 'mp' })), L = liked(s.key), c = coverOf(s), nm = s.al?.name || s.title, now = [s.id, P.playing, L, LOOK.now, LOOK.spin, VIZ.on, THEME.name, LANG.code].join(); m.setAttribute('aria-label', tr('Mini player')); if (now === sig) return; sig = now;
    m.dataset.paint = c; m.dataset.name = nm; m.style.setProperty('--c', shade(paint(c, nm)[0]));
    m.innerHTML = `<button class="mpa" data-act="toggle" aria-label="${P.playing ? 'Pause' : 'Play'}">${playingArt(s).replace('loading="lazy" ', '')}</button><div class="mpr"><div class="mpt"><div><b class="cut">${esc(ttl(s))}</b><span class="cut">${esc(s.artist)}</span></div><button class="ib" data-act="mini" aria-label="Back to the full window">${ico('wide')}</button></div>${VIZ.on ? '<canvas class="vz"></canvas>' : ''}<div class="mpc"><button class="ib ${L ? 'liked' : ''}" data-act="like" aria-pressed="${L}" aria-label="Like">${ico('heart')}</button><button class="ib" data-act="prev" aria-label="Previous">${ico('prev')}</button><button class="pp" data-act="toggle" aria-label="${P.playing ? 'Pause' : 'Play'}">${ico(P.playing ? 'pause' : 'play')}</button><button class="ib" data-act="next" aria-label="Next">${ico('next')}</button></div></div><span class="mpb"><i></i></span>`; tick();
  }
  function tick() { const i = on && document.querySelector('#mp .mpb i'), d = P.dur || cur()?.dur; if (i) i.style.transform = `scaleX(${d ? nowPos() / d : 0})`; }
  setInterval(tick, 500); addEventListener('load', () => can() && tell(false)); // after a reload the window is whole again
  document.addEventListener('keydown', e => { if (on && e.key === 'Escape' && $('#sheet').hidden) { e.stopImmediatePropagation(); set(false); } }, true);
  document.addEventListener('wheel', e => { if (!on || !e.target.closest?.('#mp')) return; const v = Math.max(0, Math.min(1, Native.volume() - Math.sign(e.deltaY) * .04)); Native.volume(v); }, { passive: true });
  return { can, draw, set, get on() { return on; }, acts: { mini: () => { if (!cur()) return toast('Play a song first'); set(!on); } } };
})();
window.TONE_OFF = () => { TONE.flat(); toast('Pitch can’t be changed on this computer'); };
