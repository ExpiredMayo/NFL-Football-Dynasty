/* ============================================================
   screen-fantasy.js — the fantasy draft room
   ============================================================
   A 53-round snake draft of every NFL player, shown on the
   NFL Draft stage. The stage is the "on the clock" screen; the
   board is the "make your selection" list of the best available
   players with the club's needs beside it.
   ============================================================ */

import { esc, clamp } from '../core/util.js';
import { icon } from './icons.js';
import {
  teamLogo, playerAvatar, positionFilter, posBadge, emptyState, nflShield, attrBars,
} from './widgets.js';
import { heightStr, attrList, displayDevTrait } from '../core/player.js';
import { store } from './store.js';
import { openModal, closeModal, openConfirm } from './shell.js';
import * as Fantasy from '../systems/fantasy.js';

const ordinalRound = (n) => {
  if (n === 1) return '1st';
  if (n === 2) return '2nd';
  if (n === 3) return '3rd';
  return `${n}th`;
};

const pickLabel = (p) => (p ? `R${p.round} P${p.pick}` : '—');
const playerName = (p) => `${p?.firstName ?? ''} ${p?.lastName ?? ''}`.trim() || 'Player';

/* ============================================================
   SCREEN ENTRY
   ============================================================ */

export function fantasyScreen() {
  const league = store.league;
  const team = store.myTeam;
  if (!league || !team) return emptyState('No franchise');
  const fd = league.fantasyDraft;
  if (!fd) {
    return `<div class="screen wide fantasy-screen">
      <div class="card pad">${emptyState('No fantasy draft', 'This franchise began with the normal league rosters.', 'star')}</div>
    </div>`;
  }
  if (fd.complete) return fantasyCompleteView(league, team, fd);
  const cur = Fantasy.currentPickInfo(league);
  if (!cur) return fantasyCompleteView(league, team, fd);
  const view = store.ui.fantasyView === 'board' ? 'board' : 'stage';
  const isUser = cur.teamId === team.id;
  if (view === 'board' && isUser) return fantasyBoardView(league, team, fd, cur);
  return fantasyStageView(league, team, fd, cur);
}

/* ============================================================
   STAGE — ON THE CLOCK
   ============================================================ */

function fantasyStageView(league, team, fd, cur) {
  const isUser = cur.teamId === team.id;
  const next = Fantasy.nextPickFor(league, team.id, false);
  const last = fd.lastPick;
  const lastTeam = last ? league.teams[last.teamId] : null;
  const lastPlayer = last
    ? (lastTeam?.roster ?? []).find((p) => p.id === last.playerId) ?? null
    : null;
  const upcoming = Fantasy.upcomingPicks(league, 6);
  const roundsLeft = Math.max(0, (fd.rounds ?? 53) - cur.round + (isUser ? 1 : 0));

  return `
  <div class="screen wide fantasy-screen">
    <div class="fd-stage">
      <div class="fd-topbar">
        <div class="fd-brand">
          ${nflShield()}
          <div class="fd-brand-text">
            <b>${esc(String(league.seasonYear))} NFL DRAFT</b>
            <span>Fantasy Draft · ${esc(String(fd.rounds ?? 53))} rounds · ${fd.format === 'fixed' ? 'fixed order' : 'snake order'}</span>
          </div>
        </div>
        <div class="fd-top-pick">
          <span class="fd-live-dot"></span>
          <span>ROUND ${cur.round} · PICK ${cur.pick}</span>
          <small>${cur.overall} overall</small>
        </div>
        <div class="fd-top-user">
          ${teamLogo(team, 'sm')}
          <div>
            <b>${esc(team.fullName)}</b>
            <small>${isUser ? 'On the clock' : `${esc(cur.team?.abbr ?? '')} on the clock`}</small>
          </div>
        </div>
      </div>

      <div class="fd-ticker">
        ${upcoming.map((p) => {
          const t = league.teams[p.teamId];
          return `<span class="fd-ticker-pick ${p.current ? 'now' : ''}">
            ${t ? teamLogo(t, 'xs') : ''}
            <b>${pickLabel(p)}</b>
            <small>${esc(t?.abbr ?? '')}</small>
          </span>`;
        }).join('')}
      </div>

      <div class="fd-stage-left">
        <div class="fd-round-word">ROUND ${cur.round}</div>
        <div class="fd-round-sub">${esc(String(league.seasonYear))} FANTASY DRAFT</div>
        <div class="fd-left-actions">
          ${isUser
    ? `<button class="fd-select-btn" data-action="fantasy-open">
          ${icon('star')} MAKE YOUR SELECTION
        </button>`
    : `<div class="fd-select-btn waiting" aria-live="polite">
          ${icon('clock')} AI PICKING…
        </div>`}
          ${!isUser ? `<button class="btn sm ghost fd-left-btn" data-action="fantasy-skip">${icon('forward')} Skip to User Pick</button>` : ''}
          <button class="btn sm ghost fd-left-btn" data-action="fantasy-auto">${icon('fast')} Simulate Entire Draft</button>
          <button class="btn sm ghost fd-left-btn" data-action="fantasy-menu">${icon('back')} Main Menu</button>
        </div>
        <div class="fd-stage-note">Pick ${cur.pick} of ${cur.teamCount}${next ? ` · Your next pick: ${pickLabel(next)}` : ''}</div>
        <div class="fd-stage-note dim">${isUser ? 'You are on the clock.' : 'Next pick in a moment · 3 seconds between picks.'} ${roundsLeft} round${roundsLeft === 1 ? '' : 's'} remaining</div>
      </div>

      <div class="fd-stage-bottom">
        <div class="fd-prev-card">
          <div class="fd-card-label">PREVIOUS PICK</div>
          ${last ? `<div class="fd-prev-body">
            ${lastPlayer ? playerAvatar(lastPlayer, lastTeam, 'md') : ''}
            <div class="fd-prev-copy">
              <b>${esc(last.name)}</b>
              <span>${esc(last.pos)} · ${esc(last.college || '')}</span>
              <small>${esc(lastTeam?.fullName ?? '')} · ${esc(pickLabel(last))}</small>
            </div>
            ${lastTeam ? teamLogo(lastTeam, 'sm') : ''}
          </div>` : '<div class="fd-prev-empty">No picks yet — the draft is underway.</div>'}
        </div>

        <div class="fd-clock-card">
          <div class="fd-card-label">ON THE CLOCK</div>
          <div class="fd-clock-team">
            ${cur.team ? teamLogo(cur.team, 'lg') : ''}
            <b>${esc(cur.team?.name ?? cur.teamId)}</b>
          </div>
          <div class="fd-clock-sub">${esc(cur.team?.city ?? '')} · ${esc(pickLabel(cur))}</div>
        </div>
      </div>
    </div>
  </div>`;
}

/* ============================================================
   BOARD — MAKE YOUR SELECTION
   ============================================================ */

function fantasyBoardView(league, team, fd, cur) {
  const pos = store.ui.fantasyPos ?? 'ALL';
  const sort = store.ui.fantasySort ?? 'overall';
  const board = Fantasy.fantasyBoard(league, { pos, sort, limit: 80 });
  const needs = Fantasy.fantasyNeeds(team);
  const selected = store.ui.fantasySelected
    ? (fd.pool ?? []).find((p) => p.id === store.ui.fantasySelected) ?? null
    : null;
  const next = Fantasy.nextPickFor(league, team.id, false);
  const selectedName = selected ? playerName(selected) : null;

  return `
  <div class="screen wide fantasy-screen fd-board-screen">
    <div class="fd-board-top">
      <div class="fd-board-actions">
        <button class="btn sm ghost" data-action="fantasy-back">${icon('back')} Back</button>
        <button class="btn sm ghost" data-action="fantasy-card" ${selected ? '' : 'disabled'}>${icon('doc')} Draft Card</button>
        <button class="btn sm ghost" data-action="fantasy-auto">${icon('fast')} Simulate Entire Draft</button>
        <button class="btn sm ghost" data-action="fantasy-menu">${icon('back')} Main Menu</button>
      </div>
      <div class="fd-bt-main">
        <div class="fd-bt-title">MAKE YOUR SELECTION</div>
        <div class="fd-bt-sub">ROUND ${cur.round} · PICK ${cur.pick} · ${esc(cur.team?.abbr ?? '')} ON THE CLOCK${next ? ` · Your next pick ${pickLabel(next)}` : ''}</div>
      </div>
    </div>

    <div class="fd-board-grid">
      <aside class="fd-needs">
        <div class="fd-board-round">
          <b>ROUND ${cur.round}</b>
          <span>${esc(pickLabel(cur))} · ${cur.overall} overall</span>
          <small>${esc(cur.team?.abbr ?? '')} PICK ${cur.pick}</small>
        </div>
        <div class="fd-need-title off">OFFENSIVE NEEDS</div>
        ${needs.offense.map(needRow).join('')}
        <div class="fd-need-title def">DEFENSIVE NEEDS</div>
        ${needs.defense.map(needRow).join('')}
        <div class="fd-need-title st">SPECIAL TEAMS</div>
        ${needs.special.map(needRow).join('')}
      </aside>

      <div class="fd-board-main">
        <div class="fd-board-filters">
          <div class="fd-board-title">
            <span class="fd-best-chip">TOP AVAILABLE</span>
            <b>${board.total} player${board.total === 1 ? '' : 's'}</b>
            <span class="dim">${cur.team?.fullName ?? ''}</span>
          </div>
          <div class="row" style="gap:6px;flex-wrap:wrap">
            ${positionFilter(pos, 'fantasy-pos')}
            <select class="select" style="max-width:210px" data-action="fantasy-sort" aria-label="Sort players">
              ${[['overall', 'Sort: Overall Grade'], ['position', 'Sort: Position'], ['name', 'Sort: Name']]
                .map(([k, l]) => `<option value="${k}" ${sort === k ? 'selected' : ''}>${l}</option>`).join('')}
            </select>
          </div>
        </div>

        <div class="fd-list">
          ${board.items.length ? board.items.map((p, i) => fantasyRow(p, i, selected)).join('')
            : emptyState('No players at this position', 'Clear the filter to see the board.', 'users')}
        </div>
        ${board.total > board.items.length ? `<div class="tiny dim fd-list-note">Showing the top ${board.items.length} of ${board.total}. Filter by position to see more.</div>` : ''}
        <div class="fd-draft-bar">
          <div class="fd-draft-info">${selected
            ? `<span class="fd-draft-kicker">Selected</span> <b>${esc(selectedName)}</b> <span>${esc(selected.pos)} · ${esc(String(selected.overall ?? 50))} OVR</span>`
            : 'Select a player from the board, then draft him.'}</div>
          <button class="btn primary fd-draft-cta" data-action="fantasy-draft" ${selected ? '' : 'disabled'}>${icon('check')} Draft Player</button>
        </div>
      </div>
    </div>
  </div>`;
}

function needRow(x) {
  return `<div class="fd-need-row ${x.need > 0 ? 'need' : 'ok'}">
    <span class="fd-need-pos">${esc(x.pos)}</span>
    <span class="fd-need-count">${x.have}/${x.target}</span>
    <b>${x.need > 0 ? 'NEED' : 'OK'}</b>
  </div>`;
}

function fantasyRow(p, index, selected) {
  const on = selected && selected.id === p.id;
  const skills = attrList(p).slice(0, 3);
  return `<button class="fd-row ${on ? 'on' : ''}" data-action="fantasy-select" data-id="${esc(p.id)}">
    <span class="fd-rank">#${index + 1}</span>
    ${playerAvatar(p, null, 'sm')}
    <span class="fd-row-main">
      <span class="fd-row-name">${esc(playerName(p))}</span>
      <span class="fd-row-college">${esc(p.college ?? '—')}</span>
    </span>
    <span class="fd-row-pos">
      ${posBadge(p.pos)}
      <span class="fd-hw">${esc(heightStr(p.height))} · ${esc(String(p.weight ?? '—'))} lbs</span>
    </span>
    <span class="fd-row-num"><b>${esc(String(p.overall ?? '—'))}</b><small>OVR</small></span>
    <span class="fd-row-skills">${skills.map((a) => `<span>${esc(a.label)} <b>${a.value}</b></span>`).join('')}</span>
  </button>`;
}

/* ============================================================
   DRAFT CARD
   ============================================================ */

function openFantasyCard(player) {
  if (!player) return;
  const team = store.myTeam;
  openModal({
    title: `${player.firstName} ${player.lastName}`,
    body: `
      <div class="fd-card-modal">
        <div class="fd-cm-head">
          ${playerAvatar(player, team, 'lg')}
          <div class="fd-cm-who">
            <div class="fd-cm-name">${esc(playerName(player))}</div>
            <div class="fd-cm-meta">${esc(player.pos)} · ${esc(player.college ?? '')} · Age ${esc(String(player.age ?? '—'))}</div>
            <div class="fd-cm-meta">${esc(heightStr(player.height))} · ${esc(String(player.weight ?? '—'))} lbs · ${esc(displayDevTrait(player).label)}</div>
            <div class="fd-cm-chips">
              ${posBadge(player.pos)}
              <span class="chip info">${esc(String(player.overall ?? '—'))} OVR</span>
            </div>
          </div>
          ${team ? teamLogo(team, 'sm') : ''}
        </div>
        <div class="fd-cm-attributes">
          ${attrBars(player, { limit: 9 })}
        </div>
        <p class="tiny dim" style="margin:10px 0 0">Drafting ${esc(playerName(player))} to the ${esc(team?.fullName ?? 'franchise')}. Contracts are created after the draft to fit the salary cap.</p>
      </div>`,
    actions: [
      { label: 'Back', cls: 'ghost', onClick: () => closeModal() },
      { label: 'Draft Player', cls: 'primary', onClick: () => {
        closeModal();
        store.fantasyDraftPlayer(player.id);
      } },
    ],
  });
}

/* ============================================================
   COMPLETE
   ============================================================ */

function fantasyCompleteView(league, team, fd) {
  const roster = (team.roster ?? []).slice().sort((a, b) => (b.overall ?? 0) - (a.overall ?? 0));
  const mine = (fd.results ?? []).filter((r) => r.teamId === team.id);
  const top = roster.slice(0, 8);
  return `
  <div class="screen wide fantasy-screen fantasy-complete-screen">
    <div class="fd-complete-top">
      <button class="btn primary" data-action="fantasy-continue">${icon('check')} Enter Franchise</button>
      <button class="btn ghost" data-action="fantasy-menu">${icon('back')} Main Menu</button>
    </div>
    <div class="card pad fantasy-complete-card">
      <div class="fd-complete-head">
        ${teamLogo(team, 'lg')}
        <div>
          <div class="eyebrow accent">Fantasy Draft · ${esc(String(league.seasonYear))}</div>
          <h1 class="page-title">Your team is built</h1>
          <div class="page-sub">${roster.length} players drafted over ${esc(String(fd.rounds ?? 53))} rounds. Contracts are set and the salary cap is balanced.</div>
        </div>
      </div>
      <div class="fd-complete-grid">
        <div class="card flat fd-complete-summary">
          <div class="eyebrow">Your draft</div>
          <div class="fin-row"><span class="fr-l">Selections</span><span class="fr-v">${mine.length}</span></div>
          <div class="fin-row"><span class="fr-l">Roster</span><span class="fr-v">${roster.length} / 53</span></div>
          <div class="fin-row"><span class="fr-l">Best player</span><span class="fr-v" style="font-family:var(--sans)">${esc(top[0] ? playerName(top[0]) : '—')}</span></div>
        </div>
        <div class="card flat">
          <div class="eyebrow" style="margin-bottom:6px">Top of your roster</div>
          ${top.map((p) => `<div class="fd-complete-row">${playerAvatar(p, team, 'xs')}<span class="fd-cr-name">${esc(playerName(p))}</span>${posBadge(p.pos)}<b class="mono">${p.overall ?? '—'}</b></div>`).join('')}
        </div>
      </div>
    </div>
  </div>`;
}

/* ============================================================
   BIND
   ============================================================ */

export function bindFantasy(root) {
  const setView = (v) => {
    store.ui.fantasyView = v;
    store.emit();
  };
  root.querySelectorAll('[data-action="fantasy-open"]').forEach((b) =>
    b.addEventListener('click', () => {
      store.ui.fantasySelected = null;
      setView('board');
    }));
  root.querySelectorAll('[data-action="fantasy-back"]').forEach((b) =>
    b.addEventListener('click', () => setView('stage')));
  root.querySelectorAll('[data-action="fantasy-select"]').forEach((b) =>
    b.addEventListener('click', () => {
      store.ui.fantasySelected = store.ui.fantasySelected === b.dataset.id ? null : b.dataset.id;
      store.emit();
    }));
  root.querySelectorAll('[data-action="fantasy-pos"]').forEach((sel) =>
    sel.addEventListener('change', () => {
      store.ui.fantasySelected = null;
      store.ui.fantasyPos = sel.value;
      store.emit();
    }));
  root.querySelectorAll('[data-action="fantasy-sort"]').forEach((sel) =>
    sel.addEventListener('change', () => {
      store.ui.fantasySort = sel.value;
      store.emit();
    }));
  root.querySelectorAll('[data-action="fantasy-draft"]').forEach((b) =>
    b.addEventListener('click', async () => {
      const id = store.ui.fantasySelected;
      if (!id || b.disabled) return;
      b.disabled = true;
      await store.fantasyDraftPlayer(id);
    }));
  root.querySelectorAll('[data-action="fantasy-card"]').forEach((b) =>
    b.addEventListener('click', () => {
      const id = store.ui.fantasySelected;
      const p = id ? (store.league?.fantasyDraft?.pool ?? []).find((x) => x.id === id) : null;
      if (p) openFantasyCard(p);
    }));
  root.querySelectorAll('[data-action="fantasy-auto"]').forEach((b) =>
    b.addEventListener('click', () => {
      openConfirm('Simulate entire draft',
        'Simulate every remaining pick, including yours, and enter the franchise?',
        () => store.fantasyAutoRest(), { confirm: 'Simulate Draft' });
    }));
  root.querySelectorAll('[data-action="fantasy-skip"]').forEach((b) =>
    b.addEventListener('click', async () => {
      if (b.disabled) return;
      b.disabled = true;
      await store.fantasySkipToUser();
    }));
  root.querySelectorAll('[data-action="fantasy-menu"]').forEach((b) =>
    b.addEventListener('click', () => {
      openConfirm('Return to main menu',
        'Your fantasy draft is saved and can be resumed from your franchise.',
        async () => { store.clearDraftTimers(); await store.save(); store.exitToMenu(); },
        { confirm: 'Main Menu' });
    }));
  root.querySelectorAll('[data-action="fantasy-continue"]').forEach((b) =>
    b.addEventListener('click', () => {
      store.replace('dashboard', {});
    }));
}
