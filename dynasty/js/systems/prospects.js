/* ============================================================
   prospects.js — the annual draft class, the scouting department,
   the combine, pro days, mock drafts and the draft archive
   ============================================================
   A new class of college prospects is generated at the start of
   every regular season, including the first one of a franchise,
   and it belongs to that season until the following offseason's
   draft. Everything here is derived from the class and the
   simulation: no result, measurement or trade is invented.

   The class is idempotent. It is stamped with the season index
   and a unique class id, so opening the hub, saving, loading or
   revisiting the offseason never creates a second class for the
   same season. Scouting knowledge lives on each club, while the
   prospects themselves are shared by every franchise.
   ============================================================ */

import { RNG, hashSeed } from '../core/rng.js';
import { clamp, round, uid, ordinal, sortBy } from '../core/util.js';
import { FIRST_NAMES, LAST_NAMES, COLLEGES } from '../data/names.js';
import { POSITIONS, POS_ORDER, ROSTER_TARGET, attrsFor } from '../data/positions.js';
import { makePlayer, calcOverall, DEV_TRAIT_MAP, JERSEY_POOL } from '../core/player.js';
import { collegeConference, collegePrestige, HOMETOWNS } from '../data/colleges.js';

/* ============================================================
   CONSTANTS
   ============================================================ */

export const PROSPECT_VERSION = 1;
export const CLASS_MIN = 250;
export const CLASS_MAX = 350;
export const SCOUT_VISIT_COST = 180_000;
const HIRE_SCOUT_COST = 650_000;
const FUND_AMOUNT = 1_000_000;
const MAX_SCOUTS = 5;
const MAX_BOARD = 155;

export const SCOUT_LEVELS = [
  { level: 1, label: 'Basic Information', conf: 0 },
  { level: 2, label: 'Initial Evaluation', conf: 0.24 },
  { level: 3, label: 'Detailed Scouting', conf: 0.56 },
  { level: 4, label: 'Complete Evaluation', conf: 0.86 },
];

export const SCOUT_SPECIALTIES = [
  { id: 'QB', label: 'Quarterback specialist', groups: ['QB'] },
  { id: 'SKILL', label: 'Skill-position specialist', groups: ['RB', 'WR', 'TE'] },
  { id: 'OL', label: 'Offensive line specialist', groups: ['OL'] },
  { id: 'DEF', label: 'Defensive specialist', groups: ['DL', 'LB', 'DB'] },
  { id: 'PHYS', label: 'Physical traits evaluator', groups: [] },
  { id: 'POT', label: 'Potential evaluator', groups: [] },
];

export const GROUP_LABELS = {
  QB: 'Quarterbacks', RB: 'Running backs', WR: 'Wide receivers', TE: 'Tight ends',
  OL: 'Offensive line', DL: 'Defensive line', LB: 'Linebackers', DB: 'Secondary',
  ST: 'Specialists',
};

export function positionGroup(pos) {
  if (pos === 'QB') return 'QB';
  if (pos === 'RB' || pos === 'FB') return 'RB';
  if (pos === 'WR') return 'WR';
  if (pos === 'TE') return 'TE';
  if (['LT', 'LG', 'C', 'RG', 'RT'].includes(pos)) return 'OL';
  if (['DE', 'DT'].includes(pos)) return 'DL';
  if (['OLB', 'ILB'].includes(pos)) return 'LB';
  if (['CB', 'FS', 'SS'].includes(pos)) return 'DB';
  return 'ST';
}

const GROUPS = ['QB', 'RB', 'WR', 'TE', 'OL', 'DL', 'LB', 'DB', 'ST'];

/* ============================================================
   ARCHETYPES
   ============================================================ */

const arch = (id, label, desc, mods = {}, phys = {}, w = 1) => ({ id, label, desc, mods, phys, w });

export const ARCHETYPES = {
  QB: [
    arch('pocket', 'Pocket Passer', 'Stands tall in the pocket and wins with accuracy.', { throwPower: 3, shortAccuracy: 4, midAccuracy: 5, deepAccuracy: 3, decisionMaking: 4, pocketPresence: 6, throwOnRun: -8, speed: -4 }, { speed: -4, agility: -3 }),
    arch('mobile', 'Mobile Quarterback', 'Extends plays with his legs and throws on the move.', { throwPower: -2, shortAccuracy: 2, midAccuracy: 1, deepAccuracy: -1, throwOnRun: 9, pocketPresence: -2, speed: 8 }, { speed: 7, agility: 5, acceleration: 5 }),
    arch('dual', 'Dual-Threat Quarterback', 'A runner first who can still hurt a defense through the air.', { throwPower: 1, shortAccuracy: -2, midAccuracy: -1, deepAccuracy: 1, throwOnRun: 8, decisionMaking: -2, speed: 10 }, { speed: 9, acceleration: 7, agility: 6 }),
    arch('cannon', 'Strong-Arm Quarterback', 'An elite arm and a willingness to use it.', { throwPower: 11, shortAccuracy: -2, midAccuracy: 1, deepAccuracy: 6, decisionMaking: -3, pocketPresence: 1 }, {}),
    arch('accuracy', 'Accuracy Specialist', 'Precise, efficient and rarely off target.', { throwPower: -6, shortAccuracy: 8, midAccuracy: 8, deepAccuracy: 2, decisionMaking: 5, awareness: 4 }, {}),
  ],
  RB: [
    arch('power', 'Power Back', 'Runs through contact and finishes every carry.', { strength: 7, breakTackle: 8, ballCarrying: 4, speed: -4, agility: -4, catching: -5 }, { speed: -3, strength: 5 }),
    arch('elusive', 'Elusive Back', 'Makes the first man miss and creates in space.', { agility: 9, speed: 5, breakTackle: 1, vision: 4, strength: -5 }, { agility: 6, speed: 4 }),
    arch('receiving', 'Receiving Back', 'A matchup problem in the passing game.', { catching: 11, routeRunning: 5, speed: 3, strength: -4, breakTackle: -2 }, { agility: 4 }),
    arch('balanced', 'Balanced Back', 'A three-down back with no obvious weakness.', { vision: 5, ballCarrying: 4, catching: 3, breakTackle: 3 }, {}),
  ],
  FB: [
    arch('lead', 'Lead Blocker', 'Clears the way between the tackles.', { runBlocking: 10, passBlocking: 5, strength: 6, speed: -4 }, { strength: 4 }),
    arch('short', 'Short-Yardage Back', 'A hammer on third and one.', { ballCarrying: 7, breakTackle: 7, vision: 3, catching: -4 }, { strength: 3 }),
  ],
  WR: [
    arch('deep', 'Deep Threat', 'Stretches the field and wins over the top.', { speed: 9, acceleration: 6, release: 4, spectacularCatch: 3, routeRunning: -3, catchInTraffic: -3 }, { speed: 5, acceleration: 4 }),
    arch('route', 'Route Technician', 'Separates with precision rather than speed.', { routeRunning: 11, release: 6, catching: 5, speed: -2, spectacularCatch: -2 }, {}),
    arch('possession', 'Possession Receiver', 'Moves the chains and wins at the catch point.', { catching: 8, catchInTraffic: 8, routeRunning: 3, speed: -3, jumping: 3 }, {}),
    arch('physical', 'Physical Receiver', 'Big, strong and hard to press.', { catchInTraffic: 9, release: 5, jumping: 7, strength: 5, speed: -2 }, { strength: 4, jumping: 4 }),
    arch('slot', 'Slot Specialist', 'Quick, tough and always open inside.', { routeRunning: 7, agility: 7, release: 5, acceleration: 5, catchInTraffic: 4, jumping: -3 }, { agility: 4 }),
  ],
  TE: [
    arch('receiving', 'Receiving Tight End', 'A big target in the middle of the field.', { catching: 9, routeRunning: 6, catchInTraffic: 6, runBlocking: -6, passBlocking: -4 }, {}),
    arch('blocking', 'Blocking Tight End', 'A sixth offensive lineman who can catch.', { runBlocking: 11, passBlocking: 6, strength: 6, catching: -4, routeRunning: -4 }, {}),
    arch('move', 'Move Tight End', 'Lines up all over the formation.', { speed: 4, routeRunning: 5, catching: 4, runBlocking: 2, passBlocking: 2 }, { speed: 3 }),
  ],
  OL: [
    arch('pass', 'Pass Protector', 'A left-tackle-type mirror athlete.', { passBlocking: 9, agility: 6, awareness: 4, runBlocking: -2, strength: -1 }, { agility: 4 }),
    arch('road', 'Road Grader', 'Moves bodies in the run game.', { runBlocking: 9, strength: 7, impactBlocking: 5, passBlocking: -2, agility: -3 }, { strength: 5, agility: -3 }),
    arch('zone', 'Zone Blocker', 'Fits a wide-zone scheme with quick feet.', { passBlocking: 3, runBlocking: 6, agility: 6, awareness: 3, strength: -1 }, { agility: 4 }),
    arch('mauler', 'Mauler', 'A violent, physical interior blocker.', { strength: 9, runBlocking: 5, impactBlocking: 7, passBlocking: 1, agility: -4 }, { strength: 6, agility: -4 }),
  ],
  DE: [
    arch('speed', 'Speed Rusher', 'Wins the corner with first-step quickness.', { speed: 8, acceleration: 7, passRush: 7, blockShedding: -2, strength: -6 }, { speed: 5, acceleration: 4 }),
    arch('power', 'Power Rusher', 'Walks tackles back into the quarterback.', { strength: 8, passRush: 5, blockShedding: 5, speed: -3, acceleration: -3 }, { strength: 6 }),
    arch('run', 'Run Defender', 'Sets the edge and swallows the run.', { tackling: 8, blockShedding: 6, strength: 5, passRush: -4, speed: -2 }, { strength: 4 }),
    arch('balanced', 'Balanced Defensive End', 'Plays the run and the pass at a high level.', { passRush: 3, blockShedding: 3, tackling: 3, pursuit: 2 }, {}),
  ],
  DT: [
    arch('nose', 'Nose Tackle', 'Two-gaps and clogs the middle.', { strength: 9, blockShedding: 5, tackling: 6, passRush: -5, speed: -5 }, { strength: 6 }),
    arch('three', 'Three-Tech', 'Shoots gaps and lives in the backfield.', { passRush: 8, acceleration: 5, blockShedding: 4, strength: -3 }, { acceleration: 4 }),
    arch('run', 'Run Stuffer', 'A wall against the inside run.', { tackling: 8, blockShedding: 6, strength: 6, passRush: -4 }, { strength: 4 }),
    arch('interior', 'Interior Pass Rusher', 'Collapses the pocket from the middle.', { passRush: 9, speed: 3, blockShedding: 2, strength: -2 }, { speed: 3 }),
  ],
  OLB: [
    arch('edge', 'Edge Rusher', 'A stand-up rusher off the edge.', { passRush: 9, speed: 6, blockShedding: 4, coverage: -4 }, { speed: 4 }),
    arch('coverage', 'Coverage Linebacker', 'Runs with backs and tight ends.', { coverage: 9, speed: 5, awareness: 4, passRush: -3 }, { speed: 3 }),
    arch('thumper', 'Thumper', 'Plays downhill and hits hard.', { tackling: 9, blockShedding: 5, strength: 4, coverage: -5 }, { strength: 4 }),
    arch('sideline', 'Sideline-to-Sideline', 'Chases everything down.', { pursuit: 8, speed: 6, tackling: 5, strength: -2 }, { speed: 3 }),
  ],
  ILB: [
    arch('mike', 'Mike Linebacker', 'The defensive quarterback in the middle.', { awareness: 8, tackling: 6, coverage: 4, pursuit: 3 }, {}),
    arch('thumper', 'Run Thumper', 'A physical presence between the tackles.', { tackling: 9, blockShedding: 5, strength: 5, coverage: -5 }, { strength: 4 }),
    arch('coverage', 'Coverage Linebacker', 'A modern linebacker who can cover.', { coverage: 9, speed: 4, awareness: 4, blockShedding: -3 }, { speed: 3 }),
    arch('blitz', 'Blitzing Linebacker', 'Sent up the middle on third down.', { passRush: 8, speed: 3, tackling: 4, coverage: -2 }, {}),
  ],
  CB: [
    arch('man', 'Man Cover Corner', 'Locks on and travels with No. 1 receivers.', { coverage: 8, speed: 6, agility: 5, tackling: -4, awareness: -1 }, { speed: 3, agility: 3 }),
    arch('zone', 'Zone Cover Corner', 'Reads the quarterback and breaks on the ball.', { coverage: 6, awareness: 6, pursuit: 4, tackling: 2, speed: -2 }, {}),
    arch('press', 'Press Corner', 'Jams at the line and disrupts timing.', { coverage: 5, strength: 6, tackling: 4, agility: 2, speed: -1 }, { strength: 4 }),
    arch('slot', 'Slot Corner', 'Quick, physical and comfortable inside.', { agility: 8, coverage: 5, tackling: 5, speed: -1 }, { agility: 4 }),
  ],
  FS: [
    arch('hawk', 'Ball Hawk', 'Ranges over the top and finds the football.', { coverage: 8, speed: 5, awareness: 5, tackling: -4 }, { speed: 3 }),
    arch('hybrid', 'Hybrid Safety', 'A matchup piece who can play the slot.', { coverage: 6, tackling: 4, speed: 3, agility: 3 }, {}),
    arch('centerfield', 'Center Fielder', 'Plays the deep middle and closes quickly.', { coverage: 5, speed: 7, pursuit: 4, tackling: -2 }, { speed: 4 }),
  ],
  SS: [
    arch('box', 'Box Safety', 'A linebacker in a safety body.', { tackling: 9, strength: 5, blockShedding: 4, coverage: -4 }, { strength: 4 }),
    arch('hybrid', 'Hybrid Safety', 'Plays in the box and over the slot.', { tackling: 5, coverage: 5, speed: 3, awareness: 4 }, {}),
    arch('run', 'Run Support Safety', 'An extra run defender on early downs.', { tackling: 7, pursuit: 5, blockShedding: 3, coverage: -3 }, {}),
  ],
  K: [
    arch('power', 'Power Leg', 'A big leg for kickoffs and long attempts.', { kickPower: 10, kickAccuracy: -3, consistency: -2 }, {}),
    arch('accurate', 'Accuracy Specialist', 'Money from inside 45 and automatic on extra points.', { kickPower: -5, kickAccuracy: 10, consistency: 6 }, {}),
  ],
  P: [
    arch('power', 'Power Punter', 'Flips the field with a huge leg.', { kickPower: 10, kickAccuracy: -3, consistency: -2 }, {}),
    arch('placement', 'Placement Punter', 'Pins returners to the sideline.', { kickPower: -4, kickAccuracy: 10, consistency: 5 }, {}),
  ],
  LS: [
    arch('snapper', 'Long Snapper', 'A specialist who never misses.', { kickAccuracy: 5, consistency: 8 }, {}),
  ],
};

const ARCHETYPE_POS = {
  LT: 'OL', LG: 'OL', C: 'OL', RG: 'OL', RT: 'OL',
};

export function archetypesFor(pos) {
  return ARCHETYPES[pos] ?? ARCHETYPES[ARCHETYPE_POS[pos] ?? 'WR'];
}

export function archetypeOf(p) {
  if (typeof p?.archetype === 'string') return { id: 'legacy', label: p.archetype, desc: '' };
  return p?.archetype ?? { id: 'balanced', label: 'Balanced', desc: 'A well-rounded prospect.' };
}

/* ============================================================
   PHYSICAL TRAITS
   ============================================================ */

const PHYS_RANGES = {
  QB: { speed: [62, 88], acceleration: [66, 90], strength: [54, 80], agility: [66, 88], balance: [62, 86], jumping: [58, 82] },
  RB: { speed: [82, 98], acceleration: [84, 98], strength: [58, 86], agility: [80, 96], balance: [72, 92], jumping: [66, 90] },
  FB: { speed: [66, 84], acceleration: [68, 86], strength: [76, 96], agility: [64, 84], balance: [70, 90], jumping: [58, 80] },
  WR: { speed: [84, 99], acceleration: [85, 99], strength: [46, 76], agility: [80, 97], balance: [74, 94], jumping: [70, 94] },
  TE: { speed: [68, 88], acceleration: [70, 90], strength: [70, 94], agility: [66, 88], balance: [70, 92], jumping: [64, 90] },
  OL: { speed: [38, 66], acceleration: [42, 70], strength: [80, 99], agility: [42, 70], balance: [54, 82], jumping: [38, 66] },
  DE: { speed: [64, 88], acceleration: [68, 90], strength: [72, 96], agility: [60, 84], balance: [64, 88], jumping: [58, 86] },
  DT: { speed: [44, 72], acceleration: [48, 76], strength: [82, 99], agility: [45, 74], balance: [58, 86], jumping: [44, 74] },
  OLB: { speed: [66, 90], acceleration: [68, 92], strength: [62, 90], agility: [64, 88], balance: [64, 88], jumping: [58, 86] },
  ILB: { speed: [58, 84], acceleration: [60, 86], strength: [68, 94], agility: [58, 84], balance: [62, 88], jumping: [52, 82] },
  CB: { speed: [84, 99], acceleration: [86, 99], strength: [38, 66], agility: [82, 98], balance: [70, 94], jumping: [68, 94] },
  FS: { speed: [76, 96], acceleration: [78, 97], strength: [46, 74], agility: [74, 94], balance: [66, 90], jumping: [64, 90] },
  SS: { speed: [70, 92], acceleration: [72, 94], strength: [58, 88], agility: [68, 90], balance: [64, 88], jumping: [60, 88] },
  K: { speed: [42, 68], acceleration: [44, 70], strength: [44, 74], agility: [44, 70], balance: [46, 72], jumping: [40, 68] },
  P: { speed: [40, 66], acceleration: [42, 70], strength: [46, 76], agility: [42, 70], balance: [46, 72], jumping: [38, 66] },
  LS: { speed: [34, 60], acceleration: [36, 64], strength: [50, 82], agility: [36, 62], balance: [42, 68], jumping: [32, 60] },
};

function physicalFor(rng, pos, archetype, overall) {
  const ranges = PHYS_RANGES[pos] ?? PHYS_RANGES.WR;
  const out = {};
  for (const key of ['speed', 'acceleration', 'strength', 'agility', 'balance', 'jumping']) {
    const [lo, hi] = ranges[key] ?? [50, 80];
    const skill = clamp((overall - 66) / 38, -0.8, 0.9);
    const mid = (lo + hi) / 2;
    const base = mid + skill * ((hi - lo) / 2) * 0.85
      + rng.normal(0, (hi - lo) * 0.16)
      + (archetype.phys?.[key] ?? 0);
    out[key] = clamp(Math.round(base), lo - 9, hi + 2);
  }
  out.stamina = clamp(Math.round(58 + (overall - 62) * 0.35 + rng.normal(0, 9) + (archetype.phys?.stamina ?? 0)), 30, 99);
  out.durability = clamp(Math.round(64 + (overall - 62) * 0.22 + rng.normal(0, 10) + (archetype.phys?.durability ?? 0)), 28, 99);
  return out;
}

function athleticScore(physical) {
  if (!physical) return 50;
  const vals = ['speed', 'acceleration', 'agility', 'strength', 'balance', 'jumping', 'stamina']
    .map((k) => physical[k] ?? 50);
  return clamp(Math.round(vals.reduce((a, b) => a + b, 0) / vals.length), 20, 99);
}

function applyArchetype(p, archetype, physical) {
  for (const key of Object.keys(archetype.mods ?? {})) {
    const cur = p.attrs[key] ?? 50;
    p.attrs[key] = clamp(Math.round(cur + archetype.mods[key]), 20, 99);
  }
  for (const key of ['speed', 'acceleration', 'strength', 'agility', 'jumping']) {
    p.attrs[key] = physical[key];
  }
  p.attrs.balance = physical.balance;
  p.attrs.stamina = physical.stamina;
  p.attrs.durability = physical.durability;

  if (['CB', 'FS', 'SS', 'OLB', 'ILB'].includes(p.pos)) {
    p.attrs.playRecognition = clamp(Math.round((p.attrs.awareness ?? 60) * 0.8 + (p.attrs.coverage ?? 60) * 0.2), 20, 99);
    p.attrs.manCoverage = clamp(Math.round((p.attrs.coverage ?? 60) * 0.55 + physical.agility * 0.3 + physical.speed * 0.15), 20, 99);
    p.attrs.zoneCoverage = clamp(Math.round((p.attrs.coverage ?? 60) * 0.65 + (p.attrs.awareness ?? 60) * 0.25 + physical.agility * 0.10), 20, 99);
  }
  if (['LT', 'LG', 'C', 'RG', 'RT'].includes(p.pos)) {
    p.attrs.passBlockStrength = clamp(Math.round((p.attrs.passBlocking ?? 60) * 0.6 + physical.strength * 0.4), 20, 99);
    p.attrs.runBlockStrength = clamp(Math.round((p.attrs.runBlocking ?? 60) * 0.6 + physical.strength * 0.4), 20, 99);
    p.attrs.playRecognition = clamp(Math.round((p.attrs.awareness ?? 60) * 0.85 + physical.agility * 0.15), 20, 99);
  }
  if (['RB', 'FB'].includes(p.pos)) {
    p.attrs.elusiveness = clamp(Math.round((p.attrs.agility ?? physical.agility) * 0.5 + (p.attrs.breakTackle ?? 60) * 0.3 + physical.speed * 0.2), 20, 99);
    p.attrs.receiving = clamp(Math.round((p.attrs.catching ?? 55) * 0.8 + (p.attrs.routeRunning ?? 50) * 0.2), 20, 99);
  }
  p.overall = calcOverall(p);
}

/* ============================================================
   COLLEGE STATISTICS
   ============================================================ */

const COLLEGE_ARCS = [
  { id: 'steady', label: 'Steady career', w: 34 },
  { id: 'ascending', label: 'Improved every year', w: 22 },
  { id: 'breakout', label: 'Breakout season', w: 15 },
  { id: 'limited', label: 'Limited playing time', w: 15 },
  { id: 'finaljump', label: 'Final-year jump', w: 14 },
];

function pickArc(rng) {
  return rng.weighted(COLLEGE_ARCS, (a) => a.w).id;
}

export function collegeColumns(pos) {
  const g = positionGroup(pos);
  if (pos === 'QB') {
    return [
      ['games', 'GP'], ['passCmp', 'CMP'], ['passAtt', 'ATT'], ['cmpPct', 'PCT'],
      ['passYds', 'YDS'], ['passTD', 'TD'], ['ints', 'INT'], ['rushYds', 'RUSH'],
    ];
  }
  if (pos === 'RB' || pos === 'FB') {
    return [
      ['games', 'GP'], ['rushAtt', 'CAR'], ['rushYds', 'YDS'], ['rushAvg', 'AVG'],
      ['rushTD', 'TD'], ['rec', 'REC'], ['recYds', 'REC YDS'],
    ];
  }
  if (g === 'WR' || g === 'TE') {
    return [
      ['games', 'GP'], ['rec', 'REC'], ['recYds', 'YDS'], ['recAvg', 'AVG'],
      ['recTD', 'TD'],
    ];
  }
  if (g === 'OL') {
    return [['games', 'GP'], ['starts', 'ST'], ['sacksAllowed', 'SA'], ['pressures', 'PRES'], ['penalties', 'PEN']];
  }
  if (g === 'DL') {
    return [['games', 'GP'], ['tackles', 'TCK'], ['tfl', 'TFL'], ['sacks', 'SACK'], ['ff', 'FF']];
  }
  if (g === 'LB') {
    return [['games', 'GP'], ['tackles', 'TCK'], ['tfl', 'TFL'], ['sacks', 'SACK'], ['ints', 'INT'], ['pd', 'PD']];
  }
  if (g === 'DB') {
    return [['games', 'GP'], ['tackles', 'TCK'], ['ints', 'INT'], ['pd', 'PD'], ['ff', 'FF']];
  }
  if (pos === 'K') {
    return [['games', 'GP'], ['fgMade', 'FGM'], ['fgAtt', 'FGA'], ['fgPct', 'PCT'], ['longFg', 'LONG']];
  }
  if (pos === 'P') {
    return [['games', 'GP'], ['punts', 'PUNTS'], ['puntAvg', 'AVG'], ['inside20', 'IN20'], ['longPunt', 'LONG']];
  }
  return [['games', 'GP'], ['snaps', 'SNAPS'], ['badSnaps', 'BAD']];
}

function collegeLine(rng, p, games, final, arc) {
  const q = clamp((p.overall - 58) / 40, 0, 1);
  const prestige = p.collegePrestige ?? 3;
  const boost = final
    ? (arc === 'breakout' ? 1.28 : arc === 'finaljump' ? 1.36 : arc === 'limited' ? 1.10 : arc === 'ascending' ? 1.12 : 1)
    : (arc === 'limited' ? 0.70 : arc === 'breakout' ? 0.92 : 1);
  const gp = clamp(Math.round(games * (arc === 'limited' && !final ? 0.65 : 1)), 4, 13);
  const pos = p.pos;
  const line = { games: gp };

  if (pos === 'QB') {
    line.passAtt = Math.round(gp * (24 + q * 14) * boost);
    line.passCmp = Math.round(line.passAtt * clamp(54 + q * 11 + (prestige - 3) * 1.2 + rng.normal(0, 2.4), 48, 76) / 100);
    line.cmpPct = line.passAtt ? round((line.passCmp / line.passAtt) * 100, 1) : 0;
    line.passYds = Math.round(line.passCmp * (6.2 + q * 1.9 + rng.normal(0, 0.4)));
    line.passTD = Math.round(line.passYds / (250 - q * 60) * rng.f(0.85, 1.2));
    line.ints = Math.round(line.passAtt * clamp(0.038 - q * 0.018, 0.008, 0.05) * rng.f(0.7, 1.4));
    line.rushAtt = Math.round(gp * (2.2 + q * 4.2));
    line.rushYds = Math.round(line.rushAtt * (2.6 + q * 2.6 + rng.normal(0, 0.5)));
    line.rushTD = Math.round(gp * (0.06 + q * 0.26));
  } else if (pos === 'RB' || pos === 'FB') {
    line.rushAtt = Math.round(gp * (pos === 'FB' ? 5 + q * 5 : 12 + q * 9) * boost);
    line.rushAvg = round(3.5 + q * 1.5 + (prestige - 3) * 0.08 + rng.normal(0, 0.22), 1);
    line.rushYds = Math.round(line.rushAtt * line.rushAvg);
    line.rushTD = Math.round(line.rushYds / (30 - q * 13) * rng.f(0.8, 1.2));
    line.rec = Math.round(gp * (pos === 'FB' ? 0.8 : 1.4 + q * 2.2));
    line.recYds = Math.round(line.rec * (6.4 + q * 3.5 + rng.normal(0, 0.6)));
    line.recAvg = line.rec ? round(line.recYds / line.rec, 1) : 0;
    line.recTD = Math.round(gp * (0.04 + q * 0.18));
  } else if (positionGroup(pos) === 'WR' || positionGroup(pos) === 'TE') {
    const wr = positionGroup(pos) === 'WR';
    line.rec = Math.round(gp * (wr ? 2.6 + q * 3.6 : 1.8 + q * 2.6) * boost);
    line.recAvg = round((wr ? 10.2 : 8.8) + q * 4.2 + rng.normal(0, 1.1), 1);
    line.recYds = Math.round(line.rec * line.recAvg);
    line.recTD = Math.round(line.recYds / (18 - q * 6) * rng.f(0.8, 1.2));
  } else if (positionGroup(pos) === 'OL') {
    line.starts = Math.round(gp * (0.7 + q * 0.3));
    line.sacksAllowed = Math.max(0, Math.round(gp * clamp(0.62 - q * 0.36, 0.08, 0.7) + rng.normal(0, 0.6)));
    line.pressures = Math.round(line.sacksAllowed * 3 + gp * rng.f(0.2, 0.8));
    line.penalties = Math.max(0, Math.round(gp * rng.f(0.05, 0.28)));
  } else if (positionGroup(pos) === 'DL') {
    line.tackles = Math.round(gp * (2.2 + q * 3.0) * boost);
    line.tfl = Math.round(line.tackles * (0.14 + q * 0.12) + rng.normal(0, 0.6));
    line.sacks = round(gp * (0.16 + q * 0.62) * boost + rng.f(-0.3, 0.5), 1);
    line.ff = Math.round(gp * clamp(0.03 + q * 0.10, 0.02, 0.2));
    line.pd = Math.round(gp * clamp(0.02 + q * 0.12, 0.01, 0.22));
  } else if (positionGroup(pos) === 'LB') {
    line.tackles = Math.round(gp * (4.2 + q * 4.6) * boost);
    line.tfl = Math.round(line.tackles * (0.08 + q * 0.09) + rng.normal(0, 0.6));
    line.sacks = round(gp * (0.06 + q * 0.32) * boost, 1);
    line.ints = Math.round(gp * clamp(0.02 + q * 0.14, 0.01, 0.2));
    line.pd = Math.round(gp * (0.12 + q * 0.26));
    line.ff = Math.round(gp * clamp(0.02 + q * 0.08, 0.01, 0.14));
  } else if (positionGroup(pos) === 'DB') {
    line.tackles = Math.round(gp * (2.2 + q * 2.6) * boost);
    line.ints = Math.round(gp * (0.10 + q * 0.22) * rng.f(0.6, 1.5));
    line.pd = Math.round(gp * (0.35 + q * 0.55));
    line.ff = Math.round(gp * clamp(0.02 + q * 0.09, 0.01, 0.15));
    line.tfl = Math.round(gp * clamp(0.06 + q * 0.08, 0.01, 0.2));
  } else if (pos === 'K') {
    line.fgAtt = Math.round(gp * (1.3 + q * 0.6));
    line.fgMade = Math.round(line.fgAtt * clamp(0.72 + q * 0.16 + rng.normal(0, 0.04), 0.6, 0.96));
    line.fgPct = line.fgAtt ? round((line.fgMade / line.fgAtt) * 100, 1) : 0;
    line.longFg = Math.round(43 + q * 13 + rng.f(0, 4));
    line.xpMade = Math.round(gp * (3 + q));
  } else if (pos === 'P') {
    line.punts = Math.round(gp * (4.2 + q * 0.8));
    line.puntAvg = round(40 + q * 6.4 + rng.normal(0, 1.1), 1);
    line.inside20 = Math.round(line.punts * clamp(0.24 + q * 0.18, 0.18, 0.46));
    line.longPunt = Math.round(52 + q * 15 + rng.f(0, 5));
  } else {
    line.snaps = Math.round(gp * (5 + q * 1.5));
    line.badSnaps = Math.max(0, Math.round(gp * clamp(0.12 - q * 0.1, 0.01, 0.15)));
  }

  if (final) {
    const impact = clamp(q * 0.62 + (prestige - 2) * 0.07
      + (arc === 'breakout' ? 0.2 : arc === 'finaljump' ? 0.16 : arc === 'limited' ? -0.14 : arc === 'ascending' ? 0.07 : 0)
      + rng.f(-0.05, 0.05), 0.1, 1);
    p.collegeImpact = round(impact, 2);
  }
  return line;
}

function collegeCareer(rng, p, seasons, arc) {
  const lines = [];
  const finalYear = (p.draftYear ?? 2027) - 1;
  for (let i = 0; i < seasons; i++) {
    const year = finalYear - (seasons - 1 - i);
    const games = rng.i(9, 13);
    const final = i === seasons - 1;
    const line = collegeLine(rng, p, games, final, arc);
    lines.push({ season: year, year, final, ...line });
  }
  return lines;
}

export function collegeTotals(p) {
  const totals = {};
  for (const line of p?.collegeStats ?? []) {
    for (const [key, value] of Object.entries(line)) {
      if (typeof value !== 'number' || key === 'season' || key === 'year') continue;
      totals[key] = (totals[key] ?? 0) + value;
    }
  }
  return totals;
}

function collegeSummary(p) {
  const totals = collegeTotals(p);
  const cols = collegeColumns(p.pos).filter(([key]) => key !== 'games');
  const first = cols.find(([key]) => totals[key]) ?? cols[0];
  const parts = [];
  if (totals.games) parts.push(`${totals.games} games`);
  if (first && totals[first[0]] != null) parts.push(`${totals[first[0]]} ${first[1].toLowerCase()}`);
  if (p.collegeStats?.length) parts.push(`${p.collegeStats.length} seasons`);
  return parts.join(' · ');
}

/* ============================================================
   PROSPECT CREATION
   ============================================================ */

const DEV_WEIGHTS = [
  { id: 'xfactor', w: 1 },
  { id: 'superstar', w: 5 },
  { id: 'star', w: 18 },
  { id: 'base', w: 76 },
];

const BASE_COUNTS = {
  QB: 12, RB: 20, FB: 4, WR: 32, TE: 15,
  LT: 11, LG: 10, C: 9, RG: 10, RT: 11,
  DE: 20, DT: 16, OLB: 18, ILB: 13, CB: 28, FS: 9, SS: 9,
  K: 5, P: 4, LS: 3,
};

const MIN_COUNTS = {
  QB: 3, RB: 5, FB: 2, WR: 8, TE: 4,
  LT: 3, LG: 3, C: 3, RG: 3, RT: 3,
  DE: 5, DT: 4, OLB: 5, ILB: 4, CB: 7, FS: 3, SS: 3,
  K: 2, P: 2, LS: 1,
};

const TOP_BASE = {
  QB: 84, RB: 82, FB: 77, WR: 84, TE: 81,
  LT: 83, LG: 81, C: 81, RG: 81, RT: 83,
  DE: 83, DT: 81, OLB: 82, ILB: 79, CB: 83, FS: 80, SS: 79,
  K: 78, P: 77, LS: 71,
};

const CLASS_THEMES = [
  { id: 'balanced', label: 'Balanced class', w: 27, boost: {}, note: 'Every position group has a normal spread of talent.' },
  { id: 'qb', label: 'Quarterback class', w: 12, boost: { QB: 0.13 }, note: 'Quarterbacks are the story of this class.' },
  { id: 'skill', label: 'Skill-position class', w: 14, boost: { RB: 0.09, WR: 0.13, TE: 0.07 }, note: 'The playmakers are unusually deep.' },
  { id: 'trench', label: 'Trench-heavy class', w: 14, boost: { OL: 0.14, DL: 0.10 }, note: 'The line groups are the strength of the class.' },
  { id: 'defense', label: 'Defensive class', w: 14, boost: { DL: 0.07, LB: 0.12, DB: 0.10 }, note: 'Defensive talent runs deep this year.' },
  { id: 'topheavy', label: 'Top-heavy class', w: 9, boost: {}, note: 'A handful of blue chips then a steep drop.' },
  { id: 'deep', label: 'Deep class', w: 10, boost: { WR: 0.04, CB: 0.04, RB: 0.03 }, note: 'Plenty of NFL bodies from the first round to the seventh.' },
];

const PREMIUM_POSITIONS = [
  { pos: 'QB', w: 3 }, { pos: 'WR', w: 2 }, { pos: 'CB', w: 2 }, { pos: 'DE', w: 2 },
  { pos: 'OL', w: 2 }, { pos: 'DT', w: 1 }, { pos: 'LB', w: 1 }, { pos: 'RB', w: 1 }, { pos: 'TE', w: 1 },
];

function classCounts(rng, size, factors) {
  const counts = {};
  let total = 0;
  for (const pos of POS_ORDER) {
    const group = positionGroup(pos);
    const scale = 0.9 + (factors[group] ?? 1) * 0.18;
    const variety = rng.f(0.84, 1.16);
    counts[pos] = Math.max(MIN_COUNTS[pos] ?? 1, Math.round((BASE_COUNTS[pos] ?? 2) * scale * variety));
    total += counts[pos];
  }
  const elastic = ['WR', 'CB', 'RB', 'DE', 'OLB', 'DT', 'ILB', 'TE', 'FS', 'SS', 'FB'];
  let guard = 0;
  while (total < size && guard++ < 400) {
    const pos = rng.pick(elastic);
    counts[pos] = (counts[pos] ?? 0) + 1;
    total++;
  }
  while (total > size && guard++ < 500) {
    const open = elastic.filter((pos) => (counts[pos] ?? 0) > (MIN_COUNTS[pos] ?? 1));
    if (!open.length) break;
    open.sort((a, b) => (counts[b] ?? 0) - (counts[a] ?? 0));
    counts[open[0]]--;
    total--;
  }
  return counts;
}

function topGradeFor(pos, factors, theme, rng) {
  const group = positionGroup(pos);
  let top = (TOP_BASE[pos] ?? 79)
    + (factors[group] - 1) * 9
    + (theme.boost?.[group] ?? 0) * 11
    + rng.normal(0, 1.9);
  return clamp(top, 74, 90);
}

function targetForRank(top, k, n, rng) {
  if (k === 0) return top;
  if (k === 1) return top - rng.f(1, 4);
  if (k === 2) return top - rng.f(3, 7);
  const share = Math.pow((k - 1) / Math.max(1, n - 1), 0.82);
  const spread = (top - 61) * rng.f(0.76, 0.96);
  return top - 3 - share * spread + rng.normal(0, 1.2);
}

function classSize(rng, theme) {
  if (theme.id === 'deep') return rng.weighted([{ n: 300, w: 3 }, { n: 318, w: 4 }, { n: 332, w: 3 }, { n: 345, w: 1 }], (x) => x.w).n;
  if (theme.id === 'topheavy') return rng.i(252, 282);
  return rng.weighted([
    { n: 256, w: 22 }, { n: 264, w: 26 }, { n: 272, w: 22 },
    { n: 282, w: 15 }, { n: 292, w: 9 }, { n: 305, w: 5 }, { n: 322, w: 2 },
  ], (x) => x.w).n;
}

function eliteCountFor(rng, theme) {
  const extra = theme.id === 'topheavy' ? 2 : theme.id === 'deep' ? -1 : 0;
  const roll = rng.weighted([
    { n: 0, w: 14 }, { n: 1, w: 27 }, { n: 2, w: 27 },
    { n: 3, w: 19 }, { n: 4, w: 9 }, { n: 5, w: 4 },
  ], (x) => x.w).n;
  return clamp(roll + extra, 0, 5);
}

function makeScoutName(rng) {
  const first = rng.pick(FIRST_NAMES);
  const last = rng.pick(LAST_NAMES);
  return { firstName: first, lastName: last, name: `${first} ${last}` };
}

function makeScout(rng, used) {
  const specialty = rng.pick(SCOUT_SPECIALTIES.filter((s) => !used.has(s.id)));
  used.add(specialty.id);
  const person = makeScoutName(rng);
  const rating = clamp(Math.round(46 + rng.f(0, 46)), 42, 94);
  return {
    id: `sc_${Math.floor(rng.f(100000, 999999))}`,
    name: person.name,
    firstName: person.firstName,
    lastName: person.lastName,
    role: 'Scout',
    specialty: specialty.id,
    specialtyLabel: specialty.label,
    focus: 'ALL',
    rating,
    color: rng.pick(['#0e7490', '#b45309', '#4d7c0f', '#6d28d9', '#0369a1', '#be185d', '#475569']),
    bias: {
      ovr: round(rng.f(-4.5, 4.5), 1),
      pot: round(rng.f(-4.5, 4.5), 1),
      ath: round(rng.f(-6, 6), 1),
    },
    preference: rng.pick(['tools', 'production', 'upside', 'ready']),
  };
}

function makeScouts(rng, count) {
  const out = [];
  const used = new Set();
  for (let i = 0; i < count; i++) out.push(makeScout(rng, used));
  return out;
}

function buildProspect(rng, opts) {
  const { pos, target, classYear, classId } = opts;
  const archetype = opts.archetype;
  const age = opts.age;
  const dev = rng.weighted(DEV_WEIGHTS, (d) => d.w);
  const headroomBase = target >= 82 ? rng.f(5, 18) : target >= 76 ? rng.f(4, 16) : rng.f(2, 14);
  const headroom = clamp(Math.round(headroomBase * (DEV_TRAIT_MAP[dev.id]?.capMult ?? 0.95)), 1, 24);

  const firstName = rng.pick(FIRST_NAMES);
  const lastName = rng.pick(LAST_NAMES);
  const college = rng.pick(COLLEGES);
  const jerseyPool = JERSEY_POOL[pos] ?? [rng.i(1, 99)];

  const p = makePlayer(rng, {
    id: opts.id,
    pos,
    age,
    experience: 0,
    firstName,
    lastName,
    college,
    targetOvr: clamp(Math.round(target), 54, 92),
    devTraitId: dev.id,
    potentialBoost: headroom,
    jersey: rng.pick(jerseyPool),
  });

  p.prospect = true;
  p.experience = 0;
  p.draftYear = classYear;
  p.classId = classId;
  p.archetype = { id: archetype.id, label: archetype.label, desc: archetype.desc };
  p.archetypeId = archetype.id;
  p.physical = physicalFor(rng, pos, archetype, p.overall);
  applyArchetype(p, archetype, p.physical);
  p.potential = clamp(p.overall + headroom, p.overall, 98);

  p.college = college;
  p.collegeConf = collegeConference(college);
  p.collegePrestige = collegePrestige(college);
  p.hometown = rng.pick(HOMETOWNS);
  p.jersey = p.jersey ?? rng.pick(jerseyPool);
  p.yearsInCollege = clamp(Math.round(p.age - 19 + (rng.b(0.22) ? 0 : -1)), 1, 4);
  p.collegeClass = ['Freshman', 'Sophomore', 'Junior', 'Senior'][p.yearsInCollege - 1] ?? 'Junior';
  p.collegeArc = pickArc(rng);
  p.collegeStats = collegeCareer(rng, p, p.yearsInCollege, p.collegeArc);
  p.collegeSummary = collegeSummary(p);
  p.readiness = readinessFor(p);
  p.ceiling = p.potential;
  p.floor = clamp(p.overall - rng.i(1, 8), 40, 96);
  p.ceilingLabel = ceilingLabelFor(p.potential);
  p.projection = initialProjection(p);
  p.rank = 0;
  p.prevRank = 0;
  p.move = 0;
  p.posRank = 0;
  p.projectedRound = null;
  p.projectedPick = null;
  p.projectedPickLow = null;
  p.projectedPickHigh = null;
  p.projectionLabel = 'Unranked';
  p.roundLabel = '';
  p.draftGrade = 'pfa';
  p.draftRound = null;
  p.draftPick = null;
  p.draftTeamId = null;
  p.combine = null;
  p.proDay = null;
  p.scouting = { confidence: 0, level: 1, breakdown: null, history: [] };
  p.strengths = attributeNotes(p, 3);
  p.weaknesses = attributeNotes(p, 3, true);
  p.tags = [p.collegeConf, p.archetype.label, p.collegeClass];
  return p;
}

function readinessFor(p) {
  const gap = Math.max(0, (p.potential ?? p.overall) - (p.overall ?? 50));
  const score = (p.overall ?? 50) + (p.age >= 22 ? 2 : 0) - gap * 0.2;
  if (score >= 80) return 'Day-one starter';
  if (score >= 76) return 'Year-one contributor';
  if (score >= 72) return 'Rotational player';
  if (score >= 67) return 'Developmental';
  return 'Practice-squad candidate';
}

function ceilingLabelFor(pot) {
  if (pot >= 94) return 'All-Pro ceiling';
  if (pot >= 88) return 'Franchise ceiling';
  if (pot >= 82) return 'Starter ceiling';
  if (pot >= 75) return 'Rotational ceiling';
  return 'Depth ceiling';
}

function attributeNotes(p, n, weak = false) {
  const list = attrsFor(p.pos).map(([key, label]) => ({ key, label, value: p.attrs?.[key] ?? 50 }));
  list.sort((a, b) => (weak ? a.value - b.value : b.value - a.value));
  return list.slice(0, n);
}

function initialProjection(p) {
  const impact = p.collegeImpact ?? 0.5;
  const athletic = athleticScore(p.physical);
  return clamp((p.overall ?? 50) * 0.57 + (p.potential ?? 50) * 0.33 + impact * 4.6 + athletic * 0.06, 35, 99);
}

/* ============================================================
   CLASS GENERATION
   ============================================================ */

function generateClass(league, seed, classYear, seasonIndex) {
  const rng = new RNG(seed);
  const theme = rng.weighted(CLASS_THEMES, (t) => t.w);
  const factors = {};
  for (const group of GROUPS) {
    factors[group] = clamp(0.82 + rng.f(-0.08, 0.28) + (theme.boost?.[group] ?? 0) * 0.5, 0.72, 1.3);
  }

  const size = classSize(rng, theme);
  const counts = classCounts(rng, size, factors);
  const classKey = `c${classYear}_${(hashSeed(`${league.id ?? 'league'}:${seasonIndex}:${classYear}`) >>> 0).toString(36)}`;
  const eliteCount = eliteCountFor(rng, theme);
  const generational = eliteCount > 0 && rng.b(0.08);

  const blueByPos = new Map();
  for (let i = 0; i < eliteCount; i++) {
    const chosen = rng.weighted(PREMIUM_POSITIONS, (x) => x.w).pos;
    const grade = i === 0 && generational ? rng.f(87, 92) : rng.f(82, 86.5);
    const list = blueByPos.get(chosen) ?? [];
    list.push(grade);
    blueByPos.set(chosen, list);
  }

  const prospects = [];
  let seq = 0;
  for (const pos of POS_ORDER) {
    const n = counts[pos] ?? 0;
    if (!n) continue;
    const group = positionGroup(pos);
    const top = topGradeFor(pos, factors, theme, rng);
    const blues = blueByPos.get(pos) ?? [];
    for (let k = 0; k < n; k++) {
      let target;
      if (blues.length) target = blues.shift();
      else target = targetForRank(top, k, n, rng);
      target = clamp(target, 54, 93);

      const age = rng.weighted([
        { a: 20, w: 7 }, { a: 21, w: 27 }, { a: 22, w: 36 }, { a: 23, w: 24 }, { a: 24, w: 6 },
      ], (x) => x.w).a;
      const archetype = rng.weighted(archetypesFor(pos), (a) => a.w ?? 1);
      const id = `pr_${classKey}_${String(seq++).padStart(3, '0')}`;
      const p = buildProspect(rng, { id, pos, target, classYear, classId: classKey, age, archetype });
      p.rank = 0;
      prospects.push(p);
    }
  }

  rebuildRanks(prospects);

  const strengthList = GROUPS
    .map((group) => ({ group, factor: factors[group] }))
    .sort((a, b) => b.factor - a.factor);
  const info = {
    version: PROSPECT_VERSION,
    classId: classKey,
    classYear,
    seasonIndex,
    generatedAt: Date.now(),
    size: prospects.length,
    profile: {
      themeId: theme.id,
      theme: theme.label,
      note: theme.note,
      factors,
      strongest: strengthList[0],
      weakest: strengthList[strengthList.length - 1],
      eliteCount,
      generational,
      blueChips: prospects.filter((p) => (p.overall ?? 0) >= 82).length,
    },
    archived: false,
    combine: false,
    proDays: false,
    stockWeek: 0,
    scoutWeek: 0,
  };

  return { prospects, info };
}

/* ============================================================
   RANKINGS AND PROJECTIONS
   ============================================================ */

export function scoutingLevel(conf) {
  if ((conf ?? 0) >= 0.86) return 4;
  if ((conf ?? 0) >= 0.56) return 3;
  if ((conf ?? 0) >= 0.24) return 2;
  return 1;
}

export function gradeFor(conf) {
  if ((conf ?? 0) >= 0.94) return 'A';
  if ((conf ?? 0) >= 0.8) return 'B';
  if ((conf ?? 0) >= 0.58) return 'C';
  if ((conf ?? 0) >= 0.34) return 'D';
  return '—';
}

export function levelLabel(level) {
  return SCOUT_LEVELS.find((l) => l.level === level)?.label ?? 'Basic Information';
}

function setProjectionFields(p) {
  const rank = p.rank ?? 0;
  if (rank >= 1 && rank <= 224) {
    const roundNo = Math.ceil(rank / 32);
    const pick = ((rank - 1) % 32) + 1;
    p.projectedRound = roundNo;
    p.projectedPick = pick;
    p.projectedPickLow = Math.max(1, rank - 5);
    p.projectedPickHigh = Math.min(224, rank + 5);
    p.projectionLabel = `${ordinal(roundNo)} round · No. ${rank}`;
    p.roundLabel = `${ordinal(roundNo)}-round grade`;
    p.draftGrade = roundNo === 1 ? 'first' : roundNo === 2 ? 'second' : roundNo <= 4 ? 'day2' : roundNo <= 7 ? 'day3' : 'priority';
  } else {
    p.projectedRound = null;
    p.projectedPick = null;
    p.projectedPickLow = null;
    p.projectedPickHigh = null;
    p.projectionLabel = 'Priority free agent';
    p.roundLabel = 'Priority free agent';
    p.draftGrade = 'priority';
  }
}

function rebuildRanks(prospects) {
  const previous = new Map(prospects.map((p) => [p.id, p.rank ?? 0]));
  prospects.sort((a, b) => (b.projection ?? 0) - (a.projection ?? 0)
    || (b.overall ?? 0) - (a.overall ?? 0)
    || String(a.id).localeCompare(String(b.id)));
  const posCount = {};
  prospects.forEach((p, i) => {
    const old = previous.get(p.id) ?? 0;
    p.rank = i + 1;
    p.prevRank = old || p.rank;
    p.move = p.prevRank - p.rank;
    p.posRank = (posCount[p.pos] = (posCount[p.pos] ?? 0) + 1);
    setProjectionFields(p);
  });
}

/* ============================================================
   CLASS LIFECYCLE
   ============================================================ */

function userTeamOf(league) {
  return league?.teams?.[league.playerTeamId] ?? null;
}

function classList(league) {
  return league?.draft?.prospects ?? league?.draftClass ?? [];
}

export function classProspects(league) {
  const onClock = league?.draft?.prospects;
  if (onClock?.length) return onClock;
  return league?.draftClass ?? [];
}

export function currentClassInfo(league) {
  return league?.draftClassInfo ?? null;
}

function classSeed(league, seasonIndex, classYear) {
  return hashSeed(`${league.id ?? 'league'}:${seasonIndex}:${classYear}:${league.seed ?? 1}`);
}

export function ensureDraftClass(league) {
  if (!league || !league.teams) return [];
  league.draftHistory = league.draftHistory ?? [];
  const seasonIndex = league.seasonIndex ?? 0;
  const info = league.draftClassInfo;

  // the class for this season is already here: never regenerate it
  if (league.draftClass?.length && info && info.seasonIndex === seasonIndex) {
    return league.draftClass;
  }

  // an older save holds a class with no stamp: adopt it as this season's
  if (league.draftClass?.length && !info) {
    const year = league.draftClass[0]?.draftYear ?? (league.seasonYear + 1);
    const classId = league.draftClass[0]?.classId ?? `c${year}_legacy`;
    const rng = new RNG(classSeed(league, seasonIndex, year));
    for (const p of league.draftClass) normalizeProspect(p, rng, classId, year);
    league.draftClassInfo = {
      version: PROSPECT_VERSION, classId, classYear: year, seasonIndex,
      generatedAt: Date.now(), size: league.draftClass.length,
      profile: legacyProfile(league.draftClass),
      archived: false,
      combine: !!league.draftClass[0]?.combine,
      proDays: !!league.draftClass[0]?.proDay,
      stockWeek: league.phase === 'regular' ? (league.week ?? 0) : 0,
      scoutWeek: 0,
    };
    initTeamScouting(league, rng);
    initUserClassScouting(league, rng);
    league.combine = league.combine ?? (league.draftClass[0]?.combine ? combineSummary(league, league.draftClassInfo) : null);
    league.proDays = league.proDays ?? null;
    return league.draftClass;
  }

  // a class from a season that is over and was never archived
  if (league.draftClass?.length && info && info.seasonIndex !== seasonIndex) {
    archiveUndrafted(league, league.draftClass, info);
  }

  const classYear = (league.seasonYear ?? 2026) + 1;
  const data = generateClass(league, classSeed(league, seasonIndex, classYear), classYear, seasonIndex);
  league.draftClass = data.prospects;
  league.draftClassInfo = data.info;
  league.combine = null;
  league.proDays = null;

  const rng = new RNG(classSeed(league, seasonIndex, classYear) ^ 0x9e3779b9);
  initTeamScouting(league, rng);
  initUserClassScouting(league, rng);
  classNews(league, data.info, data.prospects, rng);
  return league.draftClass;
}

function normalizeProspect(p, rng, classId, classYear) {
  p.classId = p.classId ?? classId;
  p.draftYear = p.draftYear ?? classYear;
  if (!p.archetype) {
    const list = archetypesFor(p.pos);
    const a = list[Math.abs(hashSeed(String(p.id))) % list.length];
    p.archetype = { id: a.id, label: a.label, desc: a.desc };
    p.archetypeId = a.id;
  }
  if (!p.physical) p.physical = physicalFor(rng, p.pos, p.archetype, p.overall ?? 72);
  if (!p.collegeConf) p.collegeConf = collegeConference(p.college);
  if (!p.collegePrestige) p.collegePrestige = collegePrestige(p.college);
  if (!p.hometown) p.hometown = rng.pick(HOMETOWNS);
  if (!p.yearsInCollege) p.yearsInCollege = clamp((p.age ?? 22) - 19, 1, 4);
  if (!p.collegeClass) p.collegeClass = ['Freshman', 'Sophomore', 'Junior', 'Senior'][p.yearsInCollege - 1] ?? 'Junior';
  if (!p.collegeStats?.length) {
    p.collegeArc = p.collegeArc ?? pickArc(rng);
    p.collegeStats = collegeCareer(rng, p, p.yearsInCollege, p.collegeArc);
    p.collegeSummary = collegeSummary(p);
  }
  if (!p.readiness) p.readiness = readinessFor(p);
  if (!p.ceiling) p.ceiling = p.potential ?? p.overall;
  if (!p.floor) p.floor = clamp((p.overall ?? 60) - rng.i(1, 8), 40, 96);
  if (!p.ceilingLabel) p.ceilingLabel = ceilingLabelFor(p.potential ?? p.overall);
  if (!p.strengths?.length) p.strengths = attributeNotes(p, 3);
  if (!p.weaknesses?.length) p.weaknesses = attributeNotes(p, 3, true);
  if (!p.projection) p.projection = initialProjection(p);
  p.prospect = true;
  p.draftRound = p.draftRound ?? null;
  p.draftPick = p.draftPick ?? null;
  p.combine = p.combine ?? null;
  p.proDay = p.proDay ?? null;
  p.scouting = p.scouting ?? { confidence: 0, level: 1, breakdown: null, history: [] };
}

function legacyProfile(prospects) {
  const factors = {};
  for (const group of GROUPS) {
    const list = prospects.filter((p) => positionGroup(p.pos) === group);
    const best = list.length ? Math.max(...list.map((p) => p.overall ?? 0)) : 55;
    factors[group] = round(best / 84, 2);
  }
  return {
    theme: 'Imported class', note: 'A class from an earlier save, adopted for this season.',
    factors, eliteCount: prospects.filter((p) => (p.overall ?? 0) >= 82).length,
    generational: false, blueChips: prospects.filter((p) => (p.overall ?? 0) >= 82).length,
  };
}

function archiveUndrafted(league, prospects, info) {
  if (!prospects?.length || info?.archived) return;
  archiveClass(league, null, prospects, info, true);
  info.archived = true;
}

function initUserClassScouting(league, rng) {
  const team = userTeamOf(league);
  if (!team?.scouting) return;
  const list = classList(league);
  for (const p of list) {
    if (p.scouting?.breakdown && p.scouting?.level && (p.scouting?.confidence ?? 0) > 0) continue;
    const current = p.scouting?.confidence ?? 0;
    const conf = current > 0 ? current : round(rng.f(0.04, 0.13), 2);
    const report = reportFor(team, p, conf);
    p.scouting = {
      confidence: conf,
      level: scoutingLevel(conf),
      breakdown: report,
      history: p.scouting?.history ?? [],
    };
  }
}

/* ============================================================
   NEWS HELPERS
   ============================================================ */

function pushProspectNews(league, data) {
  if (!league || !data?.headline) return;
  const item = {
    id: uid('pn'),
    type: data.type ?? 'prospect',
    headline: data.headline,
    body: data.body ?? '',
    teamId: data.teamId ?? null,
    relatedTeamIds: data.relatedTeamIds ?? [],
    playerId: null,
    prospectId: data.prospect?.id ?? null,
    prospectName: data.prospect ? `${data.prospect.firstName} ${data.prospect.lastName}` : null,
    priority: data.priority ?? 2,
    week: data.week ?? league.week ?? 0,
    season: league.seasonYear,
    seasonIndex: league.seasonIndex,
    phase: league.phase,
    ts: Date.now(),
  };
  league.news = [item, ...(league.news ?? [])].slice(0, 400);
}

function classNews(league, info, prospects, rng) {
  const top = prospects.slice().sort((a, b) => (b.projection ?? 0) - (a.projection ?? 0))[0];
  if (!top) return;
  const texts = [];
  texts.push(`The ${info.classYear} draft class is loaded: ${prospects.length} prospects, ${info.profile?.theme?.toLowerCase() ?? 'a balanced group'}.`);
  pushProspectNews(league, {
    type: 'draft',
    headline: `${info.classYear} draft class opens with ${top.pos} ${top.firstName} ${top.lastName} at the top`,
    body: texts.concat([
      `${top.firstName} ${top.lastName} of ${top.college} is the early consensus No. 1: ${top.projectionLabel}, ${top.roundLabel}.`,
      `The class is ${info.profile?.theme?.toLowerCase() ?? 'balanced'}. ${info.profile?.note ?? ''}`,
      `Scouting departments around the league are opening their files. The draft is at the end of the season.`,
    ]).join(' '),
    priority: 2,
    prospect: top,
    week: 0,
  });

  if (info.profile?.generational) {
    pushProspectNews(league, {
      type: 'draft',
      headline: `A generational prospect headlines the ${info.classYear} class`,
      body: `${top.firstName} ${top.lastName} (${top.pos}, ${top.college}) is the early No. 1 in the public projections, with a ${top.roundLabel}. Scouts are already calling him the best player in the class.`,
      priority: 3,
      prospect: top,
      week: 0,
    });
  }

  const qb = prospects.filter((p) => p.pos === 'QB').sort((a, b) => (b.projection ?? 0) - (a.projection ?? 0))[0];
  if (info.profile?.themeId === 'qb' && qb) {
    pushProspectNews(league, {
      type: 'prospect',
      headline: `Quarterback class: ${qb.firstName} ${qb.lastName} leads the ${info.classYear} group`,
      body: `${qb.firstName} ${qb.lastName} of ${qb.college} is the first quarterback off the board in early projections. ${qb.archetype?.label ?? 'A pocket passer'} — ${qb.collegeSummary}.`,
      priority: 2,
      prospect: qb,
      week: 0,
    });
  }

  const small = prospects
    .filter((p) => (p.collegePrestige ?? 3) <= 2 && (p.projection ?? 0) >= 74)
    .sort((a, b) => (b.projection ?? 0) - (a.projection ?? 0))[0];
  if (small) {
    pushProspectNews(league, {
      type: 'prospect',
      headline: `Small-school riser: ${small.firstName} ${small.lastName} from ${small.college}`,
      body: `The ${small.pos} from ${small.college} (${small.collegeConf}) has climbed into the Day 2 conversation. ${small.collegeSummary}.`,
      priority: 2,
      prospect: small,
      week: 0,
    });
  }
}

/* ============================================================
   SCOUTING
   ============================================================ */

function scoutingBudget(s) {
  return 1_000_000 + (s?.level ?? 60) * 18_000 + (s?.scouts?.length ?? 0) * 120_000;
}

function createScouting(league, rng, team) {
  const level = clamp(Math.round(44 + (team.reputation ?? 60) * 0.30 + rng.normal(0, 6)), 38, 92);
  const scouts = makeScouts(rng, team.isPlayer || team.id === league.playerTeamId ? 3 : rng.i(2, 4));
  return {
    version: PROSPECT_VERSION,
    level,
    budget: scoutingBudget({ level, scouts }),
    spent: 0,
    scouts,
    board: {},
    assignments: {},
    lastWeek: -1,
    lastSeason: league.seasonIndex ?? 0,
  };
}

function initTeamScouting(league, rng) {
  const list = classList(league);
  for (const team of Object.values(league.teams ?? {})) {
    if (!team) continue;
    if (!team.scouting) team.scouting = createScouting(league, rng, team);
    else {
      team.scouting.board = {};
      team.scouting.assignments = {};
      team.scouting.spent = 0;
      team.scouting.lastWeek = -1;
      team.scouting.lastSeason = league.seasonIndex ?? 0;
      if (!team.scouting.scouts?.length) team.scouting.scouts = makeScouts(rng, 3);
      team.scouting.budget = scoutingBudget(team.scouting);
    }
    if (team.id !== league.playerTeamId) buildAIBoard(league, team, rng, list);
  }
}

function pickScoutFor(team, pos) {
  const scouts = team?.scouting?.scouts ?? [];
  if (!scouts.length) return null;
  const group = positionGroup(pos);
  const specialty = SCOUT_SPECIALTIES.find((s) => s.groups.includes(group))?.id ?? null;
  const scored = scouts.map((s) => {
    let score = s.rating ?? 60;
    if (s.focus === 'ALL' || s.focus === group || s.focus === pos) score += 4;
    if (specialty && s.specialty === specialty) score += 6;
    if (s.specialty === 'PHYS' && ['RB', 'WR', 'CB', 'DE'].includes(pos)) score += 2;
    if (s.specialty === 'POT') score += 1;
    return { s, score };
  });
  scored.sort((a, b) => b.score - a.score);
  return scored[0]?.s ?? null;
}

function accuracyFor(team, scout, pos) {
  const dept = team?.scouting?.level ?? 60;
  const group = positionGroup(pos);
  const specialty = SCOUT_SPECIALTIES.find((s) => s.groups.includes(group))?.id;
  let acc = dept;
  if (scout) {
    acc += (scout.rating - 65) * 0.18;
    if (scout.specialty === specialty) acc += 5;
    if (scout.focus === group || scout.focus === pos) acc += 3;
    if (scout.specialty === 'PHYS') acc += 2;
    if (scout.specialty === 'POT') acc += 2;
  }
  return clamp(acc, 30, 96);
}

function reportFor(team, p, conf, opts = {}) {
  const assignedId = team?.scouting?.assignments?.[p.id];
  const assigned = assignedId ? (team.scouting.scouts ?? []).find((s) => s.id === assignedId) : null;
  const scout = opts.scout ?? assigned ?? pickScoutFor(team, p.pos);
  const level = scoutingLevel(conf);
  const acc = accuracyFor(team, scout, p.pos);
  const rng = new RNG(hashSeed(`${team?.id ?? 'team'}:${p.id}:${level}:${Math.round((conf ?? 0) * 100)}:${scout?.id ?? 'dept'}`));
  const err = clamp(
    (level === 4 ? 2 : level === 3 ? 5 : level === 2 ? 10 : 22) + (96 - acc) * 0.06,
    0.8, 24,
  );
  const schema = attrsFor(p.pos);
  const range = (value) => ({
    min: clamp(Math.round(value - err), 20, 99),
    max: clamp(Math.round(value + err), 20, 99),
  });
  const mid = (value) => clamp(Math.round(value + rng.normal(0, err * 0.22)), 20, 99);

  const ordered = schema
    .map(([key, label]) => ({ key, label, value: p.attrs?.[key] ?? 50 }))
    .sort((a, b) => b.value - a.value);
  const strengths = level >= 2 ? ordered.slice(0, 3).map((x) => ({ k: x.key, label: x.label, v: x.value })) : [];
  const weaknesses = level >= 2 ? ordered.slice(-3).reverse().map((x) => ({ k: x.key, label: x.label, v: x.value })) : [];

  const opinions = [];
  if (level >= 2) {
    const scouts = (team?.scouting?.scouts ?? []).slice(0, 3);
    for (const s of scouts) {
      const srng = new RNG(hashSeed(`${s.id}:${p.id}:${level}:${Math.round((conf ?? 0) * 100)}`));
      const bias = s.bias ?? { ovr: 0, pot: 0, ath: 0 };
      const sErr = clamp(err + (85 - (s.rating ?? 60)) * 0.16, 1, 26);
      opinions.push({
        scoutId: s.id,
        name: s.name,
        role: s.specialtyLabel ?? 'Scout',
        overall: clamp(Math.round(p.overall + bias.ovr * (1 - conf) + srng.normal(0, sErr * 0.30)), 20, 99),
        potential: clamp(Math.round(p.potential + bias.pot * (1 - conf) + srng.normal(0, sErr * 0.38)), 20, 99),
        grade: gradeFor(conf),
        note: bias.ovr > 1.4 ? 'Higher on the tape than the consensus.'
          : bias.ovr < -1.4 ? 'More skeptical than the rest of the room.'
            : bias.ath > 3 ? 'Loves the physical traits.'
              : 'In line with the department.',
      });
    }
  }

  const notes = level >= 4
    ? `Final report on ${p.firstName} ${p.lastName}. ${p.archetype?.label ?? 'Balanced'} from ${p.college}; ${p.readiness}.`
    : level === 3
      ? `Detailed report. The department has graded every trait and the testing numbers.`
      : level === 2
        ? `Initial evaluation. The department has a working grade and a short list of strengths and concerns.`
        : `Basic file only: position, measurements, college and the public projection.`;

  const attrRanges = level >= 3
    ? schema.map(([key, label]) => {
      const value = p.attrs?.[key] ?? 50;
      const jitter = level >= 4 ? 1 : Math.max(1, Math.round(err * 0.38));
      return {
        key, label,
        min: clamp(value + Math.round(scout?.bias?.ovr ?? 0) - jitter, 20, 99),
        max: clamp(value + Math.round(scout?.bias?.ovr ?? 0) + jitter, 20, 99),
        exact: level >= 4,
      };
    })
    : [];

  return {
    confidence: round(conf ?? 0, 2),
    level,
    grade: gradeFor(conf),
    scoutId: scout?.id ?? null,
    scoutName: scout?.name ?? 'Scouting department',
    overallRange: level >= 2 ? range(p.overall) : null,
    potentialRange: level >= 2 ? range(p.potential) : null,
    overallKnown: level >= 2 ? mid(p.overall) : null,
    potentialKnown: level >= 2 ? mid(p.potential) : null,
    strengths,
    weaknesses,
    devTrait: level >= 3 ? (p.devTraitHidden ? 'hidden' : p.devTrait) : null,
    personality: level >= 4 ? p.personality : null,
    readiness: level >= 2 ? p.readiness : null,
    ceiling: level >= 4 ? p.potential : null,
    floor: level >= 4 ? p.floor : null,
    ceilingLabel: level >= 4 ? p.ceilingLabel : null,
    bustRisk: level >= 4 ? clamp(round((90 - (p.potential ?? 60)) / 45 + ((p.potential ?? 60) - (p.overall ?? 60) < 7 ? 0.2 : 0), 2), 0, 1) : null,
    attrRanges,
    opinions,
    notes,
    school: p.college,
    height: p.height,
    weight: p.weight,
    age: p.age,
    jersey: p.jersey,
  };
}

export function scoutingFor(league, team, prospect) {
  if (!prospect) return null;
  if (!team || team.id === league?.playerTeamId || team.isPlayer) {
    return prospect.scouting?.breakdown ?? null;
  }
  const entry = team?.scouting?.board?.[prospect.id];
  return entry?.report ?? null;
}

function evaluateForBoard(team, p, conf) {
  const scout = pickScoutFor(team, p.pos);
  const acc = accuracyFor(team, scout, p.pos);
  const rng = new RNG(hashSeed(`${team.id}:${p.id}:${Math.round(conf * 100)}`));
  const err = clamp((1 - conf) * 20 + (96 - acc) * 0.10, 0.5, 23);
  const bias = scout?.bias?.ovr ?? 0;
  const ovr = clamp(Math.round(p.overall + bias * (1 - conf) + rng.normal(0, err * 0.35)), 20, 99);
  const pot = clamp(Math.round(p.potential + (scout?.bias?.pot ?? 0) * (1 - conf) + rng.normal(0, err * 0.45)), ovr, 99);
  const jitter = Math.round(err);
  return {
    ovr,
    pot,
    ovrMin: clamp(ovr - jitter, 20, 99),
    ovrMax: clamp(ovr + jitter, 20, 99),
    potMin: clamp(pot - jitter, 20, 99),
    potMax: clamp(pot + jitter, 20, 99),
    conf: round(conf, 2),
    level: scoutingLevel(conf),
    grade: gradeFor(conf),
    scoutId: scout?.id ?? null,
    report: null,
  };
}

function needScore(team, pos) {
  const have = (team.roster ?? []).filter((p) => p.pos === pos);
  const target = ROSTER_TARGET[pos] ?? 1;
  const best = have.length ? Math.max(...have.map((p) => p.overall ?? 50)) : 0;
  let score = 0;
  if (have.length < target) score += (target - have.length) * 1.1;
  if (best < 75) score += (75 - best) / 12;
  if (['QB', 'WR', 'CB', 'DE', 'LT'].includes(pos) && best < 82) score += 0.9;
  if (have.length && have.reduce((a, p) => a + (p.age ?? 26), 0) / have.length > 29.5) score += 0.5;
  return score;
}

function priorityPositions(team) {
  return POS_ORDER.map((pos) => ({ pos, score: needScore(team, pos) }))
    .sort((a, b) => b.score - a.score);
}

function boardCandidateScore(team, p, needs) {
  const need = needs.find((n) => n.pos === p.pos)?.score ?? 0;
  const phil = team.philosophy;
  const potWeight = phil === 'win_now' ? 0.22 : phil === 'rebuild' || phil === 'draft_guru' ? 0.42 : 0.32;
  const upside = (p.potential ?? 60) - (p.overall ?? 60);
  return (p.projection ?? 50) + need * 5 + upside * potWeight;
}

function buildAIBoard(league, team, rng, list) {
  if (!team.scouting || !list?.length) return;
  const needs = priorityPositions(team);
  const target = clamp(Math.round(50 + (team.scouting.level ?? 60) * 0.9), 72, 138);
  const scored = list.map((p) => ({ p, score: boardCandidateScore(team, p, needs) + rng.normal(0, 4) }));
  scored.sort((a, b) => b.score - a.score);
  for (const { p } of scored.slice(0, target)) {
    const conf = clamp(rng.f(0.16, 0.44) + (team.scouting.level ?? 60) / 600, 0.1, 0.72);
    team.scouting.board[p.id] = evaluateForBoard(team, p, conf);
  }
}

/* ---- weekly scouting ---- */

function userWeekCandidates(league, team, list, count) {
  const needs = priorityPositions(team);
  const focus = new Set((team.scouting?.scouts ?? []).map((s) => s.focus).filter((f) => f && f !== 'ALL'));
  const scored = list.filter((p) => (p.scouting?.confidence ?? 0) < 0.93).map((p) => {
    const need = needs.find((n) => n.pos === p.pos)?.score ?? 0;
    const group = positionGroup(p.pos);
    let score = 120 - Math.min(120, p.rank ?? 200) * 0.55 + need * 4;
    if (focus.has(group) || focus.has(p.pos)) score += 8;
    if ((p.potential ?? 0) - (p.overall ?? 0) >= 10) score += 4;
    return { p, score };
  });
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, count).map((x) => x.p);
}

function scoutWeekForUser(league, team, list, week) {
  const dept = team.scouting?.level ?? 60;
  const budget = team.scouting?.budget ?? 0;
  const operating = Math.round(budget * 0.04);
  if (operating > 0) {
    team.scouting.budget = Math.max(0, budget - operating);
    team.scouting.spent = (team.scouting.spent ?? 0) + operating;
  }
  const candidates = userWeekCandidates(league, team, list, 12);
  const scouts = team.scouting?.scouts ?? [];
  for (const p of candidates) {
    const conf = p.scouting?.confidence ?? 0;
    if (conf >= 0.93) continue;
    const scout = pickScoutFor(team, p.pos);
    const group = positionGroup(p.pos);
    const focusBonus = scout && (scout.focus === group || scout.focus === p.pos) ? 0.01 : 0;
    const gain = clamp(0.018 + dept / 2400 + focusBonus + (scout ? (scout.rating - 55) / 9000 : 0), 0.015, 0.06);
    const next = clamp(conf + gain, 0, 0.9);
    const oldLevel = scoutingLevel(conf);
    const newLevel = scoutingLevel(next);
    const report = reportFor(team, p, next, { scout });
    const history = (p.scouting?.history ?? []).slice(-9);
    if (newLevel > oldLevel || week % 4 === 0) {
      history.push({
        season: league.seasonYear, week, conf: round(next, 2),
        scoutId: scout?.id ?? null,
        note: newLevel > oldLevel ? `The file moved to ${levelLabel(newLevel)}.` : 'Weekly department notes filed.',
      });
    }
    p.scouting = { confidence: next, level: newLevel, breakdown: report, history };
  }
  team.scouting.lastWeek = week;
}

function scoutWeekForAI(team, list, week, rng) {
  const board = team.scouting?.board ?? {};
  const needs = priorityPositions(team);
  const missing = list.filter((p) => !board[p.id])
    .map((p) => ({ p, score: boardCandidateScore(team, p, needs) + rng.normal(0, 4) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 4);
  for (const { p } of missing) {
    if (Object.keys(board).length >= MAX_BOARD) break;
    const conf = clamp(rng.f(0.14, 0.30) + (team.scouting.level ?? 60) / 700, 0.1, 0.55);
    board[p.id] = evaluateForBoard(team, p, conf);
  }
  const improve = Object.entries(board)
    .map(([id, e]) => ({ id, e }))
    .filter((x) => x.e.conf < 0.92)
    .sort((a, b) => a.e.conf - b.e.conf)
    .slice(0, 6);
  for (const { id, e } of improve) {
    const p = list.find((x) => x.id === id);
    if (!p) continue;
    const conf = clamp(e.conf + rng.f(0.025, 0.075), 0, 0.95);
    board[id] = evaluateForBoard(team, p, conf);
  }
  team.scouting.lastWeek = week;
}

export function updateScouting(league) {
  if (!league?.draftClass?.length) return;
  if (league.draft) return; // scouting is locked while the draft is on the clock
  if (!['preseason', 'regular'].includes(league.phase)) return;
  const info = league.draftClassInfo;
  if (!info) return;
  const week = clamp(league.week ?? 0, 0, 18);
  const from = Math.max(0, (info.scoutWeek ?? 0) + 1);
  if (week < from) return;
  const list = league.draftClass;
  for (let w = from; w <= week; w++) {
    if (w <= 0) continue;
    for (const team of Object.values(league.teams ?? {})) {
      if (!team?.scouting) continue;
      const rng = new RNG(hashSeed(`${info.classId}:scout:${w}:${team.id}`));
      if (team.id === league.playerTeamId) scoutWeekForUser(league, team, list, w);
      else scoutWeekForAI(team, list, w, rng);
    }
  }
  info.scoutWeek = Math.max(info.scoutWeek ?? 0, week);
}

/* ---- scouting actions ---- */

export function scoutProspect(league, team, prospectId) {
  if (!league || !team) return { ok: false, reason: 'No franchise.' };
  const list = classList(league);
  const p = list.find((x) => x.id === prospectId);
  if (!p) return { ok: false, reason: 'That prospect is no longer in this class.' };
  if (!team.scouting) team.scouting = createScouting(league, new RNG(hashSeed(`${team.id}:${league.seasonIndex}`)), team);
  if ((team.scouting.budget ?? 0) < SCOUT_VISIT_COST) {
    return { ok: false, reason: 'No scouting budget left. Fund the department in the Draft Room.' };
  }
  const assignedId = team.scouting.assignments?.[p.id];
  const assigned = assignedId ? (team.scouting.scouts ?? []).find((s) => s.id === assignedId) : null;
  const scout = assigned ?? pickScoutFor(team, p.pos);
  const dept = team.scouting.level ?? 60;
  const group = positionGroup(p.pos);
  const focusBonus = scout && (scout.focus === group || scout.focus === p.pos) ? 0.03 : 0;
  const rng = new RNG(hashSeed(`${p.id}:${team.id}:${Math.round((p.scouting?.confidence ?? 0) * 100)}:${Date.now() % 997}`));
  const gain = clamp(0.09 + (dept - 40) / 480 + (scout?.rating ?? 60) / 1000 + focusBonus + rng.f(-0.02, 0.03), 0.06, 0.28);
  const conf = clamp((p.scouting?.confidence ?? 0) + gain, 0, 0.96);
  const report = reportFor(team, p, conf, { scout });
  const history = (p.scouting?.history ?? []).slice(-11);
  history.push({
    season: league.seasonYear, week: league.week ?? 0, conf: round(conf, 2),
    scoutId: scout?.id ?? null,
    note: scout ? `${scout.name} filed a report.` : 'The department filed a report.',
  });
  p.scouting = { confidence: conf, level: scoutingLevel(conf), breakdown: report, history };

  // keep the class and a live draft board on the same page after a reload
  if (league.draftClass && league.draft) {
    const copy = league.draftClass.find((x) => x.id === p.id);
    if (copy && copy !== p) copy.scouting = p.scouting;
  }
  if (league.draft && league.draftClass) {
    const copy = league.draft.prospects.find((x) => x.id === p.id);
    if (copy && copy !== p) copy.scouting = p.scouting;
  }

  team.scouting.budget = Math.max(0, (team.scouting.budget ?? 0) - SCOUT_VISIT_COST);
  team.scouting.spent = (team.scouting.spent ?? 0) + SCOUT_VISIT_COST;
  return {
    ok: true,
    prospect: p,
    report,
    cost: SCOUT_VISIT_COST,
    scout,
    message: `${p.firstName} ${p.lastName}: ${Math.round(conf * 100)}% scouted`,
  };
}

export function hireScout(league, team) {
  if (!team?.scouting) return { ok: false, reason: 'No scouting department.' };
  if ((team.scouting.scouts?.length ?? 0) >= MAX_SCOUTS) return { ok: false, reason: 'The department is full.' };
  const cash = team.finances?.cash ?? 0;
  if (cash < HIRE_SCOUT_COST) return { ok: false, reason: 'Not enough cash to hire another scout.' };
  const rng = new RNG(hashSeed(`${team.id}:hire:${team.scouting.scouts?.length ?? 0}:${league.seasonYear}`));
  const used = new Set((team.scouting.scouts ?? []).map((s) => s.specialty));
  const scout = makeScout(rng, used);
  team.scouting.scouts.push(scout);
  team.finances.cash = cash - HIRE_SCOUT_COST;
  return { ok: true, scout, cost: HIRE_SCOUT_COST, message: `${scout.name} hired as ${scout.specialtyLabel.toLowerCase()}` };
}

export function upgradeDepartment(league, team) {
  if (!team?.scouting) return { ok: false, reason: 'No scouting department.' };
  const level = team.scouting.level ?? 60;
  if (level >= 95) return { ok: false, reason: 'The department is already elite.' };
  const cost = Math.round(1_400_000 + (level - 40) * 90_000);
  if ((team.finances?.cash ?? 0) < cost) return { ok: false, reason: 'Not enough cash to upgrade the department.' };
  team.finances.cash = (team.finances?.cash ?? 0) - cost;
  const gain = clamp(2 + Math.round((84 - level) * 0.08), 2, 6);
  team.scouting.level = clamp(level + gain, 40, 95);
  return { ok: true, cost, level: team.scouting.level, message: `Department upgraded to ${team.scouting.level}` };
}

export function fundDepartment(league, team) {
  if (!team?.scouting) return { ok: false, reason: 'No scouting department.' };
  if ((team.finances?.cash ?? 0) < FUND_AMOUNT) return { ok: false, reason: 'Not enough cash to fund the department.' };
  team.finances.cash = (team.finances?.cash ?? 0) - FUND_AMOUNT;
  team.scouting.budget = (team.scouting.budget ?? 0) + FUND_AMOUNT;
  return { ok: true, cost: FUND_AMOUNT, message: `Scouting budget funded by $${(FUND_AMOUNT / 1e6).toFixed(1)}M` };
}

export function setScoutFocus(league, team, scoutId, focus) {
  if (!team?.scouting) return { ok: false, reason: 'No scouting department.' };
  const scout = (team.scouting.scouts ?? []).find((s) => s.id === scoutId);
  if (!scout) return { ok: false, reason: 'That scout is not on staff.' };
  const allowed = new Set(['ALL', 'QB', 'RB', 'WR', 'TE', 'OL', 'DL', 'LB', 'DB', 'ST']);
  if (!allowed.has(focus)) return { ok: false, reason: 'That assignment is not available.' };
  scout.focus = focus;
  return { ok: true, message: `${scout.name} assigned to ${focus === 'ALL' ? 'the whole class' : (GROUP_LABELS[focus] ?? focus)}` };
}

/** Put one scout on one prospect, or hand him back to the whole class. */
export function setScoutAssignment(league, team, prospectId, scoutId) {
  if (!team?.scouting) return { ok: false, reason: 'No scouting department.' };
  team.scouting.assignments = team.scouting.assignments ?? {};
  if (!scoutId || scoutId === 'AUTO') {
    delete team.scouting.assignments[prospectId];
    return { ok: true, message: 'The department will pick the lead scout.' };
  }
  const scout = (team.scouting.scouts ?? []).find((s) => s.id === scoutId);
  if (!scout) return { ok: false, reason: 'That scout is not on staff.' };
  team.scouting.assignments[prospectId] = scoutId;
  return { ok: true, message: `${scout.name} assigned to the prospect` };
}

/* ============================================================
   DRAFT STOCK
   ============================================================ */

function stockNews(league, riser, faller, week) {
  if (riser) {
    pushProspectNews(league, {
      type: 'prospect',
      headline: `${riser.firstName} ${riser.lastName} is climbing the board`,
      body: `The ${riser.pos} from ${riser.college} is now ${riser.projectionLabel}. ${riser.collegeSummary}. Scouts point to ${riser.strengths?.[0]?.label ?? 'his tape'}.`,
      priority: 2,
      prospect: riser,
      week,
    });
  }
  if (faller) {
    pushProspectNews(league, {
      type: 'prospect',
      headline: `${faller.firstName} ${faller.lastName} is sliding in the projections`,
      body: `The ${faller.pos} from ${faller.college} has fallen to ${faller.projectionLabel}. Questions about ${faller.weaknesses?.[0]?.label ?? 'his consistency'}.`,
      priority: 2,
      prospect: faller,
      week,
    });
  }
}

function applyStockWeek(league, info, week) {
  const rng = new RNG(hashSeed(`${info.classId}:stock:${week}`));
  const list = league.draftClass ?? [];
  const before = new Map(list.map((p) => [p.id, p.rank ?? 0]));
  for (const p of list) {
    if (!rng.b(0.48)) continue;
    const volatility = clamp(2.2 - ((p.overall ?? 72) - 62) * 0.018, 0.7, 2.6);
    p.projection = clamp((p.projection ?? 50) + rng.normal(0, volatility), 35, 99);
  }
  let riser = null;
  let faller = null;
  if (week % 3 === 0) {
    const pool = list.filter((p) => (p.rank ?? 999) > 6 && (p.rank ?? 999) < 190);
    riser = rng.pick(pool);
    faller = rng.pick(pool);
    if (riser) riser.projection = clamp((riser.projection ?? 50) + rng.f(3.5, 8), 36, 99);
    if (faller) faller.projection = clamp((faller.projection ?? 50) - rng.f(2.5, 7), 35, 99);
  }
  rebuildRanks(list);
  if (riser) riser.move = Math.max(riser.move ?? 0, before.get(riser.id) - riser.rank);
  if (faller) faller.move = Math.min(faller.move ?? 0, before.get(faller.id) - faller.rank);
  if (week % 3 === 0) stockNews(league, riser, faller, week);
  info.stockWeek = week;
}

export function updateDraftStock(league) {
  if (!league?.draftClass?.length || league.draft) return;
  if (!['preseason', 'regular'].includes(league.phase)) return;
  const info = league.draftClassInfo;
  if (!info) return;
  const week = clamp(league.week ?? 0, 0, 18);
  const from = Math.max(1, (info.stockWeek ?? 0) + 1);
  if (week < from) return;
  for (let w = from; w <= week; w++) applyStockWeek(league, info, w);
}

/* ============================================================
   COMBINE AND PRO DAYS
   ============================================================ */

export const COMBINE_DRILLS = [
  { key: 'forty', label: '40-yard dash', unit: 's', asc: true },
  { key: 'vertical', label: 'Vertical jump', unit: '"', asc: false },
  { key: 'broad', label: 'Broad jump', unit: '"', asc: false },
  { key: 'bench', label: 'Bench press', unit: ' reps', asc: false },
  { key: 'shuttle', label: 'Shuttle', unit: 's', asc: true },
  { key: 'cone', label: 'Three-cone', unit: 's', asc: true },
];

function positionDrills(p, rng) {
  const pos = p.pos;
  const attrs = p.attrs ?? {};
  const pick = (keys) => {
    const vals = keys.map((k) => attrs[k] ?? 50);
    return vals.reduce((a, b) => a + b, 0) / Math.max(1, vals.length);
  };
  const named = (name, keys) => ({
    name,
    score: clamp(Math.round(pick(keys) * 0.72 + rng.f(15, 30)), 35, 99),
  });
  if (pos === 'QB') return [
    named('Accuracy drill', ['shortAccuracy', 'midAccuracy', 'deepAccuracy']),
    named('Pocket movement', ['pocketPresence', 'throwOnRun', 'awareness']),
    named('Arm talent', ['throwPower', 'deepAccuracy']),
  ];
  if (pos === 'RB' || pos === 'FB') return [
    named('Gauntlet', ['catching', 'routeRunning']),
    named('Pass protection', ['passBlocking', 'strength', 'awareness']),
    named('Vision drill', ['vision', 'ballCarrying']),
  ];
  if (pos === 'WR' || pos === 'TE') return [
    named('Route tree', ['routeRunning', 'release', 'agility']),
    named('Hands drill', ['catching', 'catchInTraffic', 'spectacularCatch']),
    named('Release drill', ['release', 'strength', 'acceleration']),
  ];
  if (positionGroup(pos) === 'OL') return [
    named('Mirror drill', ['passBlocking', 'agility']),
    named('Drive block', ['runBlocking', 'strength', 'impactBlocking']),
    named('Pull and adjust', ['agility', 'awareness']),
  ];
  if (positionGroup(pos) === 'DL') return [
    named('Get-off drill', ['passRush', 'acceleration', 'speed']),
    named('Bag drill', ['blockShedding', 'pursuit', 'tackling']),
    named('Power rush', ['passRush', 'strength']),
  ];
  if (positionGroup(pos) === 'LB') return [
    named('Coverage drill', ['coverage', 'speed', 'awareness']),
    named('Tackling drill', ['tackling', 'pursuit', 'blockShedding']),
    named('Blitz drill', ['passRush', 'acceleration']),
  ];
  if (positionGroup(pos) === 'DB') return [
    named('Backpedal drill', ['coverage', 'agility', 'awareness']),
    named('Ball skills', ['coverage', 'speed', 'awareness']),
    named('Press drill', ['strength', 'coverage', 'tackling']),
  ];
  if (pos === 'K' || pos === 'P') return [
    named('Leg strength', ['kickPower']),
    named('Placement', ['kickAccuracy', 'consistency']),
  ];
  return [named('Snap drill', ['kickAccuracy', 'consistency'])];
}

function combineFor(league, p, rng) {
  const ph = p.physical ?? {};
  const height = p.height ?? 73;
  const weight = p.weight ?? 215;
  const forty = clamp(5.48 - ((ph.speed ?? 70) - 50) * 0.014
    - (height - 72) * 0.004 + (weight - 210) * 0.00055
    + rng.normal(0, 0.035) + (positionGroup(p.pos) === 'OL' ? 0.10 : 0), 4.2, 5.65);
  const vertical = clamp(20 + (ph.jumping ?? 65) * 0.29 + (ph.agility ?? 65) * 0.12 + rng.normal(0, 1.7), 21, 46);
  const broad = clamp(78 + (ph.jumping ?? 65) * 0.44 + (ph.speed ?? 65) * 0.34 + rng.normal(0, 4), 78, 142);
  const bench = clamp(Math.round(3 + (ph.strength ?? 65) * 0.17 + (weight - 200) / 18 + rng.normal(0, 1.6)), 2, 40);
  const shuttle = clamp(5.25 - (ph.agility ?? 65) * 0.011 - (ph.acceleration ?? 65) * 0.006 + rng.normal(0, 0.06), 3.9, 5.5);
  const cone = clamp(7.95 - (ph.agility ?? 65) * 0.012 - (ph.acceleration ?? 65) * 0.009 + rng.normal(0, 0.08), 6.35, 8.4);
  const drills = positionDrills(p, rng);
  const athletic = clamp(Math.round(
    (ph.speed ?? 65) * 0.28 + (ph.acceleration ?? 65) * 0.18
    + (ph.agility ?? 65) * 0.16 + (ph.strength ?? 65) * 0.14
    + (ph.jumping ?? 65) * 0.12 + (ph.balance ?? 65) * 0.08
    + rng.normal(0, 3),
  ), 25, 99);

  const interviews = [];
  const teamIds = Object.keys(league.teams ?? {});
  const count = rng.i(1, 4);
  const chosen = rng.sample(teamIds, Math.min(count, teamIds.length));
  for (const teamId of chosen) {
    const team = league.teams[teamId];
    if (!team) continue;
    interviews.push({
      teamId,
      grade: rng.pick(['A', 'B+', 'B', 'C+', 'C']),
      note: team.isPlayer || teamId === league.playerTeamId
        ? 'The home club met with him at the combine.'
        : `Met with ${team.city}.`,
    });
  }

  return {
    invited: true,
    participated: true,
    forty: round(forty, 2),
    vertical: round(vertical, 1),
    broad: Math.round(broad),
    bench,
    shuttle: round(shuttle, 2),
    cone: round(cone, 2),
    drills,
    athletic,
    interviews,
    note: athletic >= 78 ? 'A standout testing profile.'
      : athletic <= 45 ? 'Testing numbers were below the NFL bar.'
        : 'A solid, unspectacular workout.',
  };
}

function expectedAthletic(p) {
  return clamp(52 + ((p.overall ?? 72) - 62) * 0.7
    + ((p.height ?? 73) - 72) * 0.20
    + ((p.weight ?? 215) - 220) * 0.04, 35, 92);
}

function combineImpact(p, rng) {
  const delta = (p.combine?.athletic ?? 50) - expectedAthletic(p);
  const boost = ['WR', 'CB', 'RB', 'DE', 'OLB'].includes(p.pos) ? 1.25 : 1;
  return clamp(round(delta * 0.085 * boost + rng.normal(0, 0.9), 1), -4.5, 5);
}

export function runCombine(league) {
  const info = league?.draftClassInfo;
  if (!info || info.combine) return league?.combine ?? null;
  const list = league.draftClass ?? [];
  if (!list.length) return null;
  const rng = new RNG(hashSeed(`${info.classId}:combine`));
  let participants = 0;
  for (const p of list) {
    const invited = (p.projection ?? 0) >= 66 || (p.overall ?? 0) >= 76 || rng.b(0.45);
    if (!invited) {
      p.combine = { invited: false, participated: false, note: 'Not invited to the combine.' };
      continue;
    }
    if (!rng.b(0.9)) {
      p.combine = { invited: true, participated: false, note: 'Invited but did not work out.' };
      continue;
    }
    p.combine = combineFor(league, p, rng);
    const impact = combineImpact(p, rng);
    p.combine.impact = impact;
    p.projection = clamp((p.projection ?? 50) + impact, 35, 99);
    participants++;
  }
  rebuildRanks(list);
  info.combine = true;
  league.combine = combineSummary(league, info);
  combineNews(league, list, rng);
  return league.combine;
}

function combineSummary(league, info) {
  const list = league.draftClass ?? [];
  const participants = list.filter((p) => p.combine?.participated);
  return {
    classId: info.classId,
    classYear: info.classYear,
    complete: true,
    participants: participants.length,
    invited: list.filter((p) => p.combine?.invited).length,
    dateLabel: `${info.classYear} Scouting Combine`,
    leaders: COMBINE_DRILLS.map((d) => ({
      key: d.key,
      label: d.label,
      top: combineLeaders(league, d.key, 3).map((x) => ({
        id: x.p.id, name: `${x.p.firstName} ${x.p.lastName}`, pos: x.p.pos, value: x.value,
      })),
    })),
  };
}

function combineNews(league, list, rng) {
  const fastest = list.filter((p) => p.combine?.participated && p.combine.forty)
    .sort((a, b) => a.combine.forty - b.combine.forty)[0];
  if (fastest) {
    pushProspectNews(league, {
      type: 'combine',
      headline: `${fastest.firstName} ${fastest.lastName} runs ${fastest.combine.forty} at the combine`,
      body: `The ${fastest.pos} from ${fastest.college} posted the fastest 40 in the class, with a ${fastest.combine.vertical}" vertical and a ${fastest.combine.broad}" broad jump.`,
      priority: fastest.combine.forty <= 4.35 ? 3 : 2,
      prospect: fastest,
      week: league.week,
    });
  }
  const bench = list.filter((p) => p.combine?.participated && p.combine.bench)
    .sort((a, b) => b.combine.bench - a.combine.bench)[0];
  if (bench) {
    pushProspectNews(league, {
      type: 'combine',
      headline: `${bench.firstName} ${bench.lastName} puts up ${bench.combine.bench} bench reps`,
      body: `The ${bench.pos} from ${bench.college} led the bench press at the ${league.draftClassInfo?.classYear ?? ''} combine.`,
      priority: 2,
      prospect: bench,
      week: league.week,
    });
  }
  const riser = list.filter((p) => (p.combine?.impact ?? 0) >= 2.5)
    .sort((a, b) => (b.combine?.impact ?? 0) - (a.combine?.impact ?? 0))[0];
  if (riser) {
    pushProspectNews(league, {
      type: 'combine',
      headline: `${riser.firstName} ${riser.lastName} is rising after the combine`,
      body: `A strong workout moved the ${riser.pos} from ${riser.college} to ${riser.projectionLabel}. ${riser.combine?.note ?? ''}`,
      priority: 3,
      prospect: riser,
      week: league.week,
    });
  }
}

function proDayFor(league, p, rng) {
  const base = p.combine?.participated ? p.combine : null;
  const source = base ?? combineFor(league, p, rng);
  const better = rng.b(0.38);
  const delta = better ? rng.f(0.03, 0.12) : rng.f(-0.11, 0.02);
  const forty = clamp((source.forty ?? 5.0) - delta, 4.15, 5.65);
  const vertical = clamp((source.vertical ?? 30) + (better ? rng.f(0.5, 2.5) : rng.f(-2, 0.5)), 20, 48);
  const broad = clamp((source.broad ?? 100) + (better ? rng.f(2, 7) : rng.f(-7, 2)), 76, 144);
  const bench = clamp(Math.round((source.bench ?? 12) + (better ? rng.i(1, 3) : rng.i(-3, 0))), 0, 42);
  const shuttle = clamp((source.shuttle ?? 4.6) - (better ? rng.f(0.02, 0.09) : rng.f(-0.08, 0.02)), 3.85, 5.55);
  const cone = clamp((source.cone ?? 7.2) - (better ? rng.f(0.02, 0.12) : rng.f(-0.1, 0.02)), 6.3, 8.5);
  return {
    participated: true,
    forty: round(forty, 2),
    vertical: round(vertical, 1),
    broad: Math.round(broad),
    bench,
    shuttle: round(shuttle, 2),
    cone: round(cone, 2),
    drills: positionDrills(p, rng),
    delta: round(delta, 2),
    note: better ? 'Improved on his combine numbers at his pro day.' : 'Could not match his combine testing at his pro day.',
  };
}

export function runProDays(league) {
  const info = league?.draftClassInfo;
  if (!info) return null;
  if (!info.combine) runCombine(league);
  if (info.proDays) return league?.proDays ?? null;
  const list = league.draftClass ?? [];
  if (!list.length) return null;
  const rng = new RNG(hashSeed(`${info.classId}:prodays`));
  let count = 0;
  for (const p of list) {
    if (!rng.b(0.86)) {
      p.proDay = { participated: false, note: 'No individual pro day was held.' };
      continue;
    }
    p.proDay = proDayFor(league, p, rng);
    const impact = clamp((p.proDay.delta ?? 0) * 8, -1.2, 1.2);
    p.projection = clamp((p.projection ?? 50) + impact, 35, 99);
    count++;
  }
  rebuildRanks(list);
  info.proDays = true;
  league.proDays = {
    classId: info.classId,
    classYear: info.classYear,
    complete: true,
    participants: count,
    risers: list.filter((p) => (p.proDay?.delta ?? 0) >= 0.07).slice(0, 5)
      .map((p) => ({ id: p.id, name: `${p.firstName} ${p.lastName}`, pos: p.pos })),
  };
  const riser = list.filter((p) => p.proDay?.delta)
    .sort((a, b) => (b.proDay.delta ?? 0) - (a.proDay.delta ?? 0))[0];
  if (riser) {
    pushProspectNews(league, {
      type: 'prospect',
      headline: `${riser.firstName} ${riser.lastName} raises his stock on pro day`,
      body: `The ${riser.pos} from ${riser.college} improved on his combine numbers in front of scouts. He is now ${riser.projectionLabel}.`,
      priority: 2,
      prospect: riser,
      week: league.week,
    });
  }
  return league.proDays;
}

export function combineLeaders(league, key, n = 8) {
  const drill = COMBINE_DRILLS.find((d) => d.key === key);
  const list = classProspects(league).filter((p) => p.combine?.participated && p.combine[key] != null);
  list.sort((a, b) => (drill?.asc ? a.combine[key] - b.combine[key] : b.combine[key] - a.combine[key]));
  return list.slice(0, n).map((p) => ({ p, value: p.combine[key] }));
}

/* ============================================================
   DRAFT ARCHIVE AND CAREERS
   ============================================================ */

function compactProspect(p, result) {
  const entry = {
    id: p.id,
    name: `${p.firstName} ${p.lastName}`,
    pos: p.pos,
    college: p.college,
    collegeConf: p.collegeConf,
    height: p.height,
    weight: p.weight,
    age: p.age,
    classYear: p.draftYear,
    archetype: p.archetype?.label ?? '',
    overall: p.overall,
    potential: p.potential,
    projection: round(p.projection ?? 50, 1),
    projectionLabel: p.projectionLabel,
    projectedRound: p.projectedRound ?? null,
    projectedPick: p.projectedPick ?? null,
    posRank: p.posRank ?? null,
    readiness: p.readiness,
    floor: p.floor ?? null,
    ceiling: p.ceiling ?? p.potential,
    collegeClass: p.collegeClass ?? '',
    hometown: p.hometown ?? '',
    collegeSummary: p.collegeSummary ?? '',
    combine: p.combine?.participated ? {
      forty: p.combine.forty,
      vertical: p.combine.vertical,
      bench: p.combine.bench,
      athletic: p.combine.athletic,
    } : null,
    proDay: p.proDay?.participated ? {
      forty: p.proDay.forty,
      vertical: p.proDay.vertical,
      bench: p.proDay.bench,
      note: p.proDay.note,
    } : null,
    draftRound: result?.round ?? null,
    draftPick: result?.pick ?? null,
    draftTeamId: result?.teamId ?? null,
    playerId: p.playerId ?? null,
    scoutGrade: p.scouting?.breakdown?.grade ?? p.scouting?.grade ?? '—',
    career: null,
  };
  return entry;
}

function archiveClass(league, draft, prospects, info, undrafted = false) {
  const results = draft?.results ?? [];
  const byId = new Map(results.map((r) => [r.prospectId, r]));
  const compact = prospects.map((p) => compactProspect(p, byId.get(p.id)));
  const drafted = compact.filter((p) => p.draftRound);
  const firsts = drafted.filter((p) => p.draftRound === 1);
  const bestPick = firsts.slice().sort((a, b) => (b.potential ?? 0) - (a.potential ?? 0))[0] ?? drafted[0] ?? null;
  const steals = compact.filter((p) => (p.draftRound ?? 9) >= 4 && (p.potential ?? 0) >= 80)
    .sort((a, b) => (b.potential ?? 0) - (a.potential ?? 0));
  const busts = firsts.slice().sort((a, b) => (a.potential ?? 0) - (b.potential ?? 0));
  const entry = {
    classId: info?.classId ?? `c_${league.seasonYear}`,
    classYear: info?.classYear ?? (league.seasonYear + 1),
    seasonIndex: info?.seasonIndex ?? league.seasonIndex,
    archivedAt: Date.now(),
    size: compact.length,
    theme: info?.profile?.theme ?? 'Draft class',
    results: results.map((r) => ({
      round: r.round, pick: r.pick, teamId: r.teamId, prospectId: r.prospectId,
      name: r.name, pos: r.pos, overall: r.overall, potential: r.potential,
    })),
    grades: draft?.grades ?? {},
    prospects: compact,
    bestPick: bestPick ? { name: bestPick.name, pos: bestPick.pos, overall: bestPick.overall, potential: bestPick.potential, pick: bestPick.draftPick, teamId: bestPick.draftTeamId } : null,
    biggestSteal: steals[0] ? { name: steals[0].name, pos: steals[0].pos, round: steals[0].draftRound, potential: steals[0].potential } : null,
    biggestBust: busts[0] ? { name: busts[0].name, pos: busts[0].pos, round: busts[0].draftRound, potential: busts[0].potential, overall: busts[0].overall } : null,
    undrafted,
  };
  league.draftHistory = [entry, ...(league.draftHistory ?? [])].slice(0, 30);
  if (info) {
    info.archived = true;
    info.archivedAt = Date.now();
  }
  return entry;
}

export function archiveDraftClass(league, draft) {
  const info = league?.draftClassInfo;
  if (!league || !draft) return null;
  if (info?.archived) return null;
  const prospects = league.draftClass ?? [];
  if (!prospects.length) return null;
  if (league.draftHistory?.some((h) => h.classId === info?.classId)) {
    if (info) info.archived = true;
    return null;
  }
  return archiveClass(league, draft, prospects, info, false);
}

export function recordRetirement(league, player) {
  if (!league?.draftHistory?.length || !player) return;
  const career = {
    seasons: player.career?.seasons ?? player.experience ?? 0,
    proBowls: player.career?.proBowls ?? 0,
    allPro: player.career?.allPro ?? 0,
    titles: player.career?.titles ?? 0,
    awards: (player.career?.awards ?? []).slice(0, 8),
    peakOverall: player.peakOverall ?? player.overall ?? 0,
    finalOverall: player.overall ?? 0,
    retiredYear: league.seasonYear,
    hof: !!player.hof,
    totals: player.career?.totals ?? {},
  };
  for (const entry of league.draftHistory) {
    const p = entry.prospects?.find((x) => x.playerId === player.id || x.id === player.prospectId);
    if (p) {
      p.career = career;
      return;
    }
  }
}

export function draftHistory(league) {
  return league?.draftHistory ?? [];
}

export function historyClass(league, classId) {
  return (league?.draftHistory ?? []).find((h) => h.classId === classId) ?? null;
}

export function prospectById(league, id) {
  const inClass = classProspects(league).find((p) => p.id === id);
  if (inClass) return { prospect: inClass, archived: false, entry: null };
  for (const entry of league?.draftHistory ?? []) {
    const compact = entry.prospects?.find((p) => p.id === id);
    if (compact) return { prospect: compact, archived: true, entry };
  }
  return null;
}

/* ============================================================
   MOCK DRAFTS
   ============================================================ */

export const MOCK_ANALYSTS = [
  {
    id: 'jonah', name: 'Jonah Pike', role: 'Analytics', initials: 'JP', color: '#0369a1',
    blurb: 'Best player available, numbers first. He will not reach for need.',
    weights: { consensus: 0.6, need: 0.12, upside: 0.2, athletic: 0.08, production: 0.0 },
    prefs: {}, note: 'The board says best player available.',
  },
  {
    id: 'tommy', name: 'Tommy Castellano', role: 'Insider', initials: 'TC', color: '#b45309',
    blurb: 'Trenches and quarterbacks first. He trusts what teams tell him.',
    weights: { consensus: 0.48, need: 0.30, upside: 0.24, athletic: 0.08, production: 0.0 },
    prefs: { QB: 0.05, OL: 0.05, DL: 0.04 }, note: 'A need-driven pick in the trenches.',
  },
  {
    id: 'dana', name: 'Dana Whitfield', role: 'SportsCenter Live', initials: 'DW', color: '#0e7490',
    blurb: 'Testing over tape. If the numbers do not hold up, she will not project it.',
    weights: { consensus: 0.5, need: 0.05, upside: 0.1, athletic: 0.35, production: 0.0 },
    prefs: {}, note: 'The testing numbers back the tape.',
  },
  {
    id: 'marcus', name: 'Marcus Delgado', role: 'SportsCenter Live', initials: 'MD', color: '#b91c1c',
    blurb: 'Bold and upside-obsessed. He will bet on the traits.',
    weights: { consensus: 0.4, need: 0.14, upside: 0.46, athletic: 0.14, production: 0.0 },
    prefs: { QB: 0.06, WR: 0.04, CB: 0.03 }, note: 'An upside swing.',
  },
];

function orderTeams(league) {
  const teams = (league.teamOrder ?? []).map((id) => league.teams[id]).filter(Boolean);
  const played = teams.some((t) => (t.record?.w ?? 0) + (t.record?.l ?? 0) + (t.record?.t ?? 0) > 0);
  const rank = (t) => {
    if (played) {
      const g = (t.record?.w ?? 0) + (t.record?.l ?? 0) + (t.record?.t ?? 0);
      return g ? ((t.record?.w ?? 0) + (t.record?.t ?? 0) * 0.5) / g : 0.5;
    }
    return t.__prevWinPct ?? 0.5;
  };
  const diff = (t) => (t.record?.pf ?? 0) - (t.record?.pa ?? 0);
  return teams.slice().sort((a, b) => rank(a) - rank(b) || diff(a) - diff(b) || String(a.id).localeCompare(String(b.id)));
}

export function mockDraft(league, analystId, rounds = 1) {
  const info = league?.draftClassInfo;
  const list = classProspects(league).filter((p) => !p.draftRound);
  const analyst = MOCK_ANALYSTS.find((a) => a.id === analystId) ?? MOCK_ANALYSTS[0];
  if (!info || !list.length) return { analyst, picks: [] };
  const teams = orderTeams(league);
  const rng = new RNG(hashSeed(`${league.id}:${info.classId}:${analyst.id}`));
  const taken = new Set();
  const picks = [];
  for (let roundNo = 1; roundNo <= rounds; roundNo++) {
    for (let slot = 0; slot < teams.length; slot++) {
      const team = teams[slot];
      if (!team) continue;
      let best = null;
      let bestScore = -Infinity;
      for (const p of list) {
        if (taken.has(p.id)) continue;
        const need = clamp(needScore(team, p.pos) / 8, 0, 1);
        const upside = clamp((p.potential ?? 60) - (p.overall ?? 60), 0, 20) / 20;
        const athletic = (p.combine?.athletic ?? athleticScore(p.physical)) / 100;
        const production = p.collegeImpact ?? 0.45;
        const pref = analyst.prefs?.[p.pos] ?? analyst.prefs?.[positionGroup(p.pos)] ?? 0;
        const score = ((p.projection ?? 50) / 100) * analyst.weights.consensus
          + need * analyst.weights.need + upside * analyst.weights.upside
          + athletic * analyst.weights.athletic + production * analyst.weights.production
          + pref + rng.normal(0, 0.012);
        if (score > bestScore) { bestScore = score; best = p; }
      }
      if (!best) break;
      taken.add(best.id);
      picks.push({
        round: roundNo, pick: slot + 1, overall: picks.length + 1,
        teamId: team.id, prospect: best, note: analyst.note,
      });
    }
  }
  return { analyst, picks };
}

/* ============================================================
   QUERIES FOR THE UI
   ============================================================ */

export function topProspects(league, n = 25) {
  return classProspects(league).slice().sort((a, b) => (a.rank ?? 999) - (b.rank ?? 999)).slice(0, n);
}

export function matchPosition(pos, filter) {
  if (!filter || filter === 'ALL') return true;
  if (filter === 'OFF') return POSITIONS[pos]?.side === 'O';
  if (filter === 'DEF') return POSITIONS[pos]?.side === 'D';
  if (['OL', 'DL', 'LB', 'DB', 'ST'].includes(filter)) return POSITIONS[pos]?.slot === filter;
  return pos === filter;
}

export function prospectList(league, filters = {}) {
  let list = classProspects(league).slice();
  const { query, pos, round, college, sort } = filters;
  const q = String(query ?? '').trim().toLowerCase();
  if (q) {
    list = list.filter((p) => `${p.firstName} ${p.lastName} ${p.college} ${p.pos} ${p.collegeConf} ${p.archetype?.label ?? ''}`
      .toLowerCase().includes(q));
  }
  if (pos && pos !== 'ALL') list = list.filter((p) => matchPosition(p.pos, pos));
  if (college && college !== 'ALL') list = list.filter((p) => p.college === college);
  if (round && round !== 'all') {
    if (round === 'pfa') list = list.filter((p) => !p.projectedRound);
    else if (round === 'day2') list = list.filter((p) => p.projectedRound && p.projectedRound >= 2 && p.projectedRound <= 3);
    else list = list.filter((p) => p.projectedRound === Number(round));
  }
  const estimateOvr = (p) => {
    const rep = p.scouting?.breakdown;
    if (rep?.overallKnown != null) return rep.overallKnown;
    if (rep?.overallRange) return (rep.overallRange.min + rep.overallRange.max) / 2;
    return (p.projection ?? 50) * 0.7;
  };
  const estimatePot = (p) => {
    const rep = p.scouting?.breakdown;
    if (rep?.potentialKnown != null) return rep.potentialKnown;
    if (rep?.potentialRange) return (rep.potentialRange.min + rep.potentialRange.max) / 2;
    return (p.projection ?? 50) * 0.8;
  };
  const sorters = {
    rank: (a, b) => (a.rank ?? 999) - (b.rank ?? 999),
    overall: (a, b) => estimateOvr(b) - estimateOvr(a),
    potential: (a, b) => estimatePot(b) - estimatePot(a),
    age: (a, b) => a.age - b.age,
    height: (a, b) => b.height - a.height,
    weight: (a, b) => b.weight - a.weight,
    college: (a, b) => String(a.college).localeCompare(String(b.college)),
    combine: (a, b) => (b.combine?.athletic ?? 0) - (a.combine?.athletic ?? 0),
    projection: (a, b) => (b.projection ?? 0) - (a.projection ?? 0),
    round: (a, b) => (a.projectedRound ?? 8) - (b.projectedRound ?? 8) || (a.rank ?? 999) - (b.rank ?? 999),
    stats: (a, b) => (b.collegeImpact ?? 0) - (a.collegeImpact ?? 0),
    position: (a, b) => POS_ORDER.indexOf(a.pos) - POS_ORDER.indexOf(b.pos) || (a.rank ?? 999) - (b.rank ?? 999),
  };
  list.sort(sorters[sort] ?? sorters.rank);
  return list;
}

/* ============================================================
   ORCHESTRATION
   ============================================================ */

export function prepareOffseason(league) {
  ensureDraftClass(league);
  return runCombine(league);
}

export function prepareDraft(league) {
  ensureDraftClass(league);
  if (!league.draftClassInfo?.combine) runCombine(league);
  if (!league.draftClassInfo?.proDays) runProDays(league);
  return classProspects(league);
}

export function initProspects(league) {
  if (!league) return;
  league.draftHistory = league.draftHistory ?? [];
  ensureDraftClass(league);
  const info = league.draftClassInfo;
  if (info) {
    const rng = new RNG(hashSeed(`${league.id}:repair:${info.classId}`));
    initUserClassScouting(league, rng);
  }
  if (['offseason', 'combine', 'freeagency', 'prodays', 'draft'].includes(league.phase)) {
    if (!league.draftClassInfo?.combine) runCombine(league);
    if (!['offseason', 'combine'].includes(league.phase) && !league.draftClassInfo?.proDays) runProDays(league);
  }
  updateScouting(league);
  updateDraftStock(league);
}

export function updateProspects(league) {
  if (!league) return;
  ensureDraftClass(league);
  updateScouting(league);
  updateDraftStock(league);
}
