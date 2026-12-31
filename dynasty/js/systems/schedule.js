/* ============================================================
   schedule.js — 17-game, 18-week NFL schedule generation
   ============================================================
   Structure per team:
     - 6 division games (home & away vs 3 division rivals)
     - 4 games vs one intra-conference division (2 home, 2 away)
     - 4 games vs another intra-conference division (2 home, 2 away)
     - 2 games vs same-rank teams in the two remaining conf divisions
       (one home, one away)
     - 1 inter-conference game vs a rotating division, same-rank
   = 6 + 4 + 4 + 2 + 1 = 17
   ============================================================ */

import { CONFERENCES, DIVISIONS } from '../data/teams.js';
import { RNG } from '../core/rng.js';
import { clamp } from '../core/util.js';

const DIV_INDEX = {};
let i = 0;
for (const c of CONFERENCES) for (const d of DIVISIONS) DIV_INDEX[`${c}_${d}`] = i++;

const REGULAR_WEEKS = 18;
export const PRESEASON_WEEKS = 3;

/** The schedule week number of a preseason week (1..3 -> -3..-1). */
export function preseasonGameWeek(preseasonWeek) {
  const pw = clamp(Number(preseasonWeek) || 1, 1, PRESEASON_WEEKS);
  return pw - (PRESEASON_WEEKS + 1);
}

/** Which preseason week a club is on, clamped to the three-game slate. */
export function preseasonWeekFor(league) {
  return clamp(Number(league?.preseasonWeek) || 1, 1, PRESEASON_WEEKS);
}

/**
 * Build three preseason games for every club. Each week is a perfect
 * matching, and no two clubs meet twice in the preseason.
 */
function buildPreseasonGames(teams, rng) {
  const ids = teams.map((t) => t.id);
  if (ids.length < 2) return [];
  const games = [];
  const playedPairs = new Set();
  for (let pw = 1; pw <= PRESEASON_WEEKS; pw++) {
    let pairs = null;
    for (let attempt = 0; attempt < 60 && !pairs; attempt++) {
      const order = rng.shuffle(ids.slice());
      const candidate = [];
      const seen = new Set();
      let ok = true;
      for (let i = 0; i + 1 < order.length; i += 2) {
        const a = order[i];
        const b = order[i + 1];
        const key = [a, b].sort().join('|');
        if (seen.has(key) || (attempt < 50 && playedPairs.has(key))) { ok = false; break; }
        seen.add(key);
        candidate.push([a, b, key]);
      }
      if (ok) pairs = candidate;
    }
    if (!pairs) {
      const order = rng.shuffle(ids.slice());
      pairs = [];
      for (let i = 0; i + 1 < order.length; i += 2) {
        pairs.push([order[i], order[i + 1], [order[i], order[i + 1]].sort().join('|')]);
      }
    }
    for (const [a, b, key] of pairs) {
      playedPairs.add(key);
      const homeFirst = rng.b(0.5);
      games.push({
        week: preseasonGameWeek(pw),
        preseasonWeek: pw,
        preseason: true,
        tag: 'pre',
        home: homeFirst ? a : b,
        away: homeFirst ? b : a,
        result: null,
        completed: false,
      });
    }
  }
  return games;
}

/**
 * Build a full season schedule for the league.
 *
 * Every team plays 17 games:
 *   - 6  division games (home and away against the 3 division rivals)
 *   - 4  against one non-division conference division
 *   - 4  against a second non-division conference division
 *   - 2  against two teams of the remaining conference division
 *   - 1  inter-conference game against the paired division
 *
 * 32 teams  ->  272 regular season games across 18 weeks.
 */
export function buildSchedule(league, rng) {
  const rotate = league.seasonIndex % 4;
  const teams = league.teamOrder.map((id) => league.teams[id]);
  const byDiv = {};
  for (const t of teams) (byDiv[`${t.conf}_${t.div}`] ||= []).push(t);

  // rank within division: last season's finish, else team rating
  const rankOf = {};
  for (const key of Object.keys(byDiv)) {
    const list = byDiv[key].slice();
    if (league.lastStandings?.[key]) {
      const order = league.lastStandings[key];
      list.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
    } else {
      list.sort((a, b) => (b.__strength ?? 0) - (a.__strength ?? 0));
    }
    list.forEach((t, i) => { rankOf[t.id] = i; });
  }

  const games = [];
  const add = (home, away, tag) => games.push({ home: home.id, away: away.id, tag });
  const pairKey = (a, b) => [a, b].sort().join('|');
  const played = new Map();
  const record = (a, b) => {
    const k = pairKey(a, b);
    played.set(k, (played.get(k) ?? 0) + 1);
  };

  /* ---- 1. division games: home and away vs each rival ---- */
  for (const key of Object.keys(byDiv)) {
    const list = byDiv[key];
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        add(list[i], list[j], 'div'); record(list[i].id, list[j].id);
        add(list[j], list[i], 'div'); record(list[j].id, list[i].id);
      }
    }
  }

  /* ---- 2 & 3. conference games ---- */
  for (const conf of CONFERENCES) {
    const ring = [0, 1, 2, 3].map((i) => DIVISIONS[(i + rotate) % 4]);
    const key = (d) => `${conf}_${d}`;

    // full partners: the two neighbours in the ring
    const fullPairs = [];
    for (let i = 0; i < 4; i++) {
      fullPairs.push([ring[i], ring[(i + 1) % 4]]);
    }

    for (const [divA, divB] of fullPairs) {
      const listA = byDiv[key(divA)] ?? [];
      const listB = byDiv[key(divB)] ?? [];
      listA.forEach((ta, ia) => {
        listB.forEach((tb, ib) => {
          if (played.get(pairKey(ta.id, tb.id))) return;
          const homeIsA = (ia + ib) % 2 === 0;
          if (homeIsA) add(ta, tb, 'conf'); else add(tb, ta, 'conf');
          record(ta.id, tb.id);
        });
      });
    }

    // rank partners: opposite divisions in the ring
    const rankPairs = [[ring[0], ring[2]], [ring[1], ring[3]]];
    for (const [divA, divB] of rankPairs) {
      const listA = byDiv[key(divA)] ?? [];
      const listB = byDiv[key(divB)] ?? [];
      listA.forEach((ta, ia) => {
        const i = rankOf[ta.id] ?? ia;
        for (const step of [0, 1]) {
          const tb = listB[(i + step) % listB.length];
          if (!tb) continue;
          if (played.get(pairKey(ta.id, tb.id))) continue;
          const homeIsA = (i + step + rotate) % 2 === 0;
          if (homeIsA) add(ta, tb, 'conf'); else add(tb, ta, 'conf');
          record(ta.id, tb.id);
        }
      });
    }
  }

  /* ---- 4. one inter-conference game, paired by division ---- */
  const confA = CONFERENCES[0], confB = CONFERENCES[1];
  DIVISIONS.forEach((divName, di) => {
    const listA = byDiv[`${confA}_${divName}`] ?? [];
    const listB = byDiv[`${confB}_${DIVISIONS[(di + rotate) % 4]}`] ?? [];
    listA.forEach((ta, ia) => {
      const i = rankOf[ta.id] ?? ia;
      const tb = listB[i] ?? listB[0];
      if (!tb) return;
      if (played.get(pairKey(ta.id, tb.id))) return;
      const homeIsA = (rotate + ia) % 2 === 0;
      if (homeIsA) add(ta, tb, 'inter'); else add(tb, ta, 'inter');
      record(ta.id, tb.id);
    });
  });

  /* ---- 5. safety: complete any shortfall to exactly 17 games ---- */
  const counts = {};
  for (const t of teams) counts[t.id] = 0;
  for (const g of games) { counts[g.home]++; counts[g.away]++; }

  let guard = 0;
  while (guard++ < 200) {
    const short = teams.filter((t) => counts[t.id] < 17).sort((a, b) => counts[a.id] - counts[b.id]);
    if (!short.length) break;
    const ta = short[0];
    const cands = teams
      .filter((t) => t.id !== ta.id && counts[t.id] < 17 &&
        (played.get(pairKey(t.id, ta.id)) ?? 0) < 2)
      .sort((a, b) => {
        const sa = a.conf === ta.conf ? 0 : 1;
        const sb = b.conf === ta.conf ? 0 : 1;
        if (sa !== sb) return sa - sb;
        return counts[a.id] - counts[b.id];
      });
    if (!cands.length) break;
    const tb = cands[0];
    add(ta, tb, 'extra');
    record(ta.id, tb.id);
    counts[ta.id]++; counts[tb.id]++;
  }

  /* ---- 6. assign weeks ---- */
  const scheduled = assignWeeks(games, teams, rng);

  const regular = scheduled.map((g) => ({
    week: g.week,
    home: g.home,
    away: g.away,
    tag: g.tag,
    result: null,
    completed: false,
  }));
  const preseason = buildPreseasonGames(teams, rng);
  return preseason.concat(regular);
}

/**
 * Assign each game to a week so that no team plays twice in a week and every
 * team plays exactly 17 of the 18 weeks.
 *
 * The matchup list is decomposed into 17 perfect matchings ("rounds"), which
 * are then mapped onto 18 weeks. Sixteen rounds fill sixteen weeks and the
 * final round is split across the remaining two, giving every team exactly
 * one bye week.
 */
function assignWeeks(games, teams, rng) {
  const ids = teams.map((t) => t.id);
  const n = ids.length;

  // adjacency: opponent -> number of games against them
  const base = {};
  for (const id of ids) base[id] = new Map();
  for (const g of games) {
    base[g.home].set(g.away, (base[g.home].get(g.away) ?? 0) + 1);
    base[g.away].set(g.home, (base[g.away].get(g.home) ?? 0) + 1);
  }

  const remainingCount = (adj, id) => {
    let c = 0;
    for (const [, v] of adj[id]) if (v > 0) c++;
    return c;
  };

  let rounds = null;
  for (let attempt = 0; attempt < 60 && !rounds; attempt++) {
    const adj = {};
    for (const id of ids) adj[id] = new Map(base[id]);
    rounds = decompose(adj, ids, rng, n);
  }

  if (!rounds) return fallbackWeeks(games, ids, rng);

  // build a pool of games per pairing so each round gets a real game
  const pool = new Map();
  for (const g of games) {
    const k = [g.home, g.away].sort().join('|');
    if (!pool.has(k)) pool.set(k, []);
    pool.get(k).push(g);
  }

  const roundGames = rounds.map((pairs) => {
    const out = [];
    for (const [a, b] of pairs) {
      const k = [a, b].sort().join('|');
      const list = pool.get(k);
      if (!list || !list.length) continue;
      // prefer a game with the home side matching
      let idx = list.findIndex((g) => g.home === a);
      if (idx < 0) idx = 0;
      out.push(list.splice(idx, 1)[0]);
    }
    return out;
  });

  // choose the two weeks that will host the split round (staggered byes)
  const weeks = [];
  for (let w = 1; w <= REGULAR_WEEKS; w++) weeks.push(w);
  const splitCandidates = weeks.filter((w) => w >= 4 && w <= 15);
  const splitWeeks = rng.shuffle(splitCandidates.slice()).slice(0, 2).sort((a, b) => a - b);
  const fullWeeks = weeks.filter((w) => !splitWeeks.includes(w));

  const out = [];
  const decomposable = roundGames.slice(0, 16);
  const last = roundGames[16] ?? [];

  decomposable.forEach((list, i) => {
    const w = fullWeeks[i];
    if (w == null) return;
    for (const g of list) out.push({ ...g, week: w });
  });

  // split the final round across the two light weeks
  last.forEach((g, i) => {
    const w = i % 2 === 0 ? splitWeeks[0] : splitWeeks[1];
    out.push({ ...g, week: w });
  });

  // safety: anything left in the pool (should be empty) goes to the lightest week
  const leftovers = [];
  for (const list of pool.values()) leftovers.push(...list);
  for (const g of leftovers) {
    let best = 1;
    let bestCount = Infinity;
    for (const w of weeks) {
      const c = out.filter((x) => x.week === w).length;
      if (c < bestCount) { bestCount = c; best = w; }
    }
    out.push({ ...g, week: best });
  }

  return out;
}

/** Decompose the matchup multigraph into 17 perfect matchings. */
function decompose(adj, ids, rng, n) {
  const count = (id) => {
    let c = 0;
    for (const [, v] of adj[id]) if (v > 0) c++;
    return c;
  };

  const rounds = [];
  const roundsNeeded = n === 32 ? 17 : Math.max(1, Math.floor((n - 2) / 2) + 1);

  for (let r = 0; r < roundsNeeded; r++) {
    let matched = null;

    for (let attempt = 0; attempt < 160 && !matched; attempt++) {
      const order = rng.shuffle(ids.slice());
      const used = new Set();
      const pairs = [];
      let ok = true;

      for (const t of order) {
        if (used.has(t)) continue;
        const cands = [];
        for (const [u, c] of adj[t]) {
          if (c > 0 && !used.has(u)) cands.push(u);
        }
        if (!cands.length) { ok = false; break; }
        // match the most constrained opponent first
        cands.sort((a, b) => {
          const da = count(a), db = count(b);
          if (da !== db) return da - db;
          return rng.f(0, 1) - 0.5;
        });
        const u = cands[0];
        used.add(t); used.add(u);
        pairs.push([t, u]);
      }

      if (ok && pairs.length === n / 2) matched = pairs;
    }

    if (!matched) return null;
    for (const [a, b] of matched) {
      adj[a].set(b, (adj[a].get(b) ?? 0) - 1);
      adj[b].set(a, (adj[b].get(a) ?? 0) - 1);
    }
    rounds.push(matched);
  }

  return rounds;
}

/** Last-resort placement: greedy by week load, then repair. */
function fallbackWeeks(games, ids, rng) {
  const weekGames = Array.from({ length: REGULAR_WEEKS + 1 }, () => []);
  const teamWeeks = {};
  for (const id of ids) teamWeeks[id] = new Set();

  const place = (g, w) => {
    weekGames[w].push(g);
    teamWeeks[g.home].add(w);
    teamWeeks[g.away].add(w);
  };
  const unplace = (g, w) => {
    const i = weekGames[w].indexOf(g);
    if (i >= 0) weekGames[w].splice(i, 1);
    teamWeeks[g.home].delete(w);
    teamWeeks[g.away].delete(w);
  };

  const pending = games.slice();
  let guard = 0;
  while (pending.length && guard++ < 10000) {
    const g = pending.shift();
    let target = 0;
    let bestCount = Infinity;
    for (let w = 1; w <= REGULAR_WEEKS; w++) {
      if (teamWeeks[g.home].has(w) || teamWeeks[g.away].has(w)) continue;
      const c = weekGames[w].length;
      if (c < bestCount) { bestCount = c; target = w; }
    }
    if (target) place(g, target);
    else pending.push(g);
  }

  const out = [];
  for (let w = 1; w <= REGULAR_WEEKS; w++) {
    for (const g of weekGames[w]) out.push({ ...g, week: w });
  }
  return out;
}

/** Games for a week */
export function gamesForWeek(schedule, week) {
  return schedule.filter((g) => g.week === week);
}

/** Remaining games for a team */
export function teamSchedule(schedule, teamId) {
  return schedule.filter((g) => g.home === teamId || g.away === teamId);
}

/** Verify the regular schedule is legal: 17 games each, no double-booking. */
export function validateSchedule(schedule, teamIds) {
  const issues = [];
  const counts = {};
  const weekSeen = {};
  for (const id of teamIds) counts[id] = 0;
  for (const g of schedule) {
    if (g.preseason) continue;
    if (!(g.week >= 1 && g.week <= REGULAR_WEEKS)) issues.push(`bad week ${g.week}`);
    if (g.home === g.away) issues.push(`self game ${g.home}`);
    const k = `${g.week}_${g.home}`;
    if (weekSeen[k]) issues.push(`${g.home} twice in week ${g.week}`);
    weekSeen[k] = true;
    const k2 = `${g.week}_${g.away}`;
    if (weekSeen[k2]) issues.push(`${g.away} twice in week ${g.week}`);
    weekSeen[k2] = true;
    counts[g.home] = (counts[g.home] ?? 0) + 1;
    counts[g.away] = (counts[g.away] ?? 0) + 1;
  }
  for (const id of teamIds) {
    if (counts[id] !== 17) issues.push(`${id} has ${counts[id]} games`);
  }
  return { ok: issues.length === 0, issues, counts };
}
