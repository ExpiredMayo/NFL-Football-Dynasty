/* ============================================================
   press.js — Press Conferences & Interviews engine
   ============================================================
   The ESPN press corps keeps asking the franchise questions.
   Every press conference and every interview here is built from
   the simulation: an actual game result, an injury, a trade, a
   signing, a release, a draft pick, a coaching change or the end
   of the season. Nothing is invented.
   Each event is covered once and stored under a key, so saving,
   loading or opening the same screen again never duplicates it.
   Answers move real numbers: player morale, confidence and
   satisfaction, the locker room, media perception, fan approval,
   public reputation and organizational expectations. Finished
   entries are kept in a searchable archive and filed as stories
   on ESPN.
   ============================================================ */

import { clamp, round, uid, recordStr, num, avg, money, winPct, ordinal } from '../core/util.js';
import { RNG, hashSeed } from '../core/rng.js';
import { findPlayer, winPctOf, divisionTeams } from '../core/league.js';
import { PERSONALITY_MAP } from '../core/player.js';
import { COACH_PERSONALITY_MAP } from '../core/coaches.js';
import { FIRST_NAMES, LAST_NAMES } from '../data/names.js';
import {
  JOURNALISTS, ANALYSTS, HOST, NETWORK, authorById, beatWriterFor,
} from '../data/media.js';
import {
  TONES, TONE_ORDER, toneMeta, typeMeta, kindMeta, EVENT_KINDS,
} from '../data/press.js';

export const PRESS_VERSION = 2;
const MAX_OPEN_PRESS = 3;
const MAX_OPEN_INTERVIEWS = 2;
const MAX_ENTRIES = 160;
const KEEP_COMPLETED = 100;
const MAX_GOALS = 60;
const KEEP_RESOLVED_GOALS = 30;
const EFFECT_SCALE = 2.4;
const INTERVIEW_GAP_WEEKS = 4;

/* ============================================================
   STATE
   ============================================================ */

export function pressState(league) {
  if (!league) return null;
  if (!league.press || league.press.version !== PRESS_VERSION) {
    const old = league.press ?? {};
    league.press = {
      ...old,
      version: PRESS_VERSION,
      entries: Array.isArray(old.entries) ? old.entries : [],
      covered: old.covered ?? {},
      metrics: old.metrics ?? {},
      goals: Array.isArray(old.goals) ? old.goals : [],
      interviewCooldown: old.interviewCooldown ?? null,
      interviewSeason: old.interviewSeason ?? null,
    };
  }
  if (!Array.isArray(league.press.entries)) league.press.entries = [];
  if (!league.press.covered) league.press.covered = {};
  if (!league.press.metrics) league.press.metrics = {};
  if (!Array.isArray(league.press.goals)) league.press.goals = [];
  for (const e of league.press.entries) {
    if (!e.id) e.id = uid('pc');
    if (!Array.isArray(e.questions)) e.questions = [];
    if (!Array.isArray(e.answers)) e.answers = [];
    if (!e.status) e.status = e.completedAt ? 'completed' : 'open';
    if (e.type === 'interview' && e.status !== 'completed') {
      e.questions.forEach((q, index) => {
        if (!Array.isArray(q.responses) || !q.responses.length) synthesizeInterviewResponses(e, q, index);
      });
    }
  }
  return league.press;
}

const rngFor = (league, key) => new RNG(hashSeed(`${league?.id ?? 'franchise'}:press:${key}`));

function teamOf(league, id) {
  return league?.teams?.[id] ?? null;
}

function userTeamOf(league) {
  return teamOf(league, league?.playerTeamId);
}

const fullName = (p) => {
  if (!p) return 'The player';
  const name = `${p.firstName ?? ''} ${p.lastName ?? ''}`.trim() || String(p.name ?? '').trim();
  return name || 'The player';
};
const club = (t) => t?.fullName ?? 'the club';
const recOf = (t) => (t ? recordStr(t.record?.w ?? 0, t.record?.l ?? 0, t.record?.t ?? 0) : '0-0');
const posLine = (pos, s) => {
  if (!s) return '';
  if (pos === 'QB') {
    if (!s.passAtt) return `${s.rushYds ?? 0} rushing yards`;
    return `${s.passCmp ?? 0} of ${s.passAtt ?? 0} for ${s.passYds ?? 0} yards, ${s.passTD ?? 0} touchdown${s.passTD === 1 ? '' : 's'}${s.passInt ? `, ${s.passInt} interception${s.passInt === 1 ? '' : 's'}` : ''}`;
  }
  if (pos === 'RB' || pos === 'FB') {
    return `${s.rushAtt ?? 0} carr${s.rushAtt === 1 ? 'y' : 'ies'} for ${s.rushYds ?? 0} yards${s.rushTD ? ` and ${s.rushTD} touchdown${s.rushTD === 1 ? '' : 's'}` : ''}`;
  }
  if (pos === 'WR' || pos === 'TE') {
    return `${s.rec ?? 0} catch${s.rec === 1 ? '' : 'es'} for ${s.recYds ?? 0} yards${s.recTD ? ` and ${s.recTD} touchdown${s.recTD === 1 ? '' : 's'}` : ''}`;
  }
  if (pos === 'K') return `${s.fgMade ?? 0} of ${s.fgAtt ?? 0} field goals`;
  if (pos === 'P') return `${s.punts ?? 0} punts for ${s.puntYds ?? 0} yards`;
  const bits = [];
  if (s.tackles) bits.push(`${s.tackles} tackle${s.tackles === 1 ? '' : 's'}`);
  if (s.defSacks) bits.push(`${s.defSacks} sack${s.defSacks === 1 ? '' : 's'}`);
  if (s.ints) bits.push(`${s.ints} interception${s.ints === 1 ? '' : 's'}`);
  return bits.length ? bits.join(', ') : `${s.tackles ?? 0} tackles`;
};

/* ============================================================
   REPORTERS
   ============================================================ */

const reportersById = (ids) => (ids ?? []).map((id) => authorById(id)).filter(Boolean);

function pickReporters(league, team, kind, rng, count = 3) {
  const beat = beatWriterFor(team);
  const pools = {
    game: ['marisol', 'ben', 'ellis', 'priya', 'jonah'],
    playoff: ['priya', 'marisol', 'ben', 'ellis'],
    championship: ['priya', 'ruth', 'ben', 'marisol'],
    seasonreview: ['ruth', 'jonah', 'priya', 'ben'],
    trade: ['tommy', 'ben', 'priya'],
    signing: ['tommy', 'ben', 'marisol'],
    release: ['tommy', 'ben', 'grace'],
    draft: ['grace', 'jonah', 'tommy'],
    injury: ['ben', 'marisol', 'priya'],
    coaching: ['ellis', 'tommy', 'ruth'],
    performance: ['marisol', 'ben', 'jonah'],
    struggle: ['ben', 'ellis', 'priya'],
    contract: ['tommy', 'ben'],
    milestone: ['ruth', 'grace', 'priya'],
    award: ['grace', 'ruth', 'priya'],
    coachwin: ['ben', 'marisol', 'ellis'],
    owner: ['ruth', 'priya', 'tommy'],
    gm: ['tommy', 'priya', 'ben'],
    coordinator: ['ellis', 'ben', 'marisol'],
    captain: ['marisol', 'ben', 'ruth'],
    rookie: ['grace', 'marisol', 'ben'],
    comeback: ['grace', 'ruth', 'ben'],
    rivalry: ['ben', 'priya', 'ellis'],
    primetime: ['marisol', 'priya', 'ellis'],
  }[kind] ?? ['ben', 'priya', 'marisol'];
  const lead = kind === 'performance' || kind === 'struggle' || kind === 'coachwin'
    ? (rng.b(0.5) ? beat.id : pools[0])
    : pools[0];
  if (kind === 'performance') {
    // a postgame interview has a single reporter with a microphone
    return [lead];
  }
  const ids = [lead];
  const shuffledPool = [...new Set([
    ...pools, 'priya', 'ben', 'tommy', 'grace', 'ruth', 'jonah', 'marisol', 'ellis',
  ])];
  const bag = [];
  for (const id of shuffledPool) {
    if (!authorById(id)?.name) continue;
    // the beat writer covers the home club first
    const w = id === beat.id ? 4 : id === lead ? 2 : 1;
    for (let k = 0; k < w; k++) bag.push(id);
  }
  while (ids.length < count && bag.length) {
    const id = rng.pick(bag);
    if (!ids.includes(id)) ids.push(id);
  }
  return ids.slice(0, count);
}

/* ============================================================
   METRICS, MOOD AND EFFECTS
   ============================================================ */

function metricsFor(league, team) {
  const press = pressState(league);
  let m = press.metrics[team.id];
  if (!m) {
    m = press.metrics[team.id] = {
      morale: round(avg(team.roster ?? [], (p) => p.morale ?? 70), 1),
      relationships: clamp(Math.round(50 + (team.reputation ?? 60) * 0.2), 30, 80),
      media: 55,
      expectation: clamp(Math.round(50 + ((team.record?.w ?? 0) - (team.record?.l ?? 0)) * 2), 30, 85),
    };
  }
  return m;
}

/** The franchise's current pulse, as the press room shows it. */
export function pressMetrics(league, teamId = null) {
  const team = teamOf(league, teamId ?? league?.playerTeamId);
  if (!team) return null;
  const m = metricsFor(league, team);
  return {
    morale: round(avg(team.roster ?? [], (p) => p.morale ?? 70), 1),
    relationships: round(m.relationships, 1),
    media: round(m.media, 1),
    expectation: round(m.expectation, 1),
    fans: round(team.fans ?? 70, 1),
    reputation: round(team.reputation ?? 60, 1),
  };
}

function ensureMood(obj) {
  if (!obj) return null;
  if (!Number.isFinite(obj.confidence)) obj.confidence = clamp(Math.round(obj.morale ?? 70), 20, 99);
  if (!Number.isFinite(obj.satisfaction)) obj.satisfaction = clamp(Math.round(obj.morale ?? 70), 20, 99);
  return obj;
}

function adjustMood(obj, d = {}) {
  if (!obj) return;
  ensureMood(obj);
  if (Number.isFinite(d.morale)) obj.morale = clamp(round((obj.morale ?? 70) + d.morale, 1), 20, 99);
  if (Number.isFinite(d.confidence)) obj.confidence = clamp(round((obj.confidence ?? obj.morale ?? 70) + d.confidence, 1), 20, 99);
  if (Number.isFinite(d.satisfaction)) obj.satisfaction = clamp(round((obj.satisfaction ?? obj.morale ?? 70) + d.satisfaction, 1), 20, 99);
}

function subjectObject(league, entry) {
  const team = teamOf(league, entry?.teamId);
  if (!team || !entry?.subject) return null;
  if (entry.subject.kind === 'player') {
    return team.roster.find((p) => p.id === entry.subject.id)
      ?? findPlayer(league, entry.subject.id)?.player
      ?? null;
  }
  if (entry.subject.kind === 'coach') {
    return Object.values(team.coaches ?? {}).find((c) => c.id === entry.subject.id) ?? null;
  }
  return null;
}

const EFFECT_LABELS = {
  morale: 'Team morale',
  relationships: 'Locker room',
  media: 'Media perception',
  reputation: 'Public reputation',
  fans: 'Fan approval',
  expectation: 'Organizational expectations',
  confidence: 'Confidence',
  satisfaction: 'Satisfaction',
};

/** Apply one answer's effects to the simulation and return readable lines. */
function applyEffects(league, entry, eff) {
  const team = teamOf(league, entry?.teamId);
  if (!team || !eff) return [];
  const metrics = metricsFor(league, team);
  const lines = [];
  const push = (label, delta) => {
    const v = round(delta, 1);
    if (!v || Math.abs(v) < 0.05) return;
    lines.push({ label, delta: v, text: `${label} ${v > 0 ? '+' : ''}${v}` });
  };

  if (Number.isFinite(eff.morale) && eff.morale) {
    for (const p of team.roster ?? []) adjustMood(p, { morale: eff.morale });
    push(EFFECT_LABELS.morale, eff.morale);
  }
  if (Number.isFinite(eff.relationships) && eff.relationships) {
    metrics.relationships = clamp(round(metrics.relationships + eff.relationships, 1), 0, 100);
    push(EFFECT_LABELS.relationships, eff.relationships);
  }
  if (Number.isFinite(eff.media) && eff.media) {
    metrics.media = clamp(round(metrics.media + eff.media, 1), 0, 100);
    push(EFFECT_LABELS.media, eff.media);
  }
  if (Number.isFinite(eff.reputation) && eff.reputation) {
    team.reputation = clamp(round((team.reputation ?? 60) + eff.reputation, 1), 0, 100);
    push(EFFECT_LABELS.reputation, eff.reputation);
  }
  if (Number.isFinite(eff.fans) && eff.fans) {
    team.fans = clamp(round((team.fans ?? 70) + eff.fans, 1), 0, 100);
    push(EFFECT_LABELS.fans, eff.fans);
  }
  if (Number.isFinite(eff.expectation) && eff.expectation) {
    metrics.expectation = clamp(round(metrics.expectation + eff.expectation, 1), 0, 100);
    push(EFFECT_LABELS.expectation, eff.expectation);
  }
  if (Array.isArray(eff.players)) {
    for (const item of eff.players) {
      const p = (team.roster ?? []).find((x) => x.id === item?.id);
      if (!p) continue;
      adjustMood(p, item);
      const name = fullName(p);
      for (const key of ['morale', 'confidence', 'satisfaction']) {
        const v = round(item[key] ?? 0, 1);
        if (v && Math.abs(v) >= 0.05) push(`${name} ${EFFECT_LABELS[key].toLowerCase()}`, v);
      }
    }
  }
  if (entry?.subject && eff.subject) {
    const subject = subjectObject(league, entry);
    if (subject) {
      adjustMood(subject, eff.subject);
      const name = fullName(subject);
      for (const key of ['morale', 'confidence', 'satisfaction']) {
        const v = round(eff.subject[key] ?? 0, 1);
        if (v && Math.abs(v) >= 0.05) push(`${name} ${EFFECT_LABELS[key].toLowerCase()}`, v);
      }
    }
  }
  metrics.morale = round(avg(team.roster ?? [], (p) => p.morale ?? 70), 1);
  return lines;
}

/* ============================================================
   PROMISES & GOALS
   ============================================================
   Some answers make a promise on the record. The goal is kept on
   the franchise, checked against the simulation, and paid off
   with a heavy boost if it is met and a heavy decline if it is
   not. Nothing is invented: every goal is settled by a real game
   or the final standings. */

const GOAL_META = {
  nextGame: { label: 'Win the next game', weight: 1.1 },
  nextTwoOfThree: { label: 'Win at least two of the next three', weight: 1.2 },
  playoffs: { label: 'Make the playoffs', weight: 1.5 },
  division: { label: 'Win the division', weight: 1.45 },
  over500: { label: 'Finish with a winning record', weight: 1.25 },
};

const GOAL_RESULT_EFFECTS = {
  met: {
    morale: 7, relationships: 7, media: 5, fans: 7, reputation: 6, expectation: 4,
    subject: { morale: 7, confidence: 9, satisfaction: 9 },
  },
  missed: {
    morale: -7, relationships: -5, media: -5, fans: -7, reputation: -6, expectation: -4,
    subject: { morale: -6, confidence: -8, satisfaction: -8 },
  },
};

function upcomingGamesFor(league, teamId) {
  const out = [];
  for (const g of league?.schedule ?? []) {
    if (!g || g.completed || g.playoff) continue;
    if (g.home !== teamId && g.away !== teamId) continue;
    out.push(g);
  }
  out.sort((a, b) => (a.week ?? 0) - (b.week ?? 0));
  const po = league?.playoffs;
  if (po && !po.champion) {
    for (let i = po.currentRound ?? 0; i < (po.rounds?.length ?? 0); i++) {
      for (const g of po.rounds[i]?.games ?? []) {
        if (!g || g.completed) continue;
        if (g.home !== teamId && g.away !== teamId) continue;
        out.push({ ...g, playoff: true, round: po.rounds[i].name });
      }
    }
  }
  return out;
}

const gameRefOf = (g) => ({ week: g.week, home: g.home, away: g.away, playoff: !!g.playoff });

function findGameByRef(league, ref) {
  if (!ref) return null;
  const inSchedule = (league.schedule ?? []).find((g) => g
    && g.week === ref.week && g.home === ref.home && g.away === ref.away);
  if (inSchedule) return inSchedule;
  for (const round of league.playoffs?.rounds ?? []) {
    for (const g of round?.games ?? []) {
      if (g && g.week === ref.week && g.home === ref.home && g.away === ref.away) return g;
    }
  }
  return null;
}

function teamScoreIn(game, teamId) {
  if (!game?.completed || !game.result) return null;
  return game.home === teamId ? game.result.homeScore : game.result.awayScore;
}

function regularSeasonComplete(league) {
  const games = (league?.schedule ?? []).filter((g) => g && !g.playoff);
  return games.length > 0 && games.every((g) => g.completed && g.result);
}

function seasonIsOver(league) {
  if (regularSeasonComplete(league)) return true;
  return ['awards', 'offseason', 'combine', 'freeagency', 'prodays', 'draft', 'trainingcamp'].includes(league?.phase);
}

function madePlayoffs(league, teamId) {
  const po = league?.playoffs;
  if (!po) return false;
  const seeds = po.seeds ? Object.values(po.seeds).flat() : [];
  if (seeds.some((s) => (typeof s === 'string' ? s : s?.teamId) === teamId)) return true;
  for (const round of po.rounds ?? []) {
    for (const g of round?.games ?? []) {
      if (g && (g.home === teamId || g.away === teamId)) return true;
    }
  }
  return false;
}

function divisionWinnerFor(league, team) {
  const list = divisionTeams(league, team.conf, team.div).filter(Boolean)
    .sort((a, b) => winPctOf(b) - winPctOf(a)
      || (b.record.pf - b.record.pa) - (a.record.pf - a.record.pa));
  return list[0]?.id ?? null;
}

function goalBuild(league, entry, def) {
  if (!def?.type || !GOAL_META[def.type]) return null;
  const team = teamOf(league, entry?.teamId);
  if (!team) return null;
  const meta = GOAL_META[def.type];
  const week = league.week ?? 0;
  let label = def.label ?? meta.label;
  let promise = def.promise ?? '';
  const goal = {
    id: uid('goal'),
    entryId: entry.id ?? null,
    entryKey: entry.key ?? null,
    teamId: team.id,
    subject: entry.subject ? { ...entry.subject } : null,
    subjectName: entry.subject?.name
      ?? (team.coaches?.HC ? fullName(team.coaches.HC) : team.fullName),
    type: def.type,
    label,
    promise,
    weight: def.weight ?? meta.weight,
    seasonIndex: league.seasonIndex,
    season: league.seasonYear,
    week,
    createdAt: Date.now(),
    status: 'active',
    resolvedAt: null,
    resultText: '',
    lines: [],
    deadline: null,
    games: [],
  };
  if (def.type === 'nextGame') {
    const next = upcomingGamesFor(league, team.id)[0];
    if (!next) return null;
    const opp = teamOf(league, next.home === team.id ? next.away : next.home);
    if (!opp) return null;
    goal.deadline = { type: 'game', game: gameRefOf(next) };
    goal.label = `Beat ${opp.fullName}`;
    promise = promise || `We're going to win the next game against the ${opp.fullName}.`;
    goal.promise = promise;
  } else if (def.type === 'nextTwoOfThree') {
    const next = upcomingGamesFor(league, team.id).slice(0, 3);
    if (next.length < 2) return null;
    goal.games = next.map(gameRefOf);
    goal.deadline = { type: 'games', count: next.length };
    goal.label = `Win at least two of the next ${next.length}`;
    promise = promise || `We're going to win at least two of our next ${next.length} games.`;
    goal.promise = promise;
  } else if (def.type === 'playoffs') {
    if (seasonIsOver(league) || league.phase === 'playoffs' || week > 17) return null;
    goal.deadline = { type: 'season' };
    promise = promise || `We're going to make the playoffs.`;
    goal.promise = promise;
  } else if (def.type === 'division') {
    if (seasonIsOver(league) || week > 17) return null;
    goal.deadline = { type: 'season' };
    goal.label = `Win the ${team.conf} ${team.div}`;
    promise = promise || `We're going to win the ${team.conf} ${team.div}.`;
    goal.promise = promise;
  } else if (def.type === 'over500') {
    if (seasonIsOver(league) || week > 16) return null;
    goal.deadline = { type: 'season' };
    promise = promise || `We're going to finish with a winning record.`;
    goal.promise = promise;
  }
  if (!goal.promise) return null;
  return goal;
}

function createGoal(league, entry, def) {
  const press = pressState(league);
  if (!press || !entry) return null;
  const goal = goalBuild(league, entry, def);
  if (!goal) return null;
  // one active promise per team and goal type keeps the promise list meaningful
  const duplicate = press.goals.some((g) => g.status === 'active'
    && g.teamId === goal.teamId && g.type === goal.type
    && (g.entryId === goal.entryId || g.seasonIndex === goal.seasonIndex));
  if (duplicate) return null;
  press.goals.unshift(goal);
  return goal;
}

function resolveGoal(league, press, goal, met, resultText) {
  goal.status = met ? 'met' : 'missed';
  goal.resolvedAt = Date.now();
  goal.resultText = resultText;
  const base = GOAL_RESULT_EFFECTS[goal.status];
  const w = goal.weight ?? 1;
  const eff = {
    morale: round(base.morale * w, 1),
    relationships: round(base.relationships * w, 1),
    media: round(base.media * w, 1),
    fans: round(base.fans * w, 1),
    reputation: round(base.reputation * w, 1),
    expectation: round(base.expectation * w, 1),
    subject: {
      morale: round(base.subject.morale * w, 1),
      confidence: round(base.subject.confidence * w, 1),
      satisfaction: round(base.subject.satisfaction * w, 1),
    },
  };
  const pseudoEntry = { teamId: goal.teamId, subject: goal.subject };
  goal.lines = applyEffects(league, pseudoEntry, eff);

  const team = teamOf(league, goal.teamId);
  const who = goal.subjectName;
  const entry = press.entries.find((e) => e.id === goal.entryId) ?? null;
  if (entry) {
    entry.goalResults = entry.goalResults ?? [];
    entry.goalResults.push({
      goalId: goal.id, status: goal.status, label: goal.label,
      promise: goal.promise, resultText, lines: goal.lines,
    });
    if (entry.story?.body) {
      entry.story.body.push(met
        ? `Promise kept: ${who} said “${goal.promise}” and ${team?.fullName ?? 'the club'} delivered. ${resultText}.`
        : `Promise broken: ${who} said “${goal.promise}” and ${team?.fullName ?? 'the club'} could not deliver. ${resultText}.`);
    }
  }
  if (team && league.news) {
    const item = {
      id: `goal_${goal.id}`,
      type: 'league',
      teamId: team.id,
      headline: met
        ? `Promise kept: ${who} delivers for ${team.name}`
        : `Promise broken: ${who} and ${team.name} come up short`,
      body: `${who} stood at the microphone and said: “${goal.promise}” ${met
        ? `The ${team.fullName} backed it up. ${resultText}.`
        : `The ${team.fullName} could not back it up. ${resultText}.`}`,
      season: league.seasonYear,
      week: league.week ?? goal.week,
      priority: 3,
    };
    if (!league.news.some((n) => n?.id === item.id)) {
      league.news.unshift(item);
      if (league.news.length > 240) league.news.length = 240;
    }
  }
}

function evaluateGoal(league, goal) {
  if (!goal || goal.status !== 'active') return;
  const team = teamOf(league, goal.teamId);
  if (!team) return;
  if (goal.type === 'nextGame') {
    const game = findGameByRef(league, goal.deadline?.game);
    if (!game?.completed || !game.result) return;
    const mine = teamScoreIn(game, team.id);
    const oppId = game.home === team.id ? game.away : game.home;
    const theirs = teamScoreIn(game, oppId);
    const opp = teamOf(league, oppId);
    if (mine == null || theirs == null) return;
    resolveGoal(league, pressState(league), goal, mine > theirs,
      `${team.abbr} ${mine}, ${opp?.abbr ?? 'OPP'} ${theirs}`);
    return;
  }
  if (goal.type === 'nextTwoOfThree') {
    const refs = goal.games ?? [];
    if (!refs.length) return;
    let done = 0;
    let wins = 0;
    let detail = [];
    for (const ref of refs) {
      const game = findGameByRef(league, ref);
      if (!game?.completed || !game.result) continue;
      done++;
      const mine = teamScoreIn(game, team.id);
      const oppId = game.home === team.id ? game.away : game.home;
      const theirs = teamScoreIn(game, oppId);
      if (mine > theirs) wins++;
      detail.push(`${team.abbr} ${mine}-${theirs} vs ${teamOf(league, oppId)?.abbr ?? 'OPP'}`);
    }
    const left = refs.length - done;
    if (wins >= 2) {
      resolveGoal(league, pressState(league), goal, true, detail.join(', '));
    } else if (done >= refs.length || wins + left < 2 || seasonIsOver(league)) {
      resolveGoal(league, pressState(league), goal, false, detail.join(', ') || `Finished with ${wins} wins in the stretch`);
    }
    return;
  }
  if (!seasonIsOver(league) && league.phase !== 'playoffs' && !league.playoffs?.champion) return;
  if (goal.type === 'playoffs') {
    const made = madePlayoffs(league, team.id);
    resolveGoal(league, pressState(league), goal, made,
      `${team.fullName} finished ${recOf(team)}${made ? ' and reached the playoffs' : ' and missed the playoffs'}`);
  } else if (goal.type === 'division') {
    const winnerId = divisionWinnerFor(league, team);
    const winner = teamOf(league, winnerId);
    const met = winnerId === team.id;
    resolveGoal(league, pressState(league), goal, met,
      `${met ? `${team.fullName} won the ${team.conf} ${team.div}` : `${winner?.fullName ?? 'Another club'} won the ${team.conf} ${team.div}`}`);
  } else if (goal.type === 'over500') {
    const w = team.record?.w ?? 0;
    const l = team.record?.l ?? 0;
    resolveGoal(league, pressState(league), goal, w > l,
      `${team.fullName} finished ${recOf(team)}`);
  }
}

function resolveGoals(league) {
  const press = pressState(league);
  if (!press?.goals?.length) return;
  for (const goal of press.goals) {
    try { evaluateGoal(league, goal); } catch (err) { console.error('goal resolve failed', goal?.id, err); }
  }
  // keep active goals and the newest resolved ones
  const active = press.goals.filter((g) => g.status === 'active');
  const resolved = press.goals.filter((g) => g.status !== 'active')
    .sort((a, b) => (b.resolvedAt ?? 0) - (a.resolvedAt ?? 0));
  press.goals = [...active, ...resolved].slice(0, MAX_GOALS);
  if (resolved.length > KEEP_RESOLVED_GOALS) {
    const keepIds = new Set(resolved.slice(0, KEEP_RESOLVED_GOALS).map((g) => g.id));
    press.goals = press.goals.filter((g) => g.status === 'active' || keepIds.has(g.id));
  }
}

/** Active and resolved promises for the Press Room. */
export function pressGoals(league, teamId = null) {
  const press = pressState(league);
  const goals = press?.goals ?? [];
  const filter = (g) => !teamId || g.teamId === teamId;
  return {
    active: goals.filter((g) => g.status === 'active' && filter(g)),
    resolved: goals.filter((g) => g.status !== 'active' && filter(g))
      .sort((a, b) => (b.resolvedAt ?? 0) - (a.resolvedAt ?? 0)),
  };
}

export const GOAL_LABELS = GOAL_META;

/** The raw reaction a tone produces in a press conference. */
function pressShape(tone, mood) {
  const loss = mood < 0;
  switch (tone) {
    case 'confident':
      return { morale: loss ? -0.4 : 0.8, relationships: 0.3, media: 1.0,
        reputation: loss ? -0.1 : 0.3, fans: loss ? -0.3 : 0.7,
        expectation: loss ? 1.0 : 0.8 };
    case 'cautious':
      return { morale: 0.2, relationships: 0.3, media: 0.4, reputation: 0.1,
        fans: 0.1, expectation: loss ? -0.5 : -0.3 };
    case 'diplomatic':
      return { morale: loss ? 0.6 : 0.4, relationships: 1.0, media: 0.5,
        reputation: 0.5, fans: 0.2, expectation: 0.1 };
    case 'critical':
      return { morale: -0.9, relationships: -0.8, media: 0.8, reputation: -0.2,
        fans: loss ? 0.9 : 0.2, expectation: 0.3 };
    case 'optimistic':
      return { morale: loss ? 0.5 : 0.7, relationships: 0.4, media: 0.4,
        reputation: 0.2, fans: loss ? 0.2 : 0.4, expectation: loss ? -0.2 : 0.6 };
    default:
      return {};
  }
}

const scaleDelta = (d, k) => {
  const out = {};
  for (const [key, v] of Object.entries(d)) {
    if (!Number.isFinite(v)) continue;
    const n = round(v * k * EFFECT_SCALE, 1);
    if (Math.abs(n) >= 0.05) out[key] = n;
  }
  return out;
};

/**
 * What one press-conference answer does. Team effects follow the tone
 * and the result; players named in the question feel it most.
 */
function answerEffects({ tone, weight = 1, mood = 0, topic = 'team', focusIds = [], focusKind = 'team' }) {
  const eff = scaleDelta(pressShape(tone, mood), weight);
  const ids = (focusIds ?? []).filter(Boolean);

  if (ids.length) {
    let shape;
    if (focusKind === 'injured') {
      shape = {
        confident: { morale: -0.3, confidence: 0.4, satisfaction: 0.3 },
        cautious: { confidence: 0.4, satisfaction: 0.4 },
        diplomatic: { satisfaction: 0.6, morale: 0.3 },
        critical: { morale: -1.0, confidence: -1.4, satisfaction: -1.0 },
        optimistic: { morale: 0.7, confidence: 1.2, satisfaction: 1.0 },
      }[tone];
    } else if (focusKind === 'rookie' || focusKind === 'acquired') {
      shape = {
        confident: { morale: 0.6, confidence: 1.2, satisfaction: 0.8 },
        cautious: { confidence: 0.3, satisfaction: 0.3 },
        diplomatic: { confidence: 0.7, satisfaction: 0.7 },
        critical: { morale: -0.8, confidence: -1.2, satisfaction: -0.8 },
        optimistic: { morale: 0.5, confidence: 1.0, satisfaction: 0.6 },
      }[tone];
    } else {
      shape = {
        confident: { morale: 0.8, confidence: 1.4, satisfaction: 0.9 },
        cautious: { confidence: 0.3, satisfaction: 0.3 },
        diplomatic: { confidence: 0.8, satisfaction: 0.8 },
        critical: { morale: -1.0, confidence: -1.6, satisfaction: -1.0 },
        optimistic: { morale: 0.6, confidence: 1.0, satisfaction: 0.5 },
      }[tone];
    }
    eff.players = ids.map((id) => ({ id, ...scaleDelta(shape, weight * 0.8) }));
  }

  if (Array.isArray(eff.players)) {
    eff.players = eff.players.filter((p) => Object.keys(p).length > 1);
    if (!eff.players.length) delete eff.players;
  }
  return eff;
}

/** Add up every effect line from a list of answers for the summary strip. */
function totalsFromLines(lines) {
  const map = new Map();
  for (const line of lines ?? []) {
    if (!line?.label) continue;
    const cur = map.get(line.label) ?? { label: line.label, delta: 0 };
    cur.delta = round(cur.delta + (line.delta ?? 0), 1);
    map.set(line.label, cur);
  }
  return [...map.values()].filter((x) => Math.abs(x.delta) >= 0.05)
    .map((x) => ({ ...x, text: `${x.label} ${x.delta > 0 ? '+' : ''}${x.delta}` }));
}

/* ============================================================
   QUESTION HELPERS
   ============================================================ */

/**
 * Build one press-conference question with four responses in four
 * different tones. Each question leaves out a different tone, so a
 * full press conference uses all five.
 */
function makeQuestion({ index, reporterId, topic, text, tones, focusIds = [], focusKind = 'team', goalByTone = null }, ctx) {
  const omit = TONE_ORDER[index % TONE_ORDER.length];
  const available = TONE_ORDER.filter((t) => t !== omit && tones?.[t]);
  const id = `q${index + 1}`;
  const responses = available.map((tone) => {
    const goal = goalByTone?.[tone] ?? null;
    return {
      id: `${id}_${tone}`,
      tone,
      text: tones[tone],
      effects: answerEffects({
        tone,
        weight: ctx.weight ?? 1,
        mood: ctx.mood ?? 0,
        topic,
        focusIds,
        focusKind,
      }),
      ...(goal ? { goal } : {}),
    };
  });
  return { id, reporterId, topic, text, responses };
}

function questionReporter(entry, reporters, index) {
  return reporters[index % reporters.length] ?? 'ben';
}

const reporterQuestionText = (r) => r?.name ?? 'A reporter';

/* ============================================================
   GAME HELPERS
   ============================================================ */

function resultLine(result, playerId) {
  if (!result || !playerId) return null;
  return (result.players ?? []).find((l) => l.id === playerId) ?? null;
}

function perfScore(line) {
  if (!line) return 0;
  const pos = line.pos;
  if (pos === 'QB') {
    return (line.passYds ?? 0) * 0.1 + (line.passTD ?? 0) * 18 - (line.passInt ?? 0) * 14
      + (line.rushYds ?? 0) * 0.12 + (line.rushTD ?? 0) * 10;
  }
  if (pos === 'RB' || pos === 'FB') {
    return (line.rushYds ?? 0) * 0.14 + (line.rushTD ?? 0) * 18
      + (line.recYds ?? 0) * 0.08 + (line.recTD ?? 0) * 14;
  }
  if (pos === 'WR' || pos === 'TE') {
    return (line.recYds ?? 0) * 0.14 + (line.recTD ?? 0) * 18 + (line.rec ?? 0) * 0.6;
  }
  if (pos === 'K' || pos === 'P') {
    return (line.fgMade ?? 0) * 8 + (line.xpMade ?? 0) * 1.5 + (line.punts ?? 0) * 1.5;
  }
  return (line.defSacks ?? 0) * 12 + (line.ints ?? 0) * 20 + (line.tackles ?? 0) * 0.55
    + (line.ff ?? 0) * 8 + (line.pd ?? 0) * 3 + (line.defTD ?? 0) * 20;
}

function userPerformers(team, result) {
  if (!team || !result) return [];
  return (result.players ?? [])
    .filter((l) => l.teamId === team.id)
    .map((line) => {
      const p = (team.roster ?? []).find((x) => x.id === line.id);
      return p ? { p, line, score: perfScore(line) } : null;
    })
    .filter(Boolean)
    .sort((a, b) => b.score - a.score);
}

function nextOpponentFor(league, teamId) {
  const upcoming = (league?.schedule ?? [])
    .filter((g) => !g.completed && (g.home === teamId || g.away === teamId))
    .sort((a, b) => (a.week ?? 0) - (b.week ?? 0) || (a.playoff ? 1 : 0) - (b.playoff ? 1 : 0));
  const g = upcoming[0];
  if (g) {
    const oppId = g.home === teamId ? g.away : g.home;
    return {
      team: teamOf(league, oppId), week: g.week, playoff: !!g.playoff,
      round: g.round ?? null, home: g.home === teamId,
    };
  }
  const po = league?.playoffs;
  if (po && !po.champion) {
    for (let i = po.currentRound ?? 0; i < (po.rounds?.length ?? 0); i++) {
      const round = po.rounds[i];
      const game = (round?.games ?? []).find((x) => !x.completed && (x.home === teamId || x.away === teamId));
      if (game) {
        return {
          team: teamOf(league, game.home === teamId ? game.away : game.home),
          week: game.week, playoff: true, round: round.name, home: game.home === teamId,
        };
      }
    }
  }
  return null;
}

function freshInjury(team, seasonYear) {
  return (team?.roster ?? []).find((p) => p.injury
    && p.injury.season === seasonYear
    && (p.injury.weeksLeft ?? 0) >= (p.injury.weeksTotal ?? 1)) ?? null;
}

function seasonReviewDone(league) {
  return ['awards', 'offseason'].includes(league?.phase);
}

/* ============================================================
   ENTRY CONSTRUCTION
   ============================================================ */

function baseEntry(league, team, data) {
  const reporters = data.reporterIds?.length ? data.reporterIds : ['priya'];
  return {
    id: uid('pc'),
    key: data.key,
    type: data.type ?? 'press',
    kind: data.kind,
    teamId: team.id,
    season: league.seasonYear,
    seasonIndex: league.seasonIndex,
    week: data.week ?? league.week ?? 0,
    phase: data.phase ?? league.phase ?? 'regular',
    createdAt: Date.now(),
    completedAt: null,
    status: 'open',
    title: data.title ?? '',
    label: data.label ?? kindMeta(data.kind).label,
    dek: data.dek ?? '',
    level: data.level ?? 'minor',
    weight: data.weight ?? 1,
    mood: data.mood ?? 0,
    reporterIds: reporters,
    leadReporterId: data.leadReporterId ?? reporters[0],
    subject: data.subject ?? null,
    game: data.game ?? null,
    context: data.context ?? {},
    questions: data.questions ?? [],
    answers: [],
    skipped: [],
    cursor: 0,
    story: null,
    articleId: null,
    mediaDone: false,
    endedEarly: false,
  };
}

function questionList(reporters, count) {
  return Array.from({ length: count }, (_, i) => reporters[i % reporters.length]);
}

function playersInText(team, text) {
  const t = String(text ?? '').toLowerCase();
  if (!t) return [];
  return (team?.roster ?? [])
    .filter((p) => t.includes(`${p.firstName ?? ''} ${p.lastName ?? ''}`.toLowerCase().trim()))
    .map((p) => p.id);
}

function parseTradeItem(league, team, item) {
  const body = String(item.body ?? '');
  const city = String(team.city ?? '').toLowerCase();
  let incoming = null;
  let outgoing = null;
  for (const rawPart of body.split(';')) {
    const part = rawPart.trim().replace(/\.$/, '');
    const m = /^(.+?)\s+acquires\s+(.+)$/i.exec(part);
    if (!m) continue;
    const who = m[1].trim();
    const what = m[2].trim();
    if (city && who.toLowerCase() === city) incoming = what;
    else outgoing = what;
  }
  if (!incoming && city) {
    const i = body.toLowerCase().indexOf(`${city} acquires`);
    if (i >= 0) {
      incoming = body.slice(i + `${city} acquires`.length).split(';')[0]
        .replace(/^[:\s]+/, '').replace(/\.$/, '').trim();
    }
  }
  const otherIds = [item.teamId, ...(item.relatedTeamIds ?? [])].filter((id) => id && id !== team.id);
  const other = teamOf(league, otherIds[0]);
  return {
    incoming: incoming || 'the new additions',
    outgoing: outgoing || 'the package going the other way',
    other,
  };
}

function playerGroup(player) {
  const id = player?.personality ?? 'professional';
  if (['leader', 'quiet', 'mentor', 'professional'].includes(id)) return 'team';
  if (['hardhat', 'ironman'].includes(id)) return 'work';
  if (['confident', 'diva'].includes(id)) return 'star';
  if (id === 'mercenary') return 'business';
  return 'patient';
}

function coachGroup(coach) {
  const id = coach?.personality ?? 'analyst';
  if (id === 'players_coach') return 'players';
  if (id === 'disciplinarian' || id === 'old_school') return 'old';
  if (id === 'motivator') return 'energy';
  if (id === 'innovator') return 'scheme';
  return 'numbers';
}

function personalityTail(kind, group) {
  if (kind === 'exec') {
    return `We are focused on doing right by the people in this building and giving our fans a team they can be proud of.`;
  }
  if (kind === 'coach') {
    return {
      players: `I am a players' coach. I will take the blame in front of them and give them the credit when it goes right.`,
      old: `It comes down to blocking, tackling and doing your job. That never changes.`,
      energy: `My job is to keep the belief in that building. The players feed off it.`,
      scheme: `We will go back to the film and find the answers. The scheme has to put them in position.`,
      numbers: `The numbers will tell us what really happened. We will go where the data says.`,
    }[group] ?? `We will look at the film and get back to work.`;
  }
  return {
    team: `I am not the story here. The team is.`,
    work: `I will go back to work and keep the same routine.`,
    star: `I believe in myself and I am going to keep making plays.`,
    business: `I am going to keep doing my job and let the rest take care of itself.`,
    patient: `I am just grateful to be healthy and out there with my teammates.`,
  }[group] ?? `I am just trying to help this team win.`;
}

function answerText(kind, topic, subject, facts) {
  const next = facts.next ? `${facts.next} is next.` : '';
  let base;
  if (kind === 'player') {
    switch (topic) {
      case 'performance':
        base = `It starts with the work during the week and the guys around me. ${facts.statText ? `${facts.statText} is nice, but ` : ''}${facts.won ? 'the win matters more.' : 'we wanted the win more than any numbers.'}`;
        break;
      case 'team':
        base = `We are taking it one week at a time. ${next || 'We will look at the film and move on.'}`;
        break;
      case 'mindset':
        base = `I prepare the same way every week. The routine does not change after a good game or a bad one.`;
        break;
      case 'contract':
        base = `I love it here. This organization gave me a chance, and I want to be part of what comes next. My agent and the club will handle the business side.`;
        break;
      case 'fit':
        base = `This organization means a lot to me. The coaches and the players in that room are the reason I want to be here.`;
        break;
      case 'teamgoal':
        base = `We have a good group and we are still building. I want to be part of the team that turns this into a contender.`;
        break;
      case 'milestone':
        base = `It means a lot, but the wins matter more to me. I never set out to chase numbers; I set out to help this team win.`;
        break;
      case 'work':
        base = `It is the people around me: the coaches, the trainers, the guys in the locker room. Nobody gets here alone.`;
        break;
      case 'award':
        base = `It is a great honor, but I would trade it for a championship. That is the goal here.`;
        break;
      case 'awardteam':
        base = `Give credit to my teammates and the coaches. I do not win that without them.`;
        break;
      case 'awardnext':
        base = `We are going to enjoy it for a minute and then get back to work. The expectation is to be back in this position next year.`;
        break;
      case 'rivalry':
        base = `We know what this game means to the people in this city. ${next || 'We are going to be ready.'}`;
        break;
      case 'primetime':
        base = `This is why you play: the big stage, the bright lights and everybody watching. We are not going to shrink from it.`;
        break;
      case 'rookie':
        base = `The speed of the game was the biggest adjustment. The veterans and the coaches have helped me learn what it takes every week.`;
        break;
      case 'comeback':
        base = `There were days when I did not know if I would get back to this point. I am grateful to be healthy and playing with this team again.`;
        break;
      case 'captain':
        base = `Being a captain is about the guys in that room. I try to set the standard every day and make sure nobody is left behind.`;
        break;
      case 'promise':
        base = facts.promise || `We are going to win the next game. I believe in this room and I am going to go out and prove it.`;
        break;
      default:
        base = `We are taking it one week at a time.`;
    }
  } else {
    switch (topic) {
      case 'gameplan':
        base = `We had a plan we believed in and the players executed it. Give credit to the assistants and the players; they made the calls look good.`;
        break;
      case 'adjustments':
        base = `We saw something from the sideline and we changed a couple of things. That is the staff doing its job.`;
        break;
      case 'team':
        base = `We are not going to celebrate too long. ${next || 'We have more football to play.'}`;
        break;
      case 'struggle':
        base = `It is not one thing. We are not executing in the moments that decide games, and that falls on all of us.`;
        break;
      case 'change':
        base = `We are going to look at everything: the plan, the matchups, the discipline. We will make changes where they are needed.`;
        break;
      case 'belief':
        base = `I believe in this locker room. We are going through a hard stretch, but the people in there have not stopped working.`;
        break;
      case 'owner':
        base = `This franchise means everything to me and to this city. We are building a team the fans can be proud of, and we expect to compete at the highest level.`;
        break;
      case 'frontoffice':
        base = `We are always looking at every way to improve this roster. It is a long season and the work in the front office never stops.`;
        break;
      case 'coordinator':
        base = `It starts with the players executing their jobs. My job is to put them in position where their talent can show up on Sunday.`;
        break;
      case 'contract':
        base = `He is a player we value and we are working through it. Both sides want to get something done, and we will keep the conversations private until there is something to say.`;
        break;
      case 'fit':
        base = `We think he fits what we are building. This organization is a good place for a player who wants to work, and we are glad he is here.`;
        break;
      case 'teamgoal':
        base = `Our goal is to keep building and compete every week. We have a group that works and a building that believes in it.`;
        break;
      case 'mindset':
        base = `We try to stay even. The players and coaches around me keep me steady, and we take it one day at a time.`;
        break;
      case 'work':
        base = `It is the people around me: the staff, the players and everyone in this building. Nobody does this alone.`;
        break;
      case 'milestone':
        base = `It is a credit to the whole building. We are proud of it, but the next game is what matters now.`;
        break;
      case 'rivalry':
        base = `This is the game you circle on the calendar. The fans feel it, the players feel it and we are going to be ready for it.`;
        break;
      case 'primetime':
        base = `We welcome the spotlight. This team has worked hard for a chance to play in games like this and we are going to enjoy the moment.`;
        break;
      case 'promise':
        base = facts.promise || `We are going to win the next game. I am not going to stand here and make excuses; that is the expectation.`;
        break;
      default:
        base = `We are taking one week at a time.`;
    }
  }
  return `${base} ${personalityTail(kind, kind === 'player' ? playerGroup(subject) : coachGroup(subject))}`;
}

function interviewEffectsFor({ topic, subjectKind, group, weight = 1 }) {
  const base = {
    performance: { media: 0.5, relationships: 0.2, subject: { morale: 0.5, confidence: 2, satisfaction: 1.2 } },
    team: { media: 0.4, relationships: 0.5, subject: { morale: 0.2, confidence: 0.6, satisfaction: 0.5 } },
    mindset: { media: 0.3, relationships: 0.2, subject: { confidence: 1, satisfaction: 0.8 } },
    gameplan: { media: 0.6, relationships: 0.4, subject: { confidence: 1.2, satisfaction: 1 } },
    adjustments: { media: 0.4, relationships: 0.3, subject: { confidence: 0.8, satisfaction: 0.8 } },
    struggle: { media: 0.6, relationships: 0.3, subject: { confidence: -1.4, satisfaction: -1 } },
    change: { media: 0.5, relationships: 0.3, subject: { confidence: -0.4, satisfaction: -0.2 } },
    belief: { media: 0.5, relationships: 0.9, subject: { confidence: 1.2, satisfaction: 1 } },
    contract: { media: 0.4, subject: { confidence: 0.2, satisfaction: 1 } },
    fit: { media: 0.4, relationships: 0.4, subject: { confidence: 0.4, satisfaction: 1 } },
    teamgoal: { media: 0.4, relationships: 0.4, subject: { confidence: 0.5, satisfaction: 0.8 } },
    milestone: { media: 0.8, relationships: 0.3, subject: { morale: 0.8, confidence: 2, satisfaction: 1.6 } },
    work: { media: 0.5, relationships: 0.4, subject: { morale: 0.4, confidence: 1, satisfaction: 1.2 } },
    award: { media: 0.8, relationships: 0.3, subject: { morale: 1, confidence: 2, satisfaction: 1.8 } },
    awardteam: { media: 0.5, relationships: 0.7, subject: { satisfaction: 0.8, confidence: 0.6 } },
    awardnext: { media: 0.6, relationships: 0.3, subject: { confidence: 1.2, satisfaction: 1 } },
    owner: { media: 0.9, relationships: 0.5, expectation: 0.8 },
    frontoffice: { media: 0.7, relationships: 0.4, expectation: 0.4 },
    coordinator: { media: 0.6, relationships: 0.4, subject: { confidence: 1, satisfaction: 0.8 } },
    captain: { media: 0.6, relationships: 1.1, subject: { confidence: 1, satisfaction: 1 } },
    rookie: { media: 0.6, relationships: 0.3, subject: { confidence: 1.4, satisfaction: 1 } },
    comeback: { media: 0.8, relationships: 0.4, subject: { morale: 1, confidence: 1.2, satisfaction: 1.4 } },
    rivalry: { media: 0.9, relationships: 0.5, subject: { confidence: 1.2, satisfaction: 0.9 } },
    primetime: { media: 0.8, relationships: 0.4, subject: { confidence: 1.3, satisfaction: 1 } },
    promise: { media: 1.1, relationships: 0.8, fans: 0.6, subject: { confidence: 1.2, satisfaction: 0.9 } },
  }[topic] ?? { media: 0.3, subject: { confidence: 0.5, satisfaction: 0.5 } };

  const eff = {};
  const media = round((base.media ?? 0) * weight, 1);
  const relationships = round((base.relationships ?? 0) * weight, 1);
  const expectation = round((base.expectation ?? 0) * weight, 1);
  const fans = round((base.fans ?? 0) * weight, 1);
  if (media) eff.media = media;
  if (relationships) eff.relationships = relationships;
  if (expectation) eff.expectation = expectation;
  if (fans) eff.fans = fans;

  const subj = { ...(base.subject ?? {}) };
  if (subjectKind === 'player') {
    if (group === 'business' && topic === 'contract') { subj.satisfaction = (subj.satisfaction ?? 0) + 1; subj.confidence = (subj.confidence ?? 0) + 0.4; }
    if (group === 'team' && topic === 'contract') { eff.relationships = round((eff.relationships ?? 0) + 0.5 * weight, 1); subj.satisfaction = (subj.satisfaction ?? 0) + 0.3; }
    if (group === 'star' && (topic === 'performance' || topic === 'award')) subj.confidence = (subj.confidence ?? 0) + 0.4;
    if (group === 'work' && (topic === 'milestone' || topic === 'work')) subj.satisfaction = (subj.satisfaction ?? 0) + 0.4;
    if (group === 'patient' && topic === 'performance') subj.confidence = (subj.confidence ?? 0) - 0.3;
  } else {
    if (group === 'players') { eff.relationships = round((eff.relationships ?? 0) + 0.3 * weight, 1); }
    if (group === 'old' && (topic === 'struggle' || topic === 'change')) subj.confidence = (subj.confidence ?? 0) + 0.4;
    if (group === 'energy' && topic === 'belief') subj.confidence = (subj.confidence ?? 0) + 0.4;
    if (group === 'scheme' || group === 'numbers') eff.media = round((eff.media ?? 0) + 0.2 * weight, 1);
  }
  const scaled = scaleDelta(subj, weight);
  if (Object.keys(scaled).length) eff.subject = scaled;
  return eff;
}

/* ============================================================
   INTERVIEW ANSWERS — the subject speaks, the user picks the reply
   ============================================================ */

export const INTERVIEW_TONES = ['confident', 'cautious', 'diplomatic', 'optimistic'];

const PLAYER_REPLIES = {
  performance: {
    cautious: `I am not going to make too much of one game. The work during the week and the guys around me deserve the credit, and we have to do it again next week.`,
    diplomatic: `I have to give credit to my teammates and the coaches first. They put me in position to make plays, and I just tried to do my job.`,
    optimistic: `I think this is just the start. I am still learning, and if I keep stacking days like this I can help this team win.`,
  },
  team: {
    cautious: `We are not going to look too far ahead. We have to watch the film and get better from this one.`,
    diplomatic: `This group is close and nobody is pointing fingers. Credit goes to the coaches and the guys in the locker room.`,
    optimistic: `I believe in this room. We have a chance to be a really good team if we keep building.`,
  },
  mindset: {
    cautious: `I try not to ride the highs and lows. It is about doing the same things every day.`,
    diplomatic: `I lean on my teammates and the coaches. They keep me steady.`,
    optimistic: `I think I am getting better every week. I am excited about what is ahead.`,
  },
  contract: {
    cautious: `My agent and the club will handle that. I am focused on playing football and helping this team win.`,
    diplomatic: `I am grateful for this organization and the people in this building. We will see where the talks go.`,
    optimistic: `I would love to be here long term. I think we are building something special.`,
  },
  fit: {
    cautious: `I am still learning the scheme and the people here. It takes time.`,
    diplomatic: `I appreciate the belief the club has shown in me, and my job is to earn it every day.`,
    optimistic: `I think this is a great fit for what I do. I am excited about what we can build together.`,
  },
  teamgoal: {
    cautious: `We have to focus on the next game before we talk about big goals.`,
    diplomatic: `It is about the whole team. If we all do our jobs, the results will take care of themselves.`,
    optimistic: `I think this team can do something special. We have the people in this room to make a run.`,
  },
  milestone: {
    cautious: `I will appreciate it later. Right now I am thinking about the next game.`,
    diplomatic: `Credit goes to my teammates and coaches. I do not reach that without them.`,
    optimistic: `It is a blessing, and I want to keep building on it. I think the best is still ahead.`,
  },
  work: {
    cautious: `I just try to be consistent. It is not one big thing; it is the daily routine.`,
    diplomatic: `I give a lot of credit to the people who helped me along the way, starting with my family and my coaches.`,
    optimistic: `I think hard work pays off, and I am excited to keep showing it.`,
  },
  award: {
    cautious: `I am grateful for it, but one award does not change what we need to do as a team.`,
    diplomatic: `This is a team award. I do not win it without my teammates and coaches.`,
    optimistic: `It means a lot, and it motivates me to keep going. I want to be in this position again.`,
  },
  awardteam: {
    cautious: `It starts with the people around me. I am lucky to have them.`,
    diplomatic: `There are so many people in this building who helped me get here. This belongs to all of us.`,
    optimistic: `I think this group is special, and I am proud to be a part of it.`,
  },
  awardnext: {
    cautious: `We will take it one day at a time. There is a lot of work left.`,
    diplomatic: `It is about the team first. We will celebrate together and then go back to work.`,
    optimistic: `I believe we can do it again. We have the talent and the people in this room.`,
  },
  rivalry: {
    cautious: `It is a big game, but it is still one game. We have to prepare like we always do.`,
    diplomatic: `You respect your opponent and the history. We will let our play speak on Sunday.`,
    optimistic: `I love these games. This is what you play for, and I think we are going to be ready.`,
  },
  primetime: {
    cautious: `It is still just one game. We have to prepare the same way we do every week.`,
    diplomatic: `It is a big game for the league and the fans. We are grateful for the opportunity.`,
    optimistic: `I think this team is built for games like this. We are excited to show what we can do.`,
  },
  rookie: {
    cautious: `I am taking it one day at a time. I have a lot to learn and I know that.`,
    diplomatic: `I have to thank the veterans and the coaches. They have helped me a lot since I got here.`,
    optimistic: `I feel like I am getting more comfortable every week. I think I can help this team.`,
  },
  comeback: {
    cautious: `I am taking it one step at a time and listening to the trainers. I am just glad to be back out there.`,
    diplomatic: `I have to thank the staff and my teammates for helping me through it. It was a long road.`,
    optimistic: `I feel stronger every day. I think I can pick up where I left off and help this team win.`,
  },
  captain: {
    cautious: `I am still learning what this role takes. We have a lot of leaders in that room.`,
    diplomatic: `It is an honor to represent the players. Credit goes to the guys around me and the coaches.`,
    optimistic: `I think this group has what it takes. I am excited to help lead it.`,
  },
  promise: {
    cautious: `I am not going to make a promise I cannot keep. We are going to work hard and let the results speak.`,
    diplomatic: `What I can promise the fans is that we will compete and give them everything we have.`,
    optimistic: `We are going to keep getting better every week, and I like where this team is headed.`,
  },
};

const TEAM_REPLIES = {
  gameplan: {
    cautious: `We will look at the film before we say too much. The execution still has to get better.`,
    diplomatic: `The plan is a group effort. The coordinators and players deserve the credit.`,
    optimistic: `I think the plan is coming together. We are seeing the players get more comfortable every week.`,
  },
  adjustments: {
    cautious: `We made a few tweaks, but it was mostly the players executing better. We will look at the tape.`,
    diplomatic: `Credit to the assistants and players. They made the changes work.`,
    optimistic: `I think we are learning how to adjust on the fly, and that is going to help us later in the season.`,
  },
  team: {
    cautious: `We take it one week at a time. We cannot get ahead of ourselves.`,
    diplomatic: `Credit goes to the players and the staff. Nobody in this building does it alone.`,
    optimistic: `I like where this group is headed. We still have plenty of room to grow.`,
  },
  struggle: {
    cautious: `We have to look at the film and be honest about what is not working. There is no quick fix.`,
    diplomatic: `The players are working hard and the staff is working hard. We are going to get through this together.`,
    optimistic: `I believe in this locker room. We are close, and one good week can change things.`,
  },
  change: {
    cautious: `We will not overreact. We will look at the tape and make small corrections.`,
    diplomatic: `We will talk to the players and the staff and make decisions together.`,
    optimistic: `We are going to add to what worked and fix the rest. I think we can turn this around.`,
  },
  belief: {
    cautious: `It is one week at a time. The belief is there, but we have to show it on the field.`,
    diplomatic: `The leaders in that room deserve credit. They are keeping everyone together.`,
    optimistic: `I think we are close to putting it together. The effort and the attitude have not wavered.`,
  },
  owner: {
    cautious: `We are going to evaluate everything and take our time. We are not going to make promises before we see the whole picture.`,
    diplomatic: `Credit goes to the players, the coaches and the people of this city. We are all in this together.`,
    optimistic: `I believe in the direction of this franchise. We have good people in this building and a bright future.`,
  },
  frontoffice: {
    cautious: `We will see how the roster develops. We are not going to make a move just to make one.`,
    diplomatic: `Our scouting staff and coaches do a lot of work behind the scenes. Credit goes to them.`,
    optimistic: `I like the pieces we have. If we keep developing and add the right players, we can build something.`,
  },
  coordinator: {
    cautious: `We have to look at the film. There are things we can clean up on that side of the ball.`,
    diplomatic: `The players and the rest of the staff deserve the credit. We are all working together.`,
    optimistic: `I think we are getting closer. The guys are buying in and we have room to grow.`,
  },
  contract: {
    cautious: `Contracts take time. We do not want to negotiate in public.`,
    diplomatic: `His representatives have been professional and we appreciate that. We will keep talking.`,
    optimistic: `I think we are close. He wants to be here and we want him here.`,
  },
  fit: {
    cautious: `We will see how he fits once he gets here. It takes time to learn a new system.`,
    diplomatic: `Credit to the people around him. A player does not walk into this alone.`,
    optimistic: `I think he fits what we are building. We are excited to have him in this building.`,
  },
  teamgoal: {
    cautious: `We are not going to put a number on it. We just need to focus on the next game.`,
    diplomatic: `It is about the group. The players and coaches are pulling in the same direction.`,
    optimistic: `I think this team can accomplish a lot. We have the people in this building to do it.`,
  },
  rivalry: {
    cautious: `It is a big game, but we prepare the same way every week. We cannot treat it differently.`,
    diplomatic: `You respect the history and the people in both cities. We are looking forward to the challenge.`,
    optimistic: `I think our guys are excited for it. This is the kind of game you come here to coach.`,
  },
  primetime: {
    cautious: `It is still just one game. We have to prepare like we always do.`,
    diplomatic: `It is a great stage for the league and the fans. We are grateful for the opportunity.`,
    optimistic: `I think our team is ready for this kind of moment. We are excited to play.`,
  },
  mindset: {
    cautious: `We take it one day at a time and try not to ride the highs and lows.`,
    diplomatic: `The players and coaches around me keep me steady. It is a group effort.`,
    optimistic: `I feel good about where we are headed. We are getting better every week.`,
  },
  work: {
    cautious: `It is about being consistent every day. There is no shortcut.`,
    diplomatic: `Credit goes to the people around me, the staff and the players. Nobody does this alone.`,
    optimistic: `I think the work we are doing is going to pay off. We just have to keep going.`,
  },
  milestone: {
    cautious: `We are focused on the next game. We will appreciate it later.`,
    diplomatic: `Credit goes to the players and the coaches. It belongs to the whole building.`,
    optimistic: `It is a great honor, and it motivates us to keep building.`,
  },
  promise: {
    cautious: `I am not going to make predictions. We are going to work hard and let the results speak.`,
    diplomatic: `I promise our fans that this team will compete and give them everything we have.`,
    optimistic: `I believe in this group, and I think our best football is still ahead of us.`,
  },
};

const INTERVIEW_FALLBACK_REPLIES = {
  cautious: `I do not want to say too much right now. We will look at it and keep working.`,
  diplomatic: `I want to give credit to the people around me. It is not about one person.`,
  optimistic: `I believe we are moving in the right direction. There is still a lot of football ahead.`,
};

function interviewReplyText(kind, topic, tone, base, subject, facts) {
  if (tone === 'confident') return base;
  const table = kind === 'player' ? PLAYER_REPLIES : TEAM_REPLIES;
  return table[topic]?.[tone]
    ?? (kind === 'player' ? PLAYER_REPLIES.team?.[tone] : TEAM_REPLIES.team?.[tone])
    ?? INTERVIEW_FALLBACK_REPLIES[tone]
    ?? base;
}

function interviewEffectsWithTone({ topic, subjectKind, group, weight = 1, tone, mood = 0 }) {
  const eff = interviewEffectsFor({ topic, subjectKind, group, weight });
  const shape = scaleDelta(pressShape(tone, mood), weight * 0.45);
  for (const [key, value] of Object.entries(shape)) {
    if (!Number.isFinite(value)) continue;
    eff[key] = round((eff[key] ?? 0) + value, 1);
    if (!eff[key]) delete eff[key];
  }
  if (tone === 'diplomatic') {
    eff.relationships = round((eff.relationships ?? 0) + 0.4 * weight * EFFECT_SCALE, 1);
  }
  if (tone === 'confident' || tone === 'optimistic') {
    const subj = { ...(eff.subject ?? {}) };
    if (tone === 'confident') subj.confidence = round((subj.confidence ?? 0) + 0.5 * weight * EFFECT_SCALE, 1);
    if (tone === 'optimistic') subj.satisfaction = round((subj.satisfaction ?? 0) + 0.4 * weight * EFFECT_SCALE, 1);
    if (Object.keys(subj).length) eff.subject = subj;
    else delete eff.subject;
  }
  return eff;
}

function interviewResponsesFor({ questionId, index, topic, subjectKind, subjectObj, group, weight, mood, facts, base, goal }) {
  const tones = INTERVIEW_TONES;
  return tones.map((tone) => {
    const response = {
      id: `${questionId}_${tone}`,
      tone,
      text: interviewReplyText(subjectKind, topic, tone, base, subjectObj, facts),
      effects: interviewEffectsWithTone({ topic, subjectKind, group, weight, tone, mood }),
    };
    if (goal && tone === 'confident') response.goal = goal;
    return response;
  });
}

function synthesizeInterviewResponses(entry, q, index) {
  const subjectKind = entry?.subject?.kind === 'player' ? 'player' : 'coach';
  const topic = q?.topic ?? 'team';
  const base = q?.answer ?? q?.text ?? 'We are taking it one week at a time.';
  const facts = entry?.context ?? {};
  const weight = entry?.weight ?? 1;
  const mood = entry?.mood ?? 0;
  const responses = interviewResponsesFor({
    questionId: q?.id ?? `q${index + 1}`,
    index,
    topic,
    subjectKind,
    subjectObj: entry?.subject ?? null,
    group: undefined,
    weight,
    mood,
    facts,
    base,
    goal: q?.goal ?? null,
  });
  if (responses.length && (!Array.isArray(q.responses) || !q.responses.length)) q.responses = responses;
}

function buildInterviewEntry(league, team, data) {
  const rng = rngFor(league, data.key);
  const reporterIds = data.reporterId ? [data.reporterId] : pickReporters(league, team, data.kind, rng, 1);
  const reporterId = reporterIds[0];
  const subject = data.subject;
  const subjectKind = subject.kind;
  const subjectObj = data.subjectObj;
  const group = subjectKind === 'player' ? playerGroup(subjectObj) : coachGroup(subjectObj);
  const weight = data.weight ?? 1;
  const mood = data.mood ?? 0;
  const facts = data.facts ?? {};
  const questions = (data.questionList ?? []).map((q, index) => {
    const topic = q.topic;
    const base = q.answer ?? answerText(subjectKind, topic, subjectObj, facts);
    const id = `q${index + 1}`;
    const goal = q.goal ?? null;
    const responses = interviewResponsesFor({
      questionId: id,
      index,
      topic,
      subjectKind,
      subjectObj,
      group,
      weight,
      mood,
      facts,
      base,
      goal,
    });
    return {
      id,
      reporterId,
      topic,
      text: q.text,
      answer: base,
      responses,
      ...(goal ? { goal } : {}),
    };
  });
  return baseEntry(league, team, {
    key: data.key,
    type: 'interview',
    kind: data.kind,
    week: data.week ?? league.week,
    phase: data.phase ?? league.phase,
    title: data.title,
    label: data.label,
    dek: data.dek ?? '',
    level: data.level ?? 'notable',
    weight,
    mood,
    reporterIds: [reporterId],
    leadReporterId: reporterId,
    subject,
    game: data.game ?? null,
    context: data.context ?? {},
    questions,
  });
}

/* ============================================================
   INTERVIEW BUILDERS
   ============================================================ */

function subjectForPlayer(team, p, role) {
  return {
    kind: 'player', id: p.id, name: fullName(p), pos: p.pos,
    role: role ?? `${p.pos} · ${team.abbr}`,
    personality: PERSONALITY_MAP[p.personality]?.label ?? 'Professional',
  };
}

function subjectForCoach(team, c, role) {
  return {
    kind: 'coach', id: c.id, name: fullName(c), pos: c.role ?? 'HC',
    role: role ?? `${c.role === 'HC' ? 'Head coach' : 'Coach'} · ${team.abbr}`,
    personality: COACH_PERSONALITY_MAP[c.personality]?.label ?? 'Analyst',
  };
}

function buildPerformanceInterview(league, team, game, r, performer) {
  if (!performer?.p) return null;
  const p = performer.p;
  const line = performer.line;
  const isHome = game.home === team.id;
  const oppId = isHome ? game.away : game.home;
  const opp = teamOf(league, oppId);
  const mine = isHome ? r.homeScore : r.awayScore;
  const theirs = isHome ? r.awayScore : r.homeScore;
  const won = mine > theirs;
  const tie = mine === theirs;
  const isPlayoff = !!game.playoff;
  const round = game.round ?? 'Playoff';
  const key = `i:perf:${league.seasonIndex}:${game.week}:${game.home}:${game.away}:${p.id}`;
  const statText = posLine(p.pos, line);
  const next = nextOpponentFor(league, team.id);
  const nextName = next?.team ? club(next.team) : null;
  const rng = rngFor(league, key);
  const reporterId = pickReporters(league, team, 'performance', rng, 1)[0];
  const level = (line.passYds ?? 0) >= 350 || (line.passTD ?? 0) >= 4
    || (line.rushYds ?? 0) >= 150 || (line.recYds ?? 0) >= 150
    || (line.defSacks ?? 0) >= 3 || (line.ints ?? 0) >= 3 ? 'major' : 'notable';
  const weight = level === 'major' ? 1.15 : 1;
  const subject = subjectForPlayer(team, p, 'Postgame interview');
  const facts = { statText, won, teamName: team.fullName, next: nextName, record: recOf(team) };
  const event = `${isPlayoff ? `${round} round` : `Week ${game.week}`}`;
  return buildInterviewEntry(league, team, {
    key, kind: 'performance', weight, level, mood: won ? 1 : tie ? 0 : -1,
    week: game.week, phase: isPlayoff ? 'playoffs' : 'regular',
    title: `Interview: ${fullName(p)}`,
    label: `${event} · Postgame interview`,
    dek: `${statText} in a ${mine}-${theirs} ${tie ? 'tie' : won ? 'win' : 'loss'} against the ${opp?.fullName ?? 'opponent'}.`,
    reporterId, subject, subjectObj: p, facts,
    game: { seasonIndex: league.seasonIndex, week: game.week, home: game.home, away: game.away },
    context: {
      oppId, mine, theirs, won, tie, statText,
      nextOppId: next?.team?.id ?? null,
    },
    questionList: [
      { topic: 'performance', text: `${statText} in a ${mine}-${theirs} ${tie ? 'tie' : won ? 'win' : 'loss'} against the ${opp?.fullName ?? 'opponent'}. What clicked for you?` },
      { topic: 'team', text: nextName ? `You are ${recOf(team)} with the ${nextName} up next. What does this team need from you the rest of the way?` : `You are ${recOf(team)}. What does this team need from you the rest of the way?` },
      { topic: 'mindset', text: `How do you keep the same routine when the game slows down like that?` },
      ...(next?.team ? [{
        topic: 'promise',
        text: `You have the ${nextName} next. What do you promise the fans?`,
        goal: { type: 'nextGame', promise: `We're going to win the next game against the ${nextName}.` },
        answer: `We are going to win the next game against the ${nextName}. I believe in the guys in this locker room and we are going to go prove it.`,
      }] : []),
    ],
  });
}

function buildCoachWinInterview(league, team, game, r) {
  const hc = team.coaches?.HC;
  if (!hc) return null;
  const isHome = game.home === team.id;
  const oppId = isHome ? game.away : game.home;
  const opp = teamOf(league, oppId);
  const mine = isHome ? r.homeScore : r.awayScore;
  const theirs = isHome ? r.awayScore : r.homeScore;
  if (mine <= theirs) return null;
  const isPlayoff = !!game.playoff;
  const round = game.round ?? 'Playoff';
  const isChampionship = isPlayoff && round === 'Championship';
  const key = `i:coach:${league.seasonIndex}:${game.week}:${game.home}:${game.away}`;
  const next = nextOpponentFor(league, team.id);
  const nextName = next?.team ? club(next.team) : null;
  const rng = rngFor(league, key);
  const reporterId = pickReporters(league, team, 'coachwin', rng, 1)[0];
  const level = isChampionship ? 'major' : isPlayoff ? 'notable' : 'minor';
  const weight = isChampionship ? 1.25 : isPlayoff ? 1.1 : 0.95;
  const subject = subjectForCoach(team, hc, 'Head coach interview');
  const facts = { won: true, teamName: team.fullName, next: nextName, record: recOf(team) };
  const event = isChampionship ? 'Championship' : isPlayoff ? `${round} round` : `Week ${game.week}`;
  return buildInterviewEntry(league, team, {
    key, kind: 'coachwin', weight, level, mood: 1,
    week: game.week, phase: isPlayoff ? 'playoffs' : 'regular',
    title: `Interview: ${fullName(hc)}`,
    label: `${event} · Coach interview`,
    dek: `The head coach after a ${mine}-${theirs} win over the ${opp?.fullName ?? 'opponent'}.`,
    reporterId, subject, subjectObj: hc, facts,
    game: { seasonIndex: league.seasonIndex, week: game.week, home: game.home, away: game.away },
    context: { oppId, mine, theirs, nextOppId: next?.team?.id ?? null },
    questionList: [
      { topic: 'gameplan', text: `A ${mine}-${theirs} win over the ${opp?.fullName ?? 'opponent'}. What was the plan going in, and how much did you have to change it?` },
      { topic: 'adjustments', text: `What was the adjustment that made the biggest difference?` },
      { topic: 'team', text: nextName ? `You are ${recOf(team)} with the ${nextName} up next. What is the message to the locker room?` : `You are ${recOf(team)}. What is the message to the locker room?` },
      ...(next?.team ? [{
        topic: 'promise',
        text: `You have the ${nextName} coming up. What do you promise the fans?`,
        goal: { type: 'nextGame', promise: `We're going to win the next game against the ${nextName}.` },
        answer: `We are going to win the next game against the ${nextName}. I am not going to stand here and make excuses; that is the standard in this building.`,
      }] : []),
    ],
  });
}

function buildStruggleInterview(league, team) {
  const hc = team.coaches?.HC;
  if (!hc) return null;
  const streak = team.record?.streak ?? 0;
  if (streak > -3) return null;
  const n = Math.abs(streak);
  const key = `i:struggle:${league.seasonIndex}:${league.week}:${team.id}`;
  const rng = rngFor(league, key);
  const reporterId = pickReporters(league, team, 'struggle', rng, 1)[0];
  const level = streak <= -4 ? 'major' : 'notable';
  const weight = streak <= -4 ? 1.15 : 1;
  const subject = subjectForCoach(team, hc, 'Team struggles interview');
  const facts = { won: false, teamName: team.fullName, record: recOf(team) };
  const next = nextOpponentFor(league, team.id);
  const nextName = next?.team ? club(next.team) : null;
  return buildInterviewEntry(league, team, {
    key, kind: 'struggle', weight, level, mood: -1,
    week: league.week, phase: league.phase,
    title: `Interview: ${fullName(hc)}`,
    label: `Week ${league.week} · Team struggles interview`,
    dek: `${team.fullName} have lost ${n} straight and sit at ${recOf(team)}.`,
    reporterId, subject, subjectObj: hc, facts,
    context: { streak, record: recOf(team), nextOppId: next?.team?.id ?? null },
    questionList: [
      { topic: 'struggle', text: `${n} straight losses, ${recOf(team)} on the season. What is going wrong?` },
      { topic: 'change', text: `What has to change before ${nextName ? `the game against ${nextName}` : 'the next game'}?` },
      { topic: 'belief', text: `What do you say to the players in that locker room who are still fighting?` },
      ...(next?.team ? [{
        topic: 'promise',
        text: `You have the ${nextName} next. What do you promise the fans?`,
        goal: { type: 'nextGame', promise: `We're going to win the next game against the ${nextName}.` },
        answer: `We are going to win the next game against the ${nextName}. I still believe in this room and we are going to go out and prove it.`,
      }] : []),
    ],
  });
}

function buildContractInterview(league, team, p) {
  if (!p?.contract) return null;
  const years = p.contract.years ?? 1;
  const key = `i:contract:${league.seasonIndex}:${p.id}`;
  const rng = rngFor(league, key);
  const reporterId = pickReporters(league, team, 'contract', rng, 1)[0];
  const level = (p.overall ?? 0) >= 89 ? 'major' : 'notable';
  const weight = level === 'major' ? 1.1 : 1;
  const subject = subjectForPlayer(team, p, 'Contract interview');
  const facts = { won: false, teamName: team.fullName, record: recOf(team) };
  const low = contractMoney(p.contract);
  return buildInterviewEntry(league, team, {
    key, kind: 'contract', weight, level, mood: 0,
    week: league.week, phase: league.phase,
    title: `Interview: ${fullName(p)}`,
    label: `${league.seasonYear} · Contract interview`,
    dek: `${p.pos} · age ${p.age} · ${years} year${years === 1 ? '' : 's'} left at ${low} a season.`,
    reporterId, subject, subjectObj: p, facts,
    context: { playerId: p.id, years, salary: p.contract.salary ?? 0 },
    questionList: [
      { topic: 'contract', text: `You are entering the final year${years === 1 ? '' : 's'} of your contract. Where do the talks stand?` },
      { topic: 'fit', text: `What does this organization mean to you at this point in your career?` },
      { topic: 'teamgoal', text: `Do you see yourself being part of the next step for this team?` },
    ],
  });
}

const contractMoney = (c) => `${money(c?.salary ?? 0)}`;

const SEASON_MILESTONES = [
  { id: 'passYds3000', pos: ['QB'], metric: 'passYds', threshold: 3000, label: '3,000 passing yards this season' },
  { id: 'passTD25', pos: ['QB'], metric: 'passTD', threshold: 25, label: '25 passing touchdowns this season' },
  { id: 'rushYds1000', pos: ['RB', 'FB'], metric: 'rushYds', threshold: 1000, label: '1,000 rushing yards this season' },
  { id: 'rushTD10', pos: ['RB', 'FB'], metric: 'rushTD', threshold: 10, label: '10 rushing touchdowns this season' },
  { id: 'rec1000', pos: ['WR', 'TE'], metric: 'recYds', threshold: 1000, label: '1,000 receiving yards this season' },
  { id: 'rec75', pos: ['WR', 'TE'], metric: 'rec', threshold: 75, label: '75 catches this season' },
  { id: 'recTD8', pos: ['WR', 'TE'], metric: 'recTD', threshold: 8, label: '8 touchdown catches this season' },
  { id: 'sacks10', pos: ['DE', 'DT', 'OLB', 'ILB', 'CB', 'FS', 'SS'], metric: 'defSacks', threshold: 10, label: '10 sacks this season' },
  { id: 'ints5', pos: ['CB', 'FS', 'SS', 'OLB', 'ILB', 'DE', 'DT'], metric: 'ints', threshold: 5, label: '5 interceptions this season' },
  { id: 'tackles100', pos: ['LB', 'OLB', 'ILB', 'CB', 'FS', 'SS', 'DE', 'DT'], metric: 'tackles', threshold: 100, label: '100 tackles this season' },
];

const CAREER_MILESTONES = [
  { id: 'cpassYds', metric: 'passYds', thresholds: [20000, 30000, 40000], label: (t) => `${num(t)} career passing yards` },
  { id: 'cpassTD', metric: 'passTD', thresholds: [150, 250, 350], label: (t) => `${t} career passing touchdowns` },
  { id: 'crushYds', metric: 'rushYds', thresholds: [5000, 8000, 10000], label: (t) => `${num(t)} career rushing yards` },
  { id: 'crecYds', metric: 'recYds', thresholds: [5000, 8000, 10000], label: (t) => `${num(t)} career receiving yards` },
  { id: 'csacks', metric: 'defSacks', thresholds: [50, 75, 100], label: (t) => `${t} career sacks` },
  { id: 'cints', metric: 'ints', thresholds: [20, 30, 40], label: (t) => `${t} career interceptions` },
  { id: 'ctackles', metric: 'tackles', thresholds: [500, 800, 1000], label: (t) => `${num(t)} career tackles` },
];

function milestoneInterview(league, team, p, milestone, scope, weight) {
  const key = scope === 'season'
    ? `i:smile:${league.seasonIndex}:${p.id}:${milestone.id}`
    : `i:cmile:${p.id}:${milestone.id}:${milestone.threshold}`;
  const rng = rngFor(league, key);
  const reporterId = pickReporters(league, team, 'milestone', rng, 1)[0];
  const subject = subjectForPlayer(team, p, 'Milestone interview');
  const facts = { won: false, teamName: team.fullName, record: recOf(team), milestone: milestone.label };
  const level = scope === 'career' ? 'major' : 'notable';
  return buildInterviewEntry(league, team, {
    key, kind: 'milestone', weight, level, mood: 1,
    week: league.week, phase: league.phase,
    title: `Interview: ${fullName(p)}`,
    label: `${league.seasonYear} · Milestone interview`,
    dek: `${p.pos} ${fullName(p)}: ${milestone.label}.`,
    reporterId, subject, subjectObj: p, facts,
    context: { playerId: p.id, milestone: milestone.label, scope },
    questionList: [
      { topic: 'milestone', text: `You just reached ${milestone.label}. What does that mean to you?` },
      { topic: 'work', text: `How have you been able to do it consistently at this level?` },
      { topic: 'teamgoal', text: `What is the goal for you and this team the rest of the way?` },
    ],
  });
}

function collectMilestoneInterviews(league, team, out) {
  for (const p of team.roster ?? []) {
    const s = p.seasonStats ?? {};
    const games = s.games ?? 0;
    if (!games) continue;
    const career = p.career?.totals ?? {};
    const seasonCandidates = [];
    for (const m of SEASON_MILESTONES) {
      if (!m.pos.includes(p.pos)) continue;
      const value = s[m.metric] ?? 0;
      if (value < m.threshold) continue;
      const key = `i:smile:${league.seasonIndex}:${p.id}:${m.id}`;
      if (pressState(league).covered[key]) continue;
      seasonCandidates.push({ ...m, scope: 'season', weight: 1.05 });
    }
    const careerCandidates = [];
    for (const m of CAREER_MILESTONES) {
      const prev = career[m.metric] ?? 0;
      const now = prev + (s[m.metric] ?? 0);
      const crossed = m.thresholds.filter((t) => prev < t && now >= t);
      if (!crossed.length) continue;
      const t = Math.max(...crossed);
      const key = `i:cmile:${p.id}:${m.id}:${t}`;
      if (pressState(league).covered[key]) continue;
      careerCandidates.push({
        id: `${m.id}_${t}`, metric: m.metric, threshold: t,
        label: m.label(t), scope: 'career', weight: 1.25,
      });
    }
    const pick = careerCandidates.slice(-1)[0] ?? seasonCandidates.slice(-1)[0];
    if (!pick) continue;
    const chanceKey = `chance:smile:${league.seasonIndex}:${p.id}:${pick.id}`;
    if (pick.scope !== 'career' && !rngFor(league, chanceKey).b(0.5)) continue;
    out.push({
      key: pick.scope === 'season'
        ? `i:smile:${league.seasonIndex}:${p.id}:${pick.id}`
        : `i:cmile:${p.id}:${pick.id}:${pick.threshold}`,
      type: 'interview',
      sort: [league.seasonIndex, league.week ?? 0, 60],
      build: () => milestoneInterview(league, team, p, pick, pick.scope, pick.weight),
    });
  }
}

const AWARD_NAMES = {
  MVP: 'Most Valuable Player', OPOY: 'Offensive Player of the Year',
  DPOY: 'Defensive Player of the Year', OROY: 'Offensive Rookie of the Year',
  DROY: 'Defensive Rookie of the Year', COY: 'Coach of the Year',
  CPOY: 'Comeback Player of the Year',
};

function buildAwardInterview(league, team, award, player) {
  const key = `i:award:${league.seasonIndex}:${award.id}:${award.playerId}`;
  const rng = rngFor(league, key);
  const reporterId = pickReporters(league, team, 'award', rng, 1)[0];
  const subject = subjectForPlayer(team, player, 'Award interview');
  const awardName = AWARD_NAMES[award.id] ?? award.id;
  const weight = 1.25;
  const facts = { won: false, teamName: team.fullName, record: recOf(team) };
  return buildInterviewEntry(league, team, {
    key, kind: 'award', weight, level: 'major', mood: 1,
    week: 23, phase: 'awards',
    title: `Interview: ${fullName(player)}`,
    label: `${league.seasonYear} · ${awardName} interview`,
    dek: `Named ${awardName}${award.stats ? ` — ${award.stats}` : ''}.`,
    reporterId, subject, subjectObj: player, facts,
    context: { playerId: player.id, awardId: award.id, awardName },
    questionList: [
      { topic: 'award', text: `You have been named ${awardName} for ${league.seasonYear}. What does that mean to you?` },
      { topic: 'awardteam', text: `Who helped you get there?` },
      { topic: 'awardnext', text: `What comes next for you after a season like that?` },
    ],
  });
}


/* ============================================================
   FRONT OFFICE, STAFF AND PLAYER INTERVIEWS
   ============================================================ */

function execSubjectFor(league, team, role) {
  const rng = new RNG(hashSeed(`${league?.id ?? 'fd'}:${team.id}:exec:${role}`));
  const generated = `${rng.pick(FIRST_NAMES)} ${rng.pick(LAST_NAMES)}`;
  const name = role === 'owner'
    ? (team.ownerName || generated)
    : (team.gmName || generated);
  return {
    kind: 'exec', id: `${team.id}_${role}`, name,
    pos: role === 'owner' ? 'Owner' : 'GM',
    role: role === 'owner' ? `Team owner · ${team.abbr}` : `General manager · ${team.abbr}`,
    personality: role === 'owner' ? 'Ownership' : 'Front office',
  };
}

function nextPromiseGoal(league, team, subjectName) {
  const next = nextOpponentFor(league, team.id);
  const week = league.week ?? 0;
  if (next?.team) {
    const oppName = club(next.team);
    return {
      goal: { type: 'nextGame', promise: `We're going to win the next game against the ${oppName}.` },
      answer: `We are going to win the next game against the ${oppName}. I am not going to stand here and make predictions I cannot back up; that is the standard in this building.`,
      question: `You have the ${oppName} coming up next. What do you promise the fans?`,
    };
  }
  if (week <= 16) {
    return {
      goal: { type: 'playoffs', promise: `We're going to make the playoffs this season.` },
      answer: `We are going to make the playoffs this season. We believe in the people in this building and we are going to go prove it.`,
      question: `What is your promise to the fans for the rest of this season?`,
    };
  }
  return {
    goal: { type: 'over500', promise: `We're going to finish with a winning record.` },
    answer: `We are going to finish with a winning record. That is the minimum standard for this franchise.`,
    question: `What is your message to the fans about the standard for this club?`,
  };
}

function buildOwnerInterview(league, team) {
  const key = `i:owner:${league.seasonIndex}:${team.id}`;
  const rng = rngFor(league, key);
  const reporterId = pickReporters(league, team, 'owner', rng, 1)[0];
  const subject = execSubjectFor(league, team, 'owner');
  const rec = recOf(team);
  const next = nextOpponentFor(league, team.id);
  const nextName = next?.team ? club(next.team) : null;
  const promise = nextPromiseGoal(league, team);
  const weight = 1.3;
  const facts = { won: false, teamName: team.fullName, record: rec, next: nextName };
  const hc = team.coaches?.HC;
  return buildInterviewEntry(league, team, {
    key, kind: 'owner', weight, level: 'major', mood: 0,
    week: league.week, phase: league.phase,
    title: `Interview: ${subject.name}`,
    label: `${league.seasonYear} · Owner interview`,
    dek: `${team.fullName} are ${rec}. Ownership sits down with ESPN.`,
    reporterId, subject, subjectObj: null, facts,
    context: { ownerName: subject.name, record: rec, nextOppId: next?.team?.id ?? null, hcId: hc?.id ?? null },
    questionList: [
      { topic: 'owner', text: `The ${team.fullName} are ${rec}. How do you feel about the direction of the franchise?` },
      { topic: 'owner', text: hc ? `What is your message to ${fullName(hc)} and the coaching staff?` : `What is your message to the coaching staff?` },
      { topic: 'promise', text: promise.question, goal: promise.goal, answer: promise.answer },
    ],
  });
}

function buildGmInterview(league, team) {
  const key = `i:gm:${league.seasonIndex}:${team.id}:${Math.floor((league.week ?? 0) / 8)}`;
  const rng = rngFor(league, key);
  const reporterId = pickReporters(league, team, 'gm', rng, 1)[0];
  const subject = execSubjectFor(league, team, 'gm');
  const rec = recOf(team);
  const hc = team.coaches?.HC;
  const promise = nextPromiseGoal(league, team);
  const expiring = userExpiringPlayers(team, 1)[0];
  const facts = { won: false, teamName: team.fullName, record: rec };
  return buildInterviewEntry(league, team, {
    key, kind: 'gm', weight: 1.15, level: 'notable', mood: 0,
    week: league.week, phase: league.phase,
    title: `Interview: ${subject.name}`,
    label: `${league.seasonYear} · General manager interview`,
    dek: `${team.fullName} general manager ${subject.name} on the roster at ${rec}.`,
    reporterId, subject, subjectObj: null, facts,
    context: { gmName: subject.name, record: rec, hcId: hc?.id ?? null, playerId: expiring?.id ?? null },
    questionList: [
      { topic: 'frontoffice', text: `You are ${rec} at this point in the season. How do you evaluate the roster you built?` },
      { topic: 'contract', text: expiring ? `${fullName(expiring)} is coming up on a contract decision. Where do those talks stand?` : `What is the front office's priority before the trade deadline?` },
      { topic: 'promise', text: promise.question, goal: promise.goal, answer: promise.answer },
    ],
  });
}

function buildCoordinatorInterview(league, team, coordinator) {
  const c = coordinator ?? team.coaches?.OC ?? team.coaches?.DC ?? team.coaches?.HC;
  if (!c) return null;
  const key = `i:coord:${league.seasonIndex}:${Math.floor((league.week ?? 0) / 4)}:${team.id}:${c.id}`;
  const rng = rngFor(league, key);
  const reporterId = pickReporters(league, team, 'coordinator', rng, 1)[0];
  const subject = subjectForCoach(team, c, c.role === 'OC' ? 'Offensive coordinator' : c.role === 'DC' ? 'Defensive coordinator' : 'Coordinator');
  const rec = recOf(team);
  const next = nextOpponentFor(league, team.id);
  const nextName = next?.team ? club(next.team) : null;
  const facts = { won: false, teamName: team.fullName, record: rec, next: nextName };
  const isOffense = c.role === 'OC';
  return buildInterviewEntry(league, team, {
    key, kind: 'coordinator', weight: 1.05, level: 'notable', mood: 0,
    week: league.week, phase: league.phase,
    title: `Interview: ${fullName(c)}`,
    label: `${league.seasonYear} · Coordinator interview`,
    dek: `${isOffense ? 'The offense' : 'The defense'} of the ${team.fullName} under ${fullName(c)}.`,
    reporterId, subject, subjectObj: c, facts,
    context: { coordinatorId: c.id, side: c.role, nextOppId: next?.team?.id ?? null },
    questionList: [
      { topic: 'coordinator', text: isOffense
        ? `The offense has had some ups and downs at ${rec}. What is the biggest thing you are trying to fix?`
        : `The defense has had some ups and downs at ${rec}. What is the biggest thing you are trying to fix?` },
      { topic: isOffense ? 'gameplan' : 'adjustments', text: nextName
        ? `${nextName} are next. What is the key to your plan on that side of the ball?`
        : `What has to improve on that side of the ball the rest of the way?` },
      { topic: 'teamgoal', text: `What is the standard for your unit the rest of the season?` },
    ],
  });
}

function topRookieFor(team) {
  let best = null;
  for (const p of team.roster ?? []) {
    if ((p.experience ?? 1) !== 0) continue;
    const s = p.seasonStats;
    if (!s?.games) continue;
    const score = (s.passYds ?? 0) * 0.1 + (s.passTD ?? 0) * 18
      + (s.rushYds ?? 0) * 0.14 + (s.rushTD ?? 0) * 18
      + (s.recYds ?? 0) * 0.14 + (s.recTD ?? 0) * 18
      + (s.defSacks ?? 0) * 10 + (s.ints ?? 0) * 16 + (s.tackles ?? 0) * 0.4;
    if (!best || score > best.score) best = { p, score };
  }
  return best?.p ?? null;
}

function leaderPlayerFor(team) {
  const roster = team.roster ?? [];
  const captains = roster.filter((p) => ['leader', 'mentor', 'professional', 'hardhat'].includes(p.personality));
  const pool = captains.length ? captains : roster;
  return pool.slice().sort((a, b) => (b.overall ?? 0) - (a.overall ?? 0))[0] ?? null;
}

function buildCaptainInterview(league, team, player) {
  const p = player ?? leaderPlayerFor(team);
  if (!p) return null;
  const key = `i:captain:${league.seasonIndex}:${team.id}`;
  const rng = rngFor(league, key);
  const reporterId = pickReporters(league, team, 'captain', rng, 1)[0];
  const subject = subjectForPlayer(team, p, 'Captain interview');
  const rec = recOf(team);
  const next = nextOpponentFor(league, team.id);
  const nextName = next?.team ? club(next.team) : null;
  const promise = nextName ? `We're going to win the next game against the ${nextName}.` : `We're going to finish this season the right way.`;
  const facts = { won: false, teamName: team.fullName, record: rec, next: nextName };
  return buildInterviewEntry(league, team, {
    key, kind: 'captain', weight: 1.1, level: 'notable', mood: 0,
    week: league.week, phase: league.phase,
    title: `Interview: ${fullName(p)}`,
    label: `${league.seasonYear} · Captain interview`,
    dek: `${p.pos} ${fullName(p)} speaks for the ${team.fullName} locker room at ${rec}.`,
    reporterId, subject, subjectObj: p, facts,
    context: { playerId: p.id, nextOppId: next?.team?.id ?? null },
    questionList: [
      { topic: 'captain', text: `You are one of the leaders in this ${team.name} locker room at ${rec}. How is the mood in there?` },
      { topic: 'team', text: nextName ? `${nextName} are next. What does this team need from its leaders?` : `What does this team need from its leaders the rest of the way?` },
      { topic: 'promise', text: `What do you promise the ${team.city} fans?`,
        goal: next?.team ? { type: 'nextGame', promise } : { type: 'over500', promise: `We're going to finish with a winning record.` },
        answer: `${nextName ? `We are going to win the next game against the ${nextName}.` : `We are going to finish with a winning record.`} I believe in the guys next to me in this locker room and we are going to go prove it.` },
    ],
  });
}

function buildRookieInterview(league, team, player) {
  const p = player ?? topRookieFor(team);
  if (!p) return null;
  const key = `i:rookie:${league.seasonIndex}:${team.id}:${p.id}`;
  const rng = rngFor(league, key);
  const reporterId = pickReporters(league, team, 'rookie', rng, 1)[0];
  const subject = subjectForPlayer(team, p, 'Rookie interview');
  const facts = { won: false, teamName: team.fullName, record: recOf(team), statText: posLine(p.pos, p.seasonStats) };
  return buildInterviewEntry(league, team, {
    key, kind: 'rookie', weight: 1.05, level: 'notable', mood: 1,
    week: league.week, phase: league.phase,
    title: `Interview: ${fullName(p)}`,
    label: `${league.seasonYear} · Rookie interview`,
    dek: `Rookie ${p.pos} ${fullName(p)} on his first season with the ${team.fullName}.`,
    reporterId, subject, subjectObj: p, facts,
    context: { playerId: p.id, statText: facts.statText },
    questionList: [
      { topic: 'rookie', text: `You are a rookie in this league. What has been the hardest part of the adjustment?` },
      { topic: 'performance', text: `You have put up ${facts.statText || 'good numbers'} this season. What is working for you?` },
      { topic: 'teamgoal', text: `What do you want the rest of this season to look like for the ${team.name}?` },
    ],
  });
}

function buildComebackInterview(league, team, player) {
  const p = player;
  if (!p) return null;
  const key = `i:comeback:${league.seasonIndex}:${team.id}:${p.id}`;
  const rng = rngFor(league, key);
  const reporterId = pickReporters(league, team, 'comeback', rng, 1)[0];
  const subject = subjectForPlayer(team, p, 'Comeback interview');
  const facts = { won: false, teamName: team.fullName, record: recOf(team) };
  return buildInterviewEntry(league, team, {
    key, kind: 'comeback', weight: 1.15, level: 'notable', mood: 1,
    week: league.week, phase: league.phase,
    title: `Interview: ${fullName(p)}`,
    label: `${league.seasonYear} · Comeback interview`,
    dek: `${p.pos} ${fullName(p)} is back on the field for the ${team.fullName}.`,
    reporterId, subject, subjectObj: p, facts,
    context: { playerId: p.id },
    questionList: [
      { topic: 'comeback', text: `You have fought your way back into this lineup. What has this journey been like?` },
      { topic: 'mindset', text: `How do you keep the same routine after everything you have been through?` },
      { topic: 'teamgoal', text: `What do you want to prove the rest of the season for the ${team.name}?` },
    ],
  });
}

function buildRivalryInterview(league, team, game, opp) {
  const hc = team.coaches?.HC;
  if (!hc || !opp) return null;
  const isHome = game.home === team.id;
  const key = `i:rivalry:${league.seasonIndex}:${game.week}:${game.home}:${game.away}`;
  const rng = rngFor(league, key);
  const reporterId = pickReporters(league, team, 'rivalry', rng, 1)[0];
  const subject = subjectForCoach(team, hc, 'Rivalry week interview');
  const oppName = club(opp);
  const promise = `We're going to win the next game against the ${oppName}.`;
  const facts = { won: false, teamName: team.fullName, record: recOf(team), next: oppName };
  return buildInterviewEntry(league, team, {
    key, kind: 'rivalry', weight: 1.25, level: 'notable', mood: 0,
    week: league.week, phase: league.phase,
    title: `Interview: ${fullName(hc)}`,
    label: `Week ${game.week} · Rivalry week interview`,
    dek: `${team.fullName} prepare for the ${oppName}${isHome ? ' at home' : ' on the road'}.`,
    reporterId, subject, subjectObj: hc, facts,
    context: { oppId: opp.id, nextOppId: opp.id, rival: true },
    questionList: [
      { topic: 'rivalry', text: `It is ${team.fullName} against the ${oppName}. What does this rivalry mean to this building?` },
      { topic: 'gameplan', text: `What is the key to beating the ${oppName} on Sunday?` },
      { topic: 'promise', text: `What do you say to the fans who have been waiting for this one?`,
        goal: { type: 'nextGame', promise },
        answer: `${promise} I know what this game means to our fans and we are going to give them everything we have.` },
    ],
  });
}

function buildPrimetimeInterview(league, team, subjectPlayer) {
  const p = subjectPlayer ?? leaderPlayerFor(team);
  if (!p) return null;
  const key = `i:primetime:${league.seasonIndex}:${Math.floor((league.week ?? 0) / 4)}:${team.id}:${p.id}`;
  const rng = rngFor(league, key);
  const reporterId = pickReporters(league, team, 'primetime', rng, 1)[0];
  const subject = subjectForPlayer(team, p, 'Primetime interview');
  const facts = { won: false, teamName: team.fullName, record: recOf(team) };
  return buildInterviewEntry(league, team, {
    key, kind: 'primetime', weight: 1.2, level: 'notable', mood: 1,
    week: league.week, phase: league.phase,
    title: `Interview: ${fullName(p)}`,
    label: `${league.seasonYear} · Primetime interview`,
    dek: `${p.pos} ${fullName(p)} and the ${team.fullName} under the lights.`,
    reporterId, subject, subjectObj: p, facts,
    context: { playerId: p.id },
    questionList: [
      { topic: 'primetime', text: `Your team is {rec}. How do you handle the attention that comes with playing in big games?`.replace('{rec}', recOf(team)) },
      { topic: 'performance', text: `What has been the key to your production this season?` },
      { topic: 'teamgoal', text: `What is the message to the fans about what this team can still accomplish?` },
    ],
  });
}

function buildTradeEntry(league, team, item) {
  const { incoming, outgoing, other } = parseTradeItem(league, team, item);
  const key = `n:${item.id}`;
  const rng = rngFor(league, key);
  const reporters = pickReporters(league, team, 'trade', rng, 3);
  const otherName = other ? club(other) : 'another club';
  const level = (item.priority ?? 1) >= 3 ? 'major' : 'notable';
  const weight = level === 'major' ? 1.1 : 1;
  const focusIds = playersInText(team, incoming);
  const qCtx = { weight, mood: 0 };

  const questions = [
    makeQuestion({
      index: 0, reporterId: reporters[0], topic: 'trade',
      text: `You have completed a trade with ${otherName}, bringing in ${incoming}. Why was now the right time to make this move?`,
      tones: {
        confident: `We had a need and we went and fixed it. ${incoming} makes us a better football team today.`,
        cautious: `It is a move we think helps us, but we are not going to call it a finished product. We will see how it fits.`,
        diplomatic: `Credit to ${otherName} for working with us. We think the deal makes sense for both rooms.`,
        critical: `We gave up good assets for ${incoming}. I like what we are bringing in, but the price is on me if it does not work.`,
        optimistic: `We think this changes what we are able to do on the field. I am excited to get to work with the group we are bringing in.`,
      },
      focusIds, focusKind: 'acquired',
    }, qCtx),
    makeQuestion({
      index: 1, reporterId: reporters[1] ?? reporters[0], topic: 'fit',
      text: focusIds.length
        ? `Where do you see ${incoming} fitting into what you already have?`
        : `What does adding ${incoming} do for this roster and your draft capital?`,
      tones: {
        confident: `We have a clear plan for what we are adding. It gives us more options and makes us harder to prepare for.`,
        cautious: `We will have to see how it fits. We are not going to call it a finished product until we see the whole roster.`,
        diplomatic: `The players already here deserve a lot of credit. The new faces add competition, and competition brings the best out of everyone.`,
        critical: `If it does not make us better quickly, it will not matter what we added. That part is on the coaches and on me.`,
        optimistic: `It gives us options we did not have before. That is what you want going into the next part of the season.`,
      },
      focusIds, focusKind: 'acquired',
    }, qCtx),
    makeQuestion({
      index: 2, reporterId: reporters[2] ?? reporters[0], topic: 'cost',
      text: `What are you giving up in this deal, and how do you justify the price?`,
      tones: {
        confident: `We gave up value and we know it. But we are trying to win now, and the price is worth it.`,
        cautious: `Giving up ${outgoing} is the hard part. We will only know in a few weeks whether it was the right call.`,
        diplomatic: `The assets going out get a real chance with ${otherName}. We wish them well and we thank them for what they gave us.`,
        critical: `Losing ${outgoing} hurts the depth. I am not going to pretend the cost is small.`,
        optimistic: `What we are bringing in is young enough to help us now and later. That is why we were comfortable with the price.`,
      },
    }, qCtx),
    makeQuestion({
      index: 3, reporterId: reporters[0], topic: 'expect',
      text: `What does this trade say about what you expect from this team the rest of the way?`,
      tones: {
        confident: `It says we think we can play with anybody. We are not making moves just to make the offseason interesting.`,
        cautious: `It says we are trying to improve. It does not promise anything about the standings.`,
        diplomatic: `It says we believe in the players already in that room. This is about giving them help.`,
        critical: `It puts pressure on all of us. If we do not win, nobody is going to remember the trade fondly.`,
        optimistic: `It says we are still building something. We think the best part of our season is still ahead.`,
      },
    }, qCtx),
  ];

  return baseEntry(league, team, {
    key, type: 'press', kind: 'trade',
    week: item.week ?? league.week,
    phase: item.phase ?? league.phase,
    title: `Trade with ${other?.abbr ?? 'the league'}`,
    label: 'Trade press conference',
    dek: `${incoming} coming in; ${outgoing} going out.`,
    level, weight, mood: 0,
    reporterIds: reporters,
    context: {
      tradeId: item.id,
      otherId: other?.id ?? null,
      incoming, outgoing,
      headline: item.headline ?? '',
      focusIds,
    },
    questions,
  });
}

/* ============================================================
   SIGNING PRESS CONFERENCE
   ============================================================ */

function buildSigningEntry(league, team, item) {
  const found = item.playerId ? findPlayer(league, item.playerId) : null;
  const player = found?.player ?? (team.roster ?? []).find((p) => p.id === item.playerId) ?? null;
  const prefix = `${team.fullName} sign `;
  const fromHeadline = String(item.headline ?? '').startsWith(prefix)
    ? String(item.headline).slice(prefix.length) : null;
  const playerText = player ? fullName(player) : (fromHeadline ?? 'the new signing');
  const pos = player?.pos ?? '';
  const contract = player?.contract ?? null;
  const years = contract?.years ?? 1;
  const salary = contract?.salary ?? 0;
  const overall = player?.overall ?? 0;
  const key = `n:${item.id}`;
  const rng = rngFor(league, key);
  const reporters = pickReporters(league, team, 'signing', rng, 3);
  const level = (item.priority ?? 1) >= 3 ? 'major' : (overall >= 82 ? 'notable' : 'minor');
  const weight = level === 'major' ? 1.1 : 1;
  const focusIds = player ? [player.id] : [];
  const qCtx = { weight, mood: 1 };
  const who = pos ? `${pos} ${playerText}` : playerText;

  const askQ = (index, reporterId, topic, text, tones, extra = {}) =>
    makeQuestion({ index, reporterId, topic, text, tones, ...extra }, qCtx);

  const questions = [
    askQ(0, reporters[0], 'signing',
      `You have signed ${who}. What did you see in him that made this the right move?`,
      {
        confident: `He is a player who can help us right away. We identified him early and we were not going to let him get away.`,
        cautious: `He has to learn our scheme and earn his snaps like everyone else. We like the player, but we are not going to rush him.`,
        diplomatic: `Credit to our scouting staff and to the player's representatives for getting this done. It was a process.`,
        critical: `We paid for him to make a difference. If he does not help us win, the decision is on me.`,
        optimistic: `He fits the way we want to play. With time in this building, he can be even better than he was.`,
      }, { focusIds, focusKind: 'acquired' }),
    askQ(1, reporters[1] ?? reporters[0], 'recruitment',
      `What sold him on signing with the ${team.name}?`,
      {
        confident: `We told him the truth: he can be a big part of what we are building, and we think we can win here.`,
        cautious: `He asked a lot of good questions. It was not one conversation; it took some time and we are glad it worked out.`,
        diplomatic: `The players on this roster deserve credit. When he called around, they told him what the room was really like.`,
        critical: `We had to be honest about where we are. We are not a finished team, and he is coming here to help us get there.`,
        optimistic: `He saw what we are building and wanted to be part of it. That means something to the people in this building.`,
      }, { focusIds, focusKind: 'acquired' }),
    askQ(2, reporters[2] ?? reporters[0], 'contract',
      contract
        ? `The deal is for ${years} year${years === 1 ? '' : 's'} at ${money(salary)} a season. How did the contract come together?`
        : `How did the contract come together?`,
      {
        confident: `It came together because both sides wanted it. We knew what he was worth to us and we got it done.`,
        cautious: `It is a commitment from both sides. We will see how the years play out, but we are comfortable with the terms.`,
        diplomatic: `Contracts are always about finding a number that works for the player and the club. I think both sides can live with this one.`,
        critical: `It is a lot of money. I know that, the owner knows that, and the player knows that. The expectation is that he produces.`,
        optimistic: `The structure helps us keep flexibility while he gets a real chance to prove himself. I like where the deal landed.`,
      }, { focusIds, focusKind: 'acquired' }),
    askQ(3, reporters[0], 'expect',
      `What do you expect from him the rest of the way?`,
      {
        confident: `He is here to make plays. We are not signing him to stand on the sideline.`,
        cautious: `We will let him earn his role. The players in front of him are not going to give their jobs away.`,
        diplomatic: `He will have to fit into a room that already has good players. The coaches will find the right ways to use him.`,
        critical: `He needs to be in shape and ready to learn, because we do not have time to wait.`,
        optimistic: `Give him a few weeks in this system and I think people are going to like what they see.`,
      }, { focusIds, focusKind: 'acquired' }),
  ];

  return baseEntry(league, team, {
    key, type: 'press', kind: 'signing',
    week: item.week ?? league.week,
    phase: item.phase ?? league.phase,
    title: `${team.abbr} sign ${playerText}`,
    label: 'Free-agent press conference',
    dek: contract
      ? `${who} agrees to a ${years}-year deal worth ${money(salary)} per season.${player ? ` ${player.age} years old, ${overall} overall.` : ''}`
      : (item.body || `${who} joins the ${team.fullName}.`),
    level, weight, mood: 1,
    reporterIds: reporters,
    context: { signingId: item.id, playerId: player?.id ?? item.playerId ?? null, playerName: playerText, pos },
    questions,
  });
}

/* ============================================================
   RELEASE PRESS CONFERENCE
   ============================================================ */

function buildReleaseEntry(league, team, item) {
  const found = item.playerId ? findPlayer(league, item.playerId) : null;
  const player = found?.player ?? null;
  const prefix = `${team.fullName} release `;
  const fromHeadline = String(item.headline ?? '').startsWith(prefix)
    ? String(item.headline).slice(prefix.length) : null;
  const playerText = player ? `${player.pos} ${fullName(player)}` : (fromHeadline ?? 'a player');
  const nameOnly = player ? fullName(player) : playerText;
  const overall = player?.overall ?? 0;
  const key = `n:${item.id}`;
  const rng = rngFor(league, key);
  const reporters = pickReporters(league, team, 'release', rng, 3);
  const level = overall >= 86 ? 'notable' : 'minor';
  const weight = level === 'notable' ? 1.05 : 0.95;
  const qCtx = { weight, mood: -1 };

  const askQ = (index, reporterId, topic, text, tones, extra = {}) =>
    makeQuestion({ index, reporterId, topic, text, tones, ...extra }, qCtx);

  const questions = [
    askQ(0, reporters[0], 'release',
      `You have released ${playerText}. Why is now the right time to move on?`,
      {
        confident: `We looked at the roster and made a decision we believe makes us better. We are not going to apologize for it.`,
        cautious: `It was a hard decision and we took our time with it. We wish him well.`,
        diplomatic: `He gave this organization a lot. We are grateful for everything he put into it. This is a football decision, not a personal one.`,
        critical: `We have to be honest: the production was not what we needed for the money. That is the business.`,
        optimistic: `This opens a real opportunity for someone else on this roster. We think the room is ready for that.`,
      }, { focusKind: 'released' }),
    askQ(1, reporters[1] ?? reporters[0], 'replace',
      `Who replaces him on the depth chart?`,
      {
        confident: `We have a player in this building who is ready. We are not going to ask anyone to be a hero; we just need him to do his job.`,
        cautious: `We will work through it this week. We have options and we will look at the best match for our scheme.`,
        diplomatic: `The coaching staff will make that call together. The players who have been waiting will get a real look.`,
        critical: `That is the part people should be watching. We are not just losing a player; we are losing depth, and the next man has to be ready.`,
        optimistic: `I think this is a chance for a young player to show what he can do. Sometimes a room gets better when it gets younger.`,
      }, { topic: 'replace' }),
    askQ(2, reporters[2] ?? reporters[0], 'cap',
      `What does this move do for your salary cap and roster flexibility?`,
      {
        confident: `It gives us room to make the next move we need. We are not done building this roster.`,
        cautious: `It creates some flexibility, but we are not going to spend it just because it is there.`,
        diplomatic: `We have to balance the cap and the roster like every club does. This is one step in that process.`,
        critical: `We are paying for decisions we already made. The cap is part of why we had to make this call.`,
        optimistic: `It opens a spot and a little room. That is a chance to add a player who fits better.`,
      }, { topic: 'cap' }),
    askQ(3, reporters[0], 'message',
      `What is your message to the locker room and to the fans?`,
      {
        confident: `The message is that we are going to make the decisions we believe put the best team on the field. That is the job.`,
        cautious: `I would ask for a little patience. We have a plan and we are working through it.`,
        diplomatic: `To the players: keep competing. To the fans: we appreciate you, and we are doing this to give you a team you can be proud of.`,
        critical: `To the locker room: nobody is safe if the production is not there. That is the standard. To the fans: we hear you.`,
        optimistic: `To the fans: this is about building something. To the players: the opportunity is right in front of you.`,
      }, { topic: 'message' }),
  ];

  return baseEntry(league, team, {
    key, type: 'press', kind: 'release',
    week: item.week ?? league.week,
    phase: item.phase ?? league.phase,
    title: `${team.abbr} release ${nameOnly}`,
    label: 'Roster move press conference',
    dek: item.body || `The ${team.fullName} part ways with ${playerText}.`,
    level, weight, mood: -1,
    reporterIds: reporters,
    context: { releaseId: item.id, playerId: player?.id ?? item.playerId ?? null, playerText },
    questions,
  });
}

/* ============================================================
   DRAFT PRESS CONFERENCE
   ============================================================ */

function collegeForProspect(league, prospectId) {
  const fromClass = (league?.draftClass ?? []).find((p) => p.id === prospectId);
  if (fromClass?.college) return fromClass.college;
  for (const entry of league?.draftHistory ?? []) {
    const hit = (entry.prospects ?? []).find((p) => p.id === prospectId || p.prospectId === prospectId);
    if (hit?.college) return hit.college;
  }
  return null;
}

function buildDraftEntry(league, team, result) {
  if (!result || result.teamId !== team.id) return null;
  const key = `d:${league.seasonIndex}:${result.round}:${result.pick}:${result.teamId}:${result.prospectId}`;
  const rng = rngFor(league, key);
  const reporters = pickReporters(league, team, 'draft', rng, 3);
  const college = collegeForProspect(league, result.prospectId);
  const rookieId = `p_${team.id}_${result.prospectId}`;
  const rookie = (team.roster ?? []).find((p) => p.id === rookieId || p.prospectId === result.prospectId) ?? null;
  const focusIds = rookie ? [rookie.id] : [];
  const name = result.name ?? 'the pick';
  const pos = result.pos ?? '';
  const roundNo = result.round ?? 1;
  const pickNo = result.pick ?? 0;
  const overall = result.overall ?? 0;
  const potential = result.potential ?? 0;
  const level = roundNo === 1 && pickNo <= 10 ? 'major' : roundNo <= 3 ? 'notable' : 'minor';
  const weight = roundNo === 1 ? 1.1 : level === 'notable' ? 1 : 0.9;
  const qCtx = { weight, mood: 1 };
  const pickRef = `Round ${roundNo}, pick ${pickNo}`;

  const askQ = (index, reporterId, topic, text, tones, extra = {}) =>
    makeQuestion({ index, reporterId, topic, text, tones, ...extra }, qCtx);

  const questions = [
    askQ(0, reporters[0], 'draft',
      `With pick ${pickNo} in Round ${roundNo}, you selected ${pos} ${name}${college ? ` out of ${college}` : ''}. What did you like about him?`,
      {
        confident: `He was high on our board from the beginning. We think he can play in this league for a long time.`,
        cautious: `He is a young player with a lot to learn. We liked the talent, but he has to earn his way like everyone else.`,
        diplomatic: `Credit to our scouting staff. They put in the work on this class and they were confident about this pick.`,
        critical: `We think he can help us, but no rookie is a finished player. He has to prove it on the field.`,
        optimistic: `He has a real chance to be a good one. He has the traits and the work ethic you look for at this level.`,
      }, { focusIds, focusKind: 'rookie' }),
    askQ(1, reporters[1] ?? reporters[0], 'value',
      `Did you expect him to still be on the board at ${pickRef.toLowerCase()}?`,
      {
        confident: `We had a feeling he would be there, and we were ready. We were not going to let a player like that pass us by.`,
        cautious: `We saw him going around this range, but the board moves fast. We are glad he was still there.`,
        diplomatic: `A few teams could have taken him. We are happy he is here and we are not going to worry about the ones who passed.`,
        critical: `We thought he might go earlier, which is why we did not wait. The value of the pick is only decided by what he becomes.`,
        optimistic: `We think he was one of the best players still available. Time will tell, but we like our evaluation.`,
      }, { focusIds, focusKind: 'rookie' }),
    askQ(2, reporters[2] ?? reporters[0], 'need',
      `Did you draft for need or simply take the best player on your board?`,
      {
        confident: `We took the player we believe can make the biggest difference for this franchise. The board made that decision easy.`,
        cautious: `We will see how the whole class fits. The draft is still going, and the roster is not finished.`,
        diplomatic: `We always look at need and value together. Our scouts and coaches worked through it as one group.`,
        critical: `We have holes all over the roster, so a single pick is not going to fix everything. We have to build the whole class.`,
        optimistic: `He fills a need and he was high on our board. When those two things line up, it is a good day.`,
      }, { focusIds, focusKind: 'rookie' }),
    askQ(3, reporters[0], 'develop',
      `What is the plan for his development?`,
      {
        confident: `We expect him to compete right away. If he is ready, he will play; if not, we have a plan for him.`,
        cautious: `He will learn behind the veterans first. We are not going to put everything on a rookie's shoulders.`,
        diplomatic: `The coaches will do their part and the veterans in the room will help him. It takes the whole building to develop a player.`,
        critical: `He has to get stronger and learn the playbook. The jump from college football is real, and we are not going to sugarcoat it.`,
        optimistic: `Give him a full offseason and a training camp with us, and I think he can surprise some people.`,
      }, { focusIds, focusKind: 'rookie' }),
  ];

  return baseEntry(league, team, {
    key, type: 'press', kind: 'draft',
    week: 25,
    phase: 'draft',
    title: `${team.abbr} draft ${name}`,
    label: `Round ${roundNo} · Pick ${pickNo} · Draft press conference`,
    dek: `${pos}${college ? `, ${college}` : ''} — ${overall} overall.`,
    level, weight, mood: 1,
    reporterIds: reporters,
    context: {
      draftId: result.prospectId, playerId: rookie?.id ?? null, prospectId: result.prospectId,
      playerName: name, pos, round: roundNo, pick: pickNo, overall, potential, college,
    },
    questions,
  });
}

/* ============================================================
   INJURY PRESS CONFERENCE
   ============================================================ */

function buildInjuryEntry(league, team, item) {
  const found = item.playerId ? findPlayer(league, item.playerId) : null;
  const player = (team.roster ?? []).find((p) => p.id === item.playerId) ?? found?.player ?? null;
  if (!player || !player.injury) return null;
  const inj = player.injury;
  const key = `n:${item.id}`;
  const rng = rngFor(league, key);
  const reporters = pickReporters(league, team, 'injury', rng, 3);
  const weeks = inj.weeksLeft ?? 1;
  const severity = inj.severity ?? 'minor';
  const level = (item.priority ?? 1) >= 3 ? 'major' : (player.overall ?? 0) >= 86 ? 'notable' : 'minor';
  const weight = level === 'major' ? 1.1 : 1;
  const qCtx = { weight, mood: -1 };
  const name = fullName(player);
  const pos = player.pos;
  const weeksText = `${weeks} week${weeks === 1 ? '' : 's'}`;

  const askQ = (index, reporterId, topic, text, tones, extra = {}) =>
    makeQuestion({ index, reporterId, topic, text, tones, ...extra }, qCtx);

  const questions = [
    askQ(0, reporters[0], 'injury',
      `${name} is out for ${weeksText} with a ${inj.type}. How serious is it for the team?`,
      {
        confident: `It is a blow, but we are built to handle it. We have players in that room who are ready to step up.`,
        cautious: `We are going to take it one week at a time. The medical staff will tell us when he is ready, and we will not rush him.`,
        diplomatic: `First, credit to ${player.lastName} for how he has handled it. He is working with the medical staff and the team will support him.`,
        critical: `We have to be honest: losing a starter like ${player.lastName} hurts. The players behind him have to be ready, and it is on us to prepare them.`,
        optimistic: `It is a setback, not the end of the season. He is a hard worker and I believe he will be back sooner rather than later.`,
      }, { focusIds: [player.id], focusKind: 'injured' }),
    askQ(1, reporters[1] ?? reporters[0], 'replace',
      `How do you replace him on ${pos}?`,
      {
        confident: `We have a player who has been preparing for this. He is not going to be the same player, but he can do the job.`,
        cautious: `We will look at the best match for our scheme this week. The depth chart is going to be a decision the staff makes together.`,
        diplomatic: `The coaches and the players will handle it together. Everyone on this roster has a role, and now someone's role gets bigger.`,
        critical: `We are thinner at ${pos} than we were yesterday. That is the reality, and we have to coach around it.`,
        optimistic: `This is an opportunity for someone who has been waiting. I think the room is going to rally around him.`,
      }, { topic: 'replace' }),
    askQ(2, reporters[2] ?? reporters[0], 'plan',
      `Does this change the plan for the next game?`,
      {
        confident: `We will adjust what we need to adjust and go play. The game plan is not going to fall apart.`,
        cautious: `We will see when we get to the week. The plan always changes a little bit when you lose a player.`,
        diplomatic: `The staff will work through it. It is about putting the players in the best positions and not asking anyone to do too much.`,
        critical: `It has to change. We cannot pretend we are the same team without him, and we should not.`,
        optimistic: `It gives us a chance to use some players in different ways. That can be a good thing if we are smart about it.`,
      }, { topic: 'plan' }),
    askQ(3, reporters[0], 'return',
      `When do you expect him back, and what kind of player will you get?`,
      {
        confident: `He will be back when the medical staff clears him. He is a professional and he is going to do everything right in the meantime.`,
        cautious: `We do not know yet. It depends on how his recovery goes, and we will follow the medical staff's lead.`,
        diplomatic: `He has the support of the whole organization. We will be patient and let him come back when he is ready.`,
        critical: `We cannot afford to bring him back too early. A foot or a hamstring can turn a short injury into a long one.`,
        optimistic: `I expect him back for the stretch run. When he is healthy, he is a difference-maker for us.`,
      }, { focusIds: [player.id], focusKind: 'injured' }),
  ];

  return baseEntry(league, team, {
    key, type: 'press', kind: 'injury',
    week: item.week ?? league.week,
    phase: item.phase ?? league.phase,
    title: `${pos} ${name} out ${weeksText}`,
    label: 'Injury update press conference',
    dek: `${name} has a ${inj.type} (${severity}). Expected to miss ${weeksText}.`,
    level, weight, mood: -1,
    reporterIds: reporters,
    context: {
      injuryId: item.id, playerId: player.id, playerName: name, pos,
      injuryType: inj.type, weeksLeft: weeks, severity,
    },
    questions,
  });
}

/* ============================================================
   COACHING CHANGE PRESS CONFERENCE
   ============================================================ */

function buildCoachingEntry(league, team, item) {
  const fired = /fire/i.test(String(item.headline ?? ''));
  const hc = team.coaches?.HC ?? null;
  const key = `n:${item.id}`;
  const rng = rngFor(league, key);
  const reporters = pickReporters(league, team, 'coaching', rng, 3);
  const level = fired ? 'major' : 'notable';
  const weight = fired ? 1.15 : 1.05;
  const qCtx = { weight, mood: fired ? -1 : 0 };
  const hcName = hc ? fullName(hc) : null;

  const askQ = (index, reporterId, topic, text, tones, extra = {}) =>
    makeQuestion({ index, reporterId, topic, text, tones, ...extra }, qCtx);

  const questions = fired ? [
    askQ(0, reporters[0], 'coaching',
      `You have made a change at head coach. Why was this the right time?`,
      {
        confident: `We watched the whole body of work and we decided we needed a different voice. I believe it is the right decision for this franchise.`,
        cautious: `It was a difficult decision and we did not take it lightly. We will take our time with what comes next.`,
        diplomatic: `I want to thank the coach and his staff for everything they gave this organization. This is a results business, but it does not make today easy.`,
        critical: `We were not good enough. The record says that and the film says that. I am responsible for it too, but we have to change something.`,
        optimistic: `This is a chance to start fresh. The roster has some young players we believe in, and the next coach will get a real opportunity here.`,
      }),
    askQ(1, reporters[1] ?? reporters[0], 'search',
      `What kind of head coach are you looking for?`,
      {
        confident: `We know what we want: a leader who can develop players and hold the room accountable. We are not going to settle.`,
        cautious: `We are going to run a full search. I am not going to name names today or describe one candidate as the favorite.`,
        diplomatic: `We want someone who fits this organization and this locker room. The input of the players and the staff will matter.`,
        critical: `We need someone who can fix the things that got the last staff in trouble. If we hire the same profile, we will get the same result.`,
        optimistic: `This is an attractive job. There is a good core here and the chance to build something that lasts.`,
      }),
    askQ(2, reporters[2] ?? reporters[0], 'message',
      `What is your message to the players in that locker room?`,
      {
        confident: `The message is that the standard does not change. They are going to be held accountable, and they are going to be coached.`,
        cautious: `I would tell them to stay focused on what they can control. The news is about the staff, not about them.`,
        diplomatic: `I would thank them for how they competed and tell them the next coach will get a group that wants to win.`,
        critical: `They have to look in the mirror too. The record is not only on the coach.`,
        optimistic: `I would tell them the next chapter starts today, and the players in that room have a chance to be part of it.`,
      }),
    askQ(3, reporters[0], 'expect',
      `What do you expect from the next head coach in his first season?`,
      {
        confident: `We expect to compete. We are not going to say this is a multi-year rebuild and ask people to wait.`,
        cautious: `We will let the new coach evaluate the roster. It is too early to put a number of wins on next season.`,
        diplomatic: `We will give him the resources and the time to do the job, and we will judge the progress together.`,
        critical: `We expect him to fix the discipline and the execution. If we are back here in a year, the next decision will be mine.`,
        optimistic: `I expect us to be better by the end of the season. The right coach can make a real difference with this group.`,
      }),
  ] : [
    askQ(0, reporters[0], 'coaching',
      `You have hired ${hcName ?? 'a new head coach'}. Why was he the right choice?`,
      {
        confident: `He was our kind of coach from the first meeting. He has a clear plan for this roster and the energy to carry it out.`,
        cautious: `He brings the qualities we were looking for, but we will let him earn his record here. We are not going to make predictions.`,
        diplomatic: `The search was a group effort and the whole building had a voice. We believe we have found the right fit.`,
        critical: `We hired him to fix the things that were not good enough. If that does not happen, the decision will be judged on the results.`,
        optimistic: `I think the players are going to respond to him. He brings something we have been missing.`,
      }),
    askQ(1, reporters[1] ?? reporters[0], 'plan',
      `What does he bring to the job that the last staff did not?`,
      {
        confident: `A clear standard and a plan for every player on this roster. He is not going to be vague about what he wants.`,
        cautious: `We will see. Every coach says the right things in his first week. The work on the field is what matters.`,
        diplomatic: `He brings a different voice, and different can be good. We will let him set his own tone with the team.`,
        critical: `He has to prove he can fix the discipline and the protection. Those were problems before he arrived.`,
        optimistic: `He has a reputation for developing young players, and we have a lot of them. That fits where we are as a franchise.`,
      }),
    askQ(2, reporters[2] ?? reporters[0], 'message',
      `What is your message to the players in that locker room?`,
      {
        confident: `The message is that everyone starts with a clean slate and a job to earn. Nobody is going to be handed anything.`,
        cautious: `I would tell them to get to know the new staff and take it one day at a time. Nobody should overreact to one meeting.`,
        diplomatic: `I would thank them for staying focused and tell them their new coach is going to work for them.`,
        critical: `They are going to find out quickly that the standard is higher. The players who do not meet it will not be here.`,
        optimistic: `I would tell them that the future starts now. The right coach can make everyone in that room better.`,
      }),
    askQ(3, reporters[0], 'expect',
      `What do you expect from him in his first season?`,
      {
        confident: `We expect to compete for the playoffs. The roster has enough talent for that, and he was hired to bring it out.`,
        cautious: `We will let the season play out. The new staff needs time to install everything and evaluate the players.`,
        diplomatic: `We will judge the progress on the field and the growth of the young players. The whole organization is behind him.`,
        critical: `We are not going to give him a free pass. We expect to see discipline and an identity by the end of the year.`,
        optimistic: `I expect the team to be playing meaningful games late in the season. If that happens, the rebuild is ahead of schedule.`,
      }),
  ];

  return baseEntry(league, team, {
    key, type: 'press', kind: 'coaching',
    week: item.week ?? league.week,
    phase: item.phase ?? league.phase,
    title: fired ? `${team.abbr} change head coach` : `${team.abbr} hire ${hcName ?? 'a head coach'}`,
    label: fired ? 'Coaching change press conference' : 'Head coach introductory press conference',
    dek: item.body || item.headline || '',
    level, weight, mood: fired ? -1 : 0,
    reporterIds: reporters,
    context: {
      coachingId: item.id, fired, hcId: hc?.id ?? null, hcName,
      headline: item.headline ?? '',
    },
    questions,
  });
}

/* ============================================================
   CANDIDATES — everything the press room listens for
   ============================================================ */

const LEVEL_RANK = { minor: 1, notable: 2, major: 3, breaking: 4 };

function compareCandidates(a, b) {
  const A = a.sort ?? [];
  const B = b.sort ?? [];
  return (A[0] ?? 0) - (B[0] ?? 0)
    || (A[1] ?? 0) - (B[1] ?? 0)
    || (A[2] ?? 0) - (B[2] ?? 0);
}

function collectGameCandidates(league, team, out) {
  const sched = league.schedule ?? [];
  for (const game of sched) {
    if (!game?.completed || !game.result) continue;
    if (game.home !== team.id && game.away !== team.id) continue;
    const week = game.week ?? 0;
    const key = `g:${league.seasonIndex}:${week}:${game.home}:${game.away}`;
    out.push({
      key, type: 'press',
      sort: [league.seasonIndex, week, 50],
      build: () => buildGameEntry(league, team, game),
    });

    const r = game.result;
    const isHome = game.home === team.id;
    const mine = isHome ? r.homeScore : r.awayScore;
    const theirs = isHome ? r.awayScore : r.homeScore;
    const won = mine > theirs;
    const margin = Math.abs(mine - theirs);
    const performers = userPerformers(team, r);
    const top = (r.mvp?.teamId === team.id ? performers.find((x) => x.p.id === r.mvp.id) : null)
      ?? performers[0] ?? null;

    const bigGame = top && (
      (top.line.passYds ?? 0) >= 320 || (top.line.passTD ?? 0) >= 4
      || (top.line.rushYds ?? 0) >= 120 || (top.line.rushTD ?? 0) >= 3
      || (top.line.recYds ?? 0) >= 120 || (top.line.recTD ?? 0) >= 3
      || (top.line.defSacks ?? 0) >= 3 || (top.line.ints ?? 0) >= 3
      || top.score >= 32
    );
    if (bigGame) {
      const keyInt = `i:perf:${league.seasonIndex}:${week}:${game.home}:${game.away}:${top.p.id}`;
      if (rngFor(league, `${keyInt}:chance`).b(0.45)) {
        out.push({
          key: keyInt, type: 'interview',
          sort: [league.seasonIndex, week, 56],
          build: () => buildPerformanceInterview(league, team, game, r, top),
        });
      }
    }

    const streak = team.record?.streak ?? 0;
    const opp = teamOf(league, isHome ? game.away : game.home);
    const notableWin = won && (
      !!game.playoff || margin >= 17 || streak >= 4
      || (opp && winPctOf(opp) - winPctOf(team) >= 0.22)
    );
    if (notableWin) {
      const keyCoach = `i:coach:${league.seasonIndex}:${week}:${game.home}:${game.away}`;
      if (rngFor(league, `${keyCoach}:chance`).b(0.45)) {
        out.push({
          key: keyCoach, type: 'interview',
          sort: [league.seasonIndex, week, 57],
          build: () => buildCoachWinInterview(league, team, game, r),
        });
      }
    }
  }
}

function collectInterviewCandidates(league, team, out) {
  const week = league.week ?? 0;

  // a losing streak earns the head coach a sit-down
  if (league.phase === 'regular' && (team.record?.streak ?? 0) <= -4 && week >= 4) {
    const key = `i:struggle:${league.seasonIndex}:${week}:${team.id}`;
    if (rngFor(league, `${key}:chance`).b(0.8)) {
      out.push({
        key, type: 'interview',
        sort: [league.seasonIndex, week, 61],
        build: () => buildStruggleInterview(league, team),
      });
    }
  }

  // one contract conversation a season for a significant expiring deal
  if (league.phase === 'regular' && week >= 6) {
    for (const p of userExpiringPlayers(team, 1)) {
      if ((p.overall ?? 0) < 86) continue;
      const key = `i:contract:${league.seasonIndex}:${p.id}`;
      if (!rngFor(league, `${key}:chance`).b(0.5)) continue;
      out.push({
        key, type: 'interview',
        sort: [league.seasonIndex, week, 58],
        build: () => buildContractInterview(league, team, p),
      });
    }
  }

  // season and career milestones reached this season
  collectMilestoneInterviews(league, team, out);

  // award winners from the current season
  for (const entry of league.history?.awards ?? []) {
    if (entry?.year !== league.seasonYear) continue;
    for (const award of entry.awards ?? []) {
      if (!award?.playerId || award.teamId !== team.id) continue;
      const player = (team.roster ?? []).find((p) => p.id === award.playerId)
        ?? findPlayer(league, award.playerId)?.player ?? null;
      if (!player) continue;
      const key = `i:award:${league.seasonIndex}:${award.id}:${award.playerId}`;
      out.push({
        key, type: 'interview',
        sort: [league.seasonIndex, 23, 62],
        build: () => buildAwardInterview(league, team, award, player),
      });
    }
  }

  if (league.phase !== 'regular' && league.phase !== 'preseason') return;

  // ownership sits down early in the season
  if (week >= 2 && week <= 5) {
    const key = `i:owner:${league.seasonIndex}:${team.id}`;
    if (rngFor(league, `${key}:chance`).b(0.65)) {
      out.push({
        key, type: 'interview',
        sort: [league.seasonIndex, week, 63],
        build: () => buildOwnerInterview(league, team),
      });
    }
  }

  // the general manager takes questions around midseason
  if (week >= 7 && week <= 11) {
    const key = `i:gm:${league.seasonIndex}:${team.id}:${Math.floor(week / 8)}`;
    if (rngFor(league, `${key}:chance`).b(0.55)) {
      out.push({
        key, type: 'interview',
        sort: [league.seasonIndex, week, 64],
        build: () => buildGmInterview(league, team),
      });
    }
  }

  // a coordinator talks scheme once every few weeks
  if (week >= 3 && week <= 15) {
    const c = rngFor(league, `coordpick:${league.seasonIndex}:${week}:${team.id}`).b(0.5)
      ? (team.coaches?.OC ?? team.coaches?.DC)
      : (team.coaches?.DC ?? team.coaches?.OC);
    if (c) {
      const key = `i:coord:${league.seasonIndex}:${Math.floor(week / 4)}:${team.id}:${c.id}`;
      if (rngFor(league, `${key}:chance`).b(0.35)) {
        out.push({
          key, type: 'interview',
          sort: [league.seasonIndex, week, 65],
          build: () => buildCoordinatorInterview(league, team, c),
        });
      }
    }
  }

  // a captain speaks for the locker room once a season
  if (week >= 5 && week <= 14) {
    const key = `i:captain:${league.seasonIndex}:${team.id}`;
    if (rngFor(league, `${key}:chance`).b(0.5)) {
      out.push({
        key, type: 'interview',
        sort: [league.seasonIndex, week, 66],
        build: () => {
          const p = leaderPlayerFor(team);
          return p ? buildCaptainInterview(league, team, p) : null;
        },
      });
    }
  }

  // rookie and comeback features when there is a real story
  if (week >= 4) {
    const rookie = topRookieFor(team);
    if (rookie) {
      const buildKey = `i:rookie:${league.seasonIndex}:${team.id}:${rookie.id}`;
      if (rngFor(league, `${buildKey}:chance`).b(0.45)) {
        out.push({
          key: buildKey, type: 'interview',
          sort: [league.seasonIndex, week, 67],
          build: () => buildRookieInterview(league, team, rookie),
        });
      }
    }
  }
  if (week >= 3) {
    const back = (team.roster ?? []).find((p) => p.comback && !p.injury && (p.seasonStats?.games ?? 0) > 0);
    if (back) {
      const key = `i:comeback:${league.seasonIndex}:${team.id}:${back.id}`;
      if (rngFor(league, `${key}:chance`).b(0.55)) {
        out.push({
          key, type: 'interview',
          sort: [league.seasonIndex, week, 68],
          build: () => buildComebackInterview(league, team, back),
        });
      }
    }
  }

  // rivalry week
  const nextGame = upcomingGamesFor(league, team.id)[0];
  if (nextGame && !nextGame.playoff && nextGame.week <= week + 1) {
    const oppId = nextGame.home === team.id ? nextGame.away : nextGame.home;
    const opp = teamOf(league, oppId);
    if (opp && team.rivalry?.[oppId]) {
      const key = `i:rivalry:${league.seasonIndex}:${nextGame.week}:${nextGame.home}:${nextGame.away}`;
      if (rngFor(league, `${key}:chance`).b(0.7)) {
        out.push({
          key, type: 'interview',
          sort: [league.seasonIndex, nextGame.week, 69],
          build: () => buildRivalryInterview(league, team, nextGame, opp),
        });
      }
    }
  }

  // primetime spotlight for a team in the race
  if (week >= 8 && winPctOf(team) >= 0.55) {
    const p = leaderPlayerFor(team);
    if (p) {
      const bucket = Math.floor(week / 4);
      const key = `i:primetime:${league.seasonIndex}:${bucket}:${team.id}:${p.id}`;
      if (rngFor(league, `${key}:chance`).b(0.35)) {
        out.push({
          key, type: 'interview',
          sort: [league.seasonIndex, week, 70],
          build: () => buildPrimetimeInterview(league, team, p),
        });
      }
    }
  }
}

function collectNewsCandidates(league, team, out) {
  const year = league.seasonYear;
  for (const item of league.news ?? []) {
    if (!item?.id) continue;
    if (item.season != null && item.season !== year) continue;
    const type = item.type;
    if (!['trade', 'signing', 'release', 'injury', 'coach'].includes(type)) continue;
    const related = item.teamId === team.id || (item.relatedTeamIds ?? []).includes(team.id);
    if (!related) continue;
    if (type !== 'trade' && item.teamId !== team.id) continue;
    const key = `n:${item.id}`;
    const week = item.week ?? league.week ?? 0;
    let build = null;
    if (type === 'trade') build = () => buildTradeEntry(league, team, item);
    else if (type === 'signing') build = () => buildSigningEntry(league, team, item);
    else if (type === 'release') build = () => buildReleaseEntry(league, team, item);
    else if (type === 'injury') build = () => buildInjuryEntry(league, team, item);
    else if (type === 'coach') build = () => buildCoachingEntry(league, team, item);
    if (!build) continue;
    out.push({
      key, type: 'press',
      sort: [league.seasonIndex, week, 55],
      build,
    });
  }
}

function collectDraftCandidates(league, team, out) {
  const sources = [];
  if (league.draft?.results?.length && league.draft.seasonIndex === league.seasonIndex) sources.push(league.draft);
  if (league.lastDraft?.results?.length && league.lastDraft.seasonIndex === league.seasonIndex) sources.push(league.lastDraft);
  const seen = new Set();
  for (const draft of sources) {
    for (const res of draft.results ?? []) {
      if (res.teamId !== team.id) continue;
      if ((res.round ?? 9) > 3) continue;
      const key = `d:${league.seasonIndex}:${res.round}:${res.pick}:${res.teamId}:${res.prospectId}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        key, type: 'press',
        sort: [league.seasonIndex, 25, 60 + (res.pick ?? 0) * 0.001],
        build: () => buildDraftEntry(league, team, res),
      });
    }
  }
}

function collectSeasonReview(league, team, out) {
  if (!['awards', 'offseason', 'combine', 'freeagency', 'prodays', 'draft'].includes(league.phase)) return;
  if (!league.playoffs?.champion) return;
  const key = `review:${league.seasonIndex}:${team.id}`;
  out.push({
    key, type: 'press',
    sort: [league.seasonIndex, 23, 70],
    build: () => buildSeasonReviewEntry(league, team),
  });
}

/* ============================================================
   ORCHESTRATOR
   ============================================================ */

function prunePress(league) {
  const press = pressState(league);
  if (press.entries.length <= MAX_ENTRIES) return;
  const important = (e) => (LEVEL_RANK[e.level] ?? 1) >= 3
    || ['championship', 'seasonreview', 'award'].includes(e.kind);
  let lowKept = press.entries.filter((e) => e.status === 'completed' && !important(e)).length;
  const remove = new Set();
  for (let i = press.entries.length - 1; i >= 0; i--) {
    if (press.entries.length - remove.size <= MAX_ENTRIES) break;
    const e = press.entries[i];
    if (e.status !== 'completed' || important(e)) continue;
    if (lowKept <= KEEP_COMPLETED) continue;
    remove.add(e);
    lowKept--;
  }
  if (remove.size) press.entries = press.entries.filter((e) => !remove.has(e));
}

/** How many sit-down interviews a franchise gives in one season: 3, 4 or 5. */
function seasonInterviewCap(league) {
  const seed = hashSeed(`${league?.id ?? 'fd'}:interview-cap:${league?.seasonIndex ?? 0}:${league?.seed ?? 1}`);
  return 3 + (Math.abs(seed) % 3);
}

export function initPress(league) {
  if (!league) return;
  pressState(league);
  updatePress(league);
}

export function updatePress(league) {
  if (!league?.teams) return;
  const press = pressState(league);
  const team = userTeamOf(league);
  if (!team) return;
  metricsFor(league, team);
  resolveGoals(league);

  const candidates = [];
  collectGameCandidates(league, team, candidates);
  collectNewsCandidates(league, team, candidates);
  collectDraftCandidates(league, team, candidates);
  collectSeasonReview(league, team, candidates);
  collectInterviewCandidates(league, team, candidates);

  // oldest first, so newer events land on top of the room
  const fresh = candidates
    .filter((c) => c?.key && !press.covered[c.key])
    .sort(compareCandidates);

  let openPress = press.entries.filter((e) => e.status === 'open' && e.type === 'press').length;
  let openInt = press.entries.filter((e) => e.status === 'open' && e.type === 'interview').length;

  const nowWeek = league.week ?? 0;
  const cap = seasonInterviewCap(league);
  if (press.interviewSeason?.seasonIndex !== league.seasonIndex) {
    press.interviewSeason = { seasonIndex: league.seasonIndex, count: 0 };
  }
  const interviewsThisSeason = press.interviewSeason.count ?? 0;
  const capReached = interviewsThisSeason >= cap;
  const cd = press.interviewCooldown;
  const cooling = capReached || !!(cd && cd.seasonIndex === league.seasonIndex
    && nowWeek - (cd.week ?? 0) < INTERVIEW_GAP_WEEKS);
  let interviewsAdded = 0;
  const eligibleInterviews = !cooling
    ? fresh.filter((c) => c.type === 'interview' && (c.sort?.[1] ?? nowWeek) >= nowWeek - 1)
    : [];
  let interviewPickKey = null;
  if (eligibleInterviews.length) {
    const pickRng = rngFor(league, `intpick:${league.seasonIndex}:${nowWeek}`);
    interviewPickKey = eligibleInterviews[pickRng.i(0, eligibleInterviews.length - 1)]?.key ?? null;
  }

  for (const c of fresh) {
    if (press.covered[c.key]) continue;
    const isInterview = c.type === 'interview';
    if (isInterview) {
      const cWeek = c.sort?.[1] ?? nowWeek;
      if (cooling || interviewsAdded >= 1 || c.key !== interviewPickKey) {
        // stale requests are closed quietly instead of piling up behind the cooldown
        if (nowWeek - cWeek > 2) press.covered[c.key] = true;
        continue;
      }
    }
    const limit = isInterview ? MAX_OPEN_INTERVIEWS : MAX_OPEN_PRESS;
    let count = isInterview ? openInt : openPress;
    if (count >= limit) {
      // make room by dropping the oldest open request of this type
      const open = press.entries
        .filter((e) => e.status === 'open' && e.type === (isInterview ? 'interview' : 'press'))
        .sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0));
      const oldest = open[0];
      if (oldest) {
        press.entries = press.entries.filter((e) => e !== oldest);
        if (isInterview) openInt--; else openPress--;
        count--;
      }
      if (count >= limit) {
        press.covered[c.key] = true;
        continue;
      }
    }
    let entry = null;
    try {
      entry = c.build();
    } catch (err) {
      console.error('press entry build failed', c.key, err);
    }
    if (!entry) { press.covered[c.key] = true; continue; }
    press.entries.unshift(entry);
    press.covered[c.key] = entry.id;
    if (isInterview) {
      openInt++;
      interviewsAdded++;
      press.interviewSeason.count = (press.interviewSeason.count ?? 0) + 1;
      press.interviewCooldown = {
        seasonIndex: league.seasonIndex,
        week: c.sort?.[1] ?? nowWeek,
      };
    } else {
      openPress++;
    }
  }
  // keep the open desk focused: older requests beyond the new caps are closed
  const trimOpen = (type, limit) => {
    const open = press.entries
      .filter((e) => e.status === 'open' && e.type === type)
      .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
    if (open.length <= limit) return;
    const drop = new Set(open.slice(limit));
    press.entries = press.entries.filter((e) => !drop.has(e));
  };
  trimOpen('press', MAX_OPEN_PRESS);
  trimOpen('interview', MAX_OPEN_INTERVIEWS);
  prunePress(league);
}

/* ============================================================
   ACTIONS
   ============================================================ */

export function entryById(league, id) {
  return pressState(league)?.entries.find((e) => e.id === id) ?? null;
}

function syncCursor(entry) {
  if (!entry) return -1;
  const answered = new Set((entry.answers ?? []).map((a) => a.questionId));
  const skipped = new Set(entry.skipped ?? []);
  const idx = (entry.questions ?? []).findIndex((q) => !answered.has(q.id) && !skipped.has(q.id));
  entry.cursor = idx < 0 ? (entry.questions?.length ?? 0) : idx;
  return idx;
}

/** The next question waiting in an open press conference or interview. */
export function currentQuestion(entry) {
  if (!entry || entry.status !== 'open') return null;
  const idx = syncCursor(entry);
  return idx < 0 ? null : entry.questions[idx] ?? null;
}

export function openPressEntries(league, type = null) {
  const press = pressState(league);
  if (!press) return [];
  return press.entries
    .filter((e) => e.status === 'open' && (!type || e.type === type))
    .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
}

export function archivePressEntries(league) {
  const press = pressState(league);
  if (!press) return [];
  return press.entries
    .filter((e) => e.status === 'completed')
    .sort((a, b) => (b.completedAt ?? 0) - (a.completedAt ?? 0));
}

export function pressEntries(league, filters = {}) {
  const press = pressState(league);
  if (!press) return [];
  const { type, kind, season, query, status } = filters;
  let items = press.entries.slice();
  if (status === 'open' || status === 'completed') items = items.filter((e) => e.status === status);
  if (type && type !== 'all') items = items.filter((e) => e.type === type);
  if (kind && kind !== 'all') items = items.filter((e) => e.kind === kind);
  if (season != null && season !== 'all') items = items.filter((e) => String(e.season) === String(season));
  if (query) {
    const q = String(query).toLowerCase().trim();
    if (q) items = items.filter((e) => entrySearchText(e).includes(q));
  }
  items.sort((a, b) => {
    if (a.status !== b.status) return a.status === 'open' ? -1 : 1;
    if (a.status === 'open') return (b.createdAt ?? 0) - (a.createdAt ?? 0);
    return (b.completedAt ?? 0) - (a.completedAt ?? 0);
  });
  return items;
}

export function entrySearchText(entry) {
  if (!entry) return '';
  const parts = [
    entry.title, entry.label, entry.dek,
    entry.subject?.name, entry.subject?.pos, entry.subject?.role, entry.subject?.personality,
    kindMeta(entry.kind).label, typeMeta(entry.type).label,
    String(entry.season ?? ''), String(entry.week ?? ''),
  ];
  for (const id of entry.reporterIds ?? []) {
    const r = authorById(id);
    if (r?.name) parts.push(r.name, r.role ?? '');
  }
  for (const q of entry.questions ?? []) {
    parts.push(q.text, q.answer ?? '');
    for (const r of q.responses ?? []) parts.push(r.text);
  }
  for (const a of entry.answers ?? []) parts.push(a.question, a.answer);
  if (entry.story) parts.push(entry.story.headline, entry.story.dek, ...(entry.story.body ?? []));
  return parts.filter(Boolean).join(' ').toLowerCase();
}

export function pressPendingCount(league) {
  return openPressEntries(league).length;
}

export function pressArchiveSeasons(league) {
  const items = archivePressEntries(league);
  const seasons = [...new Set(items.map((e) => e.season))].sort((a, b) => b - a);
  return seasons.map((s) => ({ season: s, first: items.find((e) => e.season === s) })).filter((x) => x.first);
}

function fileEntry(league, entry) {
  if (!entry) return;
  entry.status = 'completed';
  entry.completedAt = Date.now();
  entry.endedEarly = (entry.answers?.length ?? 0) < (entry.questions?.length ?? 0);
  entry.cursor = entry.questions?.length ?? 0;
  entry.summary = {
    answered: entry.answers?.length ?? 0,
    skipped: entry.skipped?.length ?? 0,
    total: entry.questions?.length ?? 0,
    lines: totalsFromLines((entry.answers ?? []).flatMap((a) => a.lines ?? [])),
    toneTally: (entry.answers ?? []).reduce((acc, a) => {
      if (TONES[a.tone]) acc[a.tone] = (acc[a.tone] ?? 0) + 1;
      return acc;
    }, {}),
  };
  entry.story = buildStory(league, entry);
}

/** End a press conference or interview now, keeping what was said. */
export function finishEntry(league, entryOrId) {
  const press = pressState(league);
  if (!press) return { ok: false };
  const entry = typeof entryOrId === 'string'
    ? press.entries.find((e) => e.id === entryOrId) : entryOrId;
  if (!entry) return { ok: false, reason: 'That appearance is no longer available.' };
  if (entry.status === 'completed') return { ok: true, completed: false };
  fileEntry(league, entry);
  return { ok: true, completed: true, entry };
}

/** Answer the current press-conference question or interview question in the tone picked. */
export function answerQuestion(league, entryId, questionId, responseId) {
  const entry = entryById(league, entryId);
  if (!entry) return { ok: false, reason: 'That appearance is no longer available.' };
  if (entry.status !== 'open') return { ok: false, reason: 'This appearance is already over.' };
  const question = currentQuestion(entry);
  if (!question) { fileEntry(league, entry); return { ok: true, completed: true }; }
  if (questionId && question.id !== questionId) return { ok: false, reason: 'That question has moved on.' };
  if ((!Array.isArray(question.responses) || !question.responses.length) && entry.type === 'interview') {
    synthesizeInterviewResponses(entry, question, entry.questions.indexOf(question));
  }
  const response = question.responses?.find((r) => r.id === responseId)
    ?? question.responses?.find((r) => r.tone === responseId)
    ?? (entry.type === 'interview' ? question.responses?.[0] : null);
  if (!response) return { ok: false, reason: 'Pick an answer first.' };
  const lines = applyEffects(league, entry, response.effects);
  const goal = response.goal ? createGoal(league, entry, response.goal) : null;
  entry.answers.push({
    questionId: question.id,
    reporterId: question.reporterId,
    topic: question.topic,
    question: question.text,
    tone: response.tone,
    responseId: response.id,
    answer: response.text,
    effects: response.effects,
    lines,
    ...(goal ? { goalId: goal.id, goalLabel: goal.label, promise: goal.promise } : {}),
    at: Date.now(),
  });
  const left = syncCursor(entry);
  let completed = false;
  if (left < 0) { fileEntry(league, entry); completed = true; }
  return { ok: true, completed, lines };
}

/** Skip the question on the podium and move to the next one. */
export function skipQuestion(league, entryId) {
  const entry = entryById(league, entryId);
  if (!entry) return { ok: false, reason: 'That appearance is no longer available.' };
  if (entry.status !== 'open') return { ok: false, reason: 'This appearance is already over.' };
  const question = currentQuestion(entry);
  if (!question) { fileEntry(league, entry); return { ok: true, completed: true }; }
  entry.skipped = entry.skipped ?? [];
  if (!entry.skipped.includes(question.id)) entry.skipped.push(question.id);
  const left = syncCursor(entry);
  let completed = false;
  if (left < 0) { fileEntry(league, entry); completed = true; }
  return { ok: true, completed };
}

/** Ask one of the questions in a player or coach interview. */
export function askInterviewQuestion(league, entryId, questionId) {
  const entry = entryById(league, entryId);
  if (!entry) return { ok: false, reason: 'That interview is no longer available.' };
  if (entry.status !== 'open') return { ok: false, reason: 'This interview is already over.' };
  if (entry.type !== 'interview') return { ok: false, reason: 'That is a press conference, not an interview.' };
  const pool = entry.questions ?? [];
  const asked = new Set((entry.answers ?? []).map((a) => a.questionId));
  const question = pool.find((q) => q.id === questionId && !asked.has(q.id));
  if (!question) return { ok: false, reason: 'That question has already been asked.' };
  const lines = applyEffects(league, entry, question.effects);
  const goal = question.goal ? createGoal(league, entry, question.goal) : null;
  entry.answers.push({
    questionId: question.id,
    reporterId: question.reporterId,
    topic: question.topic,
    question: question.text,
    tone: 'answer',
    answer: question.answer,
    effects: question.effects,
    lines,
    ...(goal ? { goalId: goal.id, goalLabel: goal.label, promise: goal.promise } : {}),
    at: Date.now(),
  });
  const left = syncCursor(entry);
  let completed = false;
  if (left < 0) { fileEntry(league, entry); completed = true; }
  return { ok: true, completed, lines };
}

/* ============================================================
   ESPN — STORIES FROM THE PRESS ROOM
   ============================================================ */

const TOPIC_PHRASES = {
  result: 'the result', player: 'his standout player', future: 'what comes next',
  injury: 'the injury', changes: 'what has to change', slump: 'the losing streak',
  statement: 'the win', streak: 'the winning streak', trade: 'the trade',
  fit: 'the fit', cost: 'the price', signing: 'the signing',
  recruitment: 'the recruiting pitch', contract: 'the contract',
  expect: 'the expectations', release: 'the release', replace: 'the replacement',
  cap: 'the salary cap', message: 'his message', draft: 'the pick',
  value: 'the value of the pick', need: 'the draft plan', develop: 'the development plan',
  plan: 'the plan', return: 'his return', coaching: 'the coaching decision',
  search: 'the search', season: 'the season', roster: 'the roster',
  performance: 'his performance', team: 'the team', mindset: 'his routine',
  gameplan: 'the game plan', adjustments: 'the adjustments', struggle: 'what is going wrong',
  change: 'the changes ahead', belief: 'his belief in the room', teamgoal: 'the team',
  milestone: 'the milestone', work: 'his work', award: 'the award',
  awardteam: 'his teammates', awardnext: 'what comes next',
};

function speakerName(league, entry) {
  const team = teamOf(league, entry.teamId);
  if (entry.type === 'interview' && entry.subject?.name) return entry.subject.name;
  const hc = team?.coaches?.HC;
  if (hc) return fullName(hc);
  return `${team?.fullName ?? 'The club'}`;
}

function speakerAttribution(league, entry) {
  const team = teamOf(league, entry.teamId);
  if (entry.type === 'interview' && entry.subject) {
    const kindWord = entry.subject.kind === 'coach'
      ? (entry.subject.role?.toLowerCase().includes('coordinator') ? 'the coordinator' : 'the head coach')
      : entry.subject.kind === 'exec'
        ? (entry.subject.pos === 'Owner' ? 'the owner' : 'the general manager')
        : `the ${entry.subject.pos ?? 'player'}`;
    return `${entry.subject.name}, ${kindWord},`;
  }
  const hc = team?.coaches?.HC;
  if (hc) return `${fullName(hc)}, the head coach,`;
  return `${team?.fullName ?? 'The club'}'s front office`;
}

function eventDetails(league, entry) {
  const team = teamOf(league, entry.teamId);
  const ctx = entry.context ?? {};
  const teamName = team?.fullName ?? 'The franchise';
  switch (entry.kind) {
    case 'game':
    case 'playoff':
    case 'championship': {
      const opp = teamOf(league, ctx.oppId);
      const oppName = opp?.fullName ?? 'their opponent';
      const score = `${ctx.mine}-${ctx.theirs}`;
      const where = ctx.home ? `at home` : `on the road`;
      let lead;
      if (ctx.wonTitle) lead = `${teamName} won the ${league.seasonYear} championship, beating ${oppName} ${score}.`;
      else if (entry.kind === 'championship') lead = `${teamName} lost the championship game to ${oppName}, ${ctx.theirs}-${ctx.mine}.`;
      else if (ctx.isPlayoff) {
        lead = ctx.won
          ? `${teamName} beat ${oppName} ${score} in the ${ctx.round ?? 'playoff'} round to move on.`
          : `${teamName} were eliminated by ${oppName}, ${ctx.theirs}-${ctx.mine}, in the ${ctx.round ?? 'playoff'} round.`;
      } else if (ctx.tie) lead = `${teamName} and ${oppName} played to a ${score} tie ${where} in Week ${entry.week}.`;
      else lead = `${teamName} ${ctx.won ? 'beat' : 'fell to'} ${oppName} ${score} ${where} in Week ${entry.week}.`;
      return {
        short: ctx.wonTitle ? `winning the championship` : `${score} ${ctx.tie ? 'tie' : ctx.won ? 'win' : 'loss'} vs ${opp?.abbr ?? 'opponent'}`,
        lead,
        follow: ctx.wonTitle
          ? `It is the franchise's ${ordinal(team?.history?.titles?.length ?? 1)} title.`
          : '',
      };
    }
    case 'trade': {
      const other = teamOf(league, ctx.otherId);
      const otherName = other?.fullName ?? 'another club';
      return {
        short: `a trade with the ${other?.abbr ?? 'league'}`,
        lead: `${teamName} completed a trade with ${otherName}, bringing in ${ctx.incoming ?? 'new players'} and sending ${ctx.outgoing ?? 'a package'} the other way.`,
        follow: '',
      };
    }
    case 'signing': {
      const who = `${ctx.pos ? `${ctx.pos} ` : ''}${ctx.playerName ?? 'a free agent'}`;
      return {
        short: `signing ${ctx.playerName ?? 'a free agent'}`,
        lead: `${teamName} signed ${who} in free agency.`,
        follow: '',
      };
    }
    case 'release': {
      return {
        short: `releasing ${ctx.playerText ?? ctx.playerName ?? 'a player'}`,
        lead: `${teamName} released ${ctx.playerText ?? ctx.playerName ?? 'a player'}.`,
        follow: '',
      };
    }
    case 'draft': {
      const college = ctx.college ? ` out of ${ctx.college}` : '';
      return {
        short: `drafting ${ctx.playerName ?? 'a rookie'}`,
        lead: `${teamName} selected ${ctx.pos ?? ''} ${ctx.playerName ?? 'a prospect'}${college} in Round ${ctx.round ?? 1} with pick ${ctx.pick ?? 0}.`,
        follow: '',
      };
    }
    case 'injury': {
      const weeks = ctx.weeksLeft ?? 1;
      return {
        short: `${ctx.playerName ?? 'a player'} injury update`,
        lead: `${teamName} announced that ${ctx.pos ? `${ctx.pos} ` : ''}${ctx.playerName ?? 'a player'} has a ${ctx.injuryType ?? 'injury'} and is expected to miss ${weeks} week${weeks === 1 ? '' : 's'}.`,
        follow: '',
      };
    }
    case 'coaching': {
      if (ctx.fired) {
        return {
          short: 'a coaching change',
          lead: `${teamName} have made a change at head coach.`,
          follow: '',
        };
      }
      return {
        short: ctx.hcName ? `hiring ${ctx.hcName}` : 'a coaching hire',
        lead: `${teamName} have named ${ctx.hcName ?? 'a new head coach'} as head coach.`,
        follow: '',
      };
    }
    case 'seasonreview': {
      return {
        short: `the ${league.seasonYear} season review`,
        lead: `${teamName} finished ${ctx.record ?? '0-0'}${ctx.finish ?? ''}.`,
        follow: '',
      };
    }
    case 'performance': {
      const opp = teamOf(league, ctx.oppId);
      return {
        short: `a ${ctx.mine}-${ctx.theirs} ${ctx.tie ? 'tie' : ctx.won ? 'win' : 'loss'} against the ${opp?.fullName ?? 'opponent'}`,
        lead: `${entry.subject?.name ?? 'The player'} ${ctx.statText ? `finished with ${ctx.statText}` : 'played a big game'} in a ${ctx.mine}-${ctx.theirs} ${ctx.tie ? 'tie' : ctx.won ? 'win' : 'loss'} against the ${opp?.fullName ?? 'opponent'}.`,
        follow: '',
      };
    }
    case 'struggle': {
      const n = Math.abs(ctx.streak ?? 3);
      return {
        short: `${n} straight losses`,
        lead: `${teamName} have lost ${n} straight games and sit at ${ctx.record ?? '0-0'}.`,
        follow: '',
      };
    }
    case 'contract': {
      const years = ctx.years ?? 1;
      return {
        short: `his contract`,
        lead: `${entry.subject?.name ?? 'The player'} is entering the final ${years === 1 ? 'year' : 'years'} of his contract with ${teamName}.`,
        follow: '',
      };
    }
    case 'milestone': {
      return {
        short: ctx.milestone ?? 'a milestone',
        lead: `${entry.subject?.name ?? 'The player'} reached ${ctx.milestone ?? 'a milestone'} this season.`,
        follow: '',
      };
    }
    case 'award': {
      return {
        short: `the ${ctx.awardName ?? 'award'}`,
        lead: `${entry.subject?.name ?? 'The player'} was named ${ctx.awardName ?? 'award winner'} for ${league.seasonYear}.`,
        follow: '',
      };
    }
    case 'coachwin': {
      const opp = teamOf(league, ctx.oppId);
      return {
        short: `a ${ctx.mine}-${ctx.theirs} win over the ${opp?.fullName ?? 'opponent'}`,
        lead: `${teamName} beat ${opp?.fullName ?? 'their opponent'} ${ctx.mine}-${ctx.theirs}.`,
        follow: '',
      };
    }
    case 'owner': {
      const owner = entry.subject?.name ?? `${teamName} ownership`;
      return {
        short: `the state of the franchise`,
        lead: `${owner}, the ${teamName} owner, sat down with ESPN as the club sit ${ctx.record ?? recOf(team)}.`,
        follow: '',
      };
    }
    case 'gm': {
      const gm = entry.subject?.name ?? `${teamName}'s general manager`;
      return {
        short: `the ${teamName} roster`,
        lead: `${gm}, the ${teamName} general manager, discussed the roster with ESPN at ${ctx.record ?? recOf(team)}.`,
        follow: '',
      };
    }
    case 'coordinator': {
      const coord = entry.subject?.name ?? `${teamName} coordinator`;
      const side = ctx.side === 'OC' ? 'offense' : ctx.side === 'DC' ? 'defense' : 'unit';
      return {
        short: `the ${teamName} ${side}`,
        lead: `${coord}, the ${teamName} ${side === 'offense' ? 'offensive coordinator' : side === 'defense' ? 'defensive coordinator' : 'coordinator'}, broke down the ${side} with ESPN.`,
        follow: '',
      };
    }
    case 'captain': {
      return {
        short: `the ${teamName} locker room`,
        lead: `${entry.subject?.name ?? 'The captain'} spoke for the ${teamName} locker room at ${ctx.record ?? recOf(team)}.`,
        follow: '',
      };
    }
    case 'rookie': {
      return {
        short: `his rookie season`,
        lead: `${entry.subject?.name ?? 'The rookie'} talked about his first season with the ${teamName}${ctx.statText ? ` after ${ctx.statText}` : ''}.`,
        follow: '',
      };
    }
    case 'comeback': {
      return {
        short: `his comeback`,
        lead: `${entry.subject?.name ?? 'The veteran'} returned to the lineup for the ${teamName} and spoke about the road back.`,
        follow: '',
      };
    }
    case 'rivalry': {
      const opp = teamOf(league, ctx.oppId);
      return {
        short: `rivalry week`,
        lead: `${teamName} prepare to face ${opp?.fullName ?? 'their rival'} in one of the season's most anticipated games.`,
        follow: '',
      };
    }
    case 'primetime': {
      return {
        short: `the primetime stage`,
        lead: `${entry.subject?.name ?? 'The star'} and the ${teamName} are in the spotlight ahead of a primetime matchup.`,
        follow: '',
      };
    }
    default:
      return { short: entry.title, lead: entry.dek || entry.title, follow: '' };
  }
}

function dominantTone(entry) {
  const tally = entry.summary?.toneTally ?? {};
  let best = null;
  let high = 0;
  for (const tone of TONE_ORDER) {
    const n = tally[tone] ?? 0;
    if (n > high) { high = n; best = tone; }
  }
  return best;
}

function quoteFor(league, entry, answer) {
  const phrase = TOPIC_PHRASES[answer.topic] ?? 'the day';
  if (entry.type === 'interview') {
    const role = entry.subject?.kind === 'coach' ? ', the head coach,' : '';
    return `“${answer.answer}” ${entry.subject?.name ?? 'The subject'}${role} said when asked about ${phrase}.`;
  }
  return `“${answer.answer}” ${speakerAttribution(league, entry)} said when asked about ${phrase}.`;
}

function buildStory(league, entry) {
  const team = teamOf(league, entry.teamId);
  const details = eventDetails(league, entry);
  const tone = dominantTone(entry);
  const answered = entry.answers ?? [];
  const short = details.short;
  let headline;
  let dek;

  if (entry.type === 'interview') {
    if (!answered.length) {
      headline = `${entry.subject?.name ?? 'The subject'} declines to answer`;
      dek = `ESPN's ${entry.label.toLowerCase()} ended without a question being asked.`;
    } else if (entry.kind === 'performance') {
      const stat = entry.context?.statText ? `: ${entry.context.statText}` : '';
      headline = `${entry.subject?.name ?? 'The player'} on his big night${stat}`;
      dek = `The ${team?.name ?? 'club'} ${entry.subject?.pos ?? 'player'} took questions after ${short}.`;
    } else if (entry.kind === 'struggle') {
      headline = `${entry.subject?.name ?? 'The coach'} faces the questions after ${short}`;
      dek = `The ${team?.fullName ?? 'club'} are ${entry.context?.record ?? '0-0'} and searching for answers.`;
    } else if (entry.kind === 'contract') {
      headline = `${entry.subject?.name ?? 'The player'} addresses his future with the ${team?.name ?? 'club'}`;
      dek = `The ${entry.subject?.pos ?? 'player'} is entering the final year of his contract.`;
    } else if (entry.kind === 'milestone') {
      headline = `${entry.subject?.name ?? 'The player'} on reaching ${entry.context?.milestone ?? 'a milestone'}`;
      dek = `The ${team?.name ?? 'club'} ${entry.subject?.pos ?? 'player'} reflects on ${entry.context?.milestone ?? 'his achievement'}.`;
    } else if (entry.kind === 'award') {
      headline = `${entry.subject?.name ?? 'The player'} named ${entry.context?.awardName ?? 'award winner'}`;
      dek = `The ${team?.fullName ?? 'club'} ${entry.subject?.pos ?? 'player'} answers questions after the honour.`;
    } else {
      const roleWord = entry.subject?.kind === 'coach'
        ? (entry.subject?.pos === 'OC' ? 'offensive coordinator' : entry.subject?.pos === 'DC' ? 'defensive coordinator' : 'head coach')
        : entry.subject?.kind === 'exec'
          ? (entry.subject?.pos === 'Owner' ? 'owner' : 'general manager')
          : `the ${team?.name ?? 'club'} ${entry.subject?.pos ?? 'player'}`;
      headline = `${entry.subject?.name ?? team?.fullName ?? 'The club'} on ${short}`;
      dek = `ESPN sat down with ${roleWord} ${entry.subject?.name ?? team?.fullName ?? ''}.`.replace(/\s+/g, ' ').trim();
    }
  } else if (entry.kind === 'championship' && entry.context?.wonTitle) {
    headline = `${team?.fullName ?? 'The club'} take questions as champions`;
    dek = `${team?.fullName ?? 'The club'} won the ${league.seasonYear} title ${entry.context?.mine}-${entry.context?.theirs}.`;
  } else if (tone === 'critical') {
    headline = entry.mood < 0 || entry.kind === 'seasonreview' || entry.kind === 'release' || entry.kind === 'injury' || entry.kind === 'coaching'
      ? `Pressure builds on ${team?.fullName ?? 'the club'} after ${short}`
      : `${team?.fullName ?? 'The club'} answer for ${short}`;
    dek = details.lead;
  } else if (tone === 'confident') {
    headline = `${team?.fullName ?? 'The club'} stay confident after ${short}`;
    dek = details.lead;
  } else if (tone === 'cautious') {
    headline = `${team?.fullName ?? 'The club'} stay measured after ${short}`;
    dek = details.lead;
  } else if (tone === 'optimistic') {
    headline = `${team?.fullName ?? 'The club'} see progress after ${short}`;
    dek = details.lead;
  } else if (tone === 'diplomatic') {
    headline = `${team?.fullName ?? 'The club'} share the credit after ${short}`;
    dek = details.lead;
  } else {
    headline = `${team?.fullName ?? 'The club'} meet the media after ${short}`;
    dek = details.lead;
  }

  const body = [];
  const openLine = entry.type === 'interview'
    ? `ESPN ${answered.length ? 'spoke with' : 'asked for time with'} ${entry.subject?.name ?? 'the subject'}.`
    : `The ${team?.fullName ?? 'club'} met the media after ${short}.`;
  body.push(`${details.lead} ${openLine}`);
  if (details.follow) body.push(details.follow);

  if (answered.length) {
    body.push(quoteFor(league, entry, answered[0]));
    if (answered.length > 1) {
      const last = answered[answered.length - 1];
      if (last !== answered[0]) body.push(quoteFor(league, entry, last));
    }
    const names = [...new Set(answered.map((a) => authorById(a.reporterId)?.name).filter(Boolean))];
    const skipped = entry.skipped?.length ?? 0;
    const left = (entry.questions?.length ?? 0) - answered.length - skipped;
    let note = `${answered.length} question${answered.length === 1 ? ' was' : 's were'} answered`;
    if (names.length) note += ` as ${names.slice(0, 3).join(', ')} worked the room`;
    const showWord = entry.type === 'interview' ? 'interview' : 'press conference';
    if (entry.endedEarly) note += entry.answers.length ? `, before the ${showWord} was ended early` : `, and the ${showWord} was ended`;
    if (left > 0) note += `; ${left} went unasked`;
    body.push(`${note.charAt(0).toUpperCase()}${note.slice(1)}.`);
  } else {
    body.push(`No questions were answered.`);
  }

  const lines = entry.summary?.lines ?? [];
  if (lines.length) {
    const toneWord = entry.type === 'interview'
      ? 'The answers'
      : tone === 'critical' ? 'The tone in the room'
        : tone === 'confident' ? 'The message from the podium'
          : 'The exchange';
    body.push(`${toneWord} left ${entry.type === 'interview' ? 'their' : 'its'} mark: ${lines.slice(0, 3).map((l) => l.text).join(', ')}.`);
  }

  const goals = (pressState(league)?.goals ?? []).filter((g) => g.entryId === entry.id);
  for (const g of goals) {
    body.push(`Promise made: ${g.subjectName} said “${g.promise}” — the goal is to ${g.label.toLowerCase()}.`);
  }
  if (Array.isArray(entry.goalResults)) {
    for (const r of entry.goalResults) {
      body.push(r.status === 'met'
        ? `Promise kept: ${r.label} — ${r.resultText}.`
        : `Promise broken: ${r.label} — ${r.resultText}.`);
    }
  }

  if (entry.type === 'press' && entry.game && league.teams?.[entry.game.home] && league.teams?.[entry.game.away]) {
    // the box score link is attached by the media engine from entry.game
  }

  return { headline, dek: dek || details.lead, body };
}


function seasonFinishLine(league, team) {
  const po = league?.playoffs;
  if (!po) return '';
  if (po.champion === team.id) return ', champions of the league';
  let lastRound = null;
  for (const round of po.rounds ?? []) {
    for (const g of round.games ?? []) {
      if (!g.completed) continue;
      if (g.home !== team.id && g.away !== team.id) continue;
      const won = g.winner === team.id;
      if (!won) lastRound = round.name;
    }
  }
  if (lastRound) return `, eliminated in the ${lastRound} round`;
  const seeds = po.seeds ? Object.values(po.seeds).flat() : [];
  if (seeds.some((s) => s.teamId === team.id)) return ', reached the playoffs';
  return ', missed the playoffs';
}

function userExpiringPlayers(team, n = 2) {
  return (team.roster ?? [])
    .filter((p) => p.contract && (p.contract.years ?? 0) <= 1)
    .sort((a, b) => (b.overall ?? 0) - (a.overall ?? 0))
    .slice(0, n);
}

function buildSeasonReviewEntry(league, team) {
  const key = `review:${league.seasonIndex}:${team.id}`;
  const rng = rngFor(league, key);
  const reporters = pickReporters(league, team, 'seasonreview', rng, 4);
  const rec = recOf(team);
  const finish = seasonFinishLine(league, team);
  const wp = winPct(team.record?.w ?? 0, team.record?.l ?? 0, team.record?.t ?? 0);
  const mood = wp >= 0.55 ? 1 : wp < 0.4 ? -1 : 0;
  const weight = 1.3;
  const qCtx = { weight, mood };
  const hc = team.coaches?.HC ?? null;
  const hcName = hc ? fullName(hc) : null;
  const expiring = userExpiringPlayers(team, 2);
  const expiringNames = expiring.map((p) => `${p.pos} ${fullName(p)}`);
  const star = [...(team.roster ?? [])].sort((a, b) => (b.overall ?? 0) - (a.overall ?? 0))[0] ?? null;
  const focusIds = star ? [star.id] : [];
  const expiringIds = expiring.map((p) => p.id);

  const askQ = (index, reporterId, topic, text, tones, extra = {}) =>
    makeQuestion({ index, reporterId, topic, text, tones, ...extra }, qCtx);

  const goodSeason = wp >= 0.55;
  const badSeason = wp < 0.4;

  const questions = [
    askQ(0, reporters[0], 'season',
      `The season ends at ${rec}${finish}. How do you assess what this team accomplished?`,
      {
        confident: goodSeason
          ? `We believed we were a good team and we proved it. The record is real, and now we have to build on it instead of being satisfied.`
          : `I am not going to call it a good year because the record is not good enough. But I saw enough from this group to believe we are close.`,
        cautious: `It is always dangerous to judge a whole season in one sitting. There were good things and there were things we have to fix.`,
        diplomatic: `I want to credit the players, the coaches and the staff for the work they put in. We win together and we lose together.`,
        critical: goodSeason
          ? `The record was good, but we left games out there. If we are honest, we were not as consistent as our record says.`
          : `The record is the record. We did not play well enough, we did not coach well enough, and the standard here is higher than this.`,
        optimistic: `There is a foundation here. The young players got better, the locker room stayed together, and that is something to build on.`,
      }, { focusIds }),
    askQ(1, reporters[1] ?? reporters[0], 'coaching',
      hcName
        ? `Is ${hcName} your head coach going into next season, and how do you judge the staff?`
        : `What is the plan for the coaching staff this offseason?`,
      {
        confident: `We have a staff we believe in. They worked all year with this roster, and we are going to let them keep building it.`,
        cautious: `We are going to evaluate the whole building before we make decisions about the staff. That is the process.`,
        diplomatic: `The staff deserves credit for how they handled this group. We will sit down together and talk about what comes next.`,
        critical: `Nobody in this building is getting a free pass, coaches included. We will be honest about what has to change.`,
        optimistic: `I think the staff grew this year along with the players. If we give them time, they can take the next step.`,
      }),
    askQ(2, reporters[2] ?? reporters[0], 'roster',
      expiringNames.length
        ? `You have ${expiringNames.join(' and ')} coming to the end of their deals. Can you keep them?`
        : `Where do you expect the roster to change this offseason?`,
      {
        confident: `We have a plan for every one of those players. We know who we want back and how the numbers are going to work.`,
        cautious: `We are going to have conversations with the players and their agents before we say anything publicly.`,
        diplomatic: `Those players earned the right to be talked about with respect. We will sit down with them and their families and work through it.`,
        critical: `The salary cap is never going to let you keep everybody. We have to decide what this roster can afford to be good at.`,
        optimistic: `We have flexibility this offseason. We can keep the players we value and add the right pieces around them.`,
      }, { focusIds: expiringIds, focusKind: 'star' }),
    askQ(3, reporters[0], 'expect',
      `What should fans expect from this team next season?`,
      {
        confident: `They should expect us to compete for a playoff spot. We are not going to talk about rebuilding; we think we can make a run.`,
        cautious: `It is too early to make promises. We will look at the roster and the schedule first, and we will be honest with our fans.`,
        diplomatic: `They should expect a group that works hard and respects the people who support it. We owe them that.`,
        critical: `At this point, they should expect honesty more than promises. We have to fix the product before we sell it.`,
        optimistic: `They should expect a young team that is going to get better. The best days of this group are still ahead.`,
      }),
  ];

  return baseEntry(league, team, {
    key, type: 'press', kind: 'seasonreview',
    week: 23,
    phase: 'offseason',
    title: `${league.seasonYear} season review`,
    label: 'End-of-season press conference',
    dek: `${team.fullName} finish ${rec}${finish}.`,
    level: 'major', weight, mood,
    reporterIds: reporters,
    context: {
      record: rec, finish, hcId: hc?.id ?? null, hcName,
      expiring: expiringIds, starId: star?.id ?? null,
    },
    questions,
  });
}


function buildGameEntry(league, team, game) {
  const r = game.result;
  if (!team || !r) return null;
  const isHome = game.home === team.id;
  const oppId = isHome ? game.away : game.home;
  const opp = teamOf(league, oppId);
  if (!opp) return null;

  const mine = isHome ? r.homeScore : r.awayScore;
  const theirs = isHome ? r.awayScore : r.homeScore;
  const tie = mine === theirs;
  const won = mine > theirs;
  const margin = Math.abs(mine - theirs);
  const isPlayoff = !!game.playoff;
  const round = game.round ?? 'Playoff';
  const isChampionship = isPlayoff && round === 'Championship';
  const wonTitle = isChampionship && won;
  const streak = team.record?.streak ?? 0;
  const oppWp = winPctOf(opp);
  const myWp = winPctOf(team);
  const upset = won && !tie && oppWp >= 0.5
    && (oppWp - myWp >= 0.18 || (opp.reputation ?? 60) - (team.reputation ?? 60) >= 9);
  const blowout = won && !tie && margin >= 17;
  const blownOut = !won && !tie && margin >= 18;
  const close = margin <= 3;
  const shootout = (mine + theirs) >= 55;
  const defensive = (mine + theirs) <= 24 && margin > 3;
  const rival = !!(team.rivalry?.[oppId]);
  const performers = userPerformers(team, r);
  const mvpLine = r.mvp?.teamId === team.id
    ? performers.find((x) => x.p.id === r.mvp.id) ?? null
    : null;
  const top = mvpLine ?? performers[0] ?? null;
  const star = top?.p ?? null;
  const starLine = top?.line ?? null;
  const injured = freshInjury(team, league.seasonYear);
  const next = nextOpponentFor(league, team.id);

  let level = 'minor';
  let score = 0;
  if (close) score += 1;
  if (blowout || blownOut) score += 2;
  if (shootout || defensive) score += 1;
  if (upset) score += 4;
  if (rival) score += won ? 2 : 1;
  if (streak >= 3) score += 2;
  if (streak >= 4) score += 2;
  if (streak <= -3) score += 2;
  if (streak <= -4) score += 1;
  if (tie) score += 1;
  if (isPlayoff) level = 'major';
  else if (score >= 4) level = 'major';
  else if (score >= 1) level = 'notable';
  if (wonTitle) level = 'breaking';
  if (isChampionship && !won) level = 'major';

  const weight = isChampionship ? 1.5 : isPlayoff ? 1.25
    : level === 'major' ? 1.15 : level === 'notable' ? 1 : 0.85;
  const mood = tie ? 0 : won ? 1 : -1;
  const kind = isChampionship ? 'championship' : isPlayoff ? 'playoff' : 'game';
  const key = `g:${league.seasonIndex}:${game.week}:${game.home}:${game.away}`;
  const rng = rngFor(league, key);
  const reporters = pickReporters(league, team, kind, rng, isChampionship ? 4 : 3);

  const label = isChampionship
    ? `Championship game · ${mine}-${theirs}`
    : isPlayoff
      ? `${round} round · ${mine}-${theirs}`
      : `Week ${game.week} · ${tie ? 'Tie' : won ? 'Win' : 'Loss'}`;
  const title = `${team.abbr} ${mine}, ${opp.abbr} ${theirs}`;
  const starBit = star && starLine ? ` ${fullName(star)} ${posLine(star.pos, starLine)}.` : '';
  const dek = `${tie ? 'Tied' : won ? 'Won' : 'Lost'} ${mine}-${theirs} ${isHome ? 'at home' : 'on the road'} against the ${opp.fullName}.${starBit}`;

  const qCtx = { weight, mood };
  const questions = [];
  const addQ = (reporterId, topic, text, tones, extra = {}) => {
    const index = questions.length;
    questions.push(makeQuestion({
      index, reporterId, topic, text, tones, ...extra,
    }, qCtx));
  };

  /* ---- Q1: the result ---- */
  let resultQ;
  if (isChampionship) {
    resultQ = won
      ? `You are champions after a ${mine}-${theirs} win over the ${club(opp)}. What won it for you?`
      : `A ${mine}-${theirs} loss to the ${club(opp)} in the championship game. What do you say to your players?`;
  } else if (isPlayoff) {
    resultQ = won
      ? `You move on with a ${mine}-${theirs} win over the ${club(opp)}. What made the difference in the ${round} round?`
      : `Your season ends with a ${mine}-${theirs} loss to the ${club(opp)}. What do you take from this team?`;
  } else if (tie) {
    resultQ = `A ${mine}-${theirs} tie with the ${club(opp)}. Is that a missed opportunity or a result you can live with?`;
  } else if (won) {
    resultQ = upset
      ? `Not many people gave you a chance against the ${club(opp)}. What was the difference in a ${mine}-${theirs} win?`
      : blowout
        ? `A ${mine}-${theirs} win over the ${club(opp)}. What clicked on both sides of the ball?`
        : close
          ? `A ${mine}-${theirs} win that came down to the last possession. What got you over the line?`
          : `${mine}-${theirs} over the ${club(opp)}. What are you most pleased with from that performance?`;
  } else {
    resultQ = blownOut
      ? `A ${mine}-${theirs} loss to the ${club(opp)}. Where did it get away from you?`
      : close
        ? `A ${mine}-${theirs} loss to the ${club(opp)} that came down to one play. What is the message to the locker room?`
        : `A ${mine}-${theirs} loss to the ${club(opp)}. What is the main thing that has to change?`;
  }
  const resultTones = {
    confident: wonTitle
      ? `We said all week that we were good enough to win this thing, and the players went out and proved it. Nobody in this building is surprised.`
      : tie
        ? `We are not going to apologize for a tie. We played hard, we take the result and we move on.`
        : won
          ? `I never doubted this team. We talked all week about finishing, and that is exactly what showed up.`
          : `We are not panicking. The standard in this building does not change after one loss. We will watch the film, fix the details and move on.`,
    cautious: wonTitle
      ? `We are going to enjoy this for a day and then get back to work. Winning one title does not make us a finished team.`
      : tie
        ? `It is one result. We have to look at the film before we decide whether that was a point gained or two dropped.`
        : won
          ? `It is one game. We are pleased, but nobody in this building is going to crown us after ${mine}-${theirs}.`
          : `I am not going to overreact. There is a lot of football left, but we have to correct the mistakes first.`,
    diplomatic: wonTitle
      ? `Credit to the ${club(opp)} and to our players. They earned this against a good team, and the whole organization gets to share it.`
      : `Credit to the ${club(opp)}. They made it hard on us, and our players kept competing. We will take the lessons from it.`,
    critical: wonTitle
      ? `I am proud of the result. I am not going to pretend we were perfect for sixty minutes, because we were not. We still have things to clean up.`
      : tie
        ? `That was not the standard. We had chances to win it and we let them go. That is on all of us.`
        : won
          ? `Honestly, we left too much out there. I am happy with the result, not with everything we put on film.`
          : `That was not good enough. The effort was there, but the execution was not, and that starts with me.`,
    optimistic: wonTitle
      ? `The best part is that this group is still young and still hungry. This does not have to be the last one.`
      : tie
        ? `There is something to build on. We competed for four quarters and we get another chance next week.`
        : won
          ? `The best part is that we still have room to grow. If we clean up a couple of things, this can be a real run.`
          : `There were signs. We did some good things and the locker room is still together. I believe this group can turn it around.`,
  };
  addQ(reporters[0], 'result', resultQ, resultTones, { focusKind: 'team' });

  /* ---- Q2: the standout player ---- */
  if (star && starLine) {
    const lineTxt = posLine(star.pos, starLine);
    const last = star.lastName ?? fullName(star);
    addQ(
      reporters[1] ?? reporters[0],
      'player',
      `${fullName(star)} finished with ${lineTxt}. How much of that was the plan going in, and how much was him taking over the game?`,
      {
        confident: won
          ? `We wanted to feature ${last} and he delivered. He is one of our best players and we trust him in those moments.`
          : `${last} gave us everything he had. We have to put more around him so games like that do not go to waste.`,
        cautious: `${last} played well, but it was not just him. The protection and the players around him helped. We will look at the film before we go any further.`,
        diplomatic: `Credit to ${last}, and also to the teammates who made it possible. It was a good team performance with one standout.`,
        critical: `${last} made plays, but there are things on that tape he would want back too. We grade the whole performance, not just the highlights.`,
        optimistic: `${last} is growing in front of us. If he keeps stacking games like that, he can be a problem for the rest of the league.`,
      },
      { focusIds: [star.id], focusKind: 'star', topic: 'player' },
    );
  } else {
    addQ(
      reporters[1] ?? reporters[0],
      'player',
      `Which player do you think changed the game most with that performance?`,
      {
        confident: `We have players who can take over a game, and they know it. Whoever it was tonight, he was ready for the moment.`,
        cautious: `I would rather watch the film before I single anyone out. It was a team result.`,
        diplomatic: `Credit goes to the whole room. The player who made the biggest play would be the first to tell you the same thing.`,
        critical: `If I have to pick one, I would start with the players who did not do their jobs. The tape will show it.`,
        optimistic: `There were a few good signs from young players. That is what gives me belief about where this is going.`,
      },
    );
  }

  /* ---- Q3: next game and expectations ---- */
  let nextQ;
  let nextTones;
  if (next?.team) {
    const nextName = club(next.team);
    const nextLabel = next.playoff ? `the ${next.round ?? 'playoff'} game against ${nextName}` : `the game against ${nextName}`;
    nextQ = (won || tie)
      ? `You are ${recOf(team)} with ${nextLabel} up next. Is this team where you expected it to be?`
      : `You are ${recOf(team)} heading into ${nextLabel}. What has to change before then?`;
    nextTones = {
      confident: `We are going to win the next game. We are exactly where I thought we would be, and we control what is in front of us.`,
      cautious: `We are taking it one week at a time. ${nextName} have our full attention; nothing after that matters yet.`,
      diplomatic: `The record says one thing, but the film says another. We respect the teams ahead of us and we are going to keep working.`,
      critical: (won || tie)
        ? `No, I am not satisfied. A result like that does not cover up the things we still have to fix.`
        : `I am not satisfied with ${recOf(team)}. This team is capable of more and I am not going to pretend otherwise.`,
      optimistic: `I think we are close. The pieces are coming together, and the next few weeks are a chance to prove it.`,
    };
  } else if (wonTitle) {
    nextQ = `You have reached the top of the league. How do you keep this group hungry now?`;
    nextTones = {
      confident: `They are already hungry. Once you win one, you do not want to win just one. The standard has changed and the players know it.`,
      cautious: `We will take our time. There is a short offseason now and a lot of work to do before we talk about a repeat.`,
      diplomatic: `Credit to the organization, the players and the city. We will celebrate this one properly before anyone talks about next year.`,
      critical: `We are not going to get swept up in it. I already saw things on film that will get us beat next season if we are not careful.`,
      optimistic: `This is the youngest part of our window. We have a chance to be in this conversation for a while if we keep building.`,
    };
  } else if (isPlayoff) {
    nextQ = `With the season over at ${recOf(team)}, how do you assess where the franchise stands?`;
    nextTones = {
      confident: `We are closer than a lot of people think. Losing this one does not change the way I feel about the group in that locker room.`,
      cautious: `We are going to take a little time before we make any big statements. The season just ended.`,
      diplomatic: `Credit to ${club(opp)}. They were better today. We will look at everything, from the roster to how we coached.`,
      critical: `We were not good enough to win the last game. That is the standard here, and I am not going to hide from it.`,
      optimistic: `There is a real foundation here. If we add the right pieces and the young players take a step, we can come back deeper.`,
    };
  } else {
    nextQ = `With the regular season over at ${recOf(team)}, what is your message heading into the offseason?`;
    nextTones = {
      confident: `We are not far away. Everyone is going to watch the film and come back ready to make a run.`,
      cautious: `It is too early to say. We will look at the roster and the contracts before we make any promises.`,
      diplomatic: `I want to thank the players and the staff for the work they put in. We will evaluate everything together.`,
      critical: `We did not meet the standard. The record is what it is, and the offseason is the time to fix it.`,
      optimistic: `There is something to build on here. We have young players who got real snaps this year, and that matters going forward.`,
    };
  }
  if (next?.team && (won || tie)) {
    addQ(reporters[2] ?? reporters[0], 'future', nextQ, nextTones, {
      goalByTone: {
        confident: {
          type: 'nextGame',
          promise: `We're going to win the next game against the ${club(next.team)}.`,
        },
      },
    });
  } else {
    addQ(reporters[2] ?? reporters[0], 'future', nextQ, nextTones);
  }

  /* ---- Q4: one more angle from the game ---- */
  if (injured) {
    const inj = injured.injury;
    const weeks = inj.weeksLeft ?? 1;
    addQ(
      reporters[3] ?? reporters[0],
      'injury',
      `${fullName(injured)} left with a ${inj.type} and is expected to miss ${weeks} week${weeks === 1 ? '' : 's'}. How do you replace him?`,
      {
        confident: `We have players behind him who have been waiting for this chance. Nobody is going to feel sorry for us; we expect the next man to step in.`,
        cautious: `We are going to let the medical staff do their job and take it day by day. We will know more when we get the final word.`,
        diplomatic: `You feel for ${injured.lastName ?? 'him'}, because he has worked hard. We will support him and ask the next player to do his job.`,
        critical: `We cannot use that as an excuse. Preparing the depth is on us, and we have to be better if he is not out there.`,
        optimistic: `It is a blow, but we have a deep room. I think this can be a chance for someone else to show what he can do.`,
      },
      { focusIds: [injured.id], focusKind: 'injured', topic: 'injury' },
    );
  } else if (tie) {
    addQ(
      reporters[3] ?? reporters[0],
      'performance',
      `How do you handle a week when the result is a tie?`,
      {
        confident: `We go back to work with the same expectations. The goal does not change because one game ended level.`,
        cautious: `We have to treat it like any other result and look at where we can be better.`,
        diplomatic: `It is a strange feeling for everyone. We will give credit to both rooms and move on.`,
        critical: `We have to be honest: a tie feels like leaving points on the table. The players know it.`,
        optimistic: `It is a result to build from. We showed we can stay in a game and we will keep learning from it.`,
      },
    );
  } else if (!won) {
    if (streak <= -3) {
      const n = Math.abs(streak);
      addQ(
        reporters[3] ?? reporters[0],
        'slump',
        `That is ${n} straight losses. How do you keep the locker room from splintering?`,
        {
          confident: `We stay together. Nobody is pointing fingers in this building, and I am going to make sure it stays that way.`,
          cautious: `We have to look at the film and be honest about what is working and what is not. We will start there.`,
          diplomatic: `The players are hurting, as they should be. We will lean on the leaders in that room and work through it together.`,
          critical: `Losing becomes a habit if you let it. We have to hold each other accountable, starting with me.`,
          optimistic: `I have seen enough from this team to believe we can stop this. One good week can change the feeling quickly.`,
        },
      );
    } else {
      addQ(
        reporters[3] ?? reporters[0],
        'changes',
        `What is the first thing you change when you get back to the building?`,
        {
          confident: `We will go back and be honest about what went wrong. I am not going to rip up everything over one loss.`,
          cautious: `We will look at the film before we change anything. We do not want to overreact.`,
          diplomatic: `We will talk to the players and the staff and make the decision together. They deserve to be heard.`,
          critical: `Everything is on the table. The way we protected the ball, the penalties, the tackling: all of it.`,
          optimistic: `We will add to what worked and fix the rest. There were good things in that game to build on.`,
        },
        { topic: 'changes' },
      );
    }
  } else if (streak >= 3) {
    addQ(
      reporters[3] ?? reporters[0],
      'streak',
      `That is ${streak} wins in a row. Is this team starting to believe it can beat anyone?`,
      {
        confident: `They already believe it. We are playing like a team that expects to win every week, and that is a good feeling.`,
        cautious: `We are not going to get ahead of ourselves. A winning streak can end quickly in this league.`,
        diplomatic: `Credit to the players and the coaches. They have kept the focus on the next game instead of the streak.`,
        critical: `I have seen teams get comfortable after a run like this. We are not going to let that happen, because we still have holes.`,
        optimistic: `You can feel the confidence growing. If we keep playing our game, we are tough to beat right now.`,
      },
      { topic: 'streak' },
    );
  } else {
    addQ(
      reporters[3] ?? reporters[0],
      'statement',
      `Does a ${margin}-point win change how you view this team?`,
      {
        confident: `We showed what we can be when we play our game. The standard is right in front of us now.`,
        cautious: `One win does not change everything. We had a good night, but we have to do it again next week.`,
        diplomatic: `It was a complete team effort. The players deserve the credit; they made the plays when the game was still close.`,
        critical: `It is a good win, but I am not going to ignore the mistakes. We gave them chances and we have to clean that up.`,
        optimistic: `This is the version of our team I believe in. If we build on this, we can be a problem for a lot of clubs.`,
      },
    );
  }

  return baseEntry(league, team, {
    key, type: 'press', kind,
    week: game.week,
    phase: isPlayoff ? 'playoffs' : 'regular',
    title, label, dek, level, weight, mood,
    reporterIds: reporters,
    game: { seasonIndex: league.seasonIndex, week: game.week, home: game.home, away: game.away },
    context: {
      oppId, home: isHome, mine, theirs, won, tie, margin,
      isPlayoff, round, isChampionship, wonTitle,
      upset, blowout, blownOut, close, rival,
      streak, starId: star?.id ?? null,
      injuredId: injured?.id ?? null,
      nextOppId: next?.team?.id ?? null,
      nextRound: next?.round ?? null,
      nextPlayoff: !!next?.playoff,
      nextWeek: next?.week ?? null,
    },
    questions,
  });
}

