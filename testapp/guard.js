/*
 * TEST app guard (Dec 22, 2026). Loaded before everything else, only in the TEST copy (testapp/build.mjs puts it there).
 *  - Tonight's parts of the board (matches, teams, cards, Garbage, pots) come from the practice night on the test server.
 *    Standings, schedule, past nights, stats and handicaps are the real league's, read only.
 *  - Nothing can be saved: only the reads listed here leave the phone. Every other request is answered "nothing is saved" right here.
 *  - Sign-in is just "view as": pick a name, no PIN. Dec 23: "Ty" also sees the Admin pages, with made-up answers for the hitting
 *    order, scoreboard, Producer and interviews (sample() below). They hold no token, so no server would take them for an admin.
 */
(function () {
  var LEAGUE = 'https://script.google.com/macros/s/AKfycbxEt_gBNSohywQFft5jS1Cszm7Axd-9D7fzy0UXoY5v7gHxddkL_MslGOpaqpxlUrCF/exec';
  var SUPA = 'https://mrnoxorwnhudckkipuzj.supabase.co/', VIEW = SUPA + 'functions/v1/turns-test/view';
  var READS = { data: 1, rounds: 1, garbage: 1, ctp: 1, stats: 1, nightly: 1, boardpast: 1 };
  var NO = 'This is the TEST app. Nothing is saved from here.';
  // On the real app's address this copy would share its sign-in and saved data, so it refuses to run there.
  if (location.hostname === 'tjr127.github.io' || location.hostname === 'golf.rostlabs.com') { document.documentElement.innerHTML = '<body>The TEST app needs its own address.</body>'; throw new Error('TEST app on the real address'); }

  var real = window.fetch.bind(window);
  function ls(k, v) { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (x) {} return null; }
  function reply(o) { return new Response(JSON.stringify(o), { status: 200, headers: { 'Content-Type': 'application/json' } }); }
  function json(url, ms) {
    var c = new AbortController(), t = setTimeout(function () { c.abort(); }, ms);
    return real(url, { cache: 'no-store', signal: c.signal }).then(function (r) { if (!r.ok) throw new Error('http ' + r.status); return r.json(); }).then(function (j) { clearTimeout(t); if (!j || !j.ok) throw new Error((j && j.error) || 'no answer'); return j; }, function (e) { clearTimeout(t); throw e; });
  }

  // ---- the real league underneath: kept 5 minutes, the last copy is shown while a new one is fetched ----
  var base = null, baseAt = 0, baseBusy = null;
  try { base = JSON.parse(ls('roostTestBase') || 'null'); } catch (x) {}
  function getBase() {
    if (!baseBusy && (!base || Date.now() - baseAt > 300000)) {
      baseBusy = json(LEAGUE + '?api=data&_=' + Date.now(), 45000).then(function (j) {
        base = j.data; baseAt = Date.now(); baseBusy = null; ls('roostTestBase', JSON.stringify(base)); return base;
      }, function (e) { baseBusy = null; if (base) { baseAt = Date.now() - 240000; return base; } throw e; });   // try again in a minute
    }
    return base ? Promise.resolve(base) : baseBusy;
  }

  // ---- the practice night ----
  var view = null, viewKey = '', state = 'wait';   // wait, on, off, down
  function getView() {
    return json(VIEW, 8000).then(function (v) { view = v; state = v.on ? 'on' : 'off'; mark(); return v; }, function () { state = 'down'; mark(); return view; });
  }
  function board() {
    // Dec 23: a made-up casual night on this phone (madeup.js) comes before the practice night.
    if (window.MadeUp && MadeUp.on()) return getBase().then(function (b) {
      var d = JSON.parse(JSON.stringify(b)); delete d._h; delete d.same; delete d._stale; delete d._gen; delete d.posted; if (d.entry) d.entry.on = {};
      mark(); d = MadeUp.board(d); d.ctp = pinBrief(); return reply({ ok: true, data: d });
    });
    return Promise.all([getBase(), getView()]).then(function (a) {
      var d = JSON.parse(JSON.stringify(a[0])), v = a[1];
      delete d._h; delete d.same; delete d._stale; delete d._gen; delete d.posted;
      if (v && v.on) { Object.keys(v.data).forEach(function (k) { d[k] = v.data[k]; }); viewKey = JSON.stringify(v); }
      else viewKey = '';
      d.ctp = pinBrief();
      if (d.entry) d.entry.on = {};   // nobody enters scores here
      return reply({ ok: true, data: d });
    });
  }

  // ---- Jan 1, 2027: practice for the PIN lock. "Try PINs" in the TEST bar turns it on: sign-in asks for a PIN, checked here on this phone,
  // with the real rules (supabase/signin) except that a lock's minutes run as seconds. Everybody starts with 1234. Nothing leaves the phone. ----
  function pins() { try { return JSON.parse(ls('roostTestPins') || 'null'); } catch (x) { return null; } }
  function pinAnswer(op, b) {
    var P = pins(), now = Date.now(), ty = 'Ty', no = function (c, t) { return { ok: false, code: c, error: t }; };
    if (!P) return op === 'locks' ? { ok: true, locks: [], long: true } : null;
    var keep = function () { ls('roostTestPins', JSON.stringify(P)); };
    var left = function (n) { var r = P.who[n]; return !r || !r.until ? 0 : r.until < 0 ? -1 : Math.max(0, Math.ceil((r.until - now) / 1000)); };
    var locked = function (n, s) { var adm = n === ty; return no('locked', s < 0 ? (adm ? 'Locked after too many wrong PINs. Unlock it in Admin on a phone that\'s still signed in, or from the League menu in the sheet.' : 'Locked after too many wrong PINs. Ask Ty to unlock you.')
      : 'Too many wrong PINs. Try again in ' + s + (s === 1 ? ' minute' : ' minutes') + (adm ? '.' : ', or ask Ty to unlock you.')); };
    var check = function (n, pin) {
      var r = P.who[n] = P.who[n] || { fails: 0, until: 0 }, s = left(n), real = P.pin[n] || '1234'; if (s) return locked(n, s);
      if (real.length > 5 && pin.length < 6) return no('long', 'Enter all your digits, then tap OK.');
      if (pin === real) { r.fails = 0; r.until = 0; keep(); return null; }
      r.fails = Math.min(20, r.fails + 1); r.until = r.fails >= 20 ? -1 : r.fails % 5 ? 0 : now + r.fails * 1000; keep();
      var l = (5 - r.fails % 5) % 5;
      return l ? no('wrong', 'Wrong PIN. ' + l + (l === 1 ? ' try' : ' tries') + ' left' + (r.fails > 15 && n !== ty ? ', then only Ty can unlock you.' : '.')) : locked(n, left(n));
    };
    if (op === 'login') return check(String(b.name), String(b.pin)) || { ok: true, name: b.name, token: '', admin: b.name === ty };
    if (op === 'changepin') {
      if (/^(\d)\1+$/.test(b.next) || '01234567890'.indexOf(b.next) >= 0 || '09876543210'.indexOf(b.next) >= 0) return no('', 'That one is too easy to guess. Pick another.');
      var bad = check(ty, String(b.pin)); if (bad) return bad; P.pin[ty] = b.next; keep(); return { ok: true };
    }
    if (op === 'unlock') { delete P.who[b.name]; keep(); }
    if (op === 'unlock' || op === 'locks') return { ok: true, long: !!P.pin[ty], locks: Object.keys(P.who).filter(left).map(function (n) { var s = left(n); return { name: n, mins: s < 0 ? null : s }; }) };
    return null;
  }

  // ---- Jan 1, 2027: a closest to the pin game on this phone, with the sheet script's own rules (apps-script/ctp.gs, in made-rules.js). Nothing leaves the phone ----
  function pinGame() { try { return JSON.parse(ls('roostTestCtp') || 'null'); } catch (x) { return null; } }
  function pinView() { var g = pinGame(); return g ? ctpViewOf_(g.st) : { on: false, rev: 0 }; }
  function pinBrief() { var g = pinGame(); return g ? { on: g.st.on, rev: g.st.rev, ended: g.st.ended || 0 } : { on: false, rev: 0, ended: 0 }; }
  function pinPost(b, boss) {
    var g = pinGame() || { st: null, undo: [] }, me = {}, raw = JSON.stringify(g.st), rev = ((g.st || {}).rev || 0) + 1, out; try { me = JSON.parse(ls('roostAuth') || '{}') || {}; } catch (x) {}
    try {
      if (b.op === 'undo') { if (!g.undo.length) throw new Error('Nothing to undo.'); var was = g.st; g.st = JSON.parse(g.undo.shift()); g.st.paid = was.paid || []; }
      else { out = ctpApply_(g.st, b, !!me.admin || !!boss, Date.now(), Math.random, me.name || ''); if (b.op === 'start') g.undo = []; else if (!out.keep) g.undo = [out.pre || raw].concat(g.undo).slice(0, 3); g.st = out.st; }
    } catch (x) { return { ok: false, error: x.message }; }
    g.st.rev = rev; ls('roostTestCtp', JSON.stringify(g)); mark(); return { ok: true, ctp: ctpViewOf_(g.st) };
  }
  function pinHole() {   // everybody hits, nobody challenges, the leader takes the pot
    var g0 = pinGame(); if (g0.st.pick && !g0.st.pick.by) { g0.st.pick.until = 0; ls('roostTestCtp', JSON.stringify(g0)); }   // nobody picked: on to the next hole in order
    for (var i = 0, n = pinGame().st.n; i < 40; i++) {
      var s = pinGame().st, ch = s.ch; if (!s.on || s.n !== n) return;
      if (ch && ch.phase === 'offer') pinPost({ op: 'answer', all: true }, 1); else if (ch && ch.phase === 'lead') pinPost({ op: 'leadopt', amount: 0 }, 1);
      else pinPost({ op: 'shot', green: Math.random() < .5, ft: 3 + Math.floor(Math.random() * 400) / 12 }, 1);
    }
  }

  // ---- Admin pages: answers made up on this phone, forgotten on reload ----
  var pick = { tv: 'auto', mode: 'watch' }, simPick = null;
  function hides() { try { return JSON.parse(ls('roostTestHidden') || '{}') || {}; } catch (x) { return {}; } }
  function sample(path, init) {
    var b = {}; try { b = JSON.parse(init.body) || {}; } catch (x) {}
    if (path.indexOf('signin/') === 0) return pinAnswer(path.slice(7), b);
    // Jan 1: closest to the pin's course. Nothing goes to the golf PC from TEST: the steps are played through here
    if (path === 'courses/hide') { var hm = hides(); hm[b.course_id] = !!b.hidden; ls('roostTestHidden', JSON.stringify(hm)); return { ok: true }; }   // hidden on this phone only
    if (path.indexOf('courses/') === 0) {
      if (path === 'courses/send') simPick = { t: Date.now(), p: { id: 1, course_id: b.course_id, tee: b.tee, holes: b.holes } };
      if (path === 'courses/off') simPick = null;
      var sp = simPick && Object.assign({}, simPick.p), ss = simPick ? (Date.now() - simPick.t) / 1000 : 0;
      if (sp) { sp.state = ss < 4 ? 'sent' : ss < 16 ? 'opening' : 'ready'; sp.note = ss < 4 ? '' : ss < 10 ? 'Opening the course.' : ss < 16 ? 'Going to hole ' + sp.holes[0] + '.' : 'TEST: this is how it looks when it\'s open. Nothing went to the golf PC.'; }
      return { ok: true, sim: true, pick: sp };
    }
    if (path === 'producer/list') return { ok: true, booth: false, boothVer: 2, notes: [], co: null };
    if (path === 'interview/state') return { ok: true, booth: false, mic: false, iv: null };
    // Dec 26: Settle up's paid marks. Here they stay on this phone; the real app shares them.
    if (path === 'settle/list' || path === 'settle/mark') {
      var sk = 'roostTestPaid:' + b.night, sl = []; try { sl = JSON.parse(ls(sk) || '[]') || []; } catch (x) {}
      if (path === 'settle/mark') { var me = JSON.parse(ls('roostAuth') || '{}'); sl.unshift({ id: sl.length + 1, from: b.from, to: b.to, c: b.c, paid: b.paid === true, by: me.name || '?', at: new Date().toISOString() }); ls(sk, JSON.stringify(sl)); }
      return { ok: true, marks: sl };
    }
    // Jan 1: Wolf's picks: a made-up night keeps them on this phone, a practice night's come with the scores (the robots pick by themselves)
    if (path === 'wolf/list' || path === 'wolf/pick') {
      if (window.MadeUp && MadeUp.on()) return MadeUp.wolf(path.slice(5), b);
      var wn = view && view.on && view.data.night, wp = (wn && wn.wolfPicks) || {};
      if (!view && path === 'wolf/list') return { ok: false };   // the last copy is on screen, the practice night isn't in yet: keep the picks that came with it
      return path === 'wolf/list' ? { ok: true, picks: wp } : { ok: false, picks: wp, error: 'The robots pick by themselves on a practice night.' };
    }
    if (path !== 'turns/tap' || (b.op !== 'state' && b.op !== 'tv' && b.op !== 'mode')) return null;
    if (b.op === 'tv') pick.tv = b.tv; if (b.op === 'mode') pick.mode = b.mode;
    var t = new Date(), day = t.getFullYear() + '-' + ('0' + (t.getMonth() + 1)).slice(-2) + '-' + ('0' + t.getDate()).slice(-2);
    var all = view && view.on ? (view.data.cards || []) : [], late = view && view.on && view.data.teeTimes && view.data.teeTimes.confirmed ? view.data.teeTimes.confirmed.late : [];
    var men = all.filter(function (c) { return late.indexOf(c.name) >= 0; }).slice(0, 4), at = -1;
    if (men.length) men[0].holes.some(function (h, i) { if (men.some(function (c) { return c.holes[i].g === ''; })) { at = i; return true; } return false; });
    var L = { ok: true, date: day, hole: null, prev: null, manual: false, by: 'gross', over: men.length > 0 && at < 0, mode: pick.mode, booth: false, watch: null, remote: [], jeff: [], groups: null, grp: 'auto', tv: pick.tv, hitting: null, next: null, honor: null, stop: null, rows: [] };
    if (at < 0) return L;
    var h0 = men[0].holes[at]; L.hole = Number(h0.hole) || at + 1;
    men = men.slice(); for (var q = 0; q < at; q++) men.sort(function (a, b) { return (Number(a.holes[q].g) || 999) - (Number(b.holes[q].g) || 999); });   // best gross goes first, ties keep the order
    var gr = function (c, i) { return i < 0 || c.holes[i].g === '' ? null : Number(c.holes[i].g); };
    var up = men.filter(function (c) { return c.holes[at].g === ''; }), net = function (c, i) { return i < 0 || c.holes[i].g === '' ? null : Number(c.holes[i].g) - Number(c.holes[i].s || c.holes[i].strokes || 0); };
    L.hitting = up[0].name; L.next = up[1] ? up[1].name : null; if (at) L.prev = L.hole - 1;
    L.rows = men.filter(function (c) { return up.indexOf(c) < 0; }).concat(up).map(function (c) { return { name: c.name, state: c === up[0] ? 'hitting' : c === up[1] ? 'next' : up.indexOf(c) < 0 ? 'done' : 'waiting', net: net(c, at), prev: net(c, at - 1), gross: gr(c, at), prevGross: gr(c, at - 1) }; });
    return L;
  }

  window.fetch = function (input, init) {
    var url = new URL(typeof input === 'string' ? input : input.url || String(input), location.href);
    var method = String((init && init.method) || (input && input.method) || 'GET').toUpperCase();
    if (method === 'GET') {
      if (url.origin === location.origin) return real(input, init);
      if (url.origin + url.pathname === LEAGUE) {
        var api = url.searchParams.get('api'), plain = !url.searchParams.get('night') && !url.searchParams.get('season') && !url.searchParams.get('games');
        if (api === 'data') return url.searchParams.get('rebuild') ? Promise.resolve(reply({ ok: true })) : board();
        if (api === 'garbage' && plain && window.MadeUp && MadeUp.on()) return Promise.resolve(reply({ ok: true, garbage: { on: false, rev: 1 } }));
        if (api === 'garbage' && plain) return getView().then(function (v) { return v && v.on ? reply({ ok: true, garbage: v.garbage }) : real(input, init); });
        if (api === 'ctp' && plain) return Promise.resolve(reply({ ok: true, ctp: pinView() }));
        if (READS[api]) return real(input, init);
      }
      if (url.href.indexOf(SUPA + 'rest/v1/app_config?key=eq.hio_fund&') === 0) return real(input, init);
      if (url.href.indexOf(SUPA + 'rest/v1/par3_courses?select=') === 0) return real(url.href.replace(',hidden,regular', ''), init).then(function (r) {   // the par 3 course list, read only, with this phone's own hidden ones
        return !r.ok ? r : Promise.all([r.json(), real('par3-regular.json', { cache: 'no-store' }).then(function (q) { return q.ok ? q.json() : []; }, function () { return []; })]).then(function (x) { var a = x[0].concat(x[1]), hm = hides();   // the regular courses are only on TEST yet
        a.forEach(function (d) { d.hidden = !!hm[d.id]; }); return new Response(JSON.stringify(a), { status: 200, headers: { 'Content-Type': 'application/json' } }); });
      });
      if (url.href.indexOf(SUPA + 'functions/v1/signin/players') === 0) return getBase().then(function (d) {
        return reply({ ok: true, players: ((d.entry && d.entry.players) || []).map(function (p) { return { name: p.name, guest: !!p.guest, hasPin: true, long: p.name === 'Ty' }; }) });
      });
    }
    if (method === 'POST' && url.href.indexOf(SUPA + 'functions/v1/') === 0) { var sm = sample(url.pathname.replace('/functions/v1/', ''), init || {}); if (sm) return Promise.resolve(reply(sm)); }
    if (method === 'POST' && url.origin + url.pathname === LEAGUE) { var cb = {}; try { cb = JSON.parse(init.body) || {}; } catch (x) {} if (cb.action === 'ctp') return Promise.resolve(reply(pinPost(cb))); }
    if (method === 'POST' && url.origin + url.pathname === LEAGUE && window.MadeUp && MadeUp.on()) {
      var mb = null; try { mb = MadeUp.post(JSON.parse(init.body) || {}); } catch (x) { console.error(x); }
      if (mb) return Promise.resolve(reply(mb));
    }
    console.info('[TEST] not sent: ' + method + ' ' + url.origin + url.pathname);
    return Promise.resolve(reply({ ok: false, code: 'test', error: NO }));
  };
  // Nothing in the app uses these; closed so nothing ever can.
  window.XMLHttpRequest = function () { throw new Error(NO); };
  window.WebSocket = function () { throw new Error(NO); };
  window.EventSource = function () { throw new Error(NO); };
  try { navigator.sendBeacon = function () { return false; }; } catch (x) {}

  // ---- "view as": a tap on a name is the whole sign-in ----
  ls('roostPushLater', '1');   // no alerts card
  try { var a = JSON.parse(ls('roostAuth') || 'null'); if (a && a.token) ls('roostAuth', null); } catch (x) { ls('roostAuth', null); }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('#rl-names [data-name]');
    if (!b || pins()) return;   // with the PIN practice on, the real sign-in screen takes it from here
    e.stopImmediatePropagation(); e.preventDefault();
    ls('roostAuth', JSON.stringify({ name: b.getAttribute('data-name'), token: '', admin: b.getAttribute('data-name') === 'Ty', shared: true })); ls('roostBrowse', null); ls('me', b.getAttribute('data-name'));
    location.reload();
  }, true);

  // ---- the TEST bar ----
  function mark() {
    var el = document.getElementById('testbar'); if (!el) return;
    var M = window.MadeUp && MadeUp.state(), bt = document.getElementById('testbtns');
    var bh = !M ? '<button type="button" data-mu="start">Try a casual night</button><button type="button" data-mu="pinon">Try PINs</button>' : (!M.set ? '<button type="button" data-mu="setup">Set it up</button>' : M.thru < M.holes ? '<button type="button" data-mu="play">Play a hole</button><button type="button" data-mu="all">Finish</button>' : '') + (M.thru ? '<button type="button" data-mu="fresh">New scores</button>' : '') + '<button type="button" data-mu="stop">Quit</button>';
    if (bt && pins()) { bh = '<button type="button" data-mu="pinoff">Stop PINs</button>'; if (bt.innerHTML !== bh) bt.innerHTML = bh; el.className = 'tb-on'; el.children[1].textContent = 'PIN practice. Everybody\'s PIN is 1234. Lock minutes run as seconds.'; return; }
    var pg = pinGame(); if (pg) bh = (pg.st.on ? '<button type="button" data-mu="pinhole">Play a CTP hole</button>' : '') + '<button type="button" data-mu="pinquit">Quit CTP</button>';
    if (bt && bt.innerHTML !== bh) bt.innerHTML = bh;   // only when it changed, so a tap is never lost
    if (M) { el.className = 'tb-on'; el.children[1].textContent = 'Made-up night, ' + (!M.set ? 'not set up' : !M.thru ? 'on the first tee' : M.thru < M.holes ? 'thru ' + M.thru : 'finished'); return; }
    el.className = 'tb-' + state;
    el.children[1].textContent = state === 'on' ? 'Practice night. Nothing is saved.' : state === 'off' ? 'No practice night on. Showing the real league, view only.' : state === 'down' ? 'Can\'t reach the test server.' + (view && view.on ? ' Scores may be old.' : '') : 'Loading the practice night…';
  }
  document.addEventListener('DOMContentLoaded', function () {
    var el = document.createElement('div'); el.id = 'testbar'; el.innerHTML = '<b>TEST</b><span></span><div id="testbtns"></div>';
    document.body.insertBefore(el, document.body.firstChild); mark();
    el.addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-mu]'), k = b && b.getAttribute('data-mu'), M = window.MadeUp; if (!k) return;
      if (k === 'pinhole') { pinHole(); mark(); if (typeof window.load === 'function') window.load(); if (window.ctpShown) ctpShown(ls('tab')); return; }
      if (k === 'pinquit') { ls('roostTestCtp', null); location.reload(); return; }
      if (k === 'pinon') { ls('roostTestPins', JSON.stringify({ who: {}, pin: {} })); mark(); RL.signIn(); return; }
      if (k === 'pinoff') { ls('roostTestPins', null); mark(); return; }
      if (k === 'setup' && window.RL && RL.user && (RL.user() || {}).admin) { showTab('adminsetup'); return; }
      if (k === 'start' || k === 'setup') {   // only Ty has Night setup, so this looks at the app as Ty
        if (k === 'start') M.start();
        ls('roostAuth', JSON.stringify({ name: 'Ty', token: '', admin: true, shared: true })); ls('roostBrowse', null); ls('me', 'Ty'); ls('tab', 'adminsetup'); ls('roostTestGo', '1'); location.reload(); return;
      }
      if (k === 'stop') { if (!window.confirm('Quit the made-up night?')) return; M.stop(); location.reload(); return; }
      if (k === 'play') M.play(1); else if (k === 'all') M.play(18); else if (k === 'fresh') M.fresh();
      mark(); if (typeof window.load === 'function') window.load();
    });
    if (ls('roostTestGo')) { ls('roostTestGo', null); var n = 0, t = setInterval(function () { if (window.data && window.showTab) { clearInterval(t); showTab('adminsetup'); } else if (++n > 100) clearInterval(t); }, 200); }
  });

  // ---- keep up with the robots: look every 10 s, redraw only when something changed ----
  setInterval(function () {
    if (document.hidden || typeof window.load !== 'function' || (window.MadeUp && MadeUp.on())) return;
    getView().then(function (v) { if (state !== 'down' && viewKey !== (v && v.on ? JSON.stringify(v) : '')) window.load(); });
  }, 10000);
})();
