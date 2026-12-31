/* ============================================================
   engine.js — rules and play resolution for the exhibition game
   ============================================================
   One game between two clubs, on its own: no league, no save, no
   season. On every snap the user makes a call; the CPU makes its own
   call, and the two calls are resolved together.

   Field position ("spot") is the distance in yards from the end zone
   the team with the ball is attacking: 100 is its own goal line, 1 is
   the opponent's one-yard line.
   ============================================================ */

import { RNG } from '../../core/rng.js';
import { TEAM_TEMPLATES } from '../../data/teams.js';

export const QUARTER_SECONDS = 900;
const OT_PLAY_LIMIT = 300;

/** Every call on the sheet. Offense plays carry their profile. */
export const CALLS = {
  inside:  { name: 'Inside Run', desc: 'Power run between the tackles', side: 'offense',
             run: true, mean: 3.5, sd: 2.5 },
  outside: { name: 'Outside Run', desc: 'Sweep to the edge: big or nothing', side: 'offense',
             run: true, mean: 4.5, sd: 5 },
  slant:   { name: 'Quick Slant', desc: 'Short, safe throw underneath', side: 'offense',
             mean: 5, sd: 3, comp: 0.68, sack: 0.05, int: 0.015 },
  cross:   { name: 'Crossing Route', desc: 'Medium throw over the middle', side: 'offense',
             mean: 9, sd: 5, comp: 0.56, sack: 0.06, int: 0.025 },
  go:      { name: 'Go Route', desc: 'Deep shot downfield', side: 'offense', deep: true,
             mean: 19, sd: 9, comp: 0.42, sack: 0.07, int: 0.04 },
  punt:    { name: 'Punt', desc: 'Give it away and flip the field', side: 'special' },
  fg:      { name: 'Field Goal', desc: 'Kick it through the uprights', side: 'special' },
  base:    { name: 'Balanced', desc: 'No weakness, no specialty', side: 'defense' },
  box:     { name: 'Stack the Box', desc: 'Stop the run, give up a little in the air', side: 'defense' },
  shell:   { name: 'Deep Shell', desc: 'Two safeties back, protect the end zone', side: 'defense' },
  blitz:   { name: 'Blitz', desc: 'Send extra rushers: sacks and picks, or a big gain', side: 'defense' },
};

export const OFFENSE_IDS = ['inside', 'outside', 'slant', 'cross', 'go'];
export const DEFENSE_IDS = ['base', 'box', 'shell', 'blitz'];

/** How each defensive call moves the odds of the offense's play. */
const DEFENSE_EFFECT = {
  base:  { run: 0,    pass: 0,  deep: 0,  comp: 0,     sack: 0,    int: 0,     fumble: 0 },
  box:   { run: -1.5, pass: 1,  deep: 1,  comp: -0.03, sack: -0.01, int: -0.005, fumble: 0 },
  shell: { run: 0.5,  pass: -1, deep: -4, comp: -0.02, sack: -0.02, int: 0.015, fumble: 0 },
  blitz: { run: -0.5, pass: 1.5, deep: 3, comp: 0.04,  sack: 0.1,   int: 0.03,  fumble: 0.006 },
};

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** Normal variate (Box-Muller). rng.normal() is too narrow for these spreads. */
function gauss(rng, mean, sd) {
  const u = Math.max(rng.next(), 1e-9);
  return mean + Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng.next()) * sd;
}

export function yardsText(y) {
  if (y > 0) return `gain of ${y} yard${y === 1 ? '' : 's'}`;
  if (y === 0) return 'no gain';
  return `loss of ${-y} yard${y === -1 ? '' : 's'}`;
}

/** Field goal success by distance in yards. */
function fgChance(dist) {
  if (dist <= 30) return 0.96;
  if (dist <= 40) return 0.88;
  if (dist <= 50) return 0.74;
  if (dist <= 55) return 0.6;
  return 0.4;
}

export function formatClock(sec) {
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
}

/** Where the ball is, from the point of view of the team with it. */
export function spotText(spot) {
  if (spot === 50) return 'midfield';
  return spot > 50 ? `own ${100 - spot}` : `opp ${spot}`;
}

function teamFrom(abbr) {
  const t = TEAM_TEMPLATES.find(x => x.abbr === abbr);
  return {
    abbr: t.abbr,
    city: t.city,
    name: t.name,
    full: `${t.city} ${t.name}`,
    primary: t.colors.primary,
    secondary: t.colors.secondary,
  };
}

/** The clubs the user can pick from, by name. */
export function teamOptions() {
  return TEAM_TEMPLATES.map(t => teamFrom(t.abbr))
    .sort((a, b) => a.full.localeCompare(b.full));
}

function newStats() {
  return { plays: 0, yards: 0, rushYards: 0, passYards: 0, firstDowns: 0, turnovers: 0 };
}

function callInfo(id) {
  const c = CALLS[id];
  return { id, name: c.name, desc: c.desc, special: c.side === 'special' };
}

function logPlay(state, text, kind = 'play') {
  state.log.push({
    q: state.overtime ? 'OT' : `Q${state.quarter}`,
    clock: state.overtime ? '' : formatClock(state.clock),
    text,
    kind,
  });
}

/* ---------- game setup ---------- */

export function createGame({ userAbbr, oppAbbr, seed }) {
  const rng = new RNG(seed);
  const teams = [teamFrom(userAbbr), teamFrom(oppAbbr)];
  const state = {
    rng,
    teams,
    score: [0, 0],
    lineScore: [[0, 0, 0, 0, 0], [0, 0, 0, 0, 0]],
    stats: [newStats(), newStats()],
    quarter: 1,
    clock: QUARTER_SECONDS,
    overtime: false,
    otPlays: 0,
    poss: 0,
    spot: 75,
    down: 1,
    toGo: 10,
    openingKicker: 0,
    over: false,
    winner: null,
    last: null,
    log: [],
  };
  const receiver = rng.i(0, 1);
  state.openingKicker = 1 - receiver;
  logPlay(state, `Coin toss: ${teams[receiver].full} receive the opening kickoff.`, 'info');
  kickoff(state, receiver);
  return state;
}

/* ---------- what the player can call ---------- */

/** Offense calls available now. Punt and field goal only on fourth down. */
export function offenseCalls(state) {
  const list = OFFENSE_IDS.map(callInfo);
  if (state.down === 4) {
    if (state.spot + 17 <= 59) list.push(callInfo('fg'));
    list.push(callInfo('punt'));
  }
  return list;
}

export function defenseCalls() {
  return DEFENSE_IDS.map(callInfo);
}

/* ---------- CPU decisions ---------- */

export function cpuOffenseCall(state) {
  const rng = state.rng;
  if (state.down === 4) {
    if (state.spot + 17 <= 59 && fgChance(state.spot + 17) >= 0.6) return 'fg';
    if (state.toGo <= 2) return rng.pick(['inside', 'outside']);
    if (state.spot > 55) return 'punt';
    return rng.pick(['slant', 'cross']);
  }
  const w = state.toGo >= 8
    ? { go: 3, cross: 3, slant: 1.5, inside: 1.5, outside: 1.5 }
    : state.toGo >= 4
      ? { cross: 3, slant: 2.5, go: 1, inside: 2, outside: 1.5 }
      : { inside: 3, outside: 2, slant: 2.5, cross: 1.5, go: 0.5 };
  return rng.weighted(Object.keys(w), id => w[id]);
}

export function cpuDefenseCall(state) {
  const rng = state.rng;
  const w = state.toGo >= 8
    ? { base: 2, shell: 3, blitz: 1.5, box: 1 }
    : state.toGo <= 3
      ? { box: 3, blitz: 2.5, base: 2, shell: 1 }
      : { base: 2.5, box: 2, blitz: 1.5, shell: 2.5 };
  return rng.weighted(Object.keys(w), id => w[id]);
}

/* ---------- resolving a snap ---------- */

/**
 * Resolve one snap. offId is the offense's call, defId the defense's.
 * Returns the event: { kind, text, scored, time, team, offName, defName }.
 */
export function playPlay(state, offId, defId) {
  if (state.over) return null;
  const off = state.poss;
  const special = offId === 'punt' || offId === 'fg';
  let ev;
  if (offId === 'punt') ev = punt(state);
  else if (offId === 'fg') ev = fieldGoal(state);
  else ev = scrimmage(state, offId, defId);

  ev.team = off;
  ev.offName = CALLS[offId].name;
  ev.defName = special ? '' : CALLS[defId].name;
  state.last = ev;
  logPlay(state, `${state.teams[off].abbr}: ${ev.text}`, ev.kind);
  advanceGameClock(state, ev);
  return ev;
}

/** Run the clock for one snap and move the game on if the quarter ended. */
function advanceGameClock(state, ev) {
  if (state.overtime) state.otPlays++;
  else state.clock = Math.max(0, state.clock - ev.time);

  if (state.overtime && ev.scored) state.over = true;
  else if (!state.overtime && state.clock <= 0) endQuarter(state);
  if (state.overtime && state.otPlays >= OT_PLAY_LIMIT) state.over = true;

  if (state.over) {
    const [a, b] = state.score;
    state.winner = a === b ? null : (a > b ? 0 : 1);
  }
}

/**
 * Apply the result of a snap played out on the field.
 * out: {
 *   kind: 'pass' | 'rush' | 'sack' | 'incomplete' | 'interception' | 'fumble' | 'touchdown'
 *   text: a sentence describing the snap
 *   yards: net yards gained (negative for a loss)
 *   turnover: true when the defense took the ball
 *   spot: for a turnover, the defense's spot where the ball was taken
 *   safety: true when the carrier was tackled in his own end zone
 *   time: seconds to run off the clock
 * }
 */
export function applyLivePlay(state, offId, defId, out) {
  if (state.over) return null;
  const off = state.poss;
  const other = 1 - off;
  const st = state.stats[off];
  const time = out.time ?? state.rng.i(18, 34);
  let kind = out.kind;
  let text = out.text;
  let scored = false;

  st.plays++;

  if (out.safety) {
    addPoints(state, other, 2);
    kickoff(state, other);
    kind = 'safety';
    text += ' Safety, two points.';
    scored = true;
  } else if (out.turnover) {
    st.turnovers++;
    changePossession(state, out.spot);
  } else if (out.kind === 'touchdown') {
    st.yards += out.yards;
    if (CALLS[offId]?.run || out.rush) st.rushYards += out.yards;
    else st.passYards += out.yards;
    addPoints(state, off, 7);
    kickoff(state, other);
    text += ' Touchdown!';
    scored = true;
  } else {
    st.yards += out.yards;
    if (CALLS[offId]?.run || out.kind === 'rush') st.rushYards += out.yards;
    else st.passYards += out.yards;
    const result = advance(state, out.yards);
    if (result === 'first') {
      st.firstDowns++;
      text += ' First down.';
    } else if (result === 'downs') {
      kind = 'downs';
      text += ' Turnover on downs.';
    }
  }

  const ev = {
    kind,
    text,
    scored,
    time,
    team: off,
    offName: CALLS[offId].name,
    defName: CALLS[defId].name,
  };
  state.last = ev;
  logPlay(state, `${state.teams[off].abbr}: ${ev.text}`, kind);
  advanceGameClock(state, ev);
  return ev;
}

function scrimmage(state, offId, defId) {
  const rng = state.rng;
  const off = state.poss;
  const call = CALLS[offId];
  const d = DEFENSE_EFFECT[defId];
  const st = state.stats[off];
  let time = rng.i(18, 34);
  let yards;
  let kind;
  let text;

  st.plays++;

  if (call.run) {
    yards = clamp(Math.round(gauss(rng, call.mean + d.run, call.sd)), -4, 80);
    if (rng.b(0.012 + d.fumble) && rng.b(0.5)) {
      return turnover(state, `${call.name}: fumble, lost to the defense.`, 0, rng.i(10, 20));
    }
    kind = 'rush';
    text = `${call.name}: ${yardsText(yards)}.`;
    st.rushYards += yards;
  } else if (rng.b(call.sack + d.sack)) {
    yards = -rng.i(3, 9);
    kind = 'sack';
    text = `${call.name}: sacked, ${yardsText(yards)}.`;
    time = rng.i(6, 10);
  } else if (rng.b(call.int + d.int)) {
    return turnover(state, `${call.name}: intercepted!`, rng.i(0, 8), rng.i(12, 20));
  } else if (rng.b(clamp(call.comp + d.comp, 0.1, 0.92))) {
    yards = clamp(Math.round(gauss(rng, call.mean + d.pass + (call.deep ? d.deep : 0), call.sd)), -3, 90);
    kind = 'pass';
    text = `${call.name}: complete, ${yardsText(yards)}.`;
    st.passYards += yards;
  } else {
    yards = 0;
    kind = 'incomplete';
    text = `${call.name}: incomplete.`;
    time = rng.i(4, 7);
  }

  st.yards += yards;
  const result = advance(state, yards);

  if (result === 'td') {
    addPoints(state, off, 7);
    kickoff(state, 1 - off);
    return { kind: 'touchdown', text: `${text} Touchdown!`, scored: true, time };
  }
  if (result === 'first') {
    st.firstDowns++;
    text += ' First down.';
  } else if (result === 'downs') {
    text += ' Turnover on downs.';
    kind = 'downs';
  }
  return { kind, text, scored: false, time };
}

/** Move the ball by yards, then work out the down. */
function advance(state, yards) {
  const spot = state.spot - yards;
  if (spot <= 0) return 'td';
  state.spot = Math.min(99, spot);
  if (yards >= state.toGo) {
    state.down = 1;
    state.toGo = Math.min(10, state.spot);
    return 'first';
  }
  state.down++;
  state.toGo -= yards;
  if (state.down > 4) {
    changePossession(state, 100 - state.spot);
    return 'downs';
  }
  return 'next';
}

function turnover(state, text, ret, time) {
  state.stats[state.poss].turnovers++;
  changePossession(state, 100 - state.spot - ret);
  return { kind: 'turnover', text, scored: false, time };
}

function punt(state) {
  const rng = state.rng;
  const dist = rng.i(38, 52);
  const landing = state.spot - dist;
  let spot;
  let text;
  if (landing <= 0) {
    spot = 80;
    text = 'Punt into the end zone, touchback.';
  } else {
    const ret = rng.i(0, 10);
    spot = 100 - landing - ret;
    text = `Punt of ${dist} yards, ${ret ? `returned ${ret} yards` : 'no return'}.`;
  }
  changePossession(state, spot);
  return { kind: 'punt', text, scored: false, time: rng.i(6, 9) };
}

function fieldGoal(state) {
  const rng = state.rng;
  const off = state.poss;
  const dist = state.spot + 17;
  const time = rng.i(6, 9);
  state.stats[off].plays++;
  if (rng.b(fgChance(dist))) {
    addPoints(state, off, 3);
    kickoff(state, 1 - off);
    return { kind: 'fg', text: `Field goal good from ${dist} yards.`, scored: true, time };
  }
  changePossession(state, 100 - state.spot);
  return { kind: 'miss', text: `Field goal missed from ${dist} yards.`, scored: false, time };
}

/* ---------- possession and clock ---------- */

function addPoints(state, team, pts) {
  state.score[team] += pts;
  state.lineScore[team][Math.min(state.quarter - 1, 4)] += pts;
}

function resetDown(state) {
  state.down = 1;
  state.toGo = Math.min(10, state.spot);
}

function kickoff(state, receiver) {
  state.poss = receiver;
  state.spot = 100 - state.rng.i(18, 32);
  resetDown(state);
}

function changePossession(state, spot) {
  state.poss = 1 - state.poss;
  state.spot = clamp(Math.round(spot), 1, 99);
  resetDown(state);
}

function endQuarter(state) {
  if (state.quarter === 4) {
    if (state.score[0] === state.score[1]) {
      state.overtime = true;
      state.quarter = 5;
      state.clock = 0;
      logPlay(state, 'Overtime: sudden death, first score wins.', 'info');
      kickoff(state, state.rng.i(0, 1));
    } else {
      state.over = true;
      logPlay(state, `Final: ${state.teams[0].abbr} ${state.score[0]}, ${state.teams[1].abbr} ${state.score[1]}.`, 'info');
    }
    return;
  }
  if (state.quarter === 2) {
    state.quarter = 3;
    state.clock = QUARTER_SECONDS;
    logPlay(state, 'Halftime. The second half starts with a kickoff.', 'info');
    kickoff(state, state.openingKicker);
    return;
  }
  state.quarter++;
  state.clock = QUARTER_SECONDS;
  logPlay(state, `Start of Q${state.quarter}.`, 'info');
}
