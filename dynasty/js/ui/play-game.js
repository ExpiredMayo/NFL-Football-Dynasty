/* ============================================================
   play-game.js — Retro Bowl, opened from a franchise game
   ============================================================
   The franchise hands the Retro Bowl page the matchup and the
   user's real players in localStorage, opens it in a full-screen
   layer, and waits for the score and the player statistics to
   come back. A played game is recorded exactly like a simulated
   one.
   ============================================================ */

const SETUP_KEY = 'fd_rb_setup';
const RESULT_KEY = 'fd_rb_result';
const SHELL_TIMEOUT = 30000;
const MAX_AUTO_RETRIES = 3;
let disposeActive = null;

export function openPlayedGame(setup, handlers = {}) {
  closePlayedGame();

  try {
    localStorage.setItem(SETUP_KEY, JSON.stringify(setup));
    localStorage.removeItem(RESULT_KEY);
  } catch (e) {}

  const root = document.createElement('div');
  root.className = 'fd-play-overlay';
  root.id = 'fd-play-overlay';
  root.innerHTML = `
    <div class="fd-play-top">
      <div class="fd-play-title">Franchise <span>Retro Bowl</span></div>
      <button class="fd-play-cancel" type="button">Leave</button>
    </div>
    <div class="fd-play-body">
      <iframe class="fd-play-frame" allow="autoplay" title="Retro Bowl Ultimate"></iframe>
      <div class="fd-play-loading">
        <div class="fd-play-simple">
          <span role="status">Loading Retro Bowl Ultimate…</span>
          <button class="fd-play-cancel fd-play-retry" type="button" hidden>Retry</button>
        </div>
      </div>
    </div>`;
  document.body.appendChild(root);

  const frame = root.querySelector('.fd-play-frame');
  const cancel = root.querySelector('.fd-play-top button');
  const retry = root.querySelector('.fd-play-retry');
  const status = root.querySelector('[role="status"]');

  let finished = false;
  let timeout = 0;
  let audioGuard = 0;
  let autoRetries = 0;
  let shellSeen = false;

  // iOS keeps a page's audio contexts alive after its frame is gone, and
  // lets a page hold only a few: a game that ended has to give its own
  // back, or the next one has none left to load with.
  function releaseFrame(detach) {
    try {
      const w = frame.contentWindow;
      if (w && typeof w.__fdTeardown === 'function') w.__fdTeardown();
    } catch (e) {}
    if (detach) {
      try { frame.src = 'about:blank'; } catch (e) {}
    }
  }

  // A game that stalls or fails to start gets a fresh frame on its own:
  // the engine files are in the browser's cache by then and load at once.
  // When even the retries fail, the cover comes back with a Retry button.
  function reloadFrame() {
    if (finished) return false;
    if (autoRetries >= MAX_AUTO_RETRIES) {
      showFailure();
      return false;
    }
    autoRetries++;
    window.clearTimeout(timeout);
    loadFrame();
    return true;
  }

  function showFailure() {
    if (finished) return;
    window.clearTimeout(timeout);
    root.classList.remove('is-ready');
    status.textContent = 'Retro Bowl Ultimate couldn’t start.';
    retry.hidden = false;
  }

  // iOS keeps the game's AudioContext suspended until a gesture. Retro
  // Bowl's loader waits for every sound to report a decode result and its
  // sound handler gives up while the context is not running. Put the
  // game's own flag in that state, and let the loader go only when the
  // load stops reporting progress (its OGG sounds may never decode here).
  // This also rescues a game page the browser served from cache before the
  // page carried the fix.
  let loadPending = -1;
  let loadPendingAt = 0;

  function keepGameAudioMoving() {
    if (finished) return;
    let w = null;
    try { w = frame.contentWindow; } catch (e) { return; }
    if (!w) return;
    try {
      // Only while the game is still loading, and only when it has an
      // audio context: a game that could not make one keeps its own
      // "no Web Audio" state.
      if (typeof w._dO3 === 'number' && w._dO3 !== 3 && w.g_WebAudioContext
          && typeof w._qb1 === 'number' && typeof w._pb1 === 'number') {
        w._pb1 = w._qb1;
      }
    } catch (e) {}
    try {
      if (startedAt && typeof w._Wc3 === 'number' && typeof w._DJ1 === 'number'
          && w._Wc3 > 0) {
        const pending = w._Wc3 - w._DJ1;
        const now = Date.now();
        if (pending <= 0) {
          loadPending = 0;
        } else if (pending !== loadPending) {
          loadPending = pending;
          loadPendingAt = now;
        } else if (now - loadPendingAt > 4000) {
          w._DJ1 = w._Wc3;
          loadPending = 0;
        }
      }
    } catch (e) {}
  }

  let startedAt = 0;

  function cleanup() {
    window.removeEventListener('message', onMessage);
    window.removeEventListener('storage', onStorage);
    window.removeEventListener('keydown', onKey);
    document.removeEventListener('visibilitychange', onVisibility);
    window.clearTimeout(timeout);
    window.clearInterval(audioGuard);
    audioGuard = 0;
    if (disposeActive === dispose) disposeActive = null;
    root.remove();
    try {
      localStorage.removeItem(SETUP_KEY);
      localStorage.removeItem(RESULT_KEY);
    } catch (e) {}
  }

  function dispose() {
    if (finished) return;
    finished = true;
    window.clearTimeout(timeout);
    releaseFrame(true);
    cleanup();
  }

  function cancelGame() {
    if (finished) return;
    dispose();
    if (typeof handlers.onCancel === 'function') handlers.onCancel();
  }

  function finish(result) {
    if (finished) return;
    if (!result || result.source !== 'retro-bowl') return;
    dispose();
    if (typeof handlers.onResult === 'function') handlers.onResult(result);
  }

  function onMessage(event) {
    if (event.origin !== window.location.origin || event.source !== frame.contentWindow) return;
    const data = event.data;
    if (!data || typeof data !== 'object') return;
    if (data.type === 'fd-rb-shell') {
      shellSeen = true;
      window.clearTimeout(timeout);
    } else if (data.type === 'fd-rb-started') {
      // the match is on: the next problem gets the full set of retries
      autoRetries = 0;
      window.clearTimeout(timeout);
      root.classList.add('is-ready');
    } else if (data.type === 'fd-rb-failed') {
      reloadFrame();
    } else if (data.type === 'fd-rb-result' && data.result) finish(data.result);
    else if (data.type === 'fd-rb-cancel') cancelGame();
  }

  function onStorage(event) {
    if (event.key !== RESULT_KEY || !event.newValue) return;
    try {
      const result = JSON.parse(event.newValue);
      if (result && result.source === 'retro-bowl') finish(result);
    } catch (e) {}
  }

  function onKey(event) {
    if (event.key === 'Escape') cancelGame();
  }

  function onVisibility() {
    window.clearTimeout(timeout);
    if (document.hidden || shellSeen || root.classList.contains('is-ready') || !retry.hidden) return;
    timeout = window.setTimeout(() => {
      if (reloadFrame()) return;
      showFailure();
    }, SHELL_TIMEOUT);
  }

  function loadFrame() {
    releaseFrame(false);
    status.textContent = 'Loading Retro Bowl Ultimate…';
    root.classList.remove('is-ready');
    retry.hidden = true;
    shellSeen = false;
    window.clearInterval(audioGuard);
    startedAt = Date.now();
    loadPending = -1;
    loadPendingAt = 0;
    // The hash survives a redirect that drops the query, and the changing
    // query makes every frame fetch the current game page, not a cached one.
    frame.src = `ultimate/index.html?fd=1&embed=1&v=${Date.now()}#n=${Date.now()}`;
    audioGuard = window.setInterval(keepGameAudioMoving, 80);
    onVisibility();
  }

  cancel.addEventListener('click', cancelGame);
  retry.addEventListener('click', () => { autoRetries = 0; loadFrame(); });
  window.addEventListener('message', onMessage);
  window.addEventListener('storage', onStorage);
  window.addEventListener('keydown', onKey);
  document.addEventListener('visibilitychange', onVisibility);
  disposeActive = dispose;
  loadFrame();

  return { close: cancelGame };
}

export function closePlayedGame() {
  if (disposeActive) disposeActive();
  const stale = document.getElementById('fd-play-overlay');
  if (stale) stale.remove();
}
