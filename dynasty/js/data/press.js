/* ============================================================
   press.js — press conferences, interviews and the press corps
   ============================================================
   The people asking the questions are the journalists of The
   ESPN. Their beats, personalities and tendencies live
   in data/media.js; this file holds the language of the press
   room: the five tones a coach can answer in, the kinds of event
   that earn a podium, and the labels the interface uses.
   ============================================================ */

/** The five tones for a press-conference answer. */
export const TONES = {
  confident: {
    id: 'confident', label: 'Confident', icon: 'flame', chip: 'info',
    hint: 'Own the moment and set the tone.',
  },
  cautious: {
    id: 'cautious', label: 'Cautious', icon: 'shield', chip: '',
    hint: 'Keep expectations in check.',
  },
  diplomatic: {
    id: 'diplomatic', label: 'Diplomatic', icon: 'handshake', chip: 'good',
    hint: 'Spread credit and protect relationships.',
  },
  critical: {
    id: 'critical', label: 'Critical', icon: 'warn', chip: 'bad',
    hint: 'Hold the room accountable.',
  },
  optimistic: {
    id: 'optimistic', label: 'Optimistic', icon: 'arrowUp', chip: 'gold',
    hint: 'Look ahead with belief.',
  },
};

export const TONE_ORDER = ['confident', 'cautious', 'diplomatic', 'critical', 'optimistic'];

export function toneMeta(id) {
  return TONES[id] ?? TONES.cautious;
}

/** Entry types. */
export const PRESS_TYPES = {
  press: { id: 'press', label: 'Press conference', short: 'Press', icon: 'mic' },
  interview: { id: 'interview', label: 'Interview', short: 'Interview', icon: 'user' },
};

export function typeMeta(id) {
  return PRESS_TYPES[id] ?? PRESS_TYPES.press;
}

/** Every kind of event that can put someone at a podium or a microphone. */
export const EVENT_KINDS = {
  game:         { id: 'game',         label: 'Postgame press conference',        short: 'Postgame',     icon: 'ball',      tone: '' },
  playoff:      { id: 'playoff',      label: 'Playoff press conference',         short: 'Playoffs',     icon: 'trophy',    tone: 'gold' },
  championship: { id: 'championship', label: 'Championship press conference',    short: 'Championship', icon: 'trophy',    tone: 'gold' },
  trade:        { id: 'trade',        label: 'Trade press conference',            short: 'Trade',        icon: 'swap',      tone: '' },
  signing:      { id: 'signing',      label: 'Free-agent press conference',       short: 'Signing',      icon: 'handshake', tone: '' },
  release:      { id: 'release',      label: 'Roster move press conference',      short: 'Roster move',  icon: 'trash',     tone: '' },
  draft:        { id: 'draft',        label: 'Draft press conference',            short: 'Draft',        icon: 'star',      tone: '' },
  injury:       { id: 'injury',       label: 'Injury update press conference',   short: 'Injury',       icon: 'heart',     tone: 'warn' },
  coaching:     { id: 'coaching',     label: 'Coaching change press conference', short: 'Coaching',     icon: 'clipboard', tone: '' },
  seasonreview: { id: 'seasonreview', label: 'End-of-season press conference',   short: 'Season review',icon: 'calendar',  tone: 'info' },

  performance:  { id: 'performance',  label: 'Postgame interview',               short: 'Performance',  icon: 'flame',     tone: '' },
  struggle:     { id: 'struggle',     label: 'Team struggles interview',         short: 'Struggles',    icon: 'warn',      tone: 'warn' },
  contract:     { id: 'contract',     label: 'Contract interview',               short: 'Contract',     icon: 'doc',       tone: '' },
  milestone:    { id: 'milestone',    label: 'Milestone interview',              short: 'Milestone',    icon: 'sparkle',   tone: 'gold' },
  award:        { id: 'award',        label: 'Award interview',                  short: 'Award',        icon: 'medal',     tone: 'gold' },
  coachwin:     { id: 'coachwin',     label: 'Coach interview',                  short: 'Coach',        icon: 'clipboard', tone: '' },

  owner:        { id: 'owner',        label: 'Owner interview',                  short: 'Owner',        icon: 'crown',     tone: 'gold' },
  gm:           { id: 'gm',           label: 'General manager interview',        short: 'Front office', icon: 'doc',       tone: '' },
  coordinator:  { id: 'coordinator',  label: 'Coordinator interview',            short: 'Coordinator',  icon: 'clipboard', tone: '' },
  captain:      { id: 'captain',      label: 'Captain interview',                short: 'Captain',      icon: 'shield',    tone: '' },
  rookie:       { id: 'rookie',       label: 'Rookie interview',                 short: 'Rookie',       icon: 'star',      tone: '' },
  comeback:     { id: 'comeback',     label: 'Comeback interview',               short: 'Comeback',     icon: 'refresh',   tone: '' },
  rivalry:      { id: 'rivalry',      label: 'Rivalry week interview',           short: 'Rivalry',      icon: 'flame',     tone: 'warn' },
  primetime:    { id: 'primetime',    label: 'Primetime interview',              short: 'Primetime',    icon: 'bolt',      tone: '' },
};

export function kindMeta(id) {
  return EVENT_KINDS[id] ?? EVENT_KINDS.game;
}
