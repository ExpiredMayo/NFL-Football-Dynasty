/* ============================================================
   player.js — player model, overall calculation, attributes
   ============================================================ */

import { attrsFor, schemaKey, POSITIONS, ALL_ATTR_KEYS, ATTR_LABEL } from '../data/positions.js';
import { clamp, round } from '../core/util.js';
import { normalizeDevTraitId, devTraitForPlayerName } from '../data/devTraits.js';

/* ---------------- ratings ---------------- */

/** Weighted overall from position attributes. */
export function calcOverall(player) {
  const schema = attrsFor(player.pos);
  let total = 0;
  let wsum = 0;
  for (const [key, , w] of schema) {
    const v = player.attrs[key];
    if (v == null) continue;
    total += v * w;
    wsum += w;
  }
  if (wsum === 0) return 50;
  return clamp(Math.round(total / wsum), 20, 99);
}

/** Map a current-scale rating back onto the original 0-99 calibration.
 *  Used by the simulation engine and trade value curve, which were tuned
 *  when an average player sat in the low 60s but the top of the scale was
 *  unchanged, so star players keep their edge over depth. */
export function legacyEquivalentRating(ovr) {
  const v = clamp(Number(ovr) || 0, 0, 99);
  if (v <= 62) return clamp(v - 18, 0, 99);
  if (v <= 73) return 40 + (v - 62) * (20 / 11);
  if (v <= 78.5) return 60 + (v - 73) * (10 / 5.5);
  if (v <= 86) return 70 + (v - 78.5) * (10 / 7.5);
  if (v <= 94) return 80 + (v - 86) * (10 / 8);
  if (v <= 97) return 90 + (v - 94) * (5 / 3);
  return 95 + (v - 97) * 2;
}

/** True value at a position for trade/draft/AI evaluation. */
export function playerValue(p) {
  const ovr = p.overall ?? calcOverall(p);
  const age = p.age ?? 25;
  const pot = p.potential ?? ovr;
  const youth = pot - ovr; // remaining upside
  // Age curve weight: peak 26-29
  let ageW = 1;
  if (age <= 22) ageW = 1.14;
  else if (age <= 25) ageW = 1.1;
  else if (age <= 28) ageW = 1.0;
  else if (age <= 30) ageW = 0.9;
  else if (age <= 32) ageW = 0.74;
  else if (age <= 34) ageW = 0.55;
  else ageW = 0.32;

  const eff = legacyEquivalentRating(ovr);
  const base = Math.pow(Math.max(eff - 38, 1), 2.05) * 0.055;
  const upside = youth * (age < 26 ? 3.8 : 1.35);
  return round((base + upside) * ageW, 2);
}

/* ---------------- rating scale ---------------- */

/** Version of the overall-rating scale. 2 is the current Madden-style scale:
 *  average ~75, good ~79, great 83-90, stars 89-96, superstars 97+. */
export const RATING_VERSION = 2;

const LEGACY_RATING_POINTS = [
  [0, 0], [40, 62], [50, 68], [60, 73], [65, 75.5], [70, 78.5],
  [75, 82], [80, 86], [85, 90], [90, 94], [95, 97], [99, 99],
];

/** Map an old-scale rating onto the current scale. */
export function mapLegacyRating(v) {
  const x = clamp(Number(v) || 0, 0, 99);
  for (let i = 1; i < LEGACY_RATING_POINTS.length; i++) {
    const [x0, y0] = LEGACY_RATING_POINTS[i - 1];
    const [x1, y1] = LEGACY_RATING_POINTS[i];
    if (x <= x1) {
      if (x1 === x0) return y1;
      return y0 + ((x - x0) / (x1 - x0)) * (y1 - y0);
    }
  }
  return 99;
}

/** Lift a saved player's attributes, overall and potential onto the current scale. */
export function rescalePlayerRatings(p) {
  if (!p || typeof p !== 'object') return;
  const oldOvr = Number.isFinite(p.overall) ? p.overall : null;
  const oldPot = Number.isFinite(p.potential) ? p.potential : null;
  if (p.attrs && typeof p.attrs === 'object') {
    for (const key of Object.keys(p.attrs)) {
      const v = p.attrs[key];
      if (typeof v !== 'number' || v <= 0) continue;
      p.attrs[key] = clamp(Math.round(mapLegacyRating(v)), 20, 99);
    }
    p.overall = calcOverall(p);
  } else if (oldOvr != null) {
    p.overall = clamp(Math.round(mapLegacyRating(oldOvr)), 20, 99);
  }
  if (oldPot != null) {
    p.potential = clamp(Math.round(mapLegacyRating(oldPot)), p.overall ?? 20, 99);
  }
  if (Number.isFinite(p.peakOverall)) {
    p.peakOverall = clamp(Math.round(mapLegacyRating(p.peakOverall)), 20, 99);
  }
  if (Number.isFinite(p.projection)) {
    p.projection = clamp(round(mapLegacyRating(p.projection), 1), 20, 99);
  }
}

/** Scaled player worth in "draft pick value points" (0-3000 scale). */
export function playerTradePoints(p) {
  const v = playerValue(p);
  return clamp(Math.round(v * 11), 0, 3600);
}

/* ---------------- attribute display ---------------- */

export function attrList(player) {
  const schema = attrsFor(player.pos);
  return schema.map(([key, label, w]) => ({
    key, label, weight: w, value: player.attrs[key] ?? 50,
  })).sort((a, b) => b.value - a.value);
}

export function topAttributes(player, n = 3) {
  return attrList(player).slice(0, n);
}

export function weakAttributes(player, n = 3) {
  return attrList(player).slice(-n).reverse();
}

/* ---------------- age / experience ---------------- */

export const PEAK_AGE = { QB: 30, K: 32, P: 32, LS: 31, OL: 29, DT: 28, DE: 28, LB: 27, CB: 27, S: 28, RB: 25, WR: 27, TE: 27, FB: 26 };

export function peakAge(pos) { return PEAK_AGE[pos] ?? 27; }

/** Development multiplier for coaching influence grouped by unit */
export function devGroup(pos) {
  const g = POSITIONS[pos]?.group;
  if (g === 'OFF') {
    if (['QB'].includes(pos)) return 'QB';
    if (['RB', 'FB'].includes(pos)) return 'RB';
    if (['WR', 'TE'].includes(pos)) return 'REC';
    return 'OL';
  }
  if (g === 'DEF') {
    if (['DE', 'DT'].includes(pos)) return 'DL';
    if (['OLB', 'ILB'].includes(pos)) return 'LB';
    return 'DB';
  }
  return 'ST';
}

/* ---------------- creation ---------------- */

const DEV_TRAITS = [
  { id: 'xfactor',   label: 'X-Factor',   weight: 2,  capMult: 1.06, growth: 1.50, color: '#ef4444' },
  { id: 'superstar', label: 'Superstar',  weight: 8,  capMult: 1.02, growth: 1.30, color: '#f5b301' },
  { id: 'star',      label: 'Star',       weight: 20, capMult: 0.98, growth: 1.15, color: '#cbd5e1' },
  { id: 'base',      label: 'Base',       weight: 70, capMult: 0.92, growth: 1.00, color: '#c98a5b' },
  { id: 'hidden',    label: 'Hidden',     weight: 0,  capMult: 0.96, growth: 1.00, color: '#2c4a6e', hidden: true },
];

const PERSONALITIES = [
  { id: 'leader',    label: 'Leader',      morale: 1.25, dev: 1.12, money: 1.02, loyalty: 0.9 },
  { id: 'hardhat',   label: 'Hard Worker', morale: 1.12, dev: 1.22, money: 0.94, loyalty: 0.85 },
  { id: 'professional', label: 'Professional', morale: 1.0, dev: 1.05, money: 1.0, loyalty: 0.85 },
  { id: 'confident', label: 'Confident',   morale: 0.95, dev: 1.0, money: 1.08, loyalty: 0.6 },
  { id: 'mercenary', label: 'Mercenary',   morale: 0.9, dev: 0.95, money: 1.22, loyalty: 0.3 },
  { id: 'diva',      label: 'High-Maintenance', morale: 0.8, dev: 0.92, money: 1.18, loyalty: 0.4 },
  { id: 'quiet',     label: 'Quiet Leader', morale: 1.1, dev: 1.0, money: 0.92, loyalty: 1.0 },
  { id: 'mentor',    label: 'Mentor',      morale: 1.2, dev: 1.08, money: 0.9, loyalty: 1.15 },
  { id: 'injuryprone', label: 'Injury Prone', morale: 0.92, dev: 0.9, money: 0.95, loyalty: 0.7, injury: 1.75 },
  { id: 'ironman',   label: 'Ironman',     morale: 1.05, dev: 1.02, money: 1.0, loyalty: 0.8, injury: 0.5 },
];

export const PERSONALITY_MAP = Object.fromEntries(PERSONALITIES.map((p) => [p.id, p]));
export const DEV_TRAIT_MAP = Object.fromEntries(DEV_TRAITS.map((d) => [d.id, d]));

/** The development trait the interface shows (a hidden rookie reads "Hidden"). */
export function displayDevTrait(player) {
  const raw = normalizeDevTraitId(player?.devTrait);
  const hidden = !!player?.devTraitHidden && raw !== 'base';
  const id = hidden ? 'hidden' : raw;
  return DEV_TRAIT_MAP[id] ?? DEV_TRAIT_MAP.base;
}

export function devTraitMultiplier(player) {
  const info = displayDevTrait(player);
  return info.growth ?? 1;
}

export function devTraitForRealPlayer(firstName, lastName, overall) {
  return devTraitForPlayerName(firstName, lastName, overall);
}

/** Generate a raw attribute set for a position at a target overall. */
export function generateAttrs(rng, pos, targetOvr, spread = 9) {
  const schema = attrsFor(pos);
  const attrs = {};
  const keys = schema.map((s) => s[0]);
  // give each player 2-3 standout attributes and 1-2 weaknesses
  const n = keys.length;
  const strengths = rng.sample(keys, Math.min(n, rng.i(2, 3)));
  const weaknesses = rng.sample(keys, Math.min(n, rng.i(1, 2)));

  for (const [key, , w] of schema) {
    let base = targetOvr + rng.normal(0, spread * 0.55);
    if (strengths.includes(key)) base += rng.f(4, 11) * (1 + w);
    if (weaknesses.includes(key)) base -= rng.f(3, 10) * (1 + w * 0.6);
    // high-weight attrs cluster closer to overall
    if (w >= 0.14) base = targetOvr + (base - targetOvr) * 0.72;
    attrs[key] = clamp(Math.round(base), 24, 99);
  }
  // fill any attribute in the global list that this position lacks (keep 0-99 anyway)
  for (const k of ALL_ATTR_KEYS) if (attrs[k] == null) attrs[k] = 0;
  return attrs;
}

export function makePlayer(rng, opts) {
  const {
    id, pos, teamId = null, targetOvr = 74, age = 24, experience,
    devTraitId = null, personalityId = null, potentialBoost,
    draftYear = null, draftRound = null, draftPick = null, college = null,
    firstName = null, lastName = null, jersey = null,
  } = opts;

  const devTraitRaw = devTraitId ? DEV_TRAIT_MAP[normalizeDevTraitId(devTraitId)] : rng.weighted(DEV_TRAITS, (d) => d.weight);
  const devTrait = devTraitRaw ?? DEV_TRAIT_MAP.base;
  const personality = personalityId ? PERSONALITY_MAP[personalityId]
    : rng.weighted(PERSONALITIES, (p) => 1);

  const attrs = generateAttrs(rng, pos, targetOvr);
  const overall = calcOverall({ pos, attrs });

  // potential: how much higher can the player get
  const headroom = potentialBoost != null
    ? potentialBoost
    : Math.round(rng.f(0, 16) * devTrait.capMult);
  const potential = clamp(overall + headroom, overall, 99);

  const exp = experience != null ? experience : Math.max(0, age - 22);

  const heights = {
    QB: [72, 78], RB: [68, 73], FB: [70, 74], WR: [69, 77], TE: [74, 79],
    LT: [76, 80], LG: [75, 79], C: [74, 79], RG: [75, 79], RT: [76, 80],
    DE: [74, 79], DT: [73, 78], OLB: [72, 77], ILB: [72, 77],
    CB: [69, 75], FS: [70, 76], SS: [70, 76], K: [70, 75], P: [72, 77], LS: [72, 77],
  };
  const weights = {
    QB: [210, 250], RB: [195, 230], FB: [230, 260], WR: [180, 225], TE: [240, 275],
    LT: [305, 340], LG: [305, 340], C: [295, 325], RG: [305, 340], RT: [305, 340],
    DE: [255, 300], DT: [295, 340], OLB: [230, 265], ILB: [235, 260],
    CB: [180, 205], FS: [195, 220], SS: [205, 225], K: [180, 210], P: [195, 230], LS: [240, 265],
  };
  const [h0, h1] = heights[pos] ?? [72, 76];
  const [w0, w1] = weights[pos] ?? [200, 240];

  return {
    id,
    firstName,
    lastName,
    pos,
    teamId,
    age,
    experience: exp,
    height: rng.i(h0, h1),
    weight: rng.i(w0, w1),
    jersey,
    college,
    attrs,
    overall,
    potential,
    devTrait: devTrait.id,
    devTraitVersion: 2,
    // every rookie is either Base or Hidden. A masked trait develops at 1.00x until revealed.
    devTraitHidden: exp === 0 && devTrait.id !== 'base' && devTrait.id !== 'hidden',
    devRevealStreak: 0,
    personality: personality.id,
    morale: rng.i(62, 88),
    health: 100,
    injury: null,
    injuryHistory: [],
    contract: null,
    depth: 99,
    stats: {},
    career: { seasons: 0, awards: [], proBowls: 0, allPro: 0, titles: 0, teams: [] },
    draftYear, draftRound, draftPick,
    retired: false,
    hof: false,
    form: 0, // -5..+5 recent form
    progression: { level: 1, xp: 0, totalXp: 0, pending: 0, groups: {}, history: [] },
    isRookie: exp === 0,
    suspension: 0,
    tradeBlock: false,
  };
}

/** Jersey number pools by position */
export const JERSEY_POOL = {
  QB: [1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19],
  RB: [20,21,22,23,24,25,26,27,28,29,30,31,32,33,34,35,36,37,38,39,40,41,42,43,44,45,46,47],
  FB: [40,41,42,43,44,45,46,47,48,49],
  WR: [10,11,12,13,14,15,16,17,18,19,80,81,82,83,84,85,86,87,88,89],
  TE: [80,81,82,83,84,85,86,87,88,89],
  LT: [60,61,62,63,64,65,66,67,68,69,70,71,72,73,74,75,76,77,78,79],
  LG: [60,61,62,63,64,65,66,67,68,69,70,71,72,73,74,75,76,77,78,79],
  C:  [50,51,52,53,54,55,56,57,58,59,60,61,62,63,64,65,66,67,68,69],
  RG: [60,61,62,63,64,65,66,67,68,69,70,71,72,73,74,75,76,77,78,79],
  RT: [60,61,62,63,64,65,66,67,68,69,70,71,72,73,74,75,76,77,78,79],
  DE: [90,91,92,93,94,95,96,97,98,99,70,71,72,73,74,75,76,77,78,79],
  DT: [90,91,92,93,94,95,96,97,98,99,70,71,72,73,74,75,76,77,78,79],
  OLB: [40,41,42,43,44,45,46,47,48,49,50,51,52,53,54,55,56,57,58,59,90,91,92,93,94,95,96,97,98,99],
  ILB: [40,41,42,43,44,45,46,47,48,49,50,51,52,53,54,55,56,57,58,59,90,91,92,93,94,95,96,97,98,99],
  CB: [20,21,22,23,24,25,26,27,28,29,30,31,32,33,34,35,36,37,38,39,40,41,42,43],
  FS: [20,21,22,23,24,25,26,27,28,29,30,31,32,33,34,35,36,37,38,39,40,41,42,43],
  SS: [20,21,22,23,24,25,26,27,28,29,30,31,32,33,34,35,36,37,38,39,40,41,42,43],
  K: [1,2,3,4,5,6,7,8,9],
  P: [1,2,3,4,5,6,7,8,9],
  LS: [44,45,46,47,48,49,50,51,52,53,54,55,56],
};

export function assignJersey(rng, pos, used) {
  const pool = (JERSEY_POOL[pos] ?? []).filter((n) => !used.has(n));
  const n = pool.length ? rng.pick(pool) : rng.i(1, 99);
  used.add(n);
  return n;
}

/* ---------------- display helpers ---------------- */

export function ratingTier(ovr) {
  if (ovr >= 89) return 'elite';
  if (ovr >= 83) return 'great';
  if (ovr >= 77) return 'good';
  if (ovr >= 71) return 'avg';
  if (ovr >= 64) return 'low';
  return 'poor';
}

export function fullName(p) {
  return `${p.firstName} ${p.lastName}`;
}

export function shortName(p) {
  return `${p.firstName[0]}. ${p.lastName}`;
}

export function posLabel(pos) {
  return POSITIONS[pos]?.name ?? pos;
}

export function ageExpLabel(p) {
  if (p.experience === 0) return 'Rookie';
  if (p.experience === 1) return '1st yr';
  if (p.experience === 2) return '2nd yr';
  if (p.experience === 3) return '3rd yr';
  return `${p.experience}th yr`;
}

export function heightStr(inches) {
  return `${Math.floor(inches / 12)}'${inches % 12}"`;
}
