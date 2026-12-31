/* ============================================================
   shell.js — app shell, top bar, nav, modals, toasts
   ============================================================ */

import { esc, raw, money } from '../core/util.js';
import { icon, brandMark } from './icons.js';
import { teamLogo, contrastOn } from './widgets.js';
import { themeVars } from './theme.js';
import { enhanceSelects, closeDropdowns } from './dropdown.js';
import { breakingForShell } from '../systems/media.js';
import { teamCapSpace } from '../core/contracts.js';

/* ------------------------------------------------------------
   CATEGORIES — the top bar sets the context, the sidebar follows
   ------------------------------------------------------------ */
export const CATEGORIES = [
  {
    id: 'home', label: 'Home', screen: 'dashboard',
    screens: ['dashboard', 'calendar', 'settings'],
    items: [
      { id: 'dashboard', label: 'Home' },
      { id: 'calendar', label: 'Calendar' },
      { id: 'settings', label: 'Settings' },
    ],
  },
  {
    id: 'news', label: 'News', screen: 'media',
    screens: ['media', 'news', 'article', 'mediaPower', 'mediaShow', 'mediaInsiders', 'mediaArchive', 'press', 'pressEntry'],
    items: [
      { id: 'media', label: 'Network Home' },
      { id: 'mediaPower', label: 'Power Rankings' },
      { id: 'mediaShow', label: 'SportsCenter Live' },
      { id: 'mediaInsiders', label: 'Insiders' },
      { id: 'press', label: 'Press Room' },
      { id: 'mediaArchive', label: 'Archive' },
    ],
  },
  {
    id: 'team', label: 'Team', screen: 'roster',
    screens: ['roster', 'upgrades', 'depth', 'player', 'team', 'contracts', 'coaches', 'strategy', 'injuries', 'finances', 'stadium', 'fans'],
    items: [
      { id: 'roster', label: 'Team Roster' },
      { id: 'upgrades', label: 'Upgrade Players' },
      { id: 'depth', label: 'Depth Chart' },
      { id: 'contracts', label: 'Contracts' },
      { id: 'injuries', label: 'Injury Report' },
      { id: 'coaches', label: 'Coaches' },
      { id: 'strategy', label: 'Strategy' },
      { id: 'finances', label: 'Finances' },
      { id: 'stadium', label: 'Stadium' },
      { id: 'fans', label: 'Fans' },
    ],
  },
  {
    id: 'league', label: 'League', screen: 'standings',
    screens: ['standings', 'playoffpicture', 'stats', 'schedule', 'playoffs', 'teams', 'game', 'nflhistory', 'history', 'awards', 'halloffame'],
    items: [
      { id: 'standings', label: 'Standings' },
      { id: 'playoffpicture', label: 'Playoff Picture' },
      { id: 'stats', label: 'Statistics' },
      { id: 'schedule', label: 'Schedule' },
      { id: 'playoffs', label: 'Playoffs' },
      { id: 'teams', label: 'League Rosters' },
      { id: 'nflhistory', label: 'History' },
      { id: 'history', label: 'Franchise History' },
      { id: 'awards', label: 'Awards' },
      { id: 'halloffame', label: 'Hall of Fame' },
    ],
  },
  {
    id: 'trades', label: 'Trades', screen: 'trades',
    screens: ['trades', 'freeagency', 'deadline', 'tradeblock', 'transwire'],
    items: [
      { id: 'trades', label: 'Trades' },
      { id: 'tradeblock', label: 'Trade Block' },
      { id: 'deadline', label: 'Trade Deadline' },
      { id: 'freeagency', label: 'Free Agency' },
      { id: 'transwire', label: 'Transaction Wire' },
    ],
  },
  {
    id: 'draft', label: 'Draft', screen: 'draft',
    screens: ['draft', 'draftboard', 'scouting', 'prospect', 'fantasy'],
    items: [
      { id: 'draft', label: 'Draft' },
      { id: 'scouting', label: 'Draft Room' },
      { id: 'fantasy', label: 'Fantasy Draft', show: (league) => !!league?.fantasyDraft },
    ],
  },
];

export const NAV = CATEGORIES;

export function categoryFor(route) {
  const name = route?.name;
  return CATEGORIES.find((c) => c.screens.includes(name)) ?? CATEGORIES[0];
}

export function itemActive(route, item) {
  if (!route || !item) return false;
  const name = route.name;
  if (item.id !== name) {
    // a player profile is part of the roster section
    if (!(item.id === 'roster' && name === 'player')) return false;
  }
  const view = route.params?.id ?? null;
  if (item.view) return view === item.view;
  return true;
}

export function isActive(route, id) {
  const item = CATEGORIES.flatMap((c) => c.items).find((it) => it.id === id && !it.view);
  return item ? itemActive(route, item) : false;
}

/* ============================================================
   RENDER
   ============================================================ */

export function renderShell(store, screenHtml, opts = {}) {
  const { league, route } = store;
  const team = league ? store.myTeam : null;

  if (!league) {
    return `
      <div class="app-root">
        <div class="stadium-bg"></div>
        <div class="field-glow"></div>
        ${screenHtml}
        ${renderToasts(store)}
      </div>`;
  }

  const primary = team?.colors?.primary ?? '#1d4ed8';
  const accent = team?.colors?.accent ?? '#f59e0b';
  const secondary = team?.colors?.secondary ?? '#cbd5e1';
  const styleVars = themeVars(team);
  const breaking = breakingForShell(league);
  const yearNo = Math.max(1, (league.seasonYear ?? 2026) - 2025);
  const headPhase = {
    preseason: 'Preseason', regular: `Week ${league.week}`, playoffs: 'Playoffs',
    awards: 'Awards', offseason: 'Offseason', combine: 'Combine', freeagency: 'Free Agency',
    prodays: 'Pro Days', draft: 'Draft', trainingcamp: 'Camp',
  }[league.phase] ?? league.phase;
  const capSpace = team ? teamCapSpace(team.roster ?? [], league.seasonIndex) : 0;
  const current = categoryFor(route);

  return `
  <div class="app-root" style="${styleVars}">
    <div class="stadium-bg"></div>
    <div class="field-glow"></div>

    <header class="fx-header">
      <div class="fx-head-left">
        ${store.canGoBack() ? `<button class="btn icon ghost sm fx-back" data-action="back" aria-label="Back">${icon('back')}</button>` : ''}
        <button class="fx-brand" data-action="go" data-screen="dashboard">
          ${team ? teamLogo(team, 'sm') : ''}
          <span class="fx-brand-text">
            <b>Franchise</b>
            <small>Football Dynasty${team ? ` · ${esc(team.fullName)}` : ''}</small>
          </span>
        </button>
      </div>
      <div class="fx-head-right">
        <span class="fx-meta"><b>Year ${yearNo}</b></span>
        <span class="fx-meta">${esc(headPhase)}</span>
        <span class="fx-cap" title="Salary cap space">${esc(money(capSpace))}</span>
        ${team ? `<span class="fx-head-logo">${teamLogo(team, 'sm')}</span>` : ''}
        <button class="btn icon ghost sm" data-action="quick-save" aria-label="Save game" title="Save game">${icon('save')}</button>
        <button class="btn icon ghost sm" data-action="go" data-screen="settings" aria-label="Settings" title="Settings">${icon('settings')}</button>
      </div>
    </header>

    <nav class="fx-tabs" aria-label="Categories">
      ${CATEGORIES.map((cat) => {
        const active = cat.screens.includes(route.name);
        return `<button class="fx-tab${active ? ' active' : ''}" data-action="go" data-screen="${cat.screen}"${active ? ' aria-current="page"' : ''}>${esc(cat.label)}</button>`;
      }).join('')}
    </nav>

    ${breaking ? `<button class="breaking-bar" data-action="go" data-screen="article" data-id="${esc(breaking.id)}">
      <span class="bb-tag">${icon('bolt')} Breaking</span>
      <span class="bb-text">${esc(breaking.headline)}</span>
      <span class="bb-arrow">${icon('right')}</span>
    </button>` : ''}

    <aside class="sidebar">
      <div class="sidebar-brand">
        <span class="mark">${brandMark()}</span>
        <span class="word">Football Dynasty<small>${esc(String(league.seasonYear))} SEASON</small></span>
      </div>
      <nav class="sidebar-nav">
        <div class="group-label">${esc(current.label)}</div>
        ${current.items.filter((it) => !it.show || it.show(league)).map((it) => {
          const active = itemActive(route, it);
          const viewAttr = it.view ? ` data-id="${esc(it.view)}"` : '';
          return `<button class="${active ? 'active' : ''}" data-action="go" data-screen="${it.id}"${viewAttr}${active ? ' aria-current="page"' : ''}>
            <span>${esc(it.label)}</span>
          </button>`;
        }).join('')}
      </nav>
      <div class="sidebar-foot">
        <button class="btn ghost block sm" data-action="exit-menu">${icon('back')} Main Menu</button>
      </div>
    </aside>

    <div class="app-body">
      <div class="screen-wrap" id="screen-wrap">${screenHtml}</div>
    </div>

    ${store.busy ? `
      <div class="modal-backdrop" style="z-index:250;align-items:center">
        <div class="col center" style="gap:14px;padding:24px">
          <div style="width:44px;height:44px;border-radius:50%;border:3px solid var(--line-2);border-top-color:var(--accent)" class="spin"></div>
          <div class="small muted">${esc(store.busyMsg)}</div>
        </div>
      </div>` : ''}

    <div id="modal-root"></div>
    ${renderToasts(store)}
  </div>`;
}

function phrase(league) {
  const phase = {
    preseason: 'Preseason', regular: 'Regular Season', playoffs: 'Playoffs',
    awards: 'Awards', offseason: 'Offseason', combine: 'Scouting Combine', freeagency: 'Free Agency',
    prodays: 'Pro Days', draft: 'Draft', trainingcamp: 'Training Camp',
  }[league.phase] ?? league.phase;
  const week = league.phase === 'regular' ? ` · Week ${league.week}` : '';
  return `${phase}${week}`;
}

function renderToasts(store) {
  if (!store.toasts?.length) return '';
  return `<div class="toast-root">
    ${store.toasts.map((t) => `
      <div class="toast ${t.kind}">
        <span class="t-ico">${icon(t.kind === 'good' ? 'check' : t.kind === 'bad' ? 'warn' : t.kind === 'warn' ? 'warn' : 'info')}</span>
        <span>${esc(t.message)}</span>
      </div>`).join('')}
  </div>`;
}

/* ============================================================
   MODALS
   ============================================================ */

let modalState = null;

export function openModal({ title, body, actions = [], size = '', onMount }) {
  closeDropdowns();
  modalState = { title, body, actions, size };
  const root = document.getElementById('modal-root');
  if (!root) return;
  root.innerHTML = `
    <div class="modal-backdrop" data-modal-backdrop>
      <div class="modal ${size}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
        <div class="modal-head">
          <h3>${esc(title)}</h3>
          <button class="btn icon ghost sm" data-action="close-modal" aria-label="Close">${icon('close')}</button>
        </div>
        <div class="modal-body">${body}</div>
        ${actions.length ? `<div class="modal-foot">
          ${actions.map((a, i) => `<button class="btn ${a.cls ?? ''}" data-action="modal-action" data-index="${i}" ${a.disabled ? 'disabled' : ''}>${a.label}</button>`).join('')}
        </div>` : ''}
      </div>
    </div>`;
  enhanceSelects(root);
  if (onMount) onMount(root);
}

export function closeModal() {
  closeDropdowns();
  modalState = null;
  const root = document.getElementById('modal-root');
  if (root) root.innerHTML = '';
}

export function getModal() { return modalState; }

export function openConfirm(title, message, onConfirm, opts = {}) {
  openModal({
    title,
    body: `<p class="small" style="color:var(--text-2);line-height:1.55">${esc(message)}</p>`,
    actions: [
      { label: opts.cancel ?? 'Cancel', cls: 'ghost', onClick: () => closeModal() },
      { label: opts.confirm ?? 'Confirm', cls: opts.danger ? 'danger' : 'primary', onClick: () => { closeModal(); onConfirm(); } },
    ],
  });
}

/* ============================================================
   TAB ROUTING
   ============================================================ */

export function tabTarget(tab) {
  switch (tab) {
    case 'dashboard': return ['dashboard', {}];
    case 'roster': return ['roster', {}];
    case 'league': return ['standings', {}];
    case 'transactions': return ['freeagency', {}];
    case 'media': return ['media', {}];
    case 'more': return ['more', {}];
    default: return ['dashboard', {}];
  }
}
