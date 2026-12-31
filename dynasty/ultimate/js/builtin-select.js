/*
 * builtin-select.js — built-in dropdowns for Retro Bowl Ultimate
 *
 * Replaces every native <select> (including ones added later by debug
 * panels) with a styled button and scrollable menu, so the iPhone's
 * native picker menu never opens. The original select stays in the DOM
 * hidden, holds the value, and receives a change event when an option
 * is chosen.
 */
(function (root) {
  'use strict';
  if (!root || !root.document || root.__rbcBuiltinSelect) return;
  root.__rbcBuiltinSelect = true;
  var doc = root.document;
  var active = null;
  var observer = null;

  function installStyle() {
    if (doc.getElementById('rbc-builtin-select-style')) return;
    var style = doc.createElement('style');
    style.id = 'rbc-builtin-select-style';
    style.textContent =
      'select.bu-dd-native{display:none!important}' +
      '.bu-dd-wrap{position:relative;display:inline-block;width:100%;vertical-align:middle}' +
      '.bu-dd-btn{display:flex;align-items:center;justify-content:space-between;gap:8px;' +
      'width:100%;min-height:30px;padding:7px 10px;box-sizing:border-box;' +
      'border-radius:8px;border:1px solid rgba(255,255,255,.32);' +
      'background:#101b30;color:#fff;font:inherit;font-size:13px;text-align:left;' +
      'cursor:pointer;-webkit-appearance:none;appearance:none}' +
      '.bu-dd-btn:disabled{opacity:.45}' +
      '.bu-dd-label{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
      '.bu-dd-caret{flex:0 0 auto;font-size:10px;opacity:.8}' +
      '.bu-dd-menu{position:fixed;z-index:2147483000;box-sizing:border-box;display:none;' +
      'overflow-y:auto;-webkit-overflow-scrolling:touch;touch-action:pan-y;' +
      'padding:5px;border-radius:10px;border:1px solid rgba(255,255,255,.32);' +
      'background:#101b30;color:#fff;box-shadow:0 16px 44px rgba(0,0,0,.6)}' +
      '.bu-dd-menu.open{display:block}' +
      '.bu-dd-opt{display:flex;align-items:center;justify-content:space-between;gap:8px;' +
      'width:100%;padding:8px 10px;border:0;border-radius:6px;background:transparent;' +
      'color:#dbe6ff;font:inherit;font-size:12.5px;text-align:left;cursor:pointer}' +
      '.bu-dd-opt:hover,.bu-dd-opt.on{background:rgba(255,255,255,.12);color:#fff}' +
      '.bu-dd-opt.on::after{content:\'\\2713\';font-size:10px;flex:0 0 auto}' +
      '.bu-dd-opt:disabled{opacity:.4}' +
      '.bu-dd-group{padding:6px 9px 3px;font-size:9px;font-weight:700;letter-spacing:.08em;' +
      'text-transform:uppercase;color:#9fb3d6}';
    (doc.head || doc.documentElement).appendChild(style);
  }

  function optionLabel(opt) {
    var t = (opt.textContent || opt.label || opt.value || '').trim();
    return t || '\u2014';
  }

  function syncButton(sel, btn, labelEl) {
    var opt = sel.options[sel.selectedIndex] || sel.options[0] || null;
    labelEl.textContent = opt ? optionLabel(opt) : '\u2014';
    btn.disabled = !!sel.disabled;
  }

  function closeMenu() {
    if (!active) return;
    var a = active;
    active = null;
    if (a.menu.parentNode) a.menu.parentNode.removeChild(a.menu);
    doc.removeEventListener('keydown', a.docKey, true);
    root.removeEventListener('resize', a.docReposition);
    root.removeEventListener('scroll', a.docScroll, true);
    if (a.btn) a.btn.setAttribute('aria-expanded', 'false');
  }

  function openMenu(sel, btn, labelEl) {
    if (active && active.sel === sel) { closeMenu(); return; }
    closeMenu();

    var menu = doc.createElement('div');
    menu.className = 'bu-dd-menu';
    menu.setAttribute('role', 'listbox');
    var selectedEl = null;

    function addOption(opt) {
      var b = doc.createElement('button');
      b.type = 'button';
      b.className = 'bu-dd-opt' + (opt.selected ? ' on' : '');
      b.setAttribute('role', 'option');
      b.setAttribute('aria-selected', opt.selected ? 'true' : 'false');
      b.disabled = !!opt.disabled;
      var text = doc.createElement('span');
      text.textContent = optionLabel(opt);
      b.appendChild(text);
      b.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        if (opt.disabled) return;
        var changed = sel.value !== opt.value;
        sel.value = opt.value;
        syncButton(sel, btn, labelEl);
        closeMenu();
        if (changed) {
          sel.dispatchEvent(new Event('change', { bubbles: true }));
        } else {
          try { btn.focus({ preventScroll: true }); } catch (_) { btn.focus(); }
        }
      });
      menu.appendChild(b);
      if (opt.selected) selectedEl = b;
    }

    var children = sel.children;
    for (var i = 0; i < children.length; i++) {
      var child = children[i];
      if (child.tagName === 'OPTGROUP') {
        if (child.label) {
          var g = doc.createElement('div');
          g.className = 'bu-dd-group';
          g.textContent = child.label;
          menu.appendChild(g);
        }
        for (var j = 0; j < child.children.length; j++) {
          if (child.children[j].tagName === 'OPTION') addOption(child.children[j]);
        }
      } else if (child.tagName === 'OPTION') {
        addOption(child);
      }
    }
    if (!menu.childElementCount) {
      var empty = doc.createElement('div');
      empty.className = 'bu-dd-group';
      empty.textContent = 'No options';
      menu.appendChild(empty);
    }

    menu.style.visibility = 'hidden';
    doc.body.appendChild(menu);
    menu.classList.add('open');

    var positionMenu = function () {
      var r = btn.getBoundingClientRect();
      var vw = root.innerWidth || 390;
      var vh = root.innerHeight || 700;
      var width = Math.min(r.width || 176, Math.max(120, vw - 4));
      menu.style.width = Math.round(width) + 'px';
      var left = Math.max(0, Math.min(r.left, Math.max(0, vw - width)));
      menu.style.left = Math.round(left) + 'px';
      var spaceBelow = Math.max(0, vh - r.bottom);
      var spaceAbove = Math.max(0, r.top);
      var openBelow = spaceBelow > 0;
      var maxH = Math.max(4, Math.min((openBelow ? spaceBelow : spaceAbove), 460));
      menu.style.maxHeight = maxH + 'px';
      menu.style.borderRadius = openBelow ? '0 0 10px 10px' : '10px 10px 0 0';
      var mh = menu.offsetHeight;
      menu.style.top = Math.round(openBelow ? r.bottom : Math.max(0, r.top - mh)) + 'px';
    };
    positionMenu();
    menu.style.visibility = 'visible';
    if (selectedEl) {
      try { selectedEl.scrollIntoView({ block: 'nearest' }); } catch (_) {}
    }
    btn.setAttribute('aria-expanded', 'true');

    var docKey = function (e) {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeMenu();
        try { btn.focus({ preventScroll: true }); } catch (_) { btn.focus(); }
      }
    };
    var docReposition = function () {
      if (active && active.sel === sel) positionMenu();
    };
    var docScroll = function (e) {
      if (e.target && menu.contains(e.target)) return;
      docReposition();
    };
    doc.addEventListener('keydown', docKey, true);
    root.addEventListener('resize', docReposition);
    root.addEventListener('scroll', docScroll, true);
    active = { sel: sel, btn: btn, menu: menu, docKey: docKey, docReposition: docReposition, docScroll: docScroll };
  }

  function enhanceOne(sel) {
    if (!sel || sel.dataset.buDdReady === '1' || !sel.parentNode) return;
    sel.dataset.buDdReady = '1';
    installStyle();
    sel.classList.add('bu-dd-native');
    sel.setAttribute('tabindex', '-1');
    sel.setAttribute('aria-hidden', 'true');

    var wrap = doc.createElement('div');
    wrap.className = 'bu-dd-wrap';
    if (sel.style && sel.style.width) wrap.style.width = sel.style.width;
    if (sel.style && sel.style.minWidth) wrap.style.minWidth = sel.style.minWidth;
    if (sel.style && sel.style.maxWidth) wrap.style.maxWidth = sel.style.maxWidth;

    var btn = doc.createElement('button');
    btn.type = 'button';
    btn.className = 'bu-dd-btn';
    btn.setAttribute('aria-haspopup', 'listbox');
    btn.setAttribute('aria-expanded', 'false');
    var aria = sel.getAttribute('aria-label');
    if (aria) btn.setAttribute('aria-label', aria);

    var labelEl = doc.createElement('span');
    labelEl.className = 'bu-dd-label';
    var caret = doc.createElement('span');
    caret.className = 'bu-dd-caret';
    caret.textContent = '\u25BE';
    btn.appendChild(labelEl);
    btn.appendChild(caret);

    sel.parentNode.insertBefore(wrap, sel);
    wrap.appendChild(sel);
    wrap.appendChild(btn);

    sel.addEventListener('change', function () { syncButton(sel, btn, labelEl); });
    btn.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      syncButton(sel, btn, labelEl);
      if (sel.disabled) return;
      openMenu(sel, btn, labelEl);
    });
    syncButton(sel, btn, labelEl);
  }

  function enhanceAll(base) {
    if (!base) return;
    if (base.tagName === 'SELECT') enhanceOne(base);
    if (!base.querySelectorAll) return;
    var list = base.querySelectorAll('select');
    for (var i = 0; i < list.length; i++) enhanceOne(list[i]);
  }

  function start() {
    enhanceAll(doc);
    if (observer || typeof MutationObserver === 'undefined') return;
    observer = new MutationObserver(function (mutations) {
      for (var i = 0; i < mutations.length; i++) {
        var added = mutations[i].addedNodes;
        for (var j = 0; j < added.length; j++) {
          var node = added[j];
          if (node.nodeType !== 1) continue;
          if (node.tagName === 'SELECT') enhanceOne(node);
          else enhanceAll(node);
        }
      }
    });
    observer.observe(doc.body, { childList: true, subtree: true });
  }

  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', start);
  else start();
})(typeof window !== 'undefined' ? window : null);
