/* ============================================================
   screen-dashboard.js — franchise home
   ============================================================
   The home page is one page: the next game, team stats, the
   division standings, the top story and the top interview.
   It is laid out to fit the screen, so nothing scrolls up or
   down — every panel sizes itself to the space it is given.
   ============================================================ */

import { esc, recordStr, ordinal } from '../core/util.js';
import { icon } from '../ui/icons.js';
import { teamLogo, emptyState, playerPhoto, devTraitBackground } from '../ui/widgets.js';
import { store } from '../ui/store.js';
import { leagueStandings } from '../core/league.js';
import { teamNews } from '../systems/news.js';
import { openPressEntries, archivePressEntries } from '../systems/press.js';
import { upgradeReadyPlayers, pendingUpgradeCount } from '../systems/development.js';
import { authorById, NETWORK, BRAND_LOGOS } from '../data/media.js';
import { stadiumPhoto } from '../data/teams.js';
import { kindMeta, typeMeta } from '../data/press.js';
import { openConfirm } from './shell.js';
import { homeHonorsBody, homePictureBody, homeAwardsBody } from './screen-spotlight.js';
import * as Spotlight from '../systems/spotlight.js';
import { PRESEASON_WEEKS, preseasonWeekFor, preseasonGameWeek } from '../systems/schedule.js';

/* ============================================================
   SCREEN
   ============================================================ */

export function dashboardScreen() {
  const league = store.league;
  const team = store.myTeam;
  if (!league || !team) return emptyState('No franchise', 'Start a new franchise from the main menu.');

  const table = leagueStandings(league);
  const div = table.divisions?.[team.conf]?.[team.div] ?? [];
  const divRank = Math.max(1, div.findIndex((t) => t.id === team.id) + 1);
  const next = homeGameFor(league, team.id);
  const last = lastGameFor(league, team.id);
  const story = topStoryFor(league, team);
  const interview = topInterviewFor(league);
  const upgradeReady = upgradeReadyPlayers(league, team.id);
  const upgradeCount = pendingUpgradeCount(league, team.id);
  const fantasyPending = !!(league.fantasyDraft && !league.fantasyDraft.complete);

  return `
  <div class="screen wide home-screen${upgradeCount || fantasyPending ? ' has-upgrade' : ''}">
    ${fantasyPending ? `<button class="home-upgrade-banner home-fantasy-banner" data-action="go" data-screen="fantasy">
      <span class="hub-ico">${icon('star')}</span>
      <span class="hub-body">
        <b>Fantasy Draft</b>
        <small>Round ${esc(String(league.fantasyDraft.round ?? 1))} · your pick is waiting</small>
      </span>
      <span class="hub-go">${icon('right')}</span>
    </button>` : ''}
    ${upgradeCount ? `<button class="home-upgrade-banner home-upgrade-cta" data-action="go" data-screen="upgrades">
      <span class="hub-ico">${icon('arrowUp')}</span>
      <span class="hub-body">
        <b>Upgrade Players</b>
        <small>${upgradeReady.length} player${upgradeReady.length === 1 ? '' : 's'} ready · ${upgradeCount} level${upgradeCount === 1 ? '' : 's'} to spend</small>
      </span>
      <span class="hub-go">${icon('right')}</span>
    </button>` : ''}
    <div class="home-grid">
      ${nextGameCard(league, team, next, last)}
      ${teamStatsCard(league, team, divRank)}
      ${standingsCard(league, team, div)}
      ${featureCard(league, team, story)}
      ${topInterviewCard(league, interview)}
    </div>
  </div>`;
}

/* ============================================================
   NEXT GAME
   ============================================================ */

function nextGameCard(league, team, next, last) {
  const fantasyPending = !!(league.fantasyDraft && !league.fantasyDraft.complete);
  const title = next ? 'Next Game' : last ? 'Last Result' : 'Next Game';
  const chip = next
    ? (next.preseason ? `Preseason ${next.preseasonWeek ?? preseasonWeekFor(league)}`
      : next.playoff ? esc(next.round ?? 'Playoffs') : (next.home === league.playerTeamId ? 'Home' : 'Away'))
    : last ? 'Final' : '';
  return `<div class="card home-card home-next">
    <div class="card-head">
      <h3>${title}</h3>
      ${chip ? `<span class="chip">${chip}</span>` : ''}
    </div>
    ${next ? nextHero(league, team, next)
      : last ? lastHero(league, team, last)
        : emptyHero(league, team)}
    <div class="hn-actions">${fantasyPending
      ? `<button class="btn primary hn-play" data-action="go" data-screen="fantasy">${icon('star')} Continue Fantasy Draft</button>`
      : (next ? gameActions(next) : phaseActions(league))}</div>
  </div>`;
}

function heroSide(t, myTeam, score = null) {
  return `<div class="hn-side${t.id === myTeam.id ? ' is-you' : ''}">
    <span class="hn-logo">${teamLogo(t, 'xl')}</span>
    <div class="hn-name">${esc(t.name)}</div>
    ${score == null ? '' : `<div class="hn-score">${esc(String(score))}</div>`}
    <div class="hn-rec">${esc(recordStr(t.record.w, t.record.l, t.record.t))}</div>
  </div>`;
}

function nextHero(league, team, game) {
  const home = league.teams[game.home];
  const away = league.teams[game.away];
  if (!home || !away) return emptyHero(league, team);
  const venue = home.stadium?.name ?? 'Stadium';
  return `<div class="hn-hero" style="--hc:${esc(home.colors?.primary ?? '#1d4ed8')};--ha:${esc(away.colors?.primary ?? '#b91c1c')}">
    ${heroSide(home, team)}
    <div class="hn-mid">
      <div class="hn-week">${game.playoff ? esc(game.round ?? 'Playoffs') : game.preseason ? `Preseason Week ${game.preseasonWeek ?? preseasonWeekFor(league)}` : `Week ${esc(String(game.week))}`}</div>
      <div class="hn-vs">vs</div>
      <div class="hn-date">${esc(weekDate(league, game.week))}</div>
      <div class="hn-time">1:00 PM ET</div>
      <div class="hn-venue">${esc(venue)}</div>
    </div>
    ${heroSide(away, team)}
  </div>`;
}

function lastHero(league, team, game) {
  const r = game.result;
  const home = league.teams[game.home];
  const away = league.teams[game.away];
  if (!r || !home || !away) return emptyHero(league, team);
  const venue = home.stadium?.name ?? 'Stadium';
  return `<div class="hn-hero is-final" style="--hc:${esc(home.colors?.primary ?? '#1d4ed8')};--ha:${esc(away.colors?.primary ?? '#b91c1c')}">
    ${heroSide(home, team, r.homeScore ?? 0)}
    <div class="hn-mid">
      <div class="hn-week">${game.preseason ? `Preseason Week ${game.preseasonWeek ?? Math.max(1, game.week + 4)}` : `Week ${esc(String(game.week))}`}</div>
      <div class="hn-vs">final</div>
      <div class="hn-date">${esc(weekDate(league, game.week))}</div>
      <div class="hn-venue">${esc(venue)}</div>
    </div>
    ${heroSide(away, team, r.awayScore ?? 0)}
  </div>`;
}

function emptyHero(league, team) {
  return `<div class="hn-hero is-empty" style="--hc:${esc(team.colors?.primary ?? '#1d4ed8')};--ha:${esc(team.colors?.secondary ?? '#1d4ed8')}">
    <div class="hn-empty">
      ${icon('calendar')}
      <div class="hn-empty-t">${league.phase === 'playoffs' ? 'Your season is complete' : 'No game on the schedule'}</div>
      <div class="hn-empty-s">${esc(phaseText(league))}</div>
    </div>
  </div>`;
}

function gameActions(game) {
  const attrs = `data-week="${game.week}" data-home="${esc(game.home)}" data-away="${esc(game.away)}"${game.playoff ? ' data-playoff="1"' : ''}`;
  return `<button class="btn primary hn-play" data-action="play-game" ${attrs}>${icon('play')} Play Game</button>
    <button class="btn ghost hn-sim" data-action="sim-game" ${attrs} title="Simulate Game" aria-label="Simulate Game">${icon('fast')}</button>`;
}

function phaseActions(league) {
  const p = league.phase;
  if (p === 'preseason') {
    const pw = preseasonWeekFor(league);
    const hasPreseason = (league.schedule ?? []).some((g) => g.preseason);
    if (!hasPreseason) {
      return `<button class="btn primary hn-play" data-action="advance">${icon('play')} Start Season</button>`;
    }
    return `<button class="btn primary hn-play" data-action="advance">${icon('fast')} ${pw >= PRESEASON_WEEKS ? 'Finish Preseason' : `Simulate Preseason Week ${pw}`}</button>`;
  }
  if (p === 'regular') {
    return `<button class="btn primary hn-play" data-action="advance">${icon('fast')} Simulate to Next Week</button>
      <button class="btn ghost hn-sim" data-action="sim-weeks" data-count="4" title="Simulate Month" aria-label="Simulate Month">${icon('forward')}</button>
      <button class="btn ghost hn-sim" data-action="sim-year" title="Simulate Year" aria-label="Simulate Year">${icon('calendar')}</button>`;
  }
  if (p === 'playoffs') {
    return `<button class="btn primary hn-play" data-action="go" data-screen="playoffs">${icon('trophy')} View Playoffs</button>`;
  }
  if (p === 'awards') {
    return `<button class="btn primary hn-play" data-action="finish-season">${icon('medal')} Announce Awards</button>`;
  }
  if (p === 'offseason') {
    return `<button class="btn primary hn-play" data-action="start-offseason">${icon('forward')} Begin Offseason</button>`;
  }
  if (p === 'combine') {
    return `<button class="btn primary hn-play" data-action="run-combine">${icon('search')} Run Scouting Combine</button>
      <button class="btn ghost hn-sim" data-action="go" data-screen="scouting" title="Draft Room" aria-label="Draft Room">${icon('star')}</button>`;
  }
  if (p === 'freeagency') {
    return `<button class="btn primary hn-play" data-action="go" data-screen="freeagency">${icon('handshake')} Free Agency</button>
      <button class="btn ghost hn-sim" data-action="run-fa" title="Advance to Pro Days" aria-label="Advance to Pro Days">${icon('fast')}</button>`;
  }
  if (p === 'prodays') {
    return `<button class="btn primary hn-play" data-action="enter-draft">${icon('star')} Enter Draft</button>
      <button class="btn ghost hn-sim" data-action="go" data-screen="scouting" title="Draft Room" aria-label="Draft Room">${icon('search')}</button>`;
  }
  if (p === 'draft') {
    return `<button class="btn primary hn-play" data-action="go" data-screen="draft">${icon('star')} Go to Draft</button>
      ${league.draft ? '' : `<button class="btn ghost hn-sim" data-action="draft-begin" title="Begin Draft" aria-label="Begin Draft">${icon('play')}</button>`}`;
  }
  if (p === 'trainingcamp') {
    return `<button class="btn primary hn-play" data-action="run-camp">${icon('refresh')} Start New Season</button>`;
  }
  return '';
}

function phaseText(league) {
  const p = league.phase;
  if (p === 'preseason') return `Preseason Week ${preseasonWeekFor(league)} of ${PRESEASON_WEEKS}. Play or simulate your game, then advance the week.`;
  if (p === 'regular') return `Week ${league.week}: no game for your team this week.`;
  if (p === 'playoffs') return 'The postseason is underway.';
  if (p === 'awards') return 'The season is complete. Awards are ready to be announced.';
  if (p === 'offseason') return 'Proceed through retirements, contracts and coaching changes.';
  if (p === 'combine') return 'The Scouting Combine is next: run the workouts before free agency opens.';
  if (p === 'freeagency') return `${(league.freeAgents ?? []).length} free agents are available.`;
  if (p === 'prodays') return 'Pro days are complete. Finalize your board and enter the draft.';
  if (p === 'draft') return league.draft ? 'The draft is live.' : 'The draft class is ready to go on the clock.';
  if (p === 'trainingcamp') return 'Run training camp to develop players and begin the new season.';
  return '';
}

/** Week 1 is the first Sunday of September, and every week follows on Sunday. */
function weekDate(league, week) {
  const year = league.seasonYear ?? new Date().getFullYear();
  const sep1 = new Date(year, 8, 1);
  const firstSunday = 1 + ((7 - sep1.getDay()) % 7);
  const w = Number.isFinite(Number(week)) ? Number(week) : 1;
  const d = new Date(year, 8, firstSunday + (w - 1) * 7);
  return d.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });
}

/* ============================================================
   TEAM STATS
   ============================================================ */

const TEAM_STAT_ROWS = [
  ['Points Per Game', 'ppg', false],
  ['Total Yards Per Game', 'totalYds', false],
  ['Pass Yards Per Game', 'passYds', false],
  ['Rush Yards Per Game', 'rushYds', false],
  ['Points Allowed Per Game', 'pa', true],
];

function teamStatValue(t, key) {
  const s = t?.seasonStats ?? {};
  const g = s.games ?? 0;
  if (!g) return null;
  if (key === 'ppg') return (t.record?.pf ?? 0) / g;
  if (key === 'pa') return (t.record?.pa ?? 0) / g;
  const v = s[key];
  return typeof v === 'number' ? v / g : null;
}

function teamStatsCard(league, team, divRank) {
  const others = (league.teamOrder ?? [])
    .map((id) => league.teams[id])
    .filter((t) => t && t.id !== team.id);

  const rankFor = (key, mine, lower) => {
    if (mine == null) return null;
    const better = others.filter((t) => {
      const v = teamStatValue(t, key);
      if (v == null) return false;
      return lower ? v < mine : v > mine;
    }).length;
    return better + 1;
  };

  return `<div class="card home-card home-stats">
    <div class="card-head"><h3>Team Stats</h3></div>
    <div class="hstat-list">
      ${TEAM_STAT_ROWS.map(([label, key, lower]) => {
        const v = teamStatValue(team, key);
        const rank = rankFor(key, v, lower);
        return `<div class="hstat">
          <span class="hstat-l">${esc(label)}</span>
          <span class="hstat-v">${v == null ? '—' : `<b>${v.toFixed(1)}</b>${rank ? `<i>(${esc(ordinal(rank))})</i>` : ''}`}</span>
        </div>`;
      }).join('')}
      <div class="hstat sep">
        <span class="hstat-l">Team Record</span>
        <span class="hstat-v"><b>${esc(recordStr(team.record.w, team.record.l, team.record.t))}</b></span>
      </div>
      <div class="hstat">
        <span class="hstat-l">Division Rank</span>
        <span class="hstat-v"><b>${esc(ordinal(divRank))}</b></span>
      </div>
    </div>
  </div>`;
}

/* ============================================================
   DIVISION STANDINGS
   ============================================================ */

function standingsCard(league, team, div) {
  const rows = div.length ? div : [team];
  return `<div class="card home-card home-standings">
    <div class="card-head"><h3>Standings</h3></div>
    <div class="hst-label">
      <span>${esc(team.conf)} ${esc(team.div)}</span>
      <button class="hst-all" data-action="go" data-screen="standings">League</button>
    </div>
    <div class="hst-head">
      <span></span><span class="hst-name"></span><span>W</span><span>L</span><span>T</span>
    </div>
    <div class="hst-list">
      ${rows.map((t) => `<div class="hst-row${t.id === team.id ? ' me' : ''}" data-action="team" data-id="${esc(t.id)}">
        ${teamLogo(t, 'xs')}
        <span class="hst-name">${esc(t.name)}</span>
        <span class="hst-n">${t.record?.w ?? 0}</span>
        <span class="hst-n">${t.record?.l ?? 0}</span>
        <span class="hst-n">${t.record?.t ?? 0}</span>
      </div>`).join('')}
    </div>
  </div>`;
}

/* ============================================================
   TOP STORY
   ============================================================ */

const NEWS_LABELS = {
  game: ['Game Report', 'ball'], injury: ['Injury Report', 'heart'], signing: ['Signing', 'handshake'],
  trade: ['Trade', 'swap'], draft: ['Draft', 'star'], award: ['Awards', 'medal'],
  champion: ['Championship', 'trophy'], coach: ['Coaching', 'clipboard'], retirement: ['Retirement', 'clock'],
  streak: ['Streak', 'flame'], release: ['Roster Move', 'trash'], milestone: ['Milestone', 'sparkle'],
  league: ['League', 'news'], press: ['Press Room', 'mic'],
};

function topStoryFor(league, team) {
  const byPriority = (list) => [...list].sort((a, b) => (b.priority ?? 1) - (a.priority ?? 1))[0] ?? null;
  const feed = teamNews(league, team.id, 12);
  return byPriority(feed) ?? byPriority((league.news ?? []).slice(0, 12));
}

function findPlayer(league, id) {
  if (!id) return null;
  for (const tid of league.teamOrder ?? Object.keys(league.teams ?? {})) {
    const t = league.teams?.[tid];
    const p = (t?.roster ?? []).find((x) => x.id === id);
    if (p) return { p, t };
  }
  return null;
}

/* ============================================================
   FEATURED PANEL — the top story, the honours, the playoff
   picture and the award race share one panel, so the home
   stays a single page
   ============================================================ */

function featureTabs(league) {
  const tabs = [{ id: 'news', label: 'Top Story' }];
  if (!league) return tabs;
  const week = Spotlight.honorsWeekForHome(league);
  const honor = week ? Spotlight.weeklyHonors(league, week) : null;
  const month = Spotlight.latestMonthlyHonor(league);
  if (honor?.awards?.length || month?.awards?.length) tabs.push({ id: 'honors', label: 'Honors' });
  const inSeason = league.phase === 'regular' || league.phase === 'playoffs';
  const late = ['playoffs', 'awards', 'offseason', 'combine', 'freeagency', 'prodays'].includes(league.phase);
  if ((inSeason && league.week >= 4) || late) tabs.push({ id: 'picture', label: 'Picture' });
  if (league.week >= 10 || late) tabs.push({ id: 'awards', label: 'Awards' });
  return tabs;
}

function defaultFeatureTab(league, tabs) {
  const has = (id) => tabs.some((t) => t.id === id);
  const w = league.week ?? 0;
  if (league.phase === 'regular') {
    if (has('awards') && w >= 10 && w % 2 === 0) return 'awards';
    if (has('picture') && w >= 5 && w % 3 === 2) return 'picture';
    if (has('honors')) return 'honors';
    return 'news';
  }
  if (league.phase === 'playoffs') return has('picture') ? 'picture' : 'news';
  if (league.phase === 'awards' && has('honors')) return 'honors';
  return 'news';
}

function featureCard(league, team, story) {
  const tabs = featureTabs(league);
  const key = `${league.seasonYear}:${league.week}:${league.phase}`;
  const tab = store.ui.homeTabKey === key && tabs.some((t) => t.id === store.ui.homeTab)
    ? store.ui.homeTab
    : defaultFeatureTab(league, tabs);
  const title = {
    news: 'Top Story', honors: 'Honors', picture: 'Playoff Picture', awards: 'Award Race',
  }[tab] ?? 'Top Story';
  const action = tab === 'news'
    ? `<button class="btn xs ghost" data-action="go" data-screen="media">All News</button>`
    : tab === 'honors'
      ? `<button class="btn xs ghost" data-action="go" data-screen="awards">Awards</button>`
      : tab === 'picture'
        ? `<button class="btn xs ghost" data-action="go" data-screen="playoffpicture">Full Picture</button>`
        : `<button class="btn xs ghost" data-action="go" data-screen="awards">Full Race</button>`;
  const body = tab === 'honors'
    ? `<div class="hf-body">${homeHonorsBody(league)}</div>`
    : tab === 'picture'
      ? `<div class="hf-body">${homePictureBody(league, team)}</div>`
      : tab === 'awards'
        ? `<div class="hf-body">${homeAwardsBody(league)}</div>`
        : storyBody(league, team, story);
  return `<div class="card home-card home-story home-feature">
    <div class="card-head">
      <h3>${title}</h3>
      ${action}
    </div>
    ${tabs.length > 1 ? `<div class="hf-tabs" role="tablist">
      ${tabs.map((t) => `<button class="hf-tab${t.id === tab ? ' active' : ''}" role="tab" aria-selected="${t.id === tab}" data-action="home-tab" data-tab="${t.id}" data-key="${esc(key)}">${esc(t.label)}</button>`).join('')}
    </div>` : ''}
    ${body}
  </div>`;
}

function storyBody(league, team, story) {
  if (!story) {
    return `<div class="hs-empty">${emptyState('No stories yet', 'ESPN reports as the season moves.', 'news')}</div>`;
  }
  const meta = NEWS_LABELS[story.type] ?? ['News', 'news'];
  const found = story.playerId ? findPlayer(league, story.playerId) : null;
  const tid = story.teamId ?? story.relatedTeamIds?.[0] ?? team.id;
  const t = league.teams?.[tid] ?? team;
  const shot = found?.p ? playerPhoto(found.p, t, 160) : null;
  const photo = t ? stadiumPhoto(t.abbr, t.stadium?.name) : null;
  const trait = found?.p ? devTraitBackground(found.p) : null;
  const artStyle = ` style="--tc:${esc(trait?.color ?? t?.colors?.primary ?? '#1d4ed8')}${photo ? `;background-image:url('${photo}')` : ''}${trait && !photo ? `;background-image:${trait.gradient}` : ''}"`;
  return `<div class="hs-body">
    <div class="hs-art${shot ? ' has-shot' : ''}${photo ? ' has-photo' : ''}"${artStyle} data-action="go" data-screen="media">
      ${shot ? `<img class="hs-shot" src="${esc(shot)}" alt="" decoding="async" referrerpolicy="no-referrer"
        onerror="this.remove()">` : ''}
      <span class="hs-cat">${icon(meta[1])} ${esc(meta[0])}</span>
    </div>
    <div class="hs-copy">
      <div class="hs-head">${esc(story.headline)}</div>
      ${story.body ? `<div class="hs-text">${esc(story.body)}</div>` : ''}
      <button class="btn xs ghost hs-more" data-action="go" data-screen="media">${icon('news')} View More News ${icon('right')}</button>
    </div>
  </div>`;
}

/* ============================================================
   TOP INTERVIEW
   ============================================================ */

function topInterviewFor(league) {
  const open = openPressEntries(league);
  const interviews = open.filter((e) => e.type === 'interview');
  const byWeight = (list) => [...list].sort((a, b) =>
    (b.weight ?? 1) - (a.weight ?? 1) || (b.createdAt ?? 0) - (a.createdAt ?? 0))[0] ?? null;
  const lead = byWeight(interviews) ?? byWeight(open);
  if (lead) return { entry: lead, open: true, count: open.length };
  const archive = archivePressEntries(league);
  const past = byWeight(archive.filter((e) => e.type === 'interview')) ?? archive[0] ?? null;
  return past ? { entry: past, open: false, count: 0 } : null;
}

function topInterviewCard(league, choice) {
  if (!choice?.entry) {
    return `<div class="card home-card home-interview">
      <div class="card-head"><h3>Top Interview</h3></div>
      <div class="hi-empty">${emptyState('No interviews yet', 'The press room will call when a story breaks.', 'mic')}</div>
    </div>`;
  }
  const entry = choice.entry;
  const type = typeMeta(entry.type);
  const kind = kindMeta(entry.kind);
  const repId = entry.leadReporterId ?? entry.reporterIds?.[0] ?? null;
  const rep = repId ? authorById(repId) : null;
  const total = entry.questions?.length ?? 0;
  const left = choice.open
    ? Math.max(0, total - (entry.answers?.length ?? 0) - (entry.skipped?.length ?? 0))
    : 0;
  const chip = choice.open
    ? (left ? `${left} question${left === 1 ? '' : 's'} left` : 'Waiting')
    : 'Archive';
  return `<div class="card home-card home-interview${choice.open ? ' is-open' : ''}">
    <div class="card-head">
      <h3>Top Interview</h3>
      <span class="chip ${choice.open ? 'gold' : 'plain'}">${esc(chip)}</span>
    </div>
    <div class="hi-body">
      <div class="hi-photo hi-photo-logo">
        <img class="hi-logo" src="${BRAND_LOGOS.main}" alt="ESPN" decoding="async">
        <span class="hi-tag">${icon(type.icon)} ${esc(type.short)}</span>
      </div>
      <div class="hi-copy">
        <div class="hi-kicker">${esc(NETWORK.name)} · ${esc(kind.label)}</div>
        <div class="hi-title">${esc(entry.title)}</div>
        ${entry.dek ? `<div class="hi-dek">${esc(entry.dek)}</div>` : ''}
        <div class="hi-who">${rep ? `${esc(rep.name)} · ${esc(rep.role ?? '')}` : 'ESPN'}${choice.open ? ` · ${choice.count} request${choice.count === 1 ? '' : 's'} open` : ''}</div>
        <button class="btn ${choice.open ? 'primary' : 'ghost'} sm hi-go" data-action="go" data-screen="pressEntry" data-id="${esc(entry.id)}">
          ${choice.open ? (entry.type === 'interview' ? 'Take the Interview' : 'Take the Press Conference') : 'View Appearance'} ${icon('right')}
        </button>
      </div>
    </div>
  </div>`;
}

/* ============================================================
   BIND
   ============================================================ */

export function bindDashboard(root) {
  root.querySelectorAll('[data-action="home-tab"]').forEach((b) =>
    b.addEventListener('click', () => {
      store.ui.homeTab = b.dataset.tab;
      store.ui.homeTabKey = b.dataset.key;
      store.emit();
    }));

  root.querySelectorAll('[data-action="advance"]').forEach((b) =>
    b.addEventListener('click', async () => {
      await store.advanceWeek();
    }));

  root.querySelectorAll('[data-action="sim-user-game"]').forEach((b) =>
    b.addEventListener('click', async () => {
      await store.simUserGame();
    }));

  root.querySelectorAll('[data-action="play-user-game"]').forEach((b) =>
    b.addEventListener('click', () => store.playUserGame()));

  root.querySelectorAll('[data-action="play-game"]').forEach((b) =>
    b.addEventListener('click', () => {
      store.playUserGame({
        week: Number(b.dataset.week),
        home: b.dataset.home,
        away: b.dataset.away,
        playoff: !!b.dataset.playoff,
      });
    }));

  root.querySelectorAll('[data-action="sim-weeks"]').forEach((b) =>
    b.addEventListener('click', async () => {
      await store.advanceWeeks(Number(b.dataset.count) || 4);
    }));

  root.querySelectorAll('[data-action="sim-year"]').forEach((b) =>
    b.addEventListener('click', () => {
      openConfirm('Simulate the year',
        'The rest of the regular season is simulated. Play stops when the playoffs are set. Continue?',
        () => store.simYear(), { confirm: 'Simulate Year' });
    }));

  root.querySelectorAll('[data-action="sim-game"]').forEach((b) =>
    b.addEventListener('click', async () => {
      const week = Number(b.dataset.week);
      if (b.dataset.playoff) {
        await store.simPlayoffGame({ week, home: b.dataset.home, away: b.dataset.away });
        return;
      }
      await store.withBusy('Simulating…', async () => {
        const { simulateWeek } = await import('../systems/seasons.js');
        simulateWeek(store.league, week);
        await store.save();
      });
      store.navigate('game', { week, home: b.dataset.home, away: b.dataset.away });
      store.toast('Game complete', 'good');
    }));

  root.querySelectorAll('[data-action="boxscore"]').forEach((b) =>
    b.addEventListener('click', () => {
      store.navigate('game', { week: Number(b.dataset.week), home: b.dataset.home, away: b.dataset.away });
    }));

  root.querySelectorAll('[data-action="finish-season"]').forEach((b) =>
    b.addEventListener('click', () => store.finishSeason()));

  root.querySelectorAll('[data-action="start-offseason"]').forEach((b) =>
    b.addEventListener('click', () => store.startOffseason()));

  root.querySelectorAll('[data-action="run-fa"]').forEach((b) =>
    b.addEventListener('click', () => store.runFreeAgencyAI()));

  root.querySelectorAll('[data-action="draft-begin"]').forEach((b) =>
    b.addEventListener('click', () => store.startDraft()));

  root.querySelectorAll('[data-action="run-camp"]').forEach((b) =>
    b.addEventListener('click', () => store.runTrainingCamp()));

  root.querySelectorAll('[data-action="run-combine"]').forEach((b) =>
    b.addEventListener('click', () => store.runCombinePhase()));

  root.querySelectorAll('[data-action="enter-draft"]').forEach((b) =>
    b.addEventListener('click', () => store.startDraft()));
}

/* ============================================================
   SHARED HELPERS
   ============================================================ */

/**
 * The game the home page can play right now: only this week's game
 * (or this round's playoff game). Finishing a game does not skip the
 * rest of the week — the week's other games are simulated when the
 * Simulate to Next Week button is tapped.
 */
export function homeGameFor(league, teamId) {
  if (!league) return null;
  if (league.phase === 'playoffs') return nextGameFor(league, teamId);
  if (league.phase === 'regular') {
    return league.schedule.find((g) => !g.playoff && !g.completed && g.week === league.week
      && (g.home === teamId || g.away === teamId)) ?? null;
  }
  if (league.phase === 'preseason') {
    const week = preseasonGameWeek(preseasonWeekFor(league));
    return league.schedule.find((g) => g.preseason && !g.completed && g.week === week
      && (g.home === teamId || g.away === teamId)) ?? null;
  }
  return null;
}

export function nextGameFor(league, teamId) {
  const remaining = league.schedule
    .filter((g) => !g.completed && (g.home === teamId || g.away === teamId))
    .sort((a, b) => a.week - b.week);
  if (remaining.length) return remaining[0];
  // look in playoffs
  if (league.playoffs) {
    for (const r of league.playoffs.rounds) {
      const g = r.games.find((x) => !x.completed && (x.home === teamId || x.away === teamId));
      if (g) return { ...g, playoff: true, round: r.name };
    }
  }
  return null;
}

export function lastGameFor(league, teamId) {
  const done = league.schedule
    .filter((g) => g.completed && (g.home === teamId || g.away === teamId))
    .sort((a, b) => b.week - a.week);
  return done[0] ?? null;
}
