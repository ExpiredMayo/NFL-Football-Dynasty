/* ============================================================
   news.js — dynamic league news generation
   ============================================================ */

import { uid } from '../core/util.js';

/** Priority: 3 = headline, 2 = notable, 1 = routine */
export function newsItem({ type = 'league', headline, body = '', teamId = null, relatedTeamIds = [], priority = 1, week, season, phase, playerId = null }) {
  return {
    id: uid('n'), type, headline, body, teamId, relatedTeamIds,
    priority, week, season, phase, playerId,
    ts: Date.now(), read: false,
  };
}

const nameOf = (p) => (p ? `${p.firstName} ${p.lastName}` : 'A player');

/** Plain, save-safe summary of one side of a trade for later analysis. */
export function tradeAssetSummary(assets) {
  return (assets ?? []).map((x) => (x.type === 'player'
    ? {
      kind: 'player', id: x.player.id, name: nameOf(x.player), pos: x.player.pos,
      overall: x.player.overall ?? null, potential: x.player.potential ?? null,
      age: x.player.age ?? null, depth: x.player.depth ?? null,
      contractYears: x.player.contract?.years ?? null,
      salary: x.player.contract?.salary ?? null,
    }
    : {
      kind: 'pick', round: x.round, pick: x.pick ?? null,
      originalTeamId: x.originalTeamId ?? null,
    }));
}

export function tradeDetailsFor(aId, bId, aSends, bSends) {
  return { aId, bId, aSends: tradeAssetSummary(aSends), bSends: tradeAssetSummary(bSends) };
}

/* ---------------- generators ---------------- */

export const NEWS_GENERATORS = {
  gameResult(ctx) {
    const { game, home, away, week, season } = ctx;
    const winner = game.homeScore > game.awayScore ? home : away;
    const loser = winner.id === home.id ? away : home;
    const ws = Math.max(game.homeScore, game.awayScore);
    const ls = Math.min(game.homeScore, game.awayScore);
    const close = ws - ls <= 7;
    const blowout = ws - ls >= 21;
    const upset = winner.record.w + winner.record.l > 0 ? false : false;

    const mvp = game.mvp;
    let headline;
    let body;
    if (close && game.ot) {
      headline = `${winner.fullName} win an overtime thriller against ${loser.fullName}, ${ws}-${ls}`;
      body = `It took extra football. ${mvp ? `${mvp.name} led the way for ${winner.city}.` : `${winner.city} found a way.`}`;
    } else if (blowout) {
      headline = `${winner.fullName} dominate ${loser.fullName}, ${ws}-${ls}`;
      body = `A one-sided affair. ${mvp ? `${mvp.name} was the standout performer.` : `${winner.city} controlled every phase.`}`;
    } else {
      headline = `${winner.fullName} take down ${loser.fullName}, ${ws}-${ls}`;
      body = mvp ? `${mvp.name} was instrumental in the result.` : `${winner.city} did enough to win.`;
    }
    return newsItem({
      type: 'game', headline, body, teamId: winner.id,
      relatedTeamIds: [winner.id, loser.id],
      priority: close || blowout ? 2 : 1,
      week, season,
    });
  },

  injury(ctx) {
    const { player, team, injury, week, season } = ctx;
    if (!injury) return null;
    const severe = injury.severity === 'severe';
    return newsItem({
      type: 'injury',
      headline: `${team.name} lose ${player.pos} ${nameOf(player)} to ${injury.type}`,
      body: `${nameOf(player)} is expected to miss ${injury.weeksTotal} week${injury.weeksTotal === 1 ? '' : 's'}. ${severe ? 'A significant blow to the roster.' : 'The team will need to shuffle the depth chart.'}`,
      teamId: team.id, relatedTeamIds: [team.id], playerId: player.id,
      priority: severe ? 3 : 2, week, season,
    });
  },

  signing(ctx) {
    const { player, team, contract, week, season } = ctx;
    const big = (player.overall ?? 0) >= 86;
    return newsItem({
      type: 'signing',
      headline: `${team.fullName} sign ${player.pos} ${nameOf(player)}`,
      body: `${nameOf(player)} (${player.overall} OVR, age ${player.age}) agrees to a ${contract.years}-year deal worth $${(contract.salary / 1e6).toFixed(1)}M per season.`,
      teamId: team.id, relatedTeamIds: [team.id], playerId: player.id,
      priority: big ? 3 : 2, week, season,
    });
  },

  release(ctx) {
    const { player, team, week, season } = ctx;
    return newsItem({
      type: 'release',
      headline: `${team.fullName} release ${player.pos} ${nameOf(player)}`,
      body: `The move clears cap space and opens a roster spot in ${team.city}.`,
      teamId: team.id, relatedTeamIds: [team.id], playerId: player.id,
      priority: 1, week, season,
    });
  },

  trade(ctx) {
    const { a, b, aSends, bSends, week, season } = ctx;
    const pickText = (x) => `${x.round === 1 ? '1st' : x.round === 2 ? '2nd' : x.round === 3 ? '3rd' : `${x.round}th`}-round pick${x.pick ? ` (No. ${x.pick})` : ''}`;
    const desc = (assets) => assets.map((x) =>
      x.type === 'player' ? `${x.player.pos} ${nameOf(x.player)}` : pickText(x)).join(', ');
    const item = newsItem({
      type: 'trade',
      headline: `Trade: ${a.fullName} and ${b.fullName} swap ${aSends.length + bSends.length} asset${aSends.length + bSends.length === 1 ? '' : 's'}`,
      body: `${a.city} acquires ${desc(bSends) || 'nothing'}; ${b.city} acquires ${desc(aSends) || 'nothing'}.`,
      teamId: a.id, relatedTeamIds: [a.id, b.id],
      priority: 3, week, season,
    });
    item.tradeDetails = tradeDetailsFor(a.id, b.id, aSends, bSends);
    return item;
  },

  draftPick(ctx) {
    const { team, prospect, round, pick, season } = ctx;
    const topTen = round === 1 && pick <= 10;
    return newsItem({
      type: 'draft',
      headline: topTen
        ? `With the ${pick}${pick === 1 ? 'st' : pick === 2 ? 'nd' : pick === 3 ? 'rd' : 'th'} pick, ${team.fullName} select ${prospect.pos} ${nameOf(prospect)}`
        : `${team.fullName} select ${prospect.pos} ${nameOf(prospect)} in Round ${round}`,
      body: `${nameOf(prospect)} out of ${prospect.college} — projected ${prospect.overall} overall.`,
      teamId: team.id, relatedTeamIds: [team.id], playerId: prospect.id,
      priority: topTen ? 3 : round <= 3 ? 2 : 1,
      week: 0, season,
    });
  },

  coachHire(ctx) {
    const { team, coach, week, season } = ctx;
    return newsItem({
      type: 'coach',
      headline: `${team.fullName} hire ${nameOf(coach)} as ${coach.role === 'HC' ? 'head coach' : 'assistant'}`,
      body: `${nameOf(coach)} brings a ${coach.overall.toFixed(0)} overall coaching grade to ${team.city}.`,
      teamId: team.id, relatedTeamIds: [team.id],
      priority: 2, week, season,
    });
  },

  coachFired(ctx) {
    const { team, coach, week, season, reason } = ctx;
    return newsItem({
      type: 'coach',
      headline: `${team.fullName} fire head coach ${nameOf(coach)}`,
      body: reason || `After a ${team.record.w}-${team.record.l} season, ${team.city} is moving in a new direction.`,
      teamId: team.id, relatedTeamIds: [team.id],
      priority: 3, week, season,
    });
  },

  retirement(ctx) {
    const { player, team, season } = ctx;
    const great = (player.peakOverall ?? player.overall ?? 0) >= 88;
    return newsItem({
      type: 'retirement',
      headline: great
        ? `${nameOf(player)} announces retirement after ${player.career?.seasons ?? 0} seasons`
        : `${team ? `${team.name} ` : ''}${player.pos} ${nameOf(player)} retires`,
      body: great
        ? `${nameOf(player)} finishes with ${player.career?.proBowls ?? 0} Pro Bowls and ${player.career?.titles ?? 0} championships.`
        : `${nameOf(player)} steps away after ${player.age} years of age and ${player.career?.seasons ?? 0} professional seasons.`,
      teamId: team?.id ?? null, relatedTeamIds: team ? [team.id] : [], playerId: player.id,
      priority: great ? 3 : 1, week: 0, season,
    });
  },

  award(ctx) {
    const { award, season } = ctx;
    return newsItem({
      type: 'award',
      headline: `${award.playerName} named ${AWARD_LABEL[award.id] ?? award.id}`,
      body: award.stats ? `${award.pos} — ${award.stats}` : `${award.pos}`,
      teamId: award.teamId, relatedTeamIds: [award.teamId], playerId: award.playerId,
      priority: 3, week: 0, season,
    });
  },

  champion(ctx) {
    const { team, season, round } = ctx;
    return newsItem({
      type: 'champion',
      headline: `${team.fullName} are champions of the ${season} season`,
      body: `${team.city} wins the title${round ? ` in the ${round}` : ''}. A parade is expected.`,
      teamId: team.id, relatedTeamIds: [team.id],
      priority: 3, week: 0, season,
    });
  },

  streak(ctx) {
    const { team, streak, week, season } = ctx;
    const winning = streak > 0;
    const n = Math.abs(streak);
    return newsItem({
      type: 'streak',
      headline: winning
        ? `${team.fullName} riding a ${n}-game winning streak`
        : `${team.fullName} have lost ${n} straight`,
      body: winning
        ? `${team.city} is climbing the standings at the right time.`
        : `Pressure is building in ${team.city} after another defeat.`,
      teamId: team.id, relatedTeamIds: [team.id],
      priority: n >= 4 ? 2 : 1, week, season,
    });
  },

  milestone(ctx) {
    const { player, team, text, week, season } = ctx;
    return newsItem({
      type: 'milestone',
      headline: text,
      body: `${team ? `${team.city} celebrates ` : ''}${nameOf(player)}.`,
      teamId: team?.id ?? null, relatedTeamIds: team ? [team.id] : [], playerId: player.id,
      priority: 2, week, season,
    });
  },
};

const AWARD_LABEL = {
  MVP: 'Most Valuable Player', OPOY: 'Offensive Player of the Year',
  DPOY: 'Defensive Player of the Year', OROY: 'Offensive Rookie of the Year',
  DROY: 'Defensive Rookie of the Year', COY: 'Coach of the Year',
  CPOY: 'Comeback Player of the Year',
};

/** Push a news item into the league feed with sensible limits. */
export function pushNews(league, item) {
  if (!item) return league;
  const news = [item, ...(league.news ?? [])];
  if (news.length > 400) news.length = 400;
  return { ...league, news };
}

/** News relevant to a specific team. */
export function teamNews(league, teamId, limit = 30) {
  return (league.news ?? [])
    .filter((n) => n.teamId === teamId || (n.relatedTeamIds ?? []).includes(teamId))
    .slice(0, limit);
}

/** Headlines only (major stories). */
export function headlines(league, limit = 8) {
  return (league.news ?? [])
    .filter((n) => n.priority >= 2)
    .slice(0, limit);
}
