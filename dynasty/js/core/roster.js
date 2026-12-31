/* ============================================================
   roster.js — team/roster generation, depth charts, needs
   ============================================================ */

import { RNG, hashSeed } from '../core/rng.js';
import { clamp, round, avg, uid } from '../core/util.js';
import { FIRST_NAMES, LAST_NAMES, COLLEGES } from '../data/names.js';
import { ROSTER_TARGET, POS_ORDER, POSITIONS, schemaKey } from '../data/positions.js';
import { makePlayer, calcOverall, assignJersey, JERSEY_POOL, peakAge, devGroup } from '../core/player.js';
import { marketValue, makeContract, capForSeason, leagueMinimum, capHitTotal } from '../core/contracts.js';
import { makeCoach, COACH_ROLES, staffQuality } from '../core/coaches.js';
import { devTraitForPlayerName } from '../data/devTraits.js';

/** Organizational philosophies that shape AI behavior. */
export const PHILOSOPHIES = [
  { id: 'win_now',      label: 'Win Now',           desc: 'Aggressive in free agency, trades futures for veterans.', ageBias: -0.35, faAggr: 1.35, draftFut: 0.5, patience: 0.4 },
  { id: 'rebuild',      label: 'Rebuilding',       desc: 'Accumulates picks, develops youth, tolerates losing.',    ageBias: 0.9,  faAggr: 0.55, draftFut: 1.5, patience: 0.95 },
  { id: 'balanced',     label: 'Balanced',         desc: 'Steady roster building across all avenues.',              ageBias: 0.1,  faAggr: 1.0,  draftFut: 1.0, patience: 0.7 },
  { id: 'defense_first',label: 'Defense First',    desc: 'Invests premium resources on defense.',                    ageBias: 0.0,  faAggr: 1.0,  draftFut: 1.0, patience: 0.7, sideBias: 'D' },
  { id: 'qb_first',     label: 'Quarterback Centric', desc: 'Will pay anything for elite QB play.',                  ageBias: 0.1,  faAggr: 1.15, draftFut: 1.0, patience: 0.6, posBias: { QB: 1.9 } },
  { id: 'value',        label: 'Analytics',        desc: 'Finds market inefficiencies and undervalued players.',     ageBias: 0.3,  faAggr: 0.9,  draftFut: 1.2, patience: 0.8 },
  { id: 'veteran',      label: 'Veteran Preference', desc: 'Prefers proven veterans over unproven youth.',            ageBias: -0.6, faAggr: 1.2,  draftFut: 0.8, patience: 0.55 },
  { id: 'draft_guru',   label: 'Draft & Develop',  desc: 'Trusts the draft above all else.',                          ageBias: 0.7,  faAggr: 0.7,  draftFut: 1.35, patience: 0.9 },
];

export const PHILOSOPHY_MAP = Object.fromEntries(PHILOSOPHIES.map((p) => [p.id, p]));

export const OFF_PHILOSOPHIES = [
  { id: 'balanced',   label: 'Balanced',         pass: 0.54, run: 0.46, deep: 0.11, tempo: 0.5,  desc: 'Balanced play calling.' },
  { id: 'run_heavy',  label: 'Run Heavy',        pass: 0.46, run: 0.54, deep: 0.08, tempo: 0.4,  desc: 'Pound the rock, control clock.' },
  { id: 'pass_heavy', label: 'Pass Heavy',       pass: 0.59, run: 0.41, deep: 0.14, tempo: 0.62, desc: 'Air it out.' },
  { id: 'west_coast', label: 'West Coast',       pass: 0.57, run: 0.43, deep: 0.06, tempo: 0.55, desc: 'High-percentage short passing.' },
  { id: 'vertical',   label: 'Vertical Passing', pass: 0.57, run: 0.43, deep: 0.20, tempo: 0.64, desc: 'Take shots downfield.' },
  { id: 'spread',     label: 'Spread Offense',   pass: 0.58, run: 0.42, deep: 0.12, tempo: 0.75, desc: 'Up-tempo, spread the field.' },
  { id: 'play_action',label: 'Play Action',      pass: 0.55, run: 0.45, deep: 0.16, tempo: 0.48, desc: 'Sell the run, attack deep.' },
];
export const OFF_PHIL_MAP = Object.fromEntries(OFF_PHILOSOPHIES.map((p) => [p.id, p]));

export const DEF_PHILOSOPHIES = [
  { id: 'balanced',  label: 'Balanced Defense', passRush: 0.50, coverage: 0.50, blitz: 0.28, man: 0.45, desc: 'Sound, multiple looks.' },
  { id: 'four_three',label: '4-3 Base',          passRush: 0.52, coverage: 0.48, blitz: 0.24, man: 0.40, desc: 'Four down linemen, three linebackers.' },
  { id: 'three_four',label: '3-4 Base',          passRush: 0.56, coverage: 0.44, blitz: 0.35, man: 0.42, desc: 'Three down linemen, stand-up rushers.' },
  { id: 'nickel',    label: 'Nickel Defense',    passRush: 0.48, coverage: 0.60, blitz: 0.26, man: 0.52, desc: 'Extra defensive back, faster.' },
  { id: 'blitz_heavy',label: 'Blitz Heavy',      passRush: 0.68, coverage: 0.32, blitz: 0.55, man: 0.58, desc: 'Send pressure constantly.' },
  { id: 'zone',      label: 'Zone Coverage',     passRush: 0.44, coverage: 0.58, blitz: 0.22, man: 0.22, desc: 'Keep everything in front.' },
  { id: 'man',       label: 'Man Coverage',      passRush: 0.52, coverage: 0.54, blitz: 0.34, man: 0.78, desc: 'Trust your corners on an island.' },
];
export const DEF_PHIL_MAP = Object.fromEntries(DEF_PHILOSOPHIES.map((p) => [p.id, p]));

/* ---------------- name generation ---------------- */

export function randomName(rng) {
  return { firstName: rng.pick(FIRST_NAMES), lastName: rng.pick(LAST_NAMES) };
}

/* ---------------- roster generation ---------------- */

/** Quality curve: creates a distribution of roster talent. */
function rosterQualityProfile(rng, teamStrength) {
  // teamStrength 0..1 → how good the roster is overall (current scale)
  const base = 69 + teamStrength * 11; // 69..80 baseline
  return base;
}

/**
 * Generate a complete 53-man roster for a team.
 * teamStrength: 0.3..0.95 — organizational talent level.
 * realPlayers: the club's real players from the NFL dataset, when loaded.
 */
export function generateRoster(rng, teamId, teamStrength, seasonIndex = 0, realPlayers = null) {
  if (realPlayers && realPlayers.length) {
    return buildRealRoster(rng, teamId, realPlayers, teamStrength, seasonIndex);
  }
  return buildGeneratedRoster(rng, teamId, teamStrength, seasonIndex);
}

/**
 * Build a roster around a club's real players: their real names,
 * positions, numbers, ages, colleges and headshots, topped up with
 * generated depth so every club carries 53.
 */
function buildRealRoster(rng, teamId, real, teamStrength, seasonIndex) {
  const players = [];
  const usedJerseys = new Set();
  const cap = capForSeason(seasonIndex);
  const base = rosterQualityProfile(rng, teamStrength);
  const need = { ...ROSTER_TARGET };

  // rank real players inside each position, strongest first
  const byPos = {};
  for (const r of real) (byPos[r.pos] ||= []).push(r);

  for (const pos of POS_ORDER) {
    const list = (byPos[pos] ?? []).slice().sort((a, b) => b.overall - a.overall);
    const want = ROSTER_TARGET[pos] ?? 1;
    list.slice(0, want).forEach((r, i) => {
      const p = makePlayer(rng, {
        id: `${teamId}_${pos}_${i}_${rng.i(1000, 9999)}`,
        pos, teamId,
        targetOvr: r.overall,
        age: r.age,
        experience: r.experience,
        firstName: r.firstName,
        lastName: r.lastName,
        college: r.college,
        potentialBoost: r.star ? rng.i(0, 8) : rng.i(0, 16),
        devTraitId: devTraitForPlayerName(r.firstName, r.lastName, r.overall),
      });
      // keep the real identity intact
      p.overall = clamp(r.overall, 40, 99);
      p.potential = clamp(
        Math.round(p.overall + (r.star ? rng.f(1, 7) : rng.f(1, 15)) * (r.age <= 25 ? 1.2 : 0.6)),
        p.overall, 99,
      );
      p.jersey = r.jersey && r.jersey > 0 && !usedJerseys.has(r.jersey)
        ? (usedJerseys.add(r.jersey), r.jersey)
        : assignJersey(rng, pos, usedJerseys);
      p.height = r.height || p.height;
      p.weight = r.weight || p.weight;
      p.headshot = r.headshot ?? null;
      p.real = true;
      p.depth = i + 1;
      players.push(p);
      need[pos] = (need[pos] ?? 1) - 1;
    });
  }

  // fill remaining roster spots with generated depth
  let guard = 0;
  while (players.length < 53 && guard++ < 120) {
    const holes = POS_ORDER.filter((pos) => (need[pos] ?? 0) > 0);
    const pos = holes.length
      ? holes.sort((a, b) => (need[b] ?? 0) - (need[a] ?? 0))[0]
      : rng.pick(POS_ORDER);
    const depthIndex = Math.max(0, (ROSTER_TARGET[pos] ?? 1) - (need[pos] ?? 0));
    const falloff = depthIndex === 0 ? 0 : depthIndex === 1 ? rng.f(3, 7) : rng.f(7, 14);
    const target = clamp(base + rng.normal(0, 3.2) - falloff, 58, 86);
    const { firstName, lastName } = randomName(rng);
    const p = makePlayer(rng, {
      id: `${teamId}_x${players.length}_${rng.i(1000, 9999)}`,
      pos, teamId, targetOvr: Math.round(target),
      age: rng.i(22, 29), experience: rng.i(0, 6),
      firstName, lastName, college: rng.pick(COLLEGES),
    });
    p.jersey = assignJersey(rng, pos, usedJerseys);
    players.push(p);
    need[pos] = (need[pos] ?? 1) - 1;
  }

  assignDepthChart(players);

  // a club always fields a credible starter at every position
  const floor = clamp(base - 1, 74, 82);
  for (const pos of POS_ORDER) {
    const best = players
      .filter((p) => p.pos === pos)
      .sort((a, b) => (b.overall ?? 0) - (a.overall ?? 0))[0];
    if (!best) continue;
    if ((best.overall ?? 0) >= floor) continue;
    retunePlayer(rng, best, Math.round(floor + rng.f(0, 3)));
  }

  // contracts, sized to the finished ratings
  for (const p of players) {
    const av = marketValue(p, cap);
    const yrs = rng.i(1, 4);
    p.contract = makeContract({
      years: yrs,
      salary: Math.round(av * rng.f(0.96, 1.06)),
      bonus: Math.round(av * yrs * rng.f(0.08, 0.32)),
      guaranteed: Math.round(av * yrs * rng.f(0.2, 0.55)),
      signedSeason: seasonIndex - rng.i(0, yrs - 1),
      teamId,
    });
  }

  trimToCap(rng, players, cap, seasonIndex);
  assignDepthChart(players);
  return players;
}

/** Rebuild a player's attributes so their overall lands near `target`. */
function retunePlayer(rng, player, target) {
  const fresh = makePlayer(rng, {
    id: player.id,
    pos: player.pos,
    targetOvr: target,
    age: player.age,
    experience: player.experience,
    firstName: player.firstName,
    lastName: player.lastName,
    college: player.college,
  });
  player.attrs = fresh.attrs;
  player.overall = calcOverall(player);
  player.potential = clamp(Math.max(player.overall, player.potential ?? player.overall), player.overall, 99);
}

/** Purely generated roster, used when the real dataset is unavailable. */
function buildGeneratedRoster(rng, teamId, teamStrength, seasonIndex = 0) {
  const players = [];
  const usedJerseys = new Set();
  const cap = capForSeason(seasonIndex);
  const base = rosterQualityProfile(rng, teamStrength);

  // positional importance weights for talent distribution
  const importance = {
    QB: 1.0, WR: 0.92, LT: 0.95, CB: 0.9, DE: 0.92, DT: 0.8, OLB: 0.82,
    ILB: 0.78, FS: 0.78, SS: 0.76, TE: 0.74, RT: 0.8, RG: 0.76, LG: 0.76, C: 0.78,
    RB: 0.8, FB: 0.4, K: 0.55, P: 0.5, LS: 0.25,
  };

  for (const pos of POS_ORDER) {
    const count = ROSTER_TARGET[pos] ?? 1;
    for (let i = 0; i < count; i++) {
      // Starters get a boost, backups drop off
      const depthPenalty = i === 0 ? 0 : i === 1 ? rng.f(4, 8) : rng.f(8, 15);
      const imp = importance[pos] ?? 0.6;
      let target = base + (imp - 0.7) * 10 - depthPenalty + rng.normal(0, 3.8);
      target = clamp(target, 58, 92);

      // QB1 gets special treatment — franchise QBs matter
      if (pos === 'QB' && i === 0) {
        target = clamp(base + rng.f(3, 12) + (rng.b(0.45) ? rng.f(0, 6) : 0), 74, 94);
      }
      if (pos === 'QB' && i > 0) target = clamp(base - rng.f(6, 14), 62, 80);

      const age = i === 0 ? rng.i(22, 33) : rng.i(21, 34);
      const exp = Math.max(0, age - 22 - rng.i(0, 1));
      const { firstName, lastName } = randomName(rng);
      const p = makePlayer(rng, {
        id: `${teamId}_${pos}_${i}_${rng.i(1000, 9999)}`,
        pos, teamId, targetOvr: Math.round(target), age, experience: exp,
        firstName, lastName, college: rng.pick(COLLEGES),
      });
      p.overall = calcOverall(p);
      p.potential = clamp(Math.max(p.potential, p.overall), p.overall, 99);
      p.jersey = assignJersey(rng, pos, usedJerseys);
      // contract
      const av = marketValue(p, cap);
      const yrs = rng.i(1, 4);
      p.contract = makeContract({
        years: yrs,
        salary: Math.round(av * (1 + rng.f(-0.08, 0.08))),
        bonus: Math.round(av * yrs * rng.f(0.08, 0.34)),
        guaranteed: Math.round(av * yrs * rng.f(0.2, 0.6)),
        signedSeason: seasonIndex - rng.i(0, yrs),
        teamId,
      });
      p.depth = i + 1;
      players.push(p);
    }
  }

  // Ensure we hit 53
  let guard = 0;
  while (players.length < 53 && guard++ < 40) {
    const pos = rng.pick(['WR', 'CB', 'OLB', 'DE', 'DT', 'RB', 'TE', 'OLB', 'ILB', 'FS']);
    const { firstName, lastName } = randomName(rng);
    const p = makePlayer(rng, {
      id: `${teamId}_x${players.length}_${rng.i(1000, 9999)}`,
      pos, teamId, targetOvr: Math.round(clamp(base - rng.f(8, 16), 58, 76)),
      age: rng.i(21, 27), experience: rng.i(0, 5),
      firstName, lastName, college: rng.pick(COLLEGES),
    });
    p.jersey = assignJersey(rng, pos, usedJerseys);
    p.contract = makeContract({
      years: rng.i(1, 3), salary: marketValue(p, cap), bonus: Math.round(marketValue(p, cap) * rng.f(0.1, 0.3)),
      guaranteed: Math.round(marketValue(p, cap) * rng.f(0.2, 0.5)), signedSeason: seasonIndex, teamId,
    });
    players.push(p);
  }
  while (players.length > 53) {
    // cut the worst non-specialist
    const idx = players.reduce((bi, p, i) => {
      if (['K', 'P', 'LS', 'QB'].includes(p.pos)) return bi;
      return ((p.overall ?? 50) < (players[bi].overall ?? 50) && !['K','P','LS','QB'].includes(players[bi].pos)) ? i : bi;
    }, 0);
    players.splice(idx, 1);
  }

  // Trim cap if wildly over
  trimToCap(rng, players, cap, seasonIndex);

  assignDepthChart(players);
  return players;
}

/**
 * Keep the roster legal under the salary cap without cutting players.
 * Contracts are scaled proportionally so every organization carries 53.
 */
function trimToCap(rng, players, cap, seasonIndex) {
  const used = players.reduce((s, p) => s + capHitTotal(p.contract), 0);
  const ceiling = cap * 0.965;
  if (used <= ceiling || used <= 0) return;

  const ratio = ceiling / used;
  const floor = leagueMinimum(0);
  for (const p of players) {
    if (!p.contract) continue;
    p.contract = {
      ...p.contract,
      salary: Math.max(floor, Math.round(p.contract.salary * ratio / 1000) * 1000),
      bonus: Math.round(p.contract.bonus * ratio),
      guaranteed: Math.round(p.contract.guaranteed * ratio),
    };
  }
}

/* ---------------- depth chart ---------------- */

export function assignDepthChart(players) {
  const byPos = {};
  for (const p of players) {
    (byPos[p.pos] ||= []).push(p);
  }
  for (const pos of Object.keys(byPos)) {
    byPos[pos].sort((a, b) => (b.overall ?? 0) - (a.overall ?? 0));
    byPos[pos].forEach((p, i) => { p.depth = i + 1; });
  }
  // special: pick a long snapper with best accuracy if multiple
  return byPos;
}

/** Get starters by role for simulation */
export function getStarters(players) {
  const byPos = {};
  for (const p of players) (byPos[p.pos] ||= []).push(p);
  for (const pos of Object.keys(byPos)) byPos[pos].sort((a, b) => (b.overall ?? 0) - (a.overall ?? 0));
  return {
    QB: byPos.QB?.[0] ?? null,
    RB: byPos.RB?.[0] ?? null,
    FB: byPos.FB?.[0] ?? null,
    WR: (byPos.WR ?? []).slice(0, 3),
    TE: byPos.TE?.[0] ?? null,
    OL: [byPos.LT?.[0], byPos.LG?.[0], byPos.C?.[0], byPos.RG?.[0], byPos.RT?.[0]].filter(Boolean),
    DE: (byPos.DE ?? []).slice(0, 2),
    DT: (byPos.DT ?? []).slice(0, 2),
    OLB: (byPos.OLB ?? []).slice(0, 2),
    ILB: (byPos.ILB ?? []).slice(0, 2),
    CB: (byPos.CB ?? []).slice(0, 3),
    FS: byPos.FS?.[0] ?? null,
    SS: byPos.SS?.[0] ?? null,
    K: byPos.K?.[0] ?? null,
    P: byPos.P?.[0] ?? null,
    LS: byPos.LS?.[0] ?? null,
  };
}

/** Unit ratings used by the simulation engine (0-99 scale). */
export function unitRatings(players, staff, schemes) {
  const st = getStarters(players);
  const o = (p) => (p ? (p.overall ?? calcOverall(p)) : 55);
  const avgO = (arr) => (arr.length ? avg(arr, o) : 55);

  const qb = o(st.QB);
  const rb = o(st.RB);
  const wr = avgO(st.WR);
  const te = o(st.TE);
  const ol = avgO(st.OL);

  const de = avgO(st.DE);
  const dt = avgO(st.DT);
  const olb = avgO(st.OLB);
  const ilb = avgO(st.ILB);
  const cb = avgO(st.CB);
  const saf = (o(st.FS) + o(st.SS)) / 2;
  const k = o(st.K);
  const p = o(st.P);

  return {
    qb, rb, wr, te, ol, de, dt, olb, ilb, cb, saf, k, punt: p,
    wr1: o(st.WR[0]), wr2: o(st.WR[1]), wr3: o(st.WR[2]),
    receivers: Math.round(wr * 0.62 + te * 0.38),
    front7: Math.round(de * 0.3 + dt * 0.28 + olb * 0.24 + ilb * 0.18),
    secondary: Math.round(cb * 0.58 + saf * 0.42),
    overallO: Math.round(qb * 0.3 + rb * 0.13 + wr * 0.19 + te * 0.06 + ol * 0.32),
    overallD: Math.round(de * 0.22 + dt * 0.17 + olb * 0.16 + ilb * 0.11 + cb * 0.22 + saf * 0.12),
  };
}

/* ---------------- team creation ---------------- */

export function makeTeam(rng, tpl, seasonIndex = 0, overrides = {}, realPool = null) {
  const id = tpl.abbr;
  const strength = clamp(rng.f(0.28, 0.95) * (0.55 + (tpl.market ?? 3) * 0.08), 0.22, 0.98);
  const coaches = generateStaff(rng, id, strength, seasonIndex, tpl.headCoach ?? null);
  const roster = generateRoster(rng, id, strength, seasonIndex, realPool?.[id] ?? null);

  const philosophy = rng.weighted(PHILOSOPHIES, () => 1).id;
  const offPhil = rng.pick(OFF_PHILOSOPHIES).id;
  const defPhil = rng.pick(DEF_PHILOSOPHIES).id;

  return {
    id,
    abbr: tpl.abbr,
    city: tpl.city,
    name: tpl.name,
    fullName: `${tpl.city} ${tpl.name}`,
    conf: tpl.conf,
    div: tpl.div,
    colors: { ...tpl.colors },
    stadium: { ...tpl.stadium },
    logo: tpl.logo,
    uniform: tpl.uniform || { home: 'classic', away: 'classic', alt: 'minimal', helmet: 'gloss' },
    uniformColors: tpl.uniformColors ?? null,
    expansion: !!tpl.expansion,
    replacedAbbr: tpl.replacedAbbr ?? null,
    market: tpl.market ?? 3,
    founded: tpl.founded ?? 1990,
    philosophy,
    schemes: { off: offPhil, def: defPhil, aggression: rng.i(35, 75), fourthDown: rng.i(30, 70), clock: rng.i(35, 75) },
    coaches,
    roster,
    draftPicks: [], // filled by draft system
    record: { w: 0, l: 0, t: 0, pf: 0, pa: 0, divW: 0, divL: 0, confW: 0, confL: 0, streak: 0 },
    preseasonRecord: { w: 0, l: 0, t: 0, pf: 0, pa: 0 },
    history: {
      titles: [], playoffApps: 0, seasons: 0, legendIds: [],
      championSeasons: [], lastTitle: null, bestSeason: null,
    },
    finances: makeFinances(rng, tpl),
    fans: rng.i(52, 88),
    reputation: rng.i(48, 85),
    rivalry: {},
    rosterIds: roster.map((p) => p.id),
    isPlayer: false,
    draftClassYear: null,
    ...overrides,
  };
}

export function generateStaff(rng, teamId, strength, seasonIndex = 0, headCoachName = null) {
  const staff = {};
  const baseQuality = 42 + strength * 40;
  for (const role of COACH_ROLES) {
    const roleAdj = ['HC', 'OC', 'DC'].includes(role.id) ? rng.f(-3, 6) : rng.f(-8, 2);
    let firstName;
    let lastName;
    if (role.id === 'HC' && headCoachName) {
      const parts = String(headCoachName).split(' ');
      firstName = parts[0];
      lastName = parts.slice(1).join(' ') || 'Coach';
    } else {
      const n = randomName(rng);
      firstName = n.firstName;
      lastName = n.lastName;
    }
    const c = makeCoach(rng, {
      id: `${teamId}_${role.id}`, role: role.id,
      quality: clamp(baseQuality + roleAdj + rng.normal(0, 6), 30, 96),
      firstName, lastName, age: rng.i(34, 66), teamId,
    });
    staff[role.id] = c;
  }
  return staff;
}

export function makeFinances(rng, tpl) {
  const market = tpl.market ?? 3;
  return {
    ticketPrice: rng.i(78, 165),
    revenue: { tickets: 0, merchandise: 0, sponsorship: 0, broadcast: 0, league: 0, other: 0 },
    expenses: { players: 0, coaches: 0, stadium: 0, operations: 0, other: 0 },
    cash: rng.i(28_000_000, 140_000_000),
    debt: 0,
    upgrades: [],
    concessions: 1, parking: 1, suites: 1,
  };
}

/* ---------------- team strength ---------------- */

export function teamRating(team) {
  const ratings = unitRatings(team.roster, team.coaches, team.schemes);
  const staff = staffQuality(team.coaches);
  const overall = ratings.overallO * 0.44 + ratings.overallD * 0.44 + staff * 0.12;
  return round(overall, 1);
}

export function teamNeeds(team) {
  const counts = {};
  for (const p of team.roster) counts[p.pos] = (counts[p.pos] || 0) + 1;
  const byPos = {};
  for (const p of team.roster) (byPos[p.pos] ||= []).push(p);
  const needs = [];
  const SPECIAL = ['K', 'P', 'LS'];
  const PREMIUM = ['QB', 'WR', 'CB', 'DE', 'LT'];

  for (const pos of POS_ORDER) {
    const have = byPos[pos] ?? [];
    const target = ROSTER_TARGET[pos] ?? 1;
    const best = have.length ? Math.max(...have.map((p) => p.overall ?? 50)) : 0;
    const depth = have.length;

    let score = 0;
    let reason = null;

    if (depth < target) {
      score += (target - depth) * 0.7;
      reason = 'depth';
    }
    if (!SPECIAL.includes(pos) && best < 75) {
      score += (75 - best) * 0.045;
      reason = reason ?? 'quality';
    }
    if (PREMIUM.includes(pos) && best < 80) {
      score += 0.35;
      reason = reason ?? 'quality';
    }
    if (have.length && avg(have, (p) => p.age) >= 30.5 && best < 87) {
      score += 0.3;
      reason = reason ?? 'age';
    }

    if (score > 0.45 && reason) {
      needs.push({ pos, score: round(score, 2), depth, best, reason });
    }
  }
  return needs.sort((a, b) => b.score - a.score);
}

/* ---------------- roster utilities ---------------- */

export function rosterSalaryTotal(roster) {
  return roster.reduce((s, p) => s + capHitTotal(p.contract), 0);
}

export function rosterAvgAge(roster) {
  return round(avg(roster, (p) => p.age), 1);
}

export function rosterAvgOvr(roster) {
  const starters = roster.filter((p) => p.depth === 1);
  return round(avg(starters, (p) => p.overall ?? 50), 1);
}

export function findOpenJersey(roster, pos, number) {
  return !roster.some((p) => p.jersey === number);
}
