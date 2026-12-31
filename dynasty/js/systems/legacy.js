/* ============================================================
   legacy.js — the one continuous NFL history database
   ============================================================
   Every real championship, award, Hall of Fame class, retired
   number, team record and record holder lives in league.history.
   Fictional seasons add to the same lists; nothing real is ever
   erased. Real Hall of Fame and retired-number snapshots are
   parsed from the bundled Wikipedia pages once at load.
   ============================================================ */

import { clamp, round, uid, num } from '../core/util.js';
import { calcOverall } from '../core/player.js';
import {
  FRANCHISE_HISTORY, HISTORY_SOURCES, ALL_TIME_RECORDS, LEGENDARY_PLAYERS,
  REAL_TIMELINE, nflChampionshipRows, nflApMvpRows,
} from '../data/nflhistory.js';

export const LEGACY_VERSION = 1;
export const VERIFIED_THROUGH = 2025;
export const HOF_RULES = {
  minSeasons: 5,
  waitingYears: 5,
  maxPerYear: 3,
  scoreCut: 70,
  cutLineRatio: 0.82,
  coachMinSeasons: 8,
  coachMinWins: 80,
  coachScoreCut: 55,
  ownerTitlesForHof: 3,
};

const ROMAN = [
  [1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'],
  [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I'],
];

export function roman(n) {
  let v = Math.max(1, Math.round(Number(n) || 1));
  let out = '';
  for (const [value, sym] of ROMAN) {
    while (v >= value) { out += sym; v -= value; }
  }
  return out;
}

/* ============================================================
   TEAM NAME RESOLUTION
   ============================================================ */

const TEAM_ALIASES = {
  'arizona cardinals': 'ARI', 'chicago cardinals': 'ARI', 'st. louis cardinals': 'ARI',
  'phoenix cardinals': 'ARI', 'racine cardinals': 'ARI', 'racine normals': 'ARI',
  'chicago staleys': 'CHI', 'decatur staleys': 'CHI', 'chicago bears': 'CHI',
  'portsmouth spartans': 'DET', 'detroit lions': 'DET',
  'green bay packers': 'GB',
  'cleveland rams': 'LA', 'los angeles rams': 'LA', 'st. louis rams': 'LA',
  'baltimore colts': 'IND', 'indianapolis colts': 'IND',
  'boston patriots': 'NE', 'new england patriots': 'NE',
  'boston redskins': 'WAS', 'washington redskins': 'WAS',
  'washington football team': 'WAS', 'washington commanders': 'WAS',
  'oakland raiders': 'LV', 'los angeles raiders': 'LV', 'las vegas raiders': 'LV',
  'los angeles chargers': 'LAC', 'san diego chargers': 'LAC',
  'houston oilers': 'TEN', 'tennessee oilers': 'TEN', 'tennessee titans': 'TEN',
  'new york titans': 'NYJ', 'new york jets': 'NYJ',
  'pittsburgh pirates': 'PIT', 'pittsburgh steelers': 'PIT',
  'dallas texans': 'KC',
  'new york giants': 'NYG', 'philadelphia eagles': 'PHI',
  'seattle seahawks': 'SEA', 'san francisco 49ers': 'SF',
  'tampa bay buccaneers': 'TB', 'buffalo bills': 'BUF', 'miami dolphins': 'MIA',
  'cincinnati bengals': 'CIN', 'cleveland browns': 'CLE', 'dallas cowboys': 'DAL',
  'denver broncos': 'DEN', 'houston texans': 'HOU', 'jacksonville jaguars': 'JAX',
  'kansas city chiefs': 'KC', 'minnesota vikings': 'MIN',
  'atlanta falcons': 'ATL', 'carolina panthers': 'CAR', 'new orleans saints': 'NO',
  'baltimore ravens': 'BAL',
};

const norm = (s) => String(s ?? '')
  .replace(/\([^)]*\)/g, ' ')
  .replace(/\s+/g, ' ')
  .trim().toLowerCase();

/** Resolve a historical club name to the current franchise id, if it has one. */
export function resolveTeamId(league, name) {
  const raw = String(name ?? '').trim();
  if (!raw || !league?.teams) return null;
  if (league.teams[raw]) return raw;
  const key = norm(raw);
  const aliased = TEAM_ALIASES[key];
  if (aliased && league.teams[aliased]) return aliased;
  for (const t of Object.values(league.teams)) {
    if (t.id === raw) return t.id;
    if (norm(t.fullName) === key || norm(t.city + ' ' + t.name) === key) return t.id;
  }
  return null;
}

const playerName = (p) => (p ? `${p.firstName ?? ''} ${p.lastName ?? ''}`.trim() : 'A player');

function cleanWikiName(raw) {
  let s = String(raw ?? '');
  const styleAt = s.indexOf('.mw-parser-output');
  if (styleAt >= 0) s = s.slice(0, styleAt);
  s = s.replace(/\[\d+\]/g, '').replace(/\[[a-z]\]/gi, '').replace(/\s+/g, ' ').trim();
  s = s.replace(/[\s*†‡§^]+$/g, '').trim();
  return s;
}

/* ============================================================
   STATE
   ============================================================ */

export function legacyState(league) {
  if (!league) return null;
  if (!league.history) league.history = {};
  const history = league.history;
  for (const key of ['seasons', 'champions', 'awards', 'allPro']) {
    if (!Array.isArray(history[key])) history[key] = [];
  }
  if (!Array.isArray(history.hallOfFame)) history.hallOfFame = [];
  if (!Array.isArray(history.timeline)) history.timeline = [];
  if (!Array.isArray(history.allDecade)) history.allDecade = [];
  if (!Array.isArray(history.nfl100)) history.nfl100 = [];
  if (!Array.isArray(history.proBowls)) history.proBowls = [];
  if (!Array.isArray(history.allProHistory)) history.allProHistory = [];
  if (!history.records || typeof history.records !== 'object' || Array.isArray(history.records)) {
    history.records = {};
  }
  if (!history.legacy || typeof history.legacy !== 'object') {
    history.legacy = {
      version: LEGACY_VERSION,
      verifiedThrough: VERIFIED_THROUGH,
      sources: HISTORY_SOURCES,
    };
  }
  return history;
}

const got = (history, key) => !!(history.legacy && history.legacy[key]);

function markSeed(history, key) {
  if (!history.legacy) history.legacy = {};
  history.legacy[key] = true;
  history.legacy.updatedAt = Date.now();
}

export function totalTitles(league, teamOrId) {
  const id = typeof teamOrId === 'string' ? teamOrId : teamOrId?.id;
  if (!league || !id) return 0;
  let n = 0;
  for (const c of league.history?.champions ?? []) {
    if (c.teamId === id && (c.league === 'NFL' || c.league === 'APFA' || c.kind === 'SB' || c.kind === 'Championship')) n++;
  }
  return n;
}

/* ============================================================
   REAL CHAMPIONSHIPS / AWARDS / RECORDS / TIMELINE
   ============================================================ */

function seedChampionships(league, history) {
  if (got(history, 'championshipsSeeded')) return;
  const existing = new Set(
    history.champions.filter((c) => c && c.era === 'real')
      .map((c) => `${c.year}|${c.title}|${c.teamName}`),
  );
  for (const row of nflChampionshipRows()) {
    const title = row.title ?? `${row.league} championship`;
    const key = `${row.season}|${title}|${row.winner}`;
    if (existing.has(key)) continue;
    existing.add(key);
    const teamId = resolveTeamId(league, row.winner);
    const oppId = resolveTeamId(league, row.loser);
    const isSB = row.league === 'SB';
    const isNFL = row.league === 'NFL' || row.league === 'APFA';
    const kind = isSB ? 'SB' : isNFL ? 'Championship' : row.league;
    history.champions.push({
      id: `real_${kind}_${row.season}_${row.title}`.replace(/\s+/g, '_'),
      key: `real:${kind}:${row.season}:${title}`,
      year: row.season,
      season: row.season,
      league: isSB || isNFL ? 'NFL' : row.league,
      kind,
      title,
      teamId,
      teamName: row.winner,
      opponentId: oppId,
      opponentName: row.loser,
      coach: null,
      record: null,
      score: row.winnerScore != null ? {
        home: row.winnerScore, away: row.loserScore,
        homeId: teamId, awayId: oppId,
      } : null,
      mvp: row.mvp ? { name: row.mvp, season: row.season } : null,
      venue: row.venue, city: row.city, date: row.date,
      era: 'real',
      source: 'champions',
    });
  }
  markSeed(history, 'championshipsSeeded');
}

function addRealAward(history, year, award) {
  let entry = history.awards.find((a) => a && a.year === year);
  if (!entry) {
    entry = { year, awards: [], era: 'real' };
    history.awards.push(entry);
  }
  if (!Array.isArray(entry.awards)) entry.awards = [];
  const exists = entry.awards.some((a) =>
    a && a.id === award.id && a.playerName === award.playerName);
  if (!exists) entry.awards.push({ ...award, era: 'real' });
}

function seedAwards(league, history) {
  if (got(history, 'awardsSeeded')) return;
  for (const row of nflApMvpRows()) {
    addRealAward(history, row.year, {
      id: 'MVP', playerName: row.playerName,
      teamId: resolveTeamId(league, row.teamAbbr), pos: row.pos,
      stats: null, season: row.year, year: row.year,
      source: 'Associated Press',
    });
  }
  for (const c of history.champions) {
    if (!c || c.era !== 'real' || c.kind !== 'SB' || !c.mvp?.name) continue;
    let teamAbbr = c.teamName;
    if (c.title === 'Super Bowl V' || c.title === 'Super Bowl XII') teamAbbr = 'Dallas Cowboys';
    const names = c.mvp.name.split(/\s*&\s*/);
    for (const name of names) {
      addRealAward(history, c.year, {
        id: 'SBMVP', playerName: name.trim(),
        teamId: resolveTeamId(league, teamAbbr), pos: null,
        stats: null, season: c.year, year: c.year,
        source: 'Super Bowl MVP',
      });
    }
  }
  history.awards.sort((a, b) => (b.year ?? 0) - (a.year ?? 0));
  markSeed(history, 'awardsSeeded');
}

function seedRecords(league, history) {
  if (got(history, 'recordsSeeded')) return;
  for (const record of ALL_TIME_RECORDS) {
    if (history.records[record.id]) continue;
    history.records[record.id] = {
      ...record,
      history: (record.history ?? []).map((h) => ({ ...h, era: 'real' })),
      historyLog: [],
      shared: (record.history ?? []).filter((h) => h.value === record.value)
        .map((h) => ({ holder: h.holder, team: h.team, season: h.season, era: 'real' })),
      era: 'real',
      seededAt: Date.now(),
    };
  }
  markSeed(history, 'recordsSeeded');
}

function seedTimeline(league, history) {
  if (got(history, 'timelineSeeded')) return;
  REAL_TIMELINE.forEach((ev, i) => {
    const id = `evt_real_${ev.year}_${i}`;
    if (history.timeline.some((x) => x && x.id === id)) return;
    history.timeline.push({
      id, ...ev, era: 'real', source: 'timeline',
      order: ev.year * 10000 + (i + 1),
    });
  });
  history.timeline.sort((a, b) => (b.year ?? 0) - (a.year ?? 0) || (b.order ?? 0) - (a.order ?? 0));
  markSeed(history, 'timelineSeeded');
}

function seedFranchises(league, history) {
  history.legacy = history.legacy || { version: LEGACY_VERSION };
  history.legacy.realTitlesByTeam = history.legacy.realTitlesByTeam || {};
  for (const [abbr, real] of Object.entries(FRANCHISE_HISTORY)) {
    const team = league.teams?.[abbr];
    if (!team) continue;
    const h = (team.history ||= { titles: [], playoffApps: 0, seasons: 0, legendIds: [], championSeasons: [], lastTitle: null, bestSeason: null });
    if (!h.legacyNames) h.legacyNames = real.names;
    if (!h.legacyStadiums) h.legacyStadiums = real.stadiums;
    if (!h.legacyRelocations) h.legacyRelocations = real.relocations;
    if (!h.allTime) h.allTime = { ...real.allTime };
    if (!h.playoffs) h.playoffs = { ...real.playoffs };
    if (h.originalName == null) h.originalName = real.original;
    if (!Array.isArray(team.retiredNumbers)) team.retiredNumbers = [];
    team.retiredNumbers = team.retiredNumbers.filter((x) => x && (x.era !== 'real' || x.teamId === team.id));
    const realTitles = history.champions.filter((c) =>
      c && c.teamId === team.id && c.era === 'real'
      && (c.league === 'NFL' || c.kind === 'SB' || c.kind === 'Championship')).length;
    h.realTitles = realTitles;
    h.legacyTitles = realTitles;
    history.legacy.realTitlesByTeam[team.id] = realTitles;
  }
}

/* ============================================================
   SNAPSHOT PARSING — Hall of Fame and retired numbers
   ============================================================ */

let snapshotPromise = null;
const snapshots = { hof: [], retired: [], loaded: false };

function parseHofHtml(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const tables = [...doc.querySelectorAll('table')];
  const map = new Map();
  for (const t of tables) {
    const rows = [...t.querySelectorAll('tr')];
    if (!rows.length) continue;
    const head = [...rows[0].children].map((c) => c.textContent.trim().toLowerCase());
    const iName = head.findIndex((h) => h.includes('inductee'));
    const iClass = head.findIndex((h) => h.includes('class'));
    const iPos = head.findIndex((h) => h.includes('position'));
    const iTeam = head.findIndex((h) => h.includes('team'));
    const iYears = head.findIndex((h) => h.includes('years'));
    if (iName < 0 || iClass < 0 || iTeam < 0) continue;
    for (const tr of rows.slice(1)) {
      const cells = [...tr.children].map((c) => c.textContent.replace(/\s+/g, ' ').trim());
      if (cells.length <= Math.max(iName, iClass, iTeam)) continue;
      const name = cleanWikiName(cells[iName]);
      const cls = Number(cells[iClass]);
      if (!name || !Number.isFinite(cls)) continue;
      const key = `${cls}|${name.toLowerCase()}`;
      let e = map.get(key);
      if (!e) {
        e = { name, classYear: cls, pos: '', teams: [] };
        map.set(key, e);
      }
      if (iPos >= 0 && cells[iPos]) {
        const p = cells[iPos].replace(/\s*Pre-Modern Era:[\s\S]*/i, '').trim();
        if (p && !e.pos.split(' / ').includes(p)) e.pos = e.pos ? `${e.pos} / ${p}` : p;
      }
      if (iTeam >= 0 && cells[iTeam]) {
        const team = `${cells[iTeam]}${iYears >= 0 && cells[iYears] ? ` (${cells[iYears]})` : ''}`;
        if (!e.teams.includes(team)) e.teams.push(team);
      }
    }
  }
  return [...map.values()];
}

function parseRetiredHtml(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const out = [];
  const seen = new Set();
  let currentTeam = null;
  for (const table of doc.querySelectorAll('table')) {
    const rows = [...table.querySelectorAll('tr')];
    for (const tr of rows) {
      const cells = [...tr.children].map((c) => c.textContent.replace(/\s+/g, ' ').trim());
      if (cells.length < 4) continue;
      const num = Number(cells[1]);
      if (!Number.isFinite(num) || num < 0 || num > 99) continue;
      const name = cleanWikiName(cells[0]);
      if (!name) continue;
      let teamName = null;
      let tenure = '';
      let year = null;
      for (let i = 2; i < cells.length; i++) {
        const c = cells[i];
        if (!c) continue;
        if (/^(19|20)\d{2}$/.test(c) && year == null) { year = Number(c); continue; }
        if (/(19|20)\d{2}\s*[–-]\s*(19|20)?\d{2,4}/.test(c) || /\d{4}\s*[–-]\s*\d{2,4}/.test(c)) {
          if (!tenure) tenure = c;
          continue;
        }
        if (/^[A-Za-z][A-Za-z.\s&'-]+$/.test(c) && c.length >= 3) {
          teamName = cleanWikiName(c);
        }
      }
      if (teamName) currentTeam = teamName;
      else teamName = currentTeam;
      if (!teamName) continue;
      const key = `${num}|${teamName}|${name}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        playerName: name, number: num, teamName,
        tenure: tenure || '', yearRetired: year,
      });
    }
  }
  return out;
}

async function parseSnapshotFile(path, kind) {
  try {
    const res = await fetch(path, { cache: 'force-cache' });
    if (!res.ok) return [];
    const html = await res.text();
    return kind === 'hof' ? parseHofHtml(html) : parseRetiredHtml(html);
  } catch {
    return [];
  }
}

export async function loadSnapshots() {
  if (snapshotPromise) return snapshotPromise;
  snapshotPromise = (async () => {
    const [hof, retired] = await Promise.all([
      parseSnapshotFile('assets/data/history/hof.html', 'hof'),
      parseSnapshotFile('assets/data/history/retired.html', 'retired'),
    ]);
    if (hof.length) snapshots.hof = hof;
    if (retired.length) snapshots.retired = retired;
    snapshots.loaded = true;
    return snapshots;
  })();
  return snapshotPromise;
}

function seedHof(league, history) {
  if (got(history, 'hofSeeded')) return;
  if (!snapshots.hof.length) return;
  const have = new Set(history.hallOfFame.filter((e) => e && e.era === 'real').map((e) => e.realKey));
  let n = 0;
  for (const ech of snapshots.hof) {
    const realKey = `${ech.classYear}|${ech.name.toLowerCase()}`;
    if (have.has(realKey)) continue;
    have.add(realKey);
    history.hallOfFame.push({
      id: `hof_real_${ech.classYear}_${n++}`,
      realKey,
      playerId: null,
      name: ech.name,
      pos: ech.pos || 'Contributor',
      teams: [],
      teamsText: ech.teams.join('; '),
      seasons: null,
      years: ech.teams.map((t) => {
        const m = /\(([^)]+)\)\s*$/.exec(t);
        return m ? m[1] : '';
      }).filter(Boolean).join('; '),
      score: null,
      totals: null,
      awards: [],
      proBowls: null,
      allPro: null,
      titles: null,
      inductedYear: ech.classYear,
      inducted: ech.classYear,
      deferred: false,
      era: 'real',
      role: ech.pos || 'Contributor',
    });
  }
  history.hallOfFame.sort((a, b) => (b.inductedYear ?? 9999) - (a.inductedYear ?? 9999));
  markSeed(history, 'hofSeeded');
}

function seedRetired(league, history) {
  if (got(history, 'retiredSeeded')) return;
  if (!snapshots.retired.length) return;
  for (const row of snapshots.retired) {
    const teamId = resolveTeamId(league, row.teamName);
    const team = teamId ? league.teams[teamId] : null;
    if (!team) continue;
    team.retiredNumbers = team.retiredNumbers || [];
    const exists = team.retiredNumbers.some((x) => x && x.era === 'real'
      && x.number === row.number && x.playerName === row.playerName);
    if (exists) continue;
    team.retiredNumbers.push({
      id: `ret_real_${teamId}_${row.number}`,
      teamId,
      number: row.number,
      playerName: row.playerName,
      pos: null,
      years: row.tenure || '',
      yearRetired: row.yearRetired,
      reason: 'Retired by the franchise',
      era: 'real',
    });
  }
  markSeed(history, 'retiredSeeded');
}

/* ============================================================
   TEAM HISTORY AND THE RECORD BOOK
   ============================================================ */

const recordStr = (w, l, t = 0) => `${w}-${l}${t ? `-${t}` : ''}`;
const teamFor = (league, id) => league?.teams?.[id] ?? null;
const teamLabel = (league, id, fallback = '') => teamFor(league, id)?.fullName ?? fallback;

function syncTeamHistory(league, history) {
  const seasonOver = ['awards', 'offseason', 'combine', 'freeagency', 'prodays', 'draft', 'trainingcamp'].includes(league.phase);
  for (const team of Object.values(league.teams ?? {})) {
    const h = (team.history ||= { titles: [], playoffApps: 0, seasons: 0, legendIds: [], championSeasons: [], lastTitle: null, bestSeason: null });
    if (!h.allTime) h.allTime = { gp: 0, w: 0, l: 0, t: 0 };
    if (!h.playoffs) h.playoffs = { gp: 0, w: 0, l: 0 };
    if (!Array.isArray(team.retiredNumbers)) team.retiredNumbers = [];
    if (seasonOver && h.lastCountedSeason !== league.seasonIndex) {
      const r = team.record ?? {};
      const w = r.w ?? 0, l = r.l ?? 0, t = r.t ?? 0;
      if (w + l + t > 0) {
        h.allTime.gp += w + l + t;
        h.allTime.w += w;
        h.allTime.l += l;
        h.allTime.t += t;
        h.lastCountedSeason = league.seasonIndex;
        h.allTimeUpdated = league.seasonYear;
      }
    }
    if (league.playoffs?.champion && h.lastCountedPlayoffs !== league.seasonIndex) {
      let pw = 0, pl = 0;
      for (const round of league.playoffs.rounds ?? []) {
        for (const g of round.games ?? []) {
          if (!g.completed || !g.winner) continue;
          if (g.winner === team.id) pw++;
          else if (g.home === team.id || g.away === team.id) pl++;
        }
      }
      if (pw + pl > 0) {
        h.playoffs.gp += pw + pl;
        h.playoffs.w += pw;
        h.playoffs.l += pl;
        h.lastCountedPlayoffs = league.seasonIndex;
        h.playoffsUpdated = league.seasonYear;
      }
    }
  }
}

function currentCareerTotal(player, stat) {
  return (player?.career?.totals?.[stat] ?? 0) + (player?.seasonStats?.[stat] ?? 0);
}

function noteRecord(league, history, record, data) {
  if (!record) return null;
  const value = round(Number(data.value) || 0, 2);
  if (!Number.isFinite(value) || value <= 0) return null;
  const current = Number(record.value) || 0;
  if (value + 0.05 < current) return null;
  const holder = data.holder ?? 'Unknown';
  const teamId = data.teamId ?? null;
  const teamName = teamLabel(league, teamId, data.team ?? holder);
  const season = data.season ?? league.seasonYear;
  const event = {
    id: uid('rec'),
    recordId: record.id,
    recordLabel: record.label,
    oldValue: current,
    oldHolder: record.holder,
    oldTeam: record.team,
    oldSeason: record.season,
    newValue: value,
    holder,
    teamId,
    team: teamName,
    season,
    seasonIndex: league.seasonIndex,
    week: data.week ?? league.week ?? null,
    game: data.game ?? null,
    playerId: data.playerId ?? null,
    era: 'franchise',
    date: Date.now(),
    covered: false,
  };
  record.historyLog = record.historyLog ?? [];
  record.shared = record.shared ?? [];

  if (Math.abs(value - current) <= 0.05) {
    if (record.shared.some((x) => x.holder === holder)) return null;
    if (record.holder === holder) return null;
    if ((record.history ?? []).some((h) => h.holder === holder && Math.abs((h.value ?? -1) - current) <= 0.05)) return null;
    record.shared.push({ holder, teamId, team: teamName, season, era: 'franchise' });
    record.historyLog.push(event);
    if (record.historyLog.length > 30) record.historyLog.length = 30;
    return event;
  }

  const previous = {
    value: current, holder: record.holder, team: record.team,
    season: record.season, era: record.era ?? 'real',
  };
  record.history = record.history ?? [];
  record.history.unshift(previous);
  if (record.history.length > 16) record.history.length = 16;
  record.value = value;
  record.holder = holder;
  record.team = teamName;
  record.teamId = teamId;
  record.season = season;
  record.playerId = data.playerId ?? null;
  record.era = 'franchise';
  record.updatedAt = Date.now();
  record.shared = [];
  record.historyLog.push(event);
  if (record.historyLog.length > 30) record.historyLog.length = 30;
  return event;
}

function syncPlayoffStats(league, history) {
  history.legacy = history.legacy || {};
  history.legacy.playoffApplied = history.legacy.playoffApplied || {};
  if (league.phase === 'preseason'
    && history.legacy.playoffSeasonReset !== league.seasonIndex) {
    for (const team of Object.values(league.teams ?? {})) {
      for (const p of team.roster ?? []) p.playoffSeason = {};
    }
    history.legacy.playoffSeasonReset = league.seasonIndex;
  }
  for (const game of league.schedule ?? []) {
    if (!game?.playoff || !game.completed || !game.result) continue;
    const gid = game.result.id ?? `${game.week}:${game.home}:${game.away}`;
    if (history.legacy.playoffApplied[gid]) continue;
    history.legacy.playoffApplied[gid] = true;
    for (const line of game.result.players ?? []) {
      const team = teamFor(league, line.teamId);
      const p = (team?.roster ?? []).find((x) => x.id === line.id);
      if (!p) continue;
      p.playoffCareer = p.playoffCareer || {};
      p.playoffSeason = p.playoffSeason || {};
      for (const [k, v] of Object.entries(line)) {
        if (typeof v !== 'number' || ['overall', 'jersey', 'rating', 'ypa', 'ypc', 'ypr', 'cmpPct', 'puntAvg'].includes(k)) continue;
        p.playoffCareer[k] = (p.playoffCareer[k] ?? 0) + v;
        p.playoffSeason[k] = (p.playoffSeason[k] ?? 0) + v;
      }
    }
  }
}

/** Update every record in the unified book from the current simulation. */
export function updateRecords(league, history = legacyState(league)) {
  if (!league || !history) return;
  syncPlayoffStats(league, history);
  const records = Object.values(history.records ?? {});
  if (!records.length) return;

  for (const record of records) {
    const stat = record.stat;
    if (!stat) continue;

    if (record.category === 'individualCareer') {
      let best = null;
      for (const team of Object.values(league.teams ?? {})) {
        for (const p of team.roster ?? []) {
          const v = currentCareerTotal(p, stat);
          if (!v) continue;
          if (!best || v > best.v) best = { v, p, team };
        }
      }
      if (best && best.v >= (record.value ?? 0)) {
        noteRecord(league, history, record, {
          value: best.v, holder: playerName(best.p),
          teamId: best.team.id, season: league.seasonYear,
          playerId: best.p.id,
        });
      }
    } else if (record.category === 'individualSeason') {
      let best = null;
      for (const team of Object.values(league.teams ?? {})) {
        for (const p of team.roster ?? []) {
          const s = p.seasonStats;
          if (!s?.games) continue;
          const v = s[stat] ?? 0;
          if (!v) continue;
          if (!best || v > best.v) best = { v, p, team };
        }
      }
      if (best && best.v >= (record.value ?? 0)) {
        noteRecord(league, history, record, {
          value: best.v, holder: playerName(best.p),
          teamId: best.team.id, season: league.seasonYear,
          playerId: best.p.id,
        });
      }
    } else if (record.category === 'individualGame') {
      let best = null;
      for (const game of league.schedule ?? []) {
        if (!game?.completed || !game.result) continue;
        for (const line of game.result.players ?? []) {
          const v = line[stat] ?? 0;
          if (!v) continue;
          if (!best || v > best.v) {
            best = {
              v, line, game,
              gameInfo: {
                seasonIndex: league.seasonIndex, week: game.week,
                home: game.home, away: game.away,
              },
            };
          }
        }
      }
      if (best && best.v >= (record.value ?? 0)) {
        noteRecord(league, history, record, {
          value: best.v, holder: best.line.name ?? 'A player',
          teamId: best.line.teamId, season: league.seasonYear,
          week: best.game.week, game: best.gameInfo,
          playerId: best.line.id,
        });
      }
    } else if (record.category === 'team') {
      for (const team of Object.values(league.teams ?? {})) {
        let v = 0;
        if (record.id === 't_wins') v = team.record?.w ?? 0;
        else if (record.id === 't_points') v = team.seasonStats?.points ?? 0;
        else if (record.id === 't_championships') v = totalTitles(league, team);
        else if (record.id === 't_playoffWins') v = team.history?.playoffs?.w ?? 0;
        if (!v) continue;
        if (v >= (record.value ?? 0)) {
          noteRecord(league, history, record, {
            value: v, holder: team.fullName, teamId: team.id,
            season: league.seasonYear,
          });
        }
      }
    } else if (record.category === 'postseason') {
      let best = null;
      for (const team of Object.values(league.teams ?? {})) {
        for (const p of team.roster ?? []) {
          const v = p.playoffCareer?.[stat] ?? 0;
          if (!v) continue;
          if (!best || v > best.v) best = { v, p, team };
        }
      }
      if (best && best.v >= (record.value ?? 0)) {
        noteRecord(league, history, record, {
          value: best.v, holder: playerName(best.p),
          teamId: best.team.id, season: league.seasonYear,
          playerId: best.p.id,
        });
      }
    }
  }
}

/* ============================================================
   CHAMPIONSHIPS, AWARDS AND TIMELINE — fictional additions
   ============================================================ */

export function addTimeline(league, ev) {
  const history = legacyState(league);
  const year = Number(ev.year ?? league.seasonYear) || league.seasonYear;
  const entry = {
    id: uid('evt'),
    era: 'franchise',
    source: 'franchise',
    ...ev,
    year,
    season: year,
    seasonIndex: league.seasonIndex,
    at: Date.now(),
    order: year * 10000 + 5000 + (league.seasonIndex ?? 0) * 100 + (league.week ?? 0),
  };
  history.timeline.unshift(entry);
  if (history.timeline.length > 500) history.timeline.length = 500;
  return entry;
}

/** Add a fictional championship (the Super Bowl era continues) to the same list. */
export function addChampionship(league, data) {
  if (!league || !data?.team) return null;
  const history = legacyState(league);
  seedChampionships(league, history);
  const team = typeof data.team === 'string' ? teamFor(league, data.team) : data.team;
  if (!team) return null;
  const key = `franchise:${league.seasonIndex}:${team.id}`;
  const existing = history.champions.find((c) => c && c.key === key);
  if (existing) return existing;
  const sbPlayed = history.champions.filter((c) => c
    && ((c.era === 'real' && c.kind === 'SB') || (c.era === 'franchise' && c.kind === 'SB'))).length;
  const number = data.superBowl ?? (sbPlayed + 1);
  const title = data.title ?? `Super Bowl ${roman(number)}`;
  const opponent = data.opponent ? teamFor(league, data.opponent) : null;
  const score = data.score ?? null;
  const mvp = data.mvp ? { name: data.mvp.name ?? null, teamId: data.mvp.teamId ?? null, pos: data.mvp.pos ?? null } : null;
  const entry = {
    id: uid('champ'),
    key,
    year: league.seasonYear,
    season: league.seasonYear,
    seasonIndex: league.seasonIndex,
    league: 'NFL',
    kind: 'SB',
    title,
    superBowl: number,
    teamId: team.id,
    teamName: team.fullName,
    opponentId: opponent?.id ?? data.opponent ?? null,
    opponentName: opponent?.fullName ?? data.opponentName ?? null,
    record: { ...team.record },
    score: score ? {
      home: score.home ?? score.homeScore ?? 0,
      away: score.away ?? score.awayScore ?? 0,
      homeId: score.homeId ?? team.id,
      awayId: score.awayId ?? opponent?.id ?? null,
    } : null,
    mvp,
    venue: data.venue ?? null,
    city: data.city ?? null,
    date: data.date ?? new Date().toISOString().slice(0, 10),
    era: 'franchise',
    source: 'championship',
  };
  history.champions.push(entry);
  addTimeline(league, {
    year: league.seasonYear,
    title: `${team.fullName} win ${title}`,
    text: `${team.fullName} are the ${league.seasonYear} champions${mvp?.name ? `; ${mvp.name} is the game's MVP` : ''}.`,
    teamId: team.id,
    recordId: null,
    source: 'championship',
  });
  return entry;
}

export function awardsByYear(league) {
  const history = legacyState(league);
  return (history?.awards ?? []).slice().sort((a, b) => (b.year ?? 0) - (a.year ?? 0));
}

export function awardsForYear(league, year) {
  return awardsByYear(league).find((a) => a.year === Number(year)) ?? null;
}

export function championships(league) {
  const history = legacyState(league);
  return (history?.champions ?? []).slice().sort((a, b) =>
    (b.year ?? 0) - (a.year ?? 0)
    || (a.kind === 'SB' ? 1 : 0) - (b.kind === 'SB' ? 1 : 0)
    || (b.superBowl ?? 0) - (a.superBowl ?? 0));
}

/* ============================================================
   HALL OF FAME — one list, real and fictional
   ============================================================ */

export function hallOfFame(league) {
  const history = legacyState(league);
  return (history?.hallOfFame ?? []).slice().sort((a, b) =>
    (b.inductedYear ?? 0) - (a.inductedYear ?? 0) || String(a.name).localeCompare(String(b.name)));
}

export function hofMembersForTeam(league, teamId) {
  const team = teamFor(league, teamId);
  if (!team) return [];
  const names = [team.fullName, team.city, team.name].filter(Boolean).map((s) => String(s).toLowerCase());
  return hallOfFame(league).filter((h) => {
    if ((h.teams ?? []).includes(teamId)) return true;
    const txt = String(h.teamsText ?? h.years ?? '').toLowerCase();
    return names.some((n) => n && txt.includes(n));
  });
}

function coachScore(coach) {
  const c = coach?.career ?? {};
  const wins = c.wins ?? 0;
  const losses = c.losses ?? 0;
  const seasons = c.seasons ?? 0;
  const titles = c.titles ?? 0;
  const wp = wins + losses ? wins / (wins + losses) : 0;
  return round(seasons * 2.4 + wins * 0.16 + titles * 9 + wp * 14 + (coach?.overall ?? 60) * 0.1, 1);
}

/** Evaluate fictional head coaches and owners for the Hall of Fame. */
export function evaluateCoaches(league, history = legacyState(league)) {
  if (!league || !history) return;
  const marker = `coach:${league.seasonIndex}`;
  if (history.legacy?.coachEvaluated === marker) return;
  history.legacy = history.legacy || {};
  for (const team of Object.values(league.teams ?? {})) {
    const hc = team.coaches?.HC;
    if (hc && !hc.hof) {
      const c = hc.career ?? {};
      const seasons = c.seasons ?? 0;
      const wins = c.wins ?? 0;
      const score = coachScore(hc);
      if (seasons >= HOF_RULES.coachMinSeasons && wins >= HOF_RULES.coachMinWins
        && score >= HOF_RULES.coachScoreCut) {
        hc.hof = true;
        history.hallOfFame.push({
          id: uid('hof'),
          playerId: null,
          coachId: hc.id,
          name: playerName(hc),
          pos: 'HC',
          role: 'Coach',
          teams: [team.id],
          teamsText: `${team.fullName} (${seasons} seasons)`,
          seasons,
          years: `${hc.hiredYear ?? league.seasonYear - seasons}–${league.seasonYear}`,
          score,
          totals: null,
          awards: [],
          proBowls: null,
          allPro: null,
          titles: c.titles ?? 0,
          inductedYear: league.seasonYear + HOF_RULES.waitingYears,
          deferred: true,
          era: 'franchise',
        });
        addTimeline(league, {
          year: league.seasonYear,
          title: `${playerName(hc)} selected to the Hall of Fame`,
          text: `${playerName(hc)} is part of the Hall of Fame class of ${league.seasonYear + HOF_RULES.waitingYears} after ${wins} wins and ${seasons} seasons with the ${team.fullName}.`,
          teamId: team.id,
        });
      }
    }
    if (!team.ownerHof && totalTitles(league, team) >= HOF_RULES.ownerTitlesForHof) {
      const already = history.hallOfFame.some((h) => h.ownerTeamId === team.id);
      if (!already) {
        team.ownerHof = true;
        history.hallOfFame.push({
          id: uid('hof'),
          playerId: null,
          ownerTeamId: team.id,
          name: team.ownerName ?? `The owner of the ${team.fullName}`,
          pos: 'Owner',
          role: 'Team owner',
          teams: [team.id],
          teamsText: `${team.fullName} (${totalTitles(league, team)} championships)`,
          seasons: team.history?.seasons ?? 0,
          years: `${team.founded}–${league.seasonYear}`,
          score: null,
          totals: null,
          awards: [],
          proBowls: null,
          allPro: null,
          titles: totalTitles(league, team),
          inductedYear: league.seasonYear,
          deferred: false,
          era: 'franchise',
        });
        addTimeline(league, {
          year: league.seasonYear,
          title: `${team.ownerName ?? 'The owner'} enters the Hall of Fame`,
          text: `${totalTitles(league, team)} championships have made the ${team.fullName} one of the league's defining organizations.`,
          teamId: team.id,
        });
      }
    }
  }
  history.legacy.coachEvaluated = marker;
}

/** Induct any deferred fictional Hall of Famers whose wait has ended. */
export function inductDeferred(league, history = legacyState(league)) {
  if (!league || !history) return [];
  const events = [];
  for (const entry of history.hallOfFame ?? []) {
    if (entry && entry.era === 'franchise' && entry.deferred
      && (entry.inductedYear ?? 0) <= league.seasonYear) {
      entry.deferred = false;
      entry.inducted = league.seasonYear;
      events.push(entry);
      addTimeline(league, {
        year: league.seasonYear,
        title: `${entry.name} inducted into the Hall of Fame`,
        text: `${entry.name} enters the Hall of Fame as a member of the class of ${league.seasonYear}.`,
        teamId: entry.teams?.[0] ?? null,
      });
    }
  }
  return events;
}

/* ============================================================
   RETIRED NUMBERS — real and fictional
   ============================================================ */

export function retiredNumbers(league) {
  const out = [];
  for (const team of Object.values(league?.teams ?? {})) {
    for (const r of team.retiredNumbers ?? []) {
      if (r) out.push({ ...r, teamId: r.teamId ?? team.id, teamName: team.fullName, teamAbbr: team.abbr });
    }
  }
  return out.sort((a, b) => String(a.teamAbbr).localeCompare(String(b.teamAbbr)) || (a.number ?? 0) - (b.number ?? 0));
}

/** Retire a player's jersey number for the user's franchise. */
export function retireNumber(league, team, player, reason = 'Franchise honor') {
  if (!league || !team || !player) return { ok: false, reason: 'That player is not available.' };
  team.retiredNumbers = team.retiredNumbers || [];
  const existing = team.retiredNumbers.find((r) => r.number === player.jersey);
  if (existing) return { ok: false, reason: `No. ${player.jersey} is already retired for ${playerName(existing)}.` };
  if (!Number.isFinite(Number(player.jersey))) return { ok: false, reason: 'That player has no jersey number.' };
  const entry = {
    id: uid('ret'),
    teamId: team.id,
    number: player.jersey,
    playerName: playerName(player),
    playerId: player.id,
    pos: player.pos,
    years: `${league.seasonYear - (player.experience ?? 0)}–${league.seasonYear}`,
    seasons: player.experience ?? 0,
    yearRetired: league.seasonYear,
    reason,
    era: 'franchise',
  };
  team.retiredNumbers.push(entry);
  player.jerseyRetired = true;
  addTimeline(league, {
    year: league.seasonYear,
    title: `${team.fullName} retire No. ${player.jersey}`,
    text: `${team.fullName} retire the number worn by ${playerName(player)}.`,
    teamId: team.id,
  });
  return { ok: true, entry };
}

/** An explicit user override, if they ever choose to unretire a number. */
export function unretireNumber(league, team, number) {
  if (!league || !team) return false;
  const before = team.retiredNumbers?.length ?? 0;
  team.retiredNumbers = (team.retiredNumbers ?? []).filter((r) => r.number !== Number(number));
  return (team.retiredNumbers?.length ?? 0) < before;
}

/* ============================================================
   QUERIES AND TEAM HISTORY
   ============================================================ */

export function teamHistory(league, teamId) {
  const team = teamFor(league, teamId);
  if (!team) return null;
  const history = legacyState(league);
  const real = FRANCHISE_HISTORY[team.abbr] ?? null;
  const titles = championships(league).filter((c) => c.teamId === team.id);
  return {
    team,
    real,
    founded: real?.founded ?? team.founded,
    firstSeason: real?.firstSeason ?? team.founded,
    original: team.history?.originalName ?? real?.original ?? null,
    names: team.history?.legacyNames ?? real?.names ?? [],
    relocations: team.history?.legacyRelocations ?? real?.relocations ?? [],
    stadiums: team.history?.legacyStadiums ?? real?.stadiums ?? [],
    allTime: team.history?.allTime ?? real?.allTime ?? { gp: 0, w: 0, l: 0, t: 0 },
    playoffs: team.history?.playoffs ?? real?.playoffs ?? { gp: 0, w: 0, l: 0 },
    titles,
    titleCount: totalTitles(league, team),
    retiredNumbers: (team.retiredNumbers ?? []).slice().sort((a, b) => (a.number ?? 0) - (b.number ?? 0)),
    hallOfFamers: hofMembersForTeam(league, team.id),
    seasons: (league.history?.seasons ?? []).filter((s) => s && s.champion === team.id).length,
  };
}

export function recordsFor(league, category = 'all') {
  const records = Object.values(legacyState(league)?.records ?? {});
  return records
    .filter((r) => r && (category === 'all' || r.category === category))
    .sort((a, b) => String(a.category).localeCompare(String(b.category)) || (a.label ?? '').localeCompare(b.label ?? ''));
}

export function timelineFor(league) {
  const history = legacyState(league);
  return (history?.timeline ?? []).slice().sort((a, b) =>
    (b.year ?? 0) - (a.year ?? 0) || (b.at ?? 0) - (a.at ?? 0));
}

export function legendProfiles(league) {
  const out = LEGENDARY_PLAYERS.map((p) => ({ ...p, era: 'real' }));
  const hof = hallOfFame(league).filter((h) => h && h.era === 'franchise' && h.totals).slice(0, 30);
  for (const h of hof) {
    out.push({
      id: h.id, name: h.name, pos: h.pos, teams: h.teams ?? [], years: h.years ?? '',
      hallOfFame: h.inductedYear, era: 'franchise', summary: `Inducted in ${h.inductedYear} after ${h.seasons ?? 0} seasons.`,
      career: h.totals ?? {}, links: [],
    });
  }
  return out;
}

export function recordEvents(league) {
  const history = legacyState(league);
  const out = [];
  for (const record of Object.values(history?.records ?? {})) {
    for (const ev of record?.historyLog ?? []) {
      if (ev && !ev.covered) out.push(ev);
    }
  }
  return out.sort((a, b) => (a.date ?? 0) - (b.date ?? 0));
}

export function markRecordEventCovered(league, id) {
  const history = legacyState(league);
  for (const record of Object.values(history?.records ?? {})) {
    for (const ev of record?.historyLog ?? []) {
      if (ev && ev.id === id) ev.covered = true;
    }
  }
}

export function recordEventsForSeason(league, seasonIndex) {
  const history = legacyState(league);
  const out = [];
  for (const record of Object.values(history?.records ?? {})) {
    if (record?.category !== 'individualSeason') continue;
    for (const ev of record.historyLog ?? []) {
      if (ev && !ev.covered && ev.seasonIndex === seasonIndex) out.push(ev);
    }
  }
  return out.sort((a, b) => (a.newValue ?? 0) - (b.newValue ?? 0));
}

/** The current single-season record for media record-watch stories. */
export function seasonRecord(league, stat) {
  const record = Object.values(legacyState(league)?.records ?? {})
    .find((r) => r && r.category === 'individualSeason' && r.stat === stat);
  if (!record) return null;
  return { value: record.value, name: record.holder, playerId: record.playerId, season: record.season };
}

/* ============================================================
   LOAD, SEED AND SYNC
   ============================================================ */

export async function initLegacy(league) {
  if (!league) return;
  const history = legacyState(league);
  seedChampionships(league, history);
  seedAwards(league, history);
  seedRecords(league, history);
  seedTimeline(league, history);
  seedFranchises(league, history);
  await loadSnapshots();
  seedHof(league, history);
  seedRetired(league, history);
  history.legacy.seededAt = history.legacy.seededAt ?? Date.now();
  sync(league, history);
}

export function sync(league, history = legacyState(league)) {
  if (!league || !history) return;
  seedChampionships(league, history);
  seedAwards(league, history);
  seedRecords(league, history);
  seedTimeline(league, history);
  seedFranchises(league, history);
  if (snapshots.hof.length) seedHof(league, history);
  if (snapshots.retired.length) seedRetired(league, history);
  syncTeamHistory(league, history);
  updateRecords(league, history);
  evaluateCoaches(league, history);
}

