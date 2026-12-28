/*
 * Admin > Hitting order and Admin > Bar TV (Dec 19, 2026). Ty only.
 * Order: best gross on the hole just played goes first (Ty, Dec 27); ties keep the last hole's order. Jeff (remote) goes last when his score isn't in.
 * The rules live in the Edge Function "turns" (supabase/turns/order.ts). The booth on the sim PC reads the same list, clicks the names in
 * GSPro when clicking is on, and shows the picked screen on the bar TV. Design: project docs turn-director.md and bar-tv-scoreboard.md.
 */
(function () {
  var URL_ = 'https://mrnoxorwnhudckkipuzj.supabase.co/functions/v1/turns/tap';
  var L = null, timer = null, seq = 0, busy = 0, err = '', loadErr = '', sheet = '', undo = null, peekAt = 0, sentG = '';
  function e(s) { return esc(s); }
  // The server says what the order goes by (L.by). An answer without it is the server from before Dec 27: net.
  function by() { return L.by === 'gross' ? 'gross' : 'net'; }
  function By() { return by() === 'gross' ? 'Gross' : 'Net'; }
  function sc(r, prev) { return by() === 'gross' ? (prev ? r.prevGross : r.gross) : prev ? r.prev : r.net; }
  function nm(n) { return n ? teamName(n) : n; }   // Triples: GSPro's "Team1" shows as "Team KOB" (index.html); what's sent back stays Team1
  function vis(id) { var s = document.getElementById(id); return !!s && !s.classList.contains('hide'); }
  function shown() { return (vis('adminorder') || vis('admintv')) && !document.hidden; }
  function user() { var a = window.RL && RL.user(); return a && a.admin ? a : null; }

  function post(b) {
    var a = user(); if (!a) return Promise.reject(new Error('Sign in as Ty to run the order.'));
    b.token = a.token; var mine = ++seq;
    var ctl = window.AbortController ? new AbortController() : null, t = ctl ? setTimeout(function () { ctl.abort(); }, 12000) : null;
    return fetch(URL_, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(b), signal: ctl ? ctl.signal : undefined })
      .then(function (r) { return r.json(); }).catch(function () { throw new Error('Couldn\'t reach the server. Check your signal and try again.'); })
      .then(function (j) {
        clearTimeout(t);
        turnNow.auth = !!(j && j.code === 'auth');   // Dec 23: Admin shows a sign-in button
        if (j && j.rows && mine === seq) { L = j; loadErr = ''; groups(); }
        if (!j || !j.ok) throw new Error((j && j.error) || 'That didn\'t work. Try again.');
        return j;
      }, function (x) { clearTimeout(t); throw x; });
  }
  // The server doesn't know the tee times, so hand it tonight's Early and Late groups when they're new.
  function groups() {
    var g = window.turnGroups && turnGroups(); if (!g || !L || g.night !== L.date) return;
    var k = JSON.stringify([g.early, g.late]); if (sentG === L.date + k || (L.groups && JSON.stringify([L.groups.early, L.groups.late]) === k)) return;
    sentG = L.date + k; post({ op: 'groups', early: g.early, late: g.late }).then(draw, function () { sentG = ''; });
  }
  function send(b) {
    busy++; err = ''; draw();
    return post(b).then(null, function (x) { err = x.message; throw x; }).then(function (j) { busy--; after(); return j; }, function () { busy--; after(); return null; });
  }
  function after() { draw(); tick(false); if (window.adminRefresh) adminRefresh(); }

  function seg(k, opts, cur) {
    return '<div class="seg2 to-seg" role="group">' + opts.map(function (o) { return '<button type="button" data-to="' + k + '" data-v="' + o[0] + '" class="' + (o[0] === cur ? 'on' : '') + '" aria-pressed="' + (o[0] === cur) + '">' + e(o[1]) + '</button>'; }).join('') + '</div>';
  }
  function rowHtml(r, i) {
    var last = L.prev === null ? '' : sc(r, true) === null ? (r.remote ? 'No score for ' + L.prev + ' yet' : 'No score for ' + L.prev) : By() + ' ' + sc(r, true) + ' on ' + L.prev;
    var sub = r.state === 'done' ? (sc(r) === null ? 'Done, no score yet' : By() + ' ' + sc(r) + ' on ' + L.hole) : last || (i === 0 ? 'First off' : '');
    var tag = { hitting: 'Hitting', next: 'Up next', done: 'Done' }[r.state] || '';
    var inner = '<span class="to-n">' + (i + 1) + '</span><span class="to-t"><b>' + e(nm(r.name)) + '</b>' + (r.men && r.state !== 'done' ? '<small>' + e(r.men[0]) + ' tees off, then ' + e(r.men.slice(1).join(', ')) + '</small>' : '') + (sub ? '<small>' + e(sub) + '</small>' : '') + '</span>' + (tag ? '<span class="to-tag">' + tag + '</span>' : '');
    return r.state === 'done' ? '<div class="to-r done">' + inner + '</div>' :
      '<button type="button" class="to-r ' + r.state + '" data-to="sheet" data-v="' + e(r.name) + '" aria-haspopup="dialog">' + inner + '<span class="to-dots" aria-hidden="true">\u22ef</span></button>';
  }
  function row(n) { return (L.rows || []).filter(function (r) { return r.name === n; })[0]; }
  function sheetHtml() {
    var r = sheet && row(sheet); if (!r || r.state === 'done') { sheet = ''; return ''; }
    var left = L.rows.filter(function (x) { return x.state !== 'done'; }), at = left.indexOf(r), b = [];
    var go = function (op, name, t, main) { return '<button type="button" class="' + (main ? 'go' : '') + '" data-to="' + op + '" data-v="' + e(name) + '"' + (busy ? ' disabled' : '') + '>' + e(t) + '</button>'; };
    if (at > 0) b.push(go('up', r.name, 'Put him up now', true));
    if (at > 1) b.push(go('next', r.name, 'Put him up next'));
    if (at === 0 && left.length > 2) b.push(go('up', left[1].name, 'Let ' + nm(left[1].name) + ' go first', true));
    if (at < left.length - 1) b.push(go('last', r.name, 'Move him to last on this hole', at === 0 && left.length === 2));
    if (r.remote) b.push(go('done', r.name, nm(r.name) + '\u2019s done with ' + L.hole));
    return '<div class="to-back" data-to="close"></div><div class="to-sheet" role="dialog" aria-modal="true" aria-label="' + e(nm(r.name)) + '"><b>' + e(nm(r.name)) + '</b><small>' +
      (b.length ? 'This only changes hole ' + e(L.hole) + '.' : 'He\'s the last one on hole ' + e(L.hole) + '.') + '</small>' + b.join('') + '<button type="button" class="nvm" data-to="close">Never mind</button></div>';
  }
  function noL() { return '<div class="card empty">' + e(loadErr || 'Loading\u2026') + (turnNow.auth ? '<button type="button" class="en-save to-sign" data-adsign="1">Sign in again</button>' : '') + '</div>'; }
  function orderHtml() {
    if (!L) return noL();
    var h = '', jeff = (L.jeff || [])[0], g = L.groups, hit = L.hitting && row(L.hitting);
    h += '<div class="to-sub">' + (L.over ? 'Everyone in this group is finished.' : L.hole === null ? 'Nobody is on tonight\'s card yet.' : 'Hole ' + e(L.hole) + '. ' +
      (L.manual ? 'You changed the order.' : L.prev === null ? 'First hole, so it goes by the group list.' : 'Best ' + by() + ' on ' + e(L.prev) + ' goes first.')) + '</div>';
    if (L.stop && L.mode === 'on') h += '<div class="card to-stop"><b>Clicking stopped</b><p>' + e(L.stop.note || 'Two clicks in a row didn\'t take.') + ' Click names by hand for now. The order and the commentary keep working.</p><div><button type="button" class="go" data-to="resume">Try again</button><button type="button" data-to="mode" data-v="off">Leave it off</button></div></div>';
    if (L.rows.length) h += '<div class="to-list">' + L.rows.map(rowHtml).join('') + '</div>';
    if (hit && hit.remote) h += '<button type="button" class="en-save to-done" data-to="done" data-v="' + e(hit.name) + '"' + (busy ? ' disabled' : '') + '>' + e(nm(hit.name)) + '\u2019s done with ' + e(L.hole) + '</button>';
    if (undo) h += '<div class="to-undo"><span>' + e(nm(undo.name)) + ' is marked done with ' + e(undo.hole) + '.</span><button type="button" data-to="undone">Undo</button></div>';
    if (L.honor) h += '<div class="to-hint">' + e(nm(L.honor.name)) + ' has the next tee, unless ' + e(nm(L.hitting)) + ' makes ' + by() + ' ' + e(sc(L.honor) - (L.honor.tie ? 0 : 1)) + ' or better.</div>';
    if (L.manual) h += '<button type="button" class="to-link" data-to="honors">Back to best ' + by() + ' first</button>';
    h += '<div class="esw-msg err" role="status">' + e(err) + '</div>';
    h += '<div class="card to-c"><b>Clicking names in GSPro</b>' + seg('mode', [['off', 'Off'], ['watch', 'Watch'], ['on', 'On']], L.mode) + '<p>' +
      { off: 'You click the names.' + (L.booth ? ' The commentary still follows this order.' : ''), watch: 'Watching only. You click, and it logs what it would have done.', on: 'Clicks the next guy when someone holes out' + (L.remote.length ? ', and after every shot while ' + e(L.remote[0]) + ' is online' : '') + '. If you click a name yourself, it follows you.' }[L.mode] + '</p>' +
      (L.mode === 'watch' && L.watch && L.watch.n ? '<p class="ok">Right ' + L.watch.ok + ' of ' + L.watch.n + ' times tonight.</p>' : '') +
      (L.booth ? '' : '<p class="wait">The sim PC isn\'t connected to this yet, so nothing gets clicked.</p>') + '</div>';
    if (jeff) h += '<div class="card to-c"><b>Where ' + e(jeff.name) + ' is playing tonight</b>' + seg('local', [['0', 'Remote'], ['1', 'Here']], jeff.local ? '1' : '0') + '<p>' +
      (jeff.local ? 'He\'s treated like everyone else: same order rules, no \u201cdone\u201d button, and he starts in Garbage. GSPro should be a normal local round.' : 'He\'s online. If his score for the last hole isn\'t in, he hits last.') + ' Goes back to Remote for the next night.</p></div>';
    if (g && g.early.length && g.late.length) h += '<div class="card to-c"><b>Group</b>' + seg('group', [['auto', 'Automatic'], ['early', 'Early'], ['late', 'Late']], L.grp) + '</div>';
    return h;
  }
  var TV = [['auto', 'Automatic', 'Everything at the right time'], ['strip', 'Strip', 'Just the line along the bottom'], ['mid', 'Between rounds', 'What the late group is chasing'], ['fin', 'Final', 'Results and who won what'], ['none', 'Nothing', 'Cameras and GSPro only']];
  // For Admin's menu and "Right now" (admin.js): what the last answer said. turnPeek asks once, quietly.
  window.turnNow = function () {
    if (!L) return null; var t = TV.filter(function (x) { return x[0] === L.tv; })[0], d = new Date();
    return { date: L.date, hole: L.hole, hitting: nm(L.hitting), next: nm(L.next), over: L.over, today: L.date === d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2),
      tv: L.tv, tvName: t ? t[1] : '', tvs: TV, err: shown() ? '' : err };
  };
  window.turnPeek = function () { return busy || shown() || !user() ? Promise.resolve() : post({ op: 'state' }).then(null, function (x) { if (!L) loadErr = x.message; }); };
  function tvHtml() {
    if (!L) return noL();
    return '<div class="to-sub">What the bar TV shows. The shot view and cameras are set on the booth panel.</div><div class="to-list" role="group" aria-label="Bar TV">' + TV.map(function (t) {
      var on = L.tv === t[0];
      return '<button type="button" class="to-tv' + (on ? ' on' : '') + '" data-to="tv" data-v="' + t[0] + '" aria-pressed="' + on + '"><span class="to-t"><b>' + e(t[1]) + '</b><small>' + e(t[2]) + '</small></span>' + (on ? '<span class="to-tag">Picked</span>' : '') + '</button>';
    }).join('') + '</div><div class="to-hint">Pick one to hold it there. Go back to Automatic when you\'re done.</div>' + (L.booth ? '' : '<div class="to-hint wait">The bar TV isn\'t hooked up to this yet.</div>') + '<div class="esw-msg err" role="status">' + e(err) + '</div>';
  }
  function draw() {
    var o = document.getElementById('orderbody'), t = document.getElementById('tvbody'), u = user();
    [[o, 'adminorder', function () { return orderHtml(); }], [t, 'admintv', tvHtml]].forEach(function (x) {
      if (!x[0]) return; var h = u && vis(x[1]) ? x[2]() : ''; if (x[0]._h === h) return;
      var a = document.activeElement, k = a && x[0].contains(a) ? [a.getAttribute('data-to'), a.getAttribute('data-v')] : null;
      x[0]._h = h; x[0].innerHTML = h;
      if (k) { var f = Array.prototype.filter.call(x[0].querySelectorAll('[data-to]'), function (b) { return b.getAttribute('data-to') === k[0] && b.getAttribute('data-v') === k[1]; })[0]; if (f) f.focus({ preventScroll: true }); }
    });
    drawSheet();
  }
  // The menu for one man sits on the page itself, above the bottom bar.
  function drawSheet() {
    var x = document.getElementById('tosheet'), h = L && user() && vis('adminorder') ? sheetHtml() : '';
    if (!x) { if (!h) return; x = document.createElement('div'); x.id = 'tosheet'; document.body.appendChild(x); }
    if (x._h !== h) { x._h = h; x.innerHTML = h; }
  }
  function tick(now) {
    clearTimeout(timer); if (window.adminRefresh && shown()) adminRefresh(); if (!shown() || !user()) return;
    if (!now) { timer = setTimeout(function () { tick(true); }, 4000); return; }
    if (busy) return tick(false);
    post({ op: 'state' }).then(null, function (x) { loadErr = x.message; }).then(function () { draw(); tick(false); });
  }
  window.turnAway = function () { sheet = ''; drawSheet(); };   // any tab change closes the menu
  window.renderTurns = function () { sheet = ''; err = ''; undo = null; draw(); tick(true); };
  window.turnStatus = function (tab) {
    if (tab === 'admintv') { var t = L && TV.filter(function (x) { return x[0] === L.tv; })[0]; return t ? t[1] : 'What the bar sees from the simulator'; }
    return L && L.hitting ? nm(L.hitting) + ' on ' + L.hole + (L.next ? ' \u00b7 ' + nm(L.next) + ' next' : '') : 'Who\'s up, who\'s next';
  };
  // For Admin > Garbage: is Jeff here tonight? Asks the server once a minute at most.
  window.jeffHere = function () {
    if (user() && Date.now() - peekAt > 60000) { peekAt = Date.now(); if (!L) post({ op: 'state' }).then(function () { if (window.renderAdminBbb && vis('adminbbb')) renderAdminBbb(); }, function () {}); }
    var j = L && (L.jeff || [])[0]; return !!(j && j.local);
  };
  document.addEventListener('visibilitychange', function () { if (shown()) tick(true); });
  document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape' && sheet) { sheet = ''; draw(); } });
  document.addEventListener('click', function (ev) {
    var b = ev.target.closest && ev.target.closest('[data-to]'); if (!b || b.disabled || !L || busy) return;
    var k = b.getAttribute('data-to'), v = b.getAttribute('data-v'), hole = L.hole;
    if (k === 'sheet') { sheet = v; err = ''; draw(); var f = document.querySelector('.to-sheet button'); if (f) f.focus({ preventScroll: true }); }
    else if (k === 'close') { var was = sheet; sheet = ''; draw(); document.querySelectorAll('[data-to="sheet"]').forEach(function (x) { if (x.getAttribute('data-v') === was) x.focus({ preventScroll: true }); }); }
    else if (k === 'up' || k === 'next' || k === 'last') { sheet = ''; undo = null; send({ op: k, name: v, hole: hole }); }
    else if (k === 'done') { sheet = ''; send({ op: 'done', name: v, hole: hole }).then(function (j) { if (j) { undo = { name: v, hole: hole }; draw(); } }); }
    else if (k === 'undone' && undo) { var q = undo; undo = null; send({ op: 'undone', name: q.name, hole: q.hole }); }
    else if (k === 'honors') { undo = null; send({ op: 'honors', hole: hole }); }
    else if (k === 'resume') send({ op: 'resume' });
    else if (k === 'mode') send({ op: 'mode', mode: v });
    else if (k === 'group') send({ op: 'group', grp: v });
    else if (k === 'tv') send({ op: 'tv', tv: v });
    else if (k === 'local') { var n = L.jeff[0].name, here = v === '1'; if (L.jeff[0].local !== here) send({ op: 'local', name: n, on: here }).then(function (j) { if (j && window.garbHere) garbHere(n, here); }); }
  });
})();
