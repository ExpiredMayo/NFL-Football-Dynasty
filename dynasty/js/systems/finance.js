/* ============================================================
   finance.js — revenue, expenses, fan satisfaction, stadium
   ============================================================ */

import { clamp, round, avg } from '../core/util.js';
import { capForSeason, capHitTotal } from '../core/contracts.js';
import { coachSalaryTotal } from '../core/coaches.js';
import { teamRating } from '../core/roster.js';

/** Base revenue assumptions by market size (1-5). */
const MARKET = {
  1: { tickets: 46_000_000, merch: 9_000_000, sponsor: 11_000_000 },
  2: { tickets: 58_000_000, merch: 12_000_000, sponsor: 15_000_000 },
  3: { tickets: 74_000_000, merch: 17_000_000, sponsor: 19_000_000 },
  4: { tickets: 92_000_000, merch: 24_000_000, sponsor: 25_000_000 },
  5: { tickets: 112_000_000, merch: 34_000_000, sponsor: 32_000_000 },
};

/**
 * Recalculate revenue and expenses for a team.
 * Returns the updated finances object.
 */
export function computeFinances(league, team) {
  const market = team.market ?? 3;
  const base = MARKET[market] ?? MARKET[3];
  const cap = capForSeason(league.seasonIndex);
  const capacity = team.stadium?.capacity ?? 70000;

  // fan satisfaction drives attendance
  const fans = team.fans ?? 70;
  const attendancePct = clamp(0.52 + (fans / 100) * 0.46, 0.5, 0.995);
  const ticketPrice = team.finances?.ticketPrice ?? 110;
  const homeGames = 8;
  const priceEffect = clamp(1 - (ticketPrice - 110) / 260, 0.55, 1.15);

  const tickets = Math.round(capacity * attendancePct * priceEffect * ticketPrice * homeGames * 0.41);
  const merch = Math.round(base.merch * (0.72 + (fans / 100) * 0.56));
  const sponsor = Math.round(base.sponsor * (0.8 + (team.reputation ?? 60) / 200));
  const broadcast = Math.round(cap * 0.74);
  const leagueShare = Math.round(cap * 0.16);
  const revenue = { tickets, merchandise: merch, sponsorship: sponsor, broadcast, league: leagueShare, other: 0 };
  revenue.other = Math.round((tickets + merch + sponsor) * 0.035);
  const totalRevenue = Object.values(revenue).reduce((a, b) => a + b, 0);

  const playerCost = team.roster.reduce((s, p) => s + capHitTotal(p.contract), 0);
  const coachCost = coachSalaryTotal(team.coaches);
  const upgrades = team.finances?.upgrades ?? [];
  const stadiumMods = upgrades.reduce((s, u) => s + (u.opsCostPerYear ?? 0), 0);
  const stadium = Math.round(capacity * 118 + 9_000_000 + stadiumMods);
  const operations = Math.round(totalRevenue * 0.115 + 12_000_000);
  const expenses = {
    players: playerCost, coaches: coachCost, stadium, operations,
    other: Math.round((coachCost + stadium) * 0.06),
  };
  const totalExpenses = Object.values(expenses).reduce((a, b) => a + b, 0);

  const net = totalRevenue - totalExpenses;
  const cash = Math.round((team.finances?.cash ?? 45_000_000) + net);
  const debt = Math.round(team.finances?.debt ?? 0);

  return {
    ...team.finances,
    revenue,
    expenses,
    totalRevenue,
    totalExpenses,
    net,
    cash: Math.max(-60_000_000, cash),
    debt,
    attendancePct: round(attendancePct, 3),
    attendance: Math.round(capacity * attendancePct),
  };
}

/**
 * End-of-season fan satisfaction update.
 */
export function updateFans(rng, team, { wonTitle = false, madePlayoffs = false, winPct = 0.5, capSpaceRatio = 0.1 } = {}) {
  let fans = team.fans ?? 70;
  const delta = (winPct - 0.5) * 26
    + (madePlayoffs ? 5 : -1.5)
    + (wonTitle ? 14 : 0)
    - (Math.max(0, (team.finances?.ticketPrice ?? 110) - 130) / 10)
    + rng.f(-2.2, 2.2);
  fans = clamp(fans + delta, 5, 100);

  let rep = team.reputation ?? 62;
  const repDelta = (winPct - 0.48) * 12
    + (madePlayoffs ? 3 : 0)
    + (wonTitle ? 12 : 0)
    + rng.f(-1.5, 1.5);
  rep = clamp(rep + repDelta, 8, 100);

  return { fans: Math.round(fans), reputation: Math.round(rep) };
}

/** Adjust ticket price with fan reaction. */
export function setTicketPrice(team, price) {
  const delta = (price - (team.finances?.ticketPrice ?? 110));
  const fanHit = -delta / 22;
  return {
    finances: { ...team.finances, ticketPrice: price },
    fans: clamp((team.fans ?? 70) + fanHit * 0.4, 5, 100),
  };
}

/* ---------------- stadium upgrades ---------------- */

export const STADIUM_UPGRADES = [
  { id: 'seats',      name: 'Seating Expansion',  capacityAdd: 6000, cost: 62_000_000, opsCostPerYear: 1_800_000, fanBonus: 3,  desc: 'Add 6,000 seats.' },
  { id: 'suites',     name: 'Luxury Suites',      capacityAdd: 0,    cost: 44_000_000, opsCostPerYear: 900_000,   fanBonus: 2,  revenueAdd: 12_000_000, desc: 'Premium seating revenue.' },
  { id: 'turf',       name: 'Field Replacement',  capacityAdd: 0,    cost: 12_000_000, opsCostPerYear: 400_000,   fanBonus: 1,  injuryMod: -0.08, desc: 'Safer playing surface.' },
  { id: 'video',      name: 'Video Board',        capacityAdd: 0,    cost: 26_000_000, opsCostPerYear: 700_000,   fanBonus: 4,  desc: 'Modern gameday experience.' },
  { id: 'concourse',  name: 'Concourse Renovation', capacityAdd: 0,  cost: 34_000_000, opsCostPerYear: 1_100_000, fanBonus: 5,  revenueAdd: 6_000_000, desc: 'Better concessions and flow.' },
  { id: 'practice',   name: 'Practice Facility',  capacityAdd: 0,    cost: 48_000_000, opsCostPerYear: 1_400_000, fanBonus: 1,  devBonus: 2.5, desc: 'Improves player development.' },
  { id: 'roof',       name: 'Retractable Roof',   capacityAdd: 0,    cost: 180_000_000, opsCostPerYear: 3_200_000, fanBonus: 7, desc: 'Weather protection for fans.' },
];

export function buyUpgrade(team, upgrade, league) {
  const fin = team.finances ?? {};
  if ((fin.cash ?? 0) < upgrade.cost) return { ok: false, reason: 'Not enough cash on hand.' };
  if ((fin.upgrades ?? []).some((u) => u.id === upgrade.id)) return { ok: false, reason: 'Already built.' };
  const next = {
    ...fin,
    cash: (fin.cash ?? 0) - upgrade.cost,
    upgrades: [...(fin.upgrades ?? []), { ...upgrade, builtSeason: league.seasonIndex }],
  };
  return {
    ok: true,
    finances: next,
    stadium: {
      ...team.stadium,
      capacity: (team.stadium?.capacity ?? 70000) + (upgrade.capacityAdd ?? 0),
    },
    fans: clamp((team.fans ?? 70) + (upgrade.fanBonus ?? 0), 5, 100),
  };
}

/** Annual financial statement for a season. */
export function financialStatement(league, team, games) {
  const fin = computeFinances(league, team);
  return {
    season: league.seasonYear,
    revenue: fin.revenue,
    expenses: fin.expenses,
    totalRevenue: fin.totalRevenue,
    totalExpenses: fin.totalExpenses,
    net: fin.net,
    cash: fin.cash,
  };
}

export function moneyShort(n) {
  const abs = Math.abs(n);
  const sign = n < 0 ? '-' : '';
  if (abs >= 1e9) return `${sign}$${round(abs / 1e9, 2)}B`;
  if (abs >= 1e6) return `${sign}$${round(abs / 1e6, 1)}M`;
  if (abs >= 1e3) return `${sign}$${round(abs / 1e3, 0)}K`;
  return `${sign}$${abs}`;
}
