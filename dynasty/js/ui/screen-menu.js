/* ============================================================
   screen-menu.js — main menu
   ============================================================ */

import { esc, recordStr, money } from '../core/util.js';
import { icon } from '../ui/icons.js';
import { teamLogo, nflShield } from '../ui/widgets.js';
import { themeVars } from '../ui/theme.js';
import { store } from '../ui/store.js';
import { openModal, closeModal, openConfirm } from '../ui/shell.js';
import { getTeam } from '../core/league.js';

export function menuScreen() {
  const saves = store.saves ?? [];
  const latestId = store.lastSaveId ?? saves[0]?.id;
  const latest = saves.find((s) => s.id === latestId) ?? saves[0];
  const hasSave = !!latest;
  // the menu wears the club's colours, like the franchise screens do
  const themeStyle = themeVars({ colors: latest?.colors ?? null });

  return `
  <div class="menu-screen" style="${themeStyle}">
    <div class="menu-stadium has-photo">
      <div class="lights"></div>
      <div class="crowd"></div>
      <div class="pitch"></div>
    </div>
    <div class="menu-inner anim-in">
      <header class="menu-top">
        <div class="menu-brand">
          <span class="mark">${nflShield()}</span>
          <span class="menu-brand-word"><b>Franchise</b><small>Football Dynasty</small></span>
        </div>
        <span class="menu-top-chip">${hasSave ? esc(`${latest.seasonYear} Season`) : 'New Dynasty'}</span>
      </header>

      <div class="menu-grid">
        <div class="menu-left">
          <div class="menu-bigmark">
            <span class="menu-shield">${nflShield('menu-shield-img')}</span>
            <span class="menu-word">Franchise</span>
          </div>
          <div class="menu-options">
            ${hasSave ? menuOption('continue', 'Continue Franchise', `${latest.teamName} · ${seasonLine(latest)}`, true) : ''}
            ${hasSave
              ? menuOption('new-franchise', 'New Franchise')
              : menuOption('new-franchise', 'Start Franchise', 'Take over a real club or create your own', true)}
            ${saves.length ? menuOption('scroll-saves', 'Load Franchise', `${saves.length} saved`) : ''}
            ${menuOption('history', 'League History')}
            ${menuOption('settings', 'Settings')}
          </div>
        </div>
      </div>

      ${saves.length ? `
        <div class="menu-saves">
          <div class="menu-saves-head">
            <span class="eyebrow">Saved Franchises</span>
            <span class="eyebrow">${saves.length}</span>
          </div>
          <div class="menu-saves-row">
            ${saves.slice(0, 6).map((s) => `
              <button class="menu-save" data-action="load-save" data-id="${esc(s.id)}">
                <span class="ms-name">${esc(s.teamName)}</span>
                <span class="ms-meta">${esc(seasonLine(s))}${s.record ? ` · ${esc(s.record)}` : ''}</span>
              </button>`).join('')}
          </div>
        </div>` : ''}

      <div class="menu-foot">
        <span>${esc(`Version 1.0 · ${saves.length} save${saves.length === 1 ? '' : 's'}`)}</span>
        <span class="menu-tagline">Build. Manage. Win.</span>
      </div>
    </div>
  </div>`;
}

function menuOption(action, title, sub = '', primary = false) {
  return `<button class="menu-option${primary ? ' primary' : ''}" data-action="${action}">
    <span class="mo-body">
      <span class="mo-title">${esc(title)}</span>
      ${sub ? `<span class="mo-sub">${esc(sub)}</span>` : ''}
    </span>
    ${primary ? `<span class="mo-chev">${icon('right')}</span>` : ''}
  </button>`;
}

function brandSvg() {
  return `<svg viewBox="0 0 24 24" aria-hidden="true">
    <ellipse cx="12" cy="12" rx="6.6" ry="9.4" transform="rotate(-30 12 12)"
      fill="none" stroke="#fff" stroke-width="1.9"/>
    <path d="M9.4 14.6 14.6 9.4M10.6 15.6l1.1-1.1M12.1 14.1l1.1-1.1M13.6 12.6l1.1-1.1M15.1 11.1l1.1-1.1"
      stroke="#fff" stroke-width="1.5" stroke-linecap="round" fill="none"/>
  </svg>`;
}

function seasonLine(s) {
  const phase = {
    preseason: 'Preseason', regular: `Week ${s.week}`, playoffs: 'Playoffs',
    awards: 'Awards', offseason: 'Offseason', combine: 'Combine', freeagency: 'Free Agency',
    prodays: 'Pro Days', draft: 'Draft', trainingcamp: 'Camp',
  }[s.phase] ?? s.phase;
  return `${s.seasonYear} · ${phase}`;
}

function heroCard(save) {
  const team = {
    abbr: save.abbr ?? save.teamId,
    logo: save.logo ?? 'shield',
    colors: save.colors ?? { primary: '#1d4ed8', secondary: '#cbd5e1', accent: '#f59e0b' },
  };
  const primary = save.colors?.primary ?? '#1d4ed8';
  const accent = save.colors?.accent ?? '#f59e0b';
  return `<button class="menu-hero" data-action="continue" style="--mh-1:${esc(primary)};--mh-2:${esc(accent)}">
    <span class="mh-stripe"></span>
    <span class="mh-watermark">${esc(team.abbr ?? '')}</span>
    <span class="mh-head">
      <span class="mh-kicker">Continue Franchise</span>
      <span class="mh-arrow">${icon('right')}</span>
    </span>
    <span class="mh-main">
      ${teamLogo(team, 'xl')}
      <span class="mh-id">
        <span class="mh-name">${esc(save.teamName)}</span>
        <span class="mh-meta">${esc(seasonLine(save))}</span>
      </span>
    </span>
    <span class="mh-foot">
      <span class="mh-record"><b>${esc(save.record ?? '—')}</b><small>Record</small></span>
      <span class="mh-play">${icon('play')}<span>Play</span></span>
    </span>
  </button>`;
}

function newHero() {
  return `<button class="menu-hero primary" data-action="new-franchise">
    <span class="mh-stripe"></span>
    <span class="mh-head">
      <span class="mh-kicker">Start Your Dynasty</span>
      <span class="mh-arrow">${icon('right')}</span>
    </span>
    <span class="mh-main">
      <span class="mh-id">
        <span class="mh-name">New Franchise</span>
        <span class="mh-meta">Take over a real club or create your own</span>
      </span>
    </span>
    <span class="mh-foot">
      <span class="mh-play">${icon('plus')}<span>Create</span></span>
    </span>
  </button>`;
}

function tile(action, ic, title, sub) {
  return `<button class="menu-tile" data-action="${action}">
    <span class="mt-arrow">${icon('right')}</span>
    <span class="mt-ico">${icon(ic)}</span>
    <span class="mt-title">${esc(title)}</span>
    <span class="mt-sub">${esc(sub)}</span>
  </button>`;
}

/* ---------------- handlers ---------------- */

export function bindMenu(root) {
  root.querySelectorAll('[data-action="continue"]').forEach((b) =>
    b.addEventListener('click', async () => {
      const id = store.lastSaveId ?? store.saves?.[0]?.id;
      if (id) await store.load(id);
    }));

  root.querySelectorAll('[data-action="load-save"]').forEach((b) =>
    b.addEventListener('click', async () => {
      await store.load(b.dataset.id);
    }));

  root.querySelectorAll('[data-action="new-franchise"]').forEach((b) =>
    b.addEventListener('click', () => store.navigate('create', { step: 0 })));

  root.querySelectorAll('[data-action="scroll-saves"]').forEach((b) =>
    b.addEventListener('click', () => {
      const target = root.querySelector('.menu-saves');
      if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      else store.toast('No saved franchises yet', '');
    }));

  root.querySelectorAll('[data-action="exhibition"]').forEach((b) =>
    b.addEventListener('click', () => store.navigate('exhibition', {})));

  root.querySelectorAll('[data-action="retro-bowl"]').forEach((b) =>
    b.addEventListener('click', () => { window.location.href = 'play/index.html'; }));

  root.querySelectorAll('[data-action="history"]').forEach((b) =>
    b.addEventListener('click', () => {
      if (!store.league) {
        store.toast('Start a franchise to build league history', 'warn');
        return;
      }
      store.navigate('history', {});
    }));

  root.querySelectorAll('[data-action="settings"]').forEach((b) =>
    b.addEventListener('click', () => store.navigate('settings', {})));
}
