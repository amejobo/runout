'use strict';
/* The alarm clock. Alarms belong to the device they're set on. Android rings by itself (Alarm.java) and only needs to be told what to play; a computer rings from here, so Runout has to be open. */
const ALARM = (() => {
  const phone = !DESK && !!Native.alarms, can = () => DESK || phone, SNOOZE = 10;
  let L = [], E = null, up = null, snoozed = 0, checked = Date.now();
  const load = () => { try { L = phone ? JSON.parse(Native.alarms() || '[]').map(({ q, ...a }) => a) : local.get('alarms', []); } catch { L = []; } };
  const two = n => String(n).padStart(2, '0'), time = a => new Date(2020, 0, 1, a.h, a.m).toLocaleTimeString(LANG.code === 'en' ? [] : LANG.code, { hour: 'numeric', minute: '2-digit' });
  const day = (i, weekday = 'short') => new Date(2023, 0, 1 + i).toLocaleDateString(LANG.code === 'en' ? 'en' : LANG.code, { weekday });
  const when = a => !a.days.length ? tr('Once') : a.days.length === 7 ? tr('Every day') : a.days.slice().sort().join() === '1,2,3,4,5' ? tr('Weekdays') : a.days.slice().sort().join() === '0,6' ? tr('Weekends') : a.days.slice().sort((x, y) => (x + 6) % 7 - (y + 6) % 7).map(d => day(d)).join(', ');
  const songsFor = w => { const k = w.split(':')[0], of = k === 'all' ? SONGS : target(w)?.songs || []; return of.filter(s => !s.hid); };
  const nameFor = w => w === 'all' ? tr('All songs') : w === 'liked:' ? tr('Liked songs') : target(w)?.name || tr('Songs that are gone');
  function pack(a) { let q = songsFor(a.what); if (!q.length) q = SONGS.filter(s => !s.hid); if (a.mix) q = mix(q); return q.slice(0, 100).map(s => wire(s)); }
  function keep() { if (phone) Native.setAlarms(JSON.stringify(L.map(a => ({ ...a, q: a.on ? pack(a) : [] })))); else local.set('alarms', L); }
  /** When this one next rings, or 0. */
  function next(a, from = Date.now()) { if (!a.on) return 0; for (let i = 0; i < 8; i++) { const d = new Date(from); d.setDate(d.getDate() + i); d.setHours(a.h, a.m, 0, 0); if (d > from && (!a.days.length || a.days.includes(d.getDay()))) return +d; } return 0; }
  const away = t => { const m = Math.max(1, Math.round((t - Date.now()) / 6e4)), h = Math.floor(m / 60); return h >= 24 ? tt`Rings in ${plural(Math.round(h / 24), 'day')}` : h ? tt`Rings in ${h} h ${m % 60} min` : tt`Rings in ${m} min`; };
  const NOTE = () => DESK ? 'Leave Runout open and the computer awake. A sleeping computer can’t ring.' : 'Rings even when Runout is closed, at your phone’s alarm volume.';
  function open() {
    load(); E = null;
    sheet(`<div class="hd"><div><h2>Alarm clock</h2><p class="mute">${NOTE()}</p></div></div>${L.map((a, i) => `<div class="alr"><button class="tx" data-act="alarm-edit" data-i="${i}"><b>${esc(time(a))}</b><small class="mute">${esc(when(a))}, ${esc(nameFor(a.what))}</small>${a.on ? `<small class="mute">${esc(away(next(a)))}</small>` : ''}</button><label class="sw3"><input type="checkbox" data-alarm="${i}" ${a.on ? 'checked' : ''} aria-label="On"></label></div>`).join('')}<div class="two cb"><button class="btn main" data-act="alarm-edit">${ico('plus')}Add an alarm</button></div>`, 'alarm');
  }
  function edit(i) {
    const c = cur(), a = i == null ? { id: Date.now(), on: true, h: 7, m: 0, days: [], what: likedSongs().length ? 'liked:' : 'all', mix: true, rise: true } : { ...L[i], days: L[i].days.slice() }; E = { i, a };
    const al = c?.al, opts = [['liked:', tr('Liked songs')], ['all', tr('All songs')], ...lists().map(l => ['list:' + l.id, l.name]), ...(al ? [['album:' + al.k, al.name]] : [])]; if (!opts.some(o => o[0] === a.what)) opts.push([a.what, nameFor(a.what)]);
    sheet(`<div class="hd"><h2>${i == null ? 'New alarm' : 'Edit alarm'}</h2></div><form class="alf"><label class="bigt">Time<input type="time" name="t" required value="${two(a.h)}:${two(a.m)}"></label><div class="dyl">Repeat</div><div class="dys2" role="group" aria-label="Repeat">${[1, 2, 3, 4, 5, 6, 0].map(d => `<button type="button" class="${a.days.includes(d) ? 'on' : ''}" aria-pressed="${a.days.includes(d)}" aria-label="${esc(day(d, 'long'))}" data-act="alarm-day" data-d="${d}">${esc(day(d))}</button>`).join('')}</div><label>Play<select name="what">${opts.map(([k, n]) => `<option value="${esc(k)}" ${k === a.what ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label><label class="ck"><input type="checkbox" name="mix" ${a.mix ? 'checked' : ''}><span>Shuffle</span></label><label class="ck"><input type="checkbox" name="rise" ${a.rise ? 'checked' : ''}><span>Start quietly<small class="mute">Takes 30 seconds to reach full volume.</small></span></label><div class="two cb">${i == null ? '' : `<button type="button" class="btn" data-act="alarm-drop" data-i="${i}">Delete</button>`}<button class="btn main">Save</button></div></form>`, 'alarm1');
    onForm = f => { const [h, m] = f.t.value.split(':').map(Number); if (!(h >= 0)) return; Object.assign(a, { h, m, what: f.what.value, mix: f.mix.checked, rise: f.rise.checked, on: true }); E.i == null ? L.push(a) : L[E.i] = a; keep(); open(); toast(away(next(a))); };
  }
  document.addEventListener('change', e => { const i = e.target.dataset?.alarm; if (i == null) return; L[i].on = e.target.checked; keep(); open(); if (L[i].on) toast(away(next(L[i]))); });

  // ---- ringing
  /** Shows the clock with its buttons. On a phone the song is already playing by now. */
  function ring(a) { up = a; closeSheet(); draw(); }
  function draw() { const e = $('#alm'); if (!up) { e.hidden = true; return; } const s = cur(); e.hidden = false; e.innerHTML = `<div><h1>${esc(new Date().toLocaleTimeString(LANG.code === 'en' ? [] : LANG.code, { hour: 'numeric', minute: '2-digit' }))}</h1>${s ? `<p class="cut">${esc(s.title)}</p><p class="cut mute">${esc(s.artist)}</p>` : ''}</div><div class="alb"><button class="btn main" data-act="alarm-stop">Stop</button><button class="btn" data-act="alarm-snooze">Snooze for 10 minutes</button><button class="btn" data-act="alarm-keep">Keep listening</button></div>`; }
  function done(how) {
    const a = up; up = null; draw(); if (phone) { Native.alarmDone(how); Native.dark(); return; } send('rise', '');
    if (how !== 'keep' && P.playing) ACT.toggle(); if (how === 'snooze') { snoozed = Date.now() + SNOOZE * 6e4; snoozing = a; toast('Ringing again in 10 minutes'); }
  }
  let snoozing = null;
  if (DESK) { load(); setInterval(() => {
    if (!booted) return; if (up) { draw(); if (Date.now() - up.at > 30 * 6e4) done('stop'); }
    const now = Date.now(), from = Math.max(checked, now - 10 * 6e4); checked = now; let a = L.find(x => { const t = next(x, from); return t && t <= now; }); if (a) { if (!a.days.length) { a.on = false; keep(); } } else if (snoozed && now >= snoozed) { a = snoozing; }
    if (!a) return; snoozed = 0; let q = songsFor(a.what); if (!q.length) q = SONGS; if (!q.length) return; if (Native.volume() < .2) Native.volume(.5); if (a.rise) send('rise', 30000); playSongs(q, null, { name: tr('Alarm clock') }, !!a.mix); ring({ ...a, at: now }); Native.front?.();
  }, 2000); }
  /** At the start, and when the phone's alarm rings: is one going, and are the songs it would play still right? */
  function wake() { if (!phone) return; load(); if (L.some(a => a.on)) keep(); const r = Native.ringing(); if (r) ring(JSON.parse(r)); else { if (up) { up = null; draw(); } Native.dark(); } }
  const row = () => can() ? `<button class="op" data-act="alarm">${ico('bell')}Alarm clock</button>` : '';
  return { open, wake, ring, row, next, get up() { return up; }, refresh: () => { if (up) draw(); }, acts: {
    alarm: open, 'alarm-edit': d => edit(d.i == null ? null : +d.i), 'alarm-day': d => { const D = E.a.days, n = +d.d, i = D.indexOf(n); i < 0 ? D.push(n) : D.splice(i, 1); const b = document.querySelector(`[data-act=alarm-day][data-d="${n}"]`); b.classList.toggle('on', i < 0); b.setAttribute('aria-pressed', i < 0); },
    'alarm-drop': d => { L.splice(+d.i, 1); keep(); open(); }, 'alarm-stop': () => done('stop'), 'alarm-snooze': () => done('snooze'), 'alarm-keep': () => done('keep')
  } };
})();
