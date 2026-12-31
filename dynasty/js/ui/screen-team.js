/* ============================================================
   screen-team.js — roster, depth chart, player, contracts,
                   coaches, strategy, injuries
   ============================================================ */

import { esc, raw, money, moneyFull, num, recordStr, clamp, avg, ordinal, round, sortBy, shortNum } from '../core/util.js';
import { icon } from '../ui/icons.js';
import {
  teamLogo, rating, posBadge, sectionHead, emptyState, chip, meter, statTile,
  attrBars, devChip, personalityChip, injuryChip, playerAvatar, playerPhoto, contrastOn, tierChip,
  positionFilter, matchPos, devTraitBackground,
} from '../ui/widgets.js';
import { store } from '../ui/store.js';
import { openModal, closeModal, openConfirm } from '../ui/shell.js';
import { POS_ORDER, POSITIONS, ROSTER_TARGET, attrsFor, DEPTH_SLOTS, upgradeGroupsFor } from '../data/positions.js';
import {
  calcOverall, playerValue, playerTradePoints, posLabel, heightStr, ageExpLabel,
  ratingTier, displayDevTrait, PERSONALITY_MAP, peakAge,
} from '../core/player.js';
import {
  capHit, capHitTotal, deadMoney, marketValue, capForSeason, teamCapUsed,
  teamCapSpace, contractTotal, restructureContract, leagueMinimum, makeContract,
} from '../core/contracts.js';
import { teamNeeds, rosterAvgAge, rosterAvgOvr, teamRating } from '../core/roster.js';
import {
  COACH_ROLES, COACH_ATTRS, COACH_ATTR_LABELS, COACH_PERSONALITY_MAP,
  staffQuality, schemeRating, devRatingForGroup,
} from '../core/coaches.js';
import { OFF_PHILOSOPHIES, DEF_PHILOSOPHIES, PHILOSOPHIES, PHILOSOPHY_MAP } from '../core/roster.js';
import * as Career from '../systems/career.js';
import {
  progressionInfo, progressionOf, upgradeReadyPlayers, pendingUpgradeCount,
  upgradePreview, xpGainFactors,
} from '../systems/development.js';
import { teamAnnouncements, rosterNeedsCard } from './screen-spotlight.js';

/* ============================================================
   ROSTER
   ============================================================ */

export function rosterScreen() {
  const team = store.myTeam;
  if (!team) return emptyState('No franchise');
  const ui = store.ui;
  const pos = ui.rosterPos ?? 'ALL';
  const sort = ui.rosterSort ?? 'overall';

  let list = team.roster.slice();
  if (pos !== 'ALL') list = list.filter((p) => matchPos(p.pos, pos));

  list.sort((a, b) => {
    if (sort === 'overall') return (b.overall ?? 0) - (a.overall ?? 0);
    if (sort === 'pos') return POS_ORDER.indexOf(a.pos) - POS_ORDER.indexOf(b.pos) || a.depth - b.depth;
    if (sort === 'age') return a.age - b.age;
    if (sort === 'name') return `${a.lastName}`.localeCompare(`${b.lastName}`);
    if (sort === 'cap') return capHitTotal(b.contract) - capHitTotal(a.contract);
    if (sort === 'potential') return (b.potential ?? 0) - (a.potential ?? 0);
    return 0;
  });

  const counts = {};
  for (const p of team.roster) counts[p.pos] = (counts[p.pos] ?? 0) + 1;
  const needs = teamNeeds(team);
  const league = store.league;
  const upgradeCount = pendingUpgradeCount(league, team.id);

  return `
  <div class="screen">
    <div class="row between" style="margin-bottom:12px">
      <div>
        <div class="eyebrow accent">Team Management</div>
        <h1 class="page-title">Roster</h1>
        <div class="page-sub">${team.roster.length} players · Avg ${esc(String(rosterAvgOvr(team.roster)))} OVR · Age ${esc(String(rosterAvgAge(team.roster)))}</div>
      </div>
      <div class="row" style="gap:6px">
        ${upgradeCount ? `<button class="btn sm primary upgrade-cta" data-action="go" data-screen="upgrades">${icon('arrowUp')} Upgrade Players <span class="chip gold">${upgradeCount}</span></button>` : ''}
      </div>
    </div>

    ${teamAnnouncements(league, team)}

    ${rosterNeedsCard(league, team)}

    <div class="row between wrap" style="gap:8px;margin:12px 0 10px">
      ${positionFilter(pos, 'roster-pos')}
      <select class="select" style="max-width:170px" data-action="roster-sort">
        ${[['overall', 'Overall'], ['pos', 'Position'], ['age', 'Age'], ['name', 'Name'], ['cap', 'Cap Hit']]
          .map(([k, l]) => `<option value="${k}" ${sort === k ? 'selected' : ''}>Sort: ${l}</option>`).join('')}
      </select>
    </div>

    ${needs.length ? `
      <div class="row wrap" style="gap:6px;margin-bottom:10px">
        <span class="eyebrow" style="margin-right:2px">Needs</span>
        ${needs.slice(0, 5).map((n) => {
          const tone = n.score > 1.4 ? 'bad' : n.score > 0.8 ? 'warn' : '';
          const label = n.reason === 'depth'
            ? `${n.pos} ${n.depth}/${ROSTER_TARGET[n.pos] ?? 1}`
            : n.reason === 'age' ? `${n.pos} aging` : `${n.pos} weak`;
          return `<span class="chip ${tone}">${esc(label)}</span>`;
        }).join('')}
      </div>` : ''}

    <div class="card">
      ${list.map((p) => rosterRow(p, team)).join('')}
      ${!list.length ? emptyState('No players', 'Nothing matches this filter.', 'users') : ''}
    </div>

    ${pos === 'ALL' ? positionCountGrid(counts) : ''}
  </div>`;
}

function rosterRow(p, team) {
  const prog = progressionOf(p);
  return `
  <div class="player-row-card" data-action="player" data-id="${esc(p.id)}">
    ${playerAvatar(p, team)}
    <div class="prc-main">
      <div class="prc-name">
        ${esc(p.firstName)} ${esc(p.lastName)}
        ${p.injury ? `<span class="chip bad" style="font-size:9px;padding:1px 5px">${icon('heart')}</span>` : ''}
      </div>
      <div class="prc-meta">
        <span>${esc(p.pos)} · #${p.jersey}</span>
        <span>Age ${p.age}</span>
        <span>${esc(ageExpLabel(p))}</span>
        ${p.depth === 1 ? '<span class="chip good" style="font-size:9px;padding:1px 5px">Starter</span>' : ''}
        ${prog.pending > 0 ? `<span class="chip gold" style="font-size:9px;padding:1px 5px">${icon('arrowUp')} Upgrade +${prog.pending}</span>` : ''}
        ${p.careerProfile?.holdout?.status === 'open' ? '<span class="chip warn" style="font-size:9px;padding:1px 5px">Holdout</span>' : ''}
        ${p.careerProfile?.breakout && p.careerProfile.breakout.season === store.league?.seasonYear ? '<span class="chip gold" style="font-size:9px;padding:1px 5px">Breakout</span>' : ''}
      </div>
    </div>
    <div class="right col" style="align-items:flex-end;gap:2px">
      ${rating(p.overall)}
      <span class="tiny dim mono">${p.contract ? esc(money(capHitTotal(p.contract))) : 'No deal'}</span>
    </div>
  </div>`;
}

/* ============================================================
   UPGRADE PLAYERS — spend banked levels on a player's three groups
   ============================================================ */

function xpMeter(p) {
  const info = progressionInfo(p);
  return `<div class="xp-meter-wrap">
    <div class="row between" style="gap:8px;margin-bottom:3px">
      <span class="xp-level">Lv ${info.level}</span>
      <span class="xp-numbers">${Math.round(info.xp)} / ${info.need} XP</span>
    </div>
    <span class="meter ${info.pct >= 75 ? 'good' : ''}"><i style="width:${info.pct}%"></i></span>
  </div>`;
}

function xpFactorChips(league, team, p) {
  const f = xpGainFactors(league, team, p, 'game');
  return `<div class="xp-factors">
    <span class="xp-factor">Age ×${esc(String(f.age))}</span>
    <span class="xp-factor">${esc(f.devTraitLabel ?? 'Development')} ×${esc(String(f.devTrait))}</span>
    ${f.rookie > 1 ? `<span class="xp-factor">Rookie ×${esc(String(f.rookie))}</span>` : ''}
    <span class="xp-factor">Coach ×${esc(String(f.coach))}</span>
    <span class="xp-factor">Personality ×${esc(String(f.personality))}</span>
    <span class="xp-factor">Morale ×${esc(String(f.morale))}</span>
  </div>`;
}

function upgradeGroupCards(league, team, p, interactive = true, compact = false) {
  const info = progressionInfo(p);
  const groups = upgradeGroupsFor(p.pos);
  return `<div class="upgrade-groups${compact ? ' compact' : ''}">
    ${groups.map((g) => {
      const preview = upgradePreview(p, g);
      const groupLv = info.groups?.[g.id] ?? 0;
      return `<div class="upgrade-group">
        <div class="ug-top">
          <h4>${esc(g.name)}</h4>
          <span class="chip plain">Lv ${groupLv}</span>
        </div>
        <div class="ug-desc">${esc(g.desc)}</div>
        <div class="ug-attrs">
          ${preview.map((x) => `<span class="ug-attr"><b>${esc(x.label)}</b> ${x.before}${x.after > x.before ? ` → ${x.after}` : ''}</span>`).join('')}
        </div>
        ${interactive && info.pending > 0 ? `<button class="btn sm primary block" data-action="upgrade-group" data-player="${esc(p.id)}" data-group="${esc(g.id)}">${icon('arrowUp')} Upgrade ${esc(g.name)}</button>` : ''}
      </div>`;
    }).join('')}
  </div>`;
}

function upgradePlayerCard(league, team, p) {
  const info = progressionInfo(p);
  const dev = displayDevTrait(p);
  const pers = PERSONALITY_MAP[p.personality];
  return `<div class="card upgrade-card">
    <div class="uc-head">
      ${playerAvatar(p, team, 'md')}
      <div class="uc-who">
        <div class="uc-name">${esc(p.firstName)} ${esc(p.lastName)} <span class="chip gold">${info.pending} upgrade${info.pending === 1 ? '' : 's'} ready</span></div>
        <div class="uc-meta">${esc(p.pos)} · Age ${p.age} · ${esc(ageExpLabel(p))} · ${esc(dev.label)}${pers ? ` · ${esc(pers.label)}` : ''}</div>
      </div>
      <div class="uc-rating">${rating(p.overall)}</div>
    </div>
    <div class="uc-progress">
      ${xpMeter(p)}
      ${xpFactorChips(league, team, p)}
    </div>
    <div class="uc-groups">
      ${upgradeGroupCards(league, team, p, true)}
    </div>
  </div>`;
}

function rosterProgressRow(p, team) {
  const info = progressionInfo(p);
  return `<div class="list-row clickable" data-action="player" data-id="${esc(p.id)}">
    ${playerAvatar(p, team, 'sm')}
    <span class="lr-main">
      <span class="lr-title">${esc(p.firstName)} ${esc(p.lastName)}${info.pending > 0 ? ` <span class="chip gold" style="font-size:9px;padding:1px 5px">+${info.pending}</span>` : ''}</span>
      <span class="lr-sub">${esc(p.pos)} · Lv ${info.level} · ${Math.round(info.xp)}/${info.need} XP</span>
    </span>
    <span class="xp-row-meter"><span class="meter ${info.pct >= 75 ? 'good' : ''}"><i style="width:${info.pct}%"></i></span></span>
  </div>`;
}

export function upgradesScreen() {
  const league = store.league;
  const team = store.myTeam;
  if (!league || !team) return emptyState('No franchise');
  const ready = upgradeReadyPlayers(league, team.id);
  const total = pendingUpgradeCount(league, team.id);
  const roster = team.roster.slice().sort((a, b) =>
    progressionOf(b).pending - progressionOf(a).pending
    || progressionInfo(b).pct - progressionInfo(a).pct
    || (b.overall ?? 0) - (a.overall ?? 0));

  return `
  <div class="screen wide upgrades-screen">
    <div class="row between wrap upgrades-head">
      <div>
        <div class="eyebrow accent">Player Development</div>
        <h1 class="page-title">Upgrade Players</h1>
        <div class="page-sub">${total
          ? `${ready.length} player${ready.length === 1 ? '' : 's'} with ${total} level${total === 1 ? '' : 's'} ready. Choose one of the three growth paths.`
          : 'Players earn XP from games and weekly practices. Level-ups will appear here when they are ready.'}</div>
      </div>
      <div class="row" style="gap:6px;flex-wrap:wrap">
        ${total ? `<button class="btn sm primary auto-upgrade-btn" data-action="auto-upgrade">${icon('arrowUp')} Auto Upgrade (${total})</button>` : ''}
        <button class="btn sm ghost" data-action="go" data-screen="dashboard">${icon('back')} Home</button>
      </div>
    </div>

    ${ready.length
      ? `<div class="upgrade-list">${ready.map((p) => upgradePlayerCard(league, team, p)).join('')}</div>`
      : `<div class="card">${emptyState('No upgrades ready', 'Play games and run weekly practices to earn XP. Young players and players with strong development traits earn XP faster.', 'arrowUp')}</div>`}

    <div class="card pad upgrade-info">
      <div class="eyebrow">How development works</div>
      <p class="small muted" style="margin:6px 0 0;line-height:1.55">Every player earns XP from games — more for production and wins — and passively from weekly practices. <strong>Age</strong> is the largest modifier: young players earn up to 1.5× XP while veterans earn less each year. Development trait, personality, coaching and morale also adjust the gain. When a player reaches the XP threshold shown on the bar, they level up and you choose one of their three upgrade groups.</p>
    </div>

    ${sectionHead('Roster progression')}
    <div class="card">
      ${roster.map((p) => rosterProgressRow(p, team)).join('')}
    </div>
  </div>`;
}

function bindUpgradeButtons(root) {
  root.querySelectorAll('[data-action="upgrade-group"]').forEach((b) =>
    b.addEventListener('click', async () => {
      if (!b.dataset.player || !b.dataset.group) return;
      b.disabled = true;
      await store.upgradePlayer(b.dataset.player, b.dataset.group);
    }));
}

export function bindUpgrades(root) {
  bindUpgradeButtons(root);
  root.querySelectorAll('[data-action="auto-upgrade"]').forEach((b) =>
    b.addEventListener('click', async () => {
      b.disabled = true;
      await store.autoUpgradePlayers();
    }));
}

function positionCountGrid(counts) {
  return `
  <div style="margin-top:12px">
    ${sectionHead('Position Counts')}
    <div class="grid g-auto" style="gap:7px">
      ${POS_ORDER.filter((p) => counts[p]).map((pos) => {
        const have = counts[pos] ?? 0;
        const want = ROSTER_TARGET[pos] ?? 1;
        const tone = have < want ? 'warn' : have > want + 1 ? 'info' : 'good';
        return `<div class="tile" style="padding:9px">
          <div class="row between">
            ${posBadge(pos)}
            <span class="chip ${tone}" style="font-size:9px">${have}/${want}</span>
          </div>
          <div class="small muted" style="margin-top:5px">${esc(POSITIONS[pos]?.name ?? pos)}</div>
        </div>`;
      }).join('')}
    </div>
  </div>`;
}

export function bindRoster(root) {
  const filter = root.querySelector('[data-action="roster-pos"]');
  if (filter) filter.addEventListener('change', () => store.setUI('rosterPos', filter.value));
  const sel = root.querySelector('[data-action="roster-sort"]');
  if (sel) sel.addEventListener('change', () => store.setUI('rosterSort', sel.value));
}

/* ============================================================
   DEPTH CHART
   ============================================================ */

export function depthScreen() {
  const team = store.myTeam;
  if (!team) return emptyState('No franchise');
  const pos = store.ui.depthPos ?? 'ALL';
  const byPos = {};
  for (const p of team.roster) (byPos[p.pos] ||= []).push(p);
  for (const key of Object.keys(byPos)) byPos[key].sort((a, b) => a.depth - b.depth || (b.overall ?? 0) - (a.overall ?? 0));

  const groups = [
    { label: 'Offense', pos: ['QB', 'RB', 'FB', 'WR', 'TE', 'LT', 'LG', 'C', 'RG', 'RT'] },
    { label: 'Defense', pos: ['DE', 'DT', 'OLB', 'ILB', 'CB', 'FS', 'SS'] },
    { label: 'Special Teams', pos: ['K', 'P', 'LS'] },
  ].map((g) => ({ ...g, pos: g.pos.filter((p) => matchPos(p, pos)) }))
    .filter((g) => g.pos.length);

  return `
  <div class="screen">
    <div class="eyebrow accent">Team Management</div>
    <h1 class="page-title" style="margin-bottom:4px">Depth Chart</h1>
    <div class="page-sub" style="margin-bottom:12px">Tap a player to promote them up the chart.</div>

    <div class="row between wrap" style="gap:8px;margin-bottom:12px">
      ${positionFilter(pos, 'depth-pos')}
      <span class="small muted">${team.roster.length} players on the roster</span>
    </div>

    ${groups.map((g) => `
      <div style="margin-bottom:14px">
        ${sectionHead(g.label)}
        <div class="card">
          ${g.pos.map((pos) => {
            const list = byPos[pos] ?? [];
            if (!list.length) {
              return `<div class="list-row">
                <span class="lr-main"><span class="lr-title">${posBadge(pos)}</span>
                <span class="lr-sub" style="color:var(--bad)">No players — roster hole</span></span>
              </div>`;
            }
            return list.map((p, idx) => `
              <div class="list-row">
                <span class="pos-badge" style="background:rgba(255,255,255,.06);border-color:var(--line-2)">${idx + 1}</span>
                ${playerAvatar(p, team, 'sm')}
                <span class="lr-main">
                  <span class="lr-title" style="display:flex;align-items:center;gap:6px">
                    ${esc(p.firstName)} ${esc(p.lastName)}
                    ${p.injury ? `<span class="chip bad" style="font-size:9px;padding:1px 5px">Out ${p.injury.weeksLeft}w</span>` : ''}
                  </span>
                  <span class="lr-sub">${esc(pos)} · Age ${p.age} · ${esc(ageExpLabel(p))}</span>
                </span>
                ${rating(p.overall)}
                <span class="row" style="gap:4px">
                  <button class="btn icon xs ghost" data-action="depth-up" data-id="${esc(p.id)}" ${idx === 0 ? 'disabled' : ''} aria-label="Promote">${icon('up')}</button>
                  <button class="btn icon xs ghost" data-action="depth-down" data-id="${esc(p.id)}" ${idx === list.length - 1 ? 'disabled' : ''} aria-label="Demote">${icon('down')}</button>
                </span>
              </div>`).join('');
          }).join('')}
        </div>
      </div>`).join('')}
  </div>`;
}

export function bindDepth(root) {
  const filter = root.querySelector('[data-action="depth-pos"]');
  if (filter) filter.addEventListener('change', () => store.setUI('depthPos', filter.value));
  root.querySelectorAll('[data-action="depth-up"], [data-action="depth-down"]').forEach((b) =>
    b.addEventListener('click', async () => {
      const team = store.myTeam;
      const p = team.roster.find((x) => x.id === b.dataset.id);
      if (!p) return;
      const delta = b.dataset.action === 'depth-up' ? -1 : 1;
      const newDepth = Math.max(1, p.depth + delta);
      // swap with whoever holds that depth
      const other = team.roster.find((x) => x.pos === p.pos && x.depth === newDepth && x.id !== p.id);
      if (other) other.depth = p.depth;
      await store.setDepth(p.id, newDepth);
    }));
}

/* ============================================================
   PLAYER PROFILE
   ============================================================ */

export function playerScreen(params) {
  const found = findAnyPlayer(params.id);
  if (!found) return emptyState('Player not found', '', 'user');
  const { player: p, team } = found;
  const isMine = team?.id === store.myTeam?.id;
  const cap = capForSeason(store.seasonIndex);
  const mv = marketValue(p, cap);
  const ch = capHit(p.contract);
  const dev = displayDevTrait(p);
  const traitBg = devTraitBackground(p);
  const pers = PERSONALITY_MAP[p.personality];
  const stats = p.seasonStats ?? {};
  const career = p.career ?? {};
  const profile = p.careerProfile ?? null;
  const photo = playerPhoto(p, team, 320);
  const progInfo = progressionInfo(p);

  return `
  <div class="screen">
    <div class="row between" style="margin-bottom:10px">
      <button class="btn sm ghost" data-action="back">${icon('back')} Back</button>
      <div class="row" style="gap:6px">
        ${isMine ? `<button class="btn sm ${p.tradeBlock ? 'primary' : 'ghost'}" data-action="block-toggle" data-id="${esc(p.id)}">${icon('swap')} ${p.tradeBlock ? 'On Trade Block' : 'Add to Trade Block'}</button>` : ''}
        ${isMine ? `<button class="btn sm ghost" data-action="player-actions" data-id="${esc(p.id)}">${icon('settings')} Actions</button>` : ''}
      </div>
    </div>

    <div class="pdp-hero" style="background:linear-gradient(150deg, ${team?.colors?.primary ?? '#1e293b'}, #070c15 88%)">
      <span class="pdp-portrait" style="background:${traitBg.gradient};border-color:${traitBg.color}99;color:${traitBg.ink}">
        <span class="portrait-num"${photo ? ' style="display:none"' : ''}>${(p.jersey ?? 0) > 0 ? esc(String(p.jersey)) : esc(`${p.firstName[0]}${p.lastName[0]}`)}</span>
        ${photo ? `<img class="pdp-shot" src="${esc(photo)}" alt="" decoding="async" referrerpolicy="no-referrer" onload="this.classList.add('is-loaded')" onerror="if(this.previousElementSibling)this.previousElementSibling.style.display='';this.remove()">` : ''}
      </span>
      <div style="flex:1;min-width:0">
        <div class="pdp-name">${esc(p.firstName)}<br>${esc(p.lastName)}</div>
        <div class="pdp-meta">
          <span>${esc(p.pos)} · ${esc(posLabel(p.pos))}</span>
          <span>Age ${p.age} · ${esc(ageExpLabel(p))}</span>
          <span>${esc(heightStr(p.height))}, ${p.weight} lbs</span>
        </div>
        <div class="pdp-badges">
          ${team ? `<span class="chip">${esc(team.abbr)}</span>` : '<span class="chip warn">Free Agent</span>'}
          ${p.tradeBlock ? `<span class="chip warn">On Trade Block</span>` : ''}
          ${p.draftRound ? `<span class="chip plain">Rd ${p.draftRound}${p.draftPick ? ` · ${p.draftPick}` : ''}</span>` : ''}
          ${p.college ? `<span class="chip plain">${esc(p.college)}</span>` : ''}
        </div>
      </div>
      <div class="center">
        ${rating(p.overall, 'xl')}
        <div class="tiny up dim" style="margin-top:6px;letter-spacing:.18em">OVR</div>
      </div>
    </div>

    <div class="grid g3" style="margin-top:12px">
      ${statTile('Development', esc(dev.label), `Growth ×${(dev.growth ?? 1).toFixed(2)}`)}
      ${statTile('Cap Hit', esc(money(ch.total)), p.contract ? `${p.contract.years} yr${p.contract.years === 1 ? '' : 's'} left` : 'No contract')}
      ${statTile('Market Value', esc(money(mv)), 'Annual value')}
    </div>

    ${p.injury ? `
      <div class="card" style="margin-top:12px;border-color:rgba(239,68,68,.35)">
        <div class="card-head"><h3 style="color:#f99b9b">Injury Report</h3><span class="chip ${p.injury.severity === 'severe' ? 'bad' : 'warn'}">${esc(p.injury.severity)}</span></div>
        <div style="padding:13px">
          <div class="row between"><span class="small">${esc(p.injury.type)}</span><span class="mono" style="font-weight:800">${p.injury.weeksLeft} week${p.injury.weeksLeft === 1 ? '' : 's'}</span></div>
          <div class="meter bad" style="margin-top:8px"><i style="width:${clamp(100 - (p.injury.weeksLeft / Math.max(1, p.injury.weeksTotal)) * 100, 0, 100)}%"></i></div>
          <div class="tiny dim" style="margin-top:6px">${Math.round((1 - p.injury.weeksLeft / Math.max(1, p.injury.weeksTotal)) * 100)}% recovered</div>
        </div>
      </div>` : ''}

    <div class="grid g2" style="margin-top:12px">
      <div class="card">
        <div class="card-head"><h3>Attributes</h3><span class="chip plain">${esc(POSITIONS[p.pos]?.name ?? p.pos)}</span></div>
        <div style="padding:13px" class="col">
          ${attrBars(p)}
        </div>
      </div>

      <div class="col" style="gap:12px">
        <div class="card">
          <div class="card-head"><h3>Profile</h3></div>
          <div style="padding:13px" class="col" style="gap:0">
            ${infoRow('Development', dev?.label ?? '—')}
            ${infoRow('Level', `${progInfo.level} · ${Math.round(progInfo.xp)}/${progInfo.need} XP`) }
            ${infoRow('Personality', pers?.label ?? '—')}
            ${infoRow('Peak Age', String(peakAge(p.pos)))}
            ${infoRow('Form', p.form > 1 ? 'Hot' : p.form < -1 ? 'Cold' : 'Steady')}
            ${infoRow('Morale', `${Math.round(p.morale ?? 70)}/100`)}
            ${infoRow('Confidence', `${Math.round(p.confidence ?? p.morale ?? 70)}/100`)}
            ${infoRow('Satisfaction', `${Math.round(p.satisfaction ?? p.morale ?? 70)}/100`)}
          </div>
        </div>

        ${p.contract ? `
          <div class="card">
            <div class="card-head"><h3>Contract</h3><span class="chip">${p.contract.years} yr</span></div>
            <div style="padding:13px">
              <div class="fin-row"><span class="fr-l">Base salary</span><span class="fr-v">${esc(moneyFull(ch.salary))}</span></div>
              <div class="fin-row"><span class="fr-l">Signing bonus</span><span class="fr-v">${esc(moneyFull(ch.bonus))}</span></div>
              <div class="fin-row total"><span class="fr-l">Cap hit</span><span class="fr-v">${esc(moneyFull(ch.total))}</span></div>
              <div class="fin-row"><span class="fr-l">Guaranteed left</span><span class="fr-v">${esc(moneyFull(p.contract.guaranteed ?? 0))}</span></div>
              <div class="fin-row"><span class="fr-l">Dead money</span><span class="fr-v">${esc(moneyFull(deadMoney(p.contract)))}</span></div>
            </div>
          </div>` : ''}
      </div>
    </div>

    ${progressionSection(p, team, isMine)}
    ${careerProfileSection(p, team, profile)}
    ${careerGoalsSection(p, team, profile)}
    ${careerMilestonesSection(p, team, profile)}
    ${careerTimelineSection(p, team, profile)}
    ${careerSeasonLogSection(p, team, profile)}
    ${careerHistorySection(p, team, profile)}

    ${statSection(p, stats, career)}

    ${career.seasons ? careerBlock(career) : ''}
  </div>`;
}

/* ============================================================
   CAREER PROFILE, GOALS, MILESTONES AND HISTORY
   ============================================================ */

function progressionSection(p, team, isMine) {
  if (!team) return '';
  const info = progressionInfo(p);
  return `<div class="card progression-card" style="margin-top:12px">
    <div class="card-head">
      <h3>Development</h3>
      <span class="chip ${info.pending > 0 ? 'gold' : 'plain'}">Lv ${info.level}${info.pending > 0 ? ` · ${info.pending} upgrade${info.pending === 1 ? '' : 's'} ready` : ''}</span>
    </div>
    <div class="prog-body">
      <div class="prog-meter-col">${xpMeter(p)}</div>
      ${xpFactorChips(store.league, team, p)}
      <div class="prog-note tiny dim">${isMine
        ? (info.pending > 0 ? 'Spend a level on one of the three upgrade groups below.' : 'Earn XP in games and weekly practices. Younger players develop faster.')
        : 'This player develops with games and weekly practices.'}</div>
      ${upgradeGroupCards(store.league, team, p, isMine)}
    </div>
  </div>`;
}

function careerMeter(label, value) {
  const v = clamp(Math.round(value ?? 0), 0, 100);
  const tone = v >= 75 ? 'good' : v >= 55 ? '' : v >= 40 ? 'warn' : 'bad';
  return `<div class="abar">
    <span class="abar-label">${esc(label)}</span>
    <span class="meter ${tone}"><i style="width:${v}%"></i></span>
    <span class="abar-val">${v}</span>
  </div>`;
}

function careerProfileSection(p, team, profile) {
  if (!profile) {
    return `<div class="card" style="margin-top:12px">
      <div class="card-head"><h3>Career Profile</h3></div>
      <div class="empty" style="padding:20px">${icon('user')}<div class="e-title">No career profile yet</div><div class="e-sub">It is created the next time the league saves.</div></div>
    </div>`;
  }
  const pers = Career.CAREER_PERSONALITY_MAP[profile.personality] ?? null;
  const legacy = Career.legacyScore(p);
  const holdout = profile.holdout;
  return `
  <div class="card" style="margin-top:12px">
    <div class="card-head">
      <h3>Career Profile</h3>
      <span class="chip plain">${esc(pers?.label ?? 'Player')}</span>
    </div>
    <div style="padding:13px" class="col">
      <div class="row between wrap" style="gap:10px;margin-bottom:10px">
        <div style="flex:1;min-width:180px">
          <div class="eyebrow accent">${esc(Career.stageLabel(p))}</div>
          <div style="font-size:14px;font-weight:800">${esc(pers?.label ?? 'Unknown personality')}</div>
          <div class="small muted" style="margin-top:4px;line-height:1.5">${esc(pers?.desc ?? '')}</div>
        </div>
        <div class="right col" style="align-items:flex-end;gap:4px">
          <span class="chip ${p.personality && (pers?.money ?? 1) > 1.1 ? 'warn' : 'plain'}">${esc(Career.confidenceLabel(profile.confidence ?? 0))}</span>
          <span class="tiny dim">Ambition ${esc(String(profile.ambition ?? 5))}/10</span>
        </div>
      </div>
      <div class="grid g3" style="margin-bottom:11px">
        ${statTile('Legacy Score', String(legacy.total), 'Position-aware career value')}
        ${statTile('Loyalty', `${Math.round(profile.loyalty ?? 0)}/100`, 'To his club')}
        ${statTile('Satisfaction', `${Math.round(profile.satisfaction ?? 0)}/100`, 'With his situation')}
      </div>
      <div class="col" style="gap:7px">
        ${careerMeter('Confidence', profile.confidence)}
        ${careerMeter('Morale', profile.morale)}
        ${careerMeter('Satisfaction', profile.satisfaction)}
      </div>
      ${(pers?.priorities ?? []).length ? `<div class="row wrap" style="gap:5px;margin-top:10px">
        <span class="eyebrow" style="margin-right:2px">Priorities</span>
        ${pers.priorities.map((x) => `<span class="chip plain">${esc(x)}</span>`).join('')}
      </div>` : ''}
      <div class="row wrap" style="gap:6px;margin-top:9px">
        ${(profile.awardsLog ?? []).slice(0, 4).map((a) => `<span class="chip gold">${esc(a.label ?? a.awardId ?? 'Award')} · ${esc(String(a.season ?? ''))}</span>`).join('')}
        ${profile.breakout ? `<span class="chip good">Breakout · ${esc(String(profile.breakout.season ?? ''))}</span>` : ''}
        ${profile.championships ? `<span class="chip gold">${profile.championships}× Champion</span>` : ''}
        ${profile.hallOfFame ? `<span class="chip gold">Hall of Fame</span>` : ''}
      </div>
      ${holdout && holdout.status === 'open' ? `<div class="card flat" style="margin-top:11px;border-color:rgba(245,158,11,.45)">
        <div style="padding:11px">
          <div class="row between" style="margin-bottom:4px">
            <span class="eyebrow accent">Holdout</span>
            <span class="chip warn">Open · ${esc(holdout.kind ?? 'contract')}</span>
          </div>
          <div class="small" style="line-height:1.45">${esc(holdout.message ?? 'The player is unhappy with his situation.')}</div>
          ${holdout.demand ? `<div class="tiny dim" style="margin-top:5px">Ask: ${esc(String(holdout.demand.years ?? 1))} yr${holdout.demand.years === 1 ? '' : 's'} · ${esc(money(holdout.demand.salary ?? 0))} per year · ${esc(money(holdout.demand.guaranteed ?? 0))} guaranteed</div>` : ''}
          <button class="btn sm primary" style="margin-top:8px" data-action="player-actions" data-id="${esc(p.id)}">Address holdout</button>
        </div>
      </div>` : ''}
      ${profile.retirement ? `<div class="fin-row" style="margin-top:8px"><span class="fr-l">Retired after ${esc(String(profile.retirement.season ?? ''))}</span><span class="fr-v" style="font-family:var(--sans);font-weight:700">Age ${esc(String(profile.retirement.age ?? ''))} · ${esc(profile.retirement.reason ?? 'age')}</span></div>` : ''}
    </div>
  </div>`;
}

function careerGoalsSection(p, team, profile) {
  if (!profile) return '';
  const goals = profile.goals ?? [];
  const active = goals.filter((g) => g.status === 'active');
  const done = goals.filter((g) => g.done);
  const rows = goals.map((g) => {
    const total = g.kind === 'stat' ? Career.metricTotal(p, profile, g.stat, true) : g.progress;
    const progress = g.kind === 'stat'
      ? clamp((total / Math.max(1, g.target ?? 1)) * 100, 0, 100)
      : g.done ? 100 : 0;
    const tone = g.done ? 'good' : g.status === 'failed' ? 'bad' : 'warn';
    return `<div style="padding:11px 13px;border-bottom:1px solid var(--line-1)">
      <div class="row between wrap" style="gap:8px;margin-bottom:5px">
        <span class="small" style="font-weight:750">${esc(g.label ?? 'Career goal')}</span>
        <span class="chip ${tone}">${esc(Career.goalStatusLabel(g))}</span>
      </div>
      ${g.kind === 'stat' ? `<div class="meter ${tone}"><i style="width:${progress}%"></i></div>
        <div class="tiny dim" style="margin-top:4px">${esc(num(total))} / ${esc(num(g.target ?? 0))}</div>` : ''}
      ${g.doneSeason ? `<div class="tiny dim" style="margin-top:4px">Reached in ${esc(String(g.doneSeason))}${g.doneWeek ? ` · Week ${esc(String(g.doneWeek))}` : ''}</div>` : ''}
      ${g.failedReason ? `<div class="tiny dim" style="margin-top:4px">${esc(g.failedReason)}</div>` : ''}
    </div>`;
  }).join('');
  return `
  <div class="card" style="margin-top:12px">
    <div class="card-head">
      <h3>Career Goals</h3>
      <span class="chip ${active.length ? 'warn' : 'good'}">${active.length} active${done.length ? ` · ${done.length} done` : ''}</span>
    </div>
    ${goals.length ? rows : `<div class="empty" style="padding:20px">${icon('target')}<div class="e-title">No career goals</div><div class="e-sub">Every player carries his own ambitions.</div></div>`}
  </div>`;
}

function careerMilestonesSection(p, team, profile) {
  if (!profile) return '';
  const miles = profile.milestones ?? [];
  const recs = profile.records ?? [];
  return `
  <div class="grid g2" style="margin-top:12px">
    <div class="card">
      <div class="card-head"><h3>Career Milestones</h3><span class="chip">${miles.length}</span></div>
      ${miles.length ? miles.slice(0, 10).map((m) => `<div class="list-row">
        <span class="lr-main">
          <span class="lr-title">Reached ${esc(num(m.value ?? 0))} career ${esc(m.label ?? '')}</span>
          <span class="lr-sub">${esc(String(m.season ?? ''))}${m.teamId && store.league?.teams?.[m.teamId] ? ` · ${esc(store.league.teams[m.teamId].abbr)}` : ''}</span>
        </span>
        <span class="chip gold">${esc(num(m.value ?? 0))}</span>
      </div>`).join('') : `<div class="empty" style="padding:20px">${icon('sparkle')}<div class="e-title">No milestones yet</div><div class="e-sub">The numbers come with the seasons.</div></div>`}
    </div>
    <div class="card">
      <div class="card-head"><h3>Records</h3><span class="chip">${recs.length}</span></div>
      ${recs.length ? recs.slice(0, 10).map((r) => `<div class="list-row">
        <span class="lr-main">
          <span class="lr-title">${esc(r.label ?? 'League record')}</span>
          <span class="lr-sub">${esc(String(r.category ?? 'record'))} · ${esc(String(r.season ?? ''))}</span>
        </span>
        <span class="chip gold">${esc(num(r.value ?? 0))}</span>
      </div>`).join('') : `<div class="empty" style="padding:20px">${icon('medal')}<div class="e-title">No records held</div><div class="e-sub">The record book is kept in NFL History.</div></div>`}
    </div>
  </div>`;
}

function careerTimelineSection(p, team, profile) {
  if (!profile) return '';
  const list = profile.timeline ?? [];
  const toneFor = (type) => type === 'champion' || type === 'award' || type === 'hof' || type === 'goal'
    ? 'gold' : type === 'breakout' || type === 'milestone' || type === 'record' ? 'good'
      : type === 'holdout' || type === 'release' ? 'warn' : 'plain';
  return `
  <div class="card" style="margin-top:12px">
    <div class="card-head"><h3>Career Timeline</h3><span class="chip">${list.length}</span></div>
    ${list.length ? list.slice(0, 14).map((ev) => `<div class="list-row">
      <span class="lr-main">
        <span class="lr-title">${esc(ev.title ?? 'Career event')}</span>
        <span class="lr-sub">${esc(ev.text ?? '')}</span>
      </span>
      <span class="lr-end col" style="align-items:flex-end;gap:2px">
        <span class="chip ${toneFor(ev.type)}">${esc(String(ev.season ?? ''))}</span>
        ${ev.week ? `<span class="tiny dim">Week ${esc(String(ev.week))}</span>` : ''}
      </span>
    </div>`).join('') : `<div class="empty" style="padding:20px">${icon('clock')}<div class="e-title">The story is just starting</div><div class="e-sub">Career events will appear here.</div></div>`}
  </div>`;
}

function careerSeasonLogSection(p, team, profile) {
  if (!profile) return '';
  const list = profile.seasonLog ?? [];
  const summary = (s) => {
    const rows = statRowsFor(p.pos, s ?? {}).slice(0, 3).map(([l, v]) => `${l} ${v}`);
    return rows.join(' · ');
  };
  return `
  <div class="card" style="margin-top:12px">
    <div class="card-head"><h3>Season by Season</h3><span class="chip">${list.length}</span></div>
    ${list.length ? list.slice(0, 10).map((s) => `<div class="list-row">
      <span class="lr-main">
        <span class="lr-title">${esc(String(s.season ?? ''))} · ${esc(String(s.teamAbbr ?? s.teamId ?? ''))}</span>
        <span class="lr-sub">${esc(summary(s.stats))}${s.overall ? ` · ${esc(String(s.overall))} OVR` : ''}</span>
      </span>
      <span class="lr-end"><span class="chip plain">${esc(String(s.stats?.games ?? 0))} g</span></span>
    </div>`).join('') : `<div class="empty" style="padding:20px">${icon('calendar')}<div class="e-title">No seasons on record</div><div class="e-sub">A season is added when it ends.</div></div>`}
  </div>`;
}

function careerHistorySection(p, team, profile) {
  if (!profile) return '';
  const teams = profile.teams ?? [];
  const contracts = profile.contracts ?? [];
  const transactions = profile.transactions ?? [];
  const league = store.league;
  const teamName = (id) => {
    const t = league?.teams?.[id];
    if (t) return t.fullName ?? t.abbr ?? 'Club';
    return id ?? 'Club';
  };
  return `
  <div class="card" style="margin-top:12px">
    <div class="card-head"><h3>Teams, Contracts & Transactions</h3><span class="chip">${teams.length}</span></div>
    <div style="padding:13px" class="col" style="gap:8px">
      <div class="row wrap" style="gap:6px">
        ${teams.length ? teams.map((t) => `<span class="chip ${t.toSeason == null ? 'good' : 'plain'}">${esc(teamName(t.teamId))}${t.fromSeason ? ` · ${esc(String(t.fromSeason))}` : ''}${t.toSeason ? `–${esc(String(t.toSeason))}` : '–'}</span>`).join('') : '<span class="small muted">No teams recorded.</span>'}
      </div>
    </div>
    ${contracts.length ? `<div style="border-top:1px solid var(--line-1)">
      <div style="padding:9px 13px 0"><span class="eyebrow">Contract history</span></div>
      ${contracts.slice(0, 6).map((c) => `<div class="fin-row">
        <span class="fr-l">${esc(c.kind ?? 'Deal')} · ${esc(String(c.season ?? ''))}</span>
        <span class="fr-v">${esc(String(c.years ?? 0))} yr${c.years === 1 ? '' : 's'} · ${esc(money(c.salary ?? 0))}/yr</span>
      </div>`).join('')}
    </div>` : ''}
    ${transactions.length ? `<div style="border-top:1px solid var(--line-1);margin-top:6px">
      <div style="padding:9px 13px 0"><span class="eyebrow">Transactions</span></div>
      ${transactions.slice(0, 6).map((x) => `<div class="fin-row">
        <span class="fr-l">${esc(String(x.type ?? 'move'))} · ${esc(String(x.season ?? ''))}${x.week ? ` · Week ${esc(String(x.week))}` : ''}</span>
        <span class="fr-v">${esc(x.fromTeamId ? teamName(x.fromTeamId) : '—')}${x.toTeamId ? ` → ${esc(teamName(x.toTeamId))}` : ''}</span>
      </div>`).join('')}
    </div>` : ''}
  </div>`;
}

function infoRow(label, value) {
  return `<div class="fin-row"><span class="fr-l">${esc(label)}</span><span class="fr-v" style="font-family:var(--sans);font-weight:700">${esc(value)}</span></div>`;
}

function statSection(p, stats, career) {
  const rows = statRowsFor(p.pos, stats);
  if (!rows.length) return '';
  return `
  <div class="card" style="margin-top:12px">
    <div class="card-head"><h3>${esc(String(store.league?.seasonYear ?? ''))} Season</h3><span class="chip">${stats.games ?? 0} games</span></div>
    <div class="stat-hero-grid" style="padding:12px">
      ${rows.slice(0, 3).map(([l, v]) => `<div class="shs"><div class="v">${esc(String(v))}</div><div class="l">${esc(l)}</div></div>`).join('')}
    </div>
    ${rows.slice(3).length ? `<div style="padding:0 12px 12px">
      ${rows.slice(3).map(([l, v]) => `<div class="fin-row"><span class="fr-l">${esc(l)}</span><span class="fr-v">${esc(String(v))}</span></div>`).join('')}
    </div>` : ''}
  </div>`;
}

function statRowsFor(pos, s) {
  const g = s ?? {};
  if (pos === 'QB') return [
    ['Pass Yds', g.passYds ?? 0], ['Pass TD', g.passTD ?? 0], ['Comp %', g.passAtt ? `${round((g.passCmp / g.passAtt) * 100, 1)}` : '0.0'],
    ['Attempts', g.passAtt ?? 0], ['Completions', g.passCmp ?? 0], ['Interceptions', g.passInt ?? 0],
    ['Sacks Taken', g.sacks ?? 0], ['Rush Yds', g.rushYds ?? 0], ['Rush TD', g.rushTD ?? 0],
  ];
  if (pos === 'RB' || pos === 'FB') return [
    ['Rush Yds', g.rushYds ?? 0], ['Rush TD', g.rushTD ?? 0], ['YPC', g.rushAtt ? round(g.rushYds / g.rushAtt, 1) : 0],
    ['Carries', g.rushAtt ?? 0], ['Receptions', g.rec ?? 0], ['Rec Yds', g.recYds ?? 0],
    ['Rec TD', g.recTD ?? 0], ['Fumbles', g.fumbles ?? 0],
  ];
  if (pos === 'WR' || pos === 'TE') return [
    ['Receptions', g.rec ?? 0], ['Rec Yds', g.recYds ?? 0], ['Rec TD', g.recTD ?? 0],
    ['Targets', g.targets ?? 0], ['Yards/Rec', g.rec ? round(g.recYds / g.rec, 1) : 0], ['Drops', g.drops ?? 0],
  ];
  if (['DE', 'DT', 'OLB', 'ILB', 'CB', 'FS', 'SS'].includes(pos)) return [
    ['Tackles', g.tackles ?? 0], ['Sacks', g.defSacks ?? 0], ['Interceptions', g.ints ?? 0],
    ['Pass Def', g.pd ?? 0], ['Forced Fum', g.ff ?? 0], ['Fum Rec', g.fr ?? 0], ['TFL', g.tfl ?? 0],
  ];
  if (pos === 'K') return [
    ['FG Made', g.fgMade ?? 0], ['FG Att', g.fgAtt ?? 0], ['Long', g.longFG ?? 0],
    ['XP Made', g.xpMade ?? 0], ['XP Att', g.xpAtt ?? 0],
  ];
  if (pos === 'P') return [
    ['Punts', g.punts ?? 0], ['Punt Yds', g.puntYds ?? 0], ['Avg', g.punts ? round(g.puntYds / g.punts, 1) : 0],
    ['Inside 20', g.inside20 ?? 0], ['Long', g.longPunt ?? 0],
  ];
  return [['Games', g.games ?? 0]];
}

function careerBlock(career) {
  const t = career.totals ?? {};
  const rows = Object.entries(t).filter(([, v]) => typeof v === 'number' && v > 0).slice(0, 10);
  return `
  <div class="card" style="margin-top:12px">
    <div class="card-head"><h3>Career</h3><span class="chip">${career.seasons ?? 0} seasons</span></div>
    <div style="padding:13px">
      <div class="row wrap" style="gap:6px;margin-bottom:10px">
        ${career.proBowls ? `<span class="chip info">${career.proBowls}× Pro Bowl</span>` : ''}
        ${career.allPro ? `<span class="chip gold">${career.allPro}× All-Pro</span>` : ''}
        ${career.titles ? `<span class="chip gold">${career.titles}× Champion</span>` : ''}
        ${(career.awards ?? []).length ? `<span class="chip">${career.awards.length} awards</span>` : ''}
      </div>
      ${rows.length ? rows.map(([k, v]) => `<div class="fin-row"><span class="fr-l">${esc(labelForStat(k))}</span><span class="fr-v">${esc(String(v))}</span></div>`).join('') : '<div class="small muted">No career statistics recorded yet.</div>'}
    </div>
  </div>`;
}

function labelForStat(k) {
  const map = {
    passYds: 'Passing Yards', passTD: 'Passing TD', passCmp: 'Completions', passAtt: 'Attempts',
    rushYds: 'Rushing Yards', rushTD: 'Rushing TD', rushAtt: 'Carries',
    rec: 'Receptions', recYds: 'Receiving Yards', recTD: 'Receiving TD',
    tackles: 'Tackles', defSacks: 'Sacks', ints: 'Interceptions', ff: 'Forced Fumbles',
    fr: 'Fumble Recoveries', pd: 'Pass Deflections', fgMade: 'FG Made', xpMade: 'XP Made',
    games: 'Games', punts: 'Punts', puntYds: 'Punt Yards', inside20: 'Inside 20',
  };
  return map[k] ?? k;
}

function findAnyPlayer(id) {
  const league = store.league;
  if (!league) return null;
  for (const tid of league.teamOrder) {
    const t = league.teams[tid];
    const p = t.roster.find((x) => x.id === id);
    if (p) return { player: p, team: t };
  }
  const fa = (league.freeAgents ?? []).find((x) => x.id === id);
  if (fa) return { player: fa, team: null };
  // prospects
  const prospects = league.draft?.prospects ?? league.draftClass ?? [];
  const pr = prospects.find((x) => x.id === id);
  if (pr) return { player: pr, team: null, prospect: true };
  return null;
}

export function bindPlayer(root) {
  root.querySelectorAll('[data-action="player-actions"]').forEach((b) =>
    b.addEventListener('click', () => playerActions(b.dataset.id)));
  root.querySelectorAll('[data-action="block-toggle"]').forEach((b) =>
    b.addEventListener('click', () => store.toggleTradeBlock(b.dataset.id)));
  bindUpgradeButtons(root);
}

function playerActions(id) {
  const team = store.myTeam;
  const p = team.roster.find((x) => x.id === id);
  if (!p) return;
  openModal({
    title: `${p.firstName} ${p.lastName}`,
    body: `<div class="col" style="gap:8px">
      ${p.careerProfile?.holdout?.status === 'open' ? `<button class="btn block primary" data-modal="holdout">${icon('handshake')} Address holdout</button>` : ''}
      <button class="btn block ghost" data-modal="restructure">${icon('money')} Restructure contract</button>
      <button class="btn block ghost" data-modal="extend">${icon('doc')} Offer extension</button>
      ${!(team.retiredNumbers ?? []).some((r) => r.number === p.jersey) ? `<button class="btn block ghost" data-modal="retire">${icon('shirt')} Retire No. ${esc(String(p.jersey ?? ''))}</button>` : ''}
      <button class="btn block danger" data-modal="release">${icon('trash')} Release player</button>
    </div>`,
    actions: [{ label: 'Close', cls: 'ghost' }],
    onMount: (rootEl) => {
      rootEl.querySelector('[data-modal="holdout"]')?.addEventListener('click', () => {
        closeModal();
        holdoutModal(p, team);
      });
      rootEl.querySelector('[data-modal="release"]')?.addEventListener('click', () => {
        closeModal();
        openConfirm('Release player', `Releasing ${p.firstName} ${p.lastName} leaves ${moneyFull(deadMoney(p.contract))} in dead money. Continue?`,
          async () => { await store.releasePlayer(p.id); }, { danger: true, confirm: 'Release' });
      });
      rootEl.querySelector('[data-modal="restructure"]')?.addEventListener('click', () => {
        closeModal();
        restructureModal(p);
      });
      rootEl.querySelector('[data-modal="extend"]')?.addEventListener('click', () => {
        closeModal();
        extendModal(p);
      });
      rootEl.querySelector('[data-modal="retire"]')?.addEventListener('click', () => {
        closeModal();
        openConfirm(`Retire No. ${p.jersey}`,
          `Retire the No. ${p.jersey} worn by ${p.firstName} ${p.lastName}? It hangs in the rafters from now on unless you explicitly unretire it.`,
          async () => { await store.retireNumber(p.id); }, { confirm: 'Retire Number' });
      });
    },
  });
}

/* ============================================================
   HOLDOUT
   ============================================================ */

function holdoutModal(p, team) {
  const h = p.careerProfile?.holdout;
  if (!h || h.status !== 'open') return;
  const demand = h.demand ?? {};
  const label = {
    extension: 'a new contract', raise: 'a raise', guaranteed: 'more guaranteed money',
    role: 'a bigger role', trade: 'a trade',
  }[h.kind] ?? 'a new deal';
  const pers = Career.CAREER_PERSONALITY_MAP[p.careerProfile?.personality];
  const actions = [];
  if (h.kind !== 'trade') {
    actions.push({
      label: 'Open contract talks', cls: 'primary', onClick: () => {
        closeModal();
        extendModal(p, demand);
      },
    });
  }
  if (h.kind === 'role') {
    actions.push({
      label: 'Promise the job', cls: 'primary', onClick: async () => {
        closeModal();
        await store.resolveHoldout(p.id, 'role');
      },
    });
  }
  actions.push({
    label: 'Grant a trade', cls: 'danger', onClick: async () => {
      closeModal();
      await store.resolveHoldout(p.id, 'trade');
    },
  });
  actions.push({
    label: 'Let it play out', cls: 'ghost', onClick: async () => {
      closeModal();
      await store.resolveHoldout(p.id, 'persuade');
    },
  });
  actions.push({ label: 'Close', cls: 'ghost', onClick: () => closeModal() });

  openModal({
    title: `Holdout · ${p.firstName} ${p.lastName}`,
    body: `<div class="col" style="gap:10px">
      <p class="small" style="margin:0;line-height:1.5">${esc(h.message ?? 'The player wants his situation addressed.')}</p>
      <div class="card flat" style="padding:11px">
        <div class="fin-row"><span class="fr-l">Asking for</span><span class="fr-v" style="font-family:var(--sans);font-weight:700">${esc(label)}</span></div>
        <div class="fin-row"><span class="fr-l">Years</span><span class="fr-v">${esc(String(demand.years ?? '—'))}</span></div>
        <div class="fin-row"><span class="fr-l">Annual salary</span><span class="fr-v">${esc(money(demand.salary ?? 0))}</span></div>
        <div class="fin-row"><span class="fr-l">Signing bonus</span><span class="fr-v">${esc(money(demand.bonus ?? 0))}</span></div>
        <div class="fin-row"><span class="fr-l">Guaranteed money</span><span class="fr-v">${esc(money(demand.guaranteed ?? 0))}</span></div>
      </div>
      <p class="tiny dim" style="margin:0;line-height:1.5">Personality: ${esc(pers?.label ?? '—')}. Loyalty ${esc(String(Math.round(p.careerProfile?.loyalty ?? 0)))}/100, confidence ${esc(String(Math.round(p.careerProfile?.confidence ?? 0)))}/100. A holdout is a negotiation, not a farewell: a deal, a promised role or a trade each settle it.</p>
    </div>`,
    actions,
  });
}

function restructureModal(p) {
  const max = Math.floor((p.contract?.salary ?? 0) * 0.72);
  openModal({
    title: 'Restructure Contract',
    body: `<div class="col" style="gap:12px">
      <p class="small muted" style="margin:0">Convert base salary into signing bonus to create immediate cap room. This adds years of dead money.</p>
      <div class="field"><label>Amount to convert</label>
        <input class="input" type="range" min="0" max="${max}" step="100000" value="${Math.floor(max / 2)}" data-restructure-range>
        <div class="row between" style="margin-top:4px">
          <span class="tiny dim">$0</span>
          <span class="mono" style="font-weight:800" data-restructure-value>${esc(money(Math.floor(max / 2)))}</span>
        </div>
      </div>
      <div class="fin-row"><span class="fr-l">Current cap hit</span><span class="fr-v">${esc(money(capHitTotal(p.contract)))}</span></div>
    </div>`,
    actions: [
      { label: 'Cancel', cls: 'ghost', onClick: () => closeModal() },
      { label: 'Restructure', cls: 'primary', onClick: async () => {
        const val = Number(p.__restructure || Math.floor(max / 2));
        closeModal();
        await store.restructure(p.id, val);
      } },
    ],
    onMount: (rootEl) => {
      const range = rootEl.querySelector('[data-restructure-range]');
      const label = rootEl.querySelector('[data-restructure-value]');
      range?.addEventListener('input', () => {
        p.__restructure = Number(range.value);
        if (label) label.textContent = money(Number(range.value));
      });
      p.__restructure = Math.floor(max / 2);
    },
  });
}

function extendModal(p, demand = null) {
  const cap = capForSeason(store.seasonIndex);
  const mv = marketValue(p, cap);
  const defSalary = Math.round(demand?.salary ?? mv * 1.04);
  const defYears = clamp(Number(demand?.years ?? 3), 1, 5);
  const defBonus = Math.round(demand?.bonus ?? defSalary * 0.2);
  const defGuaranteed = Math.round(demand?.guaranteed ?? defSalary * defYears * 0.4);
  openModal({
    title: `Extend ${p.lastName}`,
    body: `<div class="col" style="gap:12px">
      ${demand ? `<div class="card flat" style="padding:10px">
        <div class="eyebrow accent">Player's request</div>
        <div class="small" style="margin-top:3px;line-height:1.45">${esc(p.careerProfile?.holdout?.message ?? 'He is looking for a new contract.')}</div>
      </div>` : ''}
      <div class="grid keep-g2">
        <div class="field"><label>Years</label>
          <select class="select" data-ext-years>
            ${[1, 2, 3, 4, 5].map((y) => `<option value="${y}" ${y === defYears ? 'selected' : ''}>${y} year${y === 1 ? '' : 's'}</option>`).join('')}
          </select></div>
        <div class="field"><label>Annual salary</label>
          <input class="input" type="number" step="250000" data-ext-salary value="${defSalary}"></div>
      </div>
      <div class="grid keep-g2">
        <div class="field"><label>Signing bonus</label>
          <input class="input" type="number" step="250000" data-ext-bonus value="${defBonus}"></div>
        <div class="field"><label>Guaranteed money</label>
          <input class="input" type="number" step="250000" data-ext-guaranteed value="${defGuaranteed}"></div>
      </div>
      <p class="small muted" style="margin:0">The player is expecting around ${esc(money(mv))} per season. His confidence and loyalty shape what he will take; a money-minded player will ask for more.</p>
    </div>`,
    actions: [
      { label: 'Cancel', cls: 'ghost', onClick: () => closeModal() },
      { label: 'Offer', cls: 'primary', onClick: async () => {
        const rootEl = document.getElementById('modal-root');
        const years = Number(rootEl.querySelector('[data-ext-years]').value);
        const salary = Number(rootEl.querySelector('[data-ext-salary]').value);
        const bonus = Number(rootEl.querySelector('[data-ext-bonus]').value);
        const guaranteed = Number(rootEl.querySelector('[data-ext-guaranteed]')?.value) || Math.round(salary * years * 0.4);
        closeModal();
        const res = await store.extendContract(p.id, { years, salary, bonus, guaranteed });
        if (!res.ok) store.toast(res.reason ?? 'Extension rejected', 'bad');
      } },
    ],
  });
}

/* ============================================================
   CONTRACTS
   ============================================================ */

export function contractsScreen() {
  const team = store.myTeam;
  if (!team) return emptyState('No franchise');
  const league = store.league;
  const cap = capForSeason(league.seasonIndex);
  const used = teamCapUsed(team.roster, league.seasonIndex);
  const space = cap - used;
  const pos = store.ui.contractsPos ?? 'ALL';

  const rows = team.roster
    .filter((p) => p.contract && matchPos(p.pos, pos))
    .map((p) => ({ p, ...capHit(p.contract), dead: deadMoney(p.contract) }))
    .sort((a, b) => b.total - a.total);

  const expiring = team.roster.filter((p) => p.contract && p.contract.years <= 1 && matchPos(p.pos, pos));

  return `
  <div class="screen">
    <div class="eyebrow accent">Team Management</div>
    <h1 class="page-title" style="margin-bottom:4px">Contracts</h1>
    <div class="page-sub" style="margin-bottom:10px">Salary cap ${esc(money(cap))} · ${esc(money(used))} committed</div>

    <div class="row between wrap" style="gap:8px;margin-bottom:10px">
      ${positionFilter(pos, 'contracts-pos')}
      <span class="small muted">${rows.length} active deal${rows.length === 1 ? '' : 's'}</span>
    </div>

    <div class="card" style="margin-bottom:12px">
      <div style="padding:13px">
        <div class="row between" style="margin-bottom:7px">
          <span class="small muted">Cap usage</span>
          <span class="mono" style="font-weight:800">${esc(money(used))} / ${esc(money(cap))}</span>
        </div>
        <div class="meter ${space < 0 ? 'bad' : used / cap > 0.92 ? 'warn' : 'good'} lg"><i style="width:${Math.min(100, (used / cap) * 100)}%"></i></div>
        <div class="grid g3" style="margin-top:12px">
          ${statTile('Cap Space', raw(`<span class="${space < 0 ? 'neg' : ''}">${esc(money(space))}</span>`), '')}
          ${statTile('Contracts', String(rows.length), '')}
          ${statTile('Expiring', String(expiring.length), 'Need new deals')}
        </div>
      </div>
    </div>

    <div class="card">
      <div class="card-head"><h3>Active Contracts</h3><span class="chip">${rows.length}</span></div>
      ${rows.length ? rows.map((r) => `
        <div class="list-row clickable" data-action="player" data-id="${esc(r.p.id)}">
          ${playerAvatar(r.p, team, 'sm')}
          <span class="lr-main">
            <span class="lr-title">${esc(r.p.firstName)} ${esc(r.p.lastName)}</span>
            <span class="lr-sub">${esc(r.p.pos)} · ${r.years} yr${r.years === 1 ? '' : 's'} · base ${esc(money(r.salary))}</span>
          </span>
          <span class="lr-end col" style="align-items:flex-end;gap:1px">
            <span class="mono" style="font-weight:800;font-size:12.5px">${esc(money(r.total))}</span>
            <span class="tiny dim">${r.years <= 1 ? 'Expiring' : 'Cap hit'}</span>
          </span>
        </div>`).join('') : `<div class="empty" style="padding:22px">${icon('doc')}<div class="e-title">No contracts</div><div class="e-sub">No players at this position.</div></div>`}
    </div>

    <div class="card" style="margin-top:12px">
      <div class="card-head"><h3>Expiring Deals</h3><span class="chip warn">${expiring.length}</span></div>
      ${expiring.length ? expiring.map((p) => `
        <div class="list-row clickable" data-action="player" data-id="${esc(p.id)}">
          ${playerAvatar(p, team, 'sm')}
          <span class="lr-main">
            <span class="lr-title">${esc(p.firstName)} ${esc(p.lastName)}</span>
            <span class="lr-sub">${esc(p.pos)} · Age ${p.age} · ${esc(money(capHitTotal(p.contract)))}</span>
          </span>
          ${rating(p.overall)}
        </div>`).join('') : `<div class="empty" style="padding:22px">${icon('check')}<div class="e-title">Nothing expiring</div><div class="e-sub">${pos === 'ALL' ? 'Every contract has multiple years remaining.' : 'No expiring deals at this position.'}</div></div>`}
    </div>
  </div>`;
}

export function bindContracts(root) {
  const filter = root.querySelector('[data-action="contracts-pos"]');
  if (filter) filter.addEventListener('change', () => store.setUI('contractsPos', filter.value));
}

/* ============================================================
   COACHES
   ============================================================ */

export function coachesScreen() {
  const team = store.myTeam;
  if (!team) return emptyState('No franchise');
  const staff = team.coaches ?? {};
  const quality = staffQuality(staff);

  const order = ['HC', 'OC', 'DC', 'STC', 'QBC', 'RBC', 'WRC', 'OLC', 'DLC', 'LBC', 'DBC'];

  return `
  <div class="screen">
    <div class="eyebrow accent">Team Management</div>
    <h1 class="page-title" style="margin-bottom:4px">Coaching Staff</h1>
    <div class="page-sub" style="margin-bottom:12px">Staff quality ${Math.round(quality)} · Offense ${Math.round(schemeRating(staff, 'O'))} · Defense ${Math.round(schemeRating(staff, 'D'))}</div>

    <div class="grid g3" style="margin-bottom:12px">
      ${statTile('Staff Quality', String(Math.round(quality)), 'Overall grade')}
      ${statTile('Offense', String(Math.round(schemeRating(staff, 'O'))), 'Scheme quality')}
      ${statTile('Defense', String(Math.round(schemeRating(staff, 'D'))), 'Scheme quality')}
    </div>

    ${order.filter((role) => staff[role]).map((role) => {
      const c = staff[role];
      const roleLabel = COACH_ROLES.find((r) => r.id === role)?.label ?? role;
      const attrs = COACH_ATTRS[role] ?? ['development'];
      return `
      <div class="card" style="margin-bottom:10px">
        <div class="card-head">
          <h3>${esc(roleLabel)}</h3>
          <span class="chip ${c.overall >= 78 ? 'gold' : c.overall >= 68 ? 'good' : ''}">${Math.round(c.overall)} OVR</span>
        </div>
        <div style="padding:13px">
          <div class="row between" style="margin-bottom:9px">
            <div>
              <div style="font-size:14px;font-weight:800">${esc(c.firstName)} ${esc(c.lastName)}</div>
              <div class="tiny muted">Age ${c.age} · ${esc(COACH_PERSONALITY_MAP[c.personality]?.label ?? 'Coach')} · ${esc(money(c.contract?.salary ?? 0))}/yr</div>
            </div>
            <div class="right">
              <div class="small muted">Career</div>
              <div class="mono small" style="font-weight:700">${c.career?.wins ?? 0}–${c.career?.losses ?? 0}</div>
            </div>
          </div>
          <div class="col" style="gap:6px">
            ${attrs.map((a) => `
              <div class="abar">
                <span class="abar-label">${esc(COACH_ATTR_LABELS[a] ?? a)}</span>
                <span class="meter ${(c.attrs?.[a] ?? 50) >= 82 ? 'good' : (c.attrs?.[a] ?? 50) < 55 ? 'bad' : ''}"><i style="width:${c.attrs?.[a] ?? 50}%"></i></span>
                <span class="abar-val">${c.attrs?.[a] ?? 50}</span>
              </div>`).join('')}
          </div>
        </div>
      </div>`;
    }).join('')}
  </div>`;
}

export function bindCoaches() {}

/* ============================================================
   STRATEGY
   ============================================================ */

export function strategyScreen() {
  const team = store.myTeam;
  if (!team) return emptyState('No franchise');
  const s = team.schemes ?? {};
  const offPhil = OFF_PHILOSOPHIES.find((p) => p.id === s.off) ?? OFF_PHILOSOPHIES[0];
  const defPhil = DEF_PHILOSOPHIES.find((p) => p.id === s.def) ?? DEF_PHILOSOPHIES[0];

  return `
  <div class="screen">
    <div class="eyebrow accent">Team Management</div>
    <h1 class="page-title" style="margin-bottom:4px">Team Strategy</h1>
    <div class="page-sub" style="margin-bottom:12px">Tactical identity shapes every simulated game.</div>

    <div class="card" style="margin-bottom:12px">
      <div class="card-head"><h3>Offensive Philosophy</h3><span class="chip info">${esc(offPhil.label)}</span></div>
      <div style="padding:12px">
        <div class="choice-grid">
          ${OFF_PHILOSOPHIES.map((p) => `
            <button class="choice ${s.off === p.id ? 'on' : ''}" data-action="set-off" data-id="${p.id}">
              <div style="font-weight:800">${esc(p.label)}</div>
              <div class="tiny dim" style="margin-top:3px">${Math.round(p.pass * 100)}% pass</div>
            </button>`).join('')}
        </div>
        <p class="small muted" style="margin:10px 0 0;line-height:1.5">${esc(offPhil.desc)}</p>
      </div>
    </div>

    <div class="card" style="margin-bottom:12px">
      <div class="card-head"><h3>Defensive Philosophy</h3><span class="chip warn">${esc(defPhil.label)}</span></div>
      <div style="padding:12px">
        <div class="choice-grid">
          ${DEF_PHILOSOPHIES.map((p) => `
            <button class="choice ${s.def === p.id ? 'on' : ''}" data-action="set-def" data-id="${p.id}">
              <div style="font-weight:800">${esc(p.label)}</div>
              <div class="tiny dim" style="margin-top:3px">${Math.round(p.blitz * 100)}% blitz</div>
            </button>`).join('')}
        </div>
        <p class="small muted" style="margin:10px 0 0;line-height:1.5">${esc(defPhil.desc)}</p>
      </div>
    </div>

    <div class="card">
      <div class="card-head"><h3>Tactical Preferences</h3></div>
      <div style="padding:13px" class="col" style="gap:14px">
        ${sliderRow('Aggressiveness', s.aggression ?? 55, 'set-aggression', 'More aggressive play calling on both sides.')}
        ${sliderRow('Fourth Down Decisions', s.fourthDown ?? 50, 'set-fourth', 'Higher means going for it more often.')}
        ${sliderRow('Clock Management', s.clock ?? 55, 'set-clock', 'Higher means playing faster and taking more shots.')}
      </div>
    </div>
  </div>`;
}

function sliderRow(label, value, action, hint) {
  return `<div>
    <div class="row between" style="margin-bottom:4px">
      <span class="small" style="font-weight:700">${esc(label)}</span>
      <span class="mono small" style="font-weight:800">${esc(String(value))}</span>
    </div>
    <input type="range" min="10" max="90" value="${esc(String(value))}" data-action="${action}">
    <div class="tiny dim" style="margin-top:3px">${esc(hint)}</div>
  </div>`;
}

export function bindStrategy(root) {
  root.querySelectorAll('[data-action="set-off"]').forEach((b) =>
    b.addEventListener('click', () => store.setScheme('off', b.dataset.id)));
  root.querySelectorAll('[data-action="set-def"]').forEach((b) =>
    b.addEventListener('click', () => store.setScheme('def', b.dataset.id)));
  ['aggression', 'fourth', 'clock'].forEach((key) => {
    const el = root.querySelector(`[data-action="set-${key}"]`);
    if (!el) return;
    el.addEventListener('change', () => {
      const map = { aggression: 'aggression', fourth: 'fourthDown', clock: 'clock' };
      store.setScheme(map[key], Number(el.value));
    });
  });
}

/* ============================================================
   INJURIES
   ============================================================ */

export function injuriesScreen() {
  const team = store.myTeam;
  if (!team) return emptyState('No franchise');
  const pos = store.ui.injuriesPos ?? 'ALL';
  const injured = team.roster
    .filter((p) => p.injury && matchPos(p.pos, pos))
    .sort((a, b) => b.injury.weeksLeft - a.injury.weeksLeft);
  const healthy = team.roster.filter((p) => !p.injury && matchPos(p.pos, pos));

  return `
  <div class="screen">
    <div class="eyebrow accent">Team Management</div>
    <h1 class="page-title" style="margin-bottom:4px">Injury Report</h1>
    <div class="page-sub" style="margin-bottom:10px">${injured.length} on the report · ${healthy.length} available</div>

    <div class="row between wrap" style="gap:8px;margin-bottom:10px">
      ${positionFilter(pos, 'injuries-pos')}
      <span class="small muted">${team.roster.length} players on the roster</span>
    </div>

    ${injured.length ? `
      <div class="card">
        ${injured.map((p) => `
          <div class="list-row clickable" data-action="player" data-id="${esc(p.id)}">
            ${playerAvatar(p, team, 'sm')}
            <span class="lr-main">
              <span class="lr-title">${esc(p.firstName)} ${esc(p.lastName)}</span>
              <span class="lr-sub">${esc(p.injury.type)} · ${p.injury.weeksLeft} week${p.injury.weeksLeft === 1 ? '' : 's'} remaining</span>
              <span class="meter ${p.injury.severity === 'severe' ? 'bad' : 'warn'}" style="margin-top:6px;display:block"><i style="width:${clamp(100 - (p.injury.weeksLeft / Math.max(1, p.injury.weeksTotal)) * 100, 4, 100)}%"></i></span>
            </span>
            <span class="lr-end">
              ${posBadge(p.pos)}
              <div class="chip ${p.injury.severity === 'severe' ? 'bad' : p.injury.severity === 'moderate' ? 'warn' : ''}" style="margin-top:4px">${esc(p.injury.severity)}</div>
            </span>
          </div>`).join('')}
      </div>` : `<div class="card">${emptyState('Nobody injured', pos === 'ALL' ? 'The roster is at full strength.' : 'No injuries at this position.', 'heart')}</div>`}

    ${healthy.length ? `
      <div class="card" style="margin-top:12px">
        <div class="card-head"><h3>Available</h3><span class="chip good">${healthy.length}</span></div>
        ${healthy.slice(0, 12).map((p) => `
          <div class="list-row">
            ${playerAvatar(p, team, 'sm')}
            <span class="lr-main"><span class="lr-title">${esc(p.firstName)} ${esc(p.lastName)}</span>
            <span class="lr-sub">${esc(p.pos)} · Age ${p.age}</span></span>
            ${rating(p.overall)}
          </div>`).join('')}
        ${healthy.length > 12 ? `<div style="padding:8px 13px"><span class="small muted">and ${healthy.length - 12} more</span></div>` : ''}
      </div>` : ''}
  </div>`;
}

export function bindInjuries(root) {
  const filter = root.querySelector('[data-action="injuries-pos"]');
  if (filter) filter.addEventListener('change', () => store.setUI('injuriesPos', filter.value));
}
