/* ============================================================
   screen-league.js — standings, schedule, box score, playoffs,
                      teams, statistics
   ============================================================ */

import { esc, raw, recordStr, winPct, clamp, round, ordinal, sortBy, avg } from '../core/util.js';
import { icon } from '../ui/icons.js';
import {
  teamLogo, rating, posBadge, sectionHead, emptyState, chip, meter, statTile,
  playerAvatar, table, titleCount, positionFilter, matchPos,
} from '../ui/widgets.js';
import { store } from '../ui/store.js';
import { openModal, closeModal } from '../ui/shell.js';
import {
  leagueStandings, conferenceTeams, divisionTeams, leagueTeams, sortStandings,
  winPctOf, emptyPlayerStats,
} from '../core/league.js';
import { CONFERENCES, DIVISIONS } from '../data/teams.js';
import { POSITIONS } from '../data/positions.js';
import { capForSeason } from '../core/contracts.js';
import { teamRating } from '../core/roster.js';
import { passerRating } from '../systems/sim.js';
import { teamSchedule, PRESEASON_WEEKS, preseasonWeekFor, preseasonGameWeek } from '../systems/schedule.js';
import { mediaArticlesForTeam, mediaDateLabel } from '../systems/media.js';
import { authorById } from '../data/media.js';
import * as Legacy from '../systems/legacy.js';
import { needsChips, aiNeedsCard, teamAnnouncements, rosterNeedsCard } from './screen-spotlight.js';

/* ============================================================
   STANDINGS
   ============================================================ */

export function standingsScreen() {
  const league = store.league;
  if (!league) return emptyState('No league');
  const conf = store.ui.standingsConf ?? store.myTeam?.conf ?? 'National';
  const standings = leagueStandings(league);
  const confTeams = standings.conferences[conf];
  const divisions = standings.divisions[conf];

  return `
  <div class="screen wide">
    <div class="eyebrow accent">League</div>
    <h1 class="page-title" style="margin-bottom:12px">Standings</h1>

    <div class="segmented" style="margin-bottom:12px">
      ${CONFERENCES.map((c) => `<button class="${conf === c ? 'active' : ''}" data-action="standings-conf" data-conf="${c}">${esc(c)}</button>`).join('')}
    </div>

    ${DIVISIONS.map((div) => {
      const list = divisions[div];
      if (!list) return '';
      return `
      <div class="card standings-div" style="margin-bottom:12px">
        <div class="sd-head">${esc(div)} Division</div>
        ${list.map((t, i) => standRow(t, i, league)).join('')}
      </div>`;
    }).join('')}

    <div class="card">
      <div class="card-head"><h3>${esc(conf)} Conference</h3><span class="chip">${confTeams.length} teams</span></div>
      ${confTeams.map((t, i) => standRow(t, i, league, true)).join('')}
    </div>
  </div>`;
}

function standRow(t, i, league, confView = false) {
  const isMe = t.id === league.playerTeamId;
  const pct = winPct(t.record.w, t.record.l, t.record.t);
  const playoff = confView && i < 7;
  const bubble = confView && i === 7;
  return `
  <div class="stand-row ${isMe ? 'me' : ''}" data-action="team" data-id="${esc(t.id)}" style="cursor:pointer">
    <span class="rank-bar ${playoff ? 'playoff' : bubble ? 'bubble' : ''}"></span>
    <span class="mono" style="font-size:11px;color:var(--dim);text-align:center">${i + 1}</span>
    <span class="tm">
      ${teamLogo(t, 'xs')}
      <span class="nm">${esc(t.name)}</span>
    </span>
    <span class="rec">${t.record.w}-${t.record.l}${t.record.t ? `-${t.record.t}` : ''}</span>
    <span class="rec" style="color:${t.record.streak > 0 ? 'var(--good)' : t.record.streak < 0 ? 'var(--bad)' : 'var(--muted)'}">
      ${t.record.streak > 0 ? `W${t.record.streak}` : t.record.streak < 0 ? `L${Math.abs(t.record.streak)}` : '—'}
    </span>
    <span class="pct">${(pct * 100).toFixed(1)}</span>
  </div>`;
}

export function bindStandings(root) {
  root.querySelectorAll('[data-action="standings-conf"]').forEach((b) =>
    b.addEventListener('click', () => store.setUI('standingsConf', b.dataset.conf)));
}

/* ============================================================
   SCHEDULE
   ============================================================ */

export function scheduleScreen() {
  const league = store.league;
  const team = store.myTeam;
  if (!league || !team) return emptyState('No franchise');
  const view = store.ui.scheduleView ?? 'team';
  const currentWeek = league.phase === 'preseason'
    ? preseasonGameWeek(preseasonWeekFor(league))
    : (league.week || 1);
  const selectedWeek = store.ui.scheduleWeek ?? currentWeek;
  const games = view === 'team'
    ? league.schedule.filter((g) => g.home === team.id || g.away === team.id).sort((a, b) => a.week - b.week)
    : league.schedule.filter((g) => g.week === selectedWeek);

  const weeks = [...new Set(league.schedule.map((g) => g.week))].sort((a, b) => a - b);
  const weekLabel = (w) => (w < 1 ? `PS${w + PRESEASON_WEEKS + 1}` : String(w));

  return `
  <div class="screen wide">
    <div class="row between wrap" style="margin-bottom:12px">
      <div>
        <div class="eyebrow accent">League</div>
        <h1 class="page-title">Schedule</h1>
        <div class="page-sub">${league.seasonYear} season · ${league.phase === 'preseason'
    ? `Preseason Week ${preseasonWeekFor(league)} of ${PRESEASON_WEEKS}`
    : (league.week >= 1 && league.week <= 18 ? `Week ${league.week} of 18` : 'Offseason')}</div>
      </div>
      <div class="segmented">
        <button class="${view === 'team' ? 'active' : ''}" data-action="schedule-view" data-view="team">My Team</button>
        <button class="${view === 'week' ? 'active' : ''}" data-action="schedule-view" data-view="week">By Week</button>
      </div>
    </div>

    ${view === 'week' ? `
      <div class="pill-row" style="margin-bottom:10px">
        ${weeks.map((w) => `<button class="choice ${selectedWeek === w ? 'on' : ''}" style="min-width:42px" data-action="schedule-week" data-week="${w}">${weekLabel(w)}</button>`).join('')}
      </div>` : ''}

    <div class="card">
      ${games.length ? games.map((g) => scheduleRow(league, g)).join('') : emptyState('No games', '', 'calendar')}
    </div>
  </div>`;
}

function scheduleRow(league, g) {
  const home = league.teams[g.home];
  const away = league.teams[g.away];
  if (!home || !away) return '';
  const isMe = g.home === league.playerTeamId || g.away === league.playerTeamId;
  const r = g.result;
  const isNext = !g.completed && isMe;
  const isHome = g.home === league.playerTeamId;
  return `
  <div class="cal-item ${g.completed ? 'done' : isNext ? 'next' : ''}"
    ${g.completed ? `data-action="boxscore" data-week="${g.week}" data-home="${g.home}" data-away="${g.away}" style="cursor:pointer"` : ''}>
    <div class="ci-week">${g.preseason ? `PS${g.preseasonWeek ?? Math.max(1, g.week + PRESEASON_WEEKS + 1)}` : `W${g.week}`}</div>
    <div class="ci-body">
      <div class="ci-title" style="display:flex;align-items:center;gap:7px">
        ${teamLogo(away, 'xs')} ${esc(away.abbr)}
        <span class="dim" style="font-size:10px">@</span>
        ${teamLogo(home, 'xs')} ${esc(home.abbr)}
        ${g.preseason ? `<span class="chip" style="font-size:9px;padding:1px 5px">Preseason</span>` : ''}
        ${isMe ? `<span class="chip" style="font-size:9px;padding:1px 5px">${isHome ? 'Home' : 'Away'}</span>` : ''}
      </div>
      <div class="ci-sub">${esc(away.fullName)} at ${esc(home.fullName)}${g.playoff ? ` · ${esc(g.round ?? 'Playoff')}` : g.preseason ? ' · Preseason' : ''}</div>
    </div>
    <div class="ci-result">
      ${r ? `<span class="mono" style="font-weight:800">${r.awayScore}–${r.homeScore}</span>` : `<span class="dim small">—</span>`}
    </div>
  </div>`;
}

export function bindSchedule(root) {
  root.querySelectorAll('[data-action="schedule-view"]').forEach((b) =>
    b.addEventListener('click', () => store.setUI('scheduleView', b.dataset.view)));
  root.querySelectorAll('[data-action="schedule-week"]').forEach((b) =>
    b.addEventListener('click', () => store.setUI('scheduleWeek', Number(b.dataset.week))));
}

/* ============================================================
   BOX SCORE
   ============================================================ */

export function gameScreen(params) {
  const league = store.league;
  if (!league) return emptyState('No league');
  const { home, away, week } = params;
  const game = league.schedule.find((g) => g.home === home && g.away === away && g.week === Number(week));
  if (!game || !game.result) return emptyState('No result available', 'Simulate the game first.', 'ball');
  const r = game.result;
  const h = league.teams[r.home];
  const a = league.teams[r.away];
  if (!h || !a) return emptyState('Teams missing');

  const hs = r.homeScore, as = r.awayScore;
  const homeWon = hs > as;
  const tab = store.ui.boxTab ?? 'summary';

  return `
  <div class="screen wide">
    <div class="row between" style="margin-bottom:12px">
      <button class="btn sm ghost" data-action="back">${icon('back')} Back</button>
      <span class="chip">${game.preseason ? `Preseason Week ${game.preseasonWeek ?? Math.max(1, game.week + PRESEASON_WEEKS + 1)}` : `Week ${r.week ?? week}`}${r.ot ? ' · OT' : ''}</span>
    </div>

    <div class="scoreboard">
      <div class="sb-status ${homeWon || !homeWon ? '' : ''} ${r.playoff ? 'sb-final' : ''}">
        ${r.playoff ? esc(r.playoffRound ?? 'Playoff Game') : 'Final'}${r.weather ? ` · ${esc(r.weather.label)} ${r.weather.temp}°` : ''}
      </div>
      <div class="sb-top" style="--sc1:${a.colors?.primary ?? '#1d4ed8'}">
        <div class="sb-team">
          ${teamLogo(a, 'md')}
          <div class="tname">${esc(a.city)} ${esc(a.name)}</div>
          <div class="trec">${esc(recordStr(a.record.w, a.record.l, a.record.t))}</div>
        </div>
        <div class="sb-score">
          <span class="sc ${as >= hs ? 'win' : 'lose'}">${as}</span>
          <span class="dash">–</span>
          <span class="sc ${hs >= as ? 'win' : 'lose'}">${hs}</span>
        </div>
        <div class="sb-team">
          ${teamLogo(h, 'md')}
          <div class="tname">${esc(h.city)} ${esc(h.name)}</div>
          <div class="trec">${esc(recordStr(h.record.w, h.record.l, h.record.t))}</div>
        </div>
      </div>
      <div class="qtr-table" style="padding:10px">
        <table style="width:100%">
          <thead><tr><th></th><th>1</th><th>2</th><th>3</th><th>4</th>${r.ot ? '<th>OT</th>' : ''}<th>T</th></tr></thead>
          <tbody>
            ${[a, h].map((t) => {
              const q = r.qtr?.[t.id] ?? [0, 0, 0, 0, 0];
              const total = t.id === r.home ? hs : as;
              return `<tr>
                <td class="team-cell">${teamLogo(t, 'xs')} ${esc(t.abbr)}</td>
                ${[0, 1, 2, 3].map((i) => `<td>${q[i] ?? 0}</td>`).join('')}
                ${r.ot ? `<td>${q[4] ?? 0}</td>` : ''}
                <td style="font-weight:800">${total}</td>
              </tr>`;
            }).join('')}
          </tbody>
        </table>
      </div>
    </div>

    ${r.mvp ? `
      <div class="card" style="margin-top:12px">
        <div class="row" style="padding:12px;gap:10px">
          <span class="chip gold">${icon('star')} Player of the Game</span>
          <div class="spacer"></div>
          <div class="right">
            <div style="font-size:13px;font-weight:800">${esc(r.mvp.name)}</div>
            <div class="tiny muted">${esc(r.mvp.pos)} · ${esc(league.teams[r.mvp.teamId]?.abbr ?? '')}</div>
          </div>
        </div>
      </div>` : ''}

    <div class="tabs" style="margin-top:12px">
      ${[['summary', 'Summary'], ['stats', 'Team Stats'], ['players', 'Players'], ['drives', 'Drives'], ['pbp', 'Play-by-Play']]
        .map(([k, l]) => `<button class="${tab === k ? 'active' : ''}" data-action="box-tab" data-tab="${k}">${l}</button>`).join('')}
    </div>

    ${tab === 'summary' ? boxSummary(r, a, h) : ''}
    ${tab === 'stats' ? boxTeamStats(r, a, h) : ''}
    ${tab === 'players' ? `
      <div class="row between wrap" style="gap:8px;margin-bottom:10px">
        ${positionFilter(store.ui.boxPos ?? 'ALL', 'box-pos')}
        <span class="small muted">Both teams</span>
      </div>
      ${boxPlayers(league, r, a, h, store.ui.boxPos ?? 'ALL')}
    ` : ''}
    ${tab === 'drives' ? boxDrives(r, a, h) : ''}
    ${tab === 'pbp' ? boxPbp(r, a, h) : ''}
  </div>`;
}

function boxSummary(r, a, h) {
  const as = r.stats?.[a.id] ?? {};
  const hs = r.stats?.[h.id] ?? {};
  return `
  <div class="grid g2">
    <div class="card">
      <div class="card-head"><h3>Team Statistics</h3></div>
      <div style="padding:13px">
        <div class="row between small muted" style="margin-bottom:8px">
          <span>${esc(a.abbr)}</span><span></span><span>${esc(h.abbr)}</span>
        </div>
        ${compareRow('Total Yards', as.totalYds ?? 0, hs.totalYds ?? 0)}
        ${compareRow('Passing', as.passYds ?? 0, hs.passYds ?? 0)}
        ${compareRow('Rushing', as.rushYds ?? 0, hs.rushYds ?? 0)}
        ${compareRow('First Downs', as.firstDowns ?? 0, hs.firstDowns ?? 0)}
        ${compareRow('Turnovers', as.giveaways ?? 0, hs.giveaways ?? 0, true)}
        ${compareRow('3rd Down', `${as.thirdDownConv ?? 0}/${as.thirdDownAtt ?? 0}`, `${hs.thirdDownConv ?? 0}/${hs.thirdDownAtt ?? 0}`)}
        ${compareRow('Sacks', as.sacks ?? 0, hs.sacks ?? 0)}
        ${compareRow('Penalties', as.penalties ?? 0, hs.penalties ?? 0)}
        ${compareRow('Possession', fmtTp(as.timeOfPossession), fmtTp(hs.timeOfPossession))}
      </div>
    </div>

    <div class="col" style="gap:12px">
      <div class="card">
        <div class="card-head"><h3>Scoring Summary</h3></div>
        <div class="pbp-log">
          ${(r.pbp ?? []).filter((p) => p.kind === 'scoring').map((p) => `
            <div class="pbp-line scoring">
              <span class="q">Q${p.qtr}</span>
              <span class="txt">${esc(p.text)}</span>
              <span class="mono tiny dim">${p.home}-${p.away}</span>
            </div>`).join('') || `<div class="empty" style="padding:20px">${icon('ball')}<div class="e-sub">No scoring plays recorded.</div></div>`}
        </div>
      </div>
      <div class="card">
        <div class="card-head"><h3>Game Info</h3></div>
        <div style="padding:13px">
          <div class="fin-row"><span class="fr-l">Weather</span><span class="fr-v" style="font-family:var(--sans)">${esc(r.weather?.label ?? '—')} ${r.weather?.temp ?? ''}°</span></div>
          <div class="fin-row"><span class="fr-l">Wind</span><span class="fr-v">${r.weather?.windSpeed ?? 0} mph</span></div>
          <div class="fin-row"><span class="fr-l">Attendance</span><span class="fr-v">${(r.attendance ?? 0).toLocaleString()}</span></div>
          <div class="fin-row"><span class="fr-l">Drives</span><span class="fr-v">${(r.drives ?? []).length}</span></div>
        </div>
      </div>
    </div>
  </div>`;
}

function fmtTp(sec) {
  if (!sec) return '0:00';
  const m = Math.floor(sec / 60), s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function compareRow(label, av, hv, invert = false) {
  const an = typeof av === 'number' ? av : 0;
  const hn = typeof hv === 'number' ? hv : 0;
  const total = an + hn || 1;
  const aw = (an / total) * 100;
  const hw = (hn / total) * 100;
  return `<div class="sc-row" style="margin-bottom:9px">
    <span class="v">${esc(String(av))}</span>
    <span class="sc-mid">
      <span class="lb">${esc(label)}</span>
      <span class="sc-bars" style="display:flex">
        <i class="a" style="width:${aw}%;display:block;height:100%"></i>
        <i class="b" style="width:${hw}%;display:block;height:100%"></i>
      </span>
    </span>
    <span class="v r">${esc(String(hv))}</span>
  </div>`;
}

function boxTeamStats(r, a, h) {
  const as = r.stats?.[a.id] ?? {};
  const hs = r.stats?.[h.id] ?? {};
  const rows = [
    ['Total Yards', 'totalYds'], ['Passing Yards', 'passYds'], ['Rushing Yards', 'rushYds'],
    ['First Downs', 'firstDowns'], ['Pass Attempts', 'passAtt'], ['Completions', 'passCmp'],
    ['Passing TD', 'passTD'], ['Interceptions Thrown', 'ints'],
    ['Rush Attempts', 'rushAtt'], ['Rushing TD', 'rushTD'],
    ['Sacks', 'sacks'], ['Punts', 'punts'], ['FG Made', 'fgMade'],
    ['Giveaways', 'giveaways'], ['Takeaways', 'takeaways'], ['Penalties', 'penalties'],
    ['Penalty Yards', 'penaltyYds'], ['Time of Possession', 'timeOfPossession'],
  ];
  return `
  <div class="tbl-wrap">
    <table class="tbl" style="min-width:380px">
      <thead><tr><th>Statistic</th><th class="c">${esc(a.abbr)}</th><th class="c">${esc(h.abbr)}</th></tr></thead>
      <tbody>
        ${rows.map(([label, key]) => {
          const av = key === 'timeOfPossession' ? fmtTp(as[key]) : (as[key] ?? 0);
          const hv = key === 'timeOfPossession' ? fmtTp(hs[key]) : (hs[key] ?? 0);
          return `<tr><td class="l">${esc(label)}</td><td class="c mono">${av}</td><td class="c mono">${hv}</td></tr>`;
        }).join('')}
      </tbody>
    </table>
  </div>`;
}

function boxPlayers(league, r, a, h, filter) {
  const pos = filter ?? 'ALL';
  const groups = [
    { label: 'Passing', filter: (p) => p.passAtt > 0, cols: [['C/ATT', (p) => `${p.passCmp}/${p.passAtt}`], ['YDS', (p) => p.passYds], ['TD', (p) => p.passTD], ['INT', (p) => p.passInt], ['RTG', (p) => p.rating?.toFixed(1) ?? '0']] },
    { label: 'Rushing', filter: (p) => p.rushAtt > 0, cols: [['CAR', (p) => p.rushAtt], ['YDS', (p) => p.rushYds], ['AVG', (p) => p.ypc], ['TD', (p) => p.rushTD]] },
    { label: 'Receiving', filter: (p) => p.rec > 0, cols: [['REC', (p) => p.rec], ['YDS', (p) => p.recYds], ['AVG', (p) => p.ypr], ['TD', (p) => p.recTD]] },
    { label: 'Defense', filter: (p) => (p.tackles > 0 || p.ints > 0 || p.defSacks > 0), cols: [['TKL', (p) => p.tackles], ['SCK', (p) => p.defSacks], ['INT', (p) => p.ints], ['PD', (p) => p.pd]] },
    { label: 'Kicking', filter: (p) => p.fgAtt > 0 || p.xpAtt > 0 || p.punts > 0, cols: [['FG', (p) => `${p.fgMade}/${p.fgAtt}`], ['XP', (p) => `${p.xpMade}/${p.xpAtt}`], ['PUNTS', (p) => p.punts], ['AVG', (p) => p.puntAvg]] },
  ];

  const out = groups.map((g) => {
    const players = (r.players ?? []).filter(g.filter).filter((p) => matchPos(p.pos, pos));
    if (!players.length) return '';
    return `
    <div class="card" style="margin-bottom:12px">
      <div class="card-head"><h3>${esc(g.label)}</h3></div>
      <div class="tbl-wrap" style="border:none;background:transparent">
        <table class="tbl compact" style="min-width:420px">
          <thead><tr><th>Player</th><th class="c">Team</th>${g.cols.map(([l]) => `<th class="c">${esc(l)}</th>`).join('')}</tr></thead>
          <tbody>
            ${players.filter((p) => p.teamId === a.id).concat(players.filter((p) => p.teamId === h.id)).map((p) => {
              const rosterTeam = league.teams[p.teamId] ?? (p.teamId === a.id ? a : h);
              const found = (rosterTeam?.roster ?? []).find((x) => x.id === p.id);
              return `<tr>
                <td class="l"><span class="name-cell">${playerAvatar(found ?? { firstName: p.name?.[0] ?? '', lastName: '', pos: p.pos }, rosterTeam, 'xs')}<span class="nm">${esc(p.name)}</span></span></td>
                <td class="c"><span class="chip plain" style="font-size:9px">${esc(league.teams[p.teamId]?.abbr ?? '')}</span></td>
                ${g.cols.map(([, fn]) => `<td class="c mono">${esc(String(fn(p) ?? 0))}</td>`).join('')}
              </tr>`;
            }).join('')}
          </tbody>
        </table>
      </div>
    </div>`;
  }).join('');
  return out || emptyState('No players at this position', 'Clear the filter to see the box score.', 'users');
}

function boxDrives(r, a, h) {
  const drives = r.drives ?? [];
  if (!drives.length) return emptyState('No drives recorded');
  const resultLabel = {
    td: 'Touchdown', fg: 'Field Goal', punt: 'Punt', int: 'Interception',
    fumble: 'Fumble', turnover_downs: 'Turnover on Downs', fg_miss: 'Missed FG',
    safety: 'Safety', end_half: 'End of Half',
  };
  return `
  <div class="card">
    ${drives.map((d) => {
      const t = d.team === a.id ? a : h;
      const tone = d.result === 'td' ? 'good' : d.result === 'fg' ? 'info' : d.result === 'int' || d.result === 'fumble' || d.result === 'safety' ? 'bad' : '';
      return `<div class="list-row">
        <span class="pos-badge" style="background:transparent;border-color:var(--line-2);width:26px">${teamLogo(t, 'xs')}</span>
        <span class="lr-main">
          <span class="lr-title">${esc(resultLabel[d.result] ?? d.result ?? '—')}</span>
          <span class="lr-sub">${d.plays} plays · ${d.yards} yards · started at own ${100 - d.startYard}</span>
        </span>
        <span class="chip ${tone}">${d.points ? `+${d.points}` : '—'}</span>
      </div>`;
    }).join('')}
  </div>`;
}

function boxPbp(r, a, h) {
  const pbp = r.pbp ?? [];
  if (!pbp.length) return emptyState('No play-by-play recorded');
  return `
  <div class="card">
    <div class="pbp-log">
      ${pbp.map((p) => {
        const team = p.team === a.id ? a : h;
        return `<div class="pbp-line ${p.kind === 'scoring' ? 'scoring' : p.kind === 'turnover' ? 'turnover' : ''}">
          <span class="q">Q${p.qtr}</span>
          <span class="txt">
            <span class="chip plain" style="font-size:8.5px;padding:0 4px;vertical-align:middle">${esc(team.abbr)}</span>
            ${esc(p.text)}
          </span>
          <span class="mono tiny dim">${p.home}-${p.away}</span>
        </div>`;
      }).join('')}
    </div>
  </div>`;
}

export function bindGame(root) {
  root.querySelectorAll('[data-action="box-tab"]').forEach((b) =>
    b.addEventListener('click', () => store.setUI('boxTab', b.dataset.tab)));
  const filter = root.querySelector('[data-action="box-pos"]');
  if (filter) filter.addEventListener('change', () => store.setUI('boxPos', filter.value));
}

/* ============================================================
   PLAYOFFS
   ============================================================ */

export function playoffsScreen() {
  const league = store.league;
  if (!league) return emptyState('No league');
  const po = league.playoffs;
  if (!po) {
    return `<div class="screen">
      <div class="eyebrow accent">League</div>
      <h1 class="page-title" style="margin-bottom:12px">Playoffs</h1>
      <div class="card">${emptyState('Playoffs have not started', 'Finish the regular season to set the bracket.', 'trophy')}</div>
      ${projectionCard(league)}
    </div>`;
  }

  const champion = po.champion ? league.teams[po.champion] : null;
  const rounds = po.rounds ?? [];

  return `
  <div class="screen wide">
    <div class="row between" style="margin-bottom:12px">
      <div>
        <div class="eyebrow accent">League</div>
        <h1 class="page-title">Playoffs</h1>
        <div class="page-sub">${league.seasonYear} postseason</div>
      </div>
      ${!champion ? `<button class="btn primary sm" data-action="sim-playoff">${icon('fast')} Simulate Round</button>` : ''}
    </div>

    ${champion ? `
      <div class="card" style="margin-bottom:12px">
        <div class="trophy-wrap">
          ${icon('trophy')}
          <div style="text-align:center;margin-top:10px">
            ${teamLogo(champion, 'xl')}
            <div style="font-size:19px;font-weight:870;margin-top:8px;letter-spacing:-.02em">${esc(champion.fullName)}</div>
            <div class="small muted" style="margin-top:3px">${esc(league.seasonYear)} Champions</div>
            ${po.mvp ? `<div class="chip gold" style="margin-top:8px">${icon('star')} ${esc(po.mvp.name)}</div>` : ''}
          </div>
        </div>
      </div>` : ''}

    ${!champion && po.rounds.length ? `
      <div class="card" style="margin-bottom:12px">
        <div class="card-head"><h3>${esc(rounds[po.currentRound]?.name ?? 'Bracket')}</h3>
        <span class="chip gold">${rounds[po.currentRound]?.games.filter((g) => g.completed).length ?? 0}/${rounds[po.currentRound]?.games.length ?? 0} played</span></div>
      </div>` : ''}

    ${seedsCard(league, po)}

    <div style="margin-top:12px">
      ${sectionHead('Bracket')}
      <div class="bracket">
        ${rounds.map((r) => `
          <div class="bracket-col">
            <div class="bc-head">${esc(r.name)}</div>
            ${r.games.map((g) => {
              const home = league.teams[g.home];
              const away = league.teams[g.away];
              if (!home || !away) return '';
              const hw = g.completed && g.homeScore > g.awayScore;
              const aw = g.completed && g.awayScore > g.homeScore;
              return `<div class="bracket-game">
                <div class="bg-side ${aw ? 'win' : ''}">
                  ${teamLogo(away, 'xs')}
                  <span class="bg-nm">${esc(away.abbr)}</span>
                  <span class="bg-sc">${g.completed ? g.awayScore : ''}</span>
                </div>
                <div class="bg-side ${hw ? 'win' : ''}">
                  ${teamLogo(home, 'xs')}
                  <span class="bg-nm">${esc(home.abbr)}</span>
                  <span class="bg-sc">${g.completed ? g.homeScore : ''}</span>
                </div>
              </div>`;
            }).join('')}
          </div>`).join('')}
      </div>
    </div>

    ${champion && league.phase === 'playoffs' ? `
      <div class="card" style="margin-top:12px;padding:13px">
        <button class="btn primary block" data-action="finish-season">${icon('medal')} Announce Season Awards</button>
      </div>` : ''}
  </div>`;
}

function seedsCard(league, po) {
  return `
  <div class="grid g2">
    ${CONFERENCES.map((conf) => {
      const seeds = po.seeds?.[conf] ?? [];
      if (!seeds.length) return '';
      return `<div class="card">
        <div class="card-head"><h3>${esc(conf)} Seeds</h3><span class="chip info">7 teams</span></div>
        ${seeds.map((s) => {
          const t = league.teams[s.teamId];
          if (!t) return '';
          return `<div class="list-row">
            <span class="pos-badge" style="background:${s.seed <= 4 ? 'rgba(34,197,94,.14)' : 'rgba(255,255,255,.06)'};border-color:${s.seed <= 4 ? 'rgba(34,197,94,.3)' : 'var(--line-2)'}">${s.seed}</span>
            <span class="lr-main">
              <span class="lr-title" style="display:flex;align-items:center;gap:7px">${teamLogo(t, 'xs')} ${esc(t.city)} ${esc(t.name)}</span>
              <span class="lr-sub">${s.divisionWinner ? 'Division winner' : 'Wild card'} · ${s.record.w}-${s.record.l}</span>
            </span>
          </div>`;
        }).join('')}
      </div>`;
    }).join('')}
  </div>`;
}

function projectionCard(league) {
  return `
  <div class="grid g2" style="margin-top:12px">
    ${CONFERENCES.map((conf) => {
      const teams = sortStandings(conferenceTeams(league, conf));
      return `<div class="card">
        <div class="card-head"><h3>${esc(conf)} Race</h3></div>
        ${teams.slice(0, 7).map((t, i) => `
          <div class="list-row">
            <span class="pos-badge" style="background:${i < 4 ? 'rgba(34,197,94,.14)' : 'rgba(255,255,255,.06)'};border-color:${i < 4 ? 'rgba(34,197,94,.3)' : 'var(--line-2)'}">${i + 1}</span>
            <span class="lr-main">
              <span class="lr-title" style="display:flex;align-items:center;gap:7px">${teamLogo(t, 'xs')} ${esc(t.abbr)}</span>
              <span class="lr-sub">${esc(t.div)}</span>
            </span>
            <span class="mono" style="font-weight:800">${esc(recordStr(t.record.w, t.record.l, t.record.t))}</span>
          </div>`).join('')}
      </div>`;
    }).join('')}
  </div>`;
}

export function bindPlayoffs(root) {
  root.querySelectorAll('[data-action="sim-playoff"]').forEach((b) =>
    b.addEventListener('click', async () => {
      const league = store.league;
      const team = store.myTeam;
      const poBefore = league?.playoffs;
      const roundBefore = poBefore?.rounds?.[poBefore.currentRound];
      const roundName = roundBefore?.name ?? 'playoff';
      const userGame = roundBefore?.games?.find((g) => !g.completed && team && (g.home === team.id || g.away === team.id)) ?? null;
      let out = null;

      await store.withBusy('Simulating round…', async () => {
        const { simulatePlayoffStep } = await import('../systems/seasons.js');
        out = simulatePlayoffStep(store.league);
        await store.save();
      });
      store.emit();

      const userEvent = out?.events?.find((e) => ['advance', 'eliminate', 'champion'].includes(e.type) && e.title);
      if (userEvent) {
        const footer = userEvent.type === 'advance'
          ? 'The bracket has the next round.'
          : userEvent.type === 'champion' ? 'The offseason begins when you announce the awards.' : '';
        openModal({
          title: userEvent.title,
          body: `<p style="margin:0 0 8px">${esc(userEvent.body ?? '')}</p>
            ${footer ? `<p class="small muted" style="margin:0">${footer}</p>` : ''}`,
          actions: [{ label: 'Continue', cls: 'primary', onClick: () => closeModal() }],
        });
        return;
      }

      if (!userGame || !team) return;
      const po = league.playoffs;
      const g = roundBefore.games.find((x) => x.home === userGame.home && x.away === userGame.away);
      if (!g) return;
      const won = g.winner === team.id;
      const mine = g.home === team.id ? g.homeScore : g.awayScore;
      const theirs = g.home === team.id ? g.awayScore : g.homeScore;
      const score = `${mine}-${theirs}`;
      const nextRound = po?.rounds?.[po.currentRound];

      if (po?.champion === team.id) {
        openModal({
          title: 'You are champions',
          body: `<p style="margin:0 0 8px">You won the ${league.seasonYear} championship, ${score}, in the ${roundName}.</p>
            <p class="small muted" style="margin:0">The trophy is yours. The offseason begins when you announce the awards.</p>`,
          actions: [{ label: 'Continue', cls: 'primary', onClick: () => closeModal() }],
        });
      } else if (won) {
        openModal({
          title: `You advance to the ${nextRound?.name ?? 'next round'}`,
          body: `<p style="margin:0 0 8px">You won the ${roundName} game ${score}.</p>
            <p class="small muted" style="margin:0">${nextRound ? `${nextRound.name} is set. Your next opponent is on the bracket.` : 'The bracket is updating.'}</p>`,
          actions: [{ label: 'Continue', cls: 'primary', onClick: () => closeModal() }],
        });
      } else {
        openModal({
          title: 'You are eliminated',
          body: `<p style="margin:0 0 8px">Your ${league.seasonYear} season ends in the ${roundName}, ${score}.</p>
            <p class="small muted" style="margin:0">The rest of the postseason plays out without you. Review the bracket and the season.</p>`,
          actions: [{ label: 'Continue', cls: 'primary', onClick: () => closeModal() }],
        });
      }
    }));
  root.querySelectorAll('[data-action="finish-season"]').forEach((b) =>
    b.addEventListener('click', () => store.finishSeason()));
}

/* ============================================================
   TEAMS (league directory)
   ============================================================ */

export function teamsScreen() {
  const league = store.league;
  if (!league) return emptyState('No league');
  const conf = store.ui.teamsConf ?? CONFERENCES[0];
  const list = sortStandings(conferenceTeams(league, conf));

  return `
  <div class="screen wide">
    <div class="eyebrow accent">League</div>
    <h1 class="page-title" style="margin-bottom:12px">Organizations</h1>
    <div class="segmented" style="margin-bottom:12px">
      ${CONFERENCES.map((c) => `<button class="${conf === c ? 'active' : ''}" data-action="teams-conf" data-conf="${c}">${esc(c)} Conference</button>`).join('')}
    </div>
    <div class="grid g-auto">
      ${list.map((t) => teamCard(league, t)).join('')}
    </div>
  </div>`;
}

function teamCard(league, t) {
  const isMe = t.id === league.playerTeamId;
  return `
  <button class="card pad" style="text-align:left;cursor:pointer;${isMe ? 'border-color:var(--accent)' : ''}" data-action="team" data-id="${esc(t.id)}">
    <div class="row" style="gap:10px;margin-bottom:8px">
      ${teamLogo(t, 'md')}
      <div style="min-width:0">
        <div class="tiny muted up" style="letter-spacing:.1em">${esc(t.city)}</div>
        <div style="font-size:14px;font-weight:820;letter-spacing:-.01em">${esc(t.name)}</div>
      </div>
    </div>
    <div class="row between" style="margin-top:6px">
      <span class="mono" style="font-weight:800;font-size:13px">${esc(recordStr(t.record.w, t.record.l, t.record.t))}</span>
      <span class="chip">${esc(t.div)}</span>
    </div>
    <div class="row between" style="margin-top:6px">
      <span class="tiny dim">Rating ${Math.round(teamRating(t))}</span>
      <span class="tiny dim">${titleCount(t)} title${titleCount(t) === 1 ? '' : 's'}</span>
    </div>
    <div class="row wrap" style="gap:4px;margin-top:7px">
      ${needsChips(league, t, 2)}
    </div>
  </button>`;
}

export function bindTeams(root) {
  root.querySelectorAll('[data-action="teams-conf"]').forEach((b) =>
    b.addEventListener('click', () => store.setUI('teamsConf', b.dataset.conf)));
}

/* ============================================================
   TEAM DETAIL
   ============================================================ */

export function teamDetailScreen(params) {
  const league = store.league;
  const t = league?.teams[params.id];
  if (!t) return emptyState('Team not found', '', 'shield');
  const isMe = t.id === league.playerTeamId;
  const ratingVal = teamRating(t);
  const top = [...t.roster].sort((a, b) => (b.overall ?? 0) - (a.overall ?? 0)).slice(0, 6);
  const report = mediaArticlesForTeam(league, t.id, 3);
  const sched = teamSchedule(league.schedule, t.id).sort((a, b) => a.week - b.week);

  return `
  <div class="screen">
    <button class="btn sm ghost" data-action="back" style="margin-bottom:10px">${icon('back')} Back</button>

    <div class="dash-hero" style="background:linear-gradient(140deg,${t.colors.primary},#08101c 82%)">
      <div class="dh-bg" style="background:radial-gradient(60% 120% at 88% 8%, ${t.colors.accent}, transparent 62%)"></div>
      <div class="dh-inner">
        ${teamLogo(t, 'lg')}
        <div class="dh-info">
          <div class="dh-city">${esc(t.city)}</div>
          <div class="dh-name">${esc(t.name)}</div>
          <div class="dh-sub">
            <span class="chip">${esc(t.conf)} · ${esc(t.div)}</span>
            <span class="chip">${titleCount(t)}× Champion</span>
            <span class="chip">Est. ${t.founded}</span>
          </div>
        </div>
        <div class="dh-record">
          <div class="rnum">${esc(recordStr(t.record.w, t.record.l, t.record.t))}</div>
          <div class="rlab">${t.id === league.playerTeamId ? 'Your team' : 'AI organization'}</div>
        </div>
      </div>
    </div>

    <div class="grid g4" style="margin-top:12px">
      ${statTile('Team Rating', String(Math.round(ratingVal)), '')}
      ${statTile('Roster', String(t.roster.length), 'players')}
      ${statTile('Fan Base', `${Math.round(t.fans)}%`, '')}
      ${statTile('Reputation', String(Math.round(t.reputation)), '')}
    </div>

    ${teamAnnouncements(league, t)}

    ${!isMe ? aiNeedsCard(league, t) : rosterNeedsCard(league, t, { compact: true })}

    <div class="grid g2" style="margin-top:12px">
      <div class="card">
        <div class="card-head"><h3>Top Players</h3></div>
        ${top.map((p) => `
          <div class="list-row clickable" data-action="player" data-id="${esc(p.id)}">
            ${playerAvatar(p, t, 'sm')}
            <span class="lr-main">
              <span class="lr-title">${esc(p.firstName)} ${esc(p.lastName)}</span>
              <span class="lr-sub">${esc(p.pos)} · Age ${p.age}</span>
            </span>
            ${rating(p.overall)}
          </div>`).join('')}
      </div>

      <div class="card">
        <div class="card-head"><h3>Schedule</h3></div>
        ${sched.slice(0, 10).map((g) => {
          const home = league.teams[g.home], away = league.teams[g.away];
          if (!home || !away) return '';
          return `<div class="list-row">
            <span class="pos-badge" style="background:transparent;border-color:var(--line-2);width:34px">W${g.week}</span>
            <span class="lr-main">
              <span class="lr-title">${esc(g.home === t.id ? 'vs' : '@')} ${esc(g.home === t.id ? away.abbr : home.abbr)}</span>
              <span class="lr-sub">${esc(g.home === t.id ? away.fullName : home.fullName)}</span>
            </span>
            <span class="mono small" style="font-weight:800">${g.result ? `${g.result.homeScore}-${g.result.awayScore}` : '—'}</span>
          </div>`;
        }).join('')}
      </div>
    </div>

    ${report.length ? `<div class="card" style="margin-top:12px">
      <div class="card-head"><h3>${esc(t.abbr)} Report</h3>
        <button class="btn xs ghost" data-action="media-team" data-id="${esc(t.id)}">All stories</button>
      </div>
      ${report.map((a) => `<div class="list-row clickable" data-action="go" data-screen="article" data-id="${esc(a.id)}">
        <span class="lr-main">
          <span class="lr-title">${esc(a.headline)}</span>
          <span class="lr-sub">${esc(mediaDateLabel(a))} · ${esc(authorById(a.authorId).name)}</span>
        </span>
      </div>`).join('')}
    </div>` : ''}

    <div class="card" style="margin-top:12px">
      <div class="card-head"><h3>Organization</h3></div>
      <div style="padding:13px">
        <div class="fin-row"><span class="fr-l">Philosophy</span><span class="fr-v" style="font-family:var(--sans);font-weight:700">${esc(philLabel(t.philosophy))}</span></div>
        <div class="fin-row"><span class="fr-l">Head Coach</span><span class="fr-v" style="font-family:var(--sans);font-weight:700">${esc(t.coaches?.HC ? `${t.coaches.HC.firstName} ${t.coaches.HC.lastName}` : 'Vacant')}</span></div>
        <div class="fin-row"><span class="fr-l">Stadium</span><span class="fr-v" style="font-family:var(--sans);font-weight:700">${esc(t.stadium.name)}</span></div>
        <div class="fin-row"><span class="fr-l">Capacity</span><span class="fr-v">${t.stadium.capacity.toLocaleString()}</span></div>
        <div class="fin-row"><span class="fr-l">Playoff appearances</span><span class="fr-v">${t.history.playoffApps}</span></div>
      </div>
    </div>

    ${legacyTeamCard(league, t)}

    ${isMe ? `<div style="margin-top:12px"><button class="btn primary block" data-action="go" data-screen="roster">${icon('users')} Manage Roster</button></div>` : ''}
  </div>`;
}

function legacyTeamCard(league, t) {
  const h = Legacy.teamHistory(league, t.id);
  if (!h) return '';
  const all = h.allTime;
  const po = h.playoffs;
  return `<div class="card" style="margin-top:12px">
    <div class="card-head"><h3>NFL History</h3>
      <button class="btn xs ghost" data-action="legacy-team" data-id="${esc(t.id)}">Full history</button>
    </div>
    <div style="padding:13px">
      <div class="fin-row"><span class="fr-l">NFL titles</span><span class="fr-v">${h.titleCount}</span></div>
      <div class="fin-row"><span class="fr-l">All-time record</span><span class="fr-v">${all.w}-${all.l}${all.t ? `-${all.t}` : ''}</span></div>
      <div class="fin-row"><span class="fr-l">All-time playoffs</span><span class="fr-v">${po.w}-${po.l}</span></div>
      <div class="fin-row"><span class="fr-l">Hall of Famers</span><span class="fr-v">${h.hallOfFamers.length}</span></div>
      <div class="fin-row"><span class="fr-l">Retired numbers</span><span class="fr-v" style="font-family:var(--sans);font-weight:700">${esc(h.retiredNumbers.length ? h.retiredNumbers.map((r) => `#${r.number}`).join(', ') : 'None')}</span></div>
      ${h.original ? `<div class="tiny dim" style="margin-top:6px">Original identity: ${esc(h.original)}</div>` : ''}
    </div>
  </div>`;
}

export function bindTeamDetail(root) {
  root.querySelectorAll('[data-action="media-team"]').forEach((b) =>
    b.addEventListener('click', () => {
      store.setUI('mediaTeam', b.dataset.id);
      store.navigate('mediaArchive', {});
    }));
  root.querySelectorAll('[data-action="legacy-team"]').forEach((b) =>
    b.addEventListener('click', () => {
      store.ui.legacyTab = 'teams';
      store.ui.legacyTeam = b.dataset.id;
      store.navigate('nflhistory', {});
    }));
}

function philLabel(id) {
  const map = {
    win_now: 'Win Now', rebuild: 'Rebuilding', balanced: 'Balanced',
    defense_first: 'Defense First', qb_first: 'Quarterback Centric',
    value: 'Analytics Driven', veteran: 'Veteran Preference', draft_guru: 'Draft & Develop',
  };
  return map[id] ?? id ?? 'Balanced';
}

/* ============================================================
   STATISTICS
   ============================================================ */

const STAT_CATEGORIES = [
  { id: 'passing',   label: 'Passing',   key: 'passYds',  cols: [['YDS','passYds'],['TD','passTD'],['INT','passInt'],['ATT','passAtt'],['CMP','passCmp'],['RTG','rating']], filter: (s) => s.passAtt > 0 },
  { id: 'rushing',   label: 'Rushing',   key: 'rushYds',  cols: [['YDS','rushYds'],['TD','rushTD'],['CAR','rushAtt'],['AVG','ypc']], filter: (s) => s.rushAtt > 0 },
  { id: 'receiving', label: 'Receiving', key: 'recYds',   cols: [['YDS','recYds'],['REC','rec'],['TD','recTD'],['AVG','ypr']], filter: (s) => s.rec > 0 },
  { id: 'sacks',     label: 'Sacks',     key: 'defSacks', cols: [['SCK','defSacks'],['TKL','tackles'],['TFL','tfl']], filter: (s) => s.defSacks > 0 },
  { id: 'tackles',   label: 'Tackles',   key: 'tackles',  cols: [['TKL','tackles'],['SCK','defSacks'],['PD','pd']], filter: (s) => s.tackles > 0 },
  { id: 'ints',      label: 'Interceptions', key: 'ints', cols: [['INT','ints'],['PD','pd'],['TKL','tackles']], filter: (s) => s.ints > 0 },
  { id: 'kicking',   label: 'Kicking',   key: 'fgMade',  cols: [['FG','fgMade'],['ATT','fgAtt'],['LONG','longFG'],['XP','xpMade']], filter: (s) => s.fgAtt > 0 || s.xpAtt > 0 },
];

export function statsScreen() {
  const league = store.league;
  if (!league) return emptyState('No league');
  const view = store.ui.statsView ?? 'leaders';
  const catId = store.ui.statsCat ?? 'passing';

  return `
  <div class="screen wide">
    <div class="eyebrow accent">League</div>
    <h1 class="page-title" style="margin-bottom:12px">Statistics</h1>

    <div class="segmented" style="margin-bottom:12px">
      <button class="${view === 'leaders' ? 'active' : ''}" data-action="stats-view" data-view="leaders">League Leaders</button>
      <button class="${view === 'teams' ? 'active' : ''}" data-action="stats-view" data-view="teams">Team Stats</button>
      <button class="${view === 'records' ? 'active' : ''}" data-action="stats-view" data-view="records">Records</button>
    </div>

    ${view === 'leaders' ? leadersView(league, catId) : ''}
    ${view === 'teams' ? teamStatsView(league) : ''}
    ${view === 'records' ? recordsView(league) : ''}
  </div>`;
}

function leadersView(league, catId) {
  const cat = STAT_CATEGORIES.find((c) => c.id === catId) ?? STAT_CATEGORIES[0];
  const pos = store.ui.statsPos ?? 'ALL';
  const rows = [];
  for (const tid of league.teamOrder) {
    const t = league.teams[tid];
    for (const p of t.roster) {
      const s = p.seasonStats;
      if (!s) continue;
      if (!cat.filter(s)) continue;
      if (!matchPos(p.pos, pos)) continue;
      rows.push({ p, t, s, v: s[cat.key] ?? 0 });
    }
  }
  rows.sort((a, b) => b.v - a.v);

  return `
  <div class="pill-row" style="margin-bottom:10px">
    ${STAT_CATEGORIES.map((c) => `<button class="choice ${c.id === catId ? 'on' : ''}" data-action="stats-cat" data-id="${c.id}">${esc(c.label)}</button>`).join('')}
  </div>

  <div class="row between wrap" style="gap:8px;margin-bottom:10px">
    ${positionFilter(pos, 'stats-pos')}
    <span class="small muted">${rows.length} qualified player${rows.length === 1 ? '' : 's'}</span>
  </div>

  <div class="card">
    <div class="tbl-wrap" style="border:none;background:transparent">
      <table class="tbl compact" style="min-width:520px">
        <thead><tr>
          <th style="width:28px">#</th><th>Player</th><th class="c">Team</th>
          ${cat.cols.map(([l]) => `<th class="c">${esc(l)}</th>`).join('')}
        </tr></thead>
        <tbody>
          ${rows.slice(0, 40).map((r, i) => `
            <tr class="clickable" data-action="player" data-id="${esc(r.p.id)}">
              <td class="mono" style="color:var(--dim)">${i + 1}</td>
              <td class="l">
                <span class="name-cell">
                  ${playerAvatar(r.p, r.t, 'xs')}
                  <span class="pos-badge ${(r.p.pos || '').toLowerCase()}" style="font-size:8.5px;padding:0 4px;min-width:24px;height:18px">${esc(r.p.pos)}</span>
                  <span class="nm">${esc(r.p.firstName)} ${esc(r.p.lastName)}</span>
                </span>
              </td>
              <td class="c"><span class="chip plain" style="font-size:9px">${esc(r.t.abbr)}</span></td>
              ${cat.cols.map(([, key]) => {
                if (key === 'rating') {
                  const v = passerRating(r.s);
                  return `<td class="c mono">${v ? v.toFixed(1) : '—'}</td>`;
                }
                const v = r.s[key];
                return `<td class="c mono">${v == null ? '—' : (typeof v === 'number' ? (Number.isInteger(v) ? v : v.toFixed(1)) : esc(String(v)))}</td>`;
              }).join('')}
            </tr>`).join('')}
        </tbody>
      </table>
    </div>
    ${!rows.length ? emptyState('No statistics yet',
      pos === 'ALL' ? 'Play some games first.' : 'Nobody at this position has recorded stats yet.', 'chart') : ''}
  </div>`;
}

function teamStatsView(league) {
  const rows = league.teamOrder.map((id) => {
    const t = league.teams[id];
    const s = t.seasonStats ?? {};
    return { t, s };
  }).sort((a, b) => (b.s.points ?? 0) - (a.s.points ?? 0));

  return `
  <div class="tbl-wrap">
    <table class="tbl compact" style="min-width:640px">
      <thead><tr>
        <th>Team</th><th class="c">G</th><th class="c">PTS</th><th class="c">YDS</th>
        <th class="c">PASS</th><th class="c">RUSH</th><th class="c">TO</th><th class="c">3D%</th>
      </tr></thead>
      <tbody>
        ${rows.map(({ t, s }) => `
          <tr class="clickable ${t.id === league.playerTeamId ? 'me' : ''}" data-action="team" data-id="${esc(t.id)}">
            <td class="l"><span class="name-cell">${teamLogo(t, 'xs')}<span class="nm">${esc(t.abbr)}</span></span></td>
            <td class="c mono">${s.games ?? 0}</td>
            <td class="c mono">${s.points ?? 0}</td>
            <td class="c mono">${s.totalYds ?? 0}</td>
            <td class="c mono">${s.passYds ?? 0}</td>
            <td class="c mono">${s.rushYds ?? 0}</td>
            <td class="c mono">${(s.giveaways ?? 0) - (s.takeaways ?? 0) > 0 ? '-' : '+'}${Math.abs((s.giveaways ?? 0) - (s.takeaways ?? 0))}</td>
            <td class="c mono">${s.thirdDownAtt ? `${Math.round(((s.thirdDownConv ?? 0) / s.thirdDownAtt) * 100)}%` : '—'}</td>
          </tr>`).join('')}
      </tbody>
    </table>
  </div>`;
}

function recordsView(league) {
  const records = league.history?.records ?? {};
  const hofCount = (league.history?.hallOfFame ?? []).length;
  const titles = league.history?.champions ?? [];

  return `
  <div class="grid g2">
    <div class="card">
      <div class="card-head"><h3>Championship History</h3><span class="chip gold">${titles.length}</span></div>
      ${titles.length ? titles.slice().reverse().map((c) => {
        const t = league.teams[c.teamId];
        return `<div class="list-row">
          <span class="lr-main">
            <span class="lr-title" style="display:flex;align-items:center;gap:7px">
              <span class="mono" style="color:var(--gold);font-weight:800">${c.year}</span> ${t ? esc(t.fullName) : esc(c.teamName)}
            </span>
            <span class="lr-sub">${c.mvp ? `MVP: ${esc(c.mvp.name)}` : ''}</span>
          </span>
        </div>`;
      }).join('') : `<div class="empty" style="padding:24px">${icon('trophy')}<div class="e-title">No champions yet</div><div class="e-sub">Complete a season to crown a champion.</div></div>`}
    </div>

    <div class="card">
      <div class="card-head"><h3>Franchise Records</h3></div>
      <div style="padding:13px">
        <div class="fin-row"><span class="fr-l">Hall of Fame members</span><span class="fr-v">${hofCount}</span></div>
        <div class="fin-row"><span class="fr-l">Seasons recorded</span><span class="fr-v">${(league.history?.seasons ?? []).length}</span></div>
        <div class="fin-row"><span class="fr-l">Award ceremonies</span><span class="fr-v">${(league.history?.awards ?? []).length}</span></div>
        <div class="fin-row"><span class="fr-l">Drafts completed</span><span class="fr-v">${league.lastDraft ? 1 : 0}</span></div>
      </div>
      <div class="card-head" style="border-top:1px solid var(--line)"><h3>Single-Season Leaders</h3></div>
      <div style="padding:13px">
        ${seasonLeaders(league).map(([label, name, val]) => `
          <div class="fin-row"><span class="fr-l">${esc(label)}</span><span class="fr-v" style="font-family:var(--sans)">${esc(name)} <span class="dim mono">${esc(String(val))}</span></span></div>`).join('')}
      </div>
    </div>
  </div>`;
}

function seasonLeaders(league) {
  const out = [];
  const cats = [
    ['Passing Yards', 'passYds', (s) => s.passAtt > 0],
    ['Passing TD', 'passTD', (s) => s.passAtt > 0],
    ['Rushing Yards', 'rushYds', (s) => s.rushAtt > 0],
    ['Receiving Yards', 'recYds', (s) => s.rec > 0],
    ['Sacks', 'defSacks', (s) => s.defSacks > 0],
    ['Interceptions', 'ints', (s) => s.ints > 0],
  ];
  for (const [label, key, filter] of cats) {
    let best = null, bestVal = 0;
    for (const tid of league.teamOrder) {
      const t = league.teams[tid];
      for (const p of t.roster) {
        const s = p.seasonStats;
        if (!s || !filter(s)) continue;
        const v = s[key] ?? 0;
        if (v > bestVal) { bestVal = v; best = p; }
      }
    }
    if (best) out.push([label, `${best.firstName[0]}. ${best.lastName}`, bestVal]);
  }
  return out;
}

export function bindStats(root) {
  root.querySelectorAll('[data-action="stats-view"]').forEach((b) =>
    b.addEventListener('click', () => store.setUI('statsView', b.dataset.view)));
  root.querySelectorAll('[data-action="stats-cat"]').forEach((b) =>
    b.addEventListener('click', () => store.setUI('statsCat', b.dataset.id)));
  const filter = root.querySelector('[data-action="stats-pos"]');
  if (filter) filter.addEventListener('change', () => store.setUI('statsPos', filter.value));
}

/* ---------------- shared helpers ---------------- */

export function playerStatLine(p) {
  const s = p.seasonStats ?? {};
  if (p.pos === 'QB') return `${s.passYds ?? 0} yds, ${s.passTD ?? 0} TD`;
  if (p.pos === 'RB' || p.pos === 'FB') return `${s.rushYds ?? 0} yds, ${s.rushTD ?? 0} TD`;
  if (p.pos === 'WR' || p.pos === 'TE') return `${s.rec ?? 0} rec, ${s.recYds ?? 0} yds`;
  return `${s.tackles ?? 0} tkl, ${s.defSacks ?? 0} sck`;
}

export function passingYardsRank(league, playerId) {
  const rows = [];
  for (const tid of league.teamOrder) {
    const t = league.teams[tid];
    for (const p of t.roster) {
      if ((p.seasonStats?.passAtt ?? 0) > 0) rows.push({ id: p.id, v: p.seasonStats.passYds ?? 0 });
    }
  }
  rows.sort((a, b) => b.v - a.v);
  return rows.findIndex((r) => r.id === playerId) + 1;
}
