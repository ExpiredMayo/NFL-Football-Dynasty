/* ============================================================
   theme.js — paint the whole app in a club's colours
   ============================================================ */

import { clamp } from '../core/util.js';

function toRgb(hex) {
  const h = String(hex || '#3b82f6').replace('#', '');
  const s = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const n = parseInt(s, 16);
  if (Number.isNaN(n)) return { r: 59, g: 130, b: 246 };
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function toHex({ r, g, b }) {
  const c = (v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`;
}

function luminance(hex) {
  const { r, g, b } = toRgb(hex);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

function saturation(hex) {
  const { r, g, b } = toRgb(hex);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  if (max === 0) return 0;
  return (max - min) / max;
}

function mix(hex, target, amount) {
  const a = toRgb(hex);
  const b = toRgb(target);
  return toHex({
    r: a.r + (b.r - a.r) * amount,
    g: a.g + (b.g - a.g) * amount,
    b: a.b + (b.b - a.b) * amount,
  });
}

export function lightenColour(hex, amount) { return mix(hex, '#ffffff', amount); }
export function darkenColour(hex, amount) { return mix(hex, '#000000', amount); }

function toHsl(hex) {
  const { r, g, b } = toRgb(hex);
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return { h: 0, s: 0, l };
  const s = d / (1 - Math.abs(2 * l - 1));
  let h;
  if (max === rn) h = ((gn - bn) / d) % 6;
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return { h: (h * 60 + 360) % 360, s, l };
}

function fromHsl({ h, s, l }) {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const hp = h / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  let r = 0, g = 0, b = 0;
  if (hp < 1) { r = c; g = x; }
  else if (hp < 2) { r = x; g = c; }
  else if (hp < 3) { g = c; b = x; }
  else if (hp < 4) { g = x; b = c; }
  else if (hp < 5) { r = x; b = c; }
  else { r = c; b = x; }
  const m = l - c / 2;
  return toHex({ r: (r + m) * 255, g: (g + m) * 255, b: (b + m) * 255 });
}

/**
 * Nudge a colour's lightness until it sits at a usable brightness,
 * keeping its hue and saturation so it still looks like the club.
 */
function tune(hex, targetLum = 0.46) {
  const hsl = toHsl(hex);
  if (hsl.s < 0.04) {
    // near-greys need very little adjustment
    const l = luminance(hex);
    if (l > 0.78) return darkenColour(hex, 0.14);
    if (l < 0.34) return lightenColour(hex, 0.16);
    return hex;
  }
  let { l } = hsl;
  let out = hex;
  let guard = 0;
  while (luminance(out) < targetLum && guard++ < 70 && l < 0.92) {
    l = Math.min(0.92, l + 0.012);
    out = fromHsl({ ...hsl, l });
  }
  guard = 0;
  while (luminance(out) > targetLum + 0.24 && guard++ < 70 && l > 0.05) {
    l = Math.max(0.05, l - 0.012);
    out = fromHsl({ ...hsl, l });
  }
  return out;
}

/** How good a colour is as the UI's accent, on a dark interface. */
function accentScore(hex) {
  const lum = luminance(hex);
  // near-black and near-white make poor accents
  if (lum < 0.10 || lum > 0.93) return -1;
  const sat = saturation(hex);
  // favour saturated, mid-light colours
  const lightFit = 1 - Math.abs(lum - 0.60) / 0.55;
  return sat * 0.62 + clamp(lightFit, 0, 1) * 0.38;
}

/**
 * Build the palette for a club.
 * The primary is kept for hero gradients, and the most usable of the club's
 * colours becomes the accent that paints buttons, navigation and meters.
 */
export function teamPalette(team) {
  const colors = team?.colors ?? {};
  const primary = colors.primary ?? '#1d4ed8';
  const secondary = colors.secondary ?? '#cbd5e1';
  const accent = colors.accent ?? '#f59e0b';

  const lumOf = (c) => luminance(c);
  const satOf = (c) => saturation(c);

  // the club's primary leads when it can carry the interface; very dark
  // teals and cyans would turn neon, so those clubs use their other colours
  const hsl = toHsl(primary);
  const darkTeal = lumOf(primary) < 0.34 && hsl.h >= 165 && hsl.h <= 205;
  const primaryUsable = satOf(primary) >= 0.50
    && lumOf(primary) >= 0.10
    && lumOf(primary) <= 0.93
    && !darkTeal;

  let brand;
  if (primaryUsable) {
    brand = primary;
  } else {
    const candidates = [secondary, accent];
    brand = candidates.reduce((best, c) => (accentScore(c) > accentScore(best) ? c : best), candidates[0]);
    if (accentScore(brand) < 0) brand = '#3b82f6';
  }

  brand = tune(brand, 0.46);
  const lum = luminance(brand);
  const ink = lum > 0.52 ? '#0a1018' : '#ffffff';

  return {
    primary,
    secondary,
    accent,
    brand,
    brandInk: ink,
    brandDark: tune(darkenColour(brand, 0.36), 0.28),
    brandSoft: mix(brand, '#0a1018', 0.82),
    glow: mix(brand, primary, 0.45),
  };
}

/** Paint (or clear) the document palette. */
export function applyTeamTheme(team) {
  const root = document.documentElement;
  if (!root) return;
  if (!team) {
    for (const key of ['--team-1', '--team-2', '--team-3', '--brand', '--brand-2',
      '--brand-ink', '--brand-soft', '--accent', '--accent-2']) {
      root.style.removeProperty(key);
    }
    return;
  }
  const p = teamPalette(team);
  root.style.setProperty('--team-1', p.primary);
  root.style.setProperty('--team-2', p.secondary);
  root.style.setProperty('--team-3', p.accent);
  root.style.setProperty('--brand', p.brand);
  root.style.setProperty('--brand-2', p.brandDark);
  root.style.setProperty('--brand-ink', p.brandInk);
  root.style.setProperty('--brand-soft', p.brandSoft);
  root.style.setProperty('--accent', p.brand);
  root.style.setProperty('--accent-2', p.brandDark);
}

/** Inline style string carrying the same palette. */
export function themeVars(team) {
  if (!team) return '';
  const p = teamPalette(team);
  return [
    `--team-1:${p.primary}`, `--team-2:${p.secondary}`, `--team-3:${p.accent}`,
    `--brand:${p.brand}`, `--brand-2:${p.brandDark}`, `--brand-ink:${p.brandInk}`,
    `--brand-soft:${p.brandSoft}`,
    `--accent:${p.brand}`, `--accent-2:${p.brandDark}`,
  ].join(';');
}
