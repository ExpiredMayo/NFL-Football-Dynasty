/* ============================================================
   media.js — the Sports Media Network: identity, journalists,
   analysts, categories and story levels.

   The network is the game's own sports journalism ecosystem:
   ESPN, home of SportsCenter Live. Nothing here is a random
   headline generator; the stories come from the simulation.
   ============================================================ */

import { esc, initials } from '../core/util.js';
import { POSITIONS } from './positions.js';
import { EXTRA_CATEGORIES } from './articleTypes.js';

/** The network's identity. */
export const NETWORK = {
  name: 'ESPN',
  short: 'ESPN',
  code: 'ESPN',
  tagline: 'All football. All the time.',
  show: 'SportsCenter Live',
  showTagline: 'Every angle. Every week. Live from the ESPN studio.',
  founded: 2009,
  colors: { red: '#cc0000', navy: '#0b1522', ink: '#ffffff', gold: '#e8b93f' },
};

/** The ESPN artwork in assets/espn, matched to the places it fits. */
export const BRAND_LOGOS = {
  main: 'assets/espn/70AC1EF8-D3CA-4405-BB08-357761F11D03.PNG',
  glossy: 'assets/espn/6EBAAA05-1B00-42EB-A2D1-17DA7BC827DE.PNG',
  interviews: 'assets/espn/60E19C16-6E0F-4052-A2F2-565C95FD783D.PNG',
  draftDay: 'assets/espn/CCF72DE2-E0D2-478B-AC28-E26987A40E80.PNG',
  sportsCenter: 'assets/espn/956AC407-2477-442D-96A6-D68D1BB93DFF.PNG',
  sportCenterWord: 'assets/espn/7729A041-3F5B-4F11-834C-717630704275.PNG',
};

/* ============================================================
   STORY LEVELS
   ============================================================ */

export const LEVELS = {
  minor:    { id: 'minor',    label: 'Minor',    rank: 1, tone: '' },
  notable:  { id: 'notable',  label: 'Notable',  rank: 2, tone: 'info' },
  major:    { id: 'major',    label: 'Major',    rank: 3, tone: 'warn' },
  breaking: { id: 'breaking', label: 'Breaking', rank: 4, tone: 'bad' },
};

export function levelRank(level) {
  return LEVELS[level]?.rank ?? 1;
}

/* ============================================================
   CATEGORIES
   ============================================================ */

export const CATEGORIES = {
  breaking:   { id: 'breaking',   label: 'Breaking News',   icon: 'bolt',       tone: 'bad' },
  game:       { id: 'game',       label: 'Game Recap',      icon: 'ball',       tone: '' },
  preview:    { id: 'preview',    label: 'Game Preview',    icon: 'calendar',   tone: '' },
  analysis:   { id: 'analysis',   label: 'Analysis',        icon: 'chart',      tone: '' },
  power:      { id: 'power',      label: 'Power Rankings',  icon: 'chart',      tone: 'info' },
  trade:      { id: 'trade',      label: 'Trades',          icon: 'swap',       tone: '' },
  freeagency: { id: 'freeagency', label: 'Free Agency',     icon: 'handshake',  tone: '' },
  injury:     { id: 'injury',     label: 'Injuries',        icon: 'heart',      tone: 'warn' },
  draft:      { id: 'draft',      label: 'Draft',           icon: 'star',       tone: '' },
  awards:     { id: 'awards',     label: 'Awards',          icon: 'medal',      tone: 'gold' },
  spotlight:  { id: 'spotlight',  label: 'Spotlight',       icon: 'user',       tone: '' },
  history:    { id: 'history',    label: 'History',         icon: 'clock',      tone: '' },
  playoffs:   { id: 'playoffs',   label: 'Playoffs',        icon: 'trophy',     tone: 'gold' },
  coaching:   { id: 'coaching',   label: 'Coaching',        icon: 'clipboard',  tone: '' },
  press:      { id: 'press',      label: 'Press Room',      icon: 'mic',        tone: '' },
  rumor:      { id: 'rumor',      label: 'Rumor Mill',       icon: 'sparkle',    tone: 'warn' },
  show:       { id: 'show',       label: 'SportsCenter Live', icon: 'play',      tone: 'info' },
  league:     { id: 'league',     label: 'League',           icon: 'news',       tone: '' },
  film:       { id: 'film',       label: 'Film Room',        icon: 'eye',        tone: '' },
  notebook:   { id: 'notebook',   label: 'Notebook',         icon: 'doc',        tone: '' },
  feature:    { id: 'feature',    label: 'Features',         icon: 'user',       tone: '' },
  debate:     { id: 'debate',     label: 'The Debate',       icon: 'mic',        tone: 'info' },
  mailbag:    { id: 'mailbag',    label: 'Mailbag',          icon: 'news',       tone: '' },
  scouting:   { id: 'scouting',   label: 'Scouting',         icon: 'search',     tone: '' },
  rivalry:    { id: 'rivalry',    label: 'Rivalry Week',     icon: 'flame',      tone: 'warn' },
  preseason:  { id: 'preseason',  label: 'Preseason',        icon: 'calendar',   tone: '' },
  ...EXTRA_CATEGORIES,
};

export function categoryMeta(id) {
  return CATEGORIES[id] ?? CATEGORIES.league;
}

/* ============================================================
   JOURNALISTS
   ============================================================ */

export const JOURNALISTS = [
  {
    id: 'priya', name: 'Priya Raman', role: 'League Insider', initials: 'PR',
    color: '#cc0000', photo: 'assets/reporters/priya.jpg', personality: 'Precise, unflappable',
    style: 'Wire copy: facts first, short sentences.',
    beats: ['breaking', 'league', 'playoffs'],
    tendency: 'Never speculates. Calls a rumor a rumor and a done deal a done deal.',
    bio: 'Covers the league office and the whole of football for ESPN. Ten years on the breaking-news desk.',
  },
  {
    id: 'tommy', name: 'Tommy Castellano', role: 'Insider', initials: 'TC',
    color: '#b45309', photo: 'assets/reporters/tommy.jpg', personality: 'Connected, terse',
    style: 'Sourced notes, measured language, no wasted words.',
    beats: ['trade', 'freeagency', 'rumor', 'coaching'],
    tendency: 'Distinguishes talks from signings, and always says who is asking.',
    bio: 'ESPN\'s transactions insider. If a front office is working the phones, Tommy usually knows.',
  },
  {
    id: 'grace', name: 'Grace Okafor', role: 'Draft & Development', initials: 'GO',
    color: '#0e7490', photo: 'assets/reporters/grace.jpg', personality: 'Curious, patient',
    style: 'Features with a long lens and a soft spot for a project.',
    beats: ['draft', 'spotlight', 'history'],
    tendency: 'Contextualises every rookie: where he came from and what he still has to learn.',
    bio: 'Runs ESPN\'s draft coverage and the rookie watch. Former college scouting assistant.',
  },
  {
    id: 'ben', name: 'Ben Alder', role: 'Beat Reporter', initials: 'BA',
    color: '#4d7c0f', photo: 'assets/reporters/ben.jpg', personality: 'Loyal but critical',
    style: 'Locker-room detail, hometown view, no cheap shots.',
    beats: ['game', 'injury', 'spotlight', 'league'],
    tendency: 'Sees one team up close all season and says what the room actually feels like.',
    bio: 'ESPN\'s beat writer. Travels with the club and knows the training room better than anyone.',
  },
  {
    id: 'ruth', name: 'Ruth Ellison', role: 'Senior Writer', initials: 'RE',
    color: '#6d28d9', photo: 'assets/reporters/ruth.jpg', personality: 'Wry, archival',
    style: 'Longform, historical framing, a fondness for the record book.',
    beats: ['history', 'awards', 'spotlight'],
    tendency: 'Places every result in the long arc of the league: who did this before, and when.',
    bio: 'Senior writer and the keeper of ESPN\'s record book. Thirty seasons of context.',
  },
  {
    id: 'jonah', name: 'Jonah Pike', role: 'Analytics', initials: 'JP',
    color: '#0369a1', photo: 'assets/reporters/jonah.jpg', personality: 'Numbers first, dry as a box score',
    style: 'Tables, rates, sample sizes and caveats.',
    beats: ['analysis', 'power'],
    tendency: 'Distrusts narrative without numbers, and says so in the footnote.',
    bio: 'Built ESPN\'s analytics desk. Believes the standings are the least interesting table in football.',
  },
  {
    id: 'marisol', name: 'Marisol Vega', role: 'Sideline', initials: 'MV',
    color: '#be185d', photo: 'assets/reporters/marisol.jpg', personality: 'Energetic, direct',
    style: 'Upbeat, short, on the ground before anyone else.',
    beats: ['spotlight', 'game', 'rumor'],
    tendency: 'Finds the emerging star in the fourth quarter, not the offseason.',
    bio: 'Sideline reporter and the first voice on a breakout performance.',
  },
  {
    id: 'ellis', name: 'Ellis Ranier', role: 'Tactics', initials: 'ER',
    color: '#475569', photo: 'assets/reporters/ellis.jpg', personality: "Old-school coach's eye",
    style: 'Film notes, protection schemes, run fits.',
    beats: ['coaching', 'analysis', 'game'],
    tendency: 'Credits and blames the scheme before the player, every time.',
    bio: 'Former coordinator turned analyst. Watches the tape so you do not have to.',
  },
];

/* ============================================================
   SPORTSCENTER LIVE — the weekly show
   ============================================================ */

export const HOST = {
  id: 'avery', name: 'Avery Cole', role: 'Host', initials: 'AC',
  color: '#334155', photo: 'assets/reporters/avery.jpg', personality: 'Measured, quick, keeps the show moving',
  style: 'Short questions, sharp transitions.',
  beats: ['show'],
  tendency: 'Asks the question the viewer is already shouting at the screen.',
  bio: 'Hosts SportsCenter Live. Twenty years in sports television.',
};

export const ANALYSTS = [
  {
    id: 'dana', name: 'Dana Whitfield', role: 'Analyst', initials: 'DW',
    color: '#0e7490', photo: 'assets/reporters/dana.jpg', personality: 'Statistical, analytical, cautious',
    style: 'Numbers, sample sizes and caveats.',
    beats: ['power', 'analysis'],
    tendency: 'Will not call a team for real until the numbers hold up over a month.',
    bio: 'SportsCenter Live\'s numbers voice. Former league analytics director.',
  },
  {
    id: 'marcus', name: 'Marcus Delgado', role: 'Analyst', initials: 'MD',
    color: '#b91c1c', photo: 'assets/reporters/marcus.jpg', personality: 'Opinionated, entertaining, bold',
    style: 'Takes, predictions and absolutely no hedging.',
    beats: ['power', 'spotlight'],
    tendency: 'Makes the bold call early and lives with it on air.',
    bio: 'Former All-Pro receiver. SportsCenter Live\'s loudest chair and its most confident picker.',
  },
  {
    id: 'ellis', name: 'Ellis Ranier', role: 'Analyst', initials: 'ER',
    color: '#475569', personality: "Old-school coach's eye",
    style: 'Film notes, protection schemes, run fits.',
    beats: ['coaching', 'analysis'],
    tendency: 'Judges teams by how they block and tackle, not by their record.',
    bio: 'Former coordinator. SportsCenter Live\'s tactics chair.',
  },
];

const ALL_PEOPLE = [...JOURNALISTS, ...ANALYSTS, HOST];

export function authorById(id) {
  return ALL_PEOPLE.find((a) => a.id === id) ?? JOURNALISTS[0];
}

export function analystById(id) {
  return ANALYSTS.find((a) => a.id === id) ?? ANALYSTS[0];
}

/* ============================================================
   BEAT ASSIGNMENTS — who covers which club
   ============================================================ */

const BEAT_BY_DIVISION = {
  AFC_East: 'ben', AFC_North: 'jonah', AFC_South: 'marisol', AFC_West: 'tommy',
  NFC_East: 'grace', NFC_North: 'ruth', NFC_South: 'marisol', NFC_West: 'ben',
};

export function beatWriterFor(team) {
  const key = `${team?.conf ?? 'AFC'}_${team?.div ?? 'East'}`;
  return authorById(BEAT_BY_DIVISION[key] ?? 'ben');
}

/* ============================================================
   VISUAL HELPERS
   ============================================================ */

let markSeq = 0;

/**
 * The network mark: the red ESPN wordmark on its white plate.
 */
export function networkMark(cls = '') {
  return `<img class="${esc(cls)} espn-mark" src="${BRAND_LOGOS.main}" alt="ESPN" decoding="async">`;
}

/** The network mark in its badge, at a consistent size. */
export function networkLogo(size = 'md', cls = '') {
  return `<span class="gw-badge ${size} ${cls}">${networkMark('gw-mark-img')}</span>`;
}

/** A journalist's original avatar: initials on their own colour. */
export function authorAvatar(author, size = 'sm') {
  const a = authorById(author?.id ?? author);
  const ink = '#ffffff';
  return `<span class="media-avatar ${size}" style="--av:${a.color};color:${ink}" title="${esc(a.name)}">
    ${a.photo ? `<img class="media-avatar-photo" src="${esc(a.photo)}" alt="">` : ''}
    <span class="media-avatar-initials">${esc(initials(a.name))}</span>
  </span>`;
}

/** A small level chip: Minor / Notable / Major / Breaking. */
export function levelChip(level, small = false) {
  const m = LEVELS[level] ?? LEVELS.minor;
  return `<span class="level-chip ${m.tone} ${small ? 'sm' : ''}">${m.rank >= 4 ? '<i class="dot"></i>' : ''}${esc(m.label)}</span>`;
}

/** A category chip: Game Recap, Power Rankings, ... */
export function categoryChip(category, small = false) {
  const c = categoryMeta(category);
  return `<span class="media-chip ${small ? 'sm' : ''}">${esc(c.label)}</span>`;
}

/** Position short label for a player, safe when unknown. */
export function posShort(pos) {
  return POSITIONS[pos]?.slot ?? pos ?? '';
}
