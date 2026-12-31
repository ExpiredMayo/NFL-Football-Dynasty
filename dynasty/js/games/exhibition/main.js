/* ============================================================
   main.js — screens of the exhibition game
   ============================================================ */

import {
  createGame, playPlay, applyLivePlay, offenseCalls, defenseCalls,
  cpuOffenseCall, cpuDefenseCall, teamOptions, formatClock, spotText,
} from './engine.js';
import { LiveField, loadRosters } from './field.js';
import { enhanceSelects, closeDropdowns } from '../../ui/dropdown.js';

const app = document.getElementById('app');
const TEAMS = teamOptions();
const DOWNS = ['', '1st', '2nd', '3rd', '4th'];
const TURN_KINDS = ['turnover', 'downs', 'interception', 'fumble'];
const ui = {
  screen: 'setup',
  userAbbr: '',
  oppAbbr: '',
  game: null,
  field: null,
  live: false,
  logOpen: false,
  rosters: {},
};

loadRosters().then(rosters => { ui.rosters = rosters; });

const esc = s => String(s).replace(/[&<>"']/g, c => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[c]));

const logo = t => `<img class="ex-logo" src="assets/logos/${t.abbr}.png" alt="" onerror="this.style.visibility='hidden'">`;

/* ---------- setup ---------- */

function renderSetup() {
  closeDropdowns();
  const user = TEAMS.find(t => t.abbr === ui.userAbbr);
  const opts = TEAMS
    .filter(t => t.abbr !== ui.userAbbr)
    .map(t => `<option value="${t.abbr}"${ui.oppAbbr === t.abbr ? ' selected' : ''}>${esc(t.full)}</option>`)
    .join('');

  app.className = 'ex-root';
  app.innerHTML = `
    <div class="ex-screen anim-in">
      <header class="ex-head">
        <a class="ex-back" href="index.html">&larr; Football Dynasty</a>
        <h1 class="display">Exhibition</h1>
        <p class="muted small">One game, no season. Pick your club and kick off.</p>
      </header>

      <section class="ex-card">
        <div class="eyebrow">Your club</div>
        <div class="ex-team-grid">
          ${TEAMS.map(t => `
            <button class="ex-team${ui.userAbbr === t.abbr ? ' is-on' : ''}" data-action="pick-user" data-abbr="${t.abbr}">
              ${logo(t)}<span>${esc(t.abbr)}</span>
            </button>`).join('')}
        </div>
        ${user ? `<div class="small muted">${esc(user.full)}</div>` : ''}
      </section>

      <section class="ex-card">
        <div class="eyebrow">Opponent</div>
        <select class="ex-select" data-action="pick-opp">
          <option value="">Random</option>
          ${opts}
        </select>
      </section>

      <button class="ex-primary" data-action="start"${ui.userAbbr ? '' : ' disabled'}>Kick off</button>
    </div>`;
  enhanceSelects(app);
}

/* ---------- game: one full stage, everything over the field ---------- */

function renderGame() {
  const g = ui.game;
  const [user, opp] = g.teams;
  const userBall = g.poss === 0;
  const calls = userBall ? offenseCalls(g) : defenseCalls();
  const ball = g.teams[g.poss];
  const last = g.last;
  const lastClass = !last ? '' : last.scored ? ' is-score' : TURN_KINDS.includes(last.kind) ? ' is-turnover' : '';
  const lastHtml = last
    ? `<span class="eyebrow">${esc(g.teams[last.team].abbr)}${last.defName ? ` vs. ${esc(last.defName)}` : ''}</span>
       <div class="ex-last-text">${esc(last.text)}</div>`
    : `<div class="ex-last-text muted">Kickoff. Make the first call.</div>`;
  const goal = g.toGo >= g.spot ? 'Goal' : g.toGo;
  const hint = g.fieldError
    ? `Field error: ${g.fieldError}`
    : (userBall ? 'Call a play to snap the ball.' : 'Call a coverage to snap the ball.');
  const logHtml = g.log.slice(-60).reverse().map(e => `
    <li class="${e.kind === 'touchdown' || e.kind === 'fg' || e.kind === 'safety' ? 'is-score' : ''}">
      <span class="num dim">${esc(e.q)} ${esc(e.clock)}</span> ${esc(e.text)}
    </li>`).join('');

  if (ui.field) ui.field.destroy();
  app.className = 'ex-root is-stage';
  app.innerHTML = `
    <div class="ex-stage${ui.live ? ' is-live' : ''}" id="ex-stage">
      <canvas class="ex-canvas" id="ex-canvas"></canvas>

      <div class="ex-hud">
        <header class="ex-score">
          <div class="ex-side" style="--tc:${user.primary}">${logo(user)}<b>${g.score[0]}</b></div>
          <div class="ex-clock">
            <div class="eyebrow">${g.overtime ? 'OT' : `Q${g.quarter}`} · <span class="num">${g.overtime ? '--' : formatClock(g.clock)}</span></div>
            <div class="small">${esc(ball.abbr)} · ${DOWNS[g.down]} &amp; ${goal}</div>
          </div>
          <div class="ex-side is-right" style="--tc:${opp.primary}"><b>${g.score[1]}</b>${logo(opp)}</div>
        </header>
        <div class="ex-last${lastClass}">${lastHtml}${g.fieldError ? `<div class="ex-err">Field error: ${esc(g.fieldError)}</div>` : ''}</div>
      </div>

      <div class="ex-hint${g.fieldError ? ' is-error' : ''}" id="ex-hint">${esc(hint)}</div>

      <section class="ex-calls">
        <div class="ex-calls-head">
          <div class="eyebrow">${userBall ? 'Offense' : 'Defense'} · ${esc(spotText(g.spot))}</div>
          <div class="ex-chips">
            <button class="ex-chip" data-action="toggle-log">Log</button>
            <button class="ex-chip" data-action="leave">Leave</button>
          </div>
        </div>
        <div class="ex-call-grid">
          ${calls.map(c => `
            <button class="ex-call${c.special ? ' is-special' : ''}" data-action="call" data-id="${c.id}">
              <b>${esc(c.name)}</b>
            </button>`).join('')}
        </div>
      </section>

      ${ui.logOpen ? `<section class="ex-log"><ol>${logHtml}</ol></section>` : ''}
    </div>`;

  try {
    ui.field = new LiveField(document.getElementById('ex-canvas'), g, ui.rosters);
  } catch (err) {
    // A broken field must not take the screens down with it: the snap falls
    // back to the engine and the reason is shown in the hint.
    ui.field = null;
    g.fieldError = err && err.message ? err.message : String(err);
    const hintEl = document.getElementById('ex-hint');
    if (hintEl) hintEl.textContent = `Field error: ${g.fieldError}`;
  }
}

/* ---------- final ---------- */

function renderFinal() {
  const g = ui.game;
  const cols = g.overtime ? 5 : 4;
  const heads = ['1', '2', '3', '4', 'OT'].slice(0, cols);
  const winner = g.winner === null ? 'Tie game' : `${esc(g.teams[g.winner].full)} win`;
  const stat = (label, key) => `
    <tr><td>${label}</td>${g.stats.map(s => `<td class="num">${s[key]}</td>`).join('')}</tr>`;

  app.className = 'ex-root';
  app.innerHTML = `
    <div class="ex-screen anim-in">
      <header class="ex-result">
        <div class="eyebrow">Final</div>
        <h2 class="display">${winner}</h2>
        <p class="muted">${esc(g.teams[0].abbr)} ${g.score[0]}, ${esc(g.teams[1].abbr)} ${g.score[1]}</p>
      </header>

      <section class="ex-card">
        <table class="ex-table">
          <thead><tr><th></th>${heads.map(h => `<th>${h}</th>`).join('')}<th>T</th></tr></thead>
          <tbody>
            ${g.teams.map((t, i) => `
              <tr><td>${esc(t.abbr)}</td>${g.lineScore[i].slice(0, cols).map(p => `<td class="num">${p}</td>`).join('')}<td class="num"><b>${g.score[i]}</b></td></tr>`).join('')}
          </tbody>
        </table>
      </section>

      <section class="ex-card">
        <table class="ex-table">
          <thead><tr><th></th>${g.teams.map(t => `<th>${esc(t.abbr)}</th>`).join('')}</tr></thead>
          <tbody>
            ${stat('Total yards', 'yards')}
            ${stat('Rushing yards', 'rushYards')}
            ${stat('Passing yards', 'passYards')}
            ${stat('First downs', 'firstDowns')}
            ${stat('Turnovers', 'turnovers')}
            ${stat('Plays', 'plays')}
          </tbody>
        </table>
      </section>

      <button class="ex-primary" data-action="rematch">Rematch</button>
      <button class="ex-ghost" data-action="new">New game</button>
      <a class="ex-back center" href="index.html">Back to Football Dynasty</a>
    </div>`;
}

/* ---------- flow ---------- */

function startGame(userAbbr, oppAbbr) {
  const pool = TEAMS.map(t => t.abbr).filter(a => a !== userAbbr);
  const opp = pool.includes(oppAbbr) ? oppAbbr : pool[Math.floor(Math.random() * pool.length)];
  ui.game = createGame({ userAbbr, oppAbbr: opp, seed: Math.floor(Math.random() * 0xffffffff) });
  ui.screen = 'game';
  ui.logOpen = false;
  ui.live = false;
  render();
}

function startLive(offId, defId) {
  const g = ui.game;
  g.fieldError = '';
  // No field to play on: resolve the snap in the engine and carry on.
  if (!ui.field) {
    playPlay(g, offId, defId);
    finishPlay();
    return;
  }
  ui.live = true;
  document.getElementById('ex-stage')?.classList.add('is-live');
  // If the field never comes back, the snap is resolved in the engine so the
  // game can never be stuck on a field with its play sheet hidden.
  const liveField = ui.field;
  setTimeout(() => {
    if (!ui.live || ui.field !== liveField) return;
    if (liveField.phase === 'dead') return;
    ui.live = false;
    g.fieldError = 'the snap stalled';
    liveField.stop();
    playPlay(g, offId, defId);
    finishPlay();
  }, 15000);
  try {
    ui.field.rosters = ui.rosters;
    ui.field.play(g, offId, defId, out => {
      ui.live = false;
      if (out && out.fieldError) g.fieldError = out.fieldError;
      try {
        applyLivePlay(g, offId, defId, out);
      } catch (err) {
        g.fieldError = err && err.message ? err.message : String(err);
      }
      finishPlay();
    }, text => {
      const hint = document.getElementById('ex-hint');
      if (hint) hint.textContent = text;
    });
  } catch (err) {
    g.fieldError = err && err.message ? err.message : String(err);
    playPlay(g, offId, defId);
    finishPlay();
  }
}

function userCall(id) {
  const g = ui.game;
  if (!g || g.over || ui.live) return;

  // Every scrimmage snap is played out on the field. A punt or a field goal
  // is decided by the engine, which has no kick on the field.
  if (g.poss === 0) {
    if (id === 'punt' || id === 'fg') {
      playPlay(g, id, cpuDefenseCall(g));
      finishPlay();
      return;
    }
    startLive(id, cpuDefenseCall(g));
    return;
  }

  const off = cpuOffenseCall(g);
  if (off === 'punt' || off === 'fg') {
    playPlay(g, off, id);
    finishPlay();
    return;
  }
  startLive(off, id);
}

function finishPlay() {
  // A snap is over the moment its result is in, whatever path got here.
  ui.live = false;
  if (ui.game.over) ui.screen = 'final';
  render();
}

function render() {
  if (ui.screen === 'game') {
    renderGame();
    return;
  }
  if (ui.field) ui.field.destroy();
  ui.field = null;
  ui.live = false;
  if (ui.screen === 'final') renderFinal();
  else renderSetup();
}

app.addEventListener('click', e => {
  const el = e.target.closest('[data-action]');
  if (!el) return;
  switch (el.dataset.action) {
    case 'pick-user':
      ui.userAbbr = el.dataset.abbr;
      renderSetup();
      break;
    case 'start':
      startGame(ui.userAbbr, ui.oppAbbr);
      break;
    case 'call':
      userCall(el.dataset.id);
      break;
    case 'toggle-log':
      if (ui.live) break;
      ui.logOpen = !ui.logOpen;
      render();
      break;
    case 'leave':
      if (window.confirm('Leave this game?')) {
        ui.game = null;
        ui.screen = 'setup';
        render();
      }
      break;
    case 'rematch':
      startGame(ui.game.teams[0].abbr, ui.game.teams[1].abbr);
      break;
    case 'new':
      ui.game = null;
      ui.screen = 'setup';
      render();
      break;
  }
});

app.addEventListener('change', e => {
  if (e.target.dataset.action === 'pick-opp') ui.oppAbbr = e.target.value;
});

render();
