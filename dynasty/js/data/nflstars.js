/* ============================================================
   nflstars.js — curated overall ratings for real NFL players
   ============================================================
   The real names, positions, jersey numbers, ages, colleges and
   headshots all come from the nflverse 2024 roster data. These are
   this project's own 0–99 ratings for the league's best players, so
   that depth charts, trades and games behave believably. They are not
   official ratings and are only a starting point: players develop and
   decline from here.

   Format:  TEAM: [['First Last', overall], ...]
   ============================================================ */

export const STAR_RATINGS = {
  ARI: [
    ['Kyler Murray', 79], ['James Conner', 84], ['Trey McBride', 85],
    ['Marvin Harrison Jr.', 79], ['Michael Wilson', 72], ['Paris Johnson Jr.', 77],
    ['Budda Baker', 86], ['Jalen Thompson', 79], ['Zaven Collins', 78],
    ['Sean Murphy-Bunting', 73], ['Darius Robinson', 72], ['Garrett Williams', 73],
  ],
  ATL: [
    ['Kirk Cousins', 80], ['Bijan Robinson', 89], ['Drake London', 84],
    ['Kyle Pitts', 78], ['Darnell Mooney', 78], ['Jake Matthews', 83],
    ['Grady Jarrett', 83], ['Jessie Bates III', 88], ['A.J. Terrell', 84],
    ['Matthew Judon', 79], ['Kaden Elliss', 76], ['Chris Lindstrom', 84],
  ],
  BAL: [
    ['Lamar Jackson', 98], ['Derrick Henry', 91], ['Zay Flowers', 83],
    ['Mark Andrews', 85], ['Rashod Bateman', 76], ['Ronnie Stanley', 82],
    ['Roquan Smith', 90], ['Kyle Hamilton', 92], ['Marlon Humphrey', 85],
    ['Justin Madubuike', 84], ['Brandon Stephens', 76], ['Tyler Linderbaum', 85],
  ],
  BUF: [
    ['Josh Allen', 97], ['James Cook', 88], ['Amari Cooper', 84],
    ['Khalil Shakir', 80], ['Dalton Kincaid', 80], ['Dion Dawkins', 85],
    ['Von Miller', 79], ['Greg Rousseau', 83], ['Terrel Bernard', 81],
    ['Christian Benford', 80], ['Matt Milano', 82], ['Taylor Rapp', 76],
  ],
  CAR: [
    ['Bryce Young', 74], ['Chuba Hubbard', 83], ['Adam Thielen', 78],
    ['Xavier Legette', 73], ['Jalen Coker', 70], ['Taylor Moton', 81],
    ['Derrick Brown', 84], ['Jadeveon Clowney', 76], ['Jaycee Horn', 79],
    ['Shaq Thompson', 76], ['Josey Jewell', 73], ["A'Shawn Robinson", 75],
  ],
  CHI: [
    ['Caleb Williams', 79], ["D'Andre Swift", 81], ['DJ Moore', 84],
    ['Keenan Allen', 82], ['Rome Odunze', 77], ['Cole Kmet', 79],
    ['Joe Thuney', 93], ['Darnell Wright', 77], ['Montez Sweat', 82], ['Jaylon Johnson', 85],
    ['Tremaine Edmunds', 78], ['T.J. Edwards', 78], ['Kevin Byard', 76],
  ],
  CIN: [
    ['Joe Burrow', 96], ["Ja'Marr Chase", 97], ['Tee Higgins', 86],
    ['Chase Brown', 79], ['Mike Gesicki', 75], ['Orlando Brown Jr.', 82],
    ['Trey Hendrickson', 91], ['Logan Wilson', 79], ['Cam Taylor-Britt', 74],
    ['Geno Stone', 74], ['Sam Hubbard', 76], ['Alex Cappa', 76],
  ],
  CLE: [
    ['Deshaun Watson', 74], ['Jameis Winston', 71], ['Nick Chubb', 79],
    ['Jerry Jeudy', 81], ['Elijah Moore', 73], ['David Njoku', 83],
    ['Joel Bitonio', 85], ['Myles Garrett', 97], ['Denzel Ward', 87],
    ['Grant Delpit', 77], ['Jeremiah Owusu-Koramoah', 81], ["Za'Darius Smith", 78],
  ],
  DAL: [
    ['Dak Prescott', 83], ['CeeDee Lamb', 96], ['Rico Dowdle', 77],
    ['Jake Ferguson', 81], ['Brandin Cooks', 78], ['Zack Martin', 87],
    ['Tyler Smith', 83], ['Micah Parsons', 95], ['Trevon Diggs', 85],
    ['DaRon Bland', 84], ['DeMarcus Lawrence', 82], ['Eric Kendricks', 79],
  ],
  DEN: [
    ['Bo Nix', 76], ['Courtland Sutton', 81], ['Javonte Williams', 76],
    ['Marvin Mims Jr.', 74], ['Troy Franklin', 71], ['Garett Bolles', 82],
    ['Patrick Surtain II', 95], ['Nik Bonitto', 81], ['Zach Allen', 83],
    ['Jonathon Cooper', 77], ['Alex Singleton', 78], ['P.J. Locke', 74],
  ],
  DET: [
    ['Jared Goff', 89], ['Jahmyr Gibbs', 91], ['David Montgomery', 84],
    ["Amon-Ra St. Brown", 95], ['Sam LaPorta', 84], ['Jameson Williams', 78],
    ['Penei Sewell', 95], ['Aidan Hutchinson', 94], ['Alim McNeill', 83],
    ['Brian Branch', 86], ['Kerby Joseph', 84], ['Jack Campbell', 80],
  ],
  GB: [
    ['Jordan Love', 85], ['Josh Jacobs', 88], ['Jayden Reed', 82],
    ['Romeo Doubs', 78], ['Christian Watson', 80], ['Tucker Kraft', 76],
    ['Rashan Gary', 84], ['Kenny Clark', 84], ['Xavier McKinney', 86],
    ['Jaire Alexander', 85], ['Elgton Jenkins', 84], ['Quay Walker', 78],
  ],
  HOU: [
    ['C.J. Stroud', 89], ['Joe Mixon', 84], ['Nico Collins', 89],
    ['Tank Dell', 80], ['Dalton Schultz', 78], ['Laremy Tunsil', 88],
    ['Will Anderson Jr.', 86], ['Danielle Hunter', 86], ["Derek Stingley Jr.", 87],
    ['Azeez Al-Shaair', 79], ['Jalen Pitre', 76], ['Kamari Lassiter', 75],
  ],
  IND: [
    ['Anthony Richardson', 76], ['Jonathan Taylor', 88], ['Michael Pittman Jr.', 82],
    ['Josh Downs', 79], ['Alec Pierce', 76], ['Quenton Nelson', 88],
    ['DeForest Buckner', 86], ['Laiatu Latu', 76], ['Kenny Moore II', 83],
    ['Zaire Franklin', 82], ['Julian Blackmon', 74], ['Braden Smith', 79],
  ],
  JAX: [
    ['Trevor Lawrence', 83], ['Travis Etienne Jr.', 82], ['Brian Thomas Jr.', 81],
    ['Christian Kirk', 80], ['Evan Engram', 80], ["Josh Hines-Allen", 85],
    ['Travon Walker', 81], ['Devin Lloyd', 76], ['Tyson Campbell', 78],
    ['Foyesade Oluokun', 80], ['Anton Harrison', 76], ['Andre Cisco', 74],
  ],
  KC: [
    ['Patrick Mahomes', 97], ['Isiah Pacheco', 82], ['Kareem Hunt', 76],
    ['Rashee Rice', 82], ['Xavier Worthy', 76], ['Travis Kelce', 89],
    ['Creed Humphrey', 90], ['Chris Jones', 95], ['Nick Bolton', 84],
    ['Trent McDuffie', 89], ['Justin Reid', 80], ['Mike Danna', 76],
    ['Harrison Butker', 82],
  ],
  LA: [
    ['Matthew Stafford', 86], ['Kyren Williams', 87], ['Puka Nacua', 89],
    ['Cooper Kupp', 84], ['Demarcus Robinson', 74], ['Rob Havenstein', 78],
    ['Kobie Turner', 82], ['Jared Verse', 80], ['Byron Young', 78],
    ['Kamren Curl', 78], ['Christian Rozeboom', 74], ['Alaric Jackson', 77],
  ],
  LAC: [
    ['Justin Herbert', 89], ['J.K. Dobbins', 80], ['Ladd McConkey', 82],
    ['Quentin Johnston', 74], ['Josh Palmer', 74], ['Rashawn Slater', 84],
    ['Khalil Mack', 88], ['Joey Bosa', 84], ['Derwin James Jr.', 88],
    ["Asante Samuel Jr.", 78], ['Daiyan Henley', 76], ['Tuli Tuipulotu', 76],
  ],
  LV: [
    ['Gardner Minshew', 72], ["Aidan O'Connell", 71], ['Alexander Mattison', 76],
    ['Jakobi Meyers', 80], ['Brock Bowers', 85], ['Tre Tucker', 72],
    ['Kolton Miller', 83], ['Maxx Crosby', 94], ['Christian Wilkins', 82],
    ['Nate Hobbs', 76], ["Tre'von Moehrig", 76], ['Divine Deablo', 74],
  ],
  MIA: [
    ['Tua Tagovailoa', 83], ["De'Von Achane", 88], ['Tyreek Hill', 95],
    ['Jaylen Waddle', 86], ['Jonnu Smith', 78], ['Terron Armstead', 84],
    ['Zach Sieler', 83], ['Jalen Ramsey', 88], ['Jevon Holland', 82],
    ['Bradley Chubb', 80], ['David Long Jr.', 75], ['Calais Campbell', 78],
  ],
  MIN: [
    ['Sam Darnold', 83], ['Aaron Jones', 84], ['Justin Jefferson', 97],
    ['Jordan Addison', 80], ['T.J. Hockenson', 84], ['Christian Darrisaw', 88],
    ['Jonathan Greenard', 82], ['Andrew Van Ginkel', 82], ['Harrison Smith', 81],
    ['Byron Murphy Jr.', 78], ['Blake Cashman', 76], ['Ivan Pace Jr.', 76],
  ],
  NE: [
    ['Drake Maye', 76], ['Rhamondre Stevenson', 78], ['Demario Douglas', 74],
    ['K.J. Osborn', 72], ['Hunter Henry', 78], ['Michael Onwenu', 78],
    ['Christian Barmore', 82], ['Keion White', 77], ["Ja'Whaun Bentley", 79],
    ['Kyle Dugger', 80], ['Jabrill Peppers', 78], ['Jonathan Jones', 76],
  ],
  NO: [
    ['Derek Carr', 76], ['Alvin Kamara', 87], ['Chris Olave', 82],
    ['Rashid Shaheed', 78], ['Juwan Johnson', 74], ['Ryan Ramczyk', 83],
    ['Cameron Jordan', 80], ['Demario Davis', 84], ['Tyrann Mathieu', 82],
    ['Marshon Lattimore', 84], ['Pete Werner', 75], ['Carl Granderson', 77],
  ],
  NYG: [
    ['Daniel Jones', 71], ['Tyrone Tracy Jr.', 77], ['Malik Nabers', 85],
    ["Wan'Dale Robinson", 77], ['Darius Slayton', 75], ['Andrew Thomas', 86],
    ['Dexter Lawrence', 90], ['Brian Burns', 84], ['Kayvon Thibodeaux', 80],
    ['Bobby Okereke', 81], ['Deonte Banks', 74], ['Jevon Holland', 82],
  ],
  NYJ: [
    ['Aaron Rodgers', 82], ['Breece Hall', 87], ['Garrett Wilson', 89],
    ['Davante Adams', 90], ['Tyler Conklin', 74], ['Olu Fashanu', 75],
    ['Quinnen Williams', 92], ['Haason Reddick', 82], ['Sauce Gardner', 90],
    ['D.J. Reed', 82], ['C.J. Mosley', 80], ['Jermaine Johnson', 78],
  ],
  PHI: [
    ['Jalen Hurts', 90], ['Saquon Barkley', 95], ['A.J. Brown', 95],
    ['DeVonta Smith', 87], ['Dallas Goedert', 82], ['Lane Johnson', 91],
    ['Jordan Mailata', 85], ['Jalen Carter', 89], ['Jordan Davis', 80],
    ['Zack Baun', 84], ['Darius Slay', 82], ['Reed Blankenship', 78],
  ],
  PIT: [
    ['Russell Wilson', 79], ['Justin Fields', 76], ['Najee Harris', 80],
    ['George Pickens', 85], ['Pat Freiermuth', 78], ['Broderick Jones', 76],
    ['T.J. Watt', 96], ['Cameron Heyward', 86], ['Alex Highsmith', 82],
    ['Minkah Fitzpatrick', 88], ['Joey Porter Jr.', 80], ['Elandon Roberts', 75],
  ],
  SF: [
    ['Brock Purdy', 85], ['Christian McCaffrey', 94], ['Deebo Samuel', 84],
    ['Brandon Aiyuk', 85], ['George Kittle', 90], ['Trent Williams', 94],
    ['Nick Bosa', 94], ['Fred Warner', 95], ['Dre Greenlaw', 82],
    ['Charvarius Ward', 85], ['Talanoa Hufanga', 80], ['Deommodore Lenoir', 79],
  ],
  SEA: [
    ['Geno Smith', 82], ['Kenneth Walker III', 85], ['DK Metcalf', 88],
    ['Jaxon Smith-Njigba', 82], ['Tyler Lockett', 78], ['Noah Fant', 74],
    ['Charles Cross', 81], ['Leonard Williams', 84], ['Boye Mafe', 78],
    ['Riq Woolen', 80], ['Julian Love', 80], ['Ernest Jones', 78],
  ],
  TB: [
    ['Baker Mayfield', 86], ['Bucky Irving', 83], ['Rachaad White', 78],
    ['Mike Evans', 87], ['Chris Godwin', 84], ['Cade Otton', 76],
    ['Tristan Wirfs', 94], ['Vita Vea', 86], ['Lavonte David', 84],
    ['Antoine Winfield Jr.', 88], ['Zyon McCollum', 74], ['Calijah Kancey', 78],
  ],
  TEN: [
    ['Will Levis', 72], ['Tony Pollard', 80], ['Calvin Ridley', 78],
    ['Nick Westbrook-Ikhine', 74], ['Chigoziem Okonkwo', 75], ['JC Latham', 77],
    ['Jeffery Simmons', 88], ['Harold Landry III', 80], ["L'Jarius Sneed", 82],
    ['Amani Hooker', 78], ['Kenneth Murray Jr.', 75], ['Peter Skoronski', 77],
  ],
  WAS: [
    ['Jayden Daniels', 86], ['Brian Robinson Jr.', 78], ['Terry McLaurin', 88],
    ['Zach Ertz', 76], ['Dyami Brown', 72], ['Sam Cosmi', 80],
    ['Daron Payne', 82], ['Jonathan Allen', 84], ['Frankie Luvu', 82],
    ['Bobby Wagner', 84], ['Mike Sainristil', 76], ['Jeremy Chinn', 76],
  ],
};

/** Normalise a name so spelling differences still match. */
export function normName(s) {
  return String(s ?? '').toLowerCase().replace(/[^a-z]/g, '');
}

function splitName(full) {
  const parts = String(full).trim().split(/\s+/);
  return { first: parts[0] ?? '', last: parts.slice(1).join(' ') || parts[0] || '' };
}

/** "First Last" (normalised) -> { ovr, first, last } using the show name. */
export const STAR_MAP = (() => {
  const m = new Map();
  for (const list of Object.values(STAR_RATINGS)) {
    for (const [name, ovr] of list) {
      if (!(ovr > 0)) continue;
      const { first, last } = splitName(name);
      m.set(normName(name), { ovr, first, last });
    }
  }
  return m;
})();

/**
 * Surname index, so a player listed under a legal name is still recognised:
 * Map<lastName, [{ norm, ovr, initial, team, first, last }]>
 */
export const STAR_BY_LAST = (() => {
  const m = new Map();
  for (const [team, list] of Object.entries(STAR_RATINGS)) {
    for (const [name, ovr] of list) {
      if (!(ovr > 0)) continue;
      const { first, last } = splitName(name);
      const key = normName(last);
      if (!m.has(key)) m.set(key, []);
      m.get(key).push({
        norm: normName(name), ovr, initial: normName(first).charAt(0), team, first, last,
      });
    }
  }
  return m;
})();

/**
 * Legal first names the dataset uses, and the name the player goes by.
 * Only names that are nicknames almost everywhere are listed here; clubs
 * whose players use the formal name are handled by the overrides below.
 */
export const NICKNAME_FIRST = {
  christopher: 'Chris',
  joshua: 'Josh',
  gregory: 'Greg',
  zachary: 'Zach',
  nicholas: 'Nick',
};

/** Player-specific show names, for anyone the rules above miss. */
export const DISPLAY_OVERRIDES = {
  'andrewdalton': 'Andy Dalton',
  'cameronrobinson': 'Cam Robinson',
  'jeffreydriskel': 'Jeff Driskel',
  'gregoryvanroten': 'Greg Van Roten',
  'christopherhubbard': 'Chris Hubbard',
  'christopherwormley': 'Chris Wormley',
  'nicholaswestbrookikhine': 'Nick Westbrook-Ikhine',
  'matthewstafford': 'Matthew Stafford',
  'josephburrow': 'Joe Burrow',
  'jonathanthompson': 'Jonathan Thompson',
  'cedarianlamb': 'CeeDee Lamb',
  'dekaylinmetcalf': 'DK Metcalf',
  'trentwatt': 'T.J. Watt',
};

/** Turn a dataset first name into the name the player goes by. */
export function showFirstName(first) {
  const key = String(first ?? '').toLowerCase().replace(/[^a-z]/g, '');
  return NICKNAME_FIRST[key] ?? first;
}

/** Coach names by team, so the staff feels real too. */
export const HEAD_COACHES = {
  ARI: 'Jonathan Gannon', ATL: 'Raheem Morris', BAL: 'John Harbaugh', BUF: 'Sean McDermott',
  CAR: 'Dave Canales', CHI: 'Matt Eberflus', CIN: 'Zac Taylor', CLE: 'Kevin Stefanski',
  DAL: 'Mike McCarthy', DEN: 'Sean Payton', DET: 'Dan Campbell', GB: 'Matt LaFleur',
  HOU: 'DeMeco Ryans', IND: 'Shane Steichen', JAX: 'Doug Pederson', KC: 'Andy Reid',
  LA: 'Sean McVay', LAC: 'Jim Harbaugh', LV: 'Antonio Pierce', MIA: 'Mike McDaniel',
  MIN: 'Kevin O’Connell', NE: 'Jerod Mayo', NO: 'Dennis Allen', NYG: 'Brian Daboll',
  NYJ: 'Robert Saleh', PHI: 'Nick Sirianni', PIT: 'Mike Tomlin', SF: 'Kyle Shanahan',
  SEA: 'Mike Macdonald', TB: 'Todd Bowles', TEN: 'Brian Callahan', WAS: 'Dan Quinn',
};
