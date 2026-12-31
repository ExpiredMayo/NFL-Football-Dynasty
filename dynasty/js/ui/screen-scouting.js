/* ============================================================
   screen-scouting.js — The Draft Room (ESPN Draft Day)
   ============================================================
   The annual draft class and the scouting department: the big
   board, every prospect, the combine, mock drafts and the
   permanent draft archive, plus every prospect's own profile.
   Everything on the page comes from the simulation.
   ============================================================ */

import { esc, ordinal, round, clamp, money } from '../core/util.js';
import { icon } from './icons.js';
import {
  teamLogo, posBadge, sectionHead, emptyState, chip, meter, playerAvatar, positionFilter,
} from './widgets.js';
import { store } from './store.js';
import { heightStr, DEV_TRAIT_MAP, PERSONALITY_MAP } from '../core/player.js';
import { POSITIONS, POS_ORDER } from '../data/positions.js';
import { BRAND_LOGOS } from '../data/media.js';
import {
  currentClassInfo, classProspects, topProspects, prospectList, scoutingLevel, gradeFor,
  levelLabel, SCOUT_LEVELS, SCOUT_VISIT_COST, MOCK_ANALYSTS, mockDraft, draftHistory,
  historyClass, prospectById, combineLeaders, COMBINE_DRILLS, positionGroup, GROUP_LABELS,
  archetypeOf, collegeColumns, collegeTotals, matchPosition,
} from '../systems/prospects.js';

/* ============================================================
   SMALL HELPERS
   ============================================================ */

function reportOf(p) {
  return p?.scouting?.breakdown ?? null;
}

function gradeClass(conf) {
  const grade = gradeFor(conf);
  return grade === '—' ? 'none' : grade;
}

function gradeBadge(conf) {
  return `<span class="grade-badge grade-${gradeClass(conf)}">${esc(gradeFor(conf))}</span>`;
}

function levelDots(level, small = false) {
  return `<span class="scout-level ${small ? 'sm' : ''}">${[1, 2, 3, 4]
    .map((i) => `<i class="${i <= level ? 'on' : ''}"></i>`).join('')}</span>`;
}

function moveMark(p) {
  const move = p?.move ?? 0;
  if (!move) return '<span class="draft-move flat">—</span>';
  if (move > 0) return `<span class="draft-move up">${icon('up')}${Math.abs(move)}</span>`;
  return `<span class="draft-move down">${icon('down')}${Math.abs(move)}</span>`;
}

function combineState(info) {
  if (!info) return '';
  if (info.combine) return info.proDays ? 'Combine and pro days complete' : 'Combine complete · pro days ahead';
  return 'Combine in the offseason';
}

function rangeText(range) {
  if (!range) return '—';
  return `${range.min}–${range.max}`;
}

function scoutAvatar(scout, size = 'sm') {
  const initials = String(scout?.name ?? '?').split(' ').map((x) => x[0]).join('').slice(0, 2).toUpperCase();
  return `<span class="scout-avatar ${size}" style="--sc:${scout?.color ?? '#334155'}">${esc(initials)}</span>`;
}

function prospectInitials(p) {
  const name = p?.name ?? `${p?.firstName ?? ''} ${p?.lastName ?? ''}`.trim();
  return String(name || '?').split(' ').map((x) => x[0]).join('').slice(0, 2).toUpperCase();
}

function careerLine(career) {
  if (!career) return '';
  const bits = [`${career.seasons ?? 0} seasons`];
  if (career.proBowls) bits.push(`${career.proBowls} Pro Bowls`);
  if (career.allPro) bits.push(`${career.allPro} All-Pro`);
  if (career.titles) bits.push(`${career.titles} titles`);
  return bits.join(' · ');
}

function classYearOf(info) {
  return info?.classYear ?? '';
}

/* ============================================================
   PROMO CARD (dashboard)
   ============================================================ */

export function scoutingPromoCard(league) {
  const info = currentClassInfo(league);
  const list = classProspects(league);
  if (!info || !list.length) return '';
  const top = list.slice().sort((a, b) => (a.rank ?? 999) - (b.rank ?? 999))[0];
  return `<button class="draft-promo" data-action="go" data-screen="scouting">
    <span class="dp-emblem dp-emblem-logo"><img src="${BRAND_LOGOS.draftDay}" alt="ESPN Draft Day" decoding="async"></span>
    <span class="dp-body">
      <span class="dp-kicker">ESPN · The Draft Room</span>
      <span class="dp-title">${esc(String(info.classYear))} Draft Class</span>
      <span class="dp-sub">${info.size} prospects · ${esc(info.profile?.theme ?? 'Balanced class')} · ${esc(combineState(info))}</span>
      ${top ? `<span class="dp-top">Top prospect: ${esc(top.firstName)} ${esc(top.lastName)} (${esc(top.pos)}) · ${esc(top.college)}</span>` : ''}
    </span>
    <span class="dp-arrow">${icon('right')}</span>
  </button>`;
}

/* ============================================================
   THE DRAFT ROOM
   ============================================================ */

export function scoutingScreen() {
  const league = store.league;
  const team = store.myTeam;
  if (!league || !team) return emptyState('No franchise');
  const info = currentClassInfo(league);
  const list = classProspects(league);
  if (!info || !list.length) {
    return `<div class="screen wide draft-room">
      ${sectionHead('The Draft Room')}
      <div class="card">${emptyState('No draft class yet', 'A new class is generated at the start of the regular season.', 'star')}</div>
    </div>`;
  }

  const tab = store.ui.scoutingTab ?? 'board';
  const tabs = [
    ['board', 'Big Board'], ['prospects', 'Prospects'], ['combine', 'Combine'],
    ['mocks', 'Mock Drafts'], ['history', 'History'],
  ];

  return `
  <div class="screen wide draft-room">
    ${masthead(league, info, team)}
    ${departmentCard(league, team)}
    <div class="tabs draft-tabs">
      ${tabs.map(([id, label]) => `<button class="${tab === id ? 'active' : ''}" data-action="scouting-tab" data-tab="${id}">${label}</button>`).join('')}
    </div>
    ${tab === 'board' ? boardTab(league, team, info) : ''}
    ${tab === 'prospects' ? prospectsTab(league, info) : ''}
    ${tab === 'combine' ? combineTab(league, info) : ''}
    ${tab === 'mocks' ? mocksTab(league) : ''}
    ${tab === 'history' ? historyTab(league) : ''}
  </div>`;
}

function masthead(league, info, team) {
  return `
  <header class="draft-masthead">
    <div class="dm-mark dm-mark-logo"><img src="${BRAND_LOGOS.draftDay}" alt="ESPN Draft Day" decoding="async"></div>
    <div class="dm-main">
      <div class="dm-kicker">ESPN · The Draft Room</div>
      <h1 class="dm-title">${esc(String(info.classYear))} Draft</h1>
      <div class="dm-sub">${info.size} prospects · ${esc(info.profile?.theme ?? 'Balanced class')} · ${esc(combineState(info))}</div>
      <div class="dm-note">${esc(info.profile?.note ?? '')}</div>
    </div>
  </header>`;
}

function departmentCard(league, team) {
  const s = team.scouting ?? {};
  const scouts = s.scouts ?? [];
  const level = s.level ?? 60;
  const budget = s.budget ?? 0;
  const spent = s.spent ?? 0;
  const cash = team.finances?.cash ?? 0;
  return `
  <div class="card scout-dept">
    <div class="sd-head">
      <div>
        <div class="eyebrow">Scouting department</div>
        <div class="sd-title">${level >= 86 ? 'Elite room' : level >= 74 ? 'Strong room' : level >= 62 ? 'Solid room' : 'Rebuilding room'}</div>
      </div>
      <div class="sd-score">${level}<span>dept.</span></div>
    </div>
    <div class="sd-meters">
      <div class="sd-stat"><span>Budget left</span><strong>${esc(money(budget))}</strong></div>
      <div class="sd-stat"><span>Spent this year</span><strong>${esc(money(spent))}</strong></div>
      <div class="sd-stat"><span>Cash</span><strong>${esc(money(cash))}</strong></div>
      <div class="sd-stat"><span>Scouts</span><strong>${scouts.length}/5</strong></div>
    </div>
    <div class="row wrap sd-actions">
      <button class="btn xs ghost" data-action="hire-scout">${icon('plus')} Hire scout</button>
      <button class="btn xs ghost" data-action="upgrade-scouting">${icon('chart')} Upgrade room</button>
      <button class="btn xs ghost" data-action="fund-scouting">${icon('money')} Fund $1M</button>
    </div>
    <div class="scout-roster">
      ${scouts.length ? scouts.map((scout) => `
        <div class="scout-row">
          ${scoutAvatar(scout)}
          <div class="sr-main">
            <div class="sr-name">${esc(scout.name)} <span class="sr-rating">${scout.rating}</span></div>
            <div class="sr-sub">${esc(scout.specialtyLabel ?? 'Scout')} · ${esc(scout.preference === 'tools' ? 'tools first' : scout.preference === 'upside' ? 'upside first' : scout.preference === 'production' ? 'production first' : 'NFL-ready first')}</div>
          </div>
          <select class="select sr-focus" data-action="scout-focus" data-id="${esc(scout.id)}" aria-label="Scout assignment">
            ${['ALL', 'QB', 'RB', 'WR', 'TE', 'OL', 'DL', 'LB', 'DB', 'ST'].map((focus) => `<option value="${focus}" ${scout.focus === focus ? 'selected' : ''}>${focus === 'ALL' ? 'Whole class' : (GROUP_LABELS[focus] ?? focus)}</option>`).join('')}
          </select>
        </div>`).join('') : '<div class="small muted" style="padding:6px 0">No scouts on staff. Hire one to start filing reports.</div>'}
    </div>
    <p class="tiny dim" style="margin:8px 0 0">The department studies the class every week. Paid visits and a funded budget move a prospect faster; a scout assigned to a position gets a longer look there.</p>
  </div>`;
}

/* ============================================================
   BIG BOARD
   ============================================================ */

function myBoardScore(p) {
  const rep = reportOf(p);
  if (rep?.overallRange) {
    const ovr = (rep.overallRange.min + rep.overallRange.max) / 2;
    const pot = rep.potentialRange ? (rep.potentialRange.min + rep.potentialRange.max) / 2 : ovr;
    return ovr * 0.7 + pot * 0.3;
  }
  return (p.projection ?? 50) * 0.8;
}

function boardTab(league, team, info) {
  const scope = store.ui.scoutingScope === 'my' ? 'my' : 'consensus';
  const list = classProspects(league).slice();
  if (scope === 'my') list.sort((a, b) => myBoardScore(b) - myBoardScore(a));
  else list.sort((a, b) => (a.rank ?? 999) - (b.rank ?? 999));
  const rows = list.slice(0, 40);
  return `
  <div class="row between wrap board-head">
    <div class="segmented draft-scope">
      <button class="${scope === 'consensus' ? 'active' : ''}" data-action="scouting-scope" data-scope="consensus">Consensus board</button>
      <button class="${scope === 'my' ? 'active' : ''}" data-action="scouting-scope" data-scope="my">My board</button>
    </div>
    <span class="small muted">${esc(info.profile?.strongest ? `${GROUP_LABELS[info.profile.strongest.group]} are the strength` : '')}${info.profile?.weakest ? ` · ${GROUP_LABELS[info.profile.weakest.group]} are thin` : ''}</span>
  </div>
  <div class="card draft-board-card">
    <div class="draft-grid-head">
      <span>#</span><span>Move</span><span>Prospect</span><span>College</span><span>Proj.</span><span>Grade</span>
    </div>
    ${rows.map((p, i) => boardRow(league, p, i, scope)).join('')}
  </div>
  <p class="tiny dim" style="margin-top:8px">${scope === 'my' ? 'My board ranks by the department’s evaluations, not by the public projections.' : 'The consensus board is the public projection. It moves every week with the college season.'} Showing the top 40.</p>`;
}

function boardRow(league, p, index, scope) {
  const rep = reportOf(p);
  const conf = p.scouting?.confidence ?? 0;
  const range = rep?.overallRange ? `${rep.overallRange.min}–${rep.overallRange.max}` : null;
  return `<button class="draft-grid-row" data-action="go" data-screen="prospect" data-id="${esc(p.id)}">
    <span class="dg-rank">${scope === 'my' ? index + 1 : p.rank}</span>
    <span class="dg-move">${scope === 'consensus' ? moveMark(p) : levelDots(scoutingLevel(conf), true)}</span>
    <span class="dg-player">
      ${playerAvatar(p, null, 'xs')}
      <span class="dg-player-text">
        <span class="dg-name">${esc(p.firstName)} ${esc(p.lastName)}</span>
        <span class="dg-school">${esc(p.college)} · ${esc(p.collegeConf)}</span>
      </span>
      ${posBadge(p.pos)}
    </span>
    <span class="dg-college">${esc(p.college)}<small>${esc(p.collegeConf)}</small></span>
    <span class="dg-proj">${esc(p.projectedRound ? `R${p.projectedRound} · No. ${p.rank}` : 'PFA')}<small>${range ? `${range} OVR` : (p.roundLabel || 'Projected grade')}</small></span>
    <span class="dg-grade">${scoutingLevel(conf) >= 2 ? gradeBadge(conf) : `<span class="tiny dim">${p.draftGrade === 'first' ? 'R1' : p.draftGrade === 'second' ? 'R2' : p.draftGrade === 'day2' ? 'Day 2' : p.draftGrade === 'day3' ? 'Day 3' : 'PFA'}</span>`}</span>
  </button>`;
}

/* ============================================================
   PROSPECTS
   ============================================================ */

function prospectsTab(league, info) {
  const ui = store.ui;
  const pos = ui.scoutingPos ?? 'ALL';
  const sort = ui.scoutingSort ?? 'rank';
  const roundFilter = ui.scoutingRound ?? 'all';
  const collegeFilter = ui.scoutingCollege ?? 'ALL';
  const query = ui.scoutingQuery ?? '';
  const colleges = [...new Set(classProspects(league).map((p) => p.college))].sort();
  const list = prospectList(league, { query, pos, round: roundFilter, college: collegeFilter, sort });
  const shown = list;
  return `
  <div class="draft-filters">
    ${positionFilter(pos, 'scouting-pos')}
    <select class="select" data-action="scouting-college">
      <option value="ALL" ${collegeFilter === 'ALL' ? 'selected' : ''}>All colleges</option>
      ${colleges.map((c) => `<option value="${esc(c)}" ${collegeFilter === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}
    </select>
    <select class="select" data-action="scouting-round">
      ${[['all', 'All rounds'], ['1', 'Round 1'], ['2', 'Round 2'], ['3', 'Round 3'], ['4', 'Round 4'], ['5', 'Round 5'], ['6', 'Round 6'], ['7', 'Round 7'], ['pfa', 'Priority free agents'], ['day2', 'Day 2']]
    .map(([value, label]) => `<option value="${value}" ${String(roundFilter) === value ? 'selected' : ''}>${label}</option>`).join('')}
    </select>
    <select class="select" data-action="scouting-sort">
      ${[['rank', 'Consensus rank'], ['overall', 'Overall'], ['projection', 'Projection'], ['round', 'Projected round'], ['stats', 'College production'], ['combine', 'Combine'], ['age', 'Age'], ['height', 'Height'], ['weight', 'Weight'], ['college', 'College'], ['position', 'Position']]
    .map(([value, label]) => `<option value="${value}" ${sort === value ? 'selected' : ''}>${label}</option>`).join('')}
    </select>
    <input class="input draft-search" type="search" value="${esc(query)}" placeholder="Search a prospect…" data-action="scouting-search" aria-label="Search prospects">
  </div>
  <div class="row between wrap" style="margin-bottom:8px">
    <span class="small muted" id="draft-count">${list.length} prospect${list.length === 1 ? '' : 's'}</span>
    <span class="small muted">${esc(info.profile?.theme ?? '')}</span>
  </div>
  <div class="card draft-list" id="draft-list">
    ${shown.length ? shown.map((p) => prospectRow(p)).join('') : emptyState('No prospects match', 'Clear the filters to see the class.', 'search')}
  </div>`;
}

function prospectRow(p) {
  const rep = reportOf(p);
  const conf = p.scouting?.confidence ?? 0;
  const level = scoutingLevel(conf);
  const range = rep?.overallRange ? `${rep.overallRange.min}–${rep.overallRange.max}` : '—';
  const search = `${p.firstName} ${p.lastName} ${p.pos} ${p.college} ${p.collegeConf} ${p.archetype?.label ?? ''}`.toLowerCase();
  return `<button class="draft-list-row" data-action="go" data-screen="prospect" data-id="${esc(p.id)}" data-search="${esc(search)}">
    <span class="dlr-pos">${posBadge(p.pos)}</span>
    <span class="dlr-main">
      <span class="dlr-name">${esc(p.firstName)} ${esc(p.lastName)}</span>
      <span class="dlr-sub">${esc(p.college)} · ${esc(p.archetype?.label ?? 'Balanced')} · ${heightStr(p.height)} / ${p.weight} lbs · Age ${p.age}</span>
    </span>
    <span class="dlr-proj">
      <span class="dlr-range">${esc(range)}</span>
      <span class="dlr-label">${esc(p.projectedRound ? `R${p.projectedRound} · ${ordinal(p.posRank)} ${p.pos}` : 'Priority free agent')}</span>
    </span>
    <span class="dlr-level">${levelDots(level, true)}</span>
    ${gradeBadge(conf)}
  </button>`;
}

/* ============================================================
   COMBINE
   ============================================================ */

function combineTab(league, info) {
  if (!info.combine) {
    return `<div class="card draft-note-card">
      ${emptyState('The combine is in the offseason', 'It runs before free agency. Pro days follow, all before the draft.', 'calendar')}
    </div>`;
  }
  const leaders = COMBINE_DRILLS.map((d) => ({
    drill: d,
    rows: combineLeaders(league, d.key, 5),
  }));
  return `
  <div class="combine-banner">
    <div>
      <div class="eyebrow">${esc(String(info.classYear))} Scouting Combine</div>
      <h2>The numbers are in</h2>
      <p>${esc(info.profile?.theme ?? '')} · ${info.proDays ? 'Pro days complete' : 'Pro days follow'}</p>
    </div>
    <div class="combine-stamp">${icon('clock')} Combine</div>
  </div>
  <div class="combine-grid">
    ${leaders.map(({ drill, rows }) => `
      <div class="card combine-card">
        <div class="combine-head"><span>${esc(drill.label)}</span><span class="dim">${drill.asc ? 'lowest' : 'best'}</span></div>
        ${rows.length ? rows.map(({ p, value }) => `
          <button class="combine-row" data-action="go" data-screen="prospect" data-id="${esc(p.id)}">
            <span class="cr-name">${esc(p.firstName)} ${esc(p.lastName)}</span>
            <span class="cr-pos">${esc(p.pos)}</span>
            <span class="cr-value">${esc(String(value))}${esc(drill.unit)}</span>
          </button>`).join('') : '<div class="small dim" style="padding:8px">No results.</div>'}
      </div>`).join('')}
  </div>
  ${proDayCard(league, info)}
  <p class="tiny dim" style="margin-top:8px">Combine results inform the board; they never replace the tape. Pro days can confirm or undercut a workout.</p>`;
}

function proDayCard(league, info) {
  if (!info.proDays || !league.proDays) {
    return `<div class="card flat draft-note-card"><div class="row" style="gap:8px">${icon('info')}<span class="small" style="color:var(--text-2)">Pro days run in the offseason before the draft. They are not held yet.</span></div></div>`;
  }
  const risers = league.proDays.risers ?? [];
  return `<div class="card proday-card">
    <div class="card-head"><h3>Pro days</h3><span class="chip">${league.proDays.participants} worked out</span></div>
    ${risers.length ? risers.map((r) => `<button class="combine-row" data-action="go" data-screen="prospect" data-id="${esc(r.id)}">
      <span class="cr-name">${esc(r.name)}</span><span class="cr-pos">${esc(r.pos)}</span><span class="cr-value">stock up</span>
    </button>`).join('') : '<div class="small dim" style="padding:8px">No pro day moved the board.</div>'}
  </div>`;
}

/* ============================================================
   MOCK DRAFTS
   ============================================================ */

function mocksTab(league) {
  const analystId = store.ui.scoutingAnalyst ?? 'jonah';
  const { analyst, picks } = mockDraft(league, analystId, 1);
  return `
  <div class="mock-analysts">
    ${MOCK_ANALYSTS.map((a) => `<button class="mock-analyst ${a.id === analystId ? 'active' : ''}" data-action="scouting-analyst" data-id="${a.id}">
      <span class="ma-avatar" style="--sc:${a.color}">${esc(a.initials)}</span>
      <span class="ma-name">${esc(a.name)}</span>
      <span class="ma-role">${esc(a.role)}</span>
    </button>`).join('')}
  </div>
  <div class="card mock-intro">
    <div class="row between wrap">
      <div>
        <div class="eyebrow">Mock draft · ${esc(analyst.name)}</div>
        <h3 style="margin:2px 0 4px">${esc(analyst.blurb)}</h3>
      </div>
      <span class="chip info">Prediction, not a selection</span>
    </div>
    <p class="small muted" style="margin:6px 0 0">A mock draft is one analyst's projection from the public board and their own preferences. It is not what the clubs will do.</p>
  </div>
  <div class="card mock-board">
    ${picks.length ? picks.map((pick) => {
      const team = league.teams[pick.teamId];
      return `<button class="mock-row" data-action="go" data-screen="prospect" data-id="${esc(pick.prospect.id)}">
        <span class="mr-pick">${pick.overall}</span>
        <span class="mr-team">${team ? teamLogo(team, 'xs') : ''}${team ? esc(team.abbr) : ''}</span>
        <span class="mr-player">${esc(pick.prospect.firstName)} ${esc(pick.prospect.lastName)} <span class="dim">· ${esc(pick.prospect.pos)} · ${esc(pick.prospect.college)}</span></span>
        <span class="mr-note">${esc(pick.note)}</span>
      </button>`;
    }).join('') : emptyState('No mock draft yet', 'The class is not available to project.', 'star')}
  </div>`;
}

/* ============================================================
   DRAFT HISTORY
   ============================================================ */

function historyTab(league) {
  const entries = draftHistory(league);
  const selected = store.ui.scoutingHistoryClass;
  if (selected) {
    const entry = historyClass(league, selected);
    if (entry) return historyDetail(league, entry);
    store.ui.scoutingHistoryClass = null;
  }
  if (!entries.length) {
    return `<div class="card">${emptyState('No draft classes archived', 'The first class is archived when the draft ends. Every prospect, pick and career stays here.', 'clock')}</div>`;
  }
  return `
  <div class="history-intro">
    <div class="eyebrow">The record book</div>
    <h2>Every draft class</h2>
    <p>Compare the evaluations with what the players actually became. A class is archived when its draft ends, and a career is added when the player retires.</p>
  </div>
  <div class="draft-history">
    ${entries.map((entry) => `
      <button class="history-class" data-action="history-class" data-id="${esc(entry.classId)}">
        <span class="hc-year">${esc(String(entry.classYear))}</span>
        <span class="hc-body">
          <span class="hc-title">${esc(entry.theme ?? 'Draft class')} ${entry.undrafted ? '· never drafted' : ''}</span>
          <span class="hc-sub">${entry.size} prospects · ${entry.results.length} picks${entry.bestPick ? ` · top pick: ${esc(entry.bestPick.name)}` : ''}</span>
          ${entry.biggestSteal ? `<span class="hc-note">Steal: ${esc(entry.biggestSteal.name)} (R${entry.biggestSteal.round})</span>` : ''}
        </span>
        <span class="hc-arrow">${icon('right')}</span>
      </button>`).join('')}
  </div>`;
}

function historyDetail(league, entry) {
  const results = entry.results ?? [];
  const firstRound = results.filter((r) => r.round === 1);
  const files = (entry.prospects ?? []).slice()
    .sort((a, b) => (b.projection ?? 0) - (a.projection ?? 0));
  return `
  <div class="row between wrap" style="margin-bottom:10px">
    <div>
      <div class="eyebrow">Draft archive</div>
      <h2 class="page-title" style="font-size:21px">${esc(String(entry.classYear))} Draft Class</h2>
      <div class="page-sub">${entry.size} prospects · ${results.length} selections · ${esc(entry.theme ?? '')}</div>
    </div>
    <button class="btn sm ghost" data-action="history-back">${icon('back')} All classes</button>
  </div>
  <div class="history-summary grid keep-g3">
    ${historySummaryCard('Best pick', entry.bestPick)}
    ${historySummaryCard('Biggest steal', entry.biggestSteal, true)}
    ${historySummaryCard('Biggest bust', entry.biggestBust)}
  </div>
  <div class="card" style="margin-top:10px">
    <div class="card-head"><h3>First round</h3><span class="chip">${firstRound.length} picks</span></div>
    ${firstRound.map((r) => {
      const team = league.teams[r.teamId];
      return `<div class="history-pick-row">
        <span class="hp-pick">${r.round}.${String(r.pick).padStart(2, '0')}</span>
        <span class="hp-team">${team ? teamLogo(team, 'xs') : ''}</span>
        <span class="hp-main"><span class="hp-name">${esc(r.name)}</span><span class="hp-sub">${esc(r.pos)} · ${r.overall} OVR</span></span>
        ${team ? `<span class="hp-team-name">${esc(team.abbr)}</span>` : ''}
      </div>`;
    }).join('')}
  </div>
  <div class="card" style="margin-top:10px">
    <div class="card-head"><h3>Every prospect</h3><span class="chip">${entry.prospects?.length ?? 0} files</span></div>
    ${files.slice(0, 60).map((p) => `
      <button class="history-prospect-row" data-action="go" data-screen="prospect" data-id="${esc(p.id)}">
        <span class="hpr-main"><span class="hpr-name">${esc(p.name)}</span><span class="hpr-sub">${esc(p.pos)} · ${esc(p.college)}</span></span>
        <span class="hpr-draft">${p.draftRound ? `R${p.draftRound}.${String(p.draftPick).padStart(2, '0')}` : 'Undrafted'}</span>
        ${p.career ? `<span class="hpr-career">${esc(careerLine(p.career))}</span>` : `<span class="hpr-grade">${esc(p.scoutGrade ?? '—')}</span>`}
      </button>`).join('')}
  </div>
  <p class="tiny dim" style="margin-top:8px">Showing the first 60 prospect files. Careers appear here after retirement.</p>`;
}

function historySummaryCard(label, item, late = false) {
  if (!item) {
    return `<div class="card history-summary-card"><div class="eyebrow">${esc(label)}</div><div class="hsc-empty">—</div></div>`;
  }
  return `<div class="card history-summary-card">
    <div class="eyebrow">${esc(label)}</div>
    <div class="hsc-name">${esc(item.name)}</div>
    <div class="hsc-sub">${esc(item.pos)}${item.round ? ` · R${item.round}` : item.pick ? ` · No. ${item.pick}` : ''}</div>
  </div>`;
}

/* ============================================================
   PROSPECT PROFILE
   ============================================================ */

export function prospectScreen(params) {
  const league = store.league;
  const team = store.myTeam;
  if (!league || !team) return emptyState('No franchise');
  const found = prospectById(league, params?.id);
  if (!found) return `<div class="screen wide draft-room">
    <button class="btn sm ghost" data-action="back" style="margin-bottom:10px">${icon('back')} Back</button>
    <div class="card">${emptyState('Prospect not found', 'The class may have been archived.', 'user')}</div>
  </div>`;

  const p = found.prospect;
  const archived = found.archived;
  const info = currentClassInfo(league);
  const classYear = found.entry?.classYear ?? info?.classYear ?? p.classYear ?? p.draftYear ?? '';
  const rep = archived ? null : reportOf(p);
  const conf = p.scouting?.confidence ?? 0;
  const level = archived ? 4 : scoutingLevel(conf);
  const archetype = archetypeOf(p);
  const draftTeam = p.draftTeamId ? league.teams[p.draftTeamId] : null;
  const avatar = playerAvatar(p, draftTeam, 'lg');
  const overall = archived ? p.overall : (rep?.overallRange ? rangeText(rep.overallRange) : '—');
  const projection = p.projectionLabel ?? (p.projectedRound ? `${ordinal(p.projectedRound)} round` : 'Priority free agent');

  return `
  <div class="screen wide draft-room prospect-profile">
    <button class="btn sm ghost back-link" data-action="back">${icon('back')} Back</button>

    <header class="prospect-hero">
      ${avatar}
      <div class="ph-body">
        <div class="ph-kicker">${esc(String(classYear))} draft class · ${esc(p.pos)}</div>
        <h1>${esc(p.firstName ?? p.name)} ${esc(p.lastName ?? '')}</h1>
        <div class="ph-sub">${posBadge(p.pos)} ${esc(p.college)} · ${esc(p.collegeConf ?? '')} · ${heightStr(p.height)} / ${p.weight} lbs · Age ${p.age} · ${esc(p.collegeClass ?? '')}</div>
        <div class="ph-chips">
          ${chip(archetype.label, 'info')}
          ${chip(projection, '')}
          ${p.readiness && (archived || level >= 2) ? chip(p.readiness, '') : ''}
          ${archived ? chip('Archived class', 'gold') : ''}
        </div>
      </div>
      <div class="ph-side">
        ${archived || level >= 2 ? gradeBadge(archived ? 0.95 : conf) : ''}
        ${levelDots(level)}
        <div class="ph-conf">${archived ? 'Final grade' : `${Math.round(conf * 100)}% scouted`}</div>
      </div>
    </header>

    <div class="prospect-stats">
      ${prospectStat('Overall', overall, archived ? 'True grade' : level >= 2 ? 'Department estimate' : 'Public projection')}
      ${prospectStat('Draft range', projection, p.roundLabel ?? '')}
      ${prospectStat('Position rank', p.posRank ? `${ordinal(p.posRank)} ${p.pos}` : '—', `${p.pos} class`)}
    </div>

    ${archived ? archivedDraftCard(league, p, draftTeam) : scoutActionCard(team, p, rep, conf)}
    ${scoutingCard(p, rep, archived, team)}
    ${collegeCard(p)}
    ${combineCard(p)}
    ${careerCard(p)}
  </div>`;
}

function prospectStat(label, value, foot = '') {
  return `<div class="prospect-stat"><div class="ps-label">${esc(label)}</div><div class="ps-value">${esc(String(value))}</div>${foot ? `<div class="ps-foot">${esc(foot)}</div>` : ''}</div>`;
}

function archivedDraftCard(league, p, team) {
  if (!p.draftRound) {
    return `<div class="card flat draft-note-card"><div class="row" style="gap:8px">${icon('info')}<span class="small" style="color:var(--text-2)">Never drafted. He entered the league as a priority free agent.</span></div></div>`;
  }
  return `<div class="card draft-result-card">
    <div class="card-head"><h3>Draft result</h3><span class="chip">${esc(String(p.classYear ?? ''))}</span></div>
    <div class="draft-result-body">
      ${team ? teamLogo(team, 'md') : ''}
      <div>
        <div class="dr-title">Round ${p.draftRound}, Pick ${p.draftPick}${team ? ` — ${esc(team.fullName)}` : ''}</div>
        <div class="small muted">Scouting grade at the draft: ${esc(p.scoutGrade ?? '—')} · ${p.overall} overall</div>
      </div>
    </div>
  </div>`;
}

function scoutActionCard(team, p, rep, conf) {
  const s = team.scouting ?? {};
  const scouts = s.scouts ?? [];
  const assigned = s.assignments?.[p.id] ?? 'AUTO';
  const cost = SCOUT_VISIT_COST;
  const done = conf >= 0.96;
  const canPay = (s.budget ?? 0) >= cost;
  return `<div class="card scout-action-card">
    <div class="row between wrap">
      <div>
        <div class="eyebrow">Scouting file</div>
        <h3 style="margin:2px 0 3px">${done ? 'Complete evaluation' : 'Send the department back to the tape'}</h3>
        <div class="small muted">${rep?.scoutName ? `Lead scout: ${esc(rep.scoutName)}` : 'The department has the file.'} · Budget ${esc(money(s.budget ?? 0))}</div>
      </div>
      <button class="btn primary sm" data-action="scout-prospect" data-id="${esc(p.id)}" ${done || !canPay ? 'disabled' : ''}>
        ${icon('search')} ${done ? 'Fully scouted' : canPay ? `Scout · ${esc(money(cost))}` : 'No budget'}
      </button>
    </div>
    ${scouts.length ? `<div class="row between wrap" style="gap:8px;margin-top:9px">
      <span class="tiny dim">Lead scout on this file</span>
      <select class="select" style="max-width:220px" data-action="scout-lead" data-prospect="${esc(p.id)}" aria-label="Assign a scout">
        <option value="AUTO" ${assigned === 'AUTO' ? 'selected' : ''}>Automatic (best match)</option>
        ${scouts.map((s2) => `<option value="${esc(s2.id)}" ${assigned === s2.id ? 'selected' : ''}>${esc(s2.name)} · ${esc(s2.specialtyLabel ?? 'Scout')}</option>`).join('')}
      </select>
    </div>` : ''}
    ${!canPay && !done ? `<p class="tiny warn" style="margin:8px 0 0">The budget is empty. Fund the department from the Draft Room.</p>` : ''}
  </div>`;
}

function scoutingCard(p, rep, archived, team) {
  if (!rep) {
    return `<div class="card prospect-section">
      <div class="card-head"><h3>Scouting report</h3><span class="chip">${archived ? 'Archived' : 'Not started'}</span></div>
      <div class="prospect-section-body"><p class="small muted" style="margin:0">${archived ? 'This file is archived with the class.' : 'The department has not filed a report yet.'}</p></div>
    </div>`;
  }
  return `<div class="card prospect-section">
    <div class="card-head"><h3>Scouting report</h3>
      <span class="chip ${rep.level >= 4 ? 'good' : rep.level >= 3 ? 'info' : ''}">${esc(levelLabel(rep.level))}</span>
    </div>
    <div class="prospect-section-body">
      <div class="report-levels">
        ${SCOUT_LEVELS.map((l) => `<div class="report-level ${l.level <= rep.level ? 'on' : ''}">
          <span class="rl-dot"></span><span class="rl-label">${esc(l.label)}</span>
        </div>`).join('')}
      </div>
      <p class="small muted" style="margin:8px 0">${esc(rep.notes ?? '')}</p>
      ${rep.strengths?.length ? `<div class="eyebrow" style="margin-bottom:5px">Strengths</div>
        <div class="row wrap" style="gap:5px;margin-bottom:10px">${rep.strengths.map((s) => `<span class="chip good">${esc(s.label ?? s.k)} ${s.v}</span>`).join('')}</div>` : ''}
      ${rep.weaknesses?.length ? `<div class="eyebrow" style="margin-bottom:5px">Concerns</div>
        <div class="row wrap" style="gap:5px;margin-bottom:10px">${rep.weaknesses.map((s) => `<span class="chip warn">${esc(s.label ?? s.k)} ${s.v}</span>`).join('')}</div>` : ''}
      <div class="report-facts">
        ${rep.devTrait ? `<div class="rf-row"><span>Development</span><strong>${esc(DEV_TRAIT_MAP[rep.devTrait]?.label ?? rep.devTrait)}</strong></div>` : ''}
        ${rep.personality ? `<div class="rf-row"><span>Personality</span><strong>${esc(PERSONALITY_MAP[rep.personality]?.label ?? rep.personality)}</strong></div>` : ''}
        ${rep.readiness ? `<div class="rf-row"><span>NFL readiness</span><strong>${esc(rep.readiness)}</strong></div>` : ''}
        ${rep.bustRisk != null ? `<div class="rf-row"><span>Bust risk</span><strong>${Math.round(rep.bustRisk * 100)}%</strong></div>` : ''}
        ${team?.scouting?.scouts?.length ? `<div class="rf-row"><span>Room</span><strong>${team.scouting.scouts.length} scouts</strong></div>` : ''}
      </div>
      ${rep.opinions?.length ? `<div class="eyebrow" style="margin:12px 0 5px">The room disagrees</div>
        <div class="opinion-list">${rep.opinions.map((o) => `<div class="opinion-row">
          <span class="or-name">${esc(o.name)}</span>
          <span class="or-grade">${esc(o.grade)}</span>
          <span class="or-range">${o.overall} OVR</span>
          <span class="or-note">${esc(o.note)}</span>
        </div>`).join('')}</div>` : ''}
      ${rep.attrRanges?.length ? `<div class="eyebrow" style="margin:12px 0 5px">Trait estimates</div>
        <div class="attr-range-grid">${rep.attrRanges.map((a) => `<div class="attr-range">
          <span class="ar-label">${esc(a.label)}</span>
          <span class="ar-bar">${meter((a.min + a.max) / 2, 99)}</span>
          <span class="ar-value">${a.exact ? `${a.min}–${a.max}` : `${a.min}–${a.max}`}</span>
        </div>`).join('')}</div>` : ''}
      ${p.scouting?.history?.length ? `<div class="eyebrow" style="margin:12px 0 5px">Scouting history</div>
        <div class="scout-history">${p.scouting.history.slice().reverse().map((h) => `<div class="sh-row"><span class="sh-week">${h.season} · W${h.week}</span><span class="sh-note">${esc(h.note)}</span><span class="sh-conf">${Math.round((h.conf ?? 0) * 100)}%</span></div>`).join('')}</div>` : ''}
    </div>
  </div>`;
}

function collegeCard(p) {
  const cols = collegeColumns(p.pos);
  const stats = p.collegeStats ?? [];
  if (!stats.length) {
    if (!p.collegeSummary) return '';
    return `<div class="card prospect-section">
      <div class="card-head"><h3>College career</h3><span class="chip">${esc(p.college)} · ${esc(p.collegeConf ?? '')}</span></div>
      <div class="prospect-section-body">
        <p class="small muted" style="margin:0 0 6px">${esc(p.collegeSummary)}</p>
        <div class="tiny dim">${esc(p.collegeClass ?? '')} · Hometown: ${esc(p.hometown ?? '—')}</div>
      </div>
    </div>`;
  }
  return `<div class="card prospect-section">
    <div class="card-head"><h3>College career</h3><span class="chip">${esc(p.college)} · ${esc(p.collegeConf ?? '')}</span></div>
    <div class="prospect-section-body">
      <p class="small muted" style="margin:0 0 8px">${esc(p.collegeSummary ?? '')}${p.collegeArc ? ` · ${esc(p.collegeArc)}` : ''}</p>
      <div class="college-table-wrap">
        <table class="college-table">
          <thead><tr><th>Season</th>${cols.map(([, label]) => `<th>${esc(label)}</th>`).join('')}</tr></thead>
          <tbody>${stats.map((line) => `<tr>
            <td>${esc(String(line.season))}</td>
            ${cols.map(([key]) => `<td>${esc(String(line[key] ?? '—'))}</td>`).join('')}
          </tr>`).join('')}</tbody>
        </table>
      </div>
      <div class="tiny dim" style="margin-top:6px">Hometown: ${esc(p.hometown ?? '—')} · ${p.collegePrestige === 5 ? 'Blue-blood program' : p.collegePrestige === 4 ? 'Power program' : p.collegePrestige === 3 ? 'Group of five program' : 'Small-school program'}</div>
    </div>
  </div>`;
}

function combineCard(p) {
  const c = p.combine;
  const pro = p.proDay;
  if (!c && !pro) return '';
  return `<div class="card prospect-section">
    <div class="card-head"><h3>Testing</h3><span class="chip">${c?.participated ? 'Combine' : ''}${c?.participated && pro?.participated ? ' · ' : ''}${pro?.participated ? 'Pro day' : ''}</span></div>
    <div class="prospect-section-body">
      ${c?.participated ? `<div class="testing-grid">
        ${testingStat('40-yard', c.forty, 's')}
        ${testingStat('Vertical', c.vertical, '"')}
        ${testingStat('Broad', c.broad, '"')}
        ${testingStat('Bench', c.bench, ' reps')}
        ${testingStat('Shuttle', c.shuttle, 's')}
        ${testingStat('3-cone', c.cone, 's')}
      </div>
      ${c.drills?.length ? `<div class="row wrap" style="gap:5px;margin:8px 0">${c.drills.map((d) => `<span class="chip">${esc(d.name)} ${d.score}</span>`).join('')}</div>` : ''}
      <p class="small muted" style="margin:4px 0 0">${esc(c.note ?? '')}</p>` : `<p class="small muted" style="margin:0 0 8px">${esc(c?.note ?? 'Did not work out at the combine.')}</p>`}
      ${pro?.participated ? `<div class="proday-line"><span class="eyebrow">Pro day</span><span class="small">${esc(pro.note ?? '')}</span><span class="mono">${pro.forty}s · ${pro.vertical}" · ${pro.bench} reps</span></div>` : ''}
      ${c?.interviews?.length ? `<div class="eyebrow" style="margin:10px 0 5px">Team interviews</div>
        <div class="row wrap" style="gap:5px">${c.interviews.map((i) => `<span class="chip">${esc(i.note)} · ${esc(i.grade)}</span>`).join('')}</div>` : ''}
    </div>
  </div>`;
}

function testingStat(label, value, unit) {
  return `<div class="testing-stat"><span class="ts-label">${esc(label)}</span><strong>${value != null ? `${esc(String(value))}${esc(unit)}` : '—'}</strong></div>`;
}

function careerCard(p) {
  const c = p.career;
  if (!c) return '';
  return `<div class="card prospect-section">
    <div class="card-head"><h3>NFL career</h3><span class="chip gold">${c.hof ? 'Hall of Fame' : 'Retired'}</span></div>
    <div class="prospect-section-body">
      <div class="career-grid">
        <div><span class="eyebrow">Seasons</span><strong>${c.seasons ?? 0}</strong></div>
        <div><span class="eyebrow">Pro Bowls</span><strong>${c.proBowls ?? 0}</strong></div>
        <div><span class="eyebrow">All-Pro</span><strong>${c.allPro ?? 0}</strong></div>
        <div><span class="eyebrow">Titles</span><strong>${c.titles ?? 0}</strong></div>
        <div><span class="eyebrow">Peak</span><strong>${c.peakOverall ?? '—'}</strong></div>
        <div><span class="eyebrow">Final year</span><strong>${c.retiredYear ?? '—'}</strong></div>
      </div>
      ${c.awards?.length ? `<div class="row wrap" style="gap:5px;margin-top:8px">${c.awards.map((a) => `<span class="chip gold">${esc(typeof a === 'string' ? a : `${a.id ?? 'Award'}${a.year ? ` ${a.year}` : ''}`)}</span>`).join('')}</div>` : ''}
    </div>
  </div>`;
}

/* ============================================================
   BINDERS
   ============================================================ */

export function bindScouting(root) {
  root.querySelectorAll('[data-action="scouting-tab"]').forEach((b) =>
    b.addEventListener('click', () => store.setUI('scoutingTab', b.dataset.tab)));

  root.querySelectorAll('[data-action="scouting-scope"]').forEach((b) =>
    b.addEventListener('click', () => store.setUI('scoutingScope', b.dataset.scope)));

  root.querySelectorAll('[data-action="scouting-analyst"]').forEach((b) =>
    b.addEventListener('click', () => store.setUI('scoutingAnalyst', b.dataset.id)));

  const pos = root.querySelector('[data-action="scouting-pos"]');
  if (pos) pos.addEventListener('change', () => store.setUI('scoutingPos', pos.value));

  const college = root.querySelector('[data-action="scouting-college"]');
  if (college) college.addEventListener('change', () => store.setUI('scoutingCollege', college.value));

  const round = root.querySelector('[data-action="scouting-round"]');
  if (round) round.addEventListener('change', () => store.setUI('scoutingRound', round.value));

  const sort = root.querySelector('[data-action="scouting-sort"]');
  if (sort) sort.addEventListener('change', () => store.setUI('scoutingSort', sort.value));

  const search = root.querySelector('[data-action="scouting-search"]');
  if (search) {
    search.addEventListener('input', () => {
      store.ui.scoutingQuery = search.value;
      const q = search.value.trim().toLowerCase();
      const rows = root.querySelectorAll('#draft-list [data-search]');
      let visible = 0;
      rows.forEach((row) => {
        const show = !q || (row.dataset.search ?? '').includes(q);
        row.style.display = show ? '' : 'none';
        if (show) visible++;
      });
      const count = root.querySelector('#draft-count');
      if (count) count.textContent = `${visible} prospect${visible === 1 ? '' : 's'} matching “${search.value}”`;
    });
  }

  root.querySelectorAll('[data-action="hire-scout"]').forEach((b) =>
    b.addEventListener('click', () => store.hireScout()));
  root.querySelectorAll('[data-action="upgrade-scouting"]').forEach((b) =>
    b.addEventListener('click', () => store.upgradeScouting()));
  root.querySelectorAll('[data-action="fund-scouting"]').forEach((b) =>
    b.addEventListener('click', () => store.fundScouting()));

  root.querySelectorAll('[data-action="scout-focus"]').forEach((s) =>
    s.addEventListener('change', () => store.setScoutFocus(s.dataset.id, s.value)));

  root.querySelectorAll('[data-action="history-class"]').forEach((b) =>
    b.addEventListener('click', () => store.setUI('scoutingHistoryClass', b.dataset.id)));
  root.querySelectorAll('[data-action="history-back"]').forEach((b) =>
    b.addEventListener('click', () => store.setUI('scoutingHistoryClass', null)));

  root.querySelectorAll('[data-action="scout-prospect"]').forEach((b) =>
    b.addEventListener('click', () => store.scoutProspect(b.dataset.id)));
}

export function bindProspect(root) {
  root.querySelectorAll('[data-action="scout-prospect"]').forEach((b) =>
    b.addEventListener('click', () => store.scoutProspect(b.dataset.id)));
  root.querySelectorAll('[data-action="scout-lead"]').forEach((s) =>
    s.addEventListener('change', () => store.assignScout(s.dataset.prospect, s.value)));
}
