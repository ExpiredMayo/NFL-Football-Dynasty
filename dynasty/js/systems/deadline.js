/* ============================================================
   deadline.js — the trade deadline
   ============================================================
   The league's trade deadline is a moment, not a switch. In the
   weeks before it, clubs take stock: contenders look for the
   veteran who puts them over the top, rebuilding clubs listen on
   their older players, and unpaid or unhappy players start to
   wonder where they will be playing next season.

   Everything here is built from what the simulation already
   knows: the standings, the rosters, the salary cap, the draft
   picks, each player's career profile and the trade values. A
   reported discussion is never dressed up as a completed trade.
   ============================================================ */

import { RNG } from '../core/rng.js';
import { clamp, round, uid, num, money, recordStr } from '../core/util.js';
import { newsItem, tradeDetailsFor } from './news.js';
import { evaluateTrade, applyTrade, pickPoints, tradeBlockOf } from './trades.js';
import { picksStartYear } from './draft.js';
import { playerTradePoints, playerValue } from '../core/player.js';
import { teamNeeds, rosterAvgAge, assignDepthChart } from '../core/roster.js';
import { capForSeason, teamCapSpace, capHitTotal } from '../core/contracts.js';
import { rosterLimit } from '../core/league.js';
import * as Career from './career.js';

export const DEADLINE_VERSION = 1;
export const DEADLINE_WEEK = 9;

function deadlineRng(league, salt = 0) {
  const seed = ((league?.seed ?? 1) * 2654435761
    + (league?.seasonIndex ?? 0) * 3571 + salt) >>> 0;
  return new RNG(seed || 1);
}

function pushDeadlineNews(league, item) {
  if (!league || !item) return null;
  league.news = [item, ...(league.news ?? [])];
  if (league.news.length > 500) league.news.length = 500;
  return item;
}

function teamName(team) {
  return team?.fullName ?? 'The club';
}

function personName(p) {
  return `${p?.firstName ?? ''} ${p?.lastName ?? ''}`.trim() || 'A player';
}

function recordOf(team) {
  return recordStr(team?.record?.w ?? 0, team?.record?.l ?? 0, team?.record?.t ?? 0);
}

function winPct(team) {
  const g = (team?.record?.w ?? 0) + (team?.record?.l ?? 0) + (team?.record?.t ?? 0);
  return g ? ((team.record.w ?? 0) + (team.record.t ?? 0) * 0.5) / g : 0.5;
}

/** The league's trade deadline state for the current season. */
export function ensureDeadline(league) {
  if (!league) return null;
  const d = league.deadline;
  if (!d || d.version !== DEADLINE_VERSION || d.seasonIndex !== league.seasonIndex) {
    league.deadline = {
      version: DEADLINE_VERSION,
      seasonIndex: league.seasonIndex,
      year: league.seasonYear,
      week: DEADLINE_WEEK,
      done: false,
      passedAt: null,
      rumors: [],
      trades: [],
      buyers: [],
      sellers: [],
      candidates: [],
      rumorsWeek: -1,
      updatedWeek: -1,
      updatedAt: Date.now(),
    };
  }
  return league.deadline;
}

/* ============================================================
   THE MARKET
   ============================================================ */

function buyerNeed(team) {
  return (teamNeeds(team) ?? []).slice(0, 3).map((n) => n.pos);
}

function candidateReasons(player) {
  const reasons = [];
  const profile = player.careerProfile;
  if (!profile) return reasons;
  if (player.tradeBlock) reasons.push('on the trade block');
  if (profile.holdout?.status === 'open') {
    reasons.push(profile.holdout.kind === 'trade' ? 'asked to be traded' : 'contract unresolved');
  }
  if ((profile.confidence ?? 60) < 42) reasons.push('unhappy with his situation');
  if ((profile.loyalty ?? 50) < 38 && player.contract && player.contract.years <= 1) {
    reasons.push('unlikely to re-sign');
  }
  if ((player.depth ?? 99) > 1 && (player.overall ?? 0) >= 76) reasons.push('backup behind a starter');
  if ((player.age ?? 0) >= 31) reasons.push('veteran');
  if (player.contract && player.contract.years <= 1 && (player.overall ?? 0) >= 80) {
    reasons.push('expiring contract');
  }
  return reasons;
}

/**
 * Take the league's pulse: who is buying, who is selling and which
 * players could be on the move.
 */
export function marketSnapshot(league) {
  const d = ensureDeadline(league);
  if (!league || !d) return null;
  const buyers = [];
  const sellers = [];
  const candidates = [];
  const teams = league.teamOrder.map((id) => league.teams[id]).filter(Boolean);

  for (const team of teams) {
    const wp = winPct(team);
    const need = buyerNeed(team);
    const avgAge = rosterAvgAge(team.roster ?? []);
    const space = teamCapSpace(team.roster ?? [], league.seasonIndex);
    const isUser = team.id === league.playerTeamId;
    const games = (team.record?.w ?? 0) + (team.record?.l ?? 0) + (team.record?.t ?? 0);
    if (games === 0) continue;

    const buying = wp >= 0.5 && need.length > 0 && space > 4_000_000;
    const selling = wp <= 0.42 || avgAge >= 29.5 || (team.philosophy === 'rebuild' && wp < 0.52);
    if (buying) {
      buyers.push({
        teamId: team.id, isUser, record: recordOf(team), winPct: round(wp, 3),
        needs: need, space,
        reason: wp >= 0.62 ? 'championship window' : 'in the hunt',
      });
    }
    if (selling) {
      sellers.push({
        teamId: team.id, isUser, record: recordOf(team), winPct: round(wp, 3),
        avgAge: Math.round(avgAge), space,
        reason: avgAge >= 29.5 ? 'aging roster' : wp <= 0.3 ? 'rebuild' : 'listening',
      });
    }
    for (const p of team.roster ?? []) {
      const reasons = candidateReasons(p);
      if (!reasons.length) continue;
      if ((p.overall ?? 0) < 70 && (p.potential ?? 0) < 78) continue;
      candidates.push({
        playerId: p.id, teamId: team.id, teamAbbr: team.abbr, isUser,
        name: personName(p), pos: p.pos, age: p.age, overall: p.overall ?? 0,
        value: playerTradePoints(p), reasons,
        askingCap: p.contract ? capHitTotal(p.contract) : 0,
      });
    }
  }

  buyers.sort((a, b) => b.winPct - a.winPct);
  sellers.sort((a, b) => a.winPct - b.winPct);
  candidates.sort((a, b) => b.value - a.value);
  d.buyers = buyers.slice(0, 12);
  d.sellers = sellers.slice(0, 12);
  d.candidates = candidates.slice(0, 18);
  d.updatedWeek = league.week ?? 0;
  d.updatedAt = Date.now();
  return d;
}

/* ============================================================
   REPORTED DISCUSSIONS
   ============================================================ */

function addRumor(league, d, out, rumor) {
  const item = newsItem({
    type: 'rumor',
    headline: rumor.headline,
    body: rumor.body,
    teamId: rumor.teamId ?? null,
    relatedTeamIds: rumor.relatedTeamIds ?? [rumor.teamId].filter(Boolean),
    playerId: rumor.playerId ?? null,
    priority: rumor.priority ?? 2,
    week: league.week ?? 0,
    season: league.seasonYear,
    phase: league.phase,
  });
  pushDeadlineNews(league, item);
  const entry = {
    id: uid('rum'), week: league.week ?? 0, season: league.seasonYear,
    headline: rumor.headline, body: rumor.body,
    teamId: rumor.teamId ?? null, buyerId: rumor.buyerId ?? null,
    sellerId: rumor.sellerId ?? null, playerId: rumor.playerId ?? null,
    confirmed: false, kind: rumor.kind ?? 'discussion',
  };
  d.rumors.unshift(entry);
  if (d.rumors.length > 40) d.rumors.length = 40;
  if (out) out.push({ type: 'rumor', rumor: entry });
  return entry;
}

function rumorsForWeek(league, d, week, out) {
  const rng = deadlineRng(league, 1000 + week * 31);
  const snapshot = marketSnapshot(league) ?? d;
  const buyers = (snapshot.buyers ?? []).filter((b) => !b.isUser);
  const sellers = (snapshot.sellers ?? []).filter((s) => !s.isUser);
  const candidates = snapshot.candidates ?? [];
  const made = [];
  const used = new Set();
  const weekLabel = week === 8 ? 'Deadline week' : `Week ${week}`;

  // 1) a contender shopping for help
  if (buyers.length) {
    const buyer = buyers[Math.min(buyers.length - 1, rng.i(0, 2))] ?? buyers[0];
    const team = league.teams[buyer.teamId];
    const need = buyer.needs?.[0] ?? 'help';
    made.push(addRumor(league, d, out, {
      kind: 'buyer',
      headline: `${teamName(team)} expected to shop for ${need} help before the deadline`,
      body: `${weekLabel}: the ${recordOf(team)} are ${buyer.reason === 'championship window' ? 'in a championship window' : 'in the playoff hunt'}, and the front office is expected to look outside the building for ${need} depth. Rival clubs have been told they are willing to move draft capital.`,
      teamId: team.id, buyerId: team.id,
      priority: buyer.winPct >= 0.65 ? 2 : 1,
    }));
  }

  // 2) a seller taking calls on a veteran
  if (sellers.length) {
    let eligible = sellers.filter((s) => !made.some((m) => m.sellerId === s.teamId));
    if (!eligible.length) eligible = sellers;
    const seller = eligible[rng.i(0, eligible.length - 1)];
    const team = league.teams[seller.teamId];
    const canMove = candidates.filter((c) => c.teamId === seller.teamId && !used.has(c.playerId));
    const target = canMove[0] ?? candidates.find((c) => c.teamId === seller.teamId);
    if (target) {
      used.add(target.playerId);
      made.push(addRumor(league, d, out, {
        kind: 'seller',
        headline: `Rival executives expect ${teamName(team)} to listen on ${target.pos} ${target.name}`,
        body: `${weekLabel}: ${team.city} are ${seller.reason === 'rebuild' ? 'rebuilding' : seller.reason === 'aging roster' ? 'carrying an aging roster' : 'taking a long look at their future'}, and executives around the league expect them to listen on the ${target.age}-year-old ${target.pos}. No trade has been agreed.`,
        teamId: team.id, sellerId: team.id, playerId: target.playerId,
        priority: (target.overall ?? 0) >= 88 ? 2 : 1,
      }));
    }
  }

  // 3) two clubs reported to have talked
  if (buyers.length && sellers.length) {
    const buyer = buyers[rng.i(0, Math.min(1, buyers.length - 1))];
    const buyerTeam = league.teams[buyer.teamId];
    const fits = (d.candidates ?? []).filter((c) => !c.isUser
      && c.teamId !== buyer.teamId
      && (buyer.needs ?? []).includes(c.pos)
      && !used.has(c.playerId)
      && sellers.some((s) => s.teamId === c.teamId));
    const target = fits[0];
    if (target) {
      const sellerTeam = league.teams[target.teamId];
      used.add(target.playerId);
      made.push(addRumor(league, d, out, {
        kind: 'discussion',
        headline: `Reported discussions: ${teamName(buyerTeam)} and ${teamName(sellerTeam)} have talked about ${target.pos} ${target.name}`,
        body: `${weekLabel}: people with knowledge of the talks say the two clubs have discussed a package for the ${target.age}-year-old ${target.pos}. The discussions are described as preliminary, and no compensation has been agreed.`,
        teamId: buyerTeam.id, buyerId: buyerTeam.id, sellerId: sellerTeam.id,
        playerId: target.playerId, priority: 2,
      }));
    }
  }

  // 4) the user's own player attracting interest
  const mine = candidates.filter((c) => c.isUser && !used.has(c.playerId));
  if (mine.length && rng.b(0.75)) {
    const target = mine[0];
    const team = league.teams[target.teamId];
    made.push(addRumor(league, d, out, {
      kind: 'interest',
      headline: `${target.pos} ${target.name} drawing interest ahead of the deadline`,
      body: `${weekLabel}: rival clubs have asked about the ${target.age}-year-old ${target.pos}. ${team?.fullName ?? 'His club'} have not indicated a willingness to move him, but the interest is real and the deadline is approaching.`,
      teamId: team?.id ?? null, playerId: target.playerId, priority: 1,
    }));
  }

  // 5) a rebuilding club open for business
  const seller = sellers.find((s) => s.reason === 'rebuild' || s.reason === 'aging roster');
  if (seller && made.length < 3) {
    const team = league.teams[seller.teamId];
    made.push(addRumor(league, d, out, {
      kind: 'seller',
      headline: `${teamName(team)} open to moving veterans for picks`,
      body: `${weekLabel}: ${team.city} are ${seller.reason === 'rebuild' ? 'in a rebuild' : 'an aging team'} and have let it be known they will listen on older players. They are said to value draft picks and younger, cheaper options.`,
      teamId: team.id, sellerId: team.id, priority: 1,
    }));
  }

  // make sure every week has a deadline watch note
  if (!made.length) {
    made.push(addRumor(league, d, out, {
      kind: 'watch',
      headline: `${weekLabel}: the phones stay quiet across the league`,
      body: 'No clubs have been reported in substantive trade discussions. Front offices are still assessing their rosters as the deadline approaches.',
      priority: 1,
    }));
  }
  return made;
}

/* ============================================================
   DEADLINE DAY
   ============================================================ */

function returnPlayerFor(league, buyer, target) {
  if (!buyer || !target) return null;
  const targetVal = Math.max(1, playerTradePoints(target));
  const pool = (buyer.roster ?? [])
    .filter((p) => p && p.id !== target.id)
    .map((p) => ({ p, value: playerTradePoints(p), depth: p.depth ?? 99 }))
    .filter((x) => x.value > 0 && x.value <= targetVal * 0.95)
    .filter((x) => !['QB', 'K', 'P', 'LS'].includes(x.p.pos) || (x.depth ?? 2) > 1);
  if (!pool.length) {
    // no obvious throw-in: any depth player is still better than no deal
    const fallback = (buyer.roster ?? [])
      .filter((p) => p && p.id !== target.id)
      .map((p) => ({ p, value: playerTradePoints(p), depth: p.depth ?? 99 }))
      .filter((x) => x.value > 0)
      .sort((a, b) => a.value - b.value);
    return fallback[0]?.p ?? null;
  }
  // a backup or a depth piece goes back, not a starter the buyer counts on
  pool.sort((a, b) => (a.depth > 1 ? 0 : 1) - (b.depth > 1 ? 0 : 1)
    || a.value - b.value);
  return pool[0].p;
}

function buildDeadlinePackage(league, buyer, seller, target) {
  const rng = deadlineRng(league, 4400 + (target.id?.length ?? 0));
  const returnPlayer = returnPlayerFor(league, buyer, target);
  if (!returnPlayer) return null;
  const returnAsset = { type: 'player', player: returnPlayer };
  const targetAsset = { type: 'player', player: target };

  // the buyer cannot take on more money than the cap allows, and the
  // swap keeps both clubhouses legal
  const targetCap = target.contract ? capHitTotal(target.contract) : 0;
  const returnCap = returnPlayer.contract ? capHitTotal(returnPlayer.contract) : 0;
  const space = teamCapSpace(buyer.roster ?? [], league.seasonIndex);
  if (targetCap - returnCap > space + 1_500_000) return null;
  const limit = rosterLimit(league);
  if ((buyer.roster ?? []).length > limit || (seller.roster ?? []).length > limit) return null;

  const incoming = [returnAsset];
  const outgoing = [targetAsset];
  const startYear = picksStartYear(league);
  const picks = (buyer.draftPicks ?? []).map((dp) => {
    const year = dp.year ?? startYear;
    const yearsAhead = Math.max(0, year - startYear);
    return {
      asset: { type: 'pick', year, round: dp.round, pick: dp.pick, originalTeamId: dp.originalTeamId ?? buyer.id },
      value: pickPoints(dp.round, dp.pick) * Math.pow(0.86, yearsAhead) * 0.92,
    };
  }).sort((a, b) => b.value - a.value);
  let guard = 0;
  while (guard++ < 6) {
    const evalRes = evaluateTrade(rng, league, seller, incoming, outgoing);
    if (evalRes.accept) {
      return { incoming: [...incoming], returnPlayer, target };
    }
    const pk = picks.shift();
    if (!pk) break;
    incoming.push(pk.asset);
  }
  return null;
}

function runDeadlineTrades(league, d, out) {
  const rng = deadlineRng(league, 9001);
  const trades = [];
  const maxTrades = 3;
  const usedPlayers = new Set();
  const usedTeams = new Set();
  let guard = 0;

  const buyers = (d.buyers ?? []).filter((b) => !b.isUser);
  const sellers = (d.sellers ?? []).filter((s) => !s.isUser);
  if (!buyers.length || !sellers.length) return trades;

  while (trades.length < maxTrades && guard++ < 24) {
    const buyerRow = rng.pick(buyers.filter((b) => !usedTeams.has(b.teamId)));
    if (!buyerRow) break;
    const buyer = league.teams[buyerRow.teamId];
    if (!buyer || buyer.id === league.playerTeamId) continue;
    usedTeams.add(buyer.id);

    const sellerRows = sellers.filter((s) => s.teamId !== buyer.id
      && !trades.some((t) => t.sellerId === s.teamId)
      && !usedTeams.has(s.teamId));
    if (!sellerRows.length) break;
    const sellerRow = rng.pick(sellerRows);
    const seller = league.teams[sellerRow.teamId];
    if (!seller || seller.id === league.playerTeamId) continue;

    // find a player the buyer can use and the seller would listen on
    const wants = buyerRow.needs ?? [];
    const movable = tradeBlockOf(seller)
      .filter((p) => !usedPlayers.has(p.id))
      .filter((p) => (p.overall ?? 0) >= 72 || (p.potential ?? 0) >= 80)
      .sort((a, b) => {
        const aNeed = wants.includes(a.pos) ? 1 : 0;
        const bNeed = wants.includes(b.pos) ? 1 : 0;
        return bNeed - aNeed || playerTradePoints(b) - playerTradePoints(a);
      });
    let deal = null;
    for (const target of movable) {
      deal = buildDeadlinePackage(league, buyer, seller, target);
      if (deal) break;
    }
    if (!deal) continue;
    const target = deal.target;
    const returnPlayer = deal.returnPlayer;
    const outgoing = [{ type: 'player', player: target }];

    applyTrade(league, { a: buyer.id, b: seller.id, aSends: deal.incoming, bSends: outgoing });
    assignDepthChart(buyer.roster);
    assignDepthChart(seller.roster);
    const moved = (buyer.roster ?? []).find((x) => x.id === target.id) ?? null;
    const movedBack = (seller.roster ?? []).find((x) => x.id === returnPlayer.id) ?? null;
    try {
      if (moved) {
        Career.onTrade(league, moved, seller, buyer);
        if (moved.careerProfile) moved.careerProfile.loyalty = 55;
      }
      if (movedBack) Career.onTrade(league, movedBack, buyer, seller);
    } catch (err) {
      console.error('deadline career update failed', err);
    }
    usedPlayers.add(target.id);
    usedPlayers.add(returnPlayer.id);
    usedTeams.add(seller.id);

    // the trade is kept as a confirmed transaction, not a rumor
    const packageText = [
      ...deal.incoming.filter((x) => x.type === 'player').map((x) => personName(x.player)),
      ...deal.incoming.filter((x) => x.type === 'pick').map((x) => `Round ${x.round} pick`),
    ].join(' and ');
    const record = {
      id: uid('dt'), week: DEADLINE_WEEK, season: league.seasonYear,
      buyerId: buyer.id, sellerId: seller.id,
      playerId: target.id, playerName: personName(target), pos: target.pos, age: target.age,
      overall: target.overall,
      returnPlayerId: returnPlayer.id, returnPlayerName: personName(returnPlayer),
      package: deal.incoming.filter((x) => x.type === 'pick').map((x) => ({
        year: x.year, round: x.round, pick: x.pick, originalTeamId: x.originalTeamId,
      })),
      confirmed: true,
    };
    d.trades.unshift(record);
    if (d.trades.length > 30) d.trades.length = 30;
    const item = newsItem({
      type: 'trade',
      headline: `Deadline deal confirmed: ${teamName(buyer)} acquire ${target.pos} ${personName(target)} from ${teamName(seller)}`,
      body: `${teamName(seller)} receive ${packageText} for the ${target.age}-year-old ${target.pos}. The clubs have confirmed the trade ahead of the deadline.`,
      teamId: buyer.id, relatedTeamIds: [buyer.id, seller.id],
      playerId: target.id, priority: 3,
      week: DEADLINE_WEEK, season: league.seasonYear, phase: league.phase,
    });
    item.tradeDetails = tradeDetailsFor(buyer.id, seller.id, deal.incoming, outgoing);
    pushDeadlineNews(league, item);
    if (out) out.push({ type: 'trade', trade: record });
    trades.push(record);
  }
  return trades;
}

function deadlineCoverage(league, d, out) {
  const confirmed = d.trades ?? [];
  const rumors = (d.rumors ?? []).filter((r) => !r.confirmed).slice(0, 6);
  const headline = confirmed.length
    ? `Trade deadline passes with ${confirmed.length} confirmed deal${confirmed.length === 1 ? '' : 's'}`
    : 'Trade deadline passes without a confirmed deal';
  const body = confirmed.length
    ? confirmed.slice(0, 3).map((t) => {
      const buyer = league.teams[t.buyerId];
      const seller = league.teams[t.sellerId];
      return `${teamName(buyer)} acquired ${t.pos} ${t.playerName} from ${teamName(seller)} for a ${t.package?.[0] ? `Round ${t.package[0].round}` : ''} pick package.`;
    }).join(' ')
    : 'The deadline passed with the league\'s buyers and sellers unable to agree on value. The roster freeze is now in place.';
  const item = newsItem({
    type: 'league',
    headline,
    body,
    teamId: null, relatedTeamIds: [], priority: 2,
    week: DEADLINE_WEEK, season: league.seasonYear, phase: league.phase,
  });
  pushDeadlineNews(league, item);
  // the reported discussions that were not confirmed stay only as rumors
  if (rumors.length) {
    const rum = newsItem({
      type: 'rumor',
      headline: 'Deadline day: the talks that did not get done',
      body: `${rumors.length} reported discussion${rumors.length === 1 ? '' : 's'} continued up to the deadline without a confirmed trade. Those conversations remain unconfirmed, and the clubs involved now look ahead to the offseason.`,
      teamId: null, relatedTeamIds: [], priority: 1,
      week: DEADLINE_WEEK, season: league.seasonYear, phase: league.phase,
    });
    pushDeadlineNews(league, rum);
  }
  if (out) out.push({ type: 'coverage', news: item.id });
}

/**
 * Called as the calendar advances. Rumors build through weeks 6 to 8;
 * the deadline falls after the week 9 games.
 */
export function tickDeadline(league) {
  if (!league || league.phase !== 'regular') return [];
  const d = ensureDeadline(league);
  if (!d || d.done) return [];
  const week = league.week ?? 0;
  const out = [];
  if (week >= 6 && week < DEADLINE_WEEK && d.rumorsWeek < week) {
    d.rumorsWeek = week;
    if (d.updatedWeek !== week) marketSnapshot(league);
    rumorsForWeek(league, d, week, out);
  }
  if (week >= DEADLINE_WEEK) {
    // a contract situation can come to a head as the deadline arrives
    try {
      Career.checkHoldouts(league, { deadline: true });
    } catch (err) {
      console.error('deadline holdout check failed', err);
    }
    if (d.updatedWeek !== week) marketSnapshot(league);
    runDeadlineTrades(league, d, out);
    deadlineCoverage(league, d, out);
    d.done = true;
    d.passedAt = Date.now();
    league.deadlinePassed = true;
  }
  return out;
}

/** Everything the Trade Deadline section needs, from the saved state. */
export function deadlineSummary(league) {
  const d = ensureDeadline(league);
  if (!league || !d) return null;
  const captured = d.done || d.rumors?.length || d.trades?.length ? d : marketSnapshot(league);
  const teams = league.teams ?? {};
  const week = league.week ?? 0;
  return {
    state: captured,
    done: !!captured.done,
    passed: !!league.deadlinePassed || !!captured.done,
    week: DEADLINE_WEEK,
    currentWeek: week,
    countdown: captured.done ? 0 : Math.max(0, DEADLINE_WEEK - week),
    rumors: (captured.rumors ?? []).filter((r) => !r.confirmed),
    trades: captured.trades ?? [],
    buyers: (captured.buyers ?? []).map((b) => ({ ...b, team: teams[b.teamId] ?? null })),
    sellers: (captured.sellers ?? []).map((s) => ({ ...s, team: teams[s.teamId] ?? null })),
    candidates: (captured.candidates ?? []).map((c) => ({ ...c, team: teams[c.teamId] ?? null })),
    season: league.seasonYear,
    headline: captured.done
      ? captured.trades?.length
        ? `Deadline: ${captured.trades.length} confirmed deal${captured.trades.length === 1 ? '' : 's'}`
        : 'Deadline: no confirmed deals'
      : `Trade deadline: week ${DEADLINE_WEEK}`,
    notice: captured.done
      ? 'The deadline has passed. The reported discussions below are separate from the confirmed trades.'
      : `The deadline falls after week ${DEADLINE_WEEK}. Reported discussions are unconfirmed until a trade is announced.`,
  };
}
