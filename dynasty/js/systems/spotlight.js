/* ============================================================
   spotlight.js — the league's weekly spotlight
   ============================================================
   Everything here is built from what the simulation already
   knows: the games that were played, the statistics in them, the
   standings, the rosters, the salary cap and each player's own
   career. Nothing is made up and nothing is stored twice.

   - Player of the Week: the best offensive and defensive
     performers of a week, one of each for both conferences,
     picked from that week's real stat lines.
   - Player of the Month: one player per conference for the
     month's games.
   - Award race: the live MVP / OPOY / DPOY / rookie / coach
     standings, updated from the same season statistics the
     end-of-year awards are handed out from.
   - Playoff picture: projected seeds, wild cards and the teams
     on the outside looking in.
   - Roster needs and the trade block: who each club is short of,
     and who is available.
   - Transaction wire: trades, signings, releases and draft
     selections in the order they happened.
   - Retirement and Hall of Fame announcements.
   ============================================================ */

import { clamp, round, avg, recordStr } from '../core/util.js';
import { playerValue } from '../core/player.js';
import { capHitTotal } from '../core/contracts.js';
import {
  teamNeeds, unitRatings, OFF_PHIL_MAP, DEF_PHIL_MAP,
} from '../core/roster.js';
import {
  conferenceTeams, divisionTeams, sortStandings, findPlayer,
} from '../core/league.js';
import { CONFERENCES, DIVISIONS } from '../data/teams.js';
import { ROSTER_TARGET, POSITIONS } from '../data/positions.js';
import { AWARDS, awardCandidates } from './awards.js';
import { newsItem } from './news.js';

/* ============================================================
   STATE
   ============================================================ */

export function ensureSpotlight(league) {
  if (!league) return null;
  if (!league.spotlight || league.spotlight.version !== 1) {
    league.spotlight = {
      version: 1,
      weekly: {},          // "year:week" → honours
      monthly: {},         // "year:month" → honours
      race: null,          // previous week's award-race scores
      tradeBlock: {},      // teamId → [playerId] put there by the manager
      retired: [],         // retirement announcements
      hof: [],             // Hall of Fame announcements
      newsKeys: {},        // which stories have been written already
    };
  }
  const s = league.spotlight;
  if (!s.weekly) s.weekly = {};
  if (!s.monthly) s.monthly = {};
  if (!s.tradeBlock) s.tradeBlock = {};
  if (!s.retired) s.retired = [];
  if (!s.hof) s.hof = [];
  if (!s.newsKeys) s.newsKeys = {};
  return s;
}

function pushLeagueNews(league, item) {
  if (!league || !item) return null;
  league.news = [item, ...(league.news ?? [])];
  if (league.news.length > 500) league.news.length = 500;
  return item;
}

function personName(p) {
  return `${p?.firstName ?? ''} ${p?.lastName ?? ''}`.trim() || 'A player';
}

/* ============================================================
   GAME LOGS
   ============================================================ */

/** Every completed game of a week: the regular season and the bracket. */
function gamesOfWeek(league, week) {
  const out = [];
  const seen = new Set();
  const add = (g) => {
    if (!g || !g.completed || !g.result) return;
    const key = `${g.week}:${g.home}:${g.away}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push(g);
  };
  for (const g of league.schedule ?? []) {
    if ((g.week ?? 0) === week) add(g);
  }
  for (const round of league.playoffs?.rounds ?? []) {
    for (const g of round.games ?? []) {
      if ((g.week ?? 0) === week) add(g);
    }
  }
  return out;
}

/** One player's statistics in one game, from the game's score sheet. */
function lineFor(result, playerId, teamId) {
  if (!result || !Array.isArray(result.players)) return null;
  return result.players.find((l) => l.id === playerId && l.teamId === teamId) ?? null;
}

/* ============================================================
   SCORING
   ============================================================ */

const OFF_POSITIONS = new Set(['QB', 'RB', 'FB', 'WR', 'TE', 'K']);
const DEF_POSITIONS = new Set(['DE', 'DT', 'OLB', 'ILB', 'CB', 'FS', 'SS', 'LB', 'DB', 'DL']);

function offenseScore(pos, s) {
  if (!s) return 0;
  const n = (k) => Number(s[k]) || 0;
  if (pos === 'QB') {
    return n('passYds') * 0.1 + n('passTD') * 4.2 - n('passInt') * 3.2
      + n('rushYds') * 0.1 + n('rushTD') * 4;
  }
  if (pos === 'RB' || pos === 'FB') {
    return n('rushYds') * 0.14 + n('rushTD') * 6 + n('recYds') * 0.08 + n('recTD') * 4;
  }
  if (pos === 'WR' || pos === 'TE') {
    return n('recYds') * 0.14 + n('recTD') * 6 + n('rec') * 0.3;
  }
  if (pos === 'K') return n('fgMade') * 4 + n('xpMade') * 0.5 - n('fgAtt') * 0.4 + n('fgMade') * 0.8;
  if (pos === 'P') return n('puntYds') * 0.09 + n('inside20') * 1.6;
  return 0;
}

function defenseScore(pos, s) {
  if (!s) return 0;
  const n = (k) => Number(s[k]) || 0;
  if (!DEF_POSITIONS.has(pos)) return 0;
  return n('defSacks') * 5 + n('ints') * 7 + n('tackles') * 0.5 + n('ff') * 4
    + n('fr') * 3 + n('pd') * 2.5 + n('defTD') * 8 + n('tfl') * 1.2;
}

function statLine(pos, s) {
  if (!s) return '';
  const v = (k) => Number(s[k]) || 0;
  if (pos === 'QB') {
    if (!v('passAtt')) return `${v('rushYds')} rush yds${v('rushTD') ? `, ${v('rushTD')} rush TD` : ''}`;
    return `${v('passCmp')}/${v('passAtt')}, ${v('passYds')} yds, ${v('passTD')} TD${v('passInt') ? `, ${v('passInt')} INT` : ''}`;
  }
  if (pos === 'RB' || pos === 'FB') {
    return `${v('rushAtt')} car, ${v('rushYds')} yds${v('rushTD') ? `, ${v('rushTD')} TD` : ''}${v('rec') ? `, ${v('rec')} rec` : ''}`;
  }
  if (pos === 'WR' || pos === 'TE') {
    return `${v('rec')} rec, ${v('recYds')} yds${v('recTD') ? `, ${v('recTD')} TD` : ''}`;
  }
  if (pos === 'K') return `${v('fgMade')}/${v('fgAtt')} FG, ${v('xpMade')} XP`;
  if (pos === 'P') return `${v('punts')} punts, ${v('puntYds')} yds`;
  if (DEF_POSITIONS.has(pos)) {
    const bits = [];
    if (v('tackles')) bits.push(`${v('tackles')} tkl`);
    if (v('defSacks')) bits.push(`${v('defSacks')} sck`);
    if (v('ints')) bits.push(`${v('ints')} INT`);
    if (v('pd')) bits.push(`${v('pd')} PD`);
    if (v('ff')) bits.push(`${v('ff')} FF`);
    if (v('defTD')) bits.push(`${v('defTD')} TD`);
    return bits.join(', ');
  }
  return '';
}

/** The team a player stats line belongs to, from the game's rosters. */
function lineMeta(league, line) {
  const team = league.teams[line.teamId] ?? null;
  const found = line.id ? findPlayer(league, line.id) : null;
  return {
    playerId: line.id ?? null,
    name: line.name || (found?.player ? personName(found.player) : 'A player'),
    pos: line.pos ?? found?.player?.pos ?? '',
    teamId: line.teamId ?? null,
    teamAbbr: team?.abbr ?? '',
    teamName: team?.fullName ?? '',
    conference: team?.conf ?? null,
    overall: line.overall ?? found?.player?.overall ?? 0,
    team,
  };
}

/* ============================================================
   PLAYER OF THE WEEK
   ============================================================ */

const WEEKLY_CACHE_VERSION = 3;

/**
 * The week's best performers: offense and defense for both
 * conferences, four players in all.
 */
export function weeklyHonors(league, week) {
  const s = ensureSpotlight(league);
  if (!s || !week) return null;
  const year = league.seasonYear;
  const key = `${year}:${week}`;
  const cached = s.weekly[key];
  if (cached && cached.version === WEEKLY_CACHE_VERSION) return cached;

  const games = gamesOfWeek(league, week);
  const players = new Map();
  const add = (meta, line) => {
    const id = meta.playerId;
    if (!id || !meta.conference) return;
    const entry = players.get(id) ?? {
      ...meta,
      line: {},
    };
    entry.line = line;
    players.set(id, entry);
  };

  let counted = 0;
  for (const g of games) {
    const lines = g.result?.players ?? [];
    for (const line of lines) {
      const meta = lineMeta(league, line);
      if (!meta.conference) continue;
      if (!OFF_POSITIONS.has(meta.pos) && !DEF_POSITIONS.has(meta.pos)) continue;
      add(meta, line);
      counted++;
    }
  }

  const awards = [];
  for (const conf of CONFERENCES) {
    const inConf = [...players.values()].filter((x) => x.conference === conf);
    const off = inConf.filter((x) => OFF_POSITIONS.has(x.pos))
      .map((x) => ({ ...x, score: offenseScore(x.pos, x.line) }))
      .filter((x) => x.score >= 4)
      .sort((a, b) => b.score - a.score);
    const def = inConf.filter((x) => DEF_POSITIONS.has(x.pos))
      .map((x) => ({ ...x, score: defenseScore(x.pos, x.line) }))
      .filter((x) => x.score >= 5)
      .sort((a, b) => b.score - a.score);
    for (const [side, list] of [['offense', off], ['defense', def]]) {
      const top = list[0];
      if (!top) continue;
      awards.push({
        conference: conf,
        side,
        playerId: top.playerId,
        name: top.name,
        pos: top.pos,
        teamId: top.teamId,
        teamAbbr: top.teamAbbr,
        teamName: top.teamName,
        line: statLine(top.pos, top.line),
        stats: top.line,
        score: round(top.score, 1),
      });
    }
  }

  const honor = {
    version: WEEKLY_CACHE_VERSION,
    year,
    week,
    played: counted > 0,
    games: games.length,
    awards,
  };
  s.weekly[key] = honor;
  if (Object.keys(s.weekly).length > 40) {
    const keys = Object.keys(s.weekly).sort();
    while (keys.length > 32) delete s.weekly[keys.shift()];
  }
  return honor;
}

/** The week a fresh week's following honours are for. */
export function honorsWeekForHome(league) {
  if (!league) return null;
  if (league.phase === 'regular') return league.week > 1 ? league.week - 1 : null;
  if (league.phase === 'playoffs') return 18;
  if (['awards', 'offseason', 'combine', 'freeagency', 'prodays', 'draft', 'trainingcamp'].includes(league.phase)) return 18;
  return null;
}

/* ============================================================
   PLAYER OF THE MONTH
   ============================================================ */

/** The calendar months of an NFL season, in weeks. */
export const SEASON_MONTHS = [
  { id: 'sep', label: 'September', short: 'Sep', weeks: [1, 2, 3, 4] },
  { id: 'oct', label: 'October', short: 'Oct', weeks: [5, 6, 7, 8] },
  { id: 'nov', label: 'November', short: 'Nov', weeks: [9, 10, 11, 12, 13] },
  { id: 'dec', label: 'December', short: 'Dec', weeks: [14, 15, 16, 17, 18] },
];

const MONTHLY_CACHE_VERSION = 3;

/** One most outstanding player per conference for the month's games. */
export function monthlyHonors(league, monthId) {
  const s = ensureSpotlight(league);
  if (!s) return null;
  const month = SEASON_MONTHS.find((m) => m.id === monthId);
  if (!month) return null;
  const year = league.seasonYear;
  const key = `${year}:${monthId}`;
  const cached = s.monthly[key];
  if (cached && cached.version === MONTHLY_CACHE_VERSION) return cached;

  const totals = new Map();
  let games = 0;
  for (const week of month.weeks) {
    for (const g of gamesOfWeek(league, week)) {
      games++;
      for (const line of g.result?.players ?? []) {
        const meta = lineMeta(league, line);
        if (!meta.conference || !meta.playerId) continue;
        const off = OFF_POSITIONS.has(meta.pos) ? offenseScore(meta.pos, line) : 0;
        const def = DEF_POSITIONS.has(meta.pos) ? defenseScore(meta.pos, line) : 0;
        const value = off + def;
        if (value <= 0) continue;
        const entry = totals.get(meta.playerId) ?? {
          ...meta, score: 0, games: 0, off: 0, def: 0,
          passYds: 0, passTD: 0, rushYds: 0, rushTD: 0, rec: 0, recYds: 0, recTD: 0,
          tackles: 0, defSacks: 0, ints: 0,
        };
        entry.score += value;
        entry.games++;
        entry.off += off;
        entry.def += def;
        for (const k of ['passYds', 'passTD', 'rushYds', 'rushTD', 'rec', 'recYds', 'recTD', 'tackles', 'defSacks', 'ints']) {
          entry[k] += Number(line[k]) || 0;
        }
        totals.set(meta.playerId, entry);
      }
    }
  }

  const awards = [];
  for (const conf of CONFERENCES) {
    const list = [...totals.values()]
      .filter((x) => x.conference === conf && x.games >= 2)
      .sort((a, b) => b.score - a.score);
    const top = list[0];
    if (!top) continue;
    awards.push({
      conference: conf,
      playerId: top.playerId,
      name: top.name,
      pos: top.pos,
      teamId: top.teamId,
      teamAbbr: top.teamAbbr,
      teamName: top.teamName,
      games: top.games,
      line: monthLine(top),
      score: round(top.score, 1),
    });
  }

  const honor = {
    version: MONTHLY_CACHE_VERSION,
    year,
    month: month.id,
    label: month.label,
    weeks: month.weeks,
    played: games > 0,
    awards,
  };
  s.monthly[key] = honor;
  return honor;
}

function monthLine(x) {
  const bits = [];
  if (x.passYds) bits.push(`${x.passYds} pass yds, ${x.passTD} TD`);
  if (x.rushYds) bits.push(`${x.rushYds} rush yds, ${x.rushTD} TD`);
  if (x.recYds) bits.push(`${x.rec} rec, ${x.recYds} yds, ${x.recTD} TD`);
  if (x.tackles || x.defSacks || x.ints) {
    bits.push(`${x.tackles} tkl, ${x.defSacks} sck, ${x.ints} INT`);
  }
  return bits.slice(0, 2).join(' · ') || '—';
}

/** The latest month with games, for the home screen. */
export function latestMonthlyHonor(league) {
  if (!league) return null;
  const completedWeeks = completedRegularWeeks(league);
  let latest = null;
  for (const m of SEASON_MONTHS) {
    const last = m.weeks[m.weeks.length - 1];
    if (completedWeeks.has(m.weeks[0]) && completedWeeks.has(last)) {
      const honor = monthlyHonors(league, m.id);
      if (honor?.awards?.length) latest = honor;
    }
  }
  return latest;
}

function completedRegularWeeks(league) {
  const done = new Set();
  for (const g of league.schedule ?? []) {
    if (!g.completed || g.playoff) continue;
    if (g.week >= 1 && g.week <= 18) done.add(g.week);
  }
  // a week only counts once every game of it has been played
  const full = new Set();
  for (const w of done) {
    const list = (league.schedule ?? []).filter((g) => g.week === w && !g.playoff);
    if (list.length && list.every((g) => g.completed)) full.add(w);
  }
  return full;
}

/* ============================================================
   AWARD RACE
   ============================================================ */

function weekKey(league, week) {
  return `${league.seasonYear}:${week ?? 0}`;
}

/**
 * The live award race: MVP, OPOY, DPOY, the rookies and the coach,
 * from this season's statistics, with each candidate's move since
 * the race was last updated.
 */
export function awardRace(league) {
  const s = ensureSpotlight(league);
  if (!s) return null;
  const week = league.week ?? 0;
  const categories = awardCandidates(league, 5);
  const prev = s.race?.key === weekKey(league, week - 1) ? s.race.scores : null;
  const now = {};
  const out = categories.map((cat) => {
    now[cat.id] = {};
    const candidates = (cat.candidates ?? []).map((c, i) => {
      const score = round(c.score ?? 0, 1);
      if (c.playerId) now[cat.id][c.playerId] = score;
      const before = prev?.[cat.id]?.[c.playerId];
      const trend = before == null ? 0 : score > before + 1 ? 1 : score < before - 1 ? -1 : 0;
      return {
        rank: i + 1,
        playerId: c.playerId ?? null,
        name: c.playerName ?? c.name ?? '—',
        pos: c.pos ?? '',
        teamId: c.teamId ?? null,
        teamAbbr: c.teamAbbr ?? '',
        score,
        stats: c.stats ?? '',
        trend,
      };
    });
    return { id: cat.id, label: cat.label ?? AWARDS.find((a) => a.id === cat.id)?.label ?? cat.id,
      short: cat.id, candidates };
  });
  return { year: league.seasonYear, week, key: weekKey(league, week), categories: out };
}

function snapshotRace(league) {
  const s = ensureSpotlight(league);
  if (!s) return;
  const key = weekKey(league, league.week);
  if (s.race?.key === key) return;
  const scores = {};
  for (const cat of awardCandidates(league, 6)) {
    scores[cat.id] = {};
    for (const c of cat.candidates ?? []) {
      if (c.playerId) scores[cat.id][c.playerId] = round(c.score ?? 0, 1);
    }
  }
  s.race = { key, scores };
}

/* ============================================================
   PLAYOFF PICTURE
   ============================================================ */

function seedsFor(league, conf) {
  const teams = conferenceTeams(league, conf);
  const divisionWinners = [];
  const others = [];
  const winnerIds = new Set();
  for (const div of DIVISIONS) {
    const list = sortStandings(divisionTeams(league, conf, div));
    if (list[0]) { divisionWinners.push(list[0]); winnerIds.add(list[0].id); }
    for (let i = 1; i < list.length; i++) others.push(list[i]);
  }
  const wp = (t) => {
    const g = t.record.w + t.record.l + t.record.t;
    return g ? (t.record.w + t.record.t * 0.5) / g : 0;
  };
  divisionWinners.sort((a, b) => wp(b) - wp(a)
    || (b.record.confW - b.record.confL) - (a.record.confW - a.record.confL));
  const wildcards = sortStandings(others).slice(0, 3);
  return [...divisionWinners, ...wildcards].map((t, i) => ({
    seed: i + 1, teamId: t.id, divisionWinner: i < 4, team: t,
  }));
}

/** Games each club still has left in the regular season. */
function gamesLeft(league, teamId) {
  return (league.schedule ?? []).filter((g) => !g.completed && !g.playoff
    && (g.home === teamId || g.away === teamId)).length;
}

export function playoffPicture(league, conf) {
  if (!league) return null;
  const seeds = seedsFor(league, conf);
  const locked = new Set(seeds.map((x) => x.teamId));
  const rest = sortStandings(conferenceTeams(league, conf).filter((t) => !locked.has(t.id)));
  const row = (t, extra) => ({
    teamId: t.id,
    team: t,
    abbr: t.abbr,
    name: t.name,
    city: t.city,
    fullName: t.fullName ?? `${t.city} ${t.name}`,
    div: t.div,
    record: recordStr(t.record.w, t.record.l, t.record.t),
    w: t.record.w, l: t.record.l, tl: t.record.t,
    streak: t.record.streak,
    left: gamesLeft(league, t.id),
    ...extra,
  });
  return {
    conf,
    seasonYear: league.seasonYear,
    week: league.week,
    seeds: seeds.map((x, i) => row(x.team, {
      seed: x.seed,
      divisionWinner: x.divisionWinner,
      wildCard: !x.divisionWinner,
      clinched: league.playoffs ? true : false,
    })).map((x, i, arr) => ({ ...x, i })),
    outside: rest.map((t, i) => row(t, { seed: 8 + i, rank: 8 + i })),
  };
}

/** Where a club stands in its conference's picture. */
export function playoffStatus(league, teamId) {
  const team = league?.teams?.[teamId];
  if (!team) return null;
  const pic = playoffPicture(league, team.conf);
  const seed = pic.seeds.find((x) => x.teamId === teamId);
  if (seed) return { inField: true, seed: seed.seed, divisionWinner: seed.divisionWinner, ...seed };
  const out = pic.outside.find((x) => x.teamId === teamId);
  if (out) return { inField: false, rank: out.rank, ...out };
  return null;
}

/* ============================================================
   ROSTER NEEDS
   ============================================================ */

const NEED_LABELS = {
  depth: 'Depth needed',
  quality: 'Starter upgrade',
  age: 'Ageing starter',
};

/** A club's weakest positions and the areas that need work. */
export function teamNeedsFor(league, team) {
  if (!team) return { teamId: null, needs: [], top: [], units: [], weakUnit: null };
  const raw = teamNeeds(team);
  const needs = raw.map((n) => {
    const priority = n.score >= 1.4 ? 'High' : n.score >= 0.8 ? 'Medium' : 'Low';
    const tone = n.score >= 1.4 ? 'bad' : n.score >= 0.8 ? 'warn' : '';
    const target = ROSTER_TARGET[n.pos] ?? 1;
    const label = NEED_LABELS[n.reason] ?? 'Need';
    const detail = n.reason === 'depth'
      ? `${n.depth} on roster, ${target} needed`
      : n.reason === 'age'
        ? `Best ${n.best} OVR, ageing starter`
        : `Best ${n.best} OVR at ${POSITIONS[n.pos]?.name ?? n.pos}`;
    return {
      pos: n.pos, score: n.score, reason: n.reason, priority, tone,
      label, detail, have: n.depth, target, best: n.best,
    };
  });

  let units = [];
  try {
    const r = unitRatings(team.roster, team.coaches, team.schemes);
    units = [
      { id: 'pass', label: 'Passing game', value: r.overallO, side: 'O' },
      { id: 'run', label: 'Pass rush', value: Math.round(r.de * 0.5 + r.olb * 0.5), side: 'D' },
      { id: 'secondary', label: 'Secondary', value: r.secondary, side: 'D' },
      { id: 'front', label: 'Front seven', value: r.front7, side: 'D' },
    ].sort((a, b) => a.value - b.value);
  } catch (e) { units = []; }
  const weakUnit = units[0] ?? null;
  return {
    teamId: team.id,
    abbr: team.abbr,
    needs,
    top: needs.slice(0, 5),
    units,
    weakUnit: weakUnit && weakUnit.value < 86 ? weakUnit : null,
    summary: needs.length
      ? needs.slice(0, 3).map((n) => n.pos).join(', ')
      : 'No glaring holes',
  };
}

/* ============================================================
   TRADE BLOCK
   ============================================================ */

function hash01(seed, text) {
  let h = (seed ?? 1) >>> 0;
  for (let i = 0; i < text.length; i++) {
    h = ((h * 31) + text.charCodeAt(i)) >>> 0;
  }
  h ^= h >>> 15; h = (h * 2246822519) >>> 0; h ^= h >>> 13;
  return (h % 10000) / 10000;
}

function productionScore(p) {
  const s = p?.seasonStats ?? {};
  const n = (k) => Number(s[k]) || 0;
  const pos = p.pos;
  if (pos === 'QB') return n('passYds') * 0.1 + n('passTD') * 4 - n('passInt') * 3;
  if (pos === 'RB' || pos === 'FB') return n('rushYds') * 0.14 + n('rushTD') * 6 + n('recYds') * 0.06;
  if (pos === 'WR' || pos === 'TE') return n('recYds') * 0.14 + n('recTD') * 6;
  if (DEF_POSITIONS.has(pos)) return n('defSacks') * 5 + n('ints') * 7 + n('tackles') * 0.4 + n('pd') * 2;
  return 0;
}

function schemeFitFor(team, p) {
  const offId = team?.schemes?.off;
  const defId = team?.schemes?.def;
  if (POSITIONS[p.pos]?.side === 'O' && offId) {
    const phil = OFF_PHIL_MAP[offId];
    const attrs = p.attrs ?? {};
    if (!phil) return 0.6;
    if (phil.run >= 0.5 && (p.pos === 'RB' || p.pos === 'FB' || p.pos === 'TE' || POSITIONS[p.pos]?.slot === 'OL')) {
      return clamp(0.4 + ((attrs.runBlocking ?? attrs.strength ?? 72) - 72) / 90, 0, 1);
    }
    if ((p.pos === 'WR' || p.pos === 'TE') && phil.deep >= 0.15) {
      return clamp(0.4 + ((attrs.speed ?? 72) - 72) / 80, 0, 1);
    }
  }
  if (POSITIONS[p.pos]?.side === 'D' && defId) {
    const phil = DEF_PHIL_MAP[defId];
    const attrs = p.attrs ?? {};
    if (!phil) return 0.6;
    if (phil.man >= 0.6 && POSITIONS[p.pos]?.slot === 'DB') {
      return clamp(0.4 + ((attrs.coverage ?? 72) - 72) / 80, 0, 1);
    }
    if (phil.blitz >= 0.45 && (p.pos === 'OLB' || p.pos === 'DE')) {
      return clamp(0.4 + ((attrs.passRush ?? 72) - 72) / 80, 0, 1);
    }
  }
  return 0.62;
}

/**
 * Who an AI club would listen to offers for. The reasons are the
 * ones a front office would give: the player's age, his contract,
 * his role, the numbers he has put up, how he fits the scheme and
 * what the room already has at his position.
 */
export function aiBlockPlayers(team) {
  if (!team) return [];
  const list = [];
  const counts = {};
  for (const p of team.roster ?? []) counts[p.pos] = (counts[p.pos] ?? 0) + 1;
  const gamesPlayed = Math.max(0, ...team.roster.map((p) => (p.seasonStats?.games ?? 0)));
  const seed = team.seasonIndexSeed ?? team.id?.length ?? 7;

  for (const p of team.roster ?? []) {
    if (!p || p.retired) continue;
    const reasons = [];
    let score = 0;
    const overall = p.overall ?? 50;
    const age = p.age ?? 26;

    // age: a veteran on the wrong side of thirty is always available for the right price
    if (age >= 32) { score += 1.3; reasons.push(`Age ${age}`); }
    else if (age >= 30) { score += 0.7; reasons.push('Ageing veteran'); }

    // contract: paid more than the market says he is worth
    if (p.contract) {
      const value = playerValue(p);
      const hit = capHitTotal(p.contract);
      if (value > 0 && hit > value * 1.18) {
        score += clamp((hit / value - 1.18) * 2.4, 0.4, 1.4);
        reasons.push('Contract');
      }
    }

    // role: buried on the depth chart
    if ((p.depth ?? 1) > 2) { score += 0.7; reasons.push('Backup role'); }
    else if ((p.depth ?? 1) === 2 && overall >= 80) { score += 0.55; reasons.push('Behind a starter'); }

    // team fit: a surplus at his position
    const target = ROSTER_TARGET[p.pos] ?? 1;
    const have = counts[p.pos] ?? 0;
    if (have > target) { score += 0.7; reasons.push('Position depth'); }

    // performance: numbers below what his rating expects
    if (gamesPlayed >= 3) {
      const games = p.seasonStats?.games ?? 0;
      if (games >= 3) {
        const expected = p.pos === 'QB' ? 220 : (p.pos === 'RB' || p.pos === 'FB') ? 55
          : (p.pos === 'WR' || p.pos === 'TE') ? 40 : DEF_POSITIONS.has(p.pos) ? 3.6 : 0;
        const per = productionScore(p) / games;
        if (expected > 0 && per < expected * 0.55) { score += 0.8; reasons.push('Underperforming'); }
      }
    }

    // scheme fit: a poor match for the club's offence or defence
    const fit = schemeFitFor(team, p);
    if (fit < 0.45 && (POSITIONS[p.pos]?.side === 'O' || POSITIONS[p.pos]?.side === 'D')) {
      score += 0.5; reasons.push('Scheme fit');
    }

    // morale: an unhappy player wants a new start
    const morale = p.careerProfile?.morale ?? p.morale ?? 65;
    const confidence = p.careerProfile?.confidence ?? p.confidence ?? 65;
    if (morale < 44 || confidence < 40) { score += 0.7; reasons.push('Wants a new role'); }
    if (p.careerProfile?.holdout?.status === 'open') { score += 0.8; reasons.push('Contract standoff'); }

    // youth with a future is kept unless someone overpays
    const young = age <= 25 && overall >= 84 && (p.potential ?? overall) >= 90;
    if (young && score < 2.2) score -= 1.2;

    // a little front-office noise makes the market move
    score += hash01(seed, `${p.id}:${team.id}`) * 0.7;

    if (score >= 2.0 && reasons.length) {
      const seen = [...new Set(reasons)];
      list.push({
        player: p,
        reasons: seen,
        score: round(score, 2),
        value: Math.round(playerValue(p) / 1e5) / 10,
      });
    }
  }
  list.sort((a, b) => b.score - a.score);
  return list.slice(0, 8);
}

/** A club's trade block: the manager's own list, or the AI's. */
export function tradeBlockList(league, team) {
  if (!team) return [];
  const s = ensureSpotlight(league);
  const isUser = team.id === league?.playerTeamId;
  if (isUser) {
    const ids = new Set(s.tradeBlock[team.id] ?? []);
    return (team.roster ?? []).filter((p) => ids.has(p.id)).map((p) => ({
      player: p,
      reasons: ['Listed by the club'],
      score: 2.5,
      user: true,
      value: Math.round(playerValue(p) / 1e5) / 10,
    }));
  }
  const manual = new Set(s.tradeBlock[team.id] ?? []);
  const list = aiBlockPlayers(team);
  for (const id of manual) {
    if (list.some((x) => x.player.id === id)) continue;
    const p = (team.roster ?? []).find((x) => x.id === id);
    if (p) list.push({ player: p, reasons: ['Listed by the club'], score: 2.5, value: Math.round(playerValue(p) / 1e5) / 10 });
  }
  return list;
}

/** The user's own trade block: ids, add and remove. */
export function userBlockIds(league, team) {
  const s = ensureSpotlight(league);
  if (!s || !team) return [];
  return (s.tradeBlock[team.id] ?? []).filter((id) => (team.roster ?? []).some((p) => p.id === id));
}

export function isOnUserBlock(league, team, playerId) {
  if (!league || !team || !playerId) return false;
  const s = ensureSpotlight(league);
  return (s.tradeBlock[team.id] ?? []).includes(playerId);
}

export function setUserBlock(league, team, playerId, on) {
  const s = ensureSpotlight(league);
  if (!s || !team || !playerId) return false;
  const list = (s.tradeBlock[team.id] ?? []).filter((id) => id !== playerId);
  if (on) list.push(playerId);
  s.tradeBlock[team.id] = list;
  return on;
}

/* ============================================================
   TRANSACTION WIRE
   ============================================================ */

export const WIRE_KINDS = {
  trade: { label: 'Trade', icon: 'swap', tone: 'info' },
  signing: { label: 'Signing', icon: 'handshake', tone: 'good' },
  release: { label: 'Release', icon: 'trash', tone: 'bad' },
  draft: { label: 'Draft', icon: 'star', tone: 'gold' },
  retirement: { label: 'Retirement', icon: 'clock', tone: '' },
  hof: { label: 'Hall of Fame', icon: 'crown', tone: 'gold' },
};

/**
 * Every roster move in the league, newest first. The record is the
 * league's own news feed: trades, signings, releases and draft
 * selections are written into it as they happen, by every club.
 */
export function transactionWire(league, filters = {}) {
  if (!league) return [];
  const kind = filters.kind ?? 'all';
  const teamId = filters.teamId ?? null;
  const limit = filters.limit ?? 120;
  const out = [];
  for (const n of league.news ?? []) {
    if (!WIRE_KINDS[n.type]) continue;
    if (kind !== 'all' && n.type !== kind) continue;
    if (teamId && n.teamId !== teamId && !(n.relatedTeamIds ?? []).includes(teamId)) continue;
    out.push({
      id: n.id,
      kind: n.type,
      kindLabel: WIRE_KINDS[n.type].label,
      icon: WIRE_KINDS[n.type].icon,
      tone: WIRE_KINDS[n.type].tone,
      headline: n.headline ?? '',
      body: n.body ?? '',
      teamId: n.teamId ?? null,
      relatedTeamIds: n.relatedTeamIds ?? [],
      playerId: n.playerId ?? null,
      week: n.week ?? 0,
      year: n.season ?? league.seasonYear,
      phase: n.phase ?? null,
      ts: n.ts ?? 0,
    });
    if (out.length >= limit) break;
  }
  return out;
}

/* ============================================================
   RETIREMENT & HALL OF FAME ANNOUNCEMENTS
   ============================================================ */

function careerTotalsOf(player) {
  return player?.career?.totals ?? {};
}

function careerHighlights(player) {
  const c = player?.career ?? {};
  const t = careerTotalsOf(player);
  const bits = [];
  if (t.passYds) bits.push(`${t.passYds.toLocaleString()} passing yards`);
  if (t.passTD) bits.push(`${t.passTD} passing touchdowns`);
  if (t.rushYds) bits.push(`${t.rushYds.toLocaleString()} rushing yards`);
  if (t.rushTD) bits.push(`${t.rushTD} rushing touchdowns`);
  if (t.rec) bits.push(`${t.rec} receptions`);
  if (t.recYds) bits.push(`${t.recYds.toLocaleString()} receiving yards`);
  if (t.recTD) bits.push(`${t.recTD} receiving touchdowns`);
  if (t.defSacks) bits.push(`${t.defSacks} sacks`);
  if (t.ints) bits.push(`${t.ints} interceptions`);
  if (t.tackles) bits.push(`${t.tackles} tackles`);
  if (t.fgMade) bits.push(`${t.fgMade} field goals`);
  return bits.slice(0, 4);
}

function careerAccolades(player) {
  const c = player?.career ?? {};
  const bits = [];
  if (c.proBowls) bits.push(`${c.proBowls}× Pro Bowl`);
  if (c.allPro) bits.push(`${c.allPro}× All-Pro`);
  if (c.titles) bits.push(`${c.titles}× champion`);
  if (c.awards?.length) bits.push(`${c.awards.length} award${c.awards.length === 1 ? '' : 's'}`);
  return bits;
}

function isNotable(player) {
  const c = player?.career ?? {};
  if ((c.proBowls ?? 0) >= 1 || (c.allPro ?? 0) >= 1 || (c.titles ?? 0) >= 1) return true;
  if ((player?.peakOverall ?? player?.overall ?? 0) >= 88) return true;
  if ((c.seasons ?? 0) >= 10) return true;
  return false;
}

/** Record a retirement and write its announcement into the news feed. */
export function recordRetirement(league, player, team) {
  const s = ensureSpotlight(league);
  if (!s || !player) return null;
  const notable = isNotable(player);
  const c = player.career ?? {};
  const totals = careerTotalsOf(player);
  const highlights = careerHighlights(player);
  const accolades = careerAccolades(player);
  const record = {
    id: `ret_${player.id}_${league.seasonYear}`,
    year: league.seasonYear,
    playerId: player.id,
    name: personName(player),
    pos: player.pos,
    age: player.age,
    teamId: team?.id ?? null,
    teamAbbr: team?.abbr ?? '',
    teamName: team?.fullName ?? '',
    seasons: c.seasons ?? 0,
    teams: (c.teams ?? []).filter((id) => league.teams[id]).map((id) => league.teams[id].abbr),
    proBowls: c.proBowls ?? 0,
    allPro: c.allPro ?? 0,
    titles: c.titles ?? 0,
    awards: c.awards ?? [],
    peak: player.peakOverall ?? player.overall ?? 0,
    totals,
    highlights,
    accolades,
    notable,
    score: Math.round(c.seasons ?? 0),
  };
  if (!s.retired.some((r) => r.id === record.id)) s.retired.unshift(record);
  if (s.retired.length > 80) s.retired.length = 80;

  const key = `retire:${record.id}`;
  if (notable && !s.newsKeys[key]) {
    s.newsKeys[key] = true;
    const body = `${record.seasons} season${record.seasons === 1 ? '' : 's'}${accolades.length ? ` · ${accolades.join(' · ')}` : ''}${highlights.length ? ` — ${highlights.join(', ')}.` : '.'}`;
    const item = newsItem({
      type: 'retirement',
      headline: `${record.name} announces retirement after ${record.seasons} season${record.seasons === 1 ? '' : 's'}`,
      body,
      teamId: record.teamId,
      relatedTeamIds: record.teamId ? [record.teamId] : [],
      playerId: record.playerId,
      priority: 3,
      week: 23,
      season: league.seasonYear,
      phase: league.phase,
    });
    pushLeagueNews(league, item);
  }
  return record;
}

/** Record a Hall of Fame induction and announce it. */
export function recordHof(league, entry) {
  const s = ensureSpotlight(league);
  if (!s || !entry) return null;
  const highlights = [];
  const t = entry.totals ?? {};
  if (t.passYds) highlights.push(`${t.passYds.toLocaleString()} passing yards`);
  if (t.passTD) highlights.push(`${t.passTD} passing TD`);
  if (t.rushYds) highlights.push(`${t.rushYds.toLocaleString()} rushing yards`);
  if (t.rushTD) highlights.push(`${t.rushTD} rushing TD`);
  if (t.rec) highlights.push(`${t.rec} receptions`);
  if (t.recYds) highlights.push(`${t.recYds.toLocaleString()} receiving yards`);
  if (t.recTD) highlights.push(`${t.recTD} receiving TD`);
  if (t.defSacks) highlights.push(`${t.defSacks} sacks`);
  if (t.ints) highlights.push(`${t.ints} interceptions`);
  if (t.tackles) highlights.push(`${t.tackles} tackles`);
  if (t.fgMade) highlights.push(`${t.fgMade} field goals`);

  const record = {
    id: entry.id ?? `hof_${entry.playerId ?? entry.name}_${entry.inducted ?? entry.inductedYear}`,
    year: league.seasonYear,
    classYear: entry.inducted ?? entry.inductedYear ?? league.seasonYear,
    playerId: entry.playerId ?? null,
    name: entry.name,
    pos: entry.pos,
    teamId: entry.teamId ?? entry.teams?.[0] ?? null,
    teamAbbr: league.teams[entry.teamId ?? entry.teams?.[0]]?.abbr ?? '',
    seasons: entry.seasons ?? 0,
    years: entry.years ?? '',
    score: entry.score ?? 0,
    totals: t,
    awards: entry.awards ?? [],
    proBowls: entry.proBowls ?? 0,
    allPro: entry.allPro ?? 0,
    titles: entry.titles ?? 0,
    highlights,
    records: entry.records ?? [],
  };
  if (!s.hof.some((h) => h.id === record.id)) s.hof.unshift(record);
  if (s.hof.length > 60) s.hof.length = 60;

  const key = `hof:${record.id}`;
  if (!s.newsKeys[key]) {
    s.newsKeys[key] = true;
    const accolades = [];
    if (record.proBowls) accolades.push(`${record.proBowls}× Pro Bowl`);
    if (record.allPro) accolades.push(`${record.allPro}× All-Pro`);
    if (record.titles) accolades.push(`${record.titles}× champion`);
    if (record.awards.length) accolades.push(`${record.awards.length} award${record.awards.length === 1 ? '' : 's'}`);
    const item = newsItem({
      type: 'hof',
      headline: `${record.name} elected to the Hall of Fame${record.classYear ? ` · Class of ${record.classYear}` : ''}`,
      body: `${record.pos} · ${record.seasons} seasons${record.years ? ` · ${record.years}` : ''}${accolades.length ? ` · ${accolades.join(' · ')}` : ''}${highlights.length ? ` — ${highlights.join(', ')}.` : '.'}`,
      teamId: record.teamId,
      relatedTeamIds: record.teamId ? [record.teamId] : [],
      playerId: record.playerId,
      priority: 3,
      week: 23,
      season: league.seasonYear,
      phase: league.phase,
    });
    pushLeagueNews(league, item);
  }
  return record;
}

/** The current year's announcements: retirements and Hall of Fame class. */
export function announcements(league) {
  const s = ensureSpotlight(league);
  if (!s) return { retirements: [], hof: [], retiredCount: 0 };
  const year = league.seasonYear;
  const retirements = s.retired.filter((r) => r.year === year || r.year === year - 1);
  const hof = s.hof.filter((h) => h.classYear === year || h.year === year);
  return { retirements, hof, retiredCount: retirements.length };
}

/* ============================================================
   AFTER THE WEEK
   ============================================================ */

/**
 * Called when a week is simulated: the honours are decided, the
 * award race is updated and every club refreshes its trade block.
 */
export function afterWeek(league, week) {
  const s = ensureSpotlight(league);
  if (!s || !league) return;
  const w = Number(week);
  if (!w) return;
  try {
    snapshotRace(league);
  } catch (err) { console.error('award race failed', err); }
  if (w >= 1 && w <= 18) {
    try {
      const honors = weeklyHonors(league, w);
      if (honors?.awards?.length) {
        const key = `honors:${league.seasonYear}:${w}`;
        if (!s.newsKeys[key]) {
          s.newsKeys[key] = true;
          const head = honors.awards.map((a) => `${a.name} (${a.teamAbbr})`);
          pushLeagueNews(league, newsItem({
            type: 'honor',
            headline: `Week ${w} honours: ${head[0]}${head[1] ? ` and ${head[1]}` : ''} lead the way`,
            body: `Players of the Week — ${honors.awards.map((a) => `${a.conference} ${a.side === 'offense' ? 'Offense' : 'Defense'}: ${a.name}, ${a.teamAbbr} (${a.line})`).join('; ')}.`,
            teamId: honors.awards[0].teamId,
            relatedTeamIds: honors.awards.map((a) => a.teamId).filter(Boolean),
            playerId: honors.awards[0].playerId,
            priority: league.playerTeamId && honors.awards.some((a) => a.teamId === league.playerTeamId) ? 2 : 1,
            week: w,
            season: league.seasonYear,
            phase: league.phase,
          }));
        }
      }
      // a month's games are complete: Player of the Month for each conference
      for (const m of SEASON_MONTHS) {
        const last = m.weeks[m.weeks.length - 1];
        if (last !== w) continue;
        const month = monthlyHonors(league, m.id);
        if (!month?.awards?.length) continue;
        const key = `month:${league.seasonYear}:${m.id}`;
        if (s.newsKeys[key]) continue;
        s.newsKeys[key] = true;
        pushLeagueNews(league, newsItem({
          type: 'honor',
          headline: `${m.label} honours: ${month.awards.map((a) => a.name).join(' and ')} named Player of the Month`,
          body: month.awards.map((a) => `${a.conference}: ${a.name}, ${a.pos} ${a.teamAbbr} — ${a.line}`).join('; ') + '.',
          teamId: month.awards[0].teamId,
          relatedTeamIds: month.awards.map((a) => a.teamId).filter(Boolean),
          playerId: month.awards[0].playerId,
          priority: 2,
          week: w,
          season: league.seasonYear,
          phase: league.phase,
        }));
      }
    } catch (err) { console.error('honours failed', err); }
  }
}
