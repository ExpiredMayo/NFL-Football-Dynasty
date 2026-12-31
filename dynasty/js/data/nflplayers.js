/* ============================================================
   nflplayers.js — real NFL players from the nflverse 2024 roster
   ============================================================
   The dataset in assets/data/roster_2024.csv (nflverse, CC-BY 4.0)
   supplies every player's real name, position, jersey number, birth
   date, height, weight, college, experience and headshot.

   Ratings are this project's own: curated overalls for the league's
   stars (js/data/nflstars.js) and derived grades for everyone else.
   ============================================================ */

import { STAR_MAP, STAR_BY_LAST, normName, showFirstName, DISPLAY_OVERRIDES } from './nflstars.js';
import { hash01, clamp } from '../core/util.js';

const CSV_PATH = 'assets/data/roster_2025.csv';

/** Roster sources, newest first. The first that loads wins. */
const SOURCES = [
  { path: 'assets/data/roster_2025.csv', year: 2025 },
  { path: 'assets/data/roster_2024.csv', year: 2024 },
];

/** The season year of the roster data in use. */
export let DATA_YEAR = 2025;

/** Positions this game uses, in the order the roster is built. */
const POS_MAP = {
  QB: 'QB', RB: 'RB', FB: 'FB', WR: 'WR', TE: 'TE',
  K: 'K', P: 'P', LS: 'LS',
  T: 'T', OT: 'T', G: 'G', OG: 'G', C: 'C',
  DE: 'DE', EDGE: 'DE', ED: 'DE', OLB: 'OLB', LB: 'OLB',
  ILB: 'ILB', MLB: 'ILB', DT: 'DT', NT: 'DT', DL: 'DT',
  CB: 'CB', DB: 'CB', SS: 'SS', FS: 'FS', S: 'FS', SAFETY: 'FS',
  'INTERIOR_LINE': 'DT', 'SLOT_CB': 'CB', 'SLOT_WR': 'WR',
  NICKEL: 'CB', '3-4_OLB': 'OLB',
};

/** Split CSV text into rows, honouring quoted fields. */
function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else quoted = false;
      } else field += c;
      continue;
    }
    if (c === '"') { quoted = true; continue; }
    if (c === ',') { row.push(field); field = ''; continue; }
    if (c === '\n') {
      row.push(field); field = '';
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
      continue;
    }
    if (c === '\r') continue;
    field += c;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows;
}

function ageFrom(dateStr, refYear = DATA_YEAR) {
  if (!dateStr) return 26;
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return 26;
  const ref = new Date(`${refYear}-09-01`);
  let age = ref.getFullYear() - d.getFullYear();
  const m = ref.getMonth() - d.getMonth();
  if (m < 0 || (m === 0 && ref.getDate() < d.getDate())) age--;
  return clamp(age, 20, 44);
}

/** Derived overall for a player without a curated rating.
 *  Current scale: average ~75, good ~79, great 83-90, stars are curated. */
function deriveOverall(name, yearsExp, posGroup, status = 'ACT', draftNumber = null) {
  const jitter = hash01(name);
  const exp = Math.min(yearsExp ?? 0, 10);
  let base = 72.2 + Math.min(exp, 6) * 0.48 + (jitter - 0.5) * 12.5;
  if (status === 'DEV') base -= 2.0;
  else if (status === 'RES') base -= 3.5;
  if (draftNumber) {
    if (draftNumber <= 32) base += 1.6;
    else if (draftNumber <= 96) base += 0.9;
    else if (draftNumber > 224) base -= 0.8;
  }
  const posAdj = { QB: 0.8, K: -0.4, P: -0.7, LS: -3.2 }[posGroup] ?? 0;
  return clamp(Math.round(base + posAdj), 62, 88);
}

let cache = null;
let pending = null;

/**
 * Load the real rosters, grouped by team abbreviation.
 * Returns {} if no dataset is available, so the game can fall back to
 * generated players.
 */
export async function loadNflRosters() {
  if (cache) return cache;
  if (pending) return pending;
  pending = (async () => {
    try {
      for (const source of SOURCES) {
        try {
          const res = await fetch(source.path, { cache: 'force-cache' });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const text = await res.text();
          DATA_YEAR = source.year;
          cache = buildRosters(text, source.year);
          if (Object.keys(cache).length) return cache;
        } catch (err) {
          console.warn(`Roster data ${source.path} unavailable`, err);
        }
      }
      cache = {};
      return cache;
    } finally {
      pending = null;
    }
  })();
  return pending;
}

function buildRosters(text, dataYear = DATA_YEAR) {
  const rows = parseCsv(text);
  if (!rows.length) return {};
  const header = rows[0].map((h) => h.trim());
  const col = (name) => header.indexOf(name);

  const C = {
    team: col('team'),
    pos: col('position'),
    dcp: col('depth_chart_position'),
    num: col('jersey_number'),
    status: col('status'),
    first: col('first_name'),
    last: col('last_name'),
    birth: col('birth_date'),
    height: col('height'),
    weight: col('weight'),
    college: col('college'),
    exp: col('years_exp'),
    draft: col('draft_number'),
    head: col('headshot_url'),
  };
  if (C.team < 0 || C.first < 0) return {};

  const keep = new Set(['ACT', 'DEV', 'RES']);

  // ---- pass 1: read every usable row ----
  const raw = [];
  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    if (!row || row.length < 5) continue;
    const team = (row[C.team] ?? '').trim();
    if (!team) continue;
    const status = (row[C.status] ?? '').trim().toUpperCase();
    if (!keep.has(status)) continue;
    const rawPos = ((row[C.dcp] ?? '') || (row[C.pos] ?? '')).trim().toUpperCase();
    const mapped = POS_MAP[rawPos];
    if (!mapped) continue;
    const first = (row[C.first] ?? '').trim();
    const last = (row[C.last] ?? '').trim();
    if (!first || !last) continue;
    raw.push({
      team, first, last, mapped, status,
      jersey: Number(row[C.num]) || 0,
      age: ageFrom(row[C.birth], dataYear),
      experience: Math.max(0, Math.min(20, Number(row[C.exp]) || 0)),
      draftNumber: Number(row[C.draft]) || null,
      college: (row[C.college] ?? '').trim() || 'Unknown',
      height: Number(row[C.height]) || 72,
      weight: Number(row[C.weight]) || 220,
      headshot: (row[C.head] ?? '').trim(),
      normLast: normName(last),
      initial: normName(first).charAt(0),
      normFull: normName(`${first} ${last}`),
    });
  }

  // ---- pass 2: how common is each (surname, initial)? ----
  const occurrences = new Map();
  for (const r of raw) {
    const k = `${r.normLast}|${r.initial}`;
    occurrences.set(k, (occurrences.get(k) ?? 0) + 1);
  }

  // stars already identified by their full name are not offered as aliases
  const claimed = new Set();
  for (const r of raw) {
    if (STAR_MAP.has(r.normFull)) claimed.add(r.normFull);
  }

  // ---- pass 3: rate and place every player ----
  const out = {};
  const counters = {};

  for (const r of raw) {
    const teamCounters = (counters[r.team] ||= {
      LT: 0, RT: 0, LG: 0, RG: 0, OLB: 0, ILB: 0, FS: 0, SS: 0, CB: 0,
    });

    // position placement inside the club's scheme
    let pos = r.mapped;
    if (r.mapped === 'T') {
      pos = teamCounters.LT <= teamCounters.RT ? 'LT' : 'RT';
      teamCounters[pos]++;
    } else if (r.mapped === 'G') {
      pos = teamCounters.LG <= teamCounters.RG ? 'LG' : 'RG';
      teamCounters[pos]++;
    } else if (r.mapped === 'OLB') {
      pos = teamCounters.OLB <= teamCounters.ILB ? 'OLB' : 'ILB';
      teamCounters[pos]++;
    } else if (r.mapped === 'CB') {
      teamCounters.CB++;
    } else if (r.mapped === 'FS') {
      if (teamCounters.SS < teamCounters.FS) { pos = 'SS'; teamCounters.SS++; }
      else teamCounters.FS++;
    }

    // the name the player actually goes by: the curated show name when the
    // player is a known star, otherwise the common form of their first name
    let displayFirst = r.first;
    let displayLast = r.last;
    let starEntry = STAR_MAP.get(r.normFull);
    if (starEntry) {
      displayFirst = starEntry.first;
      displayLast = starEntry.last;
    } else {
      const same = (STAR_BY_LAST.get(r.normLast) ?? [])
        .filter((s) => !claimed.has(s.norm));
      const byInitial = same.filter((s) => s.initial === r.initial);
      const onTeam = byInitial.find((s) => s.team === r.team);
      if (onTeam) starEntry = onTeam;
      else if (byInitial.length === 1 && occurrences.get(`${r.normLast}|${r.initial}`) === 1) {
        starEntry = byInitial[0];
      }
      if (starEntry) {
        displayFirst = starEntry.first;
        displayLast = starEntry.last;
      } else {
        const override = DISPLAY_OVERRIDES[r.normFull];
        if (override) {
          const parts = override.split(' ');
          displayFirst = parts[0];
          displayLast = parts.slice(1).join(' ');
        } else {
          displayFirst = showFirstName(r.first);
        }
      }
    }

    const overall = starEntry ? starEntry.ovr : null;
    const star = overall != null;
    const grade = star
      ? overall
      : deriveOverall(`${displayFirst} ${displayLast}`, r.experience, r.mapped === 'K' || r.mapped === 'P' || r.mapped === 'LS' ? 'K' : pos,
        r.status, r.draftNumber);

    (out[r.team] ||= []).push({
      firstName: displayFirst,
      lastName: displayLast,
      legalName: `${r.first} ${r.last}`,
      pos,
      jersey: r.jersey,
      age: r.age,
      experience: r.experience,
      college: r.college,
      height: r.height,
      weight: r.weight,
      overall: clamp(grade, 40, 99),
      star,
      headshot: r.headshot.startsWith('http') ? r.headshot : null,
      status: r.status,
    });
  }

  // strongest first inside each club
  for (const team of Object.keys(out)) {
    out[team].sort((a, b) => b.overall - a.overall);
  }
  return out;
}

/** True when the real dataset is loaded. */
export function hasNflData() {
  return !!cache && Object.keys(cache).length > 0;
}
