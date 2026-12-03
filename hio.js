/*
 * Hole in One Fund (Dec 3, 2026, Ty's design A "Jackpot marquee").
 * - The amount lives in Supabase app_config.hio_fund ({ amount, history: [{ amount, at, by }] }, newest first),
 *   read here with the public read-only key; the last copy is kept on the phone (localStorage roostHio) so it shows at once.
 * - Only Ty changes it: Admin > Hole in One Fund posts { token, amount } to the Edge Function's /hio route,
 *   which checks the sign-in is an admin's.
 * - Season > Earning$ shows the tile under Your season / Roost GDP, and the fund is part of Roost GDP.
 */
(function () {
  var SUPA = 'https://mrnoxorwnhudckkipuzj.supabase.co', KEY = 'sb_publishable_RjEOU1CRWGx2p8wyZW4z_g_-o-crpD0';   // read-only public key
  var LS = 'roostHio', F = null, at = 0, busy = false, waiters = [];
  try { F = JSON.parse(localStorage.getItem(LS) || 'null'); } catch (x) {}
  function keep(v) { F = v; try { localStorage.setItem(LS, JSON.stringify(v)); } catch (x) {} }
  function e(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function money(n) { n = Number(n) || 0; return '$' + (Math.round(n * 100) % 100 ? n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : Math.round(n).toLocaleString('en-US')); }
  function shown(id) { var el = document.getElementById(id); return !!el && !el.classList.contains('hide'); }
  function when(iso) {
    var d = new Date(iso); if (isNaN(d)) return '';
    return ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getMonth()] + ' ' + d.getDate();
  }

  window.hioFund = function () { return F; };
  window.hioAmount = function () { return F ? Number(F.amount) || 0 : 0; };
  window.hioStatus = function () { return F ? money(F.amount) + (F.history && F.history[0] ? ' · set ' + when(F.history[0].at) : '') : 'Set the fund'; };

  // Fresh copy at most once a minute (force: now). cb runs when it lands, changed or not.
  window.hioLoad = function (force, cb) {
    if (cb) waiters.push(cb);
    if (busy || (!force && Date.now() - at < 60000)) { if (!busy) flush(); return; }
    busy = true;
    var ctl = window.AbortController ? new AbortController() : null, t = ctl ? setTimeout(function () { ctl.abort(); }, 8000) : null;
    fetch(SUPA + '/rest/v1/app_config?key=eq.hio_fund&select=value', { headers: { apikey: KEY, Authorization: 'Bearer ' + KEY }, cache: 'no-store', signal: ctl ? ctl.signal : undefined })
      .then(function (r) { return r.json(); })
      .then(function (a) { if (a && a[0] && a[0].value) keep(a[0].value); at = Date.now(); }, function () {})
      .then(function () { clearTimeout(t); busy = false; flush(); });
  };
  function flush() { var w = waiters; waiters = []; w.forEach(function (f) { try { f(); } catch (x) { console.error(x); } }); }

  // ---- The tile (Season > Earning$) ----
  // Dec 3: the digits spin like slot-machine reels and land on the amount, left to right. They spin when Earning$ is
  // opened (window.hioSpin, set by the tab switch), not on the one-minute refresh. A re-draw during the spin picks it up
  // where it was (negative animation delay), so the reels never jump.
  var SPIN_MS = 2600, spinAt = 0, ROWS = 14;
  function reel(c, i, t0) {
    var d = +c, k, strip = '';
    for (k = 0; k < ROWS - 1; k++) strip += '<b>' + ((d + 3 + k * 7 + i * 3) % 10) + '</b>';
    strip += '<b>' + d + '</b>';
    var dur = 1300 + i * 320;
    return '<span class="hio-reel"><span class="hio-strip" style="--rows:' + ROWS + ';animation-duration:' + dur + 'ms;animation-delay:-' + t0 + 'ms">' + strip + '</span></span>';
  }
  window.hioTile = function () {
    if (!F) return '';
    if (window.hioSpin) { window.hioSpin = false; spinAt = Date.now(); }
    var t0 = Date.now() - spinAt, spin = t0 < SPIN_MS, n = 0;
    var txt = money(F.amount).slice(1), digits = txt.split('').map(function (c) {
      if (!/\d/.test(c)) return '<span class="s">' + e(c) + '</span>';
      return spin ? reel(c, n++, t0) : '<span>' + c + '</span>';
    }).join('');
    return '<div class="hio' + (spin ? ' spin' : '') + '" style="--t0:-' + (spin ? t0 : 0) + 'ms" role="img" aria-label="Hole in One Fund: ' + e(money(F.amount)) + '. One swing. Every dollar. Yours.">' +
      '<i class="hio-bulbs" aria-hidden="true"></i><i class="hio-bulbs b2" aria-hidden="true"></i>' +
      '<span class="hio-k">★ Hole in One Fund ★</span><span class="hio-tag">One swing. Every dollar. Yours.</span>' +
      '<span class="hio-amt" aria-hidden="true"><span class="s">$</span>' + digits + '</span></div>';
  };

  // ---- Admin > Hole in One Fund ----
  var draft = null, msg = '', err = false, saving = false;
  window.renderHio = function (fresh) {
    var el = document.getElementById('hiobody'); if (!el) return;
    if (fresh) { draft = null; msg = ''; }
    if (!F) { el.innerHTML = window.rlLoading ? rlLoading('Loading the fund…') : '<div class="card empty">Loading…</div>'; hioLoad(true, function () { if (F) renderHio(); }); return; }
    var cur = Number(F.amount) || 0, v = draft === null ? cur : draft, changed = Math.round(v * 100) !== Math.round(cur * 100);
    var hist = (F.history || []).slice(0, 10).map(function (h) {
      return '<div><b>' + e(money(h.amount)) + '</b><span>' + e(when(h.at)) + (h.by ? ' · set by ' + e(h.by) : '') + '</span></div>';
    }).join('');
    el.innerHTML = '<div class="card hio-ad"><div class="bbb-sh">Fund right now</div><div class="hio-now">' + e(money(cur)) + '</div>' +
      '<div class="hio-step"><button type="button" data-hio="-10" aria-label="Take off $10">−</button>' +
      '<input id="hio-in" inputmode="decimal" autocomplete="off" aria-label="New amount in dollars" value="' + e(String(Math.round(v * 100) / 100)) + '">' +
      '<button type="button" data-hio="10" aria-label="Add $10">+</button></div>' +
      '<div class="hio-quick">' + [10, 20, 50, 100].map(function (n) { return '<button type="button" data-hio="' + n + '">+$' + n + '</button>'; }).join('') + '</div>' +
      '<button type="button" class="en-save hio-save" id="hio-save"' + (changed && !saving ? '' : ' disabled') + '>' + (saving ? 'Saving…' : changed ? 'Save ' + e(money(v)) : 'No changes') + '</button>' +
      (msg ? '<div class="hio-msg' + (err ? ' err' : '') + '">' + e(msg) + '</div>' : '') + '</div>' +
      (hist ? '<div class="card hio-hist"><div class="bbb-sh">History</div>' + hist + '</div>' : '') +
      '<div class="ern-note">Everyone sees the fund on Season › Earning$, and it counts in Roost GDP.</div>';
  };
  function setDraft(n) { draft = Math.max(0, Math.min(1000000, Math.round(n * 100) / 100)); msg = ''; renderHio(); }
  document.addEventListener('click', function (ev) {
    var t = ev.target.closest && ev.target.closest('[data-hio],#hio-save'); if (!t || !document.getElementById('hiobody') || !document.getElementById('hiobody').contains(t)) return;
    var cur = draft === null ? hioAmount() : draft;
    if (t.id !== 'hio-save') { setDraft(cur + Number(t.getAttribute('data-hio'))); return; }
    var a = window.RL && RL.user(); if (!a || !a.admin) { msg = 'Sign in as Ty to change the fund.'; err = true; renderHio(); return; }
    saving = true; msg = ''; renderHio();
    var ctl = window.AbortController ? new AbortController() : null, tm = ctl ? setTimeout(function () { ctl.abort(); }, 20000) : null;
    fetch(SUPA + '/functions/v1/api/hio', { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ token: a.token, amount: cur }), signal: ctl ? ctl.signal : undefined })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (!j || !j.ok) throw new Error((j && j.error) || 'Couldn\'t save. Try again.');
        keep(j.fund); at = Date.now(); draft = null; msg = 'Saved. The fund is now ' + money(j.fund.amount) + '.'; err = false;
      }, function (x) { throw x && x.message ? x : new Error('Couldn\'t reach the server. Check your signal and try again.'); })
      .catch(function (x) { msg = x.message || 'Couldn\'t save. Try again.'; err = true; })
      .then(function () { clearTimeout(tm); saving = false; renderHio(); if (window.renderAdminHome) renderAdminHome(); });
  });
  document.addEventListener('input', function (ev) {
    if (!ev.target || ev.target.id !== 'hio-in') return;
    var n = Number(String(ev.target.value).replace(/[$,\s]/g, ''));
    if (!isFinite(n)) return;
    draft = Math.max(0, Math.min(1000000, Math.round(n * 100) / 100));
    var b = document.getElementById('hio-save'), cur = hioAmount(), changed = Math.round(draft * 100) !== Math.round(cur * 100);
    if (b) { b.disabled = !changed; b.textContent = changed ? 'Save ' + money(draft) : 'No changes'; }
  });
  // Refresh the fund when the app opens, so Earning$ and Admin home have it.
  hioLoad(true, function () { if (shown('earnings') && window.renderEarnings) renderEarnings(); if (window.renderAdminHome) renderAdminHome(); });
})();
