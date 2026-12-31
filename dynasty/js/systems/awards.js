/* ============================================================
   awards.js — end of season awards, All-Pro, Hall of Fame
   ============================================================ */

import { RNG } from '../core/rng.js';
import { clamp, round, avg, sortBy, uid } from '../core/util.js';
import { calcOverall } from '../core/player.js';
import { teamRating } from '../core/roster.js';

export const AWARDS = [
  { id: 'MVP',      label: 'Most Valuable Player', short: 'MVP' },
  { id: 'OPOY',     label: 'Offensive Player of the Year', short: 'OPOY' },
  { id: 'DPOY',     label: 'Defensive Player of the Year', short: 'DPOY' },
  { id: 'OROY',     label: 'Offensive Rookie of the Year', short: 'OROY' },
  { id: 'DROY',     label: 'Defensive Rookie of the Year', short: 'DROY' },
  { id: 'COY',      label: 'Coach of the Year', short: 'COY' },
  { id: 'CPOY',     label: 'Comeback Player of the Year', short: 'CPOY' },
  { id: 'SBMVP',    label: 'Super Bowl Most Valuable Player', short: 'SBMVP' },
];

const OFF_POS = ['QB', 'RB', 'FB', 'WR', 'TE', 'LT', 'LG', 'C', 'RG', 'RT'];
const DEF_POS = ['DE', 'DT', 'OLB', 'ILB', 'CB', 'FS', 'SS'];

/** Aggregate a team's full season stats into one object. */
export function seasonTeamTotals(league) {
  const out = {};
  for (const id of league.teamOrder) {
    const t = league.teams[id];
    const totals = {};
    const counts = {};
    for (const g of league.schedule) {
      if (g.result == null) continue;
      // results stored on team.seasonStats via stats aggregation
    }
    out[id] = totals;
  }
  return out;
}

/** Compute award winners from the season's aggregate player stats. */
export function computeAwards(rng, league, seasonIndex) {
  const all = [];
  for (const id of league.teamOrder) {
    const team = league.teams[id];
    for (const p of team.roster) {
      // the season just played, not last year's aggregate
      const s = p.seasonStats ?? {};
      all.push({ player: p, team, stats: s });
    }
  }
  if (!all.length) return [];

  const scoreOff = (x) => {
    const s = x.stats;
    const n = (k) => s[k] ?? 0;
    let v = 0;
    if (x.player.pos === 'QB') v = n('passYds') * 0.10 + n('passTD') * 4.2 - n('passInt') * 3.2 + n('rushYds') * 0.1;
    else if (x.player.pos === 'RB' || x.player.pos === 'FB') v = n('rushYds') * 0.14 + n('rushTD') * 6 + n('recYds') * 0.08;
    else if (x.player.pos === 'WR' || x.player.pos === 'TE') v = n('recYds') * 0.14 + n('recTD') * 6 + n('rec') * 0.3;
    else v = n('games') * 0.2;
    // team success matters
    const wp = (x.team.record.w + x.team.record.t * 0.5) / Math.max(1, x.team.record.w + x.team.record.l + x.team.record.t);
    return v * (0.85 + wp * 0.35);
  };

  const scoreDef = (x) => {
    const s = x.stats;
    const n = (k) => s[k] ?? 0;
    const wp = (x.team.record.w + x.team.record.t * 0.5) / Math.max(1, x.team.record.w + x.team.record.l + x.team.record.t);
    const v = n('defSacks') * 9 + n('ints') * 12 + n('tackles') * 0.55 + n('ff') * 6
      + n('fr') * 4 + n('pd') * 3 + n('defTD') * 12;
    return v * (0.85 + wp * 0.35);
  };

  const off = all.filter((x) => OFF_POS.includes(x.player.pos));
  const def = all.filter((x) => DEF_POS.includes(x.player.pos));

  const mvpPool = all.filter((x) => x.player.pos !== 'K' && x.player.pos !== 'P' && x.player.pos !== 'LS');
  const mvp = sortBy(mvpPool, (x) => scoreOff(x) + scoreDef(x) * 0.35)[0];

  const used = new Set();
  if (mvp) used.add(mvp.player.id);
  const pick = (list, scorer) => list.find((x) => !used.has(x.player.id));

  const opoyTop = sortBy(off, scoreOff);
  const opoy = pick(opoyTop, scoreOff) ?? opoyTop[0];
  if (opoy) used.add(opoy.player.id);

  const dpoyTop = sortBy(def, scoreDef);
  const dpoy = pick(dpoyTop, scoreDef) ?? dpoyTop[0];
  if (dpoy) used.add(dpoy.player.id);

  const oroyTop = sortBy(off.filter((x) => (x.player.experience ?? 1) === 0), scoreOff);
  const oroy = pick(oroyTop, scoreOff) ?? oroyTop[0];
  if (oroy) used.add(oroy.player.id);

  const droyTop = sortBy(def.filter((x) => (x.player.experience ?? 1) === 0), scoreDef);
  const droy = pick(droyTop, scoreDef) ?? droyTop[0];
  if (droy) used.add(droy.player.id);

  const coy = sortBy(league.teamOrder.map((id) => league.teams[id]), (t) => {
    const g = t.record.w + t.record.l + t.record.t;
    const wp = g ? (t.record.w + t.record.t * 0.5) / g : 0;
    const talent = teamRating(t);
    // exceeding expectations is what wins COY
    return wp * 100 - talent * 0.55;
  })[0];

  const cpoy = sortBy(all.filter((x) => x.player.comback === true),
    (x) => scoreOff(x) + scoreDef(x))[0] ?? null;

  const awards = [];
  const push = (id, entry, team) => {
    const unit = entry ?? (team ? { team, player: null, stats: null } : null);
    if (!unit) return;
    const player = unit.player ?? null;
    awards.push({
      id,
      playerId: player?.id ?? null,
      playerName: player ? `${player.firstName} ${player.lastName}` : (team?.fullName ?? ''),
      teamId: unit.team?.id ?? team?.id ?? null,
      pos: player?.pos ?? 'HC',
      stats: player && unit.stats ? summarise(player.pos, unit.stats) : null,
      season: seasonIndex,
      year: league.seasonYear,
    });
  };

  push('MVP', mvp);
  push('OPOY', opoy);
  push('DPOY', dpoy);
  push('OROY', oroy);
  push('DROY', droy);
  push('COY', null, coy);
  if (cpoy) push('CPOY', cpoy);

  return awards;
}

function summarise(pos, s) {
  const v = (k) => s?.[k] ?? 0;
  if (pos === 'QB') {
    if (!v('passAtt')) return `${v('rushYds')} rush yds`;
    return `${v('passCmp')}/${v('passAtt')}, ${v('passYds')} yds, ${v('passTD')} TD, ${v('passInt')} INT`;
  }
  if (pos === 'RB' || pos === 'FB') return `${v('rushAtt')} car, ${v('rushYds')} yds, ${v('rushTD')} TD`;
  if (pos === 'WR' || pos === 'TE') return `${v('rec')} rec, ${v('recYds')} yds, ${v('recTD')} TD`;
  if (pos === 'K') return `${v('fgMade')}/${v('fgAtt')} FG, ${v('xpMade')} XP`;
  if (pos === 'P') return `${v('punts')} punts, ${v('puntYds')} yds`;
  if (pos === 'HC') return '';
  return `${v('tackles')} tkl, ${v('defSacks')} sck, ${v('ints')} INT`;
}

/** Aggregate a single player's weekly stats into a season total. */
export function aggregatePlayerSeason(player) {
  return player.seasonStats ?? {};
}

/** Add one game line into a player's season aggregate. */
export function accumulateGame(player, gameLine) {
  const agg = { ...(player.seasonAggregate ?? {}) };
  for (const [k, v] of Object.entries(gameLine ?? {})) {
    if (typeof v !== 'number') continue;
    agg[k] = (agg[k] ?? 0) + v;
  }
  agg.games = (agg.games ?? 0) + 1;
  return agg;
}

/* ---------------- All-Pro / Pro Bowl ---------------- */

export function computeAllPro(rng, league) {
  const byPos = {};
  for (const id of league.teamOrder) {
    const t = league.teams[id];
    for (const p of t.roster) {
      const s = p.seasonStats ?? {};
      (byPos[p.pos] ||= []).push({ player: p, team: t, stats: s });
    }
  }
  const out = {};
  const slots = { QB: 1, RB: 1, FB: 1, WR: 3, TE: 1, LT: 1, LG: 1, C: 1, RG: 1, RT: 1,
    DE: 2, DT: 2, OLB: 2, ILB: 2, CB: 2, FS: 1, SS: 1, K: 1, P: 1, LS: 1 };

  for (const [pos, n] of Object.entries(slots)) {
    const list = (byPos[pos] ?? []).map((x) => ({
      ...x,
      v: perfScore(x.player.pos, x.stats) + (x.player.overall ?? 50) * 0.12,
    }));
    list.sort((a, b) => b.v - a.v);
    out[pos] = list.slice(0, n).map((x) => ({
      id: x.player.id, name: `${x.player.firstName} ${x.player.lastName}`,
      teamId: x.team.id, pos, overall: x.player.overall,
    }));
  }
  return out;
}

function perfScore(pos, s) {
  if (!s) return 0;
  if (pos === 'QB') return s.passYds * 0.1 + s.passTD * 4 - s.passInt * 3;
  if (pos === 'RB' || pos === 'FB') return s.rushYds * 0.14 + s.rushTD * 6 + s.recYds * 0.06;
  if (pos === 'WR' || pos === 'TE') return s.recYds * 0.14 + s.recTD * 6 + (s.rec ?? 0) * 0.25;
  if (pos === 'K') return (s.fgMade ?? 0) * 3.5 + (s.xpMade ?? 0) * 0.4;
  if (pos === 'P') return (s.puntYds ?? 0) * 0.08 + (s.inside20 ?? 0) * 1.4;
  return (s.defSacks ?? 0) * 9 + (s.ints ?? 0) * 12 + (s.tackles ?? 0) * 0.5
       + (s.ff ?? 0) * 6 + (s.pd ?? 0) * 2.5;
}

/* ---------------- Hall of Fame ---------------- */

const HOF_THRESHOLDS = { careerScore: 210, minSeasons: 5 };

/**
 * Score a retired player's career.
 */
export function hallScore(player) {
  const c = player.career ?? {};
  const t = c.totals ?? {};
  let score = 0;
  // production
  score += (t.passYds ?? 0) * 0.00035;
  score += (t.passTD ?? 0) * 0.22;
  score += (t.rushYds ?? 0) * 0.0006;
  score += (t.rushTD ?? 0) * 0.32;
  score += (t.recYds ?? 0) * 0.0006;
  score += (t.recTD ?? 0) * 0.32;
  score += (t.rec ?? 0) * 0.012;
  score += (t.defSacks ?? 0) * 1.15;
  score += (t.ints ?? 0) * 1.5;
  score += (t.tackles ?? 0) * 0.03;
  score += (t.fgMade ?? 0) * 0.22;
  score += (t.xpMade ?? 0) * 0.02;
  // longevity & honors
  score += (c.seasons ?? 0) * 1.9;
  score += (c.proBowls ?? 0) * 5.5;
  score += (c.allPro ?? 0) * 11;
  score += (c.titles ?? 0) * 7;
  score += (c.awards ?? []).length * 9;
  // peak overall
  score += Math.max(0, (player.peakOverall ?? player.overall ?? 70) - 80) * 0.85;
  return round(score, 1);
}

export function shouldInduct(player) {
  const c = player.career ?? {};
  if ((c.seasons ?? 0) < HOF_THRESHOLDS.minSeasons) return false;
  return hallScore(player) >= HOF_THRESHOLDS.careerScore;
}

export function buildHofEntry(player) {
  const c = player.career ?? {};
  const t = c.totals ?? {};
  return {
    id: uid('hof'),
    playerId: player.id,
    name: `${player.firstName} ${player.lastName}`,
    pos: player.pos,
    teams: c.teams ?? [],
    seasons: c.seasons ?? 0,
    years: `${player.debutYear ?? ''}–${player.finalYear ?? ''}`,
    score: hallScore(player),
    totals: t,
    awards: c.awards ?? [],
    proBowls: c.proBowls ?? 0,
    allPro: c.allPro ?? 0,
    titles: c.titles ?? 0,
    inductedYear: null,
  };
}


/* ---------------- live award race ---------------- */

/** The production score an offensive player is judged on. */
export function offenseScoreOf(x) {
  const s = x.stats ?? {};
  const n = (k) => s[k] ?? 0;
  let v = 0;
  if (x.player.pos === 'QB') v = n('passYds') * 0.10 + n('passTD') * 4.2 - n('passInt') * 3.2 + n('rushYds') * 0.1;
  else if (x.player.pos === 'RB' || x.player.pos === 'FB') v = n('rushYds') * 0.14 + n('rushTD') * 6 + n('recYds') * 0.08;
  else if (x.player.pos === 'WR' || x.player.pos === 'TE') v = n('recYds') * 0.14 + n('recTD') * 6 + n('rec') * 0.3;
  else v = n('games') * 0.2;
  const wp = (x.team.record.w + x.team.record.t * 0.5)
    / Math.max(1, x.team.record.w + x.team.record.l + x.team.record.t);
  return v * (0.85 + wp * 0.35);
}

/** The production score a defensive player is judged on. */
export function defenseScoreOf(x) {
  const s = x.stats ?? {};
  const n = (k) => s[k] ?? 0;
  const wp = (x.team.record.w + x.team.record.t * 0.5)
    / Math.max(1, x.team.record.w + x.team.record.l + x.team.record.t);
  return (n('defSacks') * 9 + n('ints') * 12 + n('tackles') * 0.55 + n('ff') * 6
    + n('fr') * 4 + n('pd') * 3 + n('defTD') * 12) * (0.85 + wp * 0.35);
}

/** The coach of the year score: wins above what the roster promised. */
export function coachScoreOf(team) {
  const g = team.record.w + team.record.l + team.record.t;
  const wp = g ? (team.record.w + team.record.t * 0.5) / g : 0;
  return wp * 100 - teamRating(team) * 0.55;
}

/**
 * Track the live award race: every honour's leading candidates from
 * the statistics of the season so far. The same scores hand out the
 * awards at the end of the season, so the race predicts the winners.
 */
export function awardCandidates(league, limit = 5) {
  const all = [];
  for (const id of league.teamOrder) {
    const team = league.teams[id];
    for (const p of team.roster) {
      const s = p.seasonStats ?? {};
      if (!(s.games > 0)) continue;
      all.push({ player: p, team, stats: s });
    }
  }
  const off = all.filter((x) => OFF_POS.includes(x.player.pos));
  const def = all.filter((x) => DEF_POS.includes(x.player.pos));
  const entry = (x, score) => ({
    playerId: x.player.id,
    playerName: `${x.player.firstName} ${x.player.lastName}`,
    pos: x.player.pos,
    teamId: x.team.id,
    teamAbbr: x.team.abbr,
    score: round(score, 2),
    stats: summarise(x.player.pos, x.stats),
  });
  const top = (list, scorer, n = limit) => list
    .map((x) => entry(x, scorer(x)))
    .sort((a, b) => b.score - a.score)
    .slice(0, n)
    .map((x, i) => ({ ...x, rank: i + 1 }));

  const mvpPool = all.filter((x) => x.player.pos !== 'K' && x.player.pos !== 'P' && x.player.pos !== 'LS');
  const mvp = top(mvpPool, (x) => offenseScoreOf(x) + defenseScoreOf(x) * 0.35);
  const opoy = top(off, offenseScoreOf);
  const dpoy = top(def, defenseScoreOf);
  const oroy = top(off.filter((x) => (x.player.experience ?? 1) === 0), offenseScoreOf, 3);
  const droy = top(def.filter((x) => (x.player.experience ?? 1) === 0), defenseScoreOf, 3);
  const cpoy = top(all.filter((x) => x.player.comback === true), (x) => offenseScoreOf(x) + defenseScoreOf(x), 3);

  const coaches = league.teamOrder.map((id) => league.teams[id])
    .map((t) => {
      const hc = t.coaches?.HC;
      return {
        playerId: null,
        playerName: hc ? `${hc.firstName} ${hc.lastName}` : t.fullName,
        pos: 'HC',
        teamId: t.id,
        teamAbbr: t.abbr,
        score: round(coachScoreOf(t), 2),
        stats: `${t.record.w}-${t.record.l}${t.record.t ? `-${t.record.t}` : ''}`,
      };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x, i) => ({ ...x, rank: i + 1 }));

  const out = [
    { id: 'MVP', label: 'Most Valuable Player', candidates: mvp },
    { id: 'OPOY', label: 'Offensive Player of the Year', candidates: opoy },
    { id: 'DPOY', label: 'Defensive Player of the Year', candidates: dpoy },
  ];
  if (oroy.length) out.push({ id: 'OROY', label: 'Offensive Rookie of the Year', candidates: oroy });
  if (droy.length) out.push({ id: 'DROY', label: 'Defensive Rookie of the Year', candidates: droy });
  out.push({ id: 'COY', label: 'Coach of the Year', candidates: coaches });
  if (cpoy.length) out.push({ id: 'CPOY', label: 'Comeback Player of the Year', candidates: cpoy });
  return out;
}
