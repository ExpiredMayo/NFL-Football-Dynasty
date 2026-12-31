/* ============================================================
   colleges.js — the college football landscape behind the draft
   ============================================================
   Every prospect comes from a college program: its conference,
   its prestige and the town the player calls home. The map covers
   the programs in the name pool; anything else is placed in a
   sensible group by name, so every generated player has a real
   college background.
   ============================================================ */

import { hashSeed } from '../core/rng.js';

export const COLLEGE_CONFERENCES = [
  'SEC', 'Big Ten', 'Big 12', 'ACC', 'Pac-12', 'American',
  'Mountain West', 'Sun Belt', 'MAC', 'Conference USA',
  'Independents', 'FCS', 'Ivy League',
];

/** The power conferences, in strength order. */
export const POWER_CONFERENCES = ['SEC', 'Big Ten', 'Big 12', 'ACC', 'Pac-12'];

const PROGRAM_CONFERENCE = {
  // SEC
  Alabama: 'SEC', Georgia: 'SEC', LSU: 'SEC', Florida: 'SEC', Auburn: 'SEC',
  Tennessee: 'SEC', 'Ole Miss': 'SEC', Arkansas: 'SEC', 'Mississippi State': 'SEC',
  'South Carolina': 'SEC', Kentucky: 'SEC', Missouri: 'SEC', Texas: 'SEC',
  Oklahoma: 'SEC', 'Texas A&M': 'SEC', Vanderbilt: 'SEC',
  // Big Ten
  'Ohio State': 'Big Ten', Michigan: 'Big Ten', 'Penn State': 'Big Ten',
  Wisconsin: 'Big Ten', Iowa: 'Big Ten', Nebraska: 'Big Ten', Oregon: 'Big Ten',
  Washington: 'Big Ten', USC: 'Big Ten', UCLA: 'Big Ten', 'Michigan State': 'Big Ten',
  Minnesota: 'Big Ten', Illinois: 'Big Ten', Indiana: 'Big Ten', Purdue: 'Big Ten',
  Northwestern: 'Big Ten', Maryland: 'Big Ten', Rutgers: 'Big Ten',
  // Big 12
  Baylor: 'Big 12', TCU: 'Big 12', 'Texas Tech': 'Big 12', 'Oklahoma State': 'Big 12',
  Kansas: 'Big 12', 'Kansas State': 'Big 12', 'Iowa State': 'Big 12',
  'West Virginia': 'Big 12', Cincinnati: 'Big 12', Houston: 'Big 12', UCF: 'Big 12',
  BYU: 'Big 12', Arizona: 'Big 12', 'Arizona State': 'Big 12', Colorado: 'Big 12',
  Utah: 'Big 12',
  // ACC
  Clemson: 'ACC', 'Florida State': 'ACC', 'Miami (FL)': 'ACC', 'NC State': 'ACC',
  'Wake Forest': 'ACC', Duke: 'ACC', 'North Carolina': 'ACC', Virginia: 'ACC',
  'Georgia Tech': 'ACC', Pittsburgh: 'ACC', Syracuse: 'ACC', 'Boston College': 'ACC',
  Louisville: 'ACC', 'Virginia Tech': 'ACC', SMU: 'ACC', Stanford: 'ACC', California: 'ACC',
  // Pac-12
  'Oregon State': 'Pac-12', 'Washington State': 'Pac-12',
  // American
  Memphis: 'American', Tulane: 'American', Tulsa: 'American', 'East Carolina': 'American',
  Navy: 'American', USF: 'American', Temple: 'American', UTSA: 'American',
  'North Texas': 'American', UAB: 'American', 'Florida Atlantic': 'American',
  Charlotte: 'American', Rice: 'American',
  // Mountain West
  'Boise State': 'Mountain West', 'Fresno State': 'Mountain West',
  'San Diego State': 'Mountain West', Nevada: 'Mountain West', UNLV: 'Mountain West',
  Hawaii: 'Mountain West', Wyoming: 'Mountain West', 'Colorado State': 'Mountain West',
  'New Mexico': 'Mountain West', 'San Jose State': 'Mountain West', 'Air Force': 'Mountain West',
  // Sun Belt
  Marshall: 'Sun Belt', 'Appalachian State': 'Sun Belt', 'Coastal Carolina': 'Sun Belt',
  Louisiana: 'Sun Belt', Troy: 'Sun Belt', 'Southern Miss': 'Sun Belt',
  'Western Kentucky': 'Sun Belt', 'Middle Tennessee': 'Sun Belt', 'Old Dominion': 'Sun Belt',
  'Georgia State': 'Sun Belt', 'Georgia Southern': 'Sun Belt', 'South Alabama': 'Sun Belt',
  'Texas State': 'Sun Belt', 'Arkansas State': 'Sun Belt', 'Louisiana Tech': 'Sun Belt',
  // MAC
  Toledo: 'MAC', 'Miami (OH)': 'MAC', Ohio: 'MAC', 'Bowling Green': 'MAC',
  'Northern Illinois': 'MAC', 'Central Michigan': 'MAC', 'Western Michigan': 'MAC',
  'Eastern Michigan': 'MAC', 'Ball State': 'MAC', Buffalo: 'MAC', Akron: 'MAC', 'Kent State': 'MAC',
  // Conference USA
  'Jacksonville State': 'Conference USA', 'Sam Houston': 'Conference USA',
  UTEP: 'Conference USA', Liberty: 'Conference USA', FIU: 'Conference USA',
  // Independents
  'Notre Dame': 'Independents', Connecticut: 'Independents', Massachusetts: 'Independents',
  Army: 'Independents',
  // FCS
  'North Dakota State': 'FCS', 'South Dakota State': 'FCS', Montana: 'FCS',
  'Montana State': 'FCS', Villanova: 'FCS', Delaware: 'FCS', 'James Madison': 'FCS',
  Richmond: 'FCS', Furman: 'FCS', 'Grambling State': 'FCS', 'Southern University': 'FCS',
  'Jackson State': 'FCS', 'Florida A&M': 'FCS', 'Bethune-Cookman': 'FCS',
  'North Carolina A&T': 'FCS', Howard: 'FCS', Hampton: 'FCS', 'Alcorn State': 'FCS',
  'Prairie View A&M': 'FCS', 'Central State': 'FCS', Tuskegee: 'FCS', Morehouse: 'FCS',
  'Albany State': 'FCS', 'Bowie State': 'FCS', 'Virginia Union': 'FCS',
  'Winston-Salem State': 'FCS', Livingstone: 'FCS', 'Fayetteville State': 'FCS', Shaw: 'FCS',
  'Grand Valley State': 'FCS', 'Ferris State': 'FCS', 'Northwest Missouri State': 'FCS',
  'Valdosta State': 'FCS', 'West Florida': 'FCS', 'Minnesota State': 'FCS',
  'Pittsburg State': 'FCS', 'Delta State': 'FCS', Harding: 'FCS', 'Ouachita Baptist': 'FCS',
};

const FALLBACK_CONFERENCES = [
  'American', 'Mountain West', 'Sun Belt', 'MAC', 'Conference USA', 'FCS',
];

export function collegeConference(college) {
  const name = String(college ?? '');
  if (PROGRAM_CONFERENCE[name]) return PROGRAM_CONFERENCE[name];
  const h = hashSeed(name || 'college');
  return FALLBACK_CONFERENCES[h % FALLBACK_CONFERENCES.length];
}

const BLUE_BLOOD = new Set([
  'Alabama', 'Georgia', 'Ohio State', 'Michigan', 'LSU', 'Clemson', 'Notre Dame',
  'Texas', 'Oklahoma', 'USC', 'Penn State', 'Oregon', 'Florida', 'Florida State',
  'Auburn', 'Texas A&M', 'Tennessee', 'Washington', 'Wisconsin', 'Iowa', 'Nebraska',
]);

const POWER_PROGRAMS = new Set([
  ...POWER_CONFERENCES.flatMap(() => []),
  'Miami (FL)', 'UCLA', 'North Carolina', 'Stanford', 'TCU', 'Baylor', 'Utah',
  'Oklahoma State', 'West Virginia', 'Louisville', 'Virginia Tech', 'Pittsburgh',
  'Arizona', 'Arizona State', 'Colorado', 'BYU', 'Cincinnati', 'Houston', 'UCF',
  'Kansas State', 'Iowa State', 'Northwestern', 'Minnesota', 'Illinois', 'Indiana',
  'Purdue', 'Maryland', 'Rutgers', 'Boston College', 'Syracuse', 'Duke', 'Wake Forest',
  'Georgia Tech', 'California', 'SMU',
]);

/** Prestige 1 (small school) – 5 (blue blood); affects production and readiness. */
export function collegePrestige(college) {
  const name = String(college ?? '');
  if (BLUE_BLOOD.has(name)) return 5;
  if (POWER_PROGRAMS.has(name)) return 4;
  const conf = collegeConference(name);
  if (POWER_CONFERENCES.includes(conf)) return 4;
  if (conf === 'American' || conf === 'Mountain West' || conf === 'Sun Belt' || conf === 'MAC') return 3;
  if (conf === 'Conference USA') return 2;
  if (conf === 'Independents') return 3;
  return 2;
}

export const HOMETOWNS = [
  'Miami, FL', 'Tampa, FL', 'Orlando, FL', 'Jacksonville, FL', 'Fort Lauderdale, FL',
  'Atlanta, GA', 'Savannah, GA', 'Augusta, GA', 'Columbus, GA', 'Macon, GA',
  'Birmingham, AL', 'Mobile, AL', 'Montgomery, AL', 'Huntsville, AL', 'Tuscaloosa, AL',
  'New Orleans, LA', 'Baton Rouge, LA', 'Shreveport, LA', 'Lafayette, LA', 'Monroe, LA',
  'Jackson, MS', 'Hattiesburg, MS', 'Biloxi, MS', 'Oxford, MS', 'Starkville, MS',
  'Houston, TX', 'Dallas, TX', 'Fort Worth, TX', 'San Antonio, TX', 'Austin, TX',
  'El Paso, TX', 'Lubbock, TX', 'Waco, TX', 'College Station, TX', 'Corpus Christi, TX',
  'Oklahoma City, OK', 'Tulsa, OK', 'Norman, OK', 'Stillwater, OK', 'Lawton, OK',
  'Kansas City, MO', 'St. Louis, MO', 'Springfield, MO', 'Columbia, MO', 'Joplin, MO',
  'Little Rock, AR', 'Fayetteville, AR', 'Fort Smith, AR', 'Jonesboro, AR', 'Pine Bluff, AR',
  'Nashville, TN', 'Memphis, TN', 'Knoxville, TN', 'Chattanooga, TN', 'Clarksville, TN',
  'Louisville, KY', 'Lexington, KY', 'Bowling Green, KY', 'Owensboro, KY', 'Covington, KY',
  'Columbia, SC', 'Charleston, SC', 'Greenville, SC', 'Spartanburg, SC', 'Myrtle Beach, SC',
  'Charlotte, NC', 'Raleigh, NC', 'Durham, NC', 'Greensboro, NC', 'Winston-Salem, NC',
  'Richmond, VA', 'Norfolk, VA', 'Virginia Beach, VA', 'Roanoke, VA', 'Charlottesville, VA',
  'Washington, DC', 'Baltimore, MD', 'Annapolis, MD', 'Frederick, MD', 'Silver Spring, MD',
  'Philadelphia, PA', 'Pittsburgh, PA', 'Harrisburg, PA', 'Allentown, PA', 'Scranton, PA',
  'New York, NY', 'Buffalo, NY', 'Syracuse, NY', 'Rochester, NY', 'Albany, NY',
  'Boston, MA', 'Worcester, MA', 'Springfield, MA', 'Lowell, MA', 'New Haven, CT',
  'Newark, NJ', 'Jersey City, NJ', 'Trenton, NJ', 'Camden, NJ', 'Atlantic City, NJ',
  'Columbus, OH', 'Cleveland, OH', 'Cincinnati, OH', 'Toledo, OH', 'Akron, OH',
  'Detroit, MI', 'Grand Rapids, MI', 'Lansing, MI', 'Ann Arbor, MI', 'Flint, MI',
  'Indianapolis, IN', 'Fort Wayne, IN', 'South Bend, IN', 'Bloomington, IN', 'Evansville, IN',
  'Chicago, IL', 'Springfield, IL', 'Peoria, IL', 'Rockford, IL', 'Champaign, IL',
  'Milwaukee, WI', 'Madison, WI', 'Green Bay, WI', 'Kenosha, WI', 'Eau Claire, WI',
  'Minneapolis, MN', 'St. Paul, MN', 'Duluth, MN', 'Rochester, MN', 'Bloomington, MN',
  'Des Moines, IA', 'Cedar Rapids, IA', 'Davenport, IA', 'Ames, IA', 'Iowa City, IA',
  'Omaha, NE', 'Lincoln, NE', 'Kearney, NE', 'Fargo, ND', 'Sioux Falls, SD',
  'Denver, CO', 'Colorado Springs, CO', 'Boulder, CO', 'Fort Collins, CO', 'Pueblo, CO',
  'Salt Lake City, UT', 'Provo, UT', 'Ogden, UT', 'Logan, UT', 'St. George, UT',
  'Phoenix, AZ', 'Tucson, AZ', 'Mesa, AZ', 'Scottsdale, AZ', 'Tempe, AZ',
  'Las Vegas, NV', 'Reno, NV', 'Henderson, NV', 'Carson City, NV', 'Elko, NV',
  'Seattle, WA', 'Spokane, WA', 'Tacoma, WA', 'Vancouver, WA', 'Everett, WA',
  'Portland, OR', 'Eugene, OR', 'Salem, OR', 'Bend, OR', 'Medford, OR',
  'Los Angeles, CA', 'San Diego, CA', 'San Francisco, CA', 'Sacramento, CA', 'San Jose, CA',
  'Oakland, CA', 'Fresno, CA', 'Long Beach, CA', 'Anaheim, CA', 'Riverside, CA',
  'Honolulu, HI', 'Anchorage, AK', 'Boise, ID', 'Billings, MT', 'Cheyenne, WY',
  'Miami Gardens, FL', 'East Rutherford, NJ', 'Paradise, NV', 'Arlington, TX', 'Inglewood, CA',
];
