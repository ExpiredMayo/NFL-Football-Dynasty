/* ============================================================
   screen-history.js — history, awards, hall of fame, news, calendar
   ============================================================ */

import { esc, raw, recordStr, money, clamp, round, ordinal, sortBy, avg } from '../core/util.js';
import { icon } from '../ui/icons.js';
import {
  teamLogo, rating, posBadge, sectionHead, emptyState, chip, meter, statTile, titleCount,
  positionFilter, matchPos, playerAvatar,
} from '../ui/widgets.js';
import { store } from '../ui/store.js';
import { openModal, closeModal } from '../ui/shell.js';
import { CONFERENCES, DIVISIONS } from '../data/teams.js';
import { teamNews, headlines } from '../systems/news.js';
import { AWARDS } from '../systems/awards.js';
import { leagueStandings, findPlayer } from '../core/league.js';
import { capForSeason } from '../core/contracts.js';
import { nextGameFor } from './screen-dashboard.js';
import { PHASES } from '../core/league.js';
import { PRESEASON_WEEKS, preseasonWeekFor } from '../systems/schedule.js';
import { awardRaceBlock, retirementBlock, hofClassBlock } from './screen-spotlight.js';

/* ============================================================
   SEASON HISTORY
   ============================================================ */

export function historyScreen() {
  const league = store.league;
  if (!league) return emptyState('No franchise', 'Start a franchise to build history.');
  const team = store.myTeam;
  const seasons = league.history?.seasons ?? [];

  return `
  <div class="screen">
    <div class="eyebrow accent">History</div>
    <h1 class="page-title" style="margin-bottom:12px">Franchise History</h1>

    <div class="title-banner" style="margin-bottom:12px">
      ${icon('trophy')}
      <div>
        <div style="font-size:14px;font-weight:830">${titleCount(team)} Championship${titleCount(team) === 1 ? '' : 's'}</div>
        <div class="small muted">${(team.history?.titles?.length ?? 0) ? `Most recent: ${Math.max(...team.history.titles)}` : (team.history?.legacyTitles ? 'Won before your time in charge' : 'Still chasing the first one')}</div>
      </div>
    </div>

    <div class="grid g3" style="margin-bottom:12px">
      ${statTile('Seasons', String(team.history?.seasons ?? 0), '')}
      ${statTile('Playoffs', String(team.history?.playoffApps ?? 0), 'Appearances')}
      ${statTile('Record', recordStr(team.record.w, team.record.l, team.record.t), 'This season')}
    </div>

    ${sectionHead('Season by Season')}
    <div class="card" style="margin-bottom:12px">
      ${seasons.length ? seasons.slice().reverse().map((s) => {
        const rec = s.standings?.[team.conf]?.find((x) => x.teamId === team.id);
        const champ = s.champion === team.id;
        return `<div class="season-row">
          <span class="sr-yr">${s.year}</span>
          <span class="sr-rec">${rec ? `${rec.w}-${rec.l}${rec.t ? `-${rec.t}` : ''}` : '—'}</span>
          <span class="sr-res">${champ ? 'Champions' : s.champion ? `Champion: ${esc(league.teams[s.champion]?.abbr ?? '')}` : 'Missed playoffs'}</span>
          ${champ ? `<span class="chip gold">${icon('trophy')}</span>` : ''}
        </div>`;
      }).join('') : `<div class="empty" style="padding:26px">${icon('clock')}<div class="e-title">No completed seasons</div><div class="e-sub">History builds as you play through seasons.</div></div>`}
    </div>

    ${sectionHead('League Champions')}
    <div class="card">
      ${(league.history?.champions ?? []).length ? league.history.champions.slice().reverse().map((c) => {
        const t = league.teams[c.teamId];
        return `<div class="list-row">
          <span class="mono" style="font-weight:800;color:var(--gold);flex:0 0 44px">${c.year}</span>
          <span class="lr-main">
            <span class="lr-title" style="display:flex;align-items:center;gap:7px">
              ${t ? teamLogo(t, 'xs') : ''} ${esc(t?.fullName ?? c.teamName)}
            </span>
            <span class="lr-sub">${c.score ? `${c.score.awayScore}-${c.score.homeScore}` : ''}${c.mvp ? ` · MVP ${esc(c.mvp.name ?? '')}` : ''}</span>
          </span>
        </div>`;
      }).join('') : `<div class="empty" style="padding:24px">${icon('trophy')}<div class="e-sub">No champions crowned yet.</div></div>`}
    </div>
  </div>`;
}

/* ============================================================
   AWARDS
   ============================================================ */

export function awardsScreen() {
  const league = store.league;
  if (!league) return emptyState('No franchise');
  const years = (league.history?.awards ?? []).slice().reverse();
  const latest = years[0];
  const raceOpen = (league.week ?? 0) >= 10 || ['playoffs', 'awards', 'offseason'].includes(league.phase);

  return `
  <div class="screen wide">
    <div class="eyebrow accent">History</div>
    <h1 class="page-title" style="margin-bottom:12px">Awards</h1>

    ${raceOpen ? awardRaceBlock(league) : ''}

    ${latest ? `
      ${sectionHead(`${latest.year} Awards`)}
      <div class="grid g2" style="margin-bottom:14px">
        ${latest.awards.map((a) => {
          const t = league.teams[a.teamId];
          return `<div class="award-card">
            <div class="aw-l">${esc(awardLabel(a.id))}</div>
            <div class="aw-n" style="display:flex;align-items:center;gap:7px">
              ${t ? teamLogo(t, 'xs') : ''} ${esc(a.playerName)}
            </div>
            <div class="aw-t">${esc(a.pos ?? '')}${a.stats ? ` · ${esc(a.stats)}` : ''}</div>
          </div>`;
        }).join('')}
      </div>` : `<div class="card">${emptyState('No awards yet', 'Awards are handed out when a season ends.', 'medal')}</div>`}

    ${years.length > 1 ? `
      ${sectionHead('Past Ceremonies')}
      <div class="card">
        ${years.slice(1).map((y) => `
          <div class="season-row" data-action="awards-year" data-year="${y.year}">
            <span class="sr-yr">${y.year}</span>
            <span class="sr-rec">${y.awards.length}</span>
            <span class="sr-res">${esc(y.awards.find((a) => a.id === 'MVP')?.playerName ?? '')}</span>
            <span class="chip plain">MVP</span>
          </div>`).join('')}
      </div>` : ''}

    ${sectionHead('All-Pro Team')}
    <div class="card">
      ${(league.history?.allPro ?? []).length ? allProBlock(league, league.history.allPro[league.history.allPro.length - 1]) : `<div class="empty" style="padding:22px">${icon('medal')}<div class="e-sub">All-Pro teams are named at the end of each season.</div></div>`}
    </div>

    ${retirementBlock(league)}
    ${hofClassBlock(league)}
  </div>`;
}

function allProBlock(league, entry) {
  if (!entry) return '';
  const rows = [];
  for (const [pos, list] of Object.entries(entry.team ?? {})) {
    for (const x of list) rows.push({ pos, ...x });
  }
  return `<div class="card-head"><h3>${entry.year} All-Pro</h3><span class="chip gold">${rows.length} players</span></div>
    <div style="padding:12px" class="grid g-auto" style="gap:7px">
      ${rows.map((r) => `
        <div class="tile" style="padding:9px">
          <div class="row between">${posBadge(r.pos)}<span class="chip plain" style="font-size:9px">${esc(league.teams[r.teamId]?.abbr ?? '')}</span></div>
          <div style="font-size:11.5px;font-weight:700;margin-top:5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(r.name)}</div>
        </div>`).join('')}
    </div>`;
}

function awardLabel(id) {
  return AWARDS.find((a) => a.id === id)?.label ?? id;
}

export function bindAwards(root) {
  root.querySelectorAll('[data-action="awards-year"]').forEach((b) =>
    b.addEventListener('click', () => {
      const y = Number(b.dataset.year);
      const entry = (store.league.history?.awards ?? []).find((x) => x.year === y);
      if (!entry) return;
      openModal({
        title: `${y} Awards`,
        body: entry.awards.map((a) => `
          <div class="fin-row">
            <span class="fr-l">${esc(awardLabel(a.id))}</span>
            <span class="fr-v" style="font-family:var(--sans)">${esc(a.playerName)} <span class="dim tiny">${esc(a.pos ?? '')}</span></span>
          </div>`).join(''),
        actions: [{ label: 'Close', cls: 'ghost' }],
      });
    }));
}

/* ============================================================
   HALL OF FAME
   ============================================================ */

export function hallOfFameScreen() {
  const league = store.league;
  if (!league) return emptyState('No franchise');
  const pos = store.ui.hofPos ?? 'ALL';
  const hof = (league.history?.hallOfFame ?? [])
    .filter((h) => matchPos(h.pos, pos))
    .sort((a, b) => (a.deferred ? 1 : 0) - (b.deferred ? 1 : 0) || b.score - a.score);

  return `
  <div class="screen">
    <div class="eyebrow accent">History</div>
    <h1 class="page-title" style="margin-bottom:12px">Hall of Fame</h1>

    <div class="row between wrap" style="gap:8px;margin-bottom:12px">
      ${positionFilter(pos, 'hof-pos')}
      <span class="small muted">${hof.length} inductee${hof.length === 1 ? '' : 's'}</span>
    </div>

    ${hof.length ? `
      <div class="grid g2">
        ${hof.map((h) => `
          <div class="hof-card">
            <div class="row between">
              <div>
                <div class="hof-name">${esc(h.name)}</div>
                <div class="hof-meta">${esc(h.pos)} · ${h.seasons} seasons${h.years ? ` · ${esc(h.years)}` : ''}</div>
              </div>
              ${h.deferred ? `<span class="chip warn">Eligible ${h.inductedYear}</span>` : `<span class="chip gold">${icon('crown')} Inducted</span>`}
            </div>
            <div class="hof-line">
              ${h.proBowls ? `${h.proBowls}× Pro Bowl` : ''}${h.allPro ? ` · ${h.allPro}× All-Pro` : ''}${h.titles ? ` · ${h.titles}× Champion` : ''}
            </div>
            ${h.totals ? `<div class="hof-line" style="color:var(--muted)">
              ${Object.entries(h.totals).filter(([, v]) => v > 0).slice(0, 4).map(([k, v]) => `${labelStat(k)} ${v}`).join(' · ')}
            </div>` : ''}
          </div>`).join('')}
      </div>` : `<div class="card">${emptyState('No inductees yet',
        pos === 'ALL' ? 'Legends are enshrined after they retire and their careers are evaluated.' : 'Nobody at this position has been enshrined.',
        'crown')}</div>`}
  </div>`;
}

export function bindHallOfFame(root) {
  const filter = root.querySelector('[data-action="hof-pos"]');
  if (filter) filter.addEventListener('change', () => store.setUI('hofPos', filter.value));
}

function labelStat(k) {
  return {
    passYds: 'Pass Yds', passTD: 'Pass TD', rushYds: 'Rush Yds', rushTD: 'Rush TD',
    recYds: 'Rec Yds', recTD: 'Rec TD', tackles: 'Tkl', defSacks: 'Sck', ints: 'INT',
    fgMade: 'FG', games: 'G',
  }[k] ?? k;
}

/* ============================================================
   NEWS
   ============================================================ */

export function newsScreen() {
  const league = store.league;
  if (!league) return emptyState('No franchise');
  const filter = store.ui.newsFilter ?? 'all';
  let items = league.news ?? [];
  if (filter === 'team') items = items.filter((n) => n.teamId === league.playerTeamId);
  if (filter === 'league') items = items.filter((n) => n.teamId !== league.playerTeamId);

  return `
  <div class="screen">
    <div class="eyebrow accent">Franchise</div>
    <h1 class="page-title" style="margin-bottom:12px">News</h1>

    <div class="segmented" style="margin-bottom:12px">
      ${[['all', 'All'], ['team', 'My Team'], ['league', 'Around the League']]
        .map(([k, l]) => `<button class="${filter === k ? 'active' : ''}" data-action="news-filter" data-filter="${k}">${l}</button>`).join('')}
    </div>

    <div class="card">
      ${items.length ? items.slice(0, 120).map((n) => newsItemRow(league, n)).join('')
        : emptyState('No stories yet', 'News is generated from league events.', 'news')}
    </div>
  </div>`;
}

function newsItemRow(league, n) {
  const iconName = {
    game: 'ball', injury: 'heart', signing: 'handshake', trade: 'swap',
    draft: 'star', award: 'medal', champion: 'trophy', coach: 'clipboard',
    retirement: 'clock', streak: 'flame', release: 'trash', milestone: 'sparkle',
    league: 'news', honor: 'medal', hof: 'crown',
  }[n.type] ?? 'news';
  const team = n.teamId ? league.teams[n.teamId] : null;
  const found = n.playerId ? findPlayer(league, n.playerId) : null;
  return `<div class="news-item">
    <span class="ni-ico">${icon(iconName)}</span>
    <div class="ni-body">
      <div class="ni-head" style="display:flex;align-items:center;gap:7px">
        ${found?.player ? playerAvatar(found.player, found.team ?? team, 'xs') : ''}
        <span>${esc(n.headline)}</span>
      </div>
      ${n.body ? `<div class="ni-text">${esc(n.body)}</div>` : ''}
      <div class="ni-meta">
        ${team ? `<span class="chip plain" style="font-size:9px">${esc(team.abbr)}</span> ` : ''}
        ${esc(n.season ?? '')}${n.week ? ` · Week ${n.week}` : ''}${n.priority >= 3 ? ' · Breaking' : ''}
      </div>
    </div>
  </div>`;
}

export function bindNews(root) {
  root.querySelectorAll('[data-action="news-filter"]').forEach((b) =>
    b.addEventListener('click', () => store.setUI('newsFilter', b.dataset.filter)));
}

/* ============================================================
   CALENDAR
   ============================================================ */

export function calendarScreen() {
  const league = store.league;
  const team = store.myTeam;
  if (!league || !team) return emptyState('No franchise');

  const next = nextGameFor(league, team.id);
  const schedule = league.schedule.filter((g) => g.home === team.id || g.away === team.id).sort((a, b) => a.week - b.week);
  const phase = league.phase;

  const events = [];
  if (phase === 'preseason') {
    const pw = preseasonWeekFor(league);
    events.push({ title: `Preseason Week ${pw}`, sub: `${PRESEASON_WEEKS} exhibition games before the opener`, icon: 'calendar', next: true });
    events.push({ title: 'Regular season opens', sub: 'Week 1', icon: 'play' });
  }
  if (phase === 'regular') {
    events.push({ title: `Week ${league.week} games`, sub: 'Current week', icon: 'calendar', next: true });
    if (league.week < 9) events.push({ title: 'Trade deadline', sub: 'After Week 9', icon: 'swap' });
    if (league.week < 18) events.push({ title: 'Regular season ends', sub: 'Week 18', icon: 'clock' });
  }
  if (phase === 'regular' || phase === 'playoffs') events.push({ title: 'Playoffs begin', sub: 'Wild Card weekend', icon: 'trophy' });
  if (phase === 'offseason') events.push({ title: 'Scouting Combine', sub: 'Offseason', icon: 'search', next: true });
  if (phase === 'combine') events.push({ title: 'Scouting Combine', sub: 'Workouts and testing', icon: 'search', next: true });
  if (phase === 'combine' || phase === 'freeagency') events.push({ title: 'Free agency opens', sub: 'Offseason', icon: 'handshake', next: phase === 'freeagency' });
  if (phase === 'freeagency' || phase === 'prodays') events.push({ title: 'Pro days', sub: 'Before the draft', icon: 'clock', next: phase === 'prodays' });
  if (phase === 'prodays' || phase === 'draft') events.push({ title: `${league.seasonYear + 1} Draft`, sub: 'Seven rounds', icon: 'star', next: phase === 'draft' });
  if (phase === 'draft' || phase === 'trainingcamp') events.push({ title: 'Training camp', sub: 'Player development', icon: 'refresh', next: phase === 'trainingcamp' });
  if (phase === 'trainingcamp') events.push({ title: 'Preseason', sub: `${PRESEASON_WEEKS} exhibition games`, icon: 'calendar' });

  return `
  <div class="screen">
    <div class="eyebrow accent">Franchise</div>
    <h1 class="page-title" style="margin-bottom:4px">Calendar</h1>
    <div class="page-sub" style="margin-bottom:12px">${esc(league.seasonYear)} season · ${esc(phaseLabel(phase))}</div>

    <div class="card" style="margin-bottom:12px">
      <div class="card-head"><h3>Upcoming Events</h3></div>
      ${events.map((e) => `
        <div class="cal-item ${e.next ? 'next' : ''}">
          <span class="ni-ico" style="width:30px;height:30px;border-radius:8px;display:grid;place-items:center;background:rgba(255,255,255,.05);border:1px solid var(--line)">${icon(e.icon)}</span>
          <span class="ci-body">
            <span class="ci-title">${esc(e.title)}</span>
            <span class="ci-sub">${esc(e.sub)}</span>
          </span>
          ${e.next ? `<span class="chip info">Now</span>` : ''}
        </div>`).join('')}
    </div>

    ${sectionHead('Your Schedule')}
    <div class="card">
      ${schedule.map((g) => {
        const home = league.teams[g.home], away = league.teams[g.away];
        const isHome = g.home === team.id;
        const opp = isHome ? away : home;
        const isNext = next && next.week === g.week && (next.home === g.home && next.away === g.away);
        return `<div class="cal-item ${g.completed ? 'done' : isNext ? 'next' : ''}"
          ${g.completed ? `data-action="boxscore" data-week="${g.week}" data-home="${g.home}" data-away="${g.away}" style="cursor:pointer"` : ''}>
          <span class="ci-week">${g.preseason ? `PS${g.preseasonWeek ?? Math.max(1, g.week + PRESEASON_WEEKS + 1)}` : `W${g.week}`}</span>
          <span class="ci-body">
            <span class="ci-title" style="display:flex;align-items:center;gap:6px">
              ${teamLogo(opp, 'xs')} ${esc(isHome ? 'vs' : '@')} ${esc(opp.fullName)}
            </span>
            <span class="ci-sub">${isHome ? 'Home' : 'Away'} · ${esc(g.playoff ? (g.round ?? 'Playoff') : g.preseason ? 'Preseason' : `${league.seasonYear}`)}</span>
          </span>
          <span class="ci-result">${g.result ? `${g.result.homeScore}-${g.result.awayScore}` : isNext ? `<span class="chip info">Next</span>` : ''}</span>
        </div>`;
      }).join('')}
    </div>
  </div>`;
}

function phaseLabel(p) {
  return {
    preseason: 'Preseason', regular: 'Regular Season', playoffs: 'Playoffs',
    awards: 'Season Review', offseason: 'Offseason', combine: 'Scouting Combine', freeagency: 'Free Agency',
    prodays: 'Pro Days', draft: 'Draft', trainingcamp: 'Training Camp',
  }[p] ?? p;
}

export function bindCalendar() {}

/* ============================================================
   MORE (mobile menu hub)
   ============================================================ */

export function moreScreen() {
  const league = store.league;
  if (!league) return emptyState('No franchise');
  const groups = [
    { title: 'ESPN', items: [['media', 'Network Home', 'news'], ['mediaPower', 'Power Rankings', 'chart'],
      ['mediaShow', 'SportsCenter Live', 'play'], ['press', 'Press Room', 'mic'], ['mediaInsiders', 'Insiders', 'user'], ['mediaArchive', 'Archive', 'search']] },
    { title: 'Team', items: [['roster', 'Roster', 'users'], ['depth', 'Depth Chart', 'list'],
      ['contracts', 'Contracts', 'doc'], ['coaches', 'Coaching Staff', 'clipboard'],
      ['strategy', 'Strategy', 'target'], ['injuries', 'Injuries', 'heart']] },
    { title: 'League', items: [['standings', 'Standings', 'chart'], ['schedule', 'Schedule', 'calendar'],
      ['playoffs', 'Playoffs', 'trophy'], ['teams', 'Organizations', 'shield'], ['stats', 'Statistics', 'grid']] },
    { title: 'Transactions', items: [['freeagency', 'Free Agency', 'handshake'], ['trades', 'Trades', 'swap']] },
    { title: 'Scouting & Draft', items: [['scouting', 'The Draft Room', 'search'], ['draft', 'Draft', 'star']] },
    { title: 'Organization', items: [['finances', 'Finances', 'money'], ['stadium', 'Stadium', 'stadium'],
      ['fans', 'Fan Base', 'flame']] },
    { title: 'History', items: [['nflhistory', 'NFL History', 'trophy'], ['history', 'Franchise History', 'clock'],
      ['awards', 'Awards', 'medal'], ['halloffame', 'Hall of Fame', 'crown'], ['calendar', 'Calendar', 'calendar']] },
  ];

  return `
  <div class="screen">
    <div class="eyebrow accent">Menu</div>
    <h1 class="page-title" style="margin-bottom:12px">More</h1>

    ${groups.map((g) => `
      <div style="margin-bottom:14px">
        ${sectionHead(g.title)}
        <div class="card">
          ${g.items.map(([id, label, ic]) => `
            <button class="list-row clickable" style="width:100%;text-align:left" data-action="go" data-screen="${id}">
              <span class="ni-ico" style="width:30px;height:30px;display:grid;place-items:center;background:rgba(255,255,255,.05);border:1px solid var(--line);border-radius:8px">${icon(ic)}</span>
              <span class="lr-main"><span class="lr-title">${esc(label)}</span></span>
              <span class="lr-end dim">${icon('right')}</span>
            </button>`).join('')}
        </div>
      </div>`).join('')}

    <div class="card" style="margin-top:8px">
      <button class="list-row clickable" style="width:100%;text-align:left" data-action="quick-save">
        <span class="ni-ico" style="width:30px;height:30px;display:grid;place-items:center;background:rgba(255,255,255,.05);border:1px solid var(--line);border-radius:8px">${icon('save')}</span>
        <span class="lr-main">
          <span class="lr-title">Save Game</span>
          <span class="lr-sub">${esc(store.lastSaveLabel)}</span>
        </span>
        <span class="lr-end dim">${icon('right')}</span>
      </button>
      <button class="list-row clickable" style="width:100%;text-align:left" data-action="go" data-screen="settings">
        <span class="ni-ico" style="width:30px;height:30px;display:grid;place-items:center;background:rgba(255,255,255,.05);border:1px solid var(--line);border-radius:8px">${icon('settings')}</span>
        <span class="lr-main"><span class="lr-title">Settings</span></span>
        <span class="lr-end dim">${icon('right')}</span>
      </button>
      <button class="list-row clickable" style="width:100%;text-align:left" data-action="exit-menu">
        <span class="ni-ico" style="width:30px;height:30px;display:grid;place-items:center;background:rgba(255,255,255,.05);border:1px solid var(--line);border-radius:8px">${icon('back')}</span>
        <span class="lr-main"><span class="lr-title">Return to Main Menu</span></span>
        <span class="lr-end dim">${icon('right')}</span>
      </button>
    </div>
  </div>`;
}

export function bindMore() {}
