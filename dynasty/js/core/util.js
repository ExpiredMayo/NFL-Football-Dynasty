/* ============================================================
   util.js — shared helpers: formatting, DOM, math
   ============================================================ */

export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const sum = (arr, fn = (x) => x) => arr.reduce((a, b) => a + fn(b), 0);
export const avg = (arr, fn = (x) => x) => (arr.length ? sum(arr, fn) / arr.length : 0);
export const round = (v, d = 0) => {
  const m = Math.pow(10, d);
  return Math.round(v * m) / m;
};

export function uid(prefix = 'id') {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}${Date.now().toString(36).slice(-4)}`;
}

/* ---------- number / money formatting ---------- */

export function money(n, opts = {}) {
  const { sign = false, decimals = 1, suffix = true } = opts;
  const neg = n < 0;
  const abs = Math.abs(n);
  let s;
  if (suffix && abs >= 1_000_000) s = `$${round(abs / 1_000_000, decimals)}M`;
  else if (suffix && abs >= 1000) s = `$${round(abs / 1000, 0)}K`;
  else s = `$${abs.toLocaleString('en-US')}`;
  if (neg) return `-${s}`;
  return sign ? `+${s}` : s;
}

export function moneyFull(n) {
  return `${n < 0 ? '-' : ''}$${Math.abs(Math.round(n)).toLocaleString('en-US')}`;
}

export function num(n, d = 0) {
  return Number(n).toLocaleString('en-US', {
    minimumFractionDigits: d, maximumFractionDigits: d,
  });
}

export function pct(n, d = 1) {
  return `${round(n * 100, d)}%`;
}

export function ordinal(n) {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

export function recordStr(w, l, t = 0) {
  return t > 0 ? `${w}-${l}-${t}` : `${w}-${l}`;
}

export function winPct(w, l, t = 0) {
  const g = w + l + t;
  if (!g) return 0;
  return (w + t * 0.5) / g;
}

/** 95 -> "95" ; 4.25 -> "4.2" */
export function shortNum(n, d = 1) {
  if (Number.isInteger(n)) return String(n);
  return round(n, d).toFixed(d);
}

export function timeLeft(seconds) {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

/* ---------- DOM ---------- */

export function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Build an HTML string from a tagged template, escaping interpolations by default.
 *  Use raw() to inject trusted HTML. */
export function html(strings, ...vals) {
  let out = '';
  strings.forEach((s, i) => {
    out += s;
    if (i < vals.length) {
      const v = vals[i];
      if (v == null || v === false) return;
      if (Array.isArray(v)) out += v.map((x) => (x && x.__raw ? x.value : esc(x))).join('');
      else if (v && v.__raw) out += v.value;
      else out += esc(v);
    }
  });
  return { __raw: true, value: out, toString() { return out; } };
}

export function raw(str) {
  return { __raw: true, value: String(str ?? ''), toString() { return String(str ?? ''); } };
}

export function toStr(v) {
  if (v == null || v === false) return '';
  if (v && v.__raw) return v.value;
  if (Array.isArray(v)) return v.map(toStr).join('');
  return esc(v);
}

export function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') node.className = v;
    else if (k === 'html') node.innerHTML = toStr(v);
    else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2).toLowerCase(), v);
    else if (v != null) node.setAttribute(k, v);
  }
  for (const c of [].concat(children)) {
    if (c == null) continue;
    node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
  }
  return node;
}

/* ---------- array / object helpers ---------- */

export function groupBy(arr, keyFn) {
  const map = new Map();
  for (const item of arr) {
    const k = keyFn(item);
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(item);
  }
  return map;
}

export function sortBy(arr, fn, dir = 'desc') {
  return arr.slice().sort((a, b) => {
    const va = fn(a), vb = fn(b);
    if (va === vb) return 0;
    return dir === 'desc' ? (vb > va ? 1 : -1) : (va > vb ? 1 : -1);
  });
}

export function unique(arr) { return [...new Set(arr)]; }

export function deepClone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

/** deterministic hash-> 0..1 from a string, useful for stable pseudo randomness */
export function hash01(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0;
  }
  return (h >>> 8) / 16777216;
}

export function initials(name) {
  return name.split(/\s+/).filter(Boolean).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
}

export function titleCase(s) {
  return s.replace(/\b\w/g, (c) => c.toUpperCase());
}
