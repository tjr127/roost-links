/*
 * Roost Links app glue. Loaded before the page script.
 * - Talks to the league's Apps Script web app (the same one the GSPro agent uses).
 * - Provides google.script.run so the page code works unchanged off script.google.com.
 * - Sign-in: pick your name, set or enter a 4-digit PIN (Ty's is 6 to 10 digits). Viewing needs no sign-in;
 *   entering scores does (your own scores only, unless you're an admin).
 * - Install prompts (Android) and Add to Home Screen tip (iPhone).
 */
// Dec 19: what a round's holes are called. Tonight's "Nine" is Front, Back, 18, or a six (Front 6, Middle 6, Back 6).
window.nineName = function (n) { n = String(n === null || n === undefined ? '' : n); return n === 'Front' || n === 'Back' ? n + ' 9' : /^((Front|Middle|Back) 6|First \d+)$/.test(n) ? n : ''; };
window.isSixHole = function (n) { return /^(Front|Middle|Back) 6$/.test(String(n)); };
(function () {
  var API_URL = 'https://script.google.com/macros/s/AKfycbxEt_gBNSohywQFft5jS1Cszm7Axd-9D7fzy0UXoY5v7gHxddkL_MslGOpaqpxlUrCF/exec';
  // Dec 3: sign-in goes to Supabase. Jan 1, 2027: only to Supabase (function "signin"), which counts every wrong PIN; the league
  // sheet no longer takes a PIN from a phone, so there's no way around the lock. The player list can still come from the sheet.
  var SB_API = 'https://mrnoxorwnhudckkipuzj.supabase.co/functions/v1/api/', SB_SIGN = SB_API.replace(/api\/$/, 'signin/');
  var AUTH_KEY = 'roostAuth', BROWSE_KEY = 'roostBrowse', TIP_KEY = 'roostTipDone', PLAYERS_KEY = 'roostPlayers';

  function ls(k, v) {
    try {
      if (v === undefined) return localStorage.getItem(k);
      if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v);
    } catch (e) { return null; }
  }
  function getAuth() { try { return JSON.parse(ls(AUTH_KEY) || 'null'); } catch (e) { return null; } }
  function setAuth(a) { ls(AUTH_KEY, a ? JSON.stringify(a) : null); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  function check(j) {
    if (!j || !j.ok) { var e = new Error((j && j.error) || 'Something went wrong'); e.code = j && j.code; throw e; }
    return j;
  }
  // Nov 27: a stalled request (weak signal, plane Wi-Fi) used to wait forever. Every GET now has a time limit and
  // is tried again; an error with .net set means the league never answered (as opposed to answering "no").
  function timedJson(url, opts, ms) {
    var ctl = window.AbortController ? new AbortController() : null, t = null;
    if (ctl) { opts.signal = ctl.signal; t = setTimeout(function () { ctl.abort(); }, ms); }
    return fetch(url, opts).then(function (r) { return r.json(); }).then(
      function (j) { clearTimeout(t); return j; },
      function () { clearTimeout(t); var e = new Error('No answer from the league.'); e.net = true; throw e; });
  }
  // opt: { ms: time limit per try, tries: how many, onRetry: called before each extra try }
  // Dec 3: Google sometimes never answers a request (40 s+), while asking again usually comes back in 2-3 s. The board
  // feed ('data', up to ~14 s on a rebuild) keeps 45 s x 2; every other read (garbage, rounds, boardpast, stats, ctp,
  // nightly) is small, so it gives up after 10 s and tries again, up to 3 times.
  function apiGet(what, extra, opt) {
    opt = opt || {};
    var big = what === 'data';
    var left = (opt.tries || (big ? 2 : 3)) - 1;
    function go() {
      return timedJson(API_URL + '?api=' + what + (extra || '') + '&_=' + Date.now(), { cache: 'no-store' }, opt.ms || (big ? 45000 : 10000))
        .catch(function (e) { if (left-- > 0) { if (opt.onRetry) opt.onRetry(); return go(); } throw e; });
    }
    return go().then(check).then(function (j) { return hideNights(what, j); });
  }
  // Dec 6 (Ty): the Dec 5 casual night's results were thrown out (people coming and going), so it's hidden everywhere
  // the app lists past nights: the night picker, Scorecards, Garbage season, Earnings.
  var HIDE_NIGHTS = ['2026-12-05'];
  function hideNights(what, j) {
    if ((what === 'rounds' || what === 'garbage') && j && Array.isArray(j.nights)) j.nights = j.nights.filter(function (x) { return HIDE_NIGHTS.indexOf(String((x && x.night) || '').slice(0, 10)) < 0; });
    return j;
  }
  // text/plain keeps the request "simple", so the browser doesn't need a CORS preflight that Apps Script can't answer.
  // Sign-in and a few screens pass opt (same shape as apiGet); everything else gets the default limits below.
  function apiPost(body, opt) {
    var init = function () { return { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body) }; };
    // Dec 4 (Ty): no save waits forever any more. A score save gives up after 20 s (the page then tries it again, up to
    // 3 times, before marking the hole "didn't save"); every other save gives up after 45 s. One try each: saving the
    // same score twice is harmless, but a message or a reschedule must not be sent twice.
    if (!opt) opt = { ms: body && body.action === 'save' ? 20000 : 45000, tries: 1 };
    var left = (opt.tries || 1) - 1;
    function go() {
      return timedJson(API_URL, init(), opt.ms || 45000)
        .catch(function (e) { if (left-- > 0) { if (opt.onRetry) opt.onRetry(); return go(); } throw e; });
    }
    return go().then(check);
  }

  // Supabase sign-in calls. "Supabase didn't answer" (or a server error) sets .net; a "net" code from Supabase means Supabase answered but the league sheet didn't, so there's no point retrying.
  function sbCall(route, body, ms) {
    var ctl = window.AbortController ? new AbortController() : null, t = null;
    var opts = body ? { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body) } : { cache: 'no-store' };
    if (ctl) { opts.signal = ctl.signal; t = setTimeout(function () { ctl.abort(); }, ms); }
    return fetch(SB_SIGN + route, opts).then(function (r) { if (r.status >= 500) throw new Error('server'); return r.json(); }).then(
      function (j) { clearTimeout(t); return j; },
      function () { clearTimeout(t); var e = new Error('No answer from Supabase.'); e.net = true; throw e; })
      .then(function (j) {
        if (j && !j.ok && j.code === 'net') { var e = new Error(j.error); e.code = 'net'; e.leagueNet = true; throw e; }
        return check(j);
      });
  }

  // Dec 8: Supabase-first score saves. Supabase records the score (every phone sees it at once), passes the same request
  // to Apps Script, and returns Apps Script's answer, or "saved" if Apps Script is slow (Supabase keeps passing it on).
  // On/off for every phone: Supabase app_config key sb_save (true/false). One phone: localStorage roostSbSave = '1' / '0'.
  // If Supabase doesn't answer, the save goes to Apps Script directly, as before.
  var sbSaveFlag = null;   // { on, at }
  function sbSaveOn() {
    var mine = ls('roostSbSave');
    if (mine === '1' || mine === '0') return Promise.resolve(mine === '1');
    if (sbSaveFlag && Date.now() - sbSaveFlag.at < 300000) return Promise.resolve(sbSaveFlag.on);
    var ctl = window.AbortController ? new AbortController() : null, t = ctl ? setTimeout(function () { ctl.abort(); }, 2500) : null;
    return fetch('https://mrnoxorwnhudckkipuzj.supabase.co/rest/v1/app_config?key=eq.sb_save&select=value', {
      headers: { apikey: 'sb_publishable_RjEOU1CRWGx2p8wyZW4z_g_-o-crpD0', Authorization: 'Bearer sb_publishable_RjEOU1CRWGx2p8wyZW4z_g_-o-crpD0' },
      cache: 'no-store', signal: ctl ? ctl.signal : undefined
    }).then(function (r) { return r.json(); }).then(function (rows) {
      clearTimeout(t); sbSaveFlag = { on: !!(rows && rows[0] && rows[0].value === true), at: Date.now() }; return sbSaveFlag.on;
    }, function () { clearTimeout(t); return false; });
  }
  function sbSave(body) {
    return timedJson(SB_API + 'save', { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body) }, 20000)
      .then(function (j) { return check(j); }, function () { return apiPost(body); });
  }

  // ---- google.script.run stand-in (only the two calls the page makes) ----
  var memo = {};
  function runner(ok, fail) {
    function done(f) { return function (x) { if (f) f(x); }; }
    return {
      withSuccessHandler: function (f) { return runner(f, fail); },
      withFailureHandler: function (f) { return runner(ok, f); },
      // Handicap history and schedule are only sent when they change: the phone keeps the last copy
      // and tells the server which versions it has.
      getBoardData: function () {
        var have = Object.keys(memo).map(function (k) { return k + ':' + memo[k].h; }).join(',');
        apiGet('data', have ? '&have=' + encodeURIComponent(have) : '').then(function (j) {
          var d = j.data;
          // Nov 24: the server sent its last copy without waiting for a rebuild; ask it to rebuild now (don't wait).
          if (d && d._stale) { try { fetch(API_URL + '?api=data&rebuild=1&_=' + Date.now()).catch(function () {}); } catch (x) {} }
          (d.same || []).forEach(function (k) { if (memo[k]) d[k] = memo[k].v; });
          Object.keys(d._h || {}).forEach(function (k) { if (d[k] !== undefined) memo[k] = { h: d._h[k], v: d[k] }; });
          // Live board (live.js): tonight's cards and Individual list from Supabase, re-drawn on every score change.
          if (window.RLLive) window.RLLive.apply(d, done(ok)).then(done(ok), function () { done(ok)(d); });
          else done(ok)(d);
        }, done(fail));
      },
      saveScore: function (name, hole, gross, putts) {
        var a = getAuth();
        var body = { action: 'save', token: a && a.token, name: name, hole: hole, gross: gross, putts: putts };
        sbSaveOn().then(function (on) { return on ? sbSave(body) : apiPost(body); })
          .then(function (j) { done(ok)(j.result); }, function (e) {
            if (e.code === 'auth') { setAuth(null); updateWho(); showLogin(); }
            done(fail)(e);
          });
      }
    };
  }
  window.google = { script: { run: runner(null, null) } };

  // Dec 3: loading card with a golf ball rolling into the cup; after 8 s a second line says it's still working (CSS only).
  window.rlLoading = function (text) {
    return '<div class="card empty rl-load"><span class="rl-roll" aria-hidden="true"><i></i></span><span>' + esc(text || 'Loading…') + '</span>' +
      '<small class="rl-slow">Still working. The league sheet is slow right now.</small></div>';
  };

  // ---- What the page asks about the signed-in player ----
  window.RL = {
    user: getAuth,
    post: function (body, opt) { return apiPost(body, opt); },   // opt (time limit, tries) only where the caller asks for it
    get: function (what, extra) { return apiGet(what, extra); },
    canEdit: function (name) { var a = getAuth(); return !!a && (a.admin || a.name === name); },
    // Enter Score follows your own name; admins can pick anyone.
    entryName: function (picked) { var a = getAuth(); return !a ? '' : a.admin ? picked : a.name; },
    entryHint: function (hasCard) {
      var a = getAuth();
      if (!a) return 'Sign in to enter scores';
      if (!a.admin && !hasCard) return a.name + ' isn\'t on tonight\'s card, so there are no holes to enter';
      return 'Pick your name to enter scores';
    },
    signIn: function () { showLogin(); },
    // Jan 1: Ty's own sign-in jobs: who is locked out, unlock, a new PIN.
    sign: function (route, body) { var a = getAuth() || {}, b = { token: a.token || '' }; Object.keys(body || {}).forEach(function (k) { b[k] = body[k]; }); return sbCall(route, b, 35000); },
    // Dec 6: Settings shows this phone's push state ('on', 'off', 'blocked', 'install', 'unsupported', 'loading', 'signedout').
    pushState: function () { return pushState(); },
    signOut: function () {
      var a = getAuth();
      // A sign-in through Supabase shares its token with Supabase's copy, so it isn't cancelled on the league sheet.
      if (a && !a.shared) apiPost({ action: 'logout', token: a.token }).catch(function () {});
      setAuth(null); updateWho(); pushLogout(); updatePush(); showLogin();
    }
  };

  // ---- Sign-in screen ----
  var ov, box, players = null, step = {};
  function build() {
    if (ov) return;
    ov = document.createElement('div');
    ov.className = 'rl-ov hide';
    ov.innerHTML = '<div class="rl-box"><img class="rl-logo" src="icons/icon-192.png" alt=""><div class="rl-title">Roost Golf</div><div id="rl-step"></div></div>';
    document.body.appendChild(ov);
    box = ov.querySelector('#rl-step');
  }
  function showLogin() {
    build();
    ov.classList.remove('hide');
    document.body.classList.add('rl-lock');
    pickStep();
  }
  function hideLogin() {
    if (!ov) return;
    ov.classList.add('hide');
    document.body.classList.remove('rl-lock');
  }

  // Nov 27: the name list is kept on the phone, so "Who are you?" shows at once on a slow connection and the
  // fresh list is fetched behind it. On a first open, names come from the board the page already loaded.
  function savedPlayers() {
    try { var a = JSON.parse(ls(PLAYERS_KEY) || 'null'); return a && a.length ? a : null; } catch (e) { return null; }
  }
  function boardPlayers() {
    var d = window.data, out = [], seen = {};
    if (!d) return null;
    function add(n, guest) { if (n && !seen[n]) { seen[n] = true; out.push({ name: n, guest: guest }); } }
    (d.standings || []).forEach(function (x) { add(x.player, false); });
    ((d.teeTimes && d.teeTimes.guests) || []).forEach(function (n) { add(n, true); });
    return out.length ? out : null;   // no hasPin here: the PIN step asks the league
  }
  // Same people, in any order: the grid is only redrawn when someone was added or removed, so names don't
  // move under a thumb when the fresh list lands.
  function sameNames(a, b) {
    var f = function (l) { return (l || []).map(function (p) { return p.name + (p.guest ? '*' : ''); }).sort().join('|'); };
    return f(a) === f(b);
  }
  var pickSeq = 0;
  function pickStep() {
    step = {};
    var seq = ++pickSeq, shown = null, timers = [];
    function here() { return seq === pickSeq && !!box.querySelector('#rl-names'); }
    function msg(html) { var m = box.querySelector('#rl-msg'); if (m) m.innerHTML = html; }
    function stop() { timers.forEach(clearInterval); timers = []; }
    function draw(list) {
      shown = players = list;
      var league = list.filter(function (p) { return !p.guest; }), guests = list.filter(function (p) { return p.guest; });
      function grid(l) {
        return '<div class="rl-grid">' + l.map(function (p) {
          return '<button type="button" data-name="' + esc(p.name) + '">' + esc(p.name) + '</button>';
        }).join('') + '</div>';
      }
      msg('');
      box.querySelector('#rl-names').innerHTML = grid(league) + (guests.length ? '<div class="rl-sub">Guests</div>' + grid(guests) : '');
      box.querySelectorAll('[data-name]').forEach(function (b) {
        b.addEventListener('click', function () { stop(); pinStep(b.getAttribute('data-name')); });
      });
    }
    box.innerHTML = '<div class="rl-q">Who are you?</div><div class="rl-msg" id="rl-msg"><i class="rl-spin"></i>Loading players…</div><div id="rl-names"></div>' +
      '<button type="button" class="rl-link" id="rl-browse">Just looking (you can\'t pick a tee time or enter scores)</button>';
    box.querySelector('#rl-browse').addEventListener('click', function () { stop(); pickSeq++; ls(BROWSE_KEY, '1'); hideLogin(); updateWho(); });
    var first = savedPlayers() || boardPlayers();
    if (first) draw(first);
    else {
      // Nothing saved yet: say so if it drags, and use the board's names the moment the board arrives.
      timers.push(setInterval(function () {
        if (!here() || shown) return stop();
        var b = boardPlayers();
        if (b) { stop(); draw(b); }
      }, 500));
      var slow = setInterval(function () {
        clearInterval(slow);
        if (here() && !shown) msg('<i class="rl-spin"></i>Still loading… slow connection');
      }, 4000);
      timers.push(slow);
    }
    var retry = function () { if (here() && !shown) msg('<i class="rl-spin"></i>Slow connection. Trying again…'); };
    sbCall('players', null, 6000).catch(function () { retry(); return apiGet('players', '', { ms: 8000, tries: 2, onRetry: retry }); }).then(function (j) {
      ls(PLAYERS_KEY, JSON.stringify(j.players));
      players = j.players;
      if (!here()) return;
      stop();
      if (!shown || !sameNames(shown, j.players)) draw(j.players);
    }, function () {
      if (!here() || shown) return;   // a saved list is already on screen: nothing to report
      stop();
      msg('Couldn\'t load the player list. Check your signal and try again.');
      box.querySelector('#rl-names').innerHTML = '<button type="button" class="rl-btn" id="rl-retry">Try again</button>';
      box.querySelector('#rl-retry').addEventListener('click', pickStep);
    });
  }

  function pinStep(name) {
    var p = (players || []).filter(function (x) { return x.name === name; })[0] || { name: name };
    // hasPin is only false when the league said so; a name taken from the board (no hasPin) tries sign-in first,
    // and the league's "nopin" answer switches the screen to Choose a PIN.
    step = { name: name, mode: p.hasPin === false ? 'new' : 'login', first: '', pin: '', busy: false, long: !!p.long };
    drawPin('');
  }
  function drawPin(msg, err) {
    var q = step.mode === 'login' ? 'Enter your PIN' : step.mode === 'new' ? 'Choose a 4-digit PIN' : 'Enter it again';
    var sub = step.mode === 'login' ? '' : step.mode === 'new' ? 'You\'ll only need it again on a new phone.' : '';
    var keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', step.long ? 'OK' : '', '0', '⌫'], dots = [0, 1, 2, 3];
    for (var d = 4; step.long && d < step.pin.length; d++) dots.push(d);   // a longer PIN gets a dot per digit and an OK key
    box.innerHTML = '<button type="button" class="rl-link rl-back">‹ Not ' + esc(step.name) + '?</button>' +
      '<div class="rl-q">Hi ' + esc(step.name) + '</div><div class="rl-q2">' + q + '</div>' + (sub ? '<div class="rl-sub2">' + sub + '</div>' : '') +
      '<div class="rl-dots">' + dots.map(function (i) { return '<i class="' + (i < step.pin.length ? 'on' : '') + '"></i>'; }).join('') + '</div>' +
      '<div class="rl-msg' + (err ? ' err' : '') + '">' + esc(msg || '') + '</div>' +
      '<div class="rl-pad">' + keys.map(function (k) {
        return k === '' ? '<span></span>' : '<button type="button" data-k="' + k + '"' + (k === '⌫' ? ' aria-label="Delete"' : '') + (k === 'OK' ? ' class="rl-ok"' + (step.pin.length < 4 || step.busy ? ' disabled' : '') : '') + '>' + k + '</button>';
      }).join('') + '</div>';
    box.querySelector('.rl-back').addEventListener('click', pickStep);
    box.querySelectorAll('[data-k]').forEach(function (b) {
      b.addEventListener('click', function () { key(b.getAttribute('data-k')); });
    });
  }
  function key(k) {
    if (step.busy) return;
    if (k === '⌫') { step.pin = step.pin.slice(0, -1); drawPin(''); return; }
    if (k === 'OK') { if (step.pin.length >= 4) submit(); return; }
    if (step.pin.length >= (step.long ? 10 : 4)) return;
    step.pin += k;
    drawPin('');
    if (!step.long && step.pin.length === 4) submit();
  }
  function submit() {
    if (step.mode === 'new') { step.first = step.pin; step.pin = ''; step.mode = 'again'; drawPin(''); return; }
    if (step.mode === 'again' && step.pin !== step.first) {
      step.pin = ''; step.first = ''; step.mode = 'new'; drawPin('Those didn\'t match. Choose your PIN again.', true); return;
    }
    step.busy = true;
    var mine = step, login = step.mode === 'login', word = login ? 'Checking' : 'Saving';
    function say(t) { var m = box.querySelector('.rl-msg'); if (step === mine && step.busy && m) m.innerHTML = '<i class="rl-spin"></i>' + t; }
    drawPin('');
    say(word + '…');
    var slow = setTimeout(function () { say('Still ' + word.toLowerCase() + '… slow connection'); }, 4000);
    // Only Supabase checks PINs. Sent once: a second copy of a wrong PIN would count twice.
    sbCall(login ? 'login' : 'setup', { name: step.name, pin: step.pin }, 30000).then(function (j) {
      clearTimeout(slow);
      setAuth({ name: j.name, token: j.token, admin: !!j.admin, shared: true });
      ls(BROWSE_KEY, null);
      ls('me', j.name);
      hideLogin(); updateWho(); pushLogin(j.name); updatePush();
      if (typeof window.setMe === 'function') window.setMe(j.name);
    }, function (e) {
      clearTimeout(slow);
      if (step !== mine) return;   // they went back to the name list while this was out
      step.busy = false; step.pin = '';
      if (e.code === 'long') step.long = true;
      if (e.code === 'taken') { step.mode = 'login'; step.first = ''; }
      if (e.code === 'nopin') { step.mode = 'new'; step.first = ''; }
      if (step.mode === 'again') { step.mode = 'new'; step.first = ''; }
      drawPin(e.net || e.leagueNet ? 'Couldn\'t reach the league. Check your signal and enter your PIN again.' : (e.message || 'Couldn\'t reach the league sheet. Try again.'), true);
    });
  }

  // ---- "Signed in as" line in the footer ----
  function updateWho() {
    var el = document.getElementById('rl-who');
    if (!el) return;
    var a = getAuth();
    el.innerHTML = a ? 'Signed in as <b>' + esc(a.name) + '</b>' + (a.admin ? ' (can edit all scores)' : '') + ' · <button type="button" class="rl-link" id="rl-out">Sign out</button>'
      : 'Viewing only · <button type="button" class="rl-link" id="rl-in">Sign in</button>';
    var b = el.querySelector('button');
    b.addEventListener('click', a ? window.RL.signOut : window.RL.signIn);
    if (typeof window.renderEntry === 'function' && window.data) window.renderEntry();
    if (typeof window.updateNav === 'function') window.updateNav();
    if (typeof window.rerenderYou === 'function') window.rerenderYou();
    if (typeof window.bellRefresh === 'function') window.bellRefresh();   // Nov 27: bell shows only when signed in
    if (typeof window.updateHeaderChip === 'function') window.updateHeaderChip();   // Nov 23: your match first, your name highlighted
    if (typeof window.renderTee === 'function' && window.data) window.renderTee();
  }

  // ---- Push notifications (OneSignal) ----
  // Each phone is linked to the player's sheet name, so the league sheet can send alerts by name.
  var ONESIGNAL_APP_ID = '922b7773-264b-4ac8-b72b-0b0b9f108769', PUSH_DISMISS = 'roostPushLater';
  window.OneSignalDeferred = window.OneSignalDeferred || [];
  var OS = null;
  OneSignalDeferred.push(function (OneSignal) {
    return OneSignal.init({
      appId: ONESIGNAL_APP_ID,
      serviceWorkerPath: 'roost-links/sw.js', serviceWorkerParam: { scope: '/roost-links/' },
      notifyButton: { enable: false },
      // No "Thanks for subscribing!" push: OneSignal sends it on every new subscription, and phones get re-subscribed after app updates.
      welcomeNotification: { disable: true }
    }).then(function () {
      OS = OneSignal;
      var a = getAuth();
      if (a) pushLogin(a.name);
      OneSignal.Notifications.addEventListener('permissionChange', function () { updatePush(); });
      updatePush();
    }).catch(function () { updatePush(); });
  });
  function pushLogin(name) { if (OS && name) OS.login(name).catch(function () {}); }
  function pushLogout() { if (OS) OS.logout().catch(function () {}); }
  function isIOS() { return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); }
  function pushState() {
    if (!getAuth()) return 'signedout';
    if (isIOS() && !standalone()) return 'install';
    if (!('Notification' in window) || !('serviceWorker' in navigator)) return 'unsupported';
    if (Notification.permission === 'denied') return 'blocked';
    if (Notification.permission === 'granted' && OS && OS.User.PushSubscription.optedIn !== false) return 'on';
    return OS ? 'off' : 'loading';
  }
  function turnOnPush() {
    if (!OS) return;
    OS.Notifications.requestPermission().then(function () {
      var a = getAuth();
      if (a) pushLogin(a.name);
      if (Notification.permission === 'granted') OS.User.PushSubscription.optIn().catch(function () {});
      ls(PUSH_DISMISS, null);
      updatePush();
    });
  }
  function updatePush() {
    var s = pushState();
    try { window.dispatchEvent(new Event('rl-push')); } catch (e) {}   // Dec 6: Settings redraws its push line
    // Footer line
    var el = document.getElementById('rl-push');
    if (el) {
      el.innerHTML = s === 'on' ? 'Alerts are on 🔔'
        : s === 'off' ? '<button type="button" class="rl-link" data-push="on">Turn on alerts</button>'
        : s === 'blocked' ? 'Alerts are blocked in your phone\'s settings for this site'
        : s === 'install' ? 'Add the app to your home screen to get alerts'
        : '';
    }
    // Banner at the top of the page (signed in, not on yet, not dismissed)
    var bn = document.getElementById('rl-pushbar');
    var show = (s === 'off' || s === 'install') && !ls(PUSH_DISMISS);
    if (!show) { if (bn) bn.remove(); return; }
    if (!bn) {
      bn = document.createElement('div');
      bn.id = 'rl-pushbar'; bn.className = 'card rl-pushbar';
      var main = document.querySelector('main');
      if (main) main.insertBefore(bn, main.firstChild);
    }
    bn.innerHTML = '<div class="rl-pb-text"><b>🔔 Get league alerts</b><br>' +
      (s === 'install' ? 'Tee-time sign-up, confirmed groups and tee-offs. On iPhone, add the app to your home screen first (Share → Add to Home Screen), then open it from there.'
        : 'Tee-time sign-up, confirmed groups and tee-offs.') + '</div>' +
      (s === 'off' ? '<button type="button" class="rl-btn rl-pb-on" data-push="on">Turn on</button>' : '') +
      '<button type="button" class="rl-x" data-push="later" aria-label="Not now">✕</button>';
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-push]');
    if (!b) return;
    if (b.getAttribute('data-push') === 'on') turnOnPush();
    else { ls(PUSH_DISMISS, '1'); updatePush(); }
  });

  // ---- Install: Android prompt and iPhone tip ----
  var deferred = null;
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); deferred = e; showTip('android'); });
  function standalone() { return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true; }
  function showTip(kind) {
    if (standalone() || ls(TIP_KEY) || document.getElementById('rl-tip')) return;
    var t = document.createElement('div');
    t.id = 'rl-tip'; t.className = 'card rl-pushbar';   // Dec 6 (Ty): in the page like the alerts card, not floating over the cards
    t.innerHTML = kind === 'ios'
      ? '<div class="rl-pb-text"><b>Install Roost Golf</b><br>Tap <span class="rl-share" aria-label="Share"></span> Share, then <b>Add to Home Screen</b>.</div><button type="button" class="rl-x" aria-label="Close">✕</button>'
      : '<div class="rl-pb-text"><b>Install Roost Golf</b><br>Get it on your home screen like an app.</div><button type="button" class="rl-btn rl-inst">Install</button><button type="button" class="rl-x" aria-label="Close">✕</button>';
    var main = document.querySelector('main');
    if (main) main.insertBefore(t, main.firstChild); else document.body.appendChild(t);
    t.querySelector('.rl-x').addEventListener('click', function () { ls(TIP_KEY, '1'); t.remove(); });
    var inst = t.querySelector('.rl-inst');
    if (inst) inst.addEventListener('click', function () {
      if (!deferred) return;
      deferred.prompt();
      deferred.userChoice.then(function () { deferred = null; t.remove(); });
    });
  }
  window.addEventListener('appinstalled', function () { var t = document.getElementById('rl-tip'); if (t) t.remove(); });

  document.addEventListener('DOMContentLoaded', function () {
    var footer = document.querySelector('footer');
    if (footer) footer.insertAdjacentHTML('beforeend', '<div id="rl-who" class="rl-who"></div><div id="rl-push" class="rl-who"></div>');
    updateWho(); updatePush();
    if (!getAuth() && !ls(BROWSE_KEY)) showLogin();
    var ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    if (ios) setTimeout(function () { showTip('ios'); }, 1500);
    if ('serviceWorker' in navigator) {
      // OneSignal registers sw.js (which also holds the offline cache), so the app doesn't register it a second time:
      // two registrations with different addresses kept replacing each other and reloading the page.
      // Fallback: if OneSignal hasn't registered anything after 15 s (blocked or offline), register it ourselves.
      setTimeout(function () {
        navigator.serviceWorker.getRegistration('./').then(function (reg) {
          if (!reg) navigator.serviceWorker.register('sw.js').catch(function () {});
        });
      }, 15000);
      // When a new version takes over, reload once so the phone shows it, but never more than once a minute.
      var hadController = !!navigator.serviceWorker.controller;
      navigator.serviceWorker.addEventListener('controllerchange', function () {
        var last = Number(sessionStorage.getItem('rlReloadAt') || 0);
        if (!hadController || Date.now() - last < 60000) return;
        sessionStorage.setItem('rlReloadAt', String(Date.now()));
        location.reload();
      });
    }
  });
})();
