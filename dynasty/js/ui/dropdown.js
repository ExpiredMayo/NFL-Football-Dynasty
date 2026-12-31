/* ============================================================
   dropdown.js — built-in dropdowns (no native select menus)
   ============================================================
   Every <select> in the game is kept as the hidden source of
   truth for value and change events, while this module draws a
   styled button and a scrollable menu that never hands off to
   the iPhone picker.
   ============================================================ */

let active = null;
let observer = null;

function closeDropdown() {
  if (!active) return;
  const { menu, docKey, docReposition, docScroll, btn } = active;
  menu.remove();
  document.removeEventListener('keydown', docKey, true);
  window.removeEventListener('resize', docReposition);
  window.removeEventListener('scroll', docScroll, true);
  if (btn) btn.setAttribute('aria-expanded', 'false');
  active = null;
}

export function closeDropdowns() { closeDropdown(); }

/** The body may be scaled/rotated (phone layout); menus live inside it, so
 *  viewport coordinates from getBoundingClientRect must be mapped back into
 *  the body's own coordinate space before positioning a fixed child. */
function bodyMatrix() {
  const body = document.body;
  if (!body || typeof getComputedStyle !== 'function') return null;
  const cs = getComputedStyle(body);
  let a = 1, b = 0, c = 0, d = 1, e = 0, f = 0;
  const tf = cs.transform;
  if (tf && tf !== 'none') {
    const match = tf.match(/^matrix(3d)?\((.+)\)$/);
    if (match) {
      const n = match[2].split(',').map((v) => parseFloat(v));
      if (match[1]) {
        a = n[0]; b = n[1]; c = n[4]; d = n[5]; e = n[12]; f = n[13];
      } else if (n.length >= 6) {
        [a, b, c, d, e, f] = n;
      }
    }
  }
  const origin = cs.transformOrigin;
  if (origin && origin !== 'none') {
    const parts = origin.split(/\s+/);
    const axis = (val, size) => {
      if (!val) return 0;
      if (val.endsWith('%')) return (parseFloat(val) / 100) * size;
      return parseFloat(val) || 0;
    };
    const ox = axis(parts[0], body.offsetWidth || 0);
    const oy = axis(parts[1] ?? parts[0], body.offsetHeight || 0);
    if (ox || oy) {
      e += ox - (a * ox + c * oy);
      f += oy - (b * ox + d * oy);
    }
  }
  if (!a * d - b * c) return null;
  return { a, b, c, d, e, f };
}

function viewportToLocal(m, x, y) {
  if (!m) return { x, y };
  const dx = x - m.e;
  const dy = y - m.f;
  const det = m.a * m.d - m.b * m.c;
  return {
    x: (m.d * dx - m.c * dy) / det,
    y: (-m.b * dx + m.a * dy) / det,
  };
}

function localBox(m, r) {
  const pts = [
    viewportToLocal(m, r.left, r.top),
    viewportToLocal(m, r.right, r.top),
    viewportToLocal(m, r.right, r.bottom),
    viewportToLocal(m, r.left, r.bottom),
  ];
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  return {
    left: Math.min(...xs), top: Math.min(...ys),
    right: Math.max(...xs), bottom: Math.max(...ys),
  };
}

const px = (n) => `${Math.round(n * 100) / 100}px`;

function optionLabel(opt) {
  return (opt.textContent || opt.label || opt.value || '').trim() || '—';
}

function syncButton(sel, btn, labelEl) {
  const opt = sel.options[sel.selectedIndex] ?? sel.options[0] ?? null;
  labelEl.textContent = opt ? optionLabel(opt) : '—';
  btn.disabled = !!sel.disabled;
}

function openDropdown(sel, btn, labelEl) {
  if (active && active.sel === sel) { closeDropdown(); return; }
  closeDropdown();

  const menu = document.createElement('div');
  menu.className = 'dd-menu';
  menu.setAttribute('role', 'listbox');

  let selectedEl = null;
  const addOption = (opt) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `dd-opt${opt.selected ? ' on' : ''}`;
    b.setAttribute('role', 'option');
    b.setAttribute('aria-selected', opt.selected ? 'true' : 'false');
    b.disabled = !!opt.disabled;
    const text = document.createElement('span');
    text.textContent = optionLabel(opt);
    b.appendChild(text);
    b.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (opt.disabled) return;
      const changed = sel.value !== opt.value;
      sel.value = opt.value;
      syncButton(sel, btn, labelEl);
      closeDropdown();
      if (changed) {
        sel.dispatchEvent(new Event('change', { bubbles: true }));
      } else {
        try { btn.focus({ preventScroll: true }); } catch { btn.focus(); }
      }
    });
    menu.appendChild(b);
    if (opt.selected) selectedEl = b;
  };

  for (const child of sel.children) {
    if (child.tagName === 'OPTGROUP') {
      if (child.label) {
        const g = document.createElement('div');
        g.className = 'dd-group';
        g.textContent = child.label;
        menu.appendChild(g);
      }
      for (const opt of child.children) if (opt.tagName === 'OPTION') addOption(opt);
    } else if (child.tagName === 'OPTION') {
      addOption(child);
    }
  }
  if (!menu.childElementCount) {
    const empty = document.createElement('div');
    empty.className = 'dd-group';
    empty.textContent = 'No options';
    menu.appendChild(empty);
  }

  menu.style.visibility = 'hidden';
  document.body.appendChild(menu);
  menu.classList.add('open');

  const positionMenu = () => {
    const m = bodyMatrix();
    const viewport = {
      left: 0, top: 0,
      right: window.innerWidth || 390,
      bottom: window.innerHeight || 700,
    };
    const btnBox = localBox(m, btn.getBoundingClientRect());
    const view = localBox(m, viewport);
    const width = Math.max(1, Math.min(btnBox.right - btnBox.left, view.right - view.left));
    menu.style.width = px(width);
    const left = Math.max(view.left, Math.min(btnBox.left, view.right - width));
    menu.style.left = px(left);
    const spaceBelow = view.bottom - btnBox.bottom;
    const spaceAbove = btnBox.top - view.top;
    // Open underneath whenever there is any room at all; go above only if none.
    const openBelow = spaceBelow > 0;
    const maxH = Math.max(4, Math.min(openBelow ? spaceBelow : spaceAbove, 600));
    menu.style.maxHeight = px(maxH);
    menu.style.borderRadius = openBelow ? '0 0 12px 12px' : '12px 12px 0 0';
    const mh = menu.offsetHeight;
    menu.style.top = px(openBelow ? btnBox.bottom : Math.max(view.top, btnBox.top - mh));
  };
  positionMenu();
  menu.style.visibility = 'visible';
  if (selectedEl) {
    try { selectedEl.scrollIntoView({ block: 'nearest' }); } catch { /* ignore */ }
  }
  btn.setAttribute('aria-expanded', 'true');

  const docKey = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      closeDropdown();
      try { btn.focus({ preventScroll: true }); } catch { btn.focus(); }
    }
  };
  const docReposition = () => {
    if (active?.sel === sel) positionMenu();
  };
  const docScroll = (e) => {
    // Scrolling inside the menu itself keeps it in place, anchored under the button.
    if (e.target && menu.contains(e.target)) return;
    docReposition();
  };
  document.addEventListener('keydown', docKey, true);
  window.addEventListener('resize', docReposition);
  window.addEventListener('scroll', docScroll, true);
  active = { sel, btn, menu, docKey, docReposition, docScroll };
}

function enhanceOne(sel) {
  if (!sel || sel.dataset.ddReady === '1' || !sel.parentNode) return;
  sel.dataset.ddReady = '1';
  const originalClass = sel.className || '';
  sel.classList.add('dd-native');
  sel.setAttribute('tabindex', '-1');
  sel.setAttribute('aria-hidden', 'true');

  const wrap = document.createElement('div');
  wrap.className = `dd-wrap ${originalClass}`.trim();
  wrap.dataset.ddWrap = '1';
  for (const prop of ['width', 'minWidth', 'maxWidth', 'flex', 'flexGrow', 'flexShrink', 'flexBasis']) {
    if (sel.style && sel.style[prop]) wrap.style[prop] = sel.style[prop];
  }

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'dd-btn';
  btn.setAttribute('aria-haspopup', 'listbox');
  btn.setAttribute('aria-expanded', 'false');
  const aria = sel.getAttribute('aria-label');
  if (aria) btn.setAttribute('aria-label', aria);

  const labelEl = document.createElement('span');
  labelEl.className = 'dd-label';
  const caret = document.createElement('span');
  caret.className = 'dd-caret';
  caret.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';
  btn.append(labelEl, caret);

  sel.parentNode.insertBefore(wrap, sel);
  wrap.appendChild(sel);
  wrap.appendChild(btn);

  const sync = () => syncButton(sel, btn, labelEl);
  sel.addEventListener('change', sync);
  btn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (sel.disabled) return;
    openDropdown(sel, btn, labelEl);
  });
  sync();
}

export function enhanceSelects(root = document) {
  if (!root) return;
  if (root.matches && root.matches('select')) enhanceOne(root);
  if (!root.querySelectorAll) return;
  root.querySelectorAll('select').forEach(enhanceOne);
}

/** Catch selects added by modals or partial redraws. */
export function startDropdownObserver() {
  enhanceSelects(document);
  if (observer || typeof MutationObserver === 'undefined') return;
  observer = new MutationObserver((mutations) => {
    for (const m of mutations) {
      for (const node of m.addedNodes) {
        if (node.nodeType !== 1) continue;
        if (node.tagName === 'SELECT') enhanceOne(node);
        else if (node.querySelectorAll) enhanceSelects(node);
      }
    }
  });
  observer.observe(document.body, { childList: true, subtree: true });
}
