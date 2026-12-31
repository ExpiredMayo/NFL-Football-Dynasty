/* ============================================================
   rng.js — deterministic pseudo-random number generation
   ============================================================ */

/** Mulberry32 PRNG factory. Returns a function producing [0,1). */
export function makeRng(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A small stateful RNG object with convenience methods. */
export class RNG {
  constructor(seed) {
    this._next = makeRng(seed);
  }
  /** float in [0,1) */
  next() { return this._next(); }
  /** float in [min,max) */
  f(min, max) { return min + this._next() * (max - min); }
  /** integer in [min,max] inclusive */
  i(min, max) { return Math.floor(this._next() * (max - min + 1)) + min; }
  /** boolean with probability p */
  b(p) { return this._next() < p; }
  /** pick one item */
  pick(arr) { return arr[Math.floor(this._next() * arr.length)]; }
  /** pick n distinct items */
  sample(arr, n) {
    const copy = arr.slice();
    const out = [];
    n = Math.min(n, copy.length);
    for (let k = 0; k < n; k++) {
      const j = Math.floor(this._next() * copy.length);
      out.push(copy[j]);
      copy.splice(j, 1);
    }
    return out;
  }
  /** weighted pick: items + weight accessor */
  weighted(items, weightFn) {
    let total = 0;
    for (const it of items) total += weightFn(it);
    if (total <= 0) return this.pick(items);
    let r = this._next() * total;
    for (const it of items) {
      r -= weightFn(it);
      if (r <= 0) return it;
    }
    return items[items.length - 1];
  }
  /** shuffle in place, returns array */
  shuffle(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(this._next() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }
  /** approximately normal via sum of uniforms */
  normal(mean = 0, sd = 1) {
    let s = 0;
    for (let k = 0; k < 6; k++) s += this._next();
    return mean + (s / 6 - 0.5) * Math.sqrt(12 / 6) * sd * 1.6;
  }
  /** integer-ish normal clamped */
  normalInt(mean, sd, min, max) {
    return Math.max(min, Math.min(max, Math.round(this.normal(mean, sd))));
  }
}

/** Derive an integer seed from a string. */
export function hashSeed(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}
