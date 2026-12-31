/* ============================================================
   main.js — application bootstrap and router
   ============================================================ */

import { esc, raw } from './core/util.js';
import { store } from './ui/store.js';
import { renderShell, openModal, closeModal, getModal, tabTarget, openConfirm, categoryFor } from './ui/shell.js';
import { icon } from './ui/icons.js';
import { applyTeamTheme } from './ui/theme.js';
import { initFaces } from './ui/faces.js';
import { initFontScale } from './ui/font-scale.js';
import { draftPickReveal, bindDraftReveal } from './ui/draft-reveal.js';
import { enhanceSelects, closeDropdowns, startDropdownObserver } from './ui/dropdown.js';
import * as MenuScreen from './ui/screen-menu.js';
import * as Music from './systems/music.js';

/* ============================================================
   SCREEN REGISTRY — every screen module loads on demand
   ============================================================ */

const SCREENS = {
  menu:         { module: () => import('./ui/screen-menu.js'),         render: 'menuScreen',        bind: 'bindMenu',        chrome: false },
  create:       { module: () => import('./ui/screen-create.js'),       render: 'createScreen',      bind: 'bindCreate',      chrome: false },
  dashboard:    { module: () => import('./ui/screen-dashboard.js'),    render: 'dashboardScreen',   bind: 'bindDashboard' },
  roster:       { module: () => import('./ui/screen-team.js'),         render: 'rosterScreen',      bind: 'bindRoster' },
  upgrades:     { module: () => import('./ui/screen-team.js'),         render: 'upgradesScreen',    bind: 'bindUpgrades' },
  depth:        { module: () => import('./ui/screen-team.js'),         render: 'depthScreen',       bind: 'bindDepth' },
  player:       { module: () => import('./ui/screen-team.js'),         render: 'playerScreen',      bind: 'bindPlayer' },
  contracts:    { module: () => import('./ui/screen-team.js'),         render: 'contractsScreen',   bind: 'bindContracts' },
  coaches:      { module: () => import('./ui/screen-team.js'),         render: 'coachesScreen',     bind: 'bindCoaches' },
  strategy:     { module: () => import('./ui/screen-team.js'),         render: 'strategyScreen',    bind: 'bindStrategy' },
  injuries:     { module: () => import('./ui/screen-team.js'),         render: 'injuriesScreen',    bind: 'bindInjuries' },
  standings:    { module: () => import('./ui/screen-league.js'),       render: 'standingsScreen',   bind: 'bindStandings' },
  playoffpicture: { module: () => import('./ui/screen-spotlight.js'),  render: 'playoffPictureScreen', bind: 'bindPlayoffPicture' },
  schedule:     { module: () => import('./ui/screen-league.js'),       render: 'scheduleScreen',    bind: 'bindSchedule' },
  game:         { module: () => import('./ui/screen-league.js'),       render: 'gameScreen',        bind: 'bindGame' },
  playoffs:     { module: () => import('./ui/screen-league.js'),       render: 'playoffsScreen',    bind: 'bindPlayoffs' },
  teams:        { module: () => import('./ui/screen-league.js'),       render: 'teamsScreen',       bind: 'bindTeams' },
  team:         { module: () => import('./ui/screen-league.js'),       render: 'teamDetailScreen',  bind: 'bindTeamDetail' },
  stats:        { module: () => import('./ui/screen-league.js'),       render: 'statsScreen',       bind: 'bindStats' },
  freeagency:   { module: () => import('./ui/screen-transactions.js'), render: 'freeAgencyScreen',  bind: 'bindFreeAgency' },
  fantasy:      { module: () => import('./ui/screen-fantasy.js'),      render: 'fantasyScreen',     bind: 'bindFantasy',     chrome: false },
  trades:       { module: () => import('./ui/screen-transactions.js'), render: 'tradesScreen',      bind: 'bindTrades' },
  tradeblock:   { module: () => import('./ui/screen-spotlight.js'),    render: 'tradeBlockScreen',  bind: 'bindTradeBlock' },
  transwire:    { module: () => import('./ui/screen-spotlight.js'),    render: 'transactionWireScreen', bind: 'bindTransactionWire' },
  draft:        { module: () => import('./ui/screen-transactions.js'), render: 'draftScreen',       bind: 'bindDraft' },
  draftboard:   { module: () => import('./ui/screen-transactions.js'), render: 'draftBoardScreen',  bind: 'bindDraftBoard' },
  finances:     { module: () => import('./ui/screen-org.js'),          render: 'financesScreen',    bind: 'bindFinances' },
  stadium:      { module: () => import('./ui/screen-org.js'),          render: 'stadiumScreen',     bind: 'bindStadium' },
  fans:         { module: () => import('./ui/screen-org.js'),          render: 'fansScreen',        bind: 'bindFans' },
  history:      { module: () => import('./ui/screen-history.js'),      render: 'historyScreen',     bind: null },
  awards:       { module: () => import('./ui/screen-history.js'),      render: 'awardsScreen',      bind: 'bindAwards' },
  halloffame:   { module: () => import('./ui/screen-legacy.js'),       render: 'hofLegacyScreen',   bind: 'bindLegacy' },
  nflhistory:   { module: () => import('./ui/screen-legacy.js'),       render: 'nflHistoryScreen',  bind: 'bindLegacy' },
  news:         { module: () => import('./ui/screen-media.js'),        render: 'mediaScreen',       bind: 'bindMedia' },
  media:        { module: () => import('./ui/screen-media.js'),        render: 'mediaScreen',       bind: 'bindMedia' },
  article:      { module: () => import('./ui/screen-media.js'),        render: 'articleScreen',     bind: 'bindArticle' },
  mediaPower:   { module: () => import('./ui/screen-media.js'),        render: 'mediaPowerScreen',  bind: 'bindMediaPower' },
  mediaShow:    { module: () => import('./ui/screen-media.js'),        render: 'mediaShowScreen',   bind: 'bindMediaShow' },
  mediaInsiders:{ module: () => import('./ui/screen-media.js'),        render: 'mediaInsidersScreen', bind: 'bindMediaInsiders' },
  mediaArchive: { module: () => import('./ui/screen-media.js'),        render: 'mediaArchiveScreen', bind: 'bindMediaArchive' },
  deadline:     { module: () => import('./ui/screen-media.js'),        render: 'deadlineScreen',    bind: 'bindDeadline' },
  press:        { module: () => import('./ui/screen-press.js'),        render: 'pressScreen',       bind: 'bindPress' },
  pressEntry:   { module: () => import('./ui/screen-press.js'),        render: 'pressEntryScreen',  bind: 'bindPressEntry' },
  scouting:     { module: () => import('./ui/screen-scouting.js'),     render: 'scoutingScreen',    bind: 'bindScouting' },
  prospect:     { module: () => import('./ui/screen-scouting.js'),     render: 'prospectScreen',    bind: 'bindProspect' },
  calendar:     { module: () => import('./ui/screen-history.js'),      render: 'calendarScreen',    bind: 'bindCalendar' },
  more:         { module: () => import('./ui/screen-history.js'),      render: 'moreScreen',        bind: 'bindMore' },
  settings:     { module: () => import('./ui/screen-settings.js'),     render: 'settingsScreen',    bind: 'bindSettings' },
  exhibition:   { module: () => import('./ui/screen-settings.js'),     render: 'exhibitionScreen',  bind: 'bindExhibition' },
};

const screenModules = new Map([['menu', MenuScreen]]);
const screenLoads = new Map();
const failedScreens = new Set();

function loadScreen(name) {
  if (screenModules.has(name)) return Promise.resolve(screenModules.get(name));
  if (screenLoads.has(name)) return screenLoads.get(name);
  const def = SCREENS[name];
  if (!def) return Promise.resolve(null);
  const p = def.module()
    .then((mod) => { screenModules.set(name, mod); return mod; })
    .catch((err) => { console.error('screen module failed', name, err); failedScreens.add(name); return null; })
    .finally(() => screenLoads.delete(name));
  screenLoads.set(name, p);
  return p;
}

const STANDALONE = new Set(['menu', 'create']);

/* ============================================================
   RENDER
   ============================================================ */

let lastRouteKey = '';
let lastScroll = 0;
let lastCategoryId = null;

function render() {
  const app = document.getElementById('app');
  if (!app) return;
  closeDropdowns();

  const route = store.route;
  const requestedName = SCREENS[route.name] ? route.name : 'dashboard';
  const def = SCREENS[requestedName];
  const mod = screenModules.get(requestedName);
  document.documentElement.classList.toggle('fantasy-draft-mode', requestedName === 'fantasy');

  if (!mod) {
    const usesChrome = !!store.league && requestedName !== 'create' && requestedName !== 'menu';
    Music.syncMusic(usesChrome ? 'franchise' : 'menu');
    applyTeamTheme(store.league ? store.myTeam : null);
    if (failedScreens.has(requestedName)) {
      app.innerHTML = `<div class="screen-wrap"><div class="screen"><div class="card pad">
        <div class="row" style="gap:9px;margin-bottom:9px">${icon('warn')}<h2 style="font-size:15px;font-weight:820">Screen unavailable</h2></div>
        <p class="small muted" style="margin:0">That screen could not be loaded. Your franchise is still saved.</p>
      </div></div></div>`;
      return;
    }
    app.innerHTML = `<div class="app-root"><div class="screen-wrap" id="screen-wrap"><div class="screen"><div class="card pad">
      <div class="row" style="gap:9px"><span class="spin" style="width:18px;height:18px;border-radius:50%;border:2px solid var(--line-2);border-top-color:var(--accent);display:inline-block"></span><span class="small muted">Loading…</span></div>
    </div></div></div></div>`;
    const requestedKey = `${route.name}:${JSON.stringify(route.params)}`;
    loadScreen(requestedName).then((loaded) => {
      if (!loaded) { render(); return; }
      if (`${store.route.name}:${JSON.stringify(store.route.params)}` === requestedKey) render();
    });
    return;
  }

  const screen = {
    render: mod[def.render],
    bind: def.bind ? mod[def.bind] : null,
    chrome: def.chrome,
  };
  if (typeof screen.render !== 'function') {
    console.error('screen render missing', requestedName, def.render);
    app.innerHTML = errorScreen(new Error(`Missing render function for ${requestedName}`));
    return;
  }

  // remember where the user was so data updates do not jump to the top
  const prevWrap = document.getElementById('screen-wrap');
  if (prevWrap) lastScroll = prevWrap.scrollTop;

  // keep the left menu at the scroll position the user left it at,
  // but start a new category's menu at the top
  const prevNav = document.querySelector('.sidebar-nav');
  const categoryId = store.league ? categoryFor(route).id : null;
  const navScroll = prevNav && categoryId === lastCategoryId ? prevNav.scrollTop : 0;
  lastCategoryId = categoryId;

  let html;
  try {
    html = screen.render(route.params ?? {});
  } catch (err) {
    console.error('screen render failed', route, err);
    html = errorScreen(err);
  }

  const inFranchise = !!store.league && requestedName !== 'create' && requestedName !== 'menu';
  const usesChrome = inFranchise && def.chrome !== false;

  // menu music outside a franchise, franchise music everywhere inside it
  Music.syncMusic(inFranchise ? 'franchise' : 'menu');

  // paint the whole app in the club's colours
  applyTeamTheme(store.league ? store.myTeam : null);

  let full;
  if (usesChrome) {
    full = renderShell(store, html);
  } else {
    full = `<div class="app-root">
      <div class="stadium-bg"></div>
      <div class="field-glow"></div>
      <div class="screen-wrap" id="screen-wrap">${html}</div>
      ${store.busy ? busyOverlay() : ''}
      <div id="modal-root"></div>
      ${toasts()}
    </div>`;
  }

  app.innerHTML = full;
  const draftDialog = store.league && store.ui.draftPopup
    ? draftPickReveal(store.league, store.ui.draftPopup)
    : '';
  if (draftDialog) app.insertAdjacentHTML('beforeend', draftDialog);

  // put the left menu back where it was scrolled to
  const navEl = document.querySelector('.sidebar-nav');
  if (navEl && navScroll) navEl.scrollTop = navScroll;

  // bind
  const wrap = document.getElementById('screen-wrap') ?? app;
  if (screen.bind) {
    try {
      screen.bind(wrap, route.params ?? {});
    } catch (err) {
      console.error('screen bind failed', route, err);
    }
  }
  if (draftDialog) {
    try { bindDraftReveal(app); } catch (err) { console.error('draft popup bind failed', err); }
  }
  enhanceSelects(app);

  // a data refresh must not wipe an open dialog
  const openDialog = getModal();
  if (openDialog) openModal(openDialog);

  // restore scroll on data updates, reset it on navigation
  const key = `${route.name}:${JSON.stringify(route.params)}`;
  const scrollTarget = document.getElementById('screen-wrap');
  if (scrollTarget) {
    scrollTarget.scrollTop = key === lastRouteKey ? lastScroll : 0;
  }
  lastRouteKey = key;
}

function busyOverlay() {
  return `<div class="modal-backdrop" style="z-index:250;align-items:center">
    <div class="col center" style="gap:14px;padding:24px">
      <div style="width:44px;height:44px;border-radius:50%;border:3px solid var(--line-2);border-top-color:var(--accent)" class="spin"></div>
      <div class="small muted">${esc(store.busyMsg || 'Working…')}</div>
    </div>
  </div>`;
}

function toasts() {
  if (!store.toasts?.length) return '';
  return `<div class="toast-root">
    ${store.toasts.map((t) => `
      <div class="toast ${t.kind}">
        <span class="t-ico">${icon(t.kind === 'good' ? 'check' : t.kind === 'bad' ? 'warn' : t.kind === 'warn' ? 'warn' : 'info')}</span>
        <span>${esc(t.message)}</span>
      </div>`).join('')}
  </div>`;
}

function errorScreen(err) {
  return `<div class="screen">
    <div class="card pad">
      <div class="row" style="gap:9px;margin-bottom:9px">${icon('warn')}<h2 style="font-size:15px;font-weight:820">Something went wrong</h2></div>
      <p class="small muted" style="margin:0 0 10px">The screen could not be rendered. Your franchise is still saved.</p>
      <pre class="mono" style="font-size:10.5px;color:var(--muted);white-space:pre-wrap;overflow-x:auto">${esc(String(err?.stack ?? err))}</pre>
    </div>
    <div style="margin-top:12px"><button class="btn primary block" data-action="go" data-screen="dashboard">Back to dashboard</button></div>
  </div>`;
}

/* ============================================================
   GLOBAL EVENT DELEGATION
   ============================================================ */

document.addEventListener('click', (e) => {
  // modal backdrop
  const backdrop = e.target.closest?.('[data-modal-backdrop]');
  if (backdrop && e.target === backdrop) { closeModal(); return; }

  const el = e.target.closest?.('[data-action]');
  if (!el) return;
  const action = el.dataset.action;

  switch (action) {
    case 'go': {
      const screen = el.dataset.screen;
      if (!SCREENS[screen]) break;
      const params = {};
      if (el.dataset.id) params.id = el.dataset.id;
      store.navigate(screen, params);
      break;
    }
    case 'tab': {
      const [name, params] = tabTarget(el.dataset.tab);
      store.navigate(name, params);
      break;
    }
    case 'back':
      store.back();
      break;
    case 'exit-menu':
      openConfirm('Return to main menu', 'Your franchise is saved. Return to the main menu?', () => {
        store.exitToMenu();
      }, { confirm: 'Main Menu' });
      break;
    case 'player': {
      if (!el.dataset.id) break;
      store.navigate('player', { id: el.dataset.id });
      break;
    }
    case 'team': {
      if (!el.dataset.id) break;
      store.navigate('team', { id: el.dataset.id });
      break;
    }
    case 'boxscore': {
      if (!el.dataset.home) break;
      store.navigate('game', {
        week: Number(el.dataset.week), home: el.dataset.home, away: el.dataset.away,
      });
      break;
    }
    case 'close-modal':
      closeModal();
      break;
    case 'quick-save':
      store.saveNow();
      break;
    case 'modal-action': {
      const modal = getModal();
      const idx = Number(el.dataset.index);
      const a = modal?.actions?.[idx];
      if (a) {
        e.preventDefault();
        try { a.onClick?.(); } catch (err) { console.error(err); }
      }
      break;
    }
    default:
      break;
  }
});

/* ============================================================
   LANDSCAPE ONLY
   ============================================================ */

// On a phone, ask the browser to turn the screen when it can; where
// it cannot (an in-app browser, orientation lock), the stylesheets
// turn the landscape layout on its side instead.
function lockLandscape() {
  try {
    const orientation = window.screen && window.screen.orientation;
    if (orientation && typeof orientation.lock === 'function') {
      const result = orientation.lock('landscape');
      if (result && typeof result.catch === 'function') result.catch(() => {});
    }
  } catch (e) { /* ignore */ }
}

/* ============================================================
   BOOT
   ============================================================ */

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  try {
    navigator.serviceWorker.register(new URL('../sw.js', import.meta.url).href).catch(() => {});
  } catch (e) { /* ignore */ }
}

async function boot() {
  initFontScale();
  Music.initMusic();
  store.subscribe(render);
  startDropdownObserver();
  registerServiceWorker();

  let warmedLeagueId = null;
  store.subscribe(() => {
    const league = store.league;
    if (!league || league.id === warmedLeagueId) return;
    warmedLeagueId = league.id;
    const run = () => import('./ui/preload.js').then((m) => m.warmRosterHeadshots(store.myTeam)).catch(() => {});
    if ('requestIdleCallback' in window) requestIdleCallback(run, { timeout: 3000 });
    else setTimeout(run, 1500);
  });

  if ((('ontouchstart' in window) || navigator.maxTouchPoints > 0)
      && window.screen && window.screen.orientation) {
    lockLandscape();
    window.addEventListener('pointerdown', lockLandscape, { once: true });
  }

  // initial route (the menu module is tiny and already in memory)
  store.route = { name: 'menu', params: {} };
  render();

  // portraits load off the critical path; screens repaint when they arrive
  const startFaces = () => initFaces(() => { if (store.league) render(); });
  if ('requestIdleCallback' in window) requestIdleCallback(startFaces, { timeout: 1800 });
  else setTimeout(startFaces, 600);

  // warm every local image in the cache once the screen is idle
  const startPreload = () => import('./ui/preload.js').then((m) => m.warmImageCache()).catch(() => {});
  if ('requestIdleCallback' in window) requestIdleCallback(startPreload, { timeout: 2500 });
  else setTimeout(startPreload, 1200);

  // load saves
  await store.refreshSaves();
  render();

  // auto-continue if there's exactly one save and it was recently played
  const latest = store.saves?.[0];
  if (latest && Date.now() - (latest.updatedAt ?? 0) < 1000 * 60 * 60 * 24 * 3) {
    // show menu with the continue card — do not auto-load
  }

  // guard against accidental refresh mid-game
  window.addEventListener('beforeunload', (e) => {
    if (store.league) {
      // save synchronously where possible
      try {
        const payload = { id: store.league.id, name: store.myTeam?.fullName ?? 'Franchise',
          updatedAt: Date.now(), seasonYear: store.league.seasonYear,
          week: store.league.week, phase: store.league.phase,
          teamId: store.league.playerTeamId, data: store.league };
        localStorage.setItem(`fd_${store.league.id}`, JSON.stringify(payload));
      } catch { /* ignore */ }
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (getModal()) { closeModal(); return; }
    }
  });
}

boot();
