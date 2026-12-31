/* ============================================================
   trades.js — trade construction, valuation, AI responses
   ============================================================ */

import { RNG } from '../core/rng.js';
import { clamp, round, avg } from '../core/util.js';
import { playerTradePoints, playerValue, calcOverall } from '../core/player.js';
import { pickValue, picksStartYear } from '../systems/draft.js';
import { capHitTotal, teamCapSpace, capForSeason } from '../core/contracts.js';
import { rosterLimit } from '../core/league.js';
import { ROSTER_TARGET } from '../data/positions.js';
import { aiBlockPlayers } from './spotlight.js';

/** What a pick is worth to a team (round, pick). */
export function pickPoints(round, pick) {
  return pickValue(round, pick) * 1.0;
}

export function assetValue(league, team, asset) {
  if (asset.type === 'player') {
    const p = asset.player;
    if (!p) return 0;
    let v = playerTradePoints(p);
    // teams value their own contributors slightly higher
    if (team && p.teamId === team.id) v *= 1.05;
    // a young star is close to untouchable unless the offer is overwhelming
    const age = p.age ?? 26;
    const ovr = p.overall ?? 50;
    const pot = p.potential ?? ovr;
    if (age <= 25 && ovr >= 86 && pot >= 88) v *= 1.28;
    else if (age <= 27 && ovr >= 89) v *= 1.16;
    // quarterbacks carry a premium
    if (p.pos === 'QB' && ovr >= 82) v *= 1.12;
    // expiring contracts are worth less
    if (p.contract && (p.contract.years ?? 0) <= 1) v *= 0.82;
    // bad contracts are negative
    if (p.contract) {
      const mv = playerValue(p);
      const hit = capHitTotal(p.contract);
      if (hit > mv * 1.7) v *= clamp(1 - (hit / mv - 1.7) * 0.24, 0.15, 1);
    }
    if (asset.unlisted) v *= 1.12;
    return Math.round(v);
  }
  if (asset.type === 'pick') {
    let mult = 0.92;
    const phil = team?.philosophy;
    if (phil === 'draft_guru') mult *= 1.16;
    else if (phil === 'rebuild') mult *= 1.08;
    else if (phil === 'win_now') mult *= 0.84;
    else if (phil === 'veteran') mult *= 0.92;
    // a pick that projects early is worth more to everybody
    const round = asset.round ?? 7;
    const pick = asset.pick ?? 16;
    if (round === 1 && pick <= 10) mult *= 1.06;
    // a pick two or three drafts out is worth less today
    const startYear = picksStartYear(league);
    const yearsAhead = Math.max(0, (Number(asset.year) || startYear) - startYear);
    mult *= Math.pow(0.86, yearsAhead);
    return Math.round(pickPoints(round, pick) * mult);
  }
  return 0;
}

export function packageValue(league, team, assets) {
  return assets.reduce((s, a) => s + assetValue(league, team, a), 0);
}

function assetLabel(asset) {
  if (!asset) return 'an asset';
  if (asset.type === 'pick') {
    return `a ${asset.year ? `${asset.year} ` : ''}Round ${asset.round}${asset.pick ? `, Pick ${asset.pick}` : ''} pick`;
  }
  const p = asset.player;
  if (!p) return 'a player';
  return `${p.pos ?? 'player'} ${`${p.firstName ?? ''} ${p.lastName ?? ''}`.trim() || p.name || 'player'}`;
}

/**
 * Should the AI team accept this trade?
 * Returns { accept, response, counter }
 */
export function evaluateTrade(rng, league, aiTeam, incoming, outgoing, opts = {}) {
  const inValue = packageValue(league, aiTeam, incoming);
  const outValue = packageValue(league, aiTeam, outgoing);

  if (!outgoing.length) return { accept: false, response: 'You are asking for players without giving anything up.' };
  if (!incoming.length) return { accept: false, response: 'There is nothing coming back to us in this deal.' };

  // roster legality on the AI side
  const rosterAfter = aiTeam.roster
    .filter((p) => !outgoing.some((a) => a.type === 'player' && a.player.id === p.id))
    .concat(incoming.filter((a) => a.type === 'player').map((a) => a.player));
  const limit = rosterLimit(league);
  if (rosterAfter.length > limit) {
    return { accept: false, response: `We would be over the ${limit}-man roster limit.` };
  }

  // cap legality
  let capDelta = 0;
  for (const a of outgoing) if (a.type === 'player' && a.player.contract) capDelta -= capHitTotal(a.player.contract);
  for (const a of incoming) if (a.type === 'player' && a.player.contract) capDelta += capHitTotal(a.player.contract);
  const space = teamCapSpace(aiTeam.roster, league.seasonIndex);
  const spaceAfter = space - capDelta;
  // a deal may always move salary off our books or keep it level; taking on
  // money has to fit under the cap
  if (spaceAfter < -1_000_000 && spaceAfter < space) {
    return { accept: false, response: 'That trade puts us further over the salary cap.' };
  }

  // positional need: does the deal fill a hole? and does it open one?
  const needs = {};
  for (const p of aiTeam.roster) needs[p.pos] = (needs[p.pos] || 0) + 1;
  let needBonus = 0;
  for (const a of incoming) {
    if (a.type !== 'player') continue;
    const target = ROSTER_TARGET[a.player.pos] ?? 1;
    if ((needs[a.player.pos] ?? 0) < target) needBonus += 0.06;
    if (['QB', 'WR', 'CB', 'DE', 'LT'].includes(a.player.pos) && (a.player.overall ?? 50) >= 82) needBonus += 0.05;
    if ((needs[a.player.pos] ?? 0) > target + 2 && (a.player.overall ?? 50) < 72) needBonus -= 0.03;
  }
  let holePenalty = 0;
  for (const a of outgoing) {
    if (a.type !== 'player') continue;
    const target = ROSTER_TARGET[a.player.pos] ?? 1;
    const left = (needs[a.player.pos] ?? 0) - outgoing.filter((x) => x.type === 'player' && x.player.pos === a.player.pos).length;
    if (left < target) holePenalty += 0.05;
    if (a.player.pos === 'QB' && (a.player.overall ?? 50) >= 80 && left < 1) holePenalty += 0.08;
  }

  // philosophy
  const phil = aiTeam.philosophy;
  let valueMult = 1.0;
  if (phil === 'win_now') valueMult = 1.06;
  if (phil === 'rebuild') valueMult = 1.1;
  if (phil === 'value') valueMult = 0.96;
  if (phil === 'draft_guru') {
    // hugely values picks coming in
    const pickIn = incoming.filter((a) => a.type === 'pick').length;
    const pickOut = outgoing.filter((a) => a.type === 'pick').length;
    if (pickIn > pickOut) valueMult = 1.16;
    if (pickOut > pickIn) valueMult = 0.84;
  }

  // age bias
  let ageBonus = 0;
  for (const a of incoming) {
    if (a.type !== 'player') continue;
    if (phil === 'rebuild' && a.player.age <= 25) ageBonus += 0.04;
    if (phil === 'win_now' && a.player.age >= 29 && (a.player.overall ?? 50) >= 82) ageBonus += 0.05;
    if (phil === 'veteran' && a.player.age >= 28) ageBonus += 0.03;
    if (phil === 'draft_guru' && a.player.age >= 31) ageBonus -= 0.05;
  }
  // contenders want help now; sellers want youth and picks
  const wp = aiTeam.record
    ? (aiTeam.record.w + aiTeam.record.t * 0.5) / Math.max(1, aiTeam.record.w + aiTeam.record.l + aiTeam.record.t)
    : 0.5;
  const contender = wp >= 0.58;
  const seller = wp <= 0.4;
  if (contender) {
    for (const a of incoming) if (a.type === 'player' && (a.player.overall ?? 50) >= 82) ageBonus += 0.04;
    if (outgoing.some((a) => a.type === 'pick')) valueMult *= 1.04;
  }
  if (seller) {
    for (const a of incoming) {
      if (a.type === 'player' && (a.player.age ?? 30) >= 30) ageBonus -= 0.04;
      if (a.type === 'pick') ageBonus += 0.04;
    }
  }

  const adjustedIn = inValue * valueMult * (1 + needBonus + ageBonus - holePenalty);
  const ratio = adjustedIn / Math.max(1, outValue);
  const threshold = 0.95 + rng.f(-0.02, 0.02);
  const accept = ratio >= threshold;

  // counter offer: ask for more value, and name the nearest asset that fits
  let counter = null;
  let suggestAsset = null;
  if (!accept && ratio > 0.58) {
    const need = Math.max(1, Math.round(outValue * threshold - adjustedIn));
    let suggestion = null;
    if (Array.isArray(opts.counterPool)) {
      const candidates = opts.counterPool
        .filter((a) => a?.type === 'pick' || a?.player)
        .filter((a) => !incoming.some((b) => sameAsset(a, b)))
        .map((a) => ({ asset: a, value: assetValue(league, aiTeam, a) }))
        .filter((x) => x.value > 0)
        .sort((a, b) => Math.abs(a.value - need) - Math.abs(b.value - need));
      if (candidates.length && candidates[0].value >= need * 0.45 && candidates[0].value <= need * 1.9) {
        suggestion = candidates[0].asset;
        suggestAsset = suggestion;
      }
    }
    counter = {
      note: suggestion
        ? `We would need more. Adding ${assetLabel(suggestion)} gets this close.`
        : `We would need more. Adding roughly ${need} points of value gets this done.`,
      requiredValue: need,
      suggestion: suggestion ? {
        type: suggestion.type,
        ...(suggestion.type === 'pick'
          ? { round: suggestion.round, pick: suggestion.pick, originalTeamId: suggestion.originalTeamId, year: suggestion.year }
          : { playerId: suggestion.player.id }),
      } : null,
    };
  }

  const response = accept
    ? 'This works for us. We accept the trade.'
    : suggestAsset
      ? `Very close. Add ${assetLabel(suggestAsset)} and we have a deal.`
      : ratio > 0.9
        ? 'Very close. Add a late pick and we have a deal.'
        : ratio > 0.7
          ? 'Not quite enough value coming back to us.'
          : 'We are not interested in that package.';

  return { accept, response, ratio: round(ratio, 3), counter };
}

/** Which players is an AI team willing to move? */
export function tradeBlockOf(team) {
  if (!team) return [];
  const list = aiBlockPlayers(team).map((x) => x.player);
  for (const p of team.roster ?? []) {
    if (p.tradeBlock && !list.includes(p)) list.push(p);
  }
  return list;
}

/** Build a trade proposal from an AI team to the user. */
export function proposeAITrade(rng, league, aiTeam, userTeam) {
  const cap = capForSeason(league.seasonIndex);
  const aiWants = teamWants(aiTeam, userTeam);
  const aiMoves = tradeBlockOf(aiTeam);
  if (!aiWants.length || !aiMoves.length) return null;

  const target = rng.pick(aiWants);
  // find a return package that is roughly fair
  const targetVal = playerTradePoints(target);
  const partners = aiMoves
    .filter((p) => p.id !== target.id)
    .map((p) => ({ p, v: playerTradePoints(p) }))
    .sort((a, b) => Math.abs(a.v - targetVal) - Math.abs(b.v - targetVal))
    .slice(0, 4);
  if (!partners.length) return null;
  const returnPlayer = partners[0].p;

  // sometimes include one of the picks the club actually holds
  const startYear = picksStartYear(league);
  const owned = (aiTeam.draftPicks ?? []).filter((x) => x.round >= 3 && x.round <= 6
    && (Number(x.year) || startYear) <= startYear + 1);
  const includePick = targetVal > playerTradePoints(returnPlayer) * 1.4 && owned.length > 0;
  let pick = null;
  if (includePick) {
    const held = rng.pick(owned);
    pick = {
      type: 'pick', year: held.year ?? startYear, round: held.round, pick: held.pick,
      originalTeamId: held.originalTeamId ?? aiTeam.id,
    };
  }

  return {
    from: aiTeam.id,
    to: userTeam.id,
    incoming: [{ type: 'player', player: target }],
    outgoing: [{ type: 'player', player: returnPlayer }, ...(pick ? [pick] : [])],
    value: round(targetVal / Math.max(1, playerTradePoints(returnPlayer) + (pick ? pickPoints(pick.round, pick.pick) : 0)), 2),
  };
}

function teamWants(team, otherTeam) {
  const counts = {};
  for (const p of team.roster) counts[p.pos] = (counts[p.pos] || 0) + 1;
  return otherTeam.roster.filter((p) => {
    const target = ROSTER_TARGET[p.pos] ?? 1;
    const have = counts[p.pos] ?? 0;
    const myBest = Math.max(0, ...team.roster.filter((x) => x.pos === p.pos).map((x) => x.overall ?? 50));
    if (have < target) return (p.overall ?? 50) > 72;
    if ((p.overall ?? 50) > myBest + 3) return (p.overall ?? 50) > 80;
    return false;
  });
}

function assetKey(a) {
  return a.type === 'player' ? `p:${a.player.id}` : `k:${a.year ?? ''}:${a.round}:${a.originalTeamId}`;
}

function sameAsset(a, b) {
  return assetKey(a) === assetKey(b);
}

/** A club's realistic trade inventory: expendable players and its picks. */
function assetPool(league, team, { allPlayers = false, markUnlisted = false } = {}) {
  const listed = new Set((team.roster ?? []).filter((p) => p.tradeBlock).map((p) => p.id));
  const blockIds = new Set(tradeBlockOf(team).map((p) => p.id));
  const pool = allPlayers ? (team.roster ?? []) : (team.roster ?? []).filter((p) => blockIds.has(p.id));
  const players = pool.map((p) => ({
    type: 'player', player: p,
    ...(markUnlisted && !listed.has(p.id) && !blockIds.has(p.id) ? { unlisted: true } : {}),
  }));
  const startYear = picksStartYear(league);
  const picks = (team.draftPicks ?? []).map((p) => ({
    type: 'pick', year: p.year ?? startYear, round: p.round, pick: p.pick,
    originalTeamId: p.originalTeamId ?? team.id,
  }));
  return players.concat(picks);
}

/**
 * Choose a small package near a target value. It is greedy, but it always
 * starts from the asset closest to the target so a club does not offer a
 * first-round pick for a backup.
 */
function choosePackage(league, team, target, rng, pool, max = 4, maxPlayers = Infinity) {
  if (!pool.length || target <= 0) return null;
  const chosen = [];
  let total = 0;
  let players = 0;
  const want = Math.max(1, target * rng.f(0.92, 1.14));
  let guard = 0;
  while (total < want && chosen.length < max && guard++ < 24) {
    const open = pool.filter((a) => !chosen.some((x) => sameAsset(x, a))
      && (a.type === 'pick' || players < maxPlayers));
    if (!open.length) break;
    const remaining = want - total;
    open.sort((a, b) => Math.abs(assetValue(league, team, a) - remaining)
      - Math.abs(assetValue(league, team, b) - remaining));
    const pick = open[0];
    const v = assetValue(league, team, pick);
    if (v <= 0) break;
    chosen.push(pick);
    if (pick.type === 'player') players++;
    total += v;
  }
  if (!chosen.length || total < target * 0.7) return null;
  return { assets: chosen, value: Math.round(total) };
}

function rosterAndCapFit(league, team, sends, receives) {
  const limit = rosterLimit(league);
  const sentPlayers = sends.filter((a) => a.type === 'player').length;
  const gotPlayers = receives.filter((a) => a.type === 'player').length;
  if ((team.roster ?? []).length - sentPlayers + gotPlayers > limit) return false;
  let delta = 0;
  for (const a of sends) if (a.type === 'player' && a.player.contract) delta -= capHitTotal(a.player.contract);
  for (const a of receives) if (a.type === 'player' && a.player.contract) delta += capHitTotal(a.player.contract);
  const space = teamCapSpace(team.roster, league.seasonIndex);
  return delta <= space + 1_000_000;
}

/**
 * Generate offers from around the league for the user's selected assets.
 * Each offer is a package the AI club would actually accept. When the user
 * instead selects another club's assets, it returns the packages that club
 * would want in return.
 */
export function generateTradeOffers(rng, league, userTeam, sends, receives, theirTeam = null, opts = {}) {
  const others = league.teamOrder.map((id) => league.teams[id])
    .filter((t) => t && t.id !== userTeam.id);

  if (sends?.length && !receives?.length) {
    const offers = [];
    const listed = new Set((userTeam.roster ?? []).filter((p) => p.tradeBlock).map((p) => p.id));
    const onBlock = sends.some((a) => a.type === 'player' && listed.has(a.player.id));
    // a player on the trade block draws far more callers
    const skip = onBlock || opts.blocked ? 0.04 : 0.18;
    for (const ai of others) {
      if (rng.b(skip)) continue; // not every club is working the phones
      const inValue = packageValue(league, ai, sends);
      if (inValue <= 0) continue;
      const pool = assetPool(league, ai, { allPlayers: true, markUnlisted: true });
      if (!pool.length) continue;
      const room = Math.max(0, rosterLimit(league) - (userTeam.roster ?? []).length
        + sends.filter((a) => a.type === 'player').length);
      const pkg = choosePackage(league, ai, inValue, rng, pool, 4, room);
      if (!pkg) continue;
      if (!rosterAndCapFit(league, userTeam, sends, pkg.assets)) continue;
      const evalRes = evaluateTrade(rng, league, ai, sends, pkg.assets);
      if (!evalRes.accept) continue;
      offers.push({
        mode: 'receive',
        teamId: ai.id,
        sends,
        receives: pkg.assets,
        value: pkg.value,
        ratio: evalRes.ratio,
        note: evalRes.response,
      });
    }
    offers.sort((a, b) => b.value - a.value || b.ratio - a.ratio);
    return { mode: 'receive', offers: offers.slice(0, 8), asks: [] };
  }

  if (receives?.length && !sends?.length) {
    const ai = theirTeam ?? others[0];
    if (!ai) return { mode: 'send', teamId: null, asks: [], offers: [] };
    const outValue = packageValue(league, ai, receives);
    if (outValue <= 0) return { mode: 'send', teamId: ai.id, asks: [], offers: [] };
    const pool = assetPool(league, userTeam, { allPlayers: true });
    const room = Math.max(0, rosterLimit(league) - (ai.roster ?? []).length
      + receives.filter((a) => a.type === 'player').length);
    const asks = [];
    let guard = 0;
    while (asks.length < 3 && guard++ < 12) {
      const bump = 1 + rng.f(0.02, 0.28);
      const pkg = choosePackage(league, userTeam, outValue * bump, rng, pool, 6, room);
      if (!pkg) continue;
      if (asks.some((x) => x.sends.length === pkg.assets.length
        && x.sends.every((a) => pkg.assets.some((b) => sameAsset(a, b))))) continue;
      if (!rosterAndCapFit(league, userTeam, pkg.assets, receives)) continue;
      const evalRes = evaluateTrade(rng, league, ai, pkg.assets, receives);
      if (!evalRes.accept && evalRes.ratio < 0.82) continue;
      asks.push({
        mode: 'send',
        teamId: ai.id,
        sends: pkg.assets,
        receives,
        value: pkg.value,
        ratio: evalRes.ratio,
        note: evalRes.accept
          ? evalRes.response
          : 'They want this package. It is close, and they would still ask for a little more.',
      });
    }
    asks.sort((a, b) => b.ratio - a.ratio);
    return { mode: 'send', teamId: ai.id, asks: asks.slice(0, 3), offers: [] };
  }

  return { mode: 'none', offers: [], asks: [] };
}
export function applyTrade(league, trade) {
  const a = league.teams[trade.a];
  const b = league.teams[trade.b];
  if (!a || !b) return league;

  const movePick = (from, to, asset) => {
    const list = from.draftPicks ?? [];
    const pick = list.find(
      (x) => x.round === asset.round
        && (asset.year == null || (x.year ?? asset.year) === asset.year)
        && (asset.originalTeamId == null || x.originalTeamId === asset.originalTeamId));
    if (!pick) return;
    from.draftPicks = list.filter((x) => x !== pick);
    to.draftPicks = (to.draftPicks ?? []).concat([{ ...pick, teamId: to.id }]);
  };

  for (const asset of trade.aSends ?? []) {
    if (asset.type === 'player') {
      const p = asset.player;
      a.roster = a.roster.filter((x) => x.id !== p.id);
      b.roster.push({ ...p, teamId: b.id });
    } else if (asset.type === 'pick') {
      movePick(a, b, asset);
    }
  }
  for (const asset of trade.bSends ?? []) {
    if (asset.type === 'player') {
      const p = asset.player;
      b.roster = b.roster.filter((x) => x.id !== p.id);
      a.roster.push({ ...p, teamId: a.id });
    } else if (asset.type === 'pick') {
      movePick(b, a, asset);
    }
  }
  const sortPicks = (team) => {
    if (Array.isArray(team.draftPicks)) {
      team.draftPicks.sort((x, y) => (x.year ?? 0) - (y.year ?? 0)
        || x.round - y.round || (x.pick ?? 0) - (y.pick ?? 0));
    }
  };
  sortPicks(a);
  sortPicks(b);
  return league;
}

/** Salary cap legality for a proposed trade */
export function tradeCapCheck(league, team, sends, receives) {
  let delta = 0;
  for (const x of sends) if (x.type === 'player' && x.player.contract) delta -= capHitTotal(x.player.contract);
  for (const x of receives) if (x.type === 'player' && x.player.contract) delta += capHitTotal(x.player.contract);
  const space = teamCapSpace(team.roster, league.seasonIndex);
  return { ok: delta <= space, delta, space };
}


/* ============================================================
   TRADE BLOCK OFFERS
   ============================================================ */

/**
 * The offers that reach the manager's desk for the players on the
 * trade block. Clubs that need the position call; the rest stay out
 * of it. The caller seeds the generator for the week, so the same
 * offers are on the desk when the screen is opened again.
 */
export function blockOffers(rng, league, userTeam, limit = 6) {
  if (!league || !userTeam) return [];
  const listed = (userTeam.roster ?? []).filter((p) => p.tradeBlock);
  if (!listed.length) return [];
  const offers = [];
  for (const player of listed) {
    const sends = [{ type: 'player', player }];
    const res = generateTradeOffers(rng, league, userTeam, sends, [], null, { blocked: true });
    for (const o of res.offers ?? []) {
      offers.push({
        ...o,
        playerId: player.id,
        playerName: `${player.firstName} ${player.lastName}`,
        pos: player.pos,
      });
    }
  }
  offers.sort((a, b) => (b.ratio ?? 0) - (a.ratio ?? 0) || (b.value ?? 0) - (a.value ?? 0));
  const seen = new Set();
  const out = [];
  for (const o of offers) {
    const key = `${o.playerId}:${o.teamId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(o);
    if (out.length >= limit) break;
  }
  return out;
}
