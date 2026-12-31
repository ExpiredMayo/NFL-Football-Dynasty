/* ============================================================
   screen-create.js — new franchise
   ============================================================
   Two ways in:
     - Take over one of the 32 real clubs
     - Create an organization that replaces one club
   ============================================================ */

import { esc, raw, clamp } from '../core/util.js';
import { icon } from '../ui/icons.js';
import { teamLogo, uniformSvg, helmetSvg, darken, titleCount } from '../ui/widgets.js';
import { store } from '../ui/store.js';
import { enhanceSelects } from './dropdown.js';
import {
  TEAM_TEMPLATES, CONFERENCES, DIVISIONS, PALETTES, LOGO_TEMPLATES,
  UNI_TEMPLATES, HELMET_TEMPLATES, STADIUM_TEMPLATES,
} from '../data/teams.js';
import { HEAD_COACHES } from '../data/nflstars.js';
import { CUSTOM_TEAM_PRESETS, customTeamPreset, CUSTOM_LOGO_OPTIONS, customLogoOption } from '../data/customTeams.js';

const MODE_STEPS = {
  takeover: ['team', 'fantasy', 'league'],
  custom: ['preset', 'logo', 'identity', 'colors', 'uniforms', 'stadium', 'replace', 'fantasy', 'league'],
};

const STEP_LABELS = {
  mode: 'Getting Started',
  team: 'Choose a Team',
  preset: 'Preset Team',
  logo: 'Team Logo',
  identity: 'Identity',
  colors: 'Colors',
  uniforms: 'Uniforms',
  branding: 'Branding',
  stadium: 'Stadium',
  replace: 'League Slot',
  fantasy: 'Fantasy Draft',
  draftorder: 'Fantasy Draft Order',
  league: 'League',
};

const DEFAULT_CONFIG = () => ({
  step: 0,
  mode: null,
  teamId: 'KC',
  replaces: 'CHI',
  preset: null,
  city: 'Empire City',
  name: 'Sentinels',
  abbr: 'EMP',
  state: 'New York',
  colors: { ...PALETTES[0] },
  uniformColors: null,
  logo: 'shield',
  uniform: { home: 'classic', away: 'classic', alt: 'minimal', helmet: 'gloss' },
  stadium: { name: 'Dynasty Field', capacity: 70000, roof: 'open', design: 'open' },
  market: 4,
  difficulty: 'standard',
  gameLength: 2,
  fantasyDraft: false,
  draftFormat: 'snake',
  draftSlot: 1,
  seed: '',
});

let draft = null;

export function resetCreate() {
  draft = DEFAULT_CONFIG();
}

function steps() {
  const mode = draft?.mode;
  if (!mode) return ['mode'];
  const list = MODE_STEPS[mode].slice();
  // draft style and pick only apply to a fantasy draft
  if (draft.fantasyDraft) {
    const at = list.indexOf('fantasy');
    list.splice(at + 1, 0, 'draftorder');
  }
  return ['mode'].concat(list);
}

export function createScreen() {
  if (!draft) resetCreate();
  const list = steps();
  const s = clamp(draft.step ?? 0, 0, list.length - 1);
  const step = list[s];
  const team = TEAM_TEMPLATES.find((t) => t.abbr === draft.teamId) ?? TEAM_TEMPLATES[0];

  return `
  <div class="screen wide">
    <div class="row between" style="margin-bottom:14px">
      <div>
        <div class="eyebrow accent">New Franchise</div>
        <h1 class="page-title">${step === 'mode' ? 'How do you want in?' : (draft.mode === 'takeover' ? 'Take over a franchise' : 'Create your organization')}</h1>
      </div>
      <button class="btn ghost sm" data-action="exit-create">${icon('close')} Cancel</button>
    </div>

    <div class="step-dots">
      ${list.map((x, i) => `<i class="${i <= s ? 'on' : ''}"></i>`).join('')}
    </div>

    <div class="create-shell">
      <div class="col" style="gap:14px">
        <div class="card">
          <div class="card-head">
            <h3>${esc(STEP_LABELS[step] ?? '')}</h3>
            <span class="chip plain">${s + 1} / ${list.length}</span>
          </div>
          <div class="card-body col" style="gap:14px">
            ${renderStep(step, team)}
          </div>
        </div>

        <div class="row" style="gap:8px">
          <button class="btn ghost" data-action="create-prev" ${s === 0 ? 'disabled' : ''}>${icon('back')} Back</button>
          <div class="spacer"></div>
          ${s === list.length - 1 && draft.mode
            ? `<button class="btn primary" data-action="create-finish">${icon('check')} ${draft.mode === 'takeover' ? 'Take Control' : 'Create Franchise'}</button>`
            : `<button class="btn primary" data-action="create-next" ${!draft.mode && step === 'mode' ? 'disabled' : ''}>Next ${icon('right')}</button>`}
        </div>
      </div>

      <div class="create-preview">
        ${previewCard(team)}
      </div>
    </div>
  </div>`;
}

function stepPreset() {
  const d = draft;
  return `
    <p class="small muted" style="margin:0;line-height:1.55">
      Pick a pre-built franchise to load its city, name, colours, logo and uniform colours, or start
      from scratch. Everything can still be edited on the next steps.
    </p>
    <div class="preset-grid">
      ${CUSTOM_TEAM_PRESETS.map((p) => {
    const on = d.preset === p.id;
    return `<button class="preset-card ${on ? 'on' : ''}" data-action="pick-preset" data-id="${esc(p.id)}">
          <span class="preset-logo">${logoBadgeHtml(p.logo, p.colors, 'md')}</span>
          <span class="preset-main">
            <span class="preset-city">${esc(p.city)}</span>
            <span class="preset-name">${esc(p.name)}</span>
            <span class="preset-swatches">
              <i style="background:${esc(p.colors.primary)}"></i>
              <i style="background:${esc(p.colors.secondary)}"></i>
              <small>${esc(p.abbr)}</small>
            </span>
          </span>
          <span class="preset-kits">
            <span class="preset-kit">${uniformSvg(p.colors, 'home', 'classic', null, p.uniformColors.home)}</span>
            <span class="preset-kit">${uniformSvg(p.colors, 'away', 'classic', null, p.uniformColors.away)}</span>
          </span>
        </button>`;
  }).join('')}
      <button class="preset-card preset-scratch ${!d.preset ? 'on' : ''}" data-action="pick-preset" data-id="">
        <span class="preset-logo preset-scratch-mark">${icon('plus')}</span>
        <span class="preset-main">
          <span class="preset-city">Custom</span>
          <span class="preset-name">Start from scratch</span>
          <span class="preset-sub">Build every part yourself</span>
        </span>
      </button>
    </div>`;
}

/* ---------------- steps ---------------- */

function renderStep(step, team) {
  switch (step) {
    case 'mode': return stepMode();
    case 'team': return stepTeam();
    case 'preset': return stepPreset();
    case 'logo': return stepLogo();
    case 'identity': return stepIdentity();
    case 'colors': return stepColors();
    case 'uniforms': return stepUniforms();
    case 'branding': return stepBranding();
    case 'stadium': return stepStadium();
    case 'replace': return stepReplace();
    case 'fantasy': return stepFantasy();
    case 'draftorder': return stepDraftOrder();
    case 'league': return stepLeague();
    default: return '';
  }
}

function logoBadgeHtml(logo, colors, size = 'md', fill = false) {
  const isFile = /^(assets\/|data:|https?:\/\/)/.test(String(logo ?? ''));
  const isPack = !!customLogoOption(logo);
  let html = teamLogo({ logo, colors, abbr: '' }, size);
  if (fill) html = html.replace('class="logo-badge"', 'class="logo-badge" style="width:100%;height:auto;aspect-ratio:1"');
  if (isFile || isPack) return html;
  return html
    .replace(/<img[^>]*>/, '')
    .replace('class="logo-fallback" viewBox="0 0 100 100" aria-hidden="true" style="display:none"',
      'class="logo-fallback" viewBox="0 0 100 100" aria-hidden="true" style="display:block"');
}

function applyPreset(preset) {
  const keep = {
    mode: draft.mode, step: draft.step,
    fantasyDraft: draft.fantasyDraft, draftFormat: draft.draftFormat, draftSlot: draft.draftSlot,
    difficulty: draft.difficulty, gameLength: draft.gameLength, seed: draft.seed,
  };
  draft = { ...DEFAULT_CONFIG(), ...keep };
  if (!preset) return;
  draft.preset = preset.id;
  draft.city = preset.city;
  draft.name = preset.name;
  draft.abbr = preset.abbr;
  draft.state = preset.state ?? '';
  if (preset.market) draft.market = preset.market;
  draft.colors = { ...preset.colors };
  draft.logo = preset.logo;
  draft.uniform = { home: 'classic', away: 'classic', alt: 'minimal', helmet: 'gloss' };
  draft.uniformColors = preset.uniformColors
    ? { home: { ...preset.uniformColors.home }, away: { ...preset.uniformColors.away } }
    : null;
  if (preset.replaces) draft.replaces = preset.replaces;
}

function stepMode() {
  const d = draft;
  return `
  <div class="col" style="gap:10px">
    <button class="menu-btn ${d.mode === 'takeover' ? 'primary' : ''}" data-action="set-mode" data-mode="takeover" style="text-align:left">
      <span class="mb-ico">${icon('shield')}</span>
      <span class="mb-body">
        <span class="mb-title">Take over a team</span>
        <span class="mb-sub">Choose one of the 32 clubs and run it from day one</span>
      </span>
      <span class="mb-arrow">${icon('right')}</span>
    </button>
    <button class="menu-btn ${d.mode === 'custom' ? 'primary' : ''}" data-action="set-mode" data-mode="custom" style="text-align:left">
      <span class="mb-ico">${icon('plus')}</span>
      <span class="mb-body">
        <span class="mb-title">Create your own franchise</span>
        <span class="mb-sub">Bring a new organization into the league and replace one club</span>
      </span>
      <span class="mb-arrow">${icon('right')}</span>
    </button>
  </div>
  <p class="small muted" style="margin:0;line-height:1.55">
    Every club uses its real name, colors, logo, stadium and players. Rosters are loaded
    from the 2024 NFL roster data; ratings are this game's own and evolve as you play.
  </p>`;
}

function stepTeam() {
  const d = draft;
  return CONFERENCES.map((conf) => `
    <div>
      <div class="eyebrow" style="margin-bottom:7px">${esc(conf)} · ${conf === 'AFC' ? 'American' : 'National'} Football Conference</div>
      ${DIVISIONS.map((div) => {
        const list = TEAM_TEMPLATES.filter((t) => t.conf === conf && t.div === div);
        if (!list.length) return '';
        return `
        <div style="margin-bottom:10px">
          <div class="tiny dim up" style="letter-spacing:.12em;font-weight:800;margin-bottom:5px">${esc(div)}</div>
          <div class="grid g-auto" style="gap:7px">
            ${list.map((t) => `
              <button class="card pad" style="text-align:left;padding:9px;${d.teamId === t.abbr ? 'border-color:var(--accent);box-shadow:0 0 0 1px rgba(59,130,246,.45)' : ''}"
                data-action="pick-team" data-id="${esc(t.abbr)}">
                <div class="row" style="gap:8px">
                  ${teamLogo(t, 'sm')}
                  <div style="min-width:0">
                    <div style="font-size:12px;font-weight:800;letter-spacing:-.01em">${esc(t.name)}</div>
                    <div class="tiny muted">${esc(t.city)}</div>
                  </div>
                </div>
                <div class="row between" style="margin-top:7px">
                  <span class="tiny dim">Est. ${t.founded}</span>
                  <span class="chip plain" style="font-size:8.5px;padding:1px 5px">${t.titles} SB</span>
                </div>
              </button>`).join('')}
          </div>
        </div>`;
      }).join('')}
    </div>`).join('');
}

function stepIdentity() {
  const d = draft;
  return `
    <div class="grid keep-g2">
      <div class="field">
        <label>Team City</label>
        <input class="input" data-field="city" value="${esc(d.city)}" maxlength="22" autocomplete="off">
      </div>
      <div class="field">
        <label>Team Name</label>
        <input class="input" data-field="name" value="${esc(d.name)}" maxlength="18" autocomplete="off">
      </div>
      <div class="field">
        <label>Abbreviation</label>
        <input class="input" data-field="abbr" value="${esc(d.abbr)}" maxlength="3"
          style="text-transform:uppercase" autocomplete="off">
      </div>
      <div class="field">
        <label>State</label>
        <input class="input" data-field="state" value="${esc(d.state)}" maxlength="24" autocomplete="off">
      </div>
    </div>

    <div class="grid keep-g2">
      <div class="field">
        <label>Market Size</label>
        <select class="select" data-field="market">
          ${[1, 2, 3, 4, 5].map((n) => `<option value="${n}" ${Number(d.market) === n ? 'selected' : ''}>${['Small', 'Medium', 'Large', 'Major', 'Global'][n - 1]}</option>`).join('')}
        </select>
      </div>
    </div>`;
}

function stepColors() {
  const d = draft;
  const same = (p) => p.primary === d.colors.primary && p.secondary === d.colors.secondary && p.accent === d.colors.accent;
  return `
    <div>
      <div class="eyebrow" style="margin-bottom:7px">Preset palettes</div>
      <div class="choice-grid" style="grid-template-columns:repeat(auto-fill,minmax(102px,1fr))">
        ${PALETTES.map((p, i) => `
          <button class="choice" data-action="palette" data-index="${i}"
            style="${same(p) ? 'border-color:#4b83e8;box-shadow:0 0 0 1px rgba(59,130,246,.5)' : ''}">
            <span style="display:flex;gap:3px;justify-content:center;margin-bottom:5px">
              <i style="width:16px;height:16px;border-radius:4px;background:${p.primary};display:block"></i>
              <i style="width:16px;height:16px;border-radius:4px;background:${p.secondary};display:block"></i>
              <i style="width:16px;height:16px;border-radius:4px;background:${p.accent};display:block"></i>
            </span>
            ${esc(p.name)}
          </button>`).join('')}
      </div>
    </div>

    <div class="grid keep-g2">
      <div class="field"><label>Primary</label>
        <input type="color" data-field="colors.primary" value="${esc(d.colors.primary)}"></div>
      <div class="field"><label>Secondary</label>
        <input type="color" data-field="colors.secondary" value="${esc(d.colors.secondary)}"></div>
      <div class="field"><label>Accent</label>
        <input type="color" data-field="colors.accent" value="${esc(d.colors.accent)}"></div>
    </div>`;
}

function stepLogo() {
  const d = draft;
  const isPackLogo = !!customLogoOption(d.logo);
  const customLogo = /^(assets\/|data:|https?:\/\/)/.test(String(d.logo ?? '')) && !isPackLogo;
  return `
    ${!d.preset ? `
    <div>
      <div class="eyebrow" style="margin-bottom:7px">Logo Options</div>
      <p class="small muted" style="margin:0 0 9px;line-height:1.5">
        Pick one of these ready-made emblems for your organization.
      </p>
      <div class="logo-grid logo-grid-pack">
        ${CUSTOM_LOGO_OPTIONS.map((o) => `
          <button class="logo-opt pack ${d.logo === o.logo ? 'on' : ''}" data-action="set-logo" data-logo="${esc(o.logo)}">
            ${logoBadgeHtml(o.logo, d.colors, 'md', true)}
            <span class="lp-name">${esc(o.name)}</span>
          </button>`).join('')}
      </div>
    </div>` : ''}

    <div>
      <div class="eyebrow" style="margin-bottom:7px">Team Logo</div>
      <div class="logo-grid">
        ${customLogo ? `
          <button class="logo-opt on" data-action="set-logo" data-logo="${esc(d.logo)}">
            ${logoBadgeHtml(d.logo, d.colors, 'md', true)}
          </button>` : ''}
        ${LOGO_TEMPLATES.map((t) => `
          <button class="logo-opt ${d.logo === t ? 'on' : ''}" data-action="set-logo" data-logo="${esc(t)}">
            ${logoBadgeHtml(t, d.colors, 'md', true)}
          </button>`).join('')}
      </div>
    </div>`;
}

function stepBranding() {
  return stepUniforms();
}

function stepUniforms() {
  const d = draft;
  return `
    <div class="grid keep-g2">
      <div class="field"><label>Home Uniform</label>
        <select class="select" data-field="uniform.home">
          ${UNI_TEMPLATES.map((u) => `<option value="${u.id}" ${d.uniform.home === u.id ? 'selected' : ''}>${esc(u.name)}</option>`).join('')}
        </select></div>
      <div class="field"><label>Away Uniform</label>
        <select class="select" data-field="uniform.away">
          ${UNI_TEMPLATES.map((u) => `<option value="${u.id}" ${d.uniform.away === u.id ? 'selected' : ''}>${esc(u.name)}</option>`).join('')}
        </select></div>
      <div class="field"><label>Alternate Uniform</label>
        <select class="select" data-field="uniform.alt">
          ${UNI_TEMPLATES.map((u) => `<option value="${u.id}" ${d.uniform.alt === u.id ? 'selected' : ''}>${esc(u.name)}</option>`).join('')}
        </select></div>
      <div class="field"><label>Helmet Finish</label>
        <select class="select" data-field="uniform.helmet">
          ${HELMET_TEMPLATES.map((u) => `<option value="${u.id}" ${d.uniform.helmet === u.id ? 'selected' : ''}>${esc(u.name)}</option>`).join('')}
        </select></div>
    </div>

    <div class="uni-preview">
      <div class="uni-item"><div class="uni-shape">${uniformSvg(d.colors, 'home', d.uniform.home, null, d.uniformColors?.home)}</div><div class="u-label">Home</div></div>
      <div class="uni-item"><div class="uni-shape">${uniformSvg(d.colors, 'away', d.uniform.away, null, d.uniformColors?.away)}</div><div class="u-label">Away</div></div>
      <div class="uni-item"><div class="uni-shape">${uniformSvg(d.colors, 'alt', d.uniform.alt)}</div><div class="u-label">Alternate</div></div>
    </div>`;
}

function stepStadium() {
  const d = draft;
  return `
    <div class="grid keep-g2">
      <div class="field"><label>Stadium Name</label>
        <input class="input" data-field="stadium.name" value="${esc(d.stadium.name)}" maxlength="26" autocomplete="off"></div>
      <div class="field"><label>Capacity</label>
        <input class="input" type="number" min="55000" max="95000" step="500"
          data-field="stadium.capacity" value="${esc(d.stadium.capacity)}"></div>
    </div>

    <div>
      <div class="eyebrow" style="margin-bottom:7px">Roof</div>
      <div class="choice-grid">
        ${[['open', 'Open Air'], ['dome', 'Indoors'], ['retract', 'Retractable']].map(([k, l]) => `
          <button class="choice ${d.stadium.roof === k ? 'on' : ''}" data-action="set-roof" data-roof="${k}">${esc(l)}</button>`).join('')}
      </div>
    </div>

    <div>
      <div class="eyebrow" style="margin-bottom:7px">Stadium style</div>
      <div class="choice-grid">
        ${STADIUM_TEMPLATES.map((t) => `
          <button class="choice ${d.stadium.design === t.id ? 'on' : ''}" data-action="set-design"
            data-design="${t.id}" data-capacity="${t.capacity}">${esc(t.name)}</button>`).join('')}
      </div>
    </div>`;
}

function stepReplace() {
  const d = draft;
  return `
  <p class="small muted" style="margin:0;line-height:1.55">
    Your new organization takes over one existing club's place in the league. That club's
    identity, roster and history are replaced by yours for the start of the save.
  </p>
  ${CONFERENCES.map((conf) => `
    <div>
      <div class="eyebrow" style="margin-bottom:7px">${esc(conf)}</div>
      ${DIVISIONS.map((div) => {
        const list = TEAM_TEMPLATES.filter((t) => t.conf === conf && t.div === div);
        return `
        <div style="margin-bottom:9px">
          <div class="tiny dim up" style="letter-spacing:.12em;font-weight:800;margin-bottom:5px">${esc(div)}</div>
          <div class="grid g-auto" style="gap:6px">
            ${list.map((t) => `
              <button class="choice" style="padding:8px 6px;${d.replaces === t.abbr ? 'border-color:#4b83e8;box-shadow:0 0 0 1px rgba(59,130,246,.45)' : ''}"
                data-action="pick-replace" data-id="${esc(t.abbr)}">
                <span class="row" style="gap:6px;justify-content:center">
                  ${teamLogo(t, 'xs')}
                  <span style="font-size:11px;font-weight:800">${esc(t.abbr)}</span>
                </span>
                <div class="tiny dim" style="margin-top:4px;font-size:9px">${esc(t.name)}</div>
              </button>`).join('')}
          </div>
        </div>`;
      }).join('')}
    </div>`).join('')}`;
}

function stepFantasy() {
  const d = draft;
  const on = !!d.fantasyDraft;
  return `
    <div class="col" style="gap:10px">
      <button class="menu-btn ${!on ? 'primary' : ''}" data-action="set-fantasy" data-on="0" style="text-align:left">
        <span class="mb-ico">${icon('shield')}</span>
        <span class="mb-body">
          <span class="mb-title">Standard league rosters</span>
          <span class="mb-sub">Every club starts with its real NFL roster and normal offseason</span>
        </span>
        <span class="mb-arrow">${icon('right')}</span>
      </button>
      <button class="menu-btn ${on ? 'primary' : ''}" data-action="set-fantasy" data-on="1" style="text-align:left">
        <span class="mb-ico">${icon('star')}</span>
        <span class="mb-body">
          <span class="mb-title">Fantasy Draft</span>
          <span class="mb-sub">All NFL players in one 53-round draft · draft order set in the next step · no cap during the draft</span>
        </span>
        <span class="mb-arrow">${icon('right')}</span>
      </button>
    </div>
    <p class="small muted" style="margin:0;line-height:1.55">
      With a fantasy draft, every player in the league goes into one pool when you take control.
      The 32 clubs pick 53 rounds, and you choose the draft style and your pick on the next step;
      players come off the board the moment they are selected. Contracts are created after the
      draft to fit each club under the salary cap.
    </p>`;
}

function stepDraftOrder() {
  const d = draft;
  const format = d.draftFormat === 'fixed' ? 'fixed' : 'snake';
  const slot = clamp(Number(d.draftSlot) || 1, 1, 32);
  const round2 = format === 'snake' ? 33 - slot : slot;
  return `
    <div class="col" style="gap:10px">
      <button class="menu-btn ${format === 'snake' ? 'primary' : ''}" data-action="set-draft-format" data-format="snake" style="text-align:left">
        <span class="mb-ico">${icon('star')}</span>
        <span class="mb-body">
          <span class="mb-title">Snake Draft</span>
          <span class="mb-sub">The order reverses every round — Round 1 Pick ${slot}, Round 2 Pick ${33 - slot}, Round 3 Pick ${slot}…</span>
        </span>
        <span class="mb-arrow">${icon('right')}</span>
      </button>
      <button class="menu-btn ${format === 'fixed' ? 'primary' : ''}" data-action="set-draft-format" data-format="fixed" style="text-align:left">
        <span class="mb-ico">${icon('shield')}</span>
        <span class="mb-body">
          <span class="mb-title">Fixed Draft</span>
          <span class="mb-sub">The same order every round — you pick at Pick ${slot} in every round</span>
        </span>
        <span class="mb-arrow">${icon('right')}</span>
      </button>
    </div>

    <div class="field">
      <label>Your fantasy draft pick</label>
      <select class="select" data-field="draftSlot">
        ${Array.from({ length: 32 }, (_, i) => i + 1).map((n) => `<option value="${n}" ${slot === n ? 'selected' : ''}>Pick ${n} · No. ${n} overall</option>`).join('')}
      </select>
    </div>

    <div class="card flat" style="padding:12px">
      <div class="row between"><span class="small muted">Draft style</span><span class="small">${format === 'fixed' ? 'Fixed' : 'Snake'}</span></div>
      <div class="row between" style="margin-top:6px"><span class="small muted">Your pick</span><span class="small">Pick ${slot}${format === 'snake' ? ` · Round 2 Pick ${round2}` : ' every round'}</span></div>
    </div>
    <p class="small muted" style="margin:0;line-height:1.55">
      This sets the order for your fantasy draft only; the annual rookie draft keeps its own snake order.
      ${format === 'snake'
    ? 'Snake keeps the fantasy draft balanced: every club flips its slot each round.'
    : 'Fixed keeps every club in the same slot for all 53 rounds.'}
    </p>`;
}

function stepLeague() {
  const d = draft;
  const draftSlot = clamp(Number(d.draftSlot) || 1, 1, 32);
  const draftFormat = d.draftFormat === 'fixed' ? 'Fixed' : 'Snake';
  return `
    <div class="card flat" style="padding:13px">
      <div class="eyebrow" style="margin-bottom:8px">League</div>
      <div class="col" style="gap:8px">
        <div class="row between"><span class="small muted">Organizations</span><span class="mono" style="font-weight:800">32</span></div>
        <div class="row between"><span class="small muted">Starts in</span><span class="small">2026 season</span></div>
        <div class="row between"><span class="small muted">Regular season</span><span class="small">17 games · 18 weeks</span></div>
        <div class="row between"><span class="small muted">Playoffs</span><span class="small">14 teams</span></div>
        <div class="row between"><span class="small muted">Roster data</span><span class="small">2024 NFL rosters</span></div>
        ${d.fantasyDraft ? `
        <div class="row between"><span class="small muted">Fantasy draft order</span><span class="small">${draftFormat}${d.draftFormat === 'snake' ? ' (reverses each round)' : ' (same every round)'}</span></div>
        <div class="row between"><span class="small muted">Your fantasy draft pick</span><span class="small">Pick ${draftSlot}</span></div>` : ''}
      </div>
    </div>

    <div class="grid keep-g2">
      <div class="field"><label>Difficulty</label>
        <select class="select" data-field="difficulty">
          ${[['relaxed', 'Relaxed'], ['standard', 'Standard'], ['hard', 'Hard'], ['brutal', 'Brutal']]
            .map(([k, l]) => `<option value="${k}" ${d.difficulty === k ? 'selected' : ''}>${l}</option>`).join('')}
        </select></div>
      <div class="field"><label>Seed (optional)</label>
        <input class="input" data-field="seed" value="${esc(d.seed ?? '')}" placeholder="Random" autocomplete="off"></div>
      <div class="field" style="grid-column:1/-1"><label>Quarter length</label>
        <select class="select" data-field="gameLength">
          ${Array.from({ length: 15 }, (_, i) => i + 1)
            .map((n) => `<option value="${n}" ${Number(d.gameLength) === n ? 'selected' : ''}>${n} minute${n === 1 ? '' : 's'} per quarter</option>`).join('')}
        </select></div>
    </div>`;
}

/* ---------------- preview ---------------- */

function previewCard(team) {
  const d = draft;
  if (d.mode === 'takeover') {
    const t = team;
    const titles = t.titles ?? 0;
    return `
    <div class="tp-card">
      <div class="tp-hero" style="--tp1:${t.colors.primary};--tp2:${darken(t.colors.primary, 0.5)}">
        ${teamLogo(t, 'xl')}
      </div>
      <div class="tp-body">
        <div class="tp-city">${esc(t.city)}</div>
        <div class="tp-name">${esc(t.name)}</div>
        <div class="tp-meta">
          <span class="chip info">${esc(t.conf)}</span>
          <span class="chip">${esc(t.div)}</span>
          <span class="chip gold">${titles} title${titles === 1 ? '' : 's'}</span>
        </div>
        <div class="divider"></div>
        <div class="fin-row"><span class="fr-l">Stadium</span><span class="fr-v" style="font-family:var(--sans)">${esc(t.stadium.name)}</span></div>
        <div class="fin-row"><span class="fr-l">Capacity</span><span class="fr-v">${t.stadium.capacity.toLocaleString()}</span></div>
        <div class="fin-row"><span class="fr-l">Head coach</span><span class="fr-v" style="font-family:var(--sans)">${esc(HEAD_COACHES[t.abbr] ?? '—')}</span></div>
        <div class="fin-row"><span class="fr-l">Founded</span><span class="fr-v">${t.founded}</span></div>
      </div>
    </div>`;
  }

  const slot = TEAM_TEMPLATES.find((t) => t.abbr === d.replaces) ?? TEAM_TEMPLATES[0];
  return `
    <div class="tp-card">
      <div class="tp-hero" style="--tp1:${d.colors.primary};--tp2:${darken(d.colors.primary, 0.5)}">
        ${logoBadgeHtml(d.logo, d.colors, 'xl')}
      </div>
      <div class="tp-body">
        <div class="tp-city">${esc(d.state)}</div>
        <div class="tp-name">${esc(d.city || 'Your city')}<br>${esc(d.name || 'Your team')}</div>
        <div class="tp-meta">
          <span class="chip info">${esc(slot.conf)}</span>
          <span class="chip">${esc(slot.div)}</span>
          <span class="chip">${esc(String(d.abbr || 'NEW').toUpperCase())}</span>
        </div>
        <div class="divider"></div>
        <div class="fin-row"><span class="fr-l">Replaces</span><span class="fr-v" style="font-family:var(--sans)">${esc(slot.city)} ${esc(slot.name)}</span></div>
        <div class="fin-row"><span class="fr-l">Stadium</span><span class="fr-v" style="font-family:var(--sans)">${esc(d.stadium.name)}</span></div>
        <div class="fin-row"><span class="fr-l">Capacity</span><span class="fr-v">${Number(d.stadium.capacity).toLocaleString()}</span></div>
        <div class="uni-preview" style="margin-top:12px">
          <div class="uni-item"><div class="uni-shape">${uniformSvg(d.colors, 'home', d.uniform.home, null, d.uniformColors?.home)}</div><div class="u-label">Home</div></div>
          <div class="uni-item"><div class="uni-shape">${helmetSvg(d.colors, d.uniform.helmet)}</div><div class="u-label">Helmet</div></div>
          <div class="uni-item"><div class="uni-shape">${uniformSvg(d.colors, 'away', d.uniform.away, null, d.uniformColors?.away)}</div><div class="u-label">Away</div></div>
        </div>
      </div>
    </div>`;
}

/* ---------------- bind ---------------- */

export function bindCreate(root) {
  const rerender = () => {
    const wrap = document.getElementById('screen-wrap');
    if (!wrap) { store.emit(); return; }
    wrap.innerHTML = createScreen();
    bindCreate(wrap);
    enhanceSelects(wrap);
  };

  root.querySelectorAll('[data-field]').forEach((input) => {
    const isText = input.tagName === 'INPUT' && (input.type === 'text' || input.type === 'number' || !input.type);

    input.addEventListener('input', () => {
      const path = input.dataset.field;
      let v = input.value;
      if (path === 'stadium.capacity' || path === 'market' || path === 'gameLength' || path === 'draftSlot') v = Number(v) || 0;
      setPath(draft, path, v);
      if (path.startsWith('colors.')) { draft.uniformColors = null; draft.preset = null; }
      updatePreview(root);
    });

    input.addEventListener('change', () => {
      const path = input.dataset.field;
      let v = input.value;
      if (path === 'stadium.capacity' || path === 'market' || path === 'gameLength' || path === 'draftSlot') v = Number(v) || 0;
      setPath(draft, path, v);
      if (path.startsWith('colors.')) { draft.uniformColors = null; draft.preset = null; }
      if (path === 'draftSlot') { rerender(); return; }
      if (isText || input.type === 'color' || input.tagName === 'SELECT') updatePreview(root);
      else rerender();
    });
  });

  root.querySelectorAll('[data-action]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const a = btn.dataset.action;
      const list = steps();
      const s = clamp(draft.step ?? 0, 0, list.length - 1);

      if (a === 'exit-create') { store.replace('menu', {}); return; }
      if (a === 'create-next') {
        // a mode must be chosen first
        if (list[s] === 'mode' && !draft.mode) return;
        draft.step = Math.min(list.length - 1, s + 1);
        rerender(); return;
      }
      if (a === 'create-prev') {
        draft.step = Math.max(0, s - 1);
        // stepping back past the mode choice resets it
        if (draft.step === 0) draft.mode = null;
        rerender(); return;
      }
      if (a === 'create-finish') { finish(); return; }
      if (a === 'set-mode') {
        draft.mode = btn.dataset.mode;
        draft.step = 1;
        rerender(); return;
      }
      if (a === 'pick-team') { draft.teamId = btn.dataset.id; rerender(); return; }
      if (a === 'pick-replace') { draft.replaces = btn.dataset.id; rerender(); return; }
      if (a === 'set-fantasy') { draft.fantasyDraft = btn.dataset.on === '1'; rerender(); return; }
      if (a === 'set-draft-format') { draft.draftFormat = btn.dataset.format === 'fixed' ? 'fixed' : 'snake'; rerender(); return; }
      if (a === 'pick-preset') {
        const id = btn.dataset.id || '';
        applyPreset(id ? customTeamPreset(id) : null);
        rerender(); return;
      }
      if (a === 'palette') {
        const p = PALETTES[Number(btn.dataset.index)];
        draft.colors = { primary: p.primary, secondary: p.secondary, accent: p.accent };
        draft.uniformColors = null;
        draft.preset = null;
        rerender(); return;
      }
      if (a === 'set-logo') {
        draft.logo = btn.dataset.logo;
        if (!/^(assets\/|data:|https?:\/\/|logo:)/.test(String(draft.logo ?? ''))) draft.preset = null;
        rerender(); return;
      }
      if (a === 'set-roof') { draft.stadium.roof = btn.dataset.roof; rerender(); return; }
      if (a === 'set-design') {
        draft.stadium.design = btn.dataset.design;
        draft.stadium.capacity = Number(btn.dataset.capacity);
        rerender(); return;
      }
    });
  });
}

function updatePreview(root) {
  const preview = root.querySelector('.create-preview');
  if (!preview) return;
  const team = TEAM_TEMPLATES.find((t) => t.abbr === draft.teamId) ?? TEAM_TEMPLATES[0];
  preview.innerHTML = previewCard(team);
}

function setPath(obj, path, value) {
  const parts = path.split('.');
  let cur = obj;
  for (let i = 0; i < parts.length - 1; i++) cur = cur[parts[i]] ??= {};
  cur[parts[parts.length - 1]] = value;
}

async function finish() {
  const d = draft;
  const settings = {
    difficulty: d.difficulty,
    gameLength: clamp(Number(d.gameLength) || 2, 1, 15),
  };
  if (d.fantasyDraft) {
    settings.draftFormat = d.draftFormat === 'fixed' ? 'fixed' : 'snake';
    settings.draftSlot = clamp(Number(d.draftSlot) || 1, 1, 32);
  }

  if (d.mode === 'takeover') {
    await store.newFranchise({
      mode: 'takeover', teamId: d.teamId, settings,
      fantasyDraft: !!d.fantasyDraft,
    });
    resetCreate();
    return;
  }

  const config = {
    mode: 'custom',
    replaces: d.replaces,
    fantasyDraft: !!d.fantasyDraft,
    city: (d.city || 'Empire City').trim(),
    name: (d.name || 'Sentinels').trim(),
    abbr: (d.abbr || 'EMP').toUpperCase().slice(0, 3).replace(/[^A-Z]/g, '') || 'EMP',
    state: d.state,
    colors: { ...d.colors },
    uniformColors: d.uniformColors
      ? { home: { ...d.uniformColors.home }, away: { ...d.uniformColors.away } }
      : null,
    logo: d.logo,
    uniform: { ...d.uniform },
    stadium: {
      name: d.stadium.name || 'Dynasty Field',
      capacity: Number(d.stadium.capacity) || 70000,
      roof: d.stadium.roof,
    },
    market: Number(d.market) || 3,
    settings,
  };
  await store.newFranchise(config);
  resetCreate();
}
