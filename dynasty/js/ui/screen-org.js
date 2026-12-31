/* ============================================================
   screen-org.js — finances, stadium, fan satisfaction
   ============================================================ */

import { esc, raw, money, moneyFull, clamp, round, ordinal, avg } from '../core/util.js';
import { icon } from '../ui/icons.js';
import {
  teamLogo, rating, sectionHead, emptyState, chip, meter, statTile, table, titleCount,
} from '../ui/widgets.js';
import { store } from '../ui/store.js';
import { openModal, closeModal, openConfirm } from '../ui/shell.js';
import { computeFinances, moneyShort, STADIUM_UPGRADES, buyUpgrade, setTicketPrice } from '../systems/finance.js';
import { stadiumPhoto } from '../data/teams.js';
import { capForSeason, teamCapUsed, teamCapSpace, capHitTotal } from '../core/contracts.js';
import { coachSalaryTotal } from '../core/coaches.js';
import { rosterAvgOvr, teamRating } from '../core/roster.js';

/* ============================================================
   FINANCES
   ============================================================ */

export function financesScreen() {
  const league = store.league;
  const team = store.myTeam;
  if (!league || !team) return emptyState('No franchise');

  const fin = team.finances ?? computeFinances(league, team);
  const rev = fin.revenue ?? {};
  const exp = fin.expenses ?? {};
  const totalRev = fin.totalRevenue ?? Object.values(rev).reduce((a, b) => a + b, 0);
  const totalExp = fin.totalExpenses ?? Object.values(exp).reduce((a, b) => a + b, 0);
  const net = fin.net ?? (totalRev - totalExp);

  const revRows = [
    ['Tickets', rev.tickets], ['Merchandise', rev.merchandise],
    ['Sponsorship', rev.sponsorship], ['Broadcast', rev.broadcast],
    ['League share', rev.league], ['Other', rev.other],
  ];
  const expRows = [
    ['Player salaries', exp.players], ['Coaching staff', exp.coaches],
    ['Stadium operations', exp.stadium], ['Operations', exp.operations],
    ['Other', exp.other],
  ];

  return `
  <div class="screen">
    <div class="eyebrow accent">Organization</div>
    <h1 class="page-title" style="margin-bottom:4px">Finances</h1>
    <div class="page-sub" style="margin-bottom:12px">${league.seasonYear} fiscal year</div>

    <div class="grid g3" style="margin-bottom:12px">
      ${statTile('Revenue', raw(`<span class="pos">${esc(money(totalRev))}</span>`), 'This season')}
      ${statTile('Expenses', raw(`<span class="neg">${esc(money(totalExp))}</span>`), 'This season')}
      ${statTile('Net', raw(`<span class="${net < 0 ? 'neg' : 'pos'}">${esc(money(net))}</span>`), net < 0 ? 'Operating loss' : 'Operating profit')}
    </div>

    <div class="grid g2">
      <div class="card">
        <div class="card-head"><h3>Revenue</h3><span class="chip good">${esc(money(totalRev))}</span></div>
        <div style="padding:13px">
          ${revRows.map(([l, v]) => revRow(l, v ?? 0, 'good', totalRev)).join('')}
          <div class="fin-row total"><span class="fr-l">Total revenue</span><span class="fr-v pos">${esc(moneyFull(totalRev))}</span></div>
        </div>
      </div>

      <div class="card">
        <div class="card-head"><h3>Expenses</h3><span class="chip bad">${esc(money(totalExp))}</span></div>
        <div style="padding:13px">
          ${expRows.map(([l, v]) => revRow(l, v ?? 0, 'bad', totalExp)).join('')}
          <div class="fin-row total"><span class="fr-l">Total expenses</span><span class="fr-v neg">${esc(moneyFull(totalExp))}</span></div>
        </div>
      </div>
    </div>

    <div class="grid g2" style="margin-top:12px">
      <div class="card">
        <div class="card-head"><h3>Balance Sheet</h3></div>
        <div style="padding:13px">
          <div class="fin-row"><span class="fr-l">Cash on hand</span><span class="fr-v">${esc(moneyFull(fin.cash ?? 0))}</span></div>
          <div class="fin-row"><span class="fr-l">Debt</span><span class="fr-v">${esc(moneyFull(fin.debt ?? 0))}</span></div>
          <div class="fin-row"><span class="fr-l">Player payroll</span><span class="fr-v">${esc(moneyFull(exp.players ?? 0))}</span></div>
          <div class="fin-row"><span class="fr-l">Coaching payroll</span><span class="fr-v">${esc(moneyFull(exp.coaches ?? 0))}</span></div>
          <div class="fin-row total"><span class="fr-l">Net position</span><span class="fr-v ${net < 0 ? 'neg' : 'pos'}">${esc(moneyFull(net))}</span></div>
        </div>
      </div>

      <div class="card">
        <div class="card-head"><h3>Season History</h3></div>
        ${(league.history?.seasons ?? []).length ? league.history.seasons.slice(-5).reverse().map((s) => {
          const t = league.teams[team.id];
          const rec = s.standings?.[team.conf]?.find((x) => x.teamId === team.id);
          return `<div class="list-row">
            <span class="lr-main">
              <span class="lr-title">${s.year} Season</span>
              <span class="lr-sub">${rec ? `${rec.w}-${rec.l}` : '—'}${s.champion === team.id ? ' · Champions' : ''}</span>
            </span>
            ${s.champion === team.id ? `<span class="chip gold">${icon('trophy')}</span>` : ''}
          </div>`;
        }).join('') : `<div class="empty" style="padding:22px">${icon('doc')}<div class="e-sub">Financial history builds over seasons.</div></div>`}
      </div>
    </div>

    <div style="margin-top:12px">
      <div class="card pad">
        <div class="row between">
          <div>
            <div class="eyebrow">Ticket Price</div>
            <div style="font-size:17px;font-weight:830;margin-top:2px">$${fin.ticketPrice ?? 110}</div>
          </div>
          <button class="btn sm ghost" data-action="edit-tickets">${icon('edit')} Adjust</button>
        </div>
        <p class="small muted" style="margin:8px 0 0">Higher prices raise revenue but push fans away.</p>
      </div>
    </div>
  </div>`;
}

function revRow(label, value, tone, total) {
  const pct = total > 0 ? (value / total) * 100 : 0;
  return `<div class="fin-row">
    <span class="fr-l">${esc(label)}</span>
    <span class="fr-v ${tone === 'good' ? 'pos' : 'neg'}">${esc(money(value))} <span class="dim tiny">${Math.round(pct)}%</span></span>
  </div>`;
}

export function bindFinances(root) {
  root.querySelectorAll('[data-action="edit-tickets"]').forEach((b) =>
    b.addEventListener('click', () => {
      const fin = store.myTeam.finances;
      const price = fin?.ticketPrice ?? 110;
      openModal({
        title: 'Ticket Price',
        body: `<div class="col" style="gap:12px">
          <p class="small muted" style="margin:0">Set the average ticket price. Every $10 above $110 costs a little fan support.</p>
          <div class="field"><label>Price per ticket</label>
            <input class="input" type="number" min="40" max="400" step="5" value="${price}" data-ticket-price>
          </div>
        </div>`,
        actions: [
          { label: 'Cancel', cls: 'ghost', onClick: () => closeModal() },
          { label: 'Save', cls: 'primary', onClick: async () => {
            const rootEl = document.getElementById('modal-root');
            const v = Number(rootEl.querySelector('[data-ticket-price]').value) || price;
            closeModal();
            const res = setTicketPrice(store.myTeam, v);
            store.myTeam.finances = res.finances;
            store.myTeam.fans = res.fans;
            await store.save();
            store.toast('Ticket price updated', 'good');
            store.emit();
          } },
        ],
      });
    }));
}

/* ============================================================
   STADIUM
   ============================================================ */

export function stadiumScreen() {
  const league = store.league;
  const team = store.myTeam;
  if (!league || !team) return emptyState('No franchise');
  const fin = team.finances ?? {};
  const built = fin.upgrades ?? [];
  const stadium = team.stadium ?? { capacity: 70000, name: 'Stadium', roof: 'open' };
  const photo = stadiumPhoto(team.abbr, stadium.name);
  const roofLabel = stadium.roof === 'dome' ? 'Indoors' : stadium.roof === 'retract' ? 'Retractable roof' : 'Open air';

  return `
  <div class="screen">
    <div class="eyebrow accent">Organization</div>
    <h1 class="page-title" style="margin-bottom:4px">Stadium</h1>
    <div class="page-sub" style="margin-bottom:12px">${esc(stadium.name)} · ${stadium.capacity.toLocaleString()} seats</div>

    <div class="card" style="overflow:hidden;margin-bottom:12px">
      <div style="position:relative;height:185px;background:linear-gradient(170deg,#0e1a2b,#060a12)">
        ${stadiumArt(stadium, team)}
        ${photo ? `<img src="${esc(photo)}" alt="${esc(stadium.name)}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover" decoding="async" onerror="this.remove()">` : ''}
        <div style="position:absolute;inset:0;background:linear-gradient(180deg,rgba(4,7,12,0) 36%,rgba(4,7,12,.94))"></div>
        <div style="position:absolute;left:13px;bottom:11px;right:13px;z-index:2">
          <div style="font-size:16px;font-weight:830;text-shadow:0 1px 8px rgba(0,0,0,.65)">${esc(stadium.name)}</div>
          <div class="tiny muted">${esc(roofLabel)} · Built ${team.founded}${photo ? ' · Photo: Wikimedia Commons' : ''}</div>
        </div>
      </div>
      <div class="grid g3" style="padding:12px;gap:8px">
        ${statTile('Capacity', stadium.capacity.toLocaleString(), '')}
        ${statTile('Attendance', `${Math.round((fin.attendancePct ?? 0.8) * 100)}%`, `${(fin.attendance ?? 0).toLocaleString()} avg`)}
        ${statTile('Upgrades', String(built.length), 'Installed')}
      </div>
    </div>

    ${sectionHead('Facilities')}
    <div class="card" style="margin-bottom:12px">
      ${STADIUM_UPGRADES.map((u) => {
        const owned = built.some((b) => b.id === u.id);
        const canAfford = (fin.cash ?? 0) >= u.cost;
        return `<div class="list-row">
          <span class="lr-main">
            <span class="lr-title">${esc(u.name)}</span>
            <span class="lr-sub">${esc(u.desc)}</span>
            <span class="lr-sub" style="color:var(--muted)">${esc(money(u.cost))} · ${esc(money(u.opsCostPerYear))}/yr ops</span>
          </span>
          ${owned
            ? `<span class="chip good">${icon('check')} Built</span>`
            : `<button class="btn sm ${canAfford ? 'primary' : 'ghost'}" data-action="buy-upgrade" data-id="${esc(u.id)}" ${!canAfford ? 'disabled' : ''}>
                ${icon('plus')} Build
              </button>`}
        </div>`;
      }).join('')}
    </div>

    <div class="card pad">
      <div class="row between">
        <div>
          <div class="eyebrow">Available cash</div>
          <div style="font-size:18px;font-weight:830;margin-top:2px">${esc(money(fin.cash ?? 0))}</div>
        </div>
        <span class="chip">${built.length} upgrades</span>
      </div>
    </div>
  </div>`;
}

function stadiumArt(stadium, team) {
  const c = team.colors ?? { primary: '#1d4ed8', secondary: '#cbd5e1', accent: '#f59e0b' };
  const roof = stadium.roof === 'dome' ? `
    <ellipse cx="200" cy="86" rx="140" ry="46" fill="#0d1626" stroke="${c.primary}55" stroke-width="1.5"/>
    <ellipse cx="200" cy="86" rx="110" ry="32" fill="none" stroke="${c.accent}33" stroke-width="1"/>` : '';

  return `<svg viewBox="0 0 400 150" style="position:absolute;inset:0;width:100%;height:100%" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <defs>
      <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="${c.primary}" stop-opacity=".28"/>
        <stop offset="1" stop-color="#04070c" stop-opacity=".95"/>
      </linearGradient>
      <linearGradient id="field" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#1c4a33"/><stop offset="1" stop-color="#0a2018"/>
      </linearGradient>
    </defs>
    <rect width="400" height="150" fill="url(#sky)"/>
    ${roof}
    <ellipse cx="200" cy="118" rx="180" ry="42" fill="url(#field)"/>
    <g opacity=".55">
      ${[...Array(9)].map((_, i) => `<rect x="${68 + i * 30}" y="${112 - Math.sin(i / 8 * Math.PI) * 8}" width="24" height="20" rx="2" fill="${i % 2 ? c.secondary : c.accent}" opacity=".33"/>`).join('')}
    </g>
    <g opacity=".18" stroke="${c.accent}" stroke-width="1" fill="none">
      <ellipse cx="200" cy="118" rx="120" ry="26"/>
      <ellipse cx="200" cy="118" rx="80" ry="17"/>
    </g>
    <g fill="${c.accent}" opacity=".7">
      <rect x="44" y="22" width="3" height="18" rx="1"/>
      <rect x="353" y="22" width="3" height="18" rx="1"/>
      <circle cx="45.5" cy="20" r="4" opacity=".55"/>
      <circle cx="354.5" cy="20" r="4" opacity=".55"/>
    </g>
  </svg>`;
}

export function bindStadium(root) {
  root.querySelectorAll('[data-action="buy-upgrade"]').forEach((b) =>
    b.addEventListener('click', async () => {
      const u = STADIUM_UPGRADES.find((x) => x.id === b.dataset.id);
      if (!u) return;
      openConfirm('Build facility', `Build ${u.name} for ${moneyFull(u.cost)}? This adds ${money(u.opsCostPerYear)} in annual operating costs.`,
        async () => {
          const res = buyUpgrade(store.myTeam, u, store.league);
          if (!res.ok) { store.toast(res.reason, 'bad'); return; }
          store.myTeam.finances = res.finances;
          store.myTeam.stadium = res.stadium;
          store.myTeam.fans = res.fans;
          await store.save();
          store.toast(`${u.name} complete`, 'good');
          store.emit();
        }, { confirm: 'Build', danger: false });
    }));
}

/* ============================================================
   FANS & REPUTATION
   ============================================================ */

export function fansScreen() {
  const league = store.league;
  const team = store.myTeam;
  if (!league || !team) return emptyState('No franchise');
  const fans = Math.round(team.fans ?? 70);
  const rep = Math.round(team.reputation ?? 62);
  const wr = team.record.w + team.record.l + team.record.t;
  const wp = wr ? (team.record.w + team.record.t * 0.5) / wr : 0;

  const rivalryEntries = Object.entries(team.rivalry ?? {})
    .map(([oppId, key]) => ({ oppId, r: league.rivalries[key] }))
    .filter((x) => x.r)
    .map((x) => {
      const opp = league.teams[x.oppId];
      const isA = x.r.a === team.id;
      const wins = isA ? x.r.aWins : x.r.bWins;
      const losses = isA ? x.r.bWins : x.r.aWins;
      return { opp, wins, losses, intensity: x.r.intensity, games: x.r.games };
    })
    .filter((x) => x.opp)
    .sort((a, b) => b.intensity - a.intensity);

  return `
  <div class="screen">
    <div class="eyebrow accent">Organization</div>
    <h1 class="page-title" style="margin-bottom:12px">Fan Base & Reputation</h1>

    <div class="grid g2" style="margin-bottom:12px">
      <div class="card pad">
        <div class="row between" style="margin-bottom:9px">
          <span class="eyebrow">Fan Satisfaction</span>
          <span class="mono" style="font-size:22px;font-weight:840">${fans}<span class="dim" style="font-size:12px">/100</span></span>
        </div>
        <div class="meter ${fans >= 70 ? 'good' : fans >= 45 ? 'warn' : 'bad'} lg"><i style="width:${fans}%"></i></div>
        <p class="small muted" style="margin:9px 0 0">${fanMood(fans)}</p>
        <div class="divider"></div>
        <div class="fin-row"><span class="fr-l">Attendance</span><span class="fr-v">${Math.round((team.finances?.attendancePct ?? 0.8) * 100)}%</span></div>
        <div class="fin-row"><span class="fr-l">Win rate</span><span class="fr-v">${(wp * 100).toFixed(1)}%</span></div>
        <div class="fin-row"><span class="fr-l">Ticket price</span><span class="fr-v">$${team.finances?.ticketPrice ?? 110}</span></div>
      </div>

      <div class="card pad">
        <div class="row between" style="margin-bottom:9px">
          <span class="eyebrow">Organizational Reputation</span>
          <span class="mono" style="font-size:22px;font-weight:840">${rep}<span class="dim" style="font-size:12px">/100</span></span>
        </div>
        <div class="meter ${rep >= 70 ? 'good' : rep >= 45 ? 'warn' : 'bad'} lg"><i style="width:${rep}%"></i></div>
        <p class="small muted" style="margin:9px 0 0">${repMood(rep)}</p>
        <div class="divider"></div>
        <div class="fin-row"><span class="fr-l">Championships</span><span class="fr-v">${titleCount(team)}</span></div>
        <div class="fin-row"><span class="fr-l">Playoff appearances</span><span class="fr-v">${team.history?.playoffApps ?? 0}</span></div>
        <div class="fin-row"><span class="fr-l">Seasons played</span><span class="fr-v">${team.history?.seasons ?? 0}</span></div>
      </div>
    </div>

    ${rivalryEntries.length ? `
      ${sectionHead('Rivalries')}
      <div class="card">
        ${rivalryEntries.map((r) => `
          <div class="list-row">
            <span>${teamLogo(r.opp, 'sm')}</span>
            <span class="lr-main">
              <span class="lr-title">${esc(r.opp.city)} ${esc(r.opp.name)}</span>
              <span class="lr-sub">${r.wins}-${r.losses} all time · ${r.games} meetings</span>
              <span class="meter ${r.intensity > 78 ? 'bad' : r.intensity > 62 ? 'warn' : ''}" style="margin-top:5px;display:block"><i style="width:${r.intensity}%"></i></span>
            </span>
            <span class="chip ${r.intensity > 78 ? 'bad' : r.intensity > 62 ? 'warn' : ''}">${r.intensity > 78 ? 'Fierce' : r.intensity > 62 ? 'Heated' : 'Rival'}</span>
          </div>`).join('')}
      </div>` : ''}

    ${sectionHead('Franchise Identity')}
    <div class="card pad col" style="gap:0">
      <div class="fin-row"><span class="fr-l">Founding year</span><span class="fr-v">${team.founded}</span></div>
      <div class="fin-row"><span class="fr-l">Market size</span><span class="fr-v">${['', 'Small', 'Medium', 'Large', 'Major', 'Global'][team.market] ?? 'Medium'}</span></div>
      <div class="fin-row"><span class="fr-l">Organization philosophy</span><span class="fr-v" style="font-family:var(--sans)">${esc(philName(team.philosophy))}</span></div>
      <div class="fin-row"><span class="fr-l">Team rating</span><span class="fr-v">${Math.round(teamRating(team))}</span></div>
    </div>
  </div>`;
}

function fanMood(v) {
  if (v >= 85) return 'The fan base is electric. Every home game is a sellout.';
  if (v >= 70) return 'Support is strong and attendance is healthy.';
  if (v >= 55) return 'Fans are engaged but want to see progress.';
  if (v >= 40) return 'Support is slipping. Wins would fix it.';
  return 'The fan base is frustrated and attendance is falling.';
}

function repMood(v) {
  if (v >= 85) return 'A premier destination for players and coaches.';
  if (v >= 70) return 'A respected organization around the league.';
  if (v >= 55) return 'An average reputation that could grow with success.';
  if (v >= 40) return 'The league views this organization with skepticism.';
  return 'A rebuild of the front office may be needed to restore credibility.';
}

function philName(id) {
  return {
    win_now: 'Win Now', rebuild: 'Rebuilding', balanced: 'Balanced',
    defense_first: 'Defense First', qb_first: 'Quarterback Centric',
    value: 'Analytics Driven', veteran: 'Veteran Preference', draft_guru: 'Draft & Develop',
  }[id] ?? 'Balanced';
}

export function bindFans() {}
