/* ============================================================
   nflhistory.js — the real NFL, one continuous database
   ============================================================
   This is the seed of the single NFL history database. Real
   championships, Super Bowls, award winners, Hall of Fame
   classes, retired numbers, all-time team records and the
   historical record book are all sourced from the NFL's record
   books as published by Wikipedia. The game's Legacy engine
   merges these real entries with every fictional season the user
   plays, in the same league.history database.

   Sources (last verified when this snapshot was taken):
   - Wikipedia, "List of NFL champions (1920–1969)"
   - Wikipedia, "List of Super Bowl champions" (through LX)
   - Wikipedia, "Super Bowl Most Valuable Player" (through LX)
   - Wikipedia, "List of NFL Most Valuable Player awards"
   - Wikipedia, "List of Pro Football Hall of Fame inductees"
     (bundled in assets/data/history/hof.html)
   - Wikipedia, "List of NFL retired numbers"
     (bundled in assets/data/history/retired.html)
   - Wikipedia, "List of all-time NFL win–loss records"
   - Pro-Football-Reference.com (sourced by the pages above)
   ============================================================ */

export const HISTORY_SOURCES = [
  { id: 'champions', name: 'List of NFL champions (1920–1969)', url: 'https://en.wikipedia.org/wiki/List_of_NFL_champions_(1920%E2%80%931969)', verified: '2026-12' },
  { id: 'superbowl', name: 'List of Super Bowl champions', url: 'https://en.wikipedia.org/wiki/List_of_Super_Bowl_champions', verified: '2026-12' },
  { id: 'sbmvp', name: 'Super Bowl Most Valuable Player', url: 'https://en.wikipedia.org/wiki/Super_Bowl_MVP', verified: '2026-12' },
  { id: 'mvp', name: 'List of NFL Most Valuable Player awards', url: 'https://en.wikipedia.org/wiki/List_of_NFL_Most_Valuable_Player_awards', verified: '2026-12' },
  { id: 'hof', name: 'List of Pro Football Hall of Fame inductees', url: 'https://en.wikipedia.org/wiki/List_of_Pro_Football_Hall_of_Fame_inductees', verified: '2026-12' },
  { id: 'retired', name: 'List of NFL retired numbers', url: 'https://en.wikipedia.org/wiki/List_of_NFL_retired_numbers', verified: '2026-12' },
  { id: 'records', name: 'List of all-time NFL win–loss records', url: 'https://en.wikipedia.org/wiki/List_of_all-time_NFL_win%E2%80%93loss_records', verified: '2026-12' },
];

/* ============================================================
   CHAMPIONSHIPS — every NFL champion, NFL Championship Game,
   AFL champion, AAFC champion and Super Bowl
   ============================================================
   Fields: season | league | title | winner | loser | winner score |
   loser score | venue | city | date | MVP
   ============================================================ */

const CHAMPIONSHIP_ROWS = `
1920|APFA|APFA champion|Akron Pros|Decatur Staleys||||||
1921|APFA|APFA champion|Chicago Staleys|Buffalo All-Americans||||||
1922|NFL|NFL champion|Canton Bulldogs|Chicago Bears||||||
1923|NFL|NFL champion|Canton Bulldogs|Chicago Bears||||||
1924|NFL|NFL champion|Cleveland Bulldogs|Chicago Bears||||||
1925|NFL|NFL champion|Chicago Cardinals|Pottsville Maroons||||||
1926|NFL|NFL champion|Frankford Yellow Jackets|Chicago Bears||||||
1927|NFL|NFL champion|New York Giants|Green Bay Packers||||||
1928|NFL|NFL champion|Providence Steam Roller|Frankford Yellow Jackets||||||
1929|NFL|NFL champion|Green Bay Packers|New York Giants||||||
1930|NFL|NFL champion|Green Bay Packers|New York Giants||||||
1931|NFL|NFL champion|Green Bay Packers|Portsmouth Spartans||||||
1932|NFL|NFL champion|Chicago Bears|Green Bay Packers||||||
1933|NFL|NFL Championship Game|Chicago Bears|New York Giants|23|21|Wrigley Field|Chicago|1933-12-17|
1934|NFL|NFL Championship Game|New York Giants|Chicago Bears|30|13|Polo Grounds|New York|1934-12-09|
1935|NFL|NFL Championship Game|Detroit Lions|New York Giants|26|7|University of Detroit Stadium|Detroit|1935-12-15|
1936|NFL|NFL Championship Game|Green Bay Packers|Boston Redskins|21|6|Polo Grounds|New York|1936-12-13|
1937|NFL|NFL Championship Game|Washington Redskins|Chicago Bears|28|21|Wrigley Field|Chicago|1937-12-12|
1938|NFL|NFL Championship Game|New York Giants|Green Bay Packers|23|17|Polo Grounds|New York|1938-12-11|
1939|NFL|NFL Championship Game|Green Bay Packers|New York Giants|27|0|Dairy Bowl|West Allis|1939-12-10|
1940|NFL|NFL Championship Game|Chicago Bears|Washington Redskins|73|0|Griffith Stadium|Washington|1940-12-08|
1941|NFL|NFL Championship Game|Chicago Bears|New York Giants|37|9|Wrigley Field|Chicago|1941-12-21|
1942|NFL|NFL Championship Game|Washington Redskins|Chicago Bears|14|6|Griffith Stadium|Washington|1942-12-13|
1943|NFL|NFL Championship Game|Chicago Bears|Washington Redskins|41|21|Wrigley Field|Chicago|1943-12-26|
1944|NFL|NFL Championship Game|Green Bay Packers|New York Giants|14|7|Polo Grounds|New York|1944-12-17|
1945|NFL|NFL Championship Game|Cleveland Rams|Washington Redskins|15|14|Cleveland Stadium|Cleveland|1945-12-16|
1946|NFL|NFL Championship Game|Chicago Bears|New York Giants|24|14|Polo Grounds|New York|1946-12-15|
1947|NFL|NFL Championship Game|Chicago Cardinals|Philadelphia Eagles|28|21|Comiskey Park|Chicago|1947-12-28|
1948|NFL|NFL Championship Game|Philadelphia Eagles|Chicago Cardinals|7|0|Shibe Park|Philadelphia|1948-12-19|
1949|NFL|NFL Championship Game|Philadelphia Eagles|Los Angeles Rams|14|0|Los Angeles Memorial Coliseum|Los Angeles|1949-12-18|
1950|NFL|NFL Championship Game|Cleveland Browns|Los Angeles Rams|30|28|Cleveland Stadium|Cleveland|1950-12-24|
1951|NFL|NFL Championship Game|Los Angeles Rams|Cleveland Browns|24|17|Los Angeles Memorial Coliseum|Los Angeles|1951-12-23|
1952|NFL|NFL Championship Game|Detroit Lions|Cleveland Browns|17|7|Cleveland Stadium|Cleveland|1952-12-28|
1953|NFL|NFL Championship Game|Detroit Lions|Cleveland Browns|17|16|Briggs Stadium|Detroit|1953-12-27|
1954|NFL|NFL Championship Game|Cleveland Browns|Detroit Lions|56|10|Cleveland Stadium|Cleveland|1954-12-26|
1955|NFL|NFL Championship Game|Cleveland Browns|Los Angeles Rams|38|14|Los Angeles Memorial Coliseum|Los Angeles|1955-12-26|
1956|NFL|NFL Championship Game|New York Giants|Chicago Bears|47|7|Yankee Stadium|New York|1956-12-30|
1957|NFL|NFL Championship Game|Detroit Lions|Cleveland Browns|59|14|Briggs Stadium|Detroit|1957-12-29|
1958|NFL|NFL Championship Game|Baltimore Colts|New York Giants|23|17|Yankee Stadium|New York|1958-12-28|
1959|NFL|NFL Championship Game|Baltimore Colts|New York Giants|31|16|Memorial Stadium|Baltimore|1959-12-27|
1960|NFL|NFL Championship Game|Philadelphia Eagles|Green Bay Packers|17|13|Franklin Field|Philadelphia|1960-12-26|
1961|NFL|NFL Championship Game|Green Bay Packers|New York Giants|37|0|City Stadium|Green Bay|1961-12-31|
1962|NFL|NFL Championship Game|Green Bay Packers|New York Giants|16|7|Yankee Stadium|New York|1962-12-30|
1963|NFL|NFL Championship Game|Chicago Bears|New York Giants|14|10|Wrigley Field|Chicago|1963-12-29|
1964|NFL|NFL Championship Game|Cleveland Browns|Baltimore Colts|27|0|Cleveland Stadium|Cleveland|1964-12-27|
1965|NFL|NFL Championship Game|Green Bay Packers|Cleveland Browns|23|12|Lambeau Field|Green Bay|1966-01-02|
1966|NFL|NFL Championship Game|Green Bay Packers|Dallas Cowboys|34|27|Cotton Bowl|Dallas|1967-01-01|
1967|NFL|NFL Championship Game|Green Bay Packers|Dallas Cowboys|21|17|Lambeau Field|Green Bay|1967-12-31|
1968|NFL|NFL Championship Game|Baltimore Colts|Cleveland Browns|34|0|Cleveland Stadium|Cleveland|1968-12-29|
1969|NFL|NFL Championship Game|Minnesota Vikings|Cleveland Browns|27|7|Metropolitan Stadium|Bloomington|1970-01-04|
1960|AFL|AFL Championship Game|Houston Oilers|Los Angeles Chargers|24|16|||1961-01-01|
1961|AFL|AFL Championship Game|Houston Oilers|Los Angeles Chargers|10|3|||1961-12-24|
1962|AFL|AFL Championship Game|Dallas Texans|Houston Oilers|20|17|||1962-12-23|
1963|AFL|AFL Championship Game|Los Angeles Chargers|Boston Patriots|51|10|||1964-01-05|
1964|AFL|AFL Championship Game|Buffalo Bills|Los Angeles Chargers|20|7|||1964-12-26|
1965|AFL|AFL Championship Game|Buffalo Bills|Los Angeles Chargers|23|0|||1965-12-26|
1966|AFL|AFL Championship Game|Kansas City Chiefs|Buffalo Bills|31|7|||1967-01-01|
1967|AFL|AFL Championship Game|Oakland Raiders|Houston Oilers|40|7|||1967-12-31|
1968|AFL|AFL Championship Game|New York Jets|Oakland Raiders|27|23|||1968-12-29|
1969|AFL|AFL Championship Game|Kansas City Chiefs|Oakland Raiders|16|7|||1969-12-28|
1946|AAFC|AAFC Championship Game|Cleveland Browns|New York Yankees|14|9|||1946-12-22|
1947|AAFC|AAFC Championship Game|Cleveland Browns|New York Yankees|14|3|||1947-12-14|
1948|AAFC|AAFC Championship Game|Cleveland Browns|Buffalo Bills|49|7|||1948-12-19|
1949|AAFC|AAFC Championship Game|Cleveland Browns|San Francisco 49ers|21|7|||1949-12-11|
1966|SB|Super Bowl I|Green Bay Packers|Kansas City Chiefs|35|10|Los Angeles Memorial Coliseum|Los Angeles|1967-01-15|Bart Starr
1967|SB|Super Bowl II|Green Bay Packers|Oakland Raiders|33|14|Miami Orange Bowl|Miami|1968-01-14|Bart Starr
1968|SB|Super Bowl III|New York Jets|Baltimore Colts|16|7|Miami Orange Bowl|Miami|1969-01-12|Joe Namath
1969|SB|Super Bowl IV|Kansas City Chiefs|Minnesota Vikings|23|7|Tulane Stadium|New Orleans|1970-01-11|Len Dawson
1970|SB|Super Bowl V|Baltimore Colts|Dallas Cowboys|16|13|Miami Orange Bowl|Miami|1971-01-17|Chuck Howley
1971|SB|Super Bowl VI|Dallas Cowboys|Miami Dolphins|24|3|Tulane Stadium|New Orleans|1972-01-16|Roger Staubach
1972|SB|Super Bowl VII|Miami Dolphins|Washington Redskins|14|7|Los Angeles Memorial Coliseum|Los Angeles|1973-01-14|Jake Scott
1973|SB|Super Bowl VIII|Miami Dolphins|Minnesota Vikings|24|7|Rice Stadium|Houston|1974-01-13|Larry Csonka
1974|SB|Super Bowl IX|Pittsburgh Steelers|Minnesota Vikings|16|6|Tulane Stadium|New Orleans|1975-01-12|Franco Harris
1975|SB|Super Bowl X|Pittsburgh Steelers|Dallas Cowboys|21|17|Miami Orange Bowl|Miami|1976-01-18|Lynn Swann
1976|SB|Super Bowl XI|Oakland Raiders|Minnesota Vikings|32|14|Rose Bowl|Pasadena|1977-01-09|Fred Biletnikoff
1977|SB|Super Bowl XII|Dallas Cowboys|Denver Broncos|27|10|Louisiana Superdome|New Orleans|1978-01-15|Harvey Martin & Randy White
1978|SB|Super Bowl XIII|Pittsburgh Steelers|Dallas Cowboys|35|31|Miami Orange Bowl|Miami|1979-01-21|Terry Bradshaw
1979|SB|Super Bowl XIV|Pittsburgh Steelers|Los Angeles Rams|31|19|Rose Bowl|Pasadena|1980-01-20|Terry Bradshaw
1980|SB|Super Bowl XV|Oakland Raiders|Philadelphia Eagles|27|10|Louisiana Superdome|New Orleans|1981-01-25|Jim Plunkett
1981|SB|Super Bowl XVI|San Francisco 49ers|Cincinnati Bengals|26|21|Pontiac Silverdome|Pontiac|1982-01-24|Joe Montana
1982|SB|Super Bowl XVII|Washington Redskins|Miami Dolphins|27|17|Rose Bowl|Pasadena|1983-01-30|John Riggins
1983|SB|Super Bowl XVIII|Los Angeles Raiders|Washington Redskins|38|9|Tampa Stadium|Tampa|1984-01-22|Marcus Allen
1984|SB|Super Bowl XIX|San Francisco 49ers|Miami Dolphins|38|16|Stanford Stadium|Stanford|1985-01-20|Joe Montana
1985|SB|Super Bowl XX|Chicago Bears|New England Patriots|46|10|Louisiana Superdome|New Orleans|1986-01-26|Richard Dent
1986|SB|Super Bowl XXI|New York Giants|Denver Broncos|39|20|Rose Bowl|Pasadena|1987-01-25|Phil Simms
1987|SB|Super Bowl XXII|Washington Redskins|Denver Broncos|42|10|San Diego–Jack Murphy Stadium|San Diego|1988-01-31|Doug Williams
1988|SB|Super Bowl XXIII|San Francisco 49ers|Cincinnati Bengals|20|16|Joe Robbie Stadium|Miami|1989-01-22|Jerry Rice
1989|SB|Super Bowl XXIV|San Francisco 49ers|Denver Broncos|55|10|Louisiana Superdome|New Orleans|1990-01-28|Joe Montana
1990|SB|Super Bowl XXV|New York Giants|Buffalo Bills|20|19|Tampa Stadium|Tampa|1991-01-27|Ottis Anderson
1991|SB|Super Bowl XXVI|Washington Redskins|Buffalo Bills|37|24|Metrodome|Minneapolis|1992-01-26|Mark Rypien
1992|SB|Super Bowl XXVII|Dallas Cowboys|Buffalo Bills|52|17|Rose Bowl|Pasadena|1993-01-31|Troy Aikman
1993|SB|Super Bowl XXVIII|Dallas Cowboys|Buffalo Bills|30|13|Georgia Dome|Atlanta|1994-01-30|Emmitt Smith
1994|SB|Super Bowl XXIX|San Francisco 49ers|San Diego Chargers|49|26|Joe Robbie Stadium|Miami|1995-01-29|Steve Young
1995|SB|Super Bowl XXX|Dallas Cowboys|Pittsburgh Steelers|27|17|Sun Devil Stadium|Tempe|1996-01-28|Larry Brown
1996|SB|Super Bowl XXXI|Green Bay Packers|New England Patriots|35|21|Louisiana Superdome|New Orleans|1997-01-26|Desmond Howard
1997|SB|Super Bowl XXXII|Denver Broncos|Green Bay Packers|31|24|Qualcomm Stadium|San Diego|1998-01-25|Terrell Davis
1998|SB|Super Bowl XXXIII|Denver Broncos|Atlanta Falcons|34|19|Pro Player Stadium|Miami|1999-01-31|John Elway
1999|SB|Super Bowl XXXIV|St. Louis Rams|Tennessee Titans|23|16|Georgia Dome|Atlanta|2000-01-30|Kurt Warner
2000|SB|Super Bowl XXXV|Baltimore Ravens|New York Giants|34|7|Raymond James Stadium|Tampa|2001-01-28|Ray Lewis
2001|SB|Super Bowl XXXVI|New England Patriots|St. Louis Rams|20|17|Louisiana Superdome|New Orleans|2002-02-03|Tom Brady
2002|SB|Super Bowl XXXVII|Tampa Bay Buccaneers|Oakland Raiders|48|21|Qualcomm Stadium|San Diego|2003-01-26|Dexter Jackson
2003|SB|Super Bowl XXXVIII|New England Patriots|Carolina Panthers|32|29|Reliant Stadium|Houston|2004-02-01|Tom Brady
2004|SB|Super Bowl XXXIX|New England Patriots|Philadelphia Eagles|24|21|Alltel Stadium|Jacksonville|2005-02-06|Deion Branch
2005|SB|Super Bowl XL|Pittsburgh Steelers|Seattle Seahawks|21|10|Ford Field|Detroit|2006-02-05|Hines Ward
2006|SB|Super Bowl XLI|Indianapolis Colts|Chicago Bears|29|17|Dolphin Stadium|Miami|2007-02-04|Peyton Manning
2007|SB|Super Bowl XLII|New York Giants|New England Patriots|17|14|University of Phoenix Stadium|Glendale|2008-02-03|Eli Manning
2008|SB|Super Bowl XLIII|Pittsburgh Steelers|Arizona Cardinals|27|23|Raymond James Stadium|Tampa|2009-02-01|Santonio Holmes
2009|SB|Super Bowl XLIV|New Orleans Saints|Indianapolis Colts|31|17|Sun Life Stadium|Miami|2010-02-07|Drew Brees
2010|SB|Super Bowl XLV|Green Bay Packers|Pittsburgh Steelers|31|25|Cowboys Stadium|Arlington|2011-02-06|Aaron Rodgers
2011|SB|Super Bowl XLVI|New York Giants|New England Patriots|21|17|Lucas Oil Stadium|Indianapolis|2012-02-05|Eli Manning
2012|SB|Super Bowl XLVII|Baltimore Ravens|San Francisco 49ers|34|31|Mercedes-Benz Superdome|New Orleans|2013-02-03|Joe Flacco
2013|SB|Super Bowl XLVIII|Seattle Seahawks|Denver Broncos|43|8|MetLife Stadium|East Rutherford|2014-02-02|Malcolm Smith
2014|SB|Super Bowl XLIX|New England Patriots|Seattle Seahawks|28|24|University of Phoenix Stadium|Glendale|2015-02-01|Tom Brady
2015|SB|Super Bowl 50|Denver Broncos|Carolina Panthers|24|10|Levi's Stadium|Santa Clara|2016-02-07|Von Miller
2016|SB|Super Bowl LI|New England Patriots|Atlanta Falcons|34|28|NRG Stadium|Houston|2017-02-05|Tom Brady
2017|SB|Super Bowl LII|Philadelphia Eagles|New England Patriots|41|33|U.S. Bank Stadium|Minneapolis|2018-02-04|Nick Foles
2018|SB|Super Bowl LIII|New England Patriots|Los Angeles Rams|13|3|Mercedes-Benz Stadium|Atlanta|2019-02-03|Julian Edelman
2019|SB|Super Bowl LIV|Kansas City Chiefs|San Francisco 49ers|31|20|Hard Rock Stadium|Miami Gardens|2020-02-02|Patrick Mahomes
2020|SB|Super Bowl LV|Tampa Bay Buccaneers|Kansas City Chiefs|31|9|Raymond James Stadium|Tampa|2021-02-07|Tom Brady
2021|SB|Super Bowl LVI|Los Angeles Rams|Cincinnati Bengals|23|20|SoFi Stadium|Inglewood|2022-02-13|Cooper Kupp
2022|SB|Super Bowl LVII|Kansas City Chiefs|Philadelphia Eagles|38|35|State Farm Stadium|Glendale|2023-02-12|Patrick Mahomes
2023|SB|Super Bowl LVIII|Kansas City Chiefs|San Francisco 49ers|25|22|Allegiant Stadium|Paradise|2024-02-11|Patrick Mahomes
2024|SB|Super Bowl LIX|Philadelphia Eagles|Kansas City Chiefs|40|22|Caesars Superdome|New Orleans|2025-02-09|Jalen Hurts
2025|SB|Super Bowl LX|Seattle Seahawks|New England Patriots|29|13|Levi's Stadium|Santa Clara|2026-02-08|Kenneth Walker III
`;

export function nflChampionshipRows() {
  return CHAMPIONSHIP_ROWS.trim().split('\n').map((line) => {
    const [
      season, league, title, winner, loser, ws, ls, venue, city, date, mvp,
    ] = line.split('|');
    return {
      season: Number(season), league, title,
      winner, loser,
      winnerScore: ws === '' || ws == null ? null : Number(ws),
      loserScore: ls === '' || ls == null ? null : Number(ls),
      venue: venue || null, city: city || null, date: date || null,
      mvp: mvp || null,
    };
  });
}

/* ============================================================
   AP NFL MOST VALUABLE PLAYER — every winner, 1957–2025
   ============================================================ */

const AP_MVP_ROWS = `
1957|Jim Brown|CLE|FB
1958|Jim Brown|CLE|FB
1959|Johnny Unitas|BAL|QB
1960|Norm Van Brocklin|PHI|QB
1961|Paul Hornung|GB|HB
1962|Jim Taylor|GB|FB
1963|Y.A. Tittle|NYG|QB
1964|Johnny Unitas|BAL|QB
1965|Jim Brown|CLE|FB
1966|Bart Starr|GB|QB
1967|Johnny Unitas|BAL|QB
1968|Earl Morrall|BAL|QB
1969|Roman Gabriel|LA|QB
1970|John Brodie|SF|QB
1971|Alan Page|MIN|DT
1972|Larry Brown|WAS|RB
1973|O.J. Simpson|BUF|RB
1974|Ken Stabler|OAK|QB
1975|Fran Tarkenton|MIN|QB
1976|Bert Jones|BAL|QB
1977|Walter Payton|CHI|RB
1978|Earl Campbell|HOU|RB
1979|Earl Campbell|HOU|RB
1980|Brian Sipe|CLE|QB
1981|Ken Anderson|CIN|QB
1982|Mark Moseley|WAS|K
1983|Joe Theismann|WAS|QB
1984|Dan Marino|MIA|QB
1985|Marcus Allen|LAR|RB
1986|Lawrence Taylor|NYG|LB
1987|John Elway|DEN|QB
1988|Boomer Esiason|CIN|QB
1989|Joe Montana|SF|QB
1990|Joe Montana|SF|QB
1991|Thurman Thomas|BUF|RB
1992|Steve Young|SF|QB
1993|Emmitt Smith|DAL|RB
1994|Steve Young|SF|QB
1995|Brett Favre|GB|QB
1996|Brett Favre|GB|QB
1997|Brett Favre|GB|QB
1998|Terrell Davis|DEN|RB
1999|Kurt Warner|STL|QB
2000|Marshall Faulk|STL|RB
2001|Kurt Warner|STL|QB
2002|Rich Gannon|OAK|QB
2003|Peyton Manning|IND|QB
2004|Peyton Manning|IND|QB
2005|Shaun Alexander|SEA|RB
2006|LaDainian Tomlinson|SD|RB
2007|Tom Brady|NE|QB
2008|Peyton Manning|IND|QB
2009|Peyton Manning|IND|QB
2010|Tom Brady|NE|QB
2011|Aaron Rodgers|GB|QB
2012|Adrian Peterson|MIN|RB
2013|Peyton Manning|DEN|QB
2014|Aaron Rodgers|GB|QB
2015|Cam Newton|CAR|QB
2016|Matt Ryan|ATL|QB
2017|Tom Brady|NE|QB
2018|Patrick Mahomes|KC|QB
2019|Lamar Jackson|BAL|QB
2020|Aaron Rodgers|GB|QB
2021|Aaron Rodgers|GB|QB
2022|Patrick Mahomes|KC|QB
2023|Lamar Jackson|BAL|QB
2024|Josh Allen|BUF|QB
2025|Matthew Stafford|LAR|QB
`;

export function nflApMvpRows() {
  return AP_MVP_ROWS.trim().split('\n').map((line) => {
    const [year, playerName, teamAbbr, pos] = line.split('|');
    return { year: Number(year), playerName, teamAbbr, pos };
  });
}

/* ============================================================
   FRANCHISE HISTORY — all 32 clubs, their identities, homes and
   all-time regular-season / playoff records through 2025
   ============================================================
   All-time records: games, wins, losses, ties (ties in parentheses
   are since 1972, when the NFL began counting them in win pct).
   Playoff records through the 2025–26 playoffs.
   ============================================================ */

export const FRANCHISE_HISTORY = {
  ARI: {
    founded: 1898, firstSeason: 1920, original: 'Morgan Athletic Club (Chicago)',
    names: ['Racine Cardinals (1920–1921)', 'Chicago Cardinals (1922–1959)', 'St. Louis Cardinals (1960–1987)', 'Phoenix Cardinals (1988–1993)', 'Arizona Cardinals (1994–present)'],
    relocations: ['Chicago → St. Louis (1960)', 'St. Louis → Phoenix (1988)', 'Phoenix → Tempe (1988)', 'Tempe → Glendale (2006)'],
    stadiums: ['Normal Park (1920–1921)', 'Comiskey Park (1922–1925, 1929–1930, 1940–1958)', 'Wrigley Field (1931–1938)', 'Busch Stadium (1960–1965)', 'Sun Devil Stadium (1988–2005)', 'State Farm Stadium (2006–present)'],
    allTime: { gp: 1476, w: 600, l: 835, t: 41 },
    playoffs: { gp: 17, w: 7, l: 10 },
  },
  ATL: {
    founded: 1965, firstSeason: 1966, original: 'Atlanta Falcons',
    names: ['Atlanta Falcons (1966–present)'], relocations: [],
    stadiums: ['Atlanta–Fulton County Stadium (1966–1991)', 'Georgia Dome (1992–2016)', 'Mercedes-Benz Stadium (2017–present)'],
    allTime: { gp: 946, w: 409, l: 531, t: 6 },
    playoffs: { gp: 24, w: 10, l: 14 },
  },
  BAL: {
    founded: 1996, firstSeason: 1996, original: 'Baltimore Ravens',
    names: ['Baltimore Ravens (1996–present)'], relocations: ['Cleveland → Baltimore (1996)'],
    stadiums: ['Memorial Stadium (1996–1997)', 'M&T Bank Stadium (1998–present)'],
    allTime: { gp: 498, w: 280, l: 217, t: 1 },
    playoffs: { gp: 32, w: 18, l: 14 },
  },
  BUF: {
    founded: 1959, firstSeason: 1960, original: 'Buffalo Bills (AFL)',
    names: ['Buffalo Bills (1960–present)'], relocations: [],
    stadiums: ['War Memorial Stadium (1960–1972)', 'Rich Stadium (1973–1997)', 'Ralph Wilson Stadium (1998–2025)', 'Highmark Stadium (2026–present)'],
    allTime: { gp: 1029, w: 509, l: 512, t: 8 },
    playoffs: { gp: 45, w: 22, l: 23 },
  },
  CAR: {
    founded: 1993, firstSeason: 1995, original: 'Carolina Panthers',
    names: ['Carolina Panthers (1995–present)'], relocations: [],
    stadiums: ['Clemson Memorial Stadium (1995)', 'Ericsson Stadium (1996–2004)', 'Bank of America Stadium (2005–present)'],
    allTime: { gp: 514, w: 234, l: 279, t: 1 },
    playoffs: { gp: 18, w: 9, l: 9 },
  },
  CHI: {
    founded: 1919, firstSeason: 1920, original: 'Decatur Staleys',
    names: ['Decatur Staleys (1920)', 'Chicago Staleys (1921)', 'Chicago Bears (1922–present)'],
    relocations: ['Decatur → Chicago (1921)'],
    stadiums: ['Staley Field (1920)', 'Wrigley Field (1921–1970)', 'Soldier Field (1971–present)'],
    allTime: { gp: 1515, w: 820, l: 654, t: 42 },
    playoffs: { gp: 39, w: 18, l: 21 },
  },
  CIN: {
    founded: 1967, firstSeason: 1968, original: 'Cincinnati Bengals',
    names: ['Cincinnati Bengals (1968–present)'], relocations: [],
    stadiums: ['Nippert Stadium (1968–1969)', 'Riverfront Stadium (1970–1999)', 'Paul Brown Stadium (2000–2021)', 'Paycor Stadium (2022–present)'],
    allTime: { gp: 917, w: 417, l: 495, t: 5 },
    playoffs: { gp: 26, w: 10, l: 16 },
  },
  CLE: {
    founded: 1946, firstSeason: 1946, original: 'Cleveland Browns (AAFC)',
    names: ['Cleveland Browns (1946–1995, 1999–present)'], relocations: ['Cleveland → Baltimore (1996, franchise became the Ravens)'],
    stadiums: ['Cleveland Stadium (1946–1995)', 'Cleveland Browns Stadium (1999–present)'],
    allTime: { gp: 1154, w: 575, l: 565, t: 14 },
    playoffs: { gp: 39, w: 17, l: 22 },
  },
  DAL: {
    founded: 1960, firstSeason: 1960, original: 'Dallas Cowboys',
    names: ['Dallas Cowboys (1960–present)'], relocations: [],
    stadiums: ['Cotton Bowl (1960–1970)', 'Texas Stadium (1971–2008)', 'AT&T Stadium (2009–present)'],
    allTime: { gp: 1028, w: 581, l: 440, t: 7 },
    playoffs: { gp: 67, w: 36, l: 31 },
  },
  DEN: {
    founded: 1960, firstSeason: 1960, original: 'Denver Broncos (AFL)',
    names: ['Denver Broncos (1960–present)'], relocations: [],
    stadiums: ['Bears Stadium (1960–1967)', 'Mile High Stadium (1968–2000)', 'Empower Field at Mile High (2001–present)'],
    allTime: { gp: 1030, w: 542, l: 478, t: 10 },
    playoffs: { gp: 45, w: 24, l: 21 },
  },
  DET: {
    founded: 1930, firstSeason: 1930, original: 'Portsmouth Spartans',
    names: ['Portsmouth Spartans (1930–1933)', 'Detroit Lions (1934–present)'],
    relocations: ['Portsmouth → Detroit (1934)'],
    stadiums: ['Universal Stadium (1930–1933)', 'University of Detroit Stadium (1934–1937, 1940)', 'Tiger Stadium (1938–1939, 1941–1974)', 'Pontiac Silverdome (1975–2001)', 'Ford Field (2002–present)'],
    allTime: { gp: 1379, w: 625, l: 720, t: 34 },
    playoffs: { gp: 24, w: 9, l: 15 },
  },
  GB: {
    founded: 1919, firstSeason: 1921, original: 'Green Bay Packers',
    names: ['Green Bay Packers (1921–present)'], relocations: [],
    stadiums: ['City Stadium (1921–1956)', 'Lambeau Field (1957–present)'],
    allTime: { gp: 1482, w: 826, l: 617, t: 39 },
    playoffs: { gp: 65, w: 37, l: 28 },
  },
  HOU: {
    founded: 1999, firstSeason: 2002, original: 'Houston Texans',
    names: ['Houston Texans (2002–present)'], relocations: [],
    stadiums: ['Reliant Stadium (2002–2025)', 'NRG Stadium (2026–present)'],
    allTime: { gp: 401, w: 179, l: 222 },
    playoffs: { gp: 16, w: 7, l: 9 },
  },
  IND: {
    founded: 1953, firstSeason: 1953, original: 'Baltimore Colts',
    names: ['Baltimore Colts (1953–1983)', 'Indianapolis Colts (1984–present)'],
    relocations: ['Baltimore → Indianapolis (1984)'],
    stadiums: ['Memorial Stadium (1953–1983)', 'RCA Dome (1984–2007)', 'Lucas Oil Stadium (2008–present)'],
    allTime: { gp: 1112, w: 576, l: 528, t: 8 },
    playoffs: { gp: 48, w: 23, l: 25 },
  },
  JAX: {
    founded: 1993, firstSeason: 1995, original: 'Jacksonville Jaguars',
    names: ['Jacksonville Jaguars (1995–present)'], relocations: [],
    stadiums: ['Jacksonville Municipal Stadium (1995–present)'],
    allTime: { gp: 513, w: 223, l: 290 },
    playoffs: { gp: 17, w: 8, l: 9 },
  },
  KC: {
    founded: 1959, firstSeason: 1960, original: 'Dallas Texans (AFL)',
    names: ['Dallas Texans (1960–1962)', 'Kansas City Chiefs (1963–present)'],
    relocations: ['Dallas → Kansas City (1963)'],
    stadiums: ['Cotton Bowl (1960–1962)', 'Municipal Stadium (1963–1971)', 'Arrowhead Stadium (1972–present)'],
    allTime: { gp: 1029, w: 562, l: 455, t: 12 },
    playoffs: { gp: 48, w: 26, l: 22 },
  },
  LA: {
    founded: 1936, firstSeason: 1937, original: 'Cleveland Rams',
    names: ['Cleveland Rams (1937–1945)', 'Los Angeles Rams (1946–1994)', 'St. Louis Rams (1995–2015)', 'Los Angeles Rams (2016–present)'],
    relocations: ['Cleveland → Los Angeles (1946)', 'Los Angeles → St. Louis (1995)', 'St. Louis → Los Angeles (2016)'],
    stadiums: ['Cleveland Municipal Stadium (1937, 1939–1941)', 'League Park (1937)', 'Shaw Stadium (1938)', 'Los Angeles Memorial Coliseum (1946–1979, 2016–2019)', 'Anaheim Stadium (1980–1994)', 'Busch Stadium (1995)', 'Trans World Dome (1995–2000)', 'Edward Jones Dome (2001–2015)', 'SoFi Stadium (2020–present)'],
    allTime: { gp: 1281, w: 643, l: 617, t: 21 },
    playoffs: { gp: 59, w: 29, l: 30 },
  },
  LAC: {
    founded: 1959, firstSeason: 1960, original: 'Los Angeles Chargers (AFL)',
    names: ['Los Angeles Chargers (1960)', 'San Diego Chargers (1961–2016)', 'Los Angeles Chargers (2017–present)'],
    relocations: ['Los Angeles → San Diego (1961)', 'San Diego → Los Angeles (2017)'],
    stadiums: ['Los Angeles Memorial Coliseum (1960)', 'Balboa Stadium (1961–1966)', 'San Diego Stadium (1967–2016)', 'StubHub Center (2017–2019)', 'SoFi Stadium (2020–present)'],
    allTime: { gp: 1030, w: 507, l: 512, t: 11 },
    playoffs: { gp: 33, w: 12, l: 21 },
  },
  LV: {
    founded: 1960, firstSeason: 1960, original: 'Oakland Raiders (AFL)',
    names: ['Oakland Raiders (1960–1981)', 'Los Angeles Raiders (1982–1994)', 'Oakland Raiders (1995–2019)', 'Las Vegas Raiders (2020–present)'],
    relocations: ['Oakland → Los Angeles (1982)', 'Los Angeles → Oakland (1995)', 'Oakland → Las Vegas (2020)'],
    stadiums: ['Kezar Stadium (1960)', 'Candlestick Park (1960–1961)', 'Frank Youell Field (1962–1965)', 'Oakland Coliseum (1966–1981, 1995–2019)', 'Los Angeles Memorial Coliseum (1982–1994)', 'Allegiant Stadium (2020–present)'],
    allTime: { gp: 1029, w: 517, l: 502, t: 11 },
    playoffs: { gp: 45, w: 25, l: 20 },
  },
  MIA: {
    founded: 1965, firstSeason: 1966, original: 'Miami Dolphins (AFL)',
    names: ['Miami Dolphins (1966–present)'], relocations: [],
    stadiums: ['Miami Orange Bowl (1966–1986)', 'Joe Robbie Stadium (1987–present)'],
    allTime: { gp: 946, w: 512, l: 430, t: 4 },
    playoffs: { gp: 43, w: 20, l: 23 },
  },
  MIN: {
    founded: 1960, firstSeason: 1961, original: 'Minnesota Vikings',
    names: ['Minnesota Vikings (1961–present)'], relocations: [],
    stadiums: ['Metropolitan Stadium (1961–1981)', 'Hubert H. Humphrey Metrodome (1982–2013)', 'TCF Bank Stadium (2014–2015)', 'U.S. Bank Stadium (2016–present)'],
    allTime: { gp: 1016, w: 556, l: 449, t: 11 },
    playoffs: { gp: 53, w: 21, l: 32 },
  },
  NE: {
    founded: 1959, firstSeason: 1960, original: 'Boston Patriots (AFL)',
    names: ['Boston Patriots (1960–1970)', 'New England Patriots (1971–present)'],
    relocations: ['Boston → Foxborough (1971)'],
    stadiums: ['Nickerson Field (1960–1962)', 'Fenway Park (1963–1968)', 'Alumni Stadium (1969)', 'Harvard Stadium (1970)', 'Foxboro Stadium (1971–2001)', 'Gillette Stadium (2002–present)'],
    allTime: { gp: 1030, w: 566, l: 455, t: 9 },
    playoffs: { gp: 63, w: 40, l: 23 },
  },
  NO: {
    founded: 1966, firstSeason: 1967, original: 'New Orleans Saints',
    names: ['New Orleans Saints (1967–present)'], relocations: [],
    stadiums: ['Tulane Stadium (1967–1974)', 'Louisiana Superdome (1975–present)'],
    allTime: { gp: 931, w: 426, l: 500, t: 5 },
    playoffs: { gp: 23, w: 10, l: 13 },
  },
  NYG: {
    founded: 1925, firstSeason: 1925, original: 'New York Giants',
    names: ['New York Giants (1925–present)'], relocations: [],
    stadiums: ['Polo Grounds (1925–1955)', 'Yankee Stadium (1956–1973)', 'Yale Bowl (1973–1974)', 'Shea Stadium (1975)', 'Giants Stadium (1976–2009)', 'MetLife Stadium (2010–present)'],
    allTime: { gp: 1451, w: 735, l: 681, t: 35 },
    playoffs: { gp: 51, w: 25, l: 26 },
  },
  NYJ: {
    founded: 1959, firstSeason: 1960, original: 'New York Titans (AFL)',
    names: ['New York Titans (1960–1962)', 'New York Jets (1963–present)'],
    relocations: ['New York → New Jersey (1984)'],
    stadiums: ['Polo Grounds (1960–1963)', 'Shea Stadium (1964–1983)', 'Giants Stadium (1984–2009)', 'MetLife Stadium (2010–present)'],
    allTime: { gp: 1030, w: 440, l: 582, t: 8 },
    playoffs: { gp: 25, w: 12, l: 13 },
  },
  PHI: {
    founded: 1933, firstSeason: 1933, original: 'Philadelphia Eagles',
    names: ['Philadelphia Eagles (1933–present)'], relocations: [],
    stadiums: ['Baker Bowl (1933–1935)', 'Philadelphia Municipal Stadium (1936–1957)', 'Franklin Field (1958–1970)', 'Veterans Stadium (1971–2002)', 'Lincoln Financial Field (2003–present)'],
    allTime: { gp: 1334, w: 653, l: 654, t: 27 },
    playoffs: { gp: 56, w: 29, l: 27 },
  },
  PIT: {
    founded: 1933, firstSeason: 1933, original: 'Pittsburgh Pirates',
    names: ['Pittsburgh Pirates (1933–1939)', 'Pittsburgh Steelers (1940–present)', 'Steagles (1943)', 'Card-Pitt (1944)'],
    relocations: [],
    stadiums: ['Forbes Field (1933–1963)', 'Pitt Stadium (1958–1969)', 'Three Rivers Stadium (1970–2000)', 'Acrisure Stadium (2001–present)'],
    allTime: { gp: 1317, w: 699, l: 596, t: 22 },
    playoffs: { gp: 66, w: 36, l: 30 },
  },
  SEA: {
    founded: 1974, firstSeason: 1976, original: 'Seattle Seahawks',
    names: ['Seattle Seahawks (1976–present)'], relocations: [],
    stadiums: ['Kingdome (1976–2000)', 'Husky Stadium (2000–2001)', 'Lumen Field (2002–present)'],
    allTime: { gp: 806, w: 424, l: 381, t: 1 },
    playoffs: { gp: 39, w: 20, l: 19 },
  },
  SF: {
    founded: 1944, firstSeason: 1946, original: 'San Francisco 49ers (AAFC)',
    names: ['San Francisco 49ers (1946–present)'], relocations: [],
    stadiums: ['Kezar Stadium (1946–1970)', 'Candlestick Park (1971–2013)', "Levi's Stadium (2014–present)"],
    allTime: { gp: 1202, w: 654, l: 532, t: 16 },
    playoffs: { gp: 66, w: 40, l: 26 },
  },
  TB: {
    founded: 1974, firstSeason: 1976, original: 'Tampa Bay Buccaneers',
    names: ['Tampa Bay Buccaneers (1976–present)'], relocations: [],
    stadiums: ['Tampa Stadium (1976–1997)', 'Raymond James Stadium (1998–present)'],
    allTime: { gp: 806, w: 331, l: 474, t: 1 },
    playoffs: { gp: 25, w: 12, l: 13 },
  },
  TEN: {
    founded: 1959, firstSeason: 1960, original: 'Houston Oilers (AFL)',
    names: ['Houston Oilers (1960–1996)', 'Tennessee Oilers (1997–1998)', 'Tennessee Titans (1999–present)'],
    relocations: ['Houston → Memphis (1997)', 'Memphis → Nashville (1998)'],
    stadiums: ['Jeppesen Stadium (1960–1964)', 'Rice Stadium (1965–1967)', 'Astrodome (1968–1996)', 'Liberty Bowl Memorial Stadium (1997)', 'Vanderbilt Stadium (1998)', 'Nissan Stadium (1999–present)'],
    allTime: { gp: 1030, w: 484, l: 540, t: 6 },
    playoffs: { gp: 40, w: 17, l: 23 },
  },
  WAS: {
    founded: 1932, firstSeason: 1932, original: 'Boston Braves',
    names: ['Boston Braves (1932)', 'Boston Redskins (1933–1936)', 'Washington Redskins (1937–2019)', 'Washington Football Team (2020–2021)', 'Washington Commanders (2022–present)'],
    relocations: ['Boston → Washington (1937)'],
    stadiums: ['Braves Field (1932)', 'Fenway Park (1933–1936)', 'Griffith Stadium (1937–1960)', 'RFK Stadium (1961–1996)', 'FedExField (1997–present)'],
    allTime: { gp: 1348, w: 652, l: 666, t: 30 },
    playoffs: { gp: 46, w: 25, l: 21 },
  },
};

/* ============================================================
   ALL-TIME RECORD BOOK — the real NFL records, with previous
   holders kept in history so breaking one never erases the past
   ============================================================ */

const realRecord = (id, category, label, stat, value, holder, team, season, history = [], note = null) => ({
  id, category, label, stat, value, holder, team, season,
  history, era: 'real', note, historyLog: [],
});

const prev = (value, holder, team, season) => ({ value, holder, team, season });

export const ALL_TIME_RECORDS = [
  /* ---------------- individual career ---------------- */
  realRecord('c_passYds', 'individualCareer', 'Career passing yards', 'passYds', 89214, 'Tom Brady', 'NE / TB', '2000–2022', [
    prev(80358, 'Drew Brees', 'NO', '2001–2020'),
    prev(71940, 'Peyton Manning', 'IND / DEN', '1998–2015'),
    prev(71838, 'Brett Favre', 'GB / NYJ / MIN', '1991–2010'),
    prev(61361, 'Dan Marino', 'MIA', '1983–1999'),
  ]),
  realRecord('c_passTD', 'individualCareer', 'Career passing touchdowns', 'passTD', 649, 'Tom Brady', 'NE / TB', '2000–2022', [
    prev(571, 'Drew Brees', 'NO', '2001–2020'),
    prev(539, 'Peyton Manning', 'IND / DEN', '1998–2015'),
    prev(508, 'Brett Favre', 'GB / NYJ / MIN', '1991–2010'),
    prev(420, 'Dan Marino', 'MIA', '1983–1999'),
  ]),
  realRecord('c_rushYds', 'individualCareer', 'Career rushing yards', 'rushYds', 18355, 'Emmitt Smith', 'DAL / ARI', '1990–2004', [
    prev(16726, 'Walter Payton', 'CHI', '1975–1987'),
    prev(16000, 'Frank Gore', 'SF / IND / MIA / BUF / NYJ', '2005–2020'),
    prev(15269, 'Barry Sanders', 'DET', '1989–1998'),
    prev(14918, 'Adrian Peterson', 'MIN / NO / ARI / WAS / DET / ATL / SEA', '2007–2020'),
  ]),
  realRecord('c_rushTD', 'individualCareer', 'Career rushing touchdowns', 'rushTD', 164, 'Emmitt Smith', 'DAL / ARI', '1990–2004', [
    prev(145, 'LaDainian Tomlinson', 'SD / NYJ', '2001–2011'),
    prev(123, 'Marcus Allen', 'LAR / KC', '1982–1997'),
    prev(110, 'Walter Payton', 'CHI', '1975–1987'),
    prev(106, 'Jim Brown', 'CLE', '1957–1965'),
  ]),
  realRecord('c_rec', 'individualCareer', 'Career receptions', 'rec', 1549, 'Jerry Rice', 'SF / OAK / SEA', '1985–2004', [
    prev(1432, 'Larry Fitzgerald', 'ARI', '2004–2020'),
    prev(1325, 'Tony Gonzalez', 'KC / ATL', '1997–2013'),
    prev(1102, 'Marvin Harrison', 'IND', '1996–2008'),
    prev(1101, 'Cris Carter', 'PHI / MIN / MIA', '1987–2002'),
  ]),
  realRecord('c_recYds', 'individualCareer', 'Career receiving yards', 'recYds', 22895, 'Jerry Rice', 'SF / OAK / SEA', '1985–2004', [
    prev(17492, 'Larry Fitzgerald', 'ARI', '2004–2020'),
    prev(15934, 'Terrell Owens', 'SF / PHI / DAL / BUF / CIN', '1996–2010'),
    prev(15292, 'Randy Moss', 'MIN / OAK / NE / TEN / SF', '1998–2012'),
    prev(15208, 'Isaac Bruce', 'LAR / SF', '1994–2009'),
  ]),
  realRecord('c_recTD', 'individualCareer', 'Career receiving touchdowns', 'recTD', 197, 'Jerry Rice', 'SF / OAK / SEA', '1985–2004', [
    prev(156, 'Randy Moss', 'MIN / OAK / NE / TEN / SF', '1998–2012'),
    prev(153, 'Terrell Owens', 'SF / PHI / DAL / BUF / CIN', '1996–2010'),
    prev(130, 'Cris Carter', 'PHI / MIN / MIA', '1987–2002'),
    prev(128, 'Marvin Harrison', 'IND', '1996–2008'),
  ]),
  realRecord('c_sacks', 'individualCareer', 'Career sacks', 'defSacks', 200, 'Bruce Smith', 'BUF / WAS', '1985–2003', [
    prev(198, 'Reggie White', 'PHI / GB / CAR', '1985–2000'),
    prev(160, 'Kevin Greene', 'LAR / PIT / CAR / SF', '1985–1999'),
    prev(159.5, 'Julius Peppers', 'CAR / CHI / GB', '2002–2018'),
    prev(150.5, 'Chris Doleman', 'MIN / ATL / SF', '1985–1999'),
  ], 'Sacks became an official statistic in 1982.'),
  realRecord('c_ints', 'individualCareer', 'Career interceptions', 'ints', 81, 'Paul Krause', 'WAS / MIN', '1964–1979', [
    prev(79, 'Emlen Tunnell', 'NYG / GB', '1948–1961'),
    prev(71, 'Rod Woodson', 'PIT / BAL / SF / OAK', '1987–2003'),
    prev(68, 'Dick "Night Train" Lane', 'LAR / CHI / DET', '1952–1965'),
    prev(65, 'Ken Riley', 'CIN', '1969–1983'),
  ]),
  realRecord('c_fg', 'individualCareer', 'Career field goals made', 'fgMade', 599, 'Adam Vinatieri', 'NE / IND', '1996–2019', [
    prev(565, 'Morten Andersen', 'NO / ATL / NYG / KC / MIN', '1982–2007'),
    prev(538, 'Gary Anderson', 'PIT / PHI / SF / MIN / TEN', '1982–2004'),
    prev(495, 'Jason Hanson', 'DET', '1992–2012'),
    prev(478, 'John Carney', 'NO / SD / NYJ / KC / NYG', '1987–2010'),
  ]),
  realRecord('c_pts', 'individualCareer', 'Career points scored', 'points', 2673, 'Adam Vinatieri', 'NE / IND', '1996–2019', [
    prev(2544, 'Morten Andersen', 'NO / ATL / NYG / KC / MIN', '1982–2007'),
    prev(2434, 'Gary Anderson', 'PIT / PHI / SF / MIN / TEN', '1982–2004'),
    prev(2150, 'Jason Hanson', 'DET', '1992–2012'),
    prev(2062, 'John Carney', 'NO / SD / NYJ / KC / NYG', '1987–2010'),
  ]),

  /* ---------------- individual season ---------------- */
  realRecord('s_passYds', 'individualSeason', 'Single-season passing yards', 'passYds', 5477, 'Peyton Manning', 'DEN', '2013', [
    prev(5476, 'Drew Brees', 'NO', '2011'),
    prev(5316, 'Tom Brady', 'TB', '2021'),
    prev(5250, 'Patrick Mahomes', 'KC', '2022'),
    prev(5097, 'Patrick Mahomes', 'KC', '2018'),
  ]),
  realRecord('s_passTD', 'individualSeason', 'Single-season passing touchdowns', 'passTD', 55, 'Peyton Manning', 'DEN', '2013', [
    prev(50, 'Patrick Mahomes', 'KC', '2018'),
    prev(50, 'Tom Brady', 'NE', '2007'),
    prev(49, 'Peyton Manning', 'IND', '2004'),
    prev(48, 'Dan Marino', 'MIA', '1984'),
  ]),
  realRecord('s_rushYds', 'individualSeason', 'Single-season rushing yards', 'rushYds', 2105, 'Eric Dickerson', 'LAR', '1984', [
    prev(2097, 'Adrian Peterson', 'MIN', '2012'),
    prev(2066, 'Jamal Lewis', 'BAL', '2003'),
    prev(2053, 'Barry Sanders', 'DET', '1997'),
    prev(2008, 'Terrell Davis', 'DEN', '1998'),
  ]),
  realRecord('s_rushTD', 'individualSeason', 'Single-season rushing touchdowns', 'rushTD', 28, 'LaDainian Tomlinson', 'SD', '2006', [
    prev(27, 'Shaun Alexander', 'SEA', '2005'),
    prev(27, 'Priest Holmes', 'KC', '2003'),
    prev(25, 'Emmitt Smith', 'DAL', '1995'),
    prev(24, 'John Riggins', 'WAS', '1983'),
  ]),
  realRecord('s_rec', 'individualSeason', 'Single-season receptions', 'rec', 149, 'Michael Thomas', 'NO', '2019', [
    prev(143, 'Marvin Harrison', 'IND', '2002'),
    prev(136, 'Antonio Brown', 'PIT', '2015'),
    prev(136, 'Julio Jones', 'ATL', '2015'),
    prev(129, 'Wes Welker', 'NE', '2012'),
  ]),
  realRecord('s_recYds', 'individualSeason', 'Single-season receiving yards', 'recYds', 1964, 'Calvin Johnson', 'DET', '2012', [
    prev(1871, 'Julio Jones', 'ATL', '2015'),
    prev(1848, 'Jerry Rice', 'SF', '1995'),
    prev(1834, 'Antonio Brown', 'PIT', '2015'),
    prev(1809, 'Justin Jefferson', 'MIN', '2022'),
  ]),
  realRecord('s_recTD', 'individualSeason', 'Single-season receiving touchdowns', 'recTD', 23, 'Randy Moss', 'NE', '2007', [
    prev(22, 'Jerry Rice', 'SF', '1987'),
    prev(18, 'Rob Gronkowski', 'NE', '2011'),
  ]),
  realRecord('s_sacks', 'individualSeason', 'Single-season sacks', 'defSacks', 22.5, 'Michael Strahan', 'NYG', '2001', [
    prev(22.5, 'T.J. Watt', 'PIT', '2021'),
    prev(22, 'Jared Allen', 'MIN', '2011'),
    prev(22, 'Justin Houston', 'KC', '2014'),
    prev(20, 'DeMarcus Ware', 'DAL', '2008'),
  ], 'Sacks are official since 1982. Strahan and Watt share the record.'),
  realRecord('s_ints', 'individualSeason', 'Single-season interceptions', 'ints', 14, 'Dick "Night Train" Lane', 'LAR', '1952', [
    prev(13, 'Dan Sandifer', 'WAS', '1948'),
    prev(13, 'Spec Sanders', 'NYY', '1947'),
  ]),

  /* ---------------- individual game ---------------- */
  realRecord('g_passYds', 'individualGame', 'Single-game passing yards', 'passYds', 554, 'Norm Van Brocklin', 'LAR', '1951', [
    prev(527, 'Warren Moon', 'HOU', '1990'),
    prev(527, 'Matt Schaub', 'HOU', '2012'),
    prev(517, 'Tom Brady', 'NE', '2011'),
    prev(511, 'Drew Brees', 'NO', '2006'),
  ]),
  realRecord('g_passTD', 'individualGame', 'Single-game passing touchdowns', 'passTD', 7, 'Sid Luckman, Adrian Burk, George Blanda, Y.A. Tittle, Joe Kapp, Peyton Manning, Nick Foles', 'CHI / PHI / HOU / NYG / MIN / DEN / PHI', '1943–2013', [
    prev(6, 'Multiple quarterbacks', '', '1934–present'),
  ]),
  realRecord('g_rushYds', 'individualGame', 'Single-game rushing yards', 'rushYds', 296, 'Adrian Peterson', 'MIN', '2007', [
    prev(295, 'Jamal Lewis', 'BAL', '2003'),
    prev(286, 'Jerome Harrison', 'CLE', '2009'),
    prev(275, 'Walter Payton', 'CHI', '1977'),
  ]),
  realRecord('g_recYds', 'individualGame', 'Single-game receiving yards', 'recYds', 336, 'Flipper Anderson', 'LAR', '1989', [
    prev(309, 'Calvin Johnson', 'DET', '2012'),
    prev(300, 'Julio Jones', 'ATL', '2012'),
  ]),

  /* ---------------- team ---------------- */
  realRecord('t_wins', 'team', 'Most wins in a season', 'wins', 16, 'New England Patriots', 'NE', '2007', [
    prev(15, 'Pittsburgh Steelers', 'PIT', '2004'),
    prev(15, 'Minnesota Vikings', 'MIN', '1998'),
    prev(15, 'Chicago Bears', 'CHI', '1985'),
    prev(15, 'San Francisco 49ers', 'SF', '1984'),
  ], 'The NFL has played a 16-game season since 1978 and a 17-game season since 2021.'),
  realRecord('t_points', 'team', 'Most points in a season', 'points', 606, 'Denver Broncos', 'DEN', '2013', [
    prev(589, 'New England Patriots', 'NE', '2007'),
    prev(556, 'Minnesota Vikings', 'MIN', '1998'),
    prev(541, 'Los Angeles Rams', 'LAR', '1999'),
  ]),
  realRecord('t_championships', 'team', 'Most NFL championships', 'titles', 15, 'Green Bay Packers', 'GB', '1929–2010', [
    prev(14, 'Green Bay Packers', 'GB', '1929–1996'),
    prev(13, 'Green Bay Packers', 'GB', '1929–2010'),
    prev(9, 'Chicago Bears', 'CHI', '1921–1985'),
  ], 'The unified championship list counts NFL championships and Super Bowls together.'),
  realRecord('t_playoffWins', 'team', 'Most playoff games won', 'playoffWins', 40, 'New England Patriots', 'NE', '1963–2025', [
    prev(40, 'San Francisco 49ers', 'SF', '1946–2025'),
    prev(37, 'Green Bay Packers', 'GB', '1936–2025'),
    prev(36, 'Dallas Cowboys', 'DAL', '1960–2025'),
    prev(36, 'Pittsburgh Steelers', 'PIT', '1933–2025'),
  ]),

  /* ---------------- postseason ---------------- */
  realRecord('p_passYds', 'postseason', 'Career playoff passing yards', 'passYds', 13400, 'Tom Brady', 'NE / TB', '2001–2022', [
    prev(6221, 'Peyton Manning', 'IND / DEN', '1999–2015'),
    prev(6094, 'Ben Roethlisberger', 'PIT', '2004–2021'),
    prev(5855, 'Joe Montana', 'SF / KC', '1981–1994'),
    prev(5772, 'Brett Favre', 'GB / MIN', '1991–2010'),
  ]),
  realRecord('p_passTD', 'postseason', 'Career playoff passing touchdowns', 'passTD', 88, 'Tom Brady', 'NE / TB', '2001–2022', [
    prev(45, 'Joe Montana', 'SF / KC', '1981–1994'),
    prev(40, 'Patrick Mahomes', 'KC', '2018–2025'),
  ]),
  realRecord('p_rec', 'postseason', 'Career playoff receptions', 'rec', 151, 'Jerry Rice', 'SF / OAK / SEA', '1985–2004', [
    prev(101, 'Julian Edelman', 'NE', '2009–2020'),
    prev(96, 'Travis Kelce', 'KC', '2013–2025'),
  ]),
  realRecord('p_recYds', 'postseason', 'Career playoff receiving yards', 'recYds', 2245, 'Jerry Rice', 'SF / OAK / SEA', '1985–2004', [
    prev(1312, 'Julian Edelman', 'NE', '2009–2020'),
    prev(1212, 'Travis Kelce', 'KC', '2013–2025'),
  ]),
  realRecord('p_rushYds', 'postseason', 'Career playoff rushing yards', 'rushYds', 1586, 'Emmitt Smith', 'DAL / ARI', '1990–2004', [
    prev(1442, 'Franco Harris', 'PIT / SEA', '1972–1984'),
    prev(1341, 'Tony Dorsett', 'DAL / DEN', '1977–1988'),
  ]),
];

/* ============================================================
   HISTORICAL TIMELINE — the real milestones of pro football
   ============================================================ */

export const REAL_TIMELINE = [
  { year: 1920, date: '1920-09-17', title: 'The American Professional Football Association is founded', text: 'Team owners meet in Canton, Ohio, and form the APFA. The Akron Pros are named the first champions the following year.' },
  { year: 1921, date: '1921-04-30', title: 'Akron Pros named the first champions', text: 'The APFA awards the 1920 championship to Akron by a vote of the owners.' },
  { year: 1922, date: '1922-06-24', title: 'The APFA becomes the National Football League', text: 'The league changes its name to the NFL.' },
  { year: 1925, date: '1925-11-26', title: 'Red Grange turns professional', text: 'The Illinois star signs with the Chicago Bears and the barnstorming tour that follows helps build the league.' },
  { year: 1932, date: '1932-12-18', title: 'First NFL playoff game settles a tie', text: 'The Chicago Bears beat the Portsmouth Spartans 9–0 indoors at Chicago Stadium to win the 1932 championship.' },
  { year: 1933, date: '1933-12-17', title: 'First NFL Championship Game', text: 'The Bears beat the New York Giants 23–21 at Wrigley Field as the league splits into Eastern and Western Divisions.' },
  { year: 1936, date: '1936-02-08', title: 'First NFL draft is held', text: 'Jay Berwanger of Chicago is the first pick. The draft becomes the league\'s route to new talent.' },
  { year: 1943, date: '1943-06-01', title: 'The Steagles', text: 'With players away in the war, the Pittsburgh Steelers and Philadelphia Eagles merge for one season.' },
  { year: 1944, date: '1944-06-01', title: 'Card-Pitt', text: 'The Chicago Cardinals and Pittsburgh Steelers play the 1944 season as a single merged team.' },
  { year: 1946, date: '1946-06-01', title: 'The All-America Football Conference begins', text: 'The AAFC opens play with the Cleveland Browns, San Francisco 49ers and others challenging the NFL.' },
  { year: 1950, date: '1950-01-01', title: 'The AAFC merges into the NFL', text: 'The Cleveland Browns, San Francisco 49ers and Baltimore Colts join the NFL. The NFL later counts AAFC records.' },
  { year: 1958, date: '1958-12-28', title: 'The Greatest Game Ever Played', text: 'The Baltimore Colts beat the New York Giants 23–17 in the first NFL championship decided in sudden-death overtime.' },
  { year: 1960, date: '1960-09-09', title: 'The American Football League begins', text: 'The AFL opens its first season and establishes a rival league that changes the economics of professional football.' },
  { year: 1966, date: '1966-06-08', title: 'The AFL and NFL agree to merge', text: 'The leagues announce a common draft, a world championship game and a full merger to follow.' },
  { year: 1967, date: '1967-01-15', title: 'Super Bowl I', text: 'The Green Bay Packers beat the Kansas City Chiefs 35–10 at the Los Angeles Memorial Coliseum.' },
  { year: 1967, date: '1967-03-01', title: 'The first common draft', text: 'The AFL and NFL hold their first combined draft.' },
  { year: 1969, date: '1969-01-12', title: 'Joe Namath and the Jets deliver on a guarantee', text: 'The New York Jets of the AFL beat the Baltimore Colts 16–7 in Super Bowl III.' },
  { year: 1970, date: '1970-01-01', title: 'The AFL–NFL merger is complete', text: 'The league realigns into the AFC and NFC, and Monday Night Football makes its debut.' },
  { year: 1972, date: '1972-12-16', title: 'The perfect season', text: 'The Miami Dolphins beat the Washington Redskins 14–7 in Super Bowl VII and finish 17–0.' },
  { year: 1974, date: '1974-04-01', title: 'The 16-game season and the 5-yard contact rule', text: 'The NFL moves to a 16-game schedule and changes the rules on downfield contact.' },
  { year: 1978, date: '1978-01-01', title: 'A new playoff and season era', text: 'The league expands the regular season to 16 games, adds a second wild card and changes the defensive rules.' },
  { year: 1982, date: '1982-10-17', title: 'Standings during the strike', text: 'The NFL plays a shortened season during the players\' strike, with 16 teams in the playoff field.' },
  { year: 1993, date: '1993-03-01', title: 'Free agency and the salary cap arrive', text: 'The new collective bargaining agreement creates free agency and the salary cap.' },
  { year: 1994, date: '1994-06-01', title: 'The two-point conversion is added', text: 'The NFL adds the two-point conversion and makes the kickoff rules safer.' },
  { year: 1995, date: '1995-11-06', title: 'Cleveland moves to Baltimore', text: 'The Browns\' franchise moves to Baltimore and becomes the Ravens for 1996. Cleveland returns as an expansion team in 1999.' },
  { year: 2002, date: '2002-01-01', title: 'Houston returns and the league realigns', text: 'The Texans begin play and the NFL realigns into the eight divisions of the AFC and NFC.' },
  { year: 2009, date: '2009-01-01', title: 'The league celebrates its first century', text: 'The NFL names its 100th Anniversary All-Time Team and continues the record book into a new century.' },
  { year: 2011, date: '2011-08-05', title: 'NFL Honors is established', text: 'The league creates its annual awards show, held the night before the Super Bowl.' },
  { year: 2014, date: '2014-01-01', title: 'The Pro Bowl changes format', text: 'The NFL moves the Pro Bowl to a fantasy-style player draft.' },
  { year: 2020, date: '2020-01-01', title: 'The Washington Football Team', text: 'The Washington Redskins retire their name and play as the Washington Football Team.' },
  { year: 2021, date: '2021-03-23', title: 'A 17-game season', text: 'The NFL expands the regular season to 17 games and two more teams reach the playoff field.' },
  { year: 2022, date: '2022-02-02', title: 'The Washington Commanders', text: 'The Washington Football Team takes its new name.' },
  { year: 2025, date: '2025-02-09', title: 'The Eagles win Super Bowl LIX', text: 'Philadelphia beats Kansas City 40–22 in New Orleans.' },
  { year: 2026, date: '2026-02-08', title: 'The Seahawks win Super Bowl LX', text: 'Seattle beats New England 29–13 at Levi\'s Stadium. The real history is now yours to continue.' },
];

/* ============================================================
   LEGENDARY PLAYERS — real profiles, sourced from the Hall of
   Fame and the record book
   ============================================================ */

export const LEGENDARY_PLAYERS = [
  { id: 'real_jim_brown', name: 'Jim Brown', pos: 'FB', teams: ['CLE'], years: '1957–1965', hallOfFame: 1971,
    summary: 'The Cleveland fullback led the NFL in rushing in eight of his nine seasons and retired as its all-time leading rusher.',
    career: { rushYds: 12312, rushTD: 106, rushAtt: 2359, proBowls: 9, allPro: 8, titles: 1, mvp: 1 },
    links: [{ recordId: 'c_rushTD', value: 106, note: 'Held the career rushing touchdown record until 1984' }] },
  { id: 'real_walter_payton', name: 'Walter Payton', pos: 'RB', teams: ['CHI'], years: '1975–1987', hallOfFame: 1993,
    summary: 'Sweetness broke Jim Brown\'s rushing record in 1984 and held it until 2002.',
    career: { rushYds: 16726, rushTD: 110, rushAtt: 3838, rec: 492, recYds: 4538, proBowls: 9, allPro: 6, titles: 1, mvp: 1 },
    links: [{ recordId: 'c_rushYds', value: 16726, note: 'Passed by Emmitt Smith in 2002' }] },
  { id: 'real_jerry_rice', name: 'Jerry Rice', pos: 'WR', teams: ['SF', 'OAK', 'SEA'], years: '1985–2004', hallOfFame: 2010,
    summary: 'The most decorated receiver in NFL history: career leader in receptions, receiving yards and receiving touchdowns.',
    career: { rec: 1549, recYds: 22895, recTD: 197, proBowls: 13, allPro: 10, titles: 3 },
    links: [{ recordId: 'c_rec', value: 1549, note: 'Career receptions record' }, { recordId: 'c_recYds', value: 22895, note: 'Career receiving yards record' }, { recordId: 'c_recTD', value: 197, note: 'Career receiving touchdowns record' }] },
  { id: 'real_tom_brady', name: 'Tom Brady', pos: 'QB', teams: ['NE', 'TB'], years: '2000–2022', hallOfFame: 2024,
    summary: 'Seven-time Super Bowl champion and the NFL\'s career leader in passing yards and passing touchdowns.',
    career: { passYds: 89214, passTD: 649, passCmp: 7753, passAtt: 12050, proBowls: 15, allPro: 6, titles: 7, mvp: 3, sbMvp: 5 },
    links: [{ recordId: 'c_passYds', value: 89214, note: 'Career passing yards record' }, { recordId: 'c_passTD', value: 649, note: 'Career passing touchdowns record' }] },
  { id: 'real_joe_montana', name: 'Joe Montana', pos: 'QB', teams: ['SF', 'KC'], years: '1979–1994', hallOfFame: 2000,
    summary: 'Four-time Super Bowl champion and three-time Super Bowl MVP, the standard for the position in his era.',
    career: { passYds: 40551, passTD: 273, passCmp: 3409, passAtt: 5391, proBowls: 8, allPro: 3, titles: 4, mvp: 2, sbMvp: 3 } },
  { id: 'real_lawrence_taylor', name: 'Lawrence Taylor', pos: 'LB', teams: ['NYG'], years: '1981–1993', hallOfFame: 1999,
    summary: 'The most feared pass rusher of his time and the 1986 NFL MVP.',
    career: { defSacks: 132.5, ints: 9, tackles: 1423, proBowls: 10, allPro: 8, titles: 2, mvp: 1 } },
  { id: 'real_emmitt_smith', name: 'Emmitt Smith', pos: 'RB', teams: ['DAL', 'ARI'], years: '1990–2004', hallOfFame: 2010,
    summary: 'The NFL\'s all-time leading rusher and a three-time Super Bowl champion.',
    career: { rushYds: 18355, rushTD: 164, rushAtt: 4409, rec: 515, recYds: 3224, proBowls: 8, allPro: 4, titles: 3, mvp: 1, sbMvp: 1 },
    links: [{ recordId: 'c_rushYds', value: 18355, note: 'Career rushing yards record' }, { recordId: 'c_rushTD', value: 164, note: 'Career rushing touchdowns record' }] },
  { id: 'real_barry_sanders', name: 'Barry Sanders', pos: 'RB', teams: ['DET'], years: '1989–1998', hallOfFame: 2004,
    summary: 'The most elusive back of his generation, with 15,269 rushing yards and ten Pro Bowls in ten seasons.',
    career: { rushYds: 15269, rushTD: 99, rushAtt: 3062, rec: 352, recYds: 2921, proBowls: 10, allPro: 6 } },
  { id: 'real_peyton_manning', name: 'Peyton Manning', pos: 'QB', teams: ['IND', 'DEN'], years: '1998–2015', hallOfFame: 2021,
    summary: 'A record five-time NFL MVP and the leader of the single-season passing yards and touchdown records.',
    career: { passYds: 71940, passTD: 539, passCmp: 6490, passAtt: 9380, proBowls: 14, allPro: 7, titles: 2, mvp: 5, sbMvp: 1 },
    links: [{ recordId: 's_passYds', value: 5477, note: 'Single-season passing yards record' }, { recordId: 's_passTD', value: 55, note: 'Single-season passing touchdown record' }] },
  { id: 'real_brett_favre', name: 'Brett Favre', pos: 'QB', teams: ['ATL', 'GB', 'NYJ', 'MIN'], years: '1991–2010', hallOfFame: 2016,
    summary: 'A three-time NFL MVP and the first quarterback to win 500 games? He retired as the career leader in passing yards and touchdowns.',
    career: { passYds: 71838, passTD: 508, passCmp: 6300, proBowls: 11, allPro: 3, titles: 1, mvp: 3 } },
  { id: 'real_dan_marino', name: 'Dan Marino', pos: 'QB', teams: ['MIA'], years: '1983–1999', hallOfFame: 2005,
    summary: 'The 1984 NFL MVP threw for 5,084 yards and 48 touchdowns, a standard that stood for years.',
    career: { passYds: 61361, passTD: 420, passCmp: 4967, proBowls: 9, allPro: 3 } },
  { id: 'real_reggie_white', name: 'Reggie White', pos: 'DE', teams: ['PHI', 'GB', 'CAR'], years: '1985–2000', hallOfFame: 2006,
    summary: 'The Minister of Defense, the only player with his number retired by two teams and a Super Bowl champion with Green Bay.',
    career: { defSacks: 198, tackles: 1100, proBowls: 13, allPro: 10, titles: 1 } },
  { id: 'real_ray_lewis', name: 'Ray Lewis', pos: 'LB', teams: ['BAL'], years: '1996–2012', hallOfFame: 2018,
    summary: 'The heart of the Ravens\' defense and the MVP of Super Bowl XXXV.',
    career: { defSacks: 41.5, ints: 31, tackles: 2050, proBowls: 13, allPro: 7, titles: 2, sbMvp: 1 } },
  { id: 'real_randy_moss', name: 'Randy Moss', pos: 'WR', teams: ['MIN', 'OAK', 'NE', 'TEN', 'SF'], years: '1998–2012', hallOfFame: 2018,
    summary: 'One of the most explosive receivers in NFL history and the holder of the single-season receiving touchdown record.',
    career: { rec: 982, recYds: 15292, recTD: 156, proBowls: 6, allPro: 4 },
    links: [{ recordId: 's_recTD', value: 23, note: 'Single-season receiving touchdown record, 2007' }] },
  { id: 'real_calvin_johnson', name: 'Calvin Johnson', pos: 'WR', teams: ['DET'], years: '2007–2015', hallOfFame: 2021,
    summary: 'Megatron set the single-season receiving yards record with 1,964 in 2012.',
    career: { rec: 731, recYds: 11619, recTD: 83, proBowls: 6, allPro: 3 },
    links: [{ recordId: 's_recYds', value: 1964, note: 'Single-season receiving yards record, 2012' }] },
];

