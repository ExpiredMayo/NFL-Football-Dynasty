/* ============================================================
   devTraits.js — Madden-style development traits
   ============================================================
   Tiers: X-Factor (1.50x), Superstar (1.30x), Star (1.15x),
   Base (1.00x) and Hidden (1.00x while masked).
   The real-player groups follow EA Sports Madden NFL's
   X-Factor / Superstar / Star development lists.
   ============================================================ */

export function normDevName(value) {
  return String(value ?? '')
    .toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const list = (names) => names.split(',').map((n) => normDevName(n)).filter(Boolean);

const X_FACTOR_NAMES = list(`
  Patrick Mahomes, Josh Allen, Lamar Jackson, Joe Burrow, Justin Jefferson,
  Ja'Marr Chase, CeeDee Lamb, Tyreek Hill, Christian McCaffrey, Saquon Barkley,
  Derrick Henry, Travis Kelce, Trent Williams, Myles Garrett, Micah Parsons,
  Nick Bosa, T.J. Watt, Maxx Crosby, Chris Jones, Fred Warner, Roquan Smith,
  Patrick Surtain II, Sauce Gardner, Jalen Ramsey, Minkah Fitzpatrick,
  Kyle Hamilton, Aidan Hutchinson, Penei Sewell, Amon-Ra St. Brown,
  Bijan Robinson, Quenton Nelson
`);

const SUPERSTAR_NAMES = list(`
  C.J. Stroud, Jayden Daniels, Jalen Hurts, Justin Herbert, Dak Prescott,
  Jared Goff, Matthew Stafford, Brock Purdy, Jordan Love, Kyler Murray,
  Geno Smith, Davante Adams, A.J. Brown, Mike Evans, Nico Collins, Puka Nacua,
  Garrett Wilson, Drake London, Tee Higgins, Zay Flowers, DK Metcalf,
  Jaylen Waddle, DeVonta Smith, Terry McLaurin, Malik Nabers, Brian Thomas Jr,
  Ladd McConkey, Jaxon Smith-Njigba, George Kittle, Mark Andrews, Sam LaPorta,
  Trey McBride, David Njoku, Jonathan Taylor, Josh Jacobs, Jahmyr Gibbs,
  James Cook, Kyren Williams, De'Von Achane, Alvin Kamara, Joe Mixon,
  James Conner, Chuba Hubbard, D'Andre Swift, Isiah Pacheco, Laremy Tunsil,
  Tristan Wirfs, Zack Martin, Creed Humphrey, Chris Lindstrom, Rashawn Slater,
  Andrew Thomas, Trey Hendrickson, Danielle Hunter, Will Anderson Jr.,
  Quinnen Williams, Dexter Lawrence, Jalen Carter, Jeffery Simmons,
  Derrick Brown, DeForest Buckner, Alim McNeill, Justin Madubuike,
  Kobie Turner, Zaire Franklin, Jeremiah Owusu-Koramoah, Matt Milano,
  Demario Davis, Bobby Wagner, Lavonte David, Fred Warner, Logan Wilson,
  Frankie Luvu, Xavier McKinney, Antoine Winfield Jr., Derwin James,
  Budda Baker, Jessie Bates III, Denzel Ward, Trent McDuffie, Derek Stingley Jr.,
  Devon Witherspoon, Brian Branch, Jaire Alexander, Marlon Humphrey,
  DaRon Bland, Trevon Diggs, Jaylon Johnson, Jaycee Horn, Christian Gonzalez,
  Kerby Joseph, Brandon Aubrey
`);

const STAR_NAMES = list(`
  Tua Tagovailoa, Baker Mayfield, Aaron Rodgers, Russell Wilson, Kirk Cousins,
  Bryce Young, Caleb Williams, Bo Nix, Drake Maye, J.J. McCarthy, Michael Penix Jr.,
  Trevor Lawrence, Anthony Richardson, Will Levis, Jacoby Brissett, Sam Darnold,
  Chris Olave, Rashid Shaheed, Keenan Allen, DJ Moore, Rome Odunze, Calvin Ridley,
  DeAndre Hopkins, Stefon Diggs, Amari Cooper, Brandin Cooks, Christian Kirk,
  Tank Dell, Courtland Sutton, Jerry Jeudy, Marquise Brown, Hollywood Brown,
  Diontae Johnson, George Pickens, Romeo Doubs, Christian Watson, Jayden Reed,
  Rashod Bateman, Rashid Bateman, Khalil Shakir, Dalton Kincaid, Dalton Schultz,
  Cole Kmet, Jake Ferguson, Dallas Goedert, Pat Freiermuth, Hunter Henry,
  Jonnu Smith, Mike Gesicki, Kyle Pitts, Evan Engram, Noah Fant, T.J. Hockenson,
  Aaron Jones, Tony Pollard, Najee Harris, Rhamondre Stevenson, Javonte Williams,
  Jaylen Warren, Zack Moss, Gus Edwards, Devin Singletary, Austin Ekeler,
  Raheem Mostert, Zach Charbonnet, Tyler Allgeier, Kenneth Walker III,
  Breece Hall, Travis Etienne Jr., Rachaad White, Brian Robinson Jr.,
  Diontae Johnson, Adam Thielen, Deebo Samuel, Brandon Aiyuk, Jauan Jennings,
  Xavier Worthy, Rashee Rice, Keon Coleman, Quentin Johnston, Joshua Palmer,
  Marvin Mims Jr., Troy Franklin, Michael Wilson, Darnell Mooney, Jalen Tolbert,
  Jake Matthews, Ronnie Stanley, Ronnie Stanley, Dion Dawkins, Orlando Brown Jr.,
  Joe Thuney, Joel Bitonio, Elgton Jenkins, Brian O'Neill, Ryan Ramczyk,
  Braden Smith, Braden Smith, Taylor Moton, Mike Onwenu, Kolton Miller,
  Jonah Williams, Connor McGovern, Lloyd Cushenberry III, Garrett Bradbury,
  Sam Cosmi, Alijah Vera-Tucker, Quinn Meinerz, Peter Skoronski, Paris Johnson Jr.,
  Broderick Jones, Darnell Wright, Anton Harrison, Amarius Mims, Olu Fashanu,
  Taliese Fuaga, JC Latham, Ikem Ekwonu, Charles Cross, Evan Neal, Kenyon Green,
  Trey Smith, Jonah Jackson, Wyatt Teller, Austin Corbett
`);

const ROSTER_STAR_NAMES = list(`
  Kenny Moore II, Julian Blackmon, Jalen Thompson, Zaven Collins, Jalen Pitre,
  Kamari Lassiter, Derek Stingley Jr., Martin Emerson Jr., Greg Newsome II,
  Denzel Ward, Grant Delpit, Jeremiah Owusu-Koramoah, Alex Singleton,
  Patrick Queen, Devin Bush, Cole Holcomb, Elandon Roberts, Mark Robinson,
  Nick Bolton, Leo Chenal, Willie Gay Jr., Drue Tranquill, Ernest Jones,
  Terrel Bernard, Christian Benford, Rasul Douglas, Kaiir Elam, Christian Benford,
  Greg Rousseau, A.J. Epenesa, Boogie Basham, DaQuan Jones, Ed Oliver,
  Jonathan Allen, Daron Payne, Chase Young, Montez Sweat, Clelin Ferrell,
  Arik Armstead, Javon Hargrave, Nick Bosa, Fred Warner, Dre Greenlaw,
  Charvarius Ward, Deommodore Lenoir, Talanoa Hufanga, Ji'Ayir Brown,
  Marshon Lattimore, Paulson Adebo, Tyrann Mathieu, Alontae Taylor,
  Carl Granderson, Cameron Jordan, Bryan Bresee, Nathan Shepherd,
  Brian Burns, Kayvon Thibodeaux, Dexter Lawrence, Bobby Okereke,
  Micah McFadden, Tre Hawkins III, Deonte Banks, Cor'Dale Flott,
  Jason Pinnock, Xavier McKinney, Tyler Nubin, Dane Belton, Azeez Ojulari,
  Za'Darius Smith, Khalil Mack, Joey Bosa, Bud Dupree, Poona Ford,
  Teair Tart, Sebastian Joseph-Day, Otito Ogbonnia, Morgan Fox
`);

const OVERRIDES = new Map();
for (const n of X_FACTOR_NAMES) OVERRIDES.set(n, 'xfactor');
for (const n of SUPERSTAR_NAMES) OVERRIDES.set(n, 'superstar');
for (const n of STAR_NAMES) OVERRIDES.set(n, 'star');
for (const n of ROSTER_STAR_NAMES) OVERRIDES.set(n, 'star');

export const DEV_TRAIT_TIERS = ['xfactor', 'superstar', 'star', 'base', 'hidden'];

export function normalizeDevTraitId(id) {
  const v = String(id ?? '').toLowerCase();
  if (v === 'xfactor' || v === 'x-factor' || v === 'x_factor') return 'xfactor';
  if (v === 'superstar') return 'superstar';
  if (v === 'star') return 'star';
  if (v === 'base' || v === 'steady') return 'base';
  if (v === 'hidden') return 'hidden';
  // old development traits
  if (v === 'early') return 'star';
  if (v === 'late') return 'base';
  if (v === 'bust') return 'base';
  if (v === 'volatile') return 'star';
  return 'base';
}

export function isKnownDevTrait(id) {
  return DEV_TRAIT_TIERS.includes(String(id ?? ''));
}

/** Madden-style trait for a real NFL player, falling back to his rating. */
export function devTraitForPlayerName(firstName, lastName, overall = 75) {
  const full = normDevName(`${firstName ?? ''} ${lastName ?? ''}`);
  const hit = OVERRIDES.get(full);
  if (hit) return hit;
  const ovr = Number(overall) || 75;
  if (ovr >= 88) return 'star';
  return 'base';
}

/** Bring an old or new player record onto the current development traits. */
export function ensurePlayerDevTrait(player) {
  if (!player || typeof player !== 'object') return;
  const talent = player.prospect ? 0 : 1;
  if (player.devTraitVersion === 2 && isKnownDevTrait(player.devTrait)) {
    if (player.devTraitHidden == null) {
      player.devTraitHidden = (player.experience ?? talent) === 0 && player.devTrait !== 'base';
    }
    if (player.devTrait === 'hidden') {
      player.devTrait = 'base';
      player.devTraitHidden = false;
    }
    if (player.devTraitHidden && player.devTrait === 'base') player.devTraitHidden = false;
    if (!Number.isFinite(player.devRevealStreak)) player.devRevealStreak = 0;
    return;
  }
  let id;
  if (player.real) id = devTraitForPlayerName(player.firstName, player.lastName, player.overall ?? 75);
  else id = normalizeDevTraitId(player.devTrait);
  if (id === 'hidden') id = 'base';
  const wasHidden = !!player.devTraitHidden;
  player.devTrait = id;
  const rookie = (player.experience ?? (player.prospect ? 0 : 1)) === 0;
  if (wasHidden) player.devTraitHidden = true;
  else player.devTraitHidden = rookie && id !== 'base';
  if (player.devTraitHidden && id === 'base') player.devTraitHidden = false;
  player.devTraitVersion = 2;
  if (!Number.isFinite(player.devRevealStreak)) player.devRevealStreak = 0;
}
