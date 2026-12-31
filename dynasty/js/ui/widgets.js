/* ============================================================
   widgets.js — reusable visual components
   ============================================================ */

import { icon } from './icons.js';
import { esc, raw, money, moneyFull, num, round, clamp, ordinal, recordStr, winPct, shortNum } from '../core/util.js';
import { POS_CLASS, POSITIONS, attrsFor } from '../data/positions.js';
import { ratingTier, heightStr, posLabel, ageExpLabel } from '../core/player.js';
import { PERSONALITY_MAP, displayDevTrait } from '../core/player.js';
import { generatedFace } from './faces.js';
import { customLogoSvg } from '../data/customTeams.js';

/** The NFL shield artwork for the league's official screens. */
export function nflShield(cls = '') {
  return `<img class="nfl-logo${cls ? ` ${esc(cls)}` : ''}" src="assets/images/IMG_0212.PNG" alt="NFL" decoding="async">`;
}

/* ============================================================
   TEAM LOGOS — procedurally drawn SVG marks
   ============================================================ */

const LOGO_SHAPES = {
  shield: (c) => `<path d="M50 6 16 18v28c0 22 15 40 34 48 19-8 34-26 34-48V18z" fill="${c.p}" stroke="${c.a}" stroke-width="2.5"/>
    <path d="M50 22v50M30 40h40" stroke="${c.s}" stroke-width="7" stroke-linecap="round" opacity=".85"/>`,
  star: (c) => `<circle cx="50" cy="50" r="42" fill="${c.p}" stroke="${c.a}" stroke-width="2.5"/>
    <path d="M50 18l9.2 18.7 20.6 3-14.9 14.5 3.5 20.5L50 65.4 31.6 74.7l3.5-20.5L20.2 39.7l20.6-3z" fill="${c.s}"/>`,
  bolt: (c) => `<circle cx="50" cy="50" r="42" fill="${c.p}" stroke="${c.a}" stroke-width="2.5"/>
    <path d="M54 14 30 56h16l-4 30 28-44H52z" fill="${c.s}" stroke="${c.a}" stroke-width="1.5" stroke-linejoin="round"/>`,
  wing: (c) => `<path d="M50 8 12 30v22l38 22 38-22V30z" fill="${c.p}" stroke="${c.a}" stroke-width="2.5"/>
    <path d="M50 30c-8 10-14 18-14 26s6 14 14 14 14-6 14-14-6-16-14-26z" fill="${c.s}"/>`,
  bull: (c) => `<circle cx="50" cy="50" r="42" fill="${c.p}" stroke="${c.a}" stroke-width="2.5"/>
    <path d="M26 30c8-6 14-4 16 4M74 30c-8-6-14-4-16 4" stroke="${c.s}" stroke-width="5" fill="none" stroke-linecap="round"/>
    <path d="M36 50c0-8 6-14 14-14s14 6 14 14v10c0 8-6 14-14 14s-14-6-14-14z" fill="${c.s}"/>
    <circle cx="43" cy="50" r="2.6" fill="${c.p}"/><circle cx="57" cy="50" r="2.6" fill="${c.p}"/>`,
  wolf: (c) => `<path d="M50 6 8 26l8 44 34 24 34-24 8-44z" fill="${c.p}" stroke="${c.a}" stroke-width="2.5"/>
    <path d="M34 40l6-12 4 12M66 40l-6-12-4 12" stroke="${c.s}" stroke-width="4" fill="none" stroke-linecap="round"/>
    <path d="M38 58c4 6 8 8 12 8s8-2 12-8" stroke="${c.s}" stroke-width="4" fill="none" stroke-linecap="round"/>`,
  lion: (c) => `<circle cx="50" cy="50" r="42" fill="${c.p}" stroke="${c.a}" stroke-width="2.5"/>
    <circle cx="50" cy="50" r="26" fill="${c.s}" opacity=".28"/>
    <path d="M50 26c-14 0-22 10-22 24s10 24 22 24 22-10 22-24-8-24-22-24z" fill="${c.s}"/>
    <circle cx="42" cy="48" r="3" fill="${c.p}"/><circle cx="58" cy="48" r="3" fill="${c.p}"/>`,
  falcon: (c) => `<path d="M50 6 14 24v24c0 22 16 40 36 46 20-6 36-24 36-46V24z" fill="${c.p}" stroke="${c.a}" stroke-width="2.5"/>
    <path d="M30 40l20 8-20 8M70 40l-20 8 20 8" stroke="${c.s}" stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`,
  anvil: (c) => `<rect x="8" y="12" width="84" height="76" rx="12" fill="${c.p}" stroke="${c.a}" stroke-width="2.5"/>
    <path d="M26 40h48v10c0 10-8 18-18 18H44c-10 0-18-8-18-18z" fill="${c.s}"/>
    <path d="M34 72h32" stroke="${c.s}" stroke-width="6" stroke-linecap="round"/>`,
  hammer: (c) => `<circle cx="50" cy="50" r="42" fill="${c.p}" stroke="${c.a}" stroke-width="2.5"/>
    <path d="M34 34h32v14H34z" fill="${c.s}"/><path d="M46 48h8v32h-8z" fill="${c.s}"/>`,
  flame: (c) => `<circle cx="50" cy="50" r="42" fill="${c.p}" stroke="${c.a}" stroke-width="2.5"/>
    <path d="M50 16c8 14 20 22 20 38a20 20 0 0 1-40 0c0-8 4-14 8-20 0 6 4 10 8 10 2-12-4-20 4-28z" fill="${c.s}"/>`,
  wave: (c) => `<circle cx="50" cy="50" r="42" fill="${c.p}" stroke="${c.a}" stroke-width="2.5"/>
    <path d="M18 46c10-10 20-10 30 0s20 10 30 0M18 62c10-10 20-10 30 0s20 10 30 0"
      stroke="${c.s}" stroke-width="5" fill="none" stroke-linecap="round"/>`,
  arrow: (c) => `<path d="M50 6 92 50 50 94 8 50z" fill="${c.p}" stroke="${c.a}" stroke-width="2.5"/>
    <path d="M50 24 74 50 50 76 26 50z" fill="${c.s}"/>`,
  tri: (c) => `<path d="M50 6 94 34v32L50 94 6 66V34z" fill="${c.p}" stroke="${c.a}" stroke-width="2.5"/>
    <path d="M50 26v48M34 42h32" stroke="${c.s}" stroke-width="6" stroke-linecap="round"/>`,
  helm: (c) => `<path d="M50 6c-22 0-40 18-40 40v24l16 24h48l16-24V46c0-22-18-40-40-40z" fill="${c.p}" stroke="${c.a}" stroke-width="2.5"/>
    <path d="M50 22v44M22 50h56" stroke="${c.s}" stroke-width="7" stroke-linecap="round" opacity=".9"/>`,
  crest: (c) => `<path d="M8 14h84v40c0 26-42 40-42 40S8 80 8 54z" fill="${c.p}" stroke="${c.a}" stroke-width="2.5"/>
    <path d="M50 26l7 14 15 2-11 11 3 15-14-7-14 7 3-15-11-11 15-2z" fill="${c.s}"/>`,
  eagle: (c) => `<circle cx="50" cy="50" r="42" fill="${c.p}" stroke="${c.a}" stroke-width="2.5"/>
    <path d="M22 44c12-6 22-6 28 4 6-10 16-10 28-4-8 6-12 14-12 22 0 10-8 18-16 18s-16-8-16-18c0-8-4-16-12-22z" fill="${c.s}"/>`,
  knight: (c) => `<path d="M50 6 18 20v28c0 22 14 38 32 46 18-8 32-24 32-46V20z" fill="${c.p}" stroke="${c.a}" stroke-width="2.5"/>
    <path d="M50 22v34M38 34l12-12 12 12" stroke="${c.s}" stroke-width="6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`,
  phoenix: (c) => `<circle cx="50" cy="50" r="42" fill="${c.p}" stroke="${c.a}" stroke-width="2.5"/>
    <path d="M50 20c6 10 6 18 0 26-6-8-6-16 0-26zM32 40c10 2 16 8 18 16-10-2-16-8-18-16zM68 40c-10 2-16 8-18 16 10-2 16-8 18-16z" fill="${c.s}"/>
    <path d="M40 68c6 8 14 10 20 4" stroke="${c.s}" stroke-width="4" fill="none" stroke-linecap="round"/>`,
  serpent: (c) => `<circle cx="50" cy="50" r="42" fill="${c.p}" stroke="${c.a}" stroke-width="2.5"/>
    <path d="M28 70c0-24 12-32 24-32s22 8 22 20-10 18-20 18" stroke="${c.s}" stroke-width="7" fill="none" stroke-linecap="round"/>`,
  blade: (c) => `<path d="M50 6 86 34 74 86H26L14 34z" fill="${c.p}" stroke="${c.a}" stroke-width="2.5"/>
    <path d="M50 18v56M38 34l12-16 12 16" stroke="${c.s}" stroke-width="5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`,
  tower: (c) => `<rect x="12" y="10" width="76" height="80" rx="10" fill="${c.p}" stroke="${c.a}" stroke-width="2.5"/>
    <path d="M32 30h36v14H32zM32 54h36v14H32z" fill="${c.s}"/>`,
  bison: (c) => `<circle cx="50" cy="50" r="42" fill="${c.p}" stroke="${c.a}" stroke-width="2.5"/>
    <path d="M30 36c0-8 6-12 12-10M70 36c0-8-6-12-12-10" stroke="${c.s}" stroke-width="5" fill="none" stroke-linecap="round"/>
    <path d="M40 44h20v14c0 8-4 14-10 18-6-4-10-10-10-18z" fill="${c.s}"/>`,
  fleur: (c) => `<path d="M50 6 14 22c0 36 12 58 36 68 24-10 36-32 36-68z" fill="${c.p}" stroke="${c.a}" stroke-width="2.5"/>
    <path d="M50 24c-6 10-14 16-14 26 0 8 6 14 14 14s14-6 14-14c0-10-8-16-14-26z" fill="${c.s}"/>`,
  skull: (c) => `<circle cx="50" cy="50" r="42" fill="${c.p}" stroke="${c.a}" stroke-width="2.5"/>
    <path d="M34 40c0-10 7-16 16-16s16 6 16 16v18l-8 8H42l-8-8z" fill="${c.s}"/>
    <circle cx="43" cy="46" r="4" fill="${c.p}"/><circle cx="57" cy="46" r="4" fill="${c.p}"/>`,
  panther: (c) => `<circle cx="50" cy="50" r="42" fill="${c.p}" stroke="${c.a}" stroke-width="2.5"/>
    <path d="M50 26c-14 0-24 10-24 24s10 24 24 24 24-10 24-24-10-24-24-24z" fill="${c.s}"/>
    <circle cx="42" cy="48" r="3.4" fill="${c.p}"/><circle cx="58" cy="48" r="3.4" fill="${c.p}"/>`,
  pick: (c) => `<path d="M50 6 94 28v44L50 94 6 72V28z" fill="${c.p}" stroke="${c.a}" stroke-width="2.5"/>
    <path d="M50 24v30M38 34h24M22 62h56" stroke="${c.s}" stroke-width="5" stroke-linecap="round"/>`,
  ram: (c) => `<circle cx="50" cy="50" r="42" fill="${c.p}" stroke="${c.a}" stroke-width="2.5"/>
    <path d="M34 38c-8 0-14 6-14 14s6 14 14 14M66 38c8 0 14 6 14 14s-6 14-14 14" stroke="${c.s}" stroke-width="5" fill="none"/>
    <path d="M40 40h20v18c0 8-4 14-10 18-6-4-10-10-10-18z" fill="${c.s}"/>`,
  bird: (c) => `<circle cx="50" cy="50" r="42" fill="${c.p}" stroke="${c.a}" stroke-width="2.5"/>
    <path d="M50 26 26 58h48z" fill="${c.s}"/><path d="M50 58v22" stroke="${c.s}" stroke-width="5"/>`,
  charge: (c) => `<circle cx="50" cy="50" r="42" fill="${c.p}" stroke="${c.a}" stroke-width="2.5"/>
    <path d="M36 30c0 14-6 20-6 30a20 20 0 1 0 40 0c0-10-6-16-6-30" fill="none" stroke="${c.s}" stroke-width="6" stroke-linecap="round"/>`,
  dolphin: (c) => `<circle cx="50" cy="50" r="42" fill="${c.p}" stroke="${c.a}" stroke-width="2.5"/>
    <path d="M24 60c10-20 26-26 42-22-4 6-6 12-4 18-8-2-14 2-18 10z" fill="${c.s}"/>
    <path d="M60 44c4-6 8-8 12-6" stroke="${c.s}" stroke-width="4" fill="none" stroke-linecap="round"/>`,
  raven: (c) => `<circle cx="50" cy="50" r="42" fill="${c.p}" stroke="${c.a}" stroke-width="2.5"/>
    <path d="M28 44c8-12 22-16 34-12-2 4-2 8 0 12-8 0-14 4-18 10-4 4-10 4-16-10z" fill="${c.s}"/>`,
  tiger: (c) => `<circle cx="50" cy="50" r="42" fill="${c.p}" stroke="${c.a}" stroke-width="2.5"/>
    <path d="M32 32c4 4 4 8 0 12M68 32c-4 4-4 8 0 12M50 30v12" stroke="${c.s}" stroke-width="4" stroke-linecap="round"/>
    <circle cx="50" cy="58" r="18" fill="${c.s}"/>`,
  elm: (c) => `<circle cx="50" cy="50" r="42" fill="${c.p}" stroke="${c.a}" stroke-width="2.5"/>
    <path d="M50 22c-10 8-16 18-16 28 0 10 8 20 16 20s16-10 16-20c0-10-6-20-16-28z" fill="${c.s}"/>
    <path d="M50 70v14" stroke="${c.s}" stroke-width="6" stroke-linecap="round"/>`,
  horseshoe: (c) => `<circle cx="50" cy="50" r="42" fill="${c.p}" stroke="${c.a}" stroke-width="2.5"/>
    <path d="M40 26c-10 8-14 20-10 32 4 12 14 18 20 18s16-6 20-18c4-12 0-24-10-32"
      fill="none" stroke="${c.s}" stroke-width="6" stroke-linecap="round"/>`,
  jaguar: (c) => `<circle cx="50" cy="50" r="42" fill="${c.p}" stroke="${c.a}" stroke-width="2.5"/>
    <path d="M30 34l8 8M70 34l-8 8" stroke="${c.s}" stroke-width="4" stroke-linecap="round"/>
    <ellipse cx="50" cy="56" rx="17" ry="14" fill="${c.s}"/>
    <circle cx="44" cy="52" r="2.6" fill="${c.p}"/><circle cx="56" cy="52" r="2.6" fill="${c.p}"/>`,
  mustang: (c) => `<path d="M50 6 90 26v48L50 94 10 74V26z" fill="${c.p}" stroke="${c.a}" stroke-width="2.5"/>
    <path d="M38 40c6-8 18-8 24 0M34 56h32M50 40v24" stroke="${c.s}" stroke-width="5" fill="none" stroke-linecap="round"/>`,
  pirate: (c) => `<circle cx="50" cy="50" r="42" fill="${c.p}" stroke="${c.a}" stroke-width="2.5"/>
    <path d="M36 32l14 12M64 32L50 44" stroke="${c.s}" stroke-width="5" stroke-linecap="round"/>
    <path d="M34 60c6 8 10 10 16 10s10-2 16-10" stroke="${c.s}" stroke-width="5" fill="none" stroke-linecap="round"/>`,
};

const LOGO_FALLBACK = 'shield';

/** Render a club's official mark, with a drawn fallback if the file is missing. */
export function teamLogo(team, size = 'md') {
  const cls = `logo-badge ${size === 'md' ? '' : size}`.trim();
  const slug = String(team.abbr ?? '').toUpperCase();
  const logo = String(team.logo ?? '');
  const pack = customLogoSvg(logo);
  if (pack) {
    return `<span class="${cls}">
      <svg class="logo-fallback" viewBox="0 0 256 256" aria-hidden="true" style="display:block">${pack}</svg>
      <span class="sr-only">${esc(team.abbr)}</span>
    </span>`;
  }
  const src = /^(assets\/|data:|https?:\/\/)/.test(logo) ? logo : `assets/logos/${slug}.png`;
  return `<span class="${cls}">
    <img class="logo-img" src="${esc(src)}" alt=""
      decoding="async"
      onerror="this.style.display='none';var f=this.nextElementSibling;if(f)f.style.display='block'">
    <svg class="logo-fallback" viewBox="0 0 100 100" aria-hidden="true" style="display:none">${drawnMark(team)}</svg>
    <span class="sr-only">${esc(team.abbr)}</span>
  </span>`;
}

/** Full standalone SVG markup for a template logo, used outside the page. */
export function logoSvgMarkup(logo, colors) {
  const pack = customLogoSvg(logo);
  if (pack) {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 256 256">${pack}</svg>`;
  }
  const tpl = LOGO_SHAPES[logo] ? logo : LOGO_FALLBACK;
  const c = {
    p: colors?.primary ?? '#1d4ed8',
    s: colors?.secondary ?? '#cbd5e1',
    a: colors?.accent ?? '#93c5fd',
  };
  return `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 100 100">${LOGO_SHAPES[tpl](c)}</svg>`;
}

/** The drawn mark for a club, used if its logo file is missing. */
function drawnMark(team) {
  const tpl = LOGO_SHAPES[team.logo] ? team.logo : LOGO_FALLBACK;
  const c = {
    p: team.colors?.primary ?? '#1d4ed8',
    s: team.colors?.secondary ?? '#cbd5e1',
    a: team.colors?.accent ?? '#93c5fd',
  };
  return LOGO_SHAPES[tpl](c);
}

/** Club logo for an explicit abbreviation (used by custom teams). */
export function logoForAbbr(abbr, { logo, colors }, size = 'md') {
  const slug = String(abbr ?? '').toUpperCase();
  const cls = `logo-badge ${size === 'md' ? '' : size}`.trim();
  if (customLogoSvg(logo)) return teamLogo({ abbr, logo, colors }, size);
  if (/^(assets\/|data:|https?:\/\/)/.test(String(logo ?? ''))) return teamLogo({ abbr, logo, colors }, size);
  if (!TEAM_TEMPLATES_SLUGS.has(slug)) {
    return `<span class="${cls}">
      <svg class="logo-fallback" viewBox="0 0 100 100" aria-hidden="true">${drawnMark({ logo, colors })}</svg>
      <span class="sr-only">${esc(abbr)}</span>
    </span>`;
  }
  return teamLogo({ abbr, logo, colors }, size);
}

const TEAM_TEMPLATES_SLUGS = new Set([
  'ARI', 'ATL', 'BAL', 'BUF', 'CAR', 'CHI', 'CIN', 'CLE', 'DAL', 'DEN', 'DET', 'GB',
  'HOU', 'IND', 'JAX', 'KC', 'LA', 'LAC', 'LV', 'MIA', 'MIN', 'NE', 'NO', 'NYG',
  'NYJ', 'PHI', 'PIT', 'SEA', 'SF', 'TB', 'TEN', 'WAS',
]);

/** Championship count: titles won in this save plus the club's history. */
export function titleCount(team) {
  return (team?.history?.legacyTitles ?? 0) + (team?.history?.titles?.length ?? 0);
}

/** Render a custom logo from colours + template. */
export function customLogo({ colors, logo }, size = 'md') {
  return teamLogo({ logo, colors, abbr: 'NEW' }, size);
}

function shade(hex, amt) {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((x) => x + x).join('') : h, 16);
  let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  r = Math.round(clamp(r + 255 * amt, 0, 255));
  g = Math.round(clamp(g + 255 * amt, 0, 255));
  b = Math.round(clamp(b + 255 * amt, 0, 255));
  return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
}

export function lighten(hex, amt) { return shade(hex, Math.abs(amt)); }
export function darken(hex, amt) { return shade(hex, -Math.abs(amt)); }

/* ============================================================
   UNIFORMS
   ============================================================ */

/** Render a jersey SVG. kind: home|away|alt ; number: jersey number or null */
export function uniformSvg(colors, kind = 'home', template = 'classic', number = null, kit = null) {
  const p = kit?.base ?? (kind === 'home' ? colors.primary : kind === 'away' ? colors.secondary : colors.accent);
  const s = kit?.trim ?? (kind === 'home' ? colors.secondary : colors.primary);
  const a = colors.accent;
  const numColor = kit?.number ?? (contrastOn(p) === '#ffffff' ? '#ffffff' : '#0b1220');
  const stripes = {
    classic: `<path d="M34 26h8v48h-8zM58 26h8v48h-8z" fill="${s}" opacity=".9"/>`,
    modern: `<path d="M28 44h44v14H28z" fill="${s}"/>`,
    shoulder: `<path d="M24 30c10 8 14 16 14 20H24zM76 30c-10 8-14 16-14 20h14z" fill="${s}"/>`,
    sash: `<path d="M28 24 72 74l-10 8-44-50z" fill="${s}" opacity=".92"/>`,
    minimal: `<path d="M34 24v52" stroke="${s}" stroke-width="4"/>`,
    gradient: `<defs><linearGradient id="ug" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${s}" stop-opacity=".9"/><stop offset="1" stop-color="${a}" stop-opacity=".35"/>
      </linearGradient></defs><rect x="24" y="24" width="52" height="52" fill="url(#ug)"/>`,
  }[template] ?? '';

  return `<svg viewBox="0 0 100 120" aria-hidden="true" style="width:100%;height:100%">
    <path d="M36 12 22 20c-2 1-3 3-2 5l6 12 6-3v54a4 4 0 0 0 4 4h28a4 4 0 0 0 4-4V34l6 3 6-12c1-2 0-4-2-5L64 12c-2 4-6 6-14 6s-12-2-14-6z"
      fill="${p}" stroke="rgba(0,0,0,.35)" stroke-width="1.6"/>
    <path d="M36 12c2 4 6 6 14 6s12-2 14-6" fill="none" stroke="${s}" stroke-width="3"/>
    ${stripes}
    ${number == null ? '' : `<text x="50" y="66" text-anchor="middle" font-family="ui-monospace,monospace" font-size="24"
      font-weight="700" fill="${numColor}" opacity=".92">${number}</text>`}
  </svg>`;
}

export function helmetSvg(colors, style = 'gloss') {
  const p = colors.primary;
  const s = colors.secondary;
  const stripe = style === 'stripe' ? `<path d="M30 26c8-10 32-10 40 0" stroke="${s}" stroke-width="5" fill="none"/>` : '';
  const gloss = style === 'gloss'
    ? `<ellipse cx="40" cy="30" rx="18" ry="10" fill="#fff" opacity=".18"/>`
    : style === 'metal'
      ? `<ellipse cx="40" cy="30" rx="20" ry="11" fill="#fff" opacity=".26"/><ellipse cx="62" cy="50" rx="14" ry="8" fill="#fff" opacity=".08"/>`
      : '';

  return `<svg viewBox="0 0 100 100" aria-hidden="true" style="width:100%;height:100%">
    <path d="M50 12c-20 0-34 14-34 34v14c0 10 8 18 18 18h32c10 0 18-8 18-18V46c0-20-14-34-34-34z"
      fill="${p}" stroke="rgba(0,0,0,.4)" stroke-width="2"/>
    ${gloss}
    ${stripe}
    <path d="M28 52h20v14H28z" fill="${s}" opacity=".9"/>
    <path d="M20 60c0 10 8 18 18 18h4" stroke="${s}" stroke-width="3" fill="none"/>
    <path d="M34 76v8M62 76v8" stroke="rgba(0,0,0,.5)" stroke-width="4" stroke-linecap="round"/>
  </svg>`;
}

export function contrastOn(hex) {
  const h = String(hex || '#000').replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((x) => x + x).join('') : h, 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum > 0.62 ? '#0b1220' : '#ffffff';
}

/* ============================================================
   RATINGS & BADGES
   ============================================================ */

export function rating(v, size = '') {
  const tier = ratingTier(Math.round(v ?? 0));
  return `<span class="rating r-${tier} ${size}">${Math.round(v ?? 0)}</span>`;
}

export function posBadge(pos) {
  const cls = POS_CLASS[pos] ?? 'st';
  return `<span class="pos-badge ${cls}">${esc(pos)}</span>`;
}

/* ============================================================
   POSITION FILTER — one control for every list of players
   ============================================================ */

const POS_GROUPS = [
  { id: 'OFF', label: 'All offense', positions: ['QB', 'RB', 'FB', 'WR', 'TE', 'LT', 'LG', 'C', 'RG', 'RT'] },
  { id: 'DEF', label: 'All defense', positions: ['DE', 'DT', 'OLB', 'ILB', 'CB', 'FS', 'SS'] },
  { id: 'ST', label: 'All special teams', positions: ['K', 'P', 'LS'] },
];

/**
 * Does a position pass a filter value? The value is 'ALL', a group ('OFF',
 * 'DEF', 'ST'), a unit ('OL', 'DL', 'LB', 'DB') or one position ('QB').
 */
export function matchPos(pos, filter) {
  const f = filter ?? 'ALL';
  if (f === 'ALL') return true;
  const meta = POSITIONS[pos];
  if (!meta) return false;
  if (f === 'OFF' || f === 'DEF' || f === 'ST') return meta.group === f;
  if (f === 'OL') return meta.slot === 'OL';
  if (f === 'DL') return meta.slot === 'DL';
  if (f === 'LB') return meta.slot === 'LB';
  if (f === 'DB') return meta.slot === 'DB';
  return pos === f;
}

/** A compact position filter select, shared by every roster list. */
export function positionFilter(current, action = 'pos-filter', scope = '') {
  const value = current ?? 'ALL';
  const opt = (id, label) => `<option value="${esc(id)}" ${value === id ? 'selected' : ''}>${esc(label)}</option>`;
  const unit = (label, ids) => `<optgroup label="${esc(label)}">
    ${ids.map((pos) => opt(pos, `${pos} · ${POSITIONS[pos]?.name ?? pos}`)).join('')}
  </optgroup>`;
  const units = [['OL', 'Offensive line'], ['DL', 'Defensive line'], ['LB', 'Linebackers'], ['DB', 'Secondary']];
  return `<select class="select" style="max-width:195px" data-action="${esc(action)}"${scope ? ` data-scope="${esc(scope)}"` : ''} aria-label="Filter by position">
    ${opt('ALL', 'All positions')}
    ${POS_GROUPS.map((g) => opt(g.id, g.label)).join('')}
    ${units.map(([id, label]) => opt(id, label)).join('')}
    ${unit('Offense', ['QB', 'RB', 'FB', 'WR', 'TE', 'LT', 'LG', 'C', 'RG', 'RT'])}
    ${unit('Defense', ['DE', 'DT', 'OLB', 'ILB', 'CB', 'FS', 'SS'])}
    ${unit('Special Teams', ['K', 'P', 'LS'])}
  </select>`;
}

export function confBadge(conf) {
  const abbr = conf === 'NFC' ? 'NFC' : 'AFC';
  const cls = conf === 'NFC' ? 'info' : 'warn';
  return `<span class="chip ${cls}">${abbr}</span>`;
}

export function tierChip(tier) {
  const map = {
    elite: ['gold', 'Elite'], great: ['good', 'Great'], good: ['info', 'Good'],
    avg: ['', 'Solid'], low: ['', 'Depth'], poor: ['bad', 'Developmental'],
  };
  const [cls, label] = map[tier] ?? ['', tier];
  return `<span class="chip ${cls}">${label}</span>`;
}

/**
 * Ask the NFL image CDN for a right-sized portrait instead of the full
 * 300 KB original. External URLs are left untouched.
 */
export function fastHeadshot(url, size = 128) {
  const s = String(url ?? '');
  if (!/^https?:\/\//.test(s) || !/static\.www\.nfl\.com\/image\//.test(s)) return s;
  if (/(?:^|[\/,])w_\d+/.test(s)) return s;
  const px = Math.max(48, Math.round(Number(size) || 128));
  return s.replace(/\/image\/(upload|private)\/([^/]+)\//, (m, kind, tx) => {
    if (!/_/.test(tx)) return m;
    return `/image/${kind}/${tx},w_${px},h_${px},c_fill/`;
  });
}

/** The photograph a player is shown with — his own, or an illustrated face. */
export function playerPhoto(player, team, size = 128) {
  if (!player) return null;
  if (player.headshot) return fastHeadshot(player.headshot, size);
  return generatedFace(player, team);
}

/** Background gradient for a player's development trait. */
const DEV_BG = {
  xfactor: ['#ef4444', '#5b0b0b', '#ffffff'],
  superstar: ['#f5b301', '#6b4300', '#1a1100'],
  star: ['#e2e8f0', '#64748b', '#0b1220'],
  base: ['#c98a5b', '#4a2c17', '#ffffff'],
  hidden: ['#2c4a6e', '#0b172a', '#ffffff'],
};

export function devTraitBackground(player) {
  const d = displayDevTrait(player);
  const colors = DEV_BG[d.id] ?? DEV_BG.base;
  return {
    id: d.id,
    label: d.label,
    color: colors[0],
    ink: colors[2],
    gradient: `linear-gradient(158deg, ${colors[0]}, ${colors[1]})`,
  };
}

/** Player avatar — real headshot or generated face when available, otherwise initials on the trait tile. */
export function playerAvatar(player, team, size = '') {
  const c = team?.colors ?? { primary: '#1e293b', secondary: '#94a3b8' };
  const shotSize = size === 'dpr' ? 320 : size === 'lg' ? 200 : 128;
  const photo = playerPhoto(player, team, shotSize);
  const hasShot = !!photo;
  // the tile behind every headshot carries the player's development trait
  const trait = devTraitBackground(player);
  const bg = trait.gradient;
  const ink = trait.ink;
  const init = `${(player.firstName ?? '?')[0]}${(player.lastName ?? '?')[0]}`;
  const cls = size ? `prc-avatar ${size}` : 'prc-avatar';
  const border = c.primary && !hasShot ? c.primary : trait.color;
  const shot = hasShot
    ? `<img class="player-shot" src="${esc(photo)}" alt="" decoding="async" loading="lazy"
         referrerpolicy="no-referrer"
         onload="this.classList.add('is-loaded')"
         onerror="if(this.previousElementSibling)this.previousElementSibling.style.display='';this.remove()">`
    : '';
  return `<span class="${cls}" data-dev="${esc(trait.id)}" style="background:${bg};border-color:${border}88;color:${ink}">
    <span class="avatar-initials"${hasShot ? ' style="display:none"' : ''}>${esc(init)}</span>
    ${shot}
  </span>`;
}

/* ============================================================
   SMALL CARDS
   ============================================================ */

export function statTile(label, value, foot = '', cls = '') {
  return `<div class="tile ${cls}">
    <div class="t-label">${esc(label)}</div>
    <div class="t-value">${value}</div>
    ${foot ? `<div class="t-foot">${foot}</div>` : ''}
  </div>`;
}

export function sectionHead(title, action = '') {
  return `<div class="section-head"><h2>${esc(title)}</h2>${action}</div>`;
}

export function emptyState(title, sub = '', iconName = 'info') {
  return `<div class="empty">${icon(iconName)}<div class="e-title">${esc(title)}</div>${sub ? `<div class="e-sub">${esc(sub)}</div>` : ''}</div>`;
}

export function chip(text, cls = '') {
  return `<span class="chip ${cls}">${esc(text)}</span>`;
}

export function attrBars(player, opts = {}) {
  const { limit = 99, showAll = false } = opts;
  const list = attrsFor(player.pos).slice(0, showAll ? 99 : limit);
  return list.map(([key, label, w]) => {
    const v = player.attrs?.[key] ?? 0;
    const tone = v >= 90 ? 'good' : v >= 78 ? '' : v >= 68 ? 'warn' : 'bad';
    return `<div class="abar">
      <span class="abar-label">${esc(label)}</span>
      <span class="meter ${tone}"><i style="width:${v}%"></i></span>
      <span class="abar-val">${v}</span>
    </div>`;
  }).join('');
}

export function meter(value, max = 99, cls = '') {
  const pct = clamp((value / max) * 100, 0, 100);
  return `<span class="meter ${cls}"><i style="width:${pct}%"></i></span>`;
}

export function devChip(player) {
  const d = displayDevTrait(player);
  if (!d) return '';
  const col = d.color ?? '#c98a5b';
  return `<span class="chip" style="color:${col};border-color:${col}88;background:${col}1f">${esc(d.label)}</span>`;
}

export function personalityChip(player) {
  const p = PERSONALITY_MAP[player.personality];
  return p ? `<span class="chip plain">${esc(p.label)}</span>` : '';
}

export function injuryChip(player) {
  if (!player.injury) return '';
  const inj = player.injury;
  const cls = inj.severity === 'severe' ? 'bad' : inj.severity === 'moderate' ? 'warn' : '';
  const short = inj.type.length > 16 ? `${inj.type.slice(0, 14)}…` : inj.type;
  return `<span class="chip ${cls}">${esc(short)} · ${inj.weeksLeft}w</span>`;
}

/* ============================================================
   TABLE HELPERS
   ============================================================ */

export function table(cols, rows, opts = {}) {
  const { cls = '', minWidth = 420, compact = false } = opts;
  const head = cols.map((c) => `<th class="${c.align ?? ''}"${c.width ? ` style="width:${c.width}"` : ''}>${esc(c.label)}</th>`).join('');
  const body = rows.map((r) => {
    const tds = cols.map((c, i) => {
      const v = Array.isArray(r) ? r[i] : r[c.key];
      return `<td class="${c.align ?? ''}">${v == null ? '' : v}</td>`;
    }).join('');
    const rowAttrs = r.__attrs ?? '';
    return `<tr ${rowAttrs}>${tds}</tr>`;
  }).join('');
  return `<div class="tbl-wrap"><table class="tbl ${compact ? 'compact' : ''} ${cls}" style="min-width:${minWidth}px">
    <thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
}

/* ============================================================
   MISC
   ============================================================ */

export function moneyCell(n) {
  if (n == null) return '—';
  const cls = n < 0 ? 'neg' : '';
  return `<span class="num ${cls}">${esc(money(n))}</span>`;
}

export function recordCell(t) {
  return `<span class="num">${esc(recordStr(t.record.w, t.record.l, t.record.t))}</span>`;
}

export function winPctCell(t) {
  return `<span class="num">${(winPct(t.record.w, t.record.l, t.record.t) * 100).toFixed(1)}</span>`;
}

export function deltaChip(d) {
  if (d == null || d === 0) return '<span class="chip plain">—</span>';
  const cls = d > 0 ? 'good' : 'bad';
  const sign = d > 0 ? '+' : '';
  return `<span class="chip ${cls}">${sign}${d}</span>`;
}

export function heightCell(p) {
  return `${heightStr(p.height)}`;
}

export function loadingScreen(msg = 'Building your franchise…') {
  return `<div class="screen" style="display:grid;place-items:center;min-height:60vh">
    <div class="col center" style="gap:14px">
      <div style="width:42px;height:42px;border-radius:50%;border:3px solid var(--line-2);border-top-color:var(--accent)" class="spin"></div>
      <div class="muted small">${esc(msg)}</div>
    </div></div>`;
}
