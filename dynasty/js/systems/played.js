/* ============================================================
   played.js — a game the user played in Retro Bowl
   ============================================================
   The franchise and Retro Bowl share one game:

     - buildRetroSetup() turns the franchise matchup into the
       words and ratings the Retro Bowl page puts on its field:
       the user's starters keep their name, number and overall,
       the opponent's team plays at its franchise strength.
     - convertPlayedResult() turns what came back (the score and
       the user's player statistics) into the same game record
       the simulator produces. Everything Retro Bowl does not
       track is simulated from the score.

   No franchise file is modified from outside this project.
   ============================================================ */

import { RNG } from '../core/rng.js';
import { clamp, round, uid } from '../core/util.js';
import { calcOverall } from '../core/player.js';
import { TEAM_TEMPLATES } from '../data/teams.js';
import { rbSkinFor } from '../data/rbskin.js';
import { logoSvgMarkup, fastHeadshot } from '../ui/widgets.js';
import { simulateGame, passerRating } from './sim.js';

/* ------------------------------------------------------------
   Franchise abbreviations → Retro Bowl team names
   ------------------------------------------------------------ */
export const RB_TEAM_BY_ABBR = {
  BUF: 'Buffalo', MIA: 'Miami', NE: 'New England', NYJ: 'New York J',
  BAL: 'Baltimore', CIN: 'Cincinnati', CLE: 'Cleveland', PIT: 'Pittsburgh',
  HOU: 'Houston', IND: 'Indianapolis', JAX: 'Jacksonville', TEN: 'Tennessee',
  DEN: 'Denver', KC: 'Kansas City', LV: 'Oakland', LAC: 'Los Angeles C',
  DAL: 'Dallas', NYG: 'New York G', PHI: 'Philadelphia', WAS: 'Washington',
  CHI: 'Chicago', DET: 'Detroit', GB: 'Green Bay', MIN: 'Minnesota',
  ATL: 'Atlanta', CAR: 'Carolina', NO: 'New Orleans', TB: 'Tampa Bay',
  ARI: 'Arizona', LA: 'Los Angeles R', SF: 'San Francisco', SEA: 'Seattle',
};

/** Franchise abbreviations → the Retro Bowl club's uid (Teams.txt order). */
export const RB_UID_BY_ABBR = {
  BUF: 0, MIA: 1, NE: 2, NYJ: 3, DEN: 4, KC: 5, LAC: 6, LV: 7,
  BAL: 8, CIN: 9, CLE: 10, PIT: 11, HOU: 12, IND: 13, JAX: 14, TEN: 15,
  DAL: 16, NYG: 17, PHI: 18, WAS: 19, ARI: 20, LA: 21, SF: 22, SEA: 23,
  CHI: 24, DET: 25, GB: 26, MIN: 27, ATL: 28, CAR: 29, NO: 30, TB: 31,
};

/** The Retro Bowl club that wears a franchise's badge. */
export function rbTeamNameFor(team) {
  if (!team) return 'Buffalo';
  if (RB_TEAM_BY_ABBR[team.abbr]) return RB_TEAM_BY_ABBR[team.abbr];
  if (team.replacedAbbr && RB_TEAM_BY_ABBR[team.replacedAbbr]) return RB_TEAM_BY_ABBR[team.replacedAbbr];
  // an organization that took over a club keeps that club's place
  for (const [abbr, name] of Object.entries(RB_TEAM_BY_ABBR)) {
    const tpl = TEAM_TEMPLATES.find((t) => t.abbr === abbr);
    if (tpl && (tpl.city === team.city || tpl.name === team.name)) return name;
  }
  return 'Buffalo';
}

/** The Retro Bowl club uid (its place in Teams.txt). */
export function rbUidFor(team) {
  if (!team) return 0;
  if (RB_UID_BY_ABBR[team.abbr] != null) return RB_UID_BY_ABBR[team.abbr];
  if (team.replacedAbbr && RB_UID_BY_ABBR[team.replacedAbbr] != null) return RB_UID_BY_ABBR[team.replacedAbbr];
  for (const tpl of TEAM_TEMPLATES) {
    if (tpl.city === team.city || tpl.name === team.name) {
      if (RB_UID_BY_ABBR[tpl.abbr] != null) return RB_UID_BY_ABBR[tpl.abbr];
    }
  }
  return 0;
}

/** Which NFL club a custom organization replaced, for Retro Bowl branding. */
function replacedAbbrOf(league, team) {
  if (!team) return null;
  if (team.replacedAbbr) return team.replacedAbbr;
  const idx = league?.teamOrder?.indexOf(team.id) ?? -1;
  const tpl = idx >= 0 ? TEAM_TEMPLATES[idx] : null;
  const custom = team.expansion
    || /^(assets\/custom-teams\/|logo:)/.test(String(team.logo ?? ''))
    || (tpl && (team.city !== tpl.city || team.name !== tpl.name));
  if (!custom) return null;
  if (tpl && RB_UID_BY_ABBR[tpl.abbr] != null) return tpl.abbr;
  return RB_UID_BY_ABBR[team.abbr] != null ? team.abbr : null;
}

function isCustomFranchise(league, team) {
  if (!team) return false;
  if (team.expansion || team.replacedAbbr) return true;
  if (/^(assets\/custom-teams\/|logo:)/.test(String(team.logo ?? ''))) return true;
  const idx = league?.teamOrder?.indexOf(team.id) ?? -1;
  const tpl = idx >= 0 ? TEAM_TEMPLATES[idx] : null;
  if (tpl && (team.city !== tpl.city || team.name !== tpl.name)) return true;
  return team.id === league?.playerTeamId && RB_UID_BY_ABBR[team.abbr] == null;
}

/* ------------------------------------------------------------
   Franchise ratings → Retro Bowl ratings
   ------------------------------------------------------------
   Retro Bowl rates a player 1-10 from stamina + speed +
   strength + skill (with a position divisor); its team rating
   weighs the five offensive skill positions and the four
   defensive positions against the coordinators.
   ------------------------------------------------------------ */
const RB_DIV = { 1: 36, 2: 34, 3: 33, 4: 36, 5: 34, 6: 34, 7: 32, 8: 32, 9: 32, 10: 35 };
const RB_MAX = {
  1: [6, 10, 10, 10],   // QB:  speed, strength, skill, stamina
  2: [10, 8, 6, 8],     // RB
  3: [10, 8, 8, 10],    // TE
  4: [10, 8, 10, 10],   // WR
  5: [4, 10, 10, 10],   // OL
  6: [4, 10, 10, 10],   // DL
  7: [6, 8, 8, 10],     // LB
  8: [8, 6, 8, 10],     // DB
  9: [8, 6, 8, 10],     // DB
  10: [5, 10, 10, 10],  // K
};

/** The 1-10 rating Retro Bowl gives for four attributes. */
export function rbRatingFromAttrs(rbPos, a) {
  const div = RB_DIV[rbPos] ?? 34;
  const sum = a.speed + a.strength + a.skill + a.stamina;
  return clamp(Math.round((sum / div) * 10), 1, 10);
}

function rbMaxRating(rbPos) {
  const m = RB_MAX[rbPos] ?? [10, 10, 10, 10];
  const div = RB_DIV[rbPos] ?? 34;
  return clamp(Math.round(((m[0] + m[1] + m[2] + m[3]) / div) * 10), 1, 10);
}

/** Where the franchise player's skill sits on the Retro Bowl scale. */
function skillRating(player) {
  const a = player.attrs ?? {};
  const ovr = player.overall ?? calcOverall(player);
  const val = (k) => (a[k] != null && a[k] > 0 ? a[k] : null);
  const avg = (...keys) => {
    const xs = keys.map(val).filter((x) => x != null);
    if (!xs.length) return ovr;
    return xs.reduce((s, x) => s + x, 0) / xs.length;
  };
  switch (player.pos) {
    case 'QB': return avg('throwPower', 'shortAccuracy', 'midAccuracy', 'deepAccuracy', 'decisionMaking', 'awareness');
    case 'RB': case 'FB': return avg('ballCarrying', 'vision', 'breakTackle', 'speed', 'agility');
    case 'WR': return avg('routeRunning', 'catching', 'catchInTraffic', 'spectacularCatch', 'release', 'speed');
    case 'TE': return avg('catching', 'routeRunning', 'catchInTraffic', 'runBlocking', 'strength');
    case 'LT': case 'LG': case 'C': case 'RG': case 'RT':
      return avg('passBlocking', 'runBlocking', 'strength', 'awareness', 'impactBlocking');
    case 'DE': case 'DT': return avg('passRush', 'blockShedding', 'tackling', 'strength', 'pursuit');
    case 'OLB': case 'ILB': return avg('tackling', 'pursuit', 'coverage', 'passRush', 'strength');
    case 'CB': case 'FS': case 'SS': return avg('coverage', 'tackling', 'speed', 'agility', 'awareness');
    case 'K': case 'P': return avg('kickPower', 'kickAccuracy', 'consistency');
    default: return ovr;
  }
}

/** Nudge four attributes (1..max) until they add up to the target. */
function fitAttrs(vals, maxes, target) {
  const v = vals.map((x, i) => clamp(Math.round(x), 1, maxes[i]));
  let sum = v[0] + v[1] + v[2] + v[3];
  const shift = (idxs, dir) => {
    let guard = 0;
    while ((dir > 0 ? sum < target : sum > target) && guard++ < 80) {
      let at = -1;
      let room = 0;
      for (const i of idxs) {
        const r = dir > 0 ? maxes[i] - v[i] : v[i] - 1;
        if (r > room) { room = r; at = i; }
      }
      if (at < 0) break;
      v[at] += dir;
      sum += dir;
    }
  };
  // the sum fixes the player's Retro Bowl rating; his speed (0) and stamina
  // (3) are what he really is, so strength (1) and skill (2) give way first
  if (sum > target) {
    shift([1, 2], -1);
    shift([0, 3], -1);
  } else if (sum < target) {
    shift([2, 1], 1);
    shift([0, 3], 1);
  }
  return v;
}

/** One franchise player as the Retro Bowl page should see them. */
export function rbPlayerSpec(player, rbPos) {
  const ovr = player.overall ?? calcOverall(player);
  const maxes = RB_MAX[rbPos] ?? [10, 10, 10, 10];
  const div = RB_DIV[rbPos] ?? 34;
  const a = player.attrs ?? {};
  const val = (key, fallback) => (a[key] != null && a[key] > 0 ? a[key] : fallback);

  // the franchise overall lands on the Retro Bowl 1-10 scale
  const wanted = clamp(Math.round(ovr / 10), 1, rbMaxRating(rbPos));
  const maxSum = maxes[0] + maxes[1] + maxes[2] + maxes[3];
  // a confident player plays a little above his ratings, a rattled one below:
  // it is a nudge, never more than the ratings themselves
  const prof = player.careerProfile;
  const mood = prof ? clamp(((prof.confidence ?? 60) - 60) / 40, -1, 1) : 0;
  const targetSum = clamp(Math.round((wanted * div) / 10) + Math.round(mood * 3), 4, maxSum);

  const speed = val('speed', ovr) / 10;
  const strength = val('strength', val('tackling', ovr)) / 10;
  const stamina = val('stamina', val('durability', val('awareness', ovr))) / 10;
  const skill = skillRating(player) / 10;
  const [sp, st, sk, sa] = fitAttrs([speed, strength, skill, stamina], maxes, targetSum);

  return {
    id: player.id,
    fname: player.firstName ?? '',
    lname: player.lastName ?? '',
    jersey: Number(player.jersey ?? 0),
    pos: player.pos,
    rbPos,
    overall: ovr,
    rating: rbRatingFromAttrs(rbPos, { speed: sp, strength: st, skill: sk, stamina: sa }),
    speed: sp, strength: st, skill: sk, stamina: sa,
    age: clamp(Number(player.age ?? 25), 21, 35),
    attitude: 85,
    // Retro Bowl's own skin tone, so the player on the field looks like
    // their real counterpart
    skin: rbSkinFor(player.firstName, player.lastName),
    // the franchise's real headshot, shown when this player scores
    headshot: player.headshot ? fastHeadshot(player.headshot, 200) : null,
  };
}

/* ------------------------------------------------------------
   The starters the Retro Bowl page carries
   ------------------------------------------------------------ */
const RB_SLOTS = [
  { pos: 'QB', rbPos: 1, take: 1, group: ['QB'] },
  { pos: 'RB', rbPos: 2, take: 1, group: ['RB', 'FB'] },
  { pos: 'WR', rbPos: 4, take: 2, group: ['WR'] },
  { pos: 'TE', rbPos: 3, take: 1, group: ['TE'] },
  { pos: 'OL', rbPos: 5, take: 1, group: ['LT', 'LG', 'C', 'RG', 'RT'] },
  { pos: 'DL', rbPos: 6, take: 1, group: ['DE', 'DT'] },
  { pos: 'LB', rbPos: 7, take: 1, group: ['OLB', 'ILB'] },
  { pos: 'DB', rbPos: 8, take: 1, group: ['CB', 'FS', 'SS'] },
  { pos: 'K', rbPos: 10, take: 1, group: ['K', 'P'] },
];

/** The ten starters, best available at each spot, rated for Retro Bowl. */
export function pickRetroRoster(team) {
  const pool = (team.roster ?? []).filter((p) => p && !p.retired
    && !p.suspension
    && !(p.injury && p.injury.status !== 'active'));
  const used = new Set();
  const out = [];
  const byOvr = (a, b) => (b.overall ?? calcOverall(b)) - (a.overall ?? calcOverall(a));
  for (const slot of RB_SLOTS) {
    const group = pool.filter((p) => slot.group.includes(p.pos) && !used.has(p.id)).sort(byOvr);
    for (let i = 0; i < slot.take; i++) {
      let p = group[i];
      if (!p) p = pool.filter((x) => !used.has(x.id)).sort(byOvr)[0];
      if (!p) break;
      used.add(p.id);
      out.push(rbPlayerSpec(p, slot.rbPos));
    }
  }
  return out;
}

/** Retro Bowl's offensive team rating (1-10) from the roster. */
export function rbOffenseOf(players) {
  const skill = (players ?? []).filter((p) => [1, 2, 3, 4, 5].includes(p.rbPos));
  if (!skill.length) return 5;
  const sum = skill.reduce((s, p) => s + (Number(p.rating) || 5), 0);
  return clamp(Math.round(sum / skill.length), 1, 10);
}

/** Retro Bowl's defensive team rating (1-10) from the roster. */
export function rbDefenseOf(players) {
  const def = (players ?? []).filter((p) => [6, 7, 8, 9].includes(p.rbPos));
  if (!def.length) return 5;
  const sum = def.reduce((s, p) => s + (Number(p.rating) || 5), 0);
  return clamp(Math.round(sum / def.length), 1, 10);
}

function teamSide(team, league) {
  const replacedAbbr = replacedAbbrOf(league, team);
  const custom = isCustomFranchise(league, team);
  const club = replacedAbbr && !RB_UID_BY_ABBR[team.abbr] ? { ...team, replacedAbbr } : team;
  const logoSrc = custom && /^assets\//.test(String(team.logo ?? '')) ? String(team.logo) : null;
  const logoMark = custom && !logoSrc ? logoSvgMarkup(team.logo, team.colors) : null;
  return {
    id: team.id,
    abbr: team.abbr,
    city: team.city,
    name: team.name,
    fullName: team.fullName ?? `${team.city} ${team.name}`,
    rbName: rbTeamNameFor(club),
    rbUid: rbUidFor(club),
    custom,
    replacedAbbr: replacedAbbr ?? (RB_UID_BY_ABBR[team.abbr] != null ? team.abbr : null),
    logo: logoSrc,
    logoMark,
    uniformColors: team.uniformColors
      ? {
        home: { ...team.uniformColors.home },
        away: { ...team.uniformColors.away },
      }
      : null,
    colors: {
      primary: team.colors?.primary ?? '#1d4ed8',
      secondary: team.colors?.secondary ?? '#cbd5e1',
      accent: team.colors?.accent ?? '#f59e0b',
    },
    players: [],
    offense: null,
    defense: null,
  };
}

/**
 * Retro Bowl's `suppress_difficulty` (higher plays easier). It stays neutral:
 * low values make every opposing defender faster and fresher rather than
 * smarter, so the game is balanced on the real ratings, tight coverage and
 * the defense's play on the field instead.
 */
export const RB_DIFFICULTY = 0;

/**
 * The package the Retro Bowl page reads from localStorage:
 * both clubs, the user's starters, the opponent's strength and
 * the difficulty.
 */
export function buildRetroSetup(league, game, opts = {}) {
  const home = league.teams[game.home];
  const away = league.teams[game.away];
  if (!home || !away) return null;

  const userIsHome = league.playerTeamId === game.home;
  const userTeam = userIsHome ? home : away;
  const oppTeam = userIsHome ? away : home;

  const userSide = teamSide(userTeam, league);
  const oppSide = teamSide(oppTeam, league);
  userSide.players = pickRetroRoster(userTeam);
  oppSide.players = pickRetroRoster(oppTeam);
  userSide.offense = rbOffenseOf(userSide.players);
  userSide.defense = rbDefenseOf(userSide.players);
  oppSide.offense = rbOffenseOf(oppSide.players);
  oppSide.defense = rbDefenseOf(oppSide.players);

  return {
    v: 1,
    home: userIsHome ? userSide : oppSide,
    away: userIsHome ? oppSide : userSide,
    userTeam: userIsHome ? 'home' : 'away',
    userTeamId: userTeam.id,
    opponentTeamId: oppTeam.id,
    playoff: !!opts.playoff,
    round: opts.round ?? null,
    difficulty: RB_DIFFICULTY,
    // the franchise's quarter length, in minutes (1..15), so a game runs
    // 4..60 minutes
    gameLength: clamp(Number(league.settings?.gameLength) || 2, 1, 15),
    seed: ((league.seed ?? 1) + (game.week ?? 0) * 7919 + (league.seasonIndex ?? 0) * 31) >>> 0,
  };
}

/* ------------------------------------------------------------
   Retro Bowl's result → the franchise's game record
   ------------------------------------------------------------ */
const OFF_POS = new Set(['QB', 'RB', 'FB', 'WR', 'TE', 'LT', 'LG', 'C', 'RG', 'RT']);
const DEF_POS = new Set(['DE', 'DT', 'OLB', 'ILB', 'CB', 'FS', 'SS']);

function blankLine(teamId, pl) {
  return {
    id: pl.id, teamId,
    name: `${pl.firstName ?? ''} ${pl.lastName ?? ''}`.trim(),
    pos: pl.pos, jersey: pl.jersey ?? 0, overall: pl.overall ?? 0,
    passAtt: 0, passCmp: 0, passYds: 0, passTD: 0, passInt: 0, sacks: 0,
    rushAtt: 0, rushYds: 0, rushTD: 0, fumbles: 0,
    rec: 0, recYds: 0, recTD: 0, targets: 0, drops: 0,
    tackles: 0, tfl: 0, defSacks: 0, ints: 0, ff: 0, fr: 0, pd: 0, defTD: 0,
    fgAtt: 0, fgMade: 0, xpAtt: 0, xpMade: 0, longFG: 0,
    punts: 0, puntYds: 0, inside20: 0, longPunt: 0, sacksAllowed: 0,
    ypc: 0, ypa: 0, ypr: 0, cmpPct: 0, rating: 0, puntAvg: 0,
  };
}

function sumOf(lines, key) {
  let n = 0;
  for (const l of lines) n += Number(l[key]) || 0;
  return n;
}

/** A score is paid in touchdowns, field goals and extra points. */
function scoringFromScore(score, td, xpWanted) {
  const pts = Math.max(0, Math.round(score));
  let tds = Math.max(0, Math.min(Math.floor(pts / 6), td));
  let rem = pts - tds * 6;
  let xp = Math.max(0, Math.min(tds, xpWanted == null ? tds : xpWanted, rem));
  rem -= xp;
  let fg = rem >= 3 ? Math.floor(rem / 3) : 0;
  rem -= fg * 3;
  // one point left over: a two point conversion stands in for an extra point
  if (rem === 1) {
    if (tds > 0) { xp += 1; rem = 0; }
    else { rem = 0; }
  }
  // two points left over: a safety
  if (rem === 2) rem = 2;
  return { td: tds, xp, fg, leftover: rem };
}

function cleanQuarterArray(raw) {
  if (!Array.isArray(raw) || raw.length < 4) return null;
  const out = [];
  for (let i = 0; i < 5; i++) {
    if (i < 4 && (raw[i] == null || !Number.isFinite(Number(raw[i])))) return null;
    const v = i < raw.length ? Math.round(Number(raw[i])) : 0;
    if (!Number.isFinite(v) || v < 0 || v > 200) return null;
    out.push(v);
  }
  return out;
}

/** Actual quarter scores from Retro Bowl, if the game reported them. */
function playedQuarters(rb, awayScore, homeScore) {
  const away = cleanQuarterArray(rb?.awayQuarters);
  const home = cleanQuarterArray(rb?.homeQuarters);
  if (!away || !home) return null;
  const awayReg = away[0] + away[1] + away[2] + away[3];
  const homeReg = home[0] + home[1] + home[2] + home[3];
  if (awayReg > awayScore || homeReg > homeScore) return null;
  const awayOt = away[4] > 0 ? away[4] : awayScore - awayReg;
  const homeOt = home[4] > 0 ? home[4] : homeScore - homeReg;
  if (awayReg + awayOt !== awayScore || homeReg + homeOt !== homeScore) return null;
  return {
    away: [away[0], away[1], away[2], away[3], awayOt],
    home: [home[0], home[1], home[2], home[3], homeOt],
    ot: awayOt > 0 || homeOt > 0,
  };
}

function defenderSackWeight(line) {
  const pos = line.pos;
  const posWeight = pos === 'DE' || pos === 'OLB' ? 50
    : pos === 'DT' || pos === 'ILB' || pos === 'MLB' ? 30
      : pos === 'CB' || pos === 'SS' || pos === 'FS' ? 12 : 5;
  return posWeight + Math.min(25, Number(line.tackles) || 0) + (Number(line.overall) || 0) / 10;
}

/**
 * Keep every defender's sack count in step with the team total from
 * Retro Bowl. Stamped defenders keep the sacks the game gave them; any
 * remaining team sacks go to the real defenders on the roster.
 */
function assignTeamSacks(lines, teamId, total, keepExisting) {
  const defenders = lines.filter((l) => l.teamId === teamId && DEF_POS.has(l.pos));
  if (!defenders.length) return;
  const want = Math.max(0, Math.round(Number(total) || 0));
  let assigned = 0;
  if (keepExisting) {
    for (const l of defenders) {
      l.defSacks = Math.max(0, Math.round(Number(l.defSacks) || 0));
      assigned += l.defSacks;
    }
  } else {
    for (const l of defenders) l.defSacks = 0;
  }
  if (assigned > want) {
    let left = want;
    for (const l of defenders.slice().sort((a, b) => (b.defSacks || 0) - (a.defSacks || 0))) {
      const take = Math.min(l.defSacks, left);
      l.defSacks = take;
      left -= take;
    }
    return;
  }
  let remaining = want - assigned;
  if (remaining <= 0) return;
  const ranked = defenders.slice().sort((a, b) =>
    defenderSackWeight(b) - defenderSackWeight(a) || (b.tackles || 0) - (a.tackles || 0)
    || (b.overall || 0) - (a.overall || 0));
  const candidates = ranked.filter((l) => !l.defSacks).concat(ranked.filter((l) => l.defSacks));
  let i = 0;
  while (remaining > 0) {
    const l = candidates[i % candidates.length];
    l.defSacks = (l.defSacks || 0) + 1;
    remaining--;
    i++;
  }
}

function enrichLine(l) {
  l.ypc = l.rushAtt > 0 ? round(l.rushYds / l.rushAtt, 1) : 0;
  l.ypa = l.passAtt > 0 ? round(l.passYds / l.passAtt, 1) : 0;
  l.ypr = l.rec > 0 ? round(l.recYds / l.rec, 1) : 0;
  l.cmpPct = l.passAtt > 0 ? round((l.passCmp / l.passAtt) * 100, 1) : 0;
  l.rating = passerRating(l);
  l.puntAvg = l.punts > 0 ? round(l.puntYds / l.punts, 1) : 0;
  return l;
}

function mvpFor(lines, teamId) {
  let best = null;
  let bestScore = -1;
  for (const s of lines) {
    if (s.teamId !== teamId) continue;
    let v = 0;
    if (s.pos === 'QB') v = s.passYds * 0.10 + s.passTD * 4.5 - s.passInt * 3;
    else if (s.pos === 'RB' || s.pos === 'FB') v = s.rushYds * 0.12 + s.rushTD * 5.5 + s.recYds * 0.07;
    else if (s.pos === 'WR' || s.pos === 'TE') v = s.recYds * 0.12 + s.recTD * 5.5 + s.rec * 0.25;
    else if (DEF_POS.has(s.pos)) {
      v = s.defSacks * 6 + s.ints * 9 + s.tackles * 0.42 + s.ff * 4 + s.fr * 3 + s.pd * 2 + s.defTD * 9;
    } else if (s.pos === 'K') v = s.fgMade * 3.5 - s.fgAtt * 0.9;
    if (v > bestScore) { bestScore = v; best = s; }
  }
  return best;
}

/**
 * Turn the Retro Bowl score and the user's player statistics
 * into the record the franchise stores for a game. The stats
 * Retro Bowl tracks are kept; the rest is simulated from the
 * score (and the simulation's shape).
 */
export function convertPlayedResult(league, game, rb, opts = {}) {
  const home = league.teams[game.home];
  const away = league.teams[game.away];
  if (!home || !away || !rb) return null;

  let homeScore = Math.max(0, Math.round(Number(rb.homeScore) || 0));
  let awayScore = Math.max(0, Math.round(Number(rb.awayScore) || 0));
  let ot = false;
  // a playoff game cannot end level: sudden death settles it
  if (opts.playoff && homeScore === awayScore) {
    ot = true;
    homeScore += 3;
  }

  const seed = (opts.seed ?? ((league.seed ?? 1) + (game.week ?? 0) * 7919
    + homeScore * 131 + awayScore * 17 + 5)) >>> 0;
  const base = simulateGame(league, { week: game.week, home: game.home, away: game.away }, seed, {
    playoff: !!opts.playoff,
    neutral: !!opts.neutral,
    allowTie: !opts.playoff,
  });

  const rbQuarters = playedQuarters(rb, awayScore, homeScore);
  if (rbQuarters?.ot) ot = true;

  const result = {
    ...base,
    week: game.week,
    home: game.home,
    away: game.away,
    homeScore,
    awayScore,
    ot,
    neutral: !!opts.neutral || !!base.neutral,
    playoff: !!opts.playoff,
    playoffRound: opts.round ?? null,
    weather: base.weather,
    attendance: base.attendance,
  };

  const stats = {};
  for (const id of [game.home, game.away]) stats[id] = { ...base.stats[id] };
  const lines = base.players.map((l) => ({ ...l }));
  const lineOf = (teamId, id) => lines.find((l) => l.teamId === teamId && l.id === id);

  const humanId = league.playerTeamId;
  const humanIsHome = humanId === game.home;
  const oppId = humanIsHome ? game.away : game.home;
  const humanScore = humanIsHome ? homeScore : awayScore;
  const oppScore = humanIsHome ? awayScore : homeScore;

  /* ----- the user's players as Retro Bowl saw them ----- */
  const rbPlayers = (rb.userPlayers ?? []).filter((p) => p && p.id);
  const rbIds = new Set(rbPlayers.map((p) => p.id));
  for (const p of rbPlayers) {
    const team = league.teams[humanId];
    const pl = (team?.roster ?? []).find((x) => x.id === p.id);
    if (!pl) continue;
    let line = lineOf(humanId, p.id);
    if (!line) {
      line = blankLine(humanId, pl);
      lines.push(line);
    }
    // everything Retro Bowl tracked is rewritten from the game
    line.passAtt = line.passCmp = line.passYds = line.passTD = line.passInt = line.sacks = 0;
    line.rushAtt = line.rushYds = line.rushTD = line.fumbles = 0;
    line.rec = line.recYds = line.recTD = line.targets = 0;
    line.tackles = line.tfl = line.defSacks = line.ints = line.ff = line.fr = line.pd = line.defTD = 0;
    line.fgAtt = line.fgMade = line.xpAtt = line.xpMade = line.longFG = 0;
    line.punts = line.puntYds = line.inside20 = line.longPunt = 0;

    const n = (k) => Math.max(0, Math.round(Number(p[k]) || 0));
    const pos = Number(p.position) || 0;
    if (pos === 1) {
      line.passAtt = n('attempts');
      line.passCmp = n('complete');
      line.passYds = n('yards');
      line.passTD = n('touchdowns');
      line.passInt = n('ints');
      line.rushAtt = n('rushAtt');
      line.rushYds = n('rushYds');
      line.rushTD = n('rushTD');
      line.fumbles = n('fumbles');
    } else if (pos === 2) {
      line.rushAtt = n('rushAtt');
      line.rushYds = n('rushYds');
      line.rushTD = n('rushTD');
      line.fumbles = n('fumbles');
      // Retro Bowl books a catch in the receiver's own attempt counter;
      // only the quarterback's attempts are throws
      line.rec = n('attempts');
      line.recYds = n('yards');
      line.recTD = n('touchdowns');
      line.targets = line.rec;
    } else if (pos === 3 || pos === 4) {
      line.rec = n('attempts');
      line.recYds = n('yards');
      line.recTD = n('touchdowns');
      line.targets = line.rec;
      line.fumbles = n('fumbles');
    } else if (pos === 6 || pos === 7 || pos === 8 || pos === 9) {
      line.tackles = n('tackles');
      line.defSacks = n('sacks');
      line.ints = n('ints');
      line.ff = n('fumbles');
      line.fr = 0;
      line.pd = 0;
      line.defTD = 0;
    }
    line.jersey = p.jersey ?? pl.jersey ?? line.jersey;
    line.overall = p.overall ?? pl.overall ?? line.overall;
    line.name = `${p.fname ?? pl.firstName ?? ''} ${p.lname ?? pl.lastName ?? ''}`.trim() || line.name;
  }

  /*
   * Retro Bowl's roster is the ten starters: the offensive players it did
   * not use did not touch the ball, and the sacks and takeaways it did
   * not record belong to nobody. Their remaining tackles are simulated
   * from the score like the rest of the league.
   */
  for (const l of lines) {
    if (l.teamId !== humanId || rbIds.has(l.id)) continue;
    if (['QB', 'RB', 'FB', 'WR', 'TE'].includes(l.pos)) {
      l.passAtt = l.passCmp = l.passYds = l.passTD = l.passInt = l.sacks = 0;
      l.rushAtt = l.rushYds = l.rushTD = l.fumbles = 0;
      l.rec = l.recYds = l.recTD = l.targets = l.drops = 0;
    } else if (DEF_POS.has(l.pos)) {
      l.defSacks = 0;
      l.ints = 0;
      l.ff = 0;
      l.fr = 0;
      l.pd = 0;
      l.defTD = 0;
    }
  }

  /* ----- the user's team, from Retro Bowl ----- */
  const H = stats[humanId];
  const hBase = base.stats[humanId];
  const hLines = lines.filter((l) => l.teamId === humanId);
  const hOff = hLines.filter((l) => OFF_POS.has(l.pos));
  const hQb = hLines.find((l) => l.pos === 'QB');
  const mixH = clamp((humanScore + 10) / ((hBase.points ?? 0) + 10), 0.45, 1.9);

  H.passAtt = sumOf(hLines.filter((l) => l.pos === 'QB'), 'passAtt');
  H.passCmp = sumOf(hLines.filter((l) => l.pos === 'QB'), 'passCmp');
  H.passYds = sumOf(hLines.filter((l) => l.pos === 'QB'), 'passYds');
  H.passTD = sumOf(hLines.filter((l) => l.pos === 'QB'), 'passTD');
  H.ints = sumOf(hLines.filter((l) => l.pos === 'QB'), 'passInt');
  H.rushAtt = sumOf(hLines, 'rushAtt');
  H.rushYds = sumOf(hLines, 'rushYds');
  H.rushTD = sumOf(hLines, 'rushTD');
  H.fumbles = sumOf(hOff, 'fumbles');
  H.points = humanScore;

  // sacks made by the user's defense and thrown by its offense
  const userSacks = Math.max(0, Math.round(Number(rb.userTotals?.sacks) || 0));
  const oppSacks = Math.max(0, Math.round(Number(rb.oppTotals?.sacks) || 0));
  H.sacks = userSacks;
  H.sackYdsLost = Math.round(oppSacks * 6.4);
  H.sackYds = H.sackYdsLost;
  if (hQb) hQb.sacks = oppSacks;
  H.giveaways = H.ints + H.fumbles;
  H.takeaways = H.giveaways; // the other side's giveaways, set below

  // the score pays what Retro Bowl did not count
  const hTdWanted = (H.passTD + H.rushTD) || Math.max(0, Math.floor(humanScore / 6));
  const hSc = scoringFromScore(humanScore, hTdWanted, null);
  if (H.passTD + H.rushTD > hSc.td) {
    const tot = H.passTD + H.rushTD || 1;
    H.passTD = Math.round((H.passTD / tot) * hSc.td);
    H.rushTD = hSc.td - H.passTD;
  }
  const hMissXp = Math.max(0, Math.round(((hBase.xpAtt - hBase.xpMade) || 0) * mixH));
  // Retro Bowl does not report kicking stats. Leave field goals off the
  // team and kicker stat lines rather than inventing them from the score;
  // the score's field goals still appear as scoring plays below.
  H.fgMade = 0;
  H.fgAtt = 0;
  H.longFG = 0;
  H.xpMade = hSc.xp;
  H.xpAtt = hSc.td + hMissXp;

  H.passPlays = H.passAtt + H.sacks;
  H.rushPlays = H.rushAtt;
  H.plays = H.passPlays + H.rushPlays;
  H.totalYds = Math.max(0, H.passYds + H.rushYds - H.sackYdsLost);
  H.netPassYds = Math.max(0, H.passYds - H.sackYdsLost);
  H.firstDowns = Math.max(0, Math.round((hBase.firstDowns ?? 0) * mixH));
  H.thirdDownAtt = Math.max(1, Math.round((hBase.thirdDownAtt ?? H.plays * 0.30) * clamp(mixH, 0.55, 1.45)));
  const hThirdRate = clamp((hBase.thirdDownConv ?? 0) / Math.max(1, hBase.thirdDownAtt ?? 1), 0.16, 0.62);
  H.thirdDownConv = Math.min(H.thirdDownAtt, Math.round(H.thirdDownAtt * hThirdRate));
  H.fourthDownAtt = Math.max(0, Math.round((hBase.fourthDownAtt ?? 0) * clamp(mixH, 0.55, 1.45)));
  const hFourthRate = clamp((hBase.fourthDownConv ?? 0) / Math.max(1, hBase.fourthDownAtt ?? 1), 0.20, 0.78);
  H.fourthDownConv = Math.min(H.fourthDownAtt, Math.round(H.fourthDownAtt * hFourthRate));
  H.punts = Math.max(0, Math.round((hBase.punts ?? 0) * mixH));
  H.puntYds = Math.max(0, Math.round((hBase.puntYds ?? 0) * mixH));
  H.puntReturns = Math.max(0, Math.round((hBase.puntReturns ?? 0) * mixH));
  H.puntReturnYds = Math.max(0, Math.round((hBase.puntReturnYds ?? 0) * mixH));
  H.kickReturns = Math.max(0, Math.round((hBase.kickReturns ?? 0) * mixH));
  H.kickReturnYds = Math.max(0, Math.round((hBase.kickReturnYds ?? 0) * mixH));
  H.inside20 = Math.min(H.punts, Math.max(0, Math.round((hBase.inside20 ?? 0) * mixH)));
  H.touchbacks = Math.min(H.punts, Math.max(0, Math.round((hBase.touchbacks ?? 0) * mixH)));
  H.penalties = Math.max(0, Math.round((hBase.penalties ?? 0) * mixH));
  H.penaltyYds = Math.max(0, Math.round((hBase.penaltyYds ?? 0) * mixH));
  H.redZoneAtt = Math.max(0, Math.round((hBase.redZoneAtt ?? 0) * mixH));
  H.redZoneTD = Math.min(H.passTD + H.rushTD, H.redZoneAtt, Math.max(0, Math.round((hBase.redZoneTD ?? 0) * mixH)));

  // the kicker's day: extra points and punts, with no invented field goals
  const hK = hLines.find((l) => l.pos === 'K');
  if (hK) {
    hK.fgMade = 0;
    hK.fgAtt = 0;
    hK.longFG = 0;
    hK.xpMade = H.xpMade;
    hK.xpAtt = H.xpAtt;
    hK.punts = H.punts;
    hK.puntYds = H.puntYds;
    hK.inside20 = H.inside20;
    hK.longPunt = hBase.longPunt ? Math.round(hBase.longPunt * 0.9) : 0;
  }

  /* ----- the opponent, simulated from the score ----- */
  const O = stats[oppId];
  const oBase = base.stats[oppId];
  const oLines = lines.filter((l) => l.teamId === oppId);
  const mixO = clamp((oppScore + 10) / ((oBase.points ?? 0) + 10), 0.45, 1.9);
  const oTd = scoringFromScore(oppScore, Math.max(0, Math.round(((oBase.passTD + oBase.rushTD) || 0) * mixO)), null);
  const oTot = oBase.passTD + oBase.rushTD;
  O.passTD = oTot > 0 ? Math.round(oTd.td * (oBase.passTD / oTot)) : (oTd.td > 0 ? Math.round(oTd.td * 0.6) : 0);
  O.rushTD = Math.max(0, oTd.td - O.passTD);

  // scale the simulated players to the score the game ended with
  const oQb = oLines.find((l) => l.pos === 'QB');
  const oRbs = oLines.filter((l) => l.pos === 'RB' || l.pos === 'FB');
  const oRecs = oLines.filter((l) => l.pos === 'WR' || l.pos === 'TE');
  for (const l of oLines) {
    if (l.pos === 'QB') {
      l.passYds = Math.max(0, Math.round(l.passYds * mixO));
      l.passAtt = Math.max(0, Math.round(l.passAtt * mixO));
      l.passCmp = Math.min(l.passAtt, Math.round(l.passCmp * mixO));
      l.passInt = Math.max(0, Math.round(l.passInt * clamp(mixO, 0.5, 1.5)));
    }
    if (l.pos === 'RB' || l.pos === 'FB') {
      l.rushYds = Math.max(0, Math.round(l.rushYds * mixO));
      l.rushAtt = Math.max(0, Math.round(l.rushAtt * mixO));
    }
    if (l.pos === 'WR' || l.pos === 'TE') {
      l.recYds = Math.max(0, Math.round(l.recYds * mixO));
      l.rec = Math.max(0, Math.round(l.rec * mixO));
    }
    if (DEF_POS.has(l.pos)) {
      l.tackles = Math.max(0, Math.round(l.tackles * mixO));
    }
  }
  // the opponent's rushing and receiving touchdowns add up to the score's
  const oRushers = oLines.filter((l) => ['RB', 'FB', 'QB'].includes(l.pos));
  for (const l of oLines) l.rushTD = 0;
  let oRushTd = O.rushTD;
  if (oRushTd > 0 && oRushers.length) {
    for (const l of oRushers) {
      if (oRushTd <= 0) break;
      l.rushTD = 1;
      oRushTd--;
    }
    oRushers[0].rushTD += oRushTd;
  }
  const oReceivers = oLines.filter((l) => l.pos === 'WR' || l.pos === 'TE');
  for (const l of oReceivers) l.recTD = 0;
  let oRecTd = O.passTD;
  if (oRecTd > 0 && oReceivers.length) {
    for (const l of oReceivers) {
      if (oRecTd <= 0) break;
      l.recTD = 1;
      oRecTd--;
    }
    oReceivers[0].recTD += oRecTd;
  }
  const oQbLine = oQb;
  if (oQbLine) {
    oQbLine.passTD = O.passTD;
    oQbLine.sacks = userSacks;
  }

  O.passAtt = sumOf(oLines.filter((l) => l.pos === 'QB'), 'passAtt');
  O.passCmp = sumOf(oLines.filter((l) => l.pos === 'QB'), 'passCmp');
  O.passYds = sumOf(oLines.filter((l) => l.pos === 'QB'), 'passYds');
  O.ints = sumOf(oLines.filter((l) => l.pos === 'QB'), 'passInt');
  O.rushAtt = sumOf(oLines, 'rushAtt');
  O.rushYds = sumOf(oLines, 'rushYds');
  O.fumbles = sumOf(oLines.filter((l) => OFF_POS.has(l.pos)), 'fumbles');
  O.points = oppScore;
  O.sacks = oppSacks;
  O.sackYdsLost = Math.round(userSacks * 6.4);
  O.sackYds = O.sackYdsLost;
  O.giveaways = O.ints + O.fumbles;
  O.takeaways = H.giveaways;
  H.takeaways = O.giveaways;
  O.fgMade = 0;
  O.fgAtt = 0;
  O.longFG = 0;
  O.xpMade = oTd.xp;
  O.xpAtt = oTd.td + Math.max(0, Math.round(((oBase.xpAtt - oBase.xpMade) || 0) * mixO));
  O.passPlays = O.passAtt + O.sacks;
  O.rushPlays = O.rushAtt;
  O.plays = O.passPlays + O.rushPlays;
  O.totalYds = Math.max(0, O.passYds + O.rushYds - O.sackYdsLost);
  O.netPassYds = Math.max(0, O.passYds - O.sackYdsLost);
  O.firstDowns = Math.max(0, Math.round((oBase.firstDowns ?? 0) * mixO));
  O.thirdDownAtt = Math.max(1, Math.round((oBase.thirdDownAtt ?? O.plays * 0.30) * clamp(mixO, 0.55, 1.45)));
  const oThirdRate = clamp((oBase.thirdDownConv ?? 0) / Math.max(1, oBase.thirdDownAtt ?? 1), 0.16, 0.62);
  O.thirdDownConv = Math.min(O.thirdDownAtt, Math.round(O.thirdDownAtt * oThirdRate));
  O.fourthDownAtt = Math.max(0, Math.round((oBase.fourthDownAtt ?? 0) * clamp(mixO, 0.55, 1.45)));
  const oFourthRate = clamp((oBase.fourthDownConv ?? 0) / Math.max(1, oBase.fourthDownAtt ?? 1), 0.20, 0.78);
  O.fourthDownConv = Math.min(O.fourthDownAtt, Math.round(O.fourthDownAtt * oFourthRate));
  O.punts = Math.max(0, Math.round((oBase.punts ?? 0) * mixO));
  O.puntYds = Math.max(0, Math.round((oBase.puntYds ?? 0) * mixO));
  O.puntReturns = Math.max(0, Math.round((oBase.puntReturns ?? 0) * mixO));
  O.puntReturnYds = Math.max(0, Math.round((oBase.puntReturnYds ?? 0) * mixO));
  O.kickReturns = Math.max(0, Math.round((oBase.kickReturns ?? 0) * mixO));
  O.kickReturnYds = Math.max(0, Math.round((oBase.kickReturnYds ?? 0) * mixO));
  O.inside20 = Math.min(O.punts, Math.max(0, Math.round((oBase.inside20 ?? 0) * mixO)));
  O.touchbacks = Math.min(O.punts, Math.max(0, Math.round((oBase.touchbacks ?? 0) * mixO)));
  O.penalties = Math.max(0, Math.round((oBase.penalties ?? 0) * mixO));
  O.penaltyYds = Math.max(0, Math.round((oBase.penaltyYds ?? 0) * mixO));
  O.redZoneAtt = Math.max(0, Math.round((oBase.redZoneAtt ?? 0) * mixO));
  O.redZoneTD = Math.min(O.passTD + O.rushTD, O.redZoneAtt, Math.max(0, Math.round((oBase.redZoneTD ?? 0) * mixO)));
  const oK = oLines.find((l) => l.pos === 'K');
  if (oK) {
    oK.fgMade = 0; oK.fgAtt = 0; oK.longFG = 0;
    oK.xpMade = O.xpMade; oK.xpAtt = O.xpAtt;
    oK.punts = O.punts; oK.puntYds = O.puntYds; oK.inside20 = O.inside20;
  }

  /* ----- drives, scoring plays and quarter scores from the score ----- */
  const events = scoringEvents(game, humanId, oppId, H, O, hLines, oLines, hSc.leftover, oTd.leftover, hSc.fg, oTd.fg);
  const realQtr = rbQuarters ? { [game.away]: rbQuarters.away, [game.home]: rbQuarters.home } : null;
  const built = buildDrives(base, game, events, homeScore, awayScore, realQtr);
  result.drives = built.drives;
  result.pbp = built.pbp;
  result.highlights = built.pbp.filter((p) => p.kind === 'scoring');
  result.qtr = built.qtr;
  H.drives = built.drives.filter((d) => d.team === humanId).length;
  O.drives = built.drives.filter((d) => d.team === oppId).length;
  H.scoringDrives = built.drives.filter((d) => d.team === humanId && d.points > 0).length;
  O.scoringDrives = built.drives.filter((d) => d.team === oppId && d.points > 0).length;
  H.tdDrives = built.drives.filter((d) => d.team === humanId && d.result === 'td').length;
  O.tdDrives = built.drives.filter((d) => d.team === oppId && d.result === 'td').length;
  const totalSec = ot ? 3600 + 600 : 3600;
  const basePossession = Math.max(1,
    (Number(hBase.timeOfPossession) || 1800) + (Number(oBase.timeOfPossession) || 1800));
  const hShare = clamp((Number(hBase.timeOfPossession) || 1800) / basePossession, 0.25, 0.75);
  H.timeOfPossession = Math.round(totalSec * hShare);
  O.timeOfPossession = totalSec - H.timeOfPossession;
  H.points = humanScore;
  O.points = oppScore;

  assignTeamSacks(lines, humanId, userSacks, true);
  assignTeamSacks(lines, oppId, oppSacks, false);

  for (const l of lines) enrichLine(l);
  result.stats = stats;
  result.players = lines;

  const hMvp = mvpFor(lines, humanId);
  const oMvp = mvpFor(lines, oppId);
  result.mvpHome = (humanIsHome ? hMvp : oMvp) ? {
    id: (humanIsHome ? hMvp : oMvp).id,
    name: (humanIsHome ? hMvp : oMvp).name,
    pos: (humanIsHome ? hMvp : oMvp).pos,
  } : null;
  result.mvpAway = (!humanIsHome ? hMvp : oMvp) ? {
    id: (!humanIsHome ? hMvp : oMvp).id,
    name: (!humanIsHome ? hMvp : oMvp).name,
    pos: (!humanIsHome ? hMvp : oMvp).pos,
  } : null;
  const winner = homeScore > awayScore ? hMvp ?? null : awayScore > homeScore ? oMvp ?? null : null;
  const winnerTeam = homeScore > awayScore ? home.id : awayScore > homeScore ? away.id : null;
  const gameMvp = winnerTeam ? (winnerTeam === humanId ? hMvp : oMvp) : null;
  result.mvp = gameMvp ? { id: gameMvp.id, name: gameMvp.name, teamId: gameMvp.teamId, pos: gameMvp.pos } : null;
  return result;
}

/**
 * Reconcile sacks on a stored game result: every team's defenders should
 * add up to its team sack total, and the starting quarterback's sacks
 * taken should equal the opponent's sack total.
 */
export function repairGameSacks(result) {
  if (!result || !Array.isArray(result.players) || !result.stats) return false;
  let changed = false;
  for (const teamId of [result.home, result.away]) {
    if (!teamId || !result.stats[teamId]) continue;
    const want = Math.max(0, Math.round(Number(result.stats[teamId].sacks) || 0));
    const defenders = result.players.filter((l) => l && l.teamId === teamId && DEF_POS.has(l.pos));
    const before = defenders.map((l) => Number(l.defSacks) || 0);
    assignTeamSacks(result.players, teamId, want, true);
    if (defenders.some((l, i) => (Number(l.defSacks) || 0) !== before[i])) changed = true;
    const oppId = teamId === result.home ? result.away : result.home;
    const oppSacks = Math.max(0, Math.round(Number(result.stats[oppId]?.sacks) || 0));
    const qbs = result.players.filter((l) => l && l.teamId === teamId && l.pos === 'QB');
    if (qbs.length) {
      const starter = qbs.slice().sort((a, b) => (Number(b.passAtt) || 0) - (Number(a.passAtt) || 0))[0];
      if ((Number(starter.sacks) || 0) !== oppSacks) {
        starter.sacks = oppSacks;
        changed = true;
      }
    }
  }
  return changed;
}

/** The touchdowns, scoring field goals and extra points that make up the score. */
function scoringEvents(game, humanId, oppId, H, O, hLines, oLines, hLeft, oLeft, hFg, oFg) {
  const out = [];
  const build = (teamId, T, lines, leftover, fgCount) => {
    const qb = lines.find((l) => l.teamId === teamId && l.pos === 'QB');
    const receivers = lines.filter((l) => l.teamId === teamId && (l.pos === 'WR' || l.pos === 'TE'))
      .sort((a, b) => (b.recTD ?? 0) - (a.recTD ?? 0) || (b.recYds ?? 0) - (a.recYds ?? 0));
    const rushers = lines.filter((l) => l.teamId === teamId && ['RB', 'FB', 'QB'].includes(l.pos))
      .sort((a, b) => (b.rushTD ?? 0) - (a.rushTD ?? 0) || (b.rushYds ?? 0) - (a.rushYds ?? 0));
    const k = lines.find((l) => l.teamId === teamId && l.pos === 'K');
    const last = (p) => (p ? String(p.name ?? '').split(' ').slice(-1)[0] : '');
    const list = [];

    // touchdowns through the air: the quarterback and a receiver
    let air = T.passTD;
    let wi = 0;
    while (air > 0) {
      const rec = receivers.length ? receivers[wi % receivers.length] : null;
      const yds = rec && rec.recYds && rec.rec ? Math.max(1, Math.round(rec.recYds / rec.rec)) : 12;
      const text = `TOUCHDOWN — ${last(qb) || 'QB'} hits ${last(rec) || 'receiver'} for ${yds} yards`;
      list.push({ team: teamId, points: 6, result: 'td', tdText: text, text });
      air--; wi++;
    }
    // touchdowns on the ground
    let rush = T.rushTD;
    let ri = 0;
    while (rush > 0) {
      const rb = rushers.length ? rushers[ri % rushers.length] : null;
      const text = `TOUCHDOWN — ${last(rb) || 'Runner'} punches it in`;
      list.push({ team: teamId, points: 6, result: 'td', tdText: text, text });
      rush--; ri++;
    }
    // extra points
    let xp = T.xpMade;
    while (xp > 0) {
      list.push({ team: teamId, points: 1, result: 'xp', text: `${last(k) || 'Kicker'} extra point is GOOD` });
      xp--;
    }
    // field goals: scoring plays only, with no kicking stats or distance invented
    let fg = Math.max(0, Math.round(Number(fgCount) || 0));
    while (fg > 0) {
      list.push({ team: teamId, points: 3, result: 'fg', text: 'Field goal is GOOD' });
      fg--;
    }
    // a safety is the two points the score leaves over
    if (leftover === 2) {
      list.push({ team: teamId, points: 2, result: 'safety', text: 'SAFETY — ball carrier tackled in the end zone' });
    }
    return list;
  };
  out.push(...build(humanId, H, hLines, hLeft, hFg));
  out.push(...build(oppId, O, oLines, oLeft, oFg));
  return out;
}

/** Fit scoring drives into the quarter totals Retro Bowl reported. */function assignDriveQuarters(drives, targets) {
  if (!drives.length) return;
  const qN = Math.max(4, Math.min(5, targets.length));
  const want = [];
  for (let q = 0; q < qN; q++) want.push(Math.max(0, Math.round(Number(targets[q]) || 0)));
  const n = drives.length;
  const rem = want.slice();
  const order = drives.map((_, i) => i)
    .sort((a, b) => (drives[b].points || 0) - (drives[a].points || 0));
  const assigned = new Array(n).fill(1);
  let steps = 0;
  const place = (k) => {
    if (++steps > 200000) return false;
    if (k === order.length) return rem.every((v) => v === 0);
    const idx = order[k];
    const pts = Math.max(0, Math.round(Number(drives[idx].points) || 0));
    for (let q = 0; q < qN; q++) {
      if (rem[q] < pts) continue;
      rem[q] -= pts;
      assigned[idx] = q + 1;
      if (place(k + 1)) return true;
      rem[q] += pts;
    }
    return false;
  };
  if (!place(0)) {
    // A non-standard scoring sequence (two-point tries, defensive TDs):
    // crowd each scoring drive into the nearest quarter with room left.
    const left = want.slice();
    assigned.fill(qN);
    drives.forEach((d, i) => {
      const pts = Math.max(0, Math.round(Number(d.points) || 0));
      let pick = -1;
      for (let q = 0; q < qN; q++) {
        if (left[q] >= pts) { pick = q; break; }
      }
      if (pick < 0) {
        pick = 0;
        for (let q = 1; q < qN; q++) if (left[q] > left[pick]) pick = q;
      }
      left[pick] = Math.max(0, left[pick] - pts);
      assigned[i] = pick + 1;
    });
  }
  drives.forEach((d, i) => {
    const q = clamp(assigned[i], 1, qN);
    d.endQtr = q;
    d.startQtr = clamp(q - 1, 1, 4);
  });
}

/**
 * Lay the scoring out over a drive chart: the simulation's drives
 * stay, its scoring drives make way for the real ones, and the
 * quarter scores add up to the score.
 */
function buildDrives(base, game, events, homeScore, awayScore, realQtr = null) {
  const qtr = realQtr
    ? {
        [game.home]: [0, 1, 2, 3, 4].map((i) => Math.max(0, Math.round(Number(realQtr[game.home]?.[i]) || 0))),
        [game.away]: [0, 1, 2, 3, 4].map((i) => Math.max(0, Math.round(Number(realQtr[game.away]?.[i]) || 0))),
      }
    : { [game.home]: [0, 0, 0, 0, 0], [game.away]: [0, 0, 0, 0, 0] };
  const baseDrives = (base.drives ?? []).map((d) => ({ ...d }));
  const nonScoring = baseDrives.filter((d) => !(d.points > 0));
  const scoringBase = baseDrives.filter((d) => d.points > 0).sort(
    (a, b) => (a.endQtr - b.endQtr) || (b.endSec - a.endSec));
  const homeId = game.home;
  const awayId = game.away;

  // keep the simulation's order of scoring teams, but the real points
  const queues = { [homeId]: [], [awayId]: [] };
  for (const e of events) {
    if (!queues[e.team]) queues[e.team] = [];
    queues[e.team].push(e);
  }
  const seq = scoringBase.map((d) => d.team);
  const ordered = [];
  let guard = 0;
  while ((queues[homeId].length || queues[awayId].length) && guard++ < 200) {
    let team = seq.length ? seq[ordered.length % seq.length] : (ordered.length % 2 ? homeId : awayId);
    if (!queues[team] || !queues[team].length) team = queues[homeId].length ? homeId : awayId;
    ordered.push(queues[team].shift());
  }

  const drivesOut = [];
  let at = 0;
  for (const e of ordered) {
    const at2 = at++;
    if (e.result === 'xp') {
      // an extra point belongs to a touchdown before it without one yet
      let idx = -1;
      for (let j = drivesOut.length - 1; j >= 0; j--) {
        if (drivesOut[j].team === e.team && drivesOut[j].result === 'td'
            && !(drivesOut[j].xps?.length)) { idx = j; break; }
      }
      if (idx < 0) {
        for (let j = drivesOut.length - 1; j >= 0; j--) {
          if (drivesOut[j].team === e.team && drivesOut[j].result === 'td') { idx = j; break; }
        }
      }
      if (idx >= 0) {
        const d = drivesOut[idx];
        d.points += 1;
        d.xps = [...(d.xps ?? []), e.text];
        if (!realQtr) {
          const q = clamp(d.endQtr, 1, 4);
          qtr[e.team][q - 1] += 1;
        }
        continue;
      }
    }
    const tpl = scoringBase[at2 % Math.max(1, scoringBase.length)]
      ?? nonScoring[at2 % Math.max(1, nonScoring.length)] ?? {};
    const endQtr = clamp(Math.round(tpl.endQtr ?? (1 + (at2 % 4))), 1, 4);
    const endSec = clamp(Math.round(tpl.endSec ?? (900 - 80 * (at2 % 9))), 0, 900);
    const d = {
      team: e.team,
      startYard: clamp(Math.round(tpl.startYard ?? 25), 1, 99),
      yards: Math.max(0, Math.round(tpl.yards ?? 60)),
      plays: Math.max(1, Math.round(tpl.plays ?? 5)),
      points: e.points,
      result: e.result,
      tdText: e.tdText ?? null,
      fgDist: e.fgDist ?? null,
      xps: [],
      startQtr: clamp(endQtr - 1, 1, 4),
      endQtr,
      endSec,
    };
    drivesOut.push(d);
    if (!realQtr) qtr[e.team][endQtr - 1] += e.points;
  }

  if (realQtr) {
    for (const team of [homeId, awayId]) {
      assignDriveQuarters(drivesOut.filter((d) => d.team === team), qtr[team]);
    }
  } else {
    // the quarters add up to the final score
    for (const [team, want] of [[homeId, homeScore], [awayId, awayScore]]) {
      const total = qtr[team][0] + qtr[team][1] + qtr[team][2] + qtr[team][3];
      qtr[team][3] += want - total;
    }
  }

  // the simulated non-scoring drives fill in around them
  const all = [];
  for (let i = 0; i < drivesOut.length; i++) {
    all.push(drivesOut[i]);
    if (nonScoring.length) all.push({ ...nonScoring[i % nonScoring.length], points: 0, result: nonScoring[i % nonScoring.length].result ?? 'punt' });
  }
  if (!drivesOut.length) all.push(...nonScoring);
  all.sort((a, b) => (a.endQtr - b.endQtr) || (b.endSec - a.endSec));

  const pbp = [];
  for (const d of drivesOut) {
    if (d.result === 'td') {
      pbp.push({ qtr: d.endQtr, sec: d.endSec, team: d.team, text: d.tdText ?? 'TOUCHDOWN', kind: 'scoring', points: 6 });
      for (const x of d.xps ?? []) {
        pbp.push({ qtr: d.endQtr, sec: Math.max(0, d.endSec - 8), team: d.team, text: x, kind: 'scoring', points: 1 });
      }
    } else if (d.result === 'fg') {
      pbp.push({
        qtr: d.endQtr, sec: d.endSec, team: d.team, kind: 'scoring', points: 3,
        text: d.fgDist ? `${d.fgDist}-yard field goal is GOOD` : 'Field goal is GOOD',
      });
    } else if (d.result === 'safety') {
      pbp.push({
        qtr: d.endQtr, sec: d.endSec, team: d.team, kind: 'scoring', points: 2,
        text: 'SAFETY — ball carrier tackled in the end zone',
      });
    }
  }
  pbp.sort((a, b) => (a.qtr - b.qtr) || (b.sec - a.sec));
  let h = 0;
  let a = 0;
  for (const p of pbp) {
    if (p.team === homeId) h += p.points; else a += p.points;
    p.home = h;
    p.away = a;
  }
  return { drives: all, pbp, qtr };
}
