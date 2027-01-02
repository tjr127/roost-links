/*
 * Wolf on casual nights (Jan 1, 2027). Rules: Ty, Dec 3 and Dec 31, 2026. Own ball, 3 to 5 players, best net ball on each side (gross on a gross night).
 *   The wolf goes round in the order set at setup (cfg.wolf), tees off first, then picks a partner or goes alone. Holes left over after full turns
 *   (17 and 18 with four): last place is the wolf, tied for last = whoever comes first in the order.
 *   Wolf and partner win 2 each, the other side 3 each, a lone wolf 4, a lone wolf who loses gives the others 1 each. Tied hole: nothing, no carry.
 *   Most points takes the pot, a tie splits it.
 * The feed says nightWolf when the server knows the game. Money: cfg.pots.wolf ($ a man) or cfg.fun.wolf.
 * Picks: { hole: { w: who was the wolf, p: partner's name or 'lone', by: who tapped } }. They come from the Edge Function "wolf" (routes list and pick),
 *   because the sheet's feed is a minute behind; on TEST testapp/guard.js answers. A feed that carries night.wolfPicks is used until the list is in.
 *   Who was the wolf is kept with the pick, so a score fixed later, or a new order, can't change a hole that was played.
 * The booth does the same sums (Wf- functions in Booth-Casual.ps1): change them together.
 */
(function () {
  var URL_ = 'https://mrnoxorwnhudckkipuzj.supabase.co/functions/v1/wolf/';
  var open = {}, sel = '', forW = false, edit = false, say = '', busy = false, hole0 = '', P = { n: '', L: null, at: 0, busy: false, err: false, sq: 0 };
  function e(s) { return esc(s); }
  function num(v) { return v === '' || v === null || v === undefined || isNaN(Number(v)) ? null : Number(v); }
  function auth() { return window.RL && RL.user && RL.user(); }
  function me() { return (auth() || {}).name || ''; }
  function J(a) { return a.length < 3 ? a.join(' and ') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]; }
  function ptsT(n) { return n + (n === 1 ? ' point' : ' points'); }

  // ---- the sums ----
  window.wolfCalc = function (cards, order, picks) {
    var hs = ((cards[0] || {}).holes || []).map(function (x) { return Number(x.hole); }), names = cards.map(function (c) { return c.name; }), net = {}, pts = {}, rows = [], i = 0;
    order = (order || []).filter(function (p, k, a) { return names.indexOf(p) >= 0 && a.indexOf(p) === k; }); order = order.concat(names.filter(function (p) { return order.indexOf(p) < 0; }));
    var n = order.length, full = n ? Math.floor(hs.length / n) * n : 0;
    cards.forEach(function (c) { net[c.name] = {}; (c.holes || []).forEach(function (x) { var v = num(x.n); if (v !== null && num(x.g) !== null) net[c.name][Number(x.hole)] = v; }); });
    order.forEach(function (p) { pts[p] = 0; });
    function all(h) { return order.every(function (p) { return h in net[p]; }); }
    function wolfOn(k) {
      var x = picks[hs[k]]; if (x && order.indexOf(x.w) >= 0) return x.w; if (k < full) return order[k % n];
      var lo = Math.min.apply(null, order.map(function (p) { return pts[p]; })); return order.filter(function (p) { return pts[p] === lo; })[0];
    }
    function pickOn(k, w) { var x = picks[hs[k]], p = x && x.p; return p === 'lone' || (p && p !== w && order.indexOf(p) >= 0) ? p : null; }
    for (; i < hs.length; i++) {
      var h = hs[i], w = wolfOn(i), pk = pickOn(i, w); if (!pk || !all(h)) break;
      var side = pk === 'lone' ? [w] : [w, pk], oth = order.filter(function (p) { return side.indexOf(p) < 0; }), lo = function (a) { return Math.min.apply(null, a.map(function (p) { return net[p][h]; })); }, a = lo(side), b = lo(oth);
      var win = a < b ? side : b < a ? oth : [], each = !win.length ? 0 : pk === 'lone' ? (a < b ? 4 : 1) : a < b ? 2 : 3; win.forEach(function (p) { pts[p] += each; });
      rows.push({ h: h, wolf: w, pick: pk, side: side, oth: oth, a: a, b: b, win: win, each: each, pts: Object.assign({}, pts) });
    }
    var done = hs.length > 0 && i === hs.length, top = Math.max.apply(null, order.map(function (p) { return pts[p]; })), W = done ? null : wolfOn(i);
    return { order: order, men: n, holes: hs, full: full, left: hs.slice(full), rows: rows, pts: pts, thru: i, done: done, next: done ? null : hs[i], wolf: W, pick: done ? null : pickOn(i, W), late: !done && all(hs[i]),
      last: !done && i >= full, lead: order.filter(function (p) { return pts[p] === top; }), top: top };
  };
  // -> the sums above with amt, won { name: $ }, paid; or null. wait = the picks aren't in yet, so nothing can be said about points or money.
  window.wolfNight = function (d) {
    var c = d && d.roundType === 'Casual' && d.night, amt = c ? Number((c.pots || {}).wolf) || 0 : 0; if (!c || c.fmt !== 'own' || (!amt && !(c.fun && c.fun.wolf)) || (d.cards || []).length < 3 || d.cards.length > 5) return null;
    var k = window.nightIso ? nightIso(d) : '', L = P.n === k && P.L || c.wolfPicks || null, B = wolfCalc(d.cards, c.wolf, L || {});
    B.amt = amt; B.night = k; B.wait = !L; B.err = P.n === k && P.err; B.paid = amt; B.won = {};
    B.order.forEach(function (p) { B.won[p] = B.done && B.lead.indexOf(p) >= 0 ? amt * B.men / B.lead.length : 0; });
    return B;
  };

  // ---- picks everybody sees ----
  function post(route, b) {
    var ctl = window.AbortController ? new AbortController() : null, t = ctl ? setTimeout(function () { ctl.abort(); }, 15000) : null;
    return fetch(URL_ + route, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(b), signal: ctl ? ctl.signal : undefined })
      .then(function (r) { return r.json(); }).then(function (j) { clearTimeout(t); return j; }, function (x) { clearTimeout(t); throw x; });
  }
  function take(L) { var was = JSON.stringify(P.L), e0 = P.err; P.L = L; P.at = Date.now(); P.err = false; return e0 || was !== JSON.stringify(L); }
  function again() { draw(); try { if (window.renderTonightCard) renderTonightCard(window.data); } catch (x) { console.error(x); } if (localStorage.getItem('tab') === 'settle' && window.renderSettle) renderSettle(); }
  function fetchPicks(k) {
    if (P.n !== k) P = { n: k, L: null, at: 0, busy: false, err: false, sq: 0 };
    if (P.busy || busy) return; var Q = P, sq = ++Q.sq; Q.busy = true;
    post('list', { night: k }).then(function (j) { if (!j || !j.ok || !j.picks) throw new Error('no answer'); Q.busy = false; if (Q === P && sq === Q.sq && take(j.picks)) again(); },
      function () { Q.busy = false; Q.at = Date.now(); if (Q === P && !Q.err) { Q.err = true; again(); } });
  }
  function tick() { if (document.hidden) return; var B = wolfNight(window.data); if (B && (P.n !== B.night || Date.now() - P.at > (B.done ? 60000 : 7000))) fetchPicks(B.night); }
  setInterval(tick, 2000); document.addEventListener('visibilitychange', tick);
  function lock() {
    var B = wolfNight(window.data), a = auth(); if (!B || !sel || busy || B.done) return;
    if (!a) { say = 'Sign in to lock in the pick.'; draw(); return; }
    busy = true; say = ''; P.sq++; draw();
    post('pick', { token: a.token, night: B.night, hole: B.next, wolf: B.wolf, pick: sel, by: a.name }).then(function (j) {
      busy = false; if (j && j.picks) take(j.picks); if (!j || !j.ok) say = (j && j.error) || 'That didn\u2019t save. Try again.'; else { edit = forW = false; sel = ''; } again();
    }, function () { busy = false; say = 'That didn\u2019t save. Check your signal and try again.'; draw(); });
  }

  // ---- the wolf's own phone, above the Tonight card (somebody else's after "Pick for") ----
  function pickHtml(B, y) {
    if (!B || B.done || B.wait || !B.holes.length || (B.wolf !== y && !forW)) return '';
    var mine = B.wolf === y, W = B.wolf, nm = function (p) { return p === y ? 'you' : p; }, You = mine ? 'You' : W, oth = B.order.filter(function (p) { return p !== W; }), lone = sel === 'lone', hole = 'Hole ' + B.next;
    var on = function (p) { var c = (window.data.cards || []).filter(function (x) { return x.name === p; })[0]; return c ? c.holes.filter(function (x) { return Number(x.hole) === B.next; })[0] || {} : {}; }, par = on(W).par;
    if (B.pick && !edit) {
      var al = B.pick === 'lone', ag = al ? oth : oth.filter(function (p) { return p !== B.pick; });
      return '<div class="card wf wf-in"><div><small>' + hole + ', locked in</small><b>' + e(al ? (mine ? 'You\u2019re' : W + ' is') + ' alone' : You + ' and ' + nm(B.pick)) + '</b><span>against ' + e(J(ag.map(nm))) + '</span></div><button type="button" class="su-link" data-wfx="edit">Change</button></div>';
    }
    var s = function (p) { var k = num(on(p).s) || 0; return !k ? 'No stroke' : k < 0 ? 'Gives ' + (-k) : k + (k === 1 ? ' stroke' : ' strokes'); }, L = B.left, rest = sel && !lone ? oth.filter(function (p) { return p !== sel; }) : oth;
    var line = edit ? 'The pick is still ' + (B.pick === 'lone' ? (mine ? 'you' : W) + ' alone' : (mine ? 'you' : W) + ' and ' + nm(B.pick)) + ' until you lock in a new one.'
      : B.late ? 'Everybody\u2019s done with this hole, but ' + (mine ? 'your' : W + '\u2019s') + ' pick never got locked in. Put in the one ' + (mine ? 'you' : W) + ' made.'
      : B.last && mine ? 'Last place is the wolf on ' + J(L.map(String)) + ', and ' + (B.order.filter(function (p) { return B.pts[p] === B.pts[W]; }).length > 1 ? 'you\u2019re tied for last' : 'you\u2019re last') + ' with ' + ptsT(B.pts[W]) + '. Tee off first, then pick.'
      : mine ? 'Tee off first, watch the rest, then pick.' : W + ' is the wolf. This locks in the pick for everybody.';
    return '<div class="card wf"><div class="wf-h"><small>' + hole + (par ? ', par ' + e(par) : '') + '</small><b>' + (mine ? 'You\u2019re the wolf' : 'Pick for ' + e(W)) + '</b><span>' + e(line) + '</span></div>' +
      '<div class="wf-g" role="group" aria-label="Pick the partner">' + oth.map(function (p) { return '<button type="button" data-wf="' + e(p) + '" aria-pressed="' + (sel === p) + '" class="' + (sel === p ? 'on' : '') + '"><b>' + (p === y ? 'You' : e(p)) + '</b><small>' + s(p) + '</small></button>'; }).join('') + '</div>' +
      '<button type="button" data-wf="lone" aria-pressed="' + lone + '" class="wf-l' + (lone ? ' on' : '') + '"><b>Go it alone</b><small>' + e(You) + ' against all ' + oth.length + '</small></button>' +
      '<div class="wf-s">' + (!sel ? '<p><span>With a partner</span><b>Win 2 each, lose 3 each</b></p><p><span>Alone</span><b>Win 4, lose 1 each</b></p>'
        : lone ? '<p><span>' + (mine ? 'You win' : e(W) + ' wins') + '</span><b>4 points for ' + e(nm(W)) + '</b></p><p><span>They win</span><b>1 point each for ' + e(J(oth.map(nm))) + '</b></p>'
        : '<p><span>' + (mine ? 'You two win' : e(W + ' and ' + nm(sel)) + ' win') + '</span><b>2 points each</b></p><p><span>They win</span><b>3 ' + (rest.length > 1 ? 'each ' : '') + 'for ' + e(J(rest.map(nm))) + '</b></p>') + '</div>' +
      (say ? '<div class="hb-say" role="alert">' + e(say) + '</div>' : '') +
      '<button type="button" class="en-save" data-wfx="lock"' + (sel && !busy ? '' : ' disabled') + '>' + (busy ? 'Locking it in\u2026' : !sel ? 'Pick a partner or go alone' : 'Lock it in: ' + e(lone ? (mine ? 'alone' : W + ' alone') : (mine ? 'you' : W) + ' and ' + nm(sel))) + '</button>' +
      (edit ? '<button type="button" class="su-link wf-no" data-wfx="no">Keep ' + (B.pick === 'lone' ? 'going alone' : e(nm(B.pick))) + '</button>' : !mine ? '<button type="button" class="su-link wf-no" data-wfx="no">Never mind</button>' : '') + '</div>';
  }

  // ---- the Wolf card on the Individual tab ----
  function nextWolf(B, p) { for (var k = B.thru + 1; k < B.full; k++) if (B.order[k % B.men] === p) return B.holes[k]; return ''; }
  window.wolfHtml = function (d) {
    var B = wolfNight(d); if (!B) return ''; var y = me(), nm = function (p) { return p === y ? 'You' : p; }, low = function (p) { return p === y ? 'you' : p; }, O = !!open.h, top, body;
    top = '<div class="card hb-m skn wfc"><div class="hb-top"><b>Wolf</b><span class="hb-x">' + (B.done && !B.wait ? 'Final' : '') + '</span></div><div class="hb-k">' + (B.amt ? '$' + B.amt + ' a man, $' + B.amt * B.men + ' pot to the most points' : 'Just for fun, most points wins') + (d.night.hcp === 'gross' ? ', gross scores' : '') + '</div>';
    if (B.wait) return top + '<div class="hb-s"><span><b>' + (B.err ? 'Couldn\u2019t load the picks. Trying again.' : 'Getting the picks\u2026') + '</b></span></div></div>';
    var turns = !B.done && B.thru + 1 < B.full, when = function (p) { return !turns ? 0 : B.wolf === p ? -1 : Number(nextWolf(B, p)) || 99; }; // while turns are left: whoever is the wolf soonest on top, men without another turn last, by points
    var L = B.order.slice().sort(function (a, b) { return when(a) - when(b) || B.pts[b] - B.pts[a] || (b === y) - (a === y) || B.order.indexOf(a) - B.order.indexOf(b); }), mine = B.wolf === y, oth = B.done ? [] : B.order.filter(function (p) { return p !== B.wolf && p !== B.pick; });
    body = B.done ? '<b>' + e(J(B.lead.map(function (p, k) { return k ? low(p) : nm(p); }))) + (B.lead.length > 1 ? (B.amt ? ' split it' : ' tie') : B.lead[0] === y ? ' win' : ' wins') + ' with ' + ptsT(B.top) + '</b>'
      : '<b>' + (mine ? 'You\u2019re' : e(B.wolf) + ' is') + ' the wolf on ' + B.next + '<small>' + (!B.pick ? (B.late ? 'The hole is done, but the pick never got locked in' : (B.last ? 'Last place is the wolf on ' + J(B.left.map(String)) + '. ' : '') + (mine ? 'Pick at the top of the page' : 'No partner picked yet'))
        : B.pick === 'lone' ? 'Alone against ' + e(J(oth.map(low))) : 'With ' + e(low(B.pick)) + ', against ' + e(J(oth.map(low)))) + '</small></b>';
    return top + '<div class="hb-s"><span>' + body + '</span><span class="hb-x">' + (!B.done && B.thru ? 'Thru ' + B.thru : '') + '</span></div>' +
      '<table class="skn-m"><tr><th></th><th>Points</th><th>' + (B.done ? (B.amt ? 'Up/down' : '') : turns ? 'Next wolf' : '') + '</th></tr>' + L.map(function (p) {
        var c = Math.round((B.won[p] - B.amt) * 100);
        return '<tr' + (p === y ? ' class="me"' : '') + '><td>' + e(nm(p)) + '</td><td class="wf-p' + (turns && B.top && B.pts[p] === B.top ? ' ld' : '') + '">' + B.pts[p] + '</td>' + (B.done ? (B.amt ? '<td class="' + (c > 0 ? 'up' : c < 0 ? 'dn' : '') + '"><b>' + (c > 0 ? '+' : c < 0 ? '\u2212' : '') + cash(c) + '</b></td>' : '<td></td>') : '<td>' + (B.wolf === p ? '<b class="wf-now">This hole</b>' : nextWolf(B, p) ? 'Hole ' + nextWolf(B, p) : '') + '</td>') + '</tr>'; }).join('') + '</table>' +
      (!B.done && !mine && y && !(B.pick && forW) ? '<button type="button" class="su-link wf-for" data-wfx="for">' + (B.pick ? 'Change ' + e(B.wolf) + '\u2019s pick' : B.late ? 'Put in ' + e(B.wolf) + '\u2019s pick' : e(B.wolf) + ' can\u2019t get to a phone? Pick for ' + e(B.wolf)) + '</button>' : '') +
      (B.thru ? '<button type="button" class="hb-o" data-wfo="1" aria-expanded="' + O + '">' + (O ? 'Hide the holes' : 'Hole by hole') + '</button>' : '') +
      (O && B.thru ? '<table class="hb-t skn-t wf-t"><tr><th>Hole</th><th>Wolf</th><th>' + (d.night.hcp === 'gross' ? 'Gross' : 'Net') + '</th><th>Won it</th><th>Each</th></tr>' + B.rows.map(function (r) { return '<tr><td>' + r.h + '</td><td>' + '<b>' + e(nm(r.wolf)) + '</b>' + (r.pick === 'lone' ? ' alone' : ' + ' + e(low(r.pick))) + '</td><td>' + Math.min(r.a, r.b) + ' v ' + Math.max(r.a, r.b) + '</td><td class="' + (r.win.length ? 'w' : '') + '">' + (r.win.length ? e(r.win.map(function (p, k) { return k ? low(p) : nm(p); }).join(', ')) : 'Tied') + '</td><td>' + (r.each ? '+' + r.each : '0') + '</td></tr>'; }).join('') + '</table><div class="hb-k wf-k">' + (d.night.hcp === 'gross' ? 'The' : 'Net is the') + ' best ball on each side, the lower one first.</div>' : '') + '</div>';
  };
  function cash(c) { c = Math.abs(c); return '$' + (c % 100 ? (c / 100).toFixed(2) : c / 100); }

  // ---- the tile on the Tonight card ----
  window.wolfTile = function (B, y, tile) {
    var L = B.lead, inn = y in B.pts, lead = L.indexOf(y) >= 0, who = e(L.length > 2 ? L.length + ' tied' : J(L)), has = L.length === 1 ? ' has ' : L.length > 2 ? ' with ' : ' have ';
    if (B.wait) return tile('wolf', 'Wolf', B.err ? 'No signal' : 'Checking\u2026', B.amt ? '$' + B.amt * B.men + ' pot' : 'Just for fun');
    if (B.done) {
      var c = inn ? Math.round((B.won[y] - B.amt) * 100) : 0;
      if (!inn || !B.amt) return tile('wolf', 'Wolf', inn ? ptsT(B.pts[y]) : who + (L.length > 1 ? ' tie' : ' wins'), lead ? (L.length > 1 ? 'Tied for the most' : 'You win') : who + ' had ' + B.top, lead ? 'win' : '');
      return tile('wolf', 'Wolf', c ? (c > 0 ? 'Up ' : 'Down ') + cash(c) : 'Even', ptsT(B.pts[y]) + ', ' + (lead ? (L.length > 1 ? 'tied for the most' : 'the most') : who + ' had ' + B.top), c > 0 ? 'win' : c < 0 ? 'loss' : '');
    }
    return tile('wolf', 'Wolf', inn ? ptsT(B.pts[y]) : B.thru ? who + ' ' + B.top : 'Not started', (inn && B.thru && B.top ? (lead ? (L.length > 1 ? 'Tied for the lead' : 'You lead') : who + has + B.top) + ' \u00b7 ' : '') + (B.wolf === y ? 'you\u2019re the wolf on ' : e(B.wolf) + ' is the wolf on ') + B.next, lead && B.top ? 'win' : '');
  };

  function put(id, h) { var b = document.getElementById(id); if (b && b.innerHTML !== h && b._h !== h) { b.innerHTML = h; b._h = h; } }   // only when it changed, so a tap is never lost
  function draw() {
    var d = window.data, B = d ? wolfNight(d) : null, k = B ? B.night + '|' + B.next + '|' + B.wolf : ''; if (k !== hole0) { hole0 = k; sel = say = ''; edit = forW = false; }
    put('wolf', B ? wolfHtml(d) : ''); put('wolfpick', pickHtml(B, me())); if (B && P.n !== B.night) tick();
  }
  window.wolfDraw = draw;
  document.addEventListener('click', function (ev) {
    var t = ev.target.closest && ev.target.closest('[data-wf],[data-wfo],[data-wfx]'); if (!t || busy) return; var x = t.getAttribute('data-wfx');
    if (x === 'lock') { lock(); return; }
    if (x) { edit = x === 'edit'; if (x !== 'edit') forW = x === 'for'; sel = say = ''; if (x === 'for') scrollTo(0, 0); } else if (t.hasAttribute('data-wfo')) open.h = !open.h; else { sel = t.getAttribute('data-wf'); say = ''; }
    draw(); var f = t.hasAttribute('data-wf') ? document.querySelector('[data-wf="' + t.getAttribute('data-wf').replace(/["\\]/g, '\\$&') + '"]') : t.hasAttribute('data-wfo') ? document.querySelector('[data-wfo]') : null; if (f) f.focus({ preventScroll: true });
  });
})();
