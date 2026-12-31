/* ============================================================
   screen-press.js — Press Room & interview suite
   ============================================================
   The media's questions, answered in the user's own words.
   A press conference is a podium: reporters ask, the coach
   chooses a tone and answers. An interview is a sit-down: the
   reporter asks, and the user answers as the player, coach or
   owner being questioned, in their voice. Both are kept in the
   archive and on ESPN.
   ============================================================ */

import { esc } from '../core/util.js';
import { icon } from '../ui/icons.js';
import {
  teamLogo, playerAvatar, sectionHead, emptyState,
} from '../ui/widgets.js';
import { displayDevTrait } from '../core/player.js';
import { store } from '../ui/store.js';
import { openConfirm } from './shell.js';
import {
  NETWORK, BRAND_LOGOS, authorById, authorAvatar, beatWriterFor,
} from '../data/media.js';
import {
  TONE_ORDER, toneMeta, typeMeta, kindMeta,
} from '../data/press.js';
import {
  openPressEntries, archivePressEntries, entryById, pressMetrics, pressGoals,
  currentQuestion, pressArchiveSeasons, pressPendingCount, entrySearchText, GOAL_LABELS,
} from '../systems/press.js';
import { articleById } from '../systems/media.js';
import { mediaHeader } from './screen-media.js';

/* ============================================================
   SMALL HELPERS
   ============================================================ */

const LEVEL_LABELS = { minor: 'Minor', notable: 'Notable', major: 'Major', breaking: 'Breaking' };
const levelLabel = (id) => LEVEL_LABELS[id] ?? 'Notable';

function reportersOf(entry) {
  return (entry?.reporterIds ?? []).map((id) => authorById(id)).filter(Boolean);
}

function remainingCount(entry) {
  const answered = new Set((entry.answers ?? []).map((a) => a.questionId));
  const skipped = new Set(entry.skipped ?? []);
  return (entry.questions ?? []).filter((q) => !answered.has(q.id) && !skipped.has(q.id)).length;
}

function whenLabel(entry) {
  const year = entry.season ?? '';
  if (entry.phase === 'draft') return `Draft · ${year}`;
  if (entry.phase === 'combine' || entry.phase === 'prodays') return `Offseason · ${year}`;
  if (entry.phase === 'freeagency') return `Free agency · ${year}`;
  if (entry.phase === 'offseason' || entry.phase === 'awards') return `Offseason · ${year}`;
  if (entry.phase === 'playoffs') return `${(entry.week ?? 0) >= 19 ? 'Playoffs' : `Week ${entry.week}`} · ${year}`;
  if (!entry.week) return `Preseason · ${year}`;
  return `Week ${entry.week} · ${year}`;
}

function subjectThumb(league, entry) {
  const team = league?.teams?.[entry.teamId] ?? null;
  const subject = entry.subject;
  if (!subject) return team ? teamLogo(team, 'sm') : `<span class="press-subject-badge">${icon('mic')}</span>`;
  if (subject.kind === 'player') {
    const p = (team?.roster ?? []).find((x) => x.id === subject.id);
    if (p) return playerAvatar(p, team);
    return `<span class="press-subject-badge">${esc(subject.pos ?? 'P')}</span>`;
  }
  if (subject.kind === 'exec') {
    return `<span class="press-subject-badge">${icon(subject.pos === 'Owner' ? 'crown' : 'doc')}</span>`;
  }
  return `<span class="press-subject-badge">${icon('clipboard')}</span>`;
}

function effectPreview(eff, entry) {
  if (!eff) return [];
  const labels = {
    morale: 'Team morale', relationships: 'Locker room', media: 'Media',
    reputation: 'Reputation', fans: 'Fan approval', expectation: 'Expectations',
  };
  const out = [];
  for (const [key, label] of Object.entries(labels)) {
    const v = Number(eff[key]);
    if (Number.isFinite(v) && Math.abs(v) >= 0.05) {
      out.push({ delta: v, text: `${label} ${v > 0 ? '+' : ''}${v}` });
    }
  }
  if (eff.subject) {
    const who = entry?.subject?.name ?? 'Subject';
    for (const [key, label] of Object.entries({ confidence: 'confidence', morale: 'morale', satisfaction: 'satisfaction' })) {
      const v = Number(eff.subject[key]);
      if (Number.isFinite(v) && Math.abs(v) >= 0.05) {
        out.push({ delta: v, text: `${who} ${label} ${v > 0 ? '+' : ''}${v}` });
      }
    }
  }
  if (Array.isArray(eff.players)) {
    for (const p of eff.players) {
      const v = Number(p.confidence ?? p.morale ?? p.satisfaction ?? 0);
      if (Number.isFinite(v) && Math.abs(v) >= 0.05) {
        const roster = store.league?.teams?.[entry?.teamId]?.roster ?? [];
        const player = roster.find((x) => x.id === p.id);
        const who = player ? `${player.firstName ?? ''} ${player.lastName ?? ''}`.trim() : 'Player';
        out.push({ delta: v, text: `${who || 'Player'} reaction ${v > 0 ? '+' : ''}${v}` });
        break;
      }
    }
  }
  return out;
}

function previewStrip(eff, entry) {
  const lines = effectPreview(eff, entry);
  if (!lines.length) return '';
  return `<span class="pr-preview">${lines.slice(0, 4).map((l) => `<span class="eff-pill ${l.delta > 0 ? 'pos' : 'neg'}">${esc(l.text)}</span>`).join('')}</span>`;
}

function goalChip(goal) {
  if (!goal?.type) return '';
  const label = goal.label ?? GOAL_LABELS?.[goal.type]?.label ?? goal.type;
  return `<span class="press-goal-chip">${icon('target')} Sets goal: ${esc(label)}${goal.promise ? ` — “${esc(goal.promise)}”` : ''}</span>`;
}

function goalsCard(league, team) {
  const { active, resolved } = pressGoals(league, team?.id);
  if (!active.length && !resolved.length) return '';
  return `<div class="card pad press-goals-card">
    <div class="row between" style="margin-bottom:8px">
      <div><div class="eyebrow">On the record</div><h3 style="font-size:15px;font-weight:850">Promises & goals</h3></div>
      <span class="chip">${active.length} active</span>
    </div>
    ${active.length ? `<div class="press-goal-list">${active.map((g) => `<div class="press-goal active">
      <div class="pg-top"><span class="press-goal-chip">${icon('target')} ${esc(g.label)}</span><span class="pg-who">${esc(g.subjectName)}</span></div>
      <div class="pg-promise">“${esc(g.promise)}”</div>
      <div class="tiny dim">Waiting on the result. Delivering gives a heavy boost; missing it costs the locker room, the fans and the network.</div>
    </div>`).join('')}</div>` : `<div class="tiny dim">No active promises. Some interview answers put a goal on the record.</div>`}
    ${resolved.length ? `<div class="press-goal-resolved">
      ${resolved.slice(0, 3).map((g) => `<div class="press-goal ${esc(g.status)}">
        <div class="pg-top"><span class="press-goal-chip">${icon(g.status === 'met' ? 'check' : 'warn')} ${esc(g.label)}</span><span class="pg-status">${g.status === 'met' ? 'Kept' : 'Missed'}</span></div>
        <div class="pg-promise">${esc(g.subjectName)}: “${esc(g.promise)}”</div>
        <div class="pg-result">${esc(g.resultText ?? '')}</div>
        ${g.lines?.length ? effectStrip(g.lines) : ''}
      </div>`).join('')}
    </div>` : ''}
  </div>`;
}

function toneChip(tone, small = true) {
  const t = toneMeta(tone);
  return `<span class="press-tone tone-${esc(t.id)} ${small ? 'sm' : ''}">${icon(t.icon)} ${esc(t.label)}</span>`;
}

function effectStrip(lines, cls = '') {
  if (!lines?.length) return '';
  return `<div class="press-effects ${cls}">
    ${lines.map((l) => `<span class="eff-pill ${l.delta > 0 ? 'pos' : 'neg'}">${esc(l.text)}</span>`).join('')}
  </div>`;
}

function outcomeStrip(lines, cls = '') {
  if (!lines?.length) return '';
  return `<div class="press-effects ${cls}">
    ${lines.map((l) => `<span class="eff-pill ${l.delta > 0 ? 'pos' : 'neg'}">${esc(l.text)}</span>`).join('')}
  </div>`;
}

function stageHeader(league, team, entry) {
  const kind = kindMeta(entry.kind);
  const subject = entry.subject;
  return `<div class="press-stage-header">
    <div class="psh-art">
      ${subject ? subjectThumb(league, entry) : teamLogo(team, 'lg')}
      <span class="psh-glow"></span>
    </div>
    <div class="psh-body">
      <div class="press-kickers">
        <span class="press-type-chip ${esc(entry.type)}">${icon(entry.type === 'interview' ? 'user' : 'mic')} ${esc(typeMeta(entry.type).label)}</span>
        <span class="press-kind-chip">${icon(kind.icon)} ${esc(kind.short)}</span>
        <span class="press-level ${esc(entry.level)}">${esc(levelLabel(entry.level))}</span>
        ${entry.status === 'completed' ? `<span class="chip plain">${icon('check')} Archived</span>` : ''}
      </div>
      <h1 class="press-title">${esc(entry.title)}</h1>
      ${entry.dek ? `<p class="press-dek">${esc(entry.dek)}</p>` : ''}
      ${subject ? `<div class="press-subject-line">${esc(subject.name)} <span>${esc(subject.role ?? '')}</span>${subject.personality ? `<span class="dim"> · ${esc(subject.personality)}</span>` : ''}</div>` : ''}
      <div class="press-meta-line">
        <span>${esc(team?.fullName ?? 'Franchise')}</span>
        <span class="dim">·</span>
        <span>${esc(entry.label ?? '')}</span>
        <span class="dim">·</span>
        <span>${esc(String(entry.season ?? ''))} season</span>
      </div>
    </div>
  </div>`;
}

/* ============================================================
   PRESS ROOM — DESK
   ============================================================ */

export function pressScreen() {
  const league = store.league;
  const team = store.myTeam;
  if (!league || !team) return emptyState('No franchise');
  const tab = store.ui.pressTab ?? 'desk';
  return `
  <div class="screen wide press-screen">
    ${mediaHeader(league, 'press')}
    <div class="press-head">
      <div>
        <div class="eyebrow accent">ESPN</div>
        <h1 class="page-title">Press Room</h1>
        <div class="page-sub">${pressPendingCount(league)
          ? `${pressPendingCount(league)} media request${pressPendingCount(league) === 1 ? '' : 's'} on the desk.`
          : 'The podium is quiet for now.'} Every answer moves the locker room, the network and the fan base.</div>
      </div>
      <div class="press-subtabs">
        <button class="${tab === 'desk' ? 'active' : ''}" data-action="press-tab" data-tab="desk">${icon('mic')} Desk${pressPendingCount(league) ? ` <span class="press-count">${pressPendingCount(league)}</span>` : ''}</button>
        <button class="${tab === 'archive' ? 'active' : ''}" data-action="press-tab" data-tab="archive">${icon('search')} Archive</button>
      </div>
    </div>
    ${tab === 'archive' ? pressArchiveView(league, team) : pressDeskView(league, team)}
  </div>`;
}

function pressDeskView(league, team) {
  const open = openPressEntries(league);
  const recent = archivePressEntries(league).slice(0, 3);
  const m = pressMetrics(league, team.id);
  const beat = beatWriterFor(team);

  return `
  <div class="press-desk-grid">
    <div class="press-main-col">
      ${sectionHead('On the desk')}
      ${open.length
        ? `<div class="press-requests">${open.map((e) => openEntryCard(league, e)).join('')}</div>`
        : `<div class="card">${emptyState('No requests waiting', 'Play a game, make a move or reach the end of the season and the press room will call.', 'mic')}</div>`}

      ${goalsCard(league, team)}

      ${recent.length ? `
        ${sectionHead('Latest from the podium')}
        <div class="press-requests">
          ${recent.map((e) => archiveEntryCard(league, e)).join('')}
        </div>
        <div style="margin-top:10px">
          <button class="btn sm ghost block" data-action="press-tab" data-tab="archive">${icon('search')} Search the full archive</button>
        </div>` : ''}
    </div>

    <aside class="press-rail">
      ${pulseCard(league, team, m)}
      <div class="media-rail-card press-beat-card">
        <div class="mrc-head">
          <div><div class="eyebrow">Your beat</div><h3>${esc(beat.name)}</h3></div>
          ${authorAvatar(beat, 'md')}
        </div>
        <div class="press-beat-role">${esc(beat.role)} · ${esc(beat.personality)}</div>
        <div class="press-beat-style">“${esc(beat.style)}”</div>
        <div class="mrc-foot">${esc(beat.tendency)}</div>
      </div>
      <div class="media-rail-card press-rules-card">
        <div class="mrc-head"><div><div class="eyebrow">The room</div><h3>How it works</h3></div></div>
        <p class="press-help"><strong>Press conference:</strong> ESPN's reporters ask the questions. Pick the tone of your answer — every choice shows what it will do to the locker room, the network and the fan base before you commit.</p>
        <p class="press-help"><strong>Interview:</strong> ESPN sits down with the owner, general manager, coach or player. The reporter asks and you answer as the person being questioned — every reply is in their voice, and some answers set a public goal on the record.</p>
        <p class="press-help"><strong>Promises:</strong> a goal marked with a target is tracked in the simulation. Deliver it for a heavy boost; miss it and the club pays a heavy price.</p>
      </div>
    </aside>
  </div>`;
}

function pulseCard(league, team, m) {
  if (!m) return '';
  const rows = [
    ['Team morale', m.morale, 'Average of the locker room'],
    ['Locker room', m.relationships, 'Player relationships'],
    ['Media perception', m.media, 'How the press sees the club'],
    ['Fan approval', m.fans, 'Public support'],
    ['Public reputation', m.reputation, 'How the league sees the club'],
    ['Expectations', m.expectation, 'What the organization expects'],
  ];
  return `<div class="card pad press-pulse">
    <div class="row between" style="margin-bottom:9px">
      <div><div class="eyebrow">Franchise pulse</div><h3 style="font-size:15px;font-weight:850">How the room feels</h3></div>
      <span class="chip">${esc(`${team?.record?.w ?? 0}-${team?.record?.l ?? 0}${team?.record?.t ? `-${team.record.t}` : ''}`)}</span>
    </div>
    <div class="press-pulse-grid">
      ${rows.map(([label, val, sub]) => `<div class="pp-row">
        <div class="row between"><span class="pp-label">${esc(label)}</span><span class="mono pp-val">${Math.round(val ?? 0)}</span></div>
        <div class="meter ${val >= 65 ? 'good' : val >= 45 ? 'warn' : 'bad'}"><i style="width:${Math.max(0, Math.min(100, val ?? 0))}%"></i></div>
        <div class="tiny dim">${esc(sub)}</div>
      </div>`).join('')}
    </div>
  </div>`;
}

function openEntryCard(league, entry) {
  const team = league.teams?.[entry.teamId];
  const kind = kindMeta(entry.kind);
  const reporters = reportersOf(entry);
  const left = remainingCount(entry);
  const subject = entry.subject;
  return `<button class="press-request ${esc(entry.type)}" data-action="press-open" data-id="${esc(entry.id)}">
    <span class="pr-top">
      <span class="press-type-chip ${esc(entry.type)}">${icon(entry.type === 'interview' ? 'user' : 'mic')} ${esc(typeMeta(entry.type).short)}</span>
      <span class="press-kind-chip">${icon(kind.icon)} ${esc(kind.short)}</span>
      <span class="press-level ${esc(entry.level)}">${esc(levelLabel(entry.level))}</span>
      <span class="pr-time">${esc(whenLabel(entry))}</span>
    </span>
    <span class="pr-main">
      ${subject ? subjectThumb(league, entry) : teamLogo(team, 'sm')}
      <span class="pr-body">
        <span class="pr-title">${esc(entry.title)}</span>
        <span class="pr-dek">${esc(entry.dek)}</span>
        ${subject ? `<span class="pr-subject">${esc(subject.name)} · ${esc(subject.role ?? '')}</span>` : ''}
      </span>
      <span class="pr-go">${icon('right')}</span>
    </span>
    <span class="pr-foot">
      <span class="pr-reporters">${reporters.slice(0, 4).map((r) => authorAvatar(r, 'xs')).join('')}<span>${esc(reporters.map((r) => r.name).slice(0, 2).join(' and ') || 'ESPN')}</span></span>
      <span class="pr-left">${left} question${left === 1 ? '' : 's'} ${entry.type === 'interview' ? 'available' : 'to go'}</span>
    </span>
  </button>`;
}

/* ============================================================
   PRESS ROOM — ARCHIVE
   ============================================================ */

function archiveEntryCard(league, entry) {
  const kind = kindMeta(entry.kind);
  const reporters = reportersOf(entry);
  const summary = entry.summary ?? {};
  const answered = summary.answered ?? entry.answers?.length ?? 0;
  const subject = entry.subject;
  return `<button class="press-archive-card" data-action="press-open" data-id="${esc(entry.id)}" data-search="${esc(entrySearchText(entry))}">
    <span class="pac-top">
      <span class="press-type-chip ${esc(entry.type)}">${icon(entry.type === 'interview' ? 'user' : 'mic')} ${esc(typeMeta(entry.type).short)}</span>
      <span class="press-kind-chip">${icon(kind.icon)} ${esc(kind.label)}</span>
      <span class="press-level ${esc(entry.level)}">${esc(levelLabel(entry.level))}</span>
      <span class="pr-time">${esc(whenLabel(entry))}</span>
    </span>
    <span class="pac-title">${esc(entry.title)}</span>
    <span class="pac-dek">${esc(entry.dek)}</span>
    ${subject ? `<span class="pac-subject">${esc(subject.name)} <span>${esc(subject.role ?? '')}</span></span>` : ''}
    <span class="pac-foot">
      <span class="pr-reporters">${reporters.slice(0, 3).map((r) => authorAvatar(r, 'xs')).join('')}<span>${esc(reporters.length ? `${reporters[0].name}${reporters.length > 1 ? ` + ${reporters.length - 1}` : ''}` : 'ESPN')}</span></span>
      <span class="pr-left">${answered} answer${answered === 1 ? '' : 's'}${entry.endedEarly ? ' · ended early' : ''}</span>
    </span>
  </button>`;
}

function pressArchiveView(league) {
  const ui = store.ui;
  const type = ui.pressType ?? 'all';
  const kind = ui.pressKind ?? 'all';
  const season = ui.pressSeason ?? 'all';
  const query = ui.pressQuery ?? '';
  const all = archivePressEntries(league);
  const seasons = pressArchiveSeasons(league);
  const kinds = [...new Set(all.map((e) => e.kind))]
    .map((id) => [id, kindMeta(id)]).sort((a, b) => a[1].label.localeCompare(b[1].label));

  let items = all;
  if (type !== 'all') items = items.filter((e) => e.type === type);
  if (kind !== 'all') items = items.filter((e) => e.kind === kind);
  if (season !== 'all') items = items.filter((e) => String(e.season) === String(season));
  const q = String(query).toLowerCase().trim();
  if (q) items = items.filter((e) => entrySearchText(e).includes(q));

  const total = all.length;
  return `
  <div class="archive-head">
    <div>
      <div class="eyebrow accent">ESPN</div>
      <h1 class="page-title">Press archive</h1>
      <div class="page-sub">${total} appearance${total === 1 ? '' : 's'} kept · press conferences and interviews from every season.</div>
    </div>
  </div>

  <div class="archive-filters">
    <input class="input archive-search" type="search" value="${esc(query)}" placeholder="Search titles, reporters, questions and answers…" data-action="press-search" aria-label="Search the press archive">
    <select class="select" data-action="press-type">
      <option value="all" ${type === 'all' ? 'selected' : ''}>Everything</option>
      <option value="press" ${type === 'press' ? 'selected' : ''}>Press conferences</option>
      <option value="interview" ${type === 'interview' ? 'selected' : ''}>Interviews</option>
    </select>
    <select class="select" data-action="press-kind">
      <option value="all" ${kind === 'all' ? 'selected' : ''}>All occasions</option>
      ${kinds.map(([id, meta]) => `<option value="${esc(id)}" ${kind === id ? 'selected' : ''}>${esc(meta.label)}</option>`).join('')}
    </select>
    <select class="select" data-action="press-season">
      <option value="all" ${season === 'all' ? 'selected' : ''}>All seasons</option>
      ${seasons.map((s) => `<option value="${s.season}" ${String(season) === String(s.season) ? 'selected' : ''}>${esc(String(s.season))} season</option>`).join('')}
    </select>
  </div>

  <div class="archive-count" id="press-count">${items.length} appearance${items.length === 1 ? '' : 's'}${type !== 'all' ? ` · ${type === 'press' ? 'press conferences' : 'interviews'}` : ''}${q ? ` matching “${esc(query)}”` : ''}</div>

  ${items.length
    ? `<div class="press-archive-grid" id="press-archive-grid">
        ${items.slice(0, 120).map((e) => archiveEntryCard(league, e)).join('')}
      </div>
      ${items.length > 120 ? `<p class="tiny dim" style="margin-top:10px">Showing the latest 120 of ${items.length} matching appearances. Narrow the filters to read further back.</p>` : ''}`
    : `<div class="card">${emptyState('No appearances match', total ? 'Clear the filters to see the whole archive.' : 'Press conferences and interviews will be kept here once they finish.', 'search')}</div>`}
  `;
}

/* ============================================================
   LIVE PRESS CONFERENCE OR INTERVIEW
   ============================================================ */

export function pressEntryScreen(params) {
  const league = store.league;
  if (!league) return emptyState('No franchise');
  const entry = entryById(league, params?.id);
  if (!entry) {
    return `<div class="screen wide press-screen">
      ${mediaHeader(league, 'press')}
      <div class="card">${emptyState('Appearance not found', 'It may have been removed from the press room.', 'mic')}</div>
    </div>`;
  }
  const team = league.teams?.[entry.teamId] ?? store.myTeam;
  if (entry.status === 'completed') return completedEntryScreen(league, team, entry);
  if (entry.type === 'interview') return liveInterviewScreen(league, team, entry);
  return livePressScreen(league, team, entry);
}

function entryTopBar(entry) {
  return `<div class="row between press-entry-top">
    <button class="btn sm ghost" data-action="go" data-screen="press">${icon('back')} Press Room</button>
    <span class="press-progress-label">${entry.type === 'interview' ? 'Interview' : 'Press conference'} · ${esc(whenLabel(entry))}</span>
  </div>`;
}

function livePressScreen(league, team, entry) {
  const question = currentQuestion(entry);
  const total = entry.questions?.length ?? 0;
  const answered = entry.answers?.length ?? 0;
  const skipped = entry.skipped?.length ?? 0;
  const step = Math.min(total, answered + skipped + (question ? 1 : 0));
  const reporters = reportersOf(entry);
  const reporter = question ? authorById(question.reporterId) : null;
  const m = pressMetrics(league, entry.teamId);
  const answeredLines = (entry.answers ?? []).flatMap((a) => a.lines ?? []);

  if (!question) {
    return completedEntryScreen(league, team, entry);
  }

  return `
  <div class="screen wide press-screen">
    ${mediaHeader(league, 'press')}
    ${entryTopBar(entry)}
    ${stageHeader(league, team, entry)}

    <div class="press-live-grid">
      <div class="press-main-col">
        <div class="press-question-card">
          <div class="pq-top">
            ${authorAvatar(reporter, 'md')}
            <div class="pq-who">
              <div class="pq-name">${esc(reporter?.name ?? 'The reporter')} <span>${esc(reporter?.role ?? '')}</span></div>
              <div class="tiny dim">${esc(reporter?.style ?? reporter?.personality ?? '')}</div>
            </div>
            <span class="pq-num">Question ${step} of ${total}</span>
          </div>
          <div class="pq-text">${esc(question.text)}</div>
          <div class="press-progress-dots">
            ${(entry.questions ?? []).map((q, i) => {
              const done = (entry.answers ?? []).some((a) => a.questionId === q.id);
              const wasSkipped = (entry.skipped ?? []).includes(q.id);
              const now = q.id === question.id;
              return `<span class="pp-dot ${done ? 'done' : wasSkipped ? 'skipped' : now ? 'now' : ''}"></span>`;
            }).join('')}
          </div>
        </div>

        <div class="press-responses">
          ${(question.responses ?? []).map((r) => {
            const t = toneMeta(r.tone);
            return `<button class="press-response tone-${esc(r.tone)}" data-action="press-answer" data-q="${esc(question.id)}" data-r="${esc(r.id)}">
              <span class="press-tone ${esc(r.tone)}">${icon(t.icon)} ${esc(t.label)}</span>
              <span class="pr-text">${esc(r.text)}</span>
              <span class="pr-hint">${esc(t.hint)}</span>
              ${previewStrip(r.effects, entry)}
              ${r.goal ? goalChip(r.goal) : ''}
            </button>`;
          }).join('')}
        </div>

        <div class="press-actions">
          <button class="btn ghost" data-action="press-skip">${icon('forward')} Skip question</button>
          <button class="btn ghost" data-action="press-end">${icon('close')} End press conference</button>
        </div>

        ${answered ? `
          ${sectionHead('Already said')}
          <div class="press-transcript">
            ${(entry.answers ?? []).map((a) => answerBlock(league, entry, a)).join('')}
          </div>` : ''}
      </div>

      <aside class="press-rail">
        ${pulseCard(league, team, m)}
        ${reportersCard(reporters, entry)}
        ${answeredLines.length ? `<div class="card pad">
          <div class="eyebrow">So far</div>
          <h3 style="font-size:14px;font-weight:850;margin-bottom:8px">How the room has moved</h3>
          ${effectStrip(answeredLines)}
        </div>` : ''}
      </aside>
    </div>
  </div>`;
}

function subjectStatLine(p) {
  const s = p?.seasonStats ?? {};
  if (!p) return '';
  if (p.pos === 'QB') return `${s.passYds ?? 0} pass yds · ${s.passTD ?? 0} TD · ${s.passInt ?? 0} INT`;
  if (p.pos === 'RB' || p.pos === 'FB') return `${s.rushYds ?? 0} rush yds · ${s.rushTD ?? 0} TD · ${s.rec ?? 0} rec`;
  if (p.pos === 'WR' || p.pos === 'TE') return `${s.rec ?? 0} rec · ${s.recYds ?? 0} yds · ${s.recTD ?? 0} TD`;
  if (p.pos === 'K' || p.pos === 'P') return `${s.fgMade ?? 0}/${s.fgAtt ?? 0} FG · ${s.punts ?? 0} punts`;
  return `${s.tackles ?? 0} tkl · ${s.defSacks ?? 0} sacks · ${s.ints ?? 0} INT`;
}

function interviewSubjectPanel(league, team, entry) {
  const subject = entry.subject;
  if (!subject) return '';
  const p = subject.kind === 'player' ? (team?.roster ?? []).find((x) => x.id === subject.id) : null;
  const dev = p ? displayDevTrait(p) : null;
  const rec = team ? `${team.record?.w ?? 0}-${team.record?.l ?? 0}${team.record?.t ? `-${team.record.t}` : ''}` : '';
  return `<aside class="interview-subject-panel">
    <div class="isp-portrait-wrap">
      ${p ? playerAvatar(p, team, 'dpr') : subjectThumb(league, entry)}
    </div>
    <div class="isp-body">
      <div class="isp-kicker">${esc(subject.kind === 'player' ? 'Player sit-down' : subject.kind === 'coach' ? 'Coach sit-down' : 'Front office sit-down')}</div>
      <div class="isp-name">${esc(subject.name)}</div>
      <div class="isp-role">${esc(subject.role ?? '')}</div>
      <div class="isp-chips">
        ${p ? `<span class="chip gold">${esc(String(p.overall ?? '—'))} OVR</span><span class="chip plain">${esc(p.pos)}</span><span class="chip plain">Age ${esc(String(p.age ?? '—'))}</span>` : ''}
        ${dev ? `<span class="chip" style="color:${dev.color};border-color:${dev.color}88;background:${dev.color}1f">${esc(dev.label)}</span>` : ''}
        ${subject.personality ? `<span class="chip plain">${esc(subject.personality)}</span>` : ''}
      </div>
      ${p ? `<div class="isp-stats">
        <span class="tiny dim">${esc(String(entry.season ?? ''))} season</span>
        <div class="isp-stat-line">${esc(subjectStatLine(p))}</div>
      </div>` : ''}
      ${team ? `<div class="isp-team">${teamLogo(team, 'xs')}<span>${esc(team.abbr)}</span><span class="mono">${esc(rec)}</span></div>` : ''}
      <div class="isp-note">${subject.kind === 'player'
        ? 'Every reply is in their voice: personality, season and role shape the answer.'
        : 'The answers follow the record, the roster and the person at the microphone.'}</div>
    </div>
  </aside>`;
}

/** The side-by-side interview room: subject on the left, conversation on the right. */
function interviewStage(league, team, entry, roomHtml) {
  return `<div class="screen wide press-screen interview-screen">
    ${mediaHeader(league, 'press')}
    ${entryTopBar(entry)}
    <div class="interview-stage">
      ${interviewSubjectPanel(league, team, entry)}
      <div class="interview-room">
        <div class="interview-room-head">
          <div class="press-kickers">
            <span class="press-type-chip interview">${icon('user')} ${esc(typeMeta('interview').label ?? 'Interview')}</span>
            <span class="press-kind-chip">${icon(kindMeta(entry.kind).icon)} ${esc(kindMeta(entry.kind).short)}</span>
            <span class="press-level ${esc(entry.level)}">${esc(levelLabel(entry.level))}</span>
            ${entry.status === 'completed' ? `<span class="chip plain">${icon('check')} Archived</span>` : ''}
          </div>
          <h1 class="press-title">${esc(entry.title)}</h1>
          ${entry.dek ? `<p class="press-dek">${esc(entry.dek)}</p>` : ''}
          <div class="press-meta-line">
            <span>${esc(entry.label ?? '')}</span>
            <span class="dim">·</span>
            <span>${esc(String(entry.season ?? ''))} season</span>
          </div>
        </div>
        ${roomHtml}
      </div>
    </div>
  </div>`;
}

function liveInterviewScreen(league, team, entry) {
  const question = currentQuestion(entry);
  const total = entry.questions?.length ?? 0;
  const answered = entry.answers?.length ?? 0;
  const skipped = entry.skipped?.length ?? 0;
  const step = Math.min(total, answered + skipped + (question ? 1 : 0));
  const reporter = question
    ? authorById(question.reporterId)
    : authorById(entry.leadReporterId ?? entry.reporterIds?.[0]);
  const m = pressMetrics(league, entry.teamId);
  const subject = entry.subject;
  const answeredLines = (entry.answers ?? []).flatMap((a) => a.lines ?? []);

  if (!question) return completedEntryScreen(league, team, entry);

  const room = `
    <div class="press-question-card interview-question">
      <div class="pq-top">
        ${authorAvatar(reporter, 'md')}
        <div class="pq-who">
          <div class="pq-name">${esc(reporter?.name ?? 'ESPN')} <span>${esc(reporter?.role ?? '')}</span></div>
          <div class="tiny dim">${esc(reporter?.style ?? reporter?.personality ?? '')}</div>
        </div>
        <span class="pq-num">Question ${step} of ${total}</span>
      </div>
      <div class="pq-text">${esc(question.text)}</div>
      <div class="tiny dim" style="margin-top:8px">${icon('user')} You are answering as <b>${esc(subject?.name ?? 'the subject')}</b>. Pick the reply that sounds like ${esc(subject?.name?.split(' ')[0] ?? 'them')}.</div>
      <div class="press-progress-dots">
        ${(entry.questions ?? []).map((q) => {
          const done = (entry.answers ?? []).some((a) => a.questionId === q.id);
          const wasSkipped = (entry.skipped ?? []).includes(q.id);
          const now = q.id === question.id;
          return `<span class="pp-dot ${done ? 'done' : wasSkipped ? 'skipped' : now ? 'now' : ''}"></span>`;
        }).join('')}
      </div>
    </div>

    <div class="press-responses interview-responses">
      ${(question.responses ?? []).map((r) => {
        const t = toneMeta(r.tone);
        return `<button class="press-response tone-${esc(r.tone)}" data-action="press-answer" data-q="${esc(question.id)}" data-r="${esc(r.id)}">
          <span class="press-tone ${esc(r.tone)}">${icon(t.icon)} ${esc(t.label)}</span>
          <span class="pr-text">${esc(r.text)}</span>
          <span class="pr-hint">${esc(t.hint)}</span>
          ${previewStrip(r.effects, entry)}
          ${r.goal ? goalChip(r.goal) : ''}
        </button>`;
      }).join('')}
    </div>

    <div class="press-actions">
      <button class="btn ghost" data-action="press-skip">${icon('forward')} Skip question</button>
      <button class="btn ghost" data-action="press-end">${icon('close')} End interview</button>
    </div>

    ${answered ? `
      ${sectionHead('The interview so far')}
      <div class="press-transcript">
        ${(entry.answers ?? []).map((a) => interviewAnswerBlock(entry, a)).join('')}
      </div>` : ''}

    ${answeredLines.length ? `<div class="card pad interview-mood-card">
      <div class="eyebrow">So far</div>
      <h3 style="font-size:14px;font-weight:850;margin-bottom:8px">How the room has moved</h3>
      ${effectStrip(answeredLines)}
      <div style="margin-top:8px">${pulseCard(league, team, m)}</div>
    </div>` : ''}`;

  return interviewStage(league, team, entry, room);
}

function reportersCard(reporters, entry) {
  if (!reporters.length) return '';
  return `<div class="media-rail-card">
    <div class="mrc-head">
      <div><div class="eyebrow">In the room</div><h3>${reporters.length} reporter${reporters.length === 1 ? '' : 's'}</h3></div>
    </div>
    ${reporters.map((r) => `<div class="panel-row">
      ${authorAvatar(r, 'sm')}
      <div><div class="pn-name">${esc(r.name)}</div><div class="pn-role">${esc(r.role)} · ${esc(r.personality)}</div></div>
    </div>`).join('')}
    <div class="mrc-foot">Every question comes from the beat of the ${esc(kindMeta(entry.kind).short.toLowerCase())} story.</div>
  </div>`;
}

function subjectCard(league, team, subject, entry) {
  if (!subject) return '';
  return `<div class="media-rail-card press-subject-card">
    <div class="mrc-head">
      <div><div class="eyebrow">The interview</div><h3>${esc(subject.name)}</h3></div>
      ${subjectThumb(league, entry)}
    </div>
    <div class="press-subject-role">${esc(subject.role ?? '')}</div>
    <div class="press-subject-mood">${esc(subject.personality ?? '')}</div>
    <div class="mrc-foot">${subject.kind === 'player' ? 'The answers come from their personality, their season and their role.' : 'The answers come from their personality, their record and the state of the roster.'}</div>
  </div>`;
}

/* ============================================================
   ANSWER BLOCKS
   ============================================================ */

function answerBlock(league, entry, a) {
  const reporter = authorById(a.reporterId);
  return `<div class="press-qa">
    <div class="qa-ask">
      ${authorAvatar(reporter, 'sm')}
      <div class="qa-ask-body">
        <div class="qa-name">${esc(reporter?.name ?? 'The reporter')} <span>${esc(reporter?.role ?? '')}</span></div>
        <div class="qa-question">${esc(a.question)}</div>
      </div>
    </div>
    <div class="qa-answer ${esc(a.tone ?? '')}">
      <div class="qa-answer-top">${toneChip(a.tone)}</div>
      <div class="qa-answer-text">${esc(a.answer)}</div>
      ${effectStrip(a.lines)}
    </div>
  </div>`;
}

function interviewAnswerBlock(entry, a) {
  const reporter = authorById(a.reporterId);
  return `<div class="press-qa">
    <div class="qa-ask">
      ${authorAvatar(reporter, 'sm')}
      <div class="qa-ask-body">
        <div class="qa-name">${esc(reporter?.name ?? 'ESPN')} <span>${esc(reporter?.role ?? '')}</span></div>
        <div class="qa-question">${esc(a.question)}</div>
      </div>
    </div>
        <div class="qa-answer interview-answer">
      <div class="qa-answer-top">${subjectThumb(null, entry)} <span class="qa-subject-name">${esc(entry.subject?.name ?? 'The subject')}</span></div>
      <div class="qa-answer-text">“${esc(a.answer)}”</div>
      ${a.promise ? `<div class="press-goal-chip">${icon('target')} Promise: ${esc(a.promise)}</div>` : ''}
      ${effectStrip(a.lines)}
    </div>
  </div>`;
}

/* ============================================================
   COMPLETED APPEARANCE
   ============================================================ */

function completedEntryScreen(league, team, entry) {
  const summary = entry.summary ?? {
    answered: entry.answers?.length ?? 0,
    skipped: entry.skipped?.length ?? 0,
    total: entry.questions?.length ?? 0,
    lines: [],
    toneTally: {},
  };
  const reporters = reportersOf(entry);
  const tallies = TONE_ORDER.filter((t) => (summary.toneTally?.[t] ?? 0) > 0);
  const isInterview = entry.type === 'interview';
  const article = entry.articleId ? articleById(store.league, entry.articleId) : null;

  const summaryCard = `<div class="card pad press-summary-card">
    <div class="row between wrap" style="gap:8px;margin-bottom:9px">
      <div>
        <div class="eyebrow">${isInterview ? 'The interview' : 'The press conference'}</div>
        <h3 style="font-size:16px;font-weight:850">${summary.answered} of ${summary.total} question${summary.total === 1 ? '' : 's'} answered${entry.endedEarly ? ' · ended early' : ''}</h3>
      </div>
      ${tallies.length ? `<div class="press-tally">${tallies.map((t) => `${toneChip(t)}<span class="tt-n">×${summary.toneTally[t]}</span>`).join('')}</div>` : ''}
    </div>
    ${summary.lines?.length ? effectStrip(summary.lines) : `<div class="tiny dim">${summary.answered ? 'The answer was noted around the building.' : 'No questions were answered.'}</div>`}
    ${entry.endedEarly ? `<div class="tiny dim" style="margin-top:8px">${icon('info')} The appearance was ended before every question was covered${summary.skipped ? ` · ${summary.skipped} skipped` : ''}.</div>` : ''}
  </div>`;

  const wire = article
    ? `<button class="press-wire-link" data-action="go" data-screen="article" data-id="${esc(article.id)}">
        ${icon('news')} Read how ${esc(NETWORK.short)} told the story
      </button>`
    : `<div class="press-wire-note tiny dim">${icon('news')} The story is filed on ${esc(NETWORK.name)} after the next save.</div>`;

  const goals = (entry.goalResults?.length ?? 0) ? `<div class="press-goal-results card pad">
    <div class="eyebrow">On the record</div>
    ${entry.goalResults.map((r) => `<div class="press-goal ${esc(r.status)}">
      <div class="pg-top"><span class="press-goal-chip">${icon(r.status === 'met' ? 'check' : 'warn')} ${esc(r.label)}</span><span class="pg-status">${r.status === 'met' ? 'Kept' : 'Missed'}</span></div>
      <div class="pg-promise">“${esc(r.promise)}”</div>
      <div class="pg-result">${esc(r.resultText ?? '')}</div>
      ${r.lines?.length ? effectStrip(r.lines) : ''}
    </div>`).join('')}
  </div>` : '';

  const transcript = (entry.answers ?? []).length
    ? `${sectionHead(isInterview ? 'The full conversation' : 'Transcript')}
      <div class="press-transcript">
        ${entry.answers.map((a) => (isInterview ? interviewAnswerBlock(entry, a) : answerBlock(league, entry, a))).join('')}
      </div>`
    : `<div class="card">${emptyState('Nothing was said', 'No questions were answered in this appearance.', 'mic')}</div>`;

  const skipped = (entry.skipped ?? []).length
    ? `<p class="tiny dim" style="margin-top:10px">${(entry.skipped ?? []).length} question${(entry.skipped ?? []).length === 1 ? '' : 's'} skipped.</p>`
    : '';

  if (isInterview) {
    return interviewStage(league, team, entry, `
      ${summaryCard}
      ${wire}
      ${goals}
      ${transcript}
      ${skipped}
      ${reportersCard(reporters, entry)}
      <div class="media-rail-card">
        <div class="mrc-head"><div><div class="eyebrow">Archive</div><h3>Press Room</h3></div></div>
        <p class="press-help">This interview is kept in the searchable archive with every press conference and interview from every season.</p>
        <button class="btn sm ghost block" data-action="go" data-screen="press">${icon('search')} Back to the Press Room</button>
      </div>`);
  }

  return `
  <div class="screen wide press-screen">
    ${mediaHeader(league, 'press')}
    ${entryTopBar(entry)}
    ${stageHeader(league, team, entry)}

    <div class="press-live-grid">
      <div class="press-main-col">
        ${summaryCard}
        ${wire}
        ${goals}
        ${transcript}
        ${skipped}
      </div>

      <aside class="press-rail">
        ${reportersCard(reporters, entry)}
        ${pulseCard(league, team, pressMetrics(league, entry.teamId))}
        <div class="media-rail-card">
          <div class="mrc-head"><div><div class="eyebrow">Archive</div><h3>Press Room</h3></div></div>
          <p class="press-help">This appearance is kept in the searchable archive with every press conference and interview from every season.</p>
          <button class="btn sm ghost block" data-action="go" data-screen="press">${icon('search')} Back to the Press Room</button>
        </div>
      </aside>
    </div>
  </div>`;
}

/* ============================================================
   DASHBOARD PROMO
   ============================================================ */

export function pressPromoCard(league) {
  if (!league) return '';
  const open = openPressEntries(league);
  const latest = archivePressEntries(league)[0];
  if (!open.length && !latest) return '';
  const lead = open[0] ?? latest;
  const n = open.length;
  return `<button class="press-promo" data-action="go" data-screen="press">
    <span class="press-promo-ico press-promo-logo"><img src="${BRAND_LOGOS.interviews}" alt="ESPN Interviews" decoding="async"></span>
    <span class="press-promo-body">
      <span class="press-promo-kicker">${esc(NETWORK.name)} · Press Room</span>
      <span class="press-promo-title">${n ? `${n} media request${n === 1 ? '' : 's'} waiting` : 'Latest from the podium'}</span>
      <span class="press-promo-sub">${esc(lead.title)}</span>
    </span>
    <span class="press-promo-arrow">${icon('right')}</span>
  </button>`;
}

/* ============================================================
   BINDERS
   ============================================================ */

export function bindPress(root) {
  root.querySelectorAll('[data-action="press-tab"]').forEach((b) =>
    b.addEventListener('click', () => store.setUI('pressTab', b.dataset.tab)));

  root.querySelectorAll('[data-action="press-open"]').forEach((b) =>
    b.addEventListener('click', () => {
      if (!b.dataset.id) return;
      store.navigate('pressEntry', { id: b.dataset.id });
    }));

  const type = root.querySelector('[data-action="press-type"]');
  if (type) type.addEventListener('change', () => store.setUI('pressType', type.value));

  const kind = root.querySelector('[data-action="press-kind"]');
  if (kind) kind.addEventListener('change', () => store.setUI('pressKind', kind.value));

  const season = root.querySelector('[data-action="press-season"]');
  if (season) season.addEventListener('change', () => store.setUI('pressSeason', season.value));

  const search = root.querySelector('[data-action="press-search"]');
  if (search) {
    search.addEventListener('input', () => {
      const q = search.value.toLowerCase().trim();
      store.ui.pressQuery = search.value;
      const grid = root.querySelector('#press-archive-grid');
      if (!grid) return;
      let visible = 0;
      grid.querySelectorAll('[data-search]').forEach((card) => {
        const show = !q || (card.dataset.search ?? '').includes(q);
        card.style.display = show ? '' : 'none';
        if (show) visible++;
      });
      const count = root.querySelector('#press-count');
      if (count) count.textContent = `${visible} appearance${visible === 1 ? '' : 's'}${q ? ` matching “${search.value}”` : ''}`;
    });
  }
}

export function bindPressEntry(root) {
  root.querySelectorAll('[data-action="press-answer"]').forEach((b) =>
    b.addEventListener('click', () => {
      const id = store.route.params?.id;
      if (!id) return;
      store.answerPress(id, b.dataset.q, b.dataset.r);
    }));

  root.querySelectorAll('[data-action="press-skip"]').forEach((b) =>
    b.addEventListener('click', () => {
      const id = store.route.params?.id;
      if (id) store.skipPressQuestion(id);
    }));

  root.querySelectorAll('[data-action="press-ask"]').forEach((b) =>
    b.addEventListener('click', () => {
      const id = store.route.params?.id;
      if (!id) return;
      store.askInterviewQuestion(id, b.dataset.q);
    }));

  root.querySelectorAll('[data-action="press-end"]').forEach((b) =>
    b.addEventListener('click', () => {
      const id = store.route.params?.id;
      if (!id) return;
      const entry = entryById(store.league, id);
      if (!entry) return;
      const left = remainingCount(entry);
      const isInterview = entry.type === 'interview';
      if (left > 0) {
        openConfirm(
          isInterview ? 'End interview' : 'End press conference',
          isInterview
            ? 'End the interview now? Unasked questions will stay unasked.'
            : 'End the press conference now? Unanswered questions will not be answered.',
          () => store.endPress(id),
          { confirm: 'End' },
        );
      } else {
        store.endPress(id);
      }
    }));
}
