/* ============================================================
   career.js — the player's own career
   ============================================================
   Every player is a person, not a stat line: a personality, a set
   of career goals and personal ambitions, a confidence rating, a
   loyalty to his club, milestones to chase, a legacy score and a
   chronological record of his career. The systems here are driven
   by the simulation: the statistics players actually produce, the
   teams they play for, the awards, the contracts and the clock.

   Nothing in this file invents a game result or an award. It reads
   what the roster, standings, record book and contract already
   know, and writes the player's own career story around it.
   ============================================================ */

import { RNG, hashSeed } from '../core/rng.js';
import { clamp, round, uid, num, sortBy } from '../core/util.js';
import { calcOverall, peakAge, playerValue } from '../core/player.js';
import { capHitTotal, marketValue, capForSeason } from '../core/contracts.js';
import { POSITIONS } from '../data/positions.js';
import { newsItem } from './news.js';
import * as Legacy from './legacy.js';

export const CAREER_VERSION = 1;

/* ============================================================
   PERSONALITIES
   ============================================================
   Sixteen personality families, condensed to the ten the league
   scouts talk about. Each one pulls the same player in a different
   direction: what he cares about, how he takes a win or a loss, how
   hard he works at his craft, how loyal he is to a clubhouse and
   what it takes to keep him happy.
   ============================================================ */

export const CAREER_PERSONALITIES = [
  {
    id: 'natural_leader', label: 'Natural Leader', weight: 10,
    priorities: ['Locker room', 'Winning', 'Team first'],
    desc: 'The man the room follows. He carries a team through a bad week and takes a rookie aside before the coach has to.',
    morale: 1.18, dev: 1.06, loyalty: 1.22, money: 0.94, ambition: 1.05, leadership: 1.6,
    holdout: 0.55, teamFirst: 0.85, retireEarly: 0.95, loyaltyBase: 78, reaction: 'calm',
  },
  {
    id: 'competitive', label: 'Competitive', weight: 12,
    priorities: ['Winning', 'Records', 'Individual honors'],
    desc: 'Keeps score in his head, against the opponent and against himself. Losing a game hurts more than a bruise.',
    morale: 0.92, dev: 1.08, loyalty: 0.95, money: 1.04, ambition: 1.3, leadership: 1.1,
    holdout: 0.95, teamFirst: 0.65, retireEarly: 1.0, loyaltyBase: 55, reaction: 'sharp',
  },
  {
    id: 'team_first', label: 'Team-Oriented', weight: 10,
    priorities: ['Team first', 'Clubhouse', 'Winning'],
    desc: 'Blocks, runs the route that clears the read, takes less to keep a teammate. The jersey matters more than the name.',
    morale: 1.08, dev: 1.0, loyalty: 1.32, money: 0.84, ambition: 0.82, leadership: 1.18,
    holdout: 0.35, teamFirst: 1.0, retireEarly: 0.9, loyaltyBase: 82, reaction: 'calm',
  },
  {
    id: 'reserved', label: 'Reserved', weight: 10,
    priorities: ['His own preparation', 'Quiet stability', 'Playing'],
    desc: 'Says little, works early. The noise around the team reaches him late and rarely moves him.',
    morale: 0.84, dev: 1.02, loyalty: 1.05, money: 0.96, ambition: 0.9, leadership: 0.78,
    holdout: 0.5, teamFirst: 0.7, retireEarly: 0.92, loyaltyBase: 62, reaction: 'quiet',
  },
  {
    id: 'outspoken', label: 'Outspoken', weight: 9,
    priorities: ['Winning', 'Being heard', 'Respect'],
    desc: 'Says what the locker room is already thinking. When he is unhappy, everybody knows before the next practice.',
    morale: 1.1, dev: 1.0, loyalty: 0.8, money: 1.06, ambition: 1.12, leadership: 0.86,
    holdout: 1.75, teamFirst: 0.5, retireEarly: 1.05, loyaltyBase: 48, reaction: 'loud',
  },
  {
    id: 'ambitious', label: 'Ambitious', weight: 11,
    priorities: ['Individual honors', 'Winning', 'A bigger stage'],
    desc: 'Every season is a step toward something larger. He wants the ball, the record and the next contract.',
    morale: 0.98, dev: 1.1, loyalty: 0.72, money: 1.16, ambition: 1.5, leadership: 1.0,
    holdout: 1.25, teamFirst: 0.6, retireEarly: 0.88, loyaltyBase: 44, reaction: 'sharp',
  },
  {
    id: 'loyal', label: 'Loyal', weight: 10,
    priorities: ['His club', 'Teammates', 'Stability'],
    desc: 'Once a club has earned him, it has him. He would rather win one title where he is than chase a ring somewhere else.',
    morale: 1.12, dev: 1.0, loyalty: 1.6, money: 0.8, ambition: 0.78, leadership: 1.1,
    holdout: 0.28, teamFirst: 1.0, retireEarly: 0.85, loyaltyBase: 88, reaction: 'calm',
  },
  {
    id: 'money', label: 'Money-Motivated', weight: 10,
    priorities: ['The contract', 'Security', 'Winning'],
    desc: 'The front office is not a charity. He has a value, he knows it, and he expects the market to agree.',
    morale: 0.88, dev: 1.0, loyalty: 0.45, money: 1.52, ambition: 1.16, leadership: 0.8,
    holdout: 1.65, teamFirst: 0.45, retireEarly: 0.95, loyaltyBase: 32, reaction: 'sharp',
  },
  {
    id: 'championship', label: 'Championship-Focused', weight: 11,
    priorities: ['Championship', 'Team first', 'Winning'],
    desc: 'Judges every season on one question: did the confetti fall? Stats matter to him only when they help get there.',
    morale: 0.94, dev: 1.04, loyalty: 0.98, money: 0.95, ambition: 1.32, leadership: 1.12,
    holdout: 0.9, teamFirst: 0.92, retireEarly: 0.86, loyaltyBase: 58, reaction: 'calm',
  },
  {
    id: 'hardworking', label: 'Hardworking', weight: 11,
    priorities: ['The work', 'Improvement', 'His club'],
    desc: 'First in the building, last out of the film room. Whatever he was as a rookie, he does not stay that way.',
    morale: 1.06, dev: 1.32, loyalty: 1.14, money: 0.92, ambition: 1.04, leadership: 1.05,
    holdout: 0.45, teamFirst: 0.84, retireEarly: 0.82, loyaltyBase: 70, reaction: 'quiet',
  },
];

export const CAREER_PERSONALITY_MAP = Object.fromEntries(
  CAREER_PERSONALITIES.map((p) => [p.id, p]));

export function personalityOf(player) {
  const id = player?.careerProfile?.personality;
  return CAREER_PERSONALITY_MAP[id] ?? CAREER_PERSONALITIES[0];
}

/* ============================================================
   CAREER GOALS
   ============================================================ */

const AWARD_LABELS = {
  MVP: 'Most Valuable Player', OPOY: 'Offensive Player of the Year',
  DPOY: 'Defensive Player of the Year', OROY: 'Offensive Rookie of the Year',
  DROY: 'Defensive Rookie of the Year', COY: 'Coach of the Year',
  CPOY: 'Comeback Player of the Year', SBMVP: 'Super Bowl MVP',
};

const A_ROLES = ['QB', 'RB', 'FB', 'WR', 'TE', 'LT', 'LG', 'C', 'RG', 'RT'];
const D_ROLES = ['DE', 'DT', 'OLB', 'ILB', 'CB', 'FS', 'SS'];

function awardGoalIds(player) {
  const rookie = (player.experience ?? 1) === 0;
  if (A_ROLES.includes(player.pos)) {
    return rookie ? ['MVP', 'OPOY', 'OROY', 'CPOY'] : ['MVP', 'OPOY', 'CPOY'];
  }
  if (D_ROLES.includes(player.pos)) {
    return rookie ? ['DPOY', 'DROY', 'CPOY'] : ['DPOY', 'CPOY'];
  }
  return rookie ? ['OROY', 'CPOY'] : ['CPOY'];
}

function awardGoalLabel(player) {
  return 'Win a major individual award';
}

/* Position-specific career milestones. Each entry is
   [stat, label, thresholds]. */
const POSITION_MILESTONES = {
  QB: [
    ['passYds', 'passing yards', [10_000, 20_000, 30_000, 40_000, 50_000, 60_000, 70_000]],
    ['passTD', 'passing touchdowns', [100, 200, 300, 400, 500]],
    ['passCmp', 'completions', [1_000, 2_500, 5_000, 7_500]],
    ['teamWins', 'wins', [25, 50, 75, 100, 150]],
    ['passAtt', 'pass attempts', [2_000, 5_000, 8_000, 10_000]],
  ],
  RB: [
    ['rushYds', 'rushing yards', [2_000, 5_000, 8_000, 10_000, 12_500]],
    ['rushTD', 'rushing touchdowns', [25, 50, 75, 100]],
    ['rec', 'receptions', [200, 400, 600, 800]],
    ['scrimmageYds', 'scrimmage yards', [3_000, 6_000, 9_000, 12_000]],
  ],
  FB: [
    ['rushYds', 'rushing yards', [1_000, 3_000, 5_000]],
    ['rushTD', 'rushing touchdowns', [10, 25, 50]],
  ],
  WR: [
    ['recYds', 'receiving yards', [2_000, 5_000, 8_000, 10_000, 12_500]],
    ['rec', 'receptions', [200, 400, 600, 800]],
    ['recTD', 'receiving touchdowns', [25, 50, 75, 100]],
    ['thousandYardSeasons', '1,000-yard seasons', [1, 3, 5, 8]],
  ],
  TE: [
    ['recYds', 'receiving yards', [1_000, 3_000, 5_000, 8_000]],
    ['rec', 'receptions', [100, 300, 500, 700]],
    ['recTD', 'receiving touchdowns', [15, 35, 60]],
  ],
  DE: [
    ['defSacks', 'sacks', [25, 50, 75, 100, 125]],
    ['tackles', 'tackles', [200, 500, 800, 1_000]],
    ['ff', 'forced fumbles', [5, 15, 30]],
  ],
  DT: [
    ['defSacks', 'sacks', [18, 35, 55, 75]],
    ['tackles', 'tackles', [200, 500, 800]],
  ],
  OLB: [
    ['defSacks', 'sacks', [20, 40, 65, 90]],
    ['tackles', 'tackles', [200, 500, 800]],
    ['ints', 'interceptions', [5, 12, 25]],
  ],
  ILB: [
    ['tackles', 'tackles', [300, 600, 900, 1_200]],
    ['defSacks', 'sacks', [10, 25, 40]],
    ['ints', 'interceptions', [5, 12, 25]],
  ],
  CB: [
    ['ints', 'interceptions', [10, 25, 50, 75]],
    ['tackles', 'tackles', [150, 350, 600]],
    ['pd', 'pass deflections', [25, 60, 100]],
    ['defTD', 'defensive touchdowns', [2, 5, 8]],
  ],
  FS: [
    ['ints', 'interceptions', [10, 25, 45, 65]],
    ['tackles', 'tackles', [200, 450, 750]],
    ['pd', 'pass deflections', [15, 35, 60]],
  ],
  SS: [
    ['tackles', 'tackles', [250, 550, 850, 1_100]],
    ['ints', 'interceptions', [8, 20, 40]],
    ['ff', 'forced fumbles', [5, 12, 25]],
  ],
  K: [
    ['fgMade', 'field goals made', [50, 100, 150, 200, 300]],
    ['pointsK', 'points scored', [500, 1_000, 1_500, 2_000]],
    ['teamWins', 'wins', [25, 50, 75, 100]],
  ],
  P: [
    ['punts', 'punts', [200, 400, 600, 800]],
    ['inside20', 'punts inside the 20', [50, 100, 150, 200]],
  ],
  LS: [
    ['games', 'games played', [100, 200, 300, 400]],
    ['teamWins', 'wins', [25, 50, 75, 100]],
  ],
};

const DEFAULT_MILESTONES = [['games', 'games played', [100, 200, 300, 400]]];

export function positionMilestones(pos) {
  return POSITION_MILESTONES[pos] ?? DEFAULT_MILESTONES;
}

/** The next statistic a milestone goal can chase for a player. */
function nextStatGoal(player, profile) {
  const lists = positionMilestones(player.pos)
    .filter(([stat]) => ['passYds', 'passTD', 'rushYds', 'rushTD', 'recYds', 'recTD',
      'defSacks', 'ints', 'tackles', 'rec', 'fgMade', 'scrimmageYds', 'teamWins'].includes(stat));
  const options = [];
  for (const [stat, label, thresholds] of lists) {
    const total = metricTotal(player, profile, stat, true);
    const target = thresholds.find((t) => t > total);
    if (target == null) continue;
    const gap = target - total;
    // closer goals are likelier; a goal should be reachable in a career
    const weight = (1 / Math.max(1, gap)) * (thresholds.indexOf(target) === 0 ? 1.5 : 1);
    options.push({ stat, label, target, weight, value: Math.round(num(target)) });
  }
  if (!options.length) return null;
  options.sort((a, b) => b.weight - a.weight);
  // never pick a goal that is plainly out of reach
  const pool = options.filter((o) => o.target <= (player.potential ?? 70) * 0.55 * 100 + 500);
  return (pool.length ? pool : options)[0];
}

const GOAL_TEMPLATES = [
  {
    id: 'win_sb', kind: 'team', metric: 'win_sb', weight: 2.3,
    available: () => true,
    bias: { championship: 2.6, competitive: 1.8, team_first: 1.5, ambitious: 1.4, loyal: 1.3, outspoken: 1.1 },
    build: () => ({ label: 'Win a Super Bowl' }),
  },
  {
    id: 'pro_bowl', kind: 'honor', metric: 'pro_bowl', weight: 4.4,
    available: (p) => p.age <= 36,
    bias: { competitive: 1.5, ambitious: 1.6, team_first: 1.1, loyal: 1.1, hardworking: 1.2 },
    build: () => ({ label: 'Become a Pro Bowl selection' }),
  },
  {
    id: 'award', kind: 'award', metric: 'award', weight: 3.6,
    available: (p) => p.age <= 36 && (p.overall ?? 0) >= 67,
    bias: { competitive: 1.7, ambitious: 2.0, championship: 1.2, hardworking: 1.2 },
    build: (p) => ({ label: awardGoalLabel(p), awards: awardGoalIds(p) }),
  },
  {
    id: 'captain', kind: 'role', metric: 'captain', weight: 4.0,
    available: (p, prof) => (p.experience ?? 0) >= 1 && !prof.isCaptain,
    bias: { natural_leader: 5.0, team_first: 2.2, loyal: 1.6, outspoken: 1.3, championship: 1.2 },
    build: () => ({ label: 'Become a team captain' }),
  },
  {
    id: 'milestone', kind: 'stat', weight: 5.0,
    available: () => true,
    bias: { competitive: 1.3, hardworking: 1.3, ambitious: 1.2, loyal: 1.1 },
    build: (p, prof) => {
      const next = nextStatGoal(p, prof);
      if (!next) return null;
      return {
        label: `Reach ${next.value} career ${next.label}`,
        stat: next.stat, target: next.target, progress: 0,
      };
    },
  },
  {
    id: 'starter', kind: 'role', metric: 'starter', weight: 6.5,
    available: (p) => (p.depth ?? 1) > 1 || (p.experience ?? 0) === 0,
    bias: { ambitious: 1.6, competitive: 1.4, hardworking: 1.5, outspoken: 1.3, money: 1.2 },
    build: (p) => ({
      label: `Become the starting ${POSITIONS[p.pos]?.name ?? p.pos}`,
    }),
  },
  {
    id: 'extension', kind: 'contract', weight: 4.6,
    available: (p) => p.age >= 23,
    bias: { money: 2.6, ambitious: 1.9, competitive: 1.3, outspoken: 1.3, loyal: 1.2, team_first: 1.1 },
    build: () => ({ label: 'Earn a significant contract extension' }),
  },
  {
    id: 'finish', kind: 'career', metric: 'finish', weight: 3.8,
    available: (p) => !!p.teamId && (p.experience ?? 0) >= 1,
    bias: { loyal: 3.4, team_first: 2.4, natural_leader: 1.7, reserved: 1.3, championship: 1.3 },
    build: (p, prof, ctx) => {
      const team = ctx.team;
      if (!team) return null;
      return { label: `Finish his career with the ${team.fullName}`, teamId: team.id };
    },
  },
  {
    id: 'record', kind: 'record', weight: 2.4,
    available: (p) => (p.overall ?? 0) >= 78 || (p.potential ?? 0) >= 84,
    bias: { competitive: 2.2, ambitious: 1.9, hardworking: 1.4, championship: 1.1 },
    build: () => ({ label: 'Break a league record' }),
  },
  {
    id: 'hof', kind: 'career', metric: 'hof', weight: 2.6,
    available: (p) => (p.overall ?? 0) >= 74 || (p.potential ?? 0) >= 80,
    bias: { championship: 2.1, loyal: 1.6, competitive: 1.6, ambitious: 1.7, hardworking: 1.3 },
    build: () => ({ label: 'Become a Hall of Fame player' }),
  },
];

/* ============================================================
   MAKING A CAREER
   ============================================================ */

function careerRng(league, salt = 0) {
  const seed = ((league?.seed ?? 1) * 2654435761
    + (league?.seasonIndex ?? 0) * 7919 + (league?.week ?? 0) * 977 + salt) >>> 0;
  return new RNG(seed || 1);
}

function playerRng(seed, playerId, salt = 0) {
  return new RNG(hashSeed(`${seed ?? 1}:${playerId ?? 'player'}:career:${salt}`) || 1);
}

function stageOf(player) {
  const age = player.age ?? 25;
  const peak = peakAge(player.pos ?? 'QB');
  const exp = player.experience ?? 0;
  if (exp === 0) return 'rookie';
  if (age <= 24) return 'young';
  if (age < peak - 1) return 'ascending';
  if (age <= peak + 1) return 'prime';
  if (age <= peak + 4) return 'veteran';
  return 'twilight';
}

export function careerStage(player) {
  return stageOf(player);
}

export function stageLabel(player) {
  return {
    rookie: 'Rookie', young: 'Young player', ascending: 'Ascending',
    prime: 'In his prime', veteran: 'Veteran', twilight: 'Late career',
  }[stageOf(player)] ?? 'Player';
}

function makeGoals(rng, player, profile, ctx = {}) {
  const team = ctx.team ?? null;
  const ambition = profile.ambition ?? 5;
  const stage = stageOf(player);
  const want = ambition >= 8 && (player.overall ?? 0) >= 82 ? 3 : ambition <= 2 ? 1 : 2;

  const available = [];
  for (const tpl of GOAL_TEMPLATES) {
    if (tpl.available && !tpl.available(player, profile)) continue;
    if (tpl.id === 'hof' && ambition < 4) continue;
    if (tpl.id === 'record' && ambition < 5) continue;
    if (tpl.id === 'win_sb' && stage === 'rookie' && (player.overall ?? 0) < 71) continue;
    if (tpl.id === 'finish' && !team) continue;
    const bias = tpl.bias?.[profile.personality] ?? 1;
    // low-ambition players carry lighter, more local goals
    const ambFactor = tpl.kind === 'team' || tpl.kind === 'role'
      ? 1.15 - ambition * 0.03
      : 0.65 + ambition * 0.07;
    let w = tpl.weight * bias * ambFactor;
    if (tpl.id === 'starter' && stageOf(player) === 'rookie' && (player.depth ?? 1) === 1) w *= 0.3;
    if (w > 0) available.push({ tpl, w });
  }

  const goals = [];
  const usedIds = new Set();
  let guard = 0;
  while (goals.length < want && available.length && guard++ < 8) {
    const entry = rng.weighted(available, (x) => x.w);
    const idx = available.findIndex((x) => x.tpl === entry.tpl);
    available.splice(idx >= 0 ? idx : 0, 1);
    if (usedIds.has(entry.tpl.id)) continue;
    const built = entry.tpl.build(player, profile, { team });
    if (!built) continue;
    usedIds.add(entry.tpl.id);
    goals.push({
      id: uid('goal'),
      template: entry.tpl.id,
      kind: entry.tpl.kind,
      status: 'active',
      done: false,
      createdSeason: ctx.seasonYear ?? null,
      createdSeasonIndex: ctx.seasonIndex ?? null,
      progress: built.progress ?? 0,
      ...built,
    });
  }
  return goals;
}

function declineProfile(rng, player, profile, ctx = {}) {
  const pers = CAREER_PERSONALITY_MAP[profile.personality] ?? CAREER_PERSONALITIES[0];
  let peakShift = 0;
  if (pers.id === 'hardworking') peakShift = 1;
  else if (pers.id === 'loyal' || pers.id === 'team_first') peakShift = rng.b(0.55) ? 1 : 0;
  else if (pers.id === 'outspoken' || pers.id === 'money') peakShift = rng.b(0.4) ? -1 : 0;
  else if (pers.id === 'reserved' || pers.id === 'natural_leader') peakShift = rng.b(0.25) ? 1 : (rng.b(0.2) ? -1 : 0);
  if ((player.injuryHistory ?? []).length >= 3) peakShift -= 1;
  if (['RB', 'FB'].includes(player.pos) && (player.experience ?? 0) >= 9) peakShift -= 1;
  // star-caliber talents hold their edge a little longer than the rest
  const trait = player.devTrait;
  if (trait === 'xfactor' || trait === 'superstar') {
    if (rng.b(0.4)) peakShift += 1;
  } else if (trait === 'star' && rng.b(0.25)) {
    peakShift += 1;
  }
  peakShift = clamp(peakShift, -2, 2);

  let rate = pers.id === 'hardworking' ? 0.82 : pers.id === 'loyal' ? 0.9 : 1.0;
  if ((player.injuryHistory ?? []).length >= 3) rate *= 1.22;
  if (['RB', 'FB'].includes(player.pos) && (player.experience ?? 0) >= 9) rate *= 1.12;
  if (rng.b(0.12)) rate *= rng.f(0.82, 1.2); // every body ages on its own clock
  return { peakShift, rate: round(clamp(rate, 0.55, 1.65), 2) };
}

/**
 * Goals change as a career moves: when a player has room for another
 * ambition, the next one is drawn from his age, position, ability and
 * personality. A finished or set-aside goal is not replaced endlessly.
 */
function refreshGoals(rng, player, profile, team, league) {
  const goals = profile.goals ?? [];
  const active = goals.filter((g) => g.status === 'active');
  const want = (profile.ambition ?? 5) >= 7 ? 2 : 1;
  if (active.length >= want) return [];
  if (goals.length >= 5) return [];
  const used = new Set(goals.filter((g) => g.status === 'active').map((g) => g.template));
  const pool = [];
  for (const tpl of GOAL_TEMPLATES) {
    if (used.has(tpl.id)) continue;
    if (tpl.available && !tpl.available(player, profile)) continue;
    if (tpl.id === 'hof' && (profile.ambition ?? 5) < 4) continue;
    if (tpl.id === 'record' && (profile.ambition ?? 5) < 5) continue;
    if (tpl.id === 'starter' && (player.depth ?? 99) === 1) continue;
    if (tpl.id === 'finish' && !team) continue;
    const bias = (tpl.bias?.[profile.personality] ?? 1)
      * (1 + (profile.ambition ?? 5) * 0.04) * rng.f(0.7, 1.3);
    pool.push({ tpl, w: tpl.weight * bias });
  }
  if (!pool.length) return [];
  const pick = rng.weighted(pool, (x) => x.w);
  const built = pick.tpl.build(player, profile, { team });
  if (!built) return [];
  const goal = {
    id: uid('goal'),
    template: pick.tpl.id,
    kind: pick.tpl.kind,
    status: 'active',
    done: false,
    createdSeason: league?.seasonYear ?? null,
    createdSeasonIndex: league?.seasonIndex ?? null,
    progress: built.progress ?? 0,
    updatedSeason: league?.seasonYear ?? null,
    ...built,
  };
  profile.goals = [...goals, goal];
  addTimeline(profile, {
    season: league?.seasonYear ?? null, week: league?.week ?? 0, type: 'goal',
    title: `New ambition: ${goal.label}`,
    text: `${personName(player)} sets a new goal for himself: ${goal.label}.`,
    teamId: team?.id ?? null,
  });
  return [goal];
}

export function makeCareerProfile(rng, player, opts = {}) {
  const pers = rng.weighted(CAREER_PERSONALITIES, (p) => p.weight ?? 1);
  const confBase = clamp(48 + rng.i(-8, 14) + (pers.teamFirst ?? 0.7) * 6, 30, 82);
  const ambitionBase = Math.round(clamp(
    3 + rng.i(0, 4) * (pers.ambition ?? 1) + ((player.overall ?? 60) - 60) * 0.05, 1, 10,
  ));
  const loyalty = clamp(Math.round(pers.loyaltyBase + rng.i(-10, 10)), 15, 95);

  const profile = {
    version: CAREER_VERSION,
    personality: pers.id,
    confidence: Math.round(confBase),
    morale: Math.round(confBase),
    satisfaction: Math.round(confBase),
    loyalty,
    ambition: ambitionBase,
    goals: [],
    milestones: [],
    timeline: [],
    seasonLog: [],
    contracts: [],
    teams: [],
    transactions: [],
    awardsLog: [],
    records: [],
    teamWins: 0,
    seasonWins: 0,
    thousandYardSeasons: 0,
    championships: 0,
    peakShift: 0,
    isCaptain: false,
    breakout: null,
    holdout: null,
    retirement: null,
    hallOfFame: null,
    decline: { peakShift: 0, rate: 1 },
    createdAt: Date.now(),
    createdSeasonIndex: opts.league?.seasonIndex ?? null,
  };

  profile.decline = declineProfile(rng, player, profile, opts);
  profile.peakShift = profile.decline.peakShift;
  if (player.teamId || opts.team) {
    profile.teams.push({
      teamId: player.teamId ?? opts.team.id,
      fromSeasonIndex: opts.league?.seasonIndex ?? 0,
      fromSeason: opts.league?.seasonYear ?? null,
      toSeason: null,
    });
  }
  profile.goals = makeGoals(rng, player, profile, {
    team: opts.team, seasonYear: opts.league?.seasonYear ?? null,
    seasonIndex: opts.league?.seasonIndex ?? null,
  });
  // the player's own ambition, stored for the UI
  player.careerProfile = profile;
  player.confidence = profile.confidence;
  player.morale = profile.morale;
  player.satisfaction = profile.satisfaction;
  return profile;
}

export function ensureCareer(rng, player, opts = {}) {
  if (!player) return null;
  if (player.careerProfile && player.careerProfile.version === CAREER_VERSION) {
    mirror(player);
    return player.careerProfile;
  }
  return makeCareerProfile(rng, player, opts);
}

/** Keep the old numeric fields in step with the career profile. */
export function mirror(player) {
  const prof = player?.careerProfile;
  if (!prof) return;
  player.morale = Math.round(clamp(prof.morale ?? 65, 1, 100));
  player.confidence = Math.round(clamp(prof.confidence ?? 65, 1, 100));
  player.satisfaction = Math.round(clamp(prof.satisfaction ?? 65, 1, 100));
}

/**
 * Elect a captain for each club: the man the room follows. Leadership is a
 * personality trait, so a natural leader can hold a locker room a star
 * cannot. Captains are chosen when a season begins.
 */
export function electCaptains(league) {
  if (!league) return;
  const rng = careerRng(league, 8080);
  for (const team of Object.values(league.teams ?? {})) {
    let best = null;
    let bestScore = -Infinity;
    for (const p of team.roster ?? []) {
      const profile = p.careerProfile;
      if (!profile) continue;
      if (p.injury && p.injury.status !== 'active') continue;
      const pers = CAREER_PERSONALITY_MAP[profile.personality] ?? CAREER_PERSONALITIES[0];
      const score = (pers.leadership ?? 1) * 10
        + (p.experience ?? 0) * 1.3
        + ((p.overall ?? 50) - 50) * 0.22
        + ((profile.confidence ?? 60) - 60) * 0.08
        + ((profile.loyalty ?? 50) - 50) * 0.04
        + rng.f(-1.5, 1.5);
      if (score > bestScore) { bestScore = score; best = p; }
    }
    for (const p of team.roster ?? []) {
      if (!p.careerProfile) continue;
      p.careerProfile.isCaptain = !!best && p.id === best.id;
    }
    if (best?.careerProfile) checkGoals(league, team, best, { includeSeason: true });
  }
}

/** Every player in the league carries a career profile. */
export function ensureLeague(league) {
  if (!league) return;
  const seed = league.seed ?? 1;
  const seen = new Set();
  for (const team of Object.values(league.teams ?? {})) {
    for (const p of team.roster ?? []) {
      if (!p || seen.has(p.id)) continue;
      seen.add(p.id);
      ensureCareer(playerRng(seed, p.id), p, { league, team });
    }
  }
  for (const p of league.freeAgents ?? []) {
    if (!p || seen.has(p.id)) continue;
    seen.add(p.id);
    ensureCareer(playerRng(seed, p.id), p, { league });
  }
  for (const p of league.draft?.prospects ?? []) {
    if (!p || seen.has(p.id)) continue;
    seen.add(p.id);
    ensureCareer(playerRng(seed, p.id), p, { league, prospect: true });
  }
  for (const p of league.draftClass ?? []) {
    if (!p || seen.has(p.id)) continue;
    seen.add(p.id);
    ensureCareer(playerRng(seed, p.id), p, { league, prospect: true });
  }
}

/* ============================================================
   CAREER TOTALS
   ============================================================ */

function seasonSum(player, key) {
  return Number(player?.seasonStats?.[key]) || 0;
}

function careerSum(player, key) {
  return Number(player?.career?.totals?.[key]) || 0;
}

/** One metric for a player's career, including this season while it is live. */
export function metricTotal(player, profile, stat, includeSeason = true) {
  const prof = profile ?? player?.careerProfile ?? {};
  const v = (k) => careerSum(player, k) + (includeSeason ? seasonSum(player, k) : 0);
  if (stat === 'teamWins') return (prof.teamWins ?? 0) + (includeSeason ? (prof.seasonWins ?? 0) : 0);
  if (stat === 'thousandYardSeasons') return prof.thousandYardSeasons ?? 0;
  if (stat === 'scrimmageYds') return v('rushYds') + v('recYds');
  if (stat === 'pointsK') return v('fgMade') * 3 + v('xpMade');
  return v(stat);
}

/* ============================================================
   EVENTS
   ============================================================ */

function addTimeline(profile, ev) {
  if (!profile) return null;
  profile.timeline = profile.timeline ?? [];
  const entry = { id: uid('cpe'), at: Date.now(), ...ev };
  profile.timeline.unshift(entry);
  if (profile.timeline.length > 80) profile.timeline.length = 80;
  return entry;
}

function pushNews(league, item) {
  if (!league || !item) return null;
  const news = [item, ...(league.news ?? [])];
  if (news.length > 500) news.length = 500;
  league.news = news;
  return item;
}

function personName(p) {
  return `${p?.firstName ?? ''} ${p?.lastName ?? ''}`.trim() || 'The player';
}

function teamCity(team) {
  return team?.fullName ?? 'the club';
}

function pushCareerEvent(league, player, team, { type, headline, body, priority = 2, week, phase }) {
  return pushNews(league, newsItem({
    type, headline, body,
    teamId: team?.id ?? null,
    relatedTeamIds: team ? [team.id] : [],
    playerId: player?.id ?? null,
    priority,
    week: week ?? league.week ?? 0,
    season: league.seasonYear,
    phase: phase ?? league.phase,
  }));
}

/* ============================================================
   GOALS: PROGRESS AND COMPLETION
   ============================================================ */

function completeGoal(league, team, player, profile, goal, opts = {}) {
  if (!goal || goal.done || goal.status === 'failed') return null;
  goal.done = true;
  goal.status = 'done';
  goal.doneSeason = league.seasonYear;
  goal.doneSeasonIndex = league.seasonIndex;
  goal.doneWeek = league.week ?? 0;
  if (goal.kind === 'stat') goal.progress = goal.target;
  const pers = CAREER_PERSONALITY_MAP[profile.personality] ?? CAREER_PERSONALITIES[0];
  profile.satisfaction = clamp((profile.satisfaction ?? 65) + 8, 1, 100);
  profile.confidence = clamp((profile.confidence ?? 65) + 5 * (pers.morale ?? 1), 1, 100);
  profile.morale = clamp((profile.morale ?? 65) + 4 * (pers.morale ?? 1), 1, 100);
  profile.loyalty = clamp((profile.loyalty ?? 50) + 3 * (pers.loyalty ?? 1), 0, 100);
  mirror(player);
  const ev = {
    season: league.seasonYear, week: league.week ?? 0,
    type: 'goal', title: `Goal complete: ${goal.label}`,
    text: `${personName(player)} reached one of his personal goals: ${goal.label}.`,
    teamId: team?.id ?? null,
  };
  addTimeline(profile, ev);
  if (opts.quiet !== true) {
    pushCareerEvent(league, player, team, {
      type: 'career',
      headline: `${personName(player)} checks off a career goal`,
      body: `${personName(player)} has achieved a personal ambition: ${goal.label}. ${team?.city ?? 'His club'} is with him on it.`,
      priority: 2, week: league.week, phase: league.phase,
    });
  }
  return ev;
}

function failGoal(league, team, player, profile, goal, reason) {
  if (!goal || goal.done || goal.status === 'failed') return null;
  goal.status = 'failed';
  goal.done = false;
  goal.failedSeason = league.seasonYear;
  goal.failedReason = reason;
  addTimeline(profile, {
    season: league.seasonYear, week: league.week ?? 0, type: 'goal',
    title: `Ambition set aside: ${goal.label}`,
    text: reason ?? `${personName(player)} moved on from that goal.`,
    teamId: team?.id ?? null,
  });
  return goal;
}

/** Check every active goal a player can reach right now. */
export function checkGoals(league, team, player, opts = {}) {
  const profile = player?.careerProfile;
  if (!profile) return [];
  const includeSeason = opts.includeSeason !== false;
  const done = [];
  for (const goal of profile.goals ?? []) {
    if (!goal || goal.done || goal.status !== 'active') continue;
    if (goal.kind === 'stat') {
      const total = metricTotal(player, profile, goal.stat, includeSeason);
      goal.progress = total;
      if (total >= (goal.target ?? Infinity)) {
        const ev = completeGoal(league, team, player, profile, goal);
        if (ev) done.push({ goal, event: ev });
      }
    } else if (goal.kind === 'role') {
      if (goal.metric === 'starter' && (player.depth ?? 99) === 1) {
        const ev = completeGoal(league, team, player, profile, goal);
        if (ev) done.push({ goal, event: ev });
      }
      if (goal.metric === 'captain' && profile.isCaptain) {
        const ev = completeGoal(league, team, player, profile, goal);
        if (ev) done.push({ goal, event: ev });
      }
    }
  }
  return done;
}

/* ============================================================
   MILESTONES
   ============================================================ */

/** Record any career milestone a player has just reached. */
export function checkMilestones(league, team, player, opts = {}) {
  const profile = player?.careerProfile;
  if (!profile) return [];
  const includeSeason = opts.includeSeason !== false;
  const newly = [];
  for (const [stat, label, thresholds] of positionMilestones(player.pos)) {
    const total = metricTotal(player, profile, stat, includeSeason);
    if (!total) continue;
    for (const t of thresholds) {
      if (total < t) continue;
      const already = (profile.milestones ?? []).some((m) => m.stat === stat && m.value === t);
      if (already) continue;
      const entry = {
        id: uid('ms'), stat, label, value: t, total: Math.round(total),
        season: league.seasonYear, seasonIndex: league.seasonIndex,
        week: league.week ?? 0, teamId: team?.id ?? null,
      };
      profile.milestones.unshift(entry);
      if (profile.milestones.length > 50) profile.milestones.length = 50;
      const pers = CAREER_PERSONALITY_MAP[profile.personality] ?? CAREER_PERSONALITIES[0];
      profile.satisfaction = clamp((profile.satisfaction ?? 65) + 3, 1, 100);
      profile.confidence = clamp((profile.confidence ?? 65) + 2 * (pers.morale ?? 1), 1, 100);
      addTimeline(profile, {
        season: league.seasonYear, week: league.week ?? 0, type: 'milestone',
        title: `Reached ${num(t)} career ${label}`,
        text: `${personName(player)} crossed ${num(t)} career ${label}.`,
        teamId: team?.id ?? null,
      });
      pushCareerEvent(league, player, team, {
        type: 'milestone',
        headline: `${personName(player)} reaches ${num(t)} career ${label}`,
        body: `${personName(player)} has ${num(total)} career ${label} with the ${team?.name ?? 'club'}${team?.city ? ` in ${team.city}` : ''}. The milestone is another line in his career ledger.`,
        priority: t >= thresholds[thresholds.length - 1] ? 3 : 2,
        week: league.week, phase: league.phase,
      });
      newly.push(entry);
    }
  }
  mirror(player);
  return newly;
}

/* ============================================================
   CONFIDENCE, MORALE, SATISFACTION, LOYALTY
   ============================================================ */

function perfScore(pos, line) {
  if (!line) return 0;
  const n = (k) => Number(line[k]) || 0;
  if (pos === 'QB') {
    return n('passYds') * 0.085 + n('passTD') * 4.4 + n('rushYds') * 0.1 + n('rushTD') * 3
      - n('passInt') * 3.2;
  }
  if (pos === 'RB' || pos === 'FB') {
    return n('rushYds') * 0.1 + n('rushTD') * 4 + n('recYds') * 0.06 + n('recTD') * 2.2
      - n('fumbles') * 2;
  }
  if (pos === 'WR' || pos === 'TE') {
    return n('recYds') * 0.105 + n('recTD') * 4 + n('rec') * 0.45;
  }
  if (['DE', 'DT', 'OLB', 'ILB', 'CB', 'FS', 'SS'].includes(pos)) {
    return n('tackles') * 0.3 + n('defSacks') * 3.2 + n('ints') * 5 + n('ff') * 3
      + n('fr') * 2 + n('pd') * 1.2 + n('defTD') * 5;
  }
  if (pos === 'K') {
    return n('fgMade') * 2.4 - n('fgAtt') * 0.6 + n('xpMade') * 0.2;
  }
  if (pos === 'P') {
    return n('punts') * 0.16 + n('inside20') * 2.2 + n('puntYds') * 0.018;
  }
  return 0;
}

const PERF_BASE = { QB: 18, RB: 7, FB: 5, WR: 5.5, TE: 4, K: 2, P: 1 };
const PERF_SPAN = { QB: 16, RB: 9, FB: 7, WR: 7.5, TE: 6, K: 4, P: 3 };

function performanceDelta(pos, line) {
  if (!line || (Number(line.games) || 0) === 0) return null;
  const base = PERF_BASE[pos] ?? 5;
  const span = PERF_SPAN[pos] ?? 6;
  const score = perfScore(pos, line);
  return clamp((score - base) / span, -1.5, 1.5);
}

/** One player after one completed game. */
export function updateAfterGame(league, team, player, line, ctx = {}) {
  if (!league || !player) return null;
  const rng = careerRng(league, +(ctx.week ?? 0) * 17 + (team?.id ?? '').length);
  const profile = ensureCareer(rng, player, { league, team });
  if (!profile) return null;
  const pers = CAREER_PERSONALITY_MAP[profile.personality] ?? CAREER_PERSONALITIES[0];
  const won = !!ctx.won;
  const tie = !!ctx.tie;
  const starter = (player.depth ?? 99) === 1;
  const played = !!line && (Number(line.games) || 0) > 0;

  let delta = 0;
  const perf = performanceDelta(player.pos, line);
  if (perf != null) delta += perf * 2.4;
  if (won) delta += 1.1;
  else if (!tie) delta -= 0.9;
  if (!played) {
    if (starter) delta -= 1.6;
    else delta -= 0.35;
  } else if (!starter) {
    // playing time is what a backup wants: the snaps themselves lift him
    delta += 0.5;
  }
  if (profile.isCaptain && won) delta += 0.4;
  if (profile.holdout?.status === 'open') delta -= 0.6;
  // the relationship with the head coach reaches the player
  const hc = team?.coaches?.HC;
  if (hc) {
    const hcRating = hc.overall ?? 60;
    if (hcRating >= 78) delta += 0.16;
    else if (hcRating < 55) delta -= 0.18;
  }

  const confScale = (pers.morale ?? 1) * clamp(1.1 - (profile.ambition ?? 5) * 0.02, 0.82, 1.12);
  profile.confidence = clamp((profile.confidence ?? 60) + delta * 1.35 * confScale, 0, 100);
  profile.morale = clamp((profile.morale ?? 60) + delta * 1.05 * confScale
    + (65 - (profile.morale ?? 65)) * 0.02, 0, 100);
  profile.satisfaction = clamp((profile.satisfaction ?? 60) + delta * 0.95 * confScale
    + (62 - (profile.satisfaction ?? 62)) * 0.015, 0, 100);

  if (won) profile.loyalty = clamp((profile.loyalty ?? 50) + 0.35 * (pers.loyalty ?? 1), 0, 100);
  else if (!tie) profile.loyalty = clamp((profile.loyalty ?? 50) - 0.22 * (pers.loyalty ?? 1), 0, 100);
  if (!played && !starter) profile.loyalty = clamp((profile.loyalty ?? 50) - 0.4, 0, 100);
  if (profile.seasonWins == null) profile.seasonWins = 0;
  if (won) profile.seasonWins += 1;
  if (ctx.byeWeekRecovery !== true && profile.workload == null) profile.workload = 0;

  mirror(player);
  const goals = checkGoals(league, team, player, { includeSeason: true });
  const milestones = checkMilestones(league, team, player, { includeSeason: true });
  return { profile, goals, milestones, delta };
}

/** Team after a completed game: every player on the roster, one at a time. */
export function updateTeamAfterGame(league, team, result, game, ctx = {}) {
  if (!league || !team) return [];
  const out = [];
  for (const player of team.roster ?? []) {
    const line = (result?.players ?? []).find(
      (l) => l.teamId === team.id && l.id === player.id) ?? null;
    const res = updateAfterGame(league, team, player, line, ctx);
    if (res) out.push({ player, ...res });
  }
  return out;
}

/* ============================================================
   CONTRACTS, TRADES, RELEASES, DEPTH
   ============================================================ */

function addTeamLog(profile, teamId, league) {
  if (!profile || !teamId) return;
  profile.teams = profile.teams ?? [];
  const open = profile.teams.find((t) => t.teamId === teamId && t.toSeason == null);
  if (open) return;
  for (const t of profile.teams) {
    if (t.toSeason == null) t.toSeasonIndex = league.seasonIndex;
    if (t.toSeason == null) t.toSeason = league.seasonYear;
  }
  profile.teams.unshift({
    teamId, fromSeasonIndex: league.seasonIndex, fromSeason: league.seasonYear, toSeason: null,
  });
}

function contractLogEntry(profile, contract, seasonYear, seasonIndex, kind = 'signed') {
  if (!profile || !contract) return null;
  profile.contracts = profile.contracts ?? [];
  const entry = {
    id: uid('cc'), kind, season: seasonYear, seasonIndex,
    years: contract.years, salary: contract.salary, bonus: contract.bonus ?? 0,
    guaranteed: contract.guaranteed ?? 0,
  };
  profile.contracts.unshift(entry);
  if (profile.contracts.length > 24) profile.contracts.length = 24;
  return entry;
}

/** A new deal was signed (extension or a free-agency signing). */
export function onContractSigned(league, team, player, contract, opts = {}) {
  if (!league || !player || !contract) return null;
  const rng = careerRng(league, 31337);
  const profile = ensureCareer(rng, player, { league, team });
  const pers = CAREER_PERSONALITY_MAP[profile.personality] ?? CAREER_PERSONALITIES[0];
  if (player.teamId && player.teamId !== team.id) {
    const old = league.teams[player.teamId];
    addTeamLog(profile, team.id, league);
    profile.loyalty = clamp(Math.round(pers.loyaltyBase * 0.7), 20, 90);
    if (old) {
      addTimeline(profile, {
        season: league.seasonYear, week: league.week ?? 0, type: 'team',
        title: `Joins the ${team.fullName}`,
        text: `${personName(player)} leaves the ${old.fullName} for ${team.city}.`,
        teamId: team.id,
      });
    }
  } else {
    addTeamLog(profile, team.id, league);
  }
  contractLogEntry(profile, contract, league.seasonYear, league.seasonIndex,
    opts.kind ?? 'signed');

  profile.satisfaction = clamp((profile.satisfaction ?? 65) + 5, 1, 100);
  profile.confidence = clamp((profile.confidence ?? 65) + 4 * (pers.morale ?? 1), 1, 100);
  profile.morale = clamp((profile.morale ?? 65) + 4 * (pers.morale ?? 1), 1, 100);
  if (opts.extension !== false) profile.loyalty = clamp((profile.loyalty ?? 50) + 7, 0, 100);

  addTimeline(profile, {
    season: league.seasonYear, week: league.week ?? 0, type: 'contract',
    title: `${opts.extension === false ? 'Signs with' : 'Extends with'} the ${team.fullName}`,
    text: `${contract.years}-year deal, $${(contract.salary / 1e6).toFixed(1)}M per season.`,
    teamId: team.id,
  });

  if (profile.holdout?.status === 'open') {
    profile.holdout.status = 'resolved';
    profile.holdout.resolvedSeason = league.seasonYear;
    profile.holdout.resolvedWeek = league.week ?? 0;
    profile.holdout.resolution = 'signed';
    profile.satisfaction = clamp((profile.satisfaction ?? 65) + 5, 1, 100);
    addTimeline(profile, {
      season: league.seasonYear, week: league.week ?? 0, type: 'holdout',
      title: 'Contract situation settled',
      text: `${personName(player)} signs a new deal and puts the holdout behind him.`,
      teamId: team.id,
    });
  }
  for (const goal of profile.goals ?? []) {
    if (goal.done || goal.status !== 'active') continue;
    if (goal.kind === 'contract' && goal.template === 'extension') {
      completeGoal(league, team, player, profile, goal);
    }
  }
  mirror(player);
  return profile;
}

/** The player rejected an offer the club made. */
export function onExtensionRejected(league, team, player) {
  if (!league || !player) return;
  const profile = player.careerProfile;
  if (!profile) return;
  const pers = CAREER_PERSONALITY_MAP[profile.personality] ?? CAREER_PERSONALITIES[0];
  profile.confidence = clamp((profile.confidence ?? 65) - 6 * (pers.morale ?? 1), 0, 100);
  profile.satisfaction = clamp((profile.satisfaction ?? 65) - 6, 0, 100);
  profile.loyalty = clamp((profile.loyalty ?? 50) - 5 * (pers.loyalty ?? 1), 0, 100);
  mirror(player);
  if (profile.holdout?.status === 'open') return;
  // an unhappy, outspoken or money-minded player may take it to the market
  const rng = careerRng(league, 909 + (player.id?.length ?? 0));
  const chance = clamp(0.16 * (pers.holdout ?? 1)
    + (profile.confidence < 45 ? 0.12 : 0) + (profile.loyalty < 35 ? 0.1 : 0), 0.02, 0.6);
  if (rng.b(chance)) createHoldout(league, team, player, 'trade', { reason: 'talks broke down' });
}

/** A player signs a contract elsewhere: a new club, a clean slate. */
export function onSignedElsewhere(league, player, team, contract = null) {
  if (!league || !player || !team) return;
  const profile = offlineEnsure(league, player, team);
  if (!profile) return;
  const pers = CAREER_PERSONALITY_MAP[profile.personality] ?? CAREER_PERSONALITIES[0];
  addTeamLog(profile, team.id, league);
  if (contract) contractLogEntry(profile, contract, league.seasonYear, league.seasonIndex, 'free-agent');
  profile.loyalty = clamp(Math.round(pers.loyaltyBase * 0.75), 20, 90);
  profile.confidence = clamp((profile.confidence ?? 65) + 4, 0, 100);
  profile.satisfaction = clamp((profile.satisfaction ?? 65) + 5, 0, 100);
  profile.morale = clamp((profile.morale ?? 65) + 3, 0, 100);
  if (profile.holdout?.status === 'open') {
    profile.holdout.status = 'resolved';
    profile.holdout.resolution = 'signed';
    profile.holdout.resolvedSeason = league.seasonYear;
    profile.holdout.resolvedWeek = league.week ?? 0;
  }
  for (const goal of profile.goals ?? []) {
    if (goal.done || goal.status !== 'active') continue;
    if (goal.kind === 'contract' && goal.template === 'extension') {
      completeGoal(league, team, player, profile, goal);
    }
    if (goal.kind === 'career' && goal.template === 'finish'
      && goal.teamId && goal.teamId !== team.id) {
      failGoal(league, team, player, profile, goal, 'Signed elsewhere in free agency.');
    }
  }
  addTimeline(profile, {
    season: league.seasonYear, week: league.week ?? 0, type: 'team',
    title: `Signs with the ${team.fullName}`,
    text: `${personName(player)} joins ${team.city} for a new chapter.`,
    teamId: team.id,
  });
  mirror(player);
}

function offlineEnsure(league, player, team) {
  if (player.careerProfile) return player.careerProfile;
  return ensureCareer(playerRng(league.seed, player.id, 7), player, { league, team });
}

export function onDepthChange(league, team, player) {
  if (!league || !player || !player.careerProfile) return [];
  return checkGoals(league, team, player, { includeSeason: true });
}

export function onReleased(league, oldTeam, player) {
  if (!league || !player) return;
  const profile = player.careerProfile;
  if (!profile) return;
  const pers = CAREER_PERSONALITY_MAP[profile.personality] ?? CAREER_PERSONALITIES[0];
  profile.transactions = profile.transactions ?? [];
  profile.transactions.unshift({
    id: uid('ctx'), type: 'release', season: league.seasonYear,
    week: league.week ?? 0, fromTeamId: oldTeam?.id ?? null,
  });
  profile.loyalty = clamp((profile.loyalty ?? 50) - 10 * (pers.loyalty ?? 1), 0, 100);
  profile.confidence = clamp((profile.confidence ?? 65) - 8, 0, 100);
  profile.satisfaction = clamp((profile.satisfaction ?? 65) - 10, 0, 100);
  addTimeline(profile, {
    season: league.seasonYear, week: league.week ?? 0, type: 'release',
    title: `Released by the ${oldTeam?.fullName ?? 'club'}`,
    text: `${personName(player)} is on the open market.`,
    teamId: oldTeam?.id ?? null,
  });
  for (const goal of profile.goals ?? []) {
    if (goal.kind === 'career' && goal.template === 'finish' && goal.status === 'active') {
      failGoal(league, oldTeam, player, profile, goal, 'Released from the club.');
    }
  }
  mirror(player);
  return profile;
}

/** A player is traded: he closes one chapter and opens the next. */
export function onTrade(league, player, fromTeam, toTeam) {
  if (!league || !player || !toTeam) return;
  const profile = player.careerProfile ?? offlineEnsure(league, player, toTeam);
  if (!profile) return;
  const pers = CAREER_PERSONALITY_MAP[profile.personality] ?? CAREER_PERSONALITIES[0];
  profile.transactions = profile.transactions ?? [];
  profile.transactions.unshift({
    id: uid('ctx'), type: 'trade', season: league.seasonYear, week: league.week ?? 0,
    fromTeamId: fromTeam?.id ?? null, toTeamId: toTeam.id ?? null,
  });
  if (profile.transactions.length > 20) profile.transactions.length = 20;
  for (const t of profile.teams ?? []) {
    if (t.teamId === fromTeam?.id && t.toSeason == null) {
      t.toSeason = league.seasonYear; t.toSeasonIndex = league.seasonIndex;
    }
  }
  if (fromTeam && fromTeam.id !== toTeam.id) {
    addTeamLog(profile, toTeam.id, league);
    profile.loyalty = clamp(Math.round(pers.loyaltyBase * 0.72), 20, 90);
  }
  // being wanted by a new club lifts a player
  profile.confidence = clamp((profile.confidence ?? 65) + 4, 0, 100);
  profile.satisfaction = clamp((profile.satisfaction ?? 65) + 4, 0, 100);
  if (profile.holdout?.status === 'open') {
    profile.holdout.status = 'resolved';
    profile.holdout.resolution = 'traded';
    profile.holdout.resolvedSeason = league.seasonYear;
    profile.holdout.resolvedWeek = league.week ?? 0;
  }
  addTimeline(profile, {
    season: league.seasonYear, week: league.week ?? 0, type: 'trade',
    title: `Traded to the ${toTeam.fullName}`,
    text: fromTeam
      ? `${personName(player)} leaves the ${fromTeam.fullName} for ${toTeam.city}.`
      : `${personName(player)} joins ${toTeam.city}.`,
    teamId: toTeam.id,
  });
  for (const goal of profile.goals ?? []) {
    if (goal.status !== 'active') continue;
    if (goal.kind === 'career' && goal.template === 'finish'
      && goal.teamId && goal.teamId !== toTeam.id) {
      failGoal(league, toTeam, player, profile, goal, 'Traded away from the franchise.');
    }
  }
  refreshGoals(careerRng(league, 711), player, profile, toTeam, league);
  mirror(player);
  return profile;
}

/* ============================================================
   HOLDOUTS AND DISSATISFACTION
   ============================================================ */

function holdoutRng(league, salt = 0) {
  return careerRng(league, 7001 + salt);
}

/** Create a holdout for a player, with a news item and a timeline entry. */
export function createHoldout(league, team, player, kind, opts = {}) {
  if (!league || !player || !team) return null;
  const rng = holdoutRng(league, (player.id?.length ?? 0) + (kind === 'trade' ? 3 : 0));
  const profile = ensureCareer(rng, player, { league, team });
  if (!profile || (profile.holdout && profile.holdout.status === 'open')) return null;
  const pers = CAREER_PERSONALITY_MAP[profile.personality] ?? CAREER_PERSONALITIES[0];
  const cap = capForSeason(league.seasonIndex);
  const mv = marketValue(player, cap);
  const baseSalary = Math.round(mv * (1.04 + (pers.money ?? 1) * 0.08) / 100_000) * 100_000;
  const years = player.contract?.years ?? 1;
  const demand = {
    salary: baseSalary,
    years: clamp(years + (profile.ambition >= 7 ? 1 : 0), 2, 5),
    bonus: Math.round(baseSalary * (0.2 + (pers.money ?? 1) * 0.12)),
    guaranteed: Math.round(baseSalary * (0.35 + (pers.money ?? 1) * 0.2)),
  };
  const kindLabels = {
    extension: 'a new contract', raise: 'a raise', guaranteed: 'more guaranteed money',
    role: 'a bigger role', trade: 'a trade',
  };
  const reasonText = {
    extension: 'is looking for a new contract',
    raise: 'wants his contract brought up to market',
    guaranteed: 'is asking for more guaranteed security',
    role: 'is unhappy with his role',
    trade: 'has asked to be traded',
  };
  const holdout = {
    id: uid('ho'),
    kind,
    status: 'open',
    season: league.seasonYear,
    seasonIndex: league.seasonIndex,
    week: league.week ?? 0,
    demand,
    message: opts.reason
      ? `${personName(player)} ${reasonText[kind] ?? 'has a contract request'} after ${opts.reason}.`
      : `${personName(player)} ${reasonText[kind] ?? 'has a contract request'}.`,
  };
  profile.holdout = holdout;
  profile.confidence = clamp((profile.confidence ?? 65) - 8, 0, 100);
  profile.satisfaction = clamp((profile.satisfaction ?? 65) - 10, 0, 100);
  profile.loyalty = clamp((profile.loyalty ?? 50) - 4 * (pers.loyalty ?? 1), 0, 100);
  if (kind === 'trade') player.tradeBlock = true;
  addTimeline(profile, {
    season: league.seasonYear, week: league.week ?? 0, type: 'holdout',
    title: `Holdout: ${kindLabels[kind] ?? 'contract issue'}`,
    text: holdout.message,
    teamId: team.id,
  });
  pushCareerEvent(league, player, team, {
    type: 'holdout',
    headline: holdout.message,
    body: `${personName(player)} is ${kind === 'trade' ? 'on the market' : 'unsatisfied with his situation'} with the ${team.fullName}. ${kind === 'trade' ? 'The club is expected to listen to offers.' : `His side is looking for ${kindLabels[kind] ?? 'a new deal'}.`}`,
    priority: (player.overall ?? 0) >= 89 ? 3 : 2,
    week: league.week, phase: league.phase,
  });
  mirror(player);
  return holdout;
}

/**
 * Check the whole league for holdout situations. The trade deadline and the
 * start of the offseason are the two moments a contract reaches a head.
 * Holdouts are meant to be occasional, meaningful events.
 */
export function checkHoldouts(league, opts = {}) {
  if (!league) return [];
      const rng = holdoutRng(league, opts.deadline ? 11 : 29);
  const cap = capForSeason(league.seasonIndex);
  const created = [];
  const capTotal = opts.deadline ? 4 : 7;
  for (const team of Object.values(league.teams ?? {})) {
    let teamHoldouts = 0;
    for (const p of team.roster ?? []) {
      const profile = ensureCareer(playerRng(league.seed, p.id, 5), p, { league, team });
      if (!profile || profile.holdout?.status === 'open') continue;
      const pers = CAREER_PERSONALITY_MAP[profile.personality] ?? CAREER_PERSONALITIES[0];
      const contract = p.contract;
      const mv = marketValue(p, cap);
      const hit = capHitTotal(contract);
      const reasons = [];
      let kind = null;

      // stars performing well above their contract value
      if (contract && contract.years <= 1 && (p.overall ?? 0) >= 84 && mv > hit * 1.18) {
        kind = 'extension'; reasons.push('he has outplayed his deal');
      } else if (contract && hit < mv * 0.72 && (p.overall ?? 0) >= 85
        && profile.confidence >= 62) {
        kind = 'raise'; reasons.push('he is worth more than he is paid');
      } else if (contract && contract.years <= 1 && (contract.guaranteed ?? 0) < contract.salary
        && (profile.ambition ?? 5) >= 6) {
        kind = 'guaranteed'; reasons.push('he wants guaranteed money');
      } else if ((p.depth ?? 1) > 1 && (p.overall ?? 0) >= 79
        && (profile.confidence ?? 60) < 52) {
        kind = 'role'; reasons.push('he wants to play');
      } else if ((profile.confidence ?? 60) < 38
        && (profile.loyalty ?? 50) < 45 && (p.overall ?? 0) >= 75) {
        kind = 'trade'; reasons.push('he is unhappy');
      } else if (contract && contract.years <= 1 && (p.overall ?? 0) >= 90
        && profile.loyalty < 42 && profile.confidence < 58) {
        kind = 'trade'; reasons.push('he is ready for a change');
      }
      if (!kind) continue;
      if (opts.deadline && ['extension', 'raise', 'guaranteed'].includes(kind)
        && profile.seasonStats?.games === 0) continue;

      let chance = 0.032 * (pers.holdout ?? 1);
      if (contract && contract.years <= 1) chance *= 1.45;
      if (opts.deadline) chance *= 2.1;
      if (opts.offseason) chance *= 1.4;
      if (kind === 'trade') chance *= 0.8;
      if ((p.overall ?? 0) >= 92) chance *= 1.2;
      if (!rng.b(clamp(chance, 0.004, 0.5))) continue;
      if (team.id !== league.playerTeamId && teamHoldouts >= 1) continue;
      if (created.length >= capTotal && team.id !== league.playerTeamId) continue;
      if (team.id === league.playerTeamId
        && created.filter((x) => x.teamId === team.id).length >= 2) continue;

      const h = createHoldout(league, team, p, kind, { reason: reasons[0] });
      if (h) {
        created.push({ teamId: team.id, playerId: p.id, holdout: h });
        teamHoldouts++;
        if (league.week === undefined) teamHoldouts = teamHoldouts;
      }
      if (teamHoldouts >= 2) break;
    }
  }
  return created;
}

/** The user answers an open holdout: persuade, promise a role or trade him. */
export function resolveHoldout(league, team, player, action) {
  if (!league || !player?.careerProfile?.holdout) return null;
  const profile = player.careerProfile;
  const h = profile.holdout;
  if (!h || h.status !== 'open') return null;
  const pers = CAREER_PERSONALITY_MAP[profile.personality] ?? CAREER_PERSONALITIES[0];
  const rng = holdoutRng(league, 44 + (player.id?.length ?? 0));
  h.resolvedSeason = league.seasonYear;
  h.resolvedWeek = league.week ?? 0;

  if (action === 'persuade') {
    const chance = clamp(0.35 + (profile.loyalty ?? 50) / 220 + (pers.teamFirst ?? 0.6) * 0.18
      - (pers.id === 'money' ? 0.12 : 0), 0.15, 0.9);
    if (rng.b(chance)) {
      h.status = 'resolved';
      h.resolution = 'persuaded';
      profile.confidence = clamp((profile.confidence ?? 65) + 8, 0, 100);
      profile.satisfaction = clamp((profile.satisfaction ?? 65) + 8, 0, 100);
      profile.loyalty = clamp((profile.loyalty ?? 50) + 6, 0, 100);
      addTimeline(profile, {
        season: league.seasonYear, week: league.week ?? 0, type: 'holdout',
        title: 'Holdout resolved',
        text: `${personName(player)} and the ${team.fullName} came to terms on the plan.`,
        teamId: team.id,
      });
      if (h.kind === 'role' && (player.depth ?? 1) > 1) {
        // promise snaps: mark a starting promise, depth is set by the chart
        const starter = team.roster.find((x) => x.pos === player.pos && x.depth === 1);
        if (starter && starter.id !== player.id) starter.__roleWarning = true;
      }
      if (h.kind === 'trade') {
        listTradeBlockInvolves(league, team, player, 'off');
      }
    } else {
      h.status = 'open';
      h.talks = (h.talks ?? 0) + 1;
      profile.confidence = clamp((profile.confidence ?? 65) - 5, 0, 100);
      profile.satisfaction = clamp((profile.satisfaction ?? 65) - 5, 0, 100);
      addTimeline(profile, {
        season: league.seasonYear, week: league.week ?? 0, type: 'holdout',
        title: 'Holdout goes on',
        text: `${personName(player)} was not convinced by the pitch.`,
        teamId: team.id,
      });
      if (h.talks >= 2 && h.kind !== 'trade' && (pers.holdout ?? 1) >= 1.2) {
        h.kind = 'trade';
        h.message = `${personName(player)} has asked to be traded after talks stalled.`;
        player.tradeBlock = true;
      }
    }
  } else if (action === 'trade') {
    h.status = 'resolved';
    h.resolution = 'trade';
    player.tradeBlock = true;
    profile.loyalty = clamp((profile.loyalty ?? 50) - 8, 0, 100);
    addTimeline(profile, {
      season: league.seasonYear, week: league.week ?? 0, type: 'holdout',
      title: 'Granted a trade',
      text: `${personName(player)} and the ${team.fullName} agreed to pursue a trade.`,
      teamId: team.id,
    });
    pushCareerEvent(league, player, team, {
      type: 'holdout',
      headline: `${personName(player)} is available`,
      body: `${team.fullName} have agreed to explore a trade for the ${player.pos}.`,
      priority: 2, week: league.week, phase: league.phase,
    });
  } else if (action === 'reject') {
    h.status = 'rejected';
    h.resolution = 'rejected';
    profile.confidence = clamp((profile.confidence ?? 65) - 12 * (pers.morale ?? 1), 0, 100);
    profile.satisfaction = clamp((profile.satisfaction ?? 65) - 12, 0, 100);
    profile.loyalty = clamp((profile.loyalty ?? 50) - 8 * (pers.loyalty ?? 1), 0, 100);
    addTimeline(profile, {
      season: league.seasonYear, week: league.week ?? 0, type: 'holdout',
      title: 'Contract demands turned down',
      text: `${team.fullName} rejected ${personName(player)}'s request. The situation is unchanged.`,
      teamId: team.id,
    });
    pushCareerEvent(league, player, team, {
      type: 'holdout',
      headline: `${team.fullName} turn down ${personName(player)}`,
      body: `The ${player.pos} goes back to work with the contract question still open.`,
      priority: 2, week: league.week, phase: league.phase,
    });
  } else if (action === 'role') {
    h.status = 'resolved';
    h.resolution = 'role';
    profile.confidence = clamp((profile.confidence ?? 65) + 9, 0, 100);
    profile.satisfaction = clamp((profile.satisfaction ?? 65) + 9, 0, 100);
    profile.loyalty = clamp((profile.loyalty ?? 50) + 4, 0, 100);
    addTimeline(profile, {
      season: league.seasonYear, week: league.week ?? 0, type: 'holdout',
      title: 'Role promised',
      text: `${team.fullName} told ${personName(player)} the snaps are coming.`,
      teamId: team.id,
    });
  } else if (action === 'ai') {
    // AI clubs let the situation play out
    h.status = 'resolved';
    h.resolution = 'ai';
  } else {
    return null;
  }
  mirror(player);
  return h;
}

function listTradeBlockInvolves(league, team, player, mode) {
  if (!league || !player) return;
  if (mode === 'off') player.tradeBlock = false;
}

/** Trade away a player who asked out: mark him as on the block, clear holdout. */
export function grantTradeRequest(league, team, player) {
  return resolveHoldout(league, team, player, 'trade');
}

/* ============================================================
   END OF SEASON
   ============================================================ */

function seasonPerformance(player) {
  const s = player.seasonStats ?? {};
  const pos = player.pos;
  if (!s.games) return 0;
  if (pos === 'QB') return (s.passYds ?? 0) / 150 + (s.passTD ?? 0) * 1.5 - (s.passInt ?? 0) * 1.2;
  if (pos === 'RB' || pos === 'FB') return (s.rushYds ?? 0) / 45 + (s.rushTD ?? 0) * 1.6 + (s.recYds ?? 0) / 90;
  if (pos === 'WR' || pos === 'TE') return (s.recYds ?? 0) / 45 + (s.recTD ?? 0) * 1.6 + (s.rec ?? 0) * 0.2;
  if (['DE', 'DT', 'OLB', 'ILB', 'CB', 'FS', 'SS'].includes(pos)) {
    return (s.tackles ?? 0) * 0.18 + (s.defSacks ?? 0) * 1.6 + (s.ints ?? 0) * 2.4
      + (s.ff ?? 0) * 1.4 + (s.defTD ?? 0) * 3;
  }
  if (pos === 'K') return (s.fgMade ?? 0) * 0.55 + (s.xpMade ?? 0) * 0.08;
  if (pos === 'P') return (s.punts ?? 0) * 0.05 + (s.inside20 ?? 0) * 0.9;
  return 0;
}

function breakoutQuality(pos, s) {
  if (pos === 'QB') return (s.passYds ?? 0) >= 3_200 || (s.passTD ?? 0) >= 26;
  if (pos === 'RB' || pos === 'FB') {
    return (s.rushYds ?? 0) >= 900 || (s.rushTD ?? 0) >= 9
      || ((s.rushYds ?? 0) + (s.recYds ?? 0)) >= 1_100;
  }
  if (pos === 'WR' || pos === 'TE') return (s.recYds ?? 0) >= 900 || (s.recTD ?? 0) >= 8;
  if (['DE', 'DT', 'OLB', 'ILB', 'CB', 'FS', 'SS'].includes(pos)) {
    return (s.defSacks ?? 0) >= 8 || (s.ints ?? 0) >= 5 || (s.tackles ?? 0) >= 85;
  }
  if (pos === 'K') return (s.fgMade ?? 0) >= 26;
  if (pos === 'P') return (s.punts ?? 0) >= 55;
  return false;
}

function breakoutLine(player, s) {
  if (player.pos === 'QB') return `${s.passYds ?? 0} yards and ${s.passTD ?? 0} touchdowns`;
  if (player.pos === 'RB' || player.pos === 'FB') return `${s.rushYds ?? 0} rushing yards and ${s.rushTD ?? 0} touchdowns`;
  if (player.pos === 'WR' || player.pos === 'TE') return `${s.rec ?? 0} catches for ${s.recYds ?? 0} yards and ${s.recTD ?? 0} touchdowns`;
  if (player.pos === 'K') return `${s.fgMade ?? 0} field goals`;
  if (player.pos === 'P') return `${s.punts ?? 0} punts`;
  return `${s.tackles ?? 0} tackles, ${s.defSacks ?? 0} sacks and ${s.ints ?? 0} interceptions`;
}

function checkBreakout(rng, league, team, player, profile) {
  if (!league || !player || !profile) return null;
  if (profile.breakout) return null;
  const age = player.age ?? 25;
  if (age > 25) return null;
  const s = player.seasonStats ?? {};
  if ((s.games ?? 0) < 4) return null;
  if (!breakoutQuality(player.pos, s)) return null;
  const pers = CAREER_PERSONALITY_MAP[profile.personality] ?? CAREER_PERSONALITIES[0];
  const opportunity = (player.depth ?? 1) === 1 ? 1 : clamp((s.games ?? 0) / 10, 0, 1);
  const gap = Math.max(0, (player.potential ?? 60) - (player.overall ?? 60));
  // a real breakout is uncommon: it takes youth, an opportunity and a reason
  let chance = 0.055 + gap * 0.004;
  if (player.depth !== 1) chance *= 0.6;
  if ((player.draftRound ?? 1) >= 4) chance *= 1.35;
  if (pers.dev >= 1.2) chance *= 1.3;
  if ((profile.confidence ?? 60) >= 60) chance *= 1.2;
  chance *= clamp(opportunity, 0.3, 1);
  if (!rng.b(clamp(chance, 0.012, 0.4))) return null;

  profile.breakout = {
    season: league.seasonYear, seasonIndex: league.seasonIndex,
    label: breakoutLine(player, s), stats: { ...s },
    overall: player.overall, potential: player.potential,
  };
  // a breakout raises the ceiling: the club has found something
  const boost = Math.round(clamp(2 + gap * 0.2 + ((player.overall ?? 60) - 60) * 0.02, 1, 5));
  player.potential = clamp(Math.max(player.potential ?? player.overall ?? 60,
    (player.overall ?? 60)) + boost, 40, 99);
  profile.confidence = clamp((profile.confidence ?? 60) + 8, 0, 100);
  profile.satisfaction = clamp((profile.satisfaction ?? 60) + 8, 0, 100);
  profile.loyalty = clamp((profile.loyalty ?? 50) + 5, 0, 100);
  addTimeline(profile, {
    season: league.seasonYear, week: league.week ?? 0, type: 'breakout',
    title: 'Breakout season',
    text: `${personName(player)} broke out with ${breakoutLine(player, s)}.`,
    teamId: team?.id ?? null,
  });
  pushCareerEvent(league, player, team, {
    type: 'breakout',
    headline: `${personName(player)} breaks out with ${breakoutLine(player, s)}`,
    body: `The ${player.age}-year-old ${player.pos} turned a quiet season into a breakout year for the ${team?.fullName ?? 'club'}. Opponents have taken notice.`,
    priority: 3, week: 0, phase: 'offseason',
  });
  for (const goal of profile.goals ?? []) {
    if (goal.kind === 'role' && goal.metric === 'starter' && player.depth === 1) {
      completeGoal(league, team, player, profile, goal, { quiet: true });
    }
  }
  return profile.breakout;
}

function updateSeasonMetrics(player, profile) {
  if (player.pos === 'WR' || player.pos === 'TE') {
    if ((player.seasonStats?.recYds ?? 0) >= 1_000) {
      profile.thousandYardSeasons = (profile.thousandYardSeasons ?? 0) + 1;
    }
  }
}

/**
 * End of season for one player: record his season, check for a breakout,
 * settle his confidence, then decide whether he wants to keep playing.
 * Returns { profile, retire, retireReason }.
 */
export function endOfSeason(rng, league, team, player) {
  if (!league || !player) return { profile: null, retire: false, retireReason: null };
  const profile = ensureCareer(rng, player, { league, team });
  if (!profile) return { profile: null, retire: false, retireReason: null };
  const pers = CAREER_PERSONALITY_MAP[profile.personality] ?? CAREER_PERSONALITIES[0];
  const seasonStats = { ...(player.seasonStats ?? {}) };

  // the season just played, kept on the player's own record
  profile.seasonLog = profile.seasonLog ?? [];
  profile.seasonLog.unshift({
    season: league.seasonYear, seasonIndex: league.seasonIndex,
    teamId: team.id, teamAbbr: team.abbr, stats: seasonStats,
    overall: player.overall, potential: player.potential,
  });
  if (profile.seasonLog.length > 16) profile.seasonLog.length = 16;

  // the wins this season, for a quarterback's career win total and every player
  profile.teamWins = (profile.teamWins ?? 0) + (profile.seasonWins ?? 0);
  profile.seasonWins = 0;
  profile.workload = profile.workload ?? { games: 0 };
  profile.workload.games = (profile.workload.games ?? 0) + (seasonStats.games ?? 0);
  profile.seasonPerf = round(seasonPerformance(player), 1);
  profile.lastSeasonPerf = profile.seasonPerf;
  updateSeasonMetrics(player, profile);

  // a good season has to mean something to his confidence; a bad one, too
  const perf = profile.seasonPerf;
  const grade = perf >= 5 ? 1 : perf >= 2.5 ? 0.5 : perf > 0.5 ? 0 : perf > 0 ? -0.35 : -0.75;
  profile.confidence = clamp((profile.confidence ?? 60) + grade * 4 * (pers.morale ?? 1), 0, 100);
  profile.morale = clamp((profile.morale ?? 60) + grade * 4 * (pers.morale ?? 1), 0, 100);
  profile.satisfaction = clamp((profile.satisfaction ?? 60) + grade * 3.5 * (pers.morale ?? 1), 0, 100);

  // the body ages on the player's own clock: injuries and workload can move it
  const decline = profile.decline ?? { peakShift: 0, rate: 1 };
  if ((player.injuryHistory ?? []).length >= 3) {
    decline.peakShift = clamp(decline.peakShift - 1, -2, 2);
  }
  if (player.injury && (player.injury.severity === 'severe' || (player.injury.weeksLeft ?? 0) > 12)) {
    decline.rate = round(clamp((decline.rate ?? 1) * 1.12, 0.55, 1.7), 2);
  }
  if (profile.seasonPerf >= 6 && (pers.dev ?? 1) >= 1.1 && (player.age ?? 30) <= 24) {
    decline.peakShift = clamp((decline.peakShift ?? 0) + (rng.b(0.35) ? 1 : 0), -2, 2);
  }
  profile.decline = decline;
  profile.peakShift = decline.peakShift;

  checkBreakout(rng, league, team, player, profile);
  checkMilestones(league, team, player, { includeSeason: false });
  checkGoals(league, team, player, { includeSeason: false });
  refreshGoals(rng, player, profile, team, league);

  mirror(player);

  // retirement: only test it when the call is on the table; the development
  // system decides with the same profile context
  return { profile, retire: false, retireReason: null };
}

/* ============================================================
   RETIREMENT
   ============================================================ */

/**
 * Does this player want to keep playing? Answers the question the old
 * age-first rule could not: age is only one part of a person's decision.
 */
export function retirementCheck(rng, player, ctx = {}) {
  if (!player) return { retire: false, chance: 0, reason: null };
  const league = ctx.league ?? null;
  const team = ctx.team ?? null;
  const profile = player.careerProfile;
  if (!profile) return null;

  const pers = CAREER_PERSONALITY_MAP[profile.personality] ?? CAREER_PERSONALITIES[0];
  const age = player.age ?? 25;
  const peak = peakAge(player.pos) + (profile.decline?.peakShift ?? 0);
  if (age < 26) return { retire: false, chance: 0, reason: null };

  const season = player.seasonStats ?? {};
  const perf = seasonPerformance(player);
  const recentGood = (season.games ?? 0) > 0 && perf >= 4.5;
  const recentBad = (season.games ?? 0) > 0 && perf < 1;
  const career = player.career ?? {};
  const titles = career.titles ?? 0;
  const goals = profile.goals ?? [];
  const activeGoals = goals.filter((g) => g.status === 'active').length;
  const doneGoals = goals.filter((g) => g.done).length;
  const injuries = player.injuryHistory ?? [];

  let chance = 0;
  if (age >= peak + 2) chance += 0.05;
  if (age >= peak + 4) chance += 0.10;
  if (age >= peak + 6) chance += 0.14;
  if (age >= 34) chance += 0.16;
  if (age >= 36) chance += 0.24;
  if (age >= 38) chance += 0.42;
  if ((player.overall ?? 50) < 76) chance += 0.18;
  if ((player.overall ?? 50) < 71) chance += 0.26;

  // recent performance: a player on top of his game keeps going
  if (recentGood) chance -= 0.10 + (pers.id === 'competitive' || pers.id === 'hardworking' ? 0.04 : 0);
  if (recentBad) chance += 0.09;

  // injuries take their toll, and some bodies answer the question early
  if (injuries.length >= 2) chance += 0.05;
  if (injuries.length >= 4) chance += 0.07;
  if (player.injury && (player.injury.status === 'ir' || (player.injury.weeksLeft ?? 0) > 12)) chance += 0.12;
  if (profile.decline?.rate >= 1.2) chance += 0.05;

  // career accomplishments: a settled veteran may go out on top; an
  // ambitious one with work left to do keeps playing
  if (titles >= 1 && age >= peak + 1) {
    chance += pers.id === 'championship' || pers.id === 'loyal' || pers.id === 'team_first' ? 0.07 : 0.02;
  }
  if ((career.awards ?? []).length >= 2 && age >= peak + 3) chance += 0.03;
  if (activeGoals >= 2 && age <= peak + 4) chance -= 0.08;
  if (profile.personality === 'ambitious' && activeGoals > 0 && age <= peak + 5) chance -= 0.10;
  if (activeGoals === 0 && doneGoals >= 2 && (profile.satisfaction ?? 60) >= 68) chance += 0.05;

  // contract situation: a player under a long deal stays, an expiring one
  // has a decision in front of him
  const contract = player.contract;
  if (contract) {
    if (contract.years >= 2 && age <= peak + 3) chance -= 0.07;
    else if (contract.years <= 1) chance += 0.03;
  } else if (!player.freeAgent) {
    chance += 0.03;
  }

  // playing time and role: a backup may step away before his body does
  if ((player.depth ?? 99) > 1) chance += 0.11;
  else if ((player.depth ?? 99) === 1 && (player.overall ?? 0) >= 84) chance -= 0.06;
  if (profile.isCaptain && pers.id === 'natural_leader') chance -= 0.05;

  // age and position still matter: a kicker can last longer than a back
  if (['K', 'P', 'LS'].includes(player.pos)) chance -= 0.04;

  chance *= pers.retireEarly ?? 1;
  chance = clamp(chance, 0, 0.96);
  const retire = rng.b(chance);
  let reason = null;
  if (retire) {
    if (player.injury && (player.injury.severity === 'severe' || (player.injury.weeksLeft ?? 0) > 12)) {
      reason = 'injuries';
    } else if (activeGoals > 0 && pers.id === 'ambitious') {
      reason = 'new scenery';
    } else if (titles > 0 && age >= peak + 1) {
      reason = 'went out on top';
    } else if (profile.decline?.rate >= 1.2) {
      reason = 'his body is telling him it is time';
    } else {
      reason = 'age';
    }
  }
  return { retire, chance: round(chance, 3), reason };
}

/** Retire a player: close his career and keep the whole story. */
export function onRetire(league, team, player, reason = 'age') {
  if (!league || !player) return null;
  const profile = ensureCareer(playerRng(league.seed, player.id, 9), player, { league, team });
  if (!profile) return;
  profile.retirement = {
    season: league.seasonYear, seasonIndex: league.seasonIndex,
    age: player.age, reason, teamId: team?.id ?? null,
  };
  profile.finalSeasonStats = { ...(player.seasonStats ?? {}) };
  profile.peakOverall = Math.max(profile.peakOverall ?? 0, player.overall ?? 0, player.peakOverall ?? 0);
  addTimeline(profile, {
    season: league.seasonYear, week: 0, type: 'retirement',
    title: 'Announces retirement',
    text: reason === 'went out on top'
      ? `${personName(player)} walks away after ${player.career?.seasons ?? 0} seasons, with a championship to show for it.`
      : `${personName(player)} retires at ${player.age} after ${player.career?.seasons ?? 0} professional seasons.`,
    teamId: team?.id ?? null,
  });
  for (const goal of profile.goals ?? []) {
    if (goal.status !== 'active') continue;
    if (goal.kind === 'career' && goal.template === 'finish') {
      if (goal.teamId && team?.id === goal.teamId) completeGoal(league, team, player, profile, goal);
      else failGoal(league, team, player, profile, goal, 'Did not finish with the franchise.');
    }
  }
  mirror(player);
  return profile;
}

export function onHallOfFame(league, entry, player) {
  if (!league || !entry) return;
  const profile = player?.careerProfile;
  if (profile) {
    profile.hallOfFame = {
      season: league.seasonYear, inductedYear: entry.inductedYear ?? null,
      score: entry.score ?? null,
    };
    addTimeline(profile, {
      season: league.seasonYear, week: 0, type: 'hof',
      title: 'Hall of Fame',
      text: `${personName(player)} is part of the Hall of Fame class of ${entry.inductedYear ?? league.seasonYear}.`,
      teamId: entry.teamId ?? null,
    });
    for (const goal of profile.goals ?? []) {
      if (goal.kind === 'career' && goal.template === 'hof' && goal.status === 'active') {
        completeGoal(league, entry.teamId ? league.teams?.[entry.teamId] : null, player, profile, goal);
      }
    }
  }
  if (entry) entry.legacyScore = legacyScore(player ?? entry).total;
}

/* ============================================================
   AWARDS AND CHAMPIONSHIPS
   ============================================================ */

export function afterSeasonAwards(league, awards, allPro, rng = careerRng(league, 9191)) {
  if (!league) return [];
  const out = [];
  for (const a of awards ?? []) {
    if (!a?.playerId) continue;
    const found = findCareerPlayer(league, a.playerId);
    if (!found) continue;
    const profile = ensureCareer(rng, found.player, { league, team: found.team });
    if (!profile) continue;
    profile.awardsLog = profile.awardsLog ?? [];
    profile.awardsLog.unshift({
      id: uid('ca'), awardId: a.id, label: AWARD_LABELS[a.id] ?? a.id,
      season: league.seasonYear, seasonIndex: league.seasonIndex,
    });
    if (profile.awardsLog.length > 20) profile.awardsLog.length = 20;
    for (const goal of profile.goals ?? []) {
      if (goal.done || goal.status !== 'active') continue;
      if (goal.kind === 'award' && (goal.awards ?? []).includes(a.id)) {
        completeGoal(league, found.team, found.player, profile, goal);
        out.push({ playerId: found.player.id, goal: goal.id });
      }
    }
    addTimeline(profile, {
      season: league.seasonYear, week: 0, type: 'award',
      title: `Named ${AWARD_LABELS[a.id] ?? a.id}`,
      text: `${personName(found.player)} is the ${AWARD_LABELS[a.id] ?? a.id}${found.team ? ` with the ${found.team.fullName}` : ''}.`,
      teamId: found.team?.id ?? null,
    });
    mirror(found.player);
  }
  for (const list of Object.values(allPro ?? {})) {
    for (const entry of list ?? []) {
      if (!entry?.id) continue;
      const found = findCareerPlayer(league, entry.id);
      if (!found) continue;
      const profile = ensureCareer(rng, found.player, { league, team: found.team });
      if (!profile) continue;
      for (const goal of profile.goals ?? []) {
        if (goal.done || goal.status !== 'active') continue;
        if (goal.kind === 'honor' && goal.metric === 'pro_bowl') {
          completeGoal(league, found.team, found.player, profile, goal);
          out.push({ playerId: found.player.id, goal: goal.id });
        }
      }
      addTimeline(profile, {
        season: league.seasonYear, week: 0, type: 'honor',
        title: 'Pro Bowl and All-Pro selection',
        text: `${personName(found.player)} is a Pro Bowl selection for the ${league.seasonYear} season.`,
        teamId: found.team?.id ?? null,
      });
      mirror(found.player);
    }
  }
  return out;
}

export function onChampion(league, champion) {
  if (!league || !champion) return;
  const rng = careerRng(league, 5150);
  for (const player of champion.roster ?? []) {
    const profile = ensureCareer(rng, player, { league, team: champion });
    if (!profile) continue;
    profile.championships = (profile.championships ?? 0) + 1;
    profile.confidence = clamp((profile.confidence ?? 65) + 8, 0, 100);
    profile.satisfaction = clamp((profile.satisfaction ?? 65) + 10, 0, 100);
    profile.loyalty = clamp((profile.loyalty ?? 50) + 5, 0, 100);
    addTimeline(profile, {
      season: league.seasonYear, week: 0, type: 'champion',
      title: `Won the ${league.seasonYear} championship`,
      text: `${personName(player)} and the ${champion.fullName} are champions.`,
      teamId: champion.id,
    });
    for (const goal of profile.goals ?? []) {
      if (goal.done || goal.status !== 'active') continue;
      if (goal.kind === 'team' && goal.metric === 'win_sb') {
        completeGoal(league, champion, player, profile, goal);
      }
    }
    mirror(player);
  }
}

/* ============================================================
   LEGACY SCORE
   ============================================================
   Position-aware: every position is judged against what that
   position actually does, so a cornerback's tackles and picks can
   stand beside a quarterback's yards and touchdowns. It is a
   comparison tool and a profile headline, not the only test for the
   Hall of Fame.
   ============================================================ */

function scoreFromTotals(pos, t, profile) {
  const n = (k) => Number(t[k]) || 0;
  let production = 0;
  if (pos === 'QB') {
    production = n('passYds') / 5_000 * 6 + n('passTD') / 55 * 8 + n('rushYds') / 2_500 * 1.5;
    production -= Math.min(8, n('passInt') / 25);
  } else if (pos === 'RB' || pos === 'FB') {
    production = n('rushYds') / 1_200 * 8 + n('rushTD') / 28 * 7 + n('recYds') / 1_600 * 3
      + n('rec') / 320 * 1.5;
  } else if (pos === 'WR' || pos === 'TE') {
    production = n('recYds') / 1_200 * 8 + n('recTD') / 28 * 7 + n('rec') / 260 * 3;
  } else if (['DE', 'DT', 'OLB', 'ILB', 'CB', 'FS', 'SS'].includes(pos)) {
    production = n('defSacks') / 38 * 7 + n('ints') / 22 * 7 + n('tackles') / 520 * 4
      + n('ff') / 14 * 3 + n('defTD') / 3 * 4 + n('pd') / 110 * 2;
  } else if (pos === 'K') {
    production = n('fgMade') / 120 * 8 + n('xpMade') / 320 * 3;
  } else if (pos === 'P') {
    production = n('punts') / 320 * 6 + n('inside20') / 110 * 5;
  } else {
    production = n('games') / 110 * 6;
  }
  return production;
}

/**
 * A player's overall career legacy. Position-aware, and presented as
 * a breakdown so it can be read rather than compared as one number.
 */
export function legacyScore(player) {
  const empty = {
    production: 0, longevity: 0, honors: 0, championships: 0, records: 0, hallOfFame: 0, total: 0,
  };
  if (!player) return empty;
  const c = player.career ?? {};
  const t = { ...(c.totals ?? {}) };
  const profile = player.careerProfile;
  const pos = player.pos ?? 'QB';

  const production = clamp(round(scoreFromTotals(pos, t), 1), 0, 58);
  let longevity = clamp((c.seasons ?? 0) * 1.4
    + Math.max(0, (player.peakOverall ?? player.overall ?? 50) - 70) * 0.45, 0, 22);
  // a long career at a high level carries weight of its own
  if ((player.age ?? 25) >= 34 && (c.seasons ?? 0) >= 10) longevity += 1.5;
  longevity = clamp(round(longevity, 1), 0, 24);
  const honors = clamp(round(
    (c.awards ?? []).length * 4 + (c.proBowls ?? 0) * 1.6 + (c.allPro ?? 0) * 4, 1), 0, 24);
  const championships = clamp((c.titles ?? 0) * 7, 0, 21);
  const recordCount = profile ? (profile.records ?? []).length : 0;
  const milestoneCount = profile ? (profile.milestones ?? []).length : 0;
  const records = clamp(round(recordCount * 4 + milestoneCount * 0.35, 1), 0, 14);
  let hallOfFame = 0;
  if (player.hof) hallOfFame = 18;
  else if (profile?.hallOfFame?.inductedYear != null) hallOfFame = 18;
  const total = round(production + longevity + honors + championships + records + hallOfFame, 1);
  return { production, longevity, honors, championships, records, hallOfFame, total };
}

function legacyScoreFromEntry(entry) {
  if (!entry) return 0;
  const t = entry.totals ?? {};
  const production = clamp(round(scoreFromTotals(entry.pos, t), 1), 0, 58);
  const longevity = clamp(round((entry.seasons ?? 0) * 1.4
    + Math.max(0, (entry.peakOverall ?? 0) - 70) * 0.45, 1), 0, 24);
  const honors = clamp(round(
    (entry.awards ?? []).length * 4 + (entry.proBowls ?? 0) * 1.6
    + (entry.allPro ?? 0) * 4, 1), 0, 24);
  const championships = clamp((entry.titles ?? 0) * 7, 0, 21);
  const hallOfFame = 18;
  return round(production + longevity + honors + championships + hallOfFame, 1);
}

/** Legacy score leaders across active players and Hall of Famers. */
export function legacyLeaders(league, n = 25) {
  if (!league) return [];
  const rows = [];
  const seen = new Set();
  for (const team of Object.values(league.teams ?? {})) {
    for (const p of team.roster ?? []) {
      if (!p || seen.has(p.id)) continue;
      seen.add(p.id);
      const breakdown = legacyScore(p);
      rows.push({
        kind: 'player', playerId: p.id, name: personName(p), pos: p.pos,
        teamId: team.id, active: true, breakdown, score: breakdown.total,
      });
    }
  }
  const playerPositions = new Set([
    'QB', 'RB', 'FB', 'WR', 'TE', 'LT', 'LG', 'C', 'RG', 'RT',
    'DE', 'DT', 'OLB', 'ILB', 'CB', 'FS', 'SS', 'K', 'P', 'LS',
  ]);
  for (const entry of league.history?.hallOfFame ?? []) {
    if (!entry) continue;
    // the player ranking is for players; coaches and owners have their own room
    if (!playerPositions.has(entry.pos)) continue;
    const key = entry.playerId ?? `hof:${entry.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const score = entry.legacyScore ?? legacyScoreFromEntry(entry);
    rows.push({
      kind: 'hof', playerId: entry.playerId ?? null, name: entry.name ?? 'Hall of Famer',
      pos: entry.pos, teamId: entry.teamId ?? entry.teams?.[0] ?? null,
      active: false, hof: true, score,
    });
  }
  rows.sort((a, b) => b.score - a.score);
  return rows.slice(0, n);
}

/* ============================================================
   LEGACY RECORDS
   ============================================================ */

function findCareerPlayer(league, playerId) {
  for (const team of Object.values(league.teams ?? {})) {
    const p = (team.roster ?? []).find((x) => x.id === playerId);
    if (p) return { player: p, team };
  }
  for (const p of league.freeAgents ?? []) {
    if (p.id === playerId) return { player: p, team: null };
  }
  return null;
}

/** Copy record-book entries this player holds onto his career profile. */
export function syncLegacyRecords(league) {
  if (!league) return [];
  const done = [];
  const history = league.history?.records ?? {};
  for (const record of Object.values(history)) {
    if (!record || !record.playerId) continue;
    const found = findCareerPlayer(league, record.playerId);
    if (!found) continue;
    const profile = found.player.careerProfile;
    if (!profile) continue;
    profile.records = profile.records ?? [];
    const already = profile.records.some((r) =>
      r.recordId === record.id && r.value === record.value && r.season === record.season);
    if (already) continue;
    if (!record.value || record.value <= 0) continue;
    profile.records.unshift({
      id: uid('cr'), recordId: record.id, label: record.label ?? record.stat ?? 'record',
      category: record.category ?? 'record', value: record.value,
      season: record.season ?? league.seasonYear, teamId: found.team?.id ?? null,
    });
    if (profile.records.length > 25) profile.records.length = 25;
    addTimeline(profile, {
      season: league.seasonYear, week: league.week ?? 0, type: 'record',
      title: `Record: ${record.label ?? record.stat ?? 'league mark'}`,
      text: `${personName(found.player)} holds the league record with ${record.value}.`,
      teamId: found.team?.id ?? null,
    });
    for (const goal of profile.goals ?? []) {
      if (goal.kind === 'record' && goal.status === 'active') {
        completeGoal(league, found.team, found.player, profile, goal);
        done.push({ playerId: found.player.id, goal: goal.id });
      }
    }
    mirror(found.player);
  }
  return done;
}

/* ============================================================
   DEVELOPMENT AND RETIREMENT MODIFIERS
   ============================================================ */

export function developModifiers(player) {
  const profile = player?.careerProfile;
  const base = { peakShift: 0, growthMult: 1, declineMult: 1, confidenceMult: 1 };
  if (!profile) return base;
  const pers = CAREER_PERSONALITY_MAP[profile.personality] ?? CAREER_PERSONALITIES[0];
  const confidence = clamp(profile.confidence ?? 60, 0, 100);
  const confidenceMult = clamp(0.84 + (confidence / 100) * 0.32, 0.84, 1.16);
  const moraleMult = 0.9 + clamp(profile.morale ?? 60, 0, 100) / 100 * 0.2;
  const growthMult = clamp((pers.dev ?? 1) * confidenceMult * moraleMult, 0.6, 1.7);
  let declineMult = clamp((profile.decline?.rate ?? 1) * (pers.retireEarly ?? 1) * 0.9, 0.55, 1.8);
  if (confidenceMult < 1) declineMult *= 1.12;
  if (profile.breakout && profile.breakout.season === (profile.seasonLog?.[0]?.season ?? -1)) {
    // a breakout season leaves a player on a higher trajectory for a year
    declineMult *= 0.9;
  }
  return {
    peakShift: profile.decline?.peakShift ?? 0,
    growthMult: round(growthMult, 3),
    declineMult: round(declineMult, 3),
    confidenceMult: round(confidenceMult, 3),
  };
}

/** The factor a player's loyalty gives the club at the negotiating table. */
export function loyaltyPriceFactor(player) {
  const profile = player?.careerProfile;
  if (!profile) return 1;
  const pers = CAREER_PERSONALITY_MAP[profile.personality] ?? CAREER_PERSONALITIES[0];
  const loyalty = clamp(profile.loyalty ?? 50, 0, 100);
  const loy = 1 - (loyalty - 50) / 100 * 0.16; // loyal players sign for less
  const money = pers.money ?? 1;
  return round(clamp(loy * money, 0.78, 1.28), 3);
}

/** Record a contract demand the player is making, for the negotiation UI. */
export function holdoutDemand(player) {
  const h = player?.careerProfile?.holdout;
  if (!h || h.status !== 'open') return null;
  return { ...h.demand, kind: h.kind, message: h.message, holdoutId: h.id };
}

/* ============================================================
   SUMMARY HELPERS FOR THE UI
   ============================================================ */

export function careerSummary(player) {
  const profile = player?.careerProfile;
  if (!profile) return null;
  const pers = CAREER_PERSONALITY_MAP[profile.personality] ?? CAREER_PERSONALITIES[0];
  return {
    personality: pers,
    stage: stageLabel(player),
    confidence: Math.round(profile.confidence ?? 0),
    morale: Math.round(profile.morale ?? 0),
    satisfaction: Math.round(profile.satisfaction ?? 0),
    loyalty: Math.round(profile.loyalty ?? 0),
    ambition: profile.ambition ?? 5,
    goals: (profile.goals ?? []).map((g) => ({
      ...g,
      progress: g.kind === 'stat' ? metricTotal(player, profile, g.stat, true) : g.progress,
    })),
    activeGoals: (profile.goals ?? []).filter((g) => g.status === 'active').length,
    doneGoals: (profile.goals ?? []).filter((g) => g.done).length,
    holdout: profile.holdout,
    breakout: profile.breakout,
    retirement: profile.retirement,
    legacy: legacyScore(player),
    leader: pers.label,
  };
}

/** Contract watch: players whose deals end after this season. */
export function expiringContracts(team) {
  if (!team) return [];
  return (team.roster ?? [])
    .filter((p) => p.contract && (p.contract.years ?? 0) <= 1)
    .sort((a, b) => (b.overall ?? 0) - (a.overall ?? 0));
}

/** The user's notification on contracts ending at the end of the season. */
export function notifyExpiring(league, team) {
  if (!league || !team) return null;
  const expiring = expiringContracts(team);
  if (!expiring.length) return null;
  return pushNews(league, newsItem({
    type: 'contract',
    headline: `${team.fullName} have ${expiring.length} contract${expiring.length === 1 ? '' : 's'} expiring after the season`,
    body: `${expiring.slice(0, 5).map((p) => `${p.pos} ${personName(p)}`).join(', ')}${expiring.length > 5 ? ` and ${expiring.length - 5} more` : ''} will hit the open market unless an extension is agreed. The front office has been notified.`,
    teamId: team.id, relatedTeamIds: [team.id],
    priority: expiring.some((p) => (p.overall ?? 0) >= 86) ? 2 : 1,
    week: league.week ?? 0, season: league.seasonYear, phase: league.phase,
  }));
}

/** Straight from the simulation: a game-winning performance on the page. */
export function confidenceLabel(v) {
  if (v >= 85) return 'Thriving';
  if (v >= 70) return 'Confident';
  if (v >= 55) return 'Steady';
  if (v >= 40) return 'Uncertain';
  if (v >= 25) return 'Frustrated';
  return 'Broken';
}

export function goalStatusLabel(goal) {
  if (!goal) return '';
  if (goal.done) return 'Complete';
  if (goal.status === 'failed') return 'Set aside';
  return 'Active';
}
