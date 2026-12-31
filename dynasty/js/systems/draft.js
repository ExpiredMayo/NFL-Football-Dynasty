/* ============================================================
   draft.js — prospect generation, scouting, the 7-round draft
   ============================================================ */

import { RNG } from '../core/rng.js';
import { clamp, round, uid, avg } from '../core/util.js';
import { FIRST_NAMES, LAST_NAMES, COLLEGES } from '../data/names.js';
import { POS_ORDER, POSITIONS, ROSTER_TARGET, attrsFor, schemaKey } from '../data/positions.js';
import { makePlayer, calcOverall, JERSEY_POOL } from '../core/player.js';
import { playerValue, playerTradePoints } from '../core/player.js';
import { CONFERENCES, DIVISIONS } from '../data/teams.js';

/** Number of prospects in a class */
export const CLASS_SIZE = 260;
export const ROUNDS = 7;
/** How many drafts ahead clubs may trade picks for. */
export const PICK_YEARS = 3;

/** The first draft year a club can trade picks for: the next draft. */
export function picksStartYear(league) {
  return league?.draft?.year ?? (league?.seasonYear ?? 2026) + 1;
}

/** Prospect positional distribution across the draft class */
const CLASS_DISTRIBUTION = {
  QB: 14, RB: 22, FB: 5, WR: 34, TE: 16,
  LT: 12, LG: 11, C: 9, RG: 11, RT: 12,
  DE: 22, DT: 18, OLB: 20, ILB: 14, CB: 30, FS: 10, SS: 10,
  K: 5, P: 4, LS: 3,
};

/** Scouting grade letters from an accuracy percentage */
export function scoutGrade(confidence) {
  if (confidence >= 0.93) return 'A';
  if (confidence >= 0.78) return 'B';
  if (confidence >= 0.58) return 'C';
  if (confidence >= 0.34) return 'D';
  return '—';
}

/** Generates a full draft class. */
export function generateDraftClass(rng, year, size = CLASS_SIZE) {
  const prospects = [];
  const usedJerseys = new Set();
  let idx = 0;

  // distribution, then sort by projected overall descending to assign draft ranks
  const positions = [];
  for (const pos of Object.keys(CLASS_DISTRIBUTION)) {
    const n = CLASS_DISTRIBUTION[pos];
    for (let i = 0; i < n; i++) positions.push(pos);
  }
  while (positions.length < size) positions.push(rng.pick(['WR', 'CB', 'DE', 'RB', 'DT', 'OLB']));
  // spread positions so elite talent is not clustered at one position
  rng.shuffle(positions);

  // talent tiers: a few elite, many average, plenty of late-round
  for (let i = 0; i < size; i++) {
    const pos = positions[i];
    const tier = i / size; // 0 = best prospect
    let target;
    if (tier < 0.015) target = rng.f(80, 86);        // generational
    else if (tier < 0.06) target = rng.f(76, 83);
    else if (tier < 0.16) target = rng.f(72, 79);
    else if (tier < 0.38) target = rng.f(67, 74);
    else if (tier < 0.68) target = rng.f(62, 69);
    else target = rng.f(56, 64);

    // positional value affects where the best go
    const posMult = { QB: 1.02, LT: 1.0, CB: 1.0, DE: 1.0, WR: 0.99, RB: 0.96, TE: 0.97, K: 1.0, P: 1.0, LS: 1.0 }[pos] ?? 0.98;
    target = clamp(target * posMult, 52, 88);

    const age = rng.i(21, 23);
    const { firstName, lastName } = { firstName: rng.pick(FIRST_NAMES), lastName: rng.pick(LAST_NAMES) };
    const p = makePlayer(rng, {
      id: `prospect_${year}_${idx++}`,
      pos, targetOvr: Math.round(target), age, experience: 0,
      firstName, lastName, college: rng.pick(COLLEGES),
      potentialBoost: Math.round(rng.f(4, 20)),
    });
    p.overall = calcOverall(p);
    // remaining headroom above the current grade
    p.potential = clamp(Math.round(p.overall + rng.f(2, 18)), p.overall, 98);
    p.jersey = rng.i(1, 99);

    // projected draft slot: based on overall + potential blend
    p.projection = clamp(p.overall * 0.78 + p.potential * 0.22, 45, 98);

    // scouting: starts unknown, revealed slowly
    p.scouting = {
      confidence: 0,
      // true values hidden until scouted
      revealed: false,
      breakdown: null,
    };
    p.draftYear = year;
    p.draftRound = null;
    p.draftPick = null;
    p.prospect = true;

    prospects.push(p);
  }

  // sort by projection and assign a consensus rank
  prospects.sort((a, b) => b.projection - a.projection);
  prospects.forEach((p, i) => {
    p.rank = i + 1;
    p.grade = scoutGrade(0);
  });

  return prospects;
}

/* ---------------- scouting ---------------- */

/**
 * Scout a prospect, increasing confidence. Returns updated prospect.
 * accuracy is the scouting department rating 0-99.
 */
export function scoutProspect(rng, prospect, accuracy, effort = 1) {
  const base = clamp((accuracy - 40) / 160, 0.05, 0.55);
  const gain = clamp(base * effort * rng.f(0.7, 1.4), 0.02, 0.6);
  const conf = clamp((prospect.scouting?.confidence ?? 0) + gain, 0, 1);

  // build a revealed report at the new confidence
  const report = buildScoutReport(rng, prospect, conf);
  return {
    ...prospect,
    scouting: { confidence: conf, revealed: conf >= 0.34, breakdown: report },
    grade: scoutGrade(conf),
  };
}

function buildScoutReport(rng, p, conf) {
  const err = (1 - conf);
  const range = (v) => {
    const jitter = Math.round(err * 18);
    return { min: clamp(v - jitter, 20, 99), max: clamp(v + jitter, 20, 99) };
  };
  const ovr = p.overall;
  const pot = p.potential;
  const attrs = attrsFor(p.pos);
  const keys = attrs.map((x) => x[0]);
  const strengths = keys
    .map((k) => ({ k, v: p.attrs[k] ?? 0 }))
    .sort((a, b) => b.v - a.v)
    .slice(0, 3);
  const weaknesses = keys
    .map((k) => ({ k, v: p.attrs[k] ?? 0 }))
    .sort((a, b) => a.v - b.v)
    .slice(0, 3);

  return {
    overallRange: range(ovr),
    potentialRange: range(pot),
    overallKnown: ovr,
    potentialKnown: pot,
    strengths: conf > 0.3 ? strengths : [],
    weaknesses: conf > 0.45 ? weaknesses : [],
    devTrait: conf > 0.55 ? (p.devTraitHidden ? 'hidden' : p.devTrait) : null,
    personality: conf > 0.65 ? p.personality : null,
    bustRisk: conf > 0.75 ? clamp((86 - pot) / 60, 0, 1) : null,
    confidence: conf,
  };
}

/** Auto-scout the whole class by a team's scouting quality. */
export function autoScoutClass(rng, prospects, accuracy, perProspectPasses = 1) {
  return prospects.map((p) => {
    let cur = p;
    for (let i = 0; i < perProspectPasses; i++) {
      if (cur.scouting?.confidence >= 1) break;
      cur = scoutProspect(rng, cur, accuracy, 1);
    }
    return cur;
  });
}

/* ---------------- draft order ---------------- */

/**
 * Build the draft order for a season: worst record first.
 * Before any game is played, last season's finish sets the order.
 */
export function buildDraftOrder(league) {
  const teams = league.teamOrder.map((id) => league.teams[id]);
  const played = teams.some((t) => (t.record.w + t.record.l + t.record.t) > 0);

  const rank = (t) => {
    if (played) {
      const g = t.record.w + t.record.l + t.record.t;
      return g ? (t.record.w + t.record.t * 0.5) / g : 0.5;
    }
    return t.__prevWinPct ?? 0.5;
  };
  const diff = (t) => (t.record.pf ?? 0) - (t.record.pa ?? 0);

  return teams.slice().sort((a, b) => {
    const pa = rank(a), pb = rank(b);
    if (Math.abs(pa - pb) > 0.0001) return pa - pb; // worse record drafts first
    const da = diff(a), db = diff(b);
    if (da !== db) return da - db;
    return a.id.localeCompare(b.id);
  }).map((t) => t.id);
}

/** The pick number a slot owns in a given round: snake order. */
export function pickNumberForSlot(slot, round, teamCount = 32) {
  return round % 2 === 0 ? teamCount + 1 - slot : slot;
}

export function draftOrderForRound(order, round) {
  return round % 2 === 0 ? order.slice().reverse() : order.slice();
}

/**
 * Hand every club its own seven picks for each of the next three drafts, at
 * the slot its projected finish earns. Called when a draft ends, so the new
 * season opens with a full set of picks in every clubhouse.
 */
export function resetDraftPicks(league, startYear = null) {
  const firstYear = startYear ?? picksStartYear(league);
  const order = buildDraftOrder(league);
  const slot = new Map(order.map((id, i) => [id, i + 1]));
  const teamCount = order.length;

  for (const id of league.teamOrder) {
    const team = league.teams[id];
    const picks = [];
    const ownSlot = slot.get(id) ?? 1;
    for (let y = firstYear; y < firstYear + PICK_YEARS; y++) {
      for (let r = 1; r <= ROUNDS; r++) {
        picks.push({
          year: y, round: r, pick: pickNumberForSlot(ownSlot, r, teamCount),
          originalTeamId: id, teamId: id,
        });
      }
    }
    team.draftPicks = picks;
  }
}

/**
 * Refresh the slot each pick projects to without touching who owns it, so a
 * traded pick stays in its new clubhouse and every club shows its full set of
 * picks for the next three drafts all season. Saves from before picks existed
 * get theirs, and picks for past drafts are cleared away.
 */
export function assignDraftPicks(league, startYear = null) {
  const currentYear = startYear ?? picksStartYear(league);
  const order = buildDraftOrder(league);
  const slot = new Map(order.map((id, i) => [id, i + 1]));
  const teams = league.teamOrder.map((id) => league.teams[id]).filter(Boolean);
  const teamCount = teams.length;
  const teamIds = new Set(teams.map((t) => t.id));
  const lastYear = currentYear + PICK_YEARS - 1;

  // who owns each pick slot, carried over from the clubhouses
  const owners = new Map();
  for (const team of teams) {
    for (const p of team.draftPicks ?? []) {
      if (!p || !(p.round >= 1 && p.round <= ROUNDS)) continue;
      const year = Number(p.year) || currentYear;
      if (year < currentYear || year > lastYear) continue;
      const orig = p.originalTeamId && teamIds.has(p.originalTeamId) ? p.originalTeamId : team.id;
      owners.set(`${year}:${p.round}:${orig}`, team.id);
    }
  }

  const out = new Map(teams.map((t) => [t.id, []]));
  for (let y = currentYear; y <= lastYear; y++) {
    for (const origId of league.teamOrder) {
      if (!teamIds.has(origId)) continue;
      const ownSlot = slot.get(origId) ?? 1;
      for (let r = 1; r <= ROUNDS; r++) {
        const ownerId = owners.get(`${y}:${r}:${origId}`) ?? origId;
        const owner = teamIds.has(ownerId) ? ownerId : origId;
        out.get(owner)?.push({
          year: y, round: r, pick: pickNumberForSlot(ownSlot, r, teamCount),
          originalTeamId: origId, teamId: owner,
        });
      }
    }
  }

  for (const team of teams) {
    const picks = out.get(team.id) ?? [];
    picks.sort((a, b) => a.year - b.year || a.round - b.round || a.pick - b.pick);
    team.draftPicks = picks;
  }
}

/** Every pick in the league for a draft year, for draft day. */
export function allPicks(league, year = null) {
  const targetYear = year ?? picksStartYear(league);
  const out = [];
  for (let r = 1; r <= ROUNDS; r++) {
    const round = [];
    for (const id of league.teamOrder) {
      for (const p of league.teams[id].draftPicks ?? []) {
        if (p.round !== r) continue;
        const pickYear = Number(p.year) || targetYear;
        if (pickYear !== targetYear) continue;
        round.push({
          year: pickYear, round: r, pick: p.pick ?? 1,
          teamId: id, originalTeamId: p.originalTeamId,
        });
      }
    }
    round.sort((a, b) => a.pick - b.pick);
    out.push(...round);
  }
  return out;
}

/* ---------------- AI draft evaluation ---------------- */

const PREMIUM_DRAFT_POS = new Set(['QB', 'LT', 'RT', 'DE', 'CB', 'WR']);
const SPECIAL_DRAFT_POS = new Set(['K', 'P', 'LS']);

/** Positional value tilted toward the positions that move the needle early. */
function positionalDraftBonus(pos, round) {
  if (pos === 'QB') return round <= 2 ? 2.0 : round <= 4 ? 1.0 : 0.3;
  if (pos === 'LT' || pos === 'RT') return 1.0;
  if (pos === 'DE' || pos === 'CB') return 0.9;
  if (pos === 'WR') return 0.7;
  if (pos === 'DT' || pos === 'OLB') return 0.35;
  if (pos === 'ILB' || pos === 'C' || pos === 'LG' || pos === 'RG') return 0.15;
  if (pos === 'RB' || pos === 'TE' || pos === 'FS' || pos === 'SS') return 0;
  if (pos === 'FB') return -0.8;
  if (SPECIAL_DRAFT_POS.has(pos)) return -1.2;
  return 0;
}

/** How much a team values a prospect. */
export function prospectValue(p, team, round, rng) {
  const trueOvr = p.overall ?? 50;
  const truePot = p.potential ?? trueOvr;
  const entry = team?.scouting?.board?.[p.id];
  let ovr;
  let pot;
  if (entry) {
    // AI clubs work mostly off their own board, blended with the true tape
    // so a weak scouting roll does not send a first-round pick off a cliff.
    const boardOvr = (entry.ovrMin + entry.ovrMax) / 2;
    const boardPot = Math.max(boardOvr, (entry.potMin + entry.potMax) / 2);
    ovr = trueOvr * 0.64 + boardOvr * 0.36;
    pot = truePot * 0.64 + boardPot * 0.36;
  } else {
    ovr = clamp(trueOvr + rng.normal(0, 3.0), 20, 99);
    pot = clamp(truePot + rng.normal(0, 4.0), ovr, 99);
  }

  const need = teamNeedsScore(team, p.pos);

  // philosophy: draft & develop loves potential, win-now wants ready players
  const phil = team?.philosophy;
  let potWeight = 0.36;
  if (phil === 'draft_guru') potWeight = 0.56;
  else if (phil === 'rebuild') potWeight = 0.48;
  else if (phil === 'win_now') potWeight = 0.22;
  else if (phil === 'veteran') potWeight = 0.24;
  else if (phil === 'value') potWeight = 0.42;
  else if (phil === 'qb_first') potWeight = 0.3;

  const combined = ovr * (1 - potWeight) + pot * potWeight;
  const needWeight = round === 1 ? 1.5 : round <= 3 ? 2.1 : round <= 5 ? 2.7 : 2.3;
  return combined + need * needWeight + positionalDraftBonus(p.pos, round);
}

export function teamNeedsScore(team, pos) {
  const roster = team?.roster ?? [];
  const have = roster.filter((p) => p.pos === pos);
  const target = ROSTER_TARGET[pos] ?? 1;
  const best = have.length ? Math.max(...have.map((p) => p.overall ?? 50)) : 0;
  const avgAge = have.length ? avg(have, (p) => p.age ?? 26) : 25;
  let score = 0;
  if (have.length < target) score += Math.min(1.4, (target - have.length) * 0.7);
  const starterBar = PREMIUM_DRAFT_POS.has(pos) ? 84 : 79;
  if (best < starterBar) score += Math.min(1.25, (starterBar - best) / 16);
  if (best < 75) score += 0.5;
  if (have.length && avgAge >= 30) score += 0.4;
  else if (have.some((p) => (p.overall ?? 0) >= 85 && (p.age ?? 99) <= 29)) {
    // a young established starter makes the position less urgent
    score *= 0.6;
  }
  if (have.length >= target + 1) score -= Math.min(1.2, (have.length - target) * 0.35);
  return clamp(score, -1.2, 3.2);
}

/** Choose the best available for an AI team. */
export function aiPick(rng, prospects, team, round, pickNumber, philosophyBias = 0) {
  if (!prospects.length) return null;
  const roster = team?.roster ?? [];
  const qbs = roster.filter((p) => p.pos === 'QB')
    .sort((a, b) => (b.overall ?? 0) - (a.overall ?? 0));
  const qbStarter = qbs[0] ?? null;
  const qbSettled = !!qbStarter && (qbStarter.overall ?? 0) >= 84 && (qbStarter.age ?? 99) <= 29;
  const counts = {};
  for (const p of roster) counts[p.pos] = (counts[p.pos] ?? 0) + 1;

  const scored = prospects.map((p) => {
    let v = prospectValue(p, team, round, rng);
    v += rng.normal(0, 0.85) + (philosophyBias ?? 0);
    if (SPECIAL_DRAFT_POS.has(p.pos)) {
      if (round <= 3) v -= 28;
      else if (round <= 5) v -= 14;
      else if (round === 6) v -= 4;
    }
    if (p.pos === 'QB') {
      if (round === 1) v += qbSettled ? -1.2 : 2.6;
      else if (round > 2 && qbSettled) v -= 4.0;
    }
    const target = ROSTER_TARGET[p.pos] ?? 1;
    const have = counts[p.pos] ?? 0;
    if (have > target + 1) v -= (have - target - 1) * 1.1;
    return { p, v };
  });
  scored.sort((a, b) => b.v - a.v);
  return scored[0]?.p ?? null;
}

/* ---------------- pick values (chart) ---------------- */

/**
 * Jimmy-Johnson-style pick value chart, normalized to 0-3000.
 * Value falls steeply with pick number.
 */
export function pickValue(round, pick) {
  // overall pick number relative to a 32-team league
  const overall = (round - 1) * 32 + pick;
  if (round === 1) {
    const table = [3000, 2600, 2200, 1800, 1700, 1600, 1500, 1400, 1350, 1300, 1250, 1200,
      1150, 1100, 1050, 1000, 950, 900, 875, 850, 800, 780, 760, 740, 720, 700, 680, 660, 640, 620, 600, 580];
    return table[pick - 1] ?? 580;
  }
  if (round === 2) {
    const table = [580, 550, 530, 510, 490, 470, 450, 440, 430, 420, 410, 400,
      390, 380, 370, 360, 350, 340, 330, 320, 315, 310, 305, 300, 295, 290, 285, 280, 275, 270, 265, 260];
    return table[pick - 1] ?? 260;
  }
  if (round === 3) return Math.max(80, 260 - (pick - 1) * 6);
  if (round === 4) return Math.max(50, 90 - (pick - 1) * 1.5);
  if (round === 5) return Math.max(20, 44 - (pick - 1) * 0.9);
  if (round === 6) return Math.max(8, 20 - (pick - 1) * 0.4);
  if (round === 7) return Math.max(1, 8 - (pick - 1) * 0.2);
  return 1;
}

/** Label for a pick: "Round 3, Pick 12" */
export function pickLabel(round, pick) {
  return `R${round}P${pick}`;
}

export function pickName(round, pick) {
  return `${round}.${String(pick).padStart(2, '0')}`;
}

/* ---------------- draft execution ---------------- */

/**
 * Begin the draft for a league.
 * The pick order comes from the picks each club holds, so traded picks move
 * with the club that owns them.
 */
export function startDraft(league, rng) {
  // refresh every slot for the finishing order before the first pick
  assignDraftPicks(league);
  const draftYear = league.draftClassInfo?.classYear ?? league.seasonYear + 1;
  const order = buildDraftOrder(league);
  const picks = allPicks(league, draftYear).map((p) => ({
    ...p,
    playerId: null,
    prospectId: null,
    traded: p.originalTeamId !== p.teamId,
  }));

  return {
    year: draftYear,
    seasonIndex: league.seasonIndex,
    prospects: league.draftClass ?? [],
    picks,
    order,
    round: 1,
    index: 0,
    complete: false,
    results: [],
    board: {},
    grades: {},
    startedAt: Date.now(),
  };
}

/** Current pick in a draft */
export function currentPick(draft) {
  if (!draft || draft.complete) return null;
  return draft.picks[draft.index] ?? null;
}

/**
 * Make a selection. Returns the updated draft plus the selected prospect.
 */
export function makeSelection(draft, prospect) {
  const pick = currentPick(draft);
  if (!pick || !prospect) return { draft, prospect: null };
  const picks = draft.picks.slice();
  picks[draft.index] = { ...pick, prospectId: prospect.id, playerId: prospect.id };

  const sel = {
    ...prospect,
    draftRound: pick.round,
    draftPick: pick.pick,
    draftTeamId: pick.teamId,
    draftYear: draft.year,
  };
  const results = draft.results.concat([{
    round: pick.round, pick: pick.pick, teamId: pick.teamId,
    prospectId: prospect.id, name: `${prospect.firstName} ${prospect.lastName}`,
    pos: prospect.pos, overall: prospect.overall, potential: prospect.potential,
  }]);
  const prospects = draft.prospects.filter((p) => p.id !== prospect.id);
  const index = draft.index + 1;
  const complete = index >= picks.length;
  const nextPick = complete ? null : picks[index];

  return {
    draft: {
      ...draft, picks, prospects, index, complete, results,
      round: nextPick ? nextPick.round : draft.round,
    },
    prospect: sel,
  };
}

/** Skip the current pick (team forfeits). */
export function skipPick(draft) {
  const pick = currentPick(draft);
  if (!pick) return draft;
  const picks = draft.picks.slice();
  picks[draft.index] = { ...pick, skipped: true };
  const index = draft.index + 1;
  return { ...draft, picks, index, complete: index >= picks.length };
}

/* ---------------- draft grades ---------------- */

/** Grade a completed draft class for a team. */
export function gradeDraft(draft, teamId) {
  const sel = draft.results.filter((r) => r.teamId === teamId);
  if (!sel.length) return { letter: '—', score: 0, picks: 0, summary: 'No selections' };
  let score = 0;
  for (const s of sel) {
    const pot = s.potential ?? s.overall ?? 50;
    const ovr = s.overall ?? 50;
    const rd = s.round;
    const expected = { 1: 79, 2: 75, 3: 72, 4: 69, 5: 66, 6: 64, 7: 61 }[rd] ?? 60;
    const delta = (ovr * 0.55 + pot * 0.45) - expected;
    score += delta * (rd === 1 ? 2.2 : rd === 2 ? 1.6 : rd === 3 ? 1.2 : 0.8);
  }
  score = score / Math.max(1, sel.length);
  let letter;
  if (score > 9) letter = 'A+';
  else if (score > 6) letter = 'A';
  else if (score > 3) letter = 'B+';
  else if (score > 0.5) letter = 'B';
  else if (score > -2) letter = 'C+';
  else if (score > -4.5) letter = 'C';
  else if (score > -7) letter = 'D';
  else letter = 'F';
  return { letter, score: round(score, 1), picks: sel.length, summary: `${sel.length} selections` };
}

/** Rookie contract for a draft selection */
export function rookieDeal(round, pick, cap) {
  const overall = (round - 1) * 32 + pick;
  const years = round === 1 ? 5 : 4;
  let aav;
  if (round === 1) aav = 9_800_000 * Math.pow(0.945, pick - 1);
  else if (round === 2) aav = 2_100_000 * Math.pow(0.965, pick - 1);
  else if (round === 3) aav = 1_250_000 * Math.pow(0.972, pick - 1);
  else if (round === 4) aav = 1_050_000 * Math.pow(0.978, pick - 1);
  else if (round === 5) aav = 950_000 * Math.pow(0.983, pick - 1);
  else if (round === 6) aav = 880_000 * Math.pow(0.987, pick - 1);
  else aav = 810_000 * Math.pow(0.99, pick - 1);
  aav = Math.max(795_000, Math.round(aav / 1000) * 1000);
  return {
    years, salary: aav,
    bonus: Math.round(aav * years * (round === 1 ? 0.5 : 0.12)),
    guaranteed: Math.round(aav * years * (round === 1 ? 0.95 : 0.2)),
  };
}
