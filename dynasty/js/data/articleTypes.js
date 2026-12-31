/* ============================================================
   articleTypes.js — the expanded ESPN column desk
   ============================================================
   Every column here is written from the simulation: records,
   team statistics, player season lines, standings, the draft
   class and the schedule. Nothing is invented. Each spec carries
   its own cadence, so the desk publishes a rotating mix of
   columns instead of repeating the same story every week.
   ============================================================ */

const cat = (id, label, icon, tone = '') => ({ id, label, icon, tone });

export const EXTRA_CATEGORIES = Object.fromEntries([
  ['offense', 'Offense', 'chart'],
  ['defense', 'Defense', 'shield'],
  ['groundgame', 'Ground Game', 'ball'],
  ['airattack', 'Air Attack', 'bolt'],
  ['trenches', 'Trenches', 'helmet'],
  ['secondary', 'Secondary', 'lock'],
  ['linebackers', 'Linebackers', 'shield'],
  ['specialteams', 'Special Teams', 'star'],
  ['turnovers', 'Turnovers', 'swap', 'warn'],
  ['redzone', 'Red Zone', 'target'],
  ['redzonedefense', 'Red-Zone Defense', 'target'],
  ['thirddown', 'Third Down', 'chart'],
  ['discipline', 'Discipline', 'clipboard'],
  ['pace', 'Pace & Tempo', 'clock'],
  ['efficiency', 'Efficiency', 'chart', 'info'],
  ['explosives', 'Explosive Plays', 'bolt'],
  ['finishing', 'Finishing Drives', 'target'],
  ['faststarts', 'Fast Starts', 'play'],
  ['depth', 'Roster Depth', 'users'],
  ['capspace', 'Salary Cap', 'money'],
  ['contracts', 'Contracts', 'money'],
  ['frontoffice', 'Front Office', 'doc'],
  ['staff', 'Coaching Staff', 'clipboard'],
  ['playcalling', 'Play Calling', 'mic'],
  ['development', 'Player Development', 'arrowUp'],
  ['rookiewatch', 'Rookie Watch', 'star', 'gold'],
  ['sophomore', 'Sophomore Class', 'arrowUp'],
  ['veterans', 'Veterans', 'shield'],
  ['drops', 'Drops', 'warn', 'warn'],
  ['breakout', 'Breakout Watch', 'flame', 'warn'],
  ['slump', 'Slump Watch', 'arrowDown', 'bad'],
  ['comeback', 'Comeback Trail', 'heart'],
  ['injurywatch', 'Injury Watch', 'heart', 'warn'],
  ['trainingroom', 'Training Room', 'heart'],
  ['matchup', 'Matchup Breakdown', 'eye'],
  ['keys', 'Keys to the Game', 'list'],
  ['bold', 'Bold Predictions', 'sparkle', 'info'],
  ['upsets', 'Upset Alert', 'warn', 'warn'],
  ['trap', 'Trap Game', 'warn'],
  ['primetime', 'Primetime', 'sparkle', 'info'],
  ['divisionrace', 'Division Race', 'trophy'],
  ['conferencerace', 'Conference Race', 'trophy', 'gold'],
  ['wildcard', 'Wild Card Race', 'target'],
  ['tiebreaker', 'Tiebreakers', 'chart'],
  ['standings', 'Standings Watch', 'list'],
  ['schedule', 'Schedule Watch', 'calendar'],
  ['rest', 'Rest & Recovery', 'heart'],
  ['road', 'Road Trips', 'stadium'],
  ['homefield', 'Home Field', 'stadium'],
  ['fanpulse', 'Fan Pulse', 'users'],
  ['city', 'City Spotlight', 'home'],
  ['lockerroom', 'Locker Room', 'users'],
  ['teamleaders', 'Team Leaders', 'star'],
  ['captains', 'Captains', 'crown'],
  ['skillplayers', 'Skill Players', 'bolt'],
  ['draftboard', 'Draft Board', 'star'],
  ['mockdraft', 'Mock Draft', 'list'],
  ['prospects', 'Prospect Profile', 'search'],
  ['freeagency', 'Free Agency Watch', 'handshake'],
  ['tradeblock', 'Trade Block', 'swap', 'warn'],
  ['extensions', 'Contract Extensions', 'doc'],
  ['salaries', 'Player Salaries', 'money'],
  ['analytics', 'Analytics', 'chart', 'info'],
  ['filmstudy', 'Film Study', 'eye'],
  ['playbook', 'Playbook', 'doc'],
  ['routes', 'Route Tree', 'list'],
  ['protection', 'Pass Protection', 'shield'],
  ['passrush', 'Pass Rush', 'flame'],
  ['coverage', 'Coverage', 'lock'],
  ['tackling', 'Tackling', 'shield'],
  ['kicking', 'Kicking Game', 'star'],
  ['returns', 'Return Game', 'forward'],
  ['twominute', 'Two-Minute Drill', 'clock'],
  ['goalline', 'Goal Line', 'target'],
  ['trickplays', 'Trick Plays', 'sparkle'],
  ['recordwatch', 'Record Watch', 'clock'],
  ['awardsrace', 'Awards Race', 'medal', 'gold'],
  ['mvpwatch', 'MVP Watch', 'medal', 'gold'],
  ['dpoywatch', 'Defensive Player Watch', 'shield', 'gold'],
  ['roywatch', 'Rookie of the Year Watch', 'star', 'gold'],
  ['coywatch', 'Coach of the Year Watch', 'clipboard', 'gold'],
  ['playoffpush', 'Playoff Push', 'trophy', 'gold'],
  ['elimination', 'Elimination Watch', 'warn', 'bad'],
  ['clinch', 'Clinch Watch', 'check', 'good'],
  ['rivalrywatch', 'Rivalry Watch', 'flame', 'warn'],
  ['gameday', 'Gameday', 'calendar'],
  ['mondayreplay', 'Monday Replay', 'play'],
  ['qbreport', 'QB Report', 'ball'],
  ['backfield', 'Backfield', 'ball'],
  ['receivingcore', 'Receiving Corps', 'users'],
  ['olplay', 'Offensive Line Play', 'helmet'],
  ['dlplay', 'Defensive Line Play', 'helmet'],
  ['passdefense', 'Pass Defense', 'lock'],
  ['rundefense', 'Run Defense', 'shield'],
  ['scoutingreport', 'Scouting Report', 'search'],
  ['health', 'Health Report', 'heart'],
  ['loadmanagement', 'Load Management', 'clock'],
  ['youthmovement', 'Youth Movement', 'arrowUp'],
  ['veteranpresence', 'Veteran Presence', 'shield'],
  ['clutch', 'Clutch Performances', 'target', 'info'],
  ['consistency', 'Consistency Index', 'chart'],
  ['momentum', 'Momentum Meter', 'flame'],
  ['statementgames', 'Statement Games', 'bolt'],
  ['mustwin', 'Must-Win Games', 'warn', 'warn'],
].map(([id, label, icon, tone]) => [id, cat(id, label, icon, tone)]));

/* ============================================================
   SPEC BUILDERS
   ============================================================ */

const tm = (category, metric, order, pick, label, cadence, offset, minWeek, level = 'minor', author = 'dana') => ({
  id: `tm-${category}-${metric}-${pick}`,
  category, kind: 'teamMetric', metric, order, pick, label,
  cadence, offset, minWeek, level, author,
});

const pm = (category, label, metric, posGroup, cadence, offset, minWeek, opts = {}) => ({
  id: `pm-${category}-${metric}${opts.suffix ? `-${opts.suffix}` : ''}`,
  category, kind: 'playerMetric', label, metric, posGroup,
  cadence, offset, minWeek, level: opts.level ?? 'minor', author: opts.author ?? 'dana',
  minGames: opts.minGames ?? 4, minValue: opts.minValue ?? 1,
  experience: opts.experience, minAge: opts.minAge, maxAge: opts.maxAge,
});

const tg = (category, label, group, cadence, offset, minWeek, opts = {}) => ({
  id: `tg-${category}-${group}`,
  category, kind: 'teamGroup', label, group,
  cadence, offset, minWeek, level: opts.level ?? 'minor', author: opts.author ?? 'ellis',
});

const tf = (id, category, opts = {}) => ({
  id: `tf-${id}`, category, kind: 'teamFeature',
  cadence: 3, offset: 0, minWeek: 3, level: 'minor', author: 'marisol',
  ...opts,
});

/* ============================================================
   TEAM METRIC COLUMNS
   ============================================================ */

const TEAM_METRICS = [
  tm('offense', 'ppg', 'high', 'top', 'Points per game', 1, 0, 2, 'minor', 'dana'),
  tm('defense', 'papg', 'low', 'top', 'Points allowed per game', 1, 1, 2, 'minor', 'ellis'),
  tm('groundgame', 'rushYpg', 'high', 'top', 'Rushing yards per game', 2, 0, 2, 'minor', 'ellis'),
  tm('airattack', 'passYpg', 'high', 'top', 'Passing yards per game', 2, 1, 2, 'minor', 'dana'),
  tm('airattack', 'passTd', 'high', 'top', 'Passing touchdowns', 3, 0, 4, 'minor', 'dana'),
  tm('groundgame', 'rushTd', 'high', 'top', 'Rushing touchdowns', 3, 1, 4, 'minor', 'ellis'),
  tm('turnovers', 'takeaways', 'high', 'top', 'Takeaways', 2, 0, 3, 'minor', 'marcus'),
  tm('turnovers', 'giveaways', 'low', 'top', 'Fewest giveaways', 2, 1, 3, 'minor', 'marcus'),
  tm('turnovers', 'turnoverDiff', 'high', 'top', 'Turnover differential', 1, 2, 3, 'notable', 'dana'),
  tm('passrush', 'sacks', 'high', 'top', 'Sacks', 2, 0, 3, 'minor', 'ellis'),
  tm('thirddown', 'thirdDownPct', 'high', 'top', 'Third-down conversion rate', 2, 1, 3, 'minor', 'dana'),
  tm('redzone', 'redZonePct', 'high', 'top', 'Red-zone touchdown rate', 2, 0, 4, 'minor', 'ellis'),
  tm('discipline', 'penaltyYds', 'low', 'top', 'Fewest penalty yards', 3, 0, 2, 'minor', 'ben'),
  tm('pace', 'plays', 'high', 'top', 'Plays per game', 3, 1, 4, 'minor', 'dana'),
  tm('pace', 'passRate', 'high', 'top', 'Pass rate', 3, 2, 5, 'minor', 'dana'),
  tm('groundgame', 'rushRate', 'high', 'top', 'Run rate', 3, 0, 5, 'minor', 'ellis'),
  tm('efficiency', 'pointsPerPlay', 'high', 'top', 'Points per play', 2, 1, 4, 'notable', 'dana'),
  tm('efficiency', 'firstDowns', 'high', 'top', 'First downs per game', 3, 2, 3, 'minor', 'dana'),
  tm('finishing', 'timeOfPossession', 'high', 'top', 'Time of possession', 3, 0, 4, 'minor', 'dana'),
  tm('kicking', 'fgPct', 'high', 'top', 'Field-goal percentage', 3, 1, 4, 'minor', 'ben'),
  tm('specialteams', 'puntAvg', 'high', 'top', 'Punt average', 3, 2, 4, 'minor', 'ben'),
  tm('airattack', 'passAtt', 'high', 'top', 'Pass attempts', 4, 0, 5, 'minor', 'dana'),
  tm('groundgame', 'rushAtt', 'high', 'top', 'Rush attempts', 4, 1, 5, 'minor', 'ellis'),
  tm('redzone', 'redZoneAtt', 'high', 'top', 'Red-zone trips', 4, 2, 5, 'minor', 'dana'),
  tm('defense', 'papg', 'low', 'bottom', 'Most points allowed per game', 3, 0, 4, 'minor', 'marcus'),
  tm('passrush', 'sacks', 'high', 'bottom', 'Fewest sacks', 4, 0, 6, 'minor', 'ellis'),
  tm('discipline', 'penalties', 'high', 'bottom', 'Most penalties', 3, 1, 4, 'minor', 'ben'),
  tm('offense', 'ppg', 'high', 'bottom', 'Lowest scoring offense', 3, 1, 5, 'minor', 'marcus'),
  tm('redzonedefense', 'papg', 'low', 'top', 'Scoring defense', 4, 2, 5, 'minor', 'ellis'),
  tm('explosives', 'passYpg', 'high', 'top', 'Explosive passing attack', 4, 0, 6, 'minor', 'dana'),
  tm('consistency', 'turnoverDiff', 'high', 'top', 'Ball security', 4, 1, 6, 'minor', 'jonah'),
];

/* ============================================================
   PLAYER METRIC COLUMNS
   ============================================================ */

const PLAYER_METRICS = [
  pm('airattack', 'Passing yards', 'passYds', 'QB', 1, 0, 2, { minValue: 500, level: 'notable', author: 'dana' }),
  pm('airattack', 'Passing touchdowns', 'passTD', 'QB', 2, 0, 3, { minValue: 4, author: 'dana' }),
  pm('qbreport', 'Pass completions', 'passCmp', 'QB', 2, 1, 3, { minValue: 40 }),
  pm('qbreport', 'Rushing yards by quarterbacks', 'rushYds', 'QB', 3, 2, 4, { minValue: 50, author: 'marcus' }),
  pm('groundgame', 'Rushing yards', 'rushYds', 'RB', 1, 1, 2, { minValue: 150, level: 'notable', author: 'ellis' }),
  pm('groundgame', 'Rushing touchdowns', 'rushTD', 'RB', 2, 1, 3, { minValue: 2, author: 'ellis' }),
  pm('groundgame', 'Carries', 'rushAtt', 'RB', 3, 0, 3, { minValue: 30 }),
  pm('backfield', 'Receiving yards from running backs', 'recYds', 'RB', 3, 2, 4, { minValue: 50 }),
  pm('airattack', 'Receiving yards', 'recYds', 'WR', 1, 2, 2, { minValue: 150, level: 'notable', author: 'dana' }),
  pm('airattack', 'Receptions', 'rec', 'WR', 2, 2, 3, { minValue: 12, author: 'dana' }),
  pm('airattack', 'Receiving touchdowns', 'recTD', 'WR', 2, 0, 3, { minValue: 2, author: 'dana' }),
  pm('receivingcore', 'Targets', 'targets', 'WR', 3, 1, 4, { minValue: 20 }),
  pm('receivingcore', 'Tight end receiving yards', 'recYds', 'TE', 3, 0, 4, { minValue: 80, posGroup: 'TE' }),
  pm('drops', 'Drops', 'drops', 'WR', 4, 2, 5, { minValue: 2, suffix: 'drops', author: 'ellis' }),
  pm('passrush', 'Sacks', 'defSacks', 'DL', 1, 3, 2, { minValue: 1, level: 'notable', author: 'ellis' }),
  pm('passrush', 'Sacks by linebackers', 'defSacks', 'LB', 3, 0, 4, { minValue: 1, suffix: 'lb', author: 'ellis' }),
  pm('coverage', 'Interceptions', 'ints', 'DB', 2, 1, 3, { minValue: 1, author: 'marcus' }),
  pm('coverage', 'Pass deflections', 'pd', 'DB', 3, 2, 4, { minValue: 3, author: 'ellis' }),
  pm('tackling', 'Tackles', 'tackles', 'DEF', 2, 0, 3, { minValue: 20, author: 'ellis' }),
  pm('rundefense', 'Tackles for loss', 'tfl', 'DL', 3, 1, 4, { minValue: 2, author: 'ellis' }),
  pm('turnovers', 'Forced fumbles', 'ff', 'DEF', 3, 2, 4, { minValue: 1, author: 'marcus' }),
  pm('coverage', 'Defensive touchdowns', 'defTD', 'DEF', 4, 0, 4, { minValue: 1, author: 'marcus' }),
  pm('kicking', 'Field goals made', 'fgMade', 'K', 2, 2, 3, { minValue: 3, author: 'ben' }),
  pm('kicking', 'Longest field goal', 'longFG', 'K', 4, 1, 4, { minValue: 40, author: 'ben' }),
  pm('specialteams', 'Punt yards', 'puntYds', 'P', 3, 1, 4, { minValue: 300, author: 'ben' }),
  pm('specialteams', 'Punts inside the 20', 'inside20', 'P', 3, 2, 4, { minValue: 3, author: 'ben' }),
  pm('rookiewatch', 'Rookie passing yards', 'passYds', 'QB', 2, 0, 3, { experience: 0, minValue: 200, level: 'notable', author: 'grace', suffix: 'rookie' }),
  pm('rookiewatch', 'Rookie rushing yards', 'rushYds', 'RB', 2, 1, 3, { experience: 0, minValue: 80, level: 'notable', author: 'grace', suffix: 'rookie' }),
  pm('rookiewatch', 'Rookie receiving yards', 'recYds', 'WR', 2, 2, 3, { experience: 0, minValue: 80, level: 'notable', author: 'grace', suffix: 'rookie' }),
  pm('rookiewatch', 'Rookie sacks', 'defSacks', 'DEF', 3, 0, 4, { experience: 0, minValue: 1, author: 'grace', suffix: 'rookie' }),
  pm('roywatch', 'Rookie of the Year case', 'recYds', 'WR', 2, 0, 5, { experience: 0, minValue: 100, level: 'notable', author: 'grace', suffix: 'roy' }),
  pm('sophomore', 'Sophomore receiving yards', 'recYds', 'WR', 3, 1, 4, { experience: 1, minValue: 80, author: 'grace', suffix: 'soph' }),
  pm('sophomore', 'Sophomore passing yards', 'passYds', 'QB', 3, 2, 4, { experience: 1, minValue: 300, author: 'grace', suffix: 'soph' }),
  pm('breakout', 'Breakout receiving yards', 'recYds', 'WR', 2, 0, 4, { experience: 2, minValue: 100, author: 'marisol', suffix: 'breakout' }),
  pm('breakout', 'Breakout sacks', 'defSacks', 'DEF', 3, 1, 4, { experience: 2, minValue: 1, author: 'marisol', suffix: 'breakout' }),
  pm('veterans', 'Veteran tackles', 'tackles', 'DEF', 4, 0, 3, { minAge: 30, minValue: 15, author: 'ben', suffix: 'vet' }),
  pm('veterans', 'Veteran receiving yards', 'recYds', 'WR', 4, 1, 3, { minAge: 30, minValue: 80, author: 'ben', suffix: 'vet' }),
  pm('teamleaders', 'Team passing leader', 'passYds', 'QB', 3, 0, 3, { minValue: 100, author: 'dana' }),
  pm('olplay', 'Pancake blocks', 'pancakes', 'OL', 4, 1, 4, { minValue: 1, author: 'ellis' }),
];

/* ============================================================
   POSITION GROUP COLUMNS
   ============================================================ */

const TEAM_GROUPS = [
  tg('qbreport', 'Quarterback room', 'QB', 2, 0, 2, { author: 'dana' }),
  tg('olplay', 'Offensive line', 'OL', 2, 1, 2, { author: 'ellis' }),
  tg('dlplay', 'Defensive line', 'DL', 2, 0, 2, { author: 'ellis' }),
  tg('linebackers', 'Linebacker corps', 'LB', 2, 1, 3, { author: 'ellis' }),
  tg('secondary', 'Secondary', 'DB', 2, 0, 3, { author: 'marcus' }),
  tg('skillplayers', 'Skill positions', 'SKILL', 3, 1, 3, { author: 'dana' }),
  tg('specialteams', 'Special teams', 'ST', 3, 2, 3, { author: 'ben' }),
  tg('depth', 'Roster depth', 'ALL', 4, 0, 4, { author: 'jonah' }),
];

/* ============================================================
   RACE, DRAFT, AWARD AND FRONT OFFICE COLUMNS
   ============================================================ */

const RACE_SPECS = [
  ...Array.from({ length: 4 }, (_, i) => ({
    id: `divisionrace-${i}`, category: 'divisionrace', kind: 'division',
    cadence: 4, offset: i, minWeek: 3, level: 'minor', author: 'jonah',
  })),
  { id: 'conferencerace-afc', category: 'conferencerace', kind: 'conference', conf: 'AFC', cadence: 3, offset: 0, minWeek: 4, level: 'notable', author: 'jonah' },
  { id: 'conferencerace-nfc', category: 'conferencerace', kind: 'conference', conf: 'NFC', cadence: 3, offset: 1, minWeek: 4, level: 'notable', author: 'jonah' },
  { id: 'standings-1', category: 'standings', kind: 'standings', conf: 'AFC', cadence: 2, offset: 0, minWeek: 2, level: 'minor', author: 'priya' },
  { id: 'standings-2', category: 'standings', kind: 'standings', conf: 'NFC', cadence: 2, offset: 1, minWeek: 2, level: 'minor', author: 'priya' },
  { id: 'wildcard-afc', category: 'wildcard', kind: 'wildcard', conf: 'AFC', cadence: 3, offset: 1, minWeek: 8, level: 'notable', author: 'jonah' },
  { id: 'wildcard-nfc', category: 'wildcard', kind: 'wildcard', conf: 'NFC', cadence: 3, offset: 2, minWeek: 8, level: 'notable', author: 'jonah' },
  { id: 'tiebreaker', category: 'tiebreaker', kind: 'tiebreak', cadence: 4, offset: 2, minWeek: 10, level: 'minor', author: 'jonah' },
  { id: 'playoffpush-1', category: 'playoffpush', kind: 'wildcard', conf: 'AFC', cadence: 3, offset: 0, minWeek: 10, level: 'notable', author: 'marcus' },
  { id: 'playoffpush-2', category: 'playoffpush', kind: 'wildcard', conf: 'NFC', cadence: 3, offset: 0, minWeek: 10, level: 'notable', author: 'marcus' },
  { id: 'elimination-1', category: 'elimination', kind: 'elimination', conf: 'AFC', cadence: 3, offset: 2, minWeek: 9, level: 'minor', author: 'priya' },
  { id: 'elimination-2', category: 'elimination', kind: 'elimination', conf: 'NFC', cadence: 3, offset: 0, minWeek: 9, level: 'minor', author: 'priya' },
  { id: 'clinch-1', category: 'clinch', kind: 'clinch', conf: 'AFC', cadence: 2, offset: 0, minWeek: 11, level: 'notable', author: 'priya' },
  { id: 'clinch-2', category: 'clinch', kind: 'clinch', conf: 'NFC', cadence: 2, offset: 1, minWeek: 11, level: 'notable', author: 'priya' },
  { id: 'schedule-1', category: 'schedule', kind: 'schedule', cadence: 3, offset: 0, minWeek: 4, level: 'minor', author: 'jonah' },
  { id: 'schedule-2', category: 'schedule', kind: 'schedule', cadence: 3, offset: 1, minWeek: 4, level: 'minor', author: 'jonah' },
  { id: 'schedule-3', category: 'schedule', kind: 'schedule', cadence: 3, offset: 2, minWeek: 4, level: 'minor', author: 'jonah' },
  { id: 'mustwin-1', category: 'mustwin', kind: 'streak', mode: 'cold', cadence: 2, offset: 1, minWeek: 7, level: 'notable', author: 'marcus' },
  { id: 'momentum-1', category: 'momentum', kind: 'streak', mode: 'hot', cadence: 2, offset: 0, minWeek: 3, level: 'minor', author: 'marcus' },
  { id: 'slump-1', category: 'slump', kind: 'streak', mode: 'cold', cadence: 3, offset: 0, minWeek: 3, level: 'minor', author: 'marcus' },
  { id: 'statement-1', category: 'statementgames', kind: 'matchup', mode: 'top', cadence: 2, offset: 0, minWeek: 2, level: 'notable', author: 'marcus' },
  { id: 'rivalrywatch-1', category: 'rivalrywatch', kind: 'matchup', mode: 'rivalry', cadence: 2, offset: 1, minWeek: 2, level: 'notable', author: 'ben' },
  { id: 'primetime-1', category: 'primetime', kind: 'matchup', mode: 'primetime', cadence: 3, offset: 0, minWeek: 3, level: 'minor', author: 'marisol' },
  { id: 'upsets-1', category: 'upsets', kind: 'matchup', mode: 'close', cadence: 2, offset: 0, minWeek: 2, level: 'minor', author: 'jonah' },
  { id: 'trap-1', category: 'trap', kind: 'matchup', mode: 'trap', cadence: 3, offset: 1, minWeek: 4, level: 'minor', author: 'marcus' },
  { id: 'gameday-1', category: 'gameday', kind: 'matchup', mode: 'division', cadence: 2, offset: 1, minWeek: 1, level: 'minor', author: 'ben' },
  { id: 'mondayreplay-1', category: 'mondayreplay', kind: 'monday', cadence: 1, offset: 0, minWeek: 1, level: 'minor', author: 'ellis' },
  { id: 'keys-1', category: 'keys', kind: 'matchup', mode: 'top', cadence: 3, offset: 2, minWeek: 3, level: 'minor', author: 'ellis' },
  { id: 'bold-1', category: 'bold', kind: 'matchup', mode: 'top', cadence: 3, offset: 0, minWeek: 2, level: 'minor', author: 'marcus' },
  { id: 'matchup-1', category: 'matchup', kind: 'matchup', mode: 'division', cadence: 2, offset: 0, minWeek: 2, level: 'minor', author: 'ellis' },
];

const COACH_SPECS = [
  { id: 'coywatch-1', category: 'coywatch', kind: 'coach', mode: 'top', cadence: 3, offset: 0, minWeek: 4, level: 'notable', author: 'ruth' },
  { id: 'staff-1', category: 'staff', kind: 'coach', mode: 'top', cadence: 3, offset: 1, minWeek: 3, level: 'minor', author: 'ruth' },
  { id: 'staff-2', category: 'staff', kind: 'coach', mode: 'hotseat', cadence: 3, offset: 2, minWeek: 4, level: 'minor', author: 'marcus' },
  { id: 'frontoffice-1', category: 'frontoffice', kind: 'coach', mode: 'top', cadence: 4, offset: 2, minWeek: 4, level: 'minor', author: 'tommy' },
  { id: 'playcalling-1', category: 'playcalling', kind: 'coach', mode: 'hotseat', cadence: 4, offset: 0, minWeek: 4, level: 'minor', author: 'ellis' },
  { id: 'development-1', category: 'development', kind: 'rookiewatch', cadence: 3, offset: 1, minWeek: 4, level: 'minor', author: 'grace' },
];

const DRAFT_SPECS = [
  { id: 'draftboard-1', category: 'draftboard', kind: 'draft', mode: 'board', cadence: 2, offset: 0, minWeek: 1, level: 'minor', author: 'grace' },
  { id: 'mockdraft-1', category: 'mockdraft', kind: 'draft', mode: 'mock', cadence: 3, offset: 1, minWeek: 3, level: 'minor', author: 'grace' },
  { id: 'prospects-qb', category: 'prospects', kind: 'draft', mode: 'pos', pos: 'QB', cadence: 4, offset: 0, minWeek: 2, level: 'minor', author: 'grace' },
  { id: 'prospects-wr', category: 'prospects', kind: 'draft', mode: 'pos', pos: 'WR', cadence: 4, offset: 1, minWeek: 2, level: 'minor', author: 'grace' },
  { id: 'prospects-edge', category: 'prospects', kind: 'draft', mode: 'pos', pos: 'DE', cadence: 4, offset: 2, minWeek: 2, level: 'minor', author: 'grace' },
  { id: 'prospects-db', category: 'prospects', kind: 'draft', mode: 'pos', pos: 'CB', cadence: 4, offset: 3, minWeek: 2, level: 'minor', author: 'grace' },
  { id: 'scoutingreport-1', category: 'scoutingreport', kind: 'draft', mode: 'board', cadence: 3, offset: 2, minWeek: 4, level: 'minor', author: 'grace' },
];

const AWARD_SPECS = [
  { id: 'mvpwatch-1', category: 'mvpwatch', kind: 'award', award: 'MVP', cadence: 2, offset: 0, minWeek: 7, level: 'notable', author: 'priya' },
  { id: 'dpoywatch-1', category: 'dpoywatch', kind: 'award', award: 'DPOY', cadence: 2, offset: 1, minWeek: 7, level: 'notable', author: 'priya' },
  { id: 'roywatch-1', category: 'roywatch', kind: 'award', award: 'OROY', cadence: 2, offset: 1, minWeek: 5, level: 'notable', author: 'grace' },
  { id: 'roywatch-2', category: 'roywatch', kind: 'award', award: 'DROY', cadence: 2, offset: 0, minWeek: 5, level: 'notable', author: 'grace' },
  { id: 'awardsrace-1', category: 'awardsrace', kind: 'award', award: 'OPOY', cadence: 2, offset: 0, minWeek: 8, level: 'notable', author: 'priya' },
  { id: 'awardsrace-2', category: 'awardsrace', kind: 'award', award: 'MVP', cadence: 3, offset: 1, minWeek: 10, level: 'notable', author: 'dana' },
];

const FRONT_OFFICE_SPECS = [
  { id: 'freeagency-1', category: 'freeagency', kind: 'freeAgency', cadence: 2, offset: 0, minWeek: 5, level: 'minor', author: 'tommy' },
  { id: 'freeagency-2', category: 'freeagency', kind: 'freeAgency', cadence: 3, offset: 1, minWeek: 8, level: 'minor', author: 'tommy' },
  { id: 'tradeblock-1', category: 'tradeblock', kind: 'tradeBlock', cadence: 2, offset: 0, minWeek: 4, level: 'minor', author: 'tommy' },
  { id: 'tradeblock-2', category: 'tradeblock', kind: 'tradeBlock', cadence: 3, offset: 1, minWeek: 7, level: 'minor', author: 'tommy' },
  { id: 'injurywatch-1', category: 'injurywatch', kind: 'injuryImpact', cadence: 2, offset: 0, minWeek: 2, level: 'minor', author: 'ben' },
  { id: 'health-1', category: 'health', kind: 'injuryImpact', cadence: 3, offset: 1, minWeek: 4, level: 'minor', author: 'ben' },
  { id: 'trainingroom-1', category: 'trainingroom', kind: 'injuryImpact', cadence: 3, offset: 2, minWeek: 3, level: 'minor', author: 'ben' },
  { id: 'capspace-1', category: 'capspace', kind: 'roster', mode: 'cap', cadence: 3, offset: 0, minWeek: 4, level: 'minor', author: 'tommy' },
  { id: 'contracts-1', category: 'contracts', kind: 'roster', mode: 'contracts', cadence: 3, offset: 1, minWeek: 5, level: 'minor', author: 'tommy' },
  { id: 'extensions-1', category: 'extensions', kind: 'roster', mode: 'contracts', cadence: 3, offset: 2, minWeek: 6, level: 'minor', author: 'tommy' },
  { id: 'salaries-1', category: 'salaries', kind: 'roster', mode: 'cap', cadence: 4, offset: 1, minWeek: 4, level: 'minor', author: 'jonah' },
  { id: 'recordwatch-1', category: 'recordwatch', kind: 'roster', mode: 'leaders', cadence: 3, offset: 0, minWeek: 6, level: 'minor', author: 'ruth' },
  { id: 'recordwatch-2', category: 'recordwatch', kind: 'roster', mode: 'leaders', cadence: 4, offset: 2, minWeek: 9, level: 'minor', author: 'ruth' },
  { id: 'teamleaders-1', category: 'teamleaders', kind: 'roster', mode: 'leaders', cadence: 2, offset: 1, minWeek: 3, level: 'minor', author: 'marisol' },
];

/* ============================================================
   TEAM FEATURE COLUMNS — one written angle per article type
   ============================================================ */

const TEAM_FEATURES = [
  tf('analytics', 'analytics', {
    cadence: 2, offset: 0, minWeek: 3, author: 'jonah',
    headline: 'Analytics desk: {team} at {record} by the numbers',
    dek: 'What the underlying stats say about {team}.',
    body: [
      'The spreadsheet version of {team} starts with a {record} record and {ppg} points per game. The efficiency numbers put {coach} and his staff in the middle of the league conversation, with real strengths and real holes still on the page.',
      '{player} is the name the model likes most on this roster. The production is not a small-sample fluke: the usage and the efficiency line up for {team}.',
      'The next test is {opp} ({oppRecord}). The model says this is a game where {team} can control the math if they win the turnover battle and finish drives.',
      'Numbers are a map, not a result. {team} still have to go out and play the game against {opp}.',
    ],
  }),
  tf('filmstudy', 'filmstudy', {
    cadence: 2, offset: 1, minWeek: 2, author: 'ellis',
    headline: 'Film study: what the tape shows for {team}',
    dek: 'Breaking down the {team} tape before {opp}.',
    body: [
      'Turn on the {team} tape and the first thing that jumps out is how {coach} has this team playing on first down. The alignment and the effort are consistent from snap to snap, and it is why {team} are {record}.',
      '{player} is the focal point for {team}. Defenses have to account for him on every play, and that opens up space for everyone around him.',
      'The weakness on film is the details in the fourth quarter. {coach} has to clean up the late-game execution against {opp} ({oppRecord}) once the game gets tight.',
      'Film does not lie, and the {team} tape says this is a team that is close to putting together a complete game.',
    ],
  }),
  tf('playbook', 'playbook', {
    cadence: 3, offset: 0, minWeek: 3, author: 'ellis',
    headline: 'Playbook: inside the {team} game plan',
    dek: 'How {coach} is shaping the {team} scheme.',
    body: [
      'The {team} playbook under {coach} is built on preparation. The staff scripts the first series every week and {team} have been efficient with those early plays.',
      '{player} is the chess piece the plan revolves around. Whether it is a route, a carry or a look that pulls a defender out of the box, the {team} staff finds ways to get him the ball.',
      'Against {opp} ({oppRecord}), the challenge is adjustment. The best schemes answer what the defense does after the first drive.',
      'The {team} players deserve credit for execution. Great calls do not matter without the guys blocking and tackling on the field.',
    ],
  }),
  tf('routes', 'routes', {
    cadence: 3, offset: 1, minWeek: 3, author: 'ellis',
    headline: 'Route tree: how {team} are winning in the passing game',
    dek: '{player} and the {team} receivers under the microscope.',
    body: [
      '{team} are {record}, and the passing game is a big reason. The route combinations under {coach} are designed to create space for {player} and force the defense to make a choice on every down.',
      'The timing is the key. The {team} quarterbacks and receivers are on the same page, and that is why the offense has been able to move the chains at {ppg} points per game.',
      'Against {opp} ({oppRecord}), {team} will need to beat pressure early and keep the chains moving with quick throws.',
      'This offense is not flashy. It is a route tree and a plan, and it works.',
    ],
  }),
  tf('protection', 'protection', {
    cadence: 3, offset: 0, minWeek: 3, author: 'ellis',
    headline: 'Pass protection: inside the {team} offensive line',
    dek: 'How the {coach} staff is protecting the passer for {team}.',
    body: [
      'The {team} offensive line is the quiet reason the team is {record}. The protection calls under {coach} have given the quarterbacks enough time to make plays for {player} and the passing game.',
      'It is not just the bags and the schedule. The {team} line has been disciplined with protection calls and assignment across the interior.',
      'Against {opp} ({oppRecord}), the {team} front has to communicate through the noise and pick up every stunt.',
      'Offensive line is the position where stats hide the truth. Watch the {team} protection on third down and you will see why {coach} trusts this group.',
    ],
  }),
  tf('twominute', 'twominute', {
    cadence: 3, offset: 2, minWeek: 4, author: 'ellis',
    headline: 'Two-minute drill: how {team} operate with the clock',
    dek: 'The end-of-half plan for {coach} and {team}.',
    body: [
      'The two-minute drill for {team} starts with organization. {coach} has a plan for every timeout and every sideline throw, and the players have bought into it at {record}.',
      '{player} is the safety valve on those late-half scrambles. Getting him the ball in space is the first read when the clock is short.',
      'The next test, {opp} ({oppRecord}), is the kind of game where two-minute execution can decide it.',
      'Close games in this league come down to the final two minutes. {team} know that better than most.',
    ],
  }),
  tf('goalline', 'goalline', {
    cadence: 3, offset: 0, minWeek: 4, author: 'ellis',
    headline: 'Goal line: the {team} red-zone plan',
    dek: 'Inside the short-yardage and goal-line approach of {coach}.',
    body: [
      'The {team} goal-line plan is simple: win the line of scrimmage and finish drives. {team} have leaned on that identity on the way to {record}, with {player} as the physical presence in short yardage.',
      'The numbers matter here. Red-zone trips only count when they turn into touchdowns, and {team} have been working on that side of the ball all season under {coach}.',
      'Against {opp} ({oppRecord}), points will be at a premium. The {team} staff has to trust their short-yardage package.',
      'Goal-line football is about want-to. {team} have the size for it, and this week will test whether they have the approach.',
    ],
  }),
  tf('trickplays', 'trickplays', {
    cadence: 4, offset: 1, minWeek: 5, author: 'marisol',
    headline: 'Trick plays and pressure points for {team}',
    dek: 'The creative calls {coach} keeps in the {team} notebook.',
    body: [
      'The {team} staff under {coach} is not afraid of a wrinkle. Whether it is a formation, a motion or a call after a timeout, the {team} coaches have shown they are willing to keep opponents guessing at {record}.',
      '{player} is usually involved. Getting the ball into the hands of the player the defense is not ready for is the point of every special call.',
      'Against {opp} ({oppRecord}), keep an eye on third down and the edges of the formation. That is where the {team} staff likes to reach into the notebook.',
      'You do not need to trick teams to win in this league, but a well-timed call can change a Sunday for {team}.',
    ],
  }),
  tf('homefield', 'homefield', {
    cadence: 3, offset: 1, minWeek: 2, author: 'ben',
    headline: 'Home field: why {city} is a tough trip for visitors',
    dek: '{team} at home, {record} on the season.',
    body: [
      'The {city} crowd gives {team} a real edge. The building is loud on third down, and the players feed off the energy on the way to {record}.',
      '{coach} has emphasized protecting the {team} home field all season. Every trip to {city} is a chance to reward the fans who show up in the weather.',
      'The next test is {opp} ({oppRecord}). The {team} staff expects a loud building all afternoon.',
      'Home field is not a guarantee, but it is a factor. {team} know what they have in {city}.',
    ],
  }),
  tf('road', 'road', {
    cadence: 3, offset: 2, minWeek: 3, author: 'ben',
    headline: 'Road trips: the {team} challenge away from {city}',
    dek: 'How {coach} prepares {team} for opponents on the road.',
    body: [
      'Life on the road is different. {team} are {record}, and the schedule has forced {coach} and the staff to manage travel, noise and routine carefully.',
      'The {team} veterans know how to handle the noise. {player} has seen enough road games to help the younger players stay calm.',
      'The next road challenge comes against {opp} ({oppRecord}). The {team} staff will have the routine and the travel plan ready.',
      'Good teams win at home. Great teams can win anywhere. {team} are still testing which one they are.',
    ],
  }),
  tf('city', 'city', {
    cadence: 4, offset: 0, minWeek: 3, author: 'ben',
    headline: 'City spotlight: what {team} mean to {city}',
    dek: 'The connection between {team} and their city.',
    body: [
      'For the people of {city}, the {team} are more than a football team. The games are the rhythms of the fall, and the players carry that responsibility at {record}.',
      '{player} is the name children in {city} are wearing on their jerseys. The community has noticed how {coach} and his team carry themselves.',
      'The next chance to give the city something to celebrate is against {opp} ({oppRecord}).',
      'The bond between {team} and {city} does not go away after one loss or one win. It is a long relationship.',
    ],
  }),
  tf('fanpulse', 'fanpulse', {
    cadence: 3, offset: 1, minWeek: 2, author: 'marisol',
    headline: 'Fan pulse: what {city} is saying about {team}',
    dek: '{team} at {record}: the mood around the fan base.',
    body: [
      'The {team} fan base has opinions, and they are not shy about them. At {record}, and with {coach} on the sideline, the conversation in {city} is about consistency.',
      'Fans love watching {player} play. The effort and the production are the reason people keep showing up and tuning in.',
      'The next game against {opp} ({oppRecord}) will shape how the {city} faithful feel about the rest of the season.',
      'Winning changes everything in {city}. {team} know that better than anyone.',
    ],
  }),
  tf('lockerroom', 'lockerroom', {
    cadence: 4, offset: 1, minWeek: 3, author: 'marisol',
    headline: 'Inside the locker room: how {team} stay together',
    dek: 'The chemistry behind {team} at {record}.',
    body: [
      'Every locker room says it is close. The {team} players actually seem to mean it, and {coach} has built a culture where veterans and young players hold each other accountable.',
      '{player} is one of the voices the team listens to. When things get tight, the {team} players look to him.',
      'The next challenge is {opp} ({oppRecord}), and the locker room seems ready for it.',
      'Chemistry does not win games by itself, but it helps {team} survive the hard weeks.',
    ],
  }),
  tf('captains', 'captains', {
    cadence: 4, offset: 2, minWeek: 4, author: 'ruth',
    headline: 'Captains: the leaders {team} lean on',
    dek: 'The player leadership behind {team} at {record}.',
    body: [
      'The captains for {team} set the standard every day. {coach} can coach the scheme, but the players running the locker room are the ones who carry the message.',
      '{player} is the face of that group. His work on the field and his presence in the building are why {team} have stayed steady.',
      'Against {opp} ({oppRecord}), the {team} captains will be the ones keeping the sideline calm if the game gets tight.',
      'Leadership shows up in small moments. {team} have those players in {city}.',
    ],
  }),
  tf('youthmovement', 'youthmovement', {
    cadence: 4, offset: 0, minWeek: 5, author: 'grace',
    headline: 'Youth movement: the young players driving {team}',
    dek: 'How {coach} is building {team} with young talent.',
    body: [
      '{team} are {record}, and one of the bright spots is the young core. The {team} staff under {coach} has given real snaps to players learning on the job.',
      '{player} is at the front of that group. The upside is obvious, and the production is starting to match the potential for {team}.',
      'The next test against {opp} ({oppRecord}) is another chance for the young players to grow.',
      'Developing young talent is how {team} will stay competitive. The process is already showing results.',
    ],
  }),
  tf('veteranpresence', 'veteranpresence', {
    cadence: 4, offset: 1, minWeek: 4, author: 'ruth',
    headline: 'Veteran presence: the steady hands for {team}',
    dek: 'The experienced players holding the {team} locker room together.',
    body: [
      'Every good team needs veterans who have been through the long season. {team} are {record}, and the older players have helped {coach} keep the standards high.',
      '{player} is one of those steady hands. The {team} coaching staff trusts him in every situation.',
      'Against {opp} ({oppRecord}), experience matters when the game gets loud and the margins get thin.',
      'You cannot put a price on veteran leadership. The {team} roster has it.',
    ],
  }),
  tf('clutch', 'clutch', {
    cadence: 3, offset: 1, minWeek: 4, author: 'marisol',
    headline: 'Clutch watch: who {team} trusts when it matters',
    dek: 'The late-game performers for {team} at {record}.',
    body: [
      'The fourth quarter is where reputations are made. {team} are {record}, and the players who want the ball in the biggest moments are the reason for the close wins.',
      '{player} has been the go-to player for {coach} when the game is on the line. The {team} staff has shown complete trust in him.',
      'Against {opp} ({oppRecord}), that trust will be tested again.',
      'Clutch is not a personality. It is preparation meeting an opportunity. {team} have prepared for moments like this.',
    ],
  }),
  tf('rest', 'rest', {
    cadence: 4, offset: 2, minWeek: 5, author: 'ben',
    headline: 'Rest and recovery: how {team} manage the long season',
    dek: 'The body management plan for {coach} and {team}.',
    body: [
      'The season is a grind. {team} are {record}, and the {coach} staff has to balance practice, film and recovery to keep the roster ready for the stretch run.',
      '{player} is one of the players the {team} trainers manage carefully. Keeping him fresh for {opp} and the weeks ahead matters.',
      'The next opponent is {opp} ({oppRecord}), and {team} will need fresh legs.',
      'Rest is part of the plan in this league. {team} are learning how to manage it.',
    ],
  }),
  tf('loadmanagement', 'loadmanagement', {
    cadence: 4, offset: 0, minWeek: 6, author: 'ben',
    headline: 'Load management: the week-to-week plan for {team}',
    dek: 'How {coach} is managing snaps for {team} at {record}.',
    body: [
      'Snap counts are a real part of coaching. {team} have to manage the workload for their best players while still chasing wins at {record}.',
      '{player} is at the center of that conversation. The {team} staff has to keep his impact on the field without wearing him down.',
      'The next game against {opp} ({oppRecord}) will show how {coach} balances freshness and urgency.',
      'The best teams manage the marathon. {team} are trying to do exactly that.',
    ],
  }),
  tf('o-lineplay', 'olplay', {
    cadence: 4, offset: 1, minWeek: 4, author: 'ellis',
    headline: 'In the trenches: the {team} offensive line report',
    dek: 'How the {team} front five are playing at {record}.',
    body: [
      'Everything starts up front. The {team} offensive line has given {coach} and this offense a foundation at {record}, and the film shows a group that plays with good pad level and communication.',
      '{player} is the leader of that room. The {team} run game and pass protection both run through the big men in the middle.',
      'The next challenge is {opp} ({oppRecord}). Winning the line of scrimmage will decide how this one feels.',
      'The {team} skill players get the highlights. The offensive line does the work that makes them possible.',
    ],
  }),
  tf('dlplay', 'dlplay', {
    cadence: 4, offset: 2, minWeek: 4, author: 'ellis',
    headline: 'Defensive line play: how {team} are winning up front',
    dek: 'The {team} pass rush and run defense at {record}.',
    body: [
      'The {team} defensive front is the engine of this team. {coach} has those players firing off the ball, and it is why the defense has given the offense a chance every week.',
      '{player} is the tone-setter up front. The {team} staff can count on him to win his matchup and disrupt the pocket.',
      'Against {opp} ({oppRecord}), the {team} line has to stay disciplined against draws and screens.',
      'Pressure changes everything. {team} have built a defense around that idea.',
    ],
  }),
  tf('passdefense', 'passdefense', {
    cadence: 4, offset: 0, minWeek: 4, author: 'marcus',
    headline: 'Pass defense: the {team} plan against the air attack',
    dek: 'Inside the {team} coverage at {record}.',
    body: [
      'The {team} pass defense has been tested all season. At {record}, {coach} and his staff have had to find answers against the best quarterbacks on the schedule.',
      '{player} is the leader of the {team} secondary, and the communication in the back end starts with him.',
      'The next challenge is {opp} ({oppRecord}). The {team} coverage will have to hold up when the quarterback extends plays.',
      'Defending the pass is about trust. {team} are still building theirs.',
    ],
  }),
  tf('rundefense', 'rundefense', {
    cadence: 4, offset: 1, minWeek: 4, author: 'ellis',
    headline: 'Run defense: inside the {team} front seven',
    dek: 'How the {team} defense is handling the run at {record}.',
    body: [
      'Stopping the run is about want-to and discipline. The {team} front seven under {coach} has shown both at times this season on the way to {record}.',
      '{player} is the player who sets the edge and makes the {team} defense go. The staff needs him around the ball on early downs.',
      'Against {opp} ({oppRecord}), the {team} defense has to win first down and put the offense behind the chains.',
      'If {team} stop the run, everything else on defense gets easier.',
    ],
  }),
  tf('explosives', 'explosives', {
    cadence: 4, offset: 2, minWeek: 5, author: 'dana',
    headline: 'Explosive plays: where {team} find the big gains',
    dek: 'The chunk plays behind {team} at {record}.',
    body: [
      'Explosive plays change games. {team} are {record}, and the offense under {coach} has found ways to create big gains through {player}.',
      'The production is not an accident. The {team} staff schemes touches for its best players and trusts them to win in space.',
      'Against {opp} ({oppRecord}), {team} will look for the same matchups that produced those chunk plays.',
      'The best offenses in this league can score from anywhere. {team} are working toward that level.',
    ],
  }),
  tf('faststarts', 'faststarts', {
    cadence: 4, offset: 0, minWeek: 4, author: 'dana',
    headline: 'Fast starts: how {team} open games',
    dek: 'The opening script for {coach} and {team}.',
    body: [
      'The first 15 plays are scripted for a reason. {team} are {record}, and {coach} has emphasized starting fast and putting the opponent on their heels early.',
      '{player} is usually the first option. Getting him involved early is how the {team} offense finds rhythm.',
      'Against {opp} ({oppRecord}), a fast start would settle the building and force the opponent to play from behind.',
      'You cannot win a game in the first quarter, but you can lose one. {team} know that.',
    ],
  }),
  tf('explosives2', 'matchup', {
    cadence: 4, offset: 2, minWeek: 5, author: 'ellis',
    headline: 'Matchup breakdown: where {team} can attack {opp}',
    dek: 'The leverage points for {team} against {opp} ({oppRecord}).',
    body: [
      'The {team} staff will spend all week looking for the edges against {opp}. That is how {coach} gives his players the best chance to win at {record}.',
      'The first key is {player}. If the {team} staff can get him the ball in space, the offense becomes much harder to defend.',
      'The second key is discipline on defense. {opp} will take shots, and {team} have to make them work for every yard.',
      'The third key is the fourth quarter. Close games are decided by the details, and {team} have to be the calmer side.',
    ],
  }),
  tf('fan-connection', 'fanpulse', {
    cadence: 4, offset: 2, minWeek: 4, author: 'marisol',
    headline: 'Fan connection: {team} and {city} at {record}',
    dek: 'The mood around {team} heading into {opp}.',
    body: [
      'The {team} players know what the fans in {city} are feeling. At {record}, the support has been real, and the players want to give the city a reason to celebrate.',
      '{player} is one of the fan favorites. His style of play and his commitment to {team} have made him a local favorite.',
      'The next chance to make the city proud is against {opp} ({oppRecord}).',
      'The {city} faithful will be watching. {team} would not have it any other way.',
    ],
  }),
  tf('closingstretch', 'schedule', {
    cadence: 4, offset: 1, minWeek: 8, author: 'jonah',
    headline: 'The stretch run: what is left for {team}',
    dek: '{team} at {record} with {opp} next.',
    body: [
      'The schedule does not get easier from here. {team} are {record}, and {coach} has to navigate the final stretch with a roster that needs to stay healthy.',
      '{player} is the player {team} cannot afford to lose. His presence on the field changes how opponents have to defend them.',
      'Next up is {opp} ({oppRecord}). After that, the seeding and the standings will start to tell the story for {team}.',
      'There is no magic formula down the stretch. {team} need to win the next game and let the rest sort itself out.',
    ],
  }),
];

export const ARTICLE_COLUMN_SPECS = [
  ...TEAM_METRICS,
  ...PLAYER_METRICS,
  ...TEAM_GROUPS,
  ...RACE_SPECS,
  ...COACH_SPECS,
  ...DRAFT_SPECS,
  ...AWARD_SPECS,
  ...FRONT_OFFICE_SPECS,
  ...TEAM_FEATURES,
];
