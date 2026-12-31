/* ============================================================
   storage.js — IndexedDB persistence with localStorage fallback
   ============================================================ */

const DB_NAME = 'football_dynasty';
const DB_VERSION = 1;
const STORE = 'saves';
const META = 'meta';

let dbPromise = null;

function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (!('indexedDB' in globalThis)) return reject(new Error('no-indexeddb'));
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' });
      if (!db.objectStoreNames.contains(META)) db.createObjectStore(META, { keyPath: 'key' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('blocked'));
  });
  return dbPromise;
}

async function tx(storeName, mode, fn) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const t = db.transaction(storeName, mode);
    const store = t.objectStore(storeName);
    let result;
    try { result = fn(store); } catch (e) { reject(e); return; }
    t.oncomplete = () => resolve(result?.result ?? result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}

/* ---------------- public API ---------------- */

export async function saveGame(save) {
  const payload = {
    id: save.id,
    name: (save.teams?.[save.playerTeamId]?.fullName) || 'Franchise',
    updatedAt: Date.now(),
    seasonYear: save.seasonYear,
    week: save.week,
    phase: save.phase,
    teamId: save.playerTeamId,
    data: save,
  };
  try {
    await tx(STORE, 'readwrite', (s) => s.put(payload));
    localStorage.removeItem(`fd_${save.id}`); // clear any fallback copy
    await setMeta('lastSaveId', save.id);
    return { ok: true, mode: 'idb' };
  } catch (err) {
    // fallback to localStorage / in-memory
    try {
      localStorage.setItem(`fd_${save.id}`, JSON.stringify(payload));
      await setMeta('lastSaveId', save.id);
      return { ok: true, mode: 'local' };
    } catch (e2) {
      memoryStore.set(save.id, payload);
      return { ok: true, mode: 'memory' };
    }
  }
}

const memoryStore = new Map();

export async function listSaves() {
  let out = [];
  try {
    const db = await openDB();
    out = await new Promise((resolve, reject) => {
      const t = db.transaction(STORE, 'readonly');
      const req = t.objectStore(STORE).getAll();
      req.onsuccess = () => resolve(req.result ?? []);
      req.onerror = () => reject(req.error);
    });
  } catch { /* fall through */ }
  // merge localstorage saves. Only real saves: other keys that start with
  // fd_ (the Retro Bowl hand-off, for one) are not franchises.
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('fd_')) {
        try {
          const obj = JSON.parse(localStorage.getItem(k));
          if (!obj || typeof obj !== 'object' || !obj.id || !obj.data) continue;
          if (!out.some((o) => o.id === obj.id)) out.push(obj);
        } catch { /* skip */ }
      }
    }
  } catch { /* ignore */ }
  for (const v of memoryStore.values()) {
    if (!v || !v.id || !v.data) continue;
    if (!out.some((o) => o.id === v.id)) out.push(v);
  }
  return out
    .filter((s) => s && s.id && s.data)
    .sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))
    .map((s) => ({
      id: s.id, name: s.name, updatedAt: s.updatedAt, seasonYear: s.seasonYear,
      week: s.week, phase: s.phase, teamId: s.teamId,
      teamName: s.data?.teams?.[s.teamId]?.fullName ?? s.name,
      record: s.data?.teams?.[s.teamId]
        ? `${s.data.teams[s.teamId].record.w}-${s.data.teams[s.teamId].record.l}`
        : '0-0',
      colors: s.data?.teams?.[s.teamId]?.colors ?? null,
      logo: s.data?.teams?.[s.teamId]?.logo ?? 'shield',
      abbr: s.teamId,
    }));
}

export async function loadGame(id) {
  try {
    const db = await openDB();
    const rec = await new Promise((resolve, reject) => {
      const t = db.transaction(STORE, 'readonly');
      const req = t.objectStore(STORE).get(id);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    if (rec?.data) return rec.data;
  } catch { /* fall through */ }
  try {
    const raw = localStorage.getItem(`fd_${id}`);
    if (raw) return JSON.parse(raw).data;
  } catch { /* ignore */ }
  const mem = memoryStore.get(id);
  return mem?.data ?? null;
}

export async function deleteSave(id) {
  try {
    const db = await openDB();
    await new Promise((resolve, reject) => {
      const t = db.transaction(STORE, 'readwrite');
      const req = t.objectStore(STORE).delete(id);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch { /* ignore */ }
  try { localStorage.removeItem(`fd_${id}`); } catch { /* ignore */ }
  memoryStore.delete(id);
  return true;
}

async function setMeta(key, value) {
  try {
    const db = await openDB();
    await new Promise((resolve, reject) => {
      const t = db.transaction(META, 'readwrite');
      const req = t.objectStore(META).put({ key, value });
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch { /* ignore */ }
}

export async function getMeta(key) {
  try {
    const db = await openDB();
    return await new Promise((resolve, reject) => {
      const t = db.transaction(META, 'readonly');
      const req = t.objectStore(META).get(key);
      req.onsuccess = () => resolve(req.result?.value);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function lastSaveId() {
  return getMeta('lastSaveId');
}

/* ---------------- export / import ---------------- */

export function exportSave(save) {
  const blob = new Blob([JSON.stringify(save)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `football-dynasty-${save.playerTeamId}-${save.seasonYear}-wk${save.week}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1200);
}

export function importSaveFile(file) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => {
      try {
        const obj = JSON.parse(fr.result);
        if (!obj || !obj.teams || !obj.playerTeamId) throw new Error('Not a Football Dynasty save');
        resolve(obj);
      } catch (e) { reject(e); }
    };
    fr.onerror = () => reject(fr.error);
    fr.readAsText(file);
  });
}
