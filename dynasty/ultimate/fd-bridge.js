/* ============================================================
   fd-bridge.js — Football Dynasty <-> Retro Bowl Ultimate
   ============================================================
   Loaded last by dynasty/ultimate/index.html. Active only when the
   game is opened in the franchise's layer (an embedded frame or ?fd=1).

   What it does:
     - hides Ultimate's boot, HTML home and picker screens
     - reads the franchise matchup from localStorage (fd_rb_setup)
     - overlays the franchise's starters (name, number, skills) onto
       Ultimate's Pro Exhibition lineups for both clubs
     - starts that Pro Exhibition match straight at kickoff, with the
       franchise's quarter length and the user on the right side
     - at full time hands the score and the user's player statistics
       back to the franchise as fd-rb-result, then the franchise closes
       this frame so Ultimate's own post-game screens never flash
   ============================================================ */
(function () {
  'use strict';

  var params = null;
  try { params = new URLSearchParams(window.location.search); } catch (e) {}
  var embedded = false;
  try { embedded = !!(window.parent && window.parent !== window); } catch (e) {}

  /* ---------- hide the star markers above players on the field ----------
     Ultimate draws a little star above rostered/featured players during the
     match (native player draw plus kickoff/punt mods). Mask the player's map
     and star flags for the duration of the draw so no overhead stars show,
     then put everything back for gameplay and statistics. */
  function installNoStars() {
    if (window.__fdNoStars) return true;
    var objects = window.JSON_game && window.JSON_game.GMObjects;
    if (!Array.isArray(objects)) return false;
    var player = objects.find(function (o) { return o && o.pName === 'obj_player'; });
    var eventFn = player && typeof player.DrawEvent === 'function' ? player.DrawEvent : null;
    var rootFn = null;
    try {
      if (typeof window.gml_Object_obj_player_Draw_0 === 'function') rootFn = window.gml_Object_obj_player_Draw_0;
    } catch (e) {}
    if (!eventFn && !rootFn) return false;
    var wrappers = new Map();
    function wrap(inner) {
      if (wrappers.has(inner)) return wrappers.get(inner);
      var wrapped = function (p) {
        if (!p || typeof p !== 'object') return inner.apply(this, arguments);
        var saved = {
          map: p.gmlpmap,
          kick: p.rbKickoffRosterStar,
          cpu: p.rbCpuRosterStar,
          def: p.rbDefensiveRosterStar,
          pr: p.rbPuntRole,
          prs: p.rbPuntRosterStar,
          prc: p.rbPuntCpuMarker,
        };
        try {
          p.gmlpmap = 0;
          p.rbKickoffRosterStar = false;
          p.rbCpuRosterStar = false;
          p.rbDefensiveRosterStar = false;
          p.rbPuntRole = null;
          p.rbPuntRosterStar = false;
          p.rbPuntCpuMarker = false;
          return inner.apply(this, arguments);
        } finally {
          p.gmlpmap = saved.map;
          p.rbKickoffRosterStar = saved.kick;
          p.rbCpuRosterStar = saved.cpu;
          p.rbDefensiveRosterStar = saved.def;
          p.rbPuntRole = saved.pr;
          p.rbPuntRosterStar = saved.prs;
          p.rbPuntCpuMarker = saved.prc;
        }
      };
      wrapped.__fdNoStars = true;
      wrappers.set(inner, wrapped);
      return wrapped;
    }
    var wrappedEvent = eventFn ? wrap(eventFn) : null;
    var wrappedRoot = rootFn ? (rootFn === eventFn ? wrappedEvent : wrap(rootFn)) : null;
    try {
      objects.forEach(function (o) {
        if (!o) return;
        if (o.DrawEvent === eventFn && wrappedEvent) o.DrawEvent = wrappedEvent;
        else if (o.DrawEvent === rootFn && wrappedRoot) o.DrawEvent = wrappedRoot;
      });
      if (wrappedRoot) window.gml_Object_obj_player_Draw_0 = wrappedRoot;
      window.__fdNoStars = true;
    } catch (e) { return false; }
    return true;
  }
  /* ---------- player initials behind the players on the field ----------
     A best-effort overlay for Ultimate: before the native player draw runs,
     paint a small two-letter monogram at the player's field position using
     the dynasty name (fd_fname / fd_lname, or the roster map's own names).
     Every draw call is guarded so a missing renderer simply skips it. */
  function installPlayerInitials() {
    if (window.__fdInitials) return true;
    var objects = window.JSON_game && window.JSON_game.GMObjects;
    if (!Array.isArray(objects)) return false;
    var player = objects.find(function (o) { return o && o.pName === 'obj_player'; });
    var eventFn = player && typeof player.DrawEvent === 'function' ? player.DrawEvent : null;
    var rootFn = null;
    try {
      if (typeof window.gml_Object_obj_player_Draw_0 === 'function') rootFn = window.gml_Object_obj_player_Draw_0;
    } catch (e) {}
    if (!eventFn && !rootFn) return false;
    var wrap = function (inner) {
      var wrapped = function (p) {
        if (!p || typeof p !== 'object') return inner.apply(this, arguments);
        try { drawInitialsForPlayer(p); } catch (e) {}
        return inner.apply(this, arguments);
      };
      wrapped.__fdInitialsWrapped = true;
      return wrapped;
    };
    var wrappedEvent = eventFn ? wrap(eventFn) : null;
    var wrappedRoot = rootFn ? (rootFn === eventFn ? wrappedEvent : wrap(rootFn)) : null;
    function drawInitialsForPlayer(p) {
      if (p.gmldead) return;
      var letters = '';
      try {
        var f = String(p.fd_fname || '').trim();
        var l = String(p.fd_lname || '').trim();
        var map = p.gmlpmap;
        if ((!f && !l) && map && map !== -4 && typeof window.ds_map_find_value === 'function') {
          f = String(window.ds_map_find_value(map, 'fd_fname') || window.ds_map_find_value(map, 'fname') || '').trim();
          l = String(window.ds_map_find_value(map, 'fd_lname') || window.ds_map_find_value(map, 'lname') || '').trim();
        }
        if (!f && !l) return;
        letters = ((f.charAt(0) || '') + (l.charAt(0) || '')).toUpperCase();
      } catch (e) { return; }
      if (!letters || letters.length < 1) return;
      var x = Number(p.x);
      var y = Number(p.y) - Number(p.gmlz || 0);
      if (!Number.isFinite(x) || !Number.isFinite(y)) return;
      var g = window.global || {};
      if (typeof window.draw_text_transformed !== 'function') return;
      var prev = {
        font: typeof window.draw_get_font === 'function' ? window.draw_get_font() : null,
        color: typeof window.draw_get_color === 'function' ? window.draw_get_color() : null,
        halign: typeof window.draw_get_halign === 'function' ? window.draw_get_halign() : null,
        valign: typeof window.draw_get_valign === 'function' ? window.draw_get_valign() : null,
        alpha: typeof window.draw_get_alpha === 'function' ? window.draw_get_alpha() : null,
      };
      try {
        if (g.gmlfnt_small_flex != null && typeof window.draw_set_font === 'function') window.draw_set_font(g.gmlfnt_small_flex);
        if (typeof window.draw_set_halign === 'function') window.draw_set_halign(1);
        if (typeof window.draw_set_valign === 'function') window.draw_set_valign(1);
        if (typeof window.draw_set_alpha === 'function') window.draw_set_alpha(1);
        var scale = (g.gmlhd_fonts ? 0.25 : 1) * 1.4;
        // Just below the player's feet, drawn before the native sprite so the
        // black initials sit behind the player and stay readable on the turf:
        // a light outline lifts the black pixels off the grass while the
        // original pixel font is kept.
        var ty = y + 18;
        var edge = Math.max(1, 1.1 * scale);
        if (typeof window.draw_set_color === 'function') window.draw_set_color(16777215);
        window.draw_text_transformed(x - edge, ty, letters, scale, scale, 0);
        window.draw_text_transformed(x + edge, ty, letters, scale, scale, 0);
        window.draw_text_transformed(x, ty - edge, letters, scale, scale, 0);
        window.draw_text_transformed(x, ty + edge, letters, scale, scale, 0);
        window.draw_text_transformed(x - edge, ty - edge, letters, scale, scale, 0);
        window.draw_text_transformed(x + edge, ty - edge, letters, scale, scale, 0);
        window.draw_text_transformed(x - edge, ty + edge, letters, scale, scale, 0);
        window.draw_text_transformed(x + edge, ty + edge, letters, scale, scale, 0);
        if (typeof window.draw_set_color === 'function') window.draw_set_color(0);
        window.draw_text_transformed(x, ty, letters, scale, scale, 0);
      } finally {
        try {
          if (prev.font != null && typeof window.draw_set_font === 'function') window.draw_set_font(prev.font);
          if (prev.color != null && typeof window.draw_set_color === 'function') window.draw_set_color(prev.color);
          if (prev.halign != null && typeof window.draw_set_halign === 'function') window.draw_set_halign(prev.halign);
          if (prev.valign != null && typeof window.draw_set_valign === 'function') window.draw_set_valign(prev.valign);
          if (prev.alpha != null && typeof window.draw_set_alpha === 'function') window.draw_set_alpha(prev.alpha);
        } catch (e) {}
      }
    }
    try {
      objects.forEach(function (o) {
        if (!o) return;
        if (o.DrawEvent === eventFn && wrappedEvent) o.DrawEvent = wrappedEvent;
        else if (o.DrawEvent === rootFn && wrappedRoot) o.DrawEvent = wrappedRoot;
      });
      if (wrappedRoot) window.gml_Object_obj_player_Draw_0 = wrappedRoot;
      window.__fdInitials = true;
    } catch (e) { return false; }
    return true;
  }
  try { installNoStars(); } catch (e) {}
  try { installPlayerInitials(); } catch (e) {}

  if (!embedded && !(params && params.get('fd') === '1')) return;

  var LOG = '[FD bridge] ';
  function log() {
    try { console.log.apply(console, [LOG].concat(Array.prototype.slice.call(arguments))); } catch (e) {}
  }
  function warn() {
    try { console.warn.apply(console, [LOG].concat(Array.prototype.slice.call(arguments))); } catch (e) {}
  }

  var debugState = window.__fdBridge = {
    phase: 'boot', started: false, ended: false, error: null, rosterStamped: 0,
  };
  var phase = 'boot';
  var hooked = false;
  var failed = false;
  var ended = false;
  var visibleMs = 0;
  var lastTick = Date.now();
  var roomSeenSince = 0;
  var doneTimer = 0;
  var MAX_VISIBLE_MS = 60000;

  var origin = window.location.origin;
  function postParent(type, extra) {
    try {
      if (!window.parent || window.parent === window) return;
      var msg = { type: type };
      if (extra) {
        for (var k in extra) {
          if (Object.prototype.hasOwnProperty.call(extra, k)) msg[k] = extra[k];
        }
      }
      window.parent.postMessage(msg, origin);
    } catch (e) {}
  }
  if (embedded) postParent('fd-rb-shell');

  /* ---------- keep Ultimate's boot and HTML screens out of the way ---------- */
  try {
    document.documentElement.classList.add('fd-embed');
    var embedStyle = document.createElement('style');
    embedStyle.id = 'fd-embed-style';
    embedStyle.textContent =
      'html.fd-embed,html.fd-embed body{background:#04060c !important;}' +
      'html.fd-embed #rbu-boot,html.fd-embed #rbc-home,html.fd-embed .rbc-ui-screen,' +
      'html.fd-embed #rbc-highschool-picker,html.fd-embed #rbc27-landscape-only,' +
      'html.fd-embed #rbu-host-notice{display:none !important;}' +
      'html.fd-embed #canvas{visibility:visible !important;}';
    (document.head || document.documentElement).appendChild(embedStyle);
  } catch (e) {}

  /* ---------- iOS audio helpers, same safeguards Football Dynasty used ----------
     The WebView keeps an AudioContext suspended until a gesture and the
     GameMaker loader waits for every sound to report a decode result. Keep
     the context reporting "running", release a stalled decode, and hand the
     context back when the frame is torn down. */
  (function patchAudio() {
    var contexts = [];
    function closeAudio() {
      for (var i = 0; i < contexts.length; i++) {
        try {
          var c = contexts[i];
          if (c && typeof c.close === 'function') {
            var p = c.close();
            if (p && typeof p.catch === 'function') p.catch(function () {});
          }
        } catch (e) {}
      }
      contexts.length = 0;
      try {
        var ctx = window.g_WebAudioContext;
        if (ctx && typeof ctx.close === 'function' && ctx.state !== 'closed') {
          var p2 = ctx.close();
          if (p2 && typeof p2.catch === 'function') p2.catch(function () {});
        }
      } catch (e) {}
    }
    window.__fdTeardown = closeAudio;
    window.addEventListener('pagehide', closeAudio);
    function readyContext(ctx) {
      try {
        Object.defineProperty(ctx, 'state', {
          configurable: true,
          get: function () { return 'running'; },
        });
      } catch (e) {}
      try {
        if (typeof ctx.resume === 'function') {
          var resume = ctx.resume.bind(ctx);
          ctx.resume = function () {
            try { resume(); } catch (e) {}
            return Promise.resolve();
          };
        }
      } catch (e) {}
      try {
        var rawDecode = ctx.decodeAudioData;
        ctx.decodeAudioData = function (data, success, error) {
          var done = false;
          var finish = function (fn, value) {
            if (done) return;
            done = true;
            try { if (typeof fn === 'function') fn(value); } catch (e) {}
          };
          setTimeout(function () { finish(error, new Error('audio timeout')); }, 350);
          if (typeof rawDecode !== 'function') {
            finish(error, new Error('audio unavailable'));
            return Promise.resolve();
          }
          try {
            var result = rawDecode.call(ctx, data,
              function (buffer) { finish(success, buffer); },
              function (err) { finish(error, err); });
            if (result && typeof result.then === 'function') {
              result.then(
                function (buffer) { finish(success, buffer); },
                function (err) { finish(error, err); }
              );
            }
          } catch (e) {
            setTimeout(function () { finish(error, e); }, 0);
          }
          return Promise.resolve();
        };
      } catch (e) {}
      return ctx;
    }
    function wrap(name) {
      var Raw = window[name];
      if (typeof Raw !== 'function') return;
      var Wrapped = function () {
        var ctx = null;
        try {
          ctx = new (Function.prototype.bind.apply(
            Raw, [null].concat(Array.prototype.slice.call(arguments))
          ))();
        } catch (e) {
          try { ctx = new Raw(); } catch (e2) {}
        }
        if (!ctx) {
          try {
            var old = contexts.shift();
            if (old && typeof old.close === 'function') old.close();
          } catch (e) {}
          try { ctx = new Raw(); } catch (e3) {}
        }
        if (ctx) contexts.push(ctx);
        return ctx ? readyContext(ctx) : ctx;
      };
      Wrapped.prototype = Raw.prototype;
      try { window[name] = Wrapped; } catch (e) {}
    }
    wrap('AudioContext');
    wrap('webkitAudioContext');
    try {
      var play = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function () {
        try {
          var p = play.call(this);
          if (p && typeof p.catch === 'function') p.catch(function () {});
        } catch (e) {}
        return Promise.resolve();
      };
    } catch (e) {}
  })();

  // The export asks for fullscreen on some starts; the franchise frame stays
  // inside its own layer instead.
  (function noFullscreen() {
    try {
      function noop() { return Promise.resolve(); }
      var proto = window.Element && Element.prototype;
      if (proto) {
        if (proto.requestFullscreen) proto.requestFullscreen = noop;
        if (proto.webkitRequestFullScreen) proto.webkitRequestFullScreen = noop;
        if (proto.webkitRequestFullscreen) proto.webkitRequestFullscreen = noop;
        if (proto.mozRequestFullScreen) proto.mozRequestFullScreen = noop;
        if (proto.msRequestFullscreen) proto.msRequestFullscreen = noop;
      }
    } catch (e) {}
    try {
      window.addEventListener('unhandledrejection', function (event) {
        event.preventDefault();
      });
    } catch (e) {}
  })();

  /* ---------- start from a clean scratch game, never an old save ----------
     This origin is shared with the franchise's earlier game pages, which left
     an original Retro Bowl save named savedata.ini behind. Ultimate cannot
     open that save (its college data is missing) and stalls in rm_home. For
     the franchise's exhibition, make startup take its new-save branch: hide
     the save file during s_startup_handle_saved_game and let it create its
     fresh in-memory save, then its normal welcome room. */
  function installStartupHooks() {
    if (window.__fdStartupHooks) return;
    var handle = window.gml_Script_s_startup_handle_saved_game;
    if (typeof handle !== 'function' || typeof window.file_exists !== 'function') return;
    window.__fdStartupHooks = true;
    var wrapped = function () {
      var realExists = window.file_exists;
      var saveName = '';
      try { saveName = window.global && window.global.gmlg_savename1; } catch (e) {}
      try {
        window.file_exists = function (name) {
          try {
            if (saveName && String(name) === String(saveName)) return false;
          } catch (e) {}
          return realExists.apply(this, arguments);
        };
      } catch (e) {}
      try {
        return handle.apply(this, arguments);
      } finally {
        try { window.file_exists = realExists; } catch (e) {}
      }
    };
    wrapped.__fdStartup = true;
    try { window.gml_Script_s_startup_handle_saved_game = wrapped; } catch (e) {}
  }
  installStartupHooks();

  /* ---------- the franchise matchup ---------- */
  var setup = null;
  try { setup = JSON.parse(window.localStorage.getItem('fd_rb_setup') || 'null'); } catch (e) {}
  var userSide = setup && setup.userTeam === 'away' ? 'away' : 'home';

  function cleanName(v) { return String(v == null ? '' : v).replace(/\s+/g, ' ').trim(); }
  function clampNum(v, lo, hi, fallback) {
    var n = Number(v);
    if (!Number.isFinite(n)) n = fallback;
    return Math.max(lo, Math.min(hi, n));
  }

  var SLOT_POS = ['QB', 'RB', 'WR', 'WR', 'WR', 'TE',
    'OL', 'OL', 'OL', 'OL', 'OL', 'DL', 'DL', 'DL', 'DL',
    'OLB', 'OLB', 'MLB', 'DB', 'DB', 'S', 'S', 'K', 'P'];
  var POS_NATIVE = { QB: 1, RB: 2, TE: 3, WR: 4, OL: 5, DL: 6, LB: 7, OLB: 7, MLB: 7, DB: 8, S: 9, K: 10, P: 10 };

  function sideInfo(which) {
    var team = setup && setup[which];
    if (!team) return null;
    var uid = Number(team.rbUid);
    if (!Number.isInteger(uid) || uid < 0 || uid > 31) return null;
    return { side: which, team: team, uid: 900000 + uid, plan: [] };
  }
  var sides = { away: sideInfo('away'), home: sideInfo('home') };

  function planFor(side) {
    var players = side && side.team && Array.isArray(side.team.players) ? side.team.players : [];
    var used = {};
    var plan = [];
    function slotFor(rbPos) {
      var cand;
      switch (Number(rbPos)) {
        case 1: cand = [0]; break;
        case 2: cand = [1]; break;
        case 3: cand = [5]; break;
        case 4: cand = [2, 3, 4]; break;
        case 5: cand = [6, 7, 8, 9, 10]; break;
        case 6: cand = [11, 12, 13, 14]; break;
        case 7: cand = [17, 15, 16]; break;
        case 8: cand = [18, 19, 20, 21]; break;
        case 10: cand = [22]; break;
        default: cand = []; break;
      }
      for (var i = 0; i < cand.length; i++) {
        if (!used[cand[i]]) return cand[i];
      }
      return -1;
    }
    for (var i = 0; i < players.length; i++) {
      var spec = players[i];
      if (!spec) continue;
      var slot = slotFor(spec.rbPos);
      if (slot < 0) continue;
      used[slot] = true;
      var role = SLOT_POS[slot];
      plan.push({ slot: slot, role: role, nativePos: POS_NATIVE[role] || 0, spec: spec });
    }
    return plan;
  }
  if (sides.away) sides.away.plan = planFor(sides.away);
  if (sides.home) sides.home.plan = planFor(sides.home);

  function sideForUid(uid) {
    var n = Number(uid);
    if (sides.away && sides.away.uid === n) return sides.away;
    if (sides.home && sides.home.uid === n) return sides.home;
    return null;
  }

  /* ---------- custom franchise: logo, name and uniform colours ---------- */
  var customBrandReady = false;

  function hex6(v, fallback) {
    var s = String(v == null ? '' : v).replace(/^[$#]/, '');
    if (!/^[0-9a-fA-F]{6}$/.test(s)) return fallback;
    return s.toUpperCase();
  }

  function isCustomSide(side) {
    return !!(side && side.team && side.team.custom);
  }

  function sideCustomLogoUrl(side) {
    if (!side || !side.team) return null;
    if (side._fdLogoUrl !== undefined) return side._fdLogoUrl;
    var t = side.team;
    var url = null;
    if (t.logo && /^assets\//.test(String(t.logo))) {
      try { url = new URL('../' + String(t.logo), window.location.href).href; } catch (e) { url = null; }
    } else if (t.logoMark) {
      url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(String(t.logoMark));
    }
    side._fdLogoUrl = url;
    return url;
  }

  function customKitFor(side, kind) {
    var t = side.team;
    var colors = t.colors || {};
    var primary = hex6(colors.primary, '1D4ED8');
    var secondary = hex6(colors.secondary, 'CBD5E1');
    var away = kind === 'away';
    var kit = t.uniformColors ? t.uniformColors[away ? 'away' : 'home'] : null;
    var base = kit ? hex6(kit.base, null) : null;
    if (!base) {
      return away
        ? { helmet: primary, logo: primary, mask: 'FFFFFF', shirt: 'FFFFFF', sleeve: primary, pants: 'FFFFFF', stripe: primary, socks: 'FFFFFF' }
        : { helmet: primary, logo: secondary, mask: 'FFFFFF', shirt: primary, sleeve: secondary, pants: primary, stripe: secondary, socks: primary };
    }
    var number = hex6(kit.number, secondary);
    var trim = hex6(kit.trim, secondary);
    return {
      helmet: primary,
      logo: number,
      mask: trim,
      shirt: base,
      sleeve: trim,
      pants: secondary,
      stripe: trim,
      socks: trim,
    };
  }

  function customClubFor(side) {
    if (side._fdClub) return side._fdClub;
    var t = side.team;
    var colors = t.colors || {};
    var primary = hex6(colors.primary, '1D4ED8');
    var secondary = hex6(colors.secondary, 'CBD5E1');
    var code = (cleanName(t.abbr) || ('FD' + side.uid)).toUpperCase().slice(0, 3);
    var home = customKitFor(side, 'home');
    side._fdClub = {
      code: code,
      name: cleanName(t.city) || cleanName(t.fullName) || 'Custom',
      mascot: cleanName(t.name) || '',
      city: cleanName(t.city) || cleanName(t.fullName) || 'Custom',
      primary: primary,
      secondary: secondary,
      helmet: home.helmet,
      pants: home.pants,
      custom: true,
    };
    return side._fdClub;
  }

  function customLogoImage(side) {
    if (side._fdLogoPromise) return side._fdLogoPromise;
    var url = sideCustomLogoUrl(side);
    if (!url) return Promise.reject(new Error('No custom logo'));
    side._fdLogoPromise = new Promise(function (resolve, reject) {
      var img = new Image();
      img.onload = function () {
        try {
          var size = 104;
          var canvas = document.createElement('canvas');
          canvas.width = size;
          canvas.height = size;
          var ctx = canvas.getContext('2d');
          if (!ctx) { resolve(img); return; }
          var w = img.naturalWidth || img.width || 1;
          var h = img.naturalHeight || img.height || 1;
          var scale = Math.min(size / w, size / h);
          var dw = Math.max(1, Math.round(w * scale));
          var dh = Math.max(1, Math.round(h * scale));
          ctx.drawImage(img, Math.round((size - dw) / 2), Math.round((size - dh) / 2), dw, dh);
          resolve(canvas);
        } catch (e) { resolve(img); }
      };
      img.onerror = function () { reject(new Error('Custom logo failed to load')); };
      img.src = url;
    });
    return side._fdLogoPromise;
  }

  function customSideForStem(stem) {
    var s = String(stem == null ? '' : stem);
    if (!s) return null;
    var list = [sides.away, sides.home];
    for (var i = 0; i < list.length; i++) {
      var side = list[i];
      if (isCustomSide(side) && side._fdStem && side._fdStem === s) return side;
    }
    return null;
  }

  function patchCustomArtLogo() {
    var art = window.RBC27FranchiseArt;
    if (!art || typeof art.logo !== 'function' || art.__fdCustomLogoPatched) return;
    var origArtLogo = art.logo;
    art.logo = function (stem) {
      var side = customSideForStem(stem);
      if (side) return customLogoImage(side);
      return origArtLogo.apply(this, arguments);
    };
    art.__fdCustomLogoPatched = true;
  }

  function installCustomTeamBrand() {
    if (customBrandReady) {
      patchCustomArtLogo();
      return true;
    }
    var F = window.RBC27Franchise;
    var M = window.RBC27FranchiseMatch;
    var U = window.RBC27FranchiseUniforms;
    if (!F || !M || !U) return false;
    var list = [sides.away, sides.home].filter(isCustomSide);
    if (!list.length) { customBrandReady = true; return true; }

    window.__fdTeamLogos = window.__fdTeamLogos || {};
    var customKits = {};
    for (var i = 0; i < list.length; i++) {
      var side = list[i];
      var club = customClubFor(side);
      try {
        var info = M.teamInfo(side.uid);
        side._fdStem = info && info.assetStem ? String(info.assetStem) : null;
      } catch (e) { side._fdStem = null; }
      var home = customKitFor(side, 'home');
      var away = customKitFor(side, 'away');
      side._fdKits = [home, away];
      customKits[club.code.toUpperCase()] = side._fdKits;
      if (side.team.replacedAbbr) customKits[String(side.team.replacedAbbr).toUpperCase()] = side._fdKits;
      var logoUrl = sideCustomLogoUrl(side);
      if (logoUrl) window.__fdTeamLogos[club.code.toUpperCase()] = logoUrl;
    }

    var origClub = F.club;
    F.club = function (id) {
      var base = origClub.apply(this, arguments);
      var side = sideForUid(900000 + Number(id));
      if (!base || !isCustomSide(side)) return base;
      return Object.assign({}, base, customClubFor(side));
    };

    var origTeams = M.exhibitionTeams;
    M.exhibitionTeams = function () {
      var teams = origTeams.apply(this, arguments) || [];
      return teams.map(function (t) {
        var side = sideForUid(t && t.uid);
        if (!isCustomSide(side)) return t;
        var club = customClubFor(side);
        return Object.assign({}, t, club, {
          uid: t.uid, pro: true, stateCode: '',
          name: cleanName(side.team.city) || club.name,
          mascot: cleanName(side.team.name) || club.mascot,
        });
      });
    };

    var origLogoUrl = M.logoUrl;
    if (typeof origLogoUrl === 'function') {
      M.logoUrl = function (uid) {
        var side = sideForUid(uid);
        if (isCustomSide(side)) {
          var url = sideCustomLogoUrl(side);
          if (url) return url;
        }
        return origLogoUrl.apply(this, arguments);
      };
    }
    var origLogoReady = M.logoUrlReady;
    if (typeof origLogoReady === 'function') {
      M.logoUrlReady = function (uid) {
        var side = sideForUid(uid);
        if (isCustomSide(side)) {
          var url = sideCustomLogoUrl(side);
          if (url) return Promise.resolve(url);
        }
        return origLogoReady.apply(this, arguments);
      };
    }

    var A = window.RBC27FranchiseArt;
    var origArtLogo = A && A.logo;
    if (typeof origArtLogo === 'function' && !A.__fdCustomLogoPatched) {
      patchCustomArtLogo();
    }

    function kitsFor(team) {
      var code = typeof team === 'string' ? team : (team && team.code);
      if (!code) return null;
      return customKits[String(code).toUpperCase()] || null;
    }
    function kitIndex(team, selection, home) {
      var n = Number.isInteger(selection) && selection >= 0 && selection < 2 ? selection : 0;
      return !home && n < 2 ? 1 - n : n;
    }
    function kitRow(kit) {
      var socks = kit.socks || kit.socks1 || kit.shirt;
      return [kit.helmet, kit.mask, kit.shirt, kit.sleeve, kit.pants, kit.stripe, socks, kit.logo];
    }
    var origCount = U.count, origClamp = U.clamp, origIndex = U.index;
    var origLabel = U.label, origKit = U.kit, origOverrides = U.overrides;
    var wrapped = {
      count: function (team) { return kitsFor(team) ? 2 : origCount.apply(U, arguments); },
      clamp: function (team, selection) {
        if (kitsFor(team)) return Number.isInteger(selection) && selection >= 0 && selection < 2 ? selection : 0;
        return origClamp.apply(U, arguments);
      },
      index: function (team, selection, home) {
        if (kitsFor(team)) return kitIndex(team, selection, home);
        return origIndex.apply(U, arguments);
      },
      label: function (team, selection, home) {
        if (kitsFor(team)) {
          var k = kitIndex(team, selection, home);
          return k === 0 ? 'HOME' : k === 1 ? 'AWAY' : 'ALT ' + (k - 1);
        }
        return origLabel.apply(U, arguments);
      },
      kit: function (team, selection, home) {
        var sets = kitsFor(team);
        if (sets) return sets[kitIndex(team, selection, home)] || sets[0];
        return origKit.apply(U, arguments);
      },
      overrides: function (team) {
        var sets = kitsFor(team);
        if (sets) return { home: kitRow(sets[0]), away: kitRow(sets[1]) };
        return origOverrides.apply(U, arguments);
      },
    };
    window.RBC27FranchiseUniforms = Object.freeze(wrapped);
    customBrandReady = true;
    return true;
  }

  /* ---------- ds helpers ---------- */
  function dsGet(map, key) {
    try { return window.ds_map_find_value(map, key); } catch (e) { return undefined; }
  }
  function dsSet(map, key, value) {
    try { window.ds_map_set(map, key, value); } catch (e) {}
  }
  function listValid(list) {
    if (list == null || list === -4 || list === -1) return false;
    try { return !!window.ds_exists(list, 2) && window.ds_list_size(list) > 0; } catch (e) { return false; }
  }
  function roomId() {
    try { return window.g_pBuiltIn.get_current_room(); } catch (e) { return -1; }
  }
  function roomName() {
    try { return window.room_get_name(roomId()); } catch (e) { return ''; }
  }

  /* ---------- franchise starters on Ultimate's pro lineup ---------- */
  function installRosterModifier() {
    var R = window.RBC27;
    if (!R || !R.modifiers) return false;
    R.modifiers('exhibition.roster').add('fd/franchise-setup', function (lineup, ctx) {
      try {
        if (!lineup || !Array.isArray(lineup.players)) return;
        var side = sideForUid(ctx && ctx.uid);
        if (!side || !side.plan.length) return;
        for (var i = 0; i < side.plan.length; i++) {
          var entry = side.plan[i];
          var p = lineup.players[entry.slot];
          if (!p) continue;
          var spec = entry.spec;
          var rating = Math.round(clampNum(spec.rating, 1, 10, 5));
          var speed = Math.round(clampNum(spec.speed, 1, 10, 5));
          var strength = Math.round(clampNum(spec.strength, 1, 10, 5));
          var skill = Math.round(clampNum(spec.skill, 1, 10, 5));
          var stamina = Math.round(clampNum(spec.stamina, 1, 10, 5));
          var first = cleanName(spec.fname);
          var last = cleanName(spec.lname);
          if (!first && !last) {
            first = cleanName(p.rb_community_first);
            last = cleanName(p.rb_community_last);
          }
          if (first || last) p.name = (first + ' ' + last).trim();
          if (first) p.rb_community_first = first;
          if (last) p.rb_community_last = last;
          p.age = clampNum(spec.age, 18, 40, Number(p.age) || 25);
          var skin = Number(spec.skin);
          if (skin === 0 || skin === 1 || skin === 2) p.skin = skin;
          p.stars = Math.max(0.5, Math.min(5, rating / 2));
          p.rb_talent_tier = p.stars;
          p.rbSkill = skill;
          p.rbStrength = strength;
          p.rbSpeed = speed;
          p.rbStamina = stamina;
          p.rbMaxSkill = Math.max(skill, Number(p.rbMaxSkill) || skill);
          p.rbMaxStrength = Math.max(strength, Number(p.rbMaxStrength) || strength);
          p.rbMaxSpeed = Math.max(speed, Number(p.rbMaxSpeed) || speed);
          p.rbMaxStamina = Math.max(stamina, Number(p.rbMaxStamina) || stamina);
          p.fd_dynasty_id = String(spec.id == null ? '' : spec.id);
          p.fd_jersey = Math.round(clampNum(spec.jersey, 0, 99, 0));
          p.fd_overall = Math.round(clampNum(spec.overall, 0, 99, 0));
          p.fd_rating = rating;
          p.fd_pos = String(spec.pos || '');
          p.fd_fname = cleanName(spec.fname);
          p.fd_lname = cleanName(spec.lname);
          p.fd_slot = entry.slot;
        }
        return lineup;
      } catch (e) { warn('roster modifier failed', e); }
    });
    return true;
  }

  var STAT_KEYS = ['attempts', 'complete', 'yards', 'longest', 'touchdowns', 'fumbles',
    'int', 'sacks', 'tackles', 'rush_attempts', 'rush_yards', 'rush_longest',
    'rush_touchdowns', 'attempts_XP', 'complete_XP'];

  function zeroStats(map) {
    for (var i = 0; i < STAT_KEYS.length; i++) dsSet(map, 'stat_' + STAT_KEYS[i], 0);
  }

  function stampList(list, side) {
    if (!side || !side.plan.length || !listValid(list)) return 0;
    var count = 0;
    try { count = window.ds_list_size(list); } catch (e) { return 0; }
    var maps = [];
    for (var i = 0; i < count; i++) {
      var m = null;
      try { m = window.ds_list_find_value(list, i); } catch (e) {}
      maps.push(m);
    }
    var claimed = [];
    var stamped = 0;
    for (var n = 0; n < side.plan.length; n++) {
      var entry = side.plan[n];
      var spec = entry.spec;
      var fname = cleanName(spec.fname);
      var lname = cleanName(spec.lname);
      var pos = entry.nativePos;
      var found = -1;
      // 1. exact name + native position (the names fillMatchList wrote)
      if (fname && lname) {
        for (var a = 0; a < maps.length; a++) {
          if (claimed.indexOf(a) >= 0) continue;
          var ma = maps[a];
          if (!ma || ma === -4) continue;
          var pa = Number(dsGet(ma, 'position')) || 0;
          if (pos && pa && pa !== pos) continue;
          if (cleanName(dsGet(ma, 'fname')) === fname && cleanName(dsGet(ma, 'lname')) === lname) {
            found = a;
            break;
          }
        }
      }
      // 2. the lineup slot itself
      if (found < 0 && entry.slot < maps.length && claimed.indexOf(entry.slot) < 0) {
        var ms = maps[entry.slot];
        if (ms && ms !== -4) {
          var ps = Number(dsGet(ms, 'position')) || 0;
          if (!pos || !ps || ps === pos) found = entry.slot;
        }
      }
      // 3. any unclaimed player at the same native position
      if (found < 0 && pos) {
        for (var b = 0; b < maps.length; b++) {
          if (claimed.indexOf(b) >= 0) continue;
          var mb = maps[b];
          if (!mb || mb === -4) continue;
          if ((Number(dsGet(mb, 'position')) || 0) === pos) { found = b; break; }
        }
      }
      if (found < 0) continue;
      claimed.push(found);
      var map = maps[found];
      var id = String(spec.id == null ? '' : spec.id);
      var jersey = Math.round(clampNum(spec.jersey, 0, 99, 0));
      var overall = Math.round(clampNum(spec.overall, 0, 99, 0));
      var rating = Math.round(clampNum(spec.rating, 1, 10, 5));
      if (!dsGet(map, 'fd_dynasty_id')) zeroStats(map);
      dsSet(map, 'fd_dynasty_id', id);
      dsSet(map, 'fd_jersey', jersey);
      dsSet(map, 'fd_overall', overall);
      dsSet(map, 'fd_rating', rating);
      dsSet(map, 'fd_pos', String(spec.pos || ''));
      dsSet(map, 'fd_fname', fname);
      dsSet(map, 'fd_lname', lname);
      if (fname) dsSet(map, 'fname', fname);
      if (lname) dsSet(map, 'lname', lname);
      if (jersey) dsSet(map, 'jersey', jersey);
      stamped++;
    }
    return stamped;
  }

  function stampRosters() {
    var stamped = 0;
    try {
      var g = window.global || {};
      stamped += stampList(g.gmlexh_roster_p0, sides.away);
      stamped += stampList(g.gmlexh_roster_p1, sides.home);
    } catch (e) { warn('stamping rosters failed', e); }
    debugState.rosterStamped = stamped;
    return stamped;
  }

  function installRosterWrapper() {
    if (typeof window.rb_college_exh_rosters !== 'function') return false;
    if (window.rb_college_exh_rosters.__fdFranchise) return true;
    var nativeRosters = window.rb_college_exh_rosters;
    var wrapped = function () {
      var result = nativeRosters.apply(this, arguments);
      try { stampRosters(); } catch (e) { warn('roster stamp failed', e); }
      return result;
    };
    wrapped.__fdFranchise = true;
    window.rb_college_exh_rosters = wrapped;
    return true;
  }

  /* ---------- reading the final result ---------- */
  function statNum(map, key) {
    var v = Number(dsGet(map, key));
    return Number.isFinite(v) && v > 0 ? Math.round(v) : 0;
  }

  function totalsFor(list) {
    var sacks = 0, ints = 0, tackles = 0;
    if (!listValid(list)) return { sacks: 0, ints: 0, tackles: 0 };
    var count = 0;
    try { count = window.ds_list_size(list); } catch (e) { count = 0; }
    for (var i = 0; i < count; i++) {
      var map = null;
      try { map = window.ds_list_find_value(list, i); } catch (e) {}
      if (!map || map === -4) continue;
      var pos = Number(dsGet(map, 'position')) || 0;
      if (pos >= 6 && pos <= 9) {
        sacks += statNum(map, 'stat_sacks');
        ints += statNum(map, 'stat_int');
        tackles += statNum(map, 'stat_tackles');
      }
    }
    return { sacks: sacks, ints: ints, tackles: tackles };
  }

  function rosterFor(c, index) {
    try {
      if (c && c.gmlteam_roster) {
        var l = c.gmlteam_roster[index];
        if (listValid(l)) return l;
      }
    } catch (e) {}
    try {
      var g = window.global || {};
      var l2 = index ? g.gmlexh_roster_p1 : g.gmlexh_roster_p0;
      if (listValid(l2)) return l2;
    } catch (e) {}
    return null;
  }

  function usersPlayersFrom(list) {
    var players = [];
    if (!listValid(list)) return players;
    var seen = {};
    var count = 0;
    try { count = window.ds_list_size(list); } catch (e) { count = 0; }
    for (var i = 0; i < count; i++) {
      var map = null;
      try { map = window.ds_list_find_value(list, i); } catch (e) {}
      if (!map || map === -4) continue;
      var rawId = dsGet(map, 'fd_dynasty_id');
      if (rawId == null || rawId === '') continue;
      var id = String(rawId);
      if (seen[id]) continue;
      seen[id] = true;
      var pos = Number(dsGet(map, 'position')) || 0;
      players.push({
        id: id,
        fname: cleanName(dsGet(map, 'fd_fname') || dsGet(map, 'fname')),
        lname: cleanName(dsGet(map, 'fd_lname') || dsGet(map, 'lname')),
        jersey: Math.round(Number(dsGet(map, 'fd_jersey')) || Number(dsGet(map, 'jersey')) || 0),
        position: pos,
        overall: Math.round(Number(dsGet(map, 'fd_overall')) || 0),
        rating: Math.round(Number(dsGet(map, 'fd_rating')) || 0),
        attempts: statNum(map, 'stat_attempts'),
        complete: statNum(map, 'stat_complete'),
        yards: statNum(map, 'stat_yards'),
        longest: statNum(map, 'stat_longest'),
        touchdowns: statNum(map, 'stat_touchdowns'),
        fumbles: statNum(map, 'stat_fumbles'),
        ints: statNum(map, 'stat_int'),
        sacks: statNum(map, 'stat_sacks'),
        tackles: statNum(map, 'stat_tackles'),
        rushAtt: statNum(map, 'stat_rush_attempts'),
        rushYds: statNum(map, 'stat_rush_yards'),
        rushTD: statNum(map, 'stat_rush_touchdowns'),
      });
    }
    return players;
  }

  function abbrFor(which) {
    var side = setup && setup[which];
    if (!side) return '';
    return String(side.abbr || side.rbName || '');
  }

  function quartersOf(master, key) {
    try {
      var q = master && master[key];
      if (!q) return null;
      var out = [];
      for (var i = 0; i < 5; i++) {
        var v = Number(q[i]);
        out.push(Number.isFinite(v) && v >= 0 ? Math.round(v) : 0);
      }
      return out;
    } catch (e) { return null; }
  }

  function currentQuarters() {
    var master = null;
    try { master = window.RBC27 && window.RBC27.master ? window.RBC27.master() : null; } catch (e) {}
    return {
      away: quartersOf(master, 'gmlqtr_scores0'),
      home: quartersOf(master, 'gmlqtr_scores1'),
    };
  }

  function buildResult(awayScore, homeScore, userPlayers, userTotals, oppTotals, quarters) {
    return {
      source: 'retro-bowl',
      awayScore: Math.max(0, Math.round(Number(awayScore) || 0)),
      homeScore: Math.max(0, Math.round(Number(homeScore) || 0)),
      awayAbbr: abbrFor('away'),
      homeAbbr: abbrFor('home'),
      userSide: userSide,
      userPlayers: userPlayers || [],
      userTotals: userTotals || { sacks: 0, ints: 0, tackles: 0 },
      oppTotals: oppTotals || { sacks: 0, ints: 0, tackles: 0 },
      awayQuarters: quarters && quarters.away ? quarters.away : null,
      homeQuarters: quarters && quarters.home ? quarters.home : null,
    };
  }

  function captureResult(c) {
    var score = c && c.gmlteam_score ? c.gmlteam_score : [0, 0];
    var userIndex = userSide === 'away' ? 0 : 1;
    var oppIndex = 1 - userIndex;
    var userList = rosterFor(c, userIndex);
    var oppList = rosterFor(c, oppIndex);
    var userPlayers = usersPlayersFrom(userList);
    var userTotals = totalsFor(userList);
    var oppTotals = totalsFor(oppList);
    var result = buildResult(score[0], score[1], userPlayers, userTotals, oppTotals,
      currentQuarters());
    log('result', result.awayScore + '-' + result.homeScore, 'players=' + result.userPlayers.length,
      'userSacks=' + result.userTotals.sacks, 'oppSacks=' + result.oppTotals.sacks);
    return result;
  }

  function fallbackResult(c) {
    var score = c && c.gmlteam_score ? c.gmlteam_score : [0, 0];
    return buildResult(score[0], score[1], [], { sacks: 0, ints: 0, tackles: 0 },
      { sacks: 0, ints: 0, tackles: 0 }, currentQuarters());
  }

  function installMatchEnd() {
    var R = window.RBC27;
    if (!R || !R.matchEnd || typeof R.matchEnd.listen !== 'function') return false;
    R.matchEnd.listen('fd-franchise', {
      before: function (ctx) {
        if (ended) return;
        try {
          var c = null;
          try {
            if (ctx && ctx.inst && ctx.inst.gmlteam_score) c = ctx.inst;
          } catch (e) {}
          if (!c) { try { c = R.controller(); } catch (e2) {} }
          if (!c) { warn('match ended without a controller'); return; }
          var result = null;
          try { result = captureResult(c); } catch (e3) { warn('capturing result failed', e3); }
          if (!result) result = fallbackResult(c);
          ended = true;
          phase = debugState.phase = 'ended';
          debugState.ended = true;
          window.__fdLastResult = result;
          try { window.localStorage.setItem('fd_rb_result', JSON.stringify(result)); } catch (e4) {}
          postParent('fd-rb-result', { result: result });
        } catch (e) { warn('match end failed', e); }
      },
    });
    return true;
  }

  function installCoreHooks() {
    if (hooked) return true;
    var R = window.RBC27;
    if (!R || !R.modifiers || !R.matchEnd) return false;
    if (typeof window.rb_college_exh_rosters !== 'function') return false;
    installNoStars();
    installPlayerInitials();
    installCustomTeamBrand();
    installRosterModifier();
    installRosterWrapper();
    installMatchEnd();
    hooked = true;
    return true;
  }

  /* ---------- launch ---------- */
  function gameReady() {
    var R = window.RBC27;
    if (!R || typeof R.master !== 'function') return false;
    var m = null;
    try { m = R.master(); } catch (e) {}
    if (!m) return false;
    var room = roomId();
    if (!(room > 0)) return false;
    try {
      if (window.RBC27Home && window.RBC27Home.state && window.RBC27Home.state.ready) return true;
    } catch (e) {}
    var name = roomName();
    return name === 'rm_home' || name === 'rm_details' || name === 'rm_title';
  }

  function quarterOption(minutes) {
    var n = Number(minutes);
    if (!Number.isFinite(n)) n = 2;
    if (n <= 1) return -1;
    if (n <= 2) return 0;
    if (n <= 4) return 1;
    return 3;
  }

  function beginExhibition() {
    phase = debugState.phase = 'rosters';
    roomSeenSince = 0;
    Promise.resolve().then(function () {
      var C = window.RBC27FranchiseCore;
      if (!C || typeof C.ensureRosters !== 'function') throw new Error('NFL rosters unavailable');
      return C.ensureRosters();
    }).then(function () {
      if (failed || ended) return;
      var m = window.RBC27.master();
      if (!m) throw new Error('Game not ready');
      if (!window.global || !window.global.rbCollegeExhibition) {
        if (typeof window.gml_Script_btn_click_exhibition_start !== 'function') {
          throw new Error('Exhibition unavailable');
        }
        window.gml_Script_btn_click_exhibition_start(m, m);
      }
      if (!window.global || !window.global.rbCollegeExhibition) {
        throw new Error('Exhibition could not start');
      }
      phase = debugState.phase = 'room';
      roomSeenSince = 0;
    }).catch(function (e) { fail(e); });
  }

  function inSetupRoom() {
    var g = window.global || {};
    if (roomId() !== 47 || roomName() !== 'rm_exhibition') return false;
    if (!g.rbCollegeExhibition || !g.gmlexhibition || !g.gmlexh_fix) return false;
    var H = window.RBC27HighSchools;
    if (!H) return false;
    try {
      if (!H.enabled() || !H.proEnabled()) return false;
    } catch (e) { return false; }
    return true;
  }

  function applyFranchiseUniforms(m, awayTeam, homeTeam) {
    var U = window.RBC27FranchiseUniforms;
    if (!U || typeof U.kit !== 'function') return;
    var teams = [awayTeam, homeTeam];
    for (var i = 0; i < teams.length; i++) {
      var team = teams[i];
      if (!team) continue;
      var side = i ? 'home' : 'away';
      var selection = Number(m['gmlforce_uniform_sel' + (i + 1)]) || 0;
      var kit = null;
      try { kit = U.kit(team, selection, !!i); } catch (e) { kit = null; }
      if (!kit) continue;
      var fields = {
        helmet: kit.helmet, logo: kit.logo, mask: kit.mask,
        shirt: kit.shirt, sleeve: kit.sleeve, pants: kit.pants,
        stripe: kit.stripe, socks1: kit.socks, socks2: kit.socks,
        endzone: team.primary || kit.shirt,
      };
      for (var part in fields) {
        if (!Object.prototype.hasOwnProperty.call(fields, part)) continue;
        var hex = String(fields[part] == null ? '' : fields[part]).replace(/^[$#]/, '');
        if (!/^[0-9a-fA-F]{6}$/.test(hex)) continue;
        var rgb = [
          parseInt(hex.slice(4, 6), 16) / 255,
          parseInt(hex.slice(2, 4), 16) / 255,
          parseInt(hex.slice(0, 2), 16) / 255,
        ];
        if ((part === 'shirt' || part === 'pants' || part === 'stripe') &&
            typeof window.gml_Script_s_blackwhite_colour_hack === 'function') {
          try { window.gml_Script_s_blackwhite_colour_hack(m, m, rgb); } catch (e) {}
        }
        m['gmlcol_' + part + '_' + side] = rgb;
      }
      if (Array.isArray(m['gmlcol_pants_' + side])) {
        m['gmlcol_pants_' + side + '_b'] = m['gmlcol_pants_' + side].slice();
      }
    }
  }

  function launchMatch() {
    phase = debugState.phase = 'launch';
    var R = window.RBC27;
    var H = window.RBC27HighSchools;
    installCustomTeamBrand();
    if (customBrandReady || installCustomTeamBrand()) patchCustomArtLogo();
    var m = R.master();
    if (!m) throw new Error('Game not ready');
    if (!H || typeof H.startProPair !== 'function') throw new Error('Pro Exhibition unavailable');
    var teams = null;
    try { teams = window.RBC27FranchiseMatch.exhibitionTeams(); } catch (e) { teams = null; }
    if (!teams || !teams.length) throw new Error('NFL teams unavailable');
    var awayTeam = null, homeTeam = null;
    for (var i = 0; i < teams.length; i++) {
      var t = teams[i];
      if (!t) continue;
      if (Number(t.uid) === sides.away.uid) awayTeam = t;
      if (Number(t.uid) === sides.home.uid) homeTeam = t;
    }
    if (!awayTeam || !homeTeam || awayTeam.uid === homeTeam.uid) {
      throw new Error('Franchise teams unavailable');
    }
    if (!H.startProPair([awayTeam, homeTeam])) throw new Error('Could not stage Pro Exhibition');
    m = R.master();
    m.gmlplayerteamindex = userSide === 'away' ? 0 : 1;
    var option = quarterOption(setup.gameLength);
    try {
      if (m.gmlmap_options != null) window.ds_map_set(m.gmlmap_options, 'exh_op_matchlength', option);
    } catch (e) { warn('match length option failed', e); }
    m.gmlop_matchlength = option;
    window.gml_Script_s_set_up_uniforms_exhibition(m, m);
    applyFranchiseUniforms(m, awayTeam, homeTeam);
    try { stampRosters(); } catch (e) {}
    if (!debugState.rosterStamped) warn('franchise players were not stamped into the match roster');
    try {
      if (typeof window.gml_Script_s_is_multicon === 'function' && window.gml_Script_s_is_multicon(m, m)) {
        m.gmlbtn_continue_state = 3;
      }
    } catch (e) {}
    window.gml_Script_btn_click_Exhibition_Play(m, m);
    phase = debugState.phase = 'waitmatch';
  }

  function checkMatchStarted() {
    if (roomId() !== 17 || roomName() !== 'rm_match') return;
    var c = null;
    try { c = window.RBC27.controller(); } catch (e) {}
    if (!c) return;
    var hasLists = false;
    try {
      var r0 = c.gmlteam_roster && c.gmlteam_roster[0];
      var r1 = c.gmlteam_roster && c.gmlteam_roster[1];
      hasLists = listValid(r0) || listValid(r1);
    } catch (e) {}
    if (!hasLists) return;
    debugState.started = true;
    phase = debugState.phase = 'match';
    visibleMs = 0;
    var stamped = 0;
    try {
      var r = c.gmlteam_roster;
      for (var i = 0; i < 2; i++) {
        var l = r && r[i];
        if (!listValid(l)) continue;
        var n = window.ds_list_size(l);
        for (var j = 0; j < n; j++) {
          var map = window.ds_list_find_value(l, j);
          if (dsGet(map, 'fd_dynasty_id')) stamped++;
        }
      }
    } catch (e) {}
    log('match started; stamped players in match roster: ' + stamped);
    postParent('fd-rb-started');
  }

  function fail(reason) {
    if (failed || ended) return;
    if (debugState.started) {
      warn(reason);
      return;
    }
    var text = '';
    try { text = reason && reason.message ? reason.message : String(reason || 'Unknown error'); }
    catch (e) { text = 'Unknown error'; }
    failed = true;
    debugState.error = text;
    try { window.clearInterval(pollTimer); } catch (e) {}
    warn('launch failed: ' + text);
    postParent('fd-rb-failed', { reason: text });
  }

  function tick() {
    var now = Date.now();
    var dt = Math.min(500, Math.max(0, now - lastTick));
    lastTick = now;
    if (!document.hidden) visibleMs += dt;
    if (failed || ended) return;
    try {
      if (!installCoreHooks()) {
        if (!document.hidden && visibleMs > MAX_VISIBLE_MS) fail('Game scripts did not load');
        return;
      }
      if (customBrandReady) patchCustomArtLogo();
      if (phase === 'boot') {
        if (visibleMs > MAX_VISIBLE_MS) { fail('Retro Bowl Ultimate took too long to load'); return; }
        if (!gameReady()) return;
        if (!setup || !sides.away || !sides.home) { fail('Missing franchise matchup'); return; }
        if (!sides.away.plan.length && !sides.home.plan.length) {
          // still allow the match: result falls back to score only
          warn('no franchise starters found in the matchup');
        }
        beginExhibition();
        return;
      }
      if (phase === 'rosters') {
        if (visibleMs > MAX_VISIBLE_MS) fail('Retro Bowl Ultimate rosters timed out');
        return;
      }
      if (phase === 'room') {
        if (visibleMs > MAX_VISIBLE_MS) { fail('Retro Bowl Ultimate timed out opening exhibition'); return; }
        if (!inSetupRoom()) { roomSeenSince = 0; return; }
        if (!roomSeenSince) { roomSeenSince = now; return; }
        if (now - roomSeenSince < 80) return;
        launchMatch();
        return;
      }
      if (phase === 'launch' || phase === 'waitmatch') {
        if (visibleMs > MAX_VISIBLE_MS) { fail('Retro Bowl Ultimate match did not start'); return; }
        checkMatchStarted();
        return;
      }
    } catch (e) {
      fail(e);
    }
  }

  if (!setup) {
    log('missing fd_rb_setup');
    setTimeout(function () { fail('Missing franchise matchup'); }, 0);
  }

  var pollTimer = window.setInterval(tick, 80);
  tick();
})();
