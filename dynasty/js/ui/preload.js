/* ============================================================
   preload.js — warm the image cache after first paint
   ============================================================ */

import { STADIUM_PHOTOS } from '../data/teams.js';
import { CUSTOM_TEAM_PRESETS } from '../data/customTeams.js';
import { fastHeadshot } from './widgets.js';

const CACHE_NAME = 'fd-images-v1';

const LOGO_CODES = [
  'ARI', 'ATL', 'BAL', 'BUF', 'CAR', 'CHI', 'CIN', 'CLE', 'DAL', 'DEN', 'DET', 'GB',
  'HOU', 'IND', 'JAX', 'KC', 'LA', 'LAC', 'LV', 'MIA', 'MIN', 'NE', 'NO', 'NYG',
  'NYJ', 'PHI', 'PIT', 'SEA', 'SF', 'TB', 'TEN', 'WAS',
];

function slowNetwork() {
  const c = navigator.connection;
  if (c?.saveData) return true;
  return /^(slow-)?2g$/.test(String(c?.effectiveType ?? ''));
}

async function cacheOne(url) {
  if (!('caches' in window)) return;
  try {
    const abs = new URL(url, location.href).href;
    const cache = await caches.open(CACHE_NAME);
    if (await cache.match(abs)) return;
    const same = new URL(abs).origin === location.origin;
    const res = await fetch(abs, same
      ? { cache: 'force-cache' }
      : { mode: 'no-cors', cache: 'force-cache' });
    if (!res || !(res.ok || res.type === 'opaque')) return;
    // image elements fetch in no-cors mode; store under a matching key
    await cache.put(new Request(abs, { mode: 'no-cors' }), res);
  } catch (e) { /* ignore */ }
}

async function pool(urls, limit) {
  let i = 0;
  async function worker() {
    while (i < urls.length) await cacheOne(urls[i++]);
  }
  const n = Math.min(limit, urls.length);
  await Promise.all(Array.from({ length: n }, () => worker()));
}

/** Cache every club logo, stadium photo and preset emblem in the background. */
export async function warmImageCache() {
  if (slowNetwork()) return;
  const urls = [
    ...LOGO_CODES.map((abbr) => `assets/logos/${abbr}.png`),
    ...Object.values(STADIUM_PHOTOS),
    ...CUSTOM_TEAM_PRESETS.map((p) => p.logo).filter((l) => /^assets\//.test(l)),
  ];
  await pool([...new Set(urls)], 3);
}

/** Cache the user's roster portraits so the roster opens instantly. */
export async function warmRosterHeadshots(team) {
  if (!team?.roster?.length || slowNetwork()) return;
  const urls = [...new Set(team.roster
    .map((p) => p?.headshot)
    .filter(Boolean)
    .map((u) => fastHeadshot(u, 128)))];
  if (!urls.length) return;
  await pool(urls, 2);
}
