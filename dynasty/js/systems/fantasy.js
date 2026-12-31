/* ============================================================
   fantasy.js — the fantasy draft
   ============================================================
   Chosen at franchise creation: every NFL player in the game is
   pooled into one 53-round snake draft. The 32 clubs pick in a
   randomly ordered snake, players come off the board as soon as
   they are selected, and contracts are created after the draft
   to fit each club under the salary cap.
   ============================================================ */

import { RNG, hashSeed } from '../core/rng.js';
import { clamp, round, hash01 } from '../core/util.js';
import { ROSTER_TARGET, POS_ORDER, POSITIONS } from '../data/positions.js';
import { assignDepthChart } from '../core/roster.js';
import { calcOverall } from '../core/player.js';
import {
  capForSeason, marketValue, makeContract, leagueMinimum, capHitTotal, desiredYears,
} from '../core/contracts.js';

export const FANTASY_VERSION = 1;
export const FANTASY_ROUNDS = 53;

const nameOf = (p) => `${p?.firstName ?? ''} ${p?.lastName ?? ''}`.trim() || 'Player';

/** True while a fantasy draft is still on the clock. */
export function fantasyActive(league) {
  return !!(league?.fantasyDraft && league.fantasyDraft.active && !league.fantasyDraft.complete);
}

export function fantasyState(league) {
  return league?.fantasyDraft ?? null;
}

/** Which club owns a pick slot: snake reverses each round, fixed stays the same. */
function teamAtPick(fd, roundNo, pickNo) {
  const teamCount = fd.order.length;
  if ((fd.format ?? 'snake') === 'fixed') return fd.order[pickNo - 1];
  return roundNo % 2 === 1
    ? fd.order[pickNo - 1]
    : fd.order[teamCount - pickNo];
}

/** Current pick: round, pick within the round, overall number and club on the clock. */
export function currentPickInfo(league) {
  const fd = league?.fantasyDraft;
  if (!fd || fd.complete || !Array.isArray(fd.order) || !fd.order.length) return null;
  const teamCount = fd.order.length;
  const total = Math.min(fd.totalPicks ?? FANTASY_ROUNDS * teamCount, fd.index + (fd.pool?.length ?? 0));
  if (fd.index >= total) return null;
  const roundNo = Math.floor(fd.index / teamCount) + 1;
  const pickNo = (fd.index % teamCount) + 1;
  const teamId = teamAtPick(fd, roundNo, pickNo);
  return {
    index: fd.index,
    overall: fd.index + 1,
    round: roundNo,
    pick: pickNo,
    teamCount,
    teamId,
    team: league.teams?.[teamId] ?? null,
  };
}

/** The next pick belonging to a club, from the current pick onward. */
export function nextPickFor(league, teamId, includeCurrent = true) {
  const fd = league?.fantasyDraft;
  if (!fd || fd.complete || !teamId) return null;
  const teamCount = fd.order.length;
  const start = includeCurrent ? fd.index : fd.index + 1;
  const last = Math.min(fd.totalPicks ?? FANTASY_ROUNDS * teamCount, fd.index + (fd.pool?.length ?? 0));
  for (let i = start; i < last; i++) {
    const roundNo = Math.floor(i / teamCount) + 1;
    const pickNo = (i % teamCount) + 1;
    const tid = teamAtPick(fd, roundNo, pickNo);
    if (tid === teamId) {
      return { index: i, overall: i + 1, round: roundNo, pick: pickNo, teamCount, teamId };
    }
  }
  return null;
}

/** The next few picks on the clock, for the stage ticker. */
export function upcomingPicks(league, count = 5) {
  const fd = league?.fantasyDraft;
  if (!fd || fd.complete) return [];
  const teamCount = fd.order.length;
  const last = Math.min(fd.totalPicks ?? FANTASY_ROUNDS * teamCount, fd.index + (fd.pool?.length ?? 0));
  const out = [];
  for (let i = fd.index; i < last && out.length < count; i++) {
    const roundNo = Math.floor(i / teamCount) + 1;
    const pickNo = (i % teamCount) + 1;
    const teamId = teamAtPick(fd, roundNo, pickNo);
    out.push({
      index: i, overall: i + 1, round: roundNo, pick: pickNo,
      teamId, current: i === fd.index,
    });
  }
  return out;
}

/** Draft needs for the board sidebar: depth against the 53-man targets. */
export function fantasyNeeds(team) {
  const counts = {};
  for (const p of team?.roster ?? []) counts[p.pos] = (counts[p.pos] || 0) + 1;
  const list = POS_ORDER.map((pos) => {
    const have = counts[pos] ?? 0;
    const target = ROSTER_TARGET[pos] ?? 1;
    return { pos, have, target, need: Math.max(0, target - have), group: POSITIONS[pos]?.group ?? 'ST' };
  });
  return {
    offense: list.filter((x) => x.group === 'OFF'),
    defense: list.filter((x) => x.group === 'DEF'),
    special: list.filter((x) => x.group === 'ST'),
  };
}

/** Starters a fantasy roster wants before it starts chasing depth. */
const STARTER_NEED = {
  QB: 1, RB: 1, FB: 0, WR: 3, TE: 1,
  LT: 1, LG: 1, C: 1, RG: 1, RT: 1,
  DE: 2, DT: 2, OLB: 2, ILB: 1, CB: 3, FS: 1, SS: 1,
  K: 1, P: 1, LS: 1,
};

const SPECIAL_FANTASY = new Set(['K', 'P', 'LS']);

/** Roster state an AI club drafts against on each pick. */
function rosterInfo(team) {
  const roster = team?.roster ?? [];
  const counts = {};
  const best = {};
  for (const p of roster) {
    counts[p.pos] = (counts[p.pos] || 0) + 1;
    best[p.pos] = Math.max(best[p.pos] ?? 0, p.overall ?? 50);
  }
  return { roster, counts, best, size: roster.length };
}

/** How much an AI club values a player for its own roster right now. */
function aiValue(player, info) {
  const ovr = player.overall ?? 50;
  const pot = player.potential ?? ovr;
  const age = player.age ?? 25;
  const upside = Math.max(0, pot - ovr);
  let value = ovr + upside * (age <= 25 ? 0.34 : age <= 28 ? 0.18 : 0.06);
  if (age >= 31) value -= Math.min(3, (age - 30) * 0.6);

  const pos = player.pos;
  const count = info.counts[pos] ?? 0;
  const target = ROSTER_TARGET[pos] ?? 1;
  const starterNeed = STARTER_NEED[pos] ?? 0;
  const bestNow = info.best[pos] ?? 0;

  if (pos === 'QB') value += 1.6;
  else if (['WR', 'CB', 'DE', 'LT'].includes(pos)) value += 0.7;
  else if (['RB', 'TE', 'DT', 'OLB'].includes(pos)) value += 0.2;
  else if (SPECIAL_FANTASY.has(pos)) value -= 1.0;
  else if (pos === 'FB') value -= 0.6;

  if (starterNeed > 0 && count < starterNeed) {
    const holes = starterNeed - count;
    const base = pos === 'QB' ? 5.5
      : ['WR', 'CB', 'DE', 'LT'].includes(pos) ? 4.2 : 3.4;
    value += base * (holes >= 2 ? 1 : 0.78);
    if (bestNow && bestNow < 78) value += 1.2;
  } else if (count < target) {
    value += 0.35 * Math.min(3, target - count);
  } else {
    value -= Math.min(8, 1.6 + (count - target) * 1.4);
  }

  // never spend early picks on a specialist while real starters are on the board
  if (SPECIAL_FANTASY.has(pos)) {
    if (info.size < 30) value -= 10;
    else if (info.size < 38) value -= 4;
    else if (count < starterNeed) value += 3.5;
  }
  // a strong, settled starter makes another body at that spot less valuable
  if (starterNeed > 0 && count >= starterNeed) {
    value -= Math.min(5, (count - starterNeed) * 1.1);
    if (bestNow >= 84) value -= 0.5;
  }
  return value;
}

/** Best player on the board for an AI club's roster. */
export function bestAvailableFor(league, team) {
  const fd = league?.fantasyDraft;
  const pool = fd?.pool ?? [];
  if (!team || !pool.length) return null;
  const info = rosterInfo(team);
  let best = null;
  let bestScore = -Infinity;
  for (const p of pool) {
    const score = aiValue(p, info);
    if (score > bestScore) { bestScore = score; best = p; }
  }
  return best;
}

/**
 * Begin the fantasy draft: every rostered player goes into one pool,
 * rosters are emptied and a random snake order is drawn.
 */
export function initFantasyDraft(league, seed = null) {
  if (!league) return null;
  const rng = new RNG((seed ?? league.seed ?? 1) ^ hashSeed('fantasy-draft'));
  const pool = [];
  for (const id of league.teamOrder ?? []) {
    const team = league.teams?.[id];
    if (!team) continue;
    for (const p of team.roster ?? []) {
      p.teamId = null;
      p.contract = null;
      pool.push(p);
    }
    team.roster = [];
    team.rosterIds = [];
  }
  const order = (league.teamOrder ?? []).slice();
  rng.shuffle(order);
  // the franchise's chosen draft slot holds for its fantasy draft too
  const pref = Number(league.settings?.draftSlot);
  const userId = league.playerTeamId;
  if (Number.isFinite(pref) && pref >= 1 && pref <= order.length && order.includes(userId)) {
    const at = order.indexOf(userId);
    order.splice(at, 1);
    order.splice(Math.min(order.length, Math.round(pref) - 1), 0, userId);
  }
  const format = league.settings?.draftFormat === 'fixed' ? 'fixed' : 'snake';
  const teamCount = order.length;
  league.fantasyDraft = {
    version: FANTASY_VERSION,
    active: true,
    complete: false,
    format,
    order,
    index: 0,
    round: 1,
    pick: 1,
    totalPicks: FANTASY_ROUNDS * teamCount,
    rounds: FANTASY_ROUNDS,
    pool: pool.sort((a, b) => (b.overall ?? 0) - (a.overall ?? 0)),
    results: [],
    lastPick: null,
    userTeamId: league.playerTeamId,
    startedAt: Date.now(),
    completedAt: null,
  };
  return league.fantasyDraft;
}

/** Remove one player from the board and hand him to a club. */
export function makeFantasyPick(league, teamId, playerId) {
  const fd = league?.fantasyDraft;
  if (!fd || fd.complete) return { ok: false, reason: 'The fantasy draft is over.' };
  const cur = currentPickInfo(league);
  if (!cur) return { ok: false, reason: 'There are no picks left.' };
  if (teamId && cur.teamId !== teamId) return { ok: false, reason: 'It is not that club\'s turn.' };
  const team = league.teams?.[cur.teamId];
  if (!team) return { ok: false, reason: 'That club is unavailable.' };
  const at = fd.pool.findIndex((p) => p.id === playerId);
  if (at < 0) return { ok: false, reason: 'That player is already off the board.' };
  const [player] = fd.pool.splice(at, 1);
  player.teamId = team.id;
  player.contract = null;
  team.roster.push(player);
  team.rosterIds = team.roster.map((p) => p.id);
  const result = {
    round: cur.round,
    pick: cur.pick,
    overallPick: cur.overall,
    teamId: team.id,
    playerId: player.id,
    name: nameOf(player),
    pos: player.pos,
    ovr: player.overall ?? 50,
    pot: player.potential ?? player.overall ?? 50,
    age: player.age ?? null,
    college: player.college ?? '',
  };
  fd.results.push(result);
  fd.lastPick = result;
  fd.index += 1;
  const next = currentPickInfo(league);
  fd.round = next?.round ?? FANTASY_ROUNDS;
  fd.pick = next?.pick ?? cur.teamCount;
  if (!next) completeFantasyDraft(league);
  return { ok: true, player, result, complete: !!fd.complete };
}

function fitRosterCap(team, cap, seasonIndex) {
  const roster = team.roster ?? [];
  if (!roster.length) return;
  const floor = leagueMinimum(0);
  const ceiling = cap * 0.94;
  let used = roster.reduce((s, p) => s + capHitTotal(p.contract), 0);
  if (used > ceiling && used > 0) {
    const ratio = ceiling / used;
    for (const p of roster) {
      if (!p.contract) continue;
      p.contract = {
        ...p.contract,
        salary: Math.max(floor, Math.round(p.contract.salary * ratio / 1000) * 1000),
        bonus: Math.round(p.contract.bonus * ratio),
        guaranteed: Math.round(p.contract.guaranteed * ratio),
      };
    }
  }
  used = roster.reduce((s, p) => s + capHitTotal(p.contract), 0);
  let guard = 0;
  while (used > cap && guard++ < 12) {
    const adjustable = roster.filter((p) => p.contract && p.contract.salary > floor);
    if (!adjustable.length) break;
    const excess = adjustable.reduce((s, p) => s + (p.contract.salary - floor), 0);
    if (excess <= 0) break;
    const over = used - cap;
    const keep = Math.max(0, excess - over) / excess;
    for (const p of adjustable) {
      p.contract = {
        ...p.contract,
        salary: Math.max(floor, Math.round((floor + (p.contract.salary - floor) * keep) / 1000) * 1000),
      };
    }
    used = roster.reduce((s, p) => s + capHitTotal(p.contract), 0);
  }
  // contracts must fit: any last tiny overage comes out of bonuses
  if (used > cap) {
    const over = used - cap;
    const bonusHit = roster.reduce((s, p) => s + ((p.contract?.bonus ?? 0) / Math.max(1, p.contract?.years ?? 1)), 0);
    if (bonusHit > 0) {
      const k = Math.max(0, (bonusHit - over) / bonusHit);
      for (const p of roster) {
        if (!p.contract) continue;
        p.contract = { ...p.contract, bonus: Math.round(p.contract.bonus * k) };
      }
    }
  }
  for (const p of roster) {
    if (p.contract) p.contract = { ...p.contract, teamId: team.id, signedSeason: seasonIndex };
  }
}

function createPostDraftContracts(league) {
  const rng = new RNG(hashSeed(`${league.seed ?? 1}:fantasy-contracts`));
  const cap = capForSeason(league.seasonIndex);
  for (const id of league.teamOrder ?? []) {
    const team = league.teams?.[id];
    if (!team) continue;
    for (const p of team.roster ?? []) {
      const av = marketValue(p, cap);
      const years = desiredYears(p, rng);
      const bonus = Math.round(av * years * rng.f(0.08, 0.28));
      const guaranteed = Math.round(av * years * rng.f(0.2, 0.5));
      p.contract = makeContract({
        years,
        salary: Math.round(av * rng.f(0.96, 1.04)),
        bonus,
        guaranteed,
        signedSeason: league.seasonIndex,
        teamId: team.id,
      });
    }
    fitRosterCap(team, cap, league.seasonIndex);
    assignDepthChart(team.roster);
    team.rosterIds = team.roster.map((p) => p.id);
  }
}

/** The draft is over: build contracts that fit the cap and set every depth chart. */
export function completeFantasyDraft(league) {
  const fd = league?.fantasyDraft;
  if (!fd || fd.complete) return fd;
  if ((fd.pool?.length ?? 0) > 0) {
    // a short pool should not leave players floating outside the league
    let n = 0;
    while (fd.pool.length) {
      const id = league.teamOrder[n % league.teamOrder.length];
      const team = league.teams?.[id];
      const player = fd.pool.shift();
      if (team && player) {
        player.teamId = team.id;
        team.roster.push(player);
      }
      n++;
    }
  }
  createPostDraftContracts(league);
  fd.complete = true;
  fd.active = false;
  fd.completedAt = Date.now();
  fd.round = fd.rounds;
  fd.pick = fd.order.length;
  return fd;
}

/** Make one pick for whichever AI club is currently on the clock. */
export function aiFantasyPick(league) {
  const fd = league?.fantasyDraft;
  if (!fd || fd.complete) return { ok: false, complete: true };
  const cur = currentPickInfo(league);
  if (!cur) { completeFantasyDraft(league); return { ok: false, complete: true }; }
  if (cur.teamId === league.playerTeamId) return { ok: false, waitForUser: true };
  const team = league.teams?.[cur.teamId];
  const best = bestAvailableFor(league, team);
  if (!best) { completeFantasyDraft(league); return { ok: false, complete: true }; }
  return makeFantasyPick(league, cur.teamId, best.id);
}

/** Simulate AI picks until it is the user's turn (or the draft ends). */
export function skipToUserPick(league) {
  const fd = league?.fantasyDraft;
  if (!fd || fd.complete) return fd;
  let guard = 0;
  while (!fd.complete && guard++ <= fd.totalPicks + 4) {
    const cur = currentPickInfo(league);
    if (!cur) { completeFantasyDraft(league); break; }
    if (cur.teamId === league.playerTeamId) break;
    const res = aiFantasyPick(league);
    if (!res.ok) break;
  }
  if (!fd.complete) {
    const cur = currentPickInfo(league);
    if (cur) { fd.round = cur.round; fd.pick = cur.pick; }
  }
  return fd;
}

/** Alias kept for older callers: advance straight to the user's next pick. */
export const advanceToUser = skipToUserPick;

/** Finish the entire draft, simming every remaining pick including the user's. */
export function autoDraftRest(league) {
  const fd = league?.fantasyDraft;
  if (!fd || fd.complete) return fd;
  let guard = 0;
  while (!fd.complete && guard++ <= fd.totalPicks + 4) {
    const cur = currentPickInfo(league);
    if (!cur) { completeFantasyDraft(league); break; }
    const team = league.teams?.[cur.teamId];
    const best = bestAvailableFor(league, team);
    if (!best) { completeFantasyDraft(league); break; }
    makeFantasyPick(league, cur.teamId, best.id);
  }
  return fd;
}

/** Resume a saved draft where it left off: keep the current club on the clock. */
export function resumeFantasyDraft(league) {
  if (!fantasyActive(league)) return league?.fantasyDraft ?? null;
  const fd = league.fantasyDraft;
  const cur = currentPickInfo(league);
  if (cur) { fd.round = cur.round; fd.pick = cur.pick; }
  return fd;
}

/** The user's pick from the board. */
export function userFantasyPick(league, playerId) {
  const cur = currentPickInfo(league);
  if (!cur) return { ok: false, reason: 'The draft is complete.' };
  if (cur.teamId !== league.playerTeamId) return { ok: false, reason: 'Wait for your pick.' };
  const res = makeFantasyPick(league, cur.teamId, playerId);
  if (!res.ok) return res;
  res.complete = !!league.fantasyDraft.complete;
  return res;
}

/** best available rookies? not here — this is the whole NFL pool. */
export function fantasyBoard(league, { pos = 'ALL', sort = 'overall', limit = 120 } = {}) {
  const pool = league?.fantasyDraft?.pool ?? [];
  let list = pool.slice();
  if (pos && pos !== 'ALL') list = list.filter((p) => matchPos(p.pos, pos));
  if (sort === 'potential') list.sort((a, b) => (b.potential ?? 0) - (a.potential ?? 0) || (b.overall ?? 0) - (a.overall ?? 0));
  else if (sort === 'name') list.sort((a, b) => nameOf(a).localeCompare(nameOf(b)));
  else if (sort === 'position') list.sort((a, b) => String(a.pos).localeCompare(String(b.pos)) || (b.overall ?? 0) - (a.overall ?? 0));
  else list.sort((a, b) => (b.overall ?? 0) - (a.overall ?? 0) || (b.potential ?? 0) - (a.potential ?? 0));
  return { total: list.length, items: list.slice(0, limit) };
}

// local copy of the small widget helper so this plain system has no UI import
function matchPos(pos, filter) {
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
