/* ============================================================
   screen-transactions.js — free agency, trades, the draft
   ============================================================ */

import { esc, raw, money, moneyFull, num, recordStr, clamp, round, sortBy, ordinal } from '../core/util.js';
import { icon } from '../ui/icons.js';
import {
  teamLogo, rating, posBadge, sectionHead, emptyState, chip, meter, statTile,
  attrBars, devChip, playerAvatar, positionFilter, matchPos,
} from '../ui/widgets.js';
import { store } from '../ui/store.js';
import { openModal, closeModal } from '../ui/shell.js';
import { CONFERENCES } from '../data/teams.js';
import { rosterLimit } from '../core/league.js';
import { POSITIONS, POS_ORDER, ROSTER_TARGET } from '../data/positions.js';
import {
  calcOverall, posLabel, ageExpLabel, playerTradePoints, heightStr,
  DEV_TRAIT_MAP, PERSONALITY_MAP,
} from '../core/player.js';
import {
  capForSeason, marketValue, capHitTotal, teamCapSpace, makeContract, leagueMinimum,
  desiredYears, teamCapUsed,
} from '../core/contracts.js';
import { teamNeeds } from '../core/roster.js';
import { pickValue, scoutGrade, picksStartYear } from '../systems/draft.js';
import { packageValue } from '../systems/trades.js';
import { devRatingForGroup } from '../core/coaches.js';
import { rosterNeedsCard, aiNeedsCard } from './screen-spotlight.js';

/* ============================================================
   FREE AGENCY
   ============================================================ */

export function freeAgencyScreen() {
  const league = store.league;
  const team = store.myTeam;
  if (!league || !team) return emptyState('No franchise');
  const market = league.freeAgents ?? [];
  const ui = store.ui;
  const posFilter = ui.faPos ?? 'ALL';
  const sort = ui.faSort ?? 'overall';

  let list = market.slice();
  if (posFilter !== 'ALL') list = list.filter((p) => matchPos(p.pos, posFilter));

  list.sort((a, b) => {
    if (sort === 'overall') return (b.overall ?? 0) - (a.overall ?? 0);
    if (sort === 'price') return (a.askingPrice ?? 0) - (b.askingPrice ?? 0);
    if (sort === 'age') return a.age - b.age;
    if (sort === 'potential') return (b.potential ?? 0) - (a.potential ?? 0);
    return 0;
  });

  const cap = capForSeason(league.seasonIndex);
  const space = teamCapSpace(team.roster, league.seasonIndex);
  const used = teamCapUsed(team.roster, league.seasonIndex);

  if (league.phase === 'draft' || league.phase === 'trainingcamp' || league.phase === 'regular' || league.phase === 'preseason') {
    // still show but note it's closed
  }

  return `
  <div class="screen wide">
    <div class="row between wrap" style="margin-bottom:12px">
      <div>
        <div class="eyebrow accent">Transactions</div>
        <h1 class="page-title">Free Agency</h1>
        <div class="page-sub">${market.length} available · ${esc(money(space))} cap space</div>
      </div>
      ${league.phase === 'freeagency' ? `<button class="btn primary sm" data-action="fa-advance">${icon('fast')} Advance to Pro Days</button>` : ''}
    </div>

    ${league.phase !== 'freeagency' ? `
      <div class="card flat" style="padding:11px;margin-bottom:10px;border-color:rgba(245,158,11,.3)">
        <div class="row" style="gap:8px">${icon('info')}<span class="small" style="color:var(--text-2)">The market is only open during the free agency phase. You can still review available players.</span></div>
      </div>` : ''}

    <div class="card flat" style="padding:11px 13px;margin-bottom:10px">
      <div class="grid keep-g2">
        <div>
          <div class="tiny dim">Cap space</div>
          <div class="mono" style="font-size:17px;font-weight:830;color:${space < 0 ? 'var(--bad)' : 'var(--good)'}">${esc(money(space))}</div>
          <div class="tiny dim">${esc(money(used))} of ${esc(money(cap))} committed</div>
        </div>
        <div>
          <div class="tiny dim">Roster</div>
          <div class="mono" style="font-size:17px;font-weight:830">${team.roster.length} / ${rosterLimit(league)}</div>
          <div class="tiny dim">players under contract</div>
        </div>
      </div>
    </div>

    <div class="row between wrap" style="gap:8px;margin-bottom:10px">
      ${positionFilter(posFilter, 'fa-pos')}
      <select class="select" style="max-width:170px" data-action="fa-sort">
        ${[['overall', 'Overall'], ['price', 'Asking Price'], ['age', 'Age']]
          .map(([k, l]) => `<option value="${k}" ${sort === k ? 'selected' : ''}>Sort: ${l}</option>`).join('')}
      </select>
    </div>

    <div class="card">
      ${list.length ? list.slice(0, 60).map((p) => faRow(p, team, cap, space)).join('')
        : emptyState('No free agents',
          posFilter === 'ALL' ? 'The market will fill during the offseason.' : 'Nobody at this position is on the market.',
          'handshake')}
    </div>
  </div>`;
}

function faRow(p, team, cap, space) {
  const ask = p.askingPrice ?? marketValue(p, cap);
  const years = p.askingYears ?? 3;
  const affordable = ask * Math.min(years, 3) <= space * 1.05;
  return `
  <div class="list-row">
    ${playerAvatar(p, null, 'sm')}
    <span class="lr-main">
      <span class="lr-title" style="display:flex;align-items:center;gap:7px;flex-wrap:wrap">
        ${esc(p.firstName)} ${esc(p.lastName)}
        ${p.formerTeam ? `<span class="chip plain" style="font-size:9px;padding:1px 5px">from ${esc(p.formerTeam)}</span>` : ''}
      </span>
      <span class="lr-sub">${esc(p.pos)} · Age ${p.age} · ${esc(ageExpLabel(p))} · ${esc(p.college ?? '')}</span>
      <span class="lr-sub" style="color:${affordable ? 'var(--muted)' : 'var(--bad)'}">
        Asking contract: ${esc(money(ask))}/yr · ${years} yr${years === 1 ? '' : 's'} · ${esc(money(ask * years))} total
      </span>
    </span>
    ${rating(p.overall)}
    <button class="btn sm ${affordable ? 'primary' : 'ghost'}" data-action="fa-sign" data-id="${esc(p.id)}" ${!affordable ? 'disabled' : ''}>
      ${icon('handshake')}
    </button>
  </div>`;
}

export function bindFreeAgency(root) {
  const filter = root.querySelector('[data-action="fa-pos"]');
  if (filter) filter.addEventListener('change', () => store.setUI('faPos', filter.value));
  const sel = root.querySelector('[data-action="fa-sort"]');
  if (sel) sel.addEventListener('change', () => store.setUI('faSort', sel.value));

  root.querySelectorAll('[data-action="fa-sign"]').forEach((b) =>
    b.addEventListener('click', () => {
      const p = (store.league.freeAgents ?? []).find((x) => x.id === b.dataset.id);
      if (p) signModal(p);
    }));

  root.querySelectorAll('[data-action="fa-advance"]').forEach((b) =>
    b.addEventListener('click', () => store.runFreeAgencyAI()));
}

function signModal(p) {
  const cap = capForSeason(store.seasonIndex);
  const ask = p.askingPrice ?? marketValue(p, cap);
  const years = p.askingYears ?? 3;
  const space = store.capSpace;

  openModal({
    title: `Sign ${p.firstName} ${p.lastName}`,
    body: `
      <div class="row" style="gap:11px;margin-bottom:13px">
        ${rating(p.overall, 'lg')}
        <div>
          <div style="font-size:15px;font-weight:820">${esc(p.firstName)} ${esc(p.lastName)}</div>
          <div class="small muted">${esc(p.pos)} · Age ${p.age} · ${esc(ageExpLabel(p))}</div>
          <div class="row" style="gap:5px;margin-top:5px">
            ${devChip(p)}
          </div>
        </div>
      </div>
      <div class="card flat" style="padding:11px;margin-bottom:12px">
        <div class="row between"><span class="small muted">Asking price</span><span class="mono" style="font-weight:800">${esc(money(ask))}/yr</span></div>
        <div class="row between" style="margin-top:4px"><span class="small muted">Preferred length</span><span class="mono" style="font-weight:700">${years} yr${years === 1 ? '' : 's'}</span></div>
        <div class="row between" style="margin-top:4px"><span class="small muted">Your cap space</span><span class="mono" style="font-weight:700">${esc(money(space))}</span></div>
      </div>
      <div class="grid keep-g2">
        <div class="field"><label>Years</label>
          <select class="select" data-sign-years>
            ${[1, 2, 3, 4, 5].map((y) => `<option value="${y}" ${y === Math.min(years, 5) ? 'selected' : ''}>${y}</option>`).join('')}
          </select></div>
        <div class="field"><label>Annual salary</label>
          <input class="input" type="number" step="250000" min="${leagueMinimum(0)}" data-sign-salary value="${Math.round(ask)}"></div>
      </div>
      <div class="field" style="margin-top:10px"><label>Signing bonus</label>
        <input class="input" type="number" step="250000" min="0" data-sign-bonus value="${Math.round(ask * 0.15)}"></div>
      <p class="tiny dim" style="margin:9px 0 0">Total commitment: <span class="mono" data-sign-total></span></p>
    `,
    actions: [
      { label: 'Cancel', cls: 'ghost', onClick: () => closeModal() },
      { label: 'Offer Contract', cls: 'primary', onClick: async () => {
        const rootEl = document.getElementById('modal-root');
        const y = Number(rootEl.querySelector('[data-sign-years]').value);
        const s = Number(rootEl.querySelector('[data-sign-salary]').value);
        const b = Number(rootEl.querySelector('[data-sign-bonus]').value);
        closeModal();
        const res = await store.signFA(p.id, { years: y, salary: s, bonus: b, guaranteed: s * y * 0.3 });
        if (!res.ok) store.toast(res.reason ?? 'Offer rejected', 'bad');
      } },
    ],
    onMount: (rootEl) => {
      const upd = () => {
        const y = Number(rootEl.querySelector('[data-sign-years]').value);
        const s = Number(rootEl.querySelector('[data-sign-salary]').value);
        const b = Number(rootEl.querySelector('[data-sign-bonus]').value);
        const t = rootEl.querySelector('[data-sign-total]');
        if (t) t.textContent = `${moneyFull(s * y + b)} over ${y} year${y === 1 ? '' : 's'}`;
      };
      rootEl.querySelectorAll('[data-sign-years], [data-sign-salary], [data-sign-bonus]').forEach((el) => {
        el.addEventListener('input', upd);
        el.addEventListener('change', upd);
      });
      upd();
    },
  });
}

/* ============================================================
   TRADES
   ============================================================ */

export function tradesScreen() {
  const league = store.league;
  const team = store.myTeam;
  if (!league || !team) return emptyState('No franchise');
  const opponents = league.teamOrder.filter((id) => id !== team.id);
  const target = opponents.includes(store.ui.tradeTeam) ? store.ui.tradeTeam : opponents[0];
  const theirTeam = league.teams[target];

  return `
  <div class="screen wide trade-screen">
    <div class="row between wrap" style="margin-bottom:10px;gap:10px">
      <div>
        <div class="eyebrow accent">Transactions</div>
        <h1 class="page-title">Trades</h1>
        <div class="page-sub">Build a deal with both rosters side by side, then send it to the other club.</div>
      </div>
      <div class="card" style="padding:0;min-width:230px">
        <div class="row" style="gap:8px;padding:8px 10px">
          ${theirTeam ? teamLogo(theirTeam, 'sm') : ''}
          <div style="flex:1;min-width:0">
            <div class="tiny dim">Trading with</div>
            <select class="select" data-action="trade-team" aria-label="Trade partner">
              ${CONFERENCES.map((conf) => `
                <optgroup label="${conf}">
                  ${opponents.filter((id) => league.teams[id].conf === conf).map((id) => `
                    <option value="${esc(id)}" ${id === target ? 'selected' : ''}>${esc(league.teams[id].fullName)}</option>`).join('')}
                </optgroup>`).join('')}
            </select>
          </div>
        </div>
      </div>
    </div>

    ${blockOffersCard(league, team)}
    ${theirTeam ? tradeBuilder(league, team, theirTeam) : `<div class="card">${emptyState('Pick a team')}</div>`}

    ${tradeOffersCard(league, team, theirTeam)}

    <div class="grid g2" style="margin-top:12px">
      ${rosterNeedsCard(league, team, { compact: true })}
      ${theirTeam ? aiNeedsCard(league, theirTeam) : ''}
    </div>

  </div>`;
}

function blockOffersCard(league, team) {
  const offers = store.blockOffers();
  if (!offers.length) return '';
  return `<div class="card" style="margin-bottom:10px">
    <div class="card-head"><h3>Offers for Your Trade Block</h3><span class="chip gold">${offers.length}</span></div>
    ${offers.map((o, i) => {
      const club = league.teams[o.teamId];
      return `<div class="trade-offer bo-offer">
        <div class="to-head">
          ${club ? teamLogo(club, 'sm') : ''}
          <span class="to-team">${esc(club?.fullName ?? 'Club')} offer for ${esc(o.playerName ?? 'your player')}</span>
          <button class="btn xs primary" data-action="block-offer-review" data-index="${i}">Review Offer</button>
        </div>
        ${offerAssetsSides(o, 'You send', 'You receive')}
        ${o.note ? `<p class="tiny dim" style="margin:6px 0 0">${esc(o.note)}</p>` : ''}
      </div>`;
    }).join('')}
  </div>`;
}

/** Both sides of an offer, so the assets are visible before opening it. */
function offerAssetsSides(offer, leftLabel, rightLabel) {
  const side = (label, assets) => `
    <div class="to-side">
      <div class="tiny dim to-side-label">${esc(label)}</div>
      <div class="to-assets">${(assets ?? []).map(offerAssetChip).join('') || '<span class="tiny dim">—</span>'}</div>
    </div>`;
  return `<div class="to-sides">
    ${side(leftLabel, offer.sends)}
    ${side(rightLabel, offer.receives)}
  </div>`;
}

function tradeBuilder(league, myTeam, theirTeam) {
  const send = store.ui.trade_send ?? [];
  const receive = store.ui.trade_receive ?? [];
  const sends = assetsFor(myTeam, send);
  const receives = assetsFor(theirTeam, receive);
  const ready = sends.length > 0 && receives.length > 0;
  const theirValue = Math.round(packageValue(league, theirTeam, sends));
  const myValue = Math.round(packageValue(league, myTeam, receives));
  const theirAsk = Math.round(packageValue(league, theirTeam, receives));
  const canGenerate = (sends.length > 0 && receives.length === 0)
    || (receives.length > 0 && sends.length === 0);

  const mySpace = teamCapSpace(myTeam.roster, league.seasonIndex);
  const theirSpace = teamCapSpace(theirTeam.roster, league.seasonIndex);
  const capOf = (assets) => assets.reduce((s, a) =>
    s + (a.type === 'player' && a.player.contract ? capHitTotal(a.player.contract) : 0), 0);
  const sendCaps = capOf(sends);
  const recvCaps = capOf(receives);
  const myAfter = mySpace + sendCaps - recvCaps;
  const theirAfter = theirSpace - sendCaps + recvCaps;
  const ratio = ready ? theirValue / Math.max(1, theirAsk) : 0;
  const verdict = !ready
    ? { label: 'Build a proposal', cls: '' }
    : ratio >= 0.95
      ? { label: 'Fair value', cls: 'good' }
      : ratio >= 0.8
        ? { label: 'Close · they may ask for more', cls: 'warn' }
        : { label: 'They will want more', cls: 'bad' };
  const fairness = ready ? clamp(Math.round(ratio * 100), 0, 140) : 0;

  return `
  <div class="card trade-proposal-bar">
    <div class="tpb-grid">
      <div class="tpb-side tpb-send">
        <div class="tpb-team">${teamLogo(myTeam, 'xs')}<span>${esc(myTeam.abbr)} send</span></div>
        <div class="mono tpb-val">${ready ? esc(num(theirValue)) : '—'}</div>
        <div class="tiny dim">${sends.length} asset${sends.length === 1 ? '' : 's'} · cap after ${esc(money(myAfter))}</div>
      </div>
      <div class="tpb-verdict">
        <span class="chip ${verdict.cls}">${esc(verdict.label)}</span>
        <div class="tpb-meter" aria-hidden="true"><span style="width:${Math.min(100, fairness)}%"></span></div>
        <div class="tiny dim">${ready ? `${Math.round(ratio * 100)}% of their price` : 'Pick players or picks on either side'}</div>
      </div>
      <div class="tpb-side tpb-receive">
        <div class="tpb-team"><span>${esc(theirTeam.abbr)} send</span>${teamLogo(theirTeam, 'xs')}</div>
        <div class="mono tpb-val">${ready ? esc(num(myValue)) : '—'}</div>
        <div class="tiny dim">${receives.length} asset${receives.length === 1 ? '' : 's'} · their cap after ${esc(money(theirAfter))}</div>
      </div>
    </div>
    <div class="tpb-actions">
      <button class="btn sm ghost" data-action="trade-generate" ${canGenerate ? '' : 'disabled'}>${icon('search')} Generate Trade</button>
      ${send.length || receive.length ? `<button class="btn sm ghost" data-action="trade-clear">Clear</button>` : ''}
      <button class="btn primary sm" data-action="trade-submit" data-team="${esc(theirTeam.id)}" ${ready ? '' : 'disabled'}>${icon('swap')} Propose Trade</button>
    </div>
  </div>

  <div class="trade-board">
    ${teamTradeColumn(myTeam, send, 'send', 'You send', store.ui.tradeSendPos ?? 'ALL')}
    ${teamTradeColumn(theirTeam, receive, 'receive', 'You receive', store.ui.tradeRecvPos ?? 'ALL')}
  </div>`;
}

function teamTradeColumn(team, selected, side, title, filter) {
  const selectedAssets = assetsFor(team, selected);
  const all = (team.roster ?? []).slice().sort((a, b) => (b.overall ?? 0) - (a.overall ?? 0));
  const roster = filter && filter !== 'ALL' ? all.filter((p) => matchPos(p.pos, filter)) : all;
  const action = side === 'send' ? 'trade-send-pos' : 'trade-receive-pos';
  const space = teamCapSpace(team.roster ?? [], store.league.seasonIndex);
  const startYear = picksStartYear(store.league);
  const picks = (team.draftPicks ?? []).slice()
    .sort((a, b) => (a.year ?? startYear) - (b.year ?? startYear)
      || a.round - b.round || a.pick - b.pick);
  const years = [...new Set(picks.map((p) => p.year ?? startYear))].sort((a, b) => a - b);
  const selectedPicks = selectedAssets.filter((a) => a.type === 'pick').length;
  const selectedPlayers = selectedAssets.length - selectedPicks;
  return `
  <div class="trade-team-col">
    <div class="ttc-head">
      ${teamLogo(team, 'sm')}
      <div class="ttc-team">
        <div class="ttc-title">${esc(title)}</div>
        <div class="ttc-sub">${esc(team.fullName)} · ${esc(recordStr(team.record.w, team.record.l, team.record.t))}</div>
        <div class="ttc-sub">Cap space ${esc(money(space))}</div>
      </div>
      <span class="chip">${selectedAssets.length} selected</span>
    </div>

    <div class="ttc-selected">
      <div class="ttc-selected-head">
        <span class="tiny dim">In this deal</span>
        <span class="tiny dim">${selectedPlayers} player${selectedPlayers === 1 ? '' : 's'} · ${selectedPicks} pick${selectedPicks === 1 ? '' : 's'}</span>
      </div>
      ${selectedAssets.length
        ? selectedAssets.map((a) => selectedRow(a, side)).join('')
        : `<span class="tiny dim">Tap players or picks below to add them.</span>`}
    </div>

    <div class="ttc-picks">
      <div class="ttc-section-label">Draft picks · next ${years.length} year${years.length === 1 ? '' : 's'}</div>
      ${years.map((year) => {
        const list = picks.filter((p) => (p.year ?? startYear) === year);
        return `<div class="ttc-pick-year">
          <div class="ttc-year-label"><b>${esc(String(year))}</b><span>${list.length} pick${list.length === 1 ? '' : 's'}</span></div>
          <div class="ttc-pick-grid">
            ${list.map((p) => {
              const orig = p.originalTeamId ?? team.id;
              const key = `k:${p.year ?? startYear}:${p.round}:${orig}`;
              const on = selected.includes(key);
              const from = orig === team.id ? '' : ` · ${esc(orig)}`;
              return `<button class="trade-pick-chip ${on ? 'on' : ''}" data-action="trade-toggle" data-side="${side}" data-key="${esc(key)}" title="${esc(String(year))} Round ${p.round}, Pick ${p.pick}">
                <b>R${p.round}</b> P${p.pick}${from}
              </button>`;
            }).join('')}
          </div>
        </div>`;
      }).join('')}
    </div>

    <div class="ttc-tools">
      ${positionFilter(filter, action)}
      <span class="tiny dim">${roster.length} player${roster.length === 1 ? '' : 's'}</span>
    </div>

    <div class="trade-scroll">
      ${roster.length ? roster.map((p) => {
        const key = `p:${p.id}`;
        const on = selected.includes(key);
        const contract = p.contract
          ? `${p.contract.years} yr${p.contract.years === 1 ? '' : 's'} · ${money(capHitTotal(p.contract))}`
          : 'No contract';
        return `<button class="trade-chip ${on ? 'on' : ''}" data-action="trade-toggle" data-side="${side}" data-key="${esc(key)}">
          ${playerAvatar(p, team, 'xs')}
          <span class="tc-col">
            <span class="tc-name">${esc(p.firstName ? `${p.firstName[0]}. ` : '')}${esc(p.lastName)}${p.tradeBlock ? ' <span class="chip warn" style="font-size:8.5px;padding:0 4px">Block</span>' : ''}</span>
            <span class="tc-sub">${esc(p.pos)} · Age ${p.age ?? '—'} · ${p.overall ?? '—'} OVR · ${esc(contract)}</span>
          </span>
          <span class="tc-mark">${on ? icon('check') : ''}</span>
        </button>`;
      }).join('') : '<div class="small muted">No players at this position.</div>'}
    </div>
  </div>`;
}

/** Turn selected asset keys into trade assets for one club. */
function assetsFor(team, keys) {
  const out = [];
  for (const key of keys ?? []) {
    if (typeof key !== 'string') continue;
    if (key.startsWith('p:')) {
      const p = team.roster.find((x) => x.id === key.slice(2));
      if (p) out.push({ type: 'player', player: p });
    } else if (key.startsWith('k:')) {
      const [year, round, original] = key.slice(2).split(':');
      const pick = (team.draftPicks ?? []).find((x) => x.round === Number(round)
        && (x.originalTeamId ?? team.id) === original
        && (!year || String(x.year ?? '') === year));
      if (pick) {
        out.push({
          type: 'pick', year: pick.year, round: pick.round, pick: pick.pick,
          originalTeamId: pick.originalTeamId ?? team.id,
        });
      }
    }
  }
  return out;
}

function selectedRow(asset, side) {
  if (asset.type === 'pick') {
    const key = `k:${asset.year ?? ''}:${asset.round}:${asset.originalTeamId}`;
    return `<div class="trade-chip">
      <span class="pick-round">${asset.year ? `${asset.year} ` : ''}R${asset.round}</span>
      <span class="tc-name">Pick ${asset.pick} · from ${esc(asset.originalTeamId)}</span>
      <button class="x" data-action="trade-remove" data-side="${side}" data-key="${esc(key)}" aria-label="Remove">×</button>
    </div>`;
  }
  const p = asset.player;
  const contract = p.contract
    ? `${p.contract.years} yr${p.contract.years === 1 ? '' : 's'} · ${money(capHitTotal(p.contract))}`
    : 'No contract';
  return `<div class="trade-chip">
    ${playerAvatar(p, null, 'xs')}
    <span class="tc-col">
      <span class="tc-name">${esc(p.firstName)} ${esc(p.lastName)}</span>
      <span class="tc-sub">${esc(p.pos)} · ${p.overall ?? '—'} OVR · ${esc(contract)}</span>
    </span>
    <button class="x" data-action="trade-remove" data-side="${side}" data-key="p:${esc(p.id)}" aria-label="Remove">×</button>
  </div>`;
}

function offerAssetChip(asset) {
  if (asset.type === 'pick') {
    return `<span class="trade-chip">
      <span class="pick-round">${asset.year ? `${asset.year} ` : ''}R${asset.round}</span>
      <span class="tc-name">Pick ${asset.pick} · via ${esc(asset.originalTeamId ?? '')}</span>
    </span>`;
  }
  const p = asset.player;
  return `<span class="trade-chip">
    ${playerAvatar(p, null, 'xs')}
    <span class="tc-col">
      <span class="tc-name">${esc(p.firstName)} ${esc(p.lastName)}</span>
      <span class="tc-sub">${esc(p.pos)} · ${p.overall ?? '—'} OVR</span>
    </span>
  </span>`;
}

function tradeOffersCard(league, myTeam, theirTeam) {
  const mode = store.ui.tradeOffersMode;
  if (!mode || mode === 'none') return '';
  const isAsk = mode === 'send';
  const list = isAsk ? (store.ui.tradeAsks ?? []) : (store.ui.tradeOffers ?? []);
  const title = isAsk
    ? `What the ${theirTeam?.abbr ?? 'club'} want from you`
    : 'Trade offers for your package';
  const sub = isAsk
    ? 'The packages that would get the assets you selected.'
    : 'Clubs around the league willing to trade for the assets you selected.';
  return `<div class="card trade-offers">
    <div class="card-head"><h3>${esc(title)}</h3><span class="chip">${list.length}</span></div>
    <p class="small muted" style="padding:0 13px;margin:8px 0 0">${esc(sub)}</p>
    ${list.length ? list.map((offer, i) => {
      const team = league.teams[offer.teamId] ?? theirTeam;
      return `<div class="trade-offer">
        <div class="to-head">
          ${team ? teamLogo(team, 'xs') : ''}
          <span class="to-team">${esc(team?.fullName ?? 'Club')}</span>
          <span class="to-value">${esc(num(offer.value))} pts</span>
        </div>
        ${offerAssetsSides(offer, 'You send', 'You receive')}
        <div class="row" style="gap:6px;margin-top:8px">
          <button class="btn xs primary" data-action="trade-offer-review" data-kind="${isAsk ? 'ask' : 'offer'}" data-index="${i}">Review Offer</button>
        </div>
        <p class="tiny dim" style="margin:6px 0 0">${esc(offer.note ?? '')}</p>
      </div>`;
    }).join('') : emptyState(isAsk ? 'No ask right now' : 'No offers right now',
      isAsk ? 'The club is not moving those assets for anything you have offered.' : 'Change the package and generate again; not every club is interested.', 'swap')}
  </div>`;
}

export function bindTrades(root) {
  root.querySelectorAll('[data-action="block-offer-review"]').forEach((b) =>
    b.addEventListener('click', () => {
      const offers = store.blockOffers();
      const offer = offers[Number(b.dataset.index)];
      if (offer) store.reviewTradeOffer(offer, { accepted: true });
    }));

  const picker = root.querySelector('[data-action="trade-team"]');
  if (picker) picker.addEventListener('change', () => store.setTradeTeam(picker.value));

  root.querySelectorAll('[data-action="trade-send-pos"], [data-action="trade-receive-pos"]').forEach((sel) =>
    sel.addEventListener('change', () => {
      const key = sel.dataset.action === 'trade-send-pos' ? 'tradeSendPos' : 'tradeRecvPos';
      store.setUI(key, sel.value);
    }));

  root.querySelectorAll('[data-action="trade-toggle"]').forEach((b) =>
    b.addEventListener('click', () => {
      const key = `trade_${b.dataset.side}`;
      const cur = store.ui[key] ?? [];
      const next = cur.includes(b.dataset.key)
        ? cur.filter((x) => x !== b.dataset.key)
        : cur.concat([b.dataset.key]);
      store.ui.tradeOffers = [];
      store.ui.tradeAsks = [];
      store.ui.tradeOffersMode = null;
      store.ui.tradeReviewed = null;
      store.setUI(key, next);
    }));

  root.querySelectorAll('[data-action="trade-remove"]').forEach((b) =>
    b.addEventListener('click', () => {
      const key = `trade_${b.dataset.side}`;
      store.ui.tradeOffers = [];
      store.ui.tradeAsks = [];
      store.ui.tradeOffersMode = null;
      store.ui.tradeReviewed = null;
      store.setUI(key, (store.ui[key] ?? []).filter((x) => x !== b.dataset.key));
    }));

  root.querySelectorAll('[data-action="trade-clear"]').forEach((b) =>
    b.addEventListener('click', () => store.clearTradeSelections()));

  root.querySelectorAll('[data-action="trade-generate"]').forEach((b) =>
    b.addEventListener('click', () => store.generateTradeOffers()));

  root.querySelectorAll('[data-action="trade-offer-review"]').forEach((b) =>
    b.addEventListener('click', () => {
      const kind = b.dataset.kind;
      const list = kind === 'ask' ? store.ui.tradeAsks : store.ui.tradeOffers;
      const offer = list?.[Number(b.dataset.index)];
      if (offer) store.reviewTradeOffer(offer, { accepted: true });
    }));

  root.querySelectorAll('[data-action="trade-submit"]').forEach((b) =>
    b.addEventListener('click', async () => {
      if (b.disabled) return;
      const myTeam = store.myTeam;
      const theirTeam = store.team(b.dataset.team ?? store.ui.tradeTeam);
      if (!myTeam || !theirTeam) return;
      const sends = assetsFor(myTeam, store.ui.trade_send ?? []);
      const receives = assetsFor(theirTeam, store.ui.trade_receive ?? []);
      if (!sends.length || !receives.length) {
        store.toast('Select at least one asset on each side', 'warn');
        return;
      }
      b.disabled = true;
      let res;
      try {
        const force = store.canForceReviewedTrade(theirTeam.id);
        res = await store.trade(theirTeam.id, sends, receives, force ? { force: true } : {});
      } catch (err) {
        console.error('trade failed', err);
        res = { ok: false, reason: 'The trade could not be completed' };
      }
      b.disabled = false;
      if (!res.ok) {
        store.toast(res.reason ?? 'Trade rejected', 'bad');
        return;
      }
      store.clearTradeSelections();
    }));
}

/* ============================================================
   DRAFT
   ============================================================ */

export function draftScreen() {
  const league = store.league;
  const team = store.myTeam;
  if (!league || !team) return emptyState('No franchise');
  const draft = league.draft;

  if (!draft) {
    const canBegin = league.phase === 'draft' || league.phase === 'prodays';
    const canAdvance = league.phase === 'freeagency';
    const sub = canBegin
      ? (league.phase === 'prodays' ? 'Pro days are complete. The class is ready to go on the clock.' : 'The class is ready. Begin the draft when you are set.')
      : canAdvance
        ? 'Run the rest of free agency to move on to pro days and the draft.'
        : league.phase === 'trainingcamp'
          ? 'The draft is done. Run training camp from the dashboard to open the new season.'
          : 'The draft begins after free agency.';
    const title = canBegin
      ? 'The draft is ready'
      : canAdvance
        ? 'The class is ready'
        : league.phase === 'trainingcamp'
          ? 'Draft complete'
          : 'The draft has not started';
    return `
    <div class="screen">
      <div class="draft-top">
        <div class="draft-controls">
          ${canBegin ? `<button class="btn primary sm" data-action="draft-begin">${icon('play')} Begin Draft</button>` : ''}
          ${canAdvance ? `<button class="btn primary sm" data-action="draft-advance">${icon('fast')} Advance to Pro Days</button>` : ''}
        </div>
        <div>
          <div class="eyebrow accent">Transactions</div>
          <h1 class="page-title" style="margin-bottom:4px">Draft</h1>
        </div>
      </div>
      <div class="card" style="padding:6px 0 14px">
        ${emptyState(title, sub, 'star')}
      </div>
      ${league.lastDraft ? lastDraftRecap(league) : ''}
    </div>`;
  }

  const pick = draft.picks[draft.index];
  const myPick = pick && pick.teamId === team.id;
  const tab = store.ui.draftTab ?? 'board';
  const draftPos = store.ui.draftPos ?? 'ALL';

  return `
  <div class="screen wide">
    <div class="draft-top">
      <div class="draft-controls">
        ${myPick && !draft.complete ? `<button class="btn primary sm" data-action="go" data-screen="draftboard">${icon('star')} MAKE YOUR SELECTION</button>` : ''}
        ${!draft.complete && !myPick ? `<button class="btn sm ghost" data-action="draft-sim">${icon('forward')} Skip to User Pick</button>` : ''}
        ${!draft.complete ? `<button class="btn sm ghost" data-action="draft-auto-rest">${icon('fast')} Auto-pick Rest</button>` : ''}
        ${draft.complete ? `<button class="btn sm primary" data-action="draft-finish">${icon('check')} Finish Draft</button>` : ''}
      </div>
      <div>
        <div class="eyebrow accent">${esc(String(draft.year))} Draft</div>
        <h1 class="page-title">${draft.complete ? 'Draft Complete' : `Round ${draft.round}`}</h1>
        <div class="page-sub">${draft.complete
    ? `${draft.results.length} picks made · ${draft.prospects.length} undrafted`
    : `Pick ${draft.index + 1} of ${draft.picks.length} · ${draft.prospects.length} prospects remain`}</div>
      </div>
    </div>

    ${pick && !draft.complete ? onClockCard(league, pick, myPick) : ''}

    ${draft.complete ? `
      <div class="card" style="margin-top:12px">
        <div class="card-head"><h3>Draft Complete</h3></div>
        <div style="padding:13px"><div class="small muted">The class is graded and ready for training camp.</div></div>
      </div>` : ''}

    <div class="tabs" style="margin-top:12px">
      ${[['board', 'Board'], ['prospects', 'Prospects'], ['myclass', 'My Class']]
        .map(([k, l]) => `<button class="${tab === k ? 'active' : ''}" data-action="draft-tab" data-tab="${k}">${l}</button>`).join('')}
    </div>

    ${tab === 'board' ? draftBoard(draft, league) : ''}
    ${tab === 'prospects' ? prospectsList(draft, team, league, draftPos) : ''}
    ${tab === 'myclass' ? myClass(draft, team, draftPos) : ''}
  </div>`;
}

function onClockCard(league, pick, myPick) {
  const t = league.teams[pick.teamId];
  return `
  <div class="card" style="border-color:${myPick ? 'var(--accent)' : 'var(--line-2)'}">
    <div class="card-head">
      <h3>${myPick ? 'You are on the clock' : 'On the clock'}</h3>
      <span class="chip ${myPick ? 'info' : ''}">Round ${pick.round} · Pick ${pick.pick}</span>
    </div>
    <div style="padding:13px">
      <div class="row" style="gap:11px">
        ${teamLogo(t, 'md')}
        <div style="flex:1">
          <div style="font-size:15px;font-weight:820">${esc(t.fullName)}</div>
          <div class="small muted">${esc(recordStr(t.record.w, t.record.l, t.record.t))} · ${esc(philOf(t.philosophy))}</div>
        </div>
        <span class="chip ${myPick ? 'info' : ''}">${myPick ? 'Your pick' : 'AI picking…'}</span>
      </div>
    </div>
  </div>`;
}

function philOf(id) {
  return {
    win_now: 'Win Now', rebuild: 'Rebuilding', balanced: 'Balanced',
    defense_first: 'Defense First', qb_first: 'Quarterback Centric',
    value: 'Analytics', veteran: 'Veteran Preference', draft_guru: 'Draft & Develop',
  }[id] ?? 'Balanced';
}

function draftBoard(draft, league) {
  const start = Math.max(0, Math.min(draft.index - 6, draft.picks.length - 20));
  const slice = draft.picks.slice(start, start + 24);
  return `
  <div class="card">
    <div class="draft-board">
      ${slice.map((p) => {
        const t = league.teams[p.teamId];
        const res = draft.results.find((r) => r.round === p.round && r.pick === p.pick);
        const isNow = draft.picks[draft.index] === p;
        return `<div class="draft-pick-row ${isNow ? 'on-deck' : ''} ${res ? 'done' : ''}">
          <span class="dp-no">${p.round}.${String(p.pick).padStart(2, '0')}</span>
          <span>${t ? teamLogo(t, 'xs') : ''}</span>
          <span class="dp-player">
            ${res ? `${esc(res.name)} <span class="dim small">${esc(res.pos)} · ${res.overall}</span>`
              : `<span class="dim">${isNow ? 'On the clock' : '—'}</span>`}
          </span>
          <span class="right">${res ? `<span class="pos-badge ${(res.pos || '').toLowerCase()}" style="font-size:8.5px;min-width:26px;height:18px">${esc(res.pos)}</span>` : ''}</span>
        </div>`;
      }).join('')}
    </div>
  </div>`;
}

function prospectsList(draft, team, league, filter) {
  const pos = filter ?? 'ALL';
  const all = pos === 'ALL' ? draft.prospects : draft.prospects.filter((p) => matchPos(p.pos, pos));
  const list = all.slice(0, 80);
  return `
  <div class="row between wrap" style="gap:8px;margin-bottom:10px">
    ${positionFilter(pos, 'draft-pos')}
    <span class="small muted">${all.length} prospect${all.length === 1 ? '' : 's'}</span>
  </div>
  <div class="card">
    ${list.length ? list.map((p) => {
      const conf = p.scouting?.confidence ?? 0;
      const rep = p.scouting?.breakdown;
      return `<div class="list-row clickable" data-action="prospect" data-id="${esc(p.id)}">
        <span class="pos-badge ${(p.pos || '').toLowerCase()}" style="min-width:32px">${esc(p.pos)}</span>
        <span class="lr-main">
          <span class="lr-title">${esc(p.firstName)} ${esc(p.lastName)}</span>
          <span class="lr-sub">${esc(p.college)} · Age ${p.age} · Rank #${p.rank}</span>
        </span>
        <span class="col" style="align-items:flex-end;gap:2px">
          <span class="mono" style="font-weight:800;font-size:12.5px">${rep?.overallRange ? `${rep.overallRange.min}–${rep.overallRange.max}` : (p.projectionLabel ?? '—')}</span>
          <span class="grade-badge grade-${scoutGrade(conf)}" style="width:22px;height:18px;font-size:10px">${esc(scoutGrade(conf))}</span>
        </span>
      </div>`;
    }).join('') : emptyState('No prospects', 'Nobody at this position is left on the board.', 'star')}
  </div>`;
}

function myClass(draft, team, filter) {
  const pos = filter ?? 'ALL';
  const mine = draft.results.filter((r) => r.teamId === team.id
    && (pos === 'ALL' || matchPos(r.pos, pos)));
  const grade = draft.grades?.[team.id];
  return `
  <div class="row between wrap" style="gap:8px;margin-bottom:10px">
    ${positionFilter(pos, 'draft-pos')}
    <span class="small muted">${mine.length} selection${mine.length === 1 ? '' : 's'}</span>
  </div>
  <div class="card">
    <div class="card-head"><h3>Your Selections</h3>
      ${grade ? `<span class="chip ${grade.letter.startsWith('A') ? 'good' : grade.letter.startsWith('F') ? 'bad' : 'info'}">Grade ${esc(grade.letter)}</span>` : ''}
    </div>
    ${mine.length ? mine.map((r) => `
      <div class="list-row">
        <span class="pos-badge ${(r.pos || '').toLowerCase()}" style="min-width:32px">${esc(r.pos)}</span>
        <span class="lr-main">
          <span class="lr-title">${esc(r.name)}</span>
          <span class="lr-sub">Round ${r.round} · Pick ${r.pick}</span>
        </span>
        <span class="col" style="align-items:flex-end;gap:1px">
          <span class="mono" style="font-weight:800">${r.overall}</span>
        </span>
      </div>`).join('') : emptyState(
      pos === 'ALL' ? 'No picks yet' : 'No picks at this position',
      pos === 'ALL' ? 'Your selections appear here.' : 'Clear the filter to see every selection.',
      'star')}
  </div>`;
}

function lastDraftRecap(league) {
  const d = league.lastDraft;
  const grade = d.grades?.[league.playerTeamId];
  const mine = d.results.filter((r) => r.teamId === league.playerTeamId);
  return `
  <div class="card" style="margin-top:12px">
    <div class="card-head"><h3>${esc(String(d.year))} Draft Class</h3>
      ${grade ? `<span class="chip ${grade.letter.startsWith('A') ? 'good' : ''}">Grade ${esc(grade.letter)}</span>` : ''}
    </div>
    ${mine.map((r) => `
      <div class="list-row">
        <span class="pos-badge ${(r.pos || '').toLowerCase()}" style="min-width:32px">${esc(r.pos)}</span>
        <span class="lr-main"><span class="lr-title">${esc(r.name)}</span>
        <span class="lr-sub">Round ${r.round} · Overall ${r.overall}</span></span>
      </div>`).join('')}
  </div>`;
}

export function bindDraft(root) {
  root.querySelectorAll('[data-action="draft-tab"]').forEach((b) =>
    b.addEventListener('click', () => store.setUI('draftTab', b.dataset.tab)));
  const filter = root.querySelector('[data-action="draft-pos"]');
  if (filter) filter.addEventListener('change', () => store.setUI('draftPos', filter.value));
  root.querySelectorAll('[data-action="draft-begin"]').forEach((b) =>
    b.addEventListener('click', () => store.startDraft()));
  root.querySelectorAll('[data-action="draft-sim"]').forEach((b) =>
    b.addEventListener('click', async () => { await store.draftUntilUser(); }));
  root.querySelectorAll('[data-action="draft-auto-rest"]').forEach((b) =>
    b.addEventListener('click', async () => { await store.autoDraftAll(); }));
  root.querySelectorAll('[data-action="draft-advance"]').forEach((b) =>
    b.addEventListener('click', async () => { await store.runFreeAgencyAI(); }));
  root.querySelectorAll('[data-action="draft-finish"]').forEach((b) =>
    b.addEventListener('click', () => store.finishDraft()));
  root.querySelectorAll('[data-action="prospect"]').forEach((b) =>
    b.addEventListener('click', () => {
      const p = (store.league.draft?.prospects ?? []).find((x) => x.id === b.dataset.id);
      if (p) prospectModal(p);
    }));
}

/* ============================================================
   DRAFT BOARD SCREEN (making the pick)
   ============================================================ */

export function draftBoardScreen() {
  const league = store.league;
  const team = store.myTeam;
  const draft = league?.draft;
  if (!league || !team || !draft) return emptyState('Draft not active', '', 'star');
  const pick = draft.picks[draft.index];
  const myPick = pick && pick.teamId === team.id;
  const posFilter = store.ui.draftPos ?? 'ALL';
  const all = posFilter === 'ALL' ? draft.prospects : draft.prospects.filter((p) => matchPos(p.pos, posFilter));
  const list = all.slice(0, 60);
  const selectedId = store.ui.draftSelected ?? null;
  const selected = selectedId ? (draft.prospects ?? []).find((p) => p.id === selectedId) ?? null : null;

  return `
  <div class="screen wide">
    <div class="draft-top">
      <div class="draft-controls">
        <button class="btn sm ghost" data-action="back">${icon('back')} Back</button>
        <button class="btn sm primary" data-action="draft-confirm" ${selected && myPick ? '' : 'disabled'}>${icon('check')} Draft Player</button>
        ${!myPick && !draft.complete ? `<button class="btn sm ghost" data-action="draft-sim">${icon('forward')} Skip to User Pick</button>` : ''}
      </div>
      <div>
        <div class="eyebrow accent">${esc(String(draft.year))} Draft</div>
        <h1 class="page-title">${myPick ? 'Make Your Selection' : 'Draft Board'}</h1>
        <div class="page-sub">${myPick ? `Round ${pick.round}, Pick ${pick.pick}` : 'Wait for your pick'}</div>
      </div>
    </div>

    ${!myPick ? `<div class="card" style="margin-bottom:10px"><div style="padding:12px">
      <span class="small muted">${pick ? `${league.teams[pick.teamId]?.fullName ?? 'AI club'} is on the clock. Picks are made every few seconds.` : 'No picks remaining.'}</span>
    </div></div>` : ''}

    ${myPick ? `
      <div class="row between wrap" style="gap:8px;margin-bottom:10px">
        ${positionFilter(posFilter, 'draft-pos')}
        <span class="small muted">${selected ? `Selected: ${esc(selected.firstName)} ${esc(selected.lastName)} (${esc(selected.pos)})` : `${all.length} prospect${all.length === 1 ? '' : 's'} available`}</span>
      </div>
      <div class="grid g-auto">
        ${list.map((p) => {
          const conf = p.scouting?.confidence ?? 0;
          const rep = p.scouting?.breakdown;
          const on = selectedId === p.id;
          return `<button class="prospect-card${on ? ' on' : ''}" style="text-align:left" data-action="draft-select" data-id="${esc(p.id)}">
            <div class="pc-top">
              <span class="pos-badge ${(p.pos || '').toLowerCase()}">${esc(p.pos)}</span>
              <span class="pc-name">${esc(p.firstName)} ${esc(p.lastName)}</span>
              <span class="grade-badge grade-${scoutGrade(conf)}">${esc(scoutGrade(conf))}</span>
            </div>
            <div class="pc-meta">
              <span>${esc(p.college)}</span>
              <span>Age ${p.age}</span>
            </div>
            <div class="pc-meta">
              <span class="mono">${rep?.overallRange ? `${rep.overallRange.min}–${rep.overallRange.max} OVR` : `${p.projectionLabel ?? 'Public board'}`}</span>
              <span class="mono dim">${heightStr(p.height)} · ${esc(String(p.weight ?? '—'))} lbs</span>
            </div>
          </button>`;
        }).join('')}
      </div>
      ${!list.length ? `<div class="card">${emptyState('No prospects at this position', 'Clear the filter to see the whole board.', 'star')}</div>` : ''}`
      : `<div class="card">${emptyState('Not your pick', 'The AI clubs are picking every few seconds. Skip ahead if you do not want to wait.', 'clock')}</div>`}
  </div>`;
}

export function bindDraftBoard(root) {
  const filter = root.querySelector('[data-action="draft-pos"]');
  if (filter) filter.addEventListener('change', () => {
    store.ui.draftSelected = null;
    store.setUI('draftPos', filter.value);
  });
  root.querySelectorAll('[data-action="draft-sim"]').forEach((b) =>
    b.addEventListener('click', async () => { await store.draftUntilUser(); }));
  root.querySelectorAll('[data-action="draft-select"]').forEach((b) =>
    b.addEventListener('click', () => {
      store.ui.draftSelected = store.ui.draftSelected === b.dataset.id ? null : b.dataset.id;
      store.emit();
    }));
  root.querySelectorAll('[data-action="draft-confirm"]').forEach((b) =>
    b.addEventListener('click', async () => {
      if (b.disabled) return;
      const id = store.ui.draftSelected;
      const p = (store.league?.draft?.prospects ?? []).find((x) => x.id === id);
      if (!p) return;
      b.disabled = true;
      await store.userDraft(p);
    }));
}

/* ============================================================
   PROSPECT MODAL
   ============================================================ */

function prospectModal(p) {
  const rep = p.scouting?.breakdown;
  const conf = p.scouting?.confidence ?? 0;
  const level = rep?.level ?? 1;
  const hasRange = level >= 2 && rep?.overallRange;

  openModal({
    title: `${p.firstName} ${p.lastName}`,
    body: `
      <div class="row" style="gap:11px;margin-bottom:13px">
        <span class="pos-badge ${(p.pos || '').toLowerCase()}" style="min-width:44px;height:34px;font-size:13px">${esc(p.pos)}</span>
        <div style="flex:1">
          <div style="font-size:15px;font-weight:820">${esc(p.firstName)} ${esc(p.lastName)}</div>
          <div class="small muted">${esc(p.college)} · Age ${p.age} · ${heightStr(p.height)} / ${p.weight} lbs</div>
          <div class="small muted">${esc(p.archetype?.label ?? 'Balanced')} · ${esc(p.projectionLabel ?? `Consensus #${p.rank}`)}</div>
        </div>
        <span class="grade-badge grade-${scoutGrade(conf)}">${esc(scoutGrade(conf))}</span>
      </div>

      <div class="row" style="margin-bottom:10px;align-items:center;gap:8px">
        <span class="tiny dim">Scouting confidence</span>
        <div class="conf">${[0, 1, 2, 3, 4].map((i) => `<i class="${conf >= (i + 1) * 0.2 ? 'on' : ''}"></i>`).join('')}</div>
        <span class="mono tiny" style="margin-left:auto">${Math.round(conf * 100)}%</span>
      </div>

      ${hasRange ? `
        <div class="card flat" style="padding:10px;text-align:center;margin-bottom:12px">
          <div class="eyebrow" style="font-size:9px">Overall</div>
          <div class="mono" style="font-size:19px;font-weight:830;margin-top:3px">${rep.overallRange.min}–${rep.overallRange.max}</div>
        </div>
        ${rep.strengths?.length ? `
          <div class="eyebrow" style="margin-bottom:6px">Strengths</div>
          <div class="row wrap" style="gap:5px;margin-bottom:10px">
            ${rep.strengths.map((s) => `<span class="chip good">${esc(s.label ?? labelOf(p.pos, s.k))} ${s.v}</span>`).join('')}
          </div>` : ''}
        ${rep.weaknesses?.length ? `
          <div class="eyebrow" style="margin-bottom:6px">Concerns</div>
          <div class="row wrap" style="gap:5px;margin-bottom:10px">
            ${rep.weaknesses.map((s) => `<span class="chip warn">${esc(s.label ?? labelOf(p.pos, s.k))} ${s.v}</span>`).join('')}
          </div>` : ''}
        ${rep.devTrait ? `<div class="fin-row"><span class="fr-l">Development</span><span class="fr-v" style="font-family:var(--sans)">${esc(DEV_TRAIT_MAP[rep.devTrait]?.label ?? '')}</span></div>` : ''}
        ${rep.personality ? `<div class="fin-row"><span class="fr-l">Personality</span><span class="fr-v" style="font-family:var(--sans)">${esc(PERSONALITY_MAP[rep.personality]?.label ?? '')}</span></div>` : ''}
      ` : `<p class="small muted" style="margin:0 0 8px">Level 1 file only. The department has not evaluated the tape yet; the public projection is ${esc(p.projectionLabel ?? 'unknown')}.</p>`}

      ${p.combine?.participated ? `<div class="fin-row"><span class="fr-l">Combine</span><span class="fr-v mono">${p.combine.forty}s · ${p.combine.vertical}" vert · ${p.combine.bench} reps</span></div>` : ''}
      ${rep?.notes ? `<p class="tiny dim" style="margin:9px 0 0">${esc(rep.notes)}</p>` : ''}
    `,
    actions: [
      { label: 'Close', cls: 'ghost', onClick: () => closeModal() },
      { label: conf >= 0.96 ? 'Fully Scouted' : 'Scout Prospect', cls: 'primary', disabled: conf >= 0.96,
        onClick: async () => {
          closeModal();
          await store.scoutProspect(p.id);
        } },
    ],
  });
}

function labelOf(pos, key) {
  const map = {
    throwPower: 'Arm', shortAccuracy: 'Accuracy', midAccuracy: 'Accuracy', deepAccuracy: 'Deep Ball',
    awareness: 'Awareness', decisionMaking: 'Decisions', pocketPresence: 'Pocket', speed: 'Speed',
    acceleration: 'Acceleration', agility: 'Agility', strength: 'Strength', ballCarrying: 'Carrying',
    vision: 'Vision', breakTackle: 'Tackling', catching: 'Hands', routeRunning: 'Routes',
    catchInTraffic: 'Traffic', spectacularCatch: 'Catch Radius', release: 'Release', jumping: 'Jump',
    passBlocking: 'Pass Block', runBlocking: 'Run Block', impactBlocking: 'Impact', tackling: 'Tackle',
    coverage: 'Coverage', blockShedding: 'Block Shed', pursuit: 'Pursuit', passRush: 'Rush',
    kickPower: 'Leg', kickAccuracy: 'Accuracy', consistency: 'Consistency',
  };
  return map[key] ?? key;
}
