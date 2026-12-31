/* ============================================================
   freeagency.js — free agent market, signings, AI bidding
   ============================================================ */

import { RNG } from '../core/rng.js';
import { clamp, round, uid, avg, sortBy } from '../core/util.js';
import { FIRST_NAMES, LAST_NAMES, COLLEGES } from '../data/names.js';
import { POS_ORDER, ROSTER_TARGET } from '../data/positions.js';
import { makePlayer, calcOverall } from '../core/player.js';
import {
  marketValue, capForSeason, capHitTotal, capHit, makeContract,
  leagueMinimum, teamCapUsed, teamCapSpace,
} from '../core/contracts.js';
import { teamNeeds } from '../core/roster.js';
import * as Career from './career.js';

/** How many free agents the market holds each offseason. */
export const FA_TARGET_SIZE = 190;

/**
 * Generate the free agent market from expiring contracts across the league
 * plus new undrafted/unsigned players.
 */
export function generateFreeAgents(rng, league, seasonIndex) {
  const pool = [];
  const signedIds = new Set();
  const cap = capForSeason(seasonIndex);

  // 1. Players whose contracts expired naturally (handled by caller, passed in)
  // 2. Create fresh veterans + undrafted rookies
  const counts = { QB: 8, RB: 12, FB: 4, WR: 20, TE: 10, LT: 8, LG: 7, C: 6, RG: 7, RT: 8,
    DE: 14, DT: 12, OLB: 13, ILB: 9, CB: 18, FS: 7, SS: 7, K: 4, P: 3, LS: 2 };
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const scale = FA_TARGET_SIZE / total;

  for (const pos of POS_ORDER) {
    const n = Math.max(1, Math.round((counts[pos] ?? 2) * scale));
    for (let i = 0; i < n; i++) {
      const age = rng.weighted([24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34],
        (a) => (a <= 27 ? 2.2 : a <= 30 ? 1.6 : 1.0));
      const tier = rng.next();
      let target;
      if (tier < 0.06) target = rng.f(82, 90);
      else if (tier < 0.22) target = rng.f(77, 84);
      else if (tier < 0.55) target = rng.f(72, 78);
      else if (tier < 0.85) target = rng.f(66, 73);
      else target = rng.f(58, 66);

      const exp = Math.max(0, age - 22 - rng.i(0, 1));
      const p = makePlayer(rng, {
        id: `fa_${seasonIndex}_${pos}_${i}_${rng.i(1000, 9999)}`,
        pos, targetOvr: Math.round(target), age, experience: exp,
        firstName: rng.pick(FIRST_NAMES), lastName: rng.pick(LAST_NAMES),
        college: rng.pick(COLLEGES),
      });
      p.overall = calcOverall(p);
      p.potential = clamp(Math.max(p.potential, p.overall), p.overall, 99);
      p.jersey = rng.i(1, 99);
      p.freeAgent = true;
      p.askingPrice = Math.round(marketValue(p, cap) * rng.f(0.98, 1.16));
      p.askingYears = rng.i(1, 4);
      p.interest = {}; // teamId -> { offerValue, years }
      p.signedBy = null;
      p.offers = [];
      p.market = { demand: rng.f(0.5, 1.5) };
      pool.push(p);
    }
  }

  return sortBy(pool, (p) => p.overall, 'desc');
}

/** Add newly expiring players to the market. */
export function addExpiringToMarket(rng, market, expiringPlayers, seasonIndex) {
  const cap = capForSeason(seasonIndex);
  const out = market.slice();
  for (const p of expiringPlayers) {
    const clone = { ...p, contract: null, teamId: null, freeAgent: true, signedBy: null, offers: [] };
    clone.askingPrice = Math.round(marketValue(clone, cap) * rng.f(1.0, 1.2));
    clone.askingYears = rng.i(1, 4);
    out.push(clone);
  }
  return out;
}

/* ---------------- negotiations ---------------- */

/**
 * Evaluate an offer from a team. Returns acceptance info.
 */
export function evaluateOffer(rng, player, offer, cap) {
  const mv = marketValue(player, cap);
  let asking = player.askingPrice ?? Math.round(mv * 1.08);
  const yearsAsked = player.askingYears ?? 3;
  // a player's loyalty to his own club changes the number he will take;
  // the money-minded ask for more, the loyal will stay for less
  if (offer.currentTeam) asking = Math.round(asking * Career.loyaltyPriceFactor(player));

  const valueRatio = offer.salary / Math.max(1, asking);
  const totalGuaranteed = offer.salary * offer.years + (offer.bonus ?? 0);
  const guaranteedRatio = totalGuaranteed / Math.max(1, asking * yearsAsked);

  // desire to join the team (contender, market, role)
  const teamAppeal = offer.appeal ?? 0.5;

  let score = valueRatio * 0.52 + guaranteedRatio * 0.24 + teamAppeal * 0.16
            + (offer.years === yearsAsked ? 0.08 : offer.years > yearsAsked ? 0.03 : -0.02)
            + rng.f(-0.05, 0.05);

  // severe lowball is auto-rejected
  if (valueRatio < 0.62) return { accept: false, countered: false, score };

  const accept = score >= 1.0;
  return {
    accept,
    score: round(score, 3),
    countered: !accept && valueRatio > 0.72 && rng.b(0.35),
    counterSalary: accept ? offer.salary : Math.round((asking + offer.salary) / 2),
  };
}

/** Compute how appealing a team is to a free agent. */
export function teamAppeal(league, team) {
  const wins = team.record.w + team.record.l || 17;
  const winPct = (team.record.w + team.record.t * 0.5) / Math.max(1, wins);
  const rep = (team.reputation ?? 60) / 100;
  const fans = (team.fans ?? 70) / 100;
  const capSpace = teamCapSpace(team.roster, league.seasonIndex);
  const cap = capForSeason(league.seasonIndex);
  const money = clamp(capSpace / cap, 0, 0.4) / 0.4;
  return clamp(winPct * 0.42 + rep * 0.28 + fans * 0.12 + money * 0.18, 0, 1);
}

/**
 * AI teams pursue free agents. Returns updated league and signings log.
 */
export function runAIFreeAgency(rng, league, market, opts = {}) {
  const cap = capForSeason(league.seasonIndex);
  const teams = league.teamOrder.map((id) => league.teams[id]);
  const log = [];
  let fa = market.slice();
  const reserved = new Set();

  // each team identifies its top needs, then pursues players in waves
  const signPlayer = (team, p, contract) => {
    const player = { ...p, teamId: team.id, freeAgent: false, signedBy: team.id, contract };
    team.roster.push(player);
    team.capSpace = teamCapSpace(team.roster, league.seasonIndex);
    const idx = fa.findIndex((x) => x.id === p.id);
    if (idx >= 0) fa.splice(idx, 1);
    log.push({ teamId: team.id, playerId: p.id, name: `${p.firstName} ${p.lastName}`,
      pos: p.pos, overall: p.overall, salary: contract.salary, years: contract.years });
  };

  const maxSignings = opts.maxSignings ?? 4;

  // Three waves: most desirable players get multiple suitors
  for (let wave = 0; wave < 3; wave++) {
    // Determine suitors per free agent
    const suitors = new Map();
    for (const team of teams) {
      if (team.id === league.playerTeamId && opts.skipPlayerTeam !== false) {
        // player team also bids, but its actual decisions are the user's
        if (opts.skipPlayerTeam) continue;
      }
      const needScores = new Map();
      const counts = {};
      for (const pl of team.roster) counts[pl.pos] = (counts[pl.pos] || 0) + 1;
      const space = teamCapSpace(team.roster, league.seasonIndex);
      if (space < 3_500_000) continue;

      const budget = space * (wave === 0 ? 0.86 : wave === 1 ? 0.62 : 0.4);

      const candidates = fa
        .filter((p) => !reserved.has(p.id))
        .map((p) => {
          const have = team.roster.filter((x) => x.pos === p.pos);
          const target = ROSTER_TARGET[p.pos] ?? 1;
          const best = have.length ? Math.max(...have.map((x) => x.overall ?? 50)) : 0;
          let need = 0;
          if (have.length < target) need += (target - have.length) * 0.7;
          if (p.overall > best + 2) need += (p.overall - best) / 24;
          if (['QB', 'WR', 'CB', 'DE'].includes(p.pos) && best < 82) need += 0.6;
          const philBias = p.pos === 'QB' && team.philosophy === 'qb_first' ? 0.9 : 0;
          const ageBias = team.philosophy === 'draft_guru' ? (p.age <= 26 ? 0.5 : -0.4) : 0;
          const priceOk = p.overall < 72 ? 0.3 : p.overall < 78 ? 0.6 : 1.0;
          return { p, v: (need + philBias + ageBias) * priceOk * rng.f(0.8, 1.2) };
        })
        .filter((x) => x.v > 0.15)
        .sort((a, b) => b.v - a.v);

      const picksToPursue = wave === 0 ? candidates.slice(0, 2) : candidates.slice(0, 1);
      for (const { p, v } of picksToPursue) {
        const asking = p.askingPrice ?? marketValue(p, cap);
        const willing = Math.min(budget, asking * (v > 0.8 ? 1.22 : 1.03));
        if (willing < leagueMinimum(0)) continue;
        if (!suitors.has(p.id)) suitors.set(p.id, []);
        suitors.get(p.id).push({ team, v, offerValue: Math.round(willing), years: p.askingYears ?? 3 });
      }
    }

    // Resolve each contested player
    for (const [pid, list] of suitors) {
      const p = fa.find((x) => x.id === pid);
      if (!p) continue;
      list.sort((a, b) => b.offerValue - a.offerValue);
      const winner = list[0];
      // the player may still refuse
      const appeal = teamAppeal(league, winner.team);
      const ratio = winner.offerValue / Math.max(1, p.askingPrice ?? 1);
      const acceptProb = clamp(ratio * 0.55 + appeal * 0.35 - 0.12, 0.03, 0.97);
      if (!rng.b(acceptProb)) continue;
      // respect the cap
      const space = teamCapSpace(winner.team.roster, league.seasonIndex);
      const yrs = clamp(winner.years, 1, 4);
      let sal = winner.offerValue;
      if (sal * yrs > space * 0.92) sal = Math.round((space * 0.92) / yrs);
      if (sal < leagueMinimum(0)) continue;
      const contract = makeContract({
        years: yrs, salary: sal,
        bonus: Math.round(sal * yrs * (p.overall >= 84 ? 0.3 : 0.12)),
        guaranteed: Math.round(sal * yrs * (p.overall >= 84 ? 0.6 : 0.25)),
        signedSeason: league.seasonIndex, teamId: winner.team.id,
      });
      signPlayer(winner.team, p, contract);
      list.forEach((l) => reserved.add(l.team.id + pid));
    }
  }

  return { league, market: fa, log };
}

/** Build an offer for the user's team to propose. */
export function userOffer({ salary, years, bonus = 0, guaranteed = 0 }) {
  return {
    salary: Math.max(leagueMinimum(0), Math.round(salary)),
    years: clamp(years, 1, 5),
    bonus: Math.round(bonus),
    guaranteed: Math.round(guaranteed),
  };
}

/** Is a player affordable for a team? */
export function canAfford(roster, seasonIndex, contract) {
  const space = teamCapSpace(roster, seasonIndex);
  return capHitTotal(contract) <= space;
}

/* ---------------- roster cuts & signings ---------------- */

export function cutPlayer(league, team, player, rng) {
  const contract = player.contract;
  const dead = contract
    ? Math.round((contract.bonus / contract.years) * contract.years
      + Math.max(0, contract.guaranteed - contract.bonus))
    : 0;
  team.roster = team.roster.filter((p) => p.id !== player.id);
  team.deadMoney = (team.deadMoney ?? 0) + dead;
  // becomes a free agent if it makes sense
  if (player.overall >= 68 || rng.b(0.4)) {
    const fa = { ...player, teamId: null, contract: null, freeAgent: true,
      askingPrice: Math.round(marketValue(player) * rng.f(0.9, 1.1)), askingYears: rng.i(1, 3) };
    league.freeAgents = (league.freeAgents ?? []).concat([fa]);
  }
  return { team, player, dead };
}

export function signPlayer(league, team, player, contract) {
  const clone = { ...player, teamId: team.id, contract, freeAgent: false, signedBy: team.id };
  team.roster.push(clone);
  league.freeAgents = (league.freeAgents ?? []).filter((p) => p.id !== player.id);
  return clone;
}

/** Alias used by the UI store. */
export { signPlayer as signFreeAgent };
