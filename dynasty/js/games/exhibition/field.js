/* ============================================================
   field.js — the pixel-art live field of the exhibition game
   ============================================================

   Eleven sprite players a side on a landscape field, drawn at a
   coarse internal resolution so every sprite pixel is a chunky
   screen pixel.

   Controls, Retro Bowl style, both thumbs at once:
     * Left thumb — a floating joystick on the bottom left of the
       screen. It moves whoever you control: the quarterback in the
       pocket, the ball carrier, or your defender.
     * Right thumb — on offense, press anywhere else and drag to
       draw the passing arc; let go and the ball is thrown. On
       defense, tap a defender to take him over.

   Blocking is a rail, not a shoving match: a blocked rusher is
   pinned to his blocker and cannot drive himself anywhere. He only
   reaches the quarterback once he has won his matchup, which builds
   pressure on a rating-based timer and then breaks the block. So a
   held line means no free run, ever.

   A tackle happens on contact: the first defender to touch the
   ball carrier rolls to bring him down, once per play. Miss it and
   he is stunned, and the carrier is past him.

   Coordinates are yards. x runs across the field from 0 (top
   sideline) to FIELD_W (bottom sideline). y is the engine's spot:
   the goal line the offense attacks is y = 0, its own is y = 100.
   The offense drives to the right of the screen.
   ============================================================ */

import { CALLS, yardsText } from './engine.js';
import { STAR_MAP, DISPLAY_OVERRIDES, normName, showFirstName } from '../../data/nflstars.js';

export const FIELD_W = 53.3;
const CENTER_X = FIELD_W / 2;
const MARGIN = 1.5;
const FIELD_LO = -10;              // the far end zone
const FIELD_HI = 110;              // its own end zone
const END = 10;                    // end zone depth
const MAX_PLAY_TIME = 10;
const PIXEL = 2;                   // CSS pixels per logical pixel
const MIN_VIEW_LEN = 30;           // yards of the field visible along its length

/* Speeds in yards per second. */
const SPEED = { QB: 6.4, RB: 7.8, WR: 8.4, TE: 6.8, OL: 5.2, DL: 6.4, LB: 6.9, CB: 8.2, S: 7.7 };

/* Contact. */
const SEP_RADIUS = 0.95;
const SACK_RADIUS = 1.3;
const CATCH_RADIUS = 2.0;
const PICK_RADIUS = 3.8;
const JOY_R = 13;

/* Blocking. */
const HOLD_GAP = 1.0;              // blocker to rusher, when the block is locked
const LOCK_RADIUS = 2.9;           // close enough to lock a block up
const POCKET_GAP = 3.0;             // rushers hold this far in front of the quarterback

const OFFENSE_FORMATION = [
  ['OL', -4, 0.6], ['OL', -2, 0.6], ['OL', 0, 0.6], ['OL', 2, 0.6], ['OL', 4, 0.6],
  ['QB', 0, 4.2], ['RB', -1.5, 6.4], ['TE', 7, 0.6],
  ['WR', -17, 0.6], ['WR', 17, 0.6], ['WR', 10, 0.6],
];
const DEFENSE_FORMATION = [
  ['DL', -3, -1.2], ['DL', -1, -1.2], ['DL', 1, -1.2], ['DL', 3, -1.2],
  ['LB', -4, -4.6], ['LB', 0, -5.2], ['LB', 4, -4.6],
  ['CB', -17, -1.5], ['CB', 17, -1.5],
  ['S', -9, -11], ['S', 9, -11],
];

const ROLE_OF = {
  QB: 'QB', RB: 'RB', FB: 'RB', WR: 'WR', TE: 'TE',
  T: 'OL', G: 'OL', C: 'OL', OL: 'OL', OT: 'OL', OG: 'OL',
  DE: 'DL', DT: 'DL', NT: 'DL', DL: 'DL',
  LB: 'LB', ILB: 'LB', OLB: 'LB',
  CB: 'CB', DB: 'CB', S: 'S', SS: 'S', FS: 'S',
};
const ELIGIBLE = ['WR', 'TE', 'RB'];
const FORMATION_RNG = { f: () => 0.5, i: lo => lo, pick: a => a[0] };

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const clampSpot = v => clamp(Math.round(v), 1, 99);
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

function rgbOf(hex) {
  if (!/^#[0-9a-fA-F]{6}$/.test(hex)) return [0, 0, 0];
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function withAlpha(hex, a) {
  const [r, g, b] = rgbOf(hex);
  return `rgba(${r},${g},${b},${a})`;
}

function numberColor(hex) {
  const [r, g, b] = rgbOf(hex);
  return 0.299 * r + 0.587 * g + 0.114 * b > 150 ? '#111827' : '#ffffff';
}

function shade(hex, t = 0.35) {
  const [r, g, b] = rgbOf(hex);
  const m = v => Math.round(v + (255 - v) * t);
  return `rgb(${m(r)},${m(g)},${m(b)})`;
}

function hash(s) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}

/* 3x5 pixel font, for jersey and yard numbers. */
const DIGITS = {
  0: ['111', '101', '101', '101', '111'],
  1: ['010', '110', '010', '010', '111'],
  2: ['111', '001', '111', '100', '111'],
  3: ['111', '001', '111', '001', '111'],
  4: ['101', '101', '111', '001', '001'],
  5: ['111', '100', '111', '001', '111'],
  6: ['111', '100', '111', '101', '111'],
  7: ['111', '001', '010', '010', '010'],
  8: ['111', '101', '111', '101', '111'],
  9: ['111', '101', '111', '001', '111'],
};

/* ---------- player sprites ----------
   One 14x22 pixel-art figure per team colour, number, running frame
   and facing, built once and stamped with smoothing off. */
const SPR_W = 14;
const SPR_H = 22;
const spriteCache = new Map();

function playerSprite(prim, acc, num, frame, face) {
  const key = `${prim}|${acc}|${num}|${frame}|${face}`;
  let c = spriteCache.get(key);
  if (c) return c;
  if (spriteCache.size > 900) spriteCache.clear();

  c = document.createElement('canvas');
  c.width = SPR_W;
  c.height = SPR_H;
  const g = c.getContext('2d');
  if (face < 0) { g.translate(SPR_W, 0); g.scale(-1, 1); }

  const R = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
  const dark = '#080c14';
  const steel = '#dbe3ee';
  const boot = '#151b26';

  // helmet shell
  R(4, 0, 6, 1, dark);
  R(3, 1, 8, 5, dark);
  R(4, 1, 6, 4, prim);
  R(4, 1, 3, 1, shade(prim, 0.45));
  R(4, 3, 6, 1, withAlpha('#0f172a', 0.35));
  // facemask / visor
  R(5, 4, 4, 1, steel);

  // shoulder pads
  R(2, 6, 10, 2, dark);
  R(3, 6, 8, 2, acc);

  // arms
  R(1, 8, 2, 5, dark);
  R(2, 8, 1, 5, acc);
  R(11, 8, 2, 5, dark);
  R(11, 8, 1, 5, acc);

  // jersey
  R(3, 7, 9, 8, dark);
  R(4, 7, 7, 8, prim);
  R(4, 7, 7, 1, shade(prim, 0.22));
  R(4, 14, 7, 1, withAlpha('#0f172a', 0.45));

  // jersey number, one 3x5 digit centred, two digits side by side
  const ink = numberColor(prim);
  const digits = String(num).slice(0, 2);
  const xs = digits.length === 2 ? [4, 8] : [5];
  digits.split('').forEach((ch, i) => {
    const bits = DIGITS[parseInt(ch, 10)] || DIGITS[0];
    bits.forEach((row, dy) => {
      [...row].forEach((bit, dx) => {
        if (bit === '1') R(xs[i] + dx, 9 + dy, 1, 1, ink);
      });
    });
  });

  // pants
  R(3, 15, 8, 3, dark);
  R(4, 15, 6, 3, steel);

  // legs, swung by the running frame
  const f = Number.isFinite(frame) ? (((Math.round(frame) % 4) + 4) % 4) : 1;
  const swing = [[-1, 1], [0, 0], [1, -1], [0, 0]][f];
  const legs = [[3 + swing[0], 18], [9 - swing[0], 18]];
  for (const [lx, ly] of legs) {
    R(lx, ly, 2, 3, steel);
    R(lx, ly + 3, 2, 1, boot);
  }

  spriteCache.set(key, c);
  return c;
}

/* ---------- the roster ---------- */

function parseCsvLine(line) {
  const out = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quoted) {
      if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') quoted = false;
      else cur += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { out.push(cur); cur = ''; }
    else cur += c;
  }
  out.push(cur);
  return out;
}

export async function loadRosters(url = 'assets/data/roster_2025.csv') {
  try {
    const res = await fetch(url);
    if (!res.ok) return {};
    const lines = (await res.text()).split(/\r?\n/).filter(Boolean);
    const head = parseCsvLine(lines[0]);
    const iTeam = head.indexOf('team');
    const iPos = head.indexOf('position');
    const iNum = head.indexOf('jersey_number');
    const iFull = head.indexOf('full_name');
    const iFirst = head.indexOf('first_name');
    const iLast = head.indexOf('last_name');
    const iWeight = head.indexOf('weight');
    const map = {};
    for (let i = 1; i < lines.length; i++) {
      const f = parseCsvLine(lines[i]);
      const role = ROLE_OF[f[iPos]];
      if (!role) continue;
      const full = f[iFull];
      const show = DISPLAY_OVERRIDES[normName(full)] || `${showFirstName(f[iFirst])} ${f[iLast]}`.trim();
      const club = map[f[iTeam]] || (map[f[iTeam]] = {});
      const list = club[role] || (club[role] = []);
      list.push({ name: show, full, num: parseInt(f[iNum], 10), weight: parseFloat(f[iWeight]) });
    }
    return map;
  } catch (e) {
    return {};
  }
}

function takePlayer(club, role, used, rng) {
  const list = (club && club[role]) || [];
  const k = used[role] || 0;
  used[role] = k + 1;
  const p = list[k];
  return {
    name: p && p.name ? p.name : `${role} ${k + 1}`,
    full: p && p.full ? p.full : '',
    num: p && Number.isFinite(p.num) ? p.num : rng.i(1, 99),
    weight: p && Number.isFinite(p.weight) ? p.weight : 240,
  };
}

function ratingsFor(role, full, show, weight) {
  const star = STAR_MAP.get(normName(full)) || STAR_MAP.get(normName(show));
  const ovr = star ? star.ovr : Math.round(56 + ((hash(show) % 1000) / 1000) * 20);
  const skill = (ovr - 65) / 120 + (weight - 250) / 800;
  const blkBase = { OL: 0.55, TE: 0.42, RB: 0.3, WR: 0.15 }[role] ?? 0.1;
  const shedBase = { DL: 0.5, LB: 0.4, CB: 0.3, S: 0.3 }[role] ?? 0.1;
  return {
    ovr,
    blk: clamp(blkBase + skill, 0.05, 1),
    shed: clamp(shedBase + skill, 0.05, 1),
    tk: clamp(0.5 + (ovr - 65) / 150, 0.2, 0.95),
  };
}

function makePlayers(state, rosters, los, rng) {
  const off = state.poss;
  const build = (formation, abbr, side) => {
    const club = rosters[abbr];
    const used = {};
    return formation.map(([role, dx, dy]) => {
      const who = takePlayer(club, role, used, rng);
      const r = ratingsFor(role, who.full, who.name, who.weight);
      return {
        role, side, name: who.name, num: who.num, r,
        x: CENTER_X + dx, y: los + dy,
        hx: CENTER_X + dx, hy: los + dy,
        speed: SPEED[role] * (0.9 + (r.ovr - 65) / 500 + rng.f(0, 0.1)),
        vx: 0, vy: 0,
        route: null, wp: 0, routed: false,
        assign: null, engaged: null, blockedBy: null,
        burst: 0, cool: 0, stun: 0, tried: false, stride: 0, frame: 1,
        face: 1, drift: 0,
      };
    });
  };
  return [
    ...build(OFFENSE_FORMATION, state.teams[off].abbr, 'O'),
    ...build(DEFENSE_FORMATION, state.teams[1 - off].abbr, 'D'),
  ];
}

/** Where a receiver is going on each pass call, as waypoints. */
function routeFor(callId, p, los) {
  if (CALLS[callId].run || !ELIGIBLE.includes(p.role)) return null;
  const side = p.x < CENTER_X ? -1 : 1;
  switch (callId) {
    case 'slant':
      return [{ x: p.x + side * 2, y: los - 2.5 }, { x: CENTER_X + side * 6, y: los - 6 }];
    case 'cross':
      return [{ x: p.x + side * 1, y: los - 5 }, { x: CENTER_X - side * 8, y: los - 11 }];
    case 'go':
      return [{ x: p.x + side * 1.5, y: los - 13 }, { x: p.x + side * 2.5, y: los - 30 }];
    default:
      return [{ x: p.x + side * 1, y: los - 3 }, { x: p.x + side * 2, y: los - 8 }];
  }
}

/* ---------- the field ---------- */

export class LiveField {
  constructor(canvas, state, rosters) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d', { alpha: false });
    this.ctx = ctx;
    ctx.imageSmoothingEnabled = false;

    this.state = state;
    this.rosters = rosters || {};
    this.rng = state.rng;
    this.players = [];
    this.pairs = [];
    this.holder = null;
    this.controlled = null;
    this.ball = { x: CENTER_X, y: state.spot, h: 0 };
    this.phase = 'idle';
    this.live = false;
    this.stopped = true;
    this.t = 0;
    this.drag = null;
    this.aim = null;
    this.onDone = null;
    this.onHint = null;
    this.raf = 0;

    this.axis = { x: 0, y: 0 };
    this.pointer = { joy: null, aim: null, tap: null };

    this.onDown = e => this.pointerDown(e);
    this.onMove = e => this.pointerMove(e);
    this.onUp = e => this.pointerUp(e);
    this.onCancel = () => this.resetInput();
    this.onResize = () => this.resize();

    canvas.addEventListener('pointerdown', this.onDown);
    canvas.addEventListener('pointermove', this.onMove);
    canvas.addEventListener('pointerup', this.onUp);
    canvas.addEventListener('pointercancel', this.onCancel);
    window.addEventListener('resize', this.onResize);

    this.resize();
    this.showFormation();
  }

  /** Fit the field to the canvas: a uniform scale both ways. */
  resize() {
    const c = this.canvas;
    this.w = Math.max(1, Math.round((c.clientWidth || 360) / PIXEL));
    this.h = Math.max(1, Math.round((c.clientHeight || 640) / PIXEL));
    c.width = this.w;
    c.height = this.h;
    this.ctx.imageSmoothingEnabled = false;

    // The whole field's width, or enough of its length to read the play.
    this.scale = Math.min(this.h / (FIELD_W + 2 * MARGIN), this.w / MIN_VIEW_LEN);
    this.viewLen = this.w / this.scale;
    this.viewWid = this.h / this.scale;
    if (this.cy == null) this.cy = this.state.spot - 8;
    if (this.cx == null) this.cx = CENTER_X;
    this.clampCamera();
    if (this.players.length) this.draw();
  }

  clampCamera() {
    if (this.viewWid >= FIELD_W + 2 * MARGIN) this.cx = CENTER_X;
    else this.cx = clamp(this.cx, this.viewWid / 2 - MARGIN, FIELD_W - this.viewWid / 2 + MARGIN);
    if (this.viewLen >= FIELD_HI - FIELD_LO) this.cy = 50;
    else this.cy = clamp(this.cy, this.viewLen / 2 + FIELD_LO, FIELD_HI - this.viewLen / 2);
  }

  showFormation() {
    const st = this.state;
    this.los = st.spot;
    this.firstAt = Math.max(0, st.spot - st.toGo);
    this.setColors();
    this.players = makePlayers(st, this.rosters, st.spot, FORMATION_RNG);
    this.holder = null;
    this.controlled = null;
    this.ball = { x: CENTER_X, y: st.spot, h: 0 };
    this.phase = 'idle';
    this.cy = clamp(st.spot - 8, FIELD_LO, FIELD_HI);
    this.clampCamera();
    this.draw();
  }

  setColors() {
    const st = this.state;
    const off = st.teams[st.poss];
    const def = st.teams[1 - st.poss];
    const defPrimary = def.primary === off.primary ? def.secondary : def.primary;
    this.colors = { O: off.primary, D: defPrimary };
    this.accent = {
      O: off.secondary === off.primary ? '#ffffff' : off.secondary,
      D: def.secondary === defPrimary ? '#ffffff' : def.secondary,
    };
  }

  play(state, offId, defId, onDone, onHint) {
    this.state = state;
    this.rng = state.rng;
    this.onDone = onDone;
    this.onHint = onHint;
    this.offId = offId;
    this.run = CALLS[offId].run === true;
    this.userOff = state.poss === 0;
    this.los = state.spot;
    this.firstAt = Math.max(0, state.spot - state.toGo);
    this.blitz = defId === 'blitz';
    this.shell = defId === 'shell';
    this.box = defId === 'box';
    this.defId = defId;
    this.setColors();
    this.players = makePlayers(state, this.rosters, state.spot, this.rng);

    this.flight = null;
    this.target = null;
    this.aim = null;
    this.caught = false;
    this.result = null;
    this.t = 0;
    this.cpuThrowAt = 1.1 + this.rng.f(0, 1.1);
    this.dropLeft = 1.8;
    this.cy = clamp(state.spot - 8, FIELD_LO, FIELD_HI);
    this.cx = CENTER_X;
    this.clampCamera();
    this.resetInput();

    const qb = this.find('O', 'QB');
    for (const p of this.players) p.route = routeFor(offId, p, this.los);
    this.assignBlocks(defId);

    if (this.run) {
      this.setCarrier(this.find('O', 'RB'));
      this.phase = 'carry';
    } else {
      this.holder = qb;
      this.phase = 'dropback';
    }
    // On defense you start with a linebacker or a safety, not a lineman who
    // is tied up in a block.
    this.controlled = this.userOff
      ? this.holder
      : (this.nearest(this.holder || this.ball, Infinity,
        p => p.side === 'D' && (p.role === 'LB' || p.role === 'S'))
        || this.nearest(this.holder || this.ball, Infinity, p => p.side === 'D'));

    this.live = true;
    this.stopped = false;
    this.last = performance.now();
    this.hintFor();

    // One frame up front, so a broken snap ends here instead of freezing the
    // screen with the play sheet hidden and nothing moving.
    try {
      this.step(1 / 60);
      this.draw();
    } catch (err) {
      this.fatal(err);
      return;
    }
    this.raf = requestAnimationFrame(ts => this.frame(ts));
  }

  /* ---------- who blocks whom ---------- */

  assignBlocks(defId) {
    const off = this.players.filter(p => p.side === 'O');
    const dls = this.players.filter(p => p.side === 'D' && p.role === 'DL');
    const lbs = this.players.filter(p => p.side === 'D' && p.role === 'LB');
    const cbs = this.players.filter(p => p.side === 'D' && p.role === 'CB');

    // How many come after the quarterback depends on the call, so a held
    // line is the norm and only a blitz leaves somebody free.
    const rushers = [...dls];
    if (this.shell) rushers.pop();
    else if (this.blitz) {
      rushers.push(...lbs.slice(0, 2));
      if (cbs.length) rushers.push(this.nearest(this.find('O', 'QB') || this.ball, Infinity,
        p => p.side === 'D' && p.role === 'CB'));
    } else if (this.box) rushers.push(...lbs.slice(0, 2));
    else if (lbs.length) rushers.push(lbs[this.rng.i(0, lbs.length - 1)]);

    // The five linemen, and the back (and the tight end on runs).
    const blockers = off.filter(p => p.role === 'OL');
    if (this.run) {
      const te = off.find(p => p.role === 'TE');
      if (te) blockers.push(te);
    } else {
      const rb = off.find(p => p.role === 'RB');
      if (rb) blockers.push(rb);
    }

    this.pairs = [];
    const free = new Set(rushers);
    for (const b of blockers) {
      let best = null;
      let bd = Infinity;
      for (const d of free) {
        const dd = dist(b, d);
        if (dd < bd) { bd = dd; best = d; }
      }
      if (!best) continue;
      free.delete(best);
      b.assign = best;
      best.edged = true;
      const edge = b.r.blk - best.r.shed;
      this.pairs.push({
        b, d: best,
        pressure: 0,
        // seconds to shed: about 3.5s on an even matchup, sooner for a
        // beaten lineman, never for a mismatch that is won.
        rate: clamp(0.29 - edge * 0.85 + this.rng.f(-0.05, 0.07), 0.02, 0.9),
        lane: clamp((best.x - CENTER_X) * 0.5, -4.5, 4.5),
        spread: (best.x - CENTER_X) >= 0 ? 1 : -1,
        phase: this.rng.f(0, 6.3),
        locked: false,
      });
    }

    // A blocker is not a receiver: he stays in to protect.
    for (const p of this.players) if (p.assign) p.route = null;
  }

  destroy() {
    this.stop();
    const c = this.canvas;
    if (!c) return;
    c.removeEventListener('pointerdown', this.onDown);
    c.removeEventListener('pointermove', this.onMove);
    c.removeEventListener('pointerup', this.onUp);
    c.removeEventListener('pointercancel', this.onCancel);
    window.removeEventListener('resize', this.onResize);
  }

  stop() {
    this.stopped = true;
    this.live = false;
    cancelAnimationFrame(this.raf);
  }

  frame(ts) {
    if (this.stopped) return;
    const dt = clamp((ts - this.last) / 1000, 0, 0.05);
    this.last = ts;
    try {
      this.step(dt);
      if (!this.stopped) this.draw();
    } catch (err) {
      this.fatal(err);
      return;
    }
    if (!this.stopped) this.raf = requestAnimationFrame(t => this.frame(t));
  }

  /**
   * Anything that throws mid-snap ends the snap instead of freezing the game:
   * the play is reported as incomplete and the message is handed back, so the
   * screen always comes back and the reason is visible.
   */
  fatal(err) {
    const msg = err && err.message ? err.message : String(err);
    const name = (this.offId && CALLS[this.offId]) ? CALLS[this.offId].name : 'Play';
    this.stop();
    const cb = this.onDone;
    this.onDone = null;
    this.say(`Field error: ${msg}`);
    if (cb) cb({ kind: 'incomplete', yards: 0, text: `${name}: incomplete.`, time: 5, fieldError: msg });
  }

  step(dt) {
    if (this.phase === 'dead') {
      this.t += dt;
      if (this.t >= this.endAt) this.notify();
      return;
    }
    this.t += dt;

    const focus = this.holder || this.ball;
    const lead = this.holder ? this.holder.vy || 0 : 0;
    // The whole width of the field fits, so the camera only runs along it.
    this.cy += ((focus.y - 6 - lead * 0.5) - this.cy) * Math.min(1, dt * 3.4);
    this.clampCamera();

    if (this.phase === 'air') this.updateFlight(dt);

    if (this.phase === 'dropback' && !this.userOff && this.t >= this.cpuThrowAt) {
      const r = this.bestOpen();
      if (r) this.throwTo(r, null, true);
    }

    for (const p of this.players) this.move(p, dt);
    this.resolveBlocks(dt);
    this.separate();

    if (this.phase === 'dead') return;
    if (this.holder) {
      this.ball.x = this.holder.x;
      this.ball.y = this.holder.y;
      this.ball.h = 0;
      this.checkCarrier(dt);
    }
    if (this.phase !== 'dead' && this.t > MAX_PLAY_TIME) this.timeUp();
  }

  move(p, dt) {
    const x0 = p.x;
    const y0 = p.y;
    if (p.burst > 0) p.burst -= dt;
    if (p.cool > 0) p.cool -= dt;
    if (p.stun > 0) p.stun -= dt;

    if (p === this.holder && this.phase !== 'air') this.moveCarrier(p, dt);
    else if (p.side === 'O') this.offenseAI(p, dt);
    else this.defenderAI(p, dt);

    p.x = clamp(p.x, -3, FIELD_W + 3);
    p.y = clamp(p.y, FIELD_LO + 1, FIELD_HI - 1);

    const mv = Math.hypot(p.x - x0, p.y - y0);
    if (mv > 0.002) {
      p.stride += mv;
      p.frame = Math.floor(p.stride / 0.9) % 4;
      if (Math.abs(p.y - y0) > 0.004) p.face = p.y > y0 ? -1 : 1;
      if (dt > 0.001) { p.vx = (p.x - x0) / dt; p.vy = (p.y - y0) / dt; }
    } else {
      p.frame = 1;
      p.vx = 0; p.vy = 0;
    }
  }

  /** The ball carrier (and the quarterback in the pocket), by the joystick. */
  moveCarrier(p, dt) {
    const mine = this.userOff && this.controlled === p;
    const a = mine ? this.axis : null;
    const mag = a ? Math.hypot(a.x, a.y) : 0;
    const steering = mag > 0.18;
    const pocket = this.phase === 'dropback' && p === this.holder;

    if (pocket) {
      if (steering) {
        p.x += a.x * p.speed * 0.95 * dt;
        p.y += a.y * p.speed * 0.95 * dt;
        this.dropLeft = 0;
      } else if (this.dropLeft > 0) {
        const s = Math.min(this.dropLeft, 3.4 * dt);
        p.y += s;
        this.dropLeft -= s;
      }
      // Stepping past the line of scrimmage makes him a runner.
      if (p.y < this.los) { this.phase = 'carry'; this.hintFor(); }
      return;
    }

    if (steering) {
      p.x += a.x * p.speed * dt;
      p.y += a.y * p.speed * dt;
      return;
    }

    if (mine) {
      p.x += p.drift * dt;
      p.y -= p.speed * 0.85 * dt;
      return;
    }

    // The CPU's carrier: downhill, cutting away from the nearest defender.
    const threat = this.nearest(p, 7, q => q.side === 'D' && !q.blockedBy);
    const away = threat ? Math.sign(p.x - threat.x) : 0;
    p.x += (p.drift + away * 0.5) * dt;
    p.y -= p.speed * 0.9 * dt;
  }

  offenseAI(p, dt) {
    if (p.assign) {
      if (p.engaged) return;                 // held: the block glue sets his spot
      this.stepToward(p, p.assign.x, p.assign.y, 1.05, dt);
      return;
    }
    if (!p.route || !p.route.length) return;
    if (p.routed) return;
    const t = p.route[Math.min(p.wp, p.route.length - 1)];
    if (dist(p, t) < 0.8) {
      if (p.wp < p.route.length - 1) p.wp++;
      else p.routed = true;
      return;
    }
    this.stepToward(p, t.x, t.y, 1, dt);
  }

  defenderAI(p, dt) {
    if (p.blockedBy) return;                  // pinned to his blocker
    if (p.stun > 0) return;                   // beaten on a missed tackle

    if (this.controlled === p) {
      const mag = Math.hypot(this.axis.x, this.axis.y);
      if (mag > 0.18) {
        p.x += this.axis.x * p.speed * dt;
        p.y += this.axis.y * p.speed * dt;
        return;
      }
    }

    const h = this.holder;
    if (this.phase === 'air') { this.stepToward(p, this.landX, this.landY, 1, dt); return; }
    let tx = this.ball.x;
    let ty = this.ball.y;
    let mul = 1;
    if (h && this.phase === 'dropback') {
      switch (p.role) {
        case 'DL': tx = h.x; ty = h.y; mul = this.blitz ? 0.98 : 0.8; break;
        case 'LB':
          tx = h.x * 0.45 + CENTER_X * 0.55; ty = this.los - 2.5;
          if (this.blitz || this.box) { tx = h.x; ty = h.y; mul = 0.92; }
          break;
        case 'CB': { const r = this.nearestReceiver(p); tx = r.x; ty = r.y - (this.shell ? 4 : 0.5); break; }
        case 'S': tx = p.hx; ty = this.los - (this.shell ? 14 : 9); break;
        default: tx = p.hx; ty = p.hy;
      }
    } else if (h) {
      tx = h.x; ty = h.y; mul = this.box && this.run ? 1.08 : 1;
    }
    if (p.burst > 0) mul *= 1.35;
    this.stepToward(p, tx, ty, mul, dt);
  }

  /* ---------- blocking: a rail with pressure ---------- */

  resolveBlocks(dt) {
    const qb = this.holder && this.phase === 'dropback' ? this.holder : null;

    for (const pair of this.pairs) {
      const { b, d } = pair;
      if (!b.assign) continue;

      if (!pair.locked) {
        this.stepToward(b, d.x, d.y, 1.05, dt);
        if (dist(b, d) < LOCK_RADIUS) {
          pair.locked = true;
          b.engaged = d;
          d.blockedBy = b;
        }
        continue;
      }

      // The blocker is glued between his man and the quarterback: his spot
      // is set every frame from the rusher's, so the pair cannot drift
      // apart and no gap can open up.
      if (this.run) {
        // Run blocking drives the man off the line and throws him sideways,
        // and the line spreads to open the hole the back is looking for.
        const drive = clamp(1 + (b.r.blk - d.r.shed) * 1.8, 0.35, 3.2);
        d.y = Math.max(-4, d.y - drive * dt);
        d.x += (pair.spread * 1.6 + Math.sin(this.t + pair.phase) * 0.4) * dt;
      } else {
        const anchorY = qb
          ? clamp(qb.y - POCKET_GAP, this.los - 1, this.los + POCKET_GAP + 1.1)
          : this.los + 1;
        const anchorX = (qb ? qb.x : b.hx) + pair.lane + Math.sin(this.t * 1.2 + pair.phase) * 1.1;
        const sp = d.speed * 0.95;
        if (d.y < anchorY) d.y = Math.min(anchorY, d.y + sp * dt);
        d.x += clamp(anchorX - d.x, -sp * 0.7 * dt, sp * 0.7 * dt);

        // Pressure builds on the matchup, and a rusher you are working with
        // the joystick gets there sooner.
        let rate = pair.rate;
        if (this.controlled === d) {
          const press = this.axis.y;                 // screen right = at the QB
          if (press > 0.2) rate *= 2.1;
        }
        pair.pressure = Math.min(1, pair.pressure + rate * dt);
      }

      d.x = clamp(d.x, -3, FIELD_W + 3);
      d.y = clamp(d.y, FIELD_LO + 1, FIELD_HI - 1);
      b.x = clamp(d.x + (pair.locked ? 0 : 0.2), -3, FIELD_W + 3);
      b.y = clamp(d.y + HOLD_GAP, FIELD_LO + 1, FIELD_HI - 1);

      if (!this.run && pair.pressure >= 1) {
        this.release(pair);
        d.burst = 0.55;
      }
    }
  }

  release(pair) {
    const { b, d } = pair;
    pair.locked = false;
    b.assign = null;
    b.engaged = null;
    b.cool = 1.4;
    d.blockedBy = null;
    pair.pressure = 0;
  }

  separate() {
    const ps = this.players;
    for (let i = 0; i < ps.length; i++) {
      for (let j = i + 1; j < ps.length; j++) {
        const a = ps[i];
        const b = ps[j];
        if (a.engaged === b || b.engaged === a) continue;   // the block itself
        const d = dist(a, b);
        if (d >= SEP_RADIUS) continue;
        const nx = d > 1e-3 ? (b.x - a.x) / d : 1;
        const ny = d > 1e-3 ? (b.y - a.y) / d : 0;
        const push = SEP_RADIUS - d;
        const aHeld = !!(a.engaged || a.blockedBy);
        const bHeld = !!(b.engaged || b.blockedBy);
        // A man in a block stays where his blocker puts him; the other body
        // is turned away from him, so nobody can walk through the pile.
        if (aHeld && bHeld) continue;
        if (aHeld) { b.x += nx * push; b.y += ny * push; }
        else if (bHeld) { a.x -= nx * push; a.y -= ny * push; }
        else {
          a.x -= nx * push * 0.5; a.y -= ny * push * 0.5;
          b.x += nx * push * 0.5; b.y += ny * push * 0.5;
        }
      }
    }
  }

  stepToward(p, tx, ty, mul, dt) {
    const dx = tx - p.x;
    const dy = ty - p.y;
    const d = Math.hypot(dx, dy);
    if (d < 0.01) return;
    const step = Math.min(d, p.speed * mul * dt);
    p.x += (dx / d) * step;
    p.y += (dy / d) * step;
  }

  /* ---------- passing ---------- */

  /** Can the right thumb draw a pass right now? */
  canAim() {
    return this.userOff && this.phase === 'dropback' && !!this.holder;
  }

  throwTo(rec, aim, cpu) {
    const qb = this.holder;
    if (!qb || !rec) return;
    const fly = 0.34 + dist(qb, rec) * 0.036;
    let lx = rec.x + (rec.vx || 0) * fly * 0.8;
    let ly = rec.y + (rec.vy || 0) * fly * 0.8;

    if (aim) {
      lx += clamp(aim.x - lx, -2.6, 2.6);
      ly += clamp(aim.y - ly, -2.6, 2.6);
    }

    // Pressure on the thrower moves the ball off the money.
    const rush = this.players.filter(p => p.side === 'D' && dist(p, qb) < 3).length;
    const err = (cpu ? 0.6 : 0.35) + rush * 0.55;
    lx += this.rng.f(-err, err);
    ly += this.rng.f(-err, err);

    this.phase = 'air';
    this.target = rec;
    this.holder = null;
    this.aim = null;
    this.pointer.aim = null;
    this.flight = {
      t: 0, dur: fly,
      sx: qb.x, sy: qb.y,
      landX: lx, landY: ly,
      height: clamp(7 + dist(qb, rec) * 1.1, 7, 34),
    };
    this.landX = lx;
    this.landY = ly;
    this.ball = { x: qb.x, y: qb.y, h: 0 };

    if (!this.userOff) {
      const near = this.nearest({ x: lx, y: ly }, Infinity, p => p.side === 'D');
      if (near) this.controlled = near;
    }
    this.hintFor();
  }

  throwAway() {
    this.finish({ kind: 'incomplete', yards: 0,
      text: `${CALLS[this.offId].name}: thrown away, incomplete.`, time: this.rng.i(4, 7) });
  }

  updateFlight(dt) {
    const f = this.flight;
    if (!f) return;
    f.t += dt;
    const k = Math.min(1, f.t / f.dur);
    this.ball.x = f.sx + (f.landX - f.sx) * k;
    this.ball.y = f.sy + (f.landY - f.sy) * k;
    this.ball.h = Math.sin(Math.PI * k) * f.height;
    if (k >= 1) this.land();
  }

  land() {
    const lx = this.landX;
    const ly = this.landY;
    const rec = this.target;
    const spot = { x: lx, y: ly };
    const defs = this.players.filter(p => p.side === 'D');
    const near = this.nearest(spot, Infinity, p => p.side === 'D');

    if (near) {
      const nd = dist(near, spot);
      if (nd < CATCH_RADIUS * 1.15 && this.rng.b(clamp(0.58 - nd * 0.2, 0.1, 0.58))) {
        this.holder = near;
        this.flight = null;
        this.finish({ kind: 'interception', turnover: true,
          spot: 100 - clampSpot(ly),
          text: `${CALLS[this.offId].name}: intercepted!`, time: this.rng.i(10, 18) });
        return;
      }
    }

    this.flight = null;
    this.ball = { x: lx, y: ly, h: 0 };
    if (!rec || dist(rec, spot) > CATCH_RADIUS) { this.incomplete(); return; }

    const press = defs.filter(p => dist(p, rec) < 2.2).length;
    const chance = press === 0 ? 0.92 : press === 1 ? 0.62 : 0.34;
    if (!this.rng.b(chance)) { this.incomplete(); return; }

    this.caught = true;
    this.phase = 'carry';
    this.setCarrier(rec);
    this.hintFor();
  }

  /* ---------- tackling ---------- */

  checkCarrier(dt) {
    const h = this.holder;
    if (!h) return;

    if (h.y <= 0) { this.gain(Math.round(this.los), 'touchdown'); return; }
    if (h.x < 0 || h.x > FIELD_W) {
      this.gain(Math.round(this.los - h.y), 'oob');
      return;
    }

    // A tackle happens on contact: the first defender to get there rolls to
    // bring him down, once per play. Miss and the carrier is past him.
    for (const d of this.players) {
      if (d.side !== 'D' || d.blockedBy || d.tried || d.stun > 0) continue;
      if (dist(d, h) > SACK_RADIUS) continue;
      d.tried = true;
      if (this.rng.b(clamp(d.r.tk, 0.25, 0.95))) { this.tackle(h, d); return; }
      d.stun = 0.55;                       // he dived and missed
    }
  }

  tackle(h, d) {
    const yards = Math.round(this.los - h.y);
    // Tackled in his own end zone: a safety, whether passer or runner.
    if (h.y >= 100) {
      this.finish({ kind: 'safety', safety: true, yards,
        text: `${CALLS[this.offId].name}: tackled by #${d.num} in his own end zone.` });
      return;
    }
    if (this.phase === 'dropback') {
      const loss = Math.min(0, yards);
      this.finish({ kind: 'sack', yards: loss,
        text: `${CALLS[this.offId].name}: sacked by #${d.num}, ${yardsText(loss)}.`,
        time: this.rng.i(6, 10) });
      return;
    }
    if (this.rng.b(0.015)) {
      this.finish({ kind: 'fumble', turnover: true, spot: 100 - clampSpot(h.y),
        text: `${CALLS[this.offId].name}: fumble, recovered by #${d.num}.`,
        time: this.rng.i(10, 18) });
      return;
    }
    this.gain(yards, 'tackle');
  }

  gain(yards, how) {
    const name = CALLS[this.offId].name;
    const prefix = this.caught ? 'complete, ' : '';
    if (how === 'touchdown') {
      this.finish({ kind: 'touchdown', yards, rush: !this.caught,
        text: `${name}: ${prefix}${yardsText(yards)}.` });
      return;
    }
    const tail = how === 'oob' ? ' out of bounds' : '';
    this.finish({ kind: this.caught ? 'pass' : 'rush', yards,
      text: `${name}: ${prefix}${yardsText(yards)}${tail}.` });
  }

  incomplete() {
    this.finish({ kind: 'incomplete', yards: 0,
      text: `${CALLS[this.offId].name}: incomplete.`, time: this.rng.i(5, 7) });
  }

  timeUp() {
    if (this.phase === 'dropback' && this.holder) {
      const yards = Math.round(this.los - this.holder.y);
      if (this.holder.y >= 100) {
        this.finish({ kind: 'safety', safety: true, yards,
          text: `${CALLS[this.offId].name}: caught in his own end zone for a safety.` });
        return;
      }
      const loss = Math.min(0, yards);
      this.finish({ kind: 'sack', yards: loss,
        text: `${CALLS[this.offId].name}: nobody open, sacked, ${yardsText(loss)}.`,
        time: this.rng.i(6, 10) });
    } else if (this.holder) {
      this.gain(Math.round(this.los - this.holder.y), 'tackle');
    } else {
      this.incomplete();
    }
  }

  finish(out) {
    if (this.phase === 'dead') return;
    this.phase = 'dead';
    this.result = out;
    this.aim = null;
    this.resetInput();
    this.endAt = this.t + 1;
    this.say('');
  }

  notify() {
    const cb = this.onDone;
    const out = this.result;
    this.stop();
    if (cb) cb(out);
  }

  /* ---------- helpers ---------- */

  setCarrier(p) {
    if (!p) return;
    this.holder = p;
    p.drift = this.run && this.offId === 'outside'
      ? this.rng.pick([-0.9, 0.9]) : this.rng.f(-0.35, 0.35);
    if (this.userOff) this.controlled = p;
  }

  find(side, role) { return this.players.find(p => p.side === side && p.role === role); }

  nearest(pos, radius, filter) {
    let best = null;
    let bd = radius;
    for (const p of this.players) {
      if (!filter(p)) continue;
      const d = dist(p, pos);
      if (d <= bd) { bd = d; best = p; }
    }
    return best;
  }

  nearestReceiver(p) {
    return this.nearest(p, Infinity, q => q.side === 'O' && ELIGIBLE.includes(q.role) && q !== this.holder) || p;
  }

  bestOpen() {
    const defs = this.players.filter(p => p.side === 'D');
    let best = null;
    let score = -1;
    for (const r of this.players) {
      if (r.side !== 'O' || !ELIGIBLE.includes(r.role) || r === this.holder) continue;
      if (!r.route || r.assign) continue;
      const s = Math.min(...defs.map(d => dist(d, r)));
      if (s > score) { score = s; best = r; }
    }
    return best;
  }

  say(text) { if (this.onHint) this.onHint(text); }

  hintFor() {
    if (!this.live) return;
    let text;
    if (this.phase === 'air') {
      text = 'Ball in the air!';
    } else if (this.userOff) {
      if (this.phase === 'dropback') text = 'Drag to aim, release to throw · joystick moves the QB';
      else if (this.phase === 'carry') text = 'Joystick runs · find daylight!';
      else text = '';
    } else if (this.controlled) {
      text = `Joystick: your ${this.controlled.role} #${this.controlled.num} · tap to switch defender`;
    } else {
      text = 'Joystick moves your defender';
    }
    this.say(text);
  }

  /* ---------- input ---------- */

  /** Pointer position in canvas logical pixels. */
  local(e) {
    const r = this.canvas.getBoundingClientRect();
    return {
      x: (e.clientX - r.left) * (this.w / r.width),
      y: (e.clientY - r.top) * (this.h / r.height),
    };
  }

  worldAt(e) {
    const p = this.local(e);
    return {
      x: p.y / this.scale + this.cx - this.h / 2 / this.scale,
      y: this.cy - (p.x - this.w / 2) / this.scale,
    };
  }

  updateAxis() {
    const j = this.pointer.joy;
    if (!j) { this.axis = { x: 0, y: 0 }; return; }
    let dx = (j.kx - j.bx) / JOY_R;
    let dy = (j.ky - j.by) / JOY_R;
    const m = Math.hypot(dx, dy);
    if (m > 1) { dx /= m; dy /= m; }
    // Screen right is downfield (y falls), screen down is across the field.
    this.axis = { x: dy, y: -dx };
  }

  resetInput() {
    this.pointer = { joy: null, aim: null, tap: null };
    this.axis = { x: 0, y: 0 };
  }

  pointerDown(e) {
    if (!this.live || this.phase === 'dead') return;
    if (this.canvas.setPointerCapture) {
      try { this.canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    }
    const p = this.local(e);

    // Left thumb, bottom left: the joystick appears where it is pressed.
    if (p.x < this.w * 0.52 && p.y > this.h * 0.4 && !this.pointer.joy) {
      this.pointer.joy = { id: e.pointerId, bx: p.x, by: p.y, kx: p.x, ky: p.y };
      this.updateAxis();
      return;
    }

    if (this.canAim()) {
      this.pointer.aim = { id: e.pointerId, sx: p.x, sy: p.y, moved: false };
      this.aim = this.worldAt(e);
      return;
    }

    if (!this.userOff) this.pointer.tap = { id: e.pointerId, x: p.x, y: p.y, moved: false };
  }

  pointerMove(e) {
    if (!this.live) return;
    const j = this.pointer.joy;
    if (j && e.pointerId === j.id) {
      const p = this.local(e);
      const dx = p.x - j.bx;
      const dy = p.y - j.by;
      const m = Math.hypot(dx, dy);
      if (m > JOY_R) { j.kx = j.bx + (dx / m) * JOY_R; j.ky = j.by + (dy / m) * JOY_R; }
      else { j.kx = p.x; j.ky = p.y; }
      this.updateAxis();
      return;
    }
    const a = this.pointer.aim;
    if (a && e.pointerId === a.id) {
      const p = this.local(e);
      if (Math.hypot(p.x - a.sx, p.y - a.sy) > 4) a.moved = true;
      this.aim = this.worldAt(e);
      return;
    }
    const t = this.pointer.tap;
    if (t && e.pointerId === t.id) {
      const p = this.local(e);
      if (Math.hypot(p.x - t.x, p.y - t.y) > 8) t.moved = true;
    }
  }

  pointerUp(e) {
    const j = this.pointer.joy;
    if (j && e.pointerId === j.id) {
      this.pointer.joy = null;
      this.updateAxis();
      return;
    }

    const a = this.pointer.aim;
    if (a && e.pointerId === a.id) {
      const aim = this.aim;
      const moved = a.moved;
      this.pointer.aim = null;
      this.aim = null;
      if (!this.live || this.phase !== 'dropback') return;
      const w = this.worldAt(e);
      if (!moved || dist(w, this.holder) < 2.2) {
        // A tap, not a throw: try the RUN chip.
        if (dist(w, this.runSpot()) < 3.2) this.startRun();
        return;
      }
      const rec = this.nearest(aim || w, 15,
        q => q.side === 'O' && ELIGIBLE.includes(q.role) && !q.assign && q !== this.holder);
      if (!rec) this.throwAway();
      else this.throwTo(rec, aim || w, false);
      return;
    }

    const t = this.pointer.tap;
    if (t && e.pointerId === t.id) {
      this.pointer.tap = null;
      if (t.moved || !this.live) return;
      const d = this.nearest(this.worldAt(e), PICK_RADIUS, q => q.side === 'D');
      if (d && d !== this.controlled) { this.controlled = d; this.hintFor(); }
    }
  }

  /** The RUN chip sits just behind the quarterback. */
  runSpot() {
    return { x: this.holder.x, y: this.holder.y + 3.4 };
  }

  startRun() {
    if (!this.holder) return;
    this.phase = 'carry';
    this.setCarrier(this.holder);
    this.hintFor();
  }

  /* ---------- drawing ---------- */

  /** Field yards → canvas pixels. The offense drives to the right. */
  sx(y) { return (this.cy - y) * this.scale + this.w / 2; }
  sy(x) { return (x - this.cx) * this.scale + this.h / 2; }

  pRect(x, y, w, h, color) {
    const { ctx } = this;
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(x), Math.round(y), Math.max(1, Math.round(w)), Math.max(1, Math.round(h)));
  }

  pNum(n, X, Y, size, color, align = 'center') {
    const { ctx } = this;
    const s = String(n);
    const w = s.length * 4 * size - size;
    let x = align === 'center' ? X - w / 2 : align === 'right' ? X - w : X;
    ctx.fillStyle = color;
    for (const ch of s) {
      const bits = DIGITS[parseInt(ch, 10)] || DIGITS[0];
      bits.forEach((row, dy) => {
        [...row].forEach((bit, dx) => {
          if (bit === '1') ctx.fillRect(Math.round(x + dx * size), Math.round(Y + dy * size), size, size);
        });
      });
      x += 4 * size;
    }
  }

  draw() {
    const { ctx, w, h } = this;
    ctx.save();
    ctx.fillStyle = '#1d6234';
    ctx.fillRect(0, 0, w, h);

    const left = this.cy - w / 2 / this.scale;
    const right = this.cy + w / 2 / this.scale;

    // Mown stripes.
    for (let y = Math.floor(left / 5) * 5; y < right; y += 5) {
      if (Math.floor(y / 5) % 2 !== 0) {
        this.pRect(this.sx(y), 0, 5 * this.scale, h, 'rgba(0,0,0,0.09)');
      }
    }

    // End zones: his own behind him (100..110) and the one he attacks (0..-10).
    this.pRect(this.sx(FIELD_HI), 0, END * this.scale, h, withAlpha(this.colors.D, 0.85));
    this.pRect(this.sx(0), 0, END * this.scale, h, withAlpha(this.colors.O, 0.85));

    // Yard lines.
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    for (let y = Math.ceil(left / 5) * 5; y <= right; y += 5) {
      if (y <= 0 || y >= 100) continue;
      ctx.fillRect(Math.round(this.sx(y)), 0, 1, h);
    }
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    for (const x of [0, FIELD_W]) ctx.fillRect(0, Math.round(this.sy(x)), w, 1);

    // Yard numbers on both sides of the field.
    for (let y = 10; y <= 90; y += 10) {
      if (y < left - 2 || y > right + 2) continue;
      const n = Math.min(y, 100 - y);
      this.pNum(n, Math.round(this.sx(y)), Math.round(this.sy(3.4)) - 3, 2, 'rgba(255,255,255,0.8)');
      this.pNum(n, Math.round(this.sx(y)), Math.round(this.sy(FIELD_W - 3.4)) - 3, 2, 'rgba(255,255,255,0.8)');
    }

    // The line of scrimmage and the first down.
    this.pRect(this.sx(this.los), 0, 1, h, 'rgba(96,165,250,0.9)');
    if (this.firstAt > 0) this.pRect(this.sx(this.firstAt), 0, 1, h, 'rgba(250,204,21,0.9)');

    // Players, far side first.
    const order = [...this.players].sort((a, b) => a.x - b.x);
    for (const p of order) this.drawPlayer(p);

    this.drawBall();
    this.drawAim();
    this.drawJoystick();
    this.drawRunChip();
    ctx.restore();
  }

  drawPlayer(p) {
    const { ctx } = this;
    const X = Math.round(this.sx(p.y));
    const Y = Math.round(this.sy(p.x));
    const prim = this.colors[p.side];
    const acc = this.accent[p.side];

    // Shadow at his feet.
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath();
    ctx.ellipse(X, Y, 4, 1.6, 0, 0, Math.PI * 2);
    ctx.fill();

    if (p === this.controlled || (this.userOff && this.phase === 'dropback'
      && p.side === 'O' && ELIGIBLE.includes(p.role) && p !== this.holder)) {
      ctx.strokeStyle = p === this.controlled ? '#ffffff' : 'rgba(250,204,21,0.8)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(X, Y, 6, 2.4, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    const spr = playerSprite(prim, acc, p.num, p.frame, p.face);
    ctx.drawImage(spr, X - SPR_W / 2, Y - SPR_H + 2);
  }

  drawBall() {
    const { ctx } = this;
    const X = Math.round(this.sx(this.ball.y));
    const Y = Math.round(this.sy(this.ball.x)) - (this.ball.h || 0);

    if (this.phase === 'air') {
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.beginPath();
      ctx.ellipse(Math.round(this.sx(this.landY)), Math.round(this.sy(this.landX)), 3, 1.4, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    this.pRect(X - 1, Y - 2, 3, 4, '#7c3f12');
    this.pRect(X, Y - 1, 1, 2, '#f8fafc');
  }

  /** The passing arc from the quarterback to where the ball will land. */
  drawAim() {
    if (!this.aim || !this.holder) return;
    const { ctx } = this;
    const qb = this.holder;
    const rec = this.nearest(this.aim, 15,
      q => q.side === 'O' && ELIGIBLE.includes(q.role) && !q.assign && q !== qb);
    const aim = this.aim;
    let land = aim;
    let open = false;
    if (rec) {
      const fly = 0.34 + dist(qb, rec) * 0.036;
      land = { x: rec.x + (rec.vx || 0) * fly * 0.8, y: rec.y + (rec.vy || 0) * fly * 0.8 };
      open = true;
    }

    const x0 = this.sx(qb.y) + 2;
    const y0 = this.sy(qb.x) - 8;
    const x1 = this.sx(land.y) + 2;
    const y1 = this.sy(land.x) - 2;
    const arc = clamp(8 + Math.hypot(x1 - x0, y1 - y0) * 0.45, 8, 46);

    ctx.fillStyle = open ? 'rgba(250,204,21,0.95)' : 'rgba(148,163,184,0.75)';
    for (let i = 1; i <= 16; i++) {
      const k = i / 16;
      const X = x0 + (x1 - x0) * k;
      const Y = y0 + (y1 - y0) * k - Math.sin(Math.PI * k) * arc;
      ctx.fillRect(Math.round(X), Math.round(Y), 1, 1);
    }

    ctx.strokeStyle = open ? '#facc15' : 'rgba(148,163,184,0.8)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(Math.round(x1), Math.round(y1) + 2, 4, 2, 0, 0, Math.PI * 2);
    ctx.stroke();

    if (rec) {
      const rx = Math.round(this.sx(rec.y));
      const ry = Math.round(this.sy(rec.x));
      this.pNum(rec.num, rx, ry - SPR_H - 12, 1, '#facc15');
    }
  }

  drawJoystick() {
    const { ctx, w, h } = this;
    const j = this.pointer.joy;
    if (!j) {
      ctx.strokeStyle = 'rgba(255,255,255,0.18)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(24, h - 24, JOY_R, 0, Math.PI * 2);
      ctx.stroke();
      return;
    }
    ctx.fillStyle = 'rgba(4,6,12,0.45)';
    ctx.beginPath();
    ctx.arc(j.bx, j.by, JOY_R + 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(j.bx, j.by, JOY_R, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(250,204,21,0.9)';
    ctx.beginPath();
    ctx.arc(j.kx, j.ky, 5, 0, Math.PI * 2);
    ctx.fill();
  }

  drawRunChip() {
    if (!this.userOff || this.phase !== 'dropback') return;
    const { ctx } = this;
    const s = this.runSpot();
    const X = Math.round(this.sx(s.y));
    const Y = Math.round(this.sy(s.x));
    this.pRect(X - 9, Y - 4, 18, 8, 'rgba(4,6,12,0.8)');
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 1;
    ctx.strokeRect(X - 8.5, Y - 3.5, 17, 7);
    ctx.fillStyle = '#facc15';
    ctx.font = 'bold 6px -apple-system, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('RUN', X, Y + 0.5);
  }
}
