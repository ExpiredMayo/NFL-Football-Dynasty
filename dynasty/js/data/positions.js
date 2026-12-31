/* ============================================================
   positions.js — positions, groups, attribute schemas
   ============================================================ */

export const POSITIONS = {
  QB:  { name: 'Quarterback',        group: 'OFF', slot: 'QB',  side: 'O', unit: 'pass' },
  RB:  { name: 'Running Back',       group: 'OFF', slot: 'RB',  side: 'O', unit: 'run'  },
  FB:  { name: 'Fullback',           group: 'OFF', slot: 'FB',  side: 'O', unit: 'run'  },
  WR:  { name: 'Wide Receiver',      group: 'OFF', slot: 'WR',  side: 'O', unit: 'pass' },
  TE:  { name: 'Tight End',          group: 'OFF', slot: 'TE',  side: 'O', unit: 'pass' },
  LT:  { name: 'Left Tackle',        group: 'OFF', slot: 'OL',  side: 'O', unit: 'line' },
  LG:  { name: 'Left Guard',         group: 'OFF', slot: 'OL',  side: 'O', unit: 'line' },
  C:   { name: 'Center',             group: 'OFF', slot: 'OL',  side: 'O', unit: 'line' },
  RG:  { name: 'Right Guard',        group: 'OFF', slot: 'OL',  side: 'O', unit: 'line' },
  RT:  { name: 'Right Tackle',       group: 'OFF', slot: 'OL',  side: 'O', unit: 'line' },
  DE:  { name: 'Defensive End',      group: 'DEF', slot: 'DL',  side: 'D', unit: 'edge' },
  DT:  { name: 'Defensive Tackle',   group: 'DEF', slot: 'DL',  side: 'D', unit: 'interior' },
  OLB: { name: 'Outside Linebacker', group: 'DEF', slot: 'LB',  side: 'D', unit: 'edge' },
  ILB: { name: 'Inside Linebacker',  group: 'DEF', slot: 'LB',  side: 'D', unit: 'mid'  },
  CB:  { name: 'Cornerback',         group: 'DEF', slot: 'DB',  side: 'D', unit: 'corner' },
  FS:  { name: 'Free Safety',        group: 'DEF', slot: 'DB',  side: 'D', unit: 'safety' },
  SS:  { name: 'Strong Safety',      group: 'DEF', slot: 'DB',  side: 'D', unit: 'safety' },
  K:   { name: 'Kicker',             group: 'ST',  slot: 'K',   side: 'S', unit: 'kick' },
  P:   { name: 'Punter',             group: 'ST',  slot: 'P',   side: 'S', unit: 'punt' },
  LS:  { name: 'Long Snapper',       group: 'ST',  slot: 'LS',  side: 'S', unit: 'snap' },
};

export const POS_LIST = Object.keys(POSITIONS);

export const POS_ABBR = {
  QB: 'QB', RB: 'RB', FB: 'FB', WR: 'WR', TE: 'TE',
  LT: 'LT', LG: 'LG', C: 'C', RG: 'RG', RT: 'RT',
  DE: 'DE', DT: 'DT', OLB: 'OLB', ILB: 'ILB', CB: 'CB', FS: 'FS', SS: 'SS',
  K: 'K', P: 'P', LS: 'LS',
};

/** CSS class bucket for a position badge */
export const POS_CLASS = {
  QB: 'qb', RB: 'rb', FB: 'rb', WR: 'wr', TE: 'te',
  LT: 'ol', LG: 'ol', C: 'ol', RG: 'ol', RT: 'ol',
  DE: 'dl', DT: 'dl', OLB: 'lb', ILB: 'lb', CB: 'db', FS: 'db', SS: 'db',
  K: 'st', P: 'st', LS: 'st',
};

/** Attribute keys per position. weight = contribution to overall. */
export const ATTR_SCHEMA = {
  QB: [
    ['throwPower', 'Throwing Power', 0.11],
    ['shortAccuracy', 'Short Accuracy', 0.14],
    ['midAccuracy', 'Medium Accuracy', 0.14],
    ['deepAccuracy', 'Deep Accuracy', 0.12],
    ['throwOnRun', 'Throw On Run', 0.06],
    ['awareness', 'Awareness', 0.16],
    ['decisionMaking', 'Decision Making', 0.17],
    ['pocketPresence', 'Pocket Presence', 0.08],
    ['speed', 'Speed', 0.02],
  ],
  RB: [
    ['speed', 'Speed', 0.14],
    ['acceleration', 'Acceleration', 0.13],
    ['agility', 'Agility', 0.11],
    ['strength', 'Strength', 0.07],
    ['ballCarrying', 'Ball Carrying', 0.14],
    ['vision', 'Vision', 0.13],
    ['breakTackle', 'Break Tackle', 0.10],
    ['catching', 'Catching', 0.09],
    ['awareness', 'Awareness', 0.09],
  ],
  FB: [
    ['speed', 'Speed', 0.08],
    ['acceleration', 'Acceleration', 0.08],
    ['agility', 'Agility', 0.07],
    ['strength', 'Strength', 0.16],
    ['ballCarrying', 'Ball Carrying', 0.10],
    ['vision', 'Vision', 0.10],
    ['breakTackle', 'Break Tackle', 0.14],
    ['catching', 'Catching', 0.07],
    ['passBlocking', 'Pass Blocking', 0.10],
    ['runBlocking', 'Run Blocking', 0.10],
  ],
  WR: [
    ['speed', 'Speed', 0.15],
    ['acceleration', 'Acceleration', 0.11],
    ['routeRunning', 'Route Running', 0.19],
    ['catching', 'Catching', 0.19],
    ['catchInTraffic', 'Catch In Traffic', 0.11],
    ['spectacularCatch', 'Spectacular Catch', 0.07],
    ['release', 'Release', 0.10],
    ['jumping', 'Jumping', 0.08],
  ],
  TE: [
    ['speed', 'Speed', 0.08],
    ['acceleration', 'Acceleration', 0.07],
    ['routeRunning', 'Route Running', 0.12],
    ['catching', 'Catching', 0.16],
    ['catchInTraffic', 'Catch In Traffic', 0.12],
    ['release', 'Release', 0.07],
    ['runBlocking', 'Run Blocking', 0.16],
    ['passBlocking', 'Pass Blocking', 0.10],
    ['strength', 'Strength', 0.12],
  ],
  OL: [
    ['passBlocking', 'Pass Blocking', 0.28],
    ['runBlocking', 'Run Blocking', 0.24],
    ['strength', 'Strength', 0.18],
    ['awareness', 'Awareness', 0.16],
    ['agility', 'Agility', 0.07],
    ['impactBlocking', 'Impact Blocking', 0.07],
  ],
  DL: [
    ['tackling', 'Tackling', 0.13],
    ['speed', 'Speed', 0.09],
    ['acceleration', 'Acceleration', 0.08],
    ['strength', 'Strength', 0.16],
    ['blockShedding', 'Block Shedding', 0.17],
    ['pursuit', 'Pursuit', 0.11],
    ['awareness', 'Awareness', 0.09],
    ['passRush', 'Pass Rush', 0.17],
  ],
  LB: [
    ['tackling', 'Tackling', 0.19],
    ['speed', 'Speed', 0.11],
    ['acceleration', 'Acceleration', 0.08],
    ['strength', 'Strength', 0.09],
    ['coverage', 'Coverage', 0.13],
    ['blockShedding', 'Block Shedding', 0.10],
    ['pursuit', 'Pursuit', 0.13],
    ['awareness', 'Awareness', 0.10],
    ['passRush', 'Pass Rush', 0.07],
  ],
  DB: [
    ['tackling', 'Tackling', 0.10],
    ['speed', 'Speed', 0.17],
    ['acceleration', 'Acceleration', 0.12],
    ['strength', 'Strength', 0.04],
    ['coverage', 'Coverage', 0.27],
    ['pursuit', 'Pursuit', 0.09],
    ['awareness', 'Awareness', 0.15],
    ['passRush', 'Pass Rush', 0.06],
  ],
  K: [
    ['kickPower', 'Kick Power', 0.32],
    ['kickAccuracy', 'Kick Accuracy', 0.44],
    ['consistency', 'Consistency', 0.24],
  ],
  P: [
    ['kickPower', 'Kick Power', 0.40],
    ['kickAccuracy', 'Kick Accuracy', 0.34],
    ['consistency', 'Consistency', 0.26],
  ],
  LS: [
    ['kickAccuracy', 'Snap Accuracy', 0.55],
    ['consistency', 'Consistency', 0.45],
  ],
};

/** Map any position to its schema group key */
export function schemaKey(pos) {
  const g = POSITIONS[pos]?.slot;
  if (g === 'OL') return 'OL';
  if (g === 'DL') return 'DL';
  if (g === 'LB') return 'LB';
  if (g === 'DB') return 'DB';
  return pos;
}

export function attrsFor(pos) {
  return ATTR_SCHEMA[schemaKey(pos)] || ATTR_SCHEMA.QB;
}

/** All attribute keys that appear anywhere */
export const ALL_ATTR_KEYS = [...new Set(
  Object.values(ATTR_SCHEMA).flatMap((s) => s.map((a) => a[0]))
)];

export const ATTR_LABEL = (() => {
  const m = {};
  for (const s of Object.values(ATTR_SCHEMA)) for (const [k, label] of s) m[k] = label;
  return m;
})();

/** Standard roster construction targets (53-man) */
export const ROSTER_TARGET = {
  QB: 3, RB: 3, FB: 1, WR: 6, TE: 3,
  LT: 2, LG: 2, C: 2, RG: 2, RT: 2,
  DE: 4, DT: 4, OLB: 4, ILB: 3, CB: 5, FS: 2, SS: 2,
  K: 1, P: 1, LS: 1,
};

export const ROSTER_MIN = {
  QB: 2, RB: 2, FB: 0, WR: 4, TE: 2,
  LT: 1, LG: 1, C: 1, RG: 1, RT: 1,
  DE: 3, DT: 2, OLB: 3, ILB: 2, CB: 4, FS: 1, SS: 1,
  K: 1, P: 1, LS: 1,
};

/** Depth chart slots in display order */
export const DEPTH_SLOTS = [
  { label: 'Offense', slots: [
    ['QB', 2], ['RB', 2], ['FB', 1], ['WR', 3], ['WR2', 0], ['TE', 2], ['WR3', 0],
    ['LT', 1], ['LG', 1], ['C', 1], ['RG', 1], ['RT', 1],
  ] },
  { label: 'Defense', slots: [
    ['DE', 2], ['DT', 2], ['DE2', 0], ['DT2', 0], ['OLB', 2], ['ILB', 2], ['OLB2', 0], ['CB', 2], ['CB2', 0], ['FS', 1], ['SS', 1],
  ] },
  { label: 'Special Teams', slots: [['K', 1], ['P', 1], ['LS', 1]] },
];

export const POS_ORDER = [
  'QB', 'RB', 'FB', 'WR', 'TE', 'LT', 'LG', 'C', 'RG', 'RT',
  'DE', 'DT', 'OLB', 'ILB', 'CB', 'FS', 'SS', 'K', 'P', 'LS',
];

/* ============================================================
   UPGRADE GROUPS — three development paths for every position
   ============================================================
   Modelled on Madden NFL 27's position archetypes. A level-up
   lets the user pick one of the three groups; spending it raises
   the attributes that define that archetype. */

const OL_GROUPS = [
  { id: 'ol-pass-protector', name: 'Pass Protector', desc: 'Keeps the quarterback clean against power and finesse rushers.', keys: ['passBlocking', 'strength', 'awareness', 'agility'] },
  { id: 'ol-power', name: 'Power', desc: 'Wins the point of attack and moves defenders in the run game.', keys: ['runBlocking', 'strength', 'impactBlocking', 'awareness'] },
  { id: 'ol-agile', name: 'Agile', desc: 'Footwork and movement skills for zone blocking and quick sets.', keys: ['agility', 'runBlocking', 'passBlocking', 'impactBlocking'] },
];

const EDGE_GROUPS = [
  { id: 'edge-power-rusher', name: 'Power Rusher', desc: 'Bullies blockers with strength to collapse the pocket.', keys: ['passRush', 'strength', 'tackling', 'pursuit'] },
  { id: 'edge-speed-rusher', name: 'Speed Rusher', desc: 'Wins the corner with quickness and bend.', keys: ['speed', 'acceleration', 'passRush', 'pursuit'] },
  { id: 'edge-run-stopper', name: 'Run Stopper', desc: 'Holds the point and stuffs runs at the line of scrimmage.', keys: ['blockShedding', 'tackling', 'strength', 'pursuit'] },
];

const DT_GROUPS = [
  { id: 'dt-power-rusher', name: 'Power Rusher', desc: 'Pushes the pocket back with strength from the interior.', keys: ['passRush', 'strength', 'tackling', 'pursuit'] },
  { id: 'dt-speed-rusher', name: 'Speed Rusher', desc: 'Shoots gaps with first-step quickness.', keys: ['speed', 'acceleration', 'passRush', 'pursuit'] },
  { id: 'dt-nose-tackle', name: 'Nose Tackle', desc: 'Occupies blockers and shuts down the interior run game.', keys: ['blockShedding', 'tackling', 'strength', 'awareness'] },
];

const WR_GROUPS = [
  { id: 'wr-playmaker', name: 'Playmaker', desc: 'Turns catches into big gains and wins at the catch point.', keys: ['catching', 'spectacularCatch', 'jumping', 'routeRunning'] },
  { id: 'wr-deep-threat', name: 'Deep Threat', desc: 'Stretches the field with speed and releases.', keys: ['speed', 'acceleration', 'release', 'spectacularCatch'] },
  { id: 'wr-slot', name: 'Slot', desc: 'Precise underneath routes and reliable hands in traffic.', keys: ['routeRunning', 'catchInTraffic', 'catching', 'release'] },
];

const FS_GROUPS = [
  { id: 'fs-zone', name: 'Zone', desc: 'Patrols deep and takes away big plays.', keys: ['coverage', 'awareness', 'pursuit', 'speed'] },
  { id: 'fs-run-support', name: 'Run Support', desc: 'Plays downhill and tackles in the box.', keys: ['tackling', 'pursuit', 'awareness', 'strength'] },
  { id: 'fs-hybrid', name: 'Hybrid', desc: 'Moves between coverage and pressure roles.', keys: ['coverage', 'speed', 'acceleration', 'passRush'] },
];

const SS_GROUPS = [
  { id: 'ss-zone', name: 'Zone', desc: 'Reads the quarterback and closes throwing lanes.', keys: ['coverage', 'awareness', 'pursuit', 'speed'] },
  { id: 'ss-run-support', name: 'Run Support', desc: 'Punishes ball carriers and sets the edge.', keys: ['tackling', 'pursuit', 'strength', 'awareness'] },
  { id: 'ss-hybrid', name: 'Hybrid', desc: 'Blitzes and covers with equal comfort.', keys: ['coverage', 'passRush', 'speed', 'acceleration'] },
];

export const UPGRADE_GROUPS = {
  QB: [
    { id: 'qb-field-general', name: 'Field General', desc: 'Reads defenses and delivers accurate throws from the pocket.', keys: ['awareness', 'decisionMaking', 'shortAccuracy', 'midAccuracy'] },
    { id: 'qb-strong-arm', name: 'Strong Arm', desc: 'Drives the ball downfield with arm strength and accuracy.', keys: ['throwPower', 'deepAccuracy', 'midAccuracy', 'pocketPresence'] },
    { id: 'qb-improviser', name: 'Improviser', desc: 'Creates offense when the play breaks down.', keys: ['throwOnRun', 'pocketPresence', 'speed', 'shortAccuracy'] },
  ],
  RB: [
    { id: 'rb-power-back', name: 'Power Back', desc: 'Runs through contact and finishes between the tackles.', keys: ['breakTackle', 'strength', 'ballCarrying', 'vision'] },
    { id: 'rb-elusive-back', name: 'Elusive Back', desc: 'Makes defenders miss in space with quickness and vision.', keys: ['agility', 'acceleration', 'speed', 'vision'] },
    { id: 'rb-receiving-back', name: 'Receiving Back', desc: 'Creates mismatches as a pass catcher out of the backfield.', keys: ['catching', 'routeRunning', 'ballCarrying', 'acceleration'] },
  ],
  FB: [
    { id: 'fb-blocking', name: 'Blocking', desc: 'Clears a path for the running game and protects the passer.', keys: ['runBlocking', 'passBlocking', 'strength', 'breakTackle'] },
    { id: 'fb-utility', name: 'Utility', desc: 'Makes plays as a receiver and ball carrier when called upon.', keys: ['catching', 'ballCarrying', 'vision', 'acceleration'] },
    { id: 'fb-power', name: 'Power', desc: 'Wins short-yardage and goal-line carries with strength.', keys: ['strength', 'breakTackle', 'ballCarrying', 'runBlocking'] },
  ],
  WR: WR_GROUPS,
  TE: [
    { id: 'te-blocking', name: 'Blocking', desc: 'Controls the edge and protects in the run and pass game.', keys: ['runBlocking', 'passBlocking', 'strength', 'release'] },
    { id: 'te-possession', name: 'Possession', desc: 'Reliable hands in traffic and after the catch.', keys: ['catching', 'catchInTraffic', 'routeRunning', 'release'] },
    { id: 'te-vertical-threat', name: 'Vertical Threat', desc: 'Stretches the seam and wins downfield matchups.', keys: ['speed', 'acceleration', 'routeRunning', 'catching'] },
  ],
  LT: OL_GROUPS,
  LG: OL_GROUPS,
  C: OL_GROUPS,
  RG: OL_GROUPS,
  RT: OL_GROUPS,
  DE: EDGE_GROUPS,
  DT: DT_GROUPS,
  OLB: [
    { id: 'olb-pass-coverage', name: 'Pass Coverage', desc: 'Drops into coverage and takes away throwing lanes.', keys: ['coverage', 'awareness', 'speed', 'pursuit'] },
    { id: 'olb-run-stopper', name: 'Run Stopper', desc: 'Fills gaps and finishes tackles at the point of attack.', keys: ['tackling', 'blockShedding', 'pursuit', 'strength'] },
    { id: 'olb-speed-rusher', name: 'Speed Rusher', desc: 'Attacks the edge with speed and pursuit.', keys: ['passRush', 'speed', 'acceleration', 'pursuit'] },
  ],
  ILB: [
    { id: 'ilb-pass-coverage', name: 'Pass Coverage', desc: 'Covers tight ends and backs and closes throwing lanes.', keys: ['coverage', 'awareness', 'speed', 'pursuit'] },
    { id: 'ilb-run-stopper', name: 'Run Stopper', desc: 'Meets runners at the point of attack and sheds blocks.', keys: ['tackling', 'blockShedding', 'pursuit', 'strength'] },
    { id: 'ilb-field-general', name: 'Field General', desc: 'Diagnoses plays and keeps the front aligned.', keys: ['awareness', 'pursuit', 'tackling', 'coverage'] },
  ],
  CB: [
    { id: 'cb-man', name: 'Man', desc: 'Locks down receivers on an island.', keys: ['coverage', 'speed', 'acceleration', 'awareness'] },
    { id: 'cb-zone', name: 'Zone', desc: 'Reads the quarterback and breaks on the ball.', keys: ['coverage', 'awareness', 'pursuit', 'tackling'] },
    { id: 'cb-slot', name: 'Slot', desc: 'Handles route runners inside and helps in run support.', keys: ['tackling', 'coverage', 'pursuit', 'speed'] },
  ],
  FS: FS_GROUPS,
  SS: SS_GROUPS,
  K: [
    { id: 'k-power', name: 'Power', desc: 'Adds leg strength for long field goals and deep kickoffs.', keys: ['kickPower', 'consistency'] },
    { id: 'k-accuracy', name: 'Accuracy', desc: 'Sharpens ball striking and placement through the uprights.', keys: ['kickAccuracy', 'consistency'] },
    { id: 'k-clutch', name: 'Clutch', desc: 'Builds the calm and repeatability for late-game kicks.', keys: ['consistency', 'kickAccuracy', 'kickPower'] },
  ],
  P: [
    { id: 'p-power', name: 'Power', desc: 'Booms punts and flips the field.', keys: ['kickPower', 'consistency'] },
    { id: 'p-placement', name: 'Placement', desc: 'Pins opponents deep with directional punting.', keys: ['kickAccuracy', 'consistency'] },
    { id: 'p-consistency', name: 'Consistency', desc: 'Repeatable drops and clean contact every punt.', keys: ['consistency', 'kickPower', 'kickAccuracy'] },
  ],
  LS: [
    { id: 'ls-accuracy', name: 'Accuracy', desc: 'Delivers accurate snaps on punts and kicks.', keys: ['kickAccuracy', 'consistency'] },
    { id: 'ls-power', name: 'Power', desc: 'Adds snap velocity and range.', keys: ['kickPower', 'consistency'] },
    { id: 'ls-consistency', name: 'Consistency', desc: 'Keeps every snap on target under pressure.', keys: ['consistency', 'kickAccuracy'] },
  ],
};

/** The three upgrade groups for a position. */
export function upgradeGroupsFor(pos) {
  return UPGRADE_GROUPS[pos] ?? UPGRADE_GROUPS.RB;
}
