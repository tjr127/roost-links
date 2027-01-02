/*
 * Find a course for closest to the pin (Jan 1, 2027, Ty: "Build it in test"; mock-up: ctp-mockup.html).
 * - Admin > CTP gets a Course card: find a par 3 course by yards, pick the tees and the holes. Optional, CTP runs the same without it.
 * - The courses live in Supabase, table par3_courses (supabase/par3/par3.sql), read here with the public read-only key;
 *   the last copy is kept on the phone.
 * - The course picked stays on this phone (localStorage roostCtpCourse) until Ty taps "Open it on the sim": then it goes to the sim PC
 *   through the Supabase function "courses" (Ty's sign-in), which opens it in GSPro; the card says how far it is.
 * - "Never show this course again" (Ty, Jan 2, 2027) hides a course on every phone: par3_courses.hidden, set through the function "courses".
 *   "Hidden courses" under the list brings one back.
 * - Regular courses played from their par 3 tees (Ty, Jan 2, 2027: behind a switch, it opens on the par 3 courses): par3_courses.regular, only the
 *   ones downloaded on the sim. A hole without a par 3 tee has 0 yards in the list and is left out.
 * - ctp.js draws the admin page and asks p3Card() for the card; while the finder is open (p3Open) it leaves the page alone.
 */
(function () {
  var SUPA = 'https://mrnoxorwnhudckkipuzj.supabase.co', KEY = 'sb_publishable_RjEOU1CRWGx2p8wyZW4z_g_-o-crpD0';   // read-only public key
  var LS = 'roostPar3', LSC = 'roostCtpCourse', PAGE = 8;
  var FN = SUPA + '/functions/v1/courses/', S = null, sending = false, sayErr = '', asked = 0, asking = false;   // S: what the sim is doing with the pick
  var L = null, C = null, at = 0, busy = false, failed = false;
  var view = '', lo = 50, hi = 125, only = false, reg = false, limit = PAGE, cur = null, tee = 0, off = {}, from = 'find', hid = null, hiding = false, hidErr = '';   // hid: the course just hidden, for Undo
  try { L = JSON.parse(localStorage.getItem(LS) || 'null'); } catch (x) {}
  try { C = JSON.parse(localStorage.getItem(LSC) || 'null'); } catch (x) {}
  function keep(k, v) { try { if (v) localStorage.setItem(k, JSON.stringify(v)); else localStorage.removeItem(k); } catch (x) {} }
  function e(s) { return esc(s); }
  function admin() { var a = window.RL && RL.user(); return !!(a && a.admin); }
  function tn(t) { return t === 'Par3' ? 'Par 3' : t; }
  function many(n, w) { return n + ' ' + w + (n === 1 ? '' : 's'); }
  function span(y) { var a = Math.min.apply(null, y), b = Math.max.apply(null, y); return a === b ? a + ' yards' : a + ' to ' + b + ' yards'; }

  function load() {
    if (busy || (L && Date.now() - at < 600000)) return;
    busy = true; failed = false;
    var ctl = window.AbortController ? new AbortController() : null, t = ctl ? setTimeout(function () { ctl.abort(); }, 10000) : null;
    fetch(SUPA + '/rest/v1/par3_courses?select=id,name,place,tees,note,on_sim,hidden,regular&putting=is.false&order=id', { headers: { apikey: KEY, Authorization: 'Bearer ' + KEY }, cache: 'no-store', signal: ctl ? ctl.signal : undefined })
      .then(function (r) { if (!r.ok) throw new Error('courses ' + r.status); return r.json(); })
      .then(function (a) { if (!a.length) throw new Error('no courses'); L = a; at = Date.now(); keep(LS, L); }, function (x) { failed = true; console.error(x); })
      .catch(function (x) { failed = true; console.error(x); })
      .then(function () { clearTimeout(t); busy = false; if (view === 'find') results(); });
  }

  // ---------- finding ----------
  function ok(y) { return y > 0 && y >= lo && y <= hi; }
  function has(y) { return y > 0; }
  // A course's best tees for the range: the biggest share of holes that fit, then the most holes.
  function best(d) {
    var b = null;
    d.tees.forEach(function (t, i) {
      var k = t[1].filter(ok).length, s = k / (t[1].filter(has).length || 1);
      if (k && (!b || s > b.s || (s === b.s && k > b.k))) b = { d: d, i: i, k: k, s: s };
    });
    return b;
  }
  function simKnown() { return (L || []).some(function (d) { return d.on_sim != null; }); }   // only once the sim's own list has been read
  function find() {
    return (L || []).filter(function (d) { return !d.hidden && !!d.regular === reg && (!reg || d.on_sim); }).map(best).filter(function (r) { return r && (!only || reg || r.d.on_sim); })
      .sort(function (a, b) { return b.s - a.s || b.k - a.k || a.d.name.localeCompare(b.d.name); });
  }
  function picked() { return cur.tees[tee][1].map(function (y, i) { return [i + 1, y]; }).filter(function (h) { return !off[h[0]]; }); }
  function hidden() { return (L || []).filter(function (d) { return d.hidden; }).sort(function (a, b) { return a.name.localeCompare(b.name); }); }
  function setCourse(d, i) { cur = d; tee = i; off = {}; d.tees[i][1].forEach(function (y, k) { if (!ok(y)) off[k + 1] = true; }); }

  // ---------- drawing ----------
  function box() { return document.getElementById('adminctpbody'); }
  function top(t) { return '<div class="p3-top"><button type="button" data-p3="back" aria-label="Back">‹</button><h3>' + e(t) + '</h3></div>'; }
  function resHtml() {
    if (!L) return '<div class="card ctp-card"><div class="empty">' + (failed ? 'Couldn\'t load the courses.' : 'Loading the courses…') + '</div>' + (failed ? '<button type="button" class="en-save p3-q" data-p3="again">Try again</button>' : '') + '</div>';
    var a = find(), sim = simKnown();
    return (hid ? '<div class="card ctp-card p3-hid"><div class="ctp-sub" role="status">' + e(hid.name) + ' won\'t show up again.</div>' + bad() + '<button type="button" class="ctp-b" data-p3="unhide" data-v="' + hid.id + '"' + (hiding ? ' disabled' : '') + '>Undo</button></div>' : '') +
      '<h2 role="status">' + many(a.length, 'course') + '</h2><div class="card ctp-card">' + (a.slice(0, limit).map(function (r) {
      return '<button type="button" class="p3-row" data-p3="course" data-v="' + r.d.id + '" data-i="' + r.i + '"><span><b>' + e(r.d.name) + '</b><small>' + e(tn(r.d.tees[r.i][0])) + ' tees</small>' +
        (sim && r.d.on_sim != null ? '<small' + (r.d.on_sim ? ' class="p3-sim"' : '') + '>' + (r.d.on_sim ? 'On the sim' : 'Needs a download') + '</small>' : '') +
        '</span><em>' + r.k + ' of ' + r.d.tees[r.i][1].filter(has).length + '<small>holes fit</small></em></button>';
    }).join('') || '<div class="empty">Nothing fits. Try a wider range.</div>') + '</div>' +
      (a.length > limit ? '<button type="button" class="en-save p3-q" data-p3="more">Show more</button>' : '') +
      (hidden().length ? '<button type="button" class="ctp-b p3-hb" data-p3="hidden">Hidden courses (' + hidden().length + ')</button>' : '');
  }
  function bad() { return hidErr ? '<div class="ctp-sub p3-say bad" role="status">' + e(hidErr) + '</div>' : ''; }
  function hiddenHtml() {
    return top('Hidden courses') + '<div class="ctp-sub p3-sub">These never show up in Find a course.</div>' + bad() + '<div class="card ctp-card">' + (hidden().map(function (d) {
      return '<div class="p3-row"><span><b>' + e(d.name) + '</b><small>' + e(d.place) + '</small></span><button type="button" class="ctp-b" data-p3="unhide" data-v="' + d.id + '" aria-label="Bring back ' + e(d.name) + '"' + (hiding ? ' disabled' : '') + '>Bring back</button></div>';
    }).join('') || '<div class="empty">No hidden courses.</div>') + '</div>';
  }
  function setHidden(d, v) {   // saved first, then shown
    if (hiding) return; hiding = true; hidErr = ''; draw();
    call('hide', { course_id: d.id, hidden: v }, true).then(function () {
      (L || []).forEach(function (c) { if (c.id === d.id) c.hidden = v; }); keep(LS, L); at = 0;
      hid = v ? d : null; hiding = false; if (v) { limit = PAGE; load(); go('find'); } else draw();
    }, function (x) { console.error(x); hiding = false; hidErr = x.name === 'AbortError' || x instanceof TypeError ? 'Couldn\'t reach the server. Try again.' : x.message; draw(); });
  }
  function regHtml() {
    return (L || []).some(function (d) { return d.regular && d.on_sim; }) ? '<div class="p3-kind" role="group" aria-label="Kind of course">' + [['Par 3 courses', false], ['Regular courses', true]].map(function (x) { return '<button type="button" class="pk-chip' + (reg === x[1] ? ' on' : '') + '" aria-pressed="' + (reg === x[1]) + '" data-p3="kind" data-v="' + (x[1] ? 1 : 0) + '"><span>' + x[0] + '</span></button>'; }).join('') + '</div>' : '';
  }
  function simHtml() { return regHtml() + (simKnown() && !reg ? '<button type="button" class="pk-chip p3-only' + (only ? ' on' : '') + '" aria-pressed="' + only + '" data-p3="only"><span>Only courses already on the sim</span></button>' : ''); }
  function results() {   // the list (and the sim button, which waits for the list); the boxes being typed in stay as they are
    var r = document.getElementById('p3res'), s = document.getElementById('p3sim');
    if (s && s.getAttribute('data-n') !== String((L || []).length)) { s.innerHTML = simHtml(); s.setAttribute('data-n', (L || []).length); }
    if (r) r.innerHTML = resHtml();
  }
  function findHtml() {
    return top('Find a course') + '<div class="card ctp-card"><div class="p3-rng"><label>Shortest (yards)<input id="p3lo" type="number" inputmode="numeric" min="0" max="999" value="' + lo + '"></label>' +
      '<label>Longest (yards)<input id="p3hi" type="number" inputmode="numeric" min="0" max="999" value="' + hi + '"></label></div>' +
      '<div class="pk-short p3-pre">' + [[50, 125], [75, 100], [100, 150]].map(function (r) { return '<button type="button" data-p3="range" data-v="' + r.join(',') + '">' + r.join(' to ') + '</button>'; }).join('') + '</div>' +
      '<div id="p3sim">' + simHtml() + '</div></div><div id="p3res">' + resHtml() + '</div>';
  }
  function courseHtml() {
    var y = cur.tees[tee][1], u = picked(), sub = [cur.place, cur.note].filter(Boolean).map(e).join('<br>');
    return top(cur.name) + (sub ? '<div class="ctp-sub p3-sub">' + sub + '</div>' : '') +
      '<h2>Tees</h2><div class="pk-grid">' + cur.tees.map(function (t, i) {
        return '<button type="button" class="pk-chip two' + (i === tee ? ' on' : '') + '" aria-pressed="' + (i === tee) + '" data-p3="tee" data-v="' + i + '"><span>' + e(tn(t[0])) + '</span><small>' + span(t[1].filter(has)).replace(' yards', '') + '</small></button>';
      }).join('') + '</div>' +
      '<h2>Holes</h2><div class="card ctp-card"><div class="p3-hs">' + y.map(function (v, i) {
        var n = i + 1; if (!has(v)) return '<button type="button" disabled aria-label="Hole ' + n + ', no par 3 tee"><small>' + n + '</small>–</button>';
        return '<button type="button" class="' + (off[n] ? '' : 'on') + '" aria-pressed="' + !off[n] + '" aria-label="Hole ' + n + ', ' + v + ' yards" data-p3="hole" data-v="' + n + '"><small>' + n + '</small>' + v + '</button>';
      }).join('') + '</div><div class="pk-count"><b>' + u.length + '</b> ' + (u.length === 1 ? 'hole' : 'holes') + ' picked. Tap to add or drop one.</div></div>' +
      '<div class="pin-bar"><button type="button" class="en-save" data-p3="use"' + (u.length ? '' : ' disabled') + '>Use this course</button><div class="pin-hint">' + (u.length ? 'Next you can open it on the sim from the ' + e(tn(cur.tees[tee][0])) + ' tees.' : 'Pick at least one hole.') + '</div></div>' +
      bad() + '<button type="button" class="ctp-b p3-hb" data-p3="hide"' + (hiding ? ' disabled' : '') + '>' + (hiding ? 'Hiding it…' : 'Never show this course again') + '</button>';
  }
  function draw() {
    var b = box(); if (!b) return;
    var a = document.activeElement, k = a && b.contains(a) && a.getAttribute('data-p3') ? '[data-p3="' + a.getAttribute('data-p3') + '"]' + (a.getAttribute('data-v') ? '[data-v="' + a.getAttribute('data-v') + '"]' : '') : '';
    b.innerHTML = view === 'find' ? findHtml() : view === 'hidden' ? hiddenHtml() : courseHtml();
    var f = k && b.querySelector(k); if (f) f.focus({ preventScroll: true });
  }
  function go(v) { view = v; if (v !== 'find') hid = null; hidErr = ''; if (v) draw(); else ctpDraw(); window.scrollTo(0, 0); }

  // ---------- the sim ----------
  function call(what, b, quiet) {   // quiet: the answer isn't about the pick
    var ctl = window.AbortController ? new AbortController() : null, t = ctl ? setTimeout(function () { ctl.abort(); }, 15000) : null;
    b.token = (RL.user() || {}).token || '';
    return fetch(FN + what, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(b), signal: ctl ? ctl.signal : undefined })
      .then(function (r) { return r.json(); }).then(function (j) { clearTimeout(t); if (!j.ok) throw new Error(j.error || 'no'); if (!quiet) S = j; return j; }, function (x) { clearTimeout(t); throw x; });
  }
  function mine() {   // is what the sim has the pick on this card?
    var p = S && S.pick; return p && C && p.course_id === C.course.id && p.tee === C.tee && p.holes.join() === C.holes.map(function (h) { return h[0]; }).join() ? p : null;
  }
  function moving() { var p = S && S.pick; return p && (p.state === 'sent' || p.state === 'opening') ? p : null; }
  function simBox() {
    var p = mine(), q = moving(), say = '', cls = '', btn = 'Open it on the sim', off = sending;
    if (sending) say = 'Sending it to the golf PC…';
    else if (sayErr) { say = sayErr; cls = ' bad'; }
    else if (q && !p) { say = 'The sim is busy opening ' + q.name + '.'; off = q.state === 'opening'; }
    else if (p && p.state === 'sent') { say = 'Sent. Waiting for the golf PC…'; off = true; }
    else if (p && p.state === 'opening') { say = p.note || 'The golf PC is opening it…'; off = true; }
    else if (p && p.state === 'ready') { say = p.note || 'It\'s open.'; cls = ' ok'; btn = 'Open it again'; }
    else if (p && p.state === 'failed') { say = p.note || 'That didn\'t work.'; cls = ' bad'; btn = 'Try again'; }
    else if (S && !S.sim) say = 'The golf PC isn\'t answering right now. Is it on?';
    return '<button type="button" class="en-save p3-q" data-p3="sim"' + (off ? ' disabled' : '') + '>' + btn + '</button>' +
      '<div class="ctp-sub p3-say' + cls + '" role="status">' + e(say) + '</div>' + (p && p.state === 'sent' && !sending ? '<button type="button" class="ctp-b" data-p3="off">Call it off</button>' : '');
  }
  function paint() { var s = document.getElementById('p3go'); if (!s) return; var h = simBox(); if (s.innerHTML !== h && s.getAttribute('data-h') !== h) { s.innerHTML = h; s.setAttribute('data-h', h); } }
  function look() {   // while the card is on screen: often when the sim is at work, else now and then
    if (asking || sending || document.hidden || view || !C || !admin() || !document.getElementById('p3go')) return;
    if (Date.now() - asked < (moving() ? 3000 : 20000)) return;
    asking = true; asked = Date.now();
    call('state', {}).then(function () {}, function (x) { console.error(x); }).then(function () { asking = false; paint(); });
  }
  setInterval(look, 1000);

  // ---------- what ctp.js uses ----------
  window.p3Open = function () { return !!view; };
  window.p3Plan = function () { return C ? { c: C.name, t: C.tee, h: C.holes } : null; };   // goes along with the game, so everybody can pick the next hole
  window.p3Find = function () { if (!admin()) return; limit = PAGE; reg = false; load(); go('find'); };
  window.p3Close = function () { view = ''; };
  window.p3Card = function () {
    if (!C) return '<h2>Course</h2><div class="card ctp-card"><div class="ctp-sub p3-lead">Optional. Find a par 3 course with holes at the distance you want.</div><button type="button" class="en-save p3-q" data-p3="open">Find a course</button></div>';
    return '<h2>Course</h2><div class="card ctp-card"><button type="button" class="p3-row" data-p3="edit"><span><b>' + e(C.name) + '</b><small>' + e(tn(C.tee)) + ' tees, ' + many(C.holes.length, 'hole') + ', ' + span(C.holes.map(function (h) { return h[1]; })) + '</small></span><em aria-hidden="true">›</em></button>' +
      '<div class="p3-list">' + C.holes.map(function (h) { return '<span>' + h[0] + '<b>' + h[1] + '</b></span>'; }).join('') + '</div>' +
      '<div id="p3go">' + simBox() + '</div>' +
      '<div class="ctp-btns"><button type="button" class="ctp-b" data-p3="open">Change</button><button type="button" class="ctp-b" data-p3="clear">No course</button></div></div>';
  };

  // ---------- taps ----------
  document.addEventListener('click', function (ev) {
    var b = ev.target.closest && ev.target.closest('[data-p3]'); if (!b || b.disabled || !admin()) return;
    var k = b.getAttribute('data-p3'), v = b.getAttribute('data-v');
    if (k === 'open') { limit = PAGE; reg = false; load(); go('find'); return; }
    if (k === 'again') { load(); results(); return; }
    if (k === 'back') { go(view === 'hidden' || (view === 'course' && from === 'find') ? 'find' : ''); return; }
    if (k === 'hidden') { go('hidden'); return; }
    if (k === 'hide') { setHidden(cur, true); return; }
    if (k === 'unhide') { var u = hidden().filter(function (c) { return String(c.id) === v; })[0]; if (u) setHidden(u, false); return; }
    if (k === 'range') { lo = +v.split(',')[0]; hi = +v.split(',')[1]; limit = PAGE; draw(); return; }
    if (k === 'kind') { reg = v === '1'; limit = PAGE; draw(); return; }
    if (k === 'only') { only = !only; limit = PAGE; draw(); return; }
    if (k === 'more') { limit += 20; results(); return; }
    if (k === 'course') { var d = L.filter(function (c) { return String(c.id) === v; })[0]; if (d) { setCourse(d, +b.getAttribute('data-i')); from = 'find'; go('course'); } return; }
    if (k === 'tee') { setCourse(cur, +v); draw(); return; }
    if (k === 'hole') { off[v] = !off[v]; draw(); return; }
    if (k === 'use') { C = { course: cur, tee: cur.tees[tee][0], holes: picked(), lo: lo, hi: hi }; C.name = cur.name; keep(LSC, C); sayErr = ''; go(''); return; }
    if (k === 'clear') { C = null; keep(LSC, null); if (window.ctpCourse) ctpCourse(); ctpDraw(); return; }
    if (k === 'sim' || k === 'off') {
      if (sending) return;
      if (k === 'sim' && window.ctpBusy && ctpBusy()) { sayErr = 'Finish this hole first, then open the new course.'; paint(); return; }
      sending = k === 'sim'; sayErr = ''; paint();
      if (sending && window.ctpCourse) ctpCourse();   // a game that's already on gets the new course too
      call(k === 'sim' ? 'send' : 'off', k === 'sim' ? { course_id: C.course.id, tee: C.tee, holes: C.holes.map(function (h) { return h[0]; }) } : {})
        .catch(function (x) { console.error(x); sayErr = x.name === 'AbortError' || x instanceof TypeError ? 'Couldn\'t reach the server. Try again.' : x.message; })
        .then(function () { sending = false; asked = Date.now(); paint(); });
      return;
    }
    if (k === 'edit') {   // back to the picked course, with the same tees, range and holes
      cur = C.course; lo = C.lo; hi = C.hi; tee = Math.max(0, cur.tees.map(function (t) { return t[0]; }).indexOf(C.tee)); off = {};
      cur.tees[tee][1].forEach(function (y, i) { if (!C.holes.some(function (h) { return h[0] === i + 1; })) off[i + 1] = true; });
      from = ''; go('course');
    }
  });
  document.addEventListener('input', function (ev) {
    if (ev.target.id !== 'p3lo' && ev.target.id !== 'p3hi') return;
    var a = document.getElementById('p3lo').value, z = document.getElementById('p3hi').value;
    a = a === '' ? 0 : +a; z = z === '' ? 999 : +z;
    lo = Math.min(a, z); hi = Math.max(a, z); limit = PAGE; results();
  });
})();
