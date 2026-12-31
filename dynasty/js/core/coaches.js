/* ============================================================
   coaches.js — coaching staff generation and ratings
   ============================================================ */

import { clamp, round } from '../core/util.js';

export const COACH_ROLES = [
  { id: 'HC', label: 'Head Coach', short: 'HC' },
  { id: 'OC', label: 'Offensive Coordinator', short: 'OC' },
  { id: 'DC', label: 'Defensive Coordinator', short: 'DC' },
  { id: 'STC', label: 'Special Teams Coordinator', short: 'STC' },
  { id: 'QBC', label: "Quarterbacks Coach", short: 'QB' },
  { id: 'RBC', label: "Running Backs Coach", short: 'RB' },
  { id: 'WRC', label: "Wide Receivers Coach", short: 'WR' },
  { id: 'OLC', label: "Offensive Line Coach", short: 'OL' },
  { id: 'DLC', label: "Defensive Line Coach", short: 'DL' },
  { id: 'LBC', label: "Linebackers Coach", short: 'LB' },
  { id: 'DBC', label: "Secondary Coach", short: 'DB' },
];

/** Ratings a coach can have, by role */
export const COACH_ATTRS = {
  HC:   ['leadership', 'playCalling', 'development', 'discipline', 'motivation', 'gameManagement'],
  OC:   ['qbDev', 'rbDev', 'wrDev', 'olDev', 'playCalling', 'passGame', 'runGame'],
  DC:   ['dlDev', 'lbDev', 'dbDev', 'scheme', 'coverage', 'passRush'],
  STC:  ['kickDev', 'coverageUnits', 'returnGame', 'discipline'],
  QBC:  ['qbDev', 'decisionMaking', 'mechanics'],
  RBC:  ['rbDev', 'ballSecurity', 'vision'],
  WRC:  ['wrDev', 'routeRunning', 'catching'],
  OLC:  ['olDev', 'passBlock', 'runBlock'],
  DLC:  ['dlDev', 'passRush', 'runStop'],
  LBC:  ['lbDev', 'tackling', 'coverage'],
  DBC:  ['dbDev', 'coverage', 'tackling'],
};

export const COACH_ATTR_LABELS = {
  leadership: 'Leadership', playCalling: 'Play Calling', development: 'Development',
  discipline: 'Discipline', motivation: 'Motivation', gameManagement: 'Game Management',
  qbDev: 'QB Development', rbDev: 'RB Development', wrDev: 'WR Development',
  olDev: 'OL Development', passGame: 'Passing Game', runGame: 'Running Game',
  dlDev: 'DL Development', lbDev: 'LB Development', dbDev: 'DB Development',
  scheme: 'Scheme', coverage: 'Coverage Schemes', passRush: 'Pass Rush Schemes',
  kickDev: 'Kicking Development', coverageUnits: 'Coverage Units', returnGame: 'Return Game',
  decisionMaking: 'Decision Making', mechanics: 'Mechanics', ballSecurity: 'Ball Security',
  vision: 'Vision', routeRunning: 'Route Running', catching: 'Catching',
  passBlock: 'Pass Blocking', runBlock: 'Run Blocking', runStop: 'Run Stopping',
  tackling: 'Tackling',
};

const COACH_PERSONALITIES = [
  { id: 'players_coach', label: "Players' Coach", morale: 1.12, dev: 1.04, disc: 0.94 },
  { id: 'disciplinarian', label: 'Disciplinarian', morale: 0.93, dev: 1.04, disc: 1.12 },
  { id: 'innovator', label: 'Innovator', morale: 1.04, dev: 1.1, disc: 1.0 },
  { id: 'motivator', label: 'Motivator', morale: 1.14, dev: 1.02, disc: 0.98 },
  { id: 'analyst', label: 'Analyst', morale: 0.99, dev: 1.08, disc: 1.05 },
  { id: 'old_school', label: 'Old School', morale: 0.96, dev: 0.98, disc: 1.08 },
];

export const COACH_PERSONALITY_MAP = Object.fromEntries(COACH_PERSONALITIES.map((p) => [p.id, p]));

export function makeCoach(rng, { id, role, quality = 70, firstName, lastName, age = 45, teamId = null }) {
  const keys = COACH_ATTRS[role] ?? COACH_ATTRS.HC;
  const attrs = {};
  for (const k of keys) {
    attrs[k] = clamp(Math.round(quality + rng.normal(0, 9)), 25, 99);
  }
  // one standout and one weakness
  if (keys.length > 1) {
    const best = rng.pick(keys);
    attrs[best] = clamp(attrs[best] + rng.i(6, 14), 25, 99);
    const worst = rng.pick(keys.filter((k) => k !== best));
    attrs[worst] = clamp(attrs[worst] - rng.i(5, 13), 25, 99);
  }
  const overall = round(keys.reduce((s, k) => s + attrs[k], 0) / keys.length, 1);
  const personality = rng.weighted(COACH_PERSONALITIES, () => 1);
  const salary = Math.round((300_000 + Math.pow(Math.max(overall - 35, 1), 1.85) * 34) / 50_000) * 50_000;
  return {
    id, role, firstName, lastName, age, teamId, attrs, overall, personality: personality.id,
    contract: { years: rng.i(2, 5), salary },
    career: { wins: rng.i(0, 90), losses: rng.i(0, 80), titles: 0, seasons: rng.i(0, 12) },
    hiredSeason: 0,
  };
}

/** Get the effective rating for a development group from a staff. */
export function devRatingForGroup(staff, group) {
  if (!staff) return 58;
  const map = {
    QB: ['QBC', 'OC', 'HC'], RB: ['RBC', 'OC', 'HC'], REC: ['WRC', 'OC', 'HC'],
    OL: ['OLC', 'OC', 'HC'], DL: ['DLC', 'DC', 'HC'], LB: ['LBC', 'DC', 'HC'],
    DB: ['DBC', 'DC', 'HC'], ST: ['STC', 'HC'],
  };
  const roles = map[group] ?? ['HC'];
  const weights = roles.map((_, i) => (i === 0 ? 0.5 : i === 1 ? 0.3 : 0.2));
  let total = 0, wsum = 0;
  roles.forEach((role, i) => {
    const c = staff[role];
    if (!c) return;
    const devKey = {
      QB: ['qbDev', 'qbDev', 'development'], RB: ['rbDev', 'rbDev', 'development'],
      REC: ['wrDev', 'wrDev', 'development'], OL: ['olDev', 'olDev', 'development'],
      DL: ['dlDev', 'dlDev', 'development'], LB: ['lbDev', 'lbDev', 'development'],
      DB: ['dbDev', 'dbDev', 'development'], ST: ['kickDev', 'development', 'development'],
    }[group] ?? ['development', 'development', 'development'];
    const v = c.attrs[devKey[i]] ?? c.attrs.development ?? c.overall;
    total += v * weights[i];
    wsum += weights[i];
  });
  return wsum ? round(total / wsum, 1) : 58;
}

/** Scheme quality for offense/defense from staff */
export function schemeRating(staff, side) {
  if (!staff) return 58;
  if (side === 'O') {
    const oc = staff.OC, hc = staff.HC;
    const parts = [];
    if (oc) parts.push(oc.attrs.playCalling ?? oc.overall);
    if (oc) parts.push(((oc.attrs.passGame ?? oc.overall) + (oc.attrs.runGame ?? oc.overall)) / 2);
    if (hc) parts.push(hc.attrs.playCalling ?? hc.overall);
    return parts.length ? round(parts.reduce((a, b) => a + b, 0) / parts.length, 1) : 58;
  }
  const dc = staff.DC, hc = staff.HC;
  const parts = [];
  if (dc) parts.push(dc.attrs.scheme ?? dc.overall);
  if (dc) parts.push(((dc.attrs.coverage ?? dc.overall) + (dc.attrs.passRush ?? dc.overall)) / 2);
  if (hc) parts.push(hc.attrs.gameManagement ?? hc.overall);
  return parts.length ? round(parts.reduce((a, b) => a + b, 0) / parts.length, 1) : 58;
}

/** Overall staff quality 0-99 */
export function staffQuality(staff) {
  if (!staff) return 55;
  const keyRoles = ['HC', 'OC', 'DC', 'STC'];
  const vals = keyRoles.map((r) => staff[r]?.overall).filter((v) => v != null);
  const rest = Object.entries(staff)
    .filter(([r]) => !keyRoles.includes(r))
    .map(([, c]) => c.overall);
  const all = vals.concat(rest);
  if (!all.length) return 55;
  return round(all.reduce((a, b) => a + b, 0) / all.length, 1);
}

export function coachSalaryTotal(staff) {
  return Object.values(staff).reduce((s, c) => s + (c?.contract?.salary ?? 0), 0);
}
