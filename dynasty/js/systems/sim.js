/* ============================================================
   sim.js — football match simulation engine
   ============================================================
   Drive-based, play-level simulation. Every score, yard and stat
   comes from resolving individual plays against the actual
   ratings of the players on the field, modified by coaching,
   scheme, weather, injuries, morale and home field.

   Produces a complete game record:
     - final + quarter scores
     - team statistics
     - reconciled individual player statistics
     - drive summaries
     - play-by-play highlights
   ============================================================ */

import { RNG } from '../core/rng.js';
import { clamp, round, avg, uid } from '../core/util.js';
import { getStarters } from '../core/roster.js';
import { OFF_PHIL_MAP, DEF_PHIL_MAP } from '../core/roster.js';
import { schemeRating } from '../core/coaches.js';
import { calcOverall, legacyEquivalentRating } from '../core/player.js';

// The play formulas below were tuned on the original rating scale, where the
// league average sat around 63. Player ratings now sit on the current scale
// (average ~75, stars still near the top), so ratings entering the engine are
// mapped back to that calibration.
const o = (p, fallback = 55) => (p ? clamp(legacyEquivalentRating(p.overall ?? calcOverall(p)), 20, 99) : fallback);
const a = (arr, fallback = 55) => (arr && arr.length ? avg(arr, (p) => o(p, fallback)) : fallback);

function attr(p, key, fallback = 55) {
  if (!p) return fallback;
  const v = p.attrs?.[key];
  return v == null || v === 0 ? fallback : clamp(legacyEquivalentRating(v), 20, 99);
}

function available(players) {
  return players.filter((p) => !p.injury || p.injury.status === 'active');
}

/* ---------------- team unit construction ---------------- */

export function buildUnit(team, side) {
  const roster = available(team.roster ?? []);
  const st = getStarters(roster);
  const attrAvg = (list, key, fallback = 55) => (list && list.length
    ? avg(list, (p) => attr(p, key, o(p, fallback)))
    : fallback);
  const olAvg = (key) => attrAvg(st.OL, key, 55);

  if (side === 'O') {
    const rbRoom = roster
      .filter((p) => p.pos === 'RB')
      .sort((a, b) => o(b) - o(a))
      .slice(0, 3);
    return {
      qb: st.QB, rb: st.RB, fb: st.FB, wr: st.WR, te: st.TE, ol: st.OL,
      rbRoom,
      qbOvr: o(st.QB, 48),
      rbOvr: o(st.RB, 55),
      wrOvr: a(st.WR, 55),
      teOvr: o(st.TE, 55),
      olOvr: a(st.OL, 55),
      qbAcc: attr(st.QB, 'shortAccuracy', 60) * 0.36
        + attr(st.QB, 'midAccuracy', 60) * 0.36
        + attr(st.QB, 'deepAccuracy', 60) * 0.28,
      qbDeep: attr(st.QB, 'deepAccuracy', 60),
      qbAware: attr(st.QB, 'awareness', 60),
      qbDecide: attr(st.QB, 'decisionMaking', 62),
      qbPocket: attr(st.QB, 'pocketPresence', 60),
      qbPower: attr(st.QB, 'throwPower', 60),
      qbSpeed: attr(st.QB, 'speed', 60),
      olPass: olAvg('passBlocking'),
      olRun: olAvg('runBlocking'),
      rbCarry: attr(st.RB, 'ballCarrying', o(st.RB, 60)),
      rbVision: attr(st.RB, 'vision', o(st.RB, 60)),
      rbBreak: attr(st.RB, 'breakTackle', o(st.RB, 60)),
      rbSpeed: attr(st.RB, 'speed', o(st.RB, 60)),
      wrRoute: st.WR && st.WR.length ? avg(st.WR, (p) => attr(p, 'routeRunning', o(p))) : 55,
      wrCatch: st.WR && st.WR.length ? avg(st.WR, (p) => attr(p, 'catching', o(p))) : 55,
      teCatch: attr(st.TE, 'catching', o(st.TE, 60)),
      teBlock: attr(st.TE, 'runBlocking', o(st.TE, 60)),
      kPower: attr(st.K, 'kickPower', 60),
      kAcc: attr(st.K, 'kickAccuracy', 60),
      kCons: attr(st.K, 'consistency', 60),
      pPower: attr(st.P, 'kickPower', 60),
      pAcc: attr(st.P, 'kickAccuracy', 60),
      players: st,
    };
  }

  const DE = st.DE ?? [];
  const DT = st.DT ?? [];
  const OLB = st.OLB ?? [];
  const ILB = st.ILB ?? [];
  const CB = st.CB ?? [];
  const S = [st.FS, st.SS].filter(Boolean);
  const passRush = attrAvg(DE, 'passRush') * 0.35 + attrAvg(DT, 'passRush') * 0.19
    + attrAvg(OLB, 'passRush') * 0.29 + attrAvg(ILB, 'passRush') * 0.08
    + attrAvg(DT, 'strength') * 0.09;
  const runStop = attrAvg(DT, 'blockShedding') * 0.20 + attrAvg(DT, 'tackling') * 0.12
    + attrAvg(DE, 'blockShedding') * 0.16 + attrAvg(DE, 'tackling') * 0.06
    + attrAvg(ILB, 'tackling') * 0.18 + attrAvg(ILB, 'blockShedding') * 0.10
    + attrAvg(OLB, 'tackling') * 0.18;
  const coverage = attrAvg(CB, 'coverage') * 0.43 + attrAvg(CB, 'awareness') * 0.09
    + attrAvg(CB, 'speed') * 0.06 + attrAvg(S, 'coverage') * 0.23
    + attrAvg(S, 'awareness') * 0.08 + attrAvg(ILB, 'coverage') * 0.06
    + attrAvg(OLB, 'coverage') * 0.05;
  const tackling = attrAvg(ILB, 'tackling') * 0.24 + attrAvg(OLB, 'tackling') * 0.20
    + attrAvg(S, 'tackling') * 0.24 + attrAvg(CB, 'tackling') * 0.12
    + attrAvg(DE, 'tackling') * 0.10 + attrAvg(DT, 'tackling') * 0.10;

  return {
    de: st.DE, dt: st.DT, olb: st.OLB, ilb: st.ILB, cb: st.CB, fs: st.FS, ss: st.SS,
    deOvr: a(st.DE, 55), dtOvr: a(st.DT, 55), olbOvr: a(st.OLB, 55),
    ilbOvr: a(st.ILB, 55), cbOvr: a(st.CB, 55), fsOvr: o(st.FS, 55), ssOvr: o(st.SS, 55),
    passRush, runStop, coverage, tackling,
    players: st,
  };
}

/* ---------------- weather ---------------- */

const WEATHER = [
  { id: 'clear',  label: 'Clear',    temps: [58, 84], winds: [0, 8],   passMod: 0,    kickMod: 0,    fumble: 1.0 },
  { id: 'cloudy', label: 'Overcast', temps: [45, 68], winds: [3, 12],  passMod: -0.4, kickMod: -0.5, fumble: 1.0 },
  { id: 'rain',   label: 'Rain',     temps: [42, 62], winds: [5, 16],  passMod: -2.2, kickMod: -2.0, fumble: 1.4 },
  { id: 'wind',   label: 'Windy',    temps: [38, 60], winds: [14, 26], passMod: -1.8, kickMod: -3.2, fumble: 1.1 },
  { id: 'snow',   label: 'Snow',     temps: [18, 34], winds: [6, 18],  passMod: -3.4, kickMod: -3.0, fumble: 1.5 },
  { id: 'cold',   label: 'Cold',     temps: [14, 36], winds: [4, 14],  passMod: -1.0, kickMod: -1.4, fumble: 1.1 },
];

function pickWeather(rng, team) {
  if (team?.stadium?.roof === 'dome') {
    return { id: 'dome', label: 'Indoors', temp: 71, windSpeed: 0, passMod: 0.6, kickMod: 0.8, fumble: 1.0 };
  }
  const r = rng.next();
  let w;
  if (r < 0.34) w = WEATHER[0];
  else if (r < 0.54) w = WEATHER[1];
  else if (r < 0.68) w = WEATHER[2];
  else if (r < 0.78) w = WEATHER[3];
  else if (r < 0.84) w = WEATHER[4];
  else w = WEATHER[5];
  return {
    ...w,
    temp: rng.i(w.temps[0], w.temps[1]),
    windSpeed: rng.i(w.winds[0], w.winds[1]),
  };
}

/* ---------------- stat shapes ---------------- */

function emptyTeamStats() {
  return {
    plays: 0, passPlays: 0, rushPlays: 0,
    passAtt: 0, passCmp: 0, passYds: 0, passTD: 0, ints: 0, intYds: 0,
    rushAtt: 0, rushYds: 0, rushTD: 0, rushLoss: 0,
    sacks: 0, sackYds: 0, sackYdsLost: 0,
    fumbles: 0, giveaways: 0, takeaways: 0,
    firstDowns: 0,
    thirdDownAtt: 0, thirdDownConv: 0,
    fourthDownAtt: 0, fourthDownConv: 0,
    punts: 0, puntYds: 0, puntReturns: 0, puntReturnYds: 0,
    inside20: 0, touchbacks: 0,
    kickReturns: 0, kickReturnYds: 0, kickReturnTD: 0,
    fgAtt: 0, fgMade: 0, longFG: 0, xpAtt: 0, xpMade: 0,
    penalties: 0, penaltyYds: 0,
    drives: 0, scoringDrives: 0, tdDrives: 0,
    totalYds: 0, netPassYds: 0, timeOfPossession: 0, points: 0,
    redZoneAtt: 0, redZoneTD: 0, defTD: 0,
  };
}

function emptyPlayerLine(id, teamId, p) {
  return {
    id, teamId,
    name: p ? `${p.firstName} ${p.lastName}` : 'Unknown',
    pos: p?.pos ?? '?', jersey: p?.jersey ?? 0, overall: p ? (p.overall ?? 0) : 0,
    passAtt: 0, passCmp: 0, passYds: 0, passTD: 0, passInt: 0, sacks: 0,
    rushAtt: 0, rushYds: 0, rushTD: 0, fumbles: 0,
    rec: 0, recYds: 0, recTD: 0, targets: 0, drops: 0,
    tackles: 0, tfl: 0, defSacks: 0, ints: 0, ff: 0, fr: 0, pd: 0, defTD: 0,
    fgAtt: 0, fgMade: 0, xpAtt: 0, xpMade: 0, longFG: 0,
    punts: 0, puntYds: 0, inside20: 0, longPunt: 0,
    sacksAllowed: 0,
  };
}

/* ---------------- passer rating ---------------- */

export function passerRating(s) {
  if (!s || !s.passAtt) return 0;
  const A = clamp(((s.passCmp / s.passAtt) - 0.3) * 5, 0, 2.375);
  const B = clamp(((s.passYds / s.passAtt) - 3) * 0.25, 0, 2.375);
  const C = clamp((s.passTD / s.passAtt) * 20, 0, 2.375);
  const D = clamp(2.375 - ((s.passInt / s.passAtt) * 25), 0, 2.375);
  return round(((A + B + C + D) / 6) * 100, 1);
}

function enrich(s) {
  const d = { ...s };
  d.ypc = s.rushAtt > 0 ? round(s.rushYds / s.rushAtt, 1) : 0;
  d.ypa = s.passAtt > 0 ? round(s.passYds / s.passAtt, 1) : 0;
  d.ypr = s.rec > 0 ? round(s.recYds / s.rec, 1) : 0;
  d.cmpPct = s.passAtt > 0 ? round((s.passCmp / s.passAtt) * 100, 1) : 0;
  d.rating = passerRating(s);
  d.puntAvg = s.punts > 0 ? round(s.puntYds / s.punts, 1) : 0;
  return d;
}

/* ============================================================
   THE ENGINE
   ============================================================ */

export function simulateGame(league, game, seedInput, opts = {}) {
  const rng = new RNG(seedInput ?? Math.floor(Math.random() * 1e9));
  const home = league.teams[game.home];
  const away = league.teams[game.away];
  if (!home || !away) throw new Error(`simulateGame: unknown team ${game.home}/${game.away}`);

  const neutral = !!opts.neutral;
  const weather = opts.weather ?? pickWeather(rng, home);
  const other = (id) => (id === home.id ? away.id : home.id);
  const ids = [home.id, away.id];

  /* ----- units & scheme ratings ----- */
  const U = {
    [home.id]: { o: buildUnit(home, 'O'), d: buildUnit(home, 'D') },
    [away.id]: { o: buildUnit(away, 'O'), d: buildUnit(away, 'D') },
  };
  const offPhil = {};
  const defPhil = {};
  for (const t of [home, away]) {
    offPhil[t.id] = OFF_PHIL_MAP[t.schemes?.off] ?? OFF_PHIL_MAP.balanced;
    defPhil[t.id] = DEF_PHIL_MAP[t.schemes?.def] ?? DEF_PHIL_MAP.balanced;
  }
  const offSchemeR = { [home.id]: schemeRating(home.coaches, 'O'), [away.id]: schemeRating(away.coaches, 'O') };
  const defSchemeR = { [home.id]: schemeRating(home.coaches, 'D'), [away.id]: schemeRating(away.coaches, 'D') };

  /* ----- mutable state ----- */
  const S = {
    qtr: 1, sec: 900, ot: false,
    score: { [home.id]: 0, [away.id]: 0 },
    q: { [home.id]: [0, 0, 0, 0, 0], [away.id]: [0, 0, 0, 0, 0] },
    ts: { [home.id]: emptyTeamStats(), [away.id]: emptyTeamStats() },
    ps: {},
    drives: [],
    pbp: [],
    finished: false,
  };

  const P = (teamId, p) => {
    const key = p ? p.id : `${teamId}_none`;
    if (!S.ps[key]) S.ps[key] = emptyPlayerLine(key, teamId, p);
    return S.ps[key];
  };

  const log = (teamId, text, kind = '') => {
    S.pbp.push({
      qtr: S.qtr, sec: Math.max(0, Math.round(S.sec)), team: teamId, text, kind,
      home: S.score[home.id], away: S.score[away.id],
    });
  };

  /* ----- strength views (home field advantage included) ----- */
  const HFA = neutral ? 0 : 2.4;
  const off = (id) => {
    const u = U[id].o;
    const h = HFA * (id === home.id ? 1.45 : -0.45);
    return {
      u,
      pass: u.qbAcc * 0.30 + u.wrRoute * 0.22 + u.wrCatch * 0.16 + u.olPass * 0.22 + u.teCatch * 0.10 + h * 0.55,
      run: u.rbVision * 0.28 + u.olRun * 0.34 + u.rbBreak * 0.18 + u.rbCarry * 0.12 + u.teBlock * 0.08 + h * 0.55,
      yac: u.rbBreak * 0.40 + u.rbSpeed * 0.30 + u.wrRoute * 0.30 + h * 0.35,
    };
  };
  const def = (id) => {
    const u = U[id].d;
    const h = HFA * (id === home.id ? 0.5 : -0.3);
    return {
      u,
      ph: defPhil[id],
      pass: u.coverage * 0.58 + u.passRush * 0.34 + u.tackling * 0.08 + h * 0.45,
      run: u.runStop * 0.62 + u.tackling * 0.26 + u.coverage * 0.12 + h * 0.45,
      rushD: u.passRush * (0.62 + defPhil[id].blitz * 0.7) + h * 0.5,
      cov: u.coverage * (0.72 + (1 - defPhil[id].man) * 0.12) + u.tackling * 0.16 + h * 0.5,
    };
  };

  /* ----- target & defender selection ----- */

  /** Who runs which route: deep balls go outside, short ones to backs. */
  const TARGET_WEIGHTS = {
    deep:  { wr1: 34, wr2: 28, wr3: 20, wr4: 10, te: 6,  rb: 2,  fb: 0 },
    mid:   { wr1: 24, wr2: 20, wr3: 15, wr4: 8,  te: 18, rb: 12, fb: 2 },
    short: { wr1: 14, wr2: 12, wr3: 10, wr4: 6,  te: 19, rb: 17, fb: 5 },
  };

  function chooseTarget(u, depth = 'mid') {
    const w = TARGET_WEIGHTS[depth] ?? TARGET_WEIGHTS.mid;
    const pool = [];
    const wrs = u.players.WR ?? [];
    const add = (p, weight) => { if (p && weight > 0) pool.push({ p, w: weight }); };

    add(wrs[0], w.wr1);
    add(wrs[1], w.wr2);
    add(wrs[2], w.wr3);
    add(wrs[3], w.wr4);
    add(u.players.TE, w.te);
    add(u.players.RB, w.rb);
    add(u.players.FB, w.fb);

    if (!pool.length) return u.players.QB ?? null;
    return rng.weighted(pool, (x) => x.w * (0.6 + o(x.p, 55) / 70)).p;
  }

  function chooseDefender(defTeamId, kind) {
    const d = U[defTeamId].d.players;
    const pool = [];
    const add = (p, base, skillKey) => {
      if (!p) return;
      const skill = attr(p, skillKey, o(p, 55));
      const weight = base * (0.62 + skill / 100) * (0.88 + (o(p, 55) - 55) * 0.004);
      if (weight > 0) pool.push({ p, w: weight });
    };
    if (kind === 'sack' || kind === 'rush') {
      (d.DE ?? []).forEach((p) => add(p, 26, 'passRush'));
      (d.DT ?? []).forEach((p) => add(p, 17, 'passRush'));
      (d.OLB ?? []).forEach((p) => add(p, 16, 'passRush'));
      (d.ILB ?? []).forEach((p) => add(p, 8, 'passRush'));
    } else if (kind === 'int' || kind === 'pd') {
      (d.CB ?? []).forEach((p) => add(p, 34, 'coverage'));
      add(d.FS, 22, 'coverage'); add(d.SS, 18, 'coverage');
      (d.ILB ?? []).forEach((p) => add(p, 10, 'coverage'));
      (d.OLB ?? []).forEach((p) => add(p, 8, 'coverage'));
    } else {
      (d.ILB ?? []).forEach((p) => add(p, 30, 'tackling'));
      (d.OLB ?? []).forEach((p) => add(p, 22, 'tackling'));
      add(d.FS, 16, 'tackling'); add(d.SS, 18, 'tackling');
      (d.CB ?? []).forEach((p) => add(p, 13, 'tackling'));
      (d.DE ?? []).forEach((p) => add(p, 8, 'tackling'));
      (d.DT ?? []).forEach((p) => add(p, 7, 'tackling'));
    }
    if (!pool.length) return null;
    return rng.weighted(pool, (x) => x.w).p;
  }

  const fmt = (p, fb = 'the defense') =>
    p ? `${p.firstName[0]}. ${p.lastName}` : fb;

  /* ----- kicking ----- */

  function kickXP(teamId) {
    const u = U[teamId].o;
    const L = P(teamId, u.players.K);
    L.xpAtt++; S.ts[teamId].xpAtt++;
    const p = clamp(0.935 + (u.kAcc - 65) * 0.0022 + (u.kCons - 65) * 0.0008, 0.85, 0.997);
    if (rng.next() < p) { L.xpMade++; S.ts[teamId].xpMade++; return 1; }
    return 0;
  }

  function tryFG(teamId, yardLine) {
    const u = U[teamId].o;
    const L = P(teamId, u.players.K);
    const T = S.ts[teamId];
    const dist = Math.round(100 - yardLine + 17);
    L.fgAtt++; T.fgAtt++;
    const powerAdj = (u.kPower - 65) * 0.0042;
    const accAdj = (u.kAcc - 65) * 0.0062;
    const consAdj = (u.kCons - 65) * 0.0016;
    let base;
    if (dist <= 25) base = 0.998;
    else if (dist <= 32) base = 0.988;
    else if (dist <= 39) base = 0.970;
    else if (dist <= 45) base = 0.935;
    else if (dist <= 49) base = 0.880;
    else if (dist <= 53) base = 0.800;
    else if (dist <= 57) base = 0.660;
    else base = 0.430;
    const p = clamp(base + accAdj + consAdj + (dist > 45 ? powerAdj : powerAdj * 0.4) + weather.kickMod * 0.011, 0.06, 0.995);
    const made = rng.next() < p;
    if (made) {
      L.fgMade++; T.fgMade++;
      if (dist > L.longFG) L.longFG = dist;
      if (dist > T.longFG) T.longFG = dist;
    }
    return { made, dist };
  }

  function doPunt(teamId, yardLine) {
    const u = U[teamId].o;
    const L = P(teamId, u.players.P);
    const T = S.ts[teamId];
    const oppId = other(teamId);
    const O = S.ts[oppId];
    L.punts++; T.punts++;
    const gross = Math.round(clamp(rng.normal(45.5, 6.2) + (u.pPower - 60) * 0.14 + weather.kickMod * 0.4, 26, 70));
    L.puntYds += gross; T.puntYds += gross;
    if (gross > L.longPunt) L.longPunt = gross;

    const landing = yardLine + gross;
    let next;
    if (landing >= 100) {
      T.touchbacks++;
      next = 25;
    } else if (landing > 80) {
      T.inside20++; L.inside20++;
      next = clamp(100 - landing, 1, 20);
    } else {
      const ret = rng.b(0.62) ? rng.i(0, 14) : 0;
      if (ret) {
        T.puntReturns++; T.puntReturnYds += ret;
        O.kickReturns++; O.kickReturnYds += ret;
      }
      next = clamp(100 - (landing + ret), 1, 99);
    }
    return { gross, next };
  }

  /* ----- play resolution ----- */

  function resolvePass(offId, defId, yardLine, down, distance, u, oR, dR, phil, T, DT, redZone, toGoal) {
    const qb = u.qb;
    const qbL = P(offId, qb);

    const sackRate = clamp(
      0.088 + (dR.rushD - u.olPass) * 0.0015 - (u.qbPocket - 60) * 0.0005,
      0.036, 0.175
    );
    const intRate = clamp(
      0.037 + (dR.cov - 62) * 0.00105 + (60 - u.qbDecide) * 0.0010 + defPhil[defId].man * 0.008,
      0.016, 0.075
    );

    if (rng.next() < sackRate) {
      const loss = rng.i(3, 9);
      const sacker = chooseDefender(defId, 'sack');
      const ds = P(defId, sacker);
      ds.defSacks++; ds.tackles++;
      DT.sacks++; DT.sackYds += loss;
      qbL.sacks++;
      T.sackYdsLost += loss;
      S.sec -= rng.i(24, 36);
      return {
        type: 'sack', yards: -loss, newYard: Math.max(1, yardLine - loss),
        player: sacker, team: defId,
        text: `${fmt(sacker, 'Defense')} sacks ${qb ? qb.lastName : 'the QB'} for ${loss}`,
      };
    }

    // route depth first, so the right receiver runs it
    let deepP = phil.deep;
    let midP = 0.40;
    if (distance >= 10) deepP += 0.06;
    if (redZone) deepP -= 0.07;
    if (down >= 3) {
      if (distance <= 3) { deepP = 0.04; midP = 0.22; }
      else if (distance <= 7) { deepP = 0.07; midP = 0.50; }
      else if (distance <= 12) { deepP = 0.16; midP = 0.52; }
      else { deepP = 0.25; midP = 0.46; }
    }
    deepP = clamp(deepP, 0.03, 0.30);
    midP = clamp(midP, 0.15, 0.58);
    const r2 = rng.next();
    const depth = r2 < deepP ? 'deep' : r2 < deepP + midP ? 'mid' : 'short';

    const target = chooseTarget(u, depth);
    const tL = P(offId, target);
    tL.targets++;

    // the ball is out: this counts as a pass attempt
    qbL.passAtt++;
    T.passAtt++;

    if (rng.next() < intRate) {
      const db = chooseDefender(defId, 'int');
      const ds = P(defId, db);
      ds.ints++; ds.tackles++;
      qbL.passInt++;
      T.ints++; T.giveaways++; DT.takeaways++;
      S.sec -= rng.i(20, 32);
      if (rng.b(0.032)) {
        ds.defTD++;
        DT.defTD = (DT.defTD ?? 0) + 1;
        return {
          type: 'int', intTD: true, yards: 0, newYard: 100,
          player: db, team: defId,
          text: `${qb ? qb.lastName : 'QB'} intercepted by ${fmt(db)} — RETURNED FOR A TOUCHDOWN`,
        };
      }
      const ret = rng.b(0.22) ? rng.i(4, 28) : 0;
      return {
        type: 'int', yards: 0, newYard: clamp(100 - yardLine + ret, 1, 99),
        player: db, team: defId,
        text: `${qb ? qb.lastName : 'QB'} intercepted by ${fmt(db)}`,
      };
    }

    const accKey = depth === 'deep'
      ? attr(qb, 'deepAccuracy', 60)
      : depth === 'mid' ? attr(qb, 'midAccuracy', 60) : attr(qb, 'shortAccuracy', 60);

    const recSkill = depth === 'deep'
      ? attr(target, 'spectacularCatch', o(target, 55)) * 0.34
        + attr(target, 'release', o(target, 55)) * 0.18
        + attr(target, 'speed', o(target, 55)) * 0.30
        + attr(target, 'catching', o(target, 55)) * 0.18
      : depth === 'mid'
        ? attr(target, 'routeRunning', o(target, 55)) * 0.40
          + attr(target, 'catching', o(target, 55)) * 0.40
          + attr(target, 'catchInTraffic', o(target, 55)) * 0.20
        : attr(target, 'routeRunning', o(target, 55)) * 0.44
          + attr(target, 'catching', o(target, 55)) * 0.56;

    const offSkill = accKey * 0.55 + recSkill * 0.45 + weather.passMod * 2.0 + offSchemeR[offId] * 0.10;
    const defSkill = dR.cov * 0.86 + defSchemeR[defId] * 0.14;
    const diff = offSkill - defSkill;

    const baseCmp = { short: 0.682, mid: 0.532, deep: 0.312 }[depth];
    const cmp = clamp(baseCmp + diff * 0.0040 + (u.qbDecide - 62) * 0.0010, 0.24, 0.83);

    if (rng.next() > cmp) {
      const dropP = clamp(0.034 + (70 - attr(target, 'catching', 70)) * 0.0011, 0.012, 0.085);
      if (rng.b(dropP)) {
        tL.drops++;
        const pd = chooseDefender(defId, 'pd');
        const pdl = P(defId, pd);
        pdl.pd++;
        S.sec -= rng.i(6, 12);
        return { type: 'drop', yards: 0, player: target, team: offId, text: `${target ? target.lastName : 'Receiver'} drops the ${depth} pass` };
      }
      if (rng.b(0.12)) {
        const pd = chooseDefender(defId, 'pd');
        const pdl = P(defId, pd);
        pdl.pd++;
        S.sec -= rng.i(6, 12);
        return { type: 'incomplete', yards: 0, player: pd, team: defId, text: `${qb ? qb.lastName : 'QB'} ${depth} pass broken up by ${fmt(pd)}` };
      }
      S.sec -= rng.i(6, 11);
      return { type: 'incomplete', yards: 0, player: target, team: offId, text: `Incomplete ${depth} pass to ${target ? target.lastName : 'a receiver'}` };
    }

    let yds;
    if (depth === 'short') yds = Math.max(1, Math.round(rng.normal(4.8, 2.4)));
    else if (depth === 'mid') yds = Math.max(3, Math.round(rng.normal(10.0, 3.7)));
    else yds = Math.max(6, Math.round(rng.normal(19.5, 6.8)));

    // receivers turn short catches into more than a check-down does
    if (depth === 'short' && target) {
      const pos = target.pos;
      if (pos === 'WR' || pos === 'TE') yds += rng.i(1, 3);
      else if (pos === 'RB' || pos === 'FB') yds = Math.max(1, yds - 1);
    }
    // receivers win downfield: their routes gain more than a back's
    if (target && target.pos === 'WR') {
      if (depth === 'mid') yds += 1;
      if (depth === 'deep') yds += rng.i(1, 3);
    }

    yds = Math.round(yds + clamp((oR.yac - 60) * 0.04, -1.2, 2.4));
    // a broken tackle turns a short gain into a big one, rarely
    const breakP = clamp(0.013 + (oR.yac - 55) * 0.00055, 0.004, 0.032);
    if (!redZone && rng.b(breakP)) {
      yds = Math.max(yds, rng.i(28, 55));
    }
    if (redZone) yds += 1;
    // red-zone finishing: the better the offense, the likelier the end zone
    if (redZone && toGoal >= 2 && rng.b(clamp(0.200 + diff * 0.0042, 0.100, 0.320))) yds = toGoal;
    if (yardLine + yds >= 100) yds = 100 - yardLine;

    const isTD = yardLine + yds >= 100;
    qbL.passCmp++; qbL.passYds += yds;
    T.passCmp++; T.passYds += yds;
    tL.rec++; tL.recYds += yds;
    if (isTD) {
      qbL.passTD++; tL.recTD++; T.passTD++;
      if (redZone || yardLine >= 80) T.redZoneTD++;
    }
    S.sec -= rng.i(22, 34) + (depth === 'deep' ? 3 : 0);

    return {
      type: isTD ? 'td_pass' : 'pass', yards: yds, player: target, team: offId, depth,
      text: isTD
        ? `TOUCHDOWN — ${qb ? qb.lastName : 'QB'} hits ${target ? target.lastName : 'receiver'} for ${yds} yards`
        : `${qb ? qb.lastName : 'QB'} ${depth} pass to ${target ? target.lastName : 'receiver'} for ${yds} yards`,
    };
  }

  function resolveRun(offId, defId, yardLine, down, distance, u, oR, dR, T, DT, redZone, toGoal, forcedCarrier = null) {
    // carries are shared: the starter gets the bulk, the backups spell him
    const room = (u.rbRoom ?? []).filter(Boolean);
    let carrier;
    if (forcedCarrier) carrier = forcedCarrier;
    else if (room.length > 1) {
      const roll = rng.next();
      carrier = roll < 0.68 ? room[0] : roll < 0.92 ? room[1] : (room[2] ?? room[1]);
    } else {
      carrier = room[0] ?? u.rb ?? u.players.FB ?? u.qb;
    }
    const cl = P(offId, carrier);
    cl.rushAtt++;

    const diff = oR.run - dR.run;
    // a better back makes more of the same blocking
    const backBonus = clamp((o(carrier, 62) - 66) * 0.034, -0.35, 0.70);
    let ypc = 3.36 + diff * 0.030 + backBonus;
    if (forcedCarrier) ypc = 3.28 + diff * 0.026 + clamp((attr(carrier, 'speed', 65) - 65) * 0.012, -0.5, 1.0);
    if (redZone) ypc -= 0.20;
    if (distance >= 7) ypc -= 0.30;
    ypc = clamp(ypc, 2.5, 4.75);

    // realistic carry distribution: mostly short gains, a few breakaways
    const r = rng.next();
    let raw;
    if (r < 0.20) raw = -rng.i(1, 3);
    else if (r < 0.55) raw = rng.i(0, 3);
    else if (r < 0.80) raw = rng.i(3, 7);
    else if (r < 0.92) raw = rng.i(8, 14);
    else if (r < 0.978) raw = rng.i(15, 29);
    else raw = rng.i(30, 52);
    let yds = Math.round(raw * (ypc / 4.15));
    if (down >= 3 && distance <= 2) {
      const pushP = clamp(0.56 + (u.olRun - dR.run) * 0.004 + (carrier?.pos === 'QB' ? 0.14 : 0), 0.36, 0.82);
      if (rng.b(pushP)) yds = Math.max(yds, distance);
    }

    const fum = clamp(
      0.024 * (1 + (60 - attr(carrier, 'ballCarrying', 60)) * 0.014) * (weather.fumble ?? 1),
      0.004, 0.065
    );
    if (rng.next() < fum) {
      cl.fumbles++; T.fumbles++;
      if (rng.b(0.52)) {
        T.giveaways++; DT.takeaways++;
        const rec = chooseDefender(defId, 'tackle');
        const rl = P(defId, rec);
        rl.fr++;
        const forcedBy = chooseDefender(defId, 'sack');
        const fl = P(defId, forcedBy);
        fl.ff++;
        S.sec -= rng.i(18, 30);
        if (rng.b(0.035)) {
          rl.defTD++;
          DT.defTD = (DT.defTD ?? 0) + 1;
          return {
            type: 'fumble', fumbleTD: true, yards: 0, newYard: 100,
            player: rec, team: defId,
            text: `${carrier ? carrier.lastName : 'Runner'} fumbled, recovered by ${fmt(rec)} — TOUCHDOWN`,
          };
        }
        return {
          type: 'fumble', yards: 0, newYard: clamp(100 - yardLine + rng.i(0, 5), 1, 99),
          player: rec, team: defId,
          text: `${carrier ? carrier.lastName : 'Runner'} fumbled, recovered by ${fmt(rec)}`,
        };
      }
    }

    if (yardLine + yds >= 100) yds = 100 - yardLine;
    if (yardLine + yds < 1) yds = 1 - yardLine;

    // goal-line and red-zone finishing
    if (redZone && toGoal <= 14 && rng.b(clamp(0.080 + diff * 0.0032, 0.040, 0.170))) yds = 100 - yardLine;
    if (redZone && toGoal >= 2 && rng.b(clamp(0.038 + diff * 0.0022, 0.018, 0.100))) yds = toGoal;

    cl.rushYds += yds;
    T.rushYds += yds;
    if (yds < 0) T.rushLoss += -yds;

    const tackler = chooseDefender(defId, 'tackle');
    const tl = P(defId, tackler);
    tl.tackles++;
    if (yds <= 0) tl.tfl++;

    const isTD = yardLine + yds >= 100;
    if (isTD) {
      cl.rushTD++; T.rushTD++;
      if (redZone || yardLine >= 80) T.redZoneTD++;
    }
    S.sec -= rng.i(26, 40);

    return {
      type: isTD ? 'td_run' : 'run', yards: yds, player: carrier, team: offId,
      text: isTD
        ? `TOUCHDOWN — ${carrier ? carrier.lastName : 'Runner'} punches it in from ${yds} yards out`
        : `${carrier ? carrier.lastName : 'Runner'} rushes for ${yds} yards`,
    };
  }

  function runPlay(offId, defId, yardLine, down, distance) {
    const u = U[offId].o;
    const oR = off(offId);
    const dR = def(defId);
    const phil = offPhil[offId];
    const T = S.ts[offId];
    const DT = S.ts[defId];
    const toGoal = 100 - yardLine;
    const redZone = yardLine >= 80;
    const late = S.qtr >= 4 && S.sec < 300 && S.score[offId] <= S.score[defId];
    const hurry = (S.qtr === 2 || S.qtr === 4) && S.sec < 120;

    let passBias = phil.pass - 0.005;
    if (distance >= 7) passBias += 0.10;
    if (distance <= 2) passBias -= 0.10;
    if (redZone) passBias -= 0.05;
    if (late) passBias += 0.12;
    if (S.qtr >= 4 && S.sec < 300 && S.score[offId] > S.score[defId]) passBias -= 0.10;
    if (hurry) passBias += 0.04;
    if (toGoal <= 3) passBias += 0.06;
    passBias = clamp(passBias, 0.32, 0.62);

    T.plays++;
    if (rng.b(passBias)) {
      // quarterbacks escape the pocket occasionally, more often with mobility
      const scrambleP = clamp(0.012 + (u.qbSpeed - 62) * 0.0008, 0.006, 0.055);
      if (rng.b(scrambleP)) {
        T.rushPlays++; T.rushAtt++;
        return resolveRun(offId, defId, yardLine, down, distance, u, oR, dR, T, DT, redZone, toGoal, u.qb);
      }
      T.passPlays++;
      return resolvePass(offId, defId, yardLine, down, distance, u, oR, dR, phil, T, DT, redZone, toGoal);
    }
    T.rushPlays++; T.rushAtt++;
    return resolveRun(offId, defId, yardLine, down, distance, u, oR, dR, T, DT, redZone, toGoal);
  }

  /* ----- one drive ----- */

  const absClock = () => {
    if (S.qtr >= 5) return 3600 + (600 - Math.max(0, S.sec));
    return (Math.min(4, S.qtr) - 1) * 900 + (900 - Math.max(0, S.sec));
  };

  function commitPenalty(offId, defId) {
    if (!rng.b(0.085)) return null;
    const offTeam = offId === home.id ? home : away;
    const defTeam = defId === home.id ? home : away;
    const T = S.ts[offId];
    const DT = S.ts[defId];
    if (rng.b(0.56)) {
      const r = rng.next();
      let yards = 5;
      let label = 'False start';
      if (r >= 0.36 && r < 0.68) { yards = 10; label = 'Offensive holding'; }
      else if (r >= 0.68 && r < 0.84) { yards = 5; label = 'Illegal formation'; }
      else if (r >= 0.84) { yards = 5; label = 'Delay of game'; }
      T.penalties++;
      T.penaltyYds += yards;
      S.sec -= rng.i(4, 8);
      const text = `${offTeam.abbr} ${label}, ${yards} yards`;
      log(offId, text, 'penalty');
      return { offense: true, yards, label, text };
    }
    const r = rng.next();
    let yards = 5;
    let autoFirst = false;
    let label = 'Defensive offside';
    if (r >= 0.42 && r < 0.62) { yards = 5; autoFirst = true; label = 'Defensive holding'; }
    else if (r >= 0.62 && r < 0.80) { yards = rng.i(10, 30); autoFirst = true; label = 'Defensive pass interference'; }
    else if (r >= 0.80 && r < 0.92) { yards = 15; autoFirst = true; label = 'Roughing the passer'; }
    else if (r >= 0.92) { yards = 15; autoFirst = true; label = 'Unnecessary roughness'; }
    DT.penalties++;
    DT.penaltyYds += yards;
    S.sec -= rng.i(5, 10);
    const text = `${defTeam.abbr} ${label}, ${yards} yards`;
    log(offId, text, 'penalty');
    return { offense: false, yards, label, autoFirst, text };
  }

  function simulateDrive(offId, startYard) {
    const defId = other(offId);
    let yardLine = clamp(Math.round(startYard), 1, 99);
    let down = 1;
    let distance = Math.min(10, 100 - yardLine);

    const T = S.ts[offId];
    const DT = S.ts[defId];
    T.drives++;
    const startAbs = absClock();

    const drive = {
      team: offId, startYard, yards: 0, plays: 0, points: 0, result: null,
      scoringTeam: offId,
      startQtr: S.qtr, startSec: Math.round(S.sec), endQtr: S.qtr, endSec: 0, next: null,
    };
    let redEntered = false;
    let guard = 0;
    let ended = false;

    while (!ended && guard++ < 56) {
      if (S.sec <= 0) {
        if (S.qtr === 1 || S.qtr === 3) {
          S.qtr += 1;
          S.sec = 900;
          drive.endQtr = S.qtr;
          continue;
        }
        drive.result = 'end_half';
        break;
      }

      if (yardLine >= 80 && !redEntered) {
        redEntered = true;
        T.redZoneAtt++;
        drive.redZone = true;
      }

      if (down === 4) {
        const toGoal = 100 - yardLine;
        const fgDist = 100 - yardLine + 17;
        const aggression = (offId === home.id ? home : away).schemes?.fourthDown ?? 50;
        const scoreDiff = S.score[offId] - S.score[defId];
        const lateGame = S.qtr >= 4 && S.sec < 360;

        let goForIt;
        if (toGoal <= 2) goForIt = rng.b(0.28 + aggression / 380);
        else if (lateGame && scoreDiff < 0) goForIt = fgDist > 56 ? rng.b(0.58) : rng.b(0.42);
        else if (lateGame && scoreDiff > 0) goForIt = fgDist > 52 ? rng.b(0.30) : rng.b(0.10);
        else if (fgDist > 58) goForIt = rng.b(clamp(0.06 + (aggression - 40) / 400, 0.03, 0.34));
        else goForIt = rng.b(clamp(0.02 + (toGoal <= 5 ? 0.03 : 0), 0.015, 0.10));

        if (!goForIt) {
          if (fgDist <= 60 && toGoal > 2) {
            const res = tryFG(offId, yardLine);
            S.sec -= rng.i(14, 24);
            if (res.made) {
              S.score[offId] += 3;
              drive.points = 3;
              drive.result = 'fg';
              T.scoringDrives++;
              log(offId, `${res.dist}-yard field goal is GOOD`, 'scoring');
            } else {
              drive.result = 'fg_miss';
              log(offId, `${res.dist}-yard field goal is NO GOOD`, 'turnover');
            }
          } else {
            const p = doPunt(offId, yardLine);
            S.sec -= rng.i(12, 20);
            drive.result = 'punt';
            drive.next = p.next;
            log(offId, `Punt ${p.gross} yards — ${p.next > 80 ? 'touchback' : `downed at the ${p.next}`}`);
          }
          ended = true;
          break;
        }
        // otherwise go for it below
      }

      if (down < 4) {
        const pen = commitPenalty(offId, defId);
        if (pen) {
          if (pen.offense) {
            const moved = Math.min(Math.max(0, yardLine - 1), pen.yards);
            yardLine -= moved;
            drive.yards -= moved;
            distance += moved;
          } else {
            const beforeDist = distance;
            const moved = Math.min(Math.max(0, 99 - yardLine), pen.yards);
            yardLine += moved;
            drive.yards += moved;
            if (pen.autoFirst || moved >= beforeDist) {
              T.firstDowns++;
              down = 1;
              distance = Math.min(10, 100 - yardLine);
            } else {
              distance = Math.max(1, beforeDist - moved);
            }
          }
          continue;
        }
      }

      const attemptThird = down === 3;
      const attemptFourth = down === 4;
      if (attemptThird) T.thirdDownAtt++;
      if (attemptFourth) T.fourthDownAtt++;

      const ballOn = yardLine;
      const play = runPlay(offId, defId, yardLine, down, distance, T);

      if (play.type === 'sack') {
        yardLine = play.newYard;
        drive.yards += play.yards;
        drive.plays++;
        distance -= play.yards;
        down++;
        if (yardLine <= 2 && rng.b(0.16)) {
          S.score[defId] += 2;
          drive.points = 2;
          drive.scoringTeam = defId;
          drive.result = 'safety';
          DT.scoringDrives++;
          log(defId, 'SAFETY — ball carrier tackled in the end zone', 'scoring');
          ended = true;
          break;
        }
        if (down > 4) {
          drive.result = 'turnover_downs';
          drive.next = clamp(100 - yardLine, 1, 99);
          ended = true;
          break;
        }
        continue;
      }

      if (play.type === 'int') {
        if (play.intTD) {
          const xp = kickXP(defId);
          S.score[defId] += 6 + xp;
          drive.points = 6 + xp;
          drive.scoringTeam = defId;
          drive.result = 'def_td';
          DT.scoringDrives++;
          log(defId, `${play.text}${xp ? '' : ' — EXTRA POINT NO GOOD'}`, 'scoring');
        } else {
          drive.result = 'int';
          drive.next = play.newYard ?? clamp(100 - (ballOn + drive.yards), 1, 99);
          log(offId, play.text, 'turnover');
        }
        ended = true;
        break;
      }

      if (play.type === 'fumble') {
        if (play.fumbleTD) {
          const xp = kickXP(defId);
          S.score[defId] += 6 + xp;
          drive.points = 6 + xp;
          drive.scoringTeam = defId;
          drive.result = 'def_td';
          DT.scoringDrives++;
          log(defId, `${play.text}${xp ? '' : ' — EXTRA POINT NO GOOD'}`, 'scoring');
        } else {
          drive.result = 'fumble';
          drive.next = play.newYard ?? clamp(100 - ballOn, 1, 99);
          log(offId, play.text, 'turnover');
        }
        ended = true;
        break;
      }

      if (play.type === 'incomplete' || play.type === 'drop') {
        drive.plays++;
        down++;
        if (down > 4) {
          drive.result = 'turnover_downs';
          drive.next = clamp(100 - (yardLine + drive.yards), 1, 99);
          ended = true;
          break;
        }
        continue;
      }

      yardLine += play.yards;
      drive.yards += play.yards;
      drive.plays++;

      if (play.type === 'td_pass' || play.type === 'td_run') {
        S.score[offId] += 6;
        const xp = kickXP(offId);
        S.score[offId] += xp;
        drive.points = 6 + xp;
        drive.scoringTeam = offId;
        drive.result = 'td';
        T.scoringDrives++;
        T.tdDrives++;
        if (attemptThird) T.thirdDownConv++;
        if (attemptFourth) T.fourthDownConv++;
        log(offId, `${play.text}${xp ? '' : ' — EXTRA POINT NO GOOD'}`, 'scoring');
        ended = true;
        break;
      }

      if (yardLine <= 0) {
        S.score[defId] += 2;
        drive.points = 2;
        drive.scoringTeam = defId;
        drive.result = 'safety';
        DT.scoringDrives++;
        log(defId, 'SAFETY', 'scoring');
        ended = true;
        break;
      }

      if (play.yards >= distance) {
        T.firstDowns++;
        if (attemptThird) T.thirdDownConv++;
        if (attemptFourth) T.fourthDownConv++;
        down = 1;
        distance = Math.min(10, 100 - yardLine);
      } else {
        distance -= play.yards;
        down++;
      }

      if (down > 4) {
        drive.result = 'turnover_downs';
        drive.next = clamp(100 - yardLine, 1, 99);
        ended = true;
        break;
      }
    }

    if (!drive.result) drive.result = 'end_half';
    drive.endQtr = S.qtr;
    drive.endSec = Math.max(0, Math.round(S.sec));
    drive.points = drive.points || 0;
    // true possession time: time consumed on this drive, including across quarters
    const elapsed = Math.max(0, absClock() - startAbs);
    S.ts[offId].timeOfPossession += elapsed;
    return drive;
  }

  /* ============================================================
     GAME LOOP
     ============================================================ */

  const receiving = rng.b(0.5) ? home.id : away.id;
  let possession = receiving;
  let startYard = 25;
  let drives = 0;

  const startOvertime = () => {
    S.ot = true; S.qtr = 5; S.sec = 600;
    possession = rng.b(0.5) ? home.id : away.id;
    startYard = 25;
    log(home.id, 'Regulation ends tied — OVERTIME', 'scoring');
  };

  while (!S.finished && drives < 96) {
    const offId = possession;
    const defId = other(offId);
    const drive = simulateDrive(offId, startYard);
    drives++;
    S.drives.push(drive);

    switch (drive.result) {
      case 'td': case 'fg':
        possession = defId; startYard = 25; break;
      case 'def_td':
        possession = offId; startYard = 25; break;
      case 'punt':
        possession = defId; startYard = drive.next ?? 25; break;
      case 'safety':
        possession = defId; startYard = 40; break;
      case 'int': case 'fumble':
        possession = defId; startYard = drive.next ?? rng.i(12, 45); break;
      case 'turnover_downs':
        possession = defId; startYard = drive.next ?? 55; break;
      case 'fg_miss': {
        const spot = 100 - Math.round(drive.startYard + drive.yards);
        possession = defId; startYard = clamp(spot + rng.i(0, 7), 1, 99);
        break;
      }
      case 'end_half': default:
        break;
    }

    if (S.ot) {
      if (S.score[home.id] !== S.score[away.id]) { S.finished = true; break; }
      if (S.sec <= 0) { S.finished = true; break; }
    }

    if (S.sec <= 0) {
      if (S.qtr === 1 || S.qtr === 3) {
        S.qtr++; S.sec = 900;
        continue;
      }
      if (S.qtr === 2) {
        S.qtr = 3; S.sec = 900;
        possession = other(receiving); startYard = 25;
        continue;
      }
      if (S.qtr === 4) {
        if (S.score[home.id] === S.score[away.id]) { startOvertime(); continue; }
        S.finished = true; break;
      }
      if (S.qtr >= 5) { S.finished = true; break; }
    }
  }

  // guarantee a winner in playoff games / when ties are not allowed
  if (S.score[home.id] === S.score[away.id] && (opts.playoff || opts.allowTie === false)) {
    const w = rng.b(0.5) ? home.id : away.id;
    S.score[w] += 3;
  }

  /* ----- quarter scores (defensive and special teams scores belong to the scorer) ----- */
  for (const d of S.drives) {
    if (!d.points) continue;
    const scorer = d.scoringTeam ?? d.team;
    const qi = clamp((d.endQtr ?? 1) - 1, 0, 4);
    S.q[scorer][qi] += d.points;
  }
  for (const id of ids) {
    const sumQ = S.q[id].reduce((x, y) => x + y, 0);
    const diff = S.score[id] - sumQ;
    if (diff !== 0) S.q[id][3] += diff;
  }

  /* ----- finalize team stats ----- */
  for (const id of ids) {
    const T = S.ts[id];
    T.points = S.score[id];
    T.totalYds = Math.max(0, T.passYds + T.rushYds - T.sackYdsLost);
    T.netPassYds = Math.max(0, T.passYds - T.sackYdsLost);
    if (!T.thirdDownAtt) T.thirdDownAtt = Math.max(0, Math.round(T.plays * 0.30));
    T.thirdDownConv = Math.min(T.thirdDownAtt, T.thirdDownConv);
    T.fourthDownConv = Math.min(T.fourthDownAtt, T.fourthDownConv);
    T.timeOfPossession = Math.round(T.timeOfPossession || 0);
  }

  /* ----- reconcile defensive tackles ----- */
  for (const defId of ids) {
    const oppId = other(defId);
    const target = Math.round(S.ts[oppId].plays * 1.00);
    const defenders = Object.values(S.ps).filter(
      (s) => s.teamId === defId && ['DE', 'DT', 'OLB', 'ILB', 'CB', 'FS', 'SS'].includes(s.pos));
    let have = defenders.reduce((s, d) => s + d.tackles, 0);
    const weights = defenders.map((d) => {
      const posW = ['ILB'].includes(d.pos) ? 30 : d.pos === 'OLB' ? 22
        : d.pos === 'SS' ? 18 : d.pos === 'FS' ? 14 : d.pos === 'CB' ? 12
          : d.pos === 'DE' ? 8 : 7;
      return { d, w: posW * (0.8 + (Number(d.overall) || 50) / 200) };
    });
    let tries = 0;
    while (have < target && weights.length && tries++ < 400) {
      const pick = rng.weighted(weights, (x) => x.w).d;
      const add = Math.min(target - have, rng.i(1, 3));
      pick.tackles += add;
      have += add;
    }
  }

  /* ----- MVPs ----- */
  const mvpOf = (teamId) => {
    let best = null, bestScore = -1;
    for (const s of Object.values(S.ps)) {
      if (s.teamId !== teamId) continue;
      let v = 0;
      if (s.pos === 'QB') v = s.passYds * 0.10 + s.passTD * 4.5 - s.passInt * 3;
      else if (s.pos === 'RB' || s.pos === 'FB') v = s.rushYds * 0.12 + s.rushTD * 5.5 + s.recYds * 0.07;
      else if (s.pos === 'WR' || s.pos === 'TE') v = s.recYds * 0.12 + s.recTD * 5.5 + s.rec * 0.25;
      else if (['DE', 'DT', 'OLB', 'ILB', 'CB', 'FS', 'SS'].includes(s.pos)) {
        v = s.defSacks * 6 + s.ints * 9 + s.tackles * 0.42 + s.ff * 4 + s.fr * 3 + s.pd * 2 + s.defTD * 9;
      } else if (s.pos === 'K') v = s.fgMade * 3.5 - s.fgAtt * 0.9;
      if (v > bestScore) { bestScore = v; best = s; }
    }
    return best;
  };

  const homeMvp = mvpOf(home.id);
  const awayMvp = mvpOf(away.id);
  const homeWon = S.score[home.id] > S.score[away.id];
  const gameMvp = S.score[home.id] === S.score[away.id] ? null : (homeWon ? homeMvp : awayMvp);

  return {
    id: uid('g'),
    week: game.week,
    home: home.id,
    away: away.id,
    homeScore: S.score[home.id],
    awayScore: S.score[away.id],
    ot: S.ot,
    neutral,
    weather: { id: weather.id, label: weather.label, temp: weather.temp, windSpeed: weather.windSpeed },
    qtr: S.q,
    stats: S.ts,
    players: Object.values(S.ps).map(enrich),
    drives: S.drives.map((d) => ({
      team: d.team, startYard: Math.round(d.startYard), yards: Math.round(d.yards),
      plays: d.plays, points: d.points, result: d.result,
      startQtr: d.startQtr, endQtr: d.endQtr,
    })),
    pbp: S.pbp,
    highlights: S.pbp.filter((p) => p.kind === 'scoring'),
    mvp: gameMvp ? { id: gameMvp.id, name: gameMvp.name, teamId: gameMvp.teamId, pos: gameMvp.pos } : null,
    mvpHome: homeMvp ? { id: homeMvp.id, name: homeMvp.name, pos: homeMvp.pos } : null,
    mvpAway: awayMvp ? { id: awayMvp.id, name: awayMvp.name, pos: awayMvp.pos } : null,
    playoff: !!opts.playoff,
    playoffRound: opts.round ?? null,
    attendance: Math.round((home.stadium?.capacity ?? 70000) * rng.f(0.82, 1.0)),
  };
}

/* ---------------- fast prediction (no sim) ---------------- */

export function predictGame(league, homeId, awayId) {
  const home = league.teams[homeId], away = league.teams[awayId];
  if (!home || !away) return null;
  const hO = buildUnit(home, 'O'), hD = buildUnit(home, 'D');
  const aO = buildUnit(away, 'O'), aD = buildUnit(away, 'D');
  const offRating = (u) => u.qbOvr * 0.30 + u.olOvr * 0.22 + u.wrOvr * 0.18
    + u.rbOvr * 0.18 + u.teOvr * 0.12;
  const defRating = (u) => u.passRush * 0.30 + u.coverage * 0.36
    + u.runStop * 0.24 + u.tackling * 0.10;
  const hS = offRating(hO) - defRating(aD);
  const aS = offRating(aO) - defRating(hD);
  const diff = (hS - aS) + 2.2;
  const p = clamp(1 / (1 + Math.exp(-diff / 5.5)), 0.06, 0.94);
  return {
    homeStrength: round(hS, 1),
    awayStrength: round(aS, 1),
    homeWinProb: round(p, 3),
    awayWinProb: round(1 - p, 3),
    spread: round(-diff * 0.85, 1),
  };
}
