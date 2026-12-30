'use strict';
/* Showing what's playing on Discord. desktop/presence.py does the talking; this says what to show, and when it changes. */
const DISCORD = (() => {
  let S = { on: false, cover: false, id: '', ...local.get('discord', {}) }, last = '', at = 0, st = {};
  const song = () => { const s = cur(); if (!s || !P.playing) return null; const start = Date.now() - nowPos() / P.rate, dur = (P.dur || s.dur) / P.rate; return { key: s.key, title: s.title, artist: s.artist === 'Unknown artist' ? '' : s.artist, album: s.album || '', start: Math.round(start), end: Math.round(start + dur) }; };
  const tell = (d = song()) => ask('/api/discord', { ...S, song: d }).catch(() => { last = ''; });
  function look() {
    if (!S.on || !booted) return; const d = song(), k = d ? d.key + (d.end - d.start) : '-';
    if (k !== last || (d && Math.abs(d.start - at) > 2500)) { last = k; at = d?.start || 0; tell(d); }
  }
  setInterval(look, 1000);
  async function draw() { const e = $('#dsc'); if (!e) return; st = await ask('/api/discord').catch(() => ({})); if ($('#dsc')) $('#dsc').innerHTML = body(); if (S.on && $('#dsc')) setTimeout(() => { if ($('#dsc') && !$('#dsc').contains(document.activeElement)) draw(); }, 3000); }
  const body = () => `<label class="ck"><input type="checkbox" data-dsc="on" ${S.on ? 'checked' : ''}><span>Show your music on Discord<small class="mute">People on Discord can see the song you’re playing.</small></span></label>${S.on ? `<label class="ck"><input type="checkbox" data-dsc="cover" ${S.cover ? 'checked' : ''}><span>Show the cover too<small class="mute">Asks Deezer for a picture of the album, since Discord can’t see yours.</small></span></label>${st.own === false ? `<form class="cvq" id="dscid"><input name="app" inputmode="numeric" value="${esc(S.id)}" placeholder="Application ID" aria-label="Application ID" autocomplete="off"><button class="btn">Save</button></form>` : ''}<p class="mute nt">${st.own === false && !S.id ? 'Needs an application ID from discord.com/developers.' : st.state === 'on' ? 'Connected.' : st.state === 'refused' ? 'Discord doesn’t know that application ID.' : 'Waiting for Discord to open on this computer.'}</p>` : ''}`;
  const set = o => { Object.assign(S, o); local.set('discord', S); last = ''; tell(); draw(); };
  document.addEventListener('change', e => { const k = e.target.dataset?.dsc; if (k) set({ [k]: e.target.checked }); });
  document.addEventListener('submit', e => { if (e.target.id === 'dscid') { e.preventDefault(); e.stopImmediatePropagation(); document.activeElement?.blur(); set({ id: e.target.elements.app.value.replace(/\D/g, '') }); } }, true);
  return { settings: () => { setTimeout(draw); return `<div class="disc">Discord</div><div id="dsc">${body()}</div>`; }, look };
})();
