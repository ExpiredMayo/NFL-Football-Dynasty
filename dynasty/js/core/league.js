/* ============================================================
   league.js — league state construction, season setup
   ============================================================ */

import { RNG, hashSeed } from '../core/rng.js';
import { uid, clamp, deepClone, round } from '../core/util.js';
import { TEAM_TEMPLATES, CONFERENCES, DIVISIONS, RIVAL_PAIRS, LOGO_TEMPLATES } from '../data/teams.js';
import { HEAD_COACHES, STAR_MAP, normName } from '../data/nflstars.js';
import { loadNflRosters, DATA_YEAR } from '../data/nflplayers.js';
import { makeTeam, teamRating, PHILOSOPHIES, PHILOSOPHY_MAP, OFF_PHILOSOPHIES, DEF_PHILOSOPHIES } from '../core/roster.js';
import { capForSeason } from '../core/contracts.js';
import { rescalePlayerRatings, RATING_VERSION } from './player.js';
import { buildSchedule } from '../systems/schedule.js';
import { assignDraftPicks } from '../systems/draft.js';
import { ensureDraftClass } from '../systems/prospects.js';

export const SAVE_VERSION = 1;

/** Bring an older save's player ratings onto the current overall scale. */
export function migrateRatingScale(league) {
  if (!league || (league.ratingVersion ?? 1) >= RATING_VERSION) return false;
  const seen = new WeakSet();
  const rescale = (p) => {
    if (!p || typeof p !== 'object' || seen.has(p)) return;
    seen.add(p);
    // curated stars already live on the top of the scale; only lift the rest
    const curated = p.real && STAR_MAP.has(normName(`${p.firstName ?? ''} ${p.lastName ?? ''}`));
    if (!curated) rescalePlayerRatings(p);
  };
  for (const team of Object.values(league.teams ?? {})) {
    for (const p of team?.roster ?? []) rescale(p);
  }
  for (const p of league.freeAgents ?? []) rescale(p);
  for (const p of league.draftClass ?? []) rescale(p);
  for (const p of league.draft?.prospects ?? []) rescale(p);
  for (const p of league.fantasyDraft?.pool ?? []) rescale(p);
  league.ratingVersion = RATING_VERSION;
  return true;
}

/** Season phases in order */
export const PHASES = [
  { id: 'preseason',   label: 'Preseason' },
  { id: 'regular',     label: 'Regular Season' },
  { id: 'playoffs',    label: 'Playoffs' },
  { id: 'awards',      label: 'Awards & Review' },
  { id: 'offseason',   label: 'Offseason' },
  { id: 'combine',     label: 'Scouting Combine' },
  { id: 'freeagency',  label: 'Free Agency' },
  { id: 'prodays',     label: 'Pro Days' },
  { id: 'draft',       label: 'Draft' },
  { id: 'trainingcamp',label: 'Training Camp' },
];

export const CURRENT_SEASON_START = 2026;

/**
 * How many players a club may carry. The offseason roster runs to 90 through
 * free agency and the draft; it is cut to 53 at training camp.
 */
export function rosterLimit(league) {
  const phase = league?.phase ?? 'regular';
  return ['offseason', 'combine', 'freeagency', 'prodays', 'draft', 'trainingcamp'].includes(phase) ? 90 : 53;
}

/**
 * Create a brand new franchise save.
 */
/**
 * Create a new franchise.
 *
 * teamConfig.mode:
 *   'takeover' — take control of an existing club (teamConfig.teamId)
 *   'custom'   — create an organization that replaces one club
 *                (teamConfig.replaces) while keeping the rest of the league
 */
export async function createLeague({ seed, teamConfig, settings = {} }) {
  const rng = new RNG(seed ?? Math.floor(Math.random() * 1e9));
  const seasonIndex = 0;
  const realPool = await loadNflRosters();

  const teams = {};
  const teamOrder = [];

  // the 32 real clubs, with their real head coaches
  const templates = TEAM_TEMPLATES.map((t) => ({
    ...t,
    headCoach: HEAD_COACHES[t.abbr] ?? null,
  }));

  const mode = teamConfig.mode ?? 'custom';
  let playerAbbr;

  if (mode === 'takeover') {
    const chosen = templates.find((t) => t.abbr === teamConfig.teamId);
    playerAbbr = (chosen ?? templates[0]).abbr;
  } else {
    // a custom organization takes over one existing club's slot
    const replaces = templates.findIndex((t) => t.abbr === teamConfig.replaces);
    const slot = templates[replaces >= 0 ? replaces : 0];
    playerAbbr = String(teamConfig.abbr || 'NEW').toUpperCase().slice(0, 3) || 'NEW';

    // avoid colliding with an existing abbreviation
    const taken = new Set(templates.map((t) => t.abbr));
    if (taken.has(playerAbbr) && playerAbbr !== slot.abbr) {
      let n = 2;
      while (taken.has(`${playerAbbr}${n}`)) n++;
      playerAbbr = `${playerAbbr}${n}`;
    }

    templates[replaces >= 0 ? replaces : 0] = {
      ...slot,
      abbr: playerAbbr,
      city: teamConfig.city || slot.city,
      name: teamConfig.name || 'Expansion',
      colors: teamConfig.colors ?? slot.colors,
      stadium: teamConfig.stadium ?? slot.stadium,
      logo: teamConfig.logo ?? slot.logo,
      uniform: teamConfig.uniform ?? slot.uniform,
      uniformColors: teamConfig.uniformColors ?? null,
      replacedAbbr: slot.abbr,
      market: teamConfig.market ?? slot.market,
      founded: teamConfig.founded ?? CURRENT_SEASON_START,
      titles: 0,
      headCoach: null,
      expansion: true,
    };
  }

  for (const tpl of templates) {
    const team = makeTeam(rng, tpl, seasonIndex, {}, realPool);
    team.history.legacyTitles = tpl.titles ?? 0;
    if (tpl.abbr === playerAbbr) {
      team.isPlayer = true;
      team.founded = tpl.founded ?? CURRENT_SEASON_START;
    }
    teams[team.id] = team;
    teamOrder.push(team.id);
  }

  // rivalries
  const rivalries = {};
  for (const [a, b] of RIVAL_PAIRS) {
    if (!teams[a] || !teams[b]) continue;
    const key = [a, b].sort().join('_');
    rivalries[key] = { a, b, games: 0, aWins: 0, bWins: 0, playoffGames: 0, intensity: rng.i(55, 88), history: [] };
    (teams[a].rivalry ||= {})[b] = key;
    (teams[b].rivalry ||= {})[a] = key;
  }

  const league = {
    version: SAVE_VERSION,
    ratingVersion: RATING_VERSION,
    id: uid('franchise'),
    seed,
    dataYear: DATA_YEAR,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    seasonYear: CURRENT_SEASON_START,
    seasonIndex,
    phase: 'preseason',
    week: 0,               // 0 = preseason; 1..18 regular; 19+ playoffs
    preseasonWeek: 1,      // 1..3 preseason games before the regular season
    teams,
    teamOrder,
    playerTeamId: playerAbbr,
    rivalries,
    schedule: [],         // [{ week, home, away, result }]
    playoffs: null,
    draft: null,
    draftClass: null,
    draftClassInfo: null,
    draftHistory: [],
    combine: null,
    proDays: null,
    freeAgents: [],
    news: [],
    history: {
      seasons: [],        // per-season summaries
      champions: [],      // [{ year, teamId }]
      awards: [],         // [{ year, awards: {...} }]
      records: {},
      hallOfFame: [],
    },
    settings: {
      simSpeed: 'normal',
      autoSave: true,
      difficulty: 'standard',
      // minutes per quarter for a game the user plays (1..15); Retro Bowl's
      // default is two minutes
      gameLength: 2,
      ...settings,
    },
    capBySeason: {},
    transactions: [],
    pendingEvents: [],
    lastSaved: null,
  };

  league.capBySeason[seasonIndex] = capForSeason(seasonIndex);

  // schedule, then the first annual draft class: it exists from the opening
  // day of the first regular season, long before the offseason draft
  league.schedule = buildSchedule(league, rng);
  league.draft = null;

  // every club opens the season holding its own seven draft picks
  assignDraftPicks(league);
  ensureDraftClass(league);

  const playerTeam = league.teams[playerAbbr];
  const playerMode = (teamConfig.mode ?? 'custom') === 'takeover';
  addNews(league, {
    type: 'league',
    headline: playerMode
      ? `${playerTeam.fullName} under new ownership`
      : `${playerTeam.fullName} join the league as its newest franchise`,
    body: playerMode
      ? `A new front office takes over in ${playerTeam.city} with a mandate to win.`
      : `The ${playerTeam.city} ${playerTeam.name} will begin play in ${CURRENT_SEASON_START}. Ownership has pledged to build a contender from the ground up.`,
    teamId: playerAbbr,
    priority: 3,
  });

  return league;
}

function normalizeDivisions(teams, playerAbbr) {
  // ensure every (conf, div) has exactly 4 teams, moving the newest team if needed
  const groups = {};
  for (const t of Object.values(teams)) {
    const k = `${t.conf}_${t.div}`;
    (groups[k] ||= []).push(t);
  }
  for (const [k, list] of Object.entries(groups)) {
    while (list.length > 4) {
      // move the non-player team at the end to a group with < 4
      const victim = [...list].reverse().find((t) => t.id !== playerAbbr) ?? list[list.length - 1];
      const target = Object.entries(groups).find(([kk, ll]) => kk !== k && ll.length < 4);
      if (!target) break;
      list.splice(list.indexOf(victim), 1);
      target[1].push(victim);
      const [tc, td] = target[0].split('_');
      victim.conf = tc; victim.div = td;
      if (victim.abbr === playerAbbr) teams[playerAbbr] = victim;
    }
  }
}

/* ---------------- news ---------------- */

export function addNews(league, item) {
  const entry = {
    id: uid('news'),
    week: league.week,
    season: league.seasonYear,
    phase: league.phase,
    ts: Date.now(),
    read: false,
    priority: 1,
    ...item,
  };
  league.news.unshift(entry);
  if (league.news.length > 500) league.news.length = 500;
  return entry;
}

/* ---------------- lookups ---------------- */

export function getTeam(league, id) {
  return league.teams[id] ?? null;
}

export function playerTeam(league) {
  return league.teams[league.playerTeamId];
}

export function allPlayers(league) {
  const out = [];
  for (const t of Object.values(league.teams)) out.push(...t.roster);
  return concat(out, league.freeAgents ?? []);
}
function concat(a, b) { return a.concat(b); }

export function findPlayer(league, playerId) {
  for (const t of Object.values(league.teams)) {
    const p = t.roster.find((x) => x.id === playerId);
    if (p) return { player: p, team: t };
  }
  const fa = (league.freeAgents ?? []).find((x) => x.id === playerId);
  if (fa) return { player: fa, team: null };
  return null;
}

/** Division teams */
export function divisionTeams(league, conf, div) {
  return league.teamOrder.map((id) => league.teams[id]).filter((t) => t.conf === conf && t.div === div);
}

export function conferenceTeams(league, conf) {
  return league.teamOrder.map((id) => league.teams[id]).filter((t) => t.conf === conf);
}

export function leagueTeams(league) {
  return league.teamOrder.map((id) => league.teams[id]);
}

/** League-wide team ratings, cached per season */
export function teamRatings(league) {
  const out = {};
  for (const id of league.teamOrder) out[id] = teamRating(league.teams[id]);
  return out;
}

/* ---------------- standings ---------------- */

export function winPctOf(t) {
  const g = t.record.w + t.record.l + t.record.t;
  return g ? (t.record.w + t.record.t * 0.5) / g : 0;
}

/** Sort teams within a group using full NFL-style tiebreakers. */
export function sortStandings(teamsInGroup) {
  return teamsInGroup.slice().sort((a, b) => {
    const pa = winPctOf(a), pb = winPctOf(b);
    if (Math.abs(pa - pb) > 0.0001) return pb - pa;
    // head to head would go here; use division record then conference record then point diff
    const da = a.record.divW - a.record.divL;
    const db = b.record.divW - b.record.divL;
    if (da !== db) return db - da;
    const ca = a.record.confW - a.record.confL;
    const cb = b.record.confW - b.record.confL;
    if (ca !== cb) return cb - ca;
    const pda = a.record.pf - a.record.pa;
    const pdb = b.record.pf - b.record.pa;
    if (pda !== pdb) return pdb - pda;
    if (a.record.pf !== b.record.pf) return b.record.pf - a.record.pf;
    return a.id.localeCompare(b.id);
  });
}

/** Full league standings structure */
export function leagueStandings(league) {
  const result = { conferences: {}, divisions: {} };
  for (const conf of CONFERENCES) {
    result.conferences[conf] = sortStandings(conferenceTeams(league, conf));
    result.divisions[conf] = {};
    for (const div of DIVISIONS) {
      result.divisions[conf][div] = sortStandings(divisionTeams(league, conf, div));
    }
  }
  return result;
}

/* ---------------- season progression ---------------- */

export function resetRecords(league) {
  for (const t of Object.values(league.teams)) {
    t.record = { w: 0, l: 0, t: 0, pf: 0, pa: 0, divW: 0, divL: 0, confW: 0, confL: 0, streak: 0, lastResult: null };
    for (const p of t.roster) {
      p.seasonStats = emptyPlayerStats(p.pos);
      p.form = 0;
    }
  }
}

export function emptyPlayerStats(pos) {
  return {
    games: 0,
    passAtt: 0, passCmp: 0, passYds: 0, passTD: 0, passInt: 0, sacks: 0,
    rushAtt: 0, rushYds: 0, rushTD: 0, fumbles: 0,
    rec: 0, recYds: 0, recTD: 0, targets: 0, drops: 0,
    tackles: 0, tfl: 0, defSacks: 0, ints: 0, ff: 0, fr: 0, pd: 0, defTD: 0,
    fgAtt: 0, fgMade: 0, xpAtt: 0, xpMade: 0, longFG: 0,
    punts: 0, puntYds: 0, inside20: 0, longPunt: 0,
    sacksAllowed: 0, starts: 0, pancakes: 0,
  };
}

export function getCap(league) {
  const v = league.capBySeason?.[league.seasonIndex];
  return v ?? capForSeason(league.seasonIndex);
}
