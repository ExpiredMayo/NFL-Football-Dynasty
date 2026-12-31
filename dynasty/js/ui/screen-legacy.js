/* ============================================================
   screen-legacy.js — NFL History, one continuous database
   ============================================================
   Real championships, awards, Hall of Fame classes, retired
   numbers, team histories, record book and timeline, followed
   by every fictional season the user's franchise plays.
   ============================================================ */

import { esc, num, round } from '../core/util.js';
import { icon } from '../ui/icons.js';
import { teamLogo, playerAvatar, sectionHead, emptyState, posBadge, rating, nflShield } from '../ui/widgets.js';
import { store } from '../ui/store.js';
import { hofClassBlock } from './screen-spotlight.js';
import {
  championships, awardsByYear, hallOfFame, retiredNumbers, recordsFor,
  teamHistory, legendProfiles, timelineFor, VERIFIED_THROUGH, HOF_RULES,
  recordEvents,
} from '../systems/legacy.js';
import { legacyLeaders } from '../systems/career.js';

const TABS = [
  ['championships', 'Championships', 'trophy'],
  ['awards', 'Awards & MVPs', 'medal'],
  ['hof', 'Hall of Fame', 'crown'],
  ['records', 'All-Time Records', 'chart'],
  ['teams', 'Team Histories', 'shield'],
  ['retired', 'Retired Numbers', 'shirt'],
  ['allpro', 'All-Pro & Pro Bowl', 'star'],
  ['legends', 'Legendary Players', 'user'],
  ['legacy', 'Legacy Score', 'sparkle'],
  ['dynasties', 'Coaches & Dynasties', 'clipboard'],
  ['timeline', 'Timeline', 'clock'],
];

const ERA = (era) => era === 'real'
  ? `<span class="era-chip real">Real NFL history</span>`
  : `<span class="era-chip franchise">Franchise era</span>`;

const fmtNum = (n) => {
  if (n == null || !Number.isFinite(Number(n))) return '—';
  const v = Number(n);
  return Number.isInteger(v) ? v.toLocaleString('en-US') : v.toLocaleString('en-US', { maximumFractionDigits: 1 });
};

function awardLabel(id) {
  return {
    MVP: 'NFL Most Valuable Player', SBMVP: 'Super Bowl MVP',
    OPOY: 'Offensive Player of the Year', DPOY: 'Defensive Player of the Year',
    OROY: 'Offensive Rookie of the Year', DROY: 'Defensive Rookie of the Year',
    CPOY: 'Comeback Player of the Year', COY: 'Coach of the Year',
  }[id] ?? id;
}

function teamChip(league, teamId, name = '') {
  const t = teamId ? league.teams?.[teamId] : null;
  if (t) return `<span class="legacy-team-chip">${teamLogo(t, 'xs')} ${esc(t.abbr)}</span>`;
  return name ? `<span class="legacy-team-chip plain">${esc(name)}</span>` : '';
}

export function hofLegacyScreen() {
  store.ui.legacyTab = 'hof';
  return nflHistoryScreen();
}

export function nflHistoryScreen(params = {}) {
  const league = store.league;
  if (!league) return emptyState('No franchise', 'Start a franchise to build NFL history.');
  if (params?.team && league.teams?.[params.team]) {
    store.ui.legacyTab = 'teams';
    store.ui.legacyTeam = params.team;
  }
  const tab = TABS.some(([id]) => id === (store.ui.legacyTab ?? 'championships'))
    ? store.ui.legacyTab : 'championships';
  const champs = championships(league);
  const hof = hallOfFame(league);
  const retired = retiredNumbers(league);
  const timeline = timelineFor(league);

  return `
  <div class="screen wide legacy-screen">
    <header class="legacy-head">
      <div class="legacy-head-main">
        <span class="legacy-nfl">${nflShield()}</span>
        <div>
          <div class="eyebrow accent">The National Football League</div>
          <h1 class="page-title">NFL History</h1>
          <div class="page-sub">One continuous history: ${champs.length} championships, ${hof.length} Hall of Famers, ${retired.length} retired numbers, ${Object.keys(league.history?.records ?? {}).length} records. Real football history and your franchise share this one database.</div>
        </div>
      </div>
      <div class="legacy-verified">${icon('check')} Verified through ${esc(String(VERIFIED_THROUGH))} · real & franchise eras</div>
    </header>

    <nav class="legacy-tabs" aria-label="NFL History sections">
      ${TABS.map(([id, label, ic]) => `<button class="${tab === id ? 'active' : ''}" data-action="legacy-tab" data-tab="${id}">${icon(ic)}<span>${esc(label)}</span></button>`).join('')}
    </nav>

    ${tab === 'championships' ? championshipsView(league, champs) : ''}
    ${tab === 'awards' ? awardsView(league) : ''}
    ${tab === 'hof' ? hofView(league, hof) : ''}
    ${tab === 'records' ? recordsView(league) : ''}
    ${tab === 'teams' ? teamsView(league) : ''}
    ${tab === 'retired' ? retiredView(league, retired) : ''}
    ${tab === 'allpro' ? allProView(league) : ''}
    ${tab === 'legends' ? legendsView(league) : ''}
    ${tab === 'legacy' ? legacyScoreView(league) : ''}
    ${tab === 'dynasties' ? dynastiesView(league, champs) : ''}
    ${tab === 'timeline' ? timelineView(league, timeline) : ''}
  </div>`;
}

/* ============================================================
   CHAMPIONSHIPS
   ============================================================ */

function championshipsView(league, list) {
  const sup = list.filter((c) => c.era === 'real').length;
  return `
  <div class="legacy-toolbar">
    <div><div class="eyebrow">Championships & Super Bowls</div><h2>Every title, 1920 to today</h2></div>
    <input class="input legacy-search" type="search" placeholder="Search champion, runner-up, venue, city, MVP…" data-action="legacy-search" aria-label="Search championships">
  </div>
  <div class="legacy-count" data-legacy-count>${list.length} championships · ${sup} real · ${list.length - sup} franchise era</div>
  ${list.length ? `<div class="card legacy-table-card">
    <div class="legacy-champ-head">
      <span>Season</span><span>Championship</span><span>Winner</span><span>Score</span><span>Runner-up</span><span>Venue</span><span>MVP</span><span>Era</span>
    </div>
    ${list.map((c) => {
      const team = c.teamId ? league.teams?.[c.teamId] : null;
      const opp = c.opponentId ? league.teams?.[c.opponentId] : null;
      const search = [c.year, c.title, c.teamName, c.opponentName, c.venue, c.city, c.date, c.mvp?.name].filter(Boolean).join(' ').toLowerCase();
      return `<div class="legacy-champ-row" data-search="${esc(search)}">
        <span class="ch-year">${esc(String(c.year ?? ''))}</span>
        <span class="ch-title">${esc(c.title ?? 'Championship')}${c.superBowl ? `<small>No. ${c.superBowl}</small>` : ''}</span>
        <span class="ch-team">${teamChip(league, c.teamId, c.teamName)}</span>
        <span class="ch-score">${c.score ? `${c.score.home}-${c.score.away}` : '—'}</span>
        <span class="ch-opp">${teamChip(league, c.opponentId, c.opponentName)}</span>
        <span class="ch-venue">${esc(c.venue ?? c.city ?? '—')}</span>
        <span class="ch-mvp">${esc(c.mvp?.name ?? '—')}</span>
        <span>${ERA(c.era)}</span>
      </div>`;
    }).join('')}
  </div>` : `<div class="card">${emptyState('No championships yet', 'The NFL championship list begins in 1920.', 'trophy')}</div>`}`;
}

/* ============================================================
   AWARDS
   ============================================================ */

function awardsView(league) {
  const years = awardsByYear(league);
  if (!years.length) return `<div class="card">${emptyState('No awards yet', 'Award winners are recorded every season.', 'medal')}</div>`;
  const selected = Number(store.ui.legacyAwardYear) || years[0].year;
  const entry = years.find((y) => y.year === selected) ?? years[0];
  const previous = (awardId, year) => {
    const out = [];
    for (const y of years) {
      if (y.year >= year) continue;
      for (const a of y.awards ?? []) if (a.id === awardId) out.push({ year: y.year, ...a });
    }
    return out.slice(0, 3);
  };
  return `
  <div class="legacy-toolbar">
    <div><div class="eyebrow">Awards & MVPs</div><h2>The winners, year by year</h2></div>
    <select class="select" data-action="legacy-award-year" aria-label="Award year">
      ${years.map((y) => `<option value="${y.year}" ${y.year === entry.year ? 'selected' : ''}>${y.year}</option>`).join('')}
    </select>
  </div>
  <div class="legacy-count">${entry.awards.length} award${entry.awards.length === 1 ? '' : 's'} in ${entry.year} · ${entry.era === 'real' ? 'Real NFL history' : 'Franchise era'}</div>
  <div class="legacy-award-grid">
    ${entry.awards.map((a) => {
      const team = a.teamId ? league.teams?.[a.teamId] : null;
      const prev = previous(a.id, entry.year);
      return `<div class="card pad legacy-award-card">
        <div class="row between wrap" style="gap:8px">
          <div><div class="eyebrow accent">${esc(awardLabel(a.id))}</div><h3 class="la-name">${esc(a.playerName ?? '—')}</h3></div>
          ${team ? teamLogo(team, 'sm') : ''}
        </div>
        <div class="la-meta">${esc(a.pos ?? '')}${team ? ` · ${esc(team.fullName)}` : ''}${a.source ? ` · ${esc(a.source)}` : ''}</div>
        ${a.stats ? `<div class="la-stats">${esc(a.stats)}</div>` : ''}
        ${prev.length ? `<div class="la-prev"><span class="eyebrow">Previous winners</span>${prev.map((p) => `<span class="la-prev-row">${p.year} · ${esc(p.playerName)}${p.teamId ? ` · ${esc(league.teams?.[p.teamId]?.abbr ?? '')}` : ''}</span>`).join('')}</div>` : ''}
      </div>`;
    }).join('')}
  </div>`;
}

/* ============================================================
   HALL OF FAME
   ============================================================ */

function hofView(league, list) {
  const query = store.ui.legacyQuery ?? '';
  const q = String(query).trim().toLowerCase();
  const real = list.filter((h) => h.era === 'real').length;
  const items = list.filter((h) => {
    if (!q) return true;
    return [h.name, h.pos, h.teamsText, h.years, h.inductedYear, h.era].filter(Boolean).join(' ').toLowerCase().includes(q);
  });
  return `
  ${hofClassBlock(league)}
  <div class="legacy-toolbar">
    <div><div class="eyebrow">Pro Football Hall of Fame</div><h2>Every inductee · Canton</h2></div>
    <input class="input legacy-search" type="search" value="${esc(query)}" placeholder="Search name, position, team or class…" data-action="legacy-search" aria-label="Search the Hall of Fame">
  </div>
  <div class="legacy-count" data-legacy-count>${items.length} of ${list.length} inductees · ${real} real · ${list.length - real} franchise era</div>
  ${items.length ? `<div class="legacy-grid">
    ${items.slice(0, 220).map((h) => `<div class="card pad legacy-hof-card" data-search="${esc([h.name, h.pos, h.teamsText, h.years, h.inductedYear].join(' ').toLowerCase())}">
      <div class="row between" style="gap:8px">
        <div><div class="lh-class">Class of ${esc(String(h.inductedYear ?? '—'))}</div><h3 class="lh-name">${esc(h.name)}</h3></div>
        <span class="pos-badge">${esc(h.pos ?? h.role ?? '—')}</span>
      </div>
      <div class="lh-teams">${esc(h.teamsText || h.years || 'Pro football')}</div>
      <div class="lh-foot">${ERA(h.era)}${h.deferred ? ` <span class="chip plain">Deferred</span>` : ''}${h.legacyScore != null ? ` <span class="chip plain">Legacy ${esc(fmtNum(h.legacyScore))}</span>` : ''}</div>
    </div>`).join('')}
  </div>
  ${items.length > 220 ? `<p class="tiny dim" style="margin-top:9px">Showing the first 220 of ${items.length}. Search to narrow the room.</p>` : ''}`
    : `<div class="card">${emptyState('No inductees match', 'Try another name, position or team.', 'crown')}</div>`}`;
}

/* ============================================================
   RECORDS
   ============================================================ */

function recordsView(league) {
  const cats = [
    ['all', 'All records'], ['individualCareer', 'Individual career'],
    ['individualSeason', 'Single season'], ['individualGame', 'Single game'],
    ['team', 'Team records'], ['postseason', 'Postseason'],
  ];
  const cat = store.ui.legacyRecordCat ?? 'all';
  const list = recordsFor(league, cat);
  return `
  <div class="legacy-toolbar">
    <div><div class="eyebrow">NFL All-Time Records</div><h2>The unified record book</h2></div>
    <select class="select" data-action="legacy-record-cat" aria-label="Record category">
      ${cats.map(([id, label]) => `<option value="${id}" ${cat === id ? 'selected' : ''}>${esc(label)}</option>`).join('')}
    </select>
  </div>
  <div class="legacy-count">${list.length} record${list.length === 1 ? '' : 's'} · every previous holder is kept in the record history</div>
  <div class="legacy-record-grid">
    ${list.map((r) => `<div class="card pad legacy-record-card">
      <div class="row between wrap" style="gap:8px">
        <div><div class="eyebrow accent">${esc(r.label)}</div><h3 class="lr-value">${fmtNum(r.value)}</h3></div>
        <span class="legacy-era">${ERA(r.era)}</span>
      </div>
      <div class="lr-holder">${esc(r.holder ?? '—')}${r.team ? ` · ${teamChip(league, r.teamId, r.team)}` : ''}${r.season ? ` · ${esc(String(r.season))}` : ''}</div>
      ${r.note ? `<div class="lr-note">${esc(r.note)}</div>` : ''}
      ${(r.shared ?? []).length ? `<div class="lr-shared"><span class="eyebrow">Shared with</span>${r.shared.map((s) => `<span class="lr-prev-row">${esc(s.holder)}${s.season ? ` · ${esc(String(s.season))}` : ''}</span>`).join('')}</div>` : ''}
      ${(r.history ?? []).length ? `<div class="lr-prev"><span class="eyebrow">Previous record holders</span>${r.history.slice(0, 5).map((h) => `<span class="lr-prev-row">${esc(String(h.value ?? '—'))} · ${esc(h.holder ?? '—')}${h.season ? ` · ${esc(String(h.season))}` : ''}</span>`).join('')}</div>` : ''}
      ${(r.historyLog ?? []).length ? `<div class="lr-prev"><span class="eyebrow">Record history</span>${r.historyLog.slice(-4).reverse().map((h) => `<span class="lr-prev-row">${esc(h.holder ?? '—')} · ${esc(String(h.newValue ?? '—'))}${h.season ? ` · ${esc(String(h.season))}` : ''} <span class="dim">(passed ${esc(h.oldHolder ?? '—')})</span></span>`).join('')}</div>` : ''}
    </div>`).join('')}
  </div>`;
}

/* ============================================================
   TEAM HISTORIES
   ============================================================ */

function teamsView(league) {
  const focus = store.ui.legacyTeam && league.teams?.[store.ui.legacyTeam] ? store.ui.legacyTeam : null;
  const teams = league.teamOrder.map((id) => league.teams[id]).filter(Boolean);
  const cards = (focus ? [league.teams[focus]] : teams).map((t) => teamHistoryCard(league, t));
  return `
  <div class="legacy-toolbar">
    <div><div class="eyebrow">Franchise Histories</div><h2>All 32 clubs, all-time</h2></div>
    <div class="row wrap" style="gap:6px">
      <select class="select" data-action="legacy-team-filter" aria-label="Team filter">
        <option value="ALL" ${!focus ? 'selected' : ''}>All 32 clubs</option>
        ${teams.map((t) => `<option value="${esc(t.id)}" ${focus === t.id ? 'selected' : ''}>${esc(t.fullName)}</option>`).join('')}
      </select>
      ${focus ? `<button class="btn sm ghost" data-action="legacy-team-clear">All teams</button>` : ''}
    </div>
  </div>
  <div class="legacy-team-grid">${cards.join('')}</div>`;
}

function teamHistoryCard(league, t) {
  const h = teamHistory(league, t.id);
  if (!h) return '';
  const all = h.allTime;
  const po = h.playoffs;
  const wp = all.gp ? ((all.w + all.t * 0.5) / all.gp) : 0;
  return `<div class="card legacy-team-card" id="legacy-team-${esc(t.id)}">
    <div class="lt-head" style="background:linear-gradient(135deg,${t.colors.primary},#07101c 88%)">
      ${teamLogo(t, 'md')}
      <div class="lt-title"><div class="lt-city">${esc(t.city)}</div><div class="lt-name">${esc(t.name)}</div>
        <div class="lt-meta">Founded ${esc(String(h.founded ?? '—'))} · First season ${esc(String(h.firstSeason ?? '—'))} · ${esc(t.conf)} ${esc(t.div)}</div>
      </div>
      <div class="lt-titles"><div class="lt-tnum">${h.titleCount}</div><div class="lt-tlab">NFL titles</div></div>
    </div>
    <div class="lt-body">
      <div class="lt-grid">
        <div><div class="lt-k">All-time regular season</div><div class="lt-v">${all.w}-${all.l}${all.t ? `-${all.t}` : ''}</div><div class="lt-sub">${all.gp} games · ${(wp * 100).toFixed(1)}%</div></div>
        <div><div class="lt-k">All-time playoffs</div><div class="lt-v">${po.w}-${po.l}</div><div class="lt-sub">${po.gp} games</div></div>
        <div><div class="lt-k">Retired numbers</div><div class="lt-v">${h.retiredNumbers.length}</div><div class="lt-sub">${esc(h.retiredNumbers.map((r) => `#${r.number}`).slice(0, 5).join(', ')) || 'None'}</div></div>
        <div><div class="lt-k">Hall of Famers</div><div class="lt-v">${h.hallOfFamers.length}</div><div class="lt-sub">in Canton</div></div>
      </div>
      ${h.original ? `<div class="lt-line"><span class="eyebrow">Original identity</span> ${esc(h.original)}</div>` : ''}
      ${h.names?.length ? `<div class="lt-line"><span class="eyebrow">Names & cities</span>${h.names.map((n) => `<span class="lt-hist">${esc(n)}</span>`).join('')}</div>` : ''}
      ${h.stadiums?.length ? `<div class="lt-line"><span class="eyebrow">Stadiums</span>${h.stadiums.map((n) => `<span class="lt-hist">${esc(n)}</span>`).join('')}</div>` : ''}
      ${h.titles.length ? `<div class="lt-line"><span class="eyebrow">Championships</span>${h.titles.map((c) => `<span class="lt-chip">${esc(String(c.year))} · ${esc(c.title ?? 'Champion')}</span>`).join('')}</div>` : ''}
      ${h.retiredNumbers.length ? `<div class="lt-line"><span class="eyebrow">Retired numbers</span>${h.retiredNumbers.map((r) => `<span class="lt-chip">#${r.number} ${esc(r.playerName)}</span>`).join('')}</div>` : ''}
    </div>
  </div>`;
}

/* ============================================================
   RETIRED NUMBERS
   ============================================================ */

function retiredView(league, list) {
  const query = store.ui.legacyQuery ?? '';
  const q = String(query).trim().toLowerCase();
  const items = list.filter((r) => !q || [r.teamName, r.teamAbbr, r.playerName, r.years, r.reason].filter(Boolean).join(' ').toLowerCase().includes(q));
  const real = list.filter((r) => r.era === 'real').length;
  return `
  <div class="legacy-toolbar">
    <div><div class="eyebrow">Retired Jersey Numbers</div><h2>Hanging in the rafters</h2></div>
    <input class="input legacy-search" type="search" value="${esc(query)}" placeholder="Search team, player or number…" data-action="legacy-search" aria-label="Search retired numbers">
  </div>
  <div class="legacy-count" data-legacy-count>${items.length} of ${list.length} retired numbers · ${real} real · ${list.length - real} franchise era</div>
  ${items.length ? `<div class="legacy-retired-grid">
    ${items.map((r) => `<div class="card pad legacy-retired-card" data-search="${esc([r.teamName, r.teamAbbr, r.playerName, r.years, r.reason].join(' ').toLowerCase())}">
      <div class="row between" style="gap:8px">
        <div class="lr-number">${esc(String(r.number))}</div>
        <div class="lr-body"><h3 class="lr-name">${esc(r.playerName)}</h3><div class="lr-team">${teamChip(league, r.teamId, r.teamName)}</div></div>
      </div>
      <div class="lr-meta">${esc(r.pos ?? '')}${r.years ? ` · ${esc(r.years)}` : ''}${r.yearRetired ? ` · Retired ${r.yearRetired}` : ''}</div>
      <div class="lr-note">${esc(r.reason ?? '')}</div>
      <div class="lh-foot">${ERA(r.era)}</div>
    </div>`).join('')}
  </div>` : `<div class="card">${emptyState('No retired numbers match', 'Try another team or player.', 'shirt')}</div>`}`;
}

/* ============================================================
   ALL-PRO & PRO BOWL
   ============================================================ */

function allProView(league) {
  const history = league.history ?? {};
  const allPro = (history.allPro ?? []).slice().reverse();
  const proBowls = history.proBowls ?? [];
  const decades = history.allDecade ?? [];
  const hundred = history.nfl100 ?? [];
  if (!allPro.length && !proBowls.length && !decades.length && !hundred.length) {
    return `<div class="legacy-toolbar"><div><div class="eyebrow">All-Pro & Pro Bowl</div><h2>Honor rolls</h2></div></div>
      <div class="card">${emptyState('No honors recorded yet', 'All-Pro teams, Pro Bowl selections and All-Decade teams are added as seasons finish.', 'star')}</div>`;
  }
  return `
  <div class="legacy-toolbar">
    <div><div class="eyebrow">All-Pro & Pro Bowl</div><h2>Honor rolls, real and franchise eras</h2></div>
  </div>
  ${hundred.length ? `${sectionHead('NFL 100th Anniversary All-Time Team')}<div class="legacy-grid">${hundred.map((p) => `<div class="card pad legacy-honor">${esc(p.name ?? p)} <span class="dim">${esc(p.pos ?? '')}</span></div>`).join('')}</div>` : ''}
  ${decades.length ? `${sectionHead('All-Decade Teams')}<div class="legacy-grid">${decades.map((p) => `<div class="card pad legacy-honor">${esc(p.name ?? p)} <span class="dim">${esc(p.pos ?? '')}${p.decade ? ` · ${esc(p.decade)}` : ''}</span></div>`).join('')}</div>` : ''}
  ${allPro.length ? `${sectionHead('All-Pro Teams')}<div class="legacy-honor-list">${allPro.slice(0, 12).map((y) => `<div class="card pad legacy-allpro-year"><div class="eyebrow accent">${esc(String(y.year ?? '—'))} · All-Pro</div>${Object.entries(y.team ?? {}).map(([pos, list]) => `<div class="la-row"><span class="la-pos">${esc(pos)}</span>${(list ?? []).map((p) => `<span class="lt-chip">${esc(p.name ?? '—')}</span>`).join('')}</div>`).join('')}</div>`).join('')}</div>` : ''}
  ${proBowls.length ? `${sectionHead('Pro Bowl Selections')}<div class="legacy-honor-list">${proBowls.slice(0, 12).map((y) => `<div class="card pad legacy-allpro-year"><div class="eyebrow accent">${esc(String(y.year ?? '—'))} · Pro Bowl</div>${(y.players ?? y.selections ?? y.team ?? []).map((p) => `<span class="lt-chip">${esc(p.name ?? p.playerName ?? String(p))}</span>`).join('')}</div>`).join('')}</div>` : ''}`;
}

/* ============================================================
   LEGENDS
   ============================================================ */

function legendsView(league) {
  const list = legendProfiles(league);
  return `
  <div class="legacy-toolbar">
    <div><div class="eyebrow">Legendary Players</div><h2>The names that built the game</h2></div>
    <span class="small muted">${list.length} profiles · real legends first, franchise legends join them</span>
  </div>
  <div class="legacy-legend-grid">
    ${list.map((p) => `<div class="card pad legacy-legend-card">
      <div class="row between" style="gap:8px">
        <div><div class="eyebrow accent">${p.era === 'real' ? 'Hall of Fame' : 'Franchise Hall of Fame'}${p.hallOfFame ? ` · Class of ${p.hallOfFame}` : ''}</div><h3 class="ll-name">${esc(p.name)}</h3></div>
        <span class="pos-badge">${esc(p.pos ?? '—')}</span>
      </div>
      <div class="ll-teams">${esc((p.teams ?? []).map((x) => league.teams?.[x]?.abbr ?? x).join(', '))}${p.years ? ` · ${esc(p.years)}` : ''}</div>
      <div class="ll-summary">${esc(p.summary ?? '')}</div>
      ${p.career ? `<div class="ll-stats">${Object.entries(p.career).filter(([, v]) => typeof v === 'number' && v > 0).slice(0, 6).map(([k, v]) => `<span class="lt-chip">${esc(statLabel(k))} ${fmtNum(v)}</span>`).join('')}</div>` : ''}
      ${(p.links ?? []).map((l) => `<div class="lr-note">${icon('trophy')} ${esc(l.note ?? '')}</div>`).join('')}
    </div>`).join('')}
  </div>`;
}

function legacyScoreView(league) {
  const list = legacyLeaders(league, 50);
  const active = list.filter((x) => x.active).length;
  return `
  <div class="legacy-toolbar">
    <div><div class="eyebrow">Legacy Score</div><h2>Career value, position-aware</h2></div>
    <span class="small muted">${list.length} profiles · ${active} active · Hall of Famers included</span>
  </div>
  <div class="legacy-count">Every position is measured against what that position does. The score is a comparison tool, not the only test for the Hall of Fame.</div>
  ${list.length ? `<div class="legacy-record-grid">
    ${list.map((r, i) => `<div class="card pad legacy-record-card">
      <div class="row between wrap" style="gap:8px">
        <div>
          <div class="eyebrow accent">${i + 1}. ${esc(r.name)}</div>
          <h3 class="lr-value">${fmtNum(r.score)}</h3>
          <div class="small muted">${esc(r.pos ?? '')}${r.teamId && league.teams?.[r.teamId] ? ` · ${esc(league.teams[r.teamId].abbr)}` : ''}${r.active ? ' · Active' : r.hof ? ' · Hall of Fame' : ''}</div>
        </div>
        <span class="pos-badge">${esc(r.pos ?? '—')}</span>
      </div>
      ${r.breakdown ? `<div class="ll-stats" style="margin-top:8px">
        ${['production', 'longevity', 'honors', 'championships', 'records', 'hallOfFame']
          .map((k) => `<span class="lt-chip">${esc(legacyPartLabel(k))} ${fmtNum(r.breakdown[k] ?? 0)}</span>`).join('')}
      </div>` : ''}
    </div>`).join('')}
  </div>` : `<div class="card">${emptyState('No legacy scores yet', 'Play a season and the profiles take shape.', 'sparkle')}</div>`}`;
}

function legacyPartLabel(k) {
  return {
    production: 'Production', longevity: 'Longevity', honors: 'Honors',
    championships: 'Titles', records: 'Records', hallOfFame: 'Hall of Fame',
  }[k] ?? k;
}

function statLabel(k) {
  return {
    passYds: 'Pass Yds', passTD: 'Pass TD', passCmp: 'Completions', passAtt: 'Attempts',
    rushYds: 'Rush Yds', rushTD: 'Rush TD', rushAtt: 'Carries', rec: 'Rec',
    recYds: 'Rec Yds', recTD: 'Rec TD', defSacks: 'Sacks', ints: 'INT',
    tackles: 'Tackles', points: 'Points', fgMade: 'FG', proBowls: 'Pro Bowls',
    allPro: 'All-Pro', titles: 'Titles', mvp: 'MVP', sbMvp: 'SB MVP',
  }[k] ?? k;
}

/* ============================================================
   COACHES & DYNASTIES
   ============================================================ */

function dynastiesOf(league, champs) {
  const byTeam = new Map();
  for (const c of champs) {
    if (!c?.teamId || c.kind !== 'SB') continue;
    const year = Number(c.year) || 0;
    if (!byTeam.has(c.teamId)) byTeam.set(c.teamId, []);
    byTeam.get(c.teamId).push(year);
  }
  const out = [];
  for (const [teamId, years] of byTeam) {
    const uniq = [...new Set(years)].sort((a, b) => a - b);
    const best = { count: 0, from: 0, to: 0 };
    for (const start of uniq) {
      const inSpan = uniq.filter((y) => y >= start && y <= start + 9);
      if (inSpan.length > best.count) best.count = inSpan.length, best.from = start, best.to = inSpan[inSpan.length - 1];
    }
    if (best.count >= 3) out.push({ teamId, ...best });
  }
  return out.sort((a, b) => b.count - a.count || b.to - a.to);
}

function dynastiesView(league, champs) {
  const list = dynastiesOf(league, champs);
  const coaches = league.teamOrder.map((id) => league.teams[id]).filter((t) => t?.coaches?.HC);
  return `
  <div class="legacy-toolbar">
    <div><div class="eyebrow">Coaches & Dynasties</div><h2>The eras that defined the league</h2></div>
  </div>
  ${list.length ? `${sectionHead('Dynasties')}<div class="legacy-grid">${list.map((d) => {
    const t = league.teams[d.teamId];
    return `<div class="card pad legacy-dynasty-card">${t ? teamLogo(t, 'sm') : ''}<div><div class="eyebrow accent">${d.count} championships in ten years</div><h3>${esc(t?.fullName ?? d.teamId)}</h3><div class="small muted">${d.from}–${d.to} · Super Bowl era</div></div></div>`;
  }).join('')}</div>` : ''}
  ${sectionHead('Head coaches')}
  <div class="legacy-grid">
    ${coaches.map((t) => {
      const c = t.coaches.HC;
      const career = c.career ?? {};
      return `<div class="card pad legacy-coach-card">
        ${teamLogo(t, 'xs')}
        <div><div class="eyebrow accent">${esc(t.abbr)} head coach</div><h3>${esc(c.firstName)} ${esc(c.lastName)}</h3>
        <div class="small muted">${esc(t.fullName)} · ${esc(c.personality ?? 'Analyst')} · ${esc((c.overall ?? 60).toFixed(0))} overall</div>
        <div class="lt-grid" style="margin-top:8px"><div><div class="lt-k">Career record</div><div class="lt-v">${career.wins ?? 0}-${career.losses ?? 0}</div></div><div><div class="lt-k">Titles</div><div class="lt-v">${career.titles ?? 0}</div></div></div>
        </div>
      </div>`;
    }).join('')}
  </div>
  <p class="tiny dim" style="margin-top:9px">Head coaches and owners enter the Hall of Fame after ${HOF_RULES.waitingYears}-year waits; the Hall of Fame calls are made when a career meets the league's standards.</p>`;
}

/* ============================================================
   TIMELINE
   ============================================================ */

function timelineView(league, list) {
  return `
  <div class="legacy-toolbar">
    <div><div class="eyebrow">Historical Timeline</div><h2>More than a century of professional football</h2></div>
    <span class="small muted">${list.length} milestones · real and franchise eras</span>
  </div>
  <div class="legacy-timeline">
    ${list.map((e) => `<div class="card legacy-timeline-item">
      <div class="ltl-year">${esc(String(e.year ?? ''))}${e.date ? `<small>${esc(String(e.date).slice(5))}</small>` : ''}</div>
      <div class="ltl-body"><div class="row between wrap" style="gap:7px"><h3>${esc(e.title ?? 'Milestone')}</h3>${ERA(e.era)}</div><p>${esc(e.text ?? '')}</p></div>
    </div>`).join('')}
  </div>`;
}

/* ============================================================
   BIND
   ============================================================ */

export function bindLegacy(root) {
  root.querySelectorAll('[data-action="legacy-tab"]').forEach((b) =>
    b.addEventListener('click', () => {
      store.ui.legacyQuery = '';
      store.setUI('legacyTab', b.dataset.tab);
    }));

  const yearSel = root.querySelector('[data-action="legacy-award-year"]');
  if (yearSel) yearSel.addEventListener('change', () => store.setUI('legacyAwardYear', Number(yearSel.value)));

  const catSel = root.querySelector('[data-action="legacy-record-cat"]');
  if (catSel) catSel.addEventListener('change', () => store.setUI('legacyRecordCat', catSel.value));

  const teamSel = root.querySelector('[data-action="legacy-team-filter"]');
  if (teamSel) teamSel.addEventListener('change', () => store.setUI('legacyTeam', teamSel.value === 'ALL' ? null : teamSel.value));

  root.querySelectorAll('[data-action="legacy-team-clear"]').forEach((b) =>
    b.addEventListener('click', () => store.setUI('legacyTeam', null)));

  const search = root.querySelector('[data-action="legacy-search"]');
  if (search) {
    search.addEventListener('input', () => {
      const q = search.value.trim().toLowerCase();
      store.ui.legacyQuery = search.value;
      let visible = 0;
      root.querySelectorAll('[data-search]').forEach((el) => {
        const show = !q || (el.dataset.search ?? '').includes(q);
        el.style.display = show ? '' : 'none';
        if (show) visible++;
      });
      const count = root.querySelector('[data-legacy-count]');
      if (count) count.textContent = `${visible} matching “${search.value}”`;
    });
  }
}
