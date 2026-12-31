/* ============================================================
   seasons.js — season progression, playoffs, offseason
   ============================================================
   Mutates the league in place and returns it. The UI re-renders
   after every public call.
   ============================================================ */

import { RNG } from '../core/rng.js';
import { clamp, round, avg, uid, sortBy } from '../core/util.js';
import { CONFERENCES, DIVISIONS, TEAM_TEMPLATES } from '../data/teams.js';
import { POS_ORDER, ROSTER_TARGET, ROSTER_MIN } from '../data/positions.js';
import { FIRST_NAMES, LAST_NAMES, COLLEGES } from '../data/names.js';
import { calcOverall, makePlayer, peakAge, playerValue } from '../core/player.js';
import {
  capForSeason, capHitTotal, teamCapUsed, teamCapSpace, tickContract,
  marketValue, makeContract, leagueMinimum, deadMoney,
} from '../core/contracts.js';
import { assignDepthChart, teamNeeds, teamRating, makeTeam, generateStaff, PHILOSOPHIES } from '../core/roster.js';
import { addNews, sortStandings, winPctOf, emptyPlayerStats, divisionTeams, conferenceTeams, leagueTeams, rosterLimit } from '../core/league.js';
import { simulateGame } from '../systems/sim.js';
import { developPlayer, shouldRetire, agePlayer, rollInjury, tickInjury, addCareerSeason, awardGameXp, awardWeeklyPracticeXp } from '../systems/development.js';
import { computeAwards, computeAllPro, shouldInduct, buildHofEntry, hallScore } from '../systems/awards.js';
import { runAIFreeAgency, generateFreeAgents, teamAppeal } from '../systems/freeagency.js';
import { computeFinances, updateFans } from '../systems/finance.js';
import { NEWS_GENERATORS, pushNews } from '../systems/news.js';
import { buildSchedule, gamesForWeek, PRESEASON_WEEKS, preseasonWeekFor, preseasonGameWeek } from '../systems/schedule.js';
import * as DRAFT_MOD from '../systems/draft.js';
import { startDraft, gradeDraft, teamNeedsScore, assignDraftPicks, resetDraftPicks } from '../systems/draft.js';
import { ensureDraftClass, prepareOffseason, prepareDraft, archiveDraftClass, recordRetirement } from '../systems/prospects.js';
import { evaluateTrade, proposeAITrade, applyTrade } from '../systems/trades.js';
import { devRatingForGroup } from '../core/coaches.js';
import * as Legacy from './legacy.js';
import * as Career from './career.js';
import * as Deadline from './deadline.js';
import * as Spotlight from './spotlight.js';

export const TOTAL_WEEKS = 18;
export const REGULAR_WEEKS = 18;

const other = (league, id) => {
  const g = league.schedule.find((x) => x.home === id || x.away === id);
  return null;
};

/* ============================================================
   PER-GAME APPLICATION
   ============================================================ */

/** Apply a finished game to the league: records, stats, injuries. */
export function applyGameResult(league, game, result) {
  const home = league.teams[game.home];
  const away = league.teams[game.away];
  if (!home || !away) return;

  // Preseason games are exhibitions: keep the score and a separate
  // preseason record, but leave the regular-season books untouched.
  if (game.preseason) {
    game.result = result;
    game.completed = true;
    for (const [team, isHome] of [[home, true], [away, false]]) {
      const score = isHome ? result.homeScore : result.awayScore;
      const oppScore = isHome ? result.awayScore : result.homeScore;
      const pr = (team.preseasonRecord ||= { w: 0, l: 0, t: 0, pf: 0, pa: 0 });
      pr.pf += score;
      pr.pa += oppScore;
      if (score === oppScore) pr.t++;
      else if (score > oppScore) pr.w++;
      else pr.l++;
    }
    return;
  }

  const homeWon = result.homeScore > result.awayScore;
  const tie = result.homeScore === result.awayScore;

  for (const [team, opp, isHome] of [[home, away, true], [away, home, false]]) {
    const st = result.stats[team.id];
    const score = isHome ? result.homeScore : result.awayScore;
    const oppScore = isHome ? result.awayScore : result.homeScore;
    team.record.pf += score;
    team.record.pa += oppScore;
    if (tie) { team.record.t++; }
    else if (score > oppScore) { team.record.w++; }
    else { team.record.l++; }

    // division / conference records
    if (team.conf === opp.conf) {
      if (team.div === opp.div) {
        if (tie) { /* ties don't count in div record */ }
        else if (score > oppScore) team.record.divW++;
        else team.record.divL++;
      }
      if (tie) { /* n/a */ }
      else if (score > oppScore) team.record.confW++;
      else team.record.confL++;
    }

    // streak
    if (tie) {
      team.record.streak = 0;
    } else if (score > oppScore) {
      team.record.streak = team.record.streak > 0 ? team.record.streak + 1 : 1;
    } else {
      team.record.streak = team.record.streak < 0 ? team.record.streak - 1 : -1;
    }
    team.record.lastResult = { week: game.week, win: !tie && score > oppScore, tie, score, oppScore };

    // aggregate team season stats
    const ts = (team.seasonStats ||= {});
    for (const [k, v] of Object.entries(st ?? {})) {
      if (typeof v !== 'number') continue;
      ts[k] = (ts[k] ?? 0) + v;
    }
    ts.games = (ts.games ?? 0) + 1;

    // player stats: only counted stats are summed; derived rates are recomputed
    const DERIVED = new Set(['rating', 'ypa', 'ypc', 'ypr', 'cmpPct', 'puntAvg', 'fgLong']);
    for (const line of result.players) {
      if (line.teamId !== team.id) continue;
      const player = team.roster.find((p) => p.id === line.id);
      if (!player) continue;
      const ps = (player.seasonStats ||= emptyPlayerStats(player.pos));
      for (const [k, v] of Object.entries(line)) {
        if (typeof v !== 'number') continue;
        if (k === 'overall' || k === 'jersey' || DERIVED.has(k)) continue;
        ps[k] = (ps[k] ?? 0) + v;
      }
      ps.games = (ps.games ?? 0) + 1;
    }

    // injuries: recover existing, roll new ones
    if (!league.__rng) league.__rng = new RNG(league.seed + 17);
    const injRng = league.__rng;
    const playedIds = new Set(result.players.filter((p) => p.teamId === team.id).map((p) => p.id));
    for (const player of team.roster) {
      if (player.injury && player.injury.status !== 'active') {
        const healed = tickInjury(player.injury);
        if (!healed) {
          player.injury = null;
          player.comback = true;
        } else {
          player.injury = healed;
        }
        continue;
      }
      if (player.injury) continue;
      const heavy = playedIds.has(player.id) && ['RB', 'WR', 'TE', 'LB', 'CB'].includes(player.pos);
      const inj = rollInjury(injRng, player, { heavyUsage: heavy, weather: result.weather?.id });
      if (inj) {
        inj.season = league.seasonYear;
        player.injury = inj;
        pushNewsInPlace(league, NEWS_GENERATORS.injury({
          player, team, injury: inj, week: game.week, season: league.seasonYear,
        }));
      }
    }

    // the player's own career reacts to the game he just played
    try {
      Career.updateTeamAfterGame(league, team, result, game, {
        won: !tie && score > oppScore,
        tie,
        week: game.week,
        isHome,
      });
    } catch (err) {
      console.error('career update failed', err);
    }
  }

  // update record holders on the game
  game.result = result;
  game.completed = true;

  // every player who took the field earns development XP
  try {
    awardGameXp(league, game, result);
  } catch (err) {
    console.error('game xp failed', err);
  }

  // news for notable results
  if (result.homeScore !== result.awayScore) {
    const diff = Math.abs(result.homeScore - result.awayScore);
    if (diff <= 3 || diff >= 21 || result.ot) {
      pushNewsInPlace(league, NEWS_GENERATORS.gameResult({
        game: { ...result, week: game.week }, home, away, week: game.week, season: league.seasonYear,
      }));
    }
  }

  // streak news
  for (const team of [home, away]) {
    const s = team.record.streak;
    if (Math.abs(s) === 4 || Math.abs(s) === 6 || Math.abs(s) === 8) {
      pushNewsInPlace(league, NEWS_GENERATORS.streak({
        team, streak: s, week: game.week, season: league.seasonYear,
      }));
    }
  }

  // fans drift with results
  for (const [team, won] of [[home, homeWon], [away, !homeWon && !tie]]) {
    if (tie) continue;
    team.fans = clamp(team.fans + (won ? 0.55 : -0.5), 5, 100);
  }
}

function pushNewsInPlace(league, item) {
  if (!item) return;
  league.news = [item, ...(league.news ?? [])];
  if (league.news.length > 500) league.news.length = 500;
}

/* ============================================================
   WEEKLY ADVANCE
   ============================================================ */

/** Simulate every remaining game in a week. */
export function simulateWeek(league, week, opts = {}) {
  const rng = league.__rng ?? new RNG(league.seed + week * 7919 + league.seasonIndex * 31);
  league.__rng = rng;

  const games = league.schedule.filter((g) => g.week === week && !g.completed);
  const results = [];
  for (const game of games) {
    const seed = rng.i(1, 2 ** 30);
    let result;
    try {
      result = simulateGame(league, game, seed, {
        playoff: league.phase === 'playoffs',
        allowTie: league.phase === 'regular',
      });
    } catch (err) {
      console.error('sim failed', game, err);
      continue;
    }
    applyGameResult(league, game, result);
    results.push(game);
  }
  return results;
}

/** Simulate a single specific game. */
export function simulateOne(league, game) {
  const rng = league.__rng ?? new RNG(league.seed + game.week * 7919);
  league.__rng = rng;
  const seed = rng.i(1, 2 ** 30);
  const result = simulateGame(league, game, seed, {
    playoff: league.phase === 'playoffs',
    allowTie: league.phase === 'regular',
  });
  applyGameResult(league, game, result);
  return result;
}

/**
 * Advance the calendar by one step.
 * Returns a summary of what happened.
 */
export function advanceWeek(league) {
  const summary = { week: league.week, phase: league.phase, games: 0, events: [] };

  if (league.phase === 'preseason') {
    const pw = preseasonWeekFor(league);
    const weekNo = preseasonGameWeek(pw);
    const hasPreseason = (league.schedule ?? []).some((g) => g.preseason && g.week === weekNo);
    if (hasPreseason) {
      // the AI clubs play out the rest of this preseason week
      const games = simulateWeek(league, weekNo);
      summary.games = games.length;
      summary.phase = 'preseason';
      if (pw >= PRESEASON_WEEKS) {
        league.phase = 'regular';
        league.week = 1;
        league.preseasonWeek = PRESEASON_WEEKS + 1;
        try { awardWeeklyPracticeXp(league, `pre:${league.seasonIndex}`); } catch (err) { console.error('practice xp failed', err); }
        summary.phase = 'regular';
        summary.events.push({ type: 'phase', text: 'The regular season begins.' });
      } else {
        league.preseasonWeek = pw + 1;
        summary.events.push({ type: 'phase', text: `Preseason Week ${pw} is in the books. On to Preseason Week ${pw + 1}.` });
      }
      return summary;
    }
    // older saves without a preseason slate start the regular season directly
    league.phase = 'regular';
    league.week = 1;
    try { awardWeeklyPracticeXp(league, `pre:${league.seasonIndex}`); } catch (err) { console.error('practice xp failed', err); }
    summary.phase = 'regular';
    summary.events.push({ type: 'phase', text: 'The regular season begins.' });
    return summary;
  }

  if (league.phase === 'regular') {
    if (league.week === 0) league.week = 1;
    const games = simulateWeek(league, league.week);
    summary.games = games.length;
    summary.week = league.week;

    // practices during the week develop every roster, starters and depth alike
    try {
      awardWeeklyPracticeXp(league, `week:${league.seasonIndex}:${league.week}`);
    } catch (err) {
      console.error('practice xp failed', err);
    }

    // the projected slot of every pick follows the standings each week
    assignDraftPicks(league);

    // the trade deadline: rumors build towards week 9, then it falls
    try {
      Deadline.tickDeadline(league);
    } catch (err) {
      console.error('deadline update failed', err);
    }

    // trade deadline after week 9
    if (league.week === 9) {
      summary.events.push({ type: 'notice', text: 'The trade deadline has passed.' });
      league.deadlinePassed = true;
    }

    // AI trade activity mid-season
    aiTradePeriod(league);

    // the week is in the books: honours, the award race and the block
    try {
      Spotlight.afterWeek(league, league.week);
    } catch (err) {
      console.error('spotlight update failed', err);
    }

    // stadium / finances refresh monthly-ish
    if (league.week % 4 === 0) refreshFinances(league);

    if (league.week >= REGULAR_WEEKS) {
      // move to playoffs
      beginPlayoffs(league);
      summary.events.push({ type: 'phase', text: 'The regular season is complete. Playoffs are set.' });
      summary.phase = 'playoffs';
    } else {
      league.week++;
    }
    return summary;
  }

  if (league.phase === 'playoffs') {
    try {
      awardWeeklyPracticeXp(league, `po:${league.seasonIndex}:${league.playoffs?.currentRound ?? 0}`);
    } catch (err) {
      console.error('practice xp failed', err);
    }
    const advanced = simulatePlayoffStep(league);
    summary.games = advanced.games;
    summary.events.push(...advanced.events);
    summary.phase = league.phase;
    return summary;
  }

  return summary;
}

/* ============================================================
   FINANCES
   ============================================================ */

export function refreshFinances(league) {
  for (const t of leagueTeams(league)) {
    t.finances = computeFinances(league, t);
  }
}

/* ============================================================
   STANDINGS & PLAYOFFS
   ============================================================ */

/** Determine the 7 playoff seeds for a conference. */
export function conferenceSeeds(league, conf) {
  const teams = conferenceTeams(league, conf);
  const divisionWinners = [];
  const others = [];
  const winnerIds = new Set();
  for (const div of DIVISIONS) {
    const list = sortStandings(divisionTeams(league, conf, div));
    if (list[0]) { divisionWinners.push(list[0]); winnerIds.add(list[0].id); }
    for (let i = 1; i < list.length; i++) others.push(list[i]);
  }
  divisionWinners.sort((a, b) => winPctOf(b) - winPctOf(a)
    || (b.record.confW - b.record.confL) - (a.record.confW - a.record.confL)
    || (b.record.pf - b.record.pa) - (a.record.pf - a.record.pa));
  const wildcards = sortStandings(others).slice(0, 3);
  return [...divisionWinners, ...wildcards].map((t, i) => ({
    seed: i + 1, teamId: t.id,
    divisionWinner: i < 4,
    record: { w: t.record.w, l: t.record.l, t: t.record.t },
  }));
}

export function beginPlayoffs(league) {
  league.phase = 'playoffs';
  league.week = 19;
  // the season is over: pick slots now follow the final standings
  assignDraftPicks(league);
  league.playoffs = {
    year: league.seasonYear,
    seeds: {
      [CONFERENCES[0]]: conferenceSeeds(league, CONFERENCES[0]),
      [CONFERENCES[1]]: conferenceSeeds(league, CONFERENCES[1]),
    },
    rounds: [],
    currentRound: 0,
    champion: null,
    mvp: null,
  };
  // Wild Card weekend games
  const games = [];
  for (const conf of CONFERENCES) {
    const seeds = league.playoffs.seeds[conf];
    const get = (n) => seeds.find((s) => s.seed === n)?.teamId;
    // 2v7, 3v6, 4v5 (1 seed bye)
    games.push({ conf, round: 'Wild Card', home: get(2), away: get(7) });
    games.push({ conf, round: 'Wild Card', home: get(3), away: get(6) });
    games.push({ conf, round: 'Wild Card', home: get(4), away: get(5) });
  }
  league.playoffs.rounds = [{
    name: 'Wild Card', index: 1, games: games.filter((g) => g.home && g.away).map((g) => ({
      ...g, week: 19, result: null, completed: false,
    })),
  }];
  // schedule entries so the UI can show them
  league.schedule = league.schedule.filter((g) => g.week <= REGULAR_WEEKS);
  for (const g of league.playoffs.rounds[0].games) {
    league.schedule.push({
      week: 19, home: g.home, away: g.away, result: null, completed: false,
      playoff: true, round: 'Wild Card', conf: g.conf,
    });
  }
}

/**
 * Simulate the next playoff round.
 */
export function simulatePlayoffStep(league) {
  const po = league.playoffs;
  if (!po || po.champion) return { games: 0, events: [] };

  const events = [];
  let gamesSimulated = 0;
  const round = po.rounds[po.currentRound];
  if (!round) return { games: 0, events: [] };
  const userTeamId = league.playerTeamId;
  const userGame = round.games.find((g) => !g.completed
    && (g.home === userTeamId || g.away === userTeamId)) ?? null;

  // simulate the round's games
  for (const g of round.games) {
    if (g.completed) continue;
    const schedGame = league.schedule.find(
      (s) => s.week === g.week && s.home === g.home && s.away === g.away && s.playoff && !s.completed);
    let result;
    if (schedGame) {
      result = simulateOne(league, schedGame);
    } else {
      const rng2 = league.__rng ?? new RNG(league.seed + 991);
      league.__rng = rng2;
      const fakeGame = { week: g.week, home: g.home, away: g.away };
      result = simulateGame(league, fakeGame, rng2.i(1, 2 ** 30), {
        playoff: true, neutral: round.name === 'Championship',
      });
      applyGameResult(league, fakeGame, result);
      // register on the schedule so the box score is reachable
      league.schedule.push({
        week: g.week, home: g.home, away: g.away, result,
        completed: true, playoff: true, round: round.name, conf: g.conf,
      });
    }
    g.completed = true;
    g.homeScore = result.homeScore;
    g.awayScore = result.awayScore;
    g.winner = result.homeScore > result.awayScore ? g.home : g.away;
    g.result = result;
    gamesSimulated++;
  }

  // build the next round
  const nextIndex = po.currentRound + 1;
  const winners = round.games.filter((g) => g.winner);
  const roundName = round.name;

  if (roundName === 'Wild Card') {
    // Divisional round: 1 seed vs lowest remaining, then the other two
    const nextGames = [];
    for (const conf of CONFERENCES) {
      const seeds = po.seeds[conf];
      const seedOf = (teamId) => seeds.find((s) => s.teamId === teamId)?.seed ?? 99;
      const wcWinners = winners.filter((w) => w.conf === conf).map((w) => w.winner);
      const oneSeed = seeds.find((s) => s.seed === 1)?.teamId;
      const alive = [...wcWinners].sort((a, b) => seedOf(a) - seedOf(b));
      // 1 seed plays the lowest remaining seed
      if (oneSeed && alive.length >= 1) {
        nextGames.push({ conf, round: 'Divisional', home: oneSeed, away: alive[0] });
        if (alive[1] && alive[2]) {
          // remaining two play, higher seed hosts
          const [a2, a3] = [alive[1], alive[2]];
          const host = seedOf(a2) < seedOf(a3) ? a2 : a3;
          const visitor = host === a2 ? a3 : a2;
          nextGames.push({ conf, round: 'Divisional', home: host, away: visitor });
        }
      }
    }
    po.rounds.push({
      name: 'Divisional', index: 2,
      games: nextGames.filter((g) => g.home && g.away).map((g) => ({
        ...g, week: 20, result: null, completed: false,
      })),
    });
    po.currentRound = 1;
    events.push({ type: 'phase', text: 'Divisional round is set.' });
    const userEvent = userPlayoffEvent(userGame, userTeamId, 'Wild Card', 'Divisional');
    if (userEvent) events.push(userEvent);
  } else if (roundName === 'Divisional') {
    const nextGames = [];
    for (const conf of CONFERENCES) {
      const confWinners = winners.filter((w) => w.conf === conf).map((w) => w.winner);
      if (confWinners.length >= 2) {
        const seeds = po.seeds[conf];
        const seedOf = (id) => seeds.find((s) => s.teamId === id)?.seed ?? 99;
        const host = seedOf(confWinners[0]) < seedOf(confWinners[1]) ? confWinners[0] : confWinners[1];
        const visitor = host === confWinners[0] ? confWinners[1] : confWinners[0];
        nextGames.push({ conf, round: 'Conference', home: host, away: visitor });
      }
    }
    po.rounds.push({
      name: 'Conference', index: 3,
      games: nextGames.map((g) => ({ ...g, week: 21, result: null, completed: false })),
    });
    po.currentRound = 2;
    events.push({ type: 'phase', text: 'Conference championships are set.' });
    const userEvent = userPlayoffEvent(userGame, userTeamId, 'Divisional', 'Conference');
    if (userEvent) events.push(userEvent);
  } else if (roundName === 'Conference') {
    const confWinners = winners.map((w) => w.winner);
    if (confWinners.length === 2) {
      // neutral site championship — pick a venue
      const host = confWinners[0];
      po.rounds.push({
        name: 'Championship', index: 4,
        games: [{
          conf: 'NFL', round: 'Championship',
          home: confWinners[0], away: confWinners[1],
          week: 22, result: null, completed: false, neutral: true,
        }],
      });
      po.currentRound = 3;
      events.push({ type: 'phase', text: 'The championship game is set.' });
      const userEvent = userPlayoffEvent(userGame, userTeamId, 'Conference', 'Championship');
      if (userEvent) events.push(userEvent);
    }
  } else if (roundName === 'Championship') {
    const g = round.games[0];
    if (g?.winner) {
      po.champion = g.winner;
      po.mvp = g.result?.mvp ?? null;
      po.championshipScore = { home: g.homeScore, away: g.awayScore, homeId: g.home, awayId: g.away };
      const champion = league.teams[g.winner];
      champion.history.titles.push(league.seasonYear);
      champion.history.championSeasons.push(league.seasonYear);
      champion.history.lastTitle = league.seasonYear;
      addNews(league, {
        type: 'champion',
        headline: `${champion.fullName} win the ${league.seasonYear} championship`,
        body: `${champion.city} defeats ${league.teams[g.winner === g.home ? g.away : g.home].fullName} ${g.winner === g.home ? g.homeScore : g.awayScore}-${g.winner === g.home ? g.awayScore : g.homeScore}.`,
        teamId: champion.id, relatedTeamIds: [g.home, g.away], priority: 3,
        week: league.week, season: league.seasonYear,
      });
      // the championship is added to the one continuous NFL history database
      Legacy.addChampionship(league, {
        team: champion,
        score: po.championshipScore,
        mvp: po.mvp,
        title: `Super Bowl ${Legacy.roman(61 + (league.history.champions ?? [])
          .filter((c) => c && c.era === 'franchise' && c.kind === 'SB').length)}`,
      });
      // championship bonus
      for (const p of champion.roster) {
        p.career = { ...(p.career ?? { seasons: 0, awards: [], proBowls: 0, allPro: 0, titles: 0, teams: [] }) };
        p.career.titles = (p.career.titles ?? 0) + 1;
      }
      try {
        Career.onChampion(league, champion);
      } catch (err) {
        console.error('career champion update failed', err);
      }
      po.currentRound = 4;
      events.push({ type: 'champion', text: `${champion.fullName} are champions.`, teamId: champion.id });
      const userEvent = userPlayoffEvent(userGame, userTeamId, 'Championship', null);
      if (userEvent) events.push(userEvent);
      league.phase = 'awards';
    }
  }

  return { games: gamesSimulated, events };
}

function userPlayoffEvent(game, userId, roundName, nextName) {
  if (!game?.completed) return null;
  const won = game.winner === userId;
  const mine = game.home === userId ? game.homeScore : game.awayScore;
  const theirs = game.home === userId ? game.awayScore : game.homeScore;
  const score = `${mine}-${theirs}`;
  if (roundName === 'Championship') {
    if (won) {
      return {
        type: 'champion',
        title: 'You are champions',
        body: `You won the championship, ${score}. The trophy is yours; announce the awards to open the offseason.`,
      };
    }
    return {
      type: 'eliminate',
      title: 'You are eliminated',
      body: `Your season ends in the championship, ${score}. The rest of the league plays on without you.`,
    };
  }
  if (won) {
    const nextLabel = nextName ? `${nextName} round` : 'next round';
    return {
      type: 'advance',
      title: `You advance to the ${nextLabel}`,
      body: `You won the ${roundName} game ${score}. ${nextLabel} is set.`,
    };
  }
  return {
    type: 'eliminate',
    title: 'You are eliminated',
    body: `Your season ends in the ${roundName}, ${score}. The rest of the postseason plays out without you.`,
  };
}

/**
 * Simulate one specific playoff game from the home screen, leaving the rest
 * of the round alone. The result is written into the bracket, the schedule
 * (so the box score is reachable) and the league, so it survives a reload.
 */
export function simulatePlayoffGame(league, target) {
  const po = league.playoffs;
  if (!po || po.champion || !target) return null;
  const round = po.rounds[po.currentRound];
  if (!round) return null;
  const g = round.games.find((x) => x.home === target.home && x.away === target.away && !x.completed);
  if (!g) return null;

  const rng = league.__rng ?? new RNG(league.seed + 991);
  league.__rng = rng;
  const fake = { week: g.week, home: g.home, away: g.away };
  const result = simulateGame(league, fake, rng.i(1, 2 ** 30), {
    playoff: true,
    neutral: round.name === 'Championship',
  });
  applyGameResult(league, fake, result);
  g.completed = true;
  g.homeScore = result.homeScore;
  g.awayScore = result.awayScore;
  g.winner = result.homeScore > result.awayScore ? g.home : g.away;
  g.result = result;
  const record = {
    week: g.week, home: g.home, away: g.away, result,
    completed: true, playoff: true, round: round.name, conf: g.conf,
  };
  // beginPlayoffs already opened a schedule entry for every Wild Card game:
  // update it rather than leave a phantom unplayed copy behind
  const scheduled = league.schedule.find((s) => s.playoff && s.week === g.week
    && s.home === g.home && s.away === g.away);
  if (scheduled) Object.assign(scheduled, record);
  else league.schedule.push(record);
  return { game: g, result, round };
}

/** Simulate the entire remaining playoffs. */
export function simulateAllPlayoffs(league) {
  let guard = 0;
  while (league.phase === 'playoffs' && guard++ < 10) {
    simulatePlayoffStep(league);
  }
}

/* ============================================================
   END OF SEASON
   ============================================================ */

export function finishSeason(league) {
  const rng = league.__rng ?? new RNG(league.seed + league.seasonIndex * 104729);
  league.__rng = rng;

  // awards
  const awards = computeAwards(rng, league, league.seasonIndex);
  league.history.awards.push({ year: league.seasonYear, awards });
  for (const a of awards) {
    if (!a.playerId) continue;
    const found = findPlayers(league, a.playerId);
    if (!found) continue;
    const c = found.career ?? { seasons: 0, awards: [], proBowls: 0, allPro: 0, titles: 0, teams: [] };
    c.awards = [...(c.awards ?? []), { id: a.id, year: league.seasonYear }];
    found.career = c;
    pushNewsInPlace(league, NEWS_GENERATORS.award({ award: a, season: league.seasonYear }));
  }

  // all pro / pro bowl
  const allPro = computeAllPro(rng, league);
  league.history.allPro = league.history.allPro ?? [];
  league.history.allPro.push({ year: league.seasonYear, team: allPro });
  for (const pos of Object.keys(allPro)) {
    for (const x of allPro[pos]) {
      const p = findPlayers(league, x.id);
      if (!p) continue;
      const c = p.career ?? { seasons: 0, awards: [], proBowls: 0, allPro: 0, titles: 0, teams: [] };
      c.allPro = (c.allPro ?? 0) + 1;
      c.proBowls = (c.proBowls ?? 0) + 1;
      p.career = c;
    }
  }

  // the players' own careers: awards, Pro Bowls and the goals they reach
  try {
    Career.afterSeasonAwards(league, awards, allPro, rng);
  } catch (err) {
    console.error('career awards failed', err);
  }

  // season summary
  const standings = {};
  for (const conf of CONFERENCES) {
    standings[conf] = sortStandings(conferenceTeams(league, conf)).map((t) => ({
      teamId: t.id, w: t.record.w, l: t.record.l, t: t.record.t,
    }));
  }
  league.history.seasons.push({
    year: league.seasonYear,
    champion: league.playoffs?.champion ?? null,
    standings,
    awards: awards.map((a) => ({ id: a.id, playerId: a.playerId, playerName: a.playerName, teamId: a.teamId })),
  });

  // fan & reputation reaction
  for (const t of leagueTeams(league)) {
    const g = t.record.w + t.record.l + t.record.t || 1;
    const wp = (t.record.w + t.record.t * 0.5) / g;
    const madePO = league.playoffs?.seeds
      ? Object.values(league.playoffs.seeds).flat().some((s) => s.teamId === t.id)
      : false;
    const wonTitle = league.playoffs?.champion === t.id;
    const upd = updateFans(rng, t, { wonTitle, madePlayoffs: madePO, winPct: wp,
      capSpaceRatio: 0.1 });
    t.fans = upd.fans;
    t.reputation = upd.reputation;
    t.history.seasons++;
    if (madePO) t.history.playoffApps++;
  }

  league.phase = 'offseason';
  league.week = 23;
  return awards;
}

/* ============================================================
   OFFSEASON
   ============================================================ */

export function startOffseason(league) {
  const rng = league.__rng ?? new RNG(league.seed + league.seasonIndex * 7919 + 13);
  league.__rng = rng;
  league.phase = 'offseason';
  league.week = 23;

  // Age everyone, retire some, tick contracts
  const retirees = [];
  const cap = capForSeason(league.seasonIndex + 1);

  for (const team of leagueTeams(league)) {
    const kept = [];
    for (const p of team.roster) {
      // accumulate career totals before aging
      const withTotals = addCareerSeason(p, p.seasonStats);
      withTotals.career.teams = [...new Set([...(withTotals.career.teams ?? []), team.id])];
      Object.assign(p, withTotals);

      // record peak
      p.peakOverall = Math.max(p.peakOverall ?? 0, p.overall ?? 0);

      // the player's season, his confidence and his own clock, before the call
      try {
        Career.endOfSeason(rng, league, team, p);
      } catch (err) {
        console.error('career season end failed', err);
      }

      // retirement is the player's decision as much as the calendar's
      const decision = p.careerProfile
        ? Career.retirementCheck(rng, p, { league, team })
        : null;
      const retiring = decision ? decision.retire : shouldRetire(rng, p);
      if (retiring) {
        try {
          Career.onRetire(league, team, p, decision?.reason ?? 'age');
        } catch (err) {
          console.error('career retirement failed', err);
        }
        // the wire carries the announcement, with his numbers and honours
        try {
          Spotlight.recordRetirement(league, p, team);
        } catch (err) {
          console.error('retirement announcement failed', err);
        }
        retirees.push({ player: p, team });
        continue;
      }
      const aged = agePlayer(rng, p);
      aged.seasonAggregate = aged.seasonStats;
      aged.seasonStats = emptyPlayerStats(aged.pos);
      // advance contract
      if (aged.contract) {
        const next = tickContract(aged.contract);
        aged.contract = next;
      }
      kept.push(aged);
    }
    team.roster = kept;
  }

  // evaluate the retiring class for the Hall of Fame
  const scoreBoard = retirees
    .map((r) => ({ ...r, score: hallScore(r.player) }))
    .sort((a, b) => b.score - a.score);
  const bestScore = scoreBoard[0]?.score ?? 0;
  const cutLine = Math.max(70, bestScore * 0.82);
  let inductedThisYear = 0;

  for (const r of scoreBoard) {
    r.player.retired = true;
    r.player.finalYear = league.seasonYear;
    // keep the career with the draft class that produced him
    recordRetirement(league, r.player);

    const honours = (r.player.career?.proBowls ?? 0) + (r.player.career?.allPro ?? 0);
    const eligible =
      (r.player.career?.seasons ?? 0) >= 5 &&
      r.score >= cutLine &&
      honours >= 1 &&
      inductedThisYear < 3;
    if (eligible) {
      inductedThisYear++;
      r.player.hof = true;
      r.player.hofScore = r.score;
      const entry = buildHofEntry(r.player);
      entry.score = r.score;
      entry.inductedYear = league.seasonYear + 5;
      entry.deferred = true;
      entry.era = 'franchise';
      entry.teamId = r.team?.id ?? null;
      entry.teams = r.team ? [r.team.id] : [];
      entry.teamsText = r.team?.fullName ?? '';
      league.history.hallOfFame.push(entry);
      try {
        Spotlight.recordHof(league, entry);
      } catch (err) {
        console.error('hall of fame announcement failed', err);
      }
      try {
        Career.onHallOfFame(league, entry, r.player);
      } catch (err) {
        console.error('career hall of fame failed', err);
      }
      Legacy.addTimeline(league, {
        year: league.seasonYear,
        title: `${entry.name} selected to the Hall of Fame`,
        text: `${entry.name} is part of the Hall of Fame class of ${entry.inductedYear} after ${entry.seasons} seasons.`,
        teamId: r.team?.id ?? null,
      });
    }
  }

  // induct previously deferred candidates
  for (const entry of league.history.hallOfFame) {
    if (entry.deferred && (entry.inductedYear ?? 0) <= league.seasonYear) {
      entry.deferred = false;
      entry.inducted = league.seasonYear;
      // the class is introduced with its careers, awards and records
      try {
        Spotlight.recordHof(league, entry);
      } catch (err) {
        console.error('hall of fame announcement failed', err);
      }
      Legacy.addTimeline(league, {
        year: league.seasonYear,
        title: `${entry.name} inducted into the Hall of Fame`,
        text: `${entry.name} enters the Hall of Fame with the class of ${league.seasonYear}.`,
        teamId: entry.teams?.[0] ?? null,
      });
    }
  }
  // coaches and owners enter the same Hall of Fame
  Legacy.evaluateCoaches(league);

  // lay off coaches: teams with new philosophy or poor records
  for (const team of leagueTeams(league)) {
    coachCarousel(rng, league, team);
  }

  // expiring contracts → free agents
  const expiring = [];
  for (const team of leagueTeams(league)) {
    const kept = [];
    for (const p of team.roster) {
      if (!p.contract || (p.contract.years ?? 0) <= 0) {
        expiring.push({
          ...p,
          contract: null,
          teamId: null,
          formerTeam: team.fullName,
        });
        continue;
      }
      kept.push(p);
    }
    team.roster = kept;
  }

  // contract situations reach a head when the contracts tick over
  try {
    Career.checkHoldouts(league, { offseason: true });
  } catch (err) {
    console.error('holdout check failed', err);
  }

  // generate the free agent market
  let market = generateFreeAgents(rng, league, league.seasonIndex + 1);
  market = market.concat(expiring.map((p) => ({
    ...p, freeAgent: true,
    askingPrice: Math.round(marketValue(p, cap) * rng.f(1.0, 1.2)),
    askingYears: rng.i(1, 4),
  })));
  league.freeAgents = sortBy(market, (p) => p.overall, 'desc');

  // fill rosters to minimum with cheap deals before free agency runs
  for (const team of leagueTeams(league)) {
    fillRosterMinimum(rng, league, team);
  }

  // refresh finances and cash
  refreshFinances(league);

  // the combine is its own event before free agency opens
  league.phase = 'combine';
  league.week = 23;
  addNews(league, {
    type: 'league',
    headline: 'Scouting Combine week',
    body: 'Prospects around the country are in Indianapolis for the combine. Free agency opens after the workouts.',
    priority: 2, week: 23, season: league.seasonYear,
  });
}

/** Run the scouting combine, then open free agency. */
export function runCombinePhase(league) {
  if (!league) return null;
  const rng = league.__rng ?? new RNG(league.seed + 1313);
  league.__rng = rng;
  league.phase = 'combine';
  league.week = 23;
  let combine = null;
  try { combine = prepareOffseason(league); } catch (err) { console.error('combine failed', err); }
  league.phase = 'freeagency';
  league.week = 24;
  league.freeAgents = league.freeAgents ?? [];
  addNews(league, {
    type: 'league',
    headline: 'Free agency is open',
    body: `${league.freeAgents.length} players are available on the open market.`,
    priority: 2, week: 24, season: league.seasonYear,
  });
  return { combine };
}

function coachCarousel(rng, league, team) {
  const hc = team.coaches?.HC;
  if (!hc) {
    // hire one
    const { firstName, lastName } = { firstName: rng.pick(FIRST_NAMES), lastName: rng.pick(LAST_NAMES) };
  }
  const wp = (team.record.w + team.record.t * 0.5) / Math.max(1, team.record.w + team.record.l + team.record.t);
  const talent = teamRating(team);
  const underperforming = wp < 0.42 && talent > 79;
  const patience = PHILOSOPHIES.find((p) => p.id === team.philosophy)?.patience ?? 0.7;
  const fireProb = underperforming ? (1 - patience) * 0.85 : (1 - patience) * 0.12;

  if (hc && rng.b(fireProb)) {
    pushNewsInPlace(league, NEWS_GENERATORS.coachFired({
      team, coach: hc, week: 23, season: league.seasonYear,
      reason: `After a ${team.record.w}-${team.record.l} record, ${team.city} is going in a different direction.`,
    }));
    delete team.coaches.HC;
    // promote or hire
    const pool = [];
    for (const c of Object.values(team.coaches)) {
      if (c.id !== hc.id) pool.push(c);
    }
    if (pool.length && rng.b(0.45)) {
      const promote = sortBy(pool, (c) => c.overall)[0];
      const old = team.coaches[promote.role];
      delete team.coaches[promote.role];
      team.coaches.HC = { ...promote, role: 'HC' };
      pushNewsInPlace(league, NEWS_GENERATORS.coachHire({
        team, coach: team.coaches.HC, week: 23, season: league.seasonYear,
      }));
    } else {
      const fresh = generateStaff(rng, team.id, 0.5, league.seasonIndex + 1);
      team.coaches.HC = fresh.HC;
      pushNewsInPlace(league, NEWS_GENERATORS.coachHire({
        team, coach: fresh.HC, week: 23, season: league.seasonYear,
      }));
    }
  }
  // ensure all roles filled
  const need = generateStaff(rng, team.id, 0.5, league.seasonIndex + 1);
  for (const role of ['HC', 'OC', 'DC', 'STC', 'QBC', 'RBC', 'WRC', 'OLC', 'DLC', 'LBC', 'DBC']) {
    if (!team.coaches[role]) team.coaches[role] = need[role];
  }
}

function fillRosterMinimum(rng, league, team) {
  fillRosterTo(rng, league, team, 53);
}

/**
 * Bring a roster to exactly `target` players: surplus is released from
 * overstocked positions, and holes are filled with affordable depth.
 */
function fillRosterTo(rng, league, team, target = 53) {
  const counts = {};
  for (const p of team.roster) counts[p.pos] = (counts[p.pos] || 0) + 1;

  // release surplus from the deepest positions
  let guard = 0;
  while (team.roster.length > target && guard++ < 80) {
    const over = POS_ORDER.filter((pos) => (counts[pos] ?? 0) > (ROSTER_MIN[pos] ?? 0));
    let victim = null;
    if (over.length) {
      over.sort((a, b) => (counts[b] ?? 0) - (counts[a] ?? 0));
      const pos = over[0];
      const list = team.roster
        .filter((p) => p.pos === pos)
        .sort((a, b) => (a.overall ?? 0) - (b.overall ?? 0));
      victim = list[0];
    } else {
      victim = team.roster.slice().sort((a, b) => (a.overall ?? 0) - (b.overall ?? 0))[0];
    }
    if (!victim) break;
    team.roster = team.roster.filter((p) => p.id !== victim.id);
    counts[victim.pos] = (counts[victim.pos] ?? 1) - 1;
  }

  // fill holes with minimum-salary depth
  guard = 0;
  while (team.roster.length < target && guard++ < 90) {
    let pos = null;
    let bestDeficit = 0;
    for (const p of POS_ORDER) {
      const deficit = (ROSTER_TARGET[p] ?? 1) - (counts[p] ?? 0);
      if (deficit > bestDeficit) { bestDeficit = deficit; pos = p; }
    }
    if (!pos) pos = rng.pick(POS_ORDER);

    const player = makePlayer(rng, {
      id: `dep_${team.id}_${guard}_${rng.i(100, 999)}`,
      pos, teamId: team.id, targetOvr: Math.round(rng.f(66, 75)),
      age: rng.i(23, 28), experience: rng.i(0, 5),
      firstName: rng.pick(FIRST_NAMES), lastName: rng.pick(LAST_NAMES),
      college: rng.pick(COLLEGES),
    });
    player.jersey = rng.i(1, 99);
    player.contract = makeContract({
      years: rng.i(1, 2), salary: leagueMinimum(0),
      bonus: 0, guaranteed: 0,
      signedSeason: league.seasonIndex, teamId: team.id,
    });
    team.roster.push(player);
    counts[pos] = (counts[pos] ?? 0) + 1;
  }

  assignDepthChart(team.roster);
}

/* ============================================================
   FREE AGENCY PHASE
   ============================================================ */

export function runFreeAgencyPhase(league) {
  const rng = league.__rng ?? new RNG(league.seed + 4242);
  league.__rng = rng;

  const market = (league.freeAgents ?? []).slice();
  const { market: remaining, log } = runAIFreeAgency(rng, league, market, {
    skipPlayerTeam: true,
    maxSignings: 5,
  });
  league.freeAgents = remaining;

  for (const entry of log) {
    const team = league.teams[entry.teamId];
    const player = team.roster.find((p) => p.id === entry.playerId);
    if (!player) continue;
    pushNewsInPlace(league, NEWS_GENERATORS.signing({
      player, team, contract: player.contract, week: 24, season: league.seasonYear,
    }));
    player.comback = false;
    try {
      Career.onSignedElsewhere(league, player, team, player.contract);
    } catch (err) {
      console.error('career signing failed', err);
    }
  }

  // ensure every team has enough bodies before the draft
  for (const team of leagueTeams(league)) {
    fillRosterMinimum(rng, league, team);
    assignDepthChart(team.roster);
  }

  // pro days are run before the draft, then the class is on the clock
  prepareDraft(league);
  league.phase = 'prodays';
  league.week = 25;
  addNews(league, {
    type: 'league',
    headline: 'Pro days wrap up; the draft is next',
    body: 'The last pro days are in the books. Teams are finalizing their boards before the draft.',
    priority: 2, week: 25, season: league.seasonYear,
  });
  return { signed: log.length, market: remaining.length };
}

/** Sign a player to the user's team. */
export function signFreeAgent(league, team, player, contract) {
  const clone = { ...player, teamId: team.id, contract, freeAgent: false, signedBy: team.id };
  team.roster.push(clone);
  league.freeAgents = (league.freeAgents ?? []).filter((p) => p.id !== player.id);
  assignDepthChart(team.roster);
  pushNewsInPlace(league, NEWS_GENERATORS.signing({
    player: clone, team, contract, week: league.week, season: league.seasonYear,
  }));
  return clone;
}

/* ============================================================
   DRAFT PHASE
   ============================================================ */

export function beginDraft(league) {
  // never wipe a draft that is already under way
  if (league.draft && (league.draft.picks ?? []).length && (league.draft.prospects ?? []).length) return;
  const rng = league.__rng ?? new RNG(league.seed + 5555);
  league.__rng = rng;

  // the class was generated at the start of the regular season; this only
  // fills in a legacy save that has none, then holds the combine and pro days
  prepareDraft(league);
  league.draft = startDraft(league, rng);
  league.phase = 'draft';
  league.week = 25;
}

/** Run every remaining pick, for both the AI clubs and the user's club. */
export function autoDraftAll(league, userTeamId) {
  const rng = league.__rng ?? new RNG(league.seed + 8888);
  league.__rng = rng;
  const draft = league.draft;
  if (!draft || draft.complete) return;
  let guard = 0;
  while (!draft.complete && guard++ < 600) {
    const pick = draft.picks[draft.index];
    if (!pick) break;
    const team = league.teams[pick.teamId];
    const prospect = team?.id === userTeamId
      ? draft.prospects.slice().sort((a, b) => (b.projection ?? 0) - (a.projection ?? 0))[0]
      : DRAFT_MOD.aiPick(rng, draft.prospects, team, pick.round, pick.pick);
    if (!prospect) {
      draft.index++;
      if (draft.index >= draft.picks.length) draft.complete = true;
      continue;
    }
    selectProspect(league, rng, prospect);
  }
}

/** Run all remaining AI picks until it is the user's turn (or the draft ends). */
export function autoDraftUntilUser(league, userTeamId) {
  const rng = league.__rng ?? new RNG(league.seed + 7777);
  league.__rng = rng;
  const draft = league.draft;
  if (!draft || draft.complete) return;

  // if the user has the pick, stop
  let guard = 0;
  while (!draft.complete && guard++ < 400) {
    const pick = draft.picks[draft.index];
    if (!pick) break;
    if (pick.teamId === userTeamId && !pick.prospectId) break;
    aiSelect(league, rng);
  }
}

/** Make one AI pick on the clock. Returns what happened without simming ahead. */
export function aiDraftPick(league) {
  const draft = league?.draft;
  if (!draft || draft.complete) return { ok: false, complete: true };
  const pick = draft.picks[draft.index];
  if (!pick) return { ok: false, complete: true };
  if (pick.teamId === league.playerTeamId) return { ok: false, waitForUser: true };
  const rng = league.__rng ?? new RNG(league.seed + 7777);
  league.__rng = rng;
  const before = draft.results?.length ?? 0;
  const player = aiSelect(league, rng);
  const made = (draft.results?.length ?? 0) > before;
  return { ok: made, complete: !!draft.complete, result: made ? draft.results[draft.results.length - 1] : null, player };
}

function aiSelect(league, rng) {
  const draft = league.draft;
  const pick = draft.picks[draft.index];
  if (!pick) return null;
  const team = league.teams[pick.teamId];
  const { aiPick } = DRAFT_MOD;
  const prospect = aiPick(rng, draft.prospects, team, pick.round, pick.pick);
  if (!prospect) {
    draft.index++;
    if (draft.index >= draft.picks.length) draft.complete = true;
    return null;
  }
  return selectProspect(league, rng, prospect);
}

/** Draft a prospect for the team on the clock. */
export function selectProspect(league, rng, prospect) {
  const draft = league.draft;
  const pick = draft.picks[draft.index];
  if (!pick || !prospect) return null;
  const team = league.teams[pick.teamId];

  draft.picks[draft.index] = { ...pick, prospectId: prospect.id };
  draft.results.push({
    round: pick.round, pick: pick.pick, teamId: pick.teamId,
    prospectId: prospect.id, name: `${prospect.firstName} ${prospect.lastName}`,
    pos: prospect.pos, overall: prospect.overall, potential: prospect.potential,
  });

  // stamp the class so the archive and profile keep the whole story
  const source = (league.draftClass ?? []).find((p) => p.id === prospect.id);
  if (source) {
    source.draftRound = pick.round;
    source.draftPick = pick.pick;
    source.draftTeamId = team.id;
    source.playerId = `p_${team.id}_${prospect.id}`;
    source.scouting = prospect.scouting ?? source.scouting;
  }

  draft.prospects = draft.prospects.filter((p) => p.id !== prospect.id);
  draft.index++;
  if (draft.index >= draft.picks.length) draft.complete = true;
  draft.round = draft.picks[draft.index]?.round ?? draft.round;

  // sign the rookie
  const contract = DRAFT_MOD.rookieDeal(pick.round, pick.pick, capForSeason(league.seasonIndex + 1));
  const rookie = {
    ...prospect,
    teamId: team.id,
    id: `p_${team.id}_${prospect.id}`,
    prospectId: prospect.id,
    prospect: false,
    draftRound: pick.round,
    draftPick: pick.pick,
    draftTeamId: team.id,
    draftYear: league.seasonYear + 1,
    experience: 0,
    age: prospect.age,
    contract: makeContract({
      ...contract,
      signedSeason: league.seasonIndex + 1,
      teamId: team.id,
    }),
  };
  team.roster.push(rookie);
  cutTo(team, rosterLimit(league));
  assignDepthChart(team.roster);
  try {
    const seed = ((league.seed ?? 1) + (rookie.id?.length ?? 0) * 13) >>> 0 || 1;
    Career.ensureCareer(new RNG(seed), rookie, { league, team });
  } catch (err) {
    console.error('career create failed', err);
  }

  // grades + news
  draft.grades = draft.grades ?? {};
  if (pick.round === 1 && pick.pick <= 10) {
    pushNewsInPlace(league, NEWS_GENERATORS.draftPick({
      team, prospect: rookie, round: pick.round, pick: pick.pick, season: league.seasonYear + 1,
    }));
  }
  return rookie;
}

/** Finish the draft, apply grades, stock next year's picks. */
export function finishDraft(league) {
  const draft = league.draft;
  if (!draft) return;
  // skip any remaining picks
  while (!draft.complete && draft.index < draft.picks.length) {
    draft.index++;
  }
  draft.complete = true;

  for (const team of leagueTeams(league)) {
    const g = gradeDraft(draft, team.id);
    draft.grades[team.id] = g;
  }

  // keep the class forever: every prospect, pick, grade and career
  archiveDraftClass(league, draft);
  league.lastDraft = draft;
  league.draft = null;

  // keep every future pick trade intact; the drafted year is retired and a
  // fresh third year is added for every club
  const draftedYear = draft.year ?? league.draftClassInfo?.classYear ?? league.seasonYear + 1;
  assignDraftPicks(league, draftedYear + 1);

  league.phase = 'trainingcamp';
  league.week = 26;
}

/* ============================================================
   TRAINING CAMP / NEW SEASON
   ============================================================ */

export function runTrainingCamp(league) {
  const rng = league.__rng ?? new RNG(league.seed + 9091);
  league.__rng = rng;

  // camp practices bank XP before the new season resets the stat sheets
  try { awardWeeklyPracticeXp(league, `camp:${league.seasonIndex}`); } catch (err) { console.error('camp practice xp failed', err); }

  const devLog = [];
  for (const team of leagueTeams(league)) {
    const staff = team.coaches;
    for (const p of team.roster) {
      const group = groupOf(p.pos);
      const coachRating = devRatingForGroup(staff, group);
      const games = p.seasonStats?.games ?? 0;
      const res = developPlayer(rng, p, {
        coachDevRating: coachRating,
        gamesPlayed: games || 14,
        teamStrength: 0.5,
      });
      Object.assign(p, res.player);
      if (Math.abs(res.overallDelta) >= 3) {
        devLog.push({ teamId: team.id, playerId: p.id, name: `${p.firstName} ${p.lastName}`,
          pos: p.pos, delta: res.overallDelta, overall: p.overall });
      }
    }
    assignDepthChart(team.roster);
  }

  // trim rosters to 53
  for (const team of leagueTeams(league)) {
    trimRoster(league, rng, team);
  }

  // remember this season's finish, so next year's pick slots are set from it
  for (const t of leagueTeams(league)) {
    const g = t.record.w + t.record.l + t.record.t;
    t.__prevWinPct = g ? (t.record.w + t.record.t * 0.5) / g : 0.5;
  }

  // new season
  league.seasonIndex++;
  league.seasonYear++;
  league.week = 0;
  league.phase = 'preseason';
  league.preseasonWeek = 1;
  league.capBySeason[league.seasonIndex] = capForSeason(league.seasonIndex);
  league.playoffs = null;
  league.freeAgents = [];
  league.deadlinePassed = false;

  // reset records & season stats
  for (const team of leagueTeams(league)) {
    team.record = { w: 0, l: 0, t: 0, pf: 0, pa: 0, divW: 0, divL: 0, confW: 0, confL: 0, streak: 0, lastResult: null };
    team.preseasonRecord = { w: 0, l: 0, t: 0, pf: 0, pa: 0 };
    team.seasonStats = {};
    team.deadMoney = 0;
    for (const p of team.roster) {
      p.seasonStats = emptyPlayerStats(p.pos);
      p.seasonAggregate = null;
      p.form = 0;
      p.comback = false;
    }
    team.finances = computeFinances(league, team);
  }

  // store last standings for next year's schedule pairings
  league.lastStandings = {};
  for (const conf of CONFERENCES) {
    for (const div of DIVISIONS) {
      league.lastStandings[`${conf}_${div}`] = sortStandings(divisionTeams(league, conf, div)).map((t) => t.id);
    }
  }

  // new schedule, and exactly one new draft class for the new season
  league.schedule = buildSchedule(league, rng);
  assignDraftPicks(league);
  league.draft = null;
  ensureDraftClass(league);

  addNews(league, {
    type: 'league',
    headline: `${league.seasonYear} season is underway`,
    body: 'Training camp is complete and a new season begins.',
    priority: 2, week: 0, season: league.seasonYear,
  });

  // the players whose deals end with this season, and the club is told
  try {
    Career.ensureLeague(league);
    Career.electCaptains(league);
    Career.notifyExpiring(league, league.teams[league.playerTeamId]);
  } catch (err) {
    console.error('contract watch failed', err);
  }

  return devLog;
}

function groupOf(pos) {
  if (['QB'].includes(pos)) return 'QB';
  if (['RB', 'FB'].includes(pos)) return 'RB';
  if (['WR', 'TE'].includes(pos)) return 'REC';
  if (['LT', 'LG', 'C', 'RG', 'RT'].includes(pos)) return 'OL';
  if (['DE', 'DT'].includes(pos)) return 'DL';
  if (['OLB', 'ILB'].includes(pos)) return 'LB';
  if (['CB', 'FS', 'SS'].includes(pos)) return 'DB';
  return 'ST';
}

function trimRoster(league, rng, team) {
  fillRosterTo(rng, league, team, 53);
}

/** Cut the lowest-rated non-specialists until a roster is at the limit. */
function cutTo(team, limit) {
  while (team.roster.length > limit) {
    let idx = -1;
    for (let i = 0; i < team.roster.length; i++) {
      const p = team.roster[i];
      if (['K', 'P', 'LS', 'QB'].includes(p.pos)) continue;
      if (idx < 0 || (p.overall ?? 50) < (team.roster[idx].overall ?? 50)) idx = i;
    }
    if (idx < 0) break;
    team.roster.splice(idx, 1);
  }
}

/* ============================================================
   AI TRADES
   ============================================================ */

export function aiTradePeriod(league) {
  const rng = league.__rng ?? new RNG(league.seed + 1234);
  league.__rng = rng;
  const teams = leagueTeams(league).filter((t) => t.id !== league.playerTeamId);
  if (teams.length < 2) return [];
  const moves = [];

  // each week, a couple of AI teams try to make a deal
  const attempts = rng.i(0, 2);
  for (let i = 0; i < attempts; i++) {
    const a = rng.pick(teams);
    const b = rng.pick(teams.filter((t) => t.id !== a.id));
    const proposal = proposeAITrade(rng, league, a, b);
    if (!proposal) continue;
    // a receives proposal.incoming (a player of b) and gives up proposal.outgoing
    const evalRes = evaluateTrade(rng, league, a, proposal.incoming, proposal.outgoing);
    if (!evalRes.accept) continue;
    const trade = {
      a: a.id, b: b.id,
      aSends: proposal.outgoing,
      bSends: proposal.incoming,
    };
    applyTradeInPlace(league, trade);
    moves.push(trade);
    pushNewsInPlace(league, NEWS_GENERATORS.trade({
      a, b, aSends: trade.aSends, bSends: trade.bSends, week: league.week, season: league.seasonYear,
    }));
  }
  return moves;
}

function applyTradeInPlace(league, trade) {
  applyTrade(league, trade);
  assignDepthChart(league.teams[trade.a].roster);
  assignDepthChart(league.teams[trade.b].roster);
}

/* ============================================================
   HELPERS
   ============================================================ */

function findPlayers(league, id) {
  for (const t of leagueTeams(league)) {
    const p = t.roster.find((x) => x.id === id);
    if (p) return p;
  }
  return null;
}

export { findPlayers };
