/* What the page expects a phone to offer, for iPhone. Loaded before the page; window.IOS holds what it needs to know at once. */
(() => {
  const say = (...a) => webkit.messageHandlers.runout.postMessage(a), I = window.IOS;
  let plays = I.plays || [], seen = 0;
  I.add = list => { for (const p of list) if (p[0] > seen && !plays.some(q => q[0] === p[0])) plays.push(p); };
  I.added = (n, all) => toast(n === all ? `Added ${n} ${n === 1 ? 'song' : 'songs'}` : `Added ${n} of ${all} songs`);
  I.music = () => say('add'); I.pick = () => say('folder', 'pick'); I.home = () => say('folder', 'own');
  window.Native = {
    device: () => I.device, musicFolder: () => I.folder,
    takePlays() { const p = plays; plays = []; if (p.length) { seen = p[p.length - 1][0]; say('tookPlays', String(seen)); } return JSON.stringify(p.map(x => [x[1], x[2]])); },
    player: (c, v) => { say('player', c, v); }, save: j => { say('save', j); }, rescan: () => { say('rescan'); },
    own: (n, t, m) => { say('own', n, t, m); }, shareText: t => { say('shareText', t); },
    addCover: b => say('addCover', b), keepCovers: n => say('keepCovers', n), saveLyrics: (k, j) => say('saveLyrics', k, j), savePicture: (b, n) => { say('savePicture', b, n); },
    openPage: u => say('open', u),
    askPermission() {}, openSettings() {}, only() {}
  };
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async t => { await say('copy', t); } } });
  addEventListener('error', e => say('log', `${e.message} (${e.filename}:${e.lineno})`));
  addEventListener('unhandledrejection', e => say('log', 'promise: ' + (e.reason?.stack || e.reason)));
  const mark = () => document.documentElement?.classList.add('ios'); mark(); addEventListener('DOMContentLoaded', mark);

  // The strip behind the clock is outside the page: say what color it should be.
  addEventListener('load', () => {
    const $id = i => document.getElementById(i), probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true }); let last = '';
    const look = () => {
      const top = ['rec', 'now'].map($id).find(e => e && !e.hidden), css = getComputedStyle(top || document.body);
      probe.fillStyle = '#12262b'; probe.fillStyle = (top && css.getPropertyValue('--c').trim()) || getComputedStyle(document.documentElement).getPropertyValue('--bg').trim(); probe.fillRect(0, 0, 1, 1);
      if (!$id('scrim').hidden) { probe.fillStyle = getComputedStyle($id('scrim')).backgroundColor; probe.fillRect(0, 0, 1, 1); }
      const c = [...probe.getImageData(0, 0, 1, 1).data].slice(0, 3); if (String(c) !== last) { last = String(c); say('tint', c); }
    };
    const w = new MutationObserver(look); for (const i of ['now', 'rec', 'scrim']) if ($id(i)) w.observe($id(i), { attributes: true, attributeFilter: ['hidden', 'style', 'class'] }); w.observe(document.documentElement, { attributes: true, attributeFilter: ['style', 'class'] }); look();
  });

  // iPhones don't tell a page about a long press, so make the same event Android does.
  let timer = 0, x = 0, y = 0, held = false;
  const stop = () => { clearTimeout(timer); timer = 0; };
  addEventListener('touchstart', e => {
    stop(); held = false; if (e.touches.length > 1) return;
    const t = e.touches[0], on = e.target; if (on.closest?.('input,textarea,canvas')) return; x = t.clientX; y = t.clientY;
    timer = setTimeout(() => { held = true; on.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: x, clientY: y })); }, 480);
  }, { capture: true, passive: true });
  addEventListener('touchmove', e => { const t = e.touches[0]; if (Math.hypot(t.clientX - x, t.clientY - y) > 9) stop(); }, { capture: true, passive: true });
  addEventListener('touchend', e => { stop(); if (held) { held = false; e.preventDefault(); } }, { capture: true, passive: false }); // the finger lifting isn't a tap
  addEventListener('touchcancel', stop, true);
})();
