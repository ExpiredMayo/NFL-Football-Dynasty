/* ============================================================
   development.js — player progression, aging, retirement
   ============================================================ */

import { RNG, hashSeed } from '../core/rng.js';
import { clamp, round, avg, uid } from '../core/util.js';
import { attrsFor, ALL_ATTR_KEYS, schemaKey, POSITIONS, ATTR_LABEL, upgradeGroupsFor } from '../data/positions.js';
import {
  calcOverall, peakAge, devGroup, PERSONALITY_MAP,
  playerValue, displayDevTrait, devTraitMultiplier,
} from '../core/player.js';
import { ensurePlayerDevTrait } from '../data/devTraits.js';
import { devRatingForGroup } from '../core/coaches.js';
import { INJURY_TYPES } from '../data/names.js';
import { emptyPlayerStats } from '../core/league.js';
import * as Career from './career.js';

/* ============================================================
   PROGRESSION — XP, levels and the three upgrade groups
   ============================================================ */

export const XP_PENDING_LIMIT = 25;
const XP_LEVEL_BASE = 62;
const XP_LEVEL_STEP = 24;
const XP_TICKS_PER_LEVEL = 4;

/** XP required to go from this level to the next. */
export function xpThreshold(level) {
  const L = Math.max(1, Math.floor(Number(level) || 1));
  return Math.round(XP_LEVEL_BASE + (L - 1) * XP_LEVEL_STEP + Math.pow(L - 1, 1.25) * 2.5);
}

/** Existing saves did not have a progression record. */
export function ensureProgression(player) {
  if (!player) return null;
  let prog = player.progression;
  if (!prog || typeof prog !== 'object') prog = player.progression = {};
  if (!Number.isFinite(prog.level) || prog.level < 1) prog.level = 1;
  if (!Number.isFinite(prog.xp) || prog.xp < 0) prog.xp = 0;
  if (!Number.isFinite(prog.totalXp) || prog.totalXp < 0) prog.totalXp = 0;
  if (!Number.isFinite(prog.pending) || prog.pending < 0) prog.pending = 0;
  if (!prog.groups || typeof prog.groups !== 'object') prog.groups = {};
  if (!Array.isArray(prog.history)) prog.history = [];
  return prog;
}

export function progressionOf(player) {
  return ensureProgression(player);
}

/** Current level progress for the interface. */
export function progressionInfo(player) {
  const prog = ensureProgression(player);
  const need = xpThreshold(prog.level);
  return {
    level: prog.level,
    xp: round(prog.xp, 1),
    totalXp: round(prog.totalXp, 1),
    pending: prog.pending,
    need,
    pct: clamp((prog.xp / Math.max(1, need)) * 100, 0, 100),
    groups: prog.groups,
    history: prog.history,
  };
}

export function ensureLeagueProgression(league) {
  if (!league) return;
  for (const team of Object.values(league.teams ?? {})) {
    for (const p of team.roster ?? []) { ensureProgression(p); ensurePlayerDevTrait(p); }
  }
  for (const p of league.freeAgents ?? []) { ensureProgression(p); ensurePlayerDevTrait(p); }
  for (const p of league.draft?.prospects ?? league.draftClass ?? []) { ensureProgression(p); ensurePlayerDevTrait(p); }
}

/** Age is the biggest single modifier on how much XP a player earns. */
export function ageXpFactor(age) {
  const a = Number(age) || 25;
  if (a <= 21) return 1.5;
  if (a === 22) return 1.42;
  if (a === 23) return 1.34;
  if (a === 24) return 1.25;
  if (a === 25) return 1.16;
  if (a === 26) return 1.08;
  if (a <= 28) return 1.0;
  if (a === 29) return 0.91;
  if (a === 30) return 0.82;
  if (a === 31) return 0.73;
  if (a === 32) return 0.64;
  if (a === 33) return 0.56;
  if (a === 34) return 0.48;
  return 0.4;
}

/** Every factor that shapes how much XP a player banks. */
export function xpGainFactors(league, team, player, source = 'game') {
  const age = ageXpFactor(player.age);
  const trait = displayDevTrait(player);
  const devTrait = clamp(trait.growth ?? 1, 0.5, 1.5);
  const rookie = (player.experience ?? 1) === 0 ? 1.35 : 1;
  const personality = clamp(PERSONALITY_MAP[player.personality]?.dev ?? 1, 0.85, 1.25);
  const coachRating = devRatingForGroup(team?.coaches ?? {}, devGroup(player.pos));
  const coach = clamp(0.78 + (coachRating / 99) * 0.48, 0.76, 1.28);
  const morale = clamp(0.86 + ((player.morale ?? 70) / 100) * 0.24, 0.86, 1.1);
  const gap = Math.max(0, (player.potential ?? player.overall ?? 50) - (player.overall ?? 50));
  const upside = 1 + clamp(gap / 120, 0, 0.12);
  const total = clamp(age * devTrait * rookie * personality * coach * morale * upside, 0.3, 3.2);
  return {
    age: round(age, 2), devTrait: round(devTrait, 2), devTraitLabel: trait.label,
    rookie: round(rookie, 2), personality: round(personality, 2),
    coach: round(coach, 2), coachRating: round(coachRating, 1), morale: round(morale, 2),
    upside: round(upside, 2), total: round(total, 2),
  };
}

/** Reveal a masked rookie's development trait. */
export function revealDevTrait(player, reason = 'time') {
  if (!player?.devTraitHidden) return false;
  player.devTraitHidden = false;
  player.devTraitRevealed = { reason, at: Date.now(), seasonIndex: null };
  return true;
}

/** How loudly a game line asks to unmask a hidden dev trait. */
function devRevealScore(player, line, teamStats) {
  const n = (k) => Number(line?.[k]) || 0;
  const pos = player.pos;
  if (line) {
    if (pos === 'QB') {
      const rating = clamp(n('passYds') * 0.035 + n('passTD') * 2.6 - n('passInt') * 1.4 + n('rushTD') * 2, 0, 18);
      return rating;
    }
    if (pos === 'RB' || pos === 'FB') return n('rushYds') * 0.04 + n('rushTD') * 3 + n('recYds') * 0.025 + n('recTD') * 2;
    if (pos === 'WR' || pos === 'TE') return n('recYds') * 0.04 + n('recTD') * 3 + n('rec') * 0.15;
    if (['DE', 'DT', 'OLB', 'ILB', 'CB', 'FS', 'SS'].includes(pos)) {
      return n('defSacks') * 3.2 + n('ints') * 4 + n('ff') * 2 + n('fr') * 2 + n('pd') * 0.8 + n('tackles') * 0.28;
    }
    if (pos === 'K') return n('fgMade') * 1.8 + n('fgAtt') * 0.4;
    if (pos === 'P') return n('inside20') * 1.1 + n('punts') * 0.2;
  }
  if (['LT', 'LG', 'C', 'RG', 'RT'].includes(pos) && teamStats) {
    return (teamStats.totalYds ?? 0) * 0.014 + ((teamStats.passTD ?? 0) + (teamStats.rushTD ?? 0)) * 0.8;
  }
  return 0;
}

/** Performances can unmask a hidden trait: a huge game or consecutive strong ones. */
function updateDevReveal(player, line, teamStats) {
  if (!player?.devTraitHidden) return false;
  if ((player.experience ?? 0) >= 2) return revealDevTrait(player, 'years');
  if (!line) return false;
  const score = devRevealScore(player, line, teamStats);
  if (score >= 10) return revealDevTrait(player, 'performance');
  if (score >= 5.5) {
    player.devRevealStreak = (player.devRevealStreak ?? 0) + 1;
    if (player.devRevealStreak >= 2) return revealDevTrait(player, 'streak');
  } else {
    player.devRevealStreak = 0;
  }
  return false;
}

/** Add XP and level up when the threshold is reached. */
export function addXp(player, amount, source = 'game', meta = {}) {
  const prog = ensureProgression(player);
  const gain = Math.max(0, round(Number(amount) || 0, 1));
  if (!gain) return { gain: 0, levels: 0, level: prog.level, pending: prog.pending };
  prog.xp = round(prog.xp + gain, 1);
  prog.totalXp = round(prog.totalXp + gain, 1);
  let levels = 0;
  let guard = 0;
  while (prog.pending < XP_PENDING_LIMIT && prog.xp >= xpThreshold(prog.level) && guard++ < 40) {
    prog.xp = round(prog.xp - xpThreshold(prog.level), 1);
    prog.level += 1;
    prog.pending += 1;
    levels++;
  }
  prog.lastGain = {
    amount: gain, source,
    week: meta.week ?? null, seasonIndex: meta.seasonIndex ?? null,
    at: Date.now(), levels,
  };
  if (levels) prog.lastLevelAt = Date.now();
  return { gain, levels, level: prog.level, pending: prog.pending };
}

/* ---------- upgrade spending ---------- */

function groupKeys(player, group) {
  const attrs = player.attrs ?? {};
  return group.keys.filter((key) => attrs[key] != null || ATTR_LABEL[key]);
}

/** What one level in a group will improve, for the interface. */
export function upgradePreview(player, group) {
  return computeUpgradeGains(player, group).gains;
}

function computeUpgradeGains(player, group) {
  const attrs = { ...(player.attrs ?? {}) };
  const keys = groupKeys(player, group);
  if (!keys.length) return { attrs, gains: [] };
  const prog = ensureProgression(player);
  const times = prog.groups?.[group.id] ?? 0;
  const initial = Object.fromEntries(keys.map((k) => [k, attrs[k] ?? 50]));
  let ticks = XP_TICKS_PER_LEVEL;
  let guard = 0;
  while (ticks > 0 && guard++ < 12) {
    const key = keys[(times + guard) % keys.length];
    if (!key) break;
    if ((attrs[key] ?? 50) >= 99) continue;
    attrs[key] = Math.min(99, (attrs[key] ?? 50) + 1);
    ticks--;
  }
  const gains = [];
  for (const key of keys) {
    if ((attrs[key] ?? 50) > (initial[key] ?? 50)) {
      gains.push({
        key, label: ATTR_LABEL[key] ?? key,
        before: initial[key] ?? 50, after: attrs[key],
      });
    }
  }
  return { attrs, gains };
}

/**
 * Spend one banked level on one of the player's three groups.
 * Attributes improve by a total of three ticks across the group.
 */
export function spendUpgrade(league, player, groupId, opts = {}) {
  if (!player) return { ok: false, reason: 'Player unavailable.' };
  const prog = ensureProgression(player);
  if (prog.pending <= 0) return { ok: false, reason: 'This player has no upgrades ready.' };
  const groups = upgradeGroupsFor(player.pos);
  const group = groups.find((g) => g.id === groupId);
  if (!group) return { ok: false, reason: 'Choose one of the three upgrade groups.' };

  const beforeOverall = player.overall ?? calcOverall(player);
  const keys = groupKeys(player, group);
  if (!keys.length) return { ok: false, reason: 'This group has no attributes to improve.' };
  const projected = computeUpgradeGains(player, group);
  const attrs = projected.attrs;
  const gains = projected.gains;

  player.attrs = attrs;
  const nextOverall = calcOverall({ ...player, attrs });
  player.overall = nextOverall;
  if (nextOverall > (player.potential ?? 0)) player.potential = nextOverall;
  prog.pending -= 1;
  prog.groups = prog.groups ?? {};
  prog.groups[group.id] = (prog.groups[group.id] ?? 0) + 1;
  prog.history.unshift({
    season: league?.seasonYear ?? null,
    week: league?.week ?? null,
    seasonIndex: league?.seasonIndex ?? null,
    groupId: group.id,
    groupName: group.name,
    gains,
    overallBefore: beforeOverall,
    overallAfter: nextOverall,
    at: Date.now(),
    ai: !!opts.ai,
  });
  if (prog.history.length > 40) prog.history.length = 40;
  prog.lastUpgrade = {
    groupId: group.id, groupName: group.name, at: Date.now(),
    gains, overallBefore: beforeOverall, overallAfter: nextOverall,
  };
  return {
    ok: true, player, group, gains,
    overallBefore: beforeOverall, overallAfter: nextOverall,
    pending: prog.pending,
  };
}

/** Choose the best growth path left for a player. */
function bestUpgradeGroup(player) {
  const groups = upgradeGroupsFor(player.pos);
  let best = null;
  let bestScore = -Infinity;
  for (const group of groups) {
    const keys = groupKeys(player, group);
    if (!keys.length) continue;
    const projected = computeUpgradeGains(player, group);
    if (!projected.gains.length) continue;
    const nextOverall = calcOverall({ ...player, attrs: projected.attrs });
    const gain = nextOverall - (player.overall ?? 0);
    const need = avg(keys, (k) => 100 - (player.attrs?.[k] ?? 50));
    const score = gain * 100 + need;
    if (score > bestScore) { bestScore = score; best = group; }
  }
  return best;
}

/**
 * Spend every banked level on a team automatically, taking the best
 * growth path available for each player.
 */
export function autoUpgradeTeam(league, teamId = null) {
  const team = league?.teams?.[teamId ?? league?.playerTeamId];
  if (!league || !team) return { ok: false, levels: 0, players: 0, upgrades: [] };
  let levels = 0;
  const upgrades = [];
  for (const player of team.roster ?? []) {
    const prog = ensureProgression(player);
    let spent = 0;
    let guard = 0;
    while (prog.pending > 0 && guard++ < 200) {
      const group = bestUpgradeGroup(player);
      if (!group) break;
      const res = spendUpgrade(league, player, group.id);
      if (!res.ok || !res.gains.length) break;
      levels++;
      spent++;
    }
    if (spent > 0) {
      upgrades.push({
        id: player.id,
        name: `${player.firstName ?? ''} ${player.lastName ?? ''}`.trim(),
        levels: spent,
      });
    }
  }
  return { ok: levels > 0, levels, players: upgrades.length, upgrades };
}

function autoSpendTeam(league, team) {
  if (!league || !team) return;
  for (const player of team.roster ?? []) {
    const prog = ensureProgression(player);
    let guard = 0;
    while (prog.pending > 0 && guard++ < 12) {
      const groups = upgradeGroupsFor(player.pos);
      const seed = hashSeed(`${league.id ?? 'fd'}:ai-upgrade:${player.id}:${prog.level}:${prog.pending}`);
      const rng = new RNG(seed);
      const choice = rng.weighted(groups, (g) => {
        const need = avg(g.keys, (k) => 100 - (player.attrs?.[k] ?? 50));
        return Math.max(1, need);
      });
      const res = spendUpgrade(league, player, choice.id, { ai: true });
      if (!res.ok || !res.gains.length) break;
    }
  }
}

function resolveTeamProgression(league, team) {
  if (!team || team.id === league?.playerTeamId) return;
  autoSpendTeam(league, team);
}

export function upgradeReadyPlayers(league, teamId = null) {
  const team = league?.teams?.[teamId ?? league?.playerTeamId];
  if (!team) return [];
  return (team.roster ?? [])
    .filter((p) => ensureProgression(p).pending > 0)
    .sort((a, b) => ensureProgression(b).pending - ensureProgression(a).pending
      || (b.overall ?? 0) - (a.overall ?? 0));
}

export function pendingUpgradeCount(league, teamId = null) {
  const team = league?.teams?.[teamId ?? league?.playerTeamId];
  if (!team) return 0;
  return (team.roster ?? []).reduce((sum, p) => sum + ensureProgression(p).pending, 0);
}

/* ---------- earning XP ---------- */

function isOffensiveLine(pos) {
  return ['LT', 'LG', 'C', 'RG', 'RT'].includes(pos);
}
function isDefender(pos) {
  return ['DE', 'DT', 'OLB', 'ILB', 'CB', 'FS', 'SS'].includes(pos);
}

function gamePerformanceXp(player, line, teamStats, pos) {
  if (!line) {
    if (isOffensiveLine(pos)) {
      return clamp((teamStats.totalYds ?? 0) * 0.012
        + ((teamStats.passTD ?? 0) + (teamStats.rushTD ?? 0)) * 0.6
        - (teamStats.giveaways ?? 0) * 0.5, 0, 10);
    }
    if (isDefender(pos)) {
      return clamp((teamStats.takeaways ?? 0) * 1.5
        + (teamStats.sacks ?? 0) * 0.8 + (teamStats.ints ?? 0) * 1.5, 0, 8);
    }
    if (pos === 'TE' || pos === 'FB') {
      return clamp((teamStats.rushYds ?? 0) * 0.01, 0, 4);
    }
    return 1.5;
  }
  const n = (k) => Number(line[k]) || 0;
  if (pos === 'QB') {
    return clamp(n('passYds') * 0.045 + n('passTD') * 2.2 - n('passInt') * 1.2
      + n('rushYds') * 0.06 + n('rushTD') * 2, 0, 24);
  }
  if (pos === 'RB' || pos === 'FB') {
    return clamp(n('rushYds') * 0.06 + n('rushTD') * 2.2 + n('recYds') * 0.035
      + n('recTD') * 1.5 + n('rec') * 0.2, 0, 22);
  }
  if (pos === 'WR' || pos === 'TE') {
    return clamp(n('rec') * 0.25 + n('recYds') * 0.055 + n('recTD') * 2.2, 0, 22);
  }
  if (isDefender(pos)) {
    return clamp(n('tackles') * 0.22 + n('defSacks') * 1.9 + n('ints') * 3
      + n('ff') * 1.2 + n('fr') * 1.2 + n('pd') * 0.5 + n('defTD') * 3, 0, 24);
  }
  if (pos === 'K') {
    return clamp(n('fgMade') * 2.2 + n('xpMade') * 0.25 - n('fgAtt') * 0.3, 0, 14);
  }
  if (pos === 'P') {
    return clamp(n('inside20') * 0.8 + n('punts') * 0.15 + n('puntYds') * 0.01, 0, 12);
  }
  if (isOffensiveLine(pos)) {
    return clamp((teamStats.totalYds ?? 0) * 0.012
      + ((teamStats.passTD ?? 0) + (teamStats.rushTD ?? 0)) * 0.6
      - (teamStats.giveaways ?? 0) * 0.5, 0, 10);
  }
  return 1.5;
}

/** Award every player who appeared in a game their earned XP. */
export function awardGameXp(league, game, result) {
  if (!league || !game || !result || result.xpAwarded) return [];
  const byTeam = {};
  for (const line of result.players ?? []) {
    if (!line?.teamId) continue;
    if (!byTeam[line.teamId]) byTeam[line.teamId] = new Map();
    byTeam[line.teamId].set(line.id, line);
  }
  const awarded = [];
  for (const teamId of [game.home, game.away]) {
    const team = league.teams?.[teamId];
    if (!team) continue;
    const isHome = teamId === game.home;
    const teamScore = isHome ? result.homeScore : result.awayScore;
    const oppScore = isHome ? result.awayScore : result.homeScore;
    const won = teamScore > oppScore;
    const tie = teamScore === oppScore;
    const teamStats = result.stats?.[teamId] ?? {};
    const isUserClub = teamId === league.playerTeamId;
    const lines = byTeam[teamId] ?? new Map();
    for (const player of team.roster ?? []) {
      ensureProgression(player);
      const line = lines.get(player.id) ?? null;
      const starter = (player.depth ?? 99) === 1;
      if (!line && !starter) continue;
      updateDevReveal(player, line, teamStats);
      const factors = xpGainFactors(league, team, player, 'game');
      const base = 10 + gamePerformanceXp(player, line, teamStats, player.pos) * 1.15;
      const resultFactor = won ? 1.07 : tie ? 1.0 : 0.96;
      const gain = Math.max(0.5, round(base * resultFactor * factors.total, 1));
      const res = addXp(player, gain, 'game', {
        week: game.week ?? league.week, seasonIndex: league.seasonIndex,
      });
      awarded.push({
        playerId: player.id, teamId, gain, levels: res.levels,
        level: res.level, pending: res.pending, source: 'game',
      });
    }
    if (isUserClub) guaranteeUserUpgrades(league, team, awarded);
    resolveTeamProgression(league, team);
  }
  if (!result.xpAwarded) result.xpAwarded = true;
  return awarded;
}

/** The user's club always banks a couple of upgrades out of every game. */
function guaranteeUserUpgrades(league, team, awarded) {
  let levels = 0;
  for (const a of awarded) if (a.teamId === team.id) levels += a.levels || 0;
  if (levels >= 2) return;
  const used = new Set();
  let guard = 0;
  while (levels < 2 && guard++ < 30) {
    const pool = (team.roster ?? [])
      .filter((p) => !used.has(p.id))
      .filter((p) => !p.injury || p.injury.status === 'active')
      .filter((p) => {
        const prog = ensureProgression(p);
        return prog.pending < XP_PENDING_LIMIT;
      })
      .sort((a, b) => {
        const ra = (a.experience ?? 1) === 0 ? 0 : 1;
        const rb = (b.experience ?? 1) === 0 ? 0 : 1;
        if (ra !== rb) return ra - rb;
        const ea = a.experience ?? 9;
        const eb = b.experience ?? 9;
        if (ea !== eb) return ea - eb;
        const da = a.depth ?? 99;
        const db = b.depth ?? 99;
        if (da !== db) return da - db;
        return (b.potential ?? 0) - (a.potential ?? 0);
      });
    const player = pool[0];
    if (!player) break;
    used.add(player.id);
    const prog = ensureProgression(player);
    const need = Math.max(1, round(xpThreshold(prog.level) - prog.xp, 1));
    const res = addXp(player, need, 'game', {
      week: league.week ?? null, seasonIndex: league.seasonIndex ?? null,
    });
    const entry = awarded.find((a) => a.playerId === player.id && a.teamId === team.id);
    if (entry) {
      entry.gain = round(entry.gain + res.gain, 1);
      entry.levels += res.levels || 0;
      entry.level = res.level;
      entry.pending = res.pending;
    } else {
      awarded.push({
        playerId: player.id, teamId: team.id, gain: res.gain, levels: res.levels || 0,
        level: res.level, pending: res.pending, source: 'game',
      });
    }
    levels += res.levels || 0;
  }
}

/** Weekly practice XP for every club; called once per week/phase. */
export function awardWeeklyPracticeXp(league, key = null) {
  if (!league) return [];
  const marker = key ?? `week:${league.seasonIndex}:${league.week}:${league.phase}`;
  league.development = league.development ?? {};
  if (league.development.lastPractice === marker) return [];
  league.development.lastPractice = marker;
  const awarded = [];
  for (const team of Object.values(league.teams ?? {})) {
    for (const player of team.roster ?? []) {
      ensureProgression(player);
      const factors = xpGainFactors(league, team, player, 'practice');
      const depth = player.depth ?? 4;
      const depthFactor = depth === 1 ? 1 : depth === 2 ? 0.82 : 0.6;
      const healthFactor = player.injury ? 0.55 : 1;
      const base = 4.2 * depthFactor * healthFactor;
      const gain = Math.max(0.2, round(base * factors.total, 1));
      addXp(player, gain, 'practice', {
        week: league.week, seasonIndex: league.seasonIndex,
      });
      if (player.devTraitHidden && (player.experience ?? 0) >= 2) revealDevTrait(player, 'years');
      awarded.push({ playerId: player.id, teamId: team.id, gain, source: 'practice' });
    }
    resolveTeamProgression(league, team);
  }
  return awarded;
}

/**
 * Develop a player one season.
 * Returns { player, changes: [{key,label,before,after}], overallDelta }
 */
export function developPlayer(rng, player, ctx) {
  const {
    coachDevRating = 60, // 0-99 from staff for this player's group
    gamesPlayed = 16,
    teamStrength = 0.5,
    isPracticeSquad = false,
  } = ctx;

  const trait = displayDevTrait(player);
  const pers = PERSONALITY_MAP[player.personality] ?? { dev: 1.0, morale: 1.0 };
  const age = player.age;
  // the player's own clock and confidence, on top of the development trait
  const careerMods = Career.developModifiers(player);
  const peak = peakAge(player.pos) + (careerMods.peakShift ?? 0);

  // How far from potential can they get this year
  const gap = Math.max(0, (player.potential ?? player.overall) - (player.overall ?? 50));

  // age factor: young players improve fast, decline after peak
  const ageFactor = (() => {
    if (age <= 22) return 1.45;
    if (age === 23) return 1.32;
    if (age === 24) return 1.18;
    if (age === 25) return 1.06;
    if (age <= peak - 1) return 0.92;
    if (age === peak) return 0.72;
    if (age === peak + 1) return -0.28;
    if (age === peak + 2) return -0.55;
    if (age === peak + 3) return -0.82;
    if (age === peak + 4) return -1.15;
    return -1.6;
  })();

  // the development trait scales yearly growth: X-Factor 1.50x down to Base 1.00x
  const growthMult = trait.growth ?? 1;
  const adjAgeFactor = (() => {
    if (age <= 22) return 1.45 * growthMult;
    if (age <= 25) return 1.2 * growthMult;
    if (age < peak) return 0.9 * growthMult;
    if (age === peak) return 0.7 * growthMult;
    return ageFactor;
  })();

  // coaching & playing time
  const coachFactor = clamp(0.45 + (coachDevRating / 99) * 0.95, 0.4, 1.4);
  const snaps = clamp(gamesPlayed / 17, 0, 1.05);
  const playingTime = clamp(0.35 + snaps * 0.85, 0.3, 1.15);
  const moraleFactor = 0.9 + ((player.morale ?? 75) / 100) * 0.22;

  // probability this player improves at all
  const improveChance = clamp(
    0.30 + (gap / 40) * 0.55 + (coachDevRating - 55) / 160 + (isRookie(player) ? 0.08 : 0),
    0.05, 0.94
  );

  const changes = [];
  const attrs = { ...player.attrs };
  const schema = attrsFor(player.pos);

  const willImprove = rng.b(improveChance) && adjAgeFactor > -0.2;
  // growth points available
  let growthPts = 0;
  if (willImprove) {
    growthPts = clamp(
      (rng.f(1.6, 5.4) + gap * rng.f(0.05, 0.17))
      * (adjAgeFactor > 0 ? adjAgeFactor : 0.4)
      * coachFactor * (0.8 + pers.dev * 0.2) * playingTime * moraleFactor,
      0, 11
    );
    // confidence and the player's own development curve shape his year;
    // most in-season growth now comes from XP upgrades, so camp growth is modest
    growthPts = clamp(growthPts * (careerMods.growthMult ?? 1) * 0.5, 0, 6);
  }

  // Decline: older players lose attributes
  let declinePts = 0;
  if (adjAgeFactor < 0) {
    declinePts = clamp(
      Math.abs(adjAgeFactor) * rng.f(1.4, 4.0) * (1.0 - (coachDevRating - 50) / 220),
      0, 8.5
    );
    // every body ages at its own rate
    declinePts = clamp(declinePts * (careerMods.declineMult ?? 1), 0, 12);
  }
  // Apply growth weighted toward weak attributes (natural balance)
  if (growthPts > 0) {
    const keys = schema.map((s) => s[0]);
    // weight weak attributes higher so players develop into well-rounded
    const weights = keys.map((k) => {
      const v = attrs[k] ?? 50;
      return clamp(1.6 - v / 90, 0.2, 1.5);
    });
    let remaining = growthPts;
    let guard = 0;
    while (remaining > 0.05 && guard++ < 60) {
      const idx = rng.weighted(keys.map((k, i) => ({ k, w: weights[i] })), (x) => x.w).k;
      const before = attrs[idx] ?? 50;
      let inc = Math.min(remaining, rng.f(0.6, 2.4));
      // hard cap at 99 and at potential+small margin
      const cap = Math.min(99, Math.max(before, (player.potential ?? 99) + 2));
      if (before >= cap) { weights[keys.indexOf(idx)] = 0; if (weights.every((w) => w === 0)) break; continue; }
      inc = Math.min(inc, cap - before);
      attrs[idx] = clamp(before + inc, 20, 99);
      remaining -= inc;
      changes.push({ key: idx, before: Math.round(before), after: Math.round(attrs[idx]) });
    }
  }

  if (declinePts > 0) {
    const keys = schema.map((s) => s[0]);
    let remaining = declinePts;
    let guard = 0;
    while (remaining > 0.05 && guard++ < 60) {
      const idx = rng.pick(keys);
      const before = attrs[idx] ?? 50;
      if (before <= 28) continue;
      let dec = Math.min(remaining, rng.f(0.6, 2.4));
      dec = Math.min(dec, before - 24);
      attrs[idx] = clamp(before - dec, 20, 99);
      remaining -= dec;
      changes.push({ key: idx, before: Math.round(before), after: Math.round(attrs[idx]) });
    }
  }

  // Rookies get a small jump from year 1 to 2 (the rest is earned through XP)
  if (player.experience === 0 && !player.prospect) {
    const bonus = clamp((2.4 + (player.potential - player.overall) * 0.16) * 0.5, 0, 4);
    if (bonus > 0.3) {
      const keys = schema.map((s) => s[0]);
      let remaining = bonus;
      while (remaining > 0.05) {
        const idx = rng.pick(keys);
        const before = attrs[idx] ?? 50;
        if (before >= 98) { remaining -= 0.3; continue; }
        const inc = Math.min(remaining, 1.6);
        attrs[idx] = clamp(before + inc, 20, 99);
        remaining -= inc;
      }
    }
  }

  const oldOverall = player.overall ?? calcOverall({ pos: player.pos, attrs: player.attrs });
  const next = { ...player, attrs };
  next.overall = calcOverall(next);
  // a masked development trait comes out on its own after a couple of seasons
  if (next.devTraitHidden && (next.experience ?? 0) >= 2) {
    next.devTraitHidden = false;
    next.devTraitRevealed = { reason: 'years', at: Date.now(), seasonIndex: null };
  }
  const overallDelta = next.overall - oldOverall;

  return {
    player: next,
    changes: changes.filter((c) => c.before !== c.after),
    overallDelta,
    decline: declinePts > 0,
    improved: overallDelta > 0,
  };
}

const isRookie = (p) => (p.experience ?? 1) === 0;

/** Should this player retire? */
export function shouldRetire(rng, player, ctx = {}) {
  // a player with a career profile makes his own retirement decision
  if (player?.careerProfile) {
    const decision = Career.retirementCheck(rng, player, ctx);
    if (decision) return decision.retire;
  }
  const age = player.age;
  const ovr = player.overall ?? 50;
  if (age < 27) return false;
  const peak = peakAge(player.pos);

  let chance = 0;
  if (age >= peak + 2) chance += 0.05;
  if (age >= peak + 4) chance += 0.10;
  if (age >= peak + 6) chance += 0.14;
  if (age >= 34) chance += 0.16;
  if (age >= 36) chance += 0.24;
  if (age >= 38) chance += 0.42;
  if (ovr < 76) chance += 0.18;  // can't hang on
  if (ovr < 71) chance += 0.26;
  if (player.injury && (player.injury.status === 'ir' || player.injury.weeksLeft > 12)) chance += 0.14;
  if (player.overall >= 88 && age <= peak + 3) chance -= 0.10;

  return rng.b(clamp(chance, 0, 0.96));
}

/**
 * Age a player.
 * Returns updated player (still on roster) with experience incremented.
 */
export function agePlayer(rng, player) {
  return {
    ...player,
    age: player.age + 1,
    experience: (player.experience ?? 0) + 1,
    form: 0,
    seasonStats: emptyPlayerStats(player.pos),
  };
}

/* ---------------- injury system ---------------- */

const POS_INJURY_MULT = {
  QB: 0.85, RB: 1.42, FB: 1.20, WR: 1.10, TE: 1.05,
  LT: 1.0, LG: 1.0, C: 1.0, RG: 1.0, RT: 1.0,
  DE: 1.05, DT: 1.15, OLB: 1.15, ILB: 1.25, CB: 1.05, FS: 1.10, SS: 1.25,
  K: 0.45, P: 0.45, LS: 0.40,
};

/**
 * Roll an injury for a player after a game.
 * Returns an injury object or null.
 */
export function rollInjury(rng, player, { heavyUsage = false, weather = null } = {}) {
  const age = player.age;
  const pers = PERSONALITY_MAP[player.personality] ?? { injury: 1.0 };
  const posMult = POS_INJURY_MULT[player.pos] ?? 1.0;

  let base = 0.0072 * posMult * (pers.injury ?? 1.0);
  if (age <= 24) base *= 0.86;
  else if (age >= 31) base *= 1.34;
  else if (age >= 34) base *= 1.55;
  if (heavyUsage) base *= 1.42;
  if (weather === 'snow' || weather === 'rain') base *= 1.16;

  if (!rng.b(clamp(base, 0, 0.12))) return null;

  const pool = INJURY_TYPES.filter((t) => t.positions.some((p) => player.pos === p || (p === 'S' && ['FS', 'SS'].includes(player.pos))));
  const list = pool.length ? pool : INJURY_TYPES;
  const type = rng.weighted(list, (t) => (t.severe ? 0.22 : 1));
  let weeks = rng.i(type.min, type.max);
  // ironmen recover faster
  const iron = (PERSONALITY_MAP[player.personality]?.injury ?? 1) < 1;
  if (iron) weeks = Math.max(1, Math.round(weeks * 0.7));

  const status = weeks <= 0 ? 'active' : weeks > 12 ? 'ir' : 'out';
  return {
    id: uid('inj'),
    type: type.name,
    severity: weeks > 8 ? 'severe' : weeks > 3 ? 'moderate' : 'minor',
    weeksTotal: weeks,
    weeksLeft: weeks,
    status,
    date: Date.now(),
    season: null,
  };
}

/** Recover an injury by one week. */
export function tickInjury(injury) {
  if (!injury) return null;
  const weeksLeft = Math.max(0, injury.weeksLeft - 1);
  if (weeksLeft === 0) return null; // healed
  return {
    ...injury,
    weeksLeft,
    status: weeksLeft > 12 ? 'ir' : 'out',
  };
}

/* ---------------- career milestones ---------------- */

export function careerTotals(player) {
  return player.career?.totals ?? {};
}

export function addCareerSeason(player, seasonStats) {
  const c = player.career ?? { seasons: 0, awards: [], proBowls: 0, allPro: 0, titles: 0, teams: [] };
  const totals = { ...(c.totals ?? {}) };
  for (const [k, v] of Object.entries(seasonStats ?? {})) {
    if (typeof v !== 'number') continue;
    totals[k] = (totals[k] ?? 0) + v;
  }
  return {
    ...player,
    career: { ...c, seasons: (c.seasons ?? 0) + 1, totals },
  };
}
