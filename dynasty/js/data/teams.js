/* ============================================================
   teams.js — the 32 real NFL franchises
   ============================================================
   Conferences: AFC / NFC
   Divisions:   East / North / South / West

   Team names, cities, colours and stadiums are the real ones.
   Logos live in assets/logos/<ABBR>.png; the `logo` field names the
   drawn SVG template used as a fallback if that file is missing.
   ============================================================ */

export const CONFERENCES = ['AFC', 'NFC'];
export const CONF_ABBR = { AFC: 'AFC', NFC: 'NFC' };
export const DIVISIONS = ['East', 'North', 'South', 'West'];

/** Conference names used in prose */
export const CONF_LONG = {
  AFC: 'American Football Conference',
  NFC: 'National Football Conference',
};

export const TEAM_TEMPLATES = [
  // ---------------------------------------------------------- AFC EAST
  { abbr: 'BUF', city: 'Buffalo', name: 'Bills', conf: 'AFC', div: 'East',
    colors: { primary: '#00338D', secondary: '#C60C30', accent: '#FFFFFF' },
    stadium: { name: 'Highmark Stadium', capacity: 71608, roof: 'open' },
    logo: 'bison', market: 2, founded: 1960, titles: 0 },

  { abbr: 'MIA', city: 'Miami', name: 'Dolphins', conf: 'AFC', div: 'East',
    colors: { primary: '#008E97', secondary: '#FC4C02', accent: '#005778' },
    stadium: { name: 'Hard Rock Stadium', capacity: 65326, roof: 'open' },
    logo: 'dolphin', market: 3, founded: 1966, titles: 2 },

  { abbr: 'NE', city: 'New England', name: 'Patriots', conf: 'AFC', div: 'East',
    colors: { primary: '#002244', secondary: '#C60C30', accent: '#B0B7BC' },
    stadium: { name: 'Gillette Stadium', capacity: 65878, roof: 'open' },
    logo: 'tri', market: 4, founded: 1960, titles: 6 },

  { abbr: 'NYJ', city: 'New York', name: 'Jets', conf: 'AFC', div: 'East',
    colors: { primary: '#125740', secondary: '#FFFFFF', accent: '#000000' },
    stadium: { name: 'MetLife Stadium', capacity: 82500, roof: 'open' },
    logo: 'wing', market: 4, founded: 1960, titles: 1 },

  // ---------------------------------------------------------- AFC NORTH
  { abbr: 'BAL', city: 'Baltimore', name: 'Ravens', conf: 'AFC', div: 'North',
    colors: { primary: '#241773', secondary: '#000000', accent: '#9E7C0C' },
    stadium: { name: 'M&T Bank Stadium', capacity: 71008, roof: 'open' },
    logo: 'raven', market: 3, founded: 1996, titles: 2 },

  { abbr: 'CIN', city: 'Cincinnati', name: 'Bengals', conf: 'AFC', div: 'North',
    colors: { primary: '#FB4F14', secondary: '#000000', accent: '#FFFFFF' },
    stadium: { name: 'Paycor Stadium', capacity: 65515, roof: 'open' },
    logo: 'tiger', market: 2, founded: 1968, titles: 0 },

  { abbr: 'CLE', city: 'Cleveland', name: 'Browns', conf: 'AFC', div: 'North',
    colors: { primary: '#311D00', secondary: '#FF3C00', accent: '#FFFFFF' },
    stadium: { name: 'Huntington Bank Field', capacity: 67431, roof: 'open' },
    logo: 'elm', market: 2, founded: 1946, titles: 0 },

  { abbr: 'PIT', city: 'Pittsburgh', name: 'Steelers', conf: 'AFC', div: 'North',
    colors: { primary: '#101820', secondary: '#FFB612', accent: '#C8A951' },
    stadium: { name: 'Acrisure Stadium', capacity: 68400, roof: 'open' },
    logo: 'hammer', market: 3, founded: 1933, titles: 6 },

  // ---------------------------------------------------------- AFC SOUTH
  { abbr: 'HOU', city: 'Houston', name: 'Texans', conf: 'AFC', div: 'South',
    colors: { primary: '#03202F', secondary: '#A71930', accent: '#FFFFFF' },
    stadium: { name: 'NRG Stadium', capacity: 72220, roof: 'retract' },
    logo: 'bull', market: 3, founded: 2002, titles: 0 },

  { abbr: 'IND', city: 'Indianapolis', name: 'Colts', conf: 'AFC', div: 'South',
    colors: { primary: '#002C5F', secondary: '#A2AAAD', accent: '#FFFFFF' },
    stadium: { name: 'Lucas Oil Stadium', capacity: 67000, roof: 'retract' },
    logo: 'horseshoe', market: 3, founded: 1953, titles: 2 },

  { abbr: 'JAX', city: 'Jacksonville', name: 'Jaguars', conf: 'AFC', div: 'South',
    colors: { primary: '#101820', secondary: '#D7A22A', accent: '#9F792C' },
    stadium: { name: 'EverBank Stadium', capacity: 67814, roof: 'open' },
    logo: 'jaguar', market: 2, founded: 1995, titles: 0 },

  { abbr: 'TEN', city: 'Tennessee', name: 'Titans', conf: 'AFC', div: 'South',
    colors: { primary: '#0C2340', secondary: '#4B92DB', accent: '#C8102E' },
    stadium: { name: 'Nissan Stadium', capacity: 69143, roof: 'open' },
    logo: 'flame', market: 2, founded: 1960, titles: 0 },

  // ---------------------------------------------------------- AFC WEST
  { abbr: 'DEN', city: 'Denver', name: 'Broncos', conf: 'AFC', div: 'West',
    colors: { primary: '#FB4F14', secondary: '#002244', accent: '#FFFFFF' },
    stadium: { name: 'Empower Field at Mile High', capacity: 76125, roof: 'open' },
    logo: 'mustang', market: 3, founded: 1960, titles: 3 },

  { abbr: 'KC', city: 'Kansas City', name: 'Chiefs', conf: 'AFC', div: 'West',
    colors: { primary: '#E31837', secondary: '#FFB81C', accent: '#FFFFFF' },
    stadium: { name: 'GEHA Field at Arrowhead Stadium', capacity: 76416, roof: 'open' },
    logo: 'arrow', market: 3, founded: 1960, titles: 4 },

  { abbr: 'LV', city: 'Las Vegas', name: 'Raiders', conf: 'AFC', div: 'West',
    colors: { primary: '#000000', secondary: '#A5ACAF', accent: '#FFFFFF' },
    stadium: { name: 'Allegiant Stadium', capacity: 65000, roof: 'dome' },
    logo: 'pirate', market: 3, founded: 1960, titles: 3 },

  { abbr: 'LAC', city: 'Los Angeles', name: 'Chargers', conf: 'AFC', div: 'West',
    colors: { primary: '#0080C6', secondary: '#FFC20E', accent: '#FFFFFF' },
    stadium: { name: 'SoFi Stadium', capacity: 70240, roof: 'dome' },
    logo: 'bolt', market: 3, founded: 1960, titles: 0 },

  // ---------------------------------------------------------- NFC EAST
  { abbr: 'DAL', city: 'Dallas', name: 'Cowboys', conf: 'NFC', div: 'East',
    colors: { primary: '#003594', secondary: '#041E42', accent: '#869397' },
    stadium: { name: 'AT&T Stadium', capacity: 80000, roof: 'retract' },
    logo: 'star', market: 5, founded: 1960, titles: 5 },

  { abbr: 'NYG', city: 'New York', name: 'Giants', conf: 'NFC', div: 'East',
    colors: { primary: '#0B2265', secondary: '#A71930', accent: '#FFFFFF' },
    stadium: { name: 'MetLife Stadium', capacity: 82500, roof: 'open' },
    logo: 'tower', market: 5, founded: 1925, titles: 4 },

  { abbr: 'PHI', city: 'Philadelphia', name: 'Eagles', conf: 'NFC', div: 'East',
    colors: { primary: '#004C54', secondary: '#A5ACAF', accent: '#ACC0C6' },
    stadium: { name: 'Lincoln Financial Field', capacity: 69796, roof: 'open' },
    logo: 'eagle', market: 4, founded: 1933, titles: 1 },

  { abbr: 'WAS', city: 'Washington', name: 'Commanders', conf: 'NFC', div: 'East',
    colors: { primary: '#5A1414', secondary: '#FFB612', accent: '#FFFFFF' },
    stadium: { name: 'Northwest Stadium', capacity: 67000, roof: 'open' },
    logo: 'column', market: 3, founded: 1932, titles: 3 },

  // ---------------------------------------------------------- NFC NORTH
  { abbr: 'CHI', city: 'Chicago', name: 'Bears', conf: 'NFC', div: 'North',
    colors: { primary: '#0B162A', secondary: '#C83803', accent: '#FFFFFF' },
    stadium: { name: 'Soldier Field', capacity: 61500, roof: 'open' },
    logo: 'bison', market: 4, founded: 1919, titles: 1 },

  { abbr: 'DET', city: 'Detroit', name: 'Lions', conf: 'NFC', div: 'North',
    colors: { primary: '#0076B6', secondary: '#B0B7BC', accent: '#FFFFFF' },
    stadium: { name: 'Ford Field', capacity: 65000, roof: 'dome' },
    logo: 'lion', market: 3, founded: 1930, titles: 0 },

  { abbr: 'GB', city: 'Green Bay', name: 'Packers', conf: 'NFC', div: 'North',
    colors: { primary: '#203731', secondary: '#FFB612', accent: '#FFFFFF' },
    stadium: { name: 'Lambeau Field', capacity: 81441, roof: 'open' },
    logo: 'crest', market: 3, founded: 1919, titles: 4 },

  { abbr: 'MIN', city: 'Minnesota', name: 'Vikings', conf: 'NFC', div: 'North',
    colors: { primary: '#4F2683', secondary: '#FFC62F', accent: '#FFFFFF' },
    stadium: { name: 'U.S. Bank Stadium', capacity: 66860, roof: 'dome' },
    logo: 'helm', market: 3, founded: 1961, titles: 0 },

  // ---------------------------------------------------------- NFC SOUTH
  { abbr: 'ATL', city: 'Atlanta', name: 'Falcons', conf: 'NFC', div: 'South',
    colors: { primary: '#A71930', secondary: '#000000', accent: '#A5ACAF' },
    stadium: { name: 'Mercedes-Benz Stadium', capacity: 71000, roof: 'retract' },
    logo: 'falcon', market: 3, founded: 1965, titles: 0 },

  { abbr: 'CAR', city: 'Carolina', name: 'Panthers', conf: 'NFC', div: 'South',
    colors: { primary: '#0085CA', secondary: '#101820', accent: '#BFC0BF' },
    stadium: { name: 'Bank of America Stadium', capacity: 74867, roof: 'open' },
    logo: 'panther', market: 2, founded: 1993, titles: 0 },

  { abbr: 'NO', city: 'New Orleans', name: 'Saints', conf: 'NFC', div: 'South',
    colors: { primary: '#101820', secondary: '#D3BC8D', accent: '#FFFFFF' },
    stadium: { name: 'Caesars Superdome', capacity: 73208, roof: 'dome' },
    logo: 'fleur', market: 3, founded: 1967, titles: 1 },

  { abbr: 'TB', city: 'Tampa Bay', name: 'Buccaneers', conf: 'NFC', div: 'South',
    colors: { primary: '#D50A0A', secondary: '#34302B', accent: '#FF7900' },
    stadium: { name: 'Raymond James Stadium', capacity: 65890, roof: 'open' },
    logo: 'skull', market: 3, founded: 1976, titles: 2 },

  // ---------------------------------------------------------- NFC WEST
  { abbr: 'ARI', city: 'Arizona', name: 'Cardinals', conf: 'NFC', div: 'West',
    colors: { primary: '#97233F', secondary: '#000000', accent: '#FFB612' },
    stadium: { name: 'State Farm Stadium', capacity: 63400, roof: 'retract' },
    logo: 'bird', market: 2, founded: 1898, titles: 0 },

  { abbr: 'LA', city: 'Los Angeles', name: 'Rams', conf: 'NFC', div: 'West',
    colors: { primary: '#003594', secondary: '#FFA300', accent: '#FFFFFF' },
    stadium: { name: 'SoFi Stadium', capacity: 70240, roof: 'dome' },
    logo: 'ram', market: 5, founded: 1936, titles: 2 },

  { abbr: 'SF', city: 'San Francisco', name: '49ers', conf: 'NFC', div: 'West',
    colors: { primary: '#AA0000', secondary: '#B3995D', accent: '#FFFFFF' },
    stadium: { name: "Levi's Stadium", capacity: 68500, roof: 'open' },
    logo: 'pick', market: 4, founded: 1946, titles: 5 },

  { abbr: 'SEA', city: 'Seattle', name: 'Seahawks', conf: 'NFC', div: 'West',
    colors: { primary: '#002244', secondary: '#69BE28', accent: '#A5ACAF' },
    stadium: { name: 'Lumen Field', capacity: 68740, roof: 'open' },
    logo: 'wave', market: 3, founded: 1976, titles: 1 },
];

/** Real stadium photographs in assets/stadiums/, from Wikimedia Commons. */
export const STADIUM_PHOTOS = {
  ARI: 'assets/stadiums/ARI.jpg',
  ATL: 'assets/stadiums/ATL.jpg',
  BAL: 'assets/stadiums/BAL.jpg',
  BUF: 'assets/stadiums/BUF.jpg',
  CAR: 'assets/stadiums/CAR.jpg',
  CHI: 'assets/stadiums/CHI.jpg',
  CIN: 'assets/stadiums/CIN.jpg',
  CLE: 'assets/stadiums/CLE.jpg',
  DAL: 'assets/stadiums/DAL.jpg',
  DEN: 'assets/stadiums/DEN.jpg',
  DET: 'assets/stadiums/DET.jpg',
  GB: 'assets/stadiums/GB.jpg',
  HOU: 'assets/stadiums/HOU.jpg',
  IND: 'assets/stadiums/IND.jpg',
  JAX: 'assets/stadiums/JAX.jpg',
  KC: 'assets/stadiums/KC.jpg',
  LA: 'assets/stadiums/LA.jpg',
  LAC: 'assets/stadiums/LAC.jpg',
  LV: 'assets/stadiums/LV.jpg',
  MIA: 'assets/stadiums/MIA.jpg',
  MIN: 'assets/stadiums/MIN.jpg',
  NE: 'assets/stadiums/NE.jpg',
  NO: 'assets/stadiums/NO.jpg',
  NYG: 'assets/stadiums/NYG.jpg',
  NYJ: 'assets/stadiums/NYJ.jpg',
  PHI: 'assets/stadiums/PHI.jpg',
  PIT: 'assets/stadiums/PIT.jpg',
  SEA: 'assets/stadiums/SEA.jpg',
  SF: 'assets/stadiums/SF.jpg',
  TB: 'assets/stadiums/TB.jpg',
  TEN: 'assets/stadiums/TEN.jpg',
  WAS: 'assets/stadiums/WAS.jpg',
};

/** The photograph of a club's stadium, or null when there is none. */
export function stadiumPhoto(abbr, stadiumName = '') {
  const key = STADIUM_PHOTOS[String(abbr ?? '').toUpperCase()];
  if (key) return key;
  // a custom organization that took over a club keeps that club's stadium
  for (const t of TEAM_TEMPLATES) {
    if (t.stadium?.name === stadiumName) return STADIUM_PHOTOS[t.abbr] ?? null;
  }
  return null;
}

/** League structure: 2 conferences x 4 divisions x 4 teams = 32 */
export function buildLeagueStructure() {
  const out = [];
  for (const conf of CONFERENCES) {
    for (const div of DIVISIONS) {
      out.push({ conf, div, teams: [] });
    }
  }
  return out;
}

/** Traditional rivalries (by abbreviation) */
export const RIVAL_PAIRS = [
  ['BUF', 'MIA'], ['BUF', 'NE'], ['BUF', 'NYJ'], ['MIA', 'NE'], ['MIA', 'NYJ'], ['NE', 'NYJ'],
  ['BAL', 'CIN'], ['BAL', 'CLE'], ['BAL', 'PIT'], ['CIN', 'CLE'], ['CIN', 'PIT'], ['CLE', 'PIT'],
  ['HOU', 'IND'], ['HOU', 'JAX'], ['HOU', 'TEN'], ['IND', 'JAX'], ['IND', 'TEN'], ['JAX', 'TEN'],
  ['DEN', 'KC'], ['DEN', 'LAC'], ['DEN', 'LV'], ['KC', 'LAC'], ['KC', 'LV'], ['LAC', 'LV'],
  ['DAL', 'NYG'], ['DAL', 'PHI'], ['DAL', 'WAS'], ['NYG', 'PHI'], ['NYG', 'WAS'], ['PHI', 'WAS'],
  ['CHI', 'DET'], ['CHI', 'GB'], ['CHI', 'MIN'], ['DET', 'GB'], ['DET', 'MIN'], ['GB', 'MIN'],
  ['ATL', 'CAR'], ['ATL', 'NO'], ['ATL', 'TB'], ['CAR', 'NO'], ['CAR', 'TB'], ['NO', 'TB'],
  ['ARI', 'LA'], ['ARI', 'SEA'], ['ARI', 'SF'], ['LA', 'SEA'], ['LA', 'SF'], ['SEA', 'SF'],
  // long-running cross-division classics
  ['DAL', 'PIT'], ['DAL', 'SF'], ['GB', 'KC'], ['NE', 'NYG'], ['CHI', 'IND'], ['LA', 'NE'],
  ['BUF', 'DAL'], ['MIA', 'NYJ'], ['SF', 'DAL'], ['PIT', 'DAL'],
];

export const TEAM_CITIES = [
  'Buffalo', 'Miami', 'New England', 'New York', 'Baltimore', 'Cincinnati', 'Cleveland',
  'Pittsburgh', 'Houston', 'Indianapolis', 'Jacksonville', 'Tennessee', 'Denver',
  'Kansas City', 'Las Vegas', 'Los Angeles', 'Dallas', 'Philadelphia', 'Washington',
  'Chicago', 'Detroit', 'Green Bay', 'Minnesota', 'Atlanta', 'Carolina', 'New Orleans',
  'Tampa Bay', 'Arizona', 'San Francisco', 'Seattle', 'Portland', 'San Diego',
];

export const MASCOT_WORDS = [
  'Bills', 'Dolphins', 'Patriots', 'Jets', 'Ravens', 'Bengals', 'Browns', 'Steelers',
  'Texans', 'Colts', 'Jaguars', 'Titans', 'Broncos', 'Chiefs', 'Raiders', 'Chargers',
  'Cowboys', 'Giants', 'Eagles', 'Commanders', 'Bears', 'Lions', 'Packers', 'Vikings',
  'Falcons', 'Panthers', 'Saints', 'Buccaneers', 'Cardinals', 'Rams', '49ers', 'Seahawks',
];

/** Logo templates available when creating a custom team */
export const LOGO_TEMPLATES = [
  'shield', 'star', 'bolt', 'wing', 'bull', 'wolf', 'lion', 'falcon',
  'anvil', 'hammer', 'flame', 'wave', 'arrow', 'tri', 'helm', 'crest',
  'eagle', 'knight', 'phoenix', 'serpent', 'blade', 'tower', 'bison', 'raven',
  'tiger', 'jaguar', 'panther', 'ram', 'dolphin', 'pirate', 'pick', 'column',
];

export const UNI_TEMPLATES = [
  { id: 'classic',  name: 'Classic Stripes' },
  { id: 'modern',   name: 'Modern Block' },
  { id: 'shoulder', name: 'Shoulder Arc' },
  { id: 'sash',     name: 'Diagonal Sash' },
  { id: 'minimal',  name: 'Minimal' },
  { id: 'gradient', name: 'Gradient Fade' },
];

export const HELMET_TEMPLATES = [
  { id: 'gloss',  name: 'Gloss' },
  { id: 'matte',  name: 'Matte' },
  { id: 'metal',  name: 'Metallic' },
  { id: 'stripe', name: 'Center Stripe' },
];

export const STADIUM_TEMPLATES = [
  { id: 'open',    name: 'Open Air',      capacity: 70000 },
  { id: 'dome',    name: 'Dome',          capacity: 66000 },
  { id: 'retract', name: 'Retractable',   capacity: 72000 },
  { id: 'classic', name: 'Historic Bowl', capacity: 62000 },
  { id: 'mega',    name: 'Mega Stadium',  capacity: 82000 },
];

/** Colour directions for a custom team */
export const PALETTES = [
  { name: 'Midnight',  primary: '#1D4ED8', secondary: '#CBD5E1', accent: '#F59E0B' },
  { name: 'Crimson',   primary: '#8E1B2E', secondary: '#E5E7EB', accent: '#E0A93B' },
  { name: 'Forest',    primary: '#166534', secondary: '#D6D3D1', accent: '#B7C44A' },
  { name: 'Royal',     primary: '#4C1D95', secondary: '#C4B5FD', accent: '#F0ABFC' },
  { name: 'Steel',     primary: '#1E293B', secondary: '#94A3B8', accent: '#38BDF8' },
  { name: 'Sunset',    primary: '#9A3412', secondary: '#FED7AA', accent: '#FACC15' },
  { name: 'Teal',      primary: '#0F766E', secondary: '#CCFBF1', accent: '#5EEAD4' },
  { name: 'Navy',      primary: '#0C2340', secondary: '#A5ACAF', accent: '#C8102E' },
  { name: 'Gold Rush', primary: '#7C2D12', secondary: '#FCD34D', accent: '#FEF3C7' },
  { name: 'Neon',      primary: '#111827', secondary: '#22D3EE', accent: '#F43F5E' },
  { name: 'Mint',      primary: '#0B3D2E', secondary: '#7DD3A8', accent: '#F0FDF4' },
  { name: 'Charcoal',  primary: '#18181B', secondary: '#E4E4E7', accent: '#F97316' },
];

/** Path of a franchise's official mark */
export function logoPath(abbr) {
  return `assets/logos/${abbr}.png`;
}
