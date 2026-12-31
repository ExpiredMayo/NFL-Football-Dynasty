/* ============================================================
   rbskin.js — Retro Bowl skin tones for real NFL players
   ============================================================
   Retro Bowl dresses its players in one of three skin tones (the
   `skin` field on a player: 0 darkest, 1 medium, 2 light). The
   franchise's players are real NFL players, so each one keeps the
   tone that best matches how they look: 0 for Black players, 1 for
   Latino, Polynesian and mixed players, 2 for everyone else.

   Keys are normalised names (first + last, lower case, letters
   only), so "C.J. Stroud" and "CJ Stroud" both match "cjstroud".
   Anyone not listed keeps the light tone.
   ============================================================ */

const norm = (s) => String(s ?? '').toLowerCase().replace(/[^a-z]/g, '');

/** Tones the game draws: 0 darkest, 1 medium, 2 light. */
export const RB_SKIN = { DARK: 0, MEDIUM: 1, LIGHT: 2 };

const DARK = [
  // ARI
  'kylermurray', 'jamesconner', 'michaelwilson', 'stevensims', 'kelvinbeachum',
  'calaiscampbell', 'zavencollins', 'buddabaker',
  // ATL
  'bijanrobinson', 'drakelondon', 'darnellmooney', 'kylepitts', 'kentaviusstreet',
  'ajterrell',
  // BAL
  'lamarjackson', 'derrickhenry', 'deandrehopkins', 'tylanwallace', 'roquansmith',
  'kylehamilton',
  // BUF
  'jamescook', 'khalilshakir', 'brandincooks', 'diondawkins', 'dariusslay',
  'amaricooper', 'vonmiller', 'gregrousseau', 'terrelbernard', 'christianbenford',
  'keoncoleman',
  // CAR
  'bryceyoung', 'chubahubbard', 'xavierlegette', 'jalencoker', 'taylormoton',
  'derrickbrown', 'jayceehorn',
  // CHI
  'calebwilliams', 'dandreswift', 'djmoore', 'romeodunze', 'darnellwright',
  'gradyjarrett', 'jaylonjohnson',
  // CIN
  'chasebrown', 'jamarrchase', 'teehiggins', 'orenburks', 'camtaylorbritt',
  // CLE
  'deshaunwatson', 'trayveonwilliams', 'jerryjeudy', 'deandrecarter', 'mylesgarrett',
  'jeremiahokusukoramoah', 'denzelward',
  // DAL
  'rayneprescott', 'dakprescott', 'javontewilliams', 'ceedeelamb', 'georgepickens',
  'tylersmith', 'quinnenwilliams', 'daronbland',
  // DEN
  'jkdobbins', 'courtlandsutton', 'elijahmoore', 'evanengram', 'nikbonitto',
  'patricksurtain',
  // DET
  'jahmyrgibbs', 'jamesonwilliams', 'jamarcojones', 'brianbranch',
  // GB
  'jordanlove', 'joshjacobs', 'jaydenreed', 'christianwatson', 'elgtonjenkins',
  'rashangary', 'micahparsons', 'xaviermckinney',
  // HOU
  'cjstroud', 'joemixon', 'christiankirk', 'daniellehunter', 'azeezalshaair',
  'jalenpitre',
  // IND
  'anthonyrichardson', 'jonathantaylor', 'joshdowns', 'moaliecox', 'deforestbuckner',
  'zairefranklin', 'charvariusward',
  // JAX
  'travisetienne', 'jakobimeyers', 'timpatrick', 'antonharrison', 'joshhinesallen',
  'foyesadeoluokun', 'jourdanlewis', 'brianthomasjr', 'travonwalker',
  // KC
  'kareemhunt', 'rasheerice', 'johnsmithschuster', 'chrisjones', 'nickbolton',
  'trentmcduffie', 'isiahpacheco', 'xavierworthy',
  // LA
  'kyrenwilliams', 'davanteadams', 'kobieturner', 'jaredverse', 'kamrencurl',
  // LAC
  'najeeharris', 'keenanallen', 'quentinjohnston', 'rashawnslater', 'dashaunhand',
  'khalilmack', 'dontejackson', 'derwinjamesjr', 'asantasamueljr',
  // LV
  'zamirwhite', 'tylerlockett', 'tretucker', 'maxxcrosby', 'elandonroberts',
  'christianwilkins', 'natehobbs', 'trevonmoehrig', 'divinedeablo',
  // MIA
  'alexandermattison', 'tyreekhill', 'nickwestbrookikhine', 'darrenwaller',
  'jaydendaniels', 'bradleychubb', 'artieburns', 'devonachane', 'jaylenwaddle',
  'jevonholland', 'terronarmstead',
  // MIN
  'justinjefferson', 'jordanaddison', 'josholiver', 'christiandarrisaw',
  'jonathanallen', 'byronmurphyjr', 'ivanpacejr', 'aaronjones', 'jonathangreenard',
  'tjhockenson',
  // NE
  'rhamondrestevenson', 'demariodouglas', 'stefondiggs', 'michaelonwenu',
  'christianbarmore', 'klavonchaisson', 'jaylinnhawkins', 'kjobsorn', 'keionwhite',
  'jawhaunbentley', 'kyledugger', 'jabrillpeppers', 'jonathanjones',
  // NO
  'nyheimmillerhines', 'dantepettis', 'masontipton', 'juwanjohnson', 'davongodchaux',
  'demariodavis', 'justinreid', 'alvinkamara', 'chrisolave', 'rashidshaheed',
  'cameronjordan', 'tyrannmathieu', 'carlgranderson', 'petewerner',
  // NYG
  'jameiswinston', 'maliknabers', 'dariusslayton', 'chrismanhertz', 'andrewthomas',
  'dexterlawrence', 'brianburns', 'deontebanks', 'tyronetracyjr', 'wandalerobinson',
  'kayvonthibodeaux', 'bobbyokereke',
  // NYJ
  'justinfields', 'garrettwilson', 'olufashanu', 'khalensaunders', 'jermainejohnson',
  'andrecisco', 'breecehall', 'haasonreddick', 'saucegardner', 'djreed', 'cjmosley',
  // PHI
  'jalenhurts', 'saquonbarkley', 'ajbrown', 'devontasmith', 'fredjohnson',
  'jalencarter', 'jordandavis',
  // PIT
  'treysermon', 'dkmetcalf', 'jonnusmith', 'broderickjones', 'cameronheyward',
  'jalenramsey', 'alexhighsmith', 'minkahfitzpatrick', 'joeyporterjr',
  // SEA
  'kennethwalker', 'charlescross', 'leonardwilliams', 'demarcuslawrence', 'julianlove',
  'genosmith', 'kennethwalkeriii', 'riqwoolen', 'boyemafe', 'noahfant', 'dreengreenlaw',
  // SF
  'brandonaiyuk', 'trentwilliams', 'deommodorelenoir', 'deebosamuel', 'drengreenlaw',
  // TB
  'rachaadwhite', 'mikeevans', 'rodgodwin', 'calijahkancey', 'lavontedavid',
  'buckyirving', 'chrisgodwin', 'antoinewinfieldjr', 'zyonmccollum',
  // TEN
  'tonypollard', 'calvinridley', 'jamesproche', 'chigoziemokonkwo', 'jclatham',
  'jeffreysimmons', 'ljariussneed', 'haroldlandryiii', 'amanihooker',
  'kennethmurrayjr',
  // WAS
  'jeremymcnichols', 'terrymclaurin', 'chrismoore', 'daronpayne', 'bobbywagner',
  'marshonlattimore', 'brianrobinsonjr', 'dyamibrown', 'jeremychinn', 'mikesainristil',
];

const MEDIUM = [
  'joeybosa', 'cairasantos', 'coreybojorquez', 'braxtonberrios', 'patrickmahomes',
  'pukanacua', 'zachwilson', 'rigobertosanchez', 'andresborregales', 'cesarruiz',
  'eddypineiro', 'jordanmailata', 'vitavea', 'talanoahufanga', 'frankieluvu',
  'amonrastbrown', 'jaxonsmithnjigba', 'fredwarner',
];

const TONES = new Map();
for (const k of DARK) TONES.set(k, RB_SKIN.DARK);
for (const k of MEDIUM) TONES.set(k, RB_SKIN.MEDIUM);

/** The Retro Bowl skin tone for a real player (2 when not listed). */
export function rbSkinFor(firstName, lastName) {
  const key = norm(`${firstName ?? ''}${lastName ?? ''}`);
  if (!key) return RB_SKIN.LIGHT;
  return TONES.get(key) ?? RB_SKIN.LIGHT;
}
