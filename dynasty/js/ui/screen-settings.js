/* ============================================================
   screen-settings.js — settings, saves, export/import
   ============================================================ */

import { esc, raw, money, clamp } from '../core/util.js';
import { icon } from '../ui/icons.js';
import { teamLogo, sectionHead, emptyState, chip, statTile } from '../ui/widgets.js';
import { store } from '../ui/store.js';
import { openModal, closeModal, openConfirm, openConfirm as confirmBox } from '../ui/shell.js';
import { exportSave } from '../core/storage.js';
import * as Music from '../systems/music.js';
import { UI_SCALES, getUiScale, setUiScale } from '../ui/font-scale.js';

export function settingsScreen() {
  const league = store.league;
  const saves = store.saves ?? [];
  const inGame = !!league;
  const musicVolume = Music.volumePercent();
  const counts = Music.trackCounts();
  const totalTracks = counts.menu + counts.franchise;
  const uiScale = getUiScale();

  return `
  <div class="screen">
    <div class="row between" style="margin-bottom:12px">
      <div>
        <div class="eyebrow accent">Settings</div>
        <h1 class="page-title">Options</h1>
      </div>
      ${inGame ? '' : `<button class="btn sm ghost" data-action="back">${icon('back')} Back</button>`}
    </div>

    ${inGame ? `
      <div class="card" style="margin-bottom:12px">
        <div class="card-head"><h3>Current Franchise</h3><span class="chip good">Active</span></div>
        <div style="padding:13px">
          <div class="row" style="gap:10px">
            ${teamLogo(store.myTeam, 'md')}
            <div style="flex:1">
              <div style="font-size:14px;font-weight:820">${esc(store.myTeam.fullName)}</div>
              <div class="small muted">${esc(String(league.seasonYear))} · ${esc(phaseLabel(league.phase))} ${league.week ? `· Week ${league.week}` : ''}</div>
            </div>
          </div>
          <div class="grid keep-g2" style="gap:7px;margin-top:12px">
            <button class="btn sm primary" data-action="quick-save">${icon('save')} Save Game</button>
            <button class="btn sm ghost" data-action="export-save">${icon('download')} Export</button>
          </div>
          <div class="tiny dim" style="margin-top:8px;text-align:center">
            ${esc(store.lastSaveLabel)}${store.storageBlocked ? ' · this browser is not storing saves' : ''}
          </div>
        </div>
      </div>` : ''}

    ${sectionHead('Display')}
    <div class="card" style="margin-bottom:12px">
      <div class="list-row">
        <span class="lr-main">
          <span class="lr-title">UI Scale</span>
          <span class="lr-sub">Text and interface size across every screen</span>
        </span>
        <select class="select" data-action="ui-scale" aria-label="UI scale" style="width:auto;min-width:132px;padding:6px 8px">
          ${Object.values(UI_SCALES).map((s) => `<option value="${s.id}" ${uiScale === s.id ? 'selected' : ''}>${esc(s.label)}</option>`).join('')}
        </select>
      </div>
    </div>

    ${sectionHead('Audio')}
    <div class="card" style="margin-bottom:12px">
      <div class="list-row music-row">
        <span class="lr-main">
          <span class="lr-title">Music Volume</span>
          <span class="lr-sub"><span id="music-volume-label">${musicVolume}%</span>${totalTracks
    ? ` · ${counts.menu} menu · ${counts.franchise} franchise track${counts.franchise === 1 ? '' : 's'}`
    : ' · no menu*/franchise* MP3s found yet'}</span>
        </span>
        <input class="music-volume" type="range" min="0" max="100" step="5"
          value="${musicVolume}" data-action="music-volume" aria-label="Music volume">
      </div>
      <div class="music-volume-scale"><span>0% · Mute</span><span>100%</span></div>
      <div class="music-actions">
        <button class="btn sm ghost" data-action="music-files-pick">${icon('upload')} Load MP3 files</button>
        <span class="tiny dim">menu…mp3 · franchise…mp3</span>
      </div>
      <input type="file" id="music-files" accept=".mp3,audio/mpeg" multiple style="display:none">
    </div>

    ${sectionHead('Saved Franchises')}
    <div class="card">
      ${saves.length ? saves.map((s) => {
        const team = { abbr: s.abbr ?? s.teamId, logo: s.logo ?? 'shield', colors: s.colors ?? { primary: '#1d4ed8', secondary: '#cbd5e1', accent: '#f59e0b' } };
        return `<div class="list-row">
          ${teamLogo(team, 'sm')}
          <span class="lr-main">
            <span class="lr-title">${esc(s.teamName)}</span>
            <span class="lr-sub">${esc(String(s.seasonYear))} · ${esc(s.record ?? '')} · ${esc(phaseLabel(s.phase))}</span>
          </span>
          <span class="save-actions">
            <button class="btn sm ghost" data-action="load-save" data-id="${esc(s.id)}">${icon('play')} Continue</button>
            <button class="btn sm danger" data-action="delete-save" data-id="${esc(s.id)}">${icon('trash')} Delete</button>
          </span>
        </div>`;
      }).join('') : `<div class="empty" style="padding:24px">${icon('save')}<div class="e-title">No saves yet</div><div class="e-sub">Create a franchise to get started.</div></div>`}
    </div>

    ${sectionHead('Data')}
    <div class="card">
      <button class="list-row clickable" style="width:100%;text-align:left" data-action="import-save">
        <span class="ni-ico" style="width:30px;height:30px;display:grid;place-items:center;background:rgba(255,255,255,.05);border:1px solid var(--line);border-radius:8px">${icon('upload')}</span>
        <span class="lr-main"><span class="lr-title">Import franchise file</span>
        <span class="lr-sub">Load a previously exported save</span></span>
        <span class="lr-end dim">${icon('right')}</span>
      </button>
      ${inGame ? `
        <button class="list-row clickable" style="width:100%;text-align:left" data-action="export-save">
          <span class="ni-ico" style="width:30px;height:30px;display:grid;place-items:center;background:rgba(255,255,255,.05);border:1px solid var(--line);border-radius:8px">${icon('download')}</span>
          <span class="lr-main"><span class="lr-title">Export current franchise</span>
          <span class="lr-sub">Download a JSON backup</span></span>
          <span class="lr-end dim">${icon('right')}</span>
        </button>` : ''}
      <button class="list-row clickable" style="width:100%;text-align:left" data-action="exit-menu">
        <span class="ni-ico" style="width:30px;height:30px;display:grid;place-items:center;background:rgba(255,255,255,.05);border:1px solid var(--line);border-radius:8px">${icon('back')}</span>
        <span class="lr-main"><span class="lr-title">Return to main menu</span>
        <span class="lr-sub">Your franchise is saved automatically</span></span>
        <span class="lr-end dim">${icon('right')}</span>
      </button>
    </div>

    ${inGame ? `
      ${sectionHead('Preferences')}
      <div class="card">
        ${prefRow('Autosave', 'Save after every advance', league.settings?.autoSave !== false, 'toggle-autosave')}
        ${prefRow('Difficulty', difficultyLabel(league.settings?.difficulty), false, 'show-difficulty')}
        ${prefGameLength(league.settings?.gameLength ?? 2)}
      </div>` : ''}

    <input type="file" accept="application/json,.json" id="import-file" style="display:none">
  </div>`;
}

function prefRow(label, sub, on, action) {
  return `<div class="list-row">
    <span class="lr-main">
      <span class="lr-title">${esc(label)}</span>
      <span class="lr-sub">${esc(sub)}</span>
    </span>
    ${action === 'toggle-autosave'
      ? `<button class="switch ${on ? 'on' : ''}" data-action="toggle-autosave" aria-label="Toggle autosave"></button>`
      : `<span class="chip">${esc(sub)}</span>`}
  </div>`;
}

function prefGameLength(value) {
  const v = clamp(Number(value) || 2, 1, 15);
  return `<div class="list-row">
    <span class="lr-main">
      <span class="lr-title">Quarter length</span>
      <span class="lr-sub">Minutes per quarter (1–15 · a game is 4–60 minutes)</span>
    </span>
    <select class="select" data-action="game-length" style="width:auto;min-width:112px;padding:6px 8px">
      ${Array.from({ length: 15 }, (_, i) => i + 1)
        .map((n) => `<option value="${n}" ${v === n ? 'selected' : ''}>${n} minute${n === 1 ? '' : 's'}</option>`).join('')}
    </select>
  </div>`;
}

function difficultyLabel(d) {
  return { relaxed: 'Relaxed', standard: 'Standard', hard: 'Hard', brutal: 'Brutal' }[d] ?? 'Standard';
}

function phaseLabel(p) {
  return {
    preseason: 'Preseason', regular: 'Regular Season', playoffs: 'Playoffs',
    awards: 'Review', offseason: 'Offseason', combine: 'Scouting Combine', freeagency: 'Free Agency',
    prodays: 'Pro Days', draft: 'Draft', trainingcamp: 'Camp',
  }[p] ?? p;
}

export function bindSettings(root) {
  root.querySelectorAll('[data-action="export-save"]').forEach((b) =>
    b.addEventListener('click', () => {
      if (store.league) {
        exportSave(store.league);
        store.toast('Franchise exported', 'good');
      }
    }));

  root.querySelectorAll('[data-action="load-save"]').forEach((b) =>
    b.addEventListener('click', async () => { await store.load(b.dataset.id); }));

  root.querySelectorAll('[data-action="delete-save"]').forEach((b) =>
    b.addEventListener('click', () => {
      const save = (store.saves ?? []).find((s) => s.id === b.dataset.id);
      openConfirm('Delete save', `Delete the ${save?.teamName ?? 'franchise'} save permanently?`,
        async () => { await store.removeSave(b.dataset.id); }, { danger: true, confirm: 'Delete' });
    }));

  root.querySelectorAll('[data-action="import-save"]').forEach((b) =>
    b.addEventListener('click', () => {
      const input = document.getElementById('import-file');
      if (input) input.click();
    }));

  const input = root.querySelector('#import-file');
  if (input) {
    input.addEventListener('change', async () => {
      const f = input.files?.[0];
      if (!f) return;
      await store.importFile(f);
      input.value = '';
    });
  }

  root.querySelectorAll('[data-action="toggle-autosave"]').forEach((b) =>
    b.addEventListener('click', () => {
      if (!store.league) return;
      store.league.settings = { ...(store.league.settings ?? {}), autoSave: !(store.league.settings?.autoSave !== false) };
      store.save();
      store.emit();
    }));

  root.querySelectorAll('[data-action="game-length"]').forEach((sel) =>
    sel.addEventListener('change', () => {
      if (!store.league) return;
      store.league.settings = { ...(store.league.settings ?? {}), gameLength: clamp(Number(sel.value) || 2, 1, 15) };
      store.save();
      store.emit();
    }));

  root.querySelectorAll('[data-action="ui-scale"]').forEach((sel) =>
    sel.addEventListener('change', () => {
      const applied = setUiScale(sel.value);
      store.toast(`UI scale: ${UI_SCALES[applied]?.label ?? 'Normal'}`, 'good');
      store.emit();
    }));

  root.querySelectorAll('[data-action="music-volume"]').forEach((slider) => {
    const update = () => {
      const value = Music.setVolumePercent(slider.value);
      const label = root.querySelector('#music-volume-label');
      if (label) label.textContent = `${value}%`;
    };
    slider.addEventListener('input', update);
    slider.addEventListener('change', update);
  });

  const picker = root.querySelector('#music-files');
  root.querySelectorAll('[data-action="music-files-pick"]').forEach((b) =>
    b.addEventListener('click', () => picker?.click()));
  if (picker) {
    picker.addEventListener('change', async () => {
      const res = await Music.addMusicFiles(picker.files);
      picker.value = '';
      if (res.added) {
        store.toast(`${res.added} music track${res.added === 1 ? '' : 's'} loaded`, 'good');
      } else {
        store.toast('Pick menu*.mp3 or franchise*.mp3 files', 'warn');
      }
      store.emit();
    });
  }
}

/* ============================================================
   EXHIBITION
   ============================================================ */

export function exhibitionScreen() {
  const league = store.league;
  if (!league) {
    return `
    <div class="screen">
      <button class="btn sm ghost" data-action="back" style="margin-bottom:12px">${icon('back')} Back</button>
      ${emptyState('No league loaded', 'Create or load a franchise first to run exhibition games.', 'fast')}
    </div>`;
  }
  const homeId = store.ui.exHome ?? league.teamOrder[0];
  const awayId = store.ui.exAway ?? league.teamOrder[1];
  const teams = league.teamOrder.map((id) => league.teams[id]);

  return `
  <div class="screen">
    <button class="btn sm ghost" data-action="back" style="margin-bottom:10px">${icon('back')} Back</button>
    <div class="eyebrow accent">Simulation</div>
    <h1 class="page-title" style="margin-bottom:12px">Exhibition</h1>

    <div class="grid keep-g2" style="gap:10px;margin-bottom:12px">
      <div class="field"><label>Away Team</label>
        <select class="select" data-action="ex-away">
          ${teams.map((t) => `<option value="${esc(t.id)}" ${awayId === t.id ? 'selected' : ''}>${esc(t.fullName)}</option>`).join('')}
        </select>
      </div>
      <div class="field"><label>Home Team</label>
        <select class="select" data-action="ex-home">
          ${teams.map((t) => `<option value="${esc(t.id)}" ${homeId === t.id ? 'selected' : ''}>${esc(t.fullName)}</option>`).join('')}
        </select>
      </div>
    </div>

    <button class="btn primary block" data-action="ex-sim" ${homeId === awayId ? 'disabled' : ''}>
      ${icon('play')} Simulate Game
    </button>

    ${homeId === awayId ? `<p class="small" style="color:var(--bad);text-align:center;margin-top:10px">Pick two different teams.</p>` : ''}
  </div>`;
}

export function bindExhibition(root) {
  const homeSel = root.querySelector('[data-action="ex-home"]');
  const awaySel = root.querySelector('[data-action="ex-away"]');
  if (homeSel) homeSel.addEventListener('change', () => store.setUI('exHome', homeSel.value));
  if (awaySel) awaySel.addEventListener('change', () => store.setUI('exAway', awaySel.value));
  root.querySelectorAll('[data-action="ex-sim"]').forEach((b) =>
    b.addEventListener('click', async () => {
      const league = store.league;
      const home = store.ui.exHome ?? league.teamOrder[0];
      const away = store.ui.exAway ?? league.teamOrder[1];
      if (home === away) return;
      await store.withBusy('Simulating exhibition…', async () => {
        const { simulateGame } = await import('../systems/sim.js');
        const result = simulateGame(league, { week: 0, home, away }, Math.floor(Math.random() * 1e9), { neutral: true });
        // store temporarily for viewing
        league.exhibition = result;
        league.schedule.push({ week: 0, home, away, result, completed: true, exhibition: true });
      });
      store.replace('game', { week: 0, home, away });
    }));
}
