/* ============================================================
   faces.js — illustrated portraits for generated players
   ============================================================
   Players created by the league have no photograph of their own.
   They wear one of the three faces in assets/generated_player_face,
   chosen the same way every time from who they are, with the blank
   white jersey repainted in the colours of the club they play for:
   the jersey takes the primary colour and the collar and trim the
   secondary. Each face and colourway is painted once and kept.
   ============================================================ */

import { hash01 } from '../core/util.js';

const FACE_FILES = [
  'BC87597D-032D-43DF-8A46-163C3012467C.PNG',
  '1ECA4AC2-8710-44F4-B0C1-E1F1E62298AA.PNG',
  '3CB11429-4E2E-4BE9-BF3A-F0ADB4DC522B.PNG',
];
const SIZE = 144;

const FACES = FACE_FILES.map((file) => ({
  url: new URL(`../../assets/generated_player_face/${file}`, import.meta.url).href,
  image: null,
  failed: false,
}));

const tinted = new Map();
let readyHook = null;
let announced = false;
let loading = false;

function announceReady() {
  if (announced) return;
  if (!FACES.every((face) => face.image || face.failed)) return;
  if (FACES.every((face) => face.failed)) return;
  announced = true;
  const hook = readyHook;
  readyHook = null;
  if (typeof hook === 'function') {
    try { hook(); } catch (e) { /* ignore */ }
  }
}

/** Start loading the portraits. Calls `onReady` if they arrive after the first paint. */
export function initFaces(onReady) {
  if (typeof onReady === 'function' && !announced) readyHook = onReady;
  if (loading || typeof Image === 'undefined') return;
  loading = true;
  for (const face of FACES) {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => { face.image = img; announceReady(); };
    img.onerror = () => { face.failed = true; announceReady(); };
    img.src = face.url;
  }
}

/** Which portrait a player wears — the same one on every screen. */
export function faceIndexFor(player) {
  const key = `${player?.id ?? ''}|${player?.firstName ?? ''}|${player?.lastName ?? ''}`;
  return Math.floor(hash01(key) * FACES.length) % FACES.length;
}

function parseHex(value, fallback) {
  const s = String(value ?? '').trim().replace('#', '');
  if (s.length === 3) return parseHex(s[0] + s[0] + s[1] + s[1] + s[2] + s[2], fallback);
  if (!/^[0-9a-f]{6}$/i.test(s)) return parseHex(fallback, '#1e293b');
  return [0, 2, 4].map((i) => parseInt(s.slice(i, i + 2), 16));
}

function clampByte(value) {
  return Math.max(0, Math.min(255, Math.round(value)));
}

/** Paint the blank white kit in a club's colours. */
function paintFace(image, primary, secondary) {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = SIZE;
    canvas.height = SIZE;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(image, 0, 0, SIZE, SIZE);
    const pixels = ctx.getImageData(0, 0, SIZE, SIZE);
    const data = pixels.data;
    const p = parseHex(primary, '#1e293b');
    const s = parseHex(secondary, '#94a3b8');
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 8) continue;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      // Only the white and grey kit: skin and hair carry colour or are dark.
      if (max - min > 28 || max < 150) continue;
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      let nr;
      let ng;
      let nb;
      if (lum >= 228) {
        // the body of the jersey
        const k = Math.min(1, 0.94 + ((lum - 228) / 24) * 0.06);
        nr = p[0] * k;
        ng = p[1] * k;
        nb = p[2] * k;
      } else if (lum >= 196) {
        // folds and shading: a darker shade of the jersey colour
        const k = 0.74 + ((lum - 196) / 32) * 0.2;
        nr = p[0] * k;
        ng = p[1] * k;
        nb = p[2] * k;
      } else {
        // the collar and its trim take the second colour
        const k = 0.78 + ((lum - 150) / 46) * 0.22;
        nr = s[0] * k;
        ng = s[1] * k;
        nb = s[2] * k;
      }
      data[i] = clampByte(nr);
      data[i + 1] = clampByte(ng);
      data[i + 2] = clampByte(nb);
    }
    ctx.putImageData(pixels, 0, 0);
    return canvas.toDataURL('image/png');
  } catch (e) {
    return null;
  }
}

/**
 * The club-coloured generated portrait for a player, or null while the
 * illustrations are still loading (the avatar keeps its initials then).
 */
export function generatedFace(player, team) {
  if (!player) return null;
  const index = faceIndexFor(player);
  const face = FACES[index];
  if (!face || !face.image) return null;
  const primary = team?.colors?.primary ?? '#1e293b';
  const secondary = team?.colors?.secondary ?? '#94a3b8';
  const key = `${index}|${primary}|${secondary}`.toLowerCase();
  if (tinted.has(key)) return tinted.get(key);
  const url = paintFace(face.image, primary, secondary);
  if (url) tinted.set(key, url);
  return url;
}

initFaces();
