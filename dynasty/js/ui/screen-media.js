/* ============================================================
   screen-media.js — ESPN
   ============================================================
   A sports news network inside the game: the network home page,
   the article reader, power rankings, SportsCenter Live, the insiders and
   a searchable archive. Every story comes from the simulation.
   ============================================================ */

import { esc, ordinal, num, pct, round, sortBy, clamp } from '../core/util.js';
import { icon } from '../ui/icons.js';
import {
  teamLogo, posBadge, sectionHead, emptyState, chip, statTile, playerAvatar,
} from '../ui/widgets.js';
import { store } from '../ui/store.js';
import { findPlayer } from '../core/league.js';
import {
  NETWORK, BRAND_LOGOS, LEVELS, CATEGORIES, JOURNALISTS, ANALYSTS, HOST,
  networkLogo, authorAvatar, authorById, beatWriterFor,
  levelChip, categoryChip, categoryMeta, levelRank,
} from '../data/media.js';
import {
  mediaState, articleById, seriesArticles, latestArticles, latestPower, powerSnapshots,
  latestShow, showEpisodes, relatedFor, isBookmarked, mediaDateLabel, mediaCategoryLabel,
  mediaArticlesForTeam, mediaArticlesForPlayer,
} from '../systems/media.js';
import { openPressEntries, archivePressEntries } from '../systems/press.js';
import { kindMeta } from '../data/press.js';
import { deadlineSummary } from '../systems/deadline.js';

/* ============================================================
   SHARED FRAME
   ============================================================ */

export function mediaHeader(league, active) {
  return `
  <header class="media-masthead">
    <button class="mm-brand" data-action="go" data-screen="media">
      ${networkLogo('md')}
      <span class="mm-word">
        <span class="mm-name">${esc(NETWORK.name)}</span>
        <span class="mm-tag">${esc(NETWORK.tagline)}</span>
      </span>
    </button>
    <div class="mm-right">
      <span class="mm-week">${esc(String(league.seasonYear))} · ${league.phase === 'regular' ? `Week ${league.week}` : phaseWord(league.phase)}</span>
      <span class="mm-live"><i></i>${esc(NETWORK.show)} this week</span>
    </div>
  </header>`;
}

function phaseWord(p) {
  return {
    preseason: 'Preseason', regular: 'Regular season', playoffs: 'Playoffs',
    awards: 'Awards', offseason: 'Offseason', combine: 'Scouting Combine', freeagency: 'Free agency',
    prodays: 'Pro Days', draft: 'Draft', trainingcamp: 'Training camp', article: 'ESPN',
  }[p] ?? p ?? '';
}

function kicker(article) {
  return `<div class="mc-kicker">${categoryChip(article.category, true)}${levelChip(article.level, true)}</div>`;
}

function byline(article) {
  const author = authorById(article.authorId);
  return `<div class="mc-byline">${authorAvatar(author, 'xs')}
    <span class="mb-name">${esc(author.name)}</span>
    <span class="dim">·</span>
    <span>${esc(mediaDateLabel(article))}</span>
  </div>`;
}

function articleCard(league, article, cls = '') {
  return `<button class="media-card ${cls}" data-action="go" data-screen="article" data-id="${esc(article.id)}" data-article data-search="${esc(searchText(article))}">
    ${kicker(article)}
    <span class="mc-headline">${esc(article.headline)}</span>
    ${article.dek ? `<span class="mc-dek">${esc(article.dek)}</span>` : ''}
    ${byline(article)}
  </button>`;
}

function headlineRow(league, article) {
  return `<button class="headline-row" data-action="go" data-screen="article" data-id="${esc(article.id)}">
    <span class="hr-cat">${esc(categoryMeta(article.category).label)}</span>
    <span class="hr-head">${esc(article.headline)}</span>
    <span class="hr-date">${esc(mediaDateLabel(article))}</span>
  </button>`;
}

function articleMini(league, article) {
  return `<button class="mini-story" data-action="go" data-screen="article" data-id="${esc(article.id)}">
    <span class="ms-cat">${esc(categoryMeta(article.category).label)}</span>
    <span class="ms-head">${esc(article.headline)}</span>
    <span class="ms-date">${esc(mediaDateLabel(article))}</span>
  </button>`;
}

function searchText(article) {
  return `${article.headline} ${article.dek}`.toLowerCase();
}

function sortedByLevel(items) {
  return items.slice().sort((a, b) => levelRank(b.level) - levelRank(a.level) || b.publishedAt - a.publishedAt);
}

function featureStory(league, article) {
  if (!article) return '';
  const author = authorById(article.authorId);
  const team = article.teams?.[0] ? league.teams[article.teams[0]] : null;
  const pid = article.players?.[0];
  const found = pid ? findPlayer(league, pid) : null;
  const teamPlayers = found?.team ?? null;
  return `<button class="media-hero" data-action="go" data-screen="article" data-id="${esc(article.id)}">
    <span class="mh-art">
      <span class="mh-glow"></span>
      ${team ? teamLogo(team, 'xl') : found ? playerAvatar(found.player, teamPlayers) : networkLogo('lg')}
    </span>
    <span class="mh-body">
      ${kicker(article)}
      <span class="mh-headline">${esc(article.headline)}</span>
      ${article.dek ? `<span class="mh-dek">${esc(article.dek)}</span>` : ''}
      ${byline(article)}
    </span>
  </button>`;
}

function breakingBanner(league, article) {
  if (!article) return '';
  return `<button class="breaking-banner" data-action="go" data-screen="article" data-id="${esc(article.id)}">
    <span class="bb-tag">${icon('bolt')} Breaking</span>
    <span class="bb-text">${esc(article.headline)}</span>
    <span class="bb-time">${esc(mediaDateLabel(article))}</span>
    <span class="bb-arrow">${icon('right')}</span>
  </button>`;
}

/* ============================================================
   HOME
   ============================================================ */

export function mediaScreen() {
  const league = store.league;
  if (!league) return emptyState('No franchise');
  const all = seriesArticles(league);
  if (!all.length) {
    return `<div class="screen wide media-screen">${mediaHeader(league, 'media')}
      <div class="card">${emptyState('ESPN is quiet', 'Play a game and ESPN will have the story.', 'news')}</div>
    </div>`;
  }

  const myTeam = store.myTeam;
  const current = all.filter((a) => a.seasonIndex === league.seasonIndex);
  const pool = current.length ? current : all;
  const lead = sortedByLevel(pool.filter((a) => ['game', 'league', 'playoffs', 'trade', 'freeagency', 'preseason'].includes(a.category)))[0]
    ?? pool[0] ?? all[0];
  const breaking = pool.find((a) => a.level === 'breaking' && a.id !== lead.id)
    ?? sortedByLevel(pool.filter((a) => a.level === 'major' && a.id !== lead.id))[0]
    ?? null;
  const secondary = sortedByLevel(pool.filter((a) => a.id !== lead.id && a.id !== breaking?.id && a.category !== 'show')).slice(0, 2);
  const headlines = sortedByLevel(pool.filter((a) => a.id !== lead.id && a.id !== breaking?.id && a.category !== 'show')).slice(0, 6);
  const recaps = pool.filter((a) => a.category === 'game').slice(0, 4);
  const previews = pool.filter((a) => a.category === 'preview').slice(0, 3);
  const transactions = pool.filter((a) => ['trade', 'freeagency', 'coaching'].includes(a.category)).slice(0, 4);
  const spots = pool.filter((a) => a.category === 'spotlight').slice(0, 1);
  const features = pool.filter((a) => ['film', 'notebook', 'debate', 'feature', 'mailbag', 'scouting', 'rivalry', 'history', 'analysis'].includes(a.category)
    && a.id !== lead.id && a.id !== breaking?.id).slice(0, 4);
  const power = latestPower(league);
  const episode = latestShow(league);
  const trends = sortedByLevel(pool.filter((a) => a.id !== lead.id && a.id !== breaking?.id && a.category !== 'show')).slice(1, 6);
  const clubArticles = myTeam ? mediaArticlesForTeam(league, myTeam.id, 3) : [];

  return `
  <div class="screen wide media-screen">
    ${mediaHeader(league, 'media')}
    ${breaking ? breakingBanner(league, breaking) : ''}
    <div class="media-home-grid">
      <div class="media-main-col">
        ${featureStory(league, lead)}
        ${secondary.length ? `<div class="media-two-up">${secondary.map((a) => articleCard(league, a)).join('')}</div>` : ''}
        ${sectionHead('Latest headlines')}
        ${headlines.length ? `<div class="card media-list">${headlines.filter((a) => !features.some((f) => f.id === a.id)).map((a) => headlineRow(league, a)).join('')}</div>` : ''}

        ${features.length ? `${sectionHead('ESPN features')}<div class="media-two-up">${features.map((a) => articleCard(league, a)).join('')}</div>` : ''}

        ${recaps.length ? `${sectionHead('Week in review')}<div class="media-two-up">${recaps.slice(0, 2).map((a) => articleCard(league, a)).join('')}</div>` : ''}

        ${previews.length ? `${sectionHead('Games to watch')}<div class="card media-list">${previews.map((a) => headlineRow(league, a)).join('')}</div>` : ''}

        ${transactions.length ? `${sectionHead('Transaction wire')}<div class="card media-list">${transactions.map((a) => headlineRow(league, a)).join('')}</div>` : ''}
      </div>

      <aside class="media-rail">
        ${pressRoomCard(league)}
        ${deadlinePromoCard(league)}
        ${powerCard(league, power)}
        ${showCard(league, episode)}
        ${spotlightCard(league, spots[0])}
        ${clubArticles.length ? `<div class="media-rail-card">
          <div class="mrc-head"><div><div class="eyebrow">Your club</div><h3>${esc(myTeam.abbr)} report</h3></div>
            <button class="btn xs ghost" data-action="media-team" data-id="${esc(myTeam.id)}">All</button></div>
          ${clubArticles.map((a) => articleMini(league, a)).join('')}
        </div>` : ''}
        ${trends.length ? `<div class="media-rail-card">
          <div class="mrc-head"><div><div class="eyebrow">Trending</div><h3>Around the league</h3></div></div>
          ${trends.map((a) => articleMini(league, a)).join('')}
        </div>` : ''}
        ${all.length ? `<div class="media-rail-card wire-note">
          <div class="eyebrow">ESPN</div>
          <p>${all.length} stories in the archive. Every story is generated from the simulation and kept across seasons.</p>
          <button class="btn sm ghost block" data-action="go" data-screen="mediaArchive">Search the archive</button>
        </div>` : ''}
      </aside>
    </div>
  </div>`;
}

function pressRoomCard(league) {
  const open = openPressEntries(league);
  const latest = archivePressEntries(league)[0];
  const lead = open[0] ?? latest;
  if (!lead) return '';
  const waiting = open.length;
  return `<div class="media-rail-card">
    <div class="mrc-head">
      <div><div class="eyebrow">Press Room</div><h3>${waiting ? `${waiting} request${waiting === 1 ? '' : 's'} waiting` : 'Latest from the podium'}</h3></div>
      <button class="btn xs ghost" data-action="go" data-screen="press">Open</button>
    </div>
    <button class="mini-story" data-action="press-open" data-id="${esc(lead.id)}">
      <span class="ms-cat">${esc(kindMeta(lead.kind).label)}</span>
      <span class="ms-head">${esc(lead.title)}</span>
      <span class="ms-date">${esc(lead.label ?? '')}</span>
    </button>
    <div class="mrc-foot">${waiting ? 'The coach and players are due at the podium.' : 'Every answer is kept in the archive.'}</div>
  </div>`;
}

function powerCard(league, snap) {
  if (!snap?.rankings?.length) return '';
  const top = snap.rankings.slice(0, 5);
  return `<div class="media-rail-card">
    <div class="mrc-head">
      <div><div class="eyebrow">ESPN</div><h3>Power Rankings</h3></div>
      <button class="btn xs ghost" data-action="go" data-screen="mediaPower">All</button>
    </div>
    <div class="power-mini">
      ${top.map((r) => powerMiniRow(league, r)).join('')}
    </div>
    <div class="mrc-foot">${snap.final ? 'Final rankings' : snap.preseason ? 'Preseason rankings' : `After Week ${snap.week}`} · ${snap.year}</div>
  </div>`;
}

function powerMiniRow(league, r) {
  const t = league.teams[r.teamId];
  if (!t) return '';
  return `<button class="pm-row" data-action="go" data-screen="team" data-id="${esc(t.id)}">
    <span class="pm-rank">${r.rank}</span>
    <span class="pm-move ${r.move > 0 ? 'up' : r.move < 0 ? 'down' : ''}">${r.move > 0 ? '+' + r.move : r.move < 0 ? r.move : '–'}</span>
    ${teamLogo(t, 'xs')}
    <span class="pm-name">${esc(t.abbr)}</span>
    <span class="pm-rec">${esc(r.record)}</span>
  </button>`;
}

function showCard(league, episode) {
  if (!episode) return '';
  const first = episode.segments?.find((s) => s.speaker === 'avery') ?? episode.segments?.[0];
  return `<div class="media-rail-card">
    <div class="mrc-head">
      <div><div class="eyebrow">Weekly show</div><h3>${esc(NETWORK.show)}</h3></div>
      <button class="btn xs ghost" data-action="go" data-screen="mediaShow">All</button>
    </div>
    <div class="show-quote">“${esc(first?.text ?? '')}”</div>
    <div class="show-meta-row">${authorAvatar(HOST, 'xs')}<span>${esc(HOST.name)}</span><span class="dim">·</span><span>${esc(episode.dateText)}</span></div>
    <button class="btn sm ghost block" data-action="go" data-screen="mediaShow">Read the transcript</button>
  </div>`;
}

function spotlightCard(league, article) {
  if (!article) return '';
  const pid = article.players?.[0];
  const found = pid ? findPlayer(league, pid) : null;
  return `<div class="media-rail-card">
    <div class="mrc-head"><div><div class="eyebrow">Spotlight</div><h3>Player of the week</h3></div></div>
    <div class="spot-row">
      ${found ? playerAvatar(found.player, found.team) : networkLogo('sm')}
      <div>
        <div class="spot-name">${esc(found?.player ? `${found.player.firstName} ${found.player.lastName}` : article.headline)}</div>
        <div class="spot-sub">${esc(article.dek)}</div>
      </div>
    </div>
    <button class="btn sm ghost block" data-action="go" data-screen="article" data-id="${esc(article.id)}">Read the story</button>
  </div>`;
}

/* ============================================================
   ARTICLE READER
   ============================================================ */

export function articleScreen(params) {
  const league = store.league;
  if (!league) return emptyState('No franchise');
  const article = articleById(league, params?.id);
  if (!article) return `<div class="screen wide media-screen">${mediaHeader(league, 'media')}
    <div class="card">${emptyState('Story not found', 'It may have been removed from the archive.', 'news')}</div></div>`;

  const author = authorById(article.authorId);
  const teams = (article.teams ?? []).map((id) => league.teams[id]).filter(Boolean);
  const players = (article.players ?? []).map((id) => findPlayer(league, id)).filter(Boolean);
  const related = relatedFor(league, article);
  const saved = isBookmarked(league, article.id);
  const power = latestPower(league);
  const episode = latestShow(league);

  return `
  <div class="screen wide media-screen">
    ${mediaHeader(league, 'article')}
    ${article.level === 'breaking' ? `<div class="article-breaking">${icon('bolt')} Breaking news</div>` : ''}
    <div class="article-shell">
      <div class="article-body">
        <button class="btn sm ghost back-link" data-action="back">${icon('back')} Back</button>
        ${kicker(article)}
        <h1 class="article-headline">${esc(article.headline)}</h1>
        ${article.dek ? `<p class="article-dek">${esc(article.dek)}</p>` : ''}
        <div class="article-byline">
          ${authorAvatar(author, 'md')}
          <div class="ab-text">
            <div class="ab-name">${esc(author.name)}</div>
            <div class="ab-role">${esc(author.role)} · ${esc(mediaDateLabel(article))} · ${article.readMinutes} min read</div>
          </div>
          <button class="btn sm ${saved ? 'primary' : 'ghost'}" data-action="bookmark" data-id="${esc(article.id)}">
            ${icon('star')} ${saved ? 'Saved' : 'Save'}
          </button>
        </div>
        ${teams.length || players.length ? `<div class="article-tags">
          ${teams.map((t) => `<button class="article-tag" data-action="go" data-screen="team" data-id="${esc(t.id)}">${teamLogo(t, 'xs')} ${esc(t.fullName)}</button>`).join('')}
          ${players.map((x) => `<button class="article-tag" data-action="player" data-id="${esc(x.player.id)}">${posBadge(x.player.pos)} ${esc(x.player.firstName)} ${esc(x.player.lastName)}</button>`).join('')}
        </div>` : ''}
        <div class="article-prose">
          ${(article.body ?? []).map((p) => `<p>${esc(p)}</p>`).join('')}
        </div>
        ${article.game ? `<button class="game-link" data-action="boxscore" data-week="${article.game.week}" data-home="${esc(article.game.home)}" data-away="${esc(article.game.away)}">
          ${icon('ball')} Box score and game summary
        </button>` : ''}
        <div class="article-end">— ${esc(NETWORK.name)}</div>
      </div>

      <aside class="article-rail">
        ${power ? `<div class="media-rail-card">
          <div class="mrc-head"><div><div class="eyebrow">Power Rankings</div><h3>${power.final ? 'Final' : power.preseason ? 'Preseason' : `After Week ${power.week}`}</h3></div>
            <button class="btn xs ghost" data-action="go" data-screen="mediaPower">All</button></div>
          ${power.rankings.slice(0, 5).map((r) => powerMiniRow(league, r)).join('')}
        </div>` : ''}
        ${related.length ? `<div class="media-rail-card">
          <div class="mrc-head"><div><div class="eyebrow">Related coverage</div><h3>More on this story</h3></div></div>
          ${related.map((a) => articleMini(league, a)).join('')}
        </div>` : ''}
        ${episode ? `<div class="media-rail-card">
          <div class="mrc-head"><div><div class="eyebrow">Weekly show</div><h3>${esc(NETWORK.show)}</h3></div></div>
          <button class="btn sm ghost block" data-action="go" data-screen="mediaShow">Read the latest episode</button>
        </div>` : ''}
      </aside>
    </div>
  </div>`;
}

/* ============================================================
   POWER RANKINGS
   ============================================================ */

export function mediaPowerScreen() {
  const league = store.league;
  if (!league) return emptyState('No franchise');
  const snapshots = powerSnapshots(league);
  if (!snapshots.length) {
    return `<div class="screen wide media-screen">${mediaHeader(league, 'mediaPower')}
      <div class="card">${emptyState('No rankings yet', 'The first power rankings appear once the season starts.', 'chart')}</div></div>`;
  }
  const index = Math.min(Number(store.ui.mediaPowerIndex ?? 0), snapshots.length - 1);
  const snap = snapshots[index];
  const article = snap.articleId ? articleById(league, snap.articleId) : null;

  return `
  <div class="screen wide media-screen">
    ${mediaHeader(league, 'mediaPower')}
    <div class="power-page-head">
      <div>
        <div class="eyebrow accent">ESPN</div>
        <h1 class="page-title">Power Rankings</h1>
        <div class="page-sub">${snap.final ? `Final rankings, ${snap.year}` : snap.preseason ? `Preseason rankings, ${snap.year} · every club starts level` : `After Week ${snap.week}, ${snap.year} · ${league.teamOrder.length} clubs ranked`}</div>
      </div>
      <select class="select power-select" data-action="media-power-index">
        ${snapshots.map((s, i) => `<option value="${i}" ${i === index ? 'selected' : ''}>${s.final ? `Final ${s.year}` : s.preseason ? `${s.year} · Preseason` : `${s.year} · Week ${s.week}`}</option>`).join('')}
      </select>
    </div>
    ${article ? `<button class="power-story-link" data-action="go" data-screen="article" data-id="${esc(article.id)}">${icon('news')} Read the story behind the rankings</button>` : ''}
    <div class="card power-table">
      <div class="pt-head">
        <span>Rank</span><span>Move</span><span>Team</span><span>Record</span><span>Score</span><span>Why</span>
      </div>
      ${snap.rankings.map((r) => {
        const t = league.teams[r.teamId];
        if (!t) return '';
        return `<button class="pt-row" data-action="go" data-screen="team" data-id="${esc(t.id)}">
          <span class="pt-rank">${r.rank}</span>
          <span class="pt-move ${r.move > 0 ? 'up' : r.move < 0 ? 'down' : ''}">${r.move > 0 ? `▲ ${r.move}` : r.move < 0 ? `▼ ${Math.abs(r.move)}` : '–'}</span>
          <span class="pt-team">${teamLogo(t, 'xs')} <span>${esc(t.fullName)}</span></span>
          <span class="pt-rec">${esc(r.record)}</span>
          <span class="pt-score">${r.score}</span>
          <span class="pt-note">${esc(r.note)}</span>
        </button>`;
      }).join('')}
    </div>
    <p class="tiny dim power-foot">The rankings weigh record, recent form, point differential, strength of schedule, team rating and injuries. They are not a copy of the standings.</p>
  </div>`;
}

export function bindMediaPower(root) {
  const sel = root.querySelector('[data-action="media-power-index"]');
  if (sel) sel.addEventListener('change', () => store.setUI('mediaPowerIndex', Number(sel.value)));
}

/* ============================================================
   SPORTSCENTER LIVE
   ============================================================ */

export function mediaShowScreen() {
  const league = store.league;
  if (!league) return emptyState('No franchise');
  const episodes = showEpisodes(league);
  if (!episodes.length) {
    return `<div class="screen wide media-screen">${mediaHeader(league, 'mediaShow')}
      <div class="card">${emptyState(`${NETWORK.show} is off the air`, 'The first episode airs once games are played.', 'play')}</div></div>`;
  }
  const index = Math.min(Number(store.ui.mediaShowIndex ?? 0), episodes.length - 1);
  const ep = episodes[index];

  return `
  <div class="screen wide media-screen">
    ${mediaHeader(league, 'mediaShow')}
    <div class="show-page-head">
      <div>
        <div class="eyebrow accent">ESPN studio</div>
        <h1 class="page-title">${esc(NETWORK.show)}</h1>
        <div class="page-sub">${esc(ep.title)} · ${esc(ep.dateText)}</div>
      </div>
      <select class="select show-select" data-action="media-show-index">
        ${episodes.map((e, i) => `<option value="${i}" ${i === index ? 'selected' : ''}>${esc(e.title)}</option>`).join('')}
      </select>
    </div>

    <div class="show-stage">
      <div class="show-panel">
        ${ep.segments.map((s) => {
          const a = authorById(s.speaker);
          const host = s.speaker === 'avery';
          return `<div class="show-segment ${host ? 'host' : ''} ${s.speaker}">
            ${authorAvatar(a, 'md')}
            <div class="ss-body">
              <div class="ss-name">${esc(a.name)} <span>${esc(a.role)}</span></div>
              <div class="ss-text">${esc(s.text)}</div>
            </div>
          </div>`;
        }).join('')}
      </div>
      <aside class="show-rail">
        <div class="media-rail-card">
          <div class="mrc-head"><div><div class="eyebrow">The panel</div><h3>SportsCenter Live desk</h3></div></div>
          ${[HOST, ...ANALYSTS].map((a) => `<div class="panel-row">
            ${authorAvatar(a, 'sm')}
            <div><div class="pn-name">${esc(a.name)}</div><div class="pn-role">${esc(a.personality)}</div></div>
          </div>`).join('')}
        </div>
        <div class="media-rail-card">
          <div class="mrc-head"><div><div class="eyebrow">Archive</div><h3>Previous episodes</h3></div></div>
          ${episodes.slice(0, 8).map((e, i) => `<button class="episode-row ${i === index ? 'active' : ''}" data-action="media-show-index" data-index="${i}">
            <span class="er-title">${esc(e.title)}</span><span class="er-sub">${esc(e.dateText)}</span>
          </button>`).join('')}
        </div>
      </aside>
    </div>
  </div>`;
}

export function bindMediaShow(root) {
  const sel = root.querySelector('[data-action="media-show-index"]');
  if (sel) sel.addEventListener('change', () => store.setUI('mediaShowIndex', Number(sel.value)));
  root.querySelectorAll('button[data-action="media-show-index"][data-index]').forEach((b) =>
    b.addEventListener('click', () => store.setUI('mediaShowIndex', Number(b.dataset.index))));
}

/* ============================================================
   INSIDERS
   ============================================================ */

export function mediaInsidersScreen() {
  const league = store.league;
  if (!league) return emptyState('No franchise');
  return `
  <div class="screen wide media-screen">
    ${mediaHeader(league, 'mediaInsiders')}
    <div class="eyebrow accent">ESPN</div>
    <h1 class="page-title">Insiders</h1>
    <div class="page-sub">The journalists and analysts of ${esc(NETWORK.name)}.</div>

    ${sectionHead('The newsroom')}
    <div class="insider-grid">
      ${JOURNALISTS.map((a) => insiderCard(league, a)).join('')}
    </div>

    ${sectionHead('SportsCenter Live panel')}
    <div class="panel-cards">
      ${[HOST, ...ANALYSTS].map((a) => `<div class="panel-card">
        ${authorAvatar(a, 'lg')}
        <div class="pc-body">
          <div class="pc-name">${esc(a.name)}</div>
          <div class="pc-role">${esc(a.role)} · ${esc(a.personality)}</div>
          <div class="pc-style">${esc(a.style)}</div>
          <div class="pc-bio">${esc(a.bio)}</div>
        </div>
      </div>`).join('')}
    </div>
  </div>`;
}

function insiderCard(league, a) {
  const stories = seriesArticles(league, { authorId: a.id, limit: 3 });
  return `<div class="insider-card">
    <div class="ic-head">
      ${authorAvatar(a, 'lg')}
      <div>
        <div class="ic-name">${esc(a.name)}</div>
        <div class="ic-role">${esc(a.role)}</div>
        <div class="ic-pers">${esc(a.personality)}</div>
      </div>
    </div>
    <div class="ic-style">“${esc(a.style)}”</div>
    <div class="ic-beats">${a.beats.map((b) => `<span class="chip plain">${esc(categoryMeta(b).label)}</span>`).join('')}</div>
    <div class="ic-bio">${esc(a.bio)}</div>
    <div class="ic-stories">
      ${stories.length ? stories.map((s) => articleMini(league, s)).join('') : '<div class="tiny dim">No stories filed yet.</div>'}
    </div>
    <button class="btn sm ghost block" data-action="media-author" data-id="${esc(a.id)}">All ${esc(a.name.split(' ')[0])} stories</button>
  </div>`;
}

export function bindMediaInsiders(root) {
  root.querySelectorAll('[data-action="media-author"]').forEach((b) =>
    b.addEventListener('click', () => {
      store.setUI('mediaAuthor', b.dataset.id);
      store.navigate('mediaArchive', {});
    }));
}

/* ============================================================
   ARCHIVE
   ============================================================ */

export function mediaArchiveScreen() {
  const league = store.league;
  if (!league) return emptyState('No franchise');
  const ui = store.ui;
  const category = ui.mediaCategory ?? 'all';
  const teamId = ui.mediaTeam ?? 'ALL';
  const season = ui.mediaSeason ?? 'all';
  const authorId = ui.mediaAuthor ?? '';
  const bookmarksOnly = !!ui.mediaBookmarks;
  const query = ui.mediaQuery ?? '';

  const myTeamId = league.playerTeamId;
  const teams = league.teamOrder.map((id) => league.teams[id]).filter(Boolean);
  const all = seriesArticles(league, { category: 'all' });
  const seasons = [...new Set(all.map((a) => a.seasonIndex))].sort((a, b) => b - a)
    .map((i) => all.find((a) => a.seasonIndex === i))
    .filter(Boolean);

  let items = all;
  if (category !== 'all') items = items.filter((a) => a.category === category);
  if (teamId !== 'ALL') items = items.filter((a) => (a.teams ?? []).includes(teamId));
  if (season !== 'all') items = items.filter((a) => String(a.seasonIndex) === String(season));
  if (authorId) items = items.filter((a) => a.authorId === authorId);
  if (bookmarksOnly) {
    const ids = new Set(mediaState(league)?.bookmarks ?? []);
    items = items.filter((a) => ids.has(a.id));
  }
  if (query) {
    const q = String(query).toLowerCase();
    items = items.filter((a) => searchText(a).includes(q));
  }

  const categories = Object.values(CATEGORIES);
  const authorFilter = authorId ? authorById(authorId) : null;
  const total = all.length;

  return `
  <div class="screen wide media-screen">
    ${mediaHeader(league, 'mediaArchive')}
    <div class="archive-head">
      <div>
        <div class="eyebrow accent">ESPN</div>
        <h1 class="page-title">Archive</h1>
        <div class="page-sub">${total} stories published · every one of them from the simulation.</div>
      </div>
      <button class="btn sm ${bookmarksOnly ? 'primary' : 'ghost'}" data-action="media-bookmarks">${icon('star')} ${bookmarksOnly ? 'Saved only' : 'Saved stories'}</button>
    </div>

    <div class="archive-filters">
      <input class="input archive-search" type="search" value="${esc(query)}" placeholder="Search the archive…" data-action="media-search" aria-label="Search the archive">
      <select class="select" data-action="media-category">
        <option value="all" ${category === 'all' ? 'selected' : ''}>All stories</option>
        ${categories.map((c) => `<option value="${c.id}" ${category === c.id ? 'selected' : ''}>${esc(c.label)}</option>`).join('')}
      </select>
      <select class="select" data-action="media-team">
        <option value="ALL" ${teamId === 'ALL' ? 'selected' : ''}>All teams</option>
        ${myTeamId ? `<option value="${esc(myTeamId)}" ${teamId === myTeamId ? 'selected' : ''}>${esc(league.teams[myTeamId]?.fullName ?? 'My team')}</option>` : ''}
        ${teams.filter((t) => t.id !== myTeamId).map((t) => `<option value="${esc(t.id)}" ${teamId === t.id ? 'selected' : ''}>${esc(t.fullName)}</option>`).join('')}
      </select>
      <select class="select" data-action="media-season">
        <option value="all" ${season === 'all' ? 'selected' : ''}>All seasons</option>
        ${seasons.map((s) => `<option value="${s.seasonIndex}" ${String(season) === String(s.seasonIndex) ? 'selected' : ''}>${s.season ?? s.seasonIndex}</option>`).join('')}
      </select>
    </div>

    ${authorFilter ? `<div class="archive-active">${authorAvatar(authorFilter, 'sm')} <span>Stories by ${esc(authorFilter.name)}</span> <button class="btn xs ghost" data-action="media-author-clear">Clear</button></div>` : ''}

    <div class="archive-count">${items.length} stor${items.length === 1 ? 'y' : 'ies'}${category !== 'all' ? ` in ${mediaCategoryLabel(category)}` : ''}${bookmarksOnly ? ' · saved' : ''}</div>

    ${items.length ? `<div class="archive-grid" id="archive-grid">
      ${items.slice(0, 160).map((a) => articleCard(league, a, 'archive-card')).join('')}
    </div>
    ${items.length > 160 ? `<p class="tiny dim" style="margin-top:10px">Showing the latest 160 of ${items.length} matching stories. Narrow the filters to read further back.</p>` : ''}`
      : `<div class="card">${emptyState('No stories match', 'Clear the filters to see the whole archive.', 'search')}</div>`}
  </div>`;
}

export function bindMediaArchive(root) {
  const cat = root.querySelector('[data-action="media-category"]');
  if (cat) cat.addEventListener('change', () => {
    store.ui.mediaAuthor = '';
    store.setUI('mediaCategory', cat.value);
  });
  const team = root.querySelector('[data-action="media-team"]');
  if (team) team.addEventListener('change', () => store.setUI('mediaTeam', team.value));
  const season = root.querySelector('[data-action="media-season"]');
  if (season) season.addEventListener('change', () => store.setUI('mediaSeason', season.value));
  const bookmarks = root.querySelector('[data-action="media-bookmarks"]');
  if (bookmarks) bookmarks.addEventListener('click', () => store.setUI('mediaBookmarks', !store.ui.mediaBookmarks));
  const clearAuthor = root.querySelector('[data-action="media-author-clear"]');
  if (clearAuthor) clearAuthor.addEventListener('click', () => store.setUI('mediaAuthor', ''));

  const search = root.querySelector('[data-action="media-search"]');
  if (search) {
    search.addEventListener('input', () => {
      const q = search.value.toLowerCase();
      store.ui.mediaQuery = search.value;
      const grid = root.querySelector('#archive-grid');
      if (!grid) return;
      let visible = 0;
      grid.querySelectorAll('[data-article]').forEach((card) => {
        const show = !q || (card.dataset.search ?? '').includes(q);
        card.style.display = show ? '' : 'none';
        if (show) visible++;
      });
      const count = root.querySelector('.archive-count');
      if (count) count.textContent = `${visible} stor${visible === 1 ? 'y' : 'ies'} matching “${search.value}”`;
    });
  }
}

/* ============================================================
   BINDERS
   ============================================================ */

export function bindMedia(root) {
  root.querySelectorAll('[data-action="media-team"]').forEach((b) =>
    b.addEventListener('click', () => {
      store.setUI('mediaTeam', b.dataset.id);
      store.navigate('mediaArchive', {});
    }));
  root.querySelectorAll('[data-action="press-open"]').forEach((b) =>
    b.addEventListener('click', () => store.navigate('pressEntry', { id: b.dataset.id })));
}

export function bindArticle(root) {
  root.querySelectorAll('[data-action="bookmark"]').forEach((b) =>
    b.addEventListener('click', () => store.toggleBookmark(b.dataset.id)));
}

/* ============================================================
   SMALL SHARED HELPERS FOR OTHER SCREENS
   ============================================================ */

export function mediaPromoCard(league) {
  if (!league) return '';
  const articles = latestArticles(league, 3);
  const lead = articles[0];
  if (!lead) return '';
  return `<button class="media-promo" data-action="go" data-screen="article" data-id="${esc(lead.id)}">
    <span class="mp-wire"><img class="mp-mark" src="${BRAND_LOGOS.sportsCenter}" alt="ESPN SportsCenter" decoding="async"></span>
    <span class="mp-body">
      <span class="mp-kicker">${esc(NETWORK.name)} · ${esc(categoryMeta(lead.category).label)}</span>
      <span class="mp-headline">${esc(lead.headline)}</span>
      ${lead.dek ? `<span class="mp-dek">${esc(lead.dek)}</span>` : ''}
    </span>
    <span class="mp-arrow">${icon('right')}</span>
  </button>`;
}

/* ============================================================
   TRADE DEADLINE
   ============================================================ */

function deadlinePromoCard(league) {
  const d = deadlineSummary(league);
  if (!d) return '';
  const teams = league.teams ?? {};
  const confirmed = (d.trades ?? [])[0];
  const rumor = (d.rumors ?? [])[0];
  return `<div class="media-rail-card">
    <div class="mrc-head">
      <div><div class="eyebrow">Trade Deadline</div><h3>${esc(d.headline ?? 'Deadline watch')}</h3></div>
      <button class="btn xs ghost" data-action="go" data-screen="deadline">Open</button>
    </div>
    ${confirmed ? `<button class="mini-story" data-action="go" data-screen="deadline">
      <span class="ms-cat">Confirmed trade</span>
      <span class="ms-head">${esc(teams[confirmed.buyerId]?.abbr ?? '')} acquire ${esc(confirmed.pos ?? '')} ${esc(confirmed.playerName ?? '')}</span>
    </button>` : rumor ? `<button class="mini-story" data-action="go" data-screen="deadline">
      <span class="ms-cat">Reported discussion</span>
      <span class="ms-head">${esc(rumor.headline ?? '')}</span>
    </button>` : ''}
    <div class="mrc-foot">${esc(d.notice ?? '')}</div>
  </div>`;
}

function deadlineTeamRow(row) {
  const team = row.team;
  if (!team) return '';
  const needs = row.needs ?? [];
  return `<div class="list-row">
    <span class="pos-badge" style="background:transparent;border-color:var(--line-2);width:28px">${teamLogo(team, 'xs')}</span>
    <span class="lr-main">
      <span class="lr-title">${esc(team.fullName)}${row.isUser ? ' <span class="chip plain" style="font-size:9px">You</span>' : ''}</span>
      <span class="lr-sub">${esc(row.record ?? '')}${needs.length ? ` · needs ${esc(needs.join(', '))}` : ''}${row.avgAge ? ` · avg age ${esc(String(row.avgAge))}` : ''}</span>
    </span>
    <span class="lr-end"><span class="chip ${row.isUser ? 'info' : 'plain'}">${esc(row.reason ?? '')}</span></span>
  </div>`;
}

export function deadlineScreen(params = {}) {
  const league = store.league;
  if (!league) return emptyState('No franchise', 'Start a franchise to follow the trade deadline.', 'swap');
  const d = deadlineSummary(league);
  if (!d) return emptyState('No trade deadline', 'The deadline has not been set up yet.', 'swap');
  const blockOnly = params?.id === 'block';
  const teams = league.teams ?? {};
  const confirmed = d.trades ?? [];
  const rumors = d.rumors ?? [];
  const candidates = d.candidates ?? [];
  const buyers = d.buyers ?? [];
  const sellers = d.sellers ?? [];
  const articles = blockOnly ? [] : seriesArticles(league, { query: 'deadline', limit: 8 });
  const pickText = (t) => (t.package ?? []).map((x) => `Round ${x.round} pick`).join(' and ') || 'a pick package';

  return `
  <div class="screen wide media-screen">
    ${mediaHeader(league, 'deadline')}

    <div class="row between wrap" style="margin-bottom:12px">
      <div>
        <div class="eyebrow accent">Transactions</div>
        <h1 class="page-title">${blockOnly ? 'Trade Block' : 'Trade Deadline'}</h1>
        <div class="page-sub">${blockOnly
          ? 'Players who could be moved, and the clubs looking to buy or sell.'
          : 'Confirmed deals, reported discussions and deadline-day coverage.'}</div>
      </div>
      ${blockOnly ? `<button class="btn sm ghost" data-action="go" data-screen="deadline">${icon('swap')} Trade Deadline</button>` : ''}
    </div>

    <div class="card" style="margin-bottom:12px">
      <div class="card-head">
        <h3>${esc(d.headline ?? 'Trade Deadline')}</h3>
        <span class="chip ${d.done ? 'gold' : d.countdown <= 1 ? 'warn' : 'info'}">${d.done ? 'Deadline passed' : `Week ${d.week} · ${d.countdown} week${d.countdown === 1 ? '' : 's'}`}</span>
      </div>
      <div style="padding:12px 13px">
        <div class="meter ${d.done ? 'gold' : 'warn'} lg" style="margin-bottom:8px"><i style="width:${d.done ? 100 : clamp((d.currentWeek / Math.max(1, d.week)) * 100, 4, 100)}%"></i></div>
        <div class="small muted" style="line-height:1.5">${esc(d.notice ?? '')}</div>
      </div>
    </div>

    ${blockOnly ? '' : `
    <div class="grid g2" style="margin-bottom:12px">
      <div class="card">
        <div class="card-head"><h3>Confirmed Trades</h3><span class="chip gold">${confirmed.length}</span></div>
        ${confirmed.length ? confirmed.map((t) => `<div class="list-row">
          <span class="pos-badge" style="background:transparent;border-color:var(--line-2);width:28px">${teamLogo(teams[t.buyerId] ?? { abbr: '', colors: {} }, 'xs')}</span>
          <span class="lr-main">
            <span class="lr-title">${esc(teams[t.buyerId]?.fullName ?? 'Club')} acquire ${esc(t.pos ?? '')} ${esc(t.playerName ?? '')}</span>
            <span class="lr-sub">From ${esc(teams[t.sellerId]?.fullName ?? 'Club')} for ${esc(pickText(t))}</span>
          </span>
          <span class="lr-end"><span class="chip gold">Confirmed</span></span>
        </div>`).join('') : `<div class="empty" style="padding:20px">${icon('swap')}<div class="e-title">No confirmed trades</div><div class="e-sub">${d.done ? 'The deadline passed without a confirmed deal.' : 'Only announced deals appear here.'}</div></div>`}
      </div>

      <div class="card">
        <div class="card-head"><h3>Reported Trade Discussions</h3><span class="chip warn">${rumors.length}</span></div>
        ${rumors.length ? rumors.slice(0, 10).map((r) => `<div class="list-row">
          <span class="pos-badge" style="background:transparent;border-color:var(--line-2);width:28px">${r.teamId && teams[r.teamId] ? teamLogo(teams[r.teamId], 'xs') : icon('sparkle')}</span>
          <span class="lr-main">
            <span class="lr-title">${esc(r.headline ?? 'Reported discussion')}</span>
            <span class="lr-sub">${esc(r.body ?? '')}</span>
          </span>
          <span class="lr-end"><span class="chip warn">Reported · W${esc(String(r.week ?? ''))}</span></span>
        </div>`).join('') : `<div class="empty" style="padding:20px">${icon('news')}<div class="e-title">No reported discussions</div><div class="e-sub">Rumors appear as the deadline nears.</div></div>`}
      </div>
    </div>`}

    <div class="grid g2" style="margin-bottom:12px">
      <div class="card">
        <div class="card-head"><h3>Teams Looking to Buy</h3><span class="chip good">${buyers.length}</span></div>
        ${buyers.length ? buyers.map(deadlineTeamRow).join('') : `<div class="empty" style="padding:20px">${icon('chart')}<div class="e-title">No buyers right now</div><div class="e-sub">Contenders with a need are listed here.</div></div>`}
      </div>
      <div class="card">
        <div class="card-head"><h3>Teams Looking to Sell</h3><span class="chip warn">${sellers.length}</span></div>
        ${sellers.length ? sellers.map(deadlineTeamRow).join('') : `<div class="empty" style="padding:20px">${icon('chart')}<div class="e-title">No sellers right now</div><div class="e-sub">Rebuilding and aging clubs are listed here.</div></div>`}
      </div>
    </div>

    <div class="card" style="margin-bottom:12px">
      <div class="card-head"><h3>Players Who Could Be Traded</h3><span class="chip">${candidates.length}</span></div>
      ${candidates.length ? candidates.map((c) => `<div class="list-row clickable" data-action="player" data-id="${esc(c.playerId)}">
        <span class="pos-badge" style="background:transparent;border-color:var(--line-2);width:28px">${c.team ? teamLogo(c.team, 'xs') : posBadge(c.pos)}</span>
        <span class="lr-main">
          <span class="lr-title">${esc(c.name ?? 'Player')} <span class="chip plain" style="font-size:9px">${esc(c.pos ?? '')}</span>${c.isUser ? ' <span class="chip info" style="font-size:9px">You</span>' : ''}</span>
          <span class="lr-sub">Age ${esc(String(c.age ?? ''))} · ${esc(String(c.overall ?? ''))} OVR · ${esc((c.reasons ?? []).join(' · '))}</span>
        </span>
        <span class="lr-end"><span class="chip ${c.isUser ? 'info' : 'plain'}">${esc(c.teamAbbr ?? '')} · ${esc(String(c.value ?? ''))} pts</span></span>
      </div>`).join('') : `<div class="empty" style="padding:20px">${icon('users')}<div class="e-title">No candidates yet</div><div class="e-sub">The list takes shape before the deadline.</div></div>`}
    </div>

    ${blockOnly ? '' : `
    <div class="card">
      <div class="card-head"><h3>Deadline-Day Coverage</h3><span class="chip">${articles.length}</span></div>
      ${articles.length ? `<div class="card media-list" style="border:0;background:transparent">${articles.map((a) => headlineRow(league, a)).join('')}</div>` : `<div class="empty" style="padding:20px">${icon('news')}<div class="e-title">No deadline stories yet</div><div class="e-sub">ESPN will carry them as they happen.</div></div>`}
    </div>`}
  </div>`;
}

export function bindDeadline(root) {
  // navigation and player links are handled by the app's global actions
}
