/* ============================================================
   store.js — application state, routing, actions
   ============================================================ */

import { createLeague, playerTeam, getTeam, rosterLimit, migrateRatingScale } from '../core/league.js';
import { saveGame, loadGame, listSaves, deleteSave, lastSaveId, exportSave, importSaveFile } from '../core/storage.js';
import * as Seasons from '../systems/seasons.js';
import * as Draft from '../systems/draft.js';
import { simulateGame } from '../systems/sim.js';
import { buildSchedule, validateSchedule, preseasonWeekFor, preseasonGameWeek } from '../systems/schedule.js';
import { addNews } from '../core/league.js';
import { capForSeason, teamCapSpace, makeContract, marketValue, capHitTotal } from '../core/contracts.js';
import { assignDepthChart } from '../core/roster.js';
import { evaluateOffer, signFreeAgent } from '../systems/freeagency.js';
import { RNG } from '../core/rng.js';
import * as Media from '../systems/media.js';
import * as Press from '../systems/press.js';
import * as Prospects from '../systems/prospects.js';
import * as Legacy from '../systems/legacy.js';
import * as Career from '../systems/career.js';
import * as Deadline from '../systems/deadline.js';
import * as Spotlight from '../systems/spotlight.js';
import * as Trades from '../systems/trades.js';
import * as Development from '../systems/development.js';
import * as Fantasy from '../systems/fantasy.js';
import { buildRetroSetup, convertPlayedResult, repairGameSacks } from '../systems/played.js';
import { openPlayedGame } from './play-game.js';

class Store {
  constructor() {
    this.league = null;
    this.route = { name: 'menu', params: {} };
    this.stack = [];
    this.saves = [];
    this.busy = false;
    this.busyMsg = '';
    this.toasts = [];
    this.subs = new Set();
    this._toastId = 0;
    this.lastSaveId = null;
    this._fantasyTimer = null;
    this._draftTimer = null;
    this._popupTimer = null;
    this.ui = {
      rosterSort: 'overall',
      rosterPos: 'ALL',
      depthPos: 'ALL',
      contractsPos: 'ALL',
      injuriesPos: 'ALL',
      rosterView: 'list',
      statsTab: 'team',
      statsSide: 'O',
      statsView: 'leaders',
      statsCat: 'passing',
      statsPos: 'ALL',
      boxPos: 'ALL',
      leagueTab: 'standings',
      transactionTab: 'freeagency',
      faTab: 'all',
      faPos: 'ALL',
      tradeSendPos: 'ALL',
      tradeRecvPos: 'ALL',
      tradeOffers: [],
      tradeAsks: [],
      tradeOffersMode: null,
      tradeOffersTeam: null,
      draftPos: 'ALL',
      draftSelected: null,
      hofPos: 'ALL',
      historyTab: 'seasons',
      teamTab: 'overview',
      contractTab: 'active',
      mediaCategory: 'all',
      mediaTeam: 'ALL',
      mediaSeason: 'all',
      mediaAuthor: '',
      mediaBookmarks: false,
      mediaQuery: '',
      mediaPowerIndex: 0,
      mediaShowIndex: 0,
      scoutingTab: 'board',
      scoutingPos: 'ALL',
      scoutingSort: 'rank',
      scoutingQuery: '',
      scoutingRound: 'all',
      scoutingCollege: 'ALL',
      scoutingScope: 'consensus',
      scoutingAnalyst: 'jonah',
      scoutingHistoryClass: null,
      pressTab: 'desk',
      pressType: 'all',
      pressSeason: 'all',
      pressKind: 'all',
      pressQuery: '',
      legacyTab: 'championships',
      legacyQuery: '',
      legacyTeam: 'ALL',
      legacyAwardYear: null,
      legacyRecordCat: 'all',
      fantasyView: 'stage',
      fantasyPos: 'ALL',
      fantasySort: 'overall',
      fantasySelected: null,
      draftPopup: null,
    };
  }

  /* ---------- subscription ---------- */
  subscribe(fn) { this.subs.add(fn); return () => this.subs.delete(fn); }
  emit() { for (const fn of this.subs) fn(); }

  /* ---------- navigation ---------- */
  navigate(name, params = {}) {
    if (this.route.name !== name || JSON.stringify(params) !== JSON.stringify(this.route.params)) {
      this.stack.push({ ...this.route });
      if (this.stack.length > 24) this.stack.shift();
    }
    this.route = { name, params };
    this.syncDraftTimers();
    this.emit();
  }

  replace(name, params = {}) {
    this.route = { name, params };
    this.syncDraftTimers();
    this.emit();
  }

  back() {
    const prev = this.stack.pop();
    if (prev) {
      this.route = prev;
      this.syncDraftTimers();
      this.emit();
    }
  }

  canGoBack() { return this.stack.length > 0; }

  /* ---------- draft timers ---------- */
  clearDraftTimers() {
    if (this._fantasyTimer) { clearTimeout(this._fantasyTimer); this._fantasyTimer = null; }
    if (this._draftTimer) { clearTimeout(this._draftTimer); this._draftTimer = null; }
  }

  /** Keep AI picks moving only while their draft screen is open. */
  syncDraftTimers() {
    this.clearDraftTimers();
    const name = this.route.name;
    if (name === 'fantasy') {
      if (this.ui.draftPopup && this.ui.draftPopup.mode !== 'fantasy') this.clearDraftPopup();
      this.scheduleFantasyAI();
    } else if (name === 'draft' || name === 'draftboard') {
      if (this.ui.draftPopup && this.ui.draftPopup.mode !== 'draft') this.clearDraftPopup();
      if (name !== 'draftboard') this.ui.draftSelected = null;
      this.scheduleRegularAI();
    } else {
      this.clearDraftPopup();
      this.ui.draftSelected = null;
    }
  }

  clearDraftPopup() {
    if (this._popupTimer) { clearTimeout(this._popupTimer); this._popupTimer = null; }
    this.ui.draftPopup = null;
  }

  /** Show the big pick-announcement pop-up for a selection. */
  setDraftPopup({ player, team, round = null, pick = null, overallPick = null, isUser = false, mode = 'draft' }) {
    if (this._popupTimer) { clearTimeout(this._popupTimer); this._popupTimer = null; }
    if (!player || !team) { this.ui.draftPopup = null; return; }
    const popup = {
      player,
      teamId: team.id,
      round, pick, overallPick,
      isUser: !!isUser,
      mode,
    };
    this.ui.draftPopup = popup;
    this._popupTimer = setTimeout(() => {
      this._popupTimer = null;
      if (this.ui.draftPopup === popup) this.dismissDraftPopup();
    }, 2400);
  }

  /** Close the pick pop-up (it also closes itself after a moment). */
  dismissDraftPopup() {
    if (!this.ui.draftPopup) return;
    this.clearDraftPopup();
    this.emit();
  }

  scheduleFantasyAI() {
    if (this._fantasyTimer) { clearTimeout(this._fantasyTimer); this._fantasyTimer = null; }
    const league = this.league;
    if (!league || this.route.name !== 'fantasy') return;
    const fd = league.fantasyDraft;
    if (!fd || fd.complete) return;
    const cur = Fantasy.currentPickInfo(league);
    if (!cur || cur.teamId === league.playerTeamId) return;
    this._fantasyTimer = setTimeout(async () => {
      this._fantasyTimer = null;
      if (this.league !== league || this.route.name !== 'fantasy') return;
      const draft = league.fantasyDraft;
      if (!draft || draft.complete) { this.emit(); return; }
      const now = Fantasy.currentPickInfo(league);
      if (!now || now.teamId === league.playerTeamId) { this.emit(); return; }
      const res = Fantasy.aiFantasyPick(league);
      if (!res || !res.ok) {
        if (league.fantasyDraft?.complete) {
          try { Career.electCaptains(league); } catch (err) { console.error('captains after fantasy draft failed', err); }
          await this.save();
          this.toast('Fantasy draft complete — contracts and depth charts are set', 'good');
        }
        this.emit();
        if (!league.fantasyDraft?.complete) this.scheduleFantasyAI();
        return;
      }
      const pickedTeam = league.teams?.[res.result?.teamId ?? now.teamId] ?? now.team;
      if (res.complete) {
        this.ui.fantasyView = 'stage';
        this.ui.fantasySelected = null;
        try { Career.electCaptains(league); } catch (err) { console.error('captains after fantasy draft failed', err); }
        await this.save();
        if (this.league !== league || this.route.name !== 'fantasy') return;
        this.setDraftPopup({
          player: res.player,
          team: pickedTeam,
          round: res.result?.round ?? now.round,
          pick: res.result?.pick ?? now.pick,
          overallPick: res.result?.overallPick ?? now.overall,
          isUser: false,
          mode: 'fantasy',
        });
        this.toast('Fantasy draft complete — contracts and depth charts are set', 'good');
        this.emit();
        return;
      }
      await this.saveDraftProgress();
      if (this.league !== league || this.route.name !== 'fantasy') return;
      this.setDraftPopup({
        player: res.player,
        team: pickedTeam,
        round: res.result?.round ?? now.round,
        pick: res.result?.pick ?? now.pick,
        overallPick: res.result?.overallPick ?? now.overall,
        isUser: false,
        mode: 'fantasy',
      });
      this.emit();
      this.scheduleFantasyAI();
    }, 3000);
  }

  scheduleRegularAI() {
    if (this._draftTimer) { clearTimeout(this._draftTimer); this._draftTimer = null; }
    const league = this.league;
    if (!league) return;
    if (this.route.name !== 'draft' && this.route.name !== 'draftboard') return;
    const draft = league.draft;
    if (!draft || draft.complete) return;
    const pick = draft.picks[draft.index];
    if (!pick || pick.teamId === league.playerTeamId) return;
    this._draftTimer = setTimeout(async () => {
      this._draftTimer = null;
      if (this.league !== league) return;
      if (this.route.name !== 'draft' && this.route.name !== 'draftboard') return;
      const d = league.draft;
      if (!d || d.complete) { this.emit(); return; }
      const cur = d.picks[d.index];
      if (!cur || cur.teamId === league.playerTeamId) { this.emit(); return; }
      const res = Seasons.aiDraftPick(league);
      if (res?.ok) {
        const pickedTeam = league.teams?.[res.result?.teamId ?? cur.teamId] ?? null;
        await this.saveDraftProgress();
        if (this.league !== league || (this.route.name !== 'draft' && this.route.name !== 'draftboard')) return;
        this.setDraftPopup({
          player: res.player,
          team: pickedTeam,
          round: res.result?.round ?? cur.round,
          pick: res.result?.pick ?? cur.pick,
          isUser: res.result?.teamId === league.playerTeamId,
          mode: 'draft',
        });
      }
      this.emit();
      if (!league.draft?.complete) this.scheduleRegularAI();
    }, 3000);
  }

  setUI(key, value) { this.ui[key] = value; this.emit(); }

  /** Trade screen: switch clubs and drop what was picked from the old club. */
  setTradeTeam(id) {
    if (this.ui.tradeTeam === id) return;
    this.ui.tradeTeam = id;
    this.ui.trade_receive = [];
    this.ui.tradeOffers = [];
    this.ui.tradeAsks = [];
    this.ui.tradeOffersMode = null;
    this.ui.tradeReviewed = null;
    this.emit();
  }

  /** Trade screen: empty both sides of the proposal. */
  clearTradeSelections() {
    this.ui.trade_send = [];
    this.ui.trade_receive = [];
    this.ui.tradeOffers = [];
    this.ui.tradeAsks = [];
    this.ui.tradeOffersMode = null;
    this.ui.tradeReviewed = null;
    this.emit();
  }

  /** Turn asset keys back into trade assets for one club. */
  assetsFor(team, keys) {
    const out = [];
    for (const key of keys ?? []) {
      if (typeof key !== 'string') continue;
      if (key.startsWith('p:')) {
        const p = (team?.roster ?? []).find((x) => x.id === key.slice(2));
        if (p) out.push({ type: 'player', player: p });
      } else if (key.startsWith('k:')) {
        const [year, round, original] = key.slice(2).split(':');
        const pick = (team?.draftPicks ?? []).find((x) => x.round === Number(round)
          && (x.originalTeamId ?? team.id) === original
          && (!year || String(x.year ?? '') === year));
        if (pick) out.push({
          type: 'pick', year: pick.year, round: pick.round, pick: pick.pick,
          originalTeamId: pick.originalTeamId ?? team.id,
        });
      }
    }
    return out;
  }

  keysFor(assets) {
    return (assets ?? []).map((a) => a.type === 'player'
      ? `p:${a.player.id}`
      : `k:${a.year ?? ''}:${a.round}:${a.originalTeamId ?? ''}`);
  }

  /** Get offers for the selected package, or asks for the selected assets. */
  async generateTradeOffers() {
    if (!this.league) return null;
    const team = this.myTeam;
    if (!team) return null;
    // the partner shown by the screen before the select is committed
    const theirId = this.ui.tradeTeam ?? this.league.teamOrder.find((id) => id !== team.id);
    const theirTeam = this.league.teams[theirId];
    if (!theirTeam) return null;
    this.ui.tradeTeam = theirId;
    const sends = this.assetsFor(team, this.ui.trade_send ?? []);
    const receives = this.assetsFor(theirTeam, this.ui.trade_receive ?? []);
    if (!sends.length && !receives.length) {
      this.toast('Select players or picks on one side first', 'warn');
      return null;
    }
    const rng = this.league.__rng ?? new RNG(1);
    this.league.__rng = rng;
    const { generateTradeOffers } = await import('../systems/trades.js');
    const out = generateTradeOffers(rng, this.league, team, sends, receives, theirTeam);
    this.ui.tradeOffers = out.offers ?? [];
    this.ui.tradeAsks = out.asks ?? [];
    this.ui.tradeOffersMode = out.mode;
    this.ui.tradeOffersTeam = out.teamId ?? theirTeam.id;
    this.ui.tradeReviewed = null;
    this.emit();
    if (out.mode === 'receive' && !out.offers.length) {
      this.toast('No club will meet that price right now', 'warn');
    }
    if (out.mode === 'send' && !out.asks.length) {
      this.toast(`The ${theirTeam.abbr} are not moving those assets`, 'warn');
    }
    return out;
  }

  /** Put one generated offer or ask into the proposal. */
  loadTradeOffer(kind, index) {
    const list = kind === 'ask' ? this.ui.tradeAsks : this.ui.tradeOffers;
    const offer = list?.[index];
    if (!offer) return;
    this.ui.tradeTeam = offer.teamId;
    this.ui.trade_send = this.keysFor(offer.sends);
    this.ui.trade_receive = this.keysFor(offer.receives);
    this.ui.tradeReviewed = null;
    this.emit();
    this.toast(kind === 'ask' ? 'The ask is loaded' : 'The offer is loaded', '');
  }

  /** Open an offer in the regular trade screen for review. */
  reviewTradeOffer(offer, opts = {}) {
    if (!offer) return false;
    const league = this.league;
    const team = this.myTeam;
    if (!league || !team) return false;
    const club = league.teams[offer.teamId];
    if (!club || club.id === team.id) return false;
    const sends = this.keysFor(offer.sends);
    const receives = this.keysFor(offer.receives);
    if (!sends.length && !receives.length) return false;
    this.ui.tradeTeam = club.id;
    this.ui.trade_send = sends;
    this.ui.trade_receive = receives;
    this.ui.tradeOffers = [];
    this.ui.tradeAsks = [];
    this.ui.tradeOffersMode = null;
    // an offer already agreed to by the club stands when sent back unchanged
    this.ui.tradeReviewed = opts.accepted === false ? null : {
      teamId: club.id,
      send: sends.slice(),
      receive: receives.slice(),
    };
    if (this.route.name === 'trades') {
      this.route = { name: 'trades', params: {} };
      this.emit();
    } else {
      this.navigate('trades', {});
    }
    return true;
  }

  /** True while the proposal shown is exactly the offer being reviewed. */
  canForceReviewedTrade(teamId) {
    const reviewed = this.ui.tradeReviewed;
    if (!reviewed || reviewed.teamId !== teamId) return false;
    const same = (a, b) => {
      const x = [...(a ?? [])].sort();
      const y = [...(b ?? [])].sort();
      return x.length === y.length && x.every((v, i) => v === y[i]);
    };
    return same(this.ui.trade_send, reviewed.send)
      && same(this.ui.trade_receive, reviewed.receive);
  }

  /** Accept one generated offer or ask directly. */
  async acceptTradeOffer(kind, index) {
    const list = kind === 'ask' ? this.ui.tradeAsks : this.ui.tradeOffers;
    const offer = list?.[index];
    if (!offer) return;
    const res = await this.trade(offer.teamId, offer.sends, offer.receives, { force: true });
    if (!res.ok) {
      this.toast(res.reason ?? 'That offer is no longer available', 'bad');
      return;
    }
    this.clearTradeSelections();
  }

  /* ---------- toasts ---------- */
  toast(message, kind = '') {
    const id = ++this._toastId;
    this.toasts.push({ id, message, kind });
    this.emit();
    setTimeout(() => {
      this.toasts = this.toasts.filter((t) => t.id !== id);
      this.emit();
    }, 3600);
  }

  /* ---------- busy ---------- */
  /** Run work behind a busy overlay, shown only if the work is slow. */
  async withBusy(msg, fn) {
    let shown = false;
    const timer = setTimeout(() => {
      this.busy = true; this.busyMsg = msg; shown = true; this.emit();
    }, 240);
    try {
      await fn();
    } finally {
      clearTimeout(timer);
      this.busy = false;
      this.busyMsg = '';
      this.emit();
    }
  }

  /* ---------- franchise lifecycle ---------- */
  async refreshSaves() {
    try { this.saves = await listSaves(); } catch { this.saves = []; }
    try { this.lastSaveId = await lastSaveId(); } catch { this.lastSaveId = null; }
    this.emit();
  }

  async newFranchise(config) {
    await this.withBusy('Loading the league…', async () => {
      const seed = Math.floor(Math.random() * 1e9);
      const league = await createLeague({ seed, teamConfig: config, settings: config.settings ?? {} });
      // validate the schedule early and repair
      const v = validateSchedule(league.schedule, league.teamOrder);
      if (!v.ok) {
        console.warn('schedule issues', v.issues.slice(0, 8));
      }
      league.__rng = new RNG(seed);
      this.league = league;
      this.clearDraftPopup();
      this.clearDraftTimers();
      Development.ensureLeagueProgression(league);
      await Legacy.initLegacy(league);
      Career.ensureLeague(league);
      Career.electCaptains(league);
      Deadline.ensureDeadline(league);
      Prospects.initProspects(league);
      Press.initPress(league);
      if (config.fantasyDraft) {
        Fantasy.initFantasyDraft(league);
        this.ui.fantasyView = 'stage';
        this.ui.fantasySelected = null;
      } else {
        Media.mediaInit(league);
      }
      await this.save();
      await this.refreshSaves();
      this.replace(config.fantasyDraft ? 'fantasy' : 'dashboard', {});
      const team = league.teams[league.playerTeamId];
      const first = config.fantasyDraft ? Fantasy.currentPickInfo(league) : null;
      this.toast(config.fantasyDraft
        ? (first?.teamId === league.playerTeamId ? 'Fantasy draft: you are on the clock' : 'Fantasy draft is underway')
        : config.mode === 'takeover'
          ? `You are now in charge of the ${team.name}`
          : `${team.fullName} join the league`, 'good');
    });
  }

  /** Quietly write the franchise to storage. No re-render, no popup. */
  async save() {
    if (!this.league) return { ok: false, mode: 'none' };
    const fantasyPending = !!(this.league.fantasyDraft && !this.league.fantasyDraft.complete);
    if (!fantasyPending) {
      // one continuous NFL history: update the record book before the media sees it
      try { Career.ensureLeague(this.league); } catch (err) {
        console.error('career ensure failed', err);
      }
      try { Legacy.sync(this.league); } catch (err) {
        console.error('legacy sync failed', err);
      }
      // a player who sets or breaks a record keeps it on his career profile
      try { Career.syncLegacyRecords(this.league); } catch (err) {
        console.error('career records failed', err);
      }
      // annual draft class, scouting progress and draft stock come first, so
      // any story they file is carried by the media network in the same save
      try { Prospects.updateProspects(this.league); } catch (err) {
        console.error('prospect update failed', err);
      }
      try { Press.updatePress(this.league); } catch (err) {
        console.error('press update failed', err);
      }
      Media.updateMedia(this.league);
    }
    // the runtime RNG holds a closure: keep it out of the saved payload so
    // IndexedDB can clone the franchise; loading seeds a fresh one
    const rng = this.league.__rng;
    if (rng) delete this.league.__rng;
    let res;
    try {
      res = await saveGame(this.league);
    } finally {
      if (rng) this.league.__rng = rng;
    }
    this.league.lastSaved = Date.now();
    this._lastSaveMode = res.mode;
    return res;
  }

  /** Write only the franchise state, for rapid draft progress saves. */
  async saveDraftProgress() {
    if (!this.league) return;
    const rng = this.league.__rng;
    if (rng) delete this.league.__rng;
    try {
      await saveGame(this.league);
    } finally {
      if (rng) this.league.__rng = rng;
    }
    this.league.lastSaved = Date.now();
  }

  /** Explicit "Save Game": saves and reports back. */
  async saveNow(silent = false) {
    if (!this.league) return;
    const res = await this.save();
    this.storageBlocked = res.mode === 'memory';
    if (!silent && res.mode !== 'memory') this.toast('Game saved', 'good');
    this.emit();
  }

  /** When the franchise was last written, as a short label. */
  get lastSaveLabel() {
    const t = this.league?.lastSaved;
    if (!t) return 'Not saved yet';
    const d = new Date(t);
    return `Saved ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }

  async load(id) {
    this.clearDraftTimers();
    this.clearDraftPopup();
    await this.withBusy('Loading franchise…', async () => {
      const data = await loadGame(id);
      if (!data) { this.toast('Save could not be loaded', 'bad'); return; }
      data.__rng = new RNG((data.seed ?? 1) + (data.week ?? 0) * 13 + (data.seasonIndex ?? 0) * 97);
      if (migrateRatingScale(data)) {
        // older saves were rated on the previous scale: keep contracts legal
        for (const team of Object.values(data.teams ?? {})) assignDepthChart(team.roster ?? []);
      }
      // older saves may predate draft picks on the clubhouses
      Draft.assignDraftPicks(data);
      this.league = data;
      Development.ensureLeagueProgression(data);
      await Legacy.initLegacy(data);
      Career.ensureLeague(data);
      Deadline.ensureDeadline(data);
      Prospects.initProspects(data);
      Press.initPress(data);
      for (const g of data.schedule ?? []) {
        if (g?.completed && g.result) repairGameSacks(g.result);
      }
      for (const round of data.playoffs?.rounds ?? []) {
        for (const g of round?.games ?? []) {
          if (g?.result) repairGameSacks(g.result);
        }
      }
      const fantasyPending = !!(data.fantasyDraft && !data.fantasyDraft.complete);
      if (fantasyPending) {
        try { Fantasy.resumeFantasyDraft(data); } catch (err) { console.error('fantasy resume failed', err); }
        this.ui.fantasyView = 'stage';
        this.ui.fantasySelected = null;
      } else {
        Media.mediaInit(data);
      }
      this.stack = [];
      this.replace(fantasyPending ? 'fantasy' : 'dashboard', {});
    });
  }

  /** Save or remove a story from ESPN's archive. */
  async toggleBookmark(articleId) {
    if (!this.league) return;
    Media.toggleBookmark(this.league, articleId);
    await this.save();
    this.emit();
  }

  /* ---------- legacy history ---------- */

  /** Retire a player's number for the user's franchise. */
  async retireNumber(playerId) {
    if (!this.league) return null;
    const team = this.myTeam;
    const player = team?.roster?.find((p) => p.id === playerId);
    if (!player) return { ok: false, reason: 'That player is not on your roster.' };
    const res = Legacy.retireNumber(this.league, team, player);
    if (!res.ok) { this.toast(res.reason, 'warn'); return res; }
    this.emit();
    await this.save();
    this.toast(`No. ${player.jersey} retired for ${player.firstName} ${player.lastName}`, 'good');
    return res;
  }

  async unretireNumber(number) {
    if (!this.league) return false;
    const ok = Legacy.unretireNumber(this.league, this.myTeam, number);
    if (ok) {
      await this.save();
      this.toast(`No. ${number} is back in circulation`, '');
      this.emit();
    }
    return ok;
  }

  /* ---------- press conferences & interviews ---------- */

  /** Answer a press-conference question in one of the tone choices. */
  async answerPress(entryId, questionId, responseId) {
    if (!this.league) return null;
    const res = Press.answerQuestion(this.league, entryId, questionId, responseId);
    if (!res.ok) { this.toast(res.reason ?? 'That answer could not be given', 'warn'); return res; }
    if (res.completed) {
      const entry = Press.entryById(this.league, entryId);
      this.toast(entry?.type === 'interview' ? 'Interview archived' : 'Press conference archived', 'good');
    }
    this.emit();
    await this.save();
    this.emit();
    return res;
  }

  /** Pass on the current question. */
  async skipPressQuestion(entryId) {
    if (!this.league) return null;
    const res = Press.skipQuestion(this.league, entryId);
    if (!res.ok) { this.toast(res.reason ?? 'The question could not be skipped', 'warn'); return res; }
    if (res.completed) {
      const entry = Press.entryById(this.league, entryId);
      this.toast(entry?.type === 'interview' ? 'Interview archived' : 'Press conference archived', 'good');
    }
    this.emit();
    if (res.completed) { await this.save(); this.emit(); }
    return res;
  }

  /** End a press conference or interview, keeping what was said. */
  async endPress(entryId) {
    if (!this.league) return null;
    const entryBefore = Press.entryById(this.league, entryId);
    const res = Press.finishEntry(this.league, entryId);
    if (!res.ok) { this.toast(res.reason ?? 'That appearance is over', 'warn'); return res; }
    this.emit();
    await this.save();
    this.emit();
    if (res.completed) {
      this.toast(entryBefore?.type === 'interview' ? 'Interview archived' : 'Press conference archived', 'good');
    }
    return res;
  }

  /** Ask a player or coach one of the reporter's questions. */
  async askInterviewQuestion(entryId, questionId) {
    if (!this.league) return null;
    const res = Press.askInterviewQuestion(this.league, entryId, questionId);
    if (!res.ok) { this.toast(res.reason ?? 'That question could not be asked', 'warn'); return res; }
    if (res.completed) {
      const entry = Press.entryById(this.league, entryId);
      this.toast(`${entry?.subject?.name ?? 'The interview'} interview archived`, 'good');
    }
    this.emit();
    await this.save();
    this.emit();
    return res;
  }

  /* ---------- scouting ---------- */

  /** Send the department back to the tape on one prospect. */
  async scoutProspect(id) {
    if (!this.league) return null;
    const res = Prospects.scoutProspect(this.league, this.myTeam, id);
    if (!res.ok) { this.toast(res.reason ?? 'That prospect could not be scouted', 'warn'); return res; }
    await this.save();
    this.toast(res.message ?? 'Prospect scouted', 'good');
    this.emit();
    return res;
  }

  async hireScout() {
    if (!this.league) return null;
    const res = Prospects.hireScout(this.league, this.myTeam);
    if (!res.ok) { this.toast(res.reason, 'warn'); return res; }
    await this.save();
    this.toast(res.message, 'good');
    this.emit();
    return res;
  }

  async upgradeScouting() {
    if (!this.league) return null;
    const res = Prospects.upgradeDepartment(this.league, this.myTeam);
    if (!res.ok) { this.toast(res.reason, 'warn'); return res; }
    await this.save();
    this.toast(res.message, 'good');
    this.emit();
    return res;
  }

  async fundScouting() {
    if (!this.league) return null;
    const res = Prospects.fundDepartment(this.league, this.myTeam);
    if (!res.ok) { this.toast(res.reason, 'warn'); return res; }
    await this.save();
    this.toast(res.message, 'good');
    this.emit();
    return res;
  }

  async setScoutFocus(scoutId, focus) {
    if (!this.league) return null;
    const res = Prospects.setScoutFocus(this.league, this.myTeam, scoutId, focus);
    if (!res.ok) { this.toast(res.reason, 'warn'); return res; }
    await this.save();
    this.toast(res.message, 'good');
    this.emit();
    return res;
  }

  async assignScout(prospectId, scoutId) {
    if (!this.league) return null;
    const res = Prospects.setScoutAssignment(this.league, this.myTeam, prospectId, scoutId);
    if (!res.ok) { this.toast(res.reason, 'warn'); return res; }
    await this.save();
    this.toast(res.message, 'good');
    this.emit();
    return res;
  }

  async removeSave(id) {
    await deleteSave(id);
    await this.refreshSaves();
    this.toast('Save deleted', '');
  }

  exitToMenu() {
    this.clearDraftTimers();
    this.clearDraftPopup();
    this.league = null;
    this.stack = [];
    this.replace('menu', {});
  }

  /* ---------- team helpers ---------- */
  get myTeam() {
    return this.league ? this.league.teams[this.league.playerTeamId] : null;
  }
  team(id) { return this.league ? getTeam(this.league, id) : null; }
  get seasonIndex() { return this.league?.seasonIndex ?? 0; }
  get cap() { return capForSeason(this.seasonIndex); }
  get capSpace() { return this.myTeam ? teamCapSpace(this.myTeam.roster, this.seasonIndex) : 0; }
  get fantasyPending() {
    return !!(this.league?.fantasyDraft && !this.league.fantasyDraft.complete);
  }

  /** Keep the season from starting before the fantasy draft is finished. */
  fantasyGate() {
    if (!this.fantasyPending) return false;
    this.toast('Finish the fantasy draft first', 'warn');
    if (this.route.name !== 'fantasy') this.navigate('fantasy', {});
    return true;
  }

  /* ---------- week / season advancement ---------- */
  async advanceWeek() {
    if (!this.league) return;
    if (this.fantasyGate()) return;
    await this.withBusy('Simulating the week…', async () => {
      const summary = Seasons.advanceWeek(this.league);
      await this.save();
      if (summary.events?.length) {
        for (const e of summary.events.slice(0, 2)) this.toast(e.text, e.type === 'champion' ? 'good' : '');
      }
    });
  }

  /** Simulate only the user's game in the current week. */
  async simUserGame() {
    const league = this.league;
    const team = this.myTeam;
    if (!league || !team) return;
    if (this.fantasyGate()) return;
    const week = league.phase === 'preseason' ? preseasonGameWeek(preseasonWeekFor(league)) : league.week;
    const game = league.schedule.find((g) =>
      !g.completed && !g.playoff && g.week === week && (g.home === team.id || g.away === team.id));
    if (!game) { this.toast('No game scheduled this week', 'warn'); return; }
    await this.withBusy('Simulating your game…', async () => {
      const result = Seasons.simulateOne(league, game);
      await this.save();
      this.navigate('game', { week: game.week, home: game.home, away: game.away });
    });
  }

  /** Simulate one playoff game from the dashboard, not the whole round. */
  async simPlayoffGame(game) {
    if (!this.league || !game) return null;
    let out = null;
    await this.withBusy('Simulating the playoff game…', async () => {
      const { simulatePlayoffGame } = await import('../systems/seasons.js');
      out = simulatePlayoffGame(this.league, game);
      await this.save();
    });
    if (!out?.game) { this.toast('That playoff game is already complete', 'warn'); this.emit(); return null; }
    this.navigate('game', { week: out.game.week, home: out.game.home, away: out.game.away });
    this.toast('Playoff game complete', 'good');
    return out;
  }

  /* ---------- played games (Retro Bowl) ---------- */

  /** The game (or playoff game) a Play Game button belongs to. */
  findPlayableGame(target = null) {
    const league = this.league;
    const team = this.myTeam;
    if (!league || !team) return null;
    if (target && target.playoff) {
      const po = league.playoffs;
      if (!po || po.champion) return null;
      const round = po.rounds[po.currentRound];
      const g = round?.games.find((x) => !x.completed
        && x.home === target.home && x.away === target.away
        && (x.home === team.id || x.away === team.id));
      if (!g) return null;
      return { week: g.week, home: g.home, away: g.away, playoff: true, round: round.name, conf: g.conf };
    }
    if (target && target.week != null && target.home && target.away) {
      const g = league.schedule.find((x) => !x.completed && !x.playoff
        && x.week === Number(target.week) && x.home === target.home && x.away === target.away
        && (x.home === team.id || x.away === team.id));
      return g ?? null;
    }
    return league.schedule.find((x) => !x.completed && !x.playoff
      && x.week === (league.phase === 'preseason' ? preseasonGameWeek(preseasonWeekFor(league)) : league.week)
      && (x.home === team.id || x.away === team.id)) ?? null;
  }

  /**
   * Play the franchise's game in Retro Bowl: the franchise's players
   * take their name, number and rating onto the field, and the score
   * and statistics that come back become the game's real record.
   */
  async playUserGame(target = null) {
    const league = this.league;
    const team = this.myTeam;
    if (!league || !team) return;
    if (this.fantasyGate()) return;
    const game = this.findPlayableGame(target);
    if (!game) { this.toast('No game scheduled to play', 'warn'); return; }
    const playoff = !!game.playoff;
    const round = game.round ?? null;
    const setup = buildRetroSetup(league, game, { playoff, round });
    if (!setup) { this.toast('The game could not be set up', 'warn'); return; }
    this.emit();
    openPlayedGame(setup, {
      onCancel: () => {
        this.toast('Game left without a result', '');
        this.emit();
      },
      onResult: (rb) => { this.finishPlayedGame(game, rb, { playoff, round }); },
    });
  }

  /** Record a game played in Retro Bowl as the franchise's result. */
  async finishPlayedGame(game, rb, opts = {}) {
    const league = this.league;
    if (!league || !rb) return null;
    let result = null;
    await this.withBusy('Recording the game…', async () => {
      result = convertPlayedResult(league, game, rb, {
        playoff: !!opts.playoff,
        round: opts.round ?? null,
        neutral: opts.round === 'Championship',
      });
      if (!result) return;
      this.applyPlayedResult(game, result, opts);
      await this.save();
    });
    if (!result) { this.toast('The game could not be recorded', 'bad'); this.emit(); return null; }
    this.emit();
    this.navigate('game', { week: game.week, home: game.home, away: game.away });
    this.toast(
      `Final: ${league.teams[game.away].abbr} ${result.awayScore} – ${result.homeScore} ${league.teams[game.home].abbr}`,
      'good',
    );
    return result;
  }

  /** Apply a played result to the schedule, or to the playoff bracket. */
  applyPlayedResult(game, result, opts = {}) {
    const league = this.league;
    if (!league) return;
    if (opts.playoff) {
      const po = league.playoffs;
      const round = po?.rounds?.[po.currentRound];
      const g = round?.games.find((x) => x.home === game.home && x.away === game.away && !x.completed);
      if (!g) return;
      const fake = { week: g.week, home: g.home, away: g.away };
      result.playoff = true;
      result.playoffRound = round.name;
      result.week = g.week;
      Seasons.applyGameResult(league, fake, result);
      g.completed = true;
      g.homeScore = result.homeScore;
      g.awayScore = result.awayScore;
      g.winner = result.homeScore > result.awayScore ? g.home : g.away;
      g.result = result;
      const record = {
        week: g.week, home: g.home, away: g.away, result,
        completed: true, playoff: true, round: round.name, conf: g.conf,
      };
      // the wild card round opened a schedule entry for every game:
      // update it rather than leave a phantom unplayed copy behind
      const scheduled = league.schedule.find((s) => s.playoff && s.week === g.week
        && s.home === g.home && s.away === g.away);
      if (scheduled) Object.assign(scheduled, record);
      else league.schedule.push(record);
      return;
    }
    result.playoff = false;
    Seasons.applyGameResult(league, game, result);
  }

  /** Simulate several weeks in a row (stops at season transitions). */
  async advanceWeeks(count = 1) {
    if (!this.league) return;
    if (this.fantasyGate()) return;
    await this.withBusy(`Simulating ${count} week${count === 1 ? '' : 's'}…`, async () => {
      let simulated = 0;
      let guard = 0;
      while (simulated < count && guard++ < count + 4) {
        const before = this.league.phase;
        Seasons.advanceWeek(this.league);
        simulated++;
        // stop if the season changed phase in a way that needs a decision
        if (this.league.phase !== before && before === 'regular') {
          const needsDecision = ['playoffs', 'awards', 'offseason'].includes(this.league.phase);
          if (needsDecision) break;
        }
        if (this.league.phase !== 'regular' && this.league.phase !== 'preseason') break;
      }
      await this.save();
      this.toast(`${simulated} week${simulated === 1 ? '' : 's'} simulated`, 'good');
    });
  }

  /**
   * Simulate the rest of the regular season, stopping when the playoffs are set.
   */
  async simYear() {
    if (!this.league) return;
    if (this.fantasyGate()) return;
    const season = this.league.seasonIndex;
    await this.withBusy('Simulating the season…', async () => {
      let guard = 0;
      while (this.league.seasonIndex === season
        && (this.league.phase === 'preseason' || this.league.phase === 'regular')
        && guard++ < 30) {
        Seasons.advanceWeek(this.league);
        // let the busy overlay paint between weeks
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
      await this.save();
      this.replace('dashboard', {});
      const done = this.league.phase === 'playoffs';
      this.toast(done
        ? 'Regular season complete — the playoffs are set'
        : 'Simulation stopped', done ? 'good' : 'warn');
    });
  }

  simGame(callback) {
    if (!this.league) return;
    if (this.fantasyGate()) return;
    const before = this.league.phase;
    Seasons.advanceWeek(this.league);
    if (callback) callback();
    this.emit();
  }

  async finishSeason() {
    if (!this.league) return;
    await this.withBusy('Handing out awards…', async () => {
      Seasons.finishSeason(this.league);
      await this.save();
      this.replace('awards', {});
      this.toast('Season awards announced', 'good');
    });
  }

  async startOffseason() {
    if (!this.league) return;
    await this.withBusy('Processing retirements and contracts…', async () => {
      Seasons.startOffseason(this.league);
      await this.save();
      this.toast('Retirements processed — the Scouting Combine is next', 'good');
      this.replace('dashboard', {});
    });
  }

  async runCombinePhase() {
    if (!this.league) return;
    await this.withBusy('Running the Scouting Combine…', async () => {
      const res = Seasons.runCombinePhase(this.league);
      await this.save();
      this.toast(res?.combine ? 'Scouting Combine complete — free agency is open' : 'Free agency is open', 'good');
      this.replace('freeagency', {});
    });
  }

  async runFreeAgencyAI() {
    if (!this.league) return;
    await this.withBusy('Free agency in progress…', async () => {
      const res = Seasons.runFreeAgencyPhase(this.league);
      await this.save();
      this.toast(`${res.signed} players signed — pro days are next`, 'good');
      this.replace('dashboard', {});
    });
  }

  async startDraft() {
    if (!this.league) return;
    this.clearDraftPopup();
    this.ui.draftSelected = null;
    // a draft already under way just needs opening
    const draft = this.league.draft;
    if (draft && (draft.picks ?? []).length && (draft.prospects ?? []).length) {
      this.replace('draft', {});
      return;
    }
    await this.withBusy('Scouting the draft class…', async () => {
      Seasons.beginDraft(this.league);
      await this.save();
      this.replace('draft', {});
    });
  }

  async draftUntilUser() {
    if (!this.league) return;
    this.clearDraftTimers();
    this.clearDraftPopup();
    Seasons.autoDraftUntilUser(this.league, this.league.playerTeamId);
    await this.save();
    this.emit();
    if (this.route.name === 'draft' || this.route.name === 'draftboard') this.scheduleRegularAI();
  }

  /** Finish the rest of the draft in one pass, user's picks included. */
  async autoDraftAll() {
    if (!this.league) return;
    this.clearDraftTimers();
    this.clearDraftPopup();
    await this.withBusy('Finishing the draft…', async () => {
      Seasons.autoDraftAll(this.league, this.league.playerTeamId);
      await this.save();
      this.replace('draft', {});
      this.toast('The draft is complete', 'good');
    });
  }

  async userDraft(prospect) {
    if (!this.league) return;
    this.clearDraftTimers();
    this.ui.draftSelected = null;
    const rng = this.league.__rng ?? new RNG(1);
    this.league.__rng = rng;
    const draft = this.league.draft;
    const pick = draft?.picks?.[draft.index] ?? null;
    const team = pick ? this.league.teams?.[pick.teamId] ?? null : null;
    const rookie = Seasons.selectProspect(this.league, rng, prospect);
    await this.save();
    if (rookie) {
      this.setDraftPopup({
        player: rookie,
        team,
        round: pick?.round ?? null,
        pick: pick?.pick ?? null,
        isUser: !!team && team.id === this.league.playerTeamId,
        mode: 'draft',
      });
      this.replace('draft', {});
      this.toast(`Drafted ${rookie.firstName} ${rookie.lastName}`, 'good');
    } else {
      this.replace('draft', {});
    }
  }

  async finishDraft() {
    if (!this.league) return;
    this.clearDraftTimers();
    this.clearDraftPopup();
    this.ui.draftSelected = null;
    await this.withBusy('Grading draft classes…', async () => {
      Seasons.finishDraft(this.league);
      await this.save();
      this.replace('draft', {});
    });
  }

  /* ---------- fantasy draft ---------- */

  async fantasyDraftPlayer(playerId) {
    if (!this.league) return null;
    this.clearDraftTimers();
    const res = Fantasy.userFantasyPick(this.league, playerId);
    if (!res.ok) {
      this.toast(res.reason ?? 'That pick could not be made', 'warn');
      this.emit();
      if (this.route.name === 'fantasy') this.scheduleFantasyAI();
      return res;
    }
    const team = this.league.teams?.[res.result?.teamId ?? this.league.playerTeamId] ?? this.myTeam;
    this.ui.fantasyView = 'stage';
    this.ui.fantasySelected = null;
    if (res.complete) {
      try { Career.electCaptains(this.league); } catch (err) { console.error('captains after fantasy draft failed', err); }
    }
    await this.save();
    this.setDraftPopup({
      player: res.player,
      team,
      round: res.result?.round ?? null,
      pick: res.result?.pick ?? null,
      overallPick: res.result?.overallPick ?? null,
      isUser: true,
      mode: 'fantasy',
    });
    this.toast(res.complete
      ? 'Fantasy draft complete — contracts and depth charts are set'
      : `Drafted ${res.player.firstName} ${res.player.lastName}`, 'good');
    this.emit();
    if (this.route.name === 'fantasy') this.scheduleFantasyAI();
    return res;
  }

  /** Skip every AI pick until the user is back on the clock. */
  async fantasySkipToUser() {
    if (!this.league) return;
    this.clearDraftTimers();
    this.clearDraftPopup();
    Fantasy.skipToUserPick(this.league);
    const fd = this.league.fantasyDraft;
    this.ui.fantasyView = 'stage';
    this.ui.fantasySelected = null;
    if (fd?.complete) {
      try { Career.electCaptains(this.league); } catch (err) { console.error('captains after fantasy draft failed', err); }
    }
    await this.save();
    this.emit();
    if (fd?.complete) this.toast('Fantasy draft complete — contracts and depth charts are set', 'good');
    else this.toast('Skipped to your pick', '');
    if (!fd?.complete) this.scheduleFantasyAI();
  }

  async fantasyAutoRest() {
    if (!this.league) return;
    this.clearDraftTimers();
    this.clearDraftPopup();
    await this.withBusy('Simulating the entire fantasy draft…', async () => {
      Fantasy.autoDraftRest(this.league);
      this.ui.fantasyView = 'stage';
      this.ui.fantasySelected = null;
      try { Career.electCaptains(this.league); } catch (err) { console.error('captains after fantasy draft failed', err); }
      await this.save();
    });
    this.toast('Fantasy draft complete — welcome to the franchise', 'good');
    this.replace('dashboard', {});
  }

  async runTrainingCamp() {
    if (!this.league) return;
    await this.withBusy('Training camp and development…', async () => {
      const log = Seasons.runTrainingCamp(this.league);
      await this.save();
      this.toast('A new season is underway', 'good');
      this.replace('dashboard', {});
    });
  }

  /* ---------- player development / upgrades ---------- */

  /** Spend one banked level on one of a player's three upgrade groups. */
  async upgradePlayer(playerId, groupId) {
    const league = this.league;
    const team = this.myTeam;
    if (!league || !team) return { ok: false };
    const player = team.roster.find((p) => p.id === playerId);
    if (!player) return { ok: false, reason: 'That player is not on your roster.' };
    const res = Development.spendUpgrade(league, player, groupId);
    if (!res.ok) { this.toast(res.reason ?? 'That upgrade could not be applied', 'warn'); return res; }
    await this.save();
    const gainText = res.gains.map((g) => `${g.label} +${g.after - g.before}`).join(', ');
    this.toast(`${player.firstName} ${player.lastName} upgraded ${res.group.name}${gainText ? ` · ${gainText}` : ''}`, 'good');
    this.emit();
    return res;
  }

  /** Spend every banked upgrade level on the roster automatically. */
  async autoUpgradePlayers() {
    const league = this.league;
    const team = this.myTeam;
    if (!league || !team) return { ok: false, levels: 0 };
    const res = Development.autoUpgradeTeam(league, team.id);
    if (!res.ok) { this.toast('No upgrades are ready', 'warn'); return res; }
    await this.save();
    this.toast(`Auto-upgraded ${res.levels} level${res.levels === 1 ? '' : 's'} across ${res.players} player${res.players === 1 ? '' : 's'}`, 'good');
    this.emit();
    return res;
  }

  /* ---------- roster actions ---------- */
  async releasePlayer(playerId) {
    const team = this.myTeam;
    if (!team) return;
    const player = team.roster.find((p) => p.id === playerId);
    if (!player) return;
    const { cutPlayer } = await import('../systems/freeagency.js');
    const rng = this.league.__rng ?? new RNG(1);
    cutPlayer(this.league, team, player, rng);
    assignDepthChart(team.roster);
    Career.onReleased(this.league, team, player);
    // the roster move is reported by the wire and heard in the press room
    try {
      const { NEWS_GENERATORS } = await import('../systems/news.js');
      const item = NEWS_GENERATORS.release({
        player, team, week: this.league.week, season: this.league.seasonYear,
      });
      if (item) {
        this.league.news = [item, ...(this.league.news ?? [])].slice(0, 500);
      }
    } catch { /* the press room still sees the roster move */ }
    await this.save();
    this.toast(`${player.firstName} ${player.lastName} released`, '');
    this.emit();
  }

  async signFA(playerId, offer) {
    const team = this.myTeam;
    if (!team) return { ok: false };
    const player = (this.league.freeAgents ?? []).find((p) => p.id === playerId);
    if (!player) return { ok: false, reason: 'That player is no longer available.' };
    if (team.roster.length >= rosterLimit(this.league)) {
      return { ok: false, reason: `Your roster is full (${rosterLimit(this.league)}). Release a player to make room.` };
    }
    if (offer.salary * offer.years > this.capSpace) {
      return { ok: false, reason: 'That contract does not fit under the salary cap.' };
    }
    const rng = this.league.__rng ?? new RNG(1);
    const evalRes = evaluateOffer(rng, player, {
      ...offer, appeal: 0.85, // the user's team appeals if they're a good destination
    }, this.cap);
    if (!evalRes.accept) {
      return { ok: false, reason: `Offer rejected. ${evalRes.countered ? 'They are looking for more money.' : 'They were not interested.'}` };
    }
    const contract = makeContract({
      years: offer.years, salary: offer.salary,
      bonus: offer.bonus ?? 0, guaranteed: offer.guaranteed ?? 0,
      signedSeason: this.seasonIndex, teamId: team.id,
    });
    const signed = signFreeAgent(this.league, team, player, contract);
    if (signed) {
      Career.onSignedElsewhere(this.league, signed, team, signed.contract ?? contract);
    }
    await this.save();
    this.toast(`${player.firstName} ${player.lastName} signed`, 'good');
    this.emit();
    return { ok: true };
  }

  async restructure(playerId, amount) {
    const { restructureContract } = await import('../core/contracts.js');
    const team = this.myTeam;
    if (!team) return;
    const p = team.roster.find((x) => x.id === playerId);
    if (!p || !p.contract) return;
    p.contract = restructureContract(p.contract, amount);
    await this.save();
    this.toast('Contract restructured', 'good');
    this.emit();
  }

  async extendContract(playerId, offer) {
    const team = this.myTeam;
    if (!team) return { ok: false };
    const p = team.roster.find((x) => x.id === playerId);
    if (!p) return { ok: false };
    const rng = this.league.__rng ?? new RNG(1);
    const evalRes = evaluateOffer(rng, p, { ...offer, appeal: 0.8, currentTeam: true }, this.cap);
    if (!evalRes.accept) {
      const res = await Career.onExtensionRejected(this.league, team, p);
      await this.save();
      this.emit();
      return { ok: false, reason: 'The player declined the extension.', holdout: p.careerProfile?.holdout ?? null, res };
    }
    p.contract = makeContract({
      years: offer.years, salary: offer.salary,
      bonus: offer.bonus ?? 0, guaranteed: offer.guaranteed ?? 0,
      signedSeason: this.seasonIndex, teamId: team.id,
    });
    Career.onContractSigned(this.league, team, p, p.contract, { extension: true });
    await this.save();
    this.toast('Extension signed', 'good');
    this.emit();
    return { ok: true };
  }

  /** Answer a player's holdout from the roster screen. */
  async resolveHoldout(playerId, action) {
    const team = this.myTeam;
    if (!team) return null;
    const p = team.roster.find((x) => x.id === playerId);
    if (!p) return null;
    const res = Career.resolveHoldout(this.league, team, p, action);
    if (!res) { this.toast('There is no contract situation to address', 'warn'); return null; }
    assignDepthChart(team.roster);
    await this.save();
    this.emit();
    const messages = {
      persuade: res.resolution === 'persuaded' ? 'The player is back on board' : 'The player is not convinced',
      trade: 'Trade request granted',
      reject: 'Contract demands turned down',
      role: 'Role promised',
      ai: 'The situation is settled',
    };
    this.toast(messages[action] ?? 'Contract situation addressed',
      action === 'reject' || (action === 'persuade' && res.resolution !== 'persuaded') ? 'warn' : 'good');
    return res;
  }

  async setDepth(playerId, newDepth) {
    const team = this.myTeam;
    if (!team) return;
    const p = team.roster.find((x) => x.id === playerId);
    if (!p) return;
    p.depth = newDepth;
    // a promotion can be the start of something: check his goals
    try { Career.onDepthChange(this.league, team, p); } catch (err) {
      console.error('career depth update failed', err);
    }
    await this.save();
    this.emit();
  }

  async setScheme(key, value) {
    const team = this.myTeam;
    if (!team) return;
    if (key === 'off' || key === 'def' || key === 'fourthDown' || key === 'aggression' || key === 'clock') {
      team.schemes = { ...team.schemes, [key]: value };
    }
    await this.save();
    this.emit();
  }

  async trade(theirTeamId, sends, receives, opts = {}) {
    const team = this.myTeam;
    if (!team) return { ok: false };
    const other = this.league.teams[theirTeamId];
    if (!other) return { ok: false };

    // the deal has to leave both clubhouses legal
    const inPlayers = sends.filter((a) => a.type === 'player');
    const outPlayers = receives.filter((a) => a.type === 'player');
    const limit = rosterLimit(this.league);
    if (team.roster.length - inPlayers.length + outPlayers.length > limit) {
      return { ok: false, reason: `That trade would put you over the ${limit}-man roster limit.` };
    }
    if (other.roster.length - outPlayers.length + inPlayers.length > limit) {
      return { ok: false, reason: `That trade would put them over the ${limit}-man roster limit.` };
    }
    let capDelta = 0;
    for (const a of receives) if (a.type === 'player' && a.player.contract) capDelta += capHitTotal(a.player.contract);
    for (const a of sends) if (a.type === 'player' && a.player.contract) capDelta -= capHitTotal(a.player.contract);
    if (capDelta > Math.max(0, this.capSpace)) {
      return { ok: false, reason: 'That trade does not fit under your salary cap.' };
    }

    const rng = this.league.__rng ?? new RNG(1);
    const { evaluateTrade } = await import('../systems/trades.js');
    // the AI team receives what the user sends and gives up what the user receives
    if (!opts.force) {
      const sentPlayerIds = new Set(sends.filter((a) => a.type === 'player').map((a) => a.player.id));
      const counterPool = [
        ...(team.draftPicks ?? []).map((p) => ({
          type: 'pick', year: p.year, round: p.round, pick: p.pick,
          originalTeamId: p.originalTeamId ?? team.id,
        })),
        ...(team.roster ?? []).filter((p) => !sentPlayerIds.has(p.id))
          .map((p) => ({ type: 'player', player: p })),
      ];
      const evalRes = evaluateTrade(rng, this.league, other, sends, receives, { counterPool });
      if (!evalRes.accept) return { ok: false, reason: evalRes.response, counter: evalRes.counter };
    }
    const { applyTrade } = await import('../systems/trades.js');
    applyTrade(this.league, { a: team.id, b: other.id, aSends: sends, bSends: receives });
    assignDepthChart(team.roster);
    assignDepthChart(other.roster);
    // the players in the deal carry their careers with them
    try {
      for (const a of sends) {
        if (a.type !== 'player') continue;
        const moved = (other.roster ?? []).find((x) => x.id === a.player.id);
        if (moved) Career.onTrade(this.league, moved, team, other);
      }
      for (const a of receives) {
        if (a.type !== 'player') continue;
        const moved = (team.roster ?? []).find((x) => x.id === a.player.id);
        if (moved) Career.onTrade(this.league, moved, other, team);
      }
    } catch (err) {
      console.error('career trade update failed', err);
    }
    const { NEWS_GENERATORS } = await import('../systems/news.js');
    const item = NEWS_GENERATORS.trade({
      a: team, b: other, aSends: sends, bSends: receives,
      week: this.league.week, season: this.league.seasonYear,
    });
    this.league.news = [item, ...(this.league.news ?? [])];
    // a player who has moved on is no longer on the block
    for (const a of sends.concat(receives)) {
      if (a.type !== 'player') continue;
      a.player.tradeBlock = false;
      try { Spotlight.setUserBlock(this.league, team, a.player.id, false); } catch (err) { /* ignore */ }
    }
    this.ui.tradeOffers = [];
    this.ui.tradeAsks = [];
    this.ui.tradeOffersMode = null;
    this.ui.tradeReviewed = null;
    await this.save();
    this.toast('Trade accepted', 'good');
    this.emit();
    return { ok: true };
  }

  /* ---------- trade block ---------- */

  /** Put a player on the trade block, or take him off it. */
  async toggleTradeBlock(playerId) {
    const league = this.league;
    const team = this.myTeam;
    if (!league || !team) return false;
    const player = team.roster.find((p) => p.id === playerId);
    if (!player) return false;
    const on = !player.tradeBlock;
    player.tradeBlock = on;
    Spotlight.setUserBlock(league, team, playerId, on);
    await this.save();
    this.toast(on
      ? `${player.firstName} ${player.lastName} added to the trade block`
      : `${player.firstName} ${player.lastName} taken off the trade block`, on ? 'good' : '');
    this.emit();
    return on;
  }

  /** The offers on the desk for the club's trade-block players. */
  blockOffers() {
    const league = this.league;
    const team = this.myTeam;
    if (!league || !team) return [];
    const seed = ((league.seed ?? 1) + (league.week ?? 0) * 7919
      + (league.seasonIndex ?? 0) * 31 + (league.seasonYear ?? 0) * 17) >>> 0;
    try {
      return Trades.blockOffers(new RNG(seed || 1), league, team);
    } catch (err) {
      console.error('block offers failed', err);
      return [];
    }
  }

  /** Accept an offer that came in for a trade-block player. */
  async acceptBlockOffer(offer) {
    if (!offer) return { ok: false };
    return this.trade(offer.teamId, offer.sends, offer.receives, { force: true });
  }

  /** Open the trade builder with a club, asking for one of its players. */
  startTradeFor(teamId, playerId = null) {
    const league = this.league;
    const team = this.myTeam;
    if (!league || !team) return;
    if (!league.teams[teamId] || teamId === team.id) return;
    this.ui.tradeTeam = teamId;
    this.ui.trade_send = [];
    this.ui.trade_receive = playerId ? [`p:${playerId}`] : [];
    this.ui.tradeOffers = [];
    this.ui.tradeAsks = [];
    this.ui.tradeOffersMode = null;
    this.ui.tradeReviewed = null;
    this.navigate('trades', {});
  }

  async exportCurrent() {
    if (this.league) exportSave(this.league);
  }

  async importFile(file) {
    try {
      this.clearDraftTimers();
      this.clearDraftPopup();
      const data = await importSaveFile(file);
      data.__rng = new RNG((data.seed ?? 1) + 5);
      if (migrateRatingScale(data)) {
        for (const team of Object.values(data.teams ?? {})) assignDepthChart(team.roster ?? []);
      }
      Draft.assignDraftPicks(data);
      this.league = data;
      Development.ensureLeagueProgression(data);
      await Legacy.initLegacy(data);
      Career.ensureLeague(data);
      Deadline.ensureDeadline(data);
      Prospects.initProspects(data);
      Press.initPress(data);
      for (const g of data.schedule ?? []) {
        if (g?.completed && g.result) repairGameSacks(g.result);
      }
      for (const round of data.playoffs?.rounds ?? []) {
        for (const g of round?.games ?? []) {
          if (g?.result) repairGameSacks(g.result);
        }
      }
      Media.mediaInit(data);
      await this.save();
      this.refreshSaves();
      this.replace('dashboard', {});
      this.toast('Franchise imported', 'good');
    } catch (e) {
      this.toast('That file is not a franchise save', 'bad');
    }
  }
}

export const store = new Store();
