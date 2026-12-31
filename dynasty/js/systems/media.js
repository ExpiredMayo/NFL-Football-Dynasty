/* ============================================================
   media.js — the ESPN media engine
   ============================================================
   Every story here comes from the simulation: game results,
   standings, season and career statistics, injuries, trades,
   signings, the draft, the playoffs and the record book. Nothing
   is invented. The engine is idempotent: each event is covered
   once and stored under a key, and a developing story updates the
   story it already has rather than creating a second version.
   ============================================================ */

import {
  clamp, round, avg, sum, sortBy, uid, ordinal, recordStr, money, moneyFull, num, pct, winPct,
} from '../core/util.js';
import { winPctOf, divisionTeams, conferenceTeams, leagueTeams, findPlayer } from '../core/league.js';
import { RNG, hashSeed } from '../core/rng.js';
import { teamRating, OFF_PHILOSOPHIES } from '../core/roster.js';
import { capHitTotal, teamCapSpace, capForSeason } from '../core/contracts.js';
import { playerTradePoints } from '../core/player.js';
import { predictGame, passerRating } from './sim.js';
import { tradeBlockOf } from './trades.js';
import { pickValue, picksStartYear } from './draft.js';
import { AWARDS, hallScore } from './awards.js';
import * as Legacy from './legacy.js';
import {
  NETWORK, LEVELS, CATEGORIES, JOURNALISTS, ANALYSTS, HOST, authorById, beatWriterFor,
  levelRank, categoryMeta,
} from '../data/media.js';
import { STUDIO, STUDIO_ANALYST_INTRO, fillLine } from '../data/studio.js';
import { ARTICLE_COLUMN_SPECS } from '../data/articleTypes.js';

export const MEDIA_VERSION = 1;
export const REGULAR_WEEKS = 18;
const MAX_ARTICLES = 1200;
const KEEP_REGULAR = 600;
const MAX_SHOWS = 60;
const MAX_POWER = 60;

/* ============================================================
   SMALL HELPERS
   ============================================================ */

const person = (p) => {
  if (!p) return 'A player';
  const name = `${p.firstName ?? ''} ${p.lastName ?? ''}`.trim() || String(p.name ?? '').trim();
  return name || 'A player';
};
const club = (t) => t?.fullName ?? 'A club';
const recOf = (t) => (t ? recordStr(t.record.w, t.record.l, t.record.t) : '0-0');
const preRecOf = (t) => {
  const r = t?.preseasonRecord;
  return r ? recordStr(r.w, r.l, r.t) : '0-0';
};
const hasPreseasonGames = (t) => {
  const r = t?.preseasonRecord;
  return !!r && (r.w + r.l + r.t) > 0;
};
const wpOf = (t) => (t ? winPctOf(t) : 0);
const numStr = (n, d = 0) => num(round(n ?? 0, d), d);
const plural = (n, one, many = null) => `${n} ${n === 1 ? one : (many ?? `${one}s`)}`;

function statLine(s, pos) {
  if (!s) return '';
  if (pos === 'QB') {
    if (!s.passAtt) return `${s.rushYds ?? 0} rushing yards`;
    return `${s.passCmp ?? 0} of ${s.passAtt ?? 0} for ${s.passYds ?? 0} yards, ${s.passTD ?? 0} touchdown${s.passTD === 1 ? '' : 's'}${s.passInt ? `, ${s.passInt} interception${s.passInt === 1 ? '' : 's'}` : ''}`;
  }
  if (pos === 'RB' || pos === 'FB') {
    return `${s.rushAtt ?? 0} carr${s.rushAtt === 1 ? 'y' : 'ies'} for ${s.rushYds ?? 0} yards${s.rushTD ? ` and ${s.rushTD} touchdown${s.rushTD === 1 ? '' : 's'}` : ''}`;
  }
  if (pos === 'WR' || pos === 'TE') {
    return `${s.rec ?? 0} catch${s.rec === 1 ? '' : 'es'} for ${s.recYds ?? 0} yards${s.recTD ? ` and ${s.recTD} touchdown${s.recTD === 1 ? '' : 's'}` : ''}`;
  }
  if (pos === 'K') return `${s.fgMade ?? 0} of ${s.fgAtt ?? 0} field goals, ${s.xpMade ?? 0} extra points`;
  if (pos === 'P') return `${s.punts ?? 0} punts for ${s.puntYds ?? 0} yards`;
  return `${s.tackles ?? 0} tackles${s.defSacks ? `, ${s.defSacks} sacks` : ''}${s.ints ? `, ${s.ints} interception${s.ints === 1 ? '' : 's'}` : ''}`;
}

function passLine(s) {
  if (!s || !s.passAtt) return null;
  return `${s.passCmp} of ${s.passAtt} for ${s.passYds} yards, ${s.passTD} touchdown${s.passTD === 1 ? '' : 's'}${s.passInt ? ` and ${s.passInt} interception${s.passInt === 1 ? '' : 's'}` : ''}`;
}
function rushLine(s) {
  if (!s || !s.rushAtt) return null;
  return `${s.rushAtt} carr${s.rushAtt === 1 ? 'y' : 'ies'} for ${s.rushYds} yards${s.rushTD ? ` and ${s.rushTD} touchdown${s.rushTD === 1 ? '' : 's'}` : ''}`;
}
function recLine(s) {
  if (!s || !s.rec) return null;
  return `${s.rec} catch${s.rec === 1 ? '' : 'es'} for ${s.recYds} yards${s.recTD ? ` and ${s.recTD} touchdown${s.recTD === 1 ? '' : 's'}` : ''}`;
}
function defLine(s) {
  if (!s) return null;
  const bits = [];
  if (s.tackles) bits.push(`${s.tackles} tackle${s.tackles === 1 ? '' : 's'}`);
  if (s.defSacks) bits.push(`${s.defSacks} sack${s.defSacks === 1 ? '' : 's'}`);
  if (s.ints) bits.push(`${s.ints} interception${s.ints === 1 ? '' : 's'}`);
  if (s.ff) bits.push(`${s.ff} forced fumble${s.ff === 1 ? '' : 's'}`);
  if (s.pd) bits.push(`${s.pd} pass deflection${s.pd === 1 ? '' : 's'}`);
  return bits.length ? bits.join(', ') : null;
}

function bestOf(lines, teamId, filter, weight) {
  let best = null;
  let bestScore = -1;
  for (const l of lines ?? []) {
    if (teamId && l.teamId !== teamId) continue;
    if (!filter(l)) continue;
    const v = weight(l);
    if (v > bestScore) { bestScore = v; best = l; }
  }
  return best;
}

function coachLine(team) {
  const hc = team?.coaches?.HC;
  if (!team) return '';
  return hc
    ? `${person(hc)} has the ${team.name} playing with clear plans on both sides of the ball.`
    : `The ${team.name} staff has kept the group playing with clear plans on both sides of the ball.`;
}

function nextOpponentName(league, team) {
  if (!team) return 'their next opponent';
  const game = nextGameAfter(league, team.id, league.week ?? 0);
  if (!game) return 'their next opponent';
  const opp = league.teams?.[game.home === team.id ? game.away : game.home];
  return opp ? club(opp) : 'their next opponent';
}

/* ============================================================
   STATE
   ============================================================ */

export function mediaState(league) {
  if (!league) return null;
  if (!league.media || league.media.version !== MEDIA_VERSION) {
    league.media = {
      version: MEDIA_VERSION,
      articles: [],
      shows: [],
      power: [],
      bookmarks: [],
      covered: {},
      seenNews: {},
      records: {},
      race: {},
      progress: {},
      seasonIndex: -1,
      year: null,
    };
  }
  return league.media;
}

function progress(league) {
  const media = mediaState(league);
  media.progress = media.progress ?? {};
  return media.progress;
}

function covered(league, key) {
  return !!mediaState(league).covered[key];
}

function markCovered(league, key, id) {
  const media = mediaState(league);
  media.covered[key] = id;
}

/* ============================================================
   ARTICLE STORE
   ============================================================ */

function pruneMedia(league) {
  const media = mediaState(league);
  if (!media) return;
  if (media.articles.length > MAX_ARTICLES) {
    const keep = (a) => LEVELS[a.level]?.rank >= 3 || ['history', 'awards', 'spotlight', 'breaking'].includes(a.category);
    let regular = 0;
    media.articles = media.articles.filter((a) => {
      if (keep(a)) return true;
      if (regular < KEEP_REGULAR) { regular++; return true; }
      return false;
    });
  }
  media.shows = media.shows.slice(0, MAX_SHOWS);
  media.power = media.power.slice(0, MAX_POWER);
  if (media.bookmarks.length > 80) media.bookmarks = media.bookmarks.slice(0, 80);
}

function addArticle(league, key, data) {
  const media = mediaState(league);
  if (media.covered[key]) return media.covered[key];
  const id = uid('a');
  const body = (data.body ?? []).filter(Boolean);
  const article = {
    id,
    key,
    level: data.level ?? 'minor',
    category: data.category ?? 'league',
    headline: data.headline ?? '',
    dek: data.dek ?? '',
    body,
    authorId: data.authorId ?? 'priya',
    season: data.season ?? league.seasonYear,
    seasonIndex: data.seasonIndex ?? league.seasonIndex,
    week: data.week ?? league.week,
    phase: data.phase ?? league.phase,
    publishedAt: Date.now(),
    teams: (data.teams ?? []).filter(Boolean),
    players: (data.players ?? []).filter(Boolean),
    game: data.game ?? null,
    image: data.image ?? null,
    tags: data.tags ?? [],
    prediction: data.prediction ?? null,
    readMinutes: Math.max(1, Math.round(body.join(' ').split(/\s+/).filter(Boolean).length / 190)),
  };
  media.articles.unshift(article);
  media.covered[key] = id;
  pruneMedia(league);
  return id;
}

function articleByKey(league, key) {
  const media = mediaState(league);
  const id = media?.covered[key];
  return id ? media.articles.find((a) => a.id === id) ?? null : null;
}

/* ============================================================
   SCHEDULE / RESULTS READING
   ============================================================ */

export function lastCompleteWeek(league) {
  const regular = (league.schedule ?? []).filter((g) => !g.playoff && g.week >= 1 && g.week <= REGULAR_WEEKS);
  let last = 0;
  for (let w = 1; w <= REGULAR_WEEKS; w++) {
    const games = regular.filter((g) => g.week === w);
    if (games.length && games.every((g) => g.completed && g.result)) last = w;
  }
  return last;
}

/** The week just played, regular season or playoffs. */
export function lastPlayedWeek(league) {
  const played = (league.schedule ?? []).filter((g) => g.completed && g.result);
  if (!played.length) return 0;
  return Math.max(...played.map((g) => g.week));
}

function regularGames(league, week) {
  return (league.schedule ?? []).filter((g) => !g.playoff && g.week === week);
}

function upcomingRegularGames(league) {
  const week = league.phase === 'preseason' || league.week === 0 ? 1 : league.week;
  return (league.schedule ?? [])
    .filter((g) => !g.playoff && !g.completed && g.week === week);
}

function nextGameAfter(league, teamId, week) {
  return (league.schedule ?? [])
    .filter((g) => !g.completed && (g.home === teamId || g.away === teamId) && g.week >= week)
    .sort((a, b) => a.week - b.week || (a.playoff ? 1 : 0) - (b.playoff ? 1 : 0))[0] ?? null;
}

function lastResults(league, teamId, n = 5) {
  return (league.schedule ?? [])
    .filter((g) => g.completed && g.result && (g.home === teamId || g.away === teamId))
    .sort((a, b) => b.week - a.week)
    .slice(0, n)
    .map((g) => {
      const isHome = g.home === teamId;
      const forScore = isHome ? g.result.homeScore : g.result.awayScore;
      const against = isHome ? g.result.awayScore : g.result.homeScore;
      return {
        win: forScore > against,
        tie: forScore === against,
        forScore, against, week: g.week,
        oppId: isHome ? g.away : g.home,
      };
    });
}

function recentWp(league, team) {
  const list = lastResults(league, team.id, 5).filter((r) => !r.tie);
  if (!list.length) return wpOf(team);
  return list.filter((r) => r.win).length / list.length;
}

function formLine(league, team) {
  const list = lastResults(league, team.id, 3);
  if (!list.length) return 'no games played yet';
  return list.map((r) => {
    const opp = league.teams[r.oppId];
    if (r.tie) return `tied ${opp?.abbr ?? ''} ${r.forScore}-${r.against}`;
    return `${r.win ? 'beat' : 'lost to'} ${opp?.abbr ?? ''} ${r.forScore}-${r.against}`;
  }).join(', ');
}

function strengthOfSchedule(league, team) {
  const games = (league.schedule ?? []).filter((g) => g.completed && (g.home === team.id || g.away === team.id));
  const opps = games.map((g) => (g.home === team.id ? g.away : g.home));
  if (!opps.length) return 0.5;
  return avg(opps, (id) => wpOf(league.teams[id]));
}

function injuryPenalty(league, team) {
  let p = 0;
  for (const player of team.roster ?? []) {
    if (!player.injury) continue;
    const ovr = player.overall ?? 50;
    const weight = player.pos === 'QB' ? 1 : ovr >= 86 ? 0.5 : ovr >= 78 ? 0.22 : 0.06;
    p += weight * clamp((player.injury.weeksLeft ?? 1) / 4, 0.25, 1);
  }
  return clamp(p, 0, 1);
}

function nextLabel(league, game) {
  const h = league.teams[game.home];
  const a = league.teams[game.away];
  if (!h || !a) return '';
  const where = game.neutral ? 'neutral site' : (game.home === league.playerTeamId ? (h.stadium?.name ?? h.city) : h.city);
  return `${a.abbr} at ${h.abbr}${game.playoff ? ` (${game.round ?? 'Playoffs'})` : ''} — ${where}`;
}

/* ============================================================
   GAME RECAPS
   ============================================================ */

function comebackDeficit(result, teamId) {
  let worst = 0;
  for (const p of result.pbp ?? []) {
    const isHome = teamId === result.home;
    const own = isHome ? p.home : p.away;
    const opp = isHome ? p.away : p.home;
    if (typeof own !== 'number' || typeof opp !== 'number') continue;
    worst = Math.min(worst, own - opp);
  }
  return Math.abs(worst);
}

function gameFacts(league, game) {
  const r = game.result;
  const home = league.teams[game.home];
  const away = league.teams[game.away];
  if (!r || !home || !away) return null;
  const hs = r.homeScore;
  const as = r.awayScore;
  const tie = hs === as;
  const winner = hs >= as ? home : away;
  const loser = winner.id === home.id ? away : home;
  const ws = Math.max(hs, as);
  const ls = Math.min(hs, as);
  const margin = ws - ls;
  const total = hs + as;
  const deficit = comebackDeficit(r, winner.id);
  const ratingGap = teamRating(loser) - teamRating(winner);
  const wpGap = winPctOf(loser) - winPctOf(winner);
  const upset = !tie && (ratingGap >= 4 || wpGap >= 0.22);
  const close = margin <= 7;
  const blowout = margin >= 21;
  const shootout = total >= 54;
  const defensive = total <= 27;
  const ot = !!r.ot;
  const tags = [];
  if (ot) tags.push('ot');
  if (deficit >= 10) tags.push('comeback');
  if (upset) tags.push('upset');
  if (close) tags.push('close');
  if (blowout) tags.push('blowout');
  if (shootout) tags.push('shootout');
  return {
    game, result: r, home, away, winner, loser, hs, as, ws, ls, margin, total,
    deficit, ratingGap, wpGap, upset, close, blowout, shootout, defensive, ot, tie, tags,
    winnerIsHome: winner.id === home.id,
  };
}

function recapHeadline(c) {
  const w = club(c.winner);
  const l = club(c.loser);
  const score = `${c.ws}-${c.ls}`;
  if (c.tie) return `${club(c.home)} and ${club(c.away)} tie ${c.hs}-${c.as}`;
  let headline;
  if (c.ot && c.close) headline = `${w} outlast ${l} in overtime, ${score}`;
  else if (c.deficit >= 14) headline = `${w} erase ${c.deficit}-point deficit to beat ${l}, ${score}`;
  else if (c.upset && c.close) headline = `${w} stun ${l} late, ${score}`;
  else if (c.upset) headline = `${w} upset ${l}, ${score}`;
  else if (c.shootout) headline = `${w} win a ${score} shootout over ${l}`;
  else if (c.blowout) headline = `${w} roll past ${l}, ${score}`;
  else if (c.close) headline = `${w} edge ${l}, ${score}`;
  else if (c.defensive) headline = `${w} grind out a ${score} win over ${l}`;
  else headline = `${w} take down ${l}, ${score}`;

  const streak = c.winner.record?.streak ?? 0;
  const unbeaten = (c.winner.record?.l ?? 1) === 0 && (c.winner.record?.w ?? 0) >= 4;
  if (unbeaten) headline += ' and stay unbeaten';
  else if (streak >= 4) headline += ` for a ${ordinal(streak)} straight win`;
  return headline;
}

function recapLevel(c) {
  if (c.tie) return 'minor';
  const playoff = !!c.game.playoff;
  if (c.upset && (c.ratingGap >= 7 || c.wpGap >= 0.35) && (playoff || c.loser.record.w >= 6)) return 'breaking';
  if (playoff && c.upset) return 'breaking';
  if (c.ot || c.deficit >= 14 || c.upset) return 'major';
  if (c.close || c.shootout || c.defensive) return 'notable';
  return 'minor';
}

function quarterLine(c) {
  const q = c.result.qtr;
  if (!q) return '';
  const hq = q[c.home.id] ?? [];
  const aq = q[c.away.id] ?? [];
  const n = c.ot ? 5 : 4;
  const join = (arr) => arr.slice(0, n).map((v) => v ?? 0).join('-');
  return `Quarter scores: ${c.home.abbr} ${join(hq)} — ${c.away.abbr} ${join(aq)}.`;
}

function turningPoint(c) {
  const winnerId = c.winner.id;
  const isHome = winnerId === c.result.home;
  let led = false;
  let chosen = null;
  for (const p of c.result.pbp ?? []) {
    const diff = isHome ? p.home - p.away : p.away - p.home;
    if (diff > 0 && !led) chosen = p;
    led = diff > 0;
  }
  if (!chosen && (c.result.highlights ?? []).length) {
    chosen = c.result.highlights[c.result.highlights.length - 1];
  }
  return chosen;
}

function recapBody(league, c) {
  const body = [];
  const venue = c.home.stadium?.name ?? c.home.city;
  const weather = c.result.weather;
  const weatherBit = weather
    ? ` in ${String(weather.label ?? '').toLowerCase()} conditions${weather.temp ? ` at ${weather.temp}°` : ''}`
    : '';
  const winnerCoach = c.winner.coaches?.HC;
  const loserCoach = c.loser.coaches?.HC;
  const quarters = quarterLine(c);

  // Paragraph 1: the result, the setting, the records and the quarter line
  let p1;
  if (c.tie) {
    p1 = `${c.home.fullName} and ${c.away.fullName} played to a ${c.hs}-${c.as} tie${c.ot ? ' in overtime' : ''} at ${venue}${weatherBit}. ${c.home.fullName} move to ${recOf(c.home)}; ${c.away.fullName} move to ${recOf(c.away)}.`;
  } else {
    p1 = `${c.winner.fullName} beat ${c.loser.fullName} ${c.ws}-${c.ls}${c.ot ? ' in overtime' : ''} at ${venue}${weatherBit}, moving to ${recOf(c.winner)} on the season. ${c.loser.fullName} fall to ${recOf(c.loser)}.`;
  }
  if (winnerCoach) p1 += ` ${person(winnerCoach)} and the ${c.winner.name} staff had them ready from the opening snap.`;
  if (quarters) p1 += ` ${quarters}`;
  body.push(p1);

  // Paragraph 2: turning point, lead changes and the shape of the game
  const turn = turningPoint(c);
  const pbp = c.result.pbp ?? [];
  let leadChanges = 0;
  let lastLeader = null;
  for (const p of pbp) {
    if (typeof p.home !== 'number' || typeof p.away !== 'number') continue;
    const leader = p.home > p.away ? 'home' : p.away > p.home ? 'away' : null;
    if (leader && lastLeader && leader !== lastLeader) leadChanges++;
    if (leader) lastLeader = leader;
  }
  let p2 = '';
  if (turn?.text) {
    p2 = `The decisive swing came when ${String(turn.text).replace(/^TOUCHDOWN — /, '')}.`;
  }
  if (c.deficit >= 7) {
    p2 += ` ${c.winner.fullName} had to climb out of a ${c.deficit}-point hole to get it done, and the comeback was built on timely stops and clean execution down the stretch.`;
  } else if (c.ot) {
    p2 += ` The game went to overtime because neither side could put the other away in regulation, and ${c.winner.city} found the extra play when it mattered.`;
  } else if (c.close) {
    p2 += ` It came down to the final possession, and ${c.winner.city} made the play that decided it.`;
  } else if (c.blowout) {
    p2 += ` ${c.winner.city} never let ${c.loser.city} settle into the game, turning the pressure up on every drive.`;
  } else {
    p2 += ` ${c.winner.city} controlled the critical moments on both sides of the ball.`;
  }
  if (leadChanges >= 2) p2 += ` The lead changed hands ${leadChanges} times, with both sidelines trading answers for much of the afternoon.`;
  if (pbp.length) {
    const scoring = pbp.filter((p) => p.kind === 'scoring' || /TOUCHDOWN|field goal|safety/i.test(String(p.text ?? '')));
    if (scoring.length) {
      const last = scoring[scoring.length - 1];
      const safeText = String(last.text ?? '').replace(/^TOUCHDOWN — /, '').trim();
      if (safeText && !/\bA player\b/.test(safeText)) p2 += ` The final scoring play of the day belonged to ${c.winner.city}: ${safeText}.`;
    }
  }
  body.push(p2.trim());

  // Paragraph 3: the named offensive stars and the team stats
  const lines = c.result.players ?? [];
  const passer = bestOf(lines, c.winner.id, (l) => l.passAtt > 0, (l) => l.passYds + l.passTD * 20 - l.passInt * 18);
  const rusher = bestOf(lines, c.winner.id, (l) => l.rushAtt > 0, (l) => l.rushYds + l.rushTD * 20);
  const receiver = bestOf(lines, c.winner.id, (l) => l.rec > 0, (l) => l.recYds + l.recTD * 20);
  const opponentPasser = bestOf(lines, c.loser.id, (l) => l.passAtt > 0, (l) => l.passYds + l.passTD * 20 - l.passInt * 18);
  const opponentRusher = bestOf(lines, c.loser.id, (l) => l.rushAtt > 0, (l) => l.rushYds + l.rushTD * 20);
  const p3 = [];
  if (passer) p3.push(`${person(passer)} completed ${passLine(passer)} for ${c.winner.city}.`);
  if (receiver) p3.push(`${person(receiver)} was the top target with ${recLine(receiver)}.`);
  if (rusher) p3.push(`${person(rusher)} added ${rushLine(rusher)} on the ground.`);
  if (opponentPasser && opponentPasser.passAtt >= 12) {
    p3.push(`In defeat, ${person(opponentPasser)} went ${passLine(opponentPasser)} for ${c.loser.city}.`);
  }
  if (opponentRusher && (opponentRusher.rushYds ?? 0) >= 20) {
    p3.push(`${person(opponentRusher)} led ${c.loser.city} with ${rushLine(opponentRusher)}.`);
  }
  const stats = c.result.stats?.[c.winner.id];
  const oppStats = c.result.stats?.[c.loser.id];
  if (stats && oppStats) {
    const turnoverEdge = (stats.takeaways ?? 0) - (stats.giveaways ?? 0);
    p3.push(`The ${c.winner.abbr} put up ${stats.totalYds ?? 0} yards to ${oppStats.totalYds ?? 0}, with ${stats.firstDowns ?? 0} first downs to ${oppStats.firstDowns ?? 0}.`);
    p3.push(turnoverEdge >= 0
      ? `${c.winner.abbr} won the turnover battle ${stats.takeaways ?? 0}-${stats.giveaways ?? 0}, and that field position told the story.`
      : `${c.winner.abbr} were minus-${Math.abs(turnoverEdge)} in turnovers but still found a way to win.`);
  }
  if (!p3.length) {
    p3.push(`${c.winner.fullName} leaned on a balanced attack and a disciplined plan to beat ${c.loser.fullName} at ${venue}.`);
  }
  body.push(p3.join(' '));

  // Paragraph 4: defense, streaks, injuries and what comes next
  const defense = bestOf(lines, c.winner.id, (l) => l.tackles > 0 || l.defSacks > 0 || l.ints > 0,
    (l) => l.defSacks * 8 + l.ints * 10 + l.tackles * 0.5 + l.ff * 4 + l.pd * 2);
  const opponentDefense = bestOf(lines, c.loser.id, (l) => l.tackles > 0 || l.defSacks > 0 || l.ints > 0,
    (l) => l.defSacks * 8 + l.ints * 10 + l.tackles * 0.5 + l.ff * 4 + l.pd * 2);
  const p4 = [];
  if (defense) p4.push(`${person(defense)} led the ${c.winner.name} defense with ${defLine(defense)}.`);
  if (opponentDefense) p4.push(`${person(opponentDefense)} was the bright spot for ${c.loser.city} with ${defLine(opponentDefense)}.`);
  const streak = c.winner.record?.streak ?? 0;
  if (streak >= 3) p4.push(`The win is ${c.winner.city}'s ${ordinal(streak)} in a row, and ${winnerCoach ? person(winnerCoach) : 'the staff'} has them playing with real belief.`);
  const losingStreak = c.loser.record?.streak ?? 0;
  if (losingStreak <= -3) p4.push(`${c.loser.city} have now lost ${ordinal(Math.abs(losingStreak))} straight${loserCoach ? `, and ${person(loserCoach)} has to find answers quickly` : ''}.`);
  if (stats && oppStats) {
    const defSacks = stats.sacks ?? 0;
    if (defSacks) p4.push(`The ${c.winner.abbr} defense finished with ${plural(defSacks, 'sack')} and kept the pressure on all game.`);
  }
  const nextW = nextGameAfter(league, c.winner.id, c.game.week);
  const nextL = nextGameAfter(league, c.loser.id, c.game.week);
  const nextBits = [];
  if (nextW) {
    const opp = league.teams[nextW.home === c.winner.id ? nextW.away : nextW.home];
    nextBits.push(`${c.winner.city} next face ${opp?.fullName ?? 'their next opponent'}${nextW.home === c.winner.id ? ' at home' : ' on the road'}`);
  }
  if (nextL) {
    const opp = league.teams[nextL.home === c.loser.id ? nextL.away : nextL.home];
    nextBits.push(`${c.loser.city} next travel to face ${opp?.fullName ?? 'their next opponent'}${nextL.home === c.loser.id ? ' at home' : ' on the road'}`);
  }
  if (nextBits.length) p4.push(`${nextBits.join('. ')}.`);
  else p4.push(`That closes the book on this one, with both clubs turning to the film and the next week on the schedule.`);
  body.push(p4.join(' '));

  return body.filter((p) => p && String(p).trim().length > 0);
}

function coverGames(league) {
  const games = (league.schedule ?? [])
    .filter((g) => g.completed && g.result && !g.preseason)
    .sort((a, b) => a.week - b.week || a.home.localeCompare(b.home));
  for (const game of games) {
    const key = `g:${league.seasonIndex}:${game.week}:${game.home}:${game.away}`;
    const facts = gameFacts(league, game);
    if (!facts) continue;
    const category = game.playoff ? 'playoffs' : 'game';
    const level = recapLevel({ ...facts, game });
    const body = recapBody(league, facts);
    if (covered(league, key)) {
      // Older recaps were written before stat lines carried names, or before
      // the four-paragraph format; rebuild them in place so every game report
      // is complete and no story lists "A player".
      const existing = articleByKey(league, key);
      const outdated = existing && (
        !(existing.tags ?? []).includes('recap2')
        || (existing.body ?? []).some((line) => /\bA player\b/.test(String(line)))
        || (existing.body ?? []).length < 3
      );
      if (outdated) {
        existing.level = level;
        existing.headline = recapHeadline(facts);
        existing.dek = `${facts.winner.fullName} ${facts.ws}, ${facts.loser.fullName} ${facts.ls}${facts.ot ? ' (OT)' : ''} at ${facts.home.stadium?.name ?? facts.home.city}.`;
        existing.body = body;
        existing.tags = [...new Set([...(facts.tags ?? []), 'recap2'])];
        existing.readMinutes = Math.max(1, Math.round(body.join(' ').split(/\s+/).filter(Boolean).length / 190));
      }
      continue;
    }
    const author = game.playoff ? 'priya' : beatWriterFor(facts.winner).id;
    addArticle(league, key, {
      level, category,
      headline: recapHeadline(facts),
      dek: `${facts.winner.fullName} ${facts.ws}, ${facts.loser.fullName} ${facts.ls}${facts.ot ? ' (OT)' : ''} at ${facts.home.stadium?.name ?? facts.home.city}.`,
      body,
      authorId: author,
      season: league.seasonYear, seasonIndex: league.seasonIndex,
      week: game.week, phase: game.playoff ? 'playoffs' : 'regular',
      teams: [facts.home.id, facts.away.id],
      players: [facts.result.mvp?.id].filter(Boolean),
      game: { seasonIndex: league.seasonIndex, week: game.week, home: game.home, away: game.away },
      image: { kind: 'team', teamId: facts.winner.id },
      tags: [...new Set([...(facts.tags ?? []), 'recap2'])],
    });
  }
}

/* ============================================================
   PRESEASON
   ============================================================ */

function preseasonRecordThrough(league, teamId, throughWeek) {
  const out = { w: 0, l: 0, t: 0, pf: 0, pa: 0 };
  for (const g of league.schedule ?? []) {
    if (!g.preseason || !g.completed || !g.result || g.week > throughWeek) continue;
    if (g.home !== teamId && g.away !== teamId) continue;
    const isHome = g.home === teamId;
    const score = isHome ? g.result.homeScore : g.result.awayScore;
    const opp = isHome ? g.result.awayScore : g.result.homeScore;
    out.pf += score;
    out.pa += opp;
    if (score === opp) out.t++;
    else if (score > opp) out.w++;
    else out.l++;
  }
  return out;
}

function coverPreseason(league) {
  const preGames = (league.schedule ?? []).filter((g) => g.preseason && g.completed && g.result);
  if (!preGames.length) return;
  const weeks = [...new Set(preGames.map((g) => g.week))].sort((a, b) => a - b);
  for (const week of weeks) {
    const weekGames = (league.schedule ?? []).filter((g) => g.preseason && g.week === week);
    if (!weekGames.length || !weekGames.every((g) => g.completed && g.result)) continue;
    const key = `ps:${league.seasonIndex}:${week}`;
    if (covered(league, key)) continue;
    const pw = Number(weekGames[0].preseasonWeek) || (week + 4);
    const results = weekGames.map((g) => {
      const h = league.teams[g.home];
      const a = league.teams[g.away];
      const hs = g.result.homeScore ?? 0;
      const as = g.result.awayScore ?? 0;
      const winner = hs >= as ? h : a;
      const loser = winner?.id === h?.id ? a : h;
      return { g, h, a, hs, as, winner, loser, ws: Math.max(hs, as), ls: Math.min(hs, as) };
    }).filter((r) => r.h && r.a);
    if (!results.length) continue;

    const records = new Map(league.teamOrder.map((id) => [id, preseasonRecordThrough(league, id, week)]));
    const recStr = (id) => {
      const r = records.get(id);
      return r ? recordStr(r.w, r.l, r.t) : '0-0';
    };
    const teams = league.teamOrder.map((id) => league.teams[id]).filter(Boolean);
    const unbeaten = teams
      .filter((t) => { const r = records.get(t.id); return r && r.w > 0 && r.l === 0 && r.t === 0; })
      .sort((x, y) => records.get(y.id).w - records.get(x.id).w
        || (records.get(y.id).pf - records.get(y.id).pa) - (records.get(x.id).pf - records.get(x.id).pa));
    const winless = teams
      .filter((t) => { const r = records.get(t.id); return r && r.l > 0 && r.w === 0 && r.t === 0; });
    const userTeam = league.teams[league.playerTeamId];
    const userResult = results.find((r) => r.g.home === userTeam?.id || r.g.away === userTeam?.id);
    const lead = results.slice().sort((x, y) => (y.ws - y.ls) - (x.ws - x.ls) || y.ws - x.ws)[0];

    const body = [];
    body.push(`Preseason Week ${pw} is in the books. ${results.length} exhibition ${results.length === 1 ? 'game' : 'games'} are done, and the preseason record is the only table that moves until the games count.`);
    body.push(`Scores: ${results.map((r) => `${r.a.abbr} ${r.as} at ${r.h.abbr} ${r.hs}`).join('; ')}.`);
    if (unbeaten.length) {
      const top = unbeaten[0];
      const hc = top.coaches?.HC;
      body.push(`Unbeaten this preseason: ${unbeaten.slice(0, 4).map((t) => `${club(t)} (${recStr(t.id)})`).join(', ')}. ${hc ? person(hc) : 'The staff'} has ${top.city} playing clean football, even if these games do not count in the standings.`);
    }
    if (winless.length) {
      body.push(`Still looking for a result: ${winless.slice(0, 4).map((t) => `${club(t)} (${recStr(t.id)})`).join(', ')}. The preseason record is not a season forecast, but the film has not been kind.`);
    }
    if (userTeam && userResult) {
      const opp = userResult.g.home === userTeam.id ? userResult.a : userResult.h;
      const own = userResult.g.home === userTeam.id ? userResult.hs : userResult.as;
      const their = userResult.g.home === userTeam.id ? userResult.as : userResult.hs;
      const verb = own > their ? 'beat' : own < their ? 'lost to' : 'tied';
      body.push(`${club(userTeam)} ${verb} ${club(opp)} ${own}-${their} and sit ${recStr(userTeam.id)} in the preseason.`);
    }
    if (lead?.winner && lead?.loser) {
      body.push(`The biggest margin of the week: ${club(lead.winner)} over ${club(lead.loser)}, ${lead.ws}-${lead.ls}.`);
    }
    body.push(`The preseason record is tracked separately from the regular-season standings and does not count toward the playoffs.`);

    const headline = unbeaten[0]
      ? `Preseason Week ${pw} wrap: ${club(unbeaten[0])} move to ${recStr(unbeaten[0].id)}`
      : `Preseason Week ${pw} wrap: ${club(lead.winner)} handle ${club(lead.loser)} ${lead.ws}-${lead.ls}`;
    addArticle(league, key, {
      level: 'notable', category: 'preseason',
      headline,
      dek: `Preseason Week ${pw}: scores and the exhibition record as it stands.`,
      body,
      authorId: 'priya',
      season: league.seasonYear, seasonIndex: league.seasonIndex,
      week, phase: 'preseason',
      teams: [userTeam?.id, unbeaten[0]?.id, ...unbeaten.slice(1, 3).map((t) => t.id)].filter(Boolean),
      players: [],
      image: { kind: 'team', teamId: unbeaten[0]?.id ?? lead?.winner?.id ?? userTeam?.id ?? league.playerTeamId },
      tags: ['preseason'],
    });
  }

  // one final look at the exhibition record before the games count
  const key = `psfinal:${league.seasonIndex}`;
  if (covered(league, key)) return;
  const allPre = (league.schedule ?? []).filter((g) => g.preseason);
  if (!allPre.length || !allPre.every((g) => g.completed && g.result)) return;
  const order = league.teamOrder.map((id) => league.teams[id]).filter(Boolean)
    .sort((a, b) => (b.preseasonRecord?.w ?? 0) - (a.preseasonRecord?.w ?? 0)
      || ((b.preseasonRecord?.pf ?? 0) - (b.preseasonRecord?.pa ?? 0)) - ((a.preseasonRecord?.pf ?? 0) - (a.preseasonRecord?.pa ?? 0))
      || a.id.localeCompare(b.id));
  if (!order.length) return;
  const top = order[0];
  const userTeam = league.teams[league.playerTeamId];
  const winless = order.filter((t) => (t.preseasonRecord?.l ?? 0) > 0 && (t.preseasonRecord?.w ?? 0) === 0);
  const body = [];
  body.push(`The three-game preseason slate is complete. ${club(top)} finish ${preRecOf(top)} on top of the exhibition record.`);
  body.push(`Best preseason records: ${order.slice(0, 5).map((t) => `${club(t)} ${preRecOf(t)}`).join(', ')}.`);
  body.push(`Winless preseasons: ${winless.length ? winless.slice(0, 4).map((t) => `${club(t)} ${preRecOf(t)}`).join(', ') : 'none'}.`);
  if (userTeam) body.push(`${club(userTeam)} finish the preseason ${preRecOf(userTeam)} and turn to the regular season with a clean 0-0 record.`);
  body.push(`The preseason record is unofficial and does not count in the standings, but it is on the record for every club before Week 1.`);
  addArticle(league, key, {
    level: 'notable', category: 'preseason',
    headline: `Preseason wrap-up: ${club(top)} finish ${preRecOf(top)} before Week 1`,
    dek: `The exhibition record is final: ${club(top)} at ${preRecOf(top)} with the games about to count.`,
    body,
    authorId: 'priya',
    season: league.seasonYear, seasonIndex: league.seasonIndex,
    week: weeks[weeks.length - 1], phase: 'preseason',
    teams: [top.id, userTeam?.id, ...order.slice(1, 4).map((t) => t.id)].filter(Boolean),
    players: [],
    image: { kind: 'team', teamId: top.id },
    tags: ['preseason'],
  });
}

/* ============================================================
   GAME PREVIEWS
   ============================================================ */

function rivalryFor(league, homeId, awayId) {
  const home = league.teams[homeId];
  const key = home?.rivalry?.[awayId];
  return key ? league.rivalries?.[key] ?? null : null;
}

function previewLevel(league, game) {
  const home = league.teams[game.home];
  const away = league.teams[game.away];
  if (!home || !away) return 'minor';
  const rivalry = rivalryFor(league, game.home, game.away);
  const bothGood = wpOf(home) >= 0.55 && wpOf(away) >= 0.55;
  const power = mediaState(league).power?.[0]?.rankings ?? [];
  const top = new Set(power.slice(0, 8).map((r) => r.teamId));
  if (game.playoff) return 'major';
  if (rivalry || (bothGood && (top.has(game.home) || top.has(game.away)))) return 'major';
  if (bothGood || top.has(game.home) || top.has(game.away)) return 'notable';
  return 'minor';
}

function previewHeadline(league, game) {
  const home = league.teams[game.home];
  const away = league.teams[game.away];
  const rivalry = rivalryFor(league, game.home, game.away);
  const bothGood = wpOf(home) >= 0.55 && wpOf(away) >= 0.55;
  const homeRating = teamRating(home);
  const awayRating = teamRating(away);
  if (game.playoff) return `${club(away)} visit ${club(home)} in the ${game.round ?? 'playoffs'}`;
  if (game.week === 1) {
    if (rivalry) return `Rivalry opener: ${club(home)} host ${club(away)} to start the season`;
    if (homeRating >= 81 && awayRating >= 81) return `${club(home)} and ${club(away)} open with a contender's test`;
    if (homeRating >= 82 || awayRating >= 82) {
      const strong = homeRating >= awayRating ? home : away;
      const other = strong.id === home.id ? away : home;
      return `${club(strong)} open against ${club(other)} in Week 1`;
    }
    const variants = [
      `${club(home)} open the season against ${club(away)}`,
      `Season opener: ${club(away)} at ${club(home)}`,
      `Week 1: ${club(home)} host ${club(away)}`,
      `Opening weekend: ${club(away)} visit ${club(home)}`,
    ];
    const pick = (home.id.charCodeAt(0) + away.id.charCodeAt(0) + home.id.length + away.id.length) % variants.length;
    return variants[pick];
  }
  if (rivalry && bothGood) return `Rivalry renewed: ${home.city} host ${away.city} with plenty at stake`;
  if (rivalry) return `${home.city} and ${away.city} renew a rivalry in Week ${game.week}`;
  if (bothGood) return `${club(home)} host ${club(away)} in a matchup of contenders`;
  if (wpOf(home) >= 0.6 || wpOf(away) >= 0.6) {
    const good = wpOf(home) >= wpOf(away) ? home : away;
    const other = good.id === home.id ? away : home;
    return `${club(other)} look to slow ${club(good)} in Week ${game.week}`;
  }
  return `${club(away)} visit ${club(home)} in Week ${game.week}`;
}

function coverPreviews(league) {
  const games = upcomingRegularGames(league);
  const playoffGames = (league.playoffs?.rounds?.[league.playoffs.currentRound]?.games ?? [])
    .filter((g) => g.home && g.away && !g.completed);

  for (const game of games) {
    const key = `p:${league.seasonIndex}:${game.week}:${game.home}:${game.away}`;
    if (covered(league, key)) continue;
    const home = league.teams[game.home];
    const away = league.teams[game.away];
    if (!home || !away) continue;
    const prediction = predictGame(league, home.id, away.id);
    const fav = prediction.homeWinProb >= 0.5 ? home : away;
    const dog = fav.id === home.id ? away : home;
    const prob = Math.max(prediction.homeWinProb, prediction.awayWinProb);
    const rivalry = rivalryFor(league, home.id, away.id);
    const body = [];
    const homeGames = home.seasonStats?.games ?? 0;
    const awayGames = away.seasonStats?.games ?? 0;
    const bothFresh = homeGames === 0 && awayGames === 0;
    if (bothFresh) {
      const homeRating = teamRating(home);
      const awayRating = teamRating(away);
      const angle = rivalry
        ? 'It is a rivalry game to open the season.'
        : homeRating >= 81 && awayRating >= 81
          ? 'Both clubs open with a contender test.'
          : homeRating >= 82 || awayRating >= 82
            ? `${club(homeRating >= awayRating ? home : away)} open with the higher roster grade.`
            : 'Both clubs open with something to prove.';
      body.push(`${club(away)} open at ${club(home)} in Week 1. Neither club has played a game this season; this is the first tape of the year. ${angle}`);
    } else {
      body.push(`${club(away)} (${recOf(away)}) visit ${club(home)} (${recOf(home)}) in Week ${game.week}. ${away.city} arrive ${formLine(league, away)}; ${home.city} come in ${formLine(league, home)}.`);
    }
    const hs = home.seasonStats ?? {};
    const as = away.seasonStats ?? {};
    if (hs.games && as.games) {
      body.push(`On the season ${home.city} average ${numStr(hs.points / hs.games, 1)} points and ${numStr(hs.totalYds / hs.games, 0)} yards a game; ${away.city} average ${numStr(as.points / as.games, 1)} points and ${numStr(as.totalYds / as.games, 0)} yards.`);
    }
    const injuries = [];
    for (const t of [home, away]) {
      const out = (t.roster ?? []).filter((p) => p.injury).sort((a, b) => (b.overall ?? 0) - (a.overall ?? 0)).slice(0, 3);
      if (out.length) injuries.push(`${t.city}: ${out.map((p) => `${p.pos} ${person(p)} (${p.injury.type}, ${plural(p.injury.weeksLeft, 'week')})`).join(', ')}`);
    }
    if (injuries.length) body.push(`Injury report — ${injuries.join('; ')}.`);
    if (rivalry) {
      const aWins = (rivalry.a === home.id ? rivalry.aWins : rivalry.bWins) ?? 0;
      const bWins = (rivalry.a === home.id ? rivalry.bWins : rivalry.aWins) ?? 0;
      body.push(`The rivalry has run ${plural(rivalry.games ?? 0, 'meeting')}, ${home.abbr} leading ${aWins}-${bWins}.`);
    }
    body.push(`Our model makes ${club(fav)} a ${numStr(prob * 100, 0)}% favourite against the spread of ${Math.abs(prediction.spread ?? 0)}. Predictions are projections, not results.`);
    addArticle(league, key, {
      level: previewLevel(league, game),
      category: game.playoff ? 'playoffs' : 'preview',
      headline: previewHeadline(league, game),
      dek: bothFresh
        ? `Season opener: ${club(away)} at ${club(home)}, Week 1. Both clubs open the season.`
        : `${club(away)} (${recOf(away)}) at ${club(home)} (${recOf(home)}), Week ${game.week}. ${club(fav)} are a ${numStr(prob * 100, 0)}% favourite.`,
      body,
      authorId: beatWriterFor(home).id,
      season: league.seasonYear, seasonIndex: league.seasonIndex,
      week: game.week, phase: 'regular',
      teams: [home.id, away.id],
      game: { seasonIndex: league.seasonIndex, week: game.week, home: home.id, away: away.id },
      image: { kind: 'team', teamId: home.id },
      prediction: { favId: fav.id, dogId: dog.id, prob: round(prob, 3), spread: prediction.spread ?? 0 },
      tags: rivalry ? ['rivalry'] : [],
    });
  }

  for (const game of playoffGames) {
    const key = `pp:${league.seasonIndex}:${game.week}:${game.home}:${game.away}`;
    if (covered(league, key)) continue;
    const home = league.teams[game.home];
    const away = league.teams[game.away];
    if (!home || !away) continue;
    addArticle(league, key, {
      level: 'major', category: 'playoffs',
      headline: `${club(away)} visit ${club(home)} with a trip to the next round on the line`,
      dek: `${game.round ?? 'Playoffs'}: ${away.abbr} (${recOf(away)}) at ${home.abbr} (${recOf(home)}).`,
      body: [
        `${club(away)} travel to ${club(home)} for a ${game.round ?? 'playoff'} game. ${home.city} finished ${recOf(home)}; ${away.city} finished ${recOf(away)}.`,
        `${away.city} arrive ${formLine(league, away)}; ${home.city} come in ${formLine(league, home)}.`,
        `The winner moves on. The loser's season ends.`,
      ],
      authorId: 'priya',
      season: league.seasonYear, seasonIndex: league.seasonIndex,
      week: game.week, phase: 'playoffs',
      teams: [home.id, away.id],
      game: { seasonIndex: league.seasonIndex, week: game.week, home: home.id, away: away.id },
      image: { kind: 'team', teamId: home.id },
      tags: ['playoff'],
    });
  }
}

/* ============================================================
   POWER RANKINGS
   ============================================================ */

function standingsOrder(league) {
  return league.teamOrder.map((id) => league.teams[id]).sort((a, b) =>
    wpOf(b) - wpOf(a)
    || (b.record.pf - b.record.pa) - (a.record.pf - a.record.pa)
    || a.id.localeCompare(b.id));
}

/** Before a snap is played, rank the rosters rather than a 0-0 table. */
function preseasonOrder(league) {
  return league.teamOrder.map((id) => league.teams[id]).sort((a, b) =>
    teamRating(b) - teamRating(a)
    || (b.__prevWinPct ?? 0.5) - (a.__prevWinPct ?? 0.5)
    || (b.reputation ?? 60) - (a.reputation ?? 60)
    || a.id.localeCompare(b.id));
}

function preseasonParts(league, team) {
  const prev = team.__prevWinPct ?? 0.5;
  const talent = teamRating(team) / 100;
  const inj = injuryPenalty(league, team);
  const rep = (team.reputation ?? 60) / 100;
  const coach = team.coaches?.HC?.overall ?? 60;
  const score = talent * 0.52 + prev * 0.20 + rep * 0.12
    + (1 - inj) * 0.08 + clamp(coach / 99, 0, 1) * 0.08;
  return { wp: prev, recent: prev, pd: 0, sos: 0.5, talent, inj, score: clamp(score, 0, 1), preseason: true };
}

function preseasonNote(team, rank, parts) {
  const rating = Math.round(teamRating(team));
  const bits = [];
  if (rank <= 5) bits.push(`A ${rating} roster grade puts them in the top tier`);
  else if (rank <= 12) bits.push(`A ${rating} roster grade keeps them in the playoff conversation`);
  else if (rank <= 22) bits.push(`A ${rating} roster grade leaves them in the middle of the pack`);
  else bits.push(`A ${rating} roster grade makes this a rebuild`);
  const qb = [...(team.roster ?? [])].filter((p) => p.pos === 'QB')
    .sort((a, b) => (b.overall ?? 0) - (a.overall ?? 0))[0];
  if (qb) bits.push(`${person(qb)} at quarterback`);
  const hc = team.coaches?.HC;
  if (hc) bits.push(`${person(hc)} on the sideline`);
  if (parts.inj >= 0.3) bits.push('the injury list is already a concern');
  return `${bits.join('; ')}.`;
}

function powerParts(league, team) {
  const games = team.record.w + team.record.l + team.record.t;
  const wp = games ? winPctOf(team) : (team.__prevWinPct ?? 0.5);
  const recent = games ? recentWp(league, team) : (team.__prevWinPct ?? 0.5);
  const pd = games ? (team.record.pf - team.record.pa) / games : 0;
  const sos = strengthOfSchedule(league, team);
  const talent = teamRating(team) / 100;
  const inj = injuryPenalty(league, team);
  const score = wp * 0.38 + recent * 0.24 + clamp((pd + 14) / 28, 0, 1) * 0.14
    + clamp(sos, 0, 1) * 0.10 + talent * 0.10 + (1 - inj) * 0.04;
  return { wp, recent, pd, sos, talent, inj, score: clamp(score, 0, 1) };
}

function rankingNote(team, rank, standingsRank, parts) {
  const pd = parts.pd;
  const record = recOf(team);
  if (rank < standingsRank - 2) {
    if (parts.recent - parts.wp >= 0.12) return `The record is ${record}, but their recent form and point differential say they are better than that.`;
    if (pd >= 4) return `They are outscoring opponents by ${numStr(pd, 1)} a game, better than their ${record} record suggests.`;
    if (parts.sos >= 0.55) return `They have played one of the league's tougher schedules and come through it.`;
    return `Their underlying numbers are stronger than their ${record} record.`;
  }
  if (rank > standingsRank + 2) {
    if (parts.recent - parts.wp <= -0.12) return `The ${record} record is carrying them; their recent form has fallen off.`;
    if (pd <= -2) return `They are being outscored by ${numStr(Math.abs(pd), 1)} a game despite the record.`;
    if (parts.inj >= 0.3) return `Injuries have taken a toll and the schedule is not getting easier.`;
    return `They sit below their ${record} record on form and point differential.`;
  }
  if (pd >= 5) return `A ${record} record with a ${numStr(pd, 1)}-point-per-game edge.`;
  if (parts.recent - parts.wp >= 0.1) {
    const wins = Math.round(parts.recent * 5);
    return `Winners of ${wins === 1 ? 'one' : wins} of their last five, rising fast.`;
  }
  if (parts.inj >= 0.3) return `They keep winning, but the injury list is growing.`;
  return `The ${record} record and their form agree.`;
}

function coverPower(league, opts = {}) {
  const media = mediaState(league);
  const week = opts.final ? 'final' : (opts.week ?? lastCompleteWeek(league));
  const preseason = !!opts.preseason || (week === 0 && league.phase === 'preseason');
  const key = `pw:${league.seasonIndex}:${week}`;
  if (covered(league, key)) return articleByKey(league, key);

  const order = preseason ? preseasonOrder(league) : standingsOrder(league);
  const standingsRank = new Map(order.map((t, i) => [t.id, i + 1]));
  const rows = order.map((team) => ({ team, ...(preseason ? preseasonParts(league, team) : powerParts(league, team)) }))
    .sort((a, b) => b.score - a.score);
  const prev = preseason
    ? media.power.find((p) => p.seasonIndex === league.seasonIndex - 1 && p.final)
      ?? media.power.find((p) => p.final)
      ?? media.power.find((p) => p.seasonIndex === league.seasonIndex)
    : media.power.find((p) => p.seasonIndex === league.seasonIndex && p.week !== week)
      ?? media.power.find((p) => p.seasonIndex === league.seasonIndex);
  const prevRank = new Map((prev?.rankings ?? []).map((r) => [r.teamId, r.rank]));

  const rankings = rows.map((r, i) => {
    const rank = i + 1;
    const before = prevRank.get(r.team.id) ?? rank;
    return {
      rank, prevRank: before, move: before - rank,
      teamId: r.team.id,
      record: preseason ? (hasPreseasonGames(r.team) ? preRecOf(r.team) : '—') : recOf(r.team),
      score: Math.round(r.score * 100),
      note: preseason
        ? preseasonNote(r.team, rank, r)
        : rankingNote(r.team, rank, standingsRank.get(r.team.id), r),
    };
  });

  const top = rankings.slice(0, 5);
  const leader = league.teams[rankings[0].teamId];
  const risers = preseason ? [] : rankings.filter((r) => r.move >= 2).sort((a, b) => b.move - a.move).slice(0, 3);
  const fallers = preseason ? [] : rankings.filter((r) => r.move <= -2).sort((a, b) => a.move - b.move).slice(0, 3);
  const above = preseason ? [] : rankings.filter((r) => r.rank < (standingsRank.get(r.teamId) - 2)).slice(0, 3);
  const below = preseason ? [] : rankings.filter((r) => r.rank > (standingsRank.get(r.teamId) + 2)).slice(0, 3);

  const body = [];
  if (preseason) {
    body.push(`With the ${league.seasonYear} season still to start, ${club(leader)} open at No. 1 in ESPN's preseason power rankings.`);
    body.push('The top five:');
    for (const r of top) {
      const t = league.teams[r.teamId];
      body.push(`${r.rank}. ${club(t)}${r.record && r.record !== '—' ? ` (${r.record})` : ''} — ${r.note}`);
    }
    const prePlayed = leagueTeams(league).some(hasPreseasonGames);
    body.push(prePlayed
      ? `The preseason board weighs roster talent, coaching, health and last season's finish, with preseason results shown beside each club and tracked separately from the regular-season standings.`
      : `The preseason board weighs roster talent, coaching, health and last season's finish. No game has been played, so there is no record to rank yet.`);
  } else {
    body.push(`After ${opts.final ? `the final week of ${league.seasonYear}` : week ? `Week ${week}` : `Week ${league.week}`}, ${club(leader)} hold the top spot in ESPN's power rankings at ${recOf(leader)}.`);
    body.push(`The top five:`);
    for (const r of top) {
      const t = league.teams[r.teamId];
      body.push(`${r.rank}. ${club(t)} (${r.record}) — ${r.note}`);
    }
    if (risers.length) body.push(`Moving up: ${risers.map((r) => `${league.teams[r.teamId].abbr} (+${r.move})`).join(', ')}.`);
    if (fallers.length) body.push(`Moving down: ${fallers.map((r) => `${league.teams[r.teamId].abbr} (${r.move})`).join(', ')}.`);
    if (above.length) body.push(`Higher than their record suggests: ${above.map((r) => `${club(league.teams[r.teamId])} (${r.record})`).join(', ')}.`);
    if (below.length) body.push(`Lower than their record suggests: ${below.map((r) => `${club(league.teams[r.teamId])} (${r.record})`).join(', ')}.`);
    body.push(`The rankings weigh record, recent form, point differential, strength of schedule, overall team rating and injuries, so they will not simply copy the standings.`);
  }

  const when = opts.final ? 'in the final rankings' : week ? `after Week ${week}` : '';
  const headline = preseason
    ? `Preseason Power Rankings: ${club(leader)} open at No. 1`
    : rankings[0].prevRank === 1
      ? `Power Rankings: ${club(leader)} hold No. 1${when ? ` ${when}` : ''}`
      : `Power Rankings: ${club(leader)} take over No. 1${when ? ` ${when}` : ''}`;

  const id = addArticle(league, key, {
    level: preseason ? 'notable' : opts.final || week >= 15 ? 'major' : 'notable',
    category: 'power',
    headline,
    dek: preseason
      ? `Roster talent and last season put ${club(leader)} on top before the first snap.`
      : `${club(leader)} top the ${league.seasonYear} power rankings at ${recOf(leader)}.`,
    body,
    authorId: 'jonah',
    season: league.seasonYear, seasonIndex: league.seasonIndex,
    week: typeof week === 'number' ? week : REGULAR_WEEKS,
    phase: opts.final ? 'offseason' : preseason ? 'preseason' : league.phase,
    teams: rankings.slice(0, 8).map((r) => r.teamId),
    image: { kind: 'team', teamId: leader.id },
    tags: preseason ? ['power', 'preseason'] : ['power'],
  });

  media.power.unshift({
    season: league.seasonYear, seasonIndex: league.seasonIndex, year: league.seasonYear,
    week, final: !!opts.final, preseason, articleId: id, headline, rankings,
  });
  media.power = media.power.slice(0, MAX_POWER);
  return id;
}

/* ============================================================
   AWARD WATCH
   ============================================================ */

function awardScorers(league) {
  const all = [];
  for (const team of leagueTeams(league)) {
    for (const p of team.roster ?? []) {
      const s = p.seasonStats;
      if (!s) continue;
      const wp = wpOf(team);
      const n = (k) => s[k] ?? 0;
      let off = 0;
      let def = 0;
      if (p.pos === 'QB') off = n('passYds') * 0.10 + n('passTD') * 4.2 - n('passInt') * 3.2 + n('rushYds') * 0.1;
      else if (p.pos === 'RB' || p.pos === 'FB') off = n('rushYds') * 0.14 + n('rushTD') * 6 + n('recYds') * 0.08;
      else if (p.pos === 'WR' || p.pos === 'TE') off = n('recYds') * 0.14 + n('recTD') * 6 + n('rec') * 0.3;
      def = n('defSacks') * 9 + n('ints') * 12 + n('tackles') * 0.55 + n('ff') * 6 + n('fr') * 4 + n('pd') * 3 + n('defTD') * 12;
      all.push({
        player: p, team, stats: s, off: off * (0.85 + wp * 0.35), def: def * (0.85 + wp * 0.35),
        value: off * (0.85 + wp * 0.35) * 0.7 + def * 0.3,
      });
    }
  }
  return all;
}

function topCandidates(list, n = 5) {
  return list.slice().sort((a, b) => b.value - a.value).slice(0, n);
}

function awardWatchBody(league, week) {
  const all = awardScorers(league);
  if (!all.length) return null;
  const offence = all.filter((x) => ['QB', 'RB', 'FB', 'WR', 'TE', 'LT', 'LG', 'C', 'RG', 'RT'].includes(x.player.pos));
  const defence = all.filter((x) => ['DE', 'DT', 'OLB', 'ILB', 'CB', 'FS', 'SS'].includes(x.player.pos));
  const rookies = all.filter((x) => (x.player.experience ?? 1) === 0);
  const rookieOff = rookies.filter((x) => offence.includes(x));
  const rookieDef = rookies.filter((x) => defence.includes(x));
  const comeback = all.filter((x) => x.player.comback === true);

  const boards = [
    { id: 'MVP', label: 'Most Valuable Player', list: all.filter((x) => !['K', 'P', 'LS'].includes(x.player.pos)) },
    { id: 'OPOY', label: 'Offensive Player of the Year', list: offence },
    { id: 'DPOY', label: 'Defensive Player of the Year', list: defence },
    { id: 'OROY', label: 'Offensive Rookie of the Year', list: rookieOff },
    { id: 'DROY', label: 'Defensive Rookie of the Year', list: rookieDef },
    { id: 'CPOY', label: 'Comeback Player of the Year', list: comeback },
  ];

  const body = [];
  body.push(`After Week ${week}, here is how ESPN sees the award races.`);
  for (const b of boards) {
    const top = topCandidates(b.list, 3);
    if (!top.length) continue;
    const first = top[0];
    const stats = statLine(first.stats, first.player.pos);
    const line = `${person(first.player)} (${first.team.abbr}, ${first.team.record.w}-${first.team.record.l}) leads: ${stats}.`;
    const chasers = top.slice(1).map((x) => `${person(x.player)} (${x.team.abbr})`).join(' and ');
    body.push(`${b.label}: ${line}${chasers ? ` In pursuit: ${chasers}.` : ''}`);
  }
  const coy = league.teamOrder.map((id) => league.teams[id]).sort((a, b) => {
    const ga = a.record.w + a.record.l + a.record.t || 1;
    const gb = b.record.w + b.record.l + b.record.t || 1;
    return ((b.record.w + b.record.t * 0.5) / gb * 100 - teamRating(b) * 0.55)
      - ((a.record.w + a.record.t * 0.5) / ga * 100 - teamRating(a) * 0.55);
  })[0];
  if (coy?.coaches?.HC) {
    body.push(`Coach of the Year: ${person(coy.coaches.HC)} has ${coy.city} at ${recOf(coy)}, ahead of expectations.`);
  }
  const leaderPass = all.filter((x) => x.player.pos === 'QB').sort((a, b) => (b.stats.passYds ?? 0) - (a.stats.passYds ?? 0))[0];
  if (leaderPass) {
    const record = recordBook(league, 'passYds');
    body.push(`Record watch: ${person(leaderPass.player)} has ${numStr(leaderPass.stats.passYds)} passing yards; the single-season best on record is ${record ? numStr(record.value) : 'not yet set'}.`);
  }
  return body;
}

function coverAwardsWatch(league) {
  const week = lastCompleteWeek(league);
  if (week < 4 || week > REGULAR_WEEKS - 2) return;
  const key = `aw:${league.seasonIndex}:${week}`;
  if (covered(league, key)) return;
  const body = awardWatchBody(league, week);
  if (!body) return;
  addArticle(league, key, {
    level: week >= 12 ? 'major' : 'notable',
    category: 'awards',
    headline: `MVP watch: the races tighten after Week ${week}`,
    dek: `${league.seasonYear} award races, as ESPN sees them.`,
    body,
    authorId: 'priya',
    season: league.seasonYear, seasonIndex: league.seasonIndex,
    week, phase: 'regular',
    teams: [],
    image: { kind: 'network' },
  });
}

/* ============================================================
   PLAYOFF RACE
   ============================================================ */

function projectedSeeds(league, conf) {
  const teams = conferenceTeams(league, conf);
  const winners = [];
  const rest = [];
  const seen = new Set();
  for (const div of ['East', 'North', 'South', 'West']) {
    const list = divisionTeams(league, conf, div).filter(Boolean).sort((a, b) => wpOf(b) - wpOf(a)
      || (b.record.pf - b.record.pa) - (a.record.pf - a.record.pa));
    if (list[0]) { winners.push(list[0]); seen.add(list[0].id); }
    for (let i = 1; i < list.length; i++) rest.push(list[i]);
  }
  winners.sort((a, b) => wpOf(b) - wpOf(a) || (b.record.pf - b.record.pa) - (a.record.pf - a.record.pa));
  const wildcards = rest.sort((a, b) => wpOf(b) - wpOf(a) || (b.record.pf - b.record.pa) - (a.record.pf - a.record.pa)).slice(0, 3);
  return [...winners, ...wildcards].map((t, i) => ({
    seed: i + 1, team: t, divisionWinner: i < 4, record: recOf(t),
  }));
}

function raceSnapshot(league) {
  const out = {};
  const gamesLeft = (t) => Math.max(0, REGULAR_WEEKS - (t.record.w + t.record.l + t.record.t));
  const maxWins = (t) => t.record.w + gamesLeft(t);
  for (const conf of ['AFC', 'NFC']) {
    const seeds = projectedSeeds(league, conf);
    const inSeeds = new Set(seeds.map((s) => s.team.id));
    const field = conferenceTeams(league, conf)
      .filter((t) => !inSeeds.has(t.id))
      .sort((a, b) => wpOf(b) - wpOf(a) || (b.record.pf - b.record.pa) - (a.record.pf - a.record.pa));
    const bubble = field[0] ?? null;
    const seventh = seeds[6]?.team ?? null;
    for (const s of seeds) {
      const clinched = bubble ? s.team.record.w > maxWins(bubble) : false;
      out[s.team.id] = {
        conf, seed: s.seed, clinched: !!clinched, divisionWinner: s.divisionWinner,
        maxWins: maxWins(s.team), remaining: gamesLeft(s.team),
      };
    }
    for (const t of field) {
      out[t.id] = {
        conf, seed: null, clinched: false, divisionWinner: false,
        maxWins: maxWins(t), remaining: gamesLeft(t),
        eliminated: seventh ? maxWins(t) < seventh.record.w : false,
      };
    }
  }
  return out;
}

function coverPlayoffRace(league) {
  const week = lastCompleteWeek(league);
  if (week < 10) return;
  const key = `pr:${league.seasonIndex}:${week}`;
  if (covered(league, key)) return;
  const snap = raceSnapshot(league);
  const media = mediaState(league);
  const before = media.race ?? {};
  const newC = [];
  const newE = [];
  for (const [teamId, s] of Object.entries(snap)) {
    if (s.clinched && !before[teamId]?.clinched) newC.push(teamId);
    if (s.eliminated && !before[teamId]?.eliminated) newE.push(teamId);
  }
  media.race = snap;

  const body = [];
  for (const conf of ['AFC', 'NFC']) {
    const seeds = projectedSeeds(league, conf);
    if (!seeds.length) continue;
    body.push(`${conf}: ${seeds.map((s) => `${s.seed}. ${s.team.abbr} (${s.record})`).join(', ')}.`);
  }
  if (newC.length) body.push(`Clinched: ${newC.map((id) => league.teams[id]?.fullName).filter(Boolean).join(', ')}.`);
  if (newE.length) body.push(`Eliminated: ${newE.map((id) => league.teams[id]?.fullName).filter(Boolean).join(', ')}.`);
  const inHunt = Object.entries(snap)
    .filter(([, s]) => !s.clinched && !s.eliminated && (s.seed ?? 99) > 7)
    .map(([id]) => league.teams[id]).filter(Boolean).slice(0, 4);
  if (inHunt.length) body.push(`Still alive: ${inHunt.map((t) => `${club(t)} (${recOf(t)})`).join(', ')}.`);
  body.push(`The picture is a projection from the standings with the remaining schedule; nothing is settled until the games are played.`);

  const major = newC.length > 0 || newE.length > 0;
  addArticle(league, key, {
    level: major ? 'major' : 'notable',
    category: 'playoffs',
    headline: major
      ? `Playoff picture: ${newC.length ? `${newC.length} club${newC.length === 1 ? '' : 's'} clinch` : `${newE.length} club${newE.length === 1 ? '' : 's'} eliminated`} after Week ${week}`
      : `Playoff picture: the races tighten after Week ${week}`,
    dek: `${league.seasonYear} playoff standings with ${REGULAR_WEEKS - week} week${REGULAR_WEEKS - week === 1 ? '' : 's'} to play.`,
    body,
    authorId: 'priya',
    season: league.seasonYear, seasonIndex: league.seasonIndex,
    week, phase: 'regular',
    teams: newC.concat(newE).slice(0, 8),
    image: { kind: 'network' },
  });
}

/* ============================================================
   SPOTLIGHTS
   ============================================================ */

function playerWeekScore(line) {
  const s = line;
  let v = 0;
  if (s.pos === 'QB') v = (s.passYds ?? 0) * 0.10 + (s.passTD ?? 0) * 5 - (s.passInt ?? 0) * 4;
  else if (s.pos === 'RB' || s.pos === 'FB') v = (s.rushYds ?? 0) * 0.15 + (s.rushTD ?? 0) * 6 + (s.recYds ?? 0) * 0.05;
  else if (s.pos === 'WR' || s.pos === 'TE') v = (s.recYds ?? 0) * 0.14 + (s.recTD ?? 0) * 6 + (s.rec ?? 0) * 0.2;
  else if (s.pos === 'K') v = (s.fgMade ?? 0) * 3 + (s.xpMade ?? 0) * 0.2;
  else v = (s.defSacks ?? 0) * 7 + (s.ints ?? 0) * 9 + (s.tackles ?? 0) * 0.45 + (s.ff ?? 0) * 4;
  return v;
}

function weekPlayerLines(league, week) {
  const out = [];
  for (const g of league.schedule ?? []) {
    if (!g.completed || !g.result || g.week !== week) continue;
    for (const line of g.result.players ?? []) out.push({ line, team: league.teams[line.teamId] });
  }
  return out;
}

function slumpOf(league, player) {
  const lines = [];
  for (const g of league.schedule ?? []) {
    if (!g.completed || !g.result || (g.home !== player.teamId && g.away !== player.teamId)) continue;
    const l = (g.result.players ?? []).find((x) => x.id === player.id);
    if (l) lines.push({ l, week: g.week });
  }
  const last = lines.sort((a, b) => b.week - a.week).slice(0, 3);
  if (last.length < 2) return null;
  const avgScore = avg(last, (x) => playerWeekScore(x.l));
  if ((player.overall ?? 0) >= 80 && avgScore < 3) return last;
  return null;
}

function coverSpotlights(league) {
  const week = lastCompleteWeek(league);
  if (!week) return;
  const key = `sp:${league.seasonIndex}:${week}`;
  if (covered(league, key)) return;
  const lines = weekPlayerLines(league, week);
  if (!lines.length) return;
  const best = lines.slice().sort((a, b) => playerWeekScore(b.line) - playerWeekScore(a.line))[0];
  if (!best) return;
  const bestPlayer = (best.team?.roster ?? []).find((p) => p.id === best.line.id);
  const body = [];
  const lineText = statLine(best.line, best.line.pos);
  body.push(`Player of the week: ${person(bestPlayer ?? best.line)} of ${best.team?.city ?? 'the league'}. The ${best.line.pos} finished with ${lineText} this week.`);

  const rookie = lines.filter((x) => {
    const p = (x.team?.roster ?? []).find((y) => y.id === x.line.id);
    return (p?.experience ?? 1) === 0 && playerWeekScore(x.line) >= 8;
  }).sort((a, b) => playerWeekScore(b.line) - playerWeekScore(a.line))[0];
  if (rookie) body.push(`Rookie watch: ${person(rookie.line)} put up ${statLine(rookie.line, rookie.line.pos)} in Week ${week}.`);

  const returning = [];
  for (const team of leagueTeams(league)) {
    for (const p of team.roster ?? []) {
      if (p.comback && !p.injury) returning.push({ p, team });
    }
  }
  const back = returning.find(({ p }) => lines.some((x) => x.line.id === p.id));
  if (back) body.push(`Back in the lineup: ${person(back.p)} returned for ${back.team.city} this week.`);

  let slump = null;
  for (const x of lines) {
    const p = (x.team?.roster ?? []).find((y) => y.id === x.line.id);
    if (!p) continue;
    const s = slumpOf(league, p);
    if (s) { slump = { p, team: x.team, s }; break; }
  }
  if (slump) body.push(`Worth watching: ${person(slump.p)} has been quiet over his last three games; the ${slump.team.abbr} need more from him.`);

  addArticle(league, key, {
    level: 'notable', category: 'spotlight',
    headline: `Spotlight: ${person(bestPlayer ?? best.line)} leads the week`,
    dek: `The best performance of Week ${week}, plus the rookie watch.`,
    body,
    authorId: 'marisol',
    season: league.seasonYear, seasonIndex: league.seasonIndex,
    week, phase: 'regular',
    teams: [best.team?.id].filter(Boolean),
    players: [best.line.id, rookie?.line.id, back?.p.id, slump?.p.id].filter(Boolean),
    image: { kind: 'player', playerId: best.line.id },
    tags: ['player'],
  });

  // team spotlight
  const tkey = `st:${league.seasonIndex}:${week}`;
  if (!covered(league, tkey)) {
    let target = null;
    for (const t of leagueTeams(league)) {
      const streak = Math.abs(t.record.streak ?? 0);
      if (streak >= 4) { target = t; break; }
    }
    if (!target) {
      const snap = mediaState(league).race ?? {};
      target = league.teamOrder.map((id) => league.teams[id])
        .find((t) => snap[t.id]?.clinched) ?? null;
    }
    if (!target) {
      target = league.teamOrder.map((id) => league.teams[id])
        .sort((a, b) => injuryPenalty(league, b) - injuryPenalty(league, a))[0] ?? null;
    }
    if (target) {
      const tb = [];
      const streak = target.record.streak ?? 0;
      tb.push(`Team spotlight: ${club(target)}, ${recOf(target)}.`);
      tb.push(streak >= 4 ? `${target.city} have won ${ordinal(streak)} in a row; recent form is ${formLine(league, target)}.`
        : streak <= -4 ? `${target.city} have lost ${ordinal(Math.abs(streak))} straight; recent form is ${formLine(league, target)}.`
          : `${target.city} come in ${formLine(league, target)}.`);
      const offPhil = OFF_PHILOSOPHIES.find((p) => p.id === target.schemes?.off);
      tb.push(`${target.coaches?.HC ? person(target.coaches.HC) : 'The staff'} runs a ${offPhil?.label ?? 'balanced'} offense in ${target.city}.`);
      const hurt = (target.roster ?? []).filter((p) => p.injury).slice(0, 3);
      if (hurt.length) tb.push(`On the injury report: ${hurt.map((p) => `${person(p)} (${plural(p.injury.weeksLeft, 'week')})`).join(', ')}.`);
      const next = nextGameAfter(league, target.id, league.week);
      if (next) tb.push(`Next: ${nextLabel(league, next)}.`);

      addArticle(league, tkey, {
        level: 'minor', category: 'spotlight',
        headline: `Team spotlight: ${club(target)} ${streak >= 4 ? 'riding a hot streak' : streak <= -4 ? 'searching for answers' : 'under the microscope'}`,
        dek: `${club(target)} at ${recOf(target)}.`,
        body: tb,
        authorId: beatWriterFor(target).id,
        season: league.seasonYear, seasonIndex: league.seasonIndex,
        week, phase: 'regular',
        teams: [target.id],
        players: hurt.map((p) => p.id),
        image: { kind: 'team', teamId: target.id },
        tags: ['team'],
      });
    }
  }
}

/* ============================================================
   RUMOURS
   ============================================================ */

function coverRumors(league) {
  const week = lastCompleteWeek(league);
  if (week < 2) return;
  const key = `ru:${league.seasonIndex}:${week}`;
  if (covered(league, key)) return;
  // one grounded rumour a week, from what the simulation actually shows
  const candidates = [];
  for (const team of leagueTeams(league)) {
    const capSpace = teamCapSpace(team.roster, league.seasonIndex);
    const block = tradeBlockOf(team);
    for (const p of block) {
      if (!p) continue;
      let reason = null;
      if (p.contract && (p.contract.years ?? 0) <= 1 && (p.depth ?? 1) > 1) reason = 'he is in the last year of his deal and has fallen down the depth chart';
      else if (p.age >= 31 && p.contract && capHitTotal(p.contract) > 9_000_000) reason = `his contract pays him ${money(capHitTotal(p.contract))} against a ${teamRecordPg(team)} record`;
      else if (capSpace < 0) reason = `${team.city} are ${money(Math.abs(capSpace))} over the cap`;
      else if ((p.depth ?? 1) > 2) reason = 'he has been passed on the depth chart';
      if (!reason) continue;
      candidates.push({ team, player: p, reason, value: p.overall ?? 50, capSpace });
    }
  }
  if (!candidates.length) return;
  const pick = candidates.sort((a, b) => (b.player.overall ?? 50) - (a.player.overall ?? 50))[0];
  const player = pick.player;
  const recent = (mediaState(league).articles ?? []).some((a) => a.category === 'rumor'
    && (a.players ?? []).includes(player.id) && week - (a.week ?? 0) <= 4);
  if (recent) return;
  const also = candidates.filter((c) => c.player.id !== player.id).slice(0, 2);
  addArticle(league, key, {
    level: (player.overall ?? 0) >= 88 ? 'notable' : 'minor',
    category: 'rumor',
    headline: `Rumor mill: ${pick.team.fullName} listening on ${person(player)}`,
    dek: 'No deal is imminent, and nothing has been agreed.',
    body: [
      `${pick.team.city} are taking calls on ${person(player)}, ${player.pos}, according to people around the league. No trade is imminent and no agreement has been reached.`,
      `The circumstances: ${pick.reason}. ${person(player)} is ${player.age}, rated ${player.overall} overall${player.contract ? `, with ${plural(player.contract.years, 'year')} left on a contract worth ${money(capHitTotal(player.contract))} a season` : ''}.`,
      also.length ? `Other names said to be available: ${also.map((c) => `${person(c.player)} (${c.team.abbr})`).join(', ')}.` : '',
      `ESPN will report a trade only when it is completed.`,
    ],
    authorId: 'tommy',
    season: league.seasonYear, seasonIndex: league.seasonIndex,
    week, phase: 'regular',
    teams: [pick.team.id],
    players: [player.id],
    image: { kind: 'player', playerId: player.id },
    tags: ['rumor'],
  });
}

function teamRecordPg(team) {
  const games = team.record.w + team.record.l + team.record.t;
  return games ? `${numStr((team.record.pf - team.record.pa) / games, 1)} points a game` : '0-0 record';
}

/* ============================================================
   NEWS FEED → ARTICLES
   ============================================================ */

function newsAuthor(type) {
  return {
    trade: 'tommy', signing: 'tommy', release: 'tommy', coach: 'ellis',
    injury: 'ben', retirement: 'ruth', league: 'priya', milestone: 'ruth',
    draft: 'grace', prospect: 'marisol', combine: 'jonah',
    career: 'grace', breakout: 'grace', holdout: 'tommy', contract: 'tommy',
    rumor: 'tommy',
  }[type] ?? 'priya';
}

function levelForNews(league, item) {
  const priority = item.priority ?? 1;
  const found = item.playerId ? findPlayer(league, item.playerId) : null;
  const p = found?.player ?? null;
  if (item.type === 'trade') return p && (p.overall ?? 0) >= 90 ? 'breaking' : priority >= 3 ? 'major' : 'notable';
  if (item.type === 'signing') return p && (p.overall ?? 0) >= 91 ? 'breaking' : priority >= 3 ? 'major' : 'notable';
  if (item.type === 'coach') return /fire/i.test(item.headline ?? '') ? 'major' : 'notable';
  if (item.type === 'draft' || item.type === 'prospect' || item.type === 'combine') {
    if (priority >= 4) return 'breaking';
    return priority >= 3 ? 'major' : 'notable';
  }
  if (item.type === 'injury') return p && (p.overall ?? 0) >= 90 ? 'breaking' : priority >= 3 ? 'major' : 'notable';
  if (item.type === 'retirement') return priority >= 3 ? 'major' : 'notable';
  if (item.type === 'release') return 'minor';
  if (item.type === 'league') return priority >= 3 ? 'major' : 'notable';
  if (item.type === 'milestone') return priority >= 3 ? 'major' : 'notable';
  if (item.type === 'career' || item.type === 'breakout') {
    return priority >= 3 ? 'breaking' : priority >= 2 ? 'major' : 'notable';
  }
  if (item.type === 'holdout' || item.type === 'contract' || item.type === 'rumor') {
    return priority >= 3 ? 'major' : 'notable';
  }
  return 'minor';
}

function newsCategory(type) {
  return {
    trade: 'trade', signing: 'freeagency', release: 'freeagency', coach: 'coaching',
    injury: 'injury', retirement: 'history', league: 'league',
    draft: 'draft', prospect: 'spotlight', combine: 'analysis',
    milestone: 'history', career: 'spotlight', breakout: 'spotlight',
    holdout: 'rumor', contract: 'league', rumor: 'rumor',
  }[type] ?? 'league';
}

/* ============================================================
   TRADE ANALYSIS
   Every completed trade gets its own breakdown: the terms, what
   each club gave up and got back, the value on both sides, the
   cap picture and the fit, all calculated from the deal itself.
   ============================================================ */

function tradeAssetName(asset) {
  if (!asset) return 'nothing';
  if (asset.kind === 'player') {
    return `${asset.pos ? `${asset.pos} ` : ''}${asset.name ?? 'a player'}`;
  }
  const round = asset.round ?? 1;
  const pick = asset.pick ? ` (No. ${asset.pick})` : '';
  return `a Round ${round} pick${pick}`;
}

function tradeAssetList(assets) {
  const list = (assets ?? []).map(tradeAssetName).filter(Boolean);
  if (!list.length) return 'nothing';
  if (list.length === 1) return list[0];
  return `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`;
}

function tradeAssetPoints(asset) {
  if (!asset) return 0;
  if (asset.kind === 'pick') return pickValue(asset.round ?? 7, asset.pick ?? 16) * 0.92;
  const p = {
    overall: asset.overall ?? 50,
    potential: asset.potential ?? asset.overall ?? 50,
    age: asset.age ?? 25,
  };
  return playerTradePoints(p);
}

function tradeSidePoints(assets) {
  return (assets ?? []).reduce((sum, a) => sum + tradeAssetPoints(a), 0);
}

function tradeGrade(ratio, contextBonus = 0) {
  const r = ratio + contextBonus;
  if (r >= 1.28) return 'A';
  if (r >= 1.12) return 'B+';
  if (r >= 0.96) return 'B';
  if (r >= 0.84) return 'C+';
  if (r >= 0.7) return 'C';
  if (r >= 0.58) return 'D';
  return 'F';
}

function tradeSideRationale(league, team, got, sent, isUser) {
  const bits = [];
  const playersIn = (got ?? []).filter((a) => a.kind === 'player');
  const picksIn = (got ?? []).filter((a) => a.kind === 'pick');
  const playersOut = (sent ?? []).filter((a) => a.kind === 'player');
  const picksOut = (sent ?? []).filter((a) => a.kind === 'pick');
  if (playersIn.length) {
    const best = playersIn.slice().sort((a, b) => tradeAssetPoints(b) - tradeAssetPoints(a))[0];
    if (best) {
      const ovr = best.overall ?? 0;
      const age = best.age ?? 0;
      bits.push(`${best.name} (${best.pos ?? 'player'}, ${ovr} OVR, age ${age})${picksIn.length ? '' : ''} ${ovr >= 82 ? 'is a proven starter who should change the top of the depth chart' : 'adds depth and competition at a position the roster needed'}.`);
    }
  }
  if (picksIn.length) {
    bits.push(`The ${picksIn.length === 1 ? 'pick' : `${picksIn.length} picks`} add ${picksIn.length >= 2 ? 'real draft capital' : 'a future asset'} for a front office that has to keep building through the draft.`);
  }
  if (!playersIn.length && !picksIn.length) {
    bits.push('They clear a roster spot and create flexibility for other moves.');
  }
  if (playersOut.length || picksOut.length) {
    bits.push(`The package going out — ${tradeAssetList(sent)} — ${playersOut.some((a) => (a.age ?? 0) >= 30) ? 'moves an older contract off the books' : 'is the price of getting the deal done'}.`);
  }
  const space = teamCapSpace(team.roster ?? [], league.seasonIndex);
  bits.push(space < 0
    ? `${team.city} are still ${money(Math.abs(space))} over the cap, so another move may have to follow.`
    : `${team.city} have ${money(space)} in cap space after the move.`);
  if (isUser) bits.push('The front office will be judged on how the new pieces fit in the weeks ahead.');
  return bits.join(' ');
}

function coverTradeAnalysis(league, item) {
  if (!item?.id) return;
  const key = `ta:${item.id}`;
  if (covered(league, key)) return;
  const details = item.tradeDetails;
  let aId = details?.aId ?? item.relatedTeamIds?.[0] ?? item.teamId ?? null;
  let bId = details?.bId ?? item.relatedTeamIds?.[1] ?? null;
  const a = aId ? league.teams?.[aId] : null;
  let b = bId ? league.teams?.[bId] : null;
  const aSends = details?.aSends ?? [];
  const bSends = details?.bSends ?? [];
  if (!a) return;
  if (!b) {
    const otherId = (item.relatedTeamIds ?? []).find((id) => id !== a.id)
      ?? (item.headline ?? '').match(/\b[A-Z]{2,3}\b/)?.[0];
    b = league.teams?.[otherId] ?? leagueTeams(league).find((t) => t.id !== a.id && (item.headline ?? '').includes(t.fullName)) ?? null;
  }
  if (!b) return;
  const aGets = bSends;
  const bGets = aSends;
  const aIn = tradeSidePoints(aGets);
  const aOut = tradeSidePoints(aSends);
  const bIn = tradeSidePoints(bGets);
  const bOut = tradeSidePoints(bSends);
  const aRatio = aOut > 0 ? aIn / aOut : (aIn > 0 ? 2 : 1);
  const bRatio = bOut > 0 ? bIn / bOut : (bIn > 0 ? 2 : 1);
  const aWinNow = winPctOf(a) >= 0.5;
  const bWinNow = winPctOf(b) >= 0.5;
  const contextFor = (team, gets, sends, winNow) => {
    let bonus = 0;
    for (const x of gets ?? []) {
      if (x.kind === 'player' && winNow && (x.overall ?? 0) >= 82) bonus += 0.04;
      if (x.kind === 'player' && !winNow && (x.age ?? 0) >= 30) bonus -= 0.06;
      if (x.kind === 'player' && team && (x.pos === 'QB' || x.pos === 'CB' || x.pos === 'DE') && (x.overall ?? 0) >= 82) bonus += 0.03;
      if (x.kind === 'pick' && !winNow) bonus += 0.03;
    }
    return bonus;
  };
  const gradeA = tradeGrade(aRatio, contextFor(a, aGets, aSends, aWinNow));
  const gradeB = tradeGrade(bRatio, contextFor(b, bGets, bSends, bWinNow));
  const players = [...aGets, ...bGets].filter((x) => x.kind === 'player' && x.id).map((x) => x.id);
  const topPlayer = [...aGets, ...bGets].filter((x) => x.kind === 'player')
    .sort((x, y) => (y.overall ?? 0) - (x.overall ?? 0))[0];
  const major = topPlayer ? (topPlayer.overall ?? 0) >= 86 : [...aGets, ...bGets].some((x) => x.kind === 'pick' && (x.round ?? 9) <= 1);
  const winner = Math.abs(aRatio - bRatio) < 0.04 ? null : (aRatio > bRatio ? a : b);
  const nextA = nextOpponentName(league, a);
  const nextB = nextOpponentName(league, b);
  const body = [];
  if (aSends.length || bSends.length) {
    body.push(`${a.fullName} and ${b.fullName} completed a trade: ${a.abbr} acquire ${tradeAssetList(aGets)} and send ${tradeAssetList(aSends)}; ${b.abbr} acquire ${tradeAssetList(bGets)} and send ${tradeAssetList(bSends)}.`);
  } else {
    body.push(item.body || `${a.fullName} and ${b.fullName} agreed to a trade.`);
  }
  body.push(`The terms on the value chart: ${a.abbr} take in about ${numStr(aIn)} points for the ${numStr(aOut)} they send out, while ${b.abbr} take in about ${numStr(bIn)} for the ${numStr(bOut)} they send out. ${winner ? `On that measure the deal leans toward the ${winner.fullName}, though future picks and development can change the final verdict.` : 'On that measure the value is close to even for both clubs.'}`);
  if (aSends.length || bSends.length) {
    body.push(`${a.fullName} (${recOf(a)}) — Grade ${gradeA}: ${tradeSideRationale(league, a, aGets, aSends, a.id === league.playerTeamId)}`);
    body.push(`${b.fullName} (${recOf(b)}) — Grade ${gradeB}: ${tradeSideRationale(league, b, bGets, bSends, b.id === league.playerTeamId)}`);
  } else {
    body.push(`${a.fullName} (${recOf(a)}) and ${b.fullName} (${recOf(b)}) will both be judged on how the new pieces fit.`);
  }
  body.push(`${a.abbr} next face ${nextA}; ${b.abbr} next face ${nextB}. The ${a.city} roster now stands at ${(a.roster ?? []).length} players, with ${(a.draftPicks ?? []).length} draft picks left; ${b.city} hold ${(b.roster ?? []).length} players and ${(b.draftPicks ?? []).length} picks.`);
  const headline = topPlayer
    ? `Trade analysis: ${a.abbr} and ${b.abbr} swap ${topPlayer.name} for ${tradeAssetList(topPlayer === [...aGets].find((x) => x.id === topPlayer.id) ? aSends : bSends)}`
    : `Trade analysis: ${a.abbr} and ${b.abbr} reshuffle the roster`;
  addArticle(league, key, {
    level: major ? 'major' : 'notable',
    category: 'analysis',
    headline,
    dek: `${a.fullName} acquire ${tradeAssetList(aGets)}; ${b.fullName} acquire ${tradeAssetList(bGets)}. Grades for both clubs inside.`,
    body,
    authorId: 'jonah',
    season: item.season ?? league.seasonYear, seasonIndex: league.seasonIndex,
    week: item.week ?? league.week, phase: item.phase ?? league.phase,
    teams: [a.id, b.id],
    players,
    image: topPlayer ? { kind: 'player', playerId: topPlayer.id } : { kind: 'team', teamId: a.id },
    tags: ['trade', 'analysis'],
  });
}

function coverNews(league) {
  const media = mediaState(league);
  const items = (league.news ?? []).slice().reverse(); // oldest first, newest land on top
  for (const item of items) {
    if (!item?.id || media.seenNews[item.id]) continue;
    media.seenNews[item.id] = true;
    if (!['trade', 'signing', 'release', 'coach', 'injury', 'retirement', 'league', 'draft', 'prospect', 'combine',
      'milestone', 'career', 'breakout', 'holdout', 'contract', 'rumor'].includes(item.type)) continue;
    const found = item.playerId ? findPlayer(league, item.playerId) : null;
    const team = item.teamId ? league.teams[item.teamId] : null;
    const player = found?.player ?? null;
    const atTeam = found?.team ?? team;
    const body = [item.body].filter(Boolean);
    if (item.type === 'signing' && player && atTeam) {
      body.push(`${person(player)} is a ${player.pos}, ${player.age}, rated ${player.overall} overall. ${atTeam.city} are ${recOf(atTeam)}.`);
    }
    if (item.type === 'trade' && item.relatedTeamIds?.length === 2) {
      const [aId, bId] = item.relatedTeamIds;
      const a = league.teams[aId];
      const b = league.teams[bId];
      if (a && b) body.push(`${a.city} are ${recOf(a)}; ${b.city} are ${recOf(b)}.`);
    }
    if (item.type === 'injury' && player) {
      body.push(`${person(player)} has ${plural(player.injury?.weeksLeft ?? 0, 'week')} remaining on the injury report.`);
    }
    if (item.type === 'coach' && team?.coaches?.HC) {
      body.push(`${team.city} are ${recOf(team)} with ${person(team.coaches.HC)} in charge.`);
    }
    if (item.type === 'career' || item.type === 'breakout' || item.type === 'holdout' || item.type === 'milestone') {
      const fp = item.playerId ? findPlayer(league, item.playerId) : null;
      if (fp?.player) {
        body.push(`${person(fp.player)} is a ${fp.player.pos}, ${fp.player.age}, rated ${fp.player.overall} overall.`);
      }
    }
    const category = newsCategory(item.type);
    const level = levelForNews(league, item);
    addArticle(league, `n:${item.id}`, {
      level, category,
      headline: item.headline ?? 'League news',
      dek: item.body ?? '',
      body,
      authorId: newsAuthor(item.type),
      season: item.season ?? league.seasonYear, seasonIndex: league.seasonIndex,
      week: item.week ?? league.week, phase: item.phase ?? league.phase,
      teams: [item.teamId, ...(item.relatedTeamIds ?? [])].filter(Boolean),
      players: [item.playerId].filter(Boolean),
      image: item.teamId ? { kind: 'team', teamId: item.teamId } : (item.playerId ? { kind: 'player', playerId: item.playerId } : { kind: 'network' }),
      tags: [item.type],
    });
    if (item.type === 'trade') {
      try { coverTradeAnalysis(league, item); } catch (err) { console.error('trade analysis failed', item.id, err); }
    }
  }
  // any trade with details that was covered before the analysis desk existed
  for (const item of league.news ?? []) {
    if (item?.type !== 'trade' || !item.tradeDetails) continue;
    if (covered(league, `ta:${item.id}`)) continue;
    try { coverTradeAnalysis(league, item); } catch (err) { console.error('trade analysis failed', item.id, err); }
  }
  // keep the seen map from growing without limit
  const keys = Object.keys(media.seenNews);
  if (keys.length > 1600) {
    media.seenNews = {};
    for (const id of keys.slice(-800)) media.seenNews[id] = true;
  }
}

/* ============================================================
   HISTORY, MILESTONES AND RECORDS
   ============================================================ */

const MILESTONES = [
  ['passYds', [10_000, 20_000, 30_000, 40_000, 50_000, 60_000, 70_000], 'passing yards'],
  ['passTD', [100, 200, 300, 400, 500], 'passing touchdowns'],
  ['rushYds', [5_000, 7_500, 10_000, 12_500, 15_000], 'rushing yards'],
  ['rushTD', [50, 75, 100, 125], 'rushing touchdowns'],
  ['rec', [500, 750, 1_000, 1_250], 'receptions'],
  ['recYds', [5_000, 7_500, 10_000, 12_500], 'receiving yards'],
  ['recTD', [50, 75, 100], 'receiving touchdowns'],
  ['defSacks', [50, 75, 100, 125, 150], 'sacks'],
  ['ints', [25, 50, 75], 'interceptions'],
  ['tackles', [500, 750, 1_000], 'tackles'],
  ['fgMade', [200, 300, 400, 500], 'field goals'],
  ['games', [150, 200, 250], 'games played'],
];

function careerTotal(player, metric) {
  const career = player.career?.totals ?? {};
  const season = player.seasonStats ?? {};
  return (career[metric] ?? 0) + (season[metric] ?? 0);
}

function allTimeRank(league, playerId, metric) {
  const rows = [];
  const seen = new Set();
  for (const team of leagueTeams(league)) {
    for (const p of team.roster ?? []) {
      if (seen.has(p.id)) continue;
      seen.add(p.id);
      rows.push({ id: p.id, v: careerTotal(p, metric) });
    }
  }
  for (const entry of league.history?.hallOfFame ?? []) {
    if (!entry?.playerId || seen.has(entry.playerId)) continue;
    seen.add(entry.playerId);
    rows.push({ id: entry.playerId, v: entry.totals?.[metric] ?? 0 });
  }
  rows.sort((a, b) => b.v - a.v);
  const idx = rows.findIndex((r) => r.id === playerId);
  return { rank: idx >= 0 ? idx + 1 : null, total: rows.length };
}

function coverHistory(league) {
  const week = lastCompleteWeek(league);
  const media = mediaState(league);
  const marker = `${league.seasonIndex}:${week}`;
  if (media.progress.history === marker) return;
  media.progress.history = marker;

  for (const team of leagueTeams(league)) {
    for (const p of team.roster ?? []) {
      for (const [metric, thresholds, label] of MILESTONES) {
        const total = careerTotal(p, metric);
        if (!total) continue;
        const crossed = thresholds.filter((t) => total >= t);
        if (!crossed.length) continue;
        const top = crossed[crossed.length - 1];
        const key = `h:${p.id}:${metric}:${top}`;
        if (covered(league, key)) continue;
        for (const t of crossed) {
          if (t !== top) markCovered(league, `h:${p.id}:${metric}:${t}`, 'skip');
        }
        // an actual milestone story
        const rank = allTimeRank(league, p.id, metric);
        const rankBit = rank.rank && rank.rank <= 25 ? ` He is ${ordinal(rank.rank)} in league history in ${label}.` : '';
        const big = (metric === 'passYds' && top >= 50_000) || (metric === 'defSacks' && top >= 100)
          || (metric === 'rec' && top >= 1_000) || (metric === 'passTD' && top >= 400);
        addArticle(league, key, {
          level: big ? 'breaking' : 'major',
          category: 'history',
          headline: `${person(p)} reaches ${numStr(total)} career ${label}`,
          dek: `${person(p)} passes ${numStr(top)} for his career with ${team.city}.`,
          body: [
            `${person(p)} reached ${numStr(total)} career ${label} playing for ${club(team)} this season.${rankBit}`,
            `On the season the ${p.pos} has ${statLine(p.seasonStats ?? {}, p.pos) || 'yet to record a stat line'}.`,
            `The ${p.age}-year-old has appeared in ${numStr(p.career?.seasons ?? 0)} seasons, with ${plural(p.career?.proBowls ?? 0, 'Pro Bowl')} and ${plural(p.career?.titles ?? 0, 'championship')}.`,
          ],
          authorId: 'ruth',
          season: league.seasonYear, seasonIndex: league.seasonIndex,
          week, phase: league.phase,
          teams: [team.id], players: [p.id],
          image: { kind: 'player', playerId: p.id },
          tags: ['milestone', metric],
        });
      }
    }
  }
}

function recordBook(league, metric) {
  return Legacy.seasonRecord(league, metric);
}

function seasonRecordWatch(league, week) {
  const media = mediaState(league);
  const metrics = [['passYds', 'passing yards'], ['passTD', 'passing touchdowns'], ['rushYds', 'rushing yards'],
    ['rec', 'receptions'], ['recYds', 'receiving yards'], ['defSacks', 'sacks'], ['ints', 'interceptions']];
  const leaders = [];
  for (const team of leagueTeams(league)) {
    for (const p of team.roster ?? []) {
      const s = p.seasonStats;
      if (!s?.games) continue;
      for (const [metric, label] of metrics) {
        const total = s[metric] ?? 0;
        if (!total) continue;
        const pace = total / s.games * REGULAR_WEEKS;
        const rec = brandNewRecord(league, metric);
        if (!rec || !rec.value) continue;
        if (pace > rec.value * 1.02 && total >= rec.value * 0.5) {
          leaders.push({ player: p, team, metric, label, total, pace, record: rec });
        }
      }
    }
  }
  if (!leaders.length) return null;
  const top = leaders.sort((a, b) => (b.pace / Math.max(1, b.record.value)) - (a.pace / Math.max(1, a.record.value)))[0];
  const key = `rw:${league.seasonIndex}:${week}:${top.player.id}:${top.metric}`;
  if (covered(league, key)) return null;
  addArticle(league, key, {
    level: 'notable', category: 'history',
    headline: `Record watch: ${person(top.player)} is on pace to break the ${top.label} mark`,
    dek: `He is on pace for ${numStr(top.pace)} ${top.label}; the record is ${numStr(top.record.value)}.`,
    body: [
      `${person(top.player)} has ${numStr(top.total)} ${top.label} through ${top.player.seasonStats.games} games, a pace of ${numStr(top.pace)} over a full season.`,
      `The single-season record in the league's books is ${numStr(top.record.value)} ${top.label}, set by ${top.record.name} in ${top.record.season}.`,
      `The pace is a projection from his actual season totals, not a prediction that the record will fall.`,
    ],
    authorId: 'ruth',
    season: league.seasonYear, seasonIndex: league.seasonIndex,
    week, phase: league.phase,
    teams: [top.team.id], players: [top.player.id],
    image: { kind: 'player', playerId: top.player.id },
  });
  return top;
}

const SEASON_RECORDS = [
  ['passYds', 'passing yards'], ['passTD', 'passing touchdowns'], ['rushYds', 'rushing yards'],
  ['rushTD', 'rushing touchdowns'], ['rec', 'receptions'], ['recYds', 'receiving yards'],
  ['recTD', 'receiving touchdowns'], ['defSacks', 'sacks'], ['ints', 'interceptions'],
  ['tackles', 'tackles'], ['fgMade', 'field goals'],
];

function coverSeasonRecordsOld(league) {
  if (!league.playoffs?.champion) return;
  const media = mediaState(league);
  const key = `records:${league.seasonIndex}`;
  if (covered(league, key)) return;
  const rows = [];
  for (const team of leagueTeams(league)) {
    for (const p of team.roster ?? []) {
      const s = p.seasonStats;
      if (!s) continue;
      for (const [metric] of SEASON_RECORDS) {
        const v = s[metric] ?? 0;
        if (!v) continue;
        rows.push({ p, team, metric, v });
      }
    }
  }
  const broken = [];
  const established = [];
  for (const [metric, label] of SEASON_RECORDS) {
    const list = rows.filter((r) => r.metric === metric).sort((a, b) => b.v - a.v);
    const top = list[0];
    if (!top) continue;
    const before = media.records[metric];
    if (before && top.v > before.value) {
      broken.push({ ...top, before, label });
      media.records[metric] = { value: top.v, name: person(top.p), playerId: top.p.id, season: league.seasonYear };
    } else if (!before) {
      media.records[metric] = { value: top.v, name: person(top.p), playerId: top.p.id, season: league.seasonYear };
      established.push({ ...top, label });
    }
  }
  const body = [];
  if (broken.length) {
    body.push(`Records fell in ${league.seasonYear}:`);
    for (const b of broken) {
      body.push(`${person(b.p)} set a new single-season ${b.label} record with ${numStr(b.v)}, passing ${numStr(b.before.value)} set by ${b.before.name} in ${b.before.season}.`);
    }
  }
  if (!broken.length) {
    body.push(`No single-season records fell in ${league.seasonYear}.`);
  }
  if (established.length) {
    body.push(`New marks for the books: ${established.slice(0, 4).map((e) => `${person(e.p)} (${e.label}, ${numStr(e.v)})`).join(', ')}.`);
  }
  if (!broken.length && !established.length) {
    body.push(`The league's single-season records were not threatened this year.`);
  }
  const lead = broken[0];
  addArticle(league, key, {
    level: broken.length ? 'breaking' : 'notable',
    category: 'history',
    headline: broken.length
      ? `${person(lead.p)} sets the single-season ${lead.label} record`
      : established.length
        ? `The first marks go into the ${league.seasonYear} record book`
        : `The record book holds after the ${league.seasonYear} season`,
    dek: broken.length
      ? `${numStr(lead.v)} ${lead.label} for ${lead.team.city}, beating the previous mark of ${numStr(lead.before.value)}.`
      : established.length
        ? `${person(established[0].p)} sets the first ${established[0].label} mark of the league's record book.`
        : `No single-season records fell in ${league.seasonYear}.`,
    body,
    authorId: 'ruth',
    season: league.seasonYear, seasonIndex: league.seasonIndex,
    week: REGULAR_WEEKS, phase: 'offseason',
    teams: broken.slice(0, 3).map((b) => b.team.id),
    players: broken.slice(0, 3).map((b) => b.p.id),
    image: broken[0] ? { kind: 'player', playerId: broken[0].p.id } : { kind: 'network' },
    tags: ['record'],
  });
}

function brandNewRecord(league, metric) { return recordBook(league, metric); }

/* A record broken during the season is a story on ESPN. */
function coverRecordBreaks(league) {
  const events = Legacy.recordEvents(league);
  for (const ev of events) {
    const key = `record:${ev.id}`;
    if (covered(league, key)) { Legacy.markRecordEventCovered(league, ev.id); continue; }
    const record = mediaState(league).records?.[ev.recordId];
    const team = league.teams?.[ev.teamId] ?? null;
    const play = ev.game ? league.teams?.[ev.game.home] && league.teams?.[ev.game.away] : null;
    const tied = Math.abs((ev.newValue ?? 0) - (ev.oldValue ?? 0)) <= 0.05;
    addArticle(league, key, {
      level: ev.newValue > (ev.oldValue ?? 0) * 1.1 ? 'breaking' : 'major',
      category: 'history',
      headline: tied
        ? `${ev.holder} matches the ${ev.recordLabel ?? 'league'} record`
        : `${ev.holder} sets the ${ev.recordLabel ?? 'league'} record`,
      dek: tied
        ? `${numStr(ev.newValue)} ${ev.recordLabel ?? ''} with the ${club(team)}, matching ${ev.oldHolder ?? 'the holder'} (${numStr(ev.oldValue)}).`
        : `${numStr(ev.newValue)} ${ev.recordLabel ?? ''} with the ${club(team)}, passing ${ev.oldHolder ?? 'the previous mark'} (${numStr(ev.oldValue)}).`,
      body: [
        `${ev.holder} broke the ${ev.recordLabel ?? 'league'} record${ev.season ? ` in ${ev.season}` : ''} with ${numStr(ev.newValue)}.`,
        `The previous mark was ${numStr(ev.oldValue)}, set by ${ev.oldHolder ?? 'the previous holder'}${ev.oldSeason ? ` in ${ev.oldSeason}` : ''}.`,
        `The record book keeps the old mark in its history. ${ev.oldHolder ?? 'The previous holder'} is not erased by the new number.`,
      ],
      authorId: 'ruth',
      season: league.seasonYear, seasonIndex: league.seasonIndex,
      week: ev.week ?? 0, phase: league.phase,
      teams: [ev.teamId, ev.game?.home, ev.game?.away].filter(Boolean),
      players: [ev.playerId].filter(Boolean),
      game: ev.game ?? null,
      image: ev.teamId ? { kind: 'team', teamId: ev.teamId } : { kind: 'network' },
      tags: ['record'],
    });
    Legacy.markRecordEventCovered(league, ev.id);
  }
}

function coverSeasonRecordBook(league) {
  if (!league.playoffs?.champion) return;
  const key = `records:${league.seasonIndex}`;
  if (covered(league, key)) return;
  const broken = Legacy.recordEventsForSeason(league, league.seasonIndex);
  const body = [];
  if (broken.length) {
    body.push(`Records fell in ${league.seasonYear}:`);
    for (const b of broken.slice(0, 5)) {
      body.push(`${b.holder} set a new single-season ${b.recordLabel} record with ${numStr(b.newValue)}, passing ${numStr(b.oldValue)} set by ${b.oldHolder}${b.oldSeason ? ` in ${b.oldSeason}` : ''}.`);
      Legacy.markRecordEventCovered(league, b.id);
    }
  } else {
    body.push(`No single-season records fell in ${league.seasonYear}.`);
    body.push(`The record book holds into ${league.seasonYear + 1}.`);
  }
  const lead = broken[0];
  addArticle(league, key, {
    level: broken.length ? 'breaking' : 'notable',
    category: 'history',
    headline: broken.length
      ? `${lead.holder} sets the single-season ${lead.recordLabel} record`
      : `The record book holds after the ${league.seasonYear} season`,
    dek: broken.length
      ? `${numStr(lead.newValue)} ${lead.recordLabel}, passing the previous mark of ${numStr(lead.oldValue)}.`
      : `No single-season records fell in ${league.seasonYear}.`,
    body,
    authorId: 'ruth',
    season: league.seasonYear, seasonIndex: league.seasonIndex,
    week: REGULAR_WEEKS, phase: 'offseason',
    teams: broken.slice(0, 3).map((b) => b.teamId).filter(Boolean),
    players: broken.slice(0, 3).map((b) => b.playerId).filter(Boolean),
    image: broken[0]?.teamId ? { kind: 'team', teamId: broken[0].teamId } : { kind: 'network' },
    tags: ['record'],
  });
}

function coverSeasonRecords(league) {
  coverSeasonRecordBook(league);
}

function coverHallOfFame(league) {
  const season = league.seasonYear;
  const entries = (league.history?.hallOfFame ?? []).filter((e) => e && e.era !== 'real' && e.inducted === season);
  if (!entries.length) return;
  const key = `hof:${league.seasonIndex}`;
  if (covered(league, key)) return;
  const body = [];
  for (const e of entries) {
    const totals = e.totals ?? {};
    const bits = Object.entries(totals).filter(([, v]) => v > 0).slice(0, 4)
      .map(([k, v]) => `${numStr(v)} ${labelStat(k)}`).join(', ');
    body.push(`${e.name}, ${e.pos} — ${e.seasons} seasons, ${plural(e.proBowls ?? 0, 'Pro Bowl')}, ${plural(e.allPro ?? 0, 'All-Pro selection')}${e.titles ? `, ${plural(e.titles, 'championship')}` : ''}${bits ? `. Career: ${bits}` : ''}.`);
  }
  addArticle(league, key, {
    level: 'major', category: 'history',
    headline: `The Hall of Fame class of ${season}: ${entries.slice(0, 2).map((e) => e.name).join(' and ')}${entries.length > 2 ? ' headline' : ' inducted'}`,
    dek: `${plural(entries.length, 'legend')} enshrined in ${season}.`,
    body,
    authorId: 'ruth',
    season, seasonIndex: league.seasonIndex, week: 0, phase: 'offseason',
    teams: (entries[0]?.teams ?? []).slice(0, 3),
    players: entries.map((e) => e.playerId).filter(Boolean),
    image: { kind: 'network' },
    tags: ['hof'],
  });
}

const STAT_LABELS = {
  passYds: 'Pass Yds', passTD: 'Pass TD', rushYds: 'Rush Yds', rushTD: 'Rush TD',
  rec: 'Rec', recYds: 'Rec Yds', recTD: 'Rec TD', defSacks: 'Sacks', ints: 'INT',
  tackles: 'Tackles', fgMade: 'FG', games: 'Games',
};
function labelStat(k) { return STAT_LABELS[k] ?? k; }

function coverDynasty(league) {
  const po = league.playoffs;
  if (!po?.champion) return;
  const titles = (league.history?.champions ?? []).filter((c) => c.teamId === po.champion).slice(-5);
  if (titles.length < 3) return;
  const key = `dynasty:${league.seasonIndex}`;
  if (covered(league, key)) return;
  const team = league.teams[po.champion];
  const years = titles.map((c) => c.year).sort();
  addArticle(league, key, {
    level: 'breaking', category: 'history',
    headline: `${club(team)} are a dynasty: ${plural(titles.length, 'title')} in five seasons`,
    dek: `${team.city} won it in ${years.join(', ')}.`,
    body: [
      `${club(team)} have won ${plural(titles.length, 'championship')} in the last five seasons: ${years.join(', ')}.`,
      `The ${league.seasonYear} title is the ${ordinal((team.history?.titles ?? []).length)} in franchise history.`,
      `${team.coaches?.HC ? `${person(team.coaches.HC)} has` : 'The staff has'} built one of the league's great runs.`,
    ],
    authorId: 'ruth',
    season: league.seasonYear, seasonIndex: league.seasonIndex, week: 0, phase: 'offseason',
    teams: [team.id], players: [],
    image: { kind: 'team', teamId: team.id },
    tags: ['dynasty'],
  });
}

/* ============================================================
   AWARDS, CHAMPION, SEASON REVIEW
   ============================================================ */

function coverAwards(league) {
  const history = league.history?.awards ?? [];
  const latest = history.find((h) => h.year === league.seasonYear);
  if (!latest?.awards?.length) return;
  const key = `awards:${league.seasonIndex}`;
  if (covered(league, key)) return;
  const mvp = latest.awards.find((a) => a.id === 'MVP');
  const body = latest.awards.map((a) => {
    const label = AWARDS.find((x) => x.id === a.id)?.label ?? a.id;
    return `${label}: ${a.playerName}${a.pos ? ` (${a.pos})` : ''}${a.stats ? ` — ${a.stats}` : ''}.`;
  });
  const allPro = (league.history?.allPro ?? []).find((x) => x.year === league.seasonYear);
  if (allPro?.team) {
    const first = Object.values(allPro.team).flat().filter(Boolean).map((x) => x.name).filter(Boolean);
    if (first.length) body.push(`First-team All-Pro: ${first.join(', ')}.`);
  }
  addArticle(league, key, {
    level: 'major', category: 'awards',
    headline: mvp ? `${mvp.playerName} named Most Valuable Player` : `The ${league.seasonYear} awards are announced`,
    dek: `${league.seasonYear} honours, as voted by the league.`,
    body,
    authorId: 'priya',
    season: league.seasonYear, seasonIndex: league.seasonIndex, week: 0, phase: 'awards',
    teams: latest.awards.map((a) => a.teamId).filter(Boolean).slice(0, 6),
    players: latest.awards.map((a) => a.playerId).filter(Boolean),
    image: mvp?.teamId ? { kind: 'team', teamId: mvp.teamId } : { kind: 'network' },
    tags: ['awards'],
  });
}

function coverChampion(league) {
  const po = league.playoffs;
  if (!po?.champion) return;
  const key = `champ:${league.seasonIndex}`;
  if (covered(league, key)) return;
  const team = league.teams[po.champion];
  const historyEntry = (league.history?.champions ?? []).find((c) => c.year === league.seasonYear && c.teamId === po.champion);
  const score = po.championshipScore;
  const mvp = po.mvp;
  const path = [];
  for (const round of po.rounds ?? []) {
    for (const g of round.games ?? []) {
      if (!g.winner) continue;
      path.push(`${round.name}: ${club(league.teams[g.winner])} beat ${club(league.teams[g.winner === g.home ? g.away : g.home])} ${Math.max(g.homeScore ?? 0, g.awayScore ?? 0)}-${Math.min(g.homeScore ?? 0, g.awayScore ?? 0)}`);
    }
  }
  const titles = (team.history?.titles ?? []).length;
  const body = [];
  if (score) body.push(`${club(team)} beat ${club(league.teams[score.homeId === team.id ? score.awayId : score.homeId])} ${Math.max(score.home, score.away)}-${Math.min(score.home, score.away)} in the championship game.`);
  if (mvp) body.push(`${mvp.name} was named the game's Most Valuable Player.`);
  body.push(`${team.city} finish ${recOf(team)}${historyEntry?.record ? ` (${recordStr(historyEntry.record.w, historyEntry.record.l, historyEntry.record.t)})` : ''} and win the ${league.seasonYear} title, the ${ordinal(titles)} in franchise history.`);
  if (path.length) body.push(`The road: ${path.join('; ')}.`);
  if (team.coaches?.HC) body.push(`${person(team.coaches.HC)} becomes a champion head coach.`);

  addArticle(league, key, {
    level: 'breaking', category: 'playoffs',
    headline: `${club(team)} win the ${league.seasonYear} championship`,
    dek: score ? `${club(team)} ${Math.max(score.home, score.away)}, ${club(league.teams[score.homeId === team.id ? score.awayId : score.homeId])} ${Math.min(score.home, score.away)}.` : `${team.city} are champions.`,
    body,
    authorId: 'priya',
    season: league.seasonYear, seasonIndex: league.seasonIndex, week: 0, phase: 'awards',
    teams: [team.id], players: mvp?.id ? [mvp.id] : [],
    image: { kind: 'team', teamId: team.id },
    tags: ['champion'],
  });
}

function coverSeasonReview(league) {
  const key = `seasonreview:${league.seasonIndex}`;
  if (covered(league, key)) return;
  const awards = (league.history?.awards ?? []).find((h) => h.year === league.seasonYear);
  if (!awards) return;
  const finalPower = mediaState(league).power.find((p) => p.seasonIndex === league.seasonIndex && p.final)
    ?? mediaState(league).power.find((p) => p.seasonIndex === league.seasonIndex);
  const order = standingsOrder(league);
  const champion = league.playoffs?.champion ? league.teams[league.playoffs.champion] : null;
  const mvp = awards.awards.find((a) => a.id === 'MVP');
  const coy = awards.awards.find((a) => a.id === 'COY');
  const body = [];
  if (champion) body.push(`Champions: ${club(champion)} (${recOf(champion)}).`);
  if (mvp) body.push(`MVP: ${mvp.playerName}${mvp.stats ? ` — ${mvp.stats}` : ''}.`);
  if (coy) body.push(`Coach of the Year: ${coy.playerName}.`);
  body.push(`Best record: ${club(order[0])} at ${recOf(order[0])}.`);
  body.push(`Worst record: ${club(order[order.length - 1])} at ${recOf(order[order.length - 1])}.`);
  if (finalPower?.rankings?.length) {
    body.push(`Final No. 1: ${club(league.teams[finalPower.rankings[0].teamId])}. Biggest riser of the season: ${club(league.teams[finalPower.rankings.slice().sort((a, b) => b.move - a.move)[0].teamId])}.`);
  }
  addArticle(league, key, {
    level: 'major', category: 'analysis',
    headline: `The ${league.seasonYear} season in review: winners and losers`,
    dek: champion ? `${club(champion)} are champions; ${club(order[order.length - 1])} finish with the worst record.` : `The ${league.seasonYear} season in review.`,
    body,
    authorId: 'ruth',
    season: league.seasonYear, seasonIndex: league.seasonIndex, week: 0, phase: 'offseason',
    teams: [order[0].id, order[order.length - 1].id, champion?.id].filter(Boolean),
    players: [mvp?.playerId].filter(Boolean),
    image: champion ? { kind: 'team', teamId: champion.id } : { kind: 'network' },
    tags: ['review'],
  });
}

/* ============================================================
   DRAFT AND FREE AGENCY
   ============================================================ */

function coverDraftProspects(league) {
  const prospects = league.draft?.prospects ?? [];
  if (!prospects.length) return;
  const key = `prospects:${league.seasonIndex}`;
  if (covered(league, key)) return;
  const top = prospects.slice(0, 10);
  const sleeper = prospects.slice().sort((a, b) => ((b.potential ?? 0) - (b.overall ?? 0)) - ((a.potential ?? 0) - (a.overall ?? 0)))[0];
  const body = [];
  body.push(`The ${league.seasonYear + 1} draft class is ${plural(prospects.length, 'prospect')} deep. The consensus top of the board:`);
  for (const p of top.slice(0, 5)) {
    const rep = p.scouting?.breakdown;
    const rangeData = rep?.overallRange;
    const range = rangeData && Number.isFinite(rangeData.min) && Number.isFinite(rangeData.max)
      ? `${rangeData.min}–${rangeData.max} overall`
      : `ranked No. ${p.rank}`;
    body.push(`${p.rank}. ${person(p)} — ${p.pos}, ${p.college}, ${range}.`);
  }
  if (sleeper) body.push(`The developmental name to know: ${person(sleeper)}, ${sleeper.pos} out of ${sleeper.college}, with ${numStr(sleeper.overall)} overall.`);
  const team = league.teams[league.playerTeamId];
  if (team?.draftPicks?.length) {
    const curYear = picksStartYear(league);
    const first = team.draftPicks
      .filter((p) => p.round === 1 && (Number(p.year) || curYear) === curYear)
      .sort((a, b) => (a.pick ?? 99) - (b.pick ?? 99))[0];
    body.push(`${team.city} hold ${plural(team.draftPicks.length, 'pick')} over the next three drafts${first ? `, starting with No. ${first.pick} overall` : ''}.`);
  }
  addArticle(league, key, {
    level: 'notable', category: 'draft',
    headline: `Draft preview: ${person(prospects[0])} headlines the ${league.seasonYear + 1} class`,
    dek: `${plural(prospects.length, 'prospect')}, ranked and scouted, before the draft.`,
    body,
    authorId: 'grace',
    season: league.seasonYear, seasonIndex: league.seasonIndex, week: 0, phase: 'draft',
    teams: [], players: top.slice(0, 5).map((p) => p.id),
    image: { kind: 'player', playerId: prospects[0]?.id },
    tags: ['prospects'],
  });
}

function coverDraftGrades(league) {
  const draft = league.lastDraft;
  if (!draft || !draft.results?.length) return;
  if (draft.seasonIndex != null && draft.seasonIndex !== league.seasonIndex) return;
  const key = `draft:${league.seasonIndex}`;
  if (covered(league, key)) return;
  const grades = Object.entries(draft.grades ?? {});
  const best = grades.slice().sort((a, b) => (b[1]?.score ?? -99) - (a[1]?.score ?? -99))[0];
  const worst = grades.slice().sort((a, b) => (a[1]?.score ?? 99) - (b[1]?.score ?? 99))[0];
  const firstRound = draft.results.filter((r) => r.round === 1).sort((a, b) => a.pick - b.pick).slice(0, 8);
  const userTeam = league.teams[league.playerTeamId];
  const batch = (teamId) => draft.results.filter((r) => r.teamId === teamId);

  const steals = draft.results
    .filter((r) => r.round >= 3)
    .map((r) => ({ ...r, climb: (r.potential ?? 0) - (r.overall ?? 0) }))
    .sort((a, b) => b.climb - a.climb).slice(0, 3);
  const reaches = firstRound.filter((r) => {
    const prospect = draft.prospects?.find((p) => p.id === r.prospectId);
    return prospect ? prospect.rank > r.pick + 8 : false;
  });

  const body = [];
  body.push(`The ${draft.year} draft is graded. ${best ? `${club(league.teams[best[0]])} earned the best class with a ${best[1].letter} grade (${best[1].score > 0 ? '+' : ''}${best[1].score}).` : ''}${worst ? ` ${club(league.teams[worst[0]])} graded ${worst[1].letter}.` : ''}`);
  if (firstRound.length) body.push(`The top of the draft: ${firstRound.map((r) => `${r.pick}. ${r.name} (${r.pos}, ${club(league.teams[r.teamId])})`).join('; ')}.`);
  if (userTeam) {
    const mine = batch(userTeam.id);
    const grade = draft.grades?.[userTeam.id];
    if (mine.length) body.push(`${club(userTeam)} drafted ${mine.map((r) => `${r.name} (${r.pos}, ${numStr(r.overall)} OVR)`).join(', ')}${grade ? ` for a ${grade.letter} grade` : ''}.`);
  }
  if (steals.length) body.push(`Best value: ${steals.map((r) => `${r.name} (${club(league.teams[r.teamId])}, round ${r.round})`).join(', ')}.`);
  if (reaches.length) body.push(`Unexpected selections: ${reaches.map((r) => `${r.name} (${club(league.teams[r.teamId])}, No. ${r.pick})`).join(', ')}.`);

  addArticle(league, key, {
    level: 'major', category: 'draft',
    headline: best ? `Draft grades: ${club(league.teams[best[0]])} land the best class` : `The ${draft.year} draft, graded`,
    dek: best ? `${best[1].letter} grade for ${club(league.teams[best[0]])}; ${plural(draft.results.length, 'pick')} made.` : `${plural(draft.results.length, 'pick')} made.`,
    body,
    authorId: 'grace',
    season: league.seasonYear, seasonIndex: league.seasonIndex, week: 0, phase: 'trainingcamp',
    teams: best ? [best[0]] : [],
    players: draft.results.slice(0, 8).map((r) => r.prospectId).filter(Boolean),
    image: best ? { kind: 'team', teamId: best[0] } : { kind: 'network' },
    tags: ['draft'],
  });
}

function coverFreeAgency(league) {
  const market = league.freeAgents ?? [];
  if (!market.length) return;
  const key = `fa:${league.seasonIndex}`;
  if (covered(league, key)) return;
  const top = market.slice().sort((a, b) => (b.overall ?? 0) - (a.overall ?? 0)).slice(0, 8);
  const body = [];
  body.push(`${plural(market.length, 'free agent')} are on the market.`);
  body.push(`The headliners: ${top.map((p) => `${person(p)} (${p.pos}, ${p.age}, ${p.overall} OVR${p.formerTeam ? `, from ${p.formerTeam}` : ''})`).join('; ')}.`);
  const cap = capForSeason(league.seasonIndex);
  const rich = league.teamOrder.map((id) => league.teams[id])
    .sort((a, b) => teamCapSpace(b.roster, league.seasonIndex) - teamCapSpace(a.roster, league.seasonIndex)).slice(0, 4);
  if (rich.length) {
    body.push(`The most cap space: ${rich.map((t) => `${t.abbr} ${money(teamCapSpace(t.roster, league.seasonIndex))}`).join(', ')} against a ${money(cap)} cap.`);
  }
  const team = league.teams[league.playerTeamId];
  if (team) {
    const ask = top.filter((p) => (p.askingPrice ?? 0) * Math.min(p.askingYears ?? 1, 3) <= teamCapSpace(team.roster, league.seasonIndex) * 1.05);
    if (ask.length) body.push(`${team.city} can afford a run at ${ask.slice(0, 3).map((p) => person(p)).join(', ')}.`);
  }
  addArticle(league, key, {
    level: 'notable', category: 'freeagency',
    headline: `Free agency opens: ${person(top[0])} headlines the market`,
    dek: `${plural(market.length, 'free agent')} available, led by ${person(top[0])}.`,
    body,
    authorId: 'tommy',
    season: league.seasonYear, seasonIndex: league.seasonIndex, week: 0, phase: 'freeagency',
    teams: [], players: top.slice(0, 4).map((p) => p.id),
    image: { kind: 'network' },
    tags: ['freeagency'],
  });
}

/* ============================================================
   SEASON START
   ============================================================ */

function coverSeasonStart(league) {
  const media = mediaState(league);
  if (media.seasonIndex === league.seasonIndex) return;
  media.seasonIndex = league.seasonIndex;
  media.year = league.seasonYear;
  // clear the season's keys, but keep the stories that live across seasons
  const kept = {};
  for (const [k, v] of Object.entries(media.covered)) {
    if (/^(h:|n:|draft:|champ:|awards:|hof:|records:|season:)/.test(k)) kept[k] = v;
  }
  media.covered = kept;
  media.progress = {};
  media.race = {};
  media.lastShowWeek = null;

  const key = `season:${league.seasonIndex}`;
  coverPower(league, { week: 0, preseason: true });
  const snap = mediaState(league).power.find((p) => p.seasonIndex === league.seasonIndex && p.preseason)
    ?? mediaState(league).power.find((p) => p.seasonIndex === league.seasonIndex);
  const order = snap?.rankings
    ? snap.rankings.map((r) => league.teams[r.teamId]).filter(Boolean)
    : preseasonOrder(league);
  const top = order.slice(0, 5);
  const recentChamp = league.playoffs?.champion ? league.teams[league.playoffs.champion] : null;
  const body = [];
  body.push(`${plural(league.teamOrder.length, 'club')}, ${REGULAR_WEEKS} weeks, one trophy. The ${league.seasonYear} season opens with ${club(order[0])} at the top of ESPN's preseason power projections.`);
  body.push(`Projected top five: ${top.map((t, i) => `${i + 1}. ${club(t)} — ${Math.round(teamRating(t))} roster grade`).join(', ')}.`);
  if (recentChamp) body.push(`The defending champions are ${club(recentChamp)}.`);
  const userTeam = league.teams[league.playerTeamId];
  if (userTeam) {
    const hc = userTeam.coaches?.HC;
    const qb = [...userTeam.roster].filter((p) => p.pos === 'QB').sort((a, b) => (b.overall ?? 0) - (a.overall ?? 0))[0];
    body.push(`${club(userTeam)} open the season at a ${Math.round(teamRating(userTeam))} team rating${hc ? ` under ${person(hc)}` : ''}${qb ? `, with ${person(qb)} at quarterback` : ''}.`);
  }
  body.push(`The projections weigh roster talent, last season's finish, coaching and injuries. Nothing has been played yet, so no record is involved.`);
  addArticle(league, key, {
    level: 'major', category: 'league',
    headline: `${league.seasonYear} season preview: ${club(order[0])} open on top`,
    dek: `Thirty-two clubs, ${REGULAR_WEEKS} weeks, and one championship.`,
    body,
    authorId: 'priya',
    season: league.seasonYear, seasonIndex: league.seasonIndex, week: 0, phase: 'preseason',
    teams: top.map((t) => t.id), players: [],
    image: { kind: 'team', teamId: order[0].id },
    tags: ['season', 'preseason'],
  });

  // a separate division-by-division preview, for a second preseason story
  const divisionKey = `seasondiv:${league.seasonIndex}`;
  if (!covered(league, divisionKey)) {
    const favourites = [];
    for (const conf of ['AFC', 'NFC']) {
      for (const div of ['East', 'North', 'South', 'West']) {
        const teams = league.teamOrder.map((id) => league.teams[id])
          .filter((t) => t.conf === conf && t.div === div);
        if (!teams.length) continue;
        const pick = teams.slice().sort((a, b) => teamRating(b) - teamRating(a))[0];
        favourites.push({ conf, div, team: pick });
      }
    }
    if (favourites.length) {
      addArticle(league, divisionKey, {
        level: 'notable', category: 'league',
        headline: `Division previews: the eight favourites before Week 1`,
        dek: `Roster talent, quarterback play and coaching decide the ${league.seasonYear} divisional races.`,
        body: favourites.map((f) => `${f.conf} ${f.div}: ${club(f.team)} (${Math.round(teamRating(f.team))} team rating).`).concat([
          `These are projections from the rosters, not a record. Every division starts level.`,
        ]),
        authorId: 'jonah',
        season: league.seasonYear, seasonIndex: league.seasonIndex, week: 0, phase: 'preseason',
        teams: favourites.map((f) => f.team.id),
        image: { kind: 'network' },
        tags: ['season', 'preseason', 'analysis'],
      });
    }
  }
}

/* ============================================================
   SPORTSCENTER LIVE — THE WEEKLY SHOW
   ============================================================ */

function saidBy(authorId, text) {
  return { speaker: authorId, text };
}

function storyAnalystLines(league, article) {
  const lines = [];
  const team = article.teams?.[0] ? league.teams[article.teams[0]] : null;
  const playerId = article.players?.[0];
  const found = playerId ? findPlayer(league, playerId) : null;
  const player = found?.player ?? null;
  if (!team || !article) return lines;
  if ((article.tags ?? []).includes('preseason')) {
    const leaders = (article.teams ?? []).map((id) => league.teams[id]).filter(Boolean);
    const lead = leaders[0];
    if (lead) {
      const rating = Math.round(teamRating(lead));
      const qb = [...(lead.roster ?? [])].filter((p) => p.pos === 'QB')
        .sort((a, b) => (b.overall ?? 0) - (a.overall ?? 0))[0];
      const hc = lead.coaches?.HC;
      lines.push(saidBy('dana', `${club(lead)} grade ${rating} on the roster. That is a projection, not a 0-0 record.`));
      lines.push(saidBy('marcus', qb
        ? `Give me ${person(qb)} and I will take that roster over the field. Nobody has won anything yet.`
        : `Nobody has played a snap. I will take the roster with the best quarterback, and it is not close.`));
      lines.push(saidBy('ellis', hc
        ? `${person(hc)} has had a full offseason with them. Watch the protection in Week 1 before you judge the record.`
        : `Watch the lines in Week 1. The record will follow the protection.`));
    }
    return lines;
  }
  if (article.category === 'preview' || article.category === 'playoffs') {
    const game = article.game;
    if (game?.home && game?.away) {
      const home = league.teams[game.home];
      const away = league.teams[game.away];
      if (home && away) {
        const hg = home.seasonStats?.games ?? 0;
        const ag = away.seasonStats?.games ?? 0;
        const opener = hg === 0 && ag === 0;
        const fav = article.prediction ? league.teams[article.prediction.favId] : null;
        lines.push(saidBy('dana', opener
          ? `${club(away)} at ${club(home)} is a Week ${game.week} opener. The model likes ${club(fav ?? home)}; that is a projection, not a record.`
          : `${club(away)} are ${recOf(away)}, ${club(home)} are ${recOf(home)}. The model likes ${club(fav ?? home)}.`));
        lines.push(saidBy('marcus', `I am taking ${club(fav ?? home)}. The talent gap is real, even if the record is not there yet.`));
        lines.push(saidBy('ellis', `Watch the line of scrimmage. ${home.city} and ${away.city} will settle it there, not on the board.`));
        return lines;
      }
    }
  }
  if (team && article.category === 'game') {
    const wp = wpOf(team);
    const recent = recentWp(league, team);
    const stats = team.seasonStats ?? {};
    const ppg = stats.games ? stats.points / stats.games : 0;
    if (wp > 0 && recent - wp >= 0.15) {
      lines.push(saidBy('marcus', `${team.city} are rolling. I don't care what the record says, nobody wants to play them right now.`));
      lines.push(saidBy('dana', `Slow down. It's a handful of games and the schedule has been kind. I need a month of this before I move them up.`));
    } else if (ppp(ppg) && ppg >= 26) {
      lines.push(saidBy('dana', `${team.city} are averaging ${numStr(ppg, 1)} points a game. That's a real number, not a hot streak.`));
      lines.push(saidBy('marcus', `And they're doing it without needing to win 24-21 every week. I'm in.`));
    } else {
      lines.push(saidBy('dana', `${team.city} are ${recOf(team)} and it's been earned: ${formLine(league, team)}.`));
      lines.push(saidBy('marcus', `I still think they're a tier below the top. Beat one of the contenders and I'll change my mind.`));
    }
    lines.push(saidBy('ellis', `Watch the protection: ${team.coaches?.HC ? person(team.coaches.HC) : 'the staff'} has kept the quarterback clean, and that's why the offense is moving.`));
  } else if (player) {
    const s = player.seasonStats ?? {};
    const stat = statLine(s, player.pos);
    lines.push(saidBy('marcus', `${person(player)} is the real deal. ${stat}. Book it.`));
    lines.push(saidBy('dana', `The numbers back it up: ${stat}. The question is whether it holds when the schedule gets harder.`));
    lines.push(saidBy('ellis', `And look at how they're using him. The scheme is putting him in positions to succeed.`));
  } else if (team) {
    const gamesPlayed = (team.record?.w ?? 0) + (team.record?.l ?? 0) + (team.record?.t ?? 0);
    if (gamesPlayed === 0) {
      const rating = Math.round(teamRating(team));
      const qb = [...(team.roster ?? [])].filter((p) => p.pos === 'QB')
        .sort((a, b) => (b.overall ?? 0) - (a.overall ?? 0))[0];
      lines.push(saidBy('dana', `${team.city} have not played a game yet. The roster grades ${rating}; that is a projection, not a record.`));
      lines.push(saidBy('marcus', qb ? `Give me ${person(qb)} and I will take that roster over the field. Nobody has won anything yet.` : `Nobody has played a snap. I will take the best roster.`));
      lines.push(saidBy('ellis', `Watch the lines in Week 1 before you judge them. The record will follow the protection.`));
    } else {
      lines.push(saidBy('dana', `${team.city} are ${recOf(team)} with a ${numStr(teamRating(team), 0)} team rating. That's about where they should be.`));
      lines.push(saidBy('marcus', `I'm not buying it. They haven't beaten anybody that matters.`));
    }
  }
  return lines;
}

function ppp(v) { return typeof v === 'number' && Number.isFinite(v); }

function pickLine(league, game, analystId) {
  if (!game) return null;
  const prediction = predictGame(league, game.home, game.away);
  const home = league.teams[game.home];
  const away = league.teams[game.away];
  if (!home || !away) return null;
  const fav = prediction.homeWinProb >= 0.5 ? home : away;
  const dog = fav.id === home.id ? away : home;
  const prob = Math.max(prediction.homeWinProb, prediction.awayWinProb);
  if (analystId === 'marcus') {
    // the bold chair takes the underdog when there is a case
    if (prob < 0.68) return saidBy('marcus', `Give me ${club(dog)}. I know the model says ${numStr(prob * 100, 0)} percent, but I like the matchup.`);
    return saidBy('marcus', `${club(fav)}, and it won't be close.`);
  }
  if (analystId === 'dana') {
    return saidBy('dana', `${club(fav)}. The numbers make them a ${numStr(prob * 100, 0)} percent favourite, and I'm not overthinking it.`);
  }
  if (analystId === 'ellis') {
    if ((game?.week ?? 0) <= 1) {
      return saidBy('ellis', `I'll take ${club(fav)}. Watch the lines: neither team has taken a snap yet.`);
    }
    return saidBy('ellis', `I'll take ${club(fav)}. ${dog.city} have not blocked anybody up front lately.`);
  }
}

const SHOW_SEGMENTS = ['Opening', 'Around the league', 'Top stories', 'Best performances', 'Surprises', 'Disappointments', 'Power rankings', 'Playoff picture', 'Injury desk', 'Games to watch', 'Predictions', 'Sign-off'];

/* ---------- SportsCenter Live helpers ---------- */

function bestPlayerOf(team) {
  const roster = team?.roster ?? [];
  if (!roster.length) return null;
  const order = ['QB', 'WR', 'RB', 'TE', 'DE', 'OLB', 'CB', 'ILB', 'DT', 'FS', 'SS'];
  for (const pos of order) {
    const hit = roster.filter((p) => p.pos === pos)
      .sort((a, b) => (b.overall ?? 0) - (a.overall ?? 0))[0];
    if (hit && (hit.overall ?? 0) >= 80) return hit;
  }
  return roster.slice().sort((a, b) => (b.overall ?? 0) - (a.overall ?? 0))[0] ?? null;
}

function studioTeamCtx(league, team, extra = {}) {
  if (!team) return null;
  const inPreseason = league.phase === 'preseason';
  const recordFor = (t) => (inPreseason && hasPreseasonGames(t) ? preRecOf(t) : recOf(t));
  const hc = team.coaches?.HC;
  const player = bestPlayerOf(team);
  const nextGame = nextGameAfter(league, team.id, league.week ?? 0);
  let opp = nextGame ? league.teams[nextGame.home === team.id ? nextGame.away : nextGame.home] : null;
  if (!opp) {
    const div = divisionTeams(league, team.conf, team.div).filter((t) => t && t.id !== team.id);
    opp = div[0] ?? leagueTeams(league).find((t) => t.id !== team.id) ?? null;
  }
  const stats = team.seasonStats ?? {};
  const games = stats.games ?? Math.max(1, (team.record?.w ?? 0) + (team.record?.l ?? 0) + (team.record?.t ?? 0));
  const oppStats = opp?.seasonStats ?? {};
  const oppGames = oppStats.games ?? Math.max(1, (opp?.record?.w ?? 0) + (opp?.record?.l ?? 0) + (opp?.record?.t ?? 0));
  const coachName = hc ? person(hc) : `${team.city} head coach`;
  const playerName = player ? person(player) : coachName;
  const oppCoachName = opp?.coaches?.HC ? person(opp.coaches.HC) : (opp ? `${opp.city} head coach` : 'the opposing staff');
  return {
    team: club(team), teamName: club(team), city: team.city, name: team.name,
    abbr: team.abbr, record: recordFor(team), conf: team.conf, div: team.div,
    coach: coachName, coachName,
    player: playerName, playerName,
    pos: player?.pos ?? 'player',
    stat: player ? (statLine(player.seasonStats ?? {}, player.pos) || `a strong season for the ${team.name}`) : `a strong season for the ${team.name}`,
    opp: opp ? club(opp) : 'their next opponent',
    oppCity: opp?.city ?? 'their next opponent',
    oppAbbr: opp?.abbr ?? 'OPP',
    oppRecord: opp ? recordFor(opp) : '0-0',
    oppCoach: oppCoachName,
    nextOpp: opp ? club(opp) : 'their next opponent',
    week: league.week ?? 0,
    ppg: games ? numStr((stats.points ?? team.record?.pf ?? 0) / games, 1) : '0.0',
    oppPpg: opp && oppGames ? numStr((oppStats.points ?? opp.record?.pf ?? 0) / oppGames, 1) : '0.0',
    ypg: games ? numStr((stats.totalYds ?? 0) / games, 0) : '0',
    rating: Math.round(teamRating(team)),
    winPct: Math.round(wpOf(team) * 100),
    streak: Math.abs(team.record?.streak ?? 0),
    seed: '—', rank: '—', move: 0,
    ...extra,
  };
}

function studioPlayerCtx(league, line, team, extra = {}) {
  if (!line || !team) return null;
  const rosterPlayer = (team.roster ?? []).find((p) => p.id === line.id);
  const found = rosterPlayer ?? findPlayer(league, line.id)?.player ?? null;
  const name = rosterPlayer ? person(rosterPlayer)
    : (line.name && line.name !== 'Unknown' ? String(line.name)
      : (found ? person(found) : `${line.firstName ?? ''} ${line.lastName ?? ''}`.trim()));
  if (!name || name === 'Unknown' || /\bA player\b/.test(name)) return null;
  return studioTeamCtx(league, team, {
    player: name,
    playerName: name,
    pos: line.pos ?? found?.pos ?? 'player',
    stat: statLine(line, line.pos ?? found?.pos ?? '') || 'a strong game',
    playerStat: statLine(line, line.pos ?? found?.pos ?? '') || 'a strong game',
    ...extra,
  });
}

function pickStudioLine(rng, bank, ctx, used) {
  const list = STUDIO[bank];
  if (!Array.isArray(list) || !list.length) return '';
  for (let tries = 0; tries < Math.min(list.length, 18); tries++) {
    const idx = rng.i(0, list.length - 1);
    const key = `${bank}:${idx}`;
    if (used.has(key)) continue;
    const text = fillLine(list[idx], ctx);
    if (!text || /\{[a-zA-Z]+\}/.test(text)) continue;
    used.add(key);
    return text;
  }
  // pool exhausted for this episode: allow the least recently used pool again
  for (let idx = 0; idx < list.length; idx++) {
    const text = fillLine(list[idx], ctx);
    if (text && !/\{[a-zA-Z]+\}/.test(text)) return text;
  }
  return '';
}

function projectedWinsFor(team) {
  const rating = teamRating(team);
  return clamp(Math.round(2 + (rating - 65) * 0.4), 1, 16);
}

function coverShow(league, opts = {}) {
  const media = mediaState(league);
  const week = opts.week ?? lastCompleteWeek(league);
  const key = `show:${league.seasonIndex}:${week}`;
  if (covered(league, key)) return;
  const seasonIndex = league.seasonIndex;
  const seasonArticles = media.articles.filter((a) => a.seasonIndex === seasonIndex && a.week === week && a.category !== 'show');
  const top = seasonArticles.slice().sort((a, b) => levelRank(b.level) - levelRank(a.level) || b.publishedAt - a.publishedAt).slice(0, 4);
  const power = media.power.find((p) => p.seasonIndex === seasonIndex && p.week === week)
    ?? media.power.find((p) => p.seasonIndex === seasonIndex);
  const games = (league.schedule ?? []).filter((g) => g.completed && g.result && g.week === week);
  const upcoming = week === 0 ? 1 : (league.week ?? week + 1);
  const previews = media.articles.filter((a) => (a.category === 'preview' || a.category === 'playoffs')
    && a.week === upcoming && a.seasonIndex === seasonIndex && a.prediction).slice(0, 3);

  const rng = new RNG(hashSeed(`${league?.id ?? 'franchise'}:scl:${seasonIndex}:${week}`));
  const used = new Set();
  const segments = [];
  const add = (speaker, text) => { if (text) segments.push(saidBy(speaker, text)); };
  const draw = (speaker, bank, ctx) => {
    const text = pickStudioLine(rng, bank, ctx ?? {}, used);
    if (text) add(speaker, text);
    return text;
  };
  const analysts = ['dana', 'marcus', 'ellis'];
  let analystIdx = rng.i(0, analysts.length - 1);
  const nextAnalyst = () => {
    const id = analysts[analystIdx % analysts.length];
    analystIdx++;
    return id;
  };
  const safeTeamCtx = (team, extra) => studioTeamCtx(league, team, extra);

  const title = week === 0 ? `${NETWORK.show}: ${league.seasonYear} season preview` : `${NETWORK.show}: Week ${week}`;
  const dateText = week === 0 ? `${league.seasonYear} season preview` : `Week ${week} of the ${league.seasonYear} season`;

  // Opening
  draw('avery', 'opening', {});
  add('avery', week === 0
    ? `The ${league.seasonYear} season is almost here. We have 32 clubs, one trophy and a panel that cannot wait to get started.`
    : `Week ${week} is in the books. We have the results, the standout names and everything that changed in the standings.`);

  const standings = standingsOrder(league);
  const leader = standings[0] ?? null;
  const leaderCtx = leader ? safeTeamCtx(leader) : null;
  if (week === 0) {
    // Season preview from the actual preseason power board
    const board = power?.rankings ?? [];
    const topTeam = board[0] ? league.teams[board[0].teamId] : leader;
    if (topTeam) {
      const ctx = safeTeamCtx(topTeam, { rank: 1 });
      add('avery', `The preseason power board puts ${club(topTeam)} at No. 1. ${ctx.coach} has the roster, and ${ctx.player} is the name to know.`);
      draw(nextAnalyst(), 'power', ctx);
      draw(nextAnalyst(), 'teamPraise', ctx);
      draw(nextAnalyst(), 'teamCritique', safeTeamCtx(league.teams[board[1]?.teamId] ?? standings[1] ?? topTeam, { rank: 2 }));
    }
    for (const r of board.slice(1, 5)) {
      const t = league.teams[r.teamId];
      if (!t) continue;
      const ctx = safeTeamCtx(t, { rank: r.rank, move: r.move });
      add('avery', `No. ${r.rank} on the board: ${club(t)} at ${ctx.rating} roster grade, with ${ctx.coach} on the sideline.`);
      draw(nextAnalyst(), r.rank <= 3 ? 'power' : 'teamPraise', ctx);
    }
    if (topTeam) {
      const leadArticle = media.articles.find((a) => a.seasonIndex === seasonIndex && a.week === 0 && a.category === 'league');
      if (leadArticle) {
        add('avery', `Our season preview story: ${leadArticle.headline}. ${leadArticle.dek}`);
      }
    }

    // Preseason predictions, win totals, division picks and the opening slate
    const boardTeams = board.map((r) => league.teams[r.teamId]).filter(Boolean);
    const favTeam = topTeam ?? boardTeams[0] ?? leader;
    if (favTeam) {
      const fw = projectedWinsFor(favTeam);
      const fctx = safeTeamCtx(favTeam, { rank: 1, projWins: fw, projRecord: `${fw}-${17 - fw}` });
      add('avery', 'Now for the preseason predictions. We have three exhibition games to get through, but the panel is already making its calls.');
      draw(nextAnalyst(), 'preseason', fctx);
      draw(nextAnalyst(), 'predictions', fctx);
      draw(nextAnalyst(), 'winTotals', fctx);
      draw(nextAnalyst(), 'seasonStorylines', fctx);
      draw(nextAnalyst(), 'scheduleTalk', fctx);
      for (const t of boardTeams.filter((x) => x.id !== favTeam.id).slice(0, 3)) {
        const w = projectedWinsFor(t);
        draw(nextAnalyst(), rng.b(0.5) ? 'winTotals' : 'predictions', safeTeamCtx(t, {
          projWins: w, projRecord: `${w}-${17 - w}`,
        }));
      }
      const divSeen = new Set();
      for (const r of board.slice(0, 10)) {
        const t = league.teams[r.teamId];
        if (!t) continue;
        const key = `${t.conf} ${t.div}`;
        if (divSeen.has(key)) continue;
        divSeen.add(key);
        const rival = divisionTeams(league, t.conf, t.div).find((x) => x && x.id !== t.id);
        if (!rival) continue;
        add('avery', `${t.conf} ${t.div} pick: ${club(t)} over ${club(rival)}.`);
        draw(nextAnalyst(), 'divisionPicks', safeTeamCtx(t, { opp: club(rival), oppRecord: recOf(rival) }));
        if (divSeen.size >= 3) break;
      }
      const week1 = (league.schedule ?? []).filter((g) => !g.preseason && g.week === 1 && !g.completed).slice(0, 4);
      if (week1.length) {
        add('avery', 'Opening week is on the board. The first Sunday is closer than it looks.');
        for (const g of week1.slice(0, 3)) {
          const h = league.teams[g.home];
          const a = league.teams[g.away];
          if (!h || !a) continue;
          const hw = projectedWinsFor(h);
          add('avery', `${a.fullName} at ${h.fullName}.`);
          draw(nextAnalyst(), 'openingWeek', safeTeamCtx(h, { opp: club(a), oppRecord: recOf(a) }));
          draw(nextAnalyst(), 'predictions', safeTeamCtx(h, {
            opp: club(a), oppRecord: recOf(a), projWins: hw, projRecord: `${hw}-${17 - hw}`,
          }));
        }
      }
      const awardCandidates = [];
      for (const t of (boardTeams.length ? boardTeams.slice(0, 10) : leagueTeams(league).slice(0, 10))) {
        const p = bestPlayerOf(t);
        if (p) awardCandidates.push({ p, t });
      }
      awardCandidates.sort((a, b) => (b.p.overall ?? 0) - (a.p.overall ?? 0));
      for (const x of awardCandidates.slice(0, 2)) {
        draw(nextAnalyst(), 'awardPicks', safeTeamCtx(x.t, {
          player: person(x.p), playerName: person(x.p), pos: x.p.pos,
        }));
      }
      const rookies0 = [];
      for (const t of leagueTeams(league)) {
        for (const p of t.roster ?? []) {
          if ((p.experience ?? 0) === 0) rookies0.push({ p, t });
        }
      }
      rookies0.sort((a, b) => (b.p.overall ?? 0) - (a.p.overall ?? 0));
      if (rookies0[0]) {
        const r = rookies0[0];
        draw(nextAnalyst(), 'rookieHype', safeTeamCtx(r.t, {
          player: person(r.p), playerName: person(r.p), pos: r.p.pos, college: r.p.college ?? 'college',
        }));
      }
      draw(nextAnalyst(), 'fanExpectations', fctx);
      draw(nextAnalyst(), 'powerDebate', fctx);
      draw(nextAnalyst(), 'hotTakes', fctx);
      draw(nextAnalyst(), 'coachPressure', safeTeamCtx(boardTeams[boardTeams.length - 1] ?? favTeam));
    }
  } else {
    // Early-season overreactions and predictions while the stats are thin
    if (week <= 3) {
      const played = leagueTeams(league).filter((t) => ((t.record?.w ?? 0) + (t.record?.l ?? 0) + (t.record?.t ?? 0)) > 0);
      const sortedPlayed = played.slice().sort((a, b) => wpOf(b) - wpOf(a)
        || ((b.record?.pf ?? 0) - (b.record?.pa ?? 0)) - ((a.record?.pf ?? 0) - (a.record?.pa ?? 0)));
      const hotTeam = sortedPlayed[0] ?? null;
      const coldTeam = sortedPlayed[sortedPlayed.length - 1] ?? null;
      add('avery', `It is only Week ${week}, so nobody should overreact. That said, the panel has opinions.`);
      if (hotTeam) {
        const hctx = safeTeamCtx(hotTeam);
        draw(nextAnalyst(), 'earlySeason', hctx);
        draw(nextAnalyst(), 'smallSample', hctx);
        draw(nextAnalyst(), 'hotTakes', hctx);
        draw(nextAnalyst(), 'overreactions', hctx);
        draw(nextAnalyst(), 'powerDebate', { ...hctx, rank: 1 });
      }
      if (coldTeam && coldTeam.id !== hotTeam?.id) {
        const cctx = safeTeamCtx(coldTeam);
        draw(nextAnalyst(), 'overreactions', cctx);
        draw(nextAnalyst(), 'coachPressure', cctx);
        draw(nextAnalyst(), 'qbQuestions', cctx);
        draw(nextAnalyst(), 'fanExpectations', cctx);
      }
      const nextWk = week + 1;
      const matchups = (league.schedule ?? []).filter((g) => !g.preseason && !g.completed && g.week === nextWk).slice(0, 3);
      for (const g of matchups) {
        const h = league.teams[g.home];
        const a = league.teams[g.away];
        if (!h || !a) continue;
        const hctx = safeTeamCtx(h, { opp: club(a), oppRecord: recOf(a) });
        add('avery', `${a.fullName} at ${h.fullName} is next on the board.`);
        draw(nextAnalyst(), 'openingWeek', hctx);
        draw(nextAnalyst(), 'predictions', hctx);
      }
      const earlyRookies = [];
      for (const t of leagueTeams(league)) {
        for (const p of t.roster ?? []) {
          if ((p.experience ?? 0) === 0) earlyRookies.push({ p, t });
        }
      }
      earlyRookies.sort((a, b) => (b.p.overall ?? 0) - (a.p.overall ?? 0));
      if (earlyRookies[0]) {
        const r = earlyRookies[0];
        draw(nextAnalyst(), 'rookieHype', safeTeamCtx(r.t, {
          player: person(r.p), playerName: person(r.p), pos: r.p.pos, college: r.p.college ?? 'college',
        }));
      }
      const starTeam = hotTeam ?? leader;
      if (starTeam) {
        const best = bestPlayerOf(starTeam);
        if (best) draw(nextAnalyst(), 'awardPicks', safeTeamCtx(starTeam, {
          player: person(best), playerName: person(best), pos: best.pos,
        }));
        draw(nextAnalyst(), 'scheduleTalk', safeTeamCtx(starTeam));
        draw(nextAnalyst(), 'seasonStorylines', safeTeamCtx(starTeam));
        const divRival = divisionTeams(league, starTeam.conf, starTeam.div).find((t) => t && t.id !== starTeam.id) ?? starTeam;
        draw(nextAnalyst(), 'divisionPicks', safeTeamCtx(starTeam, {
          opp: club(divRival), oppRecord: recOf(divRival),
        }));
      }
    }
    // Top stories
    if (top.length) {
      add('avery', `Our lead story: ${top[0].headline}. ${top[0].dek}`);
      for (let i = 0; i < top.length; i++) {
        const article = top[i];
        if (i > 0) add('avery', `Also this hour: ${article.headline}.`);
        const uniqueTeams = [...new Map((article.teams ?? []).map((id) => league.teams[id]).filter(Boolean).map((t) => [t.id, t])).values()];
        const firstTeam = uniqueTeams[0] ?? leader;
        const secondTeam = uniqueTeams.find((t) => t && firstTeam && t.id !== firstTeam.id) ?? null;
        const game = article.game ? (league.schedule ?? []).find((g) => g.week === article.game.week && g.home === article.game.home && g.away === article.game.away) : null;
        if (game?.result) {
          const facts = gameFacts(league, game);
          if (facts) {
            const wCtx = safeTeamCtx(facts.winner, { opp: club(facts.loser), oppAbbr: facts.loser.abbr, oppRecord: recOf(facts.loser), score: `${facts.ws}-${facts.ls}` });
            const lCtx = safeTeamCtx(facts.loser, { opp: club(facts.winner), oppAbbr: facts.winner.abbr, oppRecord: recOf(facts.winner), score: `${facts.ls}-${facts.ws}` });
            draw(nextAnalyst(), 'teamPraise', wCtx);
            if (i < 3) draw(nextAnalyst(), 'teamCritique', lCtx);
            if (article.players?.[0]) {
              const starLine = (facts.result.players ?? []).find((l) => l.id === article.players[0]);
              const starTeam = starLine ? league.teams[starLine.teamId] : facts.winner;
              const starOpp = starLine && starTeam
                ? league.teams[game.home === starTeam.id ? game.away : game.home] : null;
              const pCtx = starLine && starTeam
                ? studioPlayerCtx(league, starLine, starTeam, {
                  opp: starOpp ? club(starOpp) : club(facts.loser),
                  oppRecord: starOpp ? recOf(starOpp) : recOf(facts.loser),
                })
                : null;
              if (pCtx) draw(nextAnalyst(), 'playerPraise', pCtx);
            }
          }
        } else if (firstTeam) {
          const ctx = safeTeamCtx(firstTeam, secondTeam ? { opp: club(secondTeam), oppRecord: recOf(secondTeam) } : {});
          draw(nextAnalyst(), 'storyReact', { ...ctx, headline: article.headline });
          const p = article.players?.[0] ? findPlayer(league, article.players[0])?.player : null;
          if ((article.category === 'injury' || (article.tags ?? []).includes('injury')) && p) {
            const pTeam = league.teams[p.teamId] ?? firstTeam;
            const weeks = Math.max(1, p.injury?.weeksLeft ?? 1);
            const iCtx = safeTeamCtx(pTeam, {
              player: person(p), playerName: person(p), pos: p.pos,
              injury: p.injury?.type ?? 'injury', weeks,
              weekWord: `${weeks} week${weeks === 1 ? '' : 's'}`,
            });
            if (iCtx) draw(nextAnalyst(), 'injury', iCtx);
          } else if (p && ['feature', 'spotlight', 'history', 'awards'].includes(article.category)) {
            const pTeam = league.teams[p.teamId] ?? firstTeam;
            const pCtx = pTeam ? safeTeamCtx(pTeam, {
              player: person(p), playerName: person(p), pos: p.pos,
              stat: statLine(p.seasonStats ?? {}, p.pos) || 'a strong season',
            }) : null;
            if (pCtx) draw(nextAnalyst(), 'playerPraise', pCtx);
          } else {
            draw(nextAnalyst(), 'storyReact', { ...ctx, headline: article.headline });
          }
        }
        if (i >= 2) break;
      }
    } else {
      add('avery', `There is no bigger story from Week ${week} than the scores themselves.`);
    }

    // Best performances
    const weekLines = [];
    for (const g of games) {
      for (const line of g.result.players ?? []) {
        const team = league.teams[line.teamId];
        if (!team) continue;
        const opp = league.teams[team.id === g.home ? g.away : g.home] ?? null;
        weekLines.push({ line, team, opp, game: g });
      }
    }
    const namedPerformers = weekLines
      .map((x) => ({ ...x, name: studioPlayerCtx(league, x.line, x.team)?.player ?? null }))
      .filter((x) => x.name)
      .sort((a, b) => playerWeekScore(b.line) - playerWeekScore(a.line));
    const topPerformers = namedPerformers.slice(0, 4);
    if (topPerformers.length) {
      add('avery', `The best individual performances of Week ${week}: ${topPerformers.slice(0, 3).map((x) => `${x.name} of the ${x.team.fullName}`).join(', ')}.`);
      for (const perf of topPerformers) {
        const pCtx = studioPlayerCtx(league, perf.line, perf.team, {
          opp: perf.opp ? club(perf.opp) : 'their opponent',
          oppRecord: perf.opp ? recOf(perf.opp) : '0-0',
        });
        if (!pCtx) continue;
        add('avery', `${pCtx.player}: ${statLine(perf.line, perf.line.pos)} for the ${perf.team.city} ${perf.team.name}.`);
        draw(nextAnalyst(), rng.b(0.7) ? 'playerPraise' : 'stats', pCtx);
      }
      if (topPerformers[0]) {
        const first = topPerformers[0];
        const firstCtx = studioPlayerCtx(league, first.line, first.team, {
          opp: first.opp ? club(first.opp) : 'their opponent',
          oppRecord: first.opp ? recOf(first.opp) : '0-0',
        });
        if (firstCtx) {
          draw('marcus', 'playerPraise', firstCtx);
          draw('dana', 'stats', { ...firstCtx, stat: statLine(first.line, first.line.pos) });
        }
      }
    }

    // Surprises and disappointments
    const weekFacts = games.map((g) => gameFacts(league, g)).filter(Boolean);
    const upsets = weekFacts.filter((f) => f.upset && !f.tie).slice(0, 2);
    const biggestBlowout = weekFacts.slice().sort((a, b) => b.margin - a.margin)[0] ?? null;
    if (upsets.length) {
      add('avery', `The surprises: ${upsets.map((f) => `${f.winner.fullName} over ${f.loser.fullName}, ${f.ws}-${f.ls}`).join('; ')}.`);
      for (const f of upsets) {
        const winnerCtx = safeTeamCtx(f.winner, { opp: club(f.loser), oppRecord: recOf(f.loser) });
        const loserCtx = safeTeamCtx(f.loser, { opp: club(f.winner), oppRecord: recOf(f.winner) });
        draw(nextAnalyst(), 'teamPraise', winnerCtx);
        draw(nextAnalyst(), 'teamCritique', loserCtx);
      }
    } else if (biggestBlowout && biggestBlowout.margin >= 10) {
      const ctx = safeTeamCtx(biggestBlowout.winner, { opp: club(biggestBlowout.loser), oppRecord: recOf(biggestBlowout.loser) });
      add('avery', `The loudest result of the week: ${biggestBlowout.winner.fullName} over ${biggestBlowout.loser.fullName}, ${biggestBlowout.ws}-${biggestBlowout.ls}.`);
      draw(nextAnalyst(), 'teamPraise', ctx);
      draw(nextAnalyst(), 'teamCritique', safeTeamCtx(biggestBlowout.loser, { opp: club(biggestBlowout.winner), oppRecord: recOf(biggestBlowout.winner) }));
    }
    const worstLoss = weekFacts.filter((f) => !f.tie).sort((a, b) => b.margin - a.margin)[0] ?? null;
    if (worstLoss) {
      const ctx = safeTeamCtx(worstLoss.loser, { opp: club(worstLoss.winner), oppRecord: recOf(worstLoss.winner) });
      add('avery', `And the disappointments: ${worstLoss.loser.fullName} could not stay with ${worstLoss.winner.fullName} in a ${worstLoss.ws}-${worstLoss.ls} game.`);
      draw(nextAnalyst(), 'teamCritique', ctx);
      draw(nextAnalyst(), 'coachCritique', ctx);
    }
  }

  // Power rankings
  const powerSnap = power ?? media.power.find((p) => p.seasonIndex === seasonIndex);
  let topTeamForShow = leader;
  if (powerSnap?.rankings?.length) {
    const r0 = powerSnap.rankings[0];
    const leaderTeam = league.teams[r0.teamId];
    if (leaderTeam) topTeamForShow = leaderTeam;
    if (leaderTeam) {
      const lCtx = safeTeamCtx(leaderTeam, { rank: 1, move: r0.move ?? 0 });
      if (!week) add('avery', `Time for the preseason power rankings. ${club(leaderTeam)} open at No. 1.`);
      else add('avery', `Time for the power rankings. ${club(leaderTeam)} are No. 1 this week at ${recOf(leaderTeam)}.`);
      draw('dana', 'power', lCtx);
      draw('marcus', 'power', lCtx);
      const riser = powerSnap.rankings.slice(0, 16).sort((a, b) => (b.move ?? 0) - (a.move ?? 0))[0];
      const faller = powerSnap.rankings.slice(0, 16).sort((a, b) => (a.move ?? 0) - (b.move ?? 0))[0];
      if (riser && (riser.move ?? 0) > 0) {
        const t = league.teams[riser.teamId];
        if (t) {
          const ctx = safeTeamCtx(t, { rank: riser.rank, move: riser.move });
          add('avery', `The big mover: ${club(t)} climb ${riser.move} spot${riser.move === 1 ? '' : 's'} to No. ${riser.rank}.`);
          draw('marcus', 'power', ctx);
        }
      }
      if (faller && (faller.move ?? 0) < 0) {
        const t = league.teams[faller.teamId];
        if (t) {
          const ctx = safeTeamCtx(t, { rank: faller.rank, move: faller.move });
          add('avery', `And the fall: ${club(t)} drop ${Math.abs(faller.move)} spot${Math.abs(faller.move) === 1 ? '' : 's'} to No. ${faller.rank}.`);
          draw('ellis', 'power', ctx);
        }
      }
    }
  }

  // Playoff picture
  if (week >= 10) {
    const race = media.race ?? raceSnapshot(league);
    for (const conf of ['AFC', 'NFC']) {
      const seeds = projectedSeeds(league, conf);
      const top3 = seeds.slice(0, 3);
      if (!top3.length) continue;
      add('avery', `The ${conf} race with ${Math.max(0, REGULAR_WEEKS - week)} week${REGULAR_WEEKS - week === 1 ? '' : 's'} left: ${top3.map((s) => `${s.team.fullName} at No. ${s.seed}`).join(', ')}.`);
      for (const s of top3.slice(0, 2)) {
        const t = s.team;
        const ctx = safeTeamCtx(t, { seed: s.seed, rank: s.seed });
        draw(nextAnalyst(), 'playoff', ctx);
      }
      const bubble = seeds[6]?.team;
      if (bubble) {
        const ctx = safeTeamCtx(bubble, { seed: 7 });
        add('avery', `On the {conf} bubble: ${club(bubble)} at ${recOf(bubble)} hold the last spot.`.replace('{conf}', conf));
        draw(nextAnalyst(), 'playoff', ctx);
      }
    }
    if (race && Object.values(race).some((s) => s.clinched)) {
      const clinched = Object.entries(race).filter(([, s]) => s.clinched).map(([id]) => league.teams[id]).filter(Boolean);
      if (clinched.length) {
        add('avery', `Clinched: ${clinched.slice(0, 5).map((t) => club(t)).join(', ')}.`);
        draw('dana', 'power', safeTeamCtx(clinched[0], { rank: 1 }));
      }
    }
  }

  // Injury desk
  const hurt = [];
  for (const t of leagueTeams(league)) {
    for (const p of t.roster ?? []) {
      if (!p.injury) continue;
      hurt.push({ p, team: t });
    }
  }
  hurt.sort((a, b) => (b.p.overall ?? 0) - (a.p.overall ?? 0));
  if (hurt.length) {
    add('avery', `The injury desk: ${hurt.slice(0, 4).map((x) => `${person(x.p)} of the ${x.team.fullName}`).join(', ')} are on the report this week.`);
    for (const item of hurt.slice(0, 3)) {
      const weeks = item.p.injury.weeksLeft ?? 1;
      const ctx = safeTeamCtx(item.team, {
        player: person(item.p), playerName: person(item.p), pos: item.p.pos,
        injury: item.p.injury.type ?? item.p.injury.label ?? 'injury',
        weeks,
        weekWord: `${weeks} week${weeks === 1 ? '' : 's'}`,
      });
      draw(nextAnalyst(), 'injury', ctx);
    }
  }

  // Games to watch and predictions
  if (previews.length) {
    add('avery', `Games to watch next week.`);
    for (const p of previews) {
      const game = p.game;
      if (!game) continue;
      const home = league.teams[game.home];
      const away = league.teams[game.away];
      if (!home || !away) continue;
      add('avery', `${away.fullName} (${recOf(away)}) at ${home.fullName} (${recOf(home)}) ${game.playoff ? `in the ${game.round ?? 'playoffs'}` : `in Week ${game.week}`}.`);
      draw(nextAnalyst(), 'preview', safeTeamCtx(home, { opp: club(away), oppRecord: recOf(away) }));
      draw(nextAnalyst(), 'preview', safeTeamCtx(away, { opp: club(home), oppRecord: recOf(home) }));
    }
    add('avery', `Final predictions.`);
    for (const p of previews) {
      const game = p.game;
      if (!game) continue;
      const home = league.teams[game.home];
      const away = league.teams[game.away];
      if (!home || !away) continue;
      const prediction = predictGame(league, home.id, away.id);
      const fav = prediction.homeWinProb >= 0.5 ? home : away;
      const dog = fav.id === home.id ? away : home;
      const prob = Math.max(prediction.homeWinProb, prediction.awayWinProb);
      const picks = {
        dana: fav,
        marcus: prob < 0.68 ? dog : fav,
        ellis: fav,
      };
      for (const analyst of analysts) {
        const pick = picks[analyst];
        const other = pick.id === home.id ? away : home;
        const ctx = safeTeamCtx(pick, { opp: club(other), oppRecord: recOf(other), winProb: Math.round(prob * 100) });
        const made = draw(analyst, 'pick', ctx);
        if (!made) add(analyst, `I am taking ${club(pick)} over ${club(other)}. ${club(pick)} have the edge where it matters.`);
      }
    }
    draw('avery', 'banter', safeTeamCtx(topTeamForShow ?? homeFallback(league), { opp: club(leagueTeams(league).find((t) => t.id !== topTeamForShow?.id) ?? topTeamForShow) }));
    draw('avery', 'banter', safeTeamCtx(topTeamForShow ?? homeFallback(league), { opp: club(leagueTeams(league).find((t) => t.id !== topTeamForShow?.id) ?? topTeamForShow) }));
  }

  // Rookie watch
  const rookies = [];
  for (const t of leagueTeams(league)) {
    for (const p of t.roster ?? []) {
      if ((p.experience ?? 0) !== 0) continue;
      const s = p.seasonStats ?? {};
      if ((s.games ?? 0) < 1) continue;
      rookies.push({ p, team: t, score: playerWeekScore(s) });
    }
  }
  rookies.sort((a, b) => b.score - a.score);
  if (rookies.length) {
    const r0 = rookies[0];
    const rCtx = studioTeamCtx(league, r0.team, {
      player: person(r0.p), playerName: person(r0.p), pos: r0.p.pos,
      stat: statLine(r0.p.seasonStats ?? {}, r0.p.pos) || 'a strong start',
    });
    if (rCtx) {
      add('avery', `Rookie watch: ${person(r0.p)} of the ${r0.team.fullName} has been the best first-year player on the board.`);
      draw(nextAnalyst(), 'rookieWatch', rCtx);
      const second = rookies.find((x) => x.p.id !== r0.p.id);
      if (second) {
        const sCtx = studioTeamCtx(league, second.team, {
          player: person(second.p), playerName: person(second.p), pos: second.p.pos,
          stat: statLine(second.p.seasonStats ?? {}, second.p.pos) || 'a strong start',
        });
        if (sCtx) draw(nextAnalyst(), 'rookieWatch', sCtx);
      }
    }
  }

  // Hot seat watch
  const slumpTeams = leagueTeams(league)
    .map((t) => ({
      t, streak: t.record?.streak ?? 0, wp: wpOf(t),
      games: (t.record?.w ?? 0) + (t.record?.l ?? 0) + (t.record?.t ?? 0),
    }))
    .filter((x) => x.games >= 3 && (x.streak <= -3 || x.wp <= 0.3))
    .sort((a, b) => a.wp - b.wp || a.streak - b.streak);
  if (slumpTeams.length) {
    const h = slumpTeams[0];
    add('avery', `Hot seat watch: ${club(h.t)} are ${recOf(h.t)} and the pressure is building in ${h.t.city}.`);
    const hCtx = safeTeamCtx(h.t);
    draw(nextAnalyst(), 'hotSeat', hCtx);
    draw(nextAnalyst(), 'coachCritique', hCtx);
  }

  // Next week's marquee game: rivals and divisional matchups first
  if (week > 0) {
    const upcomingWeek = league.week ?? week + 1;
    let marquee = null;
    for (const g of league.schedule ?? []) {
      if (g.completed || g.week !== upcomingWeek) continue;
      const h = league.teams[g.home];
      const a = league.teams[g.away];
      if (!h || !a) continue;
      const rivalry = h.rivalry?.[a.id] || a.rivalry?.[h.id] ? 3 : 0;
      const division = h.conf === a.conf && h.div === a.div ? 2 : 0;
      const score = rivalry + division + Math.abs(wpOf(h) - wpOf(a)) * 2;
      if (!marquee || score > marquee.score) marquee = { g, h, a, score };
    }
    if (marquee) {
      add('avery', `Circle this one: ${marquee.a.fullName} at ${marquee.h.fullName} next week. Both clubs know what is at stake.`);
      draw(nextAnalyst(), 'rivalry', safeTeamCtx(marquee.h, { opp: club(marquee.a), oppRecord: recOf(marquee.a) }));
      draw(nextAnalyst(), 'preview', safeTeamCtx(marquee.a, { opp: club(marquee.h), oppRecord: recOf(marquee.h) }));
    }
  }

  // Best offense and best defense on the board
  if (week > 0) {
    const units = leagueTeams(league).map((t) => {
      const s = t.seasonStats ?? {};
      const gp = Math.max(1, s.games ?? ((t.record?.w ?? 0) + (t.record?.l ?? 0) + (t.record?.t ?? 0)));
      return {
        t,
        ppg: (s.points ?? t.record?.pf ?? 0) / gp,
        papg: (s.pointsAllowed ?? t.record?.pa ?? 0) / gp,
      };
    }).filter((x) => ((x.t.record?.w ?? 0) + (x.t.record?.l ?? 0) + (x.t.record?.t ?? 0)) >= 2);
    if (units.length) {
      const bestO = units.slice().sort((a, b) => b.ppg - a.ppg)[0];
      const bestD = units.slice().sort((a, b) => a.papg - b.papg)[0];
      add('avery', `Best offense on the board: ${club(bestO.t)} at ${numStr(bestO.ppg, 1)} points a game. Best defense: ${club(bestD.t)} allowing ${numStr(bestD.papg, 1)}.`);
      draw(nextAnalyst(), 'offense', safeTeamCtx(bestO.t));
      draw(nextAnalyst(), 'defense', safeTeamCtx(bestD.t));
    }
  }

  // Front office and trade chatter
  const rumorArticle = media.articles.find((a) => a.seasonIndex === seasonIndex && a.week === week && a.category === 'rumor');
  if (rumorArticle) {
    const rTeam = league.teams[(rumorArticle.teams ?? [])[0]] ?? leader;
    if (rTeam) {
      const rPlayer = rumorArticle.players?.[0] ? findPlayer(league, rumorArticle.players[0])?.player : null;
      add('avery', `Front office watch: ${rumorArticle.headline}.`);
      const rCtx = safeTeamCtx(rTeam, rPlayer ? {
        player: person(rPlayer), playerName: person(rPlayer), pos: rPlayer.pos,
        stat: statLine(rPlayer.seasonStats ?? {}, rPlayer.pos) || 'a strong season',
      } : {});
      draw(nextAnalyst(), 'tradeRumor', rCtx);
      draw(nextAnalyst(), 'frontOffice', safeTeamCtx(rTeam));
    }
  } else if (leader && week >= 5) {
    draw(nextAnalyst(), 'frontOffice', safeTeamCtx(leader));
  }

  // Awards watch late in the season
  if (week >= 8) {
    const awardCandidates = [];
    for (const t of leagueTeams(league)) {
      for (const p of t.roster ?? []) {
        const s = p.seasonStats ?? {};
        if ((s.games ?? 0) < 4) continue;
        let score = 0;
        if (p.pos === 'QB') score += (s.passYds ?? 0) * 0.04 + (s.passTD ?? 0) * 2 - (s.passInt ?? 0) * 1.5 + (s.rushYds ?? 0) * 0.02;
        else if (p.pos === 'RB' || p.pos === 'FB') score += (s.rushYds ?? 0) * 0.08 + (s.rushTD ?? 0) * 2;
        else if (p.pos === 'WR' || p.pos === 'TE') score += (s.recYds ?? 0) * 0.08 + (s.recTD ?? 0) * 2;
        else if (['DE', 'DT', 'OLB', 'ILB', 'CB', 'FS', 'SS'].includes(p.pos)) score += (s.defSacks ?? 0) * 3 + (s.ints ?? 0) * 4 + (s.tackles ?? 0) * 0.15;
        if (score > 0) awardCandidates.push({ p, t, score });
      }
    }
    awardCandidates.sort((a, b) => b.score - a.score);
    if (awardCandidates.length) {
      const first = awardCandidates[0];
      add('avery', `Awards watch: ${person(first.p)} of the ${first.t.fullName} has the strongest case right now.`);
      draw(nextAnalyst(), 'awards', safeTeamCtx(first.t, {
        player: person(first.p), playerName: person(first.p), pos: first.p.pos,
        stat: statLine(first.p.seasonStats ?? {}, first.p.pos) || 'a huge season',
      }));
      const second = awardCandidates.find((x) => x.p.id !== first.p.id);
      if (second) {
        draw(nextAnalyst(), 'awards', safeTeamCtx(second.t, {
          player: person(second.p), playerName: person(second.p), pos: second.p.pos,
          stat: statLine(second.p.seasonStats ?? {}, second.p.pos) || 'a huge season',
        }));
      }
    }
  }

  // More talking points around the league
  if (topTeamForShow) {
    const otherTeams = leagueTeams(league).filter((t) => t.id !== topTeamForShow.id);
    const rivalTeam = otherTeams[0] ?? topTeamForShow;
    draw(nextAnalyst(), 'talkingPoint', safeTeamCtx(topTeamForShow, {
      opp: club(rivalTeam), oppRecord: recOf(rivalTeam),
    }));
    draw(nextAnalyst(), 'fanView', safeTeamCtx(topTeamForShow));
    for (let i = 0; i < 2 && otherTeams.length; i++) {
      const t = rng.pick(otherTeams);
      if (!t) continue;
      const opp = leagueTeams(league).find((x) => x.id !== t.id);
      draw(nextAnalyst(), 'talkingPoint', safeTeamCtx(t, opp ? { opp: club(opp), oppRecord: recOf(opp) } : {}));
      if (i === 0) draw('avery', 'banter', safeTeamCtx(t, opp ? { opp: club(opp), oppRecord: recOf(opp) } : {}));
    }
    draw(nextAnalyst(), 'closingThoughts', safeTeamCtx(topTeamForShow));
  }

  draw('avery', 'signoff', topTeamForShow ? safeTeamCtx(topTeamForShow) : {});
  if (segments.filter((s) => s.speaker === 'avery').length < 6) {
    draw('avery', 'transition', topTeamForShow ? safeTeamCtx(topTeamForShow) : {});
  }

  const body = segments.map((s) => `${authorById(s.speaker).name}: ${s.text}`);
  const id = addArticle(league, key, {
    level: 'notable',
    category: 'show',
    headline: title,
    dek: dateText,
    body,
    authorId: 'avery',
    season: league.seasonYear, seasonIndex,
    week, phase: week === 0 ? 'preseason' : league.phase,
    teams: (top[0]?.teams ?? (topTeamForShow ? [topTeamForShow.id] : [])).slice(0, 4),
    players: [],
    image: { kind: 'network' },
    tags: ['show'],
  });

  media.shows.unshift({
    id, key,
    season: league.seasonYear, seasonIndex,
    week, title, dateText,
    segments, articleId: id,
    topics: top.map((a) => a.id),
  });
  media.shows = media.shows.slice(0, MAX_SHOWS);
  media.lastShowWeek = week;
  return id;
}

function homeFallback(league) {
  return league.teams?.[league.playerTeamId] ?? leagueTeams(league)[0] ?? null;
}

/* ============================================================
   WEEKLY ANALYSIS AND ROOKIE WATCH
   ============================================================ */

function coverWeeklyAnalysis(league) {
  const week = lastCompleteWeek(league);
  if (!week) return;
  const key = `wa:${league.seasonIndex}:${week}`;
  if (covered(league, key)) return;
  const games = (league.schedule ?? []).filter((g) => !g.playoff && g.completed && g.result && g.week === week);
  if (!games.length) return;
  const facts = games.map((g) => gameFacts(league, g)).filter(Boolean);
  if (!facts.length) return;

  const byMargin = facts.slice().sort((a, b) => b.margin - a.margin);
  const best = byMargin[0];
  const closest = byMargin[byMargin.length - 1];
  const shootout = facts.slice().sort((a, b) => b.total - a.total)[0];
  const grind = facts.slice().sort((a, b) => a.total - b.total)[0];
  const upset = facts.find((f) => f.upset && !f.tie) ?? null;
  const leader = standingsOrder(league)[0];

  const body = [];
  body.push(`Week ${week}: ${plural(facts.length, 'game')}. The biggest blowout was ${club(best.winner)} over ${club(best.loser)}, ${best.ws}-${best.ls}.`);
  if (closest.tie) {
    body.push(`The closest was a ${closest.hs}-${closest.as} tie between ${club(closest.home)} and ${club(closest.away)}.`);
  } else {
    body.push(`The closest was ${club(closest.winner)} edging ${club(closest.loser)}, ${closest.ws}-${closest.ls}.`);
  }
  body.push(`The shootout: ${club(shootout.winner)} and ${club(shootout.loser)} combined for ${shootout.total} points. The defensive game: ${club(grind.winner)} and ${club(grind.loser)} combined for ${grind.total}.`);
  if (upset) body.push(`The upset: ${club(upset.winner)} over ${club(upset.loser)}, ${upset.ws}-${upset.ls}.`);
  body.push(`After ${plural(facts.length, 'result')} more, ${club(leader)} lead the league at ${recOf(leader)}.`);

  addArticle(league, key, {
    level: week >= 12 ? 'major' : 'notable',
    category: 'analysis',
    headline: `What we learned in Week ${week}: ${club(best.winner)} make the loudest statement`,
    dek: `Blowouts, a shootout and a defensive grind: the Week ${week} takeaways.`,
    body,
    authorId: 'dana',
    season: league.seasonYear, seasonIndex: league.seasonIndex,
    week, phase: 'regular',
    teams: [best.winner.id, best.loser.id, closest.winner.id, closest.loser.id],
    players: [best.result.mvp?.id, upset?.result.mvp?.id].filter(Boolean),
    image: { kind: 'team', teamId: best.winner.id },
    tags: ['analysis'],
  });
}

function coverRookieWatch(league) {
  const week = lastCompleteWeek(league);
  if (week < 2) return;
  const key = `rw:${league.seasonIndex}:${week}`;
  if (covered(league, key)) return;

  const rookies = [];
  for (const team of leagueTeams(league)) {
    for (const p of team.roster ?? []) {
      if ((p.experience ?? 1) !== 0) continue;
      const s = p.seasonStats;
      if (!s || !s.games) continue;
      const score = (s.passYds ?? 0) + (s.passTD ?? 0) * 20 + (s.passInt ?? 0) * -14
        + (s.rushYds ?? 0) + (s.rushTD ?? 0) * 20
        + (s.recYds ?? 0) + (s.recTD ?? 0) * 20
        + (s.defSacks ?? 0) * 10 + (s.ints ?? 0) * 15 + (s.tackles ?? 0) * 0.3;
      rookies.push({ p, team, score });
    }
  }
  if (rookies.length < 2) return;
  const top = rookies.sort((a, b) => b.score - a.score).slice(0, 3);
  const body = top.map((x) => `${person(x.p)} (${x.team.abbr}, ${x.p.pos}): ${statLine(x.p.seasonStats, x.p.pos)}.`);
  body.push(`One rookie class, one week at a time. The rookie watch weighs actual production, not where they were drafted.`);

  addArticle(league, key, {
    level: week >= 10 ? 'notable' : 'minor',
    category: 'spotlight',
    headline: `Rookie watch after Week ${week}: ${person(top[0].p)} leads the class`,
    dek: `${top[0].p.pos} ${person(top[0].p)} of the ${top[0].team.abbr} has the best rookie season so far.`,
    body,
    authorId: 'grace',
    season: league.seasonYear, seasonIndex: league.seasonIndex,
    week, phase: 'regular',
    teams: [...new Set(top.map((x) => x.team.id))],
    players: top.map((x) => x.p.id),
    image: { kind: 'player', playerId: top[0].p.id },
    tags: ['rookie', 'analysis'],
  });
}

/* ============================================================
   EXTRA WEEKLY COVERAGE — film, notebook, debate, features,
   mailbag, scouting, rivalry week and the injury report
   ============================================================ */

function teamOffenseForWeek(league, week) {
  let best = null;
  for (const g of league.schedule ?? []) {
    if (!g.completed || !g.result || g.week !== week) continue;
    for (const id of [g.home, g.away]) {
      const team = league.teams[id];
      const stats = g.result.stats?.[id];
      if (!team || !stats) continue;
      const total = stats.totalYds ?? 0;
      if (!best || total > best.total) best = { team, total, stats, game: g };
    }
  }
  return best;
}

function teamDefenseForWeek(league, week) {
  let best = null;
  for (const g of league.schedule ?? []) {
    if (!g.completed || !g.result || g.week !== week) continue;
    for (const id of [g.home, g.away]) {
      const team = league.teams[id];
      const oppId = id === g.home ? g.away : g.home;
      const oppStats = g.result.stats?.[oppId];
      if (!team || !oppStats) continue;
      const allowed = oppStats.totalYds ?? 0;
      if (!best || allowed < best.allowed) best = { team, allowed, stats: oppStats, game: g, oppId };
    }
  }
  return best;
}

function coverFilmRoom(league) {
  const week = lastCompleteWeek(league);
  if (week < 1) return;
  const key = `film:${league.seasonIndex}:${week}`;
  if (covered(league, key)) return;
  const off = teamOffenseForWeek(league, week);
  const def = teamDefenseForWeek(league, week);
  if (!off && !def) return;
  const body = [];
  if (off) {
    const { team, game, stats } = off;
    const opp = league.teams[team.id === game.home ? game.away : game.home];
    const coach = team.coaches?.HC;
    const star = (game.result.players ?? []).filter((l) => l.teamId === team.id)
      .sort((a, b) => playerWeekScore(b) - playerWeekScore(a))[0];
    const starPlayer = star ? ((team.roster ?? []).find((p) => p.id === star.id) ?? findPlayer(league, star.id)?.player ?? null) : null;
    const starName = starPlayer ? person(starPlayer) : (star?.name ?? person(bestPlayerOf(team)));
    body.push(`ESPN's Film Room opens with ${club(team)} and the ${stats.totalYds ?? 0}-yard performance against ${club(opp)} in Week ${week}. ${coach ? person(coach) : 'The staff'} called a game that kept ${club(opp)} guessing, and the execution turned it into ${stats.firstDowns ?? 0} first downs.`);
    body.push(`${starName} was the engine of the ${team.name} plan with ${statLine(star ?? {}, star?.pos ?? '') || 'a standout performance'}. The tape shows ${club(team)} winning the line of scrimmage and creating clean pockets and running lanes on the same possessions. ${club(opp)} never found a consistent answer after the opening quarter.`);
  } else {
    body.push(`ESPN's Film Room looks at the Week ${week} tape and the defenses that controlled the line of scrimmage.`);
  }
  if (def) {
    const { team, game, allowed } = def;
    const opp = league.teams[def.oppId];
    const defenders = (game.result.players ?? []).filter((l) => l.teamId === team.id
      && ['DE', 'DT', 'OLB', 'ILB', 'CB', 'FS', 'SS'].includes(l.pos))
      .sort((a, b) => (b.defSacks ?? 0) * 8 + (b.ints ?? 0) * 10 + (b.tackles ?? 0) * 0.4
        - ((a.defSacks ?? 0) * 8 + (a.ints ?? 0) * 10 + (a.tackles ?? 0) * 0.4));
    const topDef = defenders[0];
    const defPlayer = topDef ? ((team.roster ?? []).find((p) => p.id === topDef.id) ?? findPlayer(league, topDef.id)?.player ?? null) : null;
    const defName = defPlayer ? person(defPlayer) : (topDef?.name ?? person(bestPlayerOf(team)));
    const dc = team.coaches?.DC ?? team.coaches?.HC;
    body.push(`On the other side of the tape, ${club(team)} held ${club(opp)} to ${allowed} yards in the same week. ${dc ? person(dc) : 'The defensive staff'} mixed fronts and coverages well enough to take away the easy throws, and ${defName} finished as the standout defender.`);
    body.push(`That is the formula ${club(team)} will try to carry forward: win the line, tackle in space and let the offense play with a short field. ${coachLine(team)} The next test comes against ${nextOpponentName(league, team)}.`);
  } else {
    body.push(`The defensive tape across the league shows the same lesson: pressure without discipline gives up explosive plays, and the best units in Week ${week} stayed gap-sound.`);
  }
  if (body.length < 4) {
    const teams = [off?.team, def?.team].filter(Boolean);
    for (const t of teams.slice(0, 2)) {
      const next = nextOpponentName(league, t);
      body.push(`${club(t)} are ${recOf(t)} with ${next} next on the schedule. ${coachLine(t)}`);
    }
  }
  const focusTeam = def?.team ?? off?.team;
  addArticle(league, key, {
    level: 'notable', category: 'film',
    headline: off ? `Film Room: how ${club(off.team)} sliced up ${club(league.teams[off.team.id === off.game.home ? off.game.away : off.game.home])}` : `Film Room: the Week ${week} tape`,
    dek: `The X's and O's behind the biggest yards of Week ${week}.`,
    body: body.slice(0, 4),
    authorId: 'ellis',
    season: league.seasonYear, seasonIndex: league.seasonIndex,
    week, phase: 'regular',
    teams: [focusTeam?.id, off?.team?.id, def?.team?.id].filter(Boolean),
    players: [],
    image: { kind: 'team', teamId: focusTeam?.id },
    tags: ['film', 'analysis'],
  });
}

function coverNotebook(league) {
  const week = lastCompleteWeek(league);
  if (week < 1) return;
  const key = `nb:${league.seasonIndex}:${week}`;
  if (covered(league, key)) return;
  const facts = (league.schedule ?? []).filter((g) => g.completed && g.result && g.week === week)
    .map((g) => gameFacts(league, g)).filter(Boolean);
  if (!facts.length) return;
  const order = standingsOrder(league);
  const top = order[0];
  const bottom = order[order.length - 1];
  const best = facts.slice().sort((a, b) => b.margin - a.margin)[0];
  const closest = facts.slice().sort((a, b) => a.margin - b.margin)[0];
  const topScorer = facts.slice().sort((a, b) => b.total - a.total)[0];
  const body = [];
  body.push(`ESPN's Week ${week} notebook starts at the top of the table. ${club(top)} are ${recOf(top)}, and ${club(bottom)} sit at ${recOf(bottom)}. ${top.coaches?.HC ? person(top.coaches.HC) : 'The staff'} has the leaders playing clean football, while ${bottom.coaches?.HC ? person(bottom.coaches.HC) : 'the staff at the bottom'} are still searching for answers.`);
  body.push(`The loudest result of the week was ${club(best.winner)} over ${club(best.loser)}, ${best.ws}-${best.ls}. The closest was ${closest.tie ? `${club(closest.home)} and ${club(closest.away)} tying ${closest.hs}-${closest.as}` : `${club(closest.winner)} edging ${club(closest.loser)}, ${closest.ws}-${closest.ls}`}. The highest-scoring game belonged to ${club(topScorer.winner)} and ${club(topScorer.loser)}, who combined for ${topScorer.total} points.`);
  const weekLines = weekPlayerLines(league, week);
  const names = weekLines.map((x) => {
    const rosterP = (x.team?.roster ?? []).find((p) => p.id === x.line.id) ?? findPlayer(league, x.line.id)?.player ?? null;
    const name = rosterP ? person(rosterP) : (x.line.name && x.line.name !== 'Unknown' ? x.line.name : '');
    return { ...x, name };
  }).filter((x) => x.name && x.team).sort((a, b) => playerWeekScore(b.line) - playerWeekScore(a.line));
  if (names.length) {
    const a = names[0];
    const b = names[1];
    body.push(`${a.name} of the ${a.team.fullName} put up ${statLine(a.line, a.line.pos)} to lead the individual chart.${b ? ` ${b.name} of the ${b.team.fullName} was right behind with ${statLine(b.line, b.line.pos)}.` : ''} Those are the kinds of weeks that change award races and playoff seeding at the same time.`);
  } else {
    body.push(`The box scores were defined by team execution rather than one star line.`);
  }
  const news = (league.news ?? []).filter((n) => n?.season === league.seasonYear && n.week === week).slice(0, 3);
  if (news.length) {
    body.push(`Around the building: ${news.map((n) => n.headline).filter(Boolean).join('; ')}. The transactions desk and the training rooms will keep moving as the week goes on.`);
  } else {
    const hurt = leagueTeams(league).flatMap((t) => (t.roster ?? []).filter((p) => p.injury).map((p) => ({ p, t })))
      .sort((a, b) => (b.p.overall ?? 0) - (a.p.overall ?? 0)).slice(0, 2);
    body.push(hurt.length
      ? `Injury watch: ${hurt.map((x) => `${person(x.p)} (${x.t.abbr})`).join(' and ')} are the names to track. Their teams will have to adjust quickly.`
      : `No new major injuries were reported around the league. The healthiest teams are the ones still climbing.`);
  }
  const headlineTeam = best.winner.id !== top.id ? best.winner
    : (closest.winner && closest.winner.id !== top.id ? closest.winner : best.loser);
  addArticle(league, key, {
    level: 'notable', category: 'notebook',
    headline: `Week ${week} notebook: ${club(top)} on top, ${club(headlineTeam)} make the loudest statement`,
    dek: `Ten things we noticed around the league in Week ${week}.`,
    body: body.slice(0, 4),
    authorId: 'jonah',
    season: league.seasonYear, seasonIndex: league.seasonIndex,
    week, phase: 'regular',
    teams: [top.id, best.winner.id, best.loser.id, closest.winner.id].filter(Boolean),
    players: names.slice(0, 2).map((x) => x.line.id),
    image: { kind: 'team', teamId: top.id },
    tags: ['notebook', 'analysis'],
  });
}

function coverDebate(league) {
  const week = lastCompleteWeek(league);
  if (week < 1) return;
  const key = `deb:${league.seasonIndex}:${week}`;
  if (covered(league, key)) return;
  const order = standingsOrder(league);
  const leader = order[0];
  const challenger = order[1] ?? order[0];
  const games = (league.schedule ?? []).filter((g) => g.completed && g.result && g.week === week);
  const facts = games.map((g) => gameFacts(league, g)).filter(Boolean);
  if (!leader || !facts.length) return;
  const rng = new RNG(hashSeed(`${league.id}:debate:${league.seasonIndex}:${week}`));
  const used = new Set();
  const ctxA = studioTeamCtx(league, leader, { opp: club(challenger) });
  const ctxB = studioTeamCtx(league, challenger, { opp: club(leader) });
  const topic = `Are ${club(leader)} the best team in football right now?`;
  const body = [];
  const said = (speaker, bank, ctx) => {
    const text = pickStudioLine(rng, bank, ctx, used);
    return text ? `${authorById(speaker).name}: ${text}` : '';
  };
  body.push(`${authorById('avery').name}: Welcome to The Debate. ${topic} ${club(leader)} are ${recOf(leader)}; ${club(challenger)} are ${recOf(challenger)}. Dana, make the case.`);
  const lines = [
    said('dana', 'power', ctxA),
    said('marcus', 'teamPraise', ctxA),
    said('ellis', 'coachPraise', ctxA),
    said('dana', 'teamCritique', ctxB),
    said('marcus', 'teamCritique', ctxA),
    said('ellis', 'teamPraise', ctxB),
    said('dana', 'playoff', ctxA),
    said('marcus', 'storyReact', { ...ctxA, headline: `${club(leader)} are ${recOf(leader)}` }),
    said('ellis', 'stats', ctxA),
  ].filter(Boolean);
  body.push(lines.slice(0, 3).join(' '));
  body.push(lines.slice(3, 6).join(' '));
  body.push(lines.slice(6, 9).join(' '));
  body.push(`${authorById('avery').name}: That is the debate. ${club(leader)} get the next chance to prove it on the field, and ${club(challenger)} will be watching the scoreboard.`);
  addArticle(league, key, {
    level: 'notable', category: 'debate',
    headline: `The Debate: are ${club(leader)} the team to beat?`,
    dek: `The SportsCenter Live panel argues over the league's top spot.`,
    body: body.filter(Boolean),
    authorId: 'avery',
    season: league.seasonYear, seasonIndex: league.seasonIndex,
    week, phase: 'regular',
    teams: [leader.id, challenger.id].filter(Boolean),
    players: [],
    image: { kind: 'team', teamId: leader.id },
    tags: ['debate', 'show'],
  });
}

function coverFeature(league) {
  const week = lastCompleteWeek(league);
  if (week < 1) return;
  const key = `feat:${league.seasonIndex}:${week}`;
  if (covered(league, key)) return;
  const all = [];
  for (const team of leagueTeams(league)) {
    for (const p of team.roster ?? []) {
      const s = p.seasonStats;
      if (!s?.games) continue;
      const score = (s.passYds ?? 0) * 0.1 + (s.passTD ?? 0) * 18
        + (s.rushYds ?? 0) * 0.14 + (s.rushTD ?? 0) * 18
        + (s.recYds ?? 0) * 0.14 + (s.recTD ?? 0) * 18
        + (s.defSacks ?? 0) * 10 + (s.ints ?? 0) * 16 + (s.tackles ?? 0) * 0.35;
      all.push({ p, team, s, score });
    }
  }
  if (!all.length) return;
  let subject = null;
  if (week % 3 === 0) {
    const rookies = all.filter((x) => (x.p.experience ?? 1) === 0).sort((a, b) => b.score - a.score);
    subject = rookies[0] ?? null;
  } else if (week % 3 === 1) {
    subject = all.filter((x) => x.p.comback).sort((a, b) => b.score - a.score)[0] ?? null;
  }
  if (!subject) subject = all.sort((a, b) => b.score - a.score)[0];
  if (!subject) return;
  const { p, team } = subject;
  const hc = team.coaches?.HC;
  const next = nextOpponentName(league, team);
  const statsLine = statLine(subject.s, p.pos);
  const body = [
    `${person(p)} has become one of the defining stories of the ${team.fullName} season. The ${p.pos} has ${statsLine || 'given the club a real lift'} through ${subject.s.games} games, and the production has changed how opponents have to defend ${team.city}.`,
    `${team.coaches?.HC ? person(hc) : 'The coaching staff'} has built a role that fits what ${person(p)} does best. The film shows a player who is playing faster and more confident every week, and the numbers back up what the eye test says about his impact on the ${team.name}.`,
    `The locker room has noticed. Teammates describe ${person(p)} as one of the hardest workers on the roster, and his rise has come while the ${team.fullName} sit at ${recOf(team)} in the standings.`,
    `${club(team)} next face ${next}. If ${person(p)} keeps producing at this rate, the conversation around the ${team.name} will keep growing and the rest of the league will have to adjust.`,
  ];
  addArticle(league, key, {
    level: 'notable', category: 'feature',
    headline: `The rise of ${person(p)} and what it means for ${club(team)}`,
    dek: `${person(p)} has ${statsLine || 'been a difference-maker'} for the ${team.fullName}.`,
    body,
    authorId: (p.experience ?? 1) === 0 ? 'grace' : 'marisol',
    season: league.seasonYear, seasonIndex: league.seasonIndex,
    week, phase: 'regular',
    teams: [team.id], players: [p.id],
    image: { kind: 'player', playerId: p.id },
    tags: ['feature', 'profile'],
  });
}

function coverMailbag(league) {
  const week = lastCompleteWeek(league);
  if (week < 2) return;
  const key = `mb:${league.seasonIndex}:${week}`;
  if (covered(league, key)) return;
  const order = standingsOrder(league);
  const top = order[0];
  const worst = order[order.length - 1];
  const scorers = awardScorers(league);
  const mvp = scorers.slice().sort((a, b) => b.value - a.value)[0];
  const body = [];
  body.push(`ESPN's mailbag is open after Week ${week}. Fans want to know who is for real, who is in trouble and who is winning the awards races. Here are the questions and the answers.`);
  body.push(`Q: Are ${club(top)} really the best team in the league? A: The record says ${recOf(top)}, and ${top.coaches?.HC ? person(top.coaches.HC) : 'their staff'} has them playing with discipline. The schedule gets harder, but right now they have earned the benefit of the doubt. Meanwhile, ${club(worst)} at ${recOf(worst)} have to fix the details before the scoreboard can change.`);
  if (mvp) {
    body.push(`Q: Who is the MVP front-runner? A: ${person(mvp.player)} of the ${mvp.team.fullName} has the strongest case right now: ${statLine(mvp.stats, mvp.player.pos)}. ${mvp.team.coaches?.HC ? person(mvp.team.coaches.HC) : 'The staff'} has built the offense around him, and the production has followed.`);
  } else {
    body.push(`Q: Who is the MVP front-runner? A: The race is still wide open because no player has separated from the field yet. The next month will decide it.`);
  }
  const seeds = ['AFC', 'NFC'].flatMap((conf) => projectedSeeds(league, conf).slice(0, 4)).filter(Boolean);
  if (seeds.length) {
    body.push(`Q: Who controls the playoff picture? A: In the AFC and NFC, the teams sitting at the top right now are ${seeds.slice(0, 4).map((s) => `${club(s.team)} (${s.record})`).join(', ')}. The clubs just outside the field are the ones to watch as the tiebreakers tighten.`);
  } else {
    body.push(`Q: Which games matter most next week? A: Every game with two teams above .500 is a chance to change the seeding. Keep an eye on the standings every Sunday night.`);
  }
  addArticle(league, key, {
    level: 'minor', category: 'mailbag',
    headline: `Mailbag: is ${club(top)} for real, and who leads the MVP race?`,
    dek: `Your questions after Week ${week}, answered by the ESPN staff.`,
    body,
    authorId: 'jonah',
    season: league.seasonYear, seasonIndex: league.seasonIndex,
    week, phase: 'regular',
    teams: [top.id, mvp?.team?.id].filter(Boolean),
    players: [mvp?.player?.id].filter(Boolean),
    image: { kind: 'team', teamId: top.id },
    tags: ['mailbag'],
  });
}

function coverScouting(league) {
  const week = lastCompleteWeek(league);
  if (week < 5) return;
  const key = `scout:${league.seasonIndex}:${week}`;
  if (covered(league, key)) return;
  const prospects = league.draft?.prospects ?? league.draftClass ?? [];
  if (!prospects.length) return;
  const ranked = prospects.slice().sort((a, b) => (a.rank ?? 999) - (b.rank ?? 999)).slice(0, 5);
  const userTeam = league.teams?.[league.playerTeamId];
  const body = [];
  body.push(`ESPN's scouting desk is tracking the ${league.seasonYear + 1} draft class. The top of the board is led by ${ranked[0] ? `${person(ranked[0])}, ${ranked[0].pos} out of ${ranked[0].college ?? 'college'}` : 'a group of prospects'} as teams begin to build their spring boards.`);
  if (ranked.length > 1) {
    body.push(`The next names to know: ${ranked.slice(1, 4).map((p) => `${person(p)} (${p.pos}, ${p.college ?? 'college'})`).join('; ')}. Scouts are still working through the tape, and the rankings will move before the draft.`);
  }
  if (userTeam) {
    const curYear = picksStartYear(league);
    const picks = (userTeam.draftPicks ?? []).filter((p) => (Number(p.year) || curYear) === curYear)
      .slice().sort((a, b) => (a.pick ?? 999) - (b.pick ?? 999));
    body.push(`${club(userTeam)} currently hold ${picks.length} pick${picks.length === 1 ? '' : 's'} in the ${curYear} draft${picks[0]?.pick ? `, starting with No. ${picks[0].pick} overall` : ''}. ${userTeam.coaches?.HC ? `${person(userTeam.coaches.HC)} and the staff` : 'The staff'} will spend the next few months stacking the board with fits for their system.`);
  } else {
    body.push(`The draft order will shift with the standings, so the board changes every week.`);
  }
  body.push(`ESPN will keep tracking the class as the college season and the draft process move forward. The one certainty is that teams picking at the top will be asked to get the evaluation right.`);
  addArticle(league, key, {
    level: 'minor', category: 'scouting',
    headline: `Scouting notebook: ${ranked[0] ? person(ranked[0]) : 'the class'} leads the draft board`,
    dek: `The names teams are scouting with the draft on the horizon.`,
    body,
    authorId: 'grace',
    season: league.seasonYear, seasonIndex: league.seasonIndex,
    week, phase: league.phase,
    teams: userTeam ? [userTeam.id] : [],
    players: ranked.slice(0, 4).map((p) => p.id),
    image: ranked[0]?.id ? { kind: 'player', playerId: ranked[0].id } : { kind: 'network' },
    tags: ['scouting', 'draft'],
  });
}

function coverRivalryWeek(league) {
  const week = lastCompleteWeek(league);
  if (week < 0) return;
  const upcoming = (league.schedule ?? []).filter((g) => !g.completed && g.week === (league.week ?? 1));
  const rivalGames = upcoming.map((g) => ({ g, rivalry: rivalryFor(league, g.home, g.away) })).filter((x) => x.rivalry);
  if (!rivalGames.length) return;
  const key = `riv:${league.seasonIndex}:${league.week ?? 1}`;
  if (covered(league, key)) return;
  const pick = rivalGames.slice().sort((a, b) => (b.rivalry.games ?? 0) - (a.rivalry.games ?? 0))[0];
  const home = league.teams[pick.g.home];
  const away = league.teams[pick.g.away];
  if (!home || !away) return;
  const aWins = (pick.rivalry.a === home.id ? pick.rivalry.aWins : pick.rivalry.bWins) ?? 0;
  const bWins = (pick.rivalry.a === home.id ? pick.rivalry.bWins : pick.rivalry.aWins) ?? 0;
  const homePlay = bestPlayerOf(home);
  const awayPlay = bestPlayerOf(away);
  const body = [
    `Rivalry week is here, and the headliner is ${club(away)} at ${club(home)}. The two clubs have met ${pick.rivalry.games ?? 0} times, with ${home.city} leading ${aWins}-${bWins}. The history matters to the fans, but the standings matter just as much in Week ${league.week}.`,
    `${club(home)} come in ${recOf(home)}${home.coaches?.HC ? ` under ${person(home.coaches.HC)}` : ''}; ${club(away)} are ${recOf(away)}${away.coaches?.HC ? ` with ${person(away.coaches.HC)} in charge` : ''}. ${homePlay ? person(homePlay) : 'The home side'} and ${awayPlay ? person(awayPlay) : 'the visitors'} are the players the defenses will have to locate on every snap.`,
    `${home.city} will lean on their crowd and their front seven. ${away.city} have to handle the noise and avoid the slow start that has hurt them on the road this season.`,
    `The winner gets more than bragging rights: this is a game that will shape the division race and the playoff picture. ${nextOpponentName(league, home)} is next for ${home.name}; ${nextOpponentName(league, away)} waits for ${away.name}.`,
  ];
  addArticle(league, key, {
    level: 'major', category: 'rivalry',
    headline: `Rivalry week: ${home.city} and ${away.city} renew a ${pick.rivalry.games ?? 0}-game series`,
    dek: `${club(away)} (${recOf(away)}) at ${club(home)} (${recOf(home)}), with the series at ${aWins}-${bWins}.`,
    body,
    authorId: beatWriterFor(home).id,
    season: league.seasonYear, seasonIndex: league.seasonIndex,
    week: league.week ?? 1, phase: 'regular',
    teams: [home.id, away.id],
    players: [homePlay?.id, awayPlay?.id].filter(Boolean),
    image: { kind: 'team', teamId: home.id },
    tags: ['rivalry'],
  });
}

function coverInjuryReport(league) {
  const week = lastCompleteWeek(league);
  if (week < 1) return;
  const key = `inj:${league.seasonIndex}:${week}`;
  if (covered(league, key)) return;
  const list = [];
  for (const team of leagueTeams(league)) {
    for (const p of team.roster ?? []) {
      if (!p.injury) continue;
      list.push({ p, team, weeks: Math.max(1, p.injury.weeksLeft ?? 1) });
    }
  }
  if (!list.length) return;
  list.sort((a, b) => b.weeks - a.weeks || (b.p.overall ?? 0) - (a.p.overall ?? 0));
  const top = list.slice(0, 6);
  const body = [];
  body.push(`The Week ${week} injury report around the league is led by ${top[0] ? `${person(top[0].p)} of the ${top[0].team.fullName}` : 'several key players'}. ${top[0] ? `${top[0].p.pos} ${person(top[0].p)} is expected to miss ${top[0].weeks} week${top[0].weeks === 1 ? '' : 's'} with a ${top[0].p.injury.type ?? 'injury'}.` : ''}`);
  const groups = top.slice(0, 6).map((x) => `${person(x.p)} (${x.team.abbr}, ${x.p.injury?.type ?? 'injury'}, ${x.weeks} week${x.weeks === 1 ? '' : 's'})`);
  body.push(`Others on the report: ${groups.slice(1).join('; ') || 'the rest of the league is relatively healthy'}. Teams will update their statuses through the week.`);
  const byTeam = top.slice(0, 3).map((x) => `${x.team.coaches?.HC ? person(x.team.coaches.HC) : 'The staff'} has to adjust the ${x.team.name} lineup with ${person(x.p)} out. ${x.team.fullName} are ${recOf(x.team)} and need the next player up to be ready.`);
  if (byTeam.length) body.push(byTeam.join(' '));
  body.push(`The medical staffs will be cautious with every one of these players. The next week of practice will tell us who can go and who needs more time.`);
  addArticle(league, key, {
    level: top[0]?.weeks >= 3 ? 'notable' : 'minor', category: 'injury',
    headline: `Injury report: ${top[0] ? `${person(top[0].p)} headlines the Week ${week} list` : `Week ${week} injury list`}`,
    dek: `${list.length} players around the league are on the injury report.`,
    body: body.slice(0, 4),
    authorId: 'ben',
    season: league.seasonYear, seasonIndex: league.seasonIndex,
    week, phase: 'regular',
    teams: top.slice(0, 4).map((x) => x.team.id),
    players: top.map((x) => x.p.id),
    image: top[0] ? { kind: 'player', playerId: top[0].p.id } : { kind: 'network' },
    tags: ['injury'],
  });
}

/* ============================================================
   PRESS ROOM → ESPN
   ============================================================
   Finished press conferences and interviews file their story
   here. The press engine writes the headline, dek and quotes;
   this only publishes them to the network archive.
   ============================================================ */

function coverPress(league) {
  const entries = league?.press?.entries ?? [];
  if (!entries.length) return;
  const finished = entries
    .filter((e) => e?.status === 'completed' && e.story && !e.mediaDone)
    .sort((a, b) => (a.completedAt ?? 0) - (b.completedAt ?? 0));
  for (const entry of finished) {
    try {
      const key = `press:${entry.key ?? entry.id}`;
      const story = entry.story;
      const ctx = entry.context ?? {};
      const teams = [entry.teamId, ctx.oppId, ctx.otherId, ctx.nextOppId].filter(Boolean);
      const players = [
        entry.subject?.kind === 'player' ? entry.subject.id : null,
        ctx.playerId, ctx.starId, ctx.injuredId, ctx.hcId,
        ...(ctx.focusIds ?? []),
      ].filter(Boolean);
      const id = addArticle(league, key, {
        level: entry.level ?? 'notable',
        category: 'press',
        headline: story.headline,
        dek: story.dek,
        body: story.body ?? [],
        authorId: entry.leadReporterId ?? 'priya',
        season: entry.season,
        seasonIndex: entry.seasonIndex,
        week: entry.week,
        phase: entry.phase,
        teams: [...new Set(teams)],
        players: [...new Set(players)],
        game: entry.game ?? null,
        image: { kind: 'team', teamId: entry.teamId },
        tags: ['press', entry.kind],
      });
      entry.mediaDone = true;
      entry.articleId = id;
    } catch (err) {
      console.error('press story failed', entry?.key ?? entry?.id, err);
      entry.mediaDone = true;
    }
  }
}

/* ============================================================
   EXTRA COLUMNS — the expanded article desk
   ============================================================
   Every type in articleTypes.js is built here from the league
   itself: team stats, player season lines, standings, the draft
   board and the schedule. Each column has its own cadence and
   key, so it is published once and never duplicated. */

function teamGamesPlayed(team) {
  const s = team?.seasonStats ?? {};
  const played = (team?.record?.w ?? 0) + (team?.record?.l ?? 0) + (team?.record?.t ?? 0);
  return Math.max(1, s.games ?? played);
}

function teamMetricValue(team, metric) {
  const s = team?.seasonStats ?? {};
  const rec = team?.record ?? {};
  const gp = teamGamesPlayed(team);
  switch (metric) {
    case 'ppg': return (s.points ?? rec.pf ?? 0) / gp;
    case 'papg': return (rec.pa ?? s.pointsAllowed ?? 0) / gp;
    case 'ypg': return (s.totalYds ?? 0) / gp;
    case 'passYpg': return (s.passYds ?? 0) / gp;
    case 'rushYpg': return (s.rushYds ?? 0) / gp;
    case 'passTd': return s.passTD ?? 0;
    case 'rushTd': return s.rushTD ?? 0;
    case 'passAtt': return s.passAtt ?? 0;
    case 'rushAtt': return s.rushAtt ?? 0;
    case 'takeaways': return s.takeaways ?? 0;
    case 'giveaways': return s.giveaways ?? 0;
    case 'turnoverDiff': return (s.takeaways ?? 0) - (s.giveaways ?? 0);
    case 'sacks': return s.sacks ?? 0;
    case 'thirdDownPct': return (s.thirdDownAtt ?? 0) ? ((s.thirdDownConv ?? 0) / s.thirdDownAtt) * 100 : 0;
    case 'redZonePct': return (s.redZoneAtt ?? 0) ? ((s.redZoneTD ?? 0) / s.redZoneAtt) * 100 : 0;
    case 'redZoneAtt': return s.redZoneAtt ?? 0;
    case 'penalties': return s.penalties ?? 0;
    case 'penaltyYds': return s.penaltyYds ?? 0;
    case 'plays': return (s.plays ?? 0) / gp;
    case 'passRate': return (s.plays ?? 0) ? ((s.passPlays ?? 0) / s.plays) * 100 : 0;
    case 'rushRate': return (s.plays ?? 0) ? ((s.rushPlays ?? 0) / s.plays) * 100 : 0;
    case 'pointsPerPlay': return (s.plays ?? 0) ? (s.points ?? 0) / s.plays : 0;
    case 'firstDowns': return (s.firstDowns ?? 0) / gp;
    case 'timeOfPossession': return (s.timeOfPossession ?? 0) / gp;
    case 'fgPct': return (s.fgAtt ?? 0) ? ((s.fgMade ?? 0) / s.fgAtt) * 100 : 0;
    case 'puntAvg': return (s.punts ?? 0) ? ((s.puntYds ?? 0) / (s.punts ?? 0)) : 0;
    default: return null;
  }
}

function fmtTeamMetric(metric, v) {
  if (['thirdDownPct', 'redZonePct', 'passRate', 'rushRate', 'fgPct'].includes(metric)) return `${numStr(v, 1)}%`;
  if (metric === 'timeOfPossession') return `${numStr(v / 60, 1)} min`;
  if (metric === 'turnoverDiff') return `${v > 0 ? '+' : ''}${numStr(v, 0)}`;
  if (['ppg', 'papg', 'ypg', 'passYpg', 'rushYpg', 'plays', 'firstDowns', 'pointsPerPlay', 'puntAvg'].includes(metric)) {
    return numStr(v, 1);
  }
  return numStr(v, 0);
}

function posGroupMatches(pos, group) {
  if (!group || group === 'ALL') return true;
  if (group === 'DEF') return ['DE', 'DT', 'OLB', 'ILB', 'CB', 'FS', 'SS'].includes(pos);
  if (group === 'SKILL') return ['QB', 'RB', 'FB', 'WR', 'TE'].includes(pos);
  if (group === 'RB') return pos === 'RB' || pos === 'FB';
  if (group === 'OL') return ['LT', 'LG', 'C', 'RG', 'RT'].includes(pos);
  if (group === 'DL') return ['DE', 'DT'].includes(pos);
  if (group === 'LB') return ['OLB', 'ILB'].includes(pos);
  if (group === 'DB') return ['CB', 'FS', 'SS'].includes(pos);
  if (group === 'ST') return ['K', 'P', 'LS'].includes(pos);
  return pos === group;
}

function groupPositions(group) {
  if (group === 'ALL') return null;
  if (group === 'SKILL') return ['QB', 'RB', 'FB', 'WR', 'TE'];
  if (group === 'ST') return ['K', 'P', 'LS'];
  if (group === 'RB') return ['RB', 'FB'];
  if (group === 'OL') return ['LT', 'LG', 'C', 'RG', 'RT'];
  if (group === 'DL') return ['DE', 'DT'];
  if (group === 'LB') return ['OLB', 'ILB'];
  if (group === 'DB') return ['CB', 'FS', 'SS'];
  return [group];
}

function gamesPlayedByTeam(team) {
  return (team?.record?.w ?? 0) + (team?.record?.l ?? 0) + (team?.record?.t ?? 0);
}

function bestTeamByRecord(teams, worst = false) {
  return teams
    .filter((t) => gamesPlayedByTeam(t) >= 2)
    .slice()
    .sort((a, b) => (worst ? wpOf(a) - wpOf(b) : wpOf(b) - wpOf(a))
      || (worst ? (a.record?.pf - a.record?.pa) - (b.record?.pf - b.record?.pa)
        : (b.record?.pf - b.record?.pa) - (a.record?.pf - a.record?.pa)))[0] ?? null;
}

function conferenceTable(league, conf) {
  return (conferenceTeams(league, conf) ?? [])
    .filter(Boolean)
    .slice()
    .sort((a, b) => wpOf(b) - wpOf(a)
      || ((b.record?.pf ?? 0) - (b.record?.pa ?? 0)) - ((a.record?.pf ?? 0) - (a.record?.pa ?? 0)));
}

const EXTRA_AWARD_LABELS = {
  MVP: 'Most Valuable Player', OPOY: 'Offensive Player of the Year',
  DPOY: 'Defensive Player of the Year', OROY: 'Offensive Rookie of the Year',
  DROY: 'Defensive Rookie of the Year', COY: 'Coach of the Year',
};

function awardWatchLeader(league, award) {
  const candidates = [];
  for (const t of leagueTeams(league)) {
    for (const p of t.roster ?? []) {
      const s = p.seasonStats ?? {};
      if ((s.games ?? 0) < 4) continue;
      const rookie = (p.experience ?? 0) === 0;
      let score = 0;
      if (award === 'MVP' || award === 'OPOY') {
        if (p.pos === 'QB') score = (s.passYds ?? 0) * 0.04 + (s.passTD ?? 0) * 2 - (s.passInt ?? 0) * 1.5 + (s.rushYds ?? 0) * 0.02;
        else if (p.pos === 'RB' || p.pos === 'FB') score = (s.rushYds ?? 0) * 0.08 + (s.rushTD ?? 0) * 2 + (s.recYds ?? 0) * 0.03;
        else if (p.pos === 'WR' || p.pos === 'TE') score = (s.recYds ?? 0) * 0.08 + (s.recTD ?? 0) * 2;
        if (award === 'OPOY' && p.pos === 'QB') score *= 0.6;
      } else if (award === 'DPOY') {
        score = (s.defSacks ?? 0) * 4 + (s.ints ?? 0) * 5 + (s.tackles ?? 0) * 0.25 + (s.ff ?? 0) * 3 + (s.pd ?? 0) * 1.5 + (s.defTD ?? 0) * 6;
      } else if (award === 'OROY') {
        if (!rookie) continue;
        score = (s.passYds ?? 0) * 0.04 + (s.rushYds ?? 0) * 0.08 + (s.recYds ?? 0) * 0.08 + (s.passTD ?? 0) * 2 + (s.rushTD ?? 0) * 2 + (s.recTD ?? 0) * 2;
      } else if (award === 'DROY') {
        if (!rookie) continue;
        score = (s.defSacks ?? 0) * 4 + (s.ints ?? 0) * 5 + (s.tackles ?? 0) * 0.25 + (s.ff ?? 0) * 3;
      }
      if (score > 0) candidates.push({ p, t, score, s });
    }
  }
  candidates.sort((a, b) => b.score - a.score);
  return candidates;
}

function buildExtraColumn(league, spec, week, teams) {
  const seasonIndex = league.seasonIndex;
  const teamName = (t) => club(t);

  if (spec.kind === 'teamMetric') {
    const rows = teams
      .map((t) => ({ t, v: teamMetricValue(t, spec.metric) }))
      .filter((r) => r.v != null && Number.isFinite(r.v) && gamesPlayedByTeam(r.t) >= 2);
    if (rows.length < 4) return null;
    rows.sort((a, b) => spec.order === 'low' ? a.v - b.v : b.v - a.v);
    const rank = spec.pick === 'bottom' ? rows.length - 1 : spec.pick === 'mid' ? Math.floor(rows.length / 2) : 0;
    const row = rows[rank];
    if (!row) return null;
    const team = row.t;
    const value = fmtTeamMetric(spec.metric, row.v);
    const best = bestPlayerOf(team);
    const stat = best ? statLine(best.seasonStats ?? {}, best.pos) : '';
    const opp = nextGameAfter(league, team.id, league.week ?? week);
    const oppTeam = opp ? league.teams[opp.home === team.id ? opp.away : opp.home] : null;
    const ctx = studioTeamCtx(league, team, { value, label: spec.label, rank: rank + 1 });
    const top = spec.pick === 'bottom';
    const headline = top
      ? `${spec.label}: ${teamName(team)} sit at the bottom of the league`
      : `${spec.label}: ${teamName(team)} lead the league at ${value}`;
    const body = [
      `${teamName(team)} are ${recOf(team)} and ${top ? 'bottom out' : 'set the pace'} in the league in ${spec.label.toLowerCase()} at ${value}${spec.metric === 'timeOfPossession' ? '' : ''}. ${ctx.coach} has the club playing a clear brand of football at ${ctx.ppg} points per game.`,
      best
        ? `${person(best)} has been the engine for ${teamName(team)}: ${stat}. The ${team.name} staff has built the week around getting him the ball in good spots.`
        : `It has been a group effort for ${teamName(team)}, with contributions across the roster and a coaching staff that keeps everyone involved.`,
      oppTeam
        ? `Next up is ${club(oppTeam)} (${recOf(oppTeam)}). ${ctx.coach} will want that number to hold up when the schedule gets harder.`
        : `The season is winding down, and ${teamName(team)} will be judged on whether this number holds up.`,
      `Around the league: ${rows.slice(0, 3).map((r) => `${r.t.abbr} ${fmtTeamMetric(spec.metric, r.v)}`).join(', ')}.${top ? '' : ` At the other end: ${rows[rows.length - 1]?.t?.abbr ?? '—'} ${fmtTeamMetric(spec.metric, rows[rows.length - 1]?.v ?? 0)}.`}`,
    ];
    return {
      headline, dek: `${teamName(team)} (${recOf(team)}) at ${value} in ${spec.label.toLowerCase()}.`,
      body,
      teams: [team.id],
      players: best ? [best.id] : [],
      image: { kind: 'team', teamId: team.id },
      tags: [spec.metric],
    };
  }

  if (spec.kind === 'playerMetric') {
    const pool = [];
    for (const t of teams) {
      for (const p of t.roster ?? []) {
        const s = p.seasonStats ?? {};
        if ((s.games ?? 0) < (spec.minGames ?? 1)) continue;
        if (!posGroupMatches(p.pos, spec.posGroup)) continue;
        if (spec.experience != null && (p.experience ?? 0) !== spec.experience) continue;
        if (spec.minAge != null && (p.age ?? 0) < spec.minAge) continue;
        if (spec.maxAge != null && (p.age ?? 0) > spec.maxAge) continue;
        const v = Number(s[spec.metric] ?? 0);
        if (!Number.isFinite(v) || v < (spec.minValue ?? 1)) continue;
        pool.push({ p, t, v, s });
      }
    }
    if (!pool.length) return null;
    pool.sort((a, b) => b.v - a.v);
    const top = pool[0];
    const stat = statLine(top.s, top.p.pos);
    const extra = pool.slice(1, 4).map((x) => `${person(x.p)} (${x.t.abbr}) ${numStr(x.v, 1)}`);
    const ctx = studioTeamCtx(league, top.t, {
      player: person(top.p), playerName: person(top.p), pos: top.p.pos,
      stat: stat || 'a strong season', value: numStr(top.v, 1), label: spec.label,
    });
    const headline = `${spec.label}: ${person(top.p)} of ${teamName(top.t)} sets the pace`;
    const body = [
      `${person(top.p)} has been the ${spec.label.toLowerCase()} leader around the league for ${teamName(top.t)}. ${stat ? `${stat} on the season.` : ''} The ${top.t.name} are ${recOf(top.t)} and ${ctx.coach} has leaned on him all year.`,
      `${person(top.p)} has played in ${top.s.games ?? 0} games and produced at a level that changes how opponents have to defend ${teamName(top.t)}. The numbers are not empty production; they come in games that matter.`,
      extra.length
        ? `Chasing him: ${extra.join('; ')}. The race at the top is not over yet.`
        : `The production has been unmatched so far, and the rest of the league is still looking for an answer.`,
      nextGameAfter(league, top.t.id, league.week ?? week)
        ? `${ctx.coach} and ${teamName(top.t)} next face ${ctx.opp} (${ctx.oppRecord}). Expect the game plan to run through ${person(top.p)} again.`
        : `${teamName(top.t)} will need ${person(top.p)} to keep producing as the season winds down.`,
    ];
    return {
      headline, dek: `${person(top.p)} leads the league in ${spec.label.toLowerCase()} for ${teamName(top.t)} (${recOf(top.t)}).`,
      body,
      teams: [top.t.id],
      players: pool.slice(0, 4).map((x) => x.p.id),
      image: { kind: 'player', playerId: top.p.id },
      tags: [spec.metric],
    };
  }

  if (spec.kind === 'teamGroup') {
    const positions = groupPositions(spec.group);
    const targetCount = { QB: 1, OL: 5, DL: 4, LB: 4, DB: 5, SKILL: 5, ST: 3, RB: 2, TE: 2, WR: 4, ALL: 53, DEF: 11 }[spec.group] ?? 3;
    const rows = teams
      .filter((t) => gamesPlayedByTeam(t) >= 2)
      .map((t) => {
        const list = (t.roster ?? [])
          .filter((p) => (positions ? positions.includes(p.pos) : true))
          .slice()
          .sort((a, b) => (b.overall ?? 0) - (a.overall ?? 0));
        const top = list.slice(0, Math.min(targetCount, list.length));
        const avg = top.length ? avg(top, (p) => p.overall ?? 0) : 0;
        return { t, top, avg };
      })
      .filter((r) => r.top.length && r.avg > 0)
      .sort((a, b) => b.avg - a.avg);
    if (!rows.length) return null;
    const row = rows[0];
    const team = row.t;
    const names = row.top.slice(0, 3).map((p) => `${person(p)} (${p.overall ?? '—'})`);
    const ctx = studioTeamCtx(league, team, { value: String(Math.round(row.avg)), label: spec.label });
    const headline = `${spec.label}: ${teamName(team)} have the strongest group in the league`;
    const body = [
      `${teamName(team)} top the league in our ${spec.label.toLowerCase()} rankings at ${Math.round(row.avg)} average rating. ${ctx.coach} has a group that opponents have to plan around every week.`,
      `The headliners: ${names.join(', ')}.${row.top.length > 3 ? ` And ${row.top.length - 3} more in the rotation.` : ''} The ${team.name} are ${recOf(team)} behind that talent.`,
      `Behind them in the rankings: ${rows.slice(1, 4).map((r) => `${r.t.abbr} (${Math.round(r.avg)})`).join(', ')}.`,
      nextGameAfter(league, team.id, league.week ?? week)
        ? `Next up is ${ctx.opp} (${ctx.oppRecord}). The ${spec.label.toLowerCase()} advantage will be tested right away.`
        : `The ${team.name} will lean on that group down the stretch.`,
    ];
    return {
      headline, dek: `${teamName(team)}'s ${spec.label.toLowerCase()} rank first in the league at ${Math.round(row.avg)} average rating.`,
      body,
      teams: [team.id],
      players: row.top.slice(0, 4).map((p) => p.id),
      image: { kind: 'team', teamId: team.id },
    };
  }

  if (spec.kind === 'division') {
    const divs = [...new Map(teams.map((t) => [`${t.conf}_${t.div}`, { conf: t.conf, div: t.div }])).values()]
      .sort((a, b) => `${a.conf}${a.div}`.localeCompare(`${b.conf}${b.div}`));
    if (divs.length < 2) return null;
    const slot = Number(String(spec.id).split('-').pop()) || 0;
    const div = divs[(week * 4 + slot) % divs.length];
    const list = divisionTeams(league, div.conf, div.div).filter(Boolean)
      .slice()
      .sort((a, b) => wpOf(b) - wpOf(a)
        || ((b.record?.pf ?? 0) - (b.record?.pa ?? 0)) - ((a.record?.pf ?? 0) - (a.record?.pa ?? 0)));
    if (list.length < 2) return null;
    const leader = list[0];
    const second = list[1];
    const leadPlayer = bestPlayerOf(leader);
    const ctx = studioTeamCtx(league, leader, {});
    const headline = `${div.conf} ${div.div} race: ${teamName(leader)} lead at ${recOf(leader)}`;
    const body = [
      `${teamName(leader)} sit on top of the ${div.conf} ${div.div} at ${recOf(leader)}${leader.coaches?.HC ? ` under ${person(leader.coaches.HC)}` : ''}. ${teamName(second)} are ${recOf(second)} and keeping the pressure on.`,
      `The standings: ${list.map((t) => `${t.abbr} ${recOf(t)}`).join(', ')}. Every divisional game from here is worth two in the standings.`,
      leadPlayer ? `${person(leadPlayer)} is the player the rest of the division has to stop. The ${leader.name} are ${recOf(leader)} because he keeps producing.` : `${teamName(leader)} have gotten contributions up and down the roster.`,
      nextGameAfter(league, leader.id, league.week ?? week)
        ? `Next for ${teamName(leader)}: ${ctx.opp} (${ctx.oppRecord}). The lead is only as safe as the next result.`
        : `The division race will be decided by the final weeks.`,
    ];
    return {
      headline, dek: `${div.conf} ${div.div}: ${teamName(leader)} (${recOf(leader)}) lead ${teamName(second)} (${recOf(second)}).`,
      body,
      teams: list.map((t) => t.id),
      players: leadPlayer ? [leadPlayer.id] : [],
      image: { kind: 'team', teamId: leader.id },
    };
  }

  if (spec.kind === 'conference' || spec.kind === 'standings') {
    const confs = spec.conf ? [spec.conf] : ['AFC', 'NFC'];
    const conf = confs[(week + (spec.offset ?? 0)) % confs.length];
    const table = conferenceTable(league, conf);
    if (table.length < 4) return null;
    const leader = table[0];
    const ctx = studioTeamCtx(league, leader, {});
    const headline = spec.kind === 'standings'
      ? `Standings watch: ${teamName(leader)} lead the ${conf} at ${recOf(leader)}`
      : `${conf} race: ${teamName(leader)} sit on top at ${recOf(leader)}`;
    const body = [
      `${teamName(leader)} are ${recOf(leader)} and sit at the top of the ${conf} standings${leader.coaches?.HC ? ` under ${person(leader.coaches.HC)}` : ''}. The next team chasing them is ${teamName(table[1])} at ${recOf(table[1])}.`,
      `The top six: ${table.slice(0, 6).map((t) => `${t.abbr} ${recOf(t)}`).join(', ')}.`,
      `On the outside looking in: ${table.slice(6, 10).map((t) => `${t.abbr} ${recOf(t)}`).join(', ')}. The margin for error is thin.`,
      nextGameAfter(league, leader.id, league.week ?? week)
        ? `${ctx.coach} and ${teamName(leader)} next play ${ctx.opp} (${ctx.oppRecord}). The race in the ${conf} is far from finished.`
        : `The ${conf} race will come down to the final weeks.`,
    ];
    return {
      headline, dek: `${conf} standings: ${teamName(leader)} (${recOf(leader)}) on top after Week ${week}.`,
      body,
      teams: table.slice(0, 8).map((t) => t.id),
      image: { kind: 'team', teamId: leader.id },
    };
  }

  if (spec.kind === 'wildcard' || spec.kind === 'clinch' || spec.kind === 'elimination') {
    const conf = spec.conf ?? 'AFC';
    const table = conferenceTable(league, conf);
    if (table.length < 8) return null;
    if (spec.kind === 'clinch') {
      const top = table[0];
      if (week < 11 || wpOf(top) < 0.62) return null;
      const ctx = studioTeamCtx(league, top, { seed: 1 });
      const headline = `Clinch watch: ${teamName(top)} closing in on the ${conf} bracket`;
      const body = [
        `${teamName(top)} are ${recOf(top)} and sit atop the ${conf} at ${week} weeks into the season. ${ctx.coach} has his team in position to lock up a playoff spot.`,
        `The teams still alive behind them: ${table.slice(1, 7).map((t) => `${t.abbr} ${recOf(t)}`).join(', ')}.`,
        `A win against ${ctx.opp} (${ctx.oppRecord}) would move ${teamName(top)} closer to clinching.`,
        `Nobody in ${top.city} is celebrating yet. Clinching is a step, not the finish line.`,
      ];
      return { headline, dek: `${teamName(top)} (${recOf(top)}) are in position to clinch a playoff spot.`, body, teams: [top.id], players: [bestPlayerOf(top)?.id].filter(Boolean), image: { kind: 'team', teamId: top.id } };
    }
    if (spec.kind === 'elimination') {
      const bottom = table.slice(-1)[0];
      const bubble = table[7] ?? table[6];
      if (!bottom || !bubble) return null;
      const ctx = studioTeamCtx(league, bottom, {});
      const headline = `Elimination watch: ${teamName(bottom)} running out of time in the ${conf}`;
      const body = [
        `${teamName(bottom)} are ${recOf(bottom)} and near the bottom of the ${conf} race. ${ctx.coach} knows the math: another loss or two and the door closes.`,
        `The last playoff spot in the ${conf} currently belongs to ${teamName(bubble)} at ${recOf(bubble)}.`,
        `${teamName(bottom)} next face ${ctx.opp} (${ctx.oppRecord}). This is close to a must-win.`,
        `The ${bottom.name} have to take care of their own games and hope the teams ahead of them stumble.`,
      ];
      return { headline, dek: `${teamName(bottom)} (${recOf(bottom)}) need wins to stay in the ${conf} race.`, body, teams: [bottom.id, bubble.id], players: [bestPlayerOf(bottom)?.id].filter(Boolean), image: { kind: 'team', teamId: bottom.id } };
    }
    const inTeam = table[6];
    const outTeam = table[7] ?? table[6];
    if (!inTeam || !outTeam) return null;
    const ctx = studioTeamCtx(league, inTeam, { seed: 7 });
    const headline = `Wild card race: ${teamName(inTeam)} hold the last spot in the ${conf}`;
    const body = [
      `${teamName(inTeam)} are ${recOf(inTeam)} and currently occupy the final wild-card spot in the ${conf}. ${teamName(outTeam)} are ${recOf(outTeam)} and right behind them.`,
      `The teams in the race: ${table.slice(4, 10).map((t) => `${t.abbr} ${recOf(t)}`).join(', ')}.`,
      `${ctx.coach} has ${teamName(inTeam)} in position to control their own path. The schedule ahead includes ${ctx.opp} (${ctx.oppRecord}).`,
      `Tiebreakers and point differential will matter if this stays tight. Every score around the ${conf} is worth watching.`,
    ];
    return {
      headline, dek: `${conf} wild card: ${teamName(inTeam)} (${recOf(inTeam)}) hold the last spot with ${teamName(outTeam)} (${recOf(outTeam)}) chasing.`,
      body,
      teams: table.slice(4, 10).map((t) => t.id),
      image: { kind: 'team', teamId: inTeam.id },
    };
  }

  if (spec.kind === 'tiebreak') {
    const tied = [];
    for (const conf of ['AFC', 'NFC']) {
      const table = conferenceTable(league, conf);
      for (let i = 0; i < table.length - 1; i++) {
        for (let j = i + 1; j < table.length; j++) {
          if (table[i].record?.w === table[j].record?.w && table[i].record?.l === table[j].record?.l) {
            tied.push({ conf, a: table[i], b: table[j] });
          }
        }
      }
    }
    if (!tied.length) return null;
    const pick = tied[0];
    const aD = (pick.a.record?.pf ?? 0) - (pick.a.record?.pa ?? 0);
    const bD = (pick.b.record?.pf ?? 0) - (pick.b.record?.pa ?? 0);
    const ahead = aD >= bD ? pick.a : pick.b;
    const behind = aD >= bD ? pick.b : pick.a;
    const headline = `Tiebreakers: ${teamName(pick.a)} and ${teamName(pick.b)} are dead even in the ${pick.conf}`;
    const body = [
      `${teamName(pick.a)} and ${teamName(pick.b)} are both ${recOf(pick.a)} in the ${pick.conf}. As things stand, ${teamName(ahead)} have the edge on point differential at ${aD > 0 ? '+' : ''}${aD} to ${bD > 0 ? '+' : ''}${bD}.`,
      `${teamName(ahead)} have the head-to-head and divisional tiebreakers to worry about down the stretch too. Nothing is settled in ${week >= 15 ? 'the final weeks' : 'the middle of the season'}.`,
      `The remaining schedules: ${ahead.coaches?.HC ? person(ahead.coaches.HC) : 'the staff'} and ${teamName(ahead)} will be scoreboard watching; ${behind.coaches?.HC ? person(behind.coaches.HC) : 'the staff'} and ${teamName(behind)} need to take care of their own games.`,
      `Every point counts in these races. This is why coaches hate leaving points on the board.`,
    ];
    return {
      headline, dek: `${pick.conf} tiebreaker watch: ${teamName(ahead)} lead ${teamName(behind)} on point differential.`,
      body,
      teams: [pick.a.id, pick.b.id],
      image: { kind: 'team', teamId: ahead.id },
    };
  }

  if (spec.kind === 'schedule') {
    const remaining = (team) => (league.schedule ?? []).filter((g) => !g.completed && (g.home === team.id || g.away === team.id));
    const rows = teams.map((t) => {
      const games = remaining(t);
      const opps = games.map((g) => league.teams[g.home === t.id ? g.away : g.home]).filter(Boolean);
      const avgWp = opps.length ? opps.reduce((s, o) => s + wpOf(o), 0) / opps.length : 0.5;
      return { t, games, opps, avgWp };
    }).filter((r) => r.games.length >= 2);
    if (!rows.length) return null;
    const wantEasy = String(spec.id).endsWith('-2');
    rows.sort((a, b) => wantEasy ? a.avgWp - b.avgWp : b.avgWp - a.avgWp);
    const row = rows[0];
    const team = row.t;
    const ctx = studioTeamCtx(league, team, {});
    const headline = wantEasy
      ? `Schedule watch: ${teamName(team)} have the lightest road ahead`
      : `Schedule watch: ${teamName(team)} face the toughest finish`;
    const body = [
      `${teamName(team)} are ${recOf(team)} with ${row.games.length} games left. The remaining opponents have a combined winning percentage of ${Math.round(row.avgWp * 100)}%, the ${wantEasy ? 'lowest' : 'highest'} in the league.`,
      `The path: ${row.games.slice(0, 4).map((g) => `${club(league.teams[g.home === team.id ? g.away : g.home])} (${recOf(league.teams[g.home === team.id ? g.away : g.home])})`).join(', ')}.`,
      bestPlayerOf(team) ? `${person(bestPlayerOf(team))} will have to be at his best for ${teamName(team)} to take advantage. ${ctx.coach} knows the schedule does not play the games for him.` : `${ctx.coach} will have to get his team ready week by week.`,
      `The finish in the standings will tell us whether this was a gift or a missed chance for ${teamName(team)}.`,
    ];
    return {
      headline, dek: `${teamName(team)} (${recOf(team)}) have ${row.games.length} games left and a ${Math.round(row.avgWp * 100)}% opponent winning percentage.`,
      body,
      teams: [team.id],
      players: [bestPlayerOf(team)?.id].filter(Boolean),
      image: { kind: 'team', teamId: team.id },
    };
  }

  if (spec.kind === 'streak') {
    const wantHot = spec.mode !== 'cold';
    const rows = teams
      .filter((t) => gamesPlayedByTeam(t) >= 2)
      .map((t) => ({ t, s: t.record?.streak ?? 0 }))
      .filter((x) => (wantHot ? x.s >= 2 : x.s <= -2))
      .sort((a, b) => wantHot ? b.s - a.s : a.s - b.s);
    if (!rows.length) return null;
    const row = rows[0];
    const team = row.t;
    const sAbs = Math.abs(row.s);
    const ctx = studioTeamCtx(league, team, {});
    const headline = wantHot
      ? `Momentum meter: ${teamName(team)} riding a ${sAbs}-game winning streak`
      : `Slump watch: ${teamName(team)} have lost ${sAbs} straight`;
    const body = [
      `${teamName(team)} are ${recOf(team)} and have ${wantHot ? 'won' : 'lost'} ${sAbs} straight. ${ctx.coach} has seen the ${wantHot ? 'belief' : 'frustration'} build every week in ${team.city}.`,
      bestPlayerOf(team) ? `${person(bestPlayerOf(team))} is the player who has driven the ${team.name} run: ${statLine(bestPlayerOf(team).seasonStats ?? {}, bestPlayerOf(team).pos)} on the season.` : `The ${team.name} have leaned on their depth and coaching.`,
      `${ctx.coach} has emphasized ${wantHot ? 'keeping the routine the same' : 'fixing the details in practice'}. The next game against ${ctx.opp} (${ctx.oppRecord}) will show if the message is landing.`,
      wantHot
        ? `The rest of the league has noticed. ${teamName(team)} are a team nobody wants to face right now.`
        : `${teamName(team)} need a win in the worst way. The next one against ${ctx.opp} is a chance to stop the bleeding.`,
    ];
    return {
      headline, dek: `${teamName(team)} (${recOf(team)}) have ${wantHot ? 'won' : 'lost'} ${sAbs} in a row.`,
      body,
      teams: [team.id],
      players: [bestPlayerOf(team)?.id].filter(Boolean),
      image: { kind: 'team', teamId: team.id },
      tags: ['streak'],
    };
  }

  if (spec.kind === 'matchup') {
    const upcomingWeek = Math.max(1, league.week ?? week + 1);
    let games = (league.schedule ?? []).filter((g) => !g.completed && g.week >= upcomingWeek && !g.playoff);
    if (!games.length) games = (league.schedule ?? []).filter((g) => !g.completed && !g.playoff);
    if (!games.length) return null;
    const minWeek = Math.min(...games.map((g) => g.week));
    games = games.filter((g) => g.week === minWeek);
    let best = null;
    for (const g of games) {
      const h = league.teams[g.home];
      const a = league.teams[g.away];
      if (!h || !a) continue;
      let score = 0;
      const hw = wpOf(h), aw = wpOf(a);
      switch (spec.mode) {
        case 'rivalry': score = (h.rivalry?.[a.id] || a.rivalry?.[h.id]) ? 10 : 0; break;
        case 'division': score = h.conf === a.conf && h.div === a.div ? 10 : 0; break;
        case 'close': score = -(Math.abs(hw - aw)) + (hw + aw) * 0.25; break;
        case 'trap': score = (Math.max(hw, aw) >= 0.62 && Math.min(hw, aw) <= 0.42) ? Math.abs(hw - aw) : -1; break;
        case 'primetime': score = hw + aw + (Math.max(hw, aw) >= 0.6 ? 0.5 : 0); break;
        default: score = hw + aw;
      }
      if (!best || score > best.score) best = { g, h, a, score };
    }
    if (!best) return null;
    if ((spec.mode === 'rivalry' || spec.mode === 'division' || spec.mode === 'trap') && best.score <= 0) return null;
    const { h, a, g } = best;
    const hBest = bestPlayerOf(h);
    const aBest = bestPlayerOf(a);
    const hCtx = studioTeamCtx(league, h, { opp: club(a), oppRecord: recOf(a) });
    const aCtx = studioTeamCtx(league, a, { opp: club(h), oppRecord: recOf(h) });
    const label = { rivalry: 'Rivalry watch', division: 'Division showdown', close: 'Upset alert', trap: 'Trap game', primetime: 'Primetime', top: 'Matchup breakdown' }[spec.mode] ?? 'Gameday';
    const headline = `${label}: ${club(a)} (${recOf(a)}) at ${club(h)} (${recOf(h)})`;
    const body = [
      `${club(a)} visit ${club(h)} in Week ${g.week}. ${club(h)} are ${recOf(h)}${h.coaches?.HC ? ` under ${person(h.coaches.HC)}` : ''}; ${club(a)} are ${recOf(a)}${a.coaches?.HC ? ` with ${person(a.coaches.HC)} in charge` : ''}.`,
      `${hBest ? `${person(hBest)} (${hBest.pos}, ${statLine(hBest.seasonStats ?? {}, hBest.pos) || 'a strong season'}) is the player ${club(a)} have to stop.` : `The ${h.name} offense will lean on its group up front.`} ${aBest ? `${person(aBest)} is the player ${club(h)} cannot let take over.` : `The ${a.name} defense will have to be ready for the crowd.`}`,
      spec.mode === 'close'
        ? `${club(a)} are the underdog, but the tape says this game is closer than the records suggest.`
        : `${club(h)} have the home crowd and the edge in the standings, but ${club(a)} have nothing to lose.`,
      spec.mode === 'trap'
        ? `The keys: win first down, protect the football and finish drives. ${club(h)} cannot afford to look past ${club(a)}.`
        : `This is the kind of game that shapes the standings in ${h.conf}. The next week will look different for the winner.`,
    ];
    return {
      headline, dek: `${club(a)} (${recOf(a)}) at ${club(h)} (${recOf(h)}), Week ${g.week}.`,
      body,
      teams: [h.id, a.id],
      players: [hBest?.id, aBest?.id].filter(Boolean),
      image: { kind: 'team', teamId: h.id },
      tags: [spec.mode],
    };
  }

  if (spec.kind === 'monday') {
    const games = (league.schedule ?? []).filter((g) => g.completed && g.result && g.week === week);
    if (!games.length) return null;
    const scored = games.map((g) => {
      const hs = g.result.homeScore ?? 0;
      const as = g.result.awayScore ?? 0;
      return { g, h: league.teams[g.home], a: league.teams[g.away], hs, as, margin: Math.abs(hs - as), total: hs + as };
    }).filter((x) => x.h && x.a);
    if (!scored.length) return null;
    const best = scored.slice().sort((x, y) => (y.total + (7 - Math.min(7, y.margin))) - (x.total + (7 - Math.min(7, x.margin))))[0];
    const homeWon = best.hs > best.as;
    const winner = homeWon ? best.h : best.a;
    const loser = homeWon ? best.a : best.h;
    const ws = Math.max(best.hs, best.as);
    const ls = Math.min(best.hs, best.as);
    const lines = (best.g.result.players ?? [])
      .map((l) => ({ l, p: (league.teams[l.teamId]?.roster ?? []).find((x) => x.id === l.id) }))
      .filter((x) => x.p)
      .map((x) => ({ ...x, score: playerWeekScore(x.l) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 3);
    const headline = `Monday replay: ${club(winner)} ${ws}, ${club(loser)} ${ls}`;
    const body = [
      `${club(winner)} beat ${club(loser)} ${ws}-${ls} in Week ${week}. ${winner.coaches?.HC ? person(winner.coaches.HC) : 'The winning staff'} got the result and ${winner.city} goes into the week at ${recOf(winner)}.`,
      lines.length ? `Top performers: ${lines.map((x) => `${person(x.p)} (${x.p.pos}) ${statLine(x.l, x.p.pos) || 'a strong game'}`).join('; ')}.` : `It was a team win for ${club(winner)}, with contributions on both sides of the ball.`,
      `The loss drops ${club(loser)} to ${recOf(loser)}. ${loser.coaches?.HC ? person(loser.coaches.HC) : 'The staff'} has to find answers before the next game.`,
      `${club(winner)} next face ${nextOpponentName(league, winner)}; ${club(loser)} move on to ${nextOpponentName(league, loser)}.`,
    ];
    return {
      headline, dek: `${club(winner)} ${ws}, ${club(loser)} ${ls}: the Week ${week} game everyone is replaying.`,
      body,
      teams: [winner.id, loser.id],
      players: lines.map((x) => x.p.id),
      game: { seasonIndex, week, home: best.g.home, away: best.g.away },
      image: { kind: 'team', teamId: winner.id },
    };
  }

  if (spec.kind === 'coach') {
    const worst = spec.mode === 'hotseat';
    const team = bestTeamByRecord(teams, worst);
    if (!team) return null;
    const hc = team.coaches?.HC;
    if (!hc) return null;
    const ctx = studioTeamCtx(league, team, {});
    const headline = worst
      ? `Hot seat watch: ${person(hc)} and ${teamName(team)} under pressure at ${recOf(team)}`
      : `${spec.category === 'coywatch' ? 'Coach of the Year watch' : 'Coaching staff'}: ${person(hc)} has ${teamName(team)} at ${recOf(team)}`;
    const body = [
      `${teamName(team)} are ${recOf(team)}${worst ? ' and the pressure is building on' : ' and the coaching job by'} ${person(hc)}. ${team.city} has noticed the ${worst ? 'struggles' : 'progress'} on the field.`,
      bestPlayerOf(team) ? `${person(bestPlayerOf(team))} has been the anchor for the ${team.name}: ${statLine(bestPlayerOf(team).seasonStats ?? {}, bestPlayerOf(team).pos) || 'a strong season'}.` : `The ${team.name} rely on their depth and preparation every week.`,
      `The schedule ahead: ${ctx.opp} (${ctx.oppRecord}) is next. ${worst ? 'A win would quiet some of the noise.' : 'A win would strengthen the case.'}`,
      worst
        ? `Nobody in ${team.city} is calling for a change yet, but the next few weeks will shape the conversation.`
        : `${person(hc)} has the ${team.name} playing with a clear plan. The rest of the league has taken notice.`,
    ];
    return {
      headline, dek: `${teamName(team)} (${recOf(team)}) and head coach ${person(hc)}.`,
      body,
      teams: [team.id],
      players: [bestPlayerOf(team)?.id].filter(Boolean),
      image: { kind: 'team', teamId: team.id },
      tags: [worst ? 'hotseat' : 'coach'],
    };
  }

  if (spec.kind === 'rookiewatch') {
    const rookies = [];
    for (const t of teams) {
      for (const p of t.roster ?? []) {
        if ((p.experience ?? 0) !== 0) continue;
        const s = p.seasonStats ?? {};
        if ((s.games ?? 0) < 2) continue;
        const score = (s.passYds ?? 0) * 0.04 + (s.rushYds ?? 0) * 0.08 + (s.recYds ?? 0) * 0.08
          + (s.passTD ?? 0) * 2 + (s.rushTD ?? 0) * 2 + (s.recTD ?? 0) * 2
          + (s.defSacks ?? 0) * 3 + (s.ints ?? 0) * 4 + (s.tackles ?? 0) * 0.15;
        if (score > 0) rookies.push({ p, t, score });
      }
    }
    rookies.sort((a, b) => b.score - a.score);
    if (!rookies.length) return null;
    const top = rookies[0];
    const ctx = studioTeamCtx(league, top.t, {
      player: person(top.p), playerName: person(top.p), pos: top.p.pos,
      stat: statLine(top.p.seasonStats ?? {}, top.p.pos) || 'a strong rookie season',
    });
    const headline = `Player development: ${person(top.p)} is ahead of schedule for ${teamName(top.t)}`;
    const body = [
      `${person(top.p)} has been one of the best young players in the league for ${teamName(top.t)}. ${statLine(top.p.seasonStats ?? {}, top.p.pos) || 'The production'} as a rookie is why ${ctx.coach} trusts him in big spots.`,
      `The ${top.t.name} are ${recOf(top.t)} and the development of players like ${person(top.p)} is a big reason the staff believes in the direction of the team.`,
      rookies.length > 1 ? `Other rookies making an impact: ${rookies.slice(1, 4).map((x) => `${person(x.p)} (${x.t.abbr})`).join(', ')}.` : `The rookie class around the league is still finding its footing.`,
      `Next up is ${ctx.opp} (${ctx.oppRecord}), another chance for the young core to grow.`,
    ];
    return {
      headline, dek: `${person(top.p)} of ${teamName(top.t)} is developing fast in his first season.`,
      body,
      teams: [top.t.id],
      players: rookies.slice(0, 4).map((x) => x.p.id),
      image: { kind: 'player', playerId: top.p.id },
    };
  }

  if (spec.kind === 'draft') {
    const prospects = (league.draft?.prospects ?? league.draftClass ?? []).filter(Boolean);
    if (!prospects.length) return null;
    const ranked = prospects.slice().sort((a, b) => (b.projection ?? 0) - (a.projection ?? 0) || (b.overall ?? 0) - (a.overall ?? 0));
    if (spec.mode === 'pos') {
      const list = ranked.filter((p) => p.pos === spec.pos || posGroupMatches(p.pos, spec.pos === 'DE' ? 'DL' : spec.pos));
      const findPos = list.length ? list : ranked;
      const top = findPos[0];
      if (!top) return null;
      const traits = [
        top.strengths?.[0]?.label ? `Scouts like his ${String(top.strengths[0].label).toLowerCase()}.` : '',
        top.weaknesses?.[0]?.label ? `The concern is ${String(top.weaknesses[0].label).toLowerCase()}.` : '',
      ].filter(Boolean).join(' ');
      const headline = `Prospect profile: ${person(top)} (${top.pos}, ${top.college ?? 'college'})`;
      const body = [
        `${person(top)} is the top ${top.pos} on the ${league.seasonYear + 1} draft board. The ${top.college ?? 'college'} product is ranked No. ${top.rank ?? 1} overall with a ${top.projectionLabel ?? 'first-round grade'}.`,
        `${top.archetype?.label ?? 'A well-rounded prospect'} — ${top.readiness ?? 'a developmental prospect'}. ${top.collegeSummary ?? ''}`,
        traits || `${top.firstName ?? 'The prospect'} has the size and production teams look for at the position.`,
        `The ${league.seasonYear + 1} draft is still months away, but the scouting conversation around ${person(top)} has already started.`,
      ];
      return {
        headline, dek: `${person(top)} (${top.pos}, ${top.college ?? ''}) is the name to know at the position.`,
        body,
        teams: [],
        players: [],
        image: null,
        tags: ['draft', spec.pos],
      };
    }
    const top = ranked[0];
    if (spec.mode === 'mock') {
      const order = standingsOrder(league).slice().reverse().slice(0, 5);
      const picks = order.map((t, i) => ({ t, p: ranked[i] })).filter((x) => x.t && x.p);
      if (!picks.length) return null;
      const headline = `Mock draft: ${club(picks[0].t)} projected to pick ${person(picks[0].p)} at No. 1`;
      const body = [
        `With the season in the books, our mock draft projects ${club(picks[0].t)} to hold the No. 1 pick. The early projection is ${picks[0].p.pos} ${person(picks[0].p)} of ${picks[0].p.college ?? 'college'}.`,
        `The top five: ${picks.map((x, i) => `${i + 1}. ${club(x.t)} — ${person(x.p)} (${x.p.pos})`).join('; ')}.`,
        `The board will move after the combine and pro days. ${top ? `${person(top)} remains the consensus name at the top.` : ''}`,
        `Teams picking early will be asked to get the evaluation right. Nothing is final in the mock draft business.`,
      ];
      return {
        headline, dek: `A first look at the top of the ${league.seasonYear + 1} draft.`,
        body,
        teams: picks.map((x) => x.t.id),
        players: [],
        image: { kind: 'team', teamId: picks[0].t.id },
      };
    }
    const headline = `Draft board: ${person(top)} heads the ${league.seasonYear + 1} class`;
    const body = [
      `${person(top)} of ${top.college ?? 'college'} sits at No. 1 on the draft board with a ${top.projectionLabel ?? 'first-round grade'}. The ${top.pos} is the early consensus top prospect.`,
      `The top of the class: ${ranked.slice(0, 5).map((p, i) => `${i + 1}. ${person(p)} (${p.pos}, ${p.college ?? 'college'})`).join('; ')}.`,
      `The class is ${league.draftClassInfo?.profile?.theme ?? 'a balanced group'}. ${league.draftClassInfo?.profile?.note ?? ''}`,
      `Squads picking at the top will spend the coming months stacking the board. The draft order will shift with the standings.`,
    ];
    return {
      headline, dek: `${person(top)} (${top.pos}, ${top.college ?? ''}) leads the ${league.seasonYear + 1} draft board.`,
      body,
      teams: league.playerTeamId ? [league.playerTeamId] : [],
      players: [],
      image: null,
      tags: ['draft'],
    };
  }

  if (spec.kind === 'award') {
    const award = spec.award ?? 'MVP';
    if (award === 'COY') {
      const team = bestTeamByRecord(teams);
      const hc = team?.coaches?.HC;
      if (!team || !hc) return null;
      const headline = `Coach of the Year watch: ${person(hc)} and ${teamName(team)} at ${recOf(team)}`;
      const body = [
        `${person(hc)} has ${teamName(team)} at ${recOf(team)} and in the middle of the Coach of the Year conversation.`,
        bestPlayerOf(team) ? `${person(bestPlayerOf(team))} has been the star, but the staff deserves credit for putting him in position.` : `The ${team.name} have won with depth and preparation.`,
        `${teamName(team)} next face ${nextOpponentName(league, team)}. Every win adds to the case.`,
        `The award is decided by the season, not by one week. ${person(hc)} is in the race.`,
      ];
      return {
        headline, dek: `${person(hc)} has ${teamName(team)} at ${recOf(team)}.`,
        body,
        teams: [team.id],
        players: [bestPlayerOf(team)?.id].filter(Boolean),
        image: { kind: 'team', teamId: team.id },
      };
    }
    const candidates = awardWatchLeader(league, award);
    if (!candidates.length) return null;
    const top = candidates[0];
    const label = EXTRA_AWARD_LABELS[award] ?? award;
    const ctx = studioTeamCtx(league, top.t, {
      player: person(top.p), playerName: person(top.p), pos: top.p.pos,
      stat: statLine(top.s, top.p.pos) || 'a strong season',
    });
    const headline = `${label} watch: ${person(top.p)} of ${teamName(top.t)} leads the race`;
    const body = [
      `${person(top.p)} is the current leader for ${label} after a ${statLine(top.s, top.p.pos) || 'dominant'} season for ${teamName(top.t)}. The ${top.t.name} are ${recOf(top.t)} and ${ctx.coach} has built around him.`,
      `The case: ${statLine(top.s, top.p.pos) || 'elite production'} in ${top.s.games ?? 0} games. Opponents have had no answer for ${person(top.p)} all year.`,
      candidates.length > 1 ? `Chasing him: ${candidates.slice(1, 4).map((x) => `${person(x.p)} (${x.t.abbr})`).join(', ')}.` : `No one has separated from the field behind him.`,
      nextGameAfter(league, top.t.id, league.week ?? week)
        ? `Next for ${teamName(top.t)}: ${ctx.opp} (${ctx.oppRecord}). The race is far from over.`
        : `The ballot will be decided by the full season.`,
    ];
    return {
      headline, dek: `${person(top.p)} of ${teamName(top.t)} leads the ${label} race.`,
      body,
      teams: [top.t.id],
      players: candidates.slice(0, 4).map((x) => x.p.id),
      image: { kind: 'player', playerId: top.p.id },
      tags: ['award', award],
    };
  }

  if (spec.kind === 'freeAgency') {
    const market = (league.freeAgents ?? []).filter(Boolean)
      .slice().sort((a, b) => (b.overall ?? 0) - (a.overall ?? 0));
    if (!market.length) return null;
    const top = market[0];
    const headline = `Free agency watch: ${person(top)} headlines the market`;
    const body = [
      `${person(top)} is the top name available on the free-agent market. The ${top.pos} is ${top.age} years old with a ${top.overall ?? '—'} overall rating.`,
      `Other names to watch: ${market.slice(1, 5).map((p) => `${person(p)} (${p.pos}, ${p.overall ?? '—'})`).join(', ')}.`,
      `Teams with cap space will have room to make a run. The market will move quickly once the top players start signing.`,
      `Nothing is agreed until the contract is signed. The market is open and the calls are starting.`,
    ];
    return {
      headline, dek: `${market.length} free agents available; ${person(top)} leads the class.`,
      body,
      teams: league.playerTeamId ? [league.playerTeamId] : [],
      players: market.slice(0, 4).map((p) => p.id),
      image: { kind: 'player', playerId: top.id },
    };
  }

  if (spec.kind === 'tradeBlock') {
    const names = [];
    for (const t of teams) {
      let list = [];
      try { list = tradeBlockOf(t) ?? []; } catch { list = []; }
      for (const p of list) names.push({ p, t });
      for (const p of t.roster ?? []) if (p.tradeBlock && !list.includes(p)) names.push({ p, t });
    }
    const unique = [...new Map(names.map((x) => [x.p.id, x])).values()]
      .filter((x) => (x.p.overall ?? 0) >= 76)
      .sort((a, b) => (b.p.overall ?? 0) - (a.p.overall ?? 0));
    if (!unique.length) return null;
    const top = unique[0];
    const headline = `Trade block: ${person(top.p)} among the names drawing calls`;
    const body = [
      `${person(top.p)} of ${teamName(top.t)} is one of the names around the league drawing trade interest. The ${top.p.pos} is ${top.p.age ?? '—'} with a ${top.p.overall ?? '—'} overall rating.`,
      `Other names on the market: ${unique.slice(1, 5).map((x) => `${person(x.p)} (${x.t.abbr}, ${x.p.pos})`).join(', ') || 'a short list of depth pieces'}.`,
      `No deal has been agreed. Teams are still making calls and the price will depend on how desperate a contender gets.`,
      `If a move happens, it changes the roster math for both clubs. Until then, it is just talk.`,
    ];
    return {
      headline, dek: `${person(top.p)} and ${unique.length} others are drawing trade interest around the league.`,
      body,
      teams: [...new Set(unique.slice(0, 5).map((x) => x.t.id))],
      players: unique.slice(0, 5).map((x) => x.p.id),
      image: { kind: 'player', playerId: top.p.id },
    };
  }

  if (spec.kind === 'injuryImpact') {
    const injured = [];
    for (const t of teams) {
      for (const p of t.roster ?? []) {
        if (!p.injury) continue;
        injured.push({ p, t, weeks: Math.max(1, p.injury.weeksLeft ?? 1) });
      }
    }
    if (!injured.length) return null;
    injured.sort((a, b) => (b.p.overall ?? 0) - (a.p.overall ?? 0));
    const countByTeam = new Map();
    for (const x of injured) countByTeam.set(x.t.id, (countByTeam.get(x.t.id) ?? 0) + 1);
    const worstTeam = [...countByTeam.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
    const focus = injured.find((x) => x.t.id === worstTeam) ?? injured[0];
    const team = focus.t;
    const ctx = studioTeamCtx(league, team, {});
    const headline = `Injury watch: ${teamName(team)} without ${person(focus.p)}`;
    const body = [
      `${teamName(team)} are ${recOf(team)} and dealing with the injury to ${person(focus.p)}. ${focus.p.injury?.type ?? 'The injury'} is expected to keep the ${focus.p.pos} out for ${focus.weeks} week${focus.weeks === 1 ? '' : 's'}.`,
      `The ${team.name} injury list: ${injured.filter((x) => x.t.id === team.id).slice(0, 5).map((x) => `${person(x.p)} (${x.weeks}w)`).join(', ')}. ${ctx.coach} has to adjust the lineup.`,
      `The next game against ${ctx.opp} (${ctx.oppRecord}) will test the ${team.name} depth. The medical staff will be cautious.`,
      `Around the league: ${injured.length} players are on the injury report this week.`,
    ];
    return {
      headline, dek: `${teamName(team)} lose ${person(focus.p)} for ${focus.weeks} week${focus.weeks === 1 ? '' : 's'}.`,
      body,
      teams: [...new Set(injured.slice(0, 6).map((x) => x.t.id))],
      players: injured.slice(0, 6).map((x) => x.p.id),
      image: { kind: 'player', playerId: focus.p.id },
    };
  }

  if (spec.kind === 'roster') {
    if (spec.mode === 'cap') {
      const rows = teams
        .filter((t) => gamesPlayedByTeam(t) >= 1)
        .map((t) => ({ t, space: teamCapSpace(t.roster ?? [], league.seasonIndex) }))
        .sort((a, b) => b.space - a.space);
      if (!rows.length) return null;
      const row = rows[0];
      const team = row.t;
      const ctx = studioTeamCtx(league, team, {});
      const headline = `Salary cap watch: ${teamName(team)} have room to work`;
      const body = [
        `${teamName(team)} are ${recOf(team)} with ${money(row.space)} in projected cap space. That gives ${ctx.coach} and the front office flexibility.`,
        bestPlayerOf(team) ? `${person(bestPlayerOf(team))} is the anchor of the roster and the biggest reason the ${team.name} are in the mix.` : `The ${team.name} have built around a deep roster.`,
        `The teams with the least room: ${rows.slice(-3).map((r) => `${r.t.abbr} (${money(r.space)})`).join(', ')}.`,
        `Cap space is only useful if the front office spends it well. ${teamName(team)} will have options.`,
      ];
      return {
        headline, dek: `${teamName(team)} (${recOf(team)}) have ${money(row.space)} in cap space.`,
        body,
        teams: [team.id],
        players: [bestPlayerOf(team)?.id].filter(Boolean),
        image: { kind: 'team', teamId: team.id },
      };
    }
    if (spec.mode === 'contracts') {
      const expiring = [];
      for (const t of teams) {
        for (const p of t.roster ?? []) {
          if (!p.contract) continue;
          const years = p.contract.years ?? 0;
          if (years <= 1) expiring.push({ p, t });
        }
      }
      expiring.sort((a, b) => (b.p.overall ?? 0) - (a.p.overall ?? 0));
      if (!expiring.length) return null;
      const top = expiring[0];
      const ctx = studioTeamCtx(league, top.t, {
        player: person(top.p), playerName: person(top.p), pos: top.p.pos,
        stat: statLine(top.p.seasonStats ?? {}, top.p.pos) || 'a strong season',
      });
      const headline = `Contract watch: ${person(top.p)} and ${teamName(top.t)} approach a decision`;
      const body = [
        `${person(top.p)} is entering the final year of his deal with ${teamName(top.t)}. The ${top.p.pos} is ${top.p.age} and playing at a ${top.p.overall ?? '—'} overall level.`,
        `${ctx.coach} has made it clear he wants to keep the core together. The front office and the agent will have to find a number that works for both sides.`,
        `Other players with expiring deals around the league: ${expiring.slice(1, 5).map((x) => `${person(x.p)} (${x.t.abbr})`).join(', ')}.`,
        `Nothing is done until the contract is signed. The clock is running.`,
      ];
      return {
        headline, dek: `${person(top.p)} of ${teamName(top.t)} is entering a contract year.`,
        body,
        teams: [top.t.id],
        players: expiring.slice(0, 5).map((x) => x.p.id),
        image: { kind: 'player', playerId: top.p.id },
      };
    }
    const team = bestTeamByRecord(teams);
    if (!team) return null;
    const leaders = (team.roster ?? []).slice()
      .sort((a, b) => (b.overall ?? 0) - (a.overall ?? 0))
      .slice(0, 4);
    const top = leaders[0];
    if (!top) return null;
    const ctx = studioTeamCtx(league, team, {
      player: person(top), playerName: person(top), pos: top.pos,
      stat: statLine(top.seasonStats ?? {}, top.pos) || 'a strong season',
    });
    const record = spec.category === 'recordwatch';
    const headline = record
      ? `Record watch: ${person(top)} putting together a season to remember for ${teamName(team)}`
      : `Team leaders: ${person(top)} drives ${teamName(team)} at ${recOf(team)}`;
    const body = [
      `${person(top)} is the leader of this ${team.name} team. The ${top.pos} has a ${top.overall ?? '—'} overall rating and has been the foundation of ${teamName(team)} at ${recOf(team)}.`,
      `${statLine(top.seasonStats ?? {}, top.pos) || 'The production'} is the headline, but ${ctx.coach} values the way ${person(top)} leads the room.`,
      `The other names to know for ${teamName(team)}: ${leaders.slice(1).map((p) => `${person(p)} (${p.pos})`).join(', ')}.`,
      `Next for ${teamName(team)}: ${ctx.opp} (${ctx.oppRecord}).`,
    ];
    return {
      headline, dek: `${person(top)} is the player to know for ${teamName(team)}.`,
      body,
      teams: [team.id],
      players: leaders.map((p) => p.id),
      image: { kind: 'player', playerId: top.id },
    };
  }

  if (spec.kind === 'teamFeature') {
    const pool = teams.filter((t) => gamesPlayedByTeam(t) >= 1);
    if (!pool.length) return null;
    const idx = Math.abs(hashSeed(`${spec.id}:${seasonIndex}:${week}`)) % pool.length;
    const team = pool[idx];
    const best = bestPlayerOf(team);
    const extra = {};
    if (spec.metric) {
      const v = teamMetricValue(team, spec.metric);
      extra.value = v == null ? '—' : fmtTeamMetric(spec.metric, v);
      extra.label = spec.label ?? spec.metric;
    }
    const ctx = studioTeamCtx(league, team, extra);
    const headline = fillLine(spec.headline, ctx);
    const dek = fillLine(spec.dek, ctx);
    const body = (spec.body ?? []).map((t) => fillLine(t, ctx)).filter(Boolean);
    if (!headline || !body.length) return null;
    return {
      headline, dek,
      body,
      teams: [team.id],
      players: best ? [best.id] : [],
      image: { kind: best ? 'player' : 'team', playerId: best?.id, teamId: team.id },
    };
  }

  return null;
}

function coverExtraColumns(league) {
  if (!league?.teams) return;
  const week = lastCompleteWeek(league);
  const media = mediaState(league);
  if (!media) return;
  const teams = leagueTeams(league);
  if (!teams.length) return;
  for (const spec of ARTICLE_COLUMN_SPECS) {
    if (!spec?.id || !spec.category || !CATEGORIES[spec.category]) continue;
    if (spec.minWeek != null && week < spec.minWeek) continue;
    const cadence = Math.max(1, spec.cadence ?? 1);
    if (((week + (spec.offset ?? 0)) % cadence) !== 0) continue;
    const key = `col:${spec.id}:${league.seasonIndex}:${week}`;
    if (covered(league, key)) continue;
    let built = null;
    try {
      built = buildExtraColumn(league, spec, week, teams);
    } catch (err) {
      console.error('extra column failed', spec.id, err);
      continue;
    }
    if (!built?.headline || !(built.body ?? []).length) continue;
    addArticle(league, key, {
      level: built.level ?? spec.level ?? 'minor',
      category: spec.category,
      headline: built.headline,
      dek: built.dek ?? '',
      body: built.body,
      authorId: built.authorId ?? spec.author ?? 'dana',
      season: league.seasonYear,
      seasonIndex: league.seasonIndex,
      week,
      phase: week === 0 ? 'preseason' : league.phase,
      teams: built.teams ?? [],
      players: built.players ?? [],
      image: built.image ?? null,
      tags: [spec.id, ...(built.tags ?? [])],
    });
  }
}

/* ============================================================
   ORCHESTRATOR
   ============================================================ */

function migrateLegacyShows(league) {
  const media = mediaState(league);
  if (!media) return;
  const oldShows = media.shows.filter((s) => s
    && s.seasonIndex === league.seasonIndex
    && (String(s.title ?? '').includes('The Huddle') || (s.segments?.length ?? 0) < 14));
  if (oldShows.length) {
    const dropIds = new Set(oldShows.map((s) => s.articleId).filter(Boolean));
    const dropKeys = new Set(oldShows.map((s) => s.key).filter(Boolean));
    media.shows = media.shows.filter((s) => !oldShows.includes(s));
    media.articles = media.articles.filter((a) => !dropIds.has(a.id) && !dropKeys.has(a.key));
    for (const k of Object.keys(media.covered)) {
      if (dropKeys.has(k) || dropIds.has(media.covered[k])) delete media.covered[k];
    }
    for (const s of oldShows) {
      if (s.week != null) delete media.progress[`week:${s.week}`];
    }
    media.lastShowWeek = null;
  }
  for (const s of media.shows) {
    if (s?.title && s.title.includes('The Huddle')) s.title = s.title.replace(/The Huddle/g, NETWORK.show);
  }
  for (const a of media.articles) {
    if (a.category === 'show' && typeof a.headline === 'string' && a.headline.includes('The Huddle')) {
      a.headline = a.headline.replace(/The Huddle/g, NETWORK.show);
    }
  }
}

export function mediaInit(league) {
  if (!league) return;
  mediaState(league);
  migrateLegacyShows(league);
  updateMedia(league);
}

export function updateMedia(league) {
  if (!league) return;
  mediaState(league);
  coverSeasonStart(league);
  coverNews(league);
  coverGames(league);
  coverPreseason(league);
  coverPreviews(league);
  coverWeeklyAnalysis(league);
  coverRookieWatch(league);
  coverFilmRoom(league);
  coverNotebook(league);
  coverDebate(league);
  coverFeature(league);
  coverMailbag(league);
  coverScouting(league);
  coverRivalryWeek(league);
  coverInjuryReport(league);
  coverExtraColumns(league);

  const week = lastCompleteWeek(league);
  const media = mediaState(league);
  // the weekly power rankings and SportsCenter Live episode, for every week played
  for (let w = 0; w <= week; w++) {
    const marker = `week:${w}`;
    if (media.progress[marker]) continue;
    coverPower(league, { week: w, preseason: w === 0 });
    coverShow(league, { week: w });
    media.progress[marker] = true;
  }
  if (week >= 4) coverAwardsWatch(league);
  coverPlayoffRace(league);
  coverSpotlights(league);
  coverRumors(league);
  coverHistory(league);
  coverHallOfFame(league);
  coverChampion(league);
  if (league.playoffs?.champion) coverPower(league, { final: true });
  coverAwards(league);
  coverDynasty(league);
  if (league.playoffs?.champion) coverSeasonRecords(league);
  coverSeasonReview(league);
  coverDraftProspects(league);
  if (league.lastDraft) coverDraftGrades(league);
  if (league.phase === 'freeagency' || league.phase === 'offseason' || league.phase === 'combine' || league.phase === 'prodays') coverFreeAgency(league);
  if (week >= 6) seasonRecordWatch(league, week);
  coverRecordBreaks(league);
  coverPress(league);
  pruneMedia(league);
}

/* ============================================================
   QUERIES FOR THE UI
   ============================================================ */

export function articleById(league, id) {
  return mediaState(league)?.articles.find((a) => a.id === id) ?? null;
}

export function seriesArticles(league, filters = {}) {
  const media = mediaState(league);
  if (!media) return [];
  const { category, teamId, playerId, query, bookmarksOnly, seasonIndex, authorId, level, limit } = filters;
  let items = media.articles.slice();
  if (seasonIndex != null) items = items.filter((a) => a.seasonIndex === seasonIndex);
  if (category && category !== 'all') items = items.filter((a) => a.category === category);
  if (level) items = items.filter((a) => LEVELS[a.level]?.rank >= (LEVELS[level]?.rank ?? 1));
  if (teamId) items = items.filter((a) => (a.teams ?? []).includes(teamId));
  if (playerId) items = items.filter((a) => (a.players ?? []).includes(playerId));
  if (authorId) items = items.filter((a) => a.authorId === authorId);
  if (bookmarksOnly) {
    const ids = new Set(media.bookmarks ?? []);
    items = items.filter((a) => ids.has(a.id));
  }
  if (query) {
    const q = String(query).toLowerCase();
    items = items.filter((a) => `${a.headline} ${a.dek} ${(a.body ?? []).join(' ')} ${(a.teams ?? []).map((id) => league.teams[id]?.fullName ?? '').join(' ')}`
      .toLowerCase().includes(q));
  }
  items.sort((a, b) => b.publishedAt - a.publishedAt);
  return limit ? items.slice(0, limit) : items;
}

export function latestArticles(league, n = 12) {
  return seriesArticles(league, { limit: n });
}

export function breakingArticle(league) {
  const items = mediaState(league)?.articles ?? [];
  return items.find((a) => a.level === 'breaking' || a.level === 'major') ?? null;
}

export function breakingForShell(league) {
  const media = mediaState(league);
  if (!media) return null;
  const fresh = (media.articles ?? []).filter((a) => levelRank(a.level) >= 3
    && (a.seasonIndex === league.seasonIndex)
    && (a.week >= (lastCompleteWeek(league) || 0)));
  return fresh.sort((a, b) => levelRank(b.level) - levelRank(a.level) || b.publishedAt - a.publishedAt)[0] ?? null;
}

export function relatedFor(league, article) {
  if (!article) return [];
  const media = mediaState(league);
  const items = media.articles.filter((a) => a.id !== article.id);
  const games = article.game ? items.filter((a) => a.game
    && a.game.seasonIndex === article.game.seasonIndex
    && a.game.week === article.game.week
    && a.game.home === article.game.home
    && a.game.away === article.game.away) : [];
  const teams = new Set(article.teams ?? []);
  const teammate = items.filter((a) => a.category !== article.category
    && (a.teams ?? []).some((id) => teams.has(id))).slice(0, 3);
  const power = items.filter((a) => a.category === 'power' && a.week === article.week).slice(0, 1);
  const show = items.filter((a) => a.category === 'show' && a.week === article.week).slice(0, 1);
  const out = [];
  const seen = new Set([article.id]);
  for (const a of [...games, ...power, ...show, ...teammate]) {
    if (!a || seen.has(a.id)) continue;
    seen.add(a.id);
    out.push(a);
    if (out.length >= 3) break;
  }
  return out;
}

export function latestPower(league) {
  const media = mediaState(league);
  return media?.power?.[0] ?? null;
}

export function powerSnapshots(league) {
  return mediaState(league)?.power ?? [];
}

export function latestShow(league) {
  const media = mediaState(league);
  return media?.shows?.[0] ?? null;
}

export function showEpisodes(league) {
  return mediaState(league)?.shows ?? [];
}

export function articleAuthors(league) {
  return JOURNALISTS;
}

export function mediaAnalysts() {
  return ANALYSTS;
}

export function mediaHost() {
  return HOST;
}

export function isBookmarked(league, articleId) {
  return (mediaState(league)?.bookmarks ?? []).includes(articleId);
}

export function toggleBookmark(league, articleId) {
  const media = mediaState(league);
  if (!media) return false;
  const has = media.bookmarks.includes(articleId);
  media.bookmarks = has ? media.bookmarks.filter((id) => id !== articleId) : [articleId, ...media.bookmarks];
  return !has;
}

export function mediaArticlesForTeam(league, teamId, n = 5) {
  return seriesArticles(league, { teamId, limit: n });
}

export function mediaArticlesForPlayer(league, playerId, n = 5) {
  return seriesArticles(league, { playerId, limit: n });
}

export function mediaArticleCount(league) {
  return mediaState(league)?.articles?.length ?? 0;
}

export function mediaDateLabel(article) {
  if (!article) return '';
  if (article.phase === 'preseason' && article.week < 0) return `Preseason Week ${article.week + 4} · ${article.season}`;
  if (article.category === 'draft' || article.phase === 'draft') return `Draft · ${article.season}`;
  if (article.phase === 'combine') return `Scouting Combine · ${article.season}`;
  if (article.phase === 'prodays') return `Pro Days · ${article.season}`;
  if (article.phase === 'freeagency') return `Free Agency · ${article.season}`;
  if (article.phase === 'offseason' || article.phase === 'awards') return `${article.category === 'awards' ? 'Awards' : 'Offseason'} · ${article.season}`;
  if (article.phase === 'playoffs') return `${article.week >= 19 ? 'Playoffs' : `Week ${article.week}`} · ${article.season}`;
  if (!article.week) return `Preseason · ${article.season}`;
  return `Week ${article.week} · ${article.season}`;
}

export function mediaCategoryLabel(category) {
  return categoryMeta(category).label;
}
