/* Runs inside the app in the simulator (build.sh sim). Writes what it finds to Documents/test.log. */
(() => {
  const say = s => webkit.messageHandlers.runout.postMessage(['test', s]), wait = ms => new Promise(r => setTimeout(r, ms));
  let bad = 0; const ok = (n, c, x) => { bad += !c; say(`${c ? 'ok  ' : 'FAIL'} ${n}${c ? '' : '  ' + JSON.stringify(x)}`); };
  const until = async (f, ms = 12000) => { const t = Date.now(); while (Date.now() - t < ms) { try { if (await f()) return true; } catch {} await wait(100); } return false; };
  const shot = async n => { await wait(600); say('SHOT ' + n); await wait(2500); };
  addEventListener('error', e => ok('no errors', false, `${e.message} ${e.filename}:${e.lineno}`)); addEventListener('unhandledrejection', e => ok('no errors', false, String(e.reason?.stack || e.reason)));
  addEventListener('load', async () => {
    try {
      say('page loaded on ' + navigator.userAgent);
      ok('songs found', await until(() => SONGS.length === 4), typeof SONGS === 'undefined' ? 'no page' : SONGS.map(s => s.key)); await shot('home');
      const by = t => SONGS.find(s => s.title === t), a = by('First light'), b = by('Second wind'), c = by('Third rail');
      for (const [n, s, i] of [['MP3', a, 1], ['M4A', b, 2], ['FLAC', c, 3]]) ok(n + ' tags', s && s.artist === 'The Lamplighters' && s.album === 'Test Pressing' && s.track === i && s.year === 2021 && Math.abs(s.dur - 14000) < 200, s && [s.artist, s.album, s.track, s.year, s.dur]);
      ok('untagged file', !!SONGS.find(s => s.key === 'Lone.wav'), SONGS.map(s => s.key)); ok('one album', ALBUMS.size === 1, [...ALBUMS.keys()]);
      for (const s of [a, b, c]) { const r = await fetch('/art/' + s.file), n = (await r.arrayBuffer()).byteLength; ok('cover in ' + s.key, r.ok && n > 2000, [r.status, n]); }
      ok('no cover', (await fetch('/art/' + SONGS.find(s => s.key === 'Lone.wav').file)).status === 404);
      go('library'); await shot('shelf');
      // playing
      setSound({ mode: 'off' }); playSongs([a, b, c], 0, null, false); ok('plays', await until(() => P.playing && P.i === 0)); await wait(2500);
      const real = () => fetch('/api/player').then(r => r.json()); let p = await real(); ok('time moves', p.pos > 1500 && p.pos < 4500, p.pos); ok('length known', Math.abs(p.dur - 14000) < 250, p.dur);
      openNow(); await shot('player'); send('seek', 11500); await wait(400); p = await real(); ok('seeks', p.pos > 11300 && p.pos < 12800, p.pos);
      ok('next song by itself', await until(async () => (await real()).i === 1, 5000)); p = await real(); ok('from its start', p.pos < 900 && p.playing, p); ok('play counted', await until(() => plays(a.key) === 1), DB.plays);
      send('toggle', ''); await wait(400); const p1 = (await real()).pos; await wait(900); p = await real(); ok('pauses', !p.playing && Math.abs(p.pos - p1) < 60, [p1, p]); send('toggle', ''); await wait(700); p = await real(); ok('goes on', p.playing && p.pos > p1 + 200, [p1, p.pos]);
      send('next', ''); await wait(700); p = await real(); ok('FLAC plays', p.i === 2 && p.playing && p.pos > 200, p); send('prev', ''); await wait(500); ok('back', (await real()).i === 1);
      setSound({ mode: 'fade', fade: 3000, seam: false }); await wait(300); send('seek', 9500); ok('crossfade starts early', await until(async () => { const q = await real(); return q.i === 2 && q.pos < 1500; }, 4500), await real()); await wait(3500); p = await real(); ok('and carries on', p.i === 2 && p.playing && p.pos > 2500, p); setSound({ mode: 'off' });
      // the parts that differ between browsers
      await wait(300); send('jump', 0); await wait(500); ACT.lyrics({}); ok('lyrics from the .lrc', await until(() => LY.lines?.length === 3), LY); await shot('lyrics');
      const name = await Native.addCover(jpeg(Object.assign(document.createElement('canvas'), { width: 60, height: 60 }))); ok('saves a picture', /^c[0-9a-f]{16}$/.test(name) && (await fetch('/art/' + name)).ok, name);
      const m = await pack('n', { of: tag(b), x: 'hello', m: 5, by: 'Jo' }); ok('messages', m.startsWith('runout1n') && await takeText(m) && loose()[0]?.k === b.key, m);
      DB.likes[a.key] = { on: 1, u: Date.now() }; save(true); await wait(900); ok('saved to the folder', (await fetch('/api/data').then(r => r.json())).filter(d => d.likes?.[a.key]).length === 2);
      ok('sound can be read', await (async () => { const r = await fetch('/audio/' + a.id), x = await new OfflineAudioContext(2, 1, 22050).decodeAudioData(await r.arrayBuffer()); return x.duration > 13; })().catch(e => { say(String(e)); return false; }));
      closeNow(); newDesign(a.al); await wait(500); await shot('vinyl'); await saveDesign(); setLook({ now: 'vinyl', spin: true }); openNow(); await shot('record'); closeNow();
      go('mosaic'); await wait(500); settings(); await shot('settings');
      const hit = []; document.addEventListener('contextmenu', () => hit.push(1), { once: true }); closeSheet(); go('album', a.al.k); await wait(300); const row = $('.row[data-id]'), T = t => { const o = new Touch({ identifier: 1, target: row, clientX: 60, clientY: 300 }); return new TouchEvent(t, { bubbles: true, cancelable: true, touches: t === 'touchend' ? [] : [o], changedTouches: [o] }); };
      row.dispatchEvent(T('touchstart')); await wait(650); row.dispatchEvent(T('touchend')); ok('long press opens the menu', hit.length === 1 && !$('#sheet').hidden); await shot('menu');
    } catch (e) { ok('finished', false, String(e.stack || e)); }
    say(bad ? `FAILED ${bad}` : 'ALL PASSED'); say('DONE');
  });
})();
