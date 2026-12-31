/* ============================================================
   music.js — menu and franchise music
   ============================================================
   Tracks are discovered at runtime, never listed by name here.
   Any .mp3 whose filename begins with "menu" belongs to the main
   menu; one beginning with "franchise" belongs to franchise mode.
   Inside a category the tracks rotate in a shuffled bag so the same
   song is not played twice in a row while another is available.

   Only one <audio> element exists, so two tracks can never play at
   once. The last three seconds fade the current song down; the next
   starts at that low volume and fades up over its first three
   seconds. A blocked autoplay waits for the first tap or key.
   ============================================================ */

const STORAGE_KEY = 'football_dynasty_music_volume';
const DEFAULT_VOLUME = 60;
const FADE_SECONDS = 3;
const LOW_VOLUME = 0.08;
const MODE_FADE_SECONDS = 0.45;

const MANIFEST_URLS = [
  'assets/music/manifest.json',
  'assets/music/tracks.json',
  'assets/music/index.json',
  'music/manifest.json',
  'music/tracks.json',
  'assets/audio/manifest.json',
];

const DIRECTORY_URLS = [
  'assets/music/',
  'music/',
  'assets/audio/',
  'audio/',
];

let volume = loadVolume();
let serverTracks = { menu: [], franchise: [] };
let imported = { menu: [], franchise: [] };
let importedLoaded = false;
let tracks = { menu: [], franchise: [] };
let bad = new Set();
let bags = { menu: [], franchise: [] };
let lastPlayed = { menu: null, franchise: null };
let mode = 'menu';
let current = null;
let currentCategory = null;
let audio = null;

const MUSIC_DB = 'football_dynasty_music';
const MUSIC_STORE = 'tracks';
let musicDbPromise = null;

let initialized = false;
let discovering = null;
let discovered = false;
let failedDirectories = new Set();
const preloaded = new Map();

let fadeFrame = 0;
let fadeStart = 0;
let fadeDuration = 0;
let fadeFrom = 1;
let fadeToValue = 1;
let fadeDone = null;
let fadeFactor = 1;

let awaitingGesture = false;
let gestureArmed = false;
let mutedByVolume = false;
let pausedByPage = false;
let pauseTimer = 0;

/* ============================================================
   VOLUME
   ============================================================ */

function loadVolume() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw == null) return DEFAULT_VOLUME;
    const n = Number(raw);
    if (!Number.isFinite(n)) return DEFAULT_VOLUME;
    return Math.max(0, Math.min(100, Math.round(n)));
  } catch {
    return DEFAULT_VOLUME;
  }
}

function saveVolume() {
  try { localStorage.setItem(STORAGE_KEY, String(volume)); } catch { /* ignore */ }
}

export function volumePercent() {
  return volume;
}

/** Set 0-100 immediately in both menu and franchise settings. */
export function setVolumePercent(value) {
  const next = Math.max(0, Math.min(100, Math.round(Number(value) || 0)));
  const wasSilent = volume === 0 || mutedByVolume;
  volume = next;
  saveVolume();
  if (audio) {
    if (volume === 0) {
      mutedByVolume = true;
      audio.pause();
    } else {
      mutedByVolume = false;
      applyVolume();
      if (wasSilent && !pausedByPage) resumeForMode();
    }
  }
  return volume;
}

/* ============================================================
   DISCOVERY
   ============================================================ */

function absolute(url, base) {
  try { return new URL(url, base ?? location.href).href; } catch { return null; }
}

function filenameOf(url) {
  try {
    const path = decodeURIComponent(new URL(url, location.href).pathname);
    return path.split('/').pop() ?? '';
  } catch {
    return '';
  }
}

/** Which pool does this filename belong to? Only the prefix matters. */
function categoryOf(url) {
  const file = filenameOf(url).toLowerCase();
  if (!file.endsWith('.mp3')) return null;
  if (file.startsWith('menu')) return 'menu';
  if (file.startsWith('franchise')) return 'franchise';
  return null;
}

function addTrack(map, url) {
  const abs = absolute(url);
  if (!abs) return;
  const category = categoryOf(abs);
  if (!category) return;
  if (bad.has(abs)) return;
  if (map[category].some((t) => t.url === abs)) return;
  map[category].push({ url: abs, file: filenameOf(abs), category });
}

async function readManifest(url, map) {
  try {
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) return;
    const text = await res.text();
    let json;
    try { json = JSON.parse(text); } catch { return; }
    const list = Array.isArray(json)
      ? json
      : json?.files ?? json?.tracks ?? json?.songs ?? json?.music ?? [];
    if (!Array.isArray(list)) return;
    const base = new URL('.', absolute(url)).href;
    for (const entry of list) {
      const name = typeof entry === 'string'
        ? entry
        : entry?.file ?? entry?.src ?? entry?.url ?? entry?.name;
      if (!name) continue;
      addTrack(map, absolute(name, base));
    }
  } catch { /* a missing manifest is fine */ }
}

async function readDirectory(url, map) {
  try {
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) { failedDirectories.add(url); return; }
    const type = res.headers.get('content-type') ?? '';
    if (!/html|text/i.test(type)) return;
    const html = await res.text();
    if (!/\.mp3/i.test(html)) return;
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const base = absolute(url);
    for (const a of doc.querySelectorAll('a[href]')) {
      const href = a.getAttribute('href');
      if (!href || href.startsWith('?') || href.startsWith('#')) continue;
      const abs = absolute(href, base);
      if (abs && /\.mp3(\?|$)/i.test(new URL(abs).pathname)) addTrack(map, abs);
    }
  } catch { /* directory indexes are optional */ }
}

async function discover() {
  if (discovering) return discovering;
  discovering = (async () => {
    const map = { menu: [], franchise: [] };
    await Promise.all(MANIFEST_URLS.map((u) => readManifest(u, map)));
    await Promise.all(DIRECTORY_URLS.map((u) => readDirectory(u, map)));
    for (const category of ['menu', 'franchise']) {
      serverTracks[category] = map[category];
      bags[category] = [];
    }
    mergeTracks();
    discovered = true;
    // warm the tracks after the app has painted so they never compete with startup
    if (typeof requestIdleCallback === 'function') {
      requestIdleCallback(() => preloadServerTracks(), { timeout: 3000 });
    } else {
      setTimeout(() => preloadServerTracks(), 1200);
    }
  })();
  await discovering;
  discovering = null;
  if (!current) ensurePlaying();
}

/** Warm every menu/franchise track after discovery so playback starts at once. */
function preloadServerTracks() {
  if (!discovered) return;
  for (const category of ['menu', 'franchise']) {
    for (const track of tracks[category]) {
      if (!track || track.imported || preloaded.has(track.url)) continue;
      const el = new Audio();
      el.preload = 'auto';
      el.muted = true;
      el.src = track.url;
      preloaded.set(track.url, el);
      try { el.load(); } catch { /* preload is best-effort */ }
    }
  }
}

export function trackCounts() {
  return { menu: tracks.menu.length, franchise: tracks.franchise.length };
}

/* ============================================================
   MUSIC FROM THE DEVICE (Settings → Load MP3 files)
   ============================================================ */

function openMusicDB() {
  if (musicDbPromise) return musicDbPromise;
  musicDbPromise = new Promise((resolve, reject) => {
    if (!('indexedDB' in globalThis)) { reject(new Error('no-indexeddb')); return; }
    const req = indexedDB.open(MUSIC_DB, 1);
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains(MUSIC_STORE)) {
        db.createObjectStore(MUSIC_STORE, { keyPath: 'name' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return musicDbPromise;
}

async function storeImportedFile(file) {
  const db = await openMusicDB();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(MUSIC_STORE, 'readwrite');
    const req = tx.objectStore(MUSIC_STORE).put({ name: file.name, blob: file });
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

async function allImportedFiles() {
  const db = await openMusicDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(MUSIC_STORE, 'readonly');
    const req = tx.objectStore(MUSIC_STORE).getAll();
    req.onsuccess = () => resolve(req.result ?? []);
    req.onerror = () => reject(req.error);
  });
}

function mergeTracks() {
  for (const category of ['menu', 'franchise']) {
    const map = new Map();
    const names = new Set();
    for (const t of [...serverTracks[category], ...imported[category]]) {
      if (bad.has(t.url)) continue;
      const name = String(t.file ?? '').toLowerCase();
      if (name && names.has(name)) continue;
      if (name) names.add(name);
      map.set(t.url, t);
    }
    tracks[category] = [...map.values()];
    const live = new Set(tracks[category].map((t) => t.url));
    bags[category] = bags[category].filter((t) => live.has(t.url));
  }
}

async function loadImported() {
  if (importedLoaded) return;
  importedLoaded = true;
  try {
    const rows = await allImportedFiles();
    for (const row of rows) {
      if (!row?.blob || !row?.name) continue;
      const category = categoryOf(row.name);
      if (!category) continue;
      if (imported[category].some((t) => t.file === row.name)) continue;
      imported[category].push({
        url: URL.createObjectURL(row.blob),
        file: row.name,
        category,
        imported: true,
      });
    }
  } catch { /* IndexedDB is optional; server/manifest tracks still play */ }
  mergeTracks();
}

/**
 * Take selected MP3 files from the device (Settings → Load MP3 files).
 * The filename prefix decides the pool; nothing is named per track.
 */
export async function addMusicFiles(fileList) {
  const files = Array.from(fileList ?? []);
  let added = 0;
  let ignored = 0;
  const touched = new Set();
  for (const file of files) {
    const name = String(file?.name ?? '');
    const category = categoryOf(name);
    if (!category) { ignored++; continue; }
    const old = imported[category].find((t) => t.file === name);
    if (old) {
      URL.revokeObjectURL(old.url);
      imported[category] = imported[category].filter((t) => t !== old);
      bags[category] = bags[category].filter((t) => t.file !== name);
    }
    try { await storeImportedFile(file); } catch { /* plays this session */ }
    imported[category].push({
      url: URL.createObjectURL(file),
      file: name,
      category,
      imported: true,
    });
    touched.add(category);
    added++;
  }
  if (added) {
    mergeTracks();
    preloadServerTracks();
    for (const category of touched) bags[category] = [];
    if (!current) ensurePlaying();
    else if (categoryTouched(currentCategory, touched) && audio?.paused && !pausedByPage) ensurePlaying();
  }
  return { added, ignored, counts: trackCounts() };
}

function categoryTouched(category, touched) {
  return category && touched.has(category);
}

/* ============================================================
   AUDIO ELEMENT AND FADES
   ============================================================ */

function ensureAudio() {
  if (audio) return audio;
  audio = new Audio();
  audio.preload = 'auto';
  audio.addEventListener('ended', onEnded);
  audio.addEventListener('error', onError);
  audio.addEventListener('timeupdate', onTimeUpdate);
  return audio;
}

function targetBase() {
  return volume / 100;
}

function applyVolume() {
  if (!audio) return;
  audio.volume = Math.max(0, Math.min(1, fadeFactor * targetBase()));
}

function stopFade() {
  if (fadeFrame) cancelAnimationFrame(fadeFrame);
  fadeFrame = 0;
  fadeDone = null;
}

function fadeTo(factor, seconds, done = null) {
  if (!audio) { if (done) done(); return; }
  stopFade();
  fadeFrom = fadeFactor;
  fadeToValue = Math.max(0, Math.min(1, factor));
  fadeStart = performance.now();
  fadeDuration = Math.max(0, seconds * 1000);
  fadeDone = done;
  if (fadeDuration <= 0) {
    fadeFactor = fadeToValue;
    applyVolume();
    const cb = fadeDone;
    fadeDone = null;
    if (cb) cb();
    return;
  }
  fadeFrame = requestAnimationFrame(stepFade);
}

function stepFade(now) {
  fadeFrame = 0;
  const t = Math.max(0, Math.min(1, (now - fadeStart) / fadeDuration));
  fadeFactor = fadeFrom + (fadeToValue - fadeFrom) * t;
  applyVolume();
  if (t < 1) {
    fadeFrame = requestAnimationFrame(stepFade);
  } else {
    const cb = fadeDone;
    fadeDone = null;
    if (cb) cb();
  }
}

/* ============================================================
   ROTATION AND PLAYBACK
   ============================================================ */

function shuffled(list) {
  const out = list.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function nextTrack(category) {
  const available = tracks[category].filter((t) => !bad.has(t.url));
  if (!available.length) return null;
  let bag = bags[category].filter((t) => available.some((a) => a.url === t.url));
  if (!bag.length) {
    bag = shuffled(available);
    const last = lastPlayed[category];
    if (bag.length > 1 && last && bag[bag.length - 1]?.url === last) {
      [bag[0], bag[bag.length - 1]] = [bag[bag.length - 1], bag[0]];
    }
  }
  const track = bag.pop() ?? null;
  bags[category] = bag;
  if (track) lastPlayed[category] = track.url;
  return track;
}

function clearPendingSwitch() {
  if (pauseTimer) clearTimeout(pauseTimer);
  pauseTimer = 0;
}

function playCurrentFromLow() {
  if (!audio || !current) return;
  const track = current;
  fadeFactor = LOW_VOLUME;
  applyVolume();
  const attempt = audio.play();
  if (attempt?.then) {
    attempt.then(() => {
      if (current !== track) return;
      awaitingGesture = false;
      if (!pausedByPage && volume > 0) fadeTo(1, FADE_SECONDS);
    }).catch((err) => {
      if (current !== track) return;
      if (err?.name === 'NotAllowedError' || /not allowed|autoplay|gesture/i.test(String(err?.message ?? ''))) {
        awaitingGesture = true;
        armGestureUnlock();
      } else {
        onError();
      }
    });
  } else {
    fadeTo(1, FADE_SECONDS);
  }
}

function startTrack(track, category) {
  if (!track || !audio) return;
  clearPendingSwitch();
  stopFade();
  audio.pause();
  current = track;
  currentCategory = category;
  fadeFactor = LOW_VOLUME;
  audio.src = track.url;
  try { audio.load(); } catch { /* ignore */ }
  applyVolume();
  playCurrentFromLow();
}

function resumeCurrent() {
  if (!audio || !current || volume === 0 || pausedByPage) return;
  const track = current;
  const attempt = audio.play();
  if (attempt?.then) {
    attempt.then(() => {
      if (current !== track) return;
      awaitingGesture = false;
      if (fadeFactor < 1) fadeTo(1, Math.max(0.5, FADE_SECONDS * (1 - fadeFactor)));
    }).catch(() => {
      if (current !== track) return;
      awaitingGesture = true;
      armGestureUnlock();
    });
  }
}

function resumeForMode() {
  if (!initialized || pausedByPage || volume === 0) return;
  if (!current) { ensurePlaying(); return; }
  if (currentCategory !== mode) { switchToMode(); return; }
  resumeCurrent();
}

function ensurePlaying() {
  if (!initialized || pausedByPage || volume === 0) return;
  if (!discovered || discovering) return;
  const audioEl = ensureAudio();
  if (current) {
    if (currentCategory !== mode) switchToMode();
    else if (audioEl.paused && !mutedByVolume) resumeCurrent();
    return;
  }
  const track = nextTrack(mode);
  if (!track) return;
  startTrack(track, mode);
}

function switchToMode() {
  if (!initialized || pausedByPage) return;
  if (!current) { ensurePlaying(); return; }
  clearPendingSwitch();
  stopFade();
  fadeFactor = current ? audio?.volume / Math.max(targetBase(), 0.001) : 1;
  fadeTo(0, MODE_FADE_SECONDS, () => {
    if (!audio) return;
    audio.pause();
    current = null;
    currentCategory = null;
    ensurePlaying();
  });
}

function onEnded() {
  if (!current) return;
  current = null;
  currentCategory = null;
  if (!pausedByPage && volume > 0) {
    const track = nextTrack(mode);
    if (track) startTrack(track, mode);
  }
}

function onError() {
  if (!current) return;
  bad.add(current.url);
  const category = currentCategory ?? mode;
  current = null;
  currentCategory = null;
  if (!pausedByPage && volume > 0) {
    const track = nextTrack(category);
    if (track) startTrack(track, category);
    else ensurePlaying();
  }
}

function onTimeUpdate() {
  if (!audio || !current || fadeFrame || fadeDone) return;
  if (pausedByPage || volume === 0) return;
  const duration = audio.duration;
  if (!Number.isFinite(duration) || duration <= 0) return;
  const remaining = duration - audio.currentTime;
  if (remaining <= FADE_SECONDS && remaining > 0.05 && fadeFactor > LOW_VOLUME + 0.02) {
    fadeTo(LOW_VOLUME, remaining);
  }
}

/* ============================================================
   AUTOPLAY, MODE AND LIFECYCLE
   ============================================================ */

function armGestureUnlock() {
  if (gestureArmed) return;
  gestureArmed = true;
  const events = ['pointerdown', 'touchstart', 'mousedown', 'keydown'];
  const unlock = () => {
    events.forEach((ev) => window.removeEventListener(ev, unlock, true));
    gestureArmed = false;
    if (!awaitingGesture) return;
    awaitingGesture = false;
    if (!current) ensurePlaying();
    else if (currentCategory !== mode) switchToMode();
    else if (audio && audio.paused && !pausedByPage && volume > 0) {
      playCurrentFromLow();
    }
  };
  events.forEach((ev) => window.addEventListener(ev, unlock, { capture: true, once: true, passive: true }));
}

function onVisibility() {
  if (!audio) return;
  if (document.hidden) {
    pausedByPage = true;
    clearPendingSwitch();
    audio.pause();
  } else {
    pausedByPage = false;
    resumeForMode();
  }
}

function onPageHide() {
  pausedByPage = true;
  clearPendingSwitch();
  if (audio) audio.pause();
}

function onPageShow(event) {
  if (!event.persisted) return;
  pausedByPage = document.hidden;
  if (!pausedByPage) resumeForMode();
}

function bindLifecycle() {
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('pagehide', onPageHide);
  window.addEventListener('pageshow', onPageShow);
  document.addEventListener('freeze', onPageHide);
  document.addEventListener('resume', () => {
    pausedByPage = document.hidden;
    if (!pausedByPage) resumeForMode();
  });
  window.addEventListener('beforeunload', () => {
    clearPendingSwitch();
    stopFade();
    if (audio) {
      audio.pause();
      audio.removeAttribute('src');
      try { audio.load(); } catch { /* ignore */ }
    }
  });
}

/** Called by the router whenever the menu or franchise shell is shown. */
export function syncMusic(nextMode) {
  const target = nextMode === 'franchise' ? 'franchise' : 'menu';
  if (!initialized) {
    mode = target;
    init();
    return;
  }
  if (mode === target && (current || !tracks[target].length)) return;
  mode = target;
  if (pausedByPage || volume === 0) return;
  ensurePlaying();
}

/** Load volume, find tracks and start the menu pool. */
export function initMusic() {
  if (initialized) return;
  initialized = true;
  ensureAudio();
  bindLifecycle();
  if (audio.addEventListener) {
    audio.addEventListener('canplay', () => {
      if (awaitingGesture) armGestureUnlock();
    });
  }
  // pick up newly dropped MP3s when the tab comes back
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && discovered && !discovering) {
      discover().catch(() => {});
    }
  });
  Promise.all([
    loadImported(),
    discover(),
  ]).then(() => {
    if (!current) ensurePlaying();
  }).catch(() => {});
}
