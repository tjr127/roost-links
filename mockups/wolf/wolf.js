/* MOCKUP (Jan 2027): Wolf on casual nights. Rules: Ty, Dec 3 and Dec 31, 2026. Not the real build. */
(function () {
  var open = {}, e = function (s) { return esc(s); }, num = function (v) { return v === '' || v === null || v === undefined || isNaN(Number(v)) ? null : Number(v); };
  function me() { try { return (JSON.parse(localStorage.getItem('roostAuth') || '{}') || {}).name || ''; } catch (x) { return ''; } }
  function J(a) { return a.length < 3 ? a.join(' and ') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]; }
  function mock() { try { return JSON.parse(localStorage.getItem('roostWolfMock') || '{}'); } catch (x) { return {}; } }
  // order = who's the wolf on 1, 2, 3...; picks = { hole: partner's name or 'lone' }
  window.wolfCalc = function (d, order, picks) {
    var cards = d.cards || [], n = order.length, hs = ((cards[0] || {}).holes || []).map(function (x) { return Number(x.hole); }), full = Math.floor(hs.length / n) * n;
    var net = {}; cards.forEach(function (c) { net[c.name] = {}; c.holes.forEach(function (x) { if (num(x.g) !== null) net[c.name][Number(x.hole)] = num(x.n); }); });
    var pts = {}, rows = [], i = 0, tieLast = false; order.forEach(function (p) { pts[p] = 0; });
    var wolfOn = function (k) { if (k < full) return order[k % n]; var lo = Math.min.apply(null, order.map(function (p) { return pts[p]; })), L = order.filter(function (p) { return pts[p] === lo; }); if (L.length > 1) tieLast = true; return L[0]; };
    for (; i < hs.length; i++) {
      var h = hs[i], w = wolfOn(i), pk = picks[h]; if (!pk || order.some(function (p) { return !(h in net[p]); })) break;
      var side = pk === 'lone' ? [w] : [w, pk], oth = order.filter(function (p) { return side.indexOf(p) < 0; }), lo = function (a) { return Math.min.apply(null, a.map(function (p) { return net[p][h]; })); }, a = lo(side), b = lo(oth);
      var win = a < b ? side : b < a ? oth : [], each = !win.length ? 0 : pk === 'lone' ? (win === side ? 4 : 1) : win === side ? 2 : 3; win.forEach(function (p) { pts[p] += each; });
      rows.push({ h: h, wolf: w, pick: pk, side: side, oth: oth, a: a, b: b, win: win, wolfWon: win === side, each: each, pts: Object.assign({}, pts) });
    }
    var done = i === hs.length, top = Math.max.apply(null, order.map(function (p) { return pts[p]; }));
    return { order: order, holes: hs, full: full, rows: rows, pts: pts, thru: i, done: done, next: done ? null : hs[i], wolf: done ? null : wolfOn(i), last: !done && i >= full, lead: order.filter(function (p) { return pts[p] === top; }), top: top, tieLast: tieLast };
  };
  window.wolfNight = function (d) {
    var c = d && d.roundType === 'Casual' && d.night, amt = c ? Number((c.pots || {}).wolf) || 0 : 0; if (!amt) return null;
    var m = mock(), B = wolfCalc(d, m.order || c.wolf, m.picks || {}); B.amt = amt; B.men = B.order.length; B.pick = B.next ? (m.picks || {})[B.next] : null;
    B.won = {}; B.order.forEach(function (p) { B.won[p] = B.done && B.lead.indexOf(p) >= 0 ? amt * B.men / B.lead.length : 0; }); B.paid = amt; return B;
  };
  function ptsT(n) { return n + (n === 1 ? ' point' : ' points'); }
  function rank(B, y) { return B.order.slice().sort(function (a, b) { return B.pts[b] - B.pts[a] || (b === y) - (a === y) || B.order.indexOf(a) - B.order.indexOf(b); }); }
  function place(B, p) { var v = B.pts[p], up = B.order.filter(function (q) { return B.pts[q] > v; }).length + 1, t = B.order.filter(function (q) { return B.pts[q] === v; }).length > 1; return (t ? 'T' : '') + up + (['', 'st', 'nd', 'rd'][up] || 'th'); }
  window.wolfPlace = place;
  function nextWolf(B, p) { for (var k = B.thru; k < B.full; k++) if (B.order[k % B.men] === p) return B.holes[k]; return ''; }

  // ---- the wolf's own phone, above the Tonight card ----
  var sel = '', forW = false, edit = false;
  window.wolfSel = function (v) { sel = v; draw(); };
  function pickHtml(B, y) {
    if (!B || B.done || !B.next || B.wolf !== y && !forW) return '';
    var me1 = B.wolf === y, W = B.wolf, you = me1 ? 'you' : e(W), You = me1 ? 'You' : e(W), oth = B.order.filter(function (p) { return p !== W; }), lone = sel === 'lone', hole = 'Hole ' + B.next, card = (data.cards[0].holes.filter(function (x) { return Number(x.hole) === B.next; })[0] || {}), par = card.par;
    if (B.pick && !edit) { var al = B.pick === 'lone', ot = oth.filter(function (p) { return p !== B.pick; });
      return '<div class="card wf wf-in"><div><small>' + hole + ', locked in</small><b>' + (al ? (me1 ? 'You\u2019re' : e(W) + ' is') + ' alone' : You + ' and ' + e(B.pick)) + '</b><span>against ' + e(J(al ? oth : ot)) + '</span></div><button type="button" class="su-link" data-wfx="edit">Change</button></div>'; }
    var st = function (p) { var c = (data.cards || []).filter(function (x) { return x.name === p; })[0], q = c && c.holes.filter(function (x) { return Number(x.hole) === B.next; })[0], g = q ? num(q.s !== undefined ? q.s : q.strokes) : null; return window.WOLF_STROKES ? WOLF_STROKES(p, B.next) : g || 0; };
    var s = function (p) { var k = st(p); return k ? k + (k === 1 ? ' stroke' : ' strokes') : 'No stroke'; };
    return '<div class="card wf"><div class="wf-h"><small>' + hole + (par ? ', par ' + par : '') + '</small><b>' + (me1 ? 'You\u2019re the wolf' : 'Pick for ' + e(W)) + '</b><span>' + (edit ? 'The pick is still ' + (B.pick === 'lone' ? you + ' alone' : you + ' and ' + e(B.pick)) + ' until you lock in a new one.' : B.last && me1 ? 'Last place is the wolf on 17 and 18, and you\u2019re last with ' + ptsT(B.pts[W]) + '. Tee off first, then pick.' : me1 ? 'Tee off first, watch the rest, then pick.' : e(W) + ' is the wolf. This locks in the pick for everybody.') + '</span></div>' +
      '<div class="wf-g" role="group" aria-label="Pick your partner">' + oth.map(function (p) { return '<button type="button" data-wf="' + e(p) + '" aria-pressed="' + (sel === p) + '" class="' + (sel === p ? 'on' : '') + '"><b>' + (p === y ? 'You' : e(p)) + '</b><small>' + s(p) + '</small></button>'; }).join('') + '</div>' +
      '<button type="button" data-wf="lone" aria-pressed="' + lone + '" class="wf-l' + (lone ? ' on' : '') + '"><b>Go it alone</b><small>' + You + ' against all ' + oth.length + '</small></button>' +
      '<div class="wf-s">' + (!sel ? '<p><span>With a partner</span><b>Win 2 each, lose 3 each</b></p><p><span>Alone</span><b>Win 4, lose 1 each</b></p>' : lone ? '<p><span>' + (me1 ? 'You win' : e(W) + ' wins') + '</span><b>4 points for ' + you + '</b></p><p><span>They win</span><b>1 point each for ' + e(J(oth)) + '</b></p>' : '<p><span>' + (me1 ? 'You two win' : e(W) + ' and ' + e(sel) + ' win') + '</span><b>2 points each</b></p><p><span>They win</span><b>3 each for ' + e(J(oth.filter(function (p) { return p !== sel; }).map(function (p) { return p === y ? 'you' : p; }))) + '</b></p>') + '</div>' +
      '<button type="button" class="en-save"' + (sel ? '' : ' disabled') + '>' + (!sel ? 'Pick a partner or go alone' : lone ? 'Lock it in: ' + (me1 ? 'alone' : e(W) + ' alone') : 'Lock it in: ' + you + ' and ' + e(sel)) + '</button>' + (edit ? '<button type="button" class="su-link wf-no" data-wfx="no">Keep ' + (B.pick === 'lone' ? 'going alone' : e(B.pick)) + '</button>' : !me1 ? '<button type="button" class="su-link wf-no" data-wfx="no">Never mind</button>' : '') + '</div>';
  }
  // ---- the Wolf card on the Individual tab ----
  window.wolfHtml = function (d) {
    var B = wolfNight(d); if (!B) return ''; var y = me(), nm = function (p) { return p === y ? 'You' : p; }, L = rank(B, y), pot = B.amt * B.men, O = !!open.h, al = B.pick === 'lone', oth = B.wolf ? B.order.filter(function (p) { return p !== B.wolf && p !== B.pick; }) : [];
    var who = B.wolf === y ? 'You\u2019re' : e(B.wolf) + ' is';
    var head = B.done ? '<b>' + e(J(B.lead.map(nm))) + (B.lead.length > 1 ? ' split it' : B.lead[0] === y ? ' win' : ' wins') + ' with ' + ptsT(B.top) + '</b>' :
      '<b>' + who + ' the wolf on ' + B.next + '<small>' + (!B.pick ? (B.last ? 'Last place is the wolf on 17 and 18. ' : '') + (B.wolf === y ? 'Pick at the top of the page' : 'No partner picked yet') : al ? 'Alone against ' + e(J(oth.map(nm))) : 'With ' + e(nm(B.pick)) + ', against ' + e(J(oth.map(nm)))) + '</small></b>';
    return '<div class="card hb-m skn wfc"><div class="hb-top"><b>Wolf</b><span class="hb-x">' + (B.done ? 'Final' : '') + '</span></div><div class="hb-k">$' + B.amt + ' a man, $' + pot + ' pot to the most points</div>' +
      '<div class="hb-s"><span>' + head + '</span><span class="hb-x">' + (B.done ? '' : B.thru ? 'Thru ' + B.thru : '') + '</span></div>' +
      '<table class="skn-m"><tr><th></th><th>Points</th><th>' + (B.done ? 'Up/down' : B.thru < B.full ? 'Next wolf' : '') + '</th></tr>' + L.map(function (p) {
        var c = B.won[p] - B.amt; return '<tr' + (p === y ? ' class="me"' : '') + '><td>' + e(nm(p)) + '</td><td class="wf-p">' + B.pts[p] + '</td>' + (B.done ? '<td class="' + (c > 0 ? 'up' : 'dn') + '"><b>' + (c > 0 ? '+$' : '\u2212$') + Math.abs(c) + '</b></td>' : '<td>' + (B.wolf === p ? '<b class="wf-now">This hole</b>' : nextWolf(B, p) ? 'Hole ' + nextWolf(B, p) : '') + '</td>') + '</tr>'; }).join('') + '</table>' +
      (!B.done && !B.pick && B.wolf !== y ? '<button type="button" class="su-link wf-for" data-wfx="for">' + e(B.wolf) + ' can\u2019t get to a phone? Pick for ' + e(B.wolf) + '</button>' : '') +
      (B.thru ? '<button type="button" class="hb-o" data-wfo="1" aria-expanded="' + O + '">' + (O ? 'Hide the holes' : 'Hole by hole') + '</button>' : '') +
      (O ? '<table class="hb-t skn-t wf-t"><tr><th>Hole</th><th>Wolf</th><th>Net</th><th>Won it</th><th>Each</th></tr>' + B.rows.map(function (r) { return '<tr><td>' + r.h + '</td><td>' + e(nm(r.wolf)) + (r.pick === 'lone' ? ' alone' : ' + ' + e(r.pick === y ? 'you' : r.pick)) + '</td><td>' + Math.min(r.a, r.b) + ' v ' + Math.max(r.a, r.b) + '</td><td class="' + (r.win.length ? 'w' : '') + '">' + (r.win.length ? e(r.win.map(nm).join(', ')) : 'Tied') + '</td><td>' + (r.each ? '+' + r.each : '0') + '</td></tr>'; }).join('') + '</table><div class="hb-k wf-k">Net is the best ball on each side.</div>' : '') + '</div>';
  };
  window.wolfTile = function (B, y, tile) {
    var L = B.lead, mine = B.pts[y], lead = L.indexOf(y) >= 0;
    if (B.done) { var c = B.won[y] - B.amt; return tile('wolf', 'Wolf', (c > 0 ? 'Up $' : 'Down $') + Math.abs(c), ptsT(mine) + ', ' + (lead ? 'the most' : e(J(L)) + ' had ' + B.top), c > 0 ? 'win' : 'loss'); }
    return tile('wolf', 'Wolf', ptsT(mine), (lead ? (L.length > 1 ? 'Tied for the lead' : 'You lead') : e(J(L)) + (L.length > 1 ? ' have ' : ' has ') + B.top) + ' \u00b7 ' + (B.wolf === y ? 'you\u2019re the wolf on ' : e(B.wolf) + ' is the wolf on ') + B.next, lead ? 'win' : '');
  };
  function draw() {
    var d = window.data, b = document.getElementById('wolf'), p = document.getElementById('wolfpick'), B = d && wolfNight(d);
    if (!p) { p = document.createElement('div'); p.id = 'wolfpick'; var t = document.getElementById('tncard'); t.parentNode.insertBefore(p, t); }
    if (b) b.innerHTML = B ? wolfHtml(d) : ''; var tab = localStorage.getItem('tab') || ''; p.innerHTML = /admin/.test(tab) ? '' : pickHtml(B, me());
  }
  window.wolfDraw = draw;
  document.addEventListener('click', function (ev) { var t = ev.target.closest && ev.target.closest('[data-wf],[data-wfo],[data-wfx]'); if (!t) return; var x = t.getAttribute('data-wfx'); if (x) { edit = x === 'edit'; forW = x === 'for'; sel = ''; if (x === 'for') scrollTo(0, 0); } else if (t.hasAttribute('data-wfo')) open.h = !open.h; else sel = t.getAttribute('data-wf'); draw(); });
})();
