'use strict';
/* 3D sound for headphones: In the room, Wide and Orbit.
   What's in the middle of a song, usually the voice, the bass and the drums, passes through as it is. The sides are what move out
   around you. Each sound is then evened out so it has the same tone and loudness as the song without it: test/space.py measures that.
   Room and Wide are each one fixed filter, worked out once. Orbit only uses things that glide, so nothing in it can click. */
const SPACE = (() => {
  const LEVEL = {room:0.886,wide:0.97,orbit:0.679}, N = 8192;
  function fft(a, b, inv) {
    const n = a.length; for (let i = 1, j = 0; i < n; i++) { let k = n >> 1; for (; j & k; k >>= 1) j ^= k; j ^= k; if (i < j) { [a[i], a[j]] = [a[j], a[i]]; [b[i], b[j]] = [b[j], b[i]]; } }
    for (let l = 2; l <= n; l <<= 1) { const w = (inv ? 2 : -2) * Math.PI / l; for (let k = 0; k < l / 2; k++) { const c = Math.cos(w * k), s = Math.sin(w * k); for (let u = k; u < n; u += l) { const v = u + l / 2, x = a[v] * c - b[v] * s, y = a[v] * s + b[v] * c; a[v] = a[u] - x; b[v] = b[u] - y; a[u] += x; b[u] += y; } } }
    if (inv) for (let i = 0; i < n; i++) { a[i] /= n; b[i] /= n; }
  }
  const spec = x => { const a = new Float64Array(N), b = new Float64Array(N); a.set(x.subarray(0, N)); fft(a, b); return [a, b]; };
  /** Each frequency's power averaged with its neighbours, a third of an octave either side or so. */
  function smooth(p, r) { const h = N / 2, sum = new Float64Array(h + 2), o = new Float64Array(h + 1); for (let i = 0; i <= h; i++) sum[i + 1] = sum[i] + p[i]; for (let i = 0; i <= h; i++) { const l = Math.max(0, Math.floor(i / r)), u = Math.min(h, Math.ceil(i * r)); o[i] = (sum[u + 1] - sum[l]) / (u + 1 - l); } return o; }
  /** The shortest filter with these gains, so evening out the tone doesn't smear anything. */
  function least(g) { const a = new Float64Array(N), b = new Float64Array(N), h = N / 2; for (let i = 0; i <= h; i++) a[i] = a[(N - i) % N] = Math.log(g[i]); fft(a, b, 1); for (let i = 1; i < h; i++) { a[i] *= 2; a[N - i] = 0; } b.fill(0); fft(a, b); for (let i = 0; i < N; i++) { const m = Math.exp(a[i]); a[i] = m * Math.cos(b[i]); b[i] = m * Math.sin(b[i]); } return [a, b]; }
  /* How a sound from four directions reaches the near and the far ear, 44,100 steps a second: the averaged measurements that Chrome and
     Safari carry for the same purpose (BSD license, from IRCAM's Listen recordings). Kept here because not every web view can be asked for them. */
  const HEAD = {35: [[-414,-97,-54,684,543,563,-1307,828,-1850,-588,1915,228,4162,3942,800,-336,824,-160,-656,-342,136,-112,283,59,247,210,367,379,607,360,468,315,307,235,237,65,16,-137,-55,-89,-68,-159,-112,-159,-79,-142,-43,-68,-57,-70,-4,-39,-2,-58,-70,-88,-75,-102,-78,-106,-48,-58,-73,-92,-43,-49,-61,-118,-90,-44,-47,-116,-161,-120,-44,-71,-117,-118,-87,-65,-61,-132,-102,-124,-125,-142,-111,-122,-62,-72,-121,-143,-85,-38,-56,-89,-98,-101,-59,-59,-76,-91,-63,-92,-75,-82,-74,-67,-83,-135,-113,-90,-102,-112,-95,-109,-119,-109,-109,-121,-89,-87,-127,-140,-106,-95,-81,-83,-114,-111,-78,-70,-76,-69,-73,-80,-74,-60,-54,-51,-63,-68,-67,-54,-57,-53,-51,-48,-56,-55,-56,-39,-36,-37,-48,-42,-39,-27,-29,-29,-30,-26,-20,-15,-17,-13,-8,-7,-11,-7,-3,1,-1,-1,-2,1,1,1,-0.0,0],[0,0,0,0,0,-0.0,0,-56,-86,-94,-111,-167,-184,-88,-20,18,20,106,78,-295,-187,132,-296,340,959,600,773,1059,629,131,185,206,8,-10,235,234,44,47,267,426,429,310,258,327,412,373,283,209,205,224,215,149,95,78,90,62,43,49,56,17,-24,-25,-21,-15,2,-26,-51,-29,1,-16,-31,-44,-21,4,-4,-27,-28,-18,-20,-21,-34,-46,-36,-36,-48,-49,-32,-43,-51,-69,-59,-48,-36,-41,-57,-53,-46,-43,-52,-66,-80,-91,-106,-104,-102,-114,-120,-115,-115,-119,-123,-114,-108,-116,-126,-129,-117,-112,-113,-114,-116,-115,-112,-108,-99,-92,-91,-90,-90,-85,-74,-74,-76,-81,-81,-75,-67,-64,-69,-65,-64,-54,-54,-51,-54,-49,-50,-46,-39,-38,-40,-39,-32,-33,-31,-30,-30,-31,-26,-22,-23,-23,-20,-16,-19,-19,-14,-11,-11,-9,-7,-8,-7,-5,-4,-4,-3,-2,-1,-1]],
    60: [[-164,652,765,756,-745,-328,-1401,-213,283,2865,5310,1768,336,982,151,-345,122,-127,155,365,-145,-369,408,307,442,320,449,484,526,190,94,-39,178,-87,-364,-308,-159,-159,6,-135,-51,-191,32,-7,-57,-149,-165,-166,-41,-187,-183,-138,-64,-88,-71,-122,-65,-93,-84,-88,-104,-141,-83,-126,-124,-130,-137,-147,-127,-130,-123,-160,-111,-81,-53,-112,-103,-99,-72,-71,-78,-90,-75,-59,-59,-56,-66,-93,-75,-87,-110,-106,-100,-109,-99,-122,-89,-120,-95,-96,-108,-111,-102,-96,-95,-101,-100,-102,-96,-90,-72,-105,-69,-86,-55,-69,-69,-69,-67,-63,-83,-84,-74,-71,-84,-77,-77,-65,-85,-77,-56,-69,-79,-81,-78,-60,-69,-72,-88,-80,-61,-63,-73,-67,-69,-54,-53,-63,-59,-59,-44,-48,-56,-44,-42,-35,-37,-39,-30,-24,-27,-20,-21,-15,-12,-9,-8,-6,-5,-2,-5,-0.0,-2,-1,-1,-0.0,-1,0,-1,0],[-0.0,0,0,0,-0.0,-0.0,0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-0.0,-46,-43,-72,-120,-105,-89,-62,-33,-8,46,-48,-76,37,-182,-91,260,193,371,734,648,484,454,403,178,74,247,333,284,216,314,369,381,431,362,351,275,315,230,229,152,175,168,112,109,72,114,46,51,52,76,26,24,8,0,17,5,-9,-42,-25,-27,-35,-52,-51,-47,-45,-46,-46,-40,-28,-53,-41,-60,-29,-37,-28,-69,-40,-47,-48,-57,-56,-67,-73,-60,-73,-70,-64,-72,-85,-58,-57,-53,-66,-60,-56,-49,-80,-69,-93,-83,-91,-76,-110,-89,-106,-85,-103,-87,-97,-84,-90,-77,-84,-70,-86,-71,-82,-70,-88,-82,-94,-86,-100,-80,-95,-90,-96,-78,-80,-73,-74,-61,-57,-55,-55,-50,-53,-45,-42,-38,-39,-40,-34,-29,-28,-27,-23,-19,-21,-19,-17,-12,-12,-12,-12,-9,-8,-6,-7,-6,-5,-4,-3,-2,-2,-1]],
    95: [[-147,-46,116,-95,-165,721,1314,-133,-649,-1297,-18,1049,358,4333,4006,73,-713,327,1463,658,3,574,320,-438,-410,472,553,-17,-8,270,284,152,49,-45,-83,-110,-169,-185,-96,-24,-140,-182,-61,-109,-152,-119,-170,-176,-85,-166,-203,-142,-111,-140,-123,-157,-156,-137,-136,-163,-151,-124,-128,-147,-141,-132,-114,-107,-128,-125,-91,-86,-109,-130,-105,-72,-96,-130,-118,-98,-85,-83,-121,-127,-62,-53,-89,-95,-77,-64,-42,-71,-106,-82,-39,-54,-69,-66,-62,-64,-57,-72,-79,-72,-70,-84,-86,-84,-77,-91,-93,-78,-78,-94,-88,-90,-94,-84,-87,-108,-93,-76,-86,-91,-83,-85,-79,-71,-78,-80,-60,-67,-73,-70,-64,-65,-57,-65,-62,-51,-53,-53,-49,-48,-42,-40,-44,-42,-33,-33,-33,-39,-40,-28,-23,-37,-37,-28,-25,-23,-22,-25,-22,-14,-14,-16,-13,-10,-7,-3,-2,-3,-0.0,1,0,-0.0,-0.0,-1,-1,-0.0],[0,-0.0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,-32,-38,-38,-26,-18,-26,-22,-28,-40,-33,-2,17,43,118,141,166,206,208,270,279,252,393,487,440,614,785,702,514,347,310,279,239,188,106,77,101,125,137,131,146,125,114,110,83,93,42,56,21,39,8,17,12,16,24,-2,17,-24,-2,-41,-29,-59,-52,-58,-62,-64,-73,-62,-68,-68,-72,-65,-60,-63,-69,-69,-68,-61,-73,-63,-76,-56,-76,-56,-78,-60,-81,-59,-76,-58,-78,-62,-74,-61,-71,-61,-72,-61,-71,-61,-73,-59,-75,-62,-71,-61,-72,-71,-76,-72,-73,-74,-74,-71,-69,-71,-73,-77,-71,-73,-71,-71,-64,-73,-64,-67,-60,-62,-58,-58,-51,-50,-44,-44,-39,-38,-32,-35,-31,-32,-27,-29,-23,-23,-18,-20,-16,-15,-12,-12,-10,-9,-7,-6,-4,-3,-2,-1]],
    125: [[-268,-137,231,679,-105,357,1186,-1088,104,-2588,3503,2532,353,2110,2048,72,-314,480,2750,454,-1085,-688,650,474,-230,-33,-5,245,-195,12,-272,227,-246,-106,-298,138,-263,-55,-202,-75,-151,25,-229,-91,-133,-35,-199,-19,-245,-78,-246,1,-272,-45,-204,-22,-228,-36,-212,-44,-167,-94,-181,-72,-181,-86,-160,-81,-136,-66,-148,-40,-143,-38,-124,-34,-142,-16,-144,-17,-123,-39,-132,-13,-133,-43,-106,-42,-117,-40,-109,-52,-105,-59,-103,-51,-102,-55,-103,-38,-98,-40,-102,-29,-107,-27,-104,-30,-96,-25,-86,-41,-84,-26,-88,-53,-81,-57,-90,-35,-98,-37,-94,-37,-99,-26,-122,-26,-99,-40,-96,-36,-88,-38,-84,-50,-68,-55,-69,-41,-79,-43,-58,-32,-69,-25,-69,-13,-67,-26,-64,-9,-58,-23,-52,-19,-37,-17,-31,-30,-22,-11,-12,-18,-15,-3,0,2,-7,6,-2,8,-2,5,-5,2,-2,-0.0,-2,-1],[-0.0,-0.0,2,-2,-0.0,-1,3,-1,6,1,-12,-32,-45,-47,-46,-23,-16,-5,-3,8,17,30,-1,7,56,96,93,38,73,248,295,280,415,586,705,555,229,226,317,173,115,141,197,228,279,267,249,265,209,205,160,169,138,109,98,81,82,46,59,48,86,77,73,54,46,40,22,5,-8,-10,-30,-35,-57,-42,-46,-30,-37,-22,-35,-27,-38,-38,-51,-46,-58,-49,-65,-64,-78,-69,-82,-74,-78,-70,-77,-73,-79,-70,-69,-70,-71,-71,-72,-82,-83,-86,-87,-85,-81,-76,-76,-70,-70,-62,-66,-60,-64,-55,-56,-55,-56,-57,-58,-61,-58,-59,-61,-65,-64,-67,-68,-67,-65,-68,-68,-73,-68,-74,-70,-79,-71,-74,-66,-71,-59,-62,-52,-58,-49,-51,-43,-45,-38,-44,-38,-42,-36,-37,-33,-35,-31,-32,-28,-29,-25,-24,-21,-20,-16,-14,-11,-10,-7,-6,-4,-4,-3,-2,-1,-1]]};
  function head(sr, az) {
    const r = 44100 / sr; return HEAD[az].map(x => Float64Array.from({ length: Math.ceil(180 / r) }, (_, i) => { // the same curve at this computer's own rate
      if (r === 1) return x[i] / 1e4; const t = i * r, c = Math.min(1, 1 / r); let v = 0; for (let k = Math.max(0, Math.ceil(t - 16)); k <= Math.min(179, t + 16); k++) { const u = t - k, w = .5 + .5 * Math.cos(Math.PI * u / 16.5), z = Math.PI * u * c; v += x[k] * w * (z ? Math.sin(z) / z : 1) * c; } return v * r / 1e4; }));
  }
  function bake(sr, { az, side, echo, mid }) {
    const [[n, f], [en, ef], [bn, bf]] = [az, 60, 125].map(a => head(sr, a)), h = N / 2;
    // the sides: the direction's fine detail and timing, but not its overall dullness; the lowest notes stay put
    const [a, b] = spec(n.map((v, i) => v - f[i])), pw = new Float64Array(h + 1); for (let i = 0; i <= h; i++) pw[i] = a[i] ** 2 + b[i] ** 2; const s = smooth(pw, 1.4);
    for (let i = 0; i <= h; i++) { const hz = i * sr / N, m = Math.sqrt(pw[i]) || 1e-9, k = Math.max(.6, Math.min(1.6, Math.sqrt(pw[i] / (s[i] || 1e-9)))) , w = 1 / (1 + (350 / Math.max(1, hz)) ** 4); a[i] = side * (w * a[i] / m * k + 1 - w); b[i] = i % h ? side * w * b[i] / m * k : 0; if (i && i < h) { a[N - i] = a[i]; b[N - i] = -b[i]; } }
    fft(a, b, 1); const S = a.slice(); for (let i = 0; i < N; i++) if (i > 1200 && i < N - 64) S[i] = 0;
    const pre = 48, LL = new Float64Array(N), LR = new Float64Array(N), RL = new Float64Array(N), RR = new Float64Array(N); // a hair of room for the sides' lead-in
    for (let i = 0; i < 1300; i++) { const v = S[(i - pre + N) % N] / 2; LL[i] += v; RR[i] += v; LR[i] -= v; RL[i] -= v; } for (const c of [LL, LR, RL, RR]) c[pre] += mid / 2;
    // a few early echoes off walls to the sides and behind, which is what makes it sound like a place
    const taps = [[7.3, 0, 1], [11.9, 1, .8], [16.1, 0, -.72], [21.7, 1, .62], [27.3, 0, .5], [33.1, 1, -.42], [40.9, 0, .33]];
    for (const [ms, back, g] of taps) for (const lr of [0, 1]) { const at = pre + Math.round((ms + (lr ? 1.7 : 0)) * sr / 1000), [x, y] = back ? [bn, bf] : [en, ef], [near, far] = lr ? [RR, RL] : [LL, LR]; let p = 0, q = 0; const k = Math.exp(-2 * Math.PI * 250 / sr); for (let i = 0; i < 700; i++) { p = k * p + (1 - k) * (x[i] || 0); q = k * q + (1 - k) * (y[i] || 0); near[at + i] += echo * g * ((x[i] || 0) - p); far[at + i] += echo * g * ((y[i] || 0) - q); } }
    // even out the tone, for a song with most of its sound in the middle, as songs are
    const F = [LL, LR, RL, RR].map(spec), P = new Float64Array(h + 1);
    for (let i = 0; i <= h; i++) for (const e of [0, 1]) { const xr = F[e][0][i], xi = F[e][1][i], yr = F[2 + e][0][i], yi = F[2 + e][1][i]; P[i] += ((xr + yr) ** 2 + (xi + yi) ** 2) * .74 / 2 + ((xr - yr) ** 2 + (xi - yi) ** 2) * .26 / 2; }
    const T = smooth(P, 1.12), [ea, eb] = least(T.map(v => Math.max(.25, Math.min(4, Math.sqrt(1 / (v || 1)))))), len = Math.round(sr * .06), out = new AudioBuffer({ numberOfChannels: 4, length: len, sampleRate: sr });
    F.forEach(([x, y], c) => { for (let i = 0; i < N; i++) { const r = x[i] * ea[i] - y[i] * eb[i]; y[i] = x[i] * eb[i] + y[i] * ea[i]; x[i] = r; } fft(x, y, 1); const d = out.getChannelData(c); for (let i = 0; i < len; i++) d[i] = x[i] * Math.min(1, (len - i) / (len * .2)); });
    return out;
  }
  function orbit(ctx, src, out) {
    const sp = ctx.createChannelSplitter(2), mg = ctx.createChannelMerger(2), G = [], D = []; src.connect(sp); mg.connect(out);
    for (const e of [0, 1]) { const d = ctx.createDelay(.01); d.connect(mg, 0, e); D.push(d); }
    for (const c of [0, 1]) { const lp = f => { const q = ctx.createBiquadFilter(); q.type = 'lowpass'; q.frequency.value = f; q.Q.value = -6; sp.connect(q, c); return q; }, A = lp(500), B = lp(3000);
      for (const e of [0, 1]) { const g = [0, 1, 2].map(() => ctx.createGain()); A.connect(g[0]); B.connect(g[1]); sp.connect(g[2], c); for (const x of g) x.connect(D[e]); G.push({ c, e, g: g.map(x => x.gain) }); } }
    const all = [...D.map(d => d.delayTime), ...G.flatMap(p => p.g)], rad = Math.PI / 180;
    /* How much later and quieter the far ear hears it. The two ears together always add up to the same, so the tone holds as it turns. */
    const late = (t, e) => { const cs = Math.sin(t * rad) * (e ? 1 : -1), al = Math.acos(Math.max(-1, Math.min(1, cs))); return .0005 + .000255 * (al < Math.PI / 2 ? 1 - cs : 1 + al - Math.PI / 2); };
    const loud = (t, e, db) => { const r = 10 ** (Math.sin(t * rad) * db / 20); return (e ? r : 1) / Math.hypot(1, r); };
    const vals = t => [late(t, 0), late(t, 1), ...G.flatMap(({ c, e }) => { const a = t + (c ? 32 : -32), back = .5 - .5 * Math.cos(a * rad), lo = loud(a, e, 3), mi = loud(a, e, 11) * (1 + .1 * (.5 - back)), hi = loud(a, e, 17) * (1 + .5 * (.5 - back)); return [lo - mi, mi - hi, hi]; })];
    return { jump(t, now) { vals(t).forEach((v, i) => { all[i].cancelScheduledValues(now); all[i].setValueAtTime(v, now); }); }, glide(t, when) { vals(t).forEach((v, i) => all[i].linearRampToValueAtTime(v, when)); } };
  }
  /* Applies one of those filters, 1024 samples at a time, on the sound thread. Browsers have their own for this, but the one in
     WebKitGTK ticks at the edge of every block. */
  function filter() {
    const B = 1024, F = 2 * B, cos = new Float64Array(B), sin = new Float64Array(B), rev = new Uint16Array(F); for (let i = 0; i < B; i++) { cos[i] = Math.cos(Math.PI * i / B); sin[i] = Math.sin(Math.PI * i / B); } for (let i = 0; i < F; i++) rev[i] = rev[i >> 1] >> 1 | (i & 1 ? B : 0);
    function fft(a, b, d) {
      for (let i = 0; i < F; i++) { const j = rev[i]; if (i < j) { let t = a[i]; a[i] = a[j]; a[j] = t; t = b[i]; b[i] = b[j]; b[j] = t; } }
      for (let l = 1; l < F; l <<= 1) { const st = B / l; for (let u = 0; u < F; u += 2 * l) for (let k = 0; k < l; k++) { const c = cos[k * st], s = d * sin[k * st], p = u + k, q = p + l, x = a[q] * c - b[q] * s, y = a[q] * s + b[q] * c; a[q] = a[p] - x; b[q] = b[p] - y; a[p] += x; b[p] += y; } }
    }
    registerProcessor('runout-filter', class extends AudioWorkletProcessor {
      constructor(o) {
        super(); const h = o.processorOptions.h, n = this.n = Math.ceil(h[0].length / B); this.H = [];
        for (let p = 0; p < n; p++) this.H.push(h.map(c => { const a = new Float64Array(F), b = new Float64Array(F); a.set(c.subarray(p * B, (p + 1) * B)); fft(a, b, -1); return [a, b]; }));
        this.X = Array.from({ length: n }, () => [new Float64Array(F), new Float64Array(F)]); this.i = [new Float64Array(F), new Float64Array(F)]; this.o = [new Float32Array(B), new Float32Array(B)]; this.w = [new Float64Array(F), new Float64Array(F)]; this.at = 0; this.p = 0; this.still = 1e9;
      }
      block() {
        const { i: [l, r], w: [a, b], o: [ol, or], n } = this, [x, y] = this.X[this.p]; x.set(l); y.set(r); fft(x, y, -1); a.fill(0); b.fill(0); // left and right share one transform
        for (let q = 0; q < n; q++) { const [xr, xi] = this.X[(this.p - q + n) % n], [[lla, llb], [lra, lrb], [rla, rlb], [rra, rrb]] = this.H[q];
          for (let k = 0; k < F; k++) { const m = (F - k) % F, La = (xr[k] + xr[m]) / 2, Lb = (xi[k] - xi[m]) / 2, Ra = (xi[k] + xi[m]) / 2, Rb = (xr[m] - xr[k]) / 2, ya = La * lla[k] - Lb * llb[k] + Ra * rla[k] - Rb * rlb[k], yb = La * llb[k] + Lb * lla[k] + Ra * rlb[k] + Rb * rla[k], za = La * lra[k] - Lb * lrb[k] + Ra * rra[k] - Rb * rrb[k], zb = La * lrb[k] + Lb * lra[k] + Ra * rrb[k] + Rb * rra[k]; a[k] += ya - zb; b[k] += yb + za; } }
        fft(a, b, 1); for (let k = 0; k < B; k++) { ol[k] = a[B + k] / F; or[k] = b[B + k] / F; } this.p = (this.p + 1) % n; l.copyWithin(0, B); r.copyWithin(0, B);
      }
      process([inp], [out]) {
        const L = inp[0], R = inp[1] || L, n = out[0].length; let any = false;
        for (let k = 0; k < n; k++) { const u = L ? L[k] : 0, v = L ? R[k] : 0, t = this.at; if (u || v) any = true; this.i[0][B + t] = u; this.i[1][B + t] = v; out[0][k] = this.o[0][t]; out[1][k] = this.o[1][t]; if (++this.at === B) { this.at = 0; if (this.still < F * 4) this.block(); else { this.o[0].fill(0); this.o[1].fill(0); } } }
        this.still = any ? 0 : this.still + n; return true;
      }
    });
  }
  function apply(ctx, ir) {
    const ch = [0, 1, 2, 3].map(c => ir.getChannelData(c)), n = new AudioWorkletNode(ctx, 'runout-filter', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2], channelCount: 2, channelCountMode: 'explicit', processorOptions: { h: ch } }); return n;
  }
  /** Puts itself between src and out. Off is a plain wire. */
  async function make(ctx, src, out) {
    const gain = (v = 0) => { const g = ctx.createGain(); g.gain.value = v; return g; }, off = gain(1), top = ctx.createDynamicsCompressor(), end = ctx.createWaveShaper(), cv = new Float32Array(4097);
    src.connect(off).connect(out);
    const [room, wide] = [bake(ctx.sampleRate, { az: 35, side: 1.1, echo: .3, mid: 1 }), bake(ctx.sampleRate, { az: 95, side: 1.75, echo: .2, mid: .92 })];
    const code = URL.createObjectURL(new Blob(['(' + filter + ')()'], { type: 'text/javascript' })); try { await ctx.audioWorklet.addModule(code); } finally { URL.revokeObjectURL(code); }
    for (let i = 0; i < 4097; i++) { const x = i / 2048 - 1, a = Math.abs(x); cv[i] = a < .9 ? x : Math.sign(x) * (.9 + .1 * Math.tanh((a - .9) / .1)); } end.curve = cv;
    top.threshold.value = -2; top.knee.value = 0; top.ratio.value = 20; top.attack.value = .001; top.release.value = .12; top.connect(end).connect(out); // loud songs have no room to spare: this catches peaks before they'd crackle
    const W = {};
    for (const [m, b] of [['room', room], ['wide', wide]]) { const c = apply(ctx, b), g = gain(); c.connect(g).connect(top); W[m] = { g, into: c }; }
    const og = gain(), oi = gain(1), air = ctx.createBiquadFilter(); air.type = 'highshelf'; air.frequency.value = 11000; air.gain.value = 3; og.connect(air).connect(top); // gliding rounds off the very highest notes; this puts them back
    const E = orbit(ctx, oi, og); W.orbit = { g: og, into: oi };
    let mode = 'off', t0 = 0, until = 0; const later = {}; E.jump(0, 0); const angle = t => (t - t0) * 36; // a turn every 10 seconds
    const to = (g, v, now) => { g.gain.cancelScheduledValues(now); g.gain.setTargetAtTime(v, now, .04); };
    const it = { angle: t => mode === 'orbit' ? (angle(t) % 360 + 360) % 360 : 0,
      set(m, now = ctx.currentTime) {
        if (m === 'orbit' && mode !== 'orbit') { t0 = until = now; E.jump(0, now); } mode = m; it.keep(now);
        to(off, m === 'off' ? 1 : 0, now);
        for (const x in W) { const w = W[x], on = x === m; clearTimeout(later[x]); if (on && !w.live) { src.connect(w.into); w.live = 1; } to(w.g, on ? LEVEL[x] : 0, now); if (!on && w.live) later[x] = setTimeout(() => { src.disconnect(w.into); w.live = 0; }, 600); }
      },
      /** Lays the next moves out ahead of time, so a busy computer can't be heard. Call it often. */
      keep(now = ctx.currentTime) { if (mode !== 'orbit') return; if (until < now) { E.jump(angle(now), now); until = now; } while (until < now + 1.5) { until += .05; E.glide(angle(until), until); } } };
    return it;
  }
  return make;
})();
