/* Moves a song's pitch without changing its speed. It plays the last few hundredths of a second back faster or slower, and when it runs
   out of room it jumps by a whole number of the sound's own waves, blending over the join, so the join isn't heard. */
const LEN = 32768, MASK = LEN - 1, BLEND = 768, LOOK = 480, NEAR = 600, FAR = 2600;
registerProcessor('pitch', class extends AudioWorkletProcessor {
  constructor() {
    super(); this.b = [new Float32Array(LEN), new Float32Array(LEN)]; this.w = 0; this.r = -3000; this.old = 0; this.mix = 0; this.k = 1;
    this.port.onmessage = e => { this.k = e.data; };
  }
  at(b, p) { const i = Math.floor(p), f = p - i, a = b[i - 1 & MASK], x = b[i & MASK], y = b[i + 1 & MASK], z = b[i + 2 & MASK], c = (y - a) / 2, v = x - y, w = c + v, d = w + v + (z - x) / 2, e = w + d; return ((d * f - e) * f + c) * f + x; }
  /** How far to jump so that both sides of the join line up best. */
  jump(way) {
    const [L, R] = this.b, p = Math.floor(this.r), score = (n, st) => { let s = 0, e = 1e-9; for (let i = 0; i < LOOK; i += st) { const a = L[p + i & MASK] + R[p + i & MASK], q = p + way * n + i, c = L[q & MASK] + R[q & MASK]; s += a * c; e += c * c; } return s / Math.sqrt(e); };
    let best = -Infinity, at = NEAR; for (let n = NEAR; n <= FAR; n += 4) { const s = score(n, 4); if (s > best) { best = s; at = n; } }
    const mid = at; for (let n = mid - 4; n <= mid + 4; n++) { const s = score(n, 2); if (s > best) { best = s; at = n; } } return at;
  }
  process([input], [out]) {
    const n = out[0].length, k = this.k, [L, R] = this.b, a = input[0], c = input[1] || a, l = out[0], r = out[1] || l;
    for (let i = 0; i < n; i++) { L[this.w + i & MASK] = a ? a[i] : 0; R[this.w + i & MASK] = c ? c[i] : 0; } const end = this.w + n; this.w = end;
    if (!this.mix) { const gap = end - this.r, need = LOOK + BLEND * Math.max(0, k - 1) + n * k + 8; if (k > 1 && gap < need) { this.old = this.r; this.r -= this.jump(-1); this.mix = BLEND; } else if (k < 1 && gap > need + FAR + 600) { this.old = this.r; this.r += this.jump(1); this.mix = BLEND; } }
    for (let i = 0; i < n; i++) {
      let x = this.at(L, this.r), y = this.at(R, this.r); if (this.mix) { const t = --this.mix / BLEND; x = x * (1 - t) + this.at(L, this.old) * t; y = y * (1 - t) + this.at(R, this.old) * t; this.old += k; }
      l[i] = x; if (r !== l) r[i] = y; this.r += k;
    }
    return true;
  }
});
