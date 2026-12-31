/* ============================================================
   contracts.js — contracts, salary cap, market values
   ============================================================ */

import { clamp, round } from '../core/util.js';
import { calcOverall, playerValue, peakAge, DEV_TRAIT_MAP, PERSONALITY_MAP } from '../core/player.js';

/** League salary cap settings (per season, in dollars) */
export const CAP_BASE = 255_000_000;
export const CAP_GROWTH = 0.045; // ~4.5% per season
export const CAP_FLOOR_PCT = 0.89; // teams must spend at least this fraction
export const ROSTER_LIMIT = 53;

export function capForSeason(seasonIndex) {
  return Math.round(CAP_BASE * Math.pow(1 + CAP_GROWTH, seasonIndex));
}

/** League minimum salary by experience */
export function leagueMinimum(experience = 0) {
  const base = 795_000;
  return Math.round(base * (1 + Math.min(experience, 10) * 0.028));
}

/**
 * Anchor annual salary (in millions) for a *league-average starter* at each
 * position, at the base salary cap. Everything else scales from here.
 */
const STARTER_ANCHOR_M = {
  QB: 22, RB: 5.5, FB: 1.5, WR: 9, TE: 6,
  LT: 12, LG: 5, C: 6, RG: 5, RT: 11,
  DE: 9, DT: 7, OLB: 7, ILB: 5.5, CB: 8, FS: 5.5, SS: 5.5,
  K: 2.5, P: 2, LS: 1,
};

/** Multiplier by overall rating, anchored on the current scale's average (~75):
 *  cheap depth up to elite premium. */
function ratingFactor(ovr) {
  if (ovr >= 75) return Math.min(2.35, 0.64 * Math.exp(0.06 * (ovr - 75)));
  return Math.max(0.08, 0.64 * Math.exp(0.08 * (ovr - 75)));
}

/** Age modifier — players are paid for projected production. */
function ageFactor(age, peak) {
  const d = age - peak;
  if (d <= -4) return 0.90;
  if (d <= -2) return 0.96;
  if (d <= 0) return 1.0;
  if (d === 1) return 0.97;
  if (d === 2) return 0.92;
  if (d === 3) return 0.85;
  if (d === 4) return 0.76;
  if (d === 5) return 0.65;
  if (d === 6) return 0.53;
  return 0.40;
}

/**
 * Market annual value for a player.
 * Uses overall, age, position, potential and personality.
 */
export function marketValue(p, cap = CAP_BASE) {
  const ovr = clamp(p.overall ?? calcOverall(p), 25, 99);
  const age = p.age ?? 25;
  const pos = p.pos;
  const peak = peakAge(pos);

  const anchorM = STARTER_ANCHOR_M[pos] ?? 4;
  const capScale = cap / CAP_BASE;

  let av = anchorM * 1_000_000 * ratingFactor(ovr);

  // age curve
  av *= ageFactor(age, peak);

  // young upside premium
  if (age <= 25 && (p.potential ?? ovr) > ovr) {
    av *= 1 + ((p.potential - ovr) * 0.012);
  }
  // declining veterans discount
  if (age >= peak + 1 && ovr < 76) av *= 0.9;

  // personality premium/discount
  const pers = PERSONALITY_MAP[p.personality];
  if (pers) av *= pers.money;

  // positional depth: very low-rated players settle at the minimum
  if (ovr < 62) av *= 0.75;

  av *= capScale;

  // floor at the league minimum, ceiling below a quarterback premium
  return Math.round(clamp(av, 830_000, cap * 0.23));
}

/** Typical contract length a player will demand */
export function desiredYears(p, rng) {
  const age = p.age ?? 25;
  const ovr = p.overall ?? 74;
  if (age <= 24) return ovr >= 84 ? rng.i(4, 5) : rng.i(3, 4);
  if (age <= 27) return rng.i(4, 5);
  if (age <= 30) return rng.i(2, 4);
  if (age <= 32) return rng.i(1, 2);
  return 1;
}

/** Build a contract object */
export function makeContract(opts) {
  const {
    years, salary, bonus = 0, guaranteed = 0, incentives = 0,
    signedSeason = 0, teamId = null, structure = null,
  } = opts;
  return {
    years,
    salary,           // base salary per year (flat)
    bonus,            // total signing bonus (prorated over years)
    guaranteed,       // total guaranteed money (salary + bonus guaranteed)
    incentives,       // per-year incentives possible
    signedSeason,
    teamId,
    structure: structure || null, // optional per-year salary array
  };
}

/** Annual cap hit for a contract in year index (0-based) */
export function capHit(contract) {
  if (!contract) return { salary: 0, bonus: 0, total: 0 };
  const sal = contract.structure ? (contract.structure[0] ?? contract.salary) : contract.salary;
  const bon = contract.years > 0 ? contract.bonus / contract.years : contract.bonus;
  return { salary: sal, bonus: Math.round(bon), total: Math.round(sal + bon) };
}

export function capHitTotal(contract) {
  return capHit(contract).total;
}

/** Dead money if released now */
export function deadMoney(contract) {
  if (!contract) return 0;
  const remainingBonus = (contract.bonus / contract.years) * contract.years;
  const guaranteedSalary = Math.max(0, contract.guaranteed - contract.bonus);
  return Math.round(remainingBonus + guaranteedSalary);
}

/** Total contract value */
export function contractTotal(contract) {
  if (!contract) return 0;
  return Math.round(contract.salary * contract.years + contract.bonus);
}

/** Build a realistic offer from market value */
export function buildOffer(rng, p, { multiplier = 1, years = null, cap = CAP_BASE } = {}) {
  const av = Math.round(marketValue(p, cap) * multiplier);
  const yrs = years ?? desiredYears(p, rng);
  const bonusPct = p.overall >= 84 ? rng.f(0.25, 0.45) : rng.f(0.10, 0.30);
  const bonus = Math.round(av * yrs * bonusPct);
  const guaranteedPct = p.overall >= 84 ? rng.f(0.55, 0.85) : rng.f(0.25, 0.55);
  const guaranteed = Math.round((av * yrs) * guaranteedPct);
  return makeContract({ years: yrs, salary: av, bonus, guaranteed });
}

/** Rookie contract (scaled by round) */
export function rookieContract(round, pick, rng, cap = CAP_BASE) {
  const ovr = Math.round(round);
  // 4-year rookie deals, 5th-year option for round 1
  const years = ovr === 1 ? 5 : 4;
  // Rookie scale: R1P1 ~ $9.5M AAV, drops steeply
  const slot = Math.max(1, pick);
  let aav;
  if (ovr === 1) aav = 9_800_000 * Math.pow(0.945, slot - 1);
  else if (ovr === 2) aav = 2_100_000 * Math.pow(0.965, slot - 33);
  else if (ovr === 3) aav = 1_250_000 * Math.pow(0.972, slot - 65);
  else if (ovr === 4) aav = 1_050_000 * Math.pow(0.978, slot - 97);
  else if (ovr === 5) aav = 950_000 * Math.pow(0.983, slot - 129);
  else if (ovr === 6) aav = 880_000 * Math.pow(0.987, slot - 161);
  else aav = 810_000 * Math.pow(0.99, slot - 193);
  aav = Math.max(leagueMinimum(0), Math.round(aav / 1000) * 1000);
  const bonus = Math.round(aav * years * (ovr === 1 ? 0.52 : 0.14));
  const guaranteed = Math.round(aav * years * (ovr === 1 ? 0.95 : 0.24));
  return makeContract({ years, salary: aav, bonus, guaranteed });
}

/* ---------------- team cap evaluation ---------------- */

export function teamCapUsed(roster, seasonIndex = 0) {
  let total = 0;
  for (const p of roster) {
    if (!p.contract) continue;
    total += capHitTotal(p.contract);
  }
  return Math.round(total);
}

export function teamCapSpace(roster, seasonIndex = 0) {
  return capForSeason(seasonIndex) - teamCapUsed(roster, seasonIndex);
}

/** Cap table rows for a team */
export function capTable(roster) {
  const rows = roster
    .filter((p) => p.contract)
    .map((p) => {
      const ch = capHit(p.contract);
      return {
        player: p, salary: ch.salary, bonus: ch.bonus, total: ch.total,
        years: p.contract.years, dead: deadMoney(p.contract),
      };
    })
    .sort((a, b) => b.total - a.total);
  const total = rows.reduce((s, r) => s + r.total, 0);
  return { rows, total };
}

/* ---------------- contract progression ---------------- */

/** Called at the start of a new league year on each contract. */
export function tickContract(contract) {
  if (!contract) return null;
  const years = contract.years - 1;
  if (years <= 0) return null;
  const next = { ...contract, years };
  if (contract.structure && contract.structure.length > 1) {
    next.structure = contract.structure.slice(1);
  }
  // guaranteed money decreases as it is paid out
  const remainingGuaranteed = Math.max(0, contract.guaranteed - contract.salary);
  next.guaranteed = Math.max(0, remainingGuaranteed - contract.salary);
  return next;
}

/** Restructure: convert base salary to bonus to create cap room. */
export function restructureContract(contract, amount) {
  if (!contract) return null;
  const maxConvert = Math.max(0, Math.floor(contract.salary * 0.72));
  const convert = Math.min(amount, maxConvert);
  if (convert <= 0) return null;
  const perYear = Math.round(convert / contract.years);
  return {
    ...contract,
    salary: contract.salary - perYear,
    bonus: contract.bonus + convert,
    structure: null,
  };
}
