/* ============================================================
   screen-spotlight.js — the league's weekly spotlight
   ============================================================
   Home panels: the weekly and monthly honours, the playoff
   picture and the award race.
   Screens: the Playoff Picture, the Transaction Wire and the
   Trade Block, plus the sections the roster, awards and hall of
   fame screens share.

   Every number comes from the league itself: the games that
   were played, the rosters and the standings. Nothing here is
   generated for show.
   ============================================================ */

import { esc, raw, recordStr, ordinal, clamp, round } from '../core/util.js';
import { icon } from '../ui/icons.js';
import {
  teamLogo, playerAvatar, posBadge, rating, sectionHead, emptyState, statTile,
} from '../ui/widgets.js';
import { store } from '../ui/store.js';
import { findPlayer } from '../core/league.js';
import { CONFERENCES } from '../data/teams.js';
import { ROSTER_TARGET } from '../data/positions.js';
import * as Spotlight from '../systems/spotlight.js';

/* ============================================================
   SMALL HELPERS
   ============================================================ */

/** A player's photograph, the same one the roster shows. */
export function avatarFor(league, playerId, teamId = null, size = '') {
  const found = playerId ? findPlayer(league, playerId) : null;
  const team = found?.team ?? league?.teams?.[teamId] ?? null;
  if (found?.player) return playerAvatar(found.player, team, size);
  const c = team?.colors ?? { primary: '#1e293b', secondary: '#94a3b8' };
  return `<span class="prc-avatar ${size}" style="background:linear-gradient(155deg, ${c.primary ?? '#1e293b'}, rgba(0,0,0,.55));border-color:${c.secondary ?? '#94a3b8'}66;color:#fff">
    <span class="avatar-initials">${esc((team?.abbr ?? 'FD').slice(0, 2))}</span>
  </span>`;
}

function teamBadge(league, teamId) {
  const t = league?.teams?.[teamId];
  return t ? teamLogo(t, 'xs') : '';
}

function whenLabel(league, n) {
  if (n.year && n.year !== league.seasonYear) return `${n.year}`;
  if (n.week >= 19) return n.phase === 'playoffs' ? 'Playoffs' : `Week ${n.week}`;
  if (n.week >= 1) return `Week ${n.week}`;
  if (n.week === 24) return 'Free Agency';
  if (n.week === 23) return 'Offseason';
  if (n.week === 25) return 'Draft';
  return `${n.year ?? league.seasonYear}`;
}

/* ============================================================
   HOME — HONOURS
   ============================================================ */

export function homeHonorsBody(league) {
  if (!league) return emptyState('No league');
  const week = Spotlight.honorsWeekForHome(league);
  const honor = week ? Spotlight.weeklyHonors(league, week) : null;
  const month = Spotlight.latestMonthlyHonor(league);
  const awards = honor?.awards ?? [];
  if (!awards.length && !month?.awards?.length) {
    return `<div class="hon-empty">${emptyState('No honours yet', 'Players of the Week are named once a week is in the books.', 'medal')}</div>`;
  }
  const order = [];
  for (const conf of CONFERENCES) {
    for (const side of ['offense', 'defense']) {
      const a = awards.find((x) => x.conference === conf && x.side === side);
      if (a) order.push(a);
    }
  }
  return `
  <div class="hon-head">
    <span class="hon-week">${awards.length ? `Week ${honor.week} · Players of the Week` : 'Players of the Week'}</span>
  </div>
  <div class="hon-grid">
    ${order.map((a) => `<button class="hon-card" data-action="player" data-id="${esc(a.playerId ?? '')}">
      ${avatarFor(league, a.playerId, a.teamId, 'sm')}
      <span class="hon-body">
        <span class="hon-tag ${a.side === 'offense' ? 'o' : 'd'}">${esc(a.conference)} ${a.side === 'offense' ? 'Offense' : 'Defense'}</span>
        <span class="hon-name">${esc(a.name)}</span>
        <span class="hon-meta">${esc(a.pos)} · ${esc(a.teamAbbr)}${a.line ? ` — ${esc(a.line)}` : ''}</span>
      </span>
    </button>`).join('')}
  </div>
  ${month?.awards?.length ? `<div class="hon-month">
    <span class="hon-month-k">${icon('medal')} Player of the Month · ${esc(month.label)}</span>
    <span class="hon-month-v">${month.awards.map((a) => `<b>${esc(a.conference)}</b> ${esc(a.name)} (${esc(a.teamAbbr)})`).join(' · ')}</span>
  </div>` : ''}`;
}

/* ============================================================
   HOME — PLAYOFF PICTURE
   ============================================================ */

export function homePictureBody(league, team) {
  if (!league || !team) return emptyState('No franchise');
  const conf = team.conf;
  const pic = Spotlight.playoffPicture(league, conf);
  const outside = pic.outside.slice(0, 2);
  return `
  <div class="pic-head">
    <span>${esc(conf)} Playoff Picture</span>
    <span class="pic-week">${league.phase === 'playoffs' ? 'Playoffs' : `Week ${league.week}`}</span>
  </div>
  <div class="pic-grid">
    ${pic.seeds.map((s) => {
      const t = league.teams[s.teamId];
      if (!t) return '';
      return `<button class="pic-row${s.teamId === team.id ? ' me' : ''}${s.divisionWinner ? ' div' : ''}" data-action="team" data-id="${esc(s.teamId)}">
        <span class="pic-seed">${s.seed}</span>
        ${teamLogo(t, 'xs')}
        <span class="pic-abbr">${esc(t.abbr)}</span>
        <span class="pic-rec">${esc(recordStr(s.w, s.l, s.tl))}</span>
        <span class="pic-tag">${s.divisionWinner ? 'DIV' : 'WC'}</span>
      </button>`;
    }).join('')}
  </div>
  ${outside.length ? `<div class="pic-out">
    <span class="pic-out-k">Outside looking in</span>
    ${outside.map((s) => `<button class="pic-out-row" data-action="team" data-id="${esc(s.teamId)}">
      <span class="pic-seed">${s.rank}</span>
      <span class="pic-abbr">${esc(league.teams[s.teamId]?.abbr ?? '')}</span>
      <span class="pic-rec">${esc(recordStr(s.w, s.l, s.tl))}</span>
    </button>`).join('')}
  </div>` : ''}`;
}

/* ============================================================
   HOME — AWARD RACE
   ============================================================ */

export function homeAwardsBody(league) {
  if (!league) return emptyState('No league');
  const race = Spotlight.awardRace(league);
  const cats = (race?.categories ?? []).filter((c) => ['MVP', 'OPOY', 'DPOY'].includes(c.id) && c.candidates.length);
  if (!cats.length) return emptyState('No award race yet', 'The race takes shape as games are played.', 'medal');
  return `
  <div class="race-head"><span>Award Race · Week ${race.week}</span><span class="race-sub">Top candidates</span></div>
  <div class="race-list">
    ${cats.map((c) => `<div class="race-row">
      <div class="race-cat">${esc(c.label)}</div>
      ${c.candidates.slice(0, 2).map((x, i) => `<div class="race-cand ${i === 0 ? 'lead' : ''}">
        <span class="rc-rank">${i + 1}</span>
        ${avatarFor(league, x.playerId, x.teamId, 'xs')}
        <span class="rc-name">${esc(x.name)}</span>
        <span class="rc-meta">${esc(x.teamAbbr)} ${esc(x.pos)}</span>
        ${i === 0 ? `<span class="rc-lead">${icon('up')}</span>` : ''}
      </div>`).join('')}
    </div>`).join('')}
  </div>`;
}

/* ============================================================
   LEAGUE — PLAYOFF PICTURE SCREEN
   ============================================================ */

export function playoffPictureScreen() {
  const league = store.league;
  const team = store.myTeam;
  if (!league || !team) return emptyState('No franchise');
  const conf = store.ui.pictureConf ?? team.conf;
  const pic = Spotlight.playoffPicture(league, conf);
  const inPlayoffs = league.phase === 'playoffs';
  const myStatus = Spotlight.playoffStatus(league, team.id);
  const cut = pic.seeds[pic.seeds.length - 1] ?? null;

  return `
  <div class="screen wide">
    <div class="eyebrow accent">League</div>
    <h1 class="page-title" style="margin-bottom:4px">Playoff Picture</h1>
    <div class="page-sub" style="margin-bottom:12px">${league.seasonYear} season · ${inPlayoffs ? 'postseason' : `Week ${league.week} of 18`} · projected from the current standings</div>

    <div class="segmented" style="margin-bottom:12px">
      ${CONFERENCES.map((c) => `<button class="${conf === c ? 'active' : ''}" data-action="picture-conf" data-conf="${c}">${esc(c)}</button>`).join('')}
    </div>

    ${myStatus ? `<div class="card flat pic-you ${myStatus.inField ? 'in' : 'out'}" style="margin-bottom:12px;padding:11px 13px">
      <div class="row between wrap" style="gap:8px">
        <div class="row" style="gap:9px;min-width:0">
          ${teamLogo(team, 'sm')}
          <div>
            <div class="eyebrow">${esc(team.fullName)}</div>
            <div style="font-size:14px;font-weight:850">${myStatus.inField
              ? `Currently the ${ordinal(myStatus.seed)} seed in the ${esc(conf)}${myStatus.divisionWinner ? ' · division leader' : ' · wild card'}`
              : `${ordinal(myStatus.rank)} in the ${esc(conf)} · outside the field`}</div>
          </div>
        </div>
        <span class="chip ${myStatus.inField ? (myStatus.divisionWinner ? 'good' : 'info') : 'warn'}">${myStatus.inField ? (myStatus.divisionWinner ? 'Division leader' : 'Wild card') : 'Outside looking in'}</span>
      </div>
    </div>` : ''}

    <div class="grid g2">
      <div class="card">
        <div class="card-head"><h3>Projected Seeds</h3><span class="chip info">7 teams</span></div>
        ${pic.seeds.map((s) => {
          const t = league.teams[s.teamId];
          if (!t) return '';
          return `<div class="list-row clickable ${s.teamId === team.id ? 'me' : ''}" data-action="team" data-id="${esc(s.teamId)}">
            <span class="pos-badge" style="background:${s.divisionWinner ? 'rgba(34,197,94,.14)' : 'rgba(255,255,255,.06)'};border-color:${s.divisionWinner ? 'rgba(34,197,94,.3)' : 'var(--line-2)'};width:26px">${s.seed}</span>
            <span class="lr-main">
              <span class="lr-title" style="display:flex;align-items:center;gap:7px">${teamLogo(t, 'xs')} ${esc(t.city)} ${esc(t.name)}</span>
              <span class="lr-sub">${s.divisionWinner ? 'Division winner' : 'Wild card'} · ${esc(recordStr(s.w, s.l, s.tl))}${s.left ? ` · ${s.left} left` : ''}</span>
            </span>
            <span class="lr-end"><span class="chip ${s.divisionWinner ? 'good' : 'info'}">${s.divisionWinner ? 'Bye watch' : 'Wild card'}</span></span>
          </div>`;
        }).join('')}
      </div>

      <div class="col" style="gap:12px">
        <div class="card">
          <div class="card-head"><h3>Outside Looking In</h3><span class="chip warn">${pic.outside.length} chasing</span></div>
          ${pic.outside.slice(0, 6).map((s) => {
            const t = league.teams[s.teamId];
            if (!t) return '';
            const gb = cut ? Math.max(0, ((cut.w - s.w) + (s.l - cut.l)) / 2) : 0;
            return `<div class="list-row clickable ${s.teamId === team.id ? 'me' : ''}" data-action="team" data-id="${esc(s.teamId)}">
              <span class="pos-badge" style="background:rgba(255,255,255,.05);border-color:var(--line-2);width:26px">${s.rank}</span>
              <span class="lr-main">
                <span class="lr-title" style="display:flex;align-items:center;gap:7px">${teamLogo(t, 'xs')} ${esc(t.city)} ${esc(t.name)}</span>
                <span class="lr-sub">${esc(recordStr(s.w, s.l, s.tl))} · ${gb > 0 ? `${gb % 1 === 0 ? gb : gb.toFixed(1)} GB` : 'Even for the last spot'}${s.left ? ` · ${s.left} left` : ''}</span>
              </span>
              <span class="lr-end"><span class="chip ${gb <= 1 ? 'warn' : 'plain'}">${gb <= 1 ? 'In the hunt' : 'Needs help'}</span></span>
            </div>`;
          }).join('') || emptyState('Nobody chasing', 'The field is set.', 'chart')}
        </div>

        <div class="card">
          <div class="card-head"><h3>Wild-Card Line</h3><span class="chip">Seed ${pic.seeds.length}</span></div>
          <div style="padding:12px 13px" class="small muted">
            The top ${pic.seeds.length} of the ${esc(conf)} make the field: the four division winners and the three best wild cards.
            ${cut ? `The last spot today is the ${esc(league.teams[cut.teamId]?.fullName ?? '')} at ${esc(recordStr(cut.w, cut.l, cut.tl))}.` : ''}
          </div>
        </div>
      </div>
    </div>
  </div>`;
}

export function bindPlayoffPicture(root) {
  root.querySelectorAll('[data-action="picture-conf"]').forEach((b) =>
    b.addEventListener('click', () => store.setUI('pictureConf', b.dataset.conf)));
}

/* ============================================================
   LEAGUE — TRANSACTION WIRE
   ============================================================ */

export function transactionWireScreen() {
  const league = store.league;
  if (!league) return emptyState('No franchise');
  const filter = store.ui.wireFilter ?? 'all';
  const kinds = [
    ['all', 'All'], ['trade', 'Trades'], ['signing', 'Signings'],
    ['release', 'Releases'], ['draft', 'Draft'],
  ];
  const items = Spotlight.transactionWire(league, { kind: filter, limit: 160 });
  const counts = {};
  for (const n of league.news ?? []) {
    if (Spotlight.WIRE_KINDS[n.type]) counts[n.type] = (counts[n.type] ?? 0) + 1;
  }
  const total = Object.values(counts).reduce((a, b) => a + b, 0);

  let lastGroup = '';
  const rows = [];
  for (const n of items) {
    const group = `${n.year} · ${whenLabel(league, n)}`;
    if (group !== lastGroup) {
      rows.push(`<div class="wire-group">${esc(group)}</div>`);
      lastGroup = group;
    }
    rows.push(wireRow(league, n));
  }

  return `
  <div class="screen wide">
    <div class="eyebrow accent">Transactions</div>
    <h1 class="page-title" style="margin-bottom:4px">Transaction Wire</h1>
    <div class="page-sub" style="margin-bottom:12px">Every trade, signing, release and draft pick across the league, in the order it happened.</div>

    <div class="pill-row" style="margin-bottom:10px">
      ${kinds.map(([k, l]) => `<button class="choice ${filter === k ? 'on' : ''}" data-action="wire-filter" data-kind="${k}">${esc(l)}${k === 'all' ? ` ${total}` : counts[k] ? ` ${counts[k]}` : ''}</button>`).join('')}
    </div>

    <div class="card wire-card">
      ${rows.length ? rows.join('') : emptyState('No moves yet', 'Trades, signings and roster moves are logged here as they happen.', 'swap')}
    </div>
  </div>`;
}

function wireRow(league, n) {
  const team = n.teamId ? league.teams[n.teamId] : null;
  const teams = (n.relatedTeamIds ?? []).map((id) => league.teams[id]).filter(Boolean);
  const kind = Spotlight.WIRE_KINDS[n.kind] ?? { label: 'Move', icon: 'news', tone: '' };
  return `<div class="wire-row">
    <span class="wire-ico ${esc(kind.tone)}">${icon(kind.icon)}</span>
    <span class="wire-body">
      <span class="wire-line1">
        <span class="wire-kind ${esc(kind.tone)}">${esc(kind.label)}</span>
        ${n.playerId ? avatarFor(league, n.playerId, n.teamId, 'xs') : ''}
        <span class="wire-head">${esc(n.headline)}</span>
      </span>
      ${n.body ? `<span class="wire-text">${esc(n.body)}</span>` : ''}
      <span class="wire-meta">
        ${teams.slice(0, 2).map((t) => `<span class="chip plain" style="font-size:9px">${esc(t.abbr)}</span>`).join(' ')}
        ${esc(whenLabel(league, n))}
      </span>
    </span>
  </div>`;
}

export function bindTransactionWire(root) {
  root.querySelectorAll('[data-action="wire-filter"]').forEach((b) =>
    b.addEventListener('click', () => store.setUI('wireFilter', b.dataset.kind)));
}

/* ============================================================
   TRADES — TRADE BLOCK SCREEN
   ============================================================ */

function offerMiniSides(o) {
  const chip = (a) => {
    if (!a) return '';
    if (a.type === 'pick') {
      return `<span class="trade-chip"><span class="pick-round">${esc(String(a.year ?? ''))} R${esc(String(a.round ?? ''))}</span><span class="tc-name">Pick ${esc(String(a.pick ?? ''))} · via ${esc(a.originalTeamId ?? '')}</span></span>`;
    }
    const p = a.player ?? {};
    return `<span class="trade-chip">${playerAvatar(p, null, 'xs')}<span class="tc-col"><span class="tc-name">${esc(p.firstName ?? '')} ${esc(p.lastName ?? '')}</span><span class="tc-sub">${esc(p.pos ?? '')} · ${p.overall ?? '—'} OVR</span></span></span>`;
  };
  const side = (label, list) => `<div class="to-side">
    <div class="tiny dim to-side-label">${esc(label)}</div>
    <div class="to-assets">${(list ?? []).map(chip).join('') || '<span class="tiny dim">—</span>'}</div>
  </div>`;
  return `<div class="to-sides">${side('You send', o.sends)}${side('You receive', o.receives)}</div>`;
}

export function tradeBlockScreen() {
  const league = store.league;
  const team = store.myTeam;
  if (!league || !team) return emptyState('No franchise');
  const mine = Spotlight.tradeBlockList(league, team);
  const offers = store.blockOffers();
  const others = [];
  for (const id of league.teamOrder) {
    if (id === team.id) continue;
    const t = league.teams[id];
    if (!t) continue;
    const list = Spotlight.tradeBlockList(league, t);
    if (list.length) others.push({ team: t, list });
  }
  const totalOthers = others.reduce((n, x) => n + x.list.length, 0);

  return `
  <div class="screen wide">
    <div class="eyebrow accent">Transactions</div>
    <h1 class="page-title" style="margin-bottom:4px">Trade Block</h1>
    <div class="page-sub" style="margin-bottom:12px">Players who could be moved. List your own, or open a deal with a club that has listed one.</div>

    <div class="grid g2" style="margin-bottom:12px">
      <div class="card">
        <div class="card-head"><h3>Your Trade Block</h3><span class="chip ${mine.length ? 'gold' : ''}">${mine.length} listed</span></div>
        ${mine.length ? mine.map((x) => `<div class="list-row">
          <button class="lr-avatar" data-action="player" data-id="${esc(x.player.id)}" aria-label="Player profile">${avatarFor(league, x.player.id, team.id, 'sm')}</button>
          <span class="lr-main" data-action="player" data-id="${esc(x.player.id)}" style="cursor:pointer">
            <span class="lr-title">${esc(x.player.firstName)} ${esc(x.player.lastName)}</span>
            <span class="lr-sub">${esc(x.player.pos)} · ${x.player.overall ?? 0} OVR${x.player.contract ? ` · ${esc(String(Math.round((x.player.contract.salary ?? 0) / 1e5) / 10))}M` : ''}</span>
          </span>
          ${posBadge(x.player.pos)}
          <button class="btn xs ghost" data-action="block-toggle" data-id="${esc(x.player.id)}">${icon('close')} Remove</button>
        </div>`).join('') : `<div class="empty" style="padding:22px">${icon('swap')}<div class="e-title">Nobody on your block</div><div class="e-sub">Open a player from your roster and tap Add to Trade Block. Listed players draw more offers.</div></div>`}
      </div>

      <div class="card">
        <div class="card-head"><h3>Offers on Your Desk</h3><span class="chip ${offers.length ? 'good' : ''}">${offers.length}</span></div>
        ${offers.length ? offers.map((o, i) => {
          const club = league.teams[o.teamId];
          return `<div class="block-offer trade-offer">
            <div class="row" style="gap:8px;align-items:center">
              ${club ? teamLogo(club, 'sm') : ''}
              <div style="flex:1;min-width:0">
                <div class="lr-title">${esc(club?.fullName ?? 'Club')} offer for ${esc(o.playerName ?? 'your player')}</div>
                ${o.note ? `<div class="tiny dim" style="margin-top:3px">${esc(o.note)}</div>` : ''}
              </div>
            </div>
            ${offerMiniSides(o)}
            <div class="row" style="gap:6px;margin-top:8px;justify-content:flex-end">
              <button class="btn xs primary" data-action="block-review" data-index="${i}">Review Offer</button>
            </div>
          </div>`;
        }).join('') : `<div class="empty" style="padding:22px">${icon('handshake')}<div class="e-title">No offers yet</div><div class="e-sub">${mine.length ? 'Clubs that need the position will call. Check back after the next week.' : 'Put a player on the block to start taking calls.'}</div></div>`}
      </div>
    </div>

    ${sectionHead(`Around the League · ${totalOthers} on the block`)}
    <div class="card">
      ${others.length ? others.map(({ team: t, list }) => `
        <div class="block-team">
          <div class="block-team-head">
            ${teamLogo(t, 'xs')}
            <span class="bth-name">${esc(t.city)} ${esc(t.name)}</span>
            <span class="chip plain">${list.length}</span>
          </div>
          ${list.map((x) => `<button class="block-row" data-action="trade-for" data-team="${esc(t.id)}" data-id="${esc(x.player.id)}">
            ${avatarFor(league, x.player.id, t.id, 'sm')}
            <span class="lr-main">
              <span class="lr-title">${esc(x.player.firstName)} ${esc(x.player.lastName)}</span>
              <span class="lr-sub">${esc(x.player.pos)} · ${x.player.overall ?? 0} OVR · age ${x.player.age}${x.player.depth === 1 ? ' · starter' : ''}</span>
            </span>
            <span class="block-why">
              ${(x.reasons ?? []).slice(0, 2).map((r) => `<span class="chip warn" style="font-size:9px">${esc(r)}</span>`).join('')}
            </span>
            ${rating(x.player.overall)}
            <span class="block-go">${icon('right')}</span>
          </button>`).join('')}
        </div>`).join('') : `<div class="empty" style="padding:22px">${icon('users')}<div class="e-title">No listed players</div><div class="e-sub">Clubs around the league will place players on the block as the season moves.</div></div>`}
    </div>
  </div>`;
}

export function bindTradeBlock(root) {
  root.querySelectorAll('[data-action="block-toggle"]').forEach((b) =>
    b.addEventListener('click', () => store.toggleTradeBlock(b.dataset.id)));

  root.querySelectorAll('[data-action="block-review"]').forEach((b) =>
    b.addEventListener('click', () => {
      const offers = store.blockOffers();
      const offer = offers[Number(b.dataset.index)];
      if (offer) store.reviewTradeOffer(offer, { accepted: true });
    }));

  root.querySelectorAll('[data-action="trade-for"]').forEach((b) =>
    b.addEventListener('click', () => {
      if (!b.dataset.team) return;
      store.startTradeFor(b.dataset.team, b.dataset.id || null);
    }));

  root.querySelectorAll('[data-action="block-open"]').forEach((b) =>
    b.addEventListener('click', () => {
      if (!b.dataset.team) return;
      store.startTradeFor(b.dataset.team, b.dataset.id || null);
    }));
}

/* ============================================================
   ROSTER NEEDS & AI TEAM NEEDS
   ============================================================ */

/** The roster needs card: the club's weakest positions at a glance. */
export function rosterNeedsCard(league, team, opts = {}) {
  if (!team) return '';
  const info = Spotlight.teamNeedsFor(league, team);
  const { compact = false } = opts;
  const needs = compact ? info.top.slice(0, 3) : info.top;
  return `<div class="card needs-card">
    <div class="card-head">
      <h3>${compact ? 'Biggest Needs' : 'Roster Needs'}</h3>
      <span class="chip ${info.needs.length ? (needs[0]?.priority === 'High' ? 'bad' : 'warn') : 'good'}">${info.needs.length ? `${info.needs.length} need${info.needs.length === 1 ? '' : 's'}` : 'No holes'}</span>
    </div>
    ${needs.length ? `
      <div class="needs-list">
        ${needs.map((n) => `<div class="need-row">
          <span class="need-pos">${posBadge(n.pos)}</span>
          <span class="need-body">
            <span class="need-title">${esc(n.label)} · ${esc(n.pos)}</span>
            <span class="need-sub">${esc(n.detail)}</span>
          </span>
          <span class="chip ${n.tone}">${esc(n.priority)}</span>
        </div>`).join('')}
      </div>
      ${info.weakUnit ? `<div class="need-unit">
        <span class="tiny dim">Weakest area</span>
        <span class="small">${esc(info.weakUnit.label)} · ${esc(String(info.weakUnit.value))} grade</span>
      </div>` : ''}
    ` : `<div class="empty" style="padding:18px">${icon('check')}<div class="e-title">No glaring needs</div><div class="e-sub">Every position has depth and a starter the club can win with.</div></div>`}
  </div>`;
}

/** The same needs as a compact line, for the trade builder. */
export function needsChips(league, team, limit = 4) {
  const info = Spotlight.teamNeedsFor(league, team);
  if (!info.needs.length) return `<span class="chip good">No big needs</span>`;
  return info.needs.slice(0, limit).map((n) =>
    `<span class="chip ${n.tone}">${esc(n.pos)} · ${esc(n.label)}</span>`).join('');
}

/**
 * What the club across the table is looking for: its biggest needs
 * and the positions where it already has a surplus.
 */
export function aiNeedsCard(league, team) {
  if (!team) return '';
  const info = Spotlight.teamNeedsFor(league, team);
  const myTeam = store.myTeam;
  if (myTeam && team.id === myTeam.id) return '';
  const counts = {};
  for (const p of team.roster ?? []) counts[p.pos] = (counts[p.pos] ?? 0) + 1;
  const surplus = Object.entries(counts)
    .filter(([pos, n]) => n > (ROSTER_TARGET[pos] ?? 1))
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([pos]) => pos);
  return `<div class="card ai-needs">
    <div class="card-head">
      <h3>${esc(team.abbr)} Team Needs</h3>
      <span class="chip ${info.needs.length ? 'warn' : 'good'}">${info.needs.length ? `${info.needs.length} need${info.needs.length === 1 ? '' : 's'}` : 'No holes'}</span>
    </div>
    <div class="ai-needs-body">
      <div class="ain-block">
        <span class="tiny dim">Looking for</span>
        <div class="ain-chips">${info.needs.length ? needsChips(league, team, 5) : `<span class="chip good">Roster is set</span>`}</div>
      </div>
      ${surplus.length ? `<div class="ain-block">
        <span class="tiny dim">Deep at</span>
        <div class="ain-chips">${surplus.map((pos) => `<span class="chip info">${esc(pos)}</span>`).join('')}</div>
      </div>` : ''}
      ${info.needs[0] ? `<div class="ain-note">${esc(info.needs[0].detail)} is their biggest hole.</div>` : ''}
    </div>
  </div>`;
}

/* ============================================================
   LEAGUE — AWARD RACE & RETIREMENTS (awards screen)
   ============================================================ */

export function awardRaceBlock(league) {
  const race = Spotlight.awardRace(league);
  if (!race) return '';
  return `
  ${sectionHead(`Award Race · Week ${race.week}`)}
  <div class="card" style="margin-bottom:14px">
    ${race.categories.map((c) => `<div class="race-block">
      <div class="race-block-head">
        <span class="race-block-title">${esc(c.label)}</span>
        <span class="race-block-id">${esc(c.id)}</span>
      </div>
      ${c.candidates.slice(0, 5).map((x) => `<div class="race-candidate">
        <span class="pos-badge" style="background:${x.rank === 1 ? 'rgba(232,185,63,.16)' : 'rgba(255,255,255,.05)'};border-color:${x.rank === 1 ? 'rgba(232,185,63,.4)' : 'var(--line-2)'};width:26px">${x.rank}</span>
        ${avatarFor(league, x.playerId, x.teamId, 'sm')}
        <span class="lr-main">
          <span class="lr-title">${esc(x.name)}</span>
          <span class="lr-sub">${esc(x.pos)} · ${esc(x.teamAbbr)}${x.stats ? ` · ${esc(x.stats)}` : ''}</span>
        </span>
        <span class="lr-end row" style="gap:6px">
          ${x.trend ? `<span class="trend ${x.trend > 0 ? 'up' : 'down'}">${icon(x.trend > 0 ? 'arrowUp' : 'arrowDown')}</span>` : ''}
          <span class="mono" style="font-weight:800">${esc(String(Math.round(x.score)))}</span>
        </span>
      </div>`).join('')}
    </div>`).join('')}
  </div>`;
}

export function retirementBlock(league, teamId = null) {
  const ann = Spotlight.announcements(league);
  const list = teamId
    ? ann.retirements.filter((r) => r.teamId === teamId)
    : ann.retirements;
  if (!list.length) return '';
  return `
  ${sectionHead('Retirement Announcements')}
  <div class="card" style="margin-bottom:14px">
    ${list.map((r) => `<div class="announce-row">
      ${avatarFor(league, r.playerId, r.teamId, 'sm')}
      <span class="lr-main">
        <span class="lr-title">${esc(r.name)} announces retirement</span>
        <span class="lr-sub">${esc(r.pos)} · ${r.seasons} season${r.seasons === 1 ? '' : 's'} · age ${r.age}${r.teamAbbr ? ` · ${esc(r.teamAbbr)}` : ''}</span>
        ${r.accolades?.length || r.highlights?.length ? `<span class="announce-vals">
          ${(r.accolades ?? []).map((x) => `<span class="chip gold" style="font-size:9px">${esc(x)}</span>`).join(' ')}
          ${(r.highlights ?? []).map((x) => `<span class="chip plain" style="font-size:9px">${esc(x)}</span>`).join(' ')}
        </span>` : ''}
      </span>
      <span class="lr-end"><span class="chip ${r.notable ? 'gold' : 'plain'}">${r.notable ? 'Notable' : 'Retired'}</span></span>
    </div>`).join('')}
  </div>`;
}

export function hofClassBlock(league, teamId = null) {
  const ann = Spotlight.announcements(league);
  let list = ann.hof;
  if (teamId) list = list.filter((h) => h.teamId === teamId);
  if (!list.length) return '';
  return `
  ${sectionHead(`Hall of Fame · Class of ${league.seasonYear}`)}
  <div class="card" style="margin-bottom:14px">
    ${list.map((h) => `<div class="announce-row">
      ${avatarFor(league, h.playerId, h.teamId, 'sm')}
      <span class="lr-main">
        <span class="lr-title">${esc(h.name)} inducted into the Hall of Fame</span>
        <span class="lr-sub">${esc(h.pos)} · ${h.seasons} seasons${h.years ? ` · ${esc(h.years)}` : ''}${h.teamAbbr ? ` · ${esc(h.teamAbbr)}` : ''}</span>
        <span class="announce-vals">
          ${h.proBowls ? `<span class="chip gold" style="font-size:9px">${h.proBowls}× Pro Bowl</span>` : ''}
          ${h.allPro ? `<span class="chip gold" style="font-size:9px">${h.allPro}× All-Pro</span>` : ''}
          ${h.titles ? `<span class="chip gold" style="font-size:9px">${h.titles}× Champion</span>` : ''}
          ${(h.awards ?? []).length ? `<span class="chip gold" style="font-size:9px">${h.awards.length} awards</span>` : ''}
        </span>
        ${(h.highlights ?? []).length ? `<span class="announce-stats">${esc(h.highlights.join(' · '))}</span>` : ''}
      </span>
      <span class="lr-end"><span class="chip gold">${icon('crown')} Inducted</span></span>
    </div>`).join('')}
  </div>`;
}

/** The announcements that belong on the team screens. */
export function teamAnnouncements(league, team) {
  if (!league || !team) return '';
  const ann = Spotlight.announcements(league);
  const ret = ann.retirements.filter((r) => r.teamId === team.id);
  const hof = ann.hof.filter((h) => h.teamId === team.id);
  if (!ret.length && !hof.length) return '';
  return `<div class="grid g2" style="margin-bottom:12px">
    ${ret.length ? `<div class="card">
      <div class="card-head"><h3>Retirements</h3><span class="chip ${ret[0].notable ? 'gold' : ''}">${ret.length}</span></div>
      ${ret.map((r) => `<div class="announce-row">
        ${avatarFor(league, r.playerId, r.teamId, 'sm')}
        <span class="lr-main">
          <span class="lr-title">${esc(r.name)} · ${esc(r.pos)}</span>
          <span class="lr-sub">${r.seasons} seasons${(r.accolades ?? []).length ? ` · ${esc(r.accolades.join(' · '))}` : ''}${(r.highlights ?? []).length ? ` — ${esc(r.highlights.slice(0, 2).join(', '))}` : ''}</span>
        </span>
        <span class="lr-end"><span class="chip ${r.notable ? 'gold' : 'plain'}">Retired</span></span>
      </div>`).join('')}
    </div>` : ''}
    ${hof.length ? `<div class="card">
      <div class="card-head"><h3>Hall of Fame</h3><span class="chip gold">${icon('crown')} ${hof.length}</span></div>
      ${hof.map((h) => `<div class="announce-row">
        ${avatarFor(league, h.playerId, h.teamId, 'sm')}
        <span class="lr-main">
          <span class="lr-title">${esc(h.name)} · ${esc(h.pos)}</span>
          <span class="lr-sub">${h.seasons} seasons${h.proBowls ? ` · ${h.proBowls}× Pro Bowl` : ''}${h.allPro ? ` · ${h.allPro}× All-Pro` : ''}${h.titles ? ` · ${h.titles}× Champion` : ''}${(h.highlights ?? []).length ? ` — ${esc(h.highlights.slice(0, 2).join(', '))}` : ''}</span>
        </span>
        <span class="lr-end"><span class="chip gold">Class of ${esc(String(h.classYear ?? league.seasonYear))}</span></span>
      </div>`).join('')}
    </div>` : ''}
  </div>`;
}
