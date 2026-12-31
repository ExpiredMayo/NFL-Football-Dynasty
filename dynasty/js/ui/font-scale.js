/* ============================================================
   font-scale.js — interface scale (Small / Normal / Large / Extra Large)
   ============================================================
   Copies every stylesheet's font-size declarations into one
   override sheet, scaled by the chosen preset, and scales inline
   font sizes as elements are added to the page. The cascade keeps
   the same order and specificity, so responsive and per-screen
   rules still win as they did before.

   Normal is the original look (1.1x with a half-pixel floor).
   Small uses the stylesheets as written, while Large and Extra
   Large scale everything up for bigger screens or tired eyes.
   ============================================================ */

export const UI_SCALES = {
  small:  { id: 'small',  label: 'Small',       factor: 1.0,  extra: 0 },
  normal: { id: 'normal', label: 'Normal',      factor: 1.1,  extra: 0.5 },
  large:  { id: 'large',  label: 'Large',       factor: 1.22, extra: 1 },
  xlarge: { id: 'xlarge', label: 'Extra Large', factor: 1.36, extra: 1.5 },
};

const STORAGE_KEY = 'fd_ui_scale';
const inlineOrigins = new WeakMap();
let currentId = 'normal';
let sheetEl = null;

function readStoredScale() {
  try {
    const v = window.localStorage?.getItem(STORAGE_KEY);
    if (v && UI_SCALES[v]) return v;
  } catch { /* storage can be blocked */ }
  return 'normal';
}

function currentPreset() {
  return UI_SCALES[currentId] ?? UI_SCALES.normal;
}

function boostSize(value) {
  if (typeof value !== 'string') return null;
  const m = value.match(/(-?\d*\.?\d+)px\b/);
  if (!m) return null;
  const n = Number(m[1]);
  if (!Number.isFinite(n) || n <= 0) return null;
  const { factor, extra } = currentPreset();
  if (factor === 1 && extra === 0) return value;
  const next = Math.max(n * factor, n + extra);
  const rounded = Math.round(next * 10) / 10;
  return value.replace(m[0], `${rounded}px`);
}

function groupHeader(rule) {
  if (rule.media && rule.media.mediaText) return `@media ${rule.media.mediaText}`;
  if (rule.conditionText) {
    const name = rule.constructor?.name ?? '';
    if (name.includes('Supports')) return `@supports ${rule.conditionText}`;
    if (name.includes('Container')) return `@container ${rule.conditionText}`;
  }
  if (rule.name && rule.cssRules) return `@layer ${rule.name}`;
  const text = rule.cssText || '';
  const brace = text.indexOf('{');
  return brace > 0 ? text.slice(0, brace).trim() : '';
}

function collectRules(rules, out) {
  for (const rule of Array.from(rules ?? [])) {
    try {
      if (rule.type === 1) {
        const size = rule.style.getPropertyValue('font-size');
        if (!size) continue;
        const bigger = boostSize(size);
        if (!bigger || bigger === size) continue;
        const important = rule.style.getPropertyPriority('font-size') === 'important' ? ' !important' : '';
        out.push(`${rule.selectorText} { font-size: ${bigger}${important}; }`);
      } else if (rule.cssRules && rule.cssRules.length) {
        const header = groupHeader(rule);
        if (!header) continue;
        const inner = [];
        collectRules(rule.cssRules, inner);
        if (inner.length) out.push(`${header} {\n${inner.join('\n')}\n}`);
      }
    } catch { /* ignore rules that cannot be read */ }
  }
}

function buildOverrideSheet() {
  if (!document.head) return;
  const out = [];
  for (const sheet of Array.from(document.styleSheets)) {
    if (!sheet || (sheetEl && sheet === sheetEl.sheet)) continue;
    let rules = null;
    try { rules = sheet.cssRules; } catch { continue; }
    if (!rules || !rules.length) continue;
    collectRules(rules, out);
  }
  if (!sheetEl) {
    sheetEl = document.createElement('style');
    sheetEl.id = 'fd-font-scale';
    document.head.appendChild(sheetEl);
  }
  sheetEl.textContent = out.join('\n');
}

function scaleInline(element) {
  if (!element || element.nodeType !== 1) return;
  let origin = inlineOrigins.get(element);
  if (!origin) {
    origin = { fontSize: null, svgSize: null };
    inlineOrigins.set(element, origin);
  }
  try {
    if (element.style && element.style.fontSize) {
      if (origin.fontSize == null) origin.fontSize = element.style.fontSize;
      const bigger = boostSize(origin.fontSize);
      if (bigger) element.style.fontSize = bigger;
    }
    if (element.tagName && /^(text|tspan)$/i.test(element.tagName)) {
      const attr = element.getAttribute('font-size');
      if (attr && /^\d*\.?\d+$/.test(attr.trim())) {
        if (origin.svgSize == null) origin.svgSize = attr.trim();
        const bigger = boostSize(`${origin.svgSize}px`);
        if (bigger) element.setAttribute('font-size', bigger.replace(/px$/, ''));
      }
    }
  } catch { /* ignore elements with read-only styles */ }
  for (let child = element.firstElementChild; child; child = child.nextElementSibling) {
    scaleInline(child);
  }
}

export function getUiScale() {
  return currentId;
}

export function setUiScale(id) {
  const next = UI_SCALES[id] ? id : 'normal';
  currentId = next;
  try { window.localStorage?.setItem(STORAGE_KEY, next); } catch { /* ignore */ }
  document.documentElement.dataset.uiScale = next;
  buildOverrideSheet();
  if (document.body) scaleInline(document.body);
  return currentId;
}

export function initFontScale() {
  currentId = readStoredScale();
  document.documentElement.dataset.uiScale = currentId;
  const run = () => {
    buildOverrideSheet();
    if (document.body) scaleInline(document.body);
  };
  run();
  if (document.readyState !== 'complete') {
    document.addEventListener('DOMContentLoaded', run, { once: true });
    window.addEventListener('load', run, { once: true });
  }
  if (document.body && typeof MutationObserver === 'function') {
    const observer = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        for (const node of mutation.addedNodes) {
          if (node.nodeType === 1) scaleInline(node);
        }
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }
}
