/* Runs inside the app in the simulator (build.sh sim). Writes what it finds to Documents/test.log. */
(() => {
  const say = s => webkit.messageHandlers.runout.postMessage(['test', s]), wait = ms => new Promise(r => setTimeout(r, ms));
  let bad = 0; const ok = (n, c, x) => { bad += !c; say(`${c ? 'ok  ' : 'FAIL'} ${n}${c ? '' : '  ' + JSON.stringify(x)}`); };
  const until = async (f, ms = 12000) => { const t = Date.now(); while (Date.now() - t < ms) { try { if (await f()) return true; } catch {} await wait(100); } return false; };
  let shots = 0; const shot = async n => { await wait(900); say('SHOT ' + n); const k = 'shot' + ++shots; await until(() => fetch('/shot/' + k).then(r => r.json()), 40000); }; // waits until it's taken
  addEventListener('error', e => ok('no errors', false, `${e.message} ${e.filename}:${e.lineno}`)); addEventListener('unhandledrejection', e => ok('no errors', false, String(e.reason?.stack || e.reason)));
  addEventListener('load', async () => {
    try {
      say('page loaded on ' + navigator.userAgent);
      ok('songs found', await until(() => SONGS.length === 4), typeof SONGS === 'undefined' ? 'no page' : SONGS.map(s => s.key));
      // the language question, and one installed from GitHub
      ok('asks for a language the first time', await until(() => $('.langs'), 20000)); await shot('language'); $('[data-code=ja]')?.click(); ok('installs Japanese', await until(() => LANG.on && $('#tabs').textContent.includes('ライブラリ'), 60000), $('#tabs').textContent); closeSheet(); await shot('japanese');
      langSheet(); await wait(400); $('[data-code=en]').click(); await wait(400); closeSheet(); ok('and back to English', !LANG.on && $('#tabs').textContent.includes('Library')); await shot('home');
      const by = t => SONGS.find(s => s.title === t), a = by('First light'), b = by('Second wind'), c = by('Third rail');
      for (const [n, s, i] of [['MP3', a, 1], ['M4A', b, 2], ['FLAC', c, 3]]) ok(n + ' tags', s && s.artist === 'The Lamplighters' && s.album === 'Test Pressing' && s.track === i && s.year === 2021 && Math.abs(s.dur - 14000) < 200, s && [s.artist, s.album, s.track, s.year, s.dur]);
      ok('genres', a?.genres.join() === 'Dream Pop' && b?.genres.join() === 'Trap Latino' && c?.genres.join() === 'Jazz,Fusion', RAW.map(r => r[13]));
      ok('explicit and clean labels', a?.ex === 'E' && b?.ex === 'E' && c?.ex === 'C', [a?.ex, b?.ex, c?.ex]);
      ok('untagged file', !!SONGS.find(s => s.key === 'Lone.wav'), SONGS.map(s => s.key)); ok('one album', ALBUMS.size === 1, [...ALBUMS.keys()]);
      for (const s of [a, b, c]) { const r = await fetch('/art/' + s.file), n = (await r.arrayBuffer()).byteLength; ok('cover in ' + s.key, r.ok && n > 2000, [r.status, n]); }
      ok('no cover', (await fetch('/art/' + SONGS.find(s => s.key === 'Lone.wav').file)).status === 404);
      go('library'); await shot('shelf');
      // playing: judged by the player's own notes, since a busy simulator can stall for seconds
      const real = () => fetch('/api/player').then(r => r.json()), log = async (from = 0) => (await real()).events.slice(from), count = async () => (await real()).events.length;
      // the first sound of all can freeze a simulator for twenty seconds, longer than the song: get that over with before measuring anything
      setSound({ mode: 'off' }); playSongs([c], 0, null, false); for (let calm = 0, end = Date.now() + 90000; calm < 6 && Date.now() < end;) { const t = Date.now(); await real(); await wait(250); calm = Date.now() - t < 700 ? calm + 1 : 0; }
      if ((await real()).playing) send('toggle', ''); await wait(500); const warm = await count(); say('     warmed up after ' + warm + ' events');
      playSongs([a, b, c], 0, null, false); ok('plays', await until(async () => { const q = await real(); return q.playing && q.i === 0 && q.pos > 200; }, 20000), await real());
      const m1 = await real(); await wait(2000); const m2 = await real(); ok('keeps time', Math.abs((m2.pos - m1.pos) - (m2.now - m1.now)) < 150, [m1.pos, m2.pos, m2.now - m1.now]); ok('length known', Math.abs(m2.dur - 14000) < 250, m2.dur);
      openNow(); const k0 = Date.now(); send('seek', 7500); await until(async () => (await real()).pos >= 7500, 25000); say('     seeking took ' + (Date.now() - k0) + ' ms'); // a busy simulator can stand still for longer than six seconds const s1 = await real(); await wait(500); const s2 = await real(); ok('seeks', s1.pos >= 7500 && Math.abs((s2.pos - s1.pos) - (s2.now - s1.now)) < 150, [s1.pos, s2.pos, s2.now - s1.now]);
      ok('play counted', await until(() => plays(a.key) === 1, 15000), [DB.plays, await real()]);
      ok('next song by itself', await until(async () => (await log(warm)).some(e => e[0] === 'begin'), 20000), await log(warm)); let L = await log(warm); const e1 = L.find(e => e[0].startsWith('end')), e2 = L.find(e => e[0] === 'begin'); say('     ' + JSON.stringify(L));
      ok('without a gap', e1 && e1[0] === 'end, next booked', e1); ok('from its start', e2 && e2[1] === 1 && e2[3] < 1500, e2);
      send('toggle', ''); await wait(600); const p1 = await real(); await wait(900); const p2 = await real(); ok('pauses', !p2.playing && p1.pos === p2.pos, [p1.pos, p2.pos]); send('toggle', ''); ok('goes on', await until(async () => { const q = await real(); return q.playing && q.pos > p1.pos + 200; }), await real());
      send('jump', 2); ok('FLAC plays', await until(async () => { const q = await real(); return q.i === 2 && q.playing && q.pos > 200; }), await real()); send('jump', 1); await wait(300); send('seek', 500); send('prev', ''); ok('back', await until(async () => (await real()).i === 0), await real());
      setSound({ mode: 'fade', fade: 3000, seam: false }); let n0 = await count(); send('jump', 1); await wait(400); send('seek', 9000); ok('crossfade starts early', await until(async () => (await log(n0)).some(e => e[0] === 'blend'), 15000), await log(n0)); L = await log(n0); say('     ' + JSON.stringify(L)); ok('and carries on', await until(async () => { const q = await real(); return q.i === 2 && q.playing && q.pos > 3200; }), await real());
      setSound({ mode: 'auto' }); await wait(300); n0 = await count(); send('jump', 1); await wait(300); send('mix', JSON.stringify([{ i: b.id, m: { n: c.id, at: 5000, len: 3000, from: 800, rate: 1.04, beat: 1 } }]));
      ok('Automix goes by the plan', await until(async () => (await log(n0)).some(e => e[0] === 'blend' && e[1] === 2 && e[3] >= 780 && e[3] < 1100), 20000), await log(n0)); await wait(800); const x1 = await real(); await wait(1200); const x2 = await real(); ok('and changes the tempo', x2.i === 2 && (x2.pos - x1.pos) / (x2.now - x1.now) > 1.015, [x1.pos, x2.pos, x2.now - x1.now]); say('     ' + JSON.stringify(await log(n0)));
      setSound({ mode: 'off' }); send('jump', 0); await wait(500); send('toggle', ''); await wait(300); await shot('player'); setLook({ now: 'cassette' }); ok('cassette', !!$('#now .tape .hb')); await shot('tape'); setLook({ now: 'covers' });
      // the parts that differ between browsers
      ACT.lyrics({}); ok('lyrics from the .lrc', await until(() => LY.lines?.length === 3), LY); await shot('lyrics');
      { // lyrics, with the real engine and the real download
        LY = { key: cur().key, at: -1, lines: ['La ciudad se durmió y yo sigo pensando en ti', 'Dime si esta noche vas a volver'].map((s, i) => ({ t: i * 9000, s })), plain: '' }; fillLyrics(); WORDS_IN.open(); await until(() => $('.wds')); const f = $('.wds [name=to]'); f.value = 'en'; f.dispatchEvent(new Event('change', { bubbles: true })); await wait(300); const t0 = Date.now(); $('.wds .btn.main').click();
        await until(() => $('.ltr') || $('#toast').textContent.includes('Couldn') || $('#toast').textContent.includes('didn’t'), 240000); const t = [...document.querySelectorAll('.ltr')].map(x => x.textContent); say('     ' + JSON.stringify([t, Date.now() - t0])); ok('translates lyrics from Spanish', t.length === 2 && /city/i.test(t[0]) && /tonight/i.test(t[1]), [t, $('#toast').textContent]); await shot('translated'); WORDS_IN.off();
        ok('not from anywhere else', (await fetch('/big?u=' + encodeURIComponent('https://example.com/x'))).status !== 200); await fillLyrics();
      }
      const name = await Native.addCover(jpeg(Object.assign(document.createElement('canvas'), { width: 60, height: 60 }))); ok('saves a picture', /^c[0-9a-f]{16}$/.test(name) && (await fetch('/art/' + name)).ok, name);
      const m = await pack('n', { of: tag(b), x: 'hello', m: 5, by: 'Jo' }); ok('messages', m.startsWith('runout1n') && await takeText(m) && loose()[0]?.k === b.key, m);
      DB.likes[a.key] = { on: 1, u: Date.now() }; save(true); await wait(900); ok('saved to the folder', (await fetch('/api/data').then(r => r.json())).filter(d => d.likes?.[a.key]).length === 2);
      ok('sound can be read', await (async () => { const r = await fetch('/audio/' + a.id), x = await new OfflineAudioContext(2, 1, 22050).decodeAudioData(await r.arrayBuffer()); return x.duration > 13; })().catch(e => { say(String(e)); return false; }));
      // the real Deezer and LRCLIB, through the phone's one way out
      const song = await FINDER.match({ title: 'Get Lucky (feat. Pharrell Williams)', artist: 'Daft Punk', album: 'Random Access Memories', dur: 369000 }).catch(e => [null, null, 0, String(e)]); ok('finds a song online', song[2] > .86, [song[0]?.title, song[2], song[3]]);
      const face = await FINDER.answer('/api/photosearch', { name: 'Daft Punk' }); ok('finds a photo, and shows it before it is kept', face?.[0]?.same && (await fetch('/art/' + face[0].c)).ok, face); ok('keeps it with the music', face?.[0] && await keepFound(face[0].c)); ok('but not one that was never found', !await keepFound('c0000000000000000'));
      const words = await fetch('/net?u=' + encodeURIComponent('https://lrclib.net/api/search?q=daft%20punk%20get%20lucky')).then(r => r.text()); ok('reaches LRCLIB', words.startsWith('200\n['), words.slice(0, 40)); ok('nowhere else', (await fetch('/net?u=' + encodeURIComponent('https://example.com/')).then(r => r.text())) === '404\n');
      await Native.saveLyrics(b.key, '{"synced":"","plain":"made up words","instrumental":false}'); ok('keeps lyrics', (await fetch('/api/lyrics?k=' + encodeURIComponent(b.key)).then(r => r.json())).plain === 'made up words');
      { // a part of a song, over and over
        setSound({ mode: 'off' }); playSongs([a, b], 0, null, false); await until(async () => (await real()).playing && (await real()).pos > 200, 20000); LOOP.set({ id: a.id, a: 3000, b: 4500 }); await until(async () => (await real()).pos >= 3000, 20000); let turns = 0, was = 0, top = 0, low = 1e9;
        for (const end = Date.now() + 9000; Date.now() < end;) { const p = (await real()).pos; if (p < was - 700) turns++; was = p; top = Math.max(top, p); low = Math.min(low, p); await wait(60); } ok('loops a section', turns >= 3 && low >= 2900 && top < 5200, [turns, low, top]); LOOP.set(null); send('seek', 12500); ok('and goes on afterward', await until(async () => (await real()).i === 1, 20000), await real()); setSound({ mode: 'auto' });
        { // speed
          playSongs([a, b], 0, null, false); await until(async () => (await real()).playing && (await real()).pos > 200, 20000); const pace = async ms => { const x = await real(), t = performance.now(); await wait(ms); const y = await real(); return (y.pos - x.pos) / (performance.now() - t); };
          TONE.acts['tone-speed']({ n: 1.5 }); await wait(800); const f = await pace(3000), clock = Math.abs(nowPos() - (await real()).pos); ok('faster', Math.abs(f - 1.5) < .2, f); ok('and the clock agrees', clock < 900, clock); await shot('speed'); TONE.acts['tone-reset'](); closeSheet(); playSongs([a, b], 0, null, false); await until(async () => (await real()).playing && (await real()).pos > 200, 20000); const g = await pace(2000); ok('and back to normal', Math.abs(g - 1) < .15, g);
          VIZ.acts['viz-set']({ k: 'bars' }); closeSheet(); setLook({ now: 'reel' }); lyr = false; playSongs([a, b], 0, null, false); openNow(); ok('the visualizer reads the song', await until(() => VIZ.kept.size > 0 && [...VIZ.kept.values()][0].some(x => x > 100), 30000)); await wait(1500); await shot('visualizer'); VIZ.acts['viz-set']({ k: 'off' }); closeSheet(); ACT['look-now'](); await wait(800); await shot('looks'); closeSheet(); setLook({ now: 'covers' }); closeNow();
        }
        ACT['read-font']({ v: 'dys' }); ACT['read-size']({ v: '1.3' }); await document.fonts.ready; ok('easier reading', getComputedStyle(document.body).fontFamily.startsWith('Dyslexic') && [...document.fonts].some(f => f.family === 'Dyslexic' && f.status === 'loaded')); await shot('reading'); ACT['read-font']({ v: '' }); ACT['read-size']({ v: '1' }); closeSheet();
        ok('can ask about new versions', (await online('https://api.github.com/repos/amejobo/runout/releases/latest')).tag_name?.startsWith('v'));
      }
      closeNow(); go('home'); ACT['theme-set']({ k: 'light' }); closeSheet(); await wait(500); await shot('light'); ok('a light theme', getComputedStyle(document.body).backgroundColor === 'rgb(238, 243, 241)'); ACT['theme-set']({ k: 'cover' }); await until(() => THEME.now, 4000); closeSheet(); await wait(500); await shot('cover-theme'); ok('and one from a cover', !!THEME.now && THEME.kind === 'cover'); ACT['theme-set']({ k: 'runout' }); closeSheet();
      go('fix'); await wait(300); await shot('find');
      closeNow(); newDesign(a.al); await wait(500); await shot('vinyl'); await saveDesign(); setLook({ now: 'vinyl', spin: true }); openNow(); await shot('record'); closeNow();
      go('mosaic'); await wait(500); settings(); await shot('settings');
      const hit = []; document.addEventListener('contextmenu', () => hit.push(1), { once: true }); closeSheet(); go('album', a.al.k); await wait(300); const row = $('.row[data-id]'), T = t => { const o = new Touch({ identifier: 1, target: row, clientX: 60, clientY: 300 }); return new TouchEvent(t, { bubbles: true, cancelable: true, touches: t === 'touchend' ? [] : [o], changedTouches: [o] }); };
      row.dispatchEvent(T('touchstart')); await wait(650); row.dispatchEvent(T('touchend')); ok('long press opens the menu', hit.length === 1 && !$('#sheet').hidden); await shot('menu');
    } catch (e) { ok('finished', false, String(e.stack || e)); }
    say(bad ? `FAILED ${bad}` : 'ALL PASSED'); say('DONE');
  });
})();
