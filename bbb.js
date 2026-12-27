/*
 * Garbage side game (the group's name for Bingo Bango Bongo). See claude/bbb-side-game.md.
 * Real scoring since Nov 25, 2026: everything comes from the server (?api=garbage, worked out from GSPro's shots).
 *   FO Furthest Out · CTP Closest to Pin · LP Longest Putt. $1 a player, leader takes the pot, a tie carries it over.
 * Admin > Garbage: switch, who's in, pot carried in, hand-set winners for a hole, end the night (POST action 'garbage').
 * When on: Garbage pill + page (section #bbb), "Garb" column on Individual, Garbage tile on the Tonight card.
 * Code ids keep the old "bbb" names; inside, bi / ba / bo = FO / CTP / LP.
 */
(function () {
  function e(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function d() { return window.data || {}; }
  function short(n) { return n; }   // Dec 27 (Ty): names, like every other tab (were the Players-tab initials)
  try { localStorage.removeItem('bbbCfg'); } catch (x) {}   // the Nov 24 preview kept its settings on the phone

  // ---- server state ----
  var G = null, gAt = 0, gBusy = false, gErr = '', PAST = {}, pastBusy = {}, timer = null, saveT = null, saving = false;
  // Nov 27 fix (Ty: the switch flipped back after a few seconds): a refresh that started before a tap, or lands
  // while a change is waiting to save, must not overwrite what the admin just did. lastLocal = time of the last tap.
  var lastLocal = 0;
  function busyLocal() { return saving || !!pend || Date.now() - lastLocal < 2500; }
  function take(g, sentAt) {   // accept a server state only if it can't undo a newer local change
    if (!g) return;
    if (sentAt < lastLocal || busyLocal()) return;
    if (G && (g.rev || 0) < (G.rev || 0) && g.night === G.night) return;
    G = g;
  }
  function auth() { try { return (window.RL && RL.user && RL.user()) || null; } catch (x) { return null; } }
  function load(force) {
    if (gBusy || !window.RL || !RL.get) return;
    if (!force && Date.now() - gAt < 10000) return;
    if (G && busyLocal()) return;
    gBusy = true;
    var sent = Date.now();
    RL.get('garbage').then(function (j) { if (!G) G = j.garbage || null; else take(j.garbage, sent); gErr = ''; }, function () { gErr = 'Couldn\'t reach the server.'; })
      .then(function () { gBusy = false; gAt = Date.now(); refresh(); });
  }
  function maybeLoad(want) {
    var b = d().garbage;
    if (!G) { if (want || (b && b.on)) load(true); return; }
    if (b && (b.rev || 0) > (G.rev || 0) && Date.now() - gAt > 3000) load(true);   // the board has seen a newer setting than we hold
    else if (G.on || want) load(false);
  }
  function vis(id) { var s = document.getElementById(id); return !!s && !s.classList.contains('hide'); }
  if (!timer) timer = setInterval(function () {   // while a Garbage night is running, keep up with it
    if (document.hidden || !G || !G.on || G.final || busyLocal()) return;
    if (vis('bbb') || vis('field') || vis('tonight') || vis('teams') || vis('settle') || document.body.classList.contains('adm')) load(false);
  }, 15000);

  // server state -> what the page draws (bi / ba / bo = FO / CTP / LP)
  function adapt(g) {
    var all = (g.holes || []).map(function (h) {
      return { n: h.n, par: h.par, done: !!h.done, bi: h.fo, ba: h.ct, bo: h.lp, biT: h.foT || [], baT: h.ctT || [], boT: h.lpT || [], biD: h.foD, baD: h.ctD, boD: h.lpD, tag: h.tag || '', foX: h.foX || 0, push: !!h.push,
        note: h.note || '', src: h.src || '', foV: h.foV, ctV: h.ctV, lpV: h.lpV, wait: h.wait || [], prov: !!h.prov && !h.done, inN: h['in'] || 0 };
    });
    // Dec 4 (live board): points from holes still in play are provisional ("so far"). t = final + so far, so every total on
    // the page, the Individual column and the Tonight tile move as players go; ft = final only, pt = so far only.
    var pv = (!g.final && g.prov) || {}, provN = g.final ? 0 : (g.provN || 0);
    var pts = {}; (g.players || []).forEach(function (p) { var x = (g.pts || {})[p] || {}, q = pv[p] || {}; pts[p] = { bi: x.fo || 0, ba: x.ct || 0, bo: x.lp || 0, nb: x.nb || 0, ft: x.t || 0, pbi: q.fo || 0, pba: q.ct || 0, pbo: q.lp || 0, pt: q.t || 0, t: Math.round(((x.t || 0) + (q.t || 0)) * 100) / 100 }; });
    var ord0 = (g.order || []).filter(function (p) { return pts[p]; }).concat((g.players || []).filter(function (p) { return (g.order || []).indexOf(p) < 0; }));
    if (provN) ord0 = ord0.map(function (p, i) { return { p: p, i: i }; }).sort(function (a, b) { return pts[b.p].t - pts[a.p].t || a.i - b.i; }).map(function (o) { return o.p; });
    return { ps: g.players || [], total: g.total || all.length, all: all, holes: all.filter(function (h) { return h.done; }), pts: pts, order: ord0, provN: provN, bests: g.bests || null,
      left: g.left || 0, final: !!g.final, pot: g.pot || 0, carry: g.carry || 0, bonus: g.bonus || null, pushed: g.pushed || 0, label: g.label || '', nb: g.nb || {}, best: g.nightBest || {} };
  }
  window.bbbOn = function () { return !!(G && G.on && (G.players || []).length >= 2); };
  window.bbbLoaded = function () { return !!G; };   // Settle up waits for this
  window.bbbState = function () { return adapt(G || {}); };
  // Ties split the point (Ty, Nov 28): points can be 0.5, 0.33…; show them as fractions.
  function fp(n) {
    n = Number(n) || 0; var w = Math.floor(n + 1e-6), f = Math.round((n - w) * 100);
    if (!f) return String(w);
    var g = { 50: '½', 33: '⅓', 67: '⅔', 25: '¼', 75: '¾', 20: '⅕', 40: '⅖', 60: '⅗', 80: '⅘', 17: '⅙', 83: '⅚' }[f];
    return g ? (w ? w + g : g) : String(Math.round(n * 10) / 10);
  }
  window.garbPts = fp;
  function won(ho, k, p) { return ho[k] === p || (ho[k + 'T'] || []).indexOf(p) >= 0; }
  function wnr(ho, k) { return ho[k] ? e(short(ho[k])) : (ho[k + 'T'] || []).map(function (q) { return e(short(q)); }).join(' & '); }
  function tiedTxt(ho, k) { return (ho[k + 'T'] || []).length ? 'tied, ' : ''; }
  function leaders(s) { var top = s.order.length ? s.pts[s.order[0]].t : 0; return s.order.filter(function (p) { return s.pts[p].t === top && top > 0; }); }

  // ---- Board: pill + "Garb" column on Individual ----
  function syncPill() { var b = document.getElementById('bbbpill'); if (b) b.classList.toggle('hide', !window.bbbOn()); }
  window.bbbSyncPill = syncPill;
  window.bbbAfterField = function () {
    maybeLoad(false);
    syncPill();
    var row = document.getElementById('bbbrow'), bc = document.getElementById('bbbcard'), on = window.bbbOn();
    if (row) row.classList.toggle('on', on);
    if (bc) bc.innerHTML = '';   // the Garbage status lives on the Tonight card
    var t = document.querySelector('#fieldcard table.fld');
    if (!on || !t || t.classList.contains('bbb') || document.body.classList.contains('bpast')) return;
    var s = adapt(G);
    t.classList.add('bbb');
    var cg = t.querySelector('colgroup'); if (cg) { var c = document.createElement('col'); c.className = 'c-m'; cg.appendChild(c); }
    var L = leaders(s), sel = document.getElementById('fieldsort');
    if (sel && !sel.querySelector('option[value="bbb"]')) sel.insertAdjacentHTML('beforeend', '<option value="bbb">Garbage points</option>');
    var sorted = sel && sel.value === 'bbb';
    [].forEach.call(t.rows, function (tr, i) {   // t.rows: not the rows of a scorecard open inside the table
      if (tr.classList.contains('fld-d')) { tr.cells[0].colSpan = 7; return; }
      if (i === 0) { var th = document.createElement('th'); th.className = 'n fs-h bbb-th' + (sorted ? ' sorted' : ''); th.setAttribute('data-fsort', 'bbb'); th.textContent = 'Garb'; th.title = 'Garbage points'; tr.appendChild(th); return; }
      var name = tr.getAttribute('data-fxrow'), td = document.createElement('td'); td.className = 'n' + (sorted ? ' b' : '');
      if (!name || !s.pts[name]) td.innerHTML = '<span class="bbb-out">–</span>';
      else td.innerHTML = L.indexOf(name) >= 0 ? '<span class="putw bbb-lead">' + fp(s.pts[name].t) + '</span>' : fp(s.pts[name].t);
      tr.appendChild(td);
    });
  };

  // ---- Garbage page: leader strip, bars, three tiles, dot grid, rules folded away ----
  var selHole = null;
  function meName() { var u = auth(); return (u && u.name) || ''; }
  function ordn(n) { var sfx = n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'; return n + sfx; }
  function placeOf(s, p) { var t = s.pts[p].t, better = s.order.filter(function (q) { return s.pts[q].t > t; }).length, tie = s.order.filter(function (q) { return s.pts[q].t === t; }).length > 1; return (tie ? 'T' : '') + ordn(better + 1); }
  function tile3(k, cls, big, sub) { return '<div class="gb-t ' + cls + '"><span class="gb-k">' + k + '</span><b>' + big + '</b><small>' + sub + '</small></div>'; }
  function ft(yd) { var f = yd * 3; return f < 10 ? (Math.round(f * 10) / 10) + ' ft' : Math.round(f) + ' ft'; }
  function gridBlock(s, start, n) {
    var h = '<tr><th class="l">Hole</th>';
    for (var i = start; i < start + n; i++) { var a = s.all[i]; h += '<th' + (i === selHole ? ' class="sel"' : '') + '>' + (a.done || a.prov ? '<button type="button" data-gbh="' + i + '" aria-label="Hole ' + a.n + ' details">' + a.n + '</button>' : a.n) + '</th>'; }
    h += '</tr>';
    s.ps.forEach(function (p) {
      h += '<tr><td class="l">' + e(short(p)) + '</td>';
      for (var i = start; i < start + n; i++) {
        var ho = s.all[i];
        if (!ho.done && ho.prov) {   // in play: hollow marks for who has each point so far; a dot for players still to play it
          if (ho.wait.indexOf(p) >= 0) { h += '<td class="m" data-gbh="' + i + '">·</td>'; continue; }
          var pd = function (k, c) { return '<i class="gd' + (won(ho, k, p) ? ' ' + c + ' p' : '') + '"></i>'; };
          h += '<td data-gbh="' + i + '"' + (i === selHole ? ' class="sel"' : '') + '>' + pd('bi', 'fo') + pd('ba', 'ct') + pd('bo', 'lp') + '</td>'; continue;
        }
        if (!ho.done) { h += '<td class="m">' + (ho.wait.length && ho.wait.indexOf(p) < 0 ? '✓' : '·') + '</td>'; continue; }
        var tie = function (k) { return ho[k] !== p && won(ho, k, p) ? ' (tied)' : ''; };
        var lab = [won(ho, 'bi', p) ? 'F-Out' + (ho.foX ? ' ×' + (ho.foX + 1) : '') + tie('bi') : '', won(ho, 'ba', p) ? 'CTP' + tie('ba') : '', won(ho, 'bo', p) ? 'L-Putt' + tie('bo') : ''].filter(Boolean).join(', ');
        var dot = function (k, c) { return '<i class="gd' + (won(ho, k, p) ? ' ' + c + (k === 'bi' && ho.foX ? ' dbl' : '') + (ho[k] !== p ? ' tie' : '') : '') + '"></i>'; };
        h += '<td data-gbh="' + i + '"' + (i === selHole ? ' class="sel"' : '') + (lab ? ' aria-label="' + lab + '"' : '') + '>' + dot('bi', 'fo') + dot('ba', 'ct') + dot('bo', 'lp') + '</td>';
      }
      h += '</tr>';
    });
    return '<table class="gb-g">' + h + '</table>';
  }
  var RULES = '<details class="gb-rules"><summary>How Garbage works</summary><p><b>Furthest Out (FO)</b>: first on the green from furthest away (the shot onto the green can\'t be a mulligan replay; penalty strokes are fine). Par 3: anyone on from the tee counts the same whatever the tee, and the closest takes it. If nobody is on from the tee, the point pushes to the next par 3; with no par 3 left it goes to the longest Furthest Out shot of the round.</p><p><b>Closest to Pin (CTP)</b>: closest to the pin once everyone is on, played from off the green.</p><p><b>Longest Putt (LP)</b>: fewest putts, longest first putt breaks ties. A chip-in takes CTP and LP.</p><p><b>Night bonuses</b> (when Ty turns them on): extra points at the end of the night for the best Furthest Out, Closest to Pin and Longest Putt of the whole night (the Tonight\'s bests tiles). They show as the purple part of the bars.</p><p>A point that is still tied is split between the tied players. A hole counts once every Garbage player has finished it. $1 a player; the leader at the end of the night takes the pot, a tie carries it to the next Garbage night. In the grid, the three dots in each box are FO, CTP, LP from left to right; a ringed FO dot is worth extra pushed points.</p></details>';
  function renderPage() {
    var el = document.getElementById('bbbbody'); if (!el) return;
    var past = document.body.classList.contains('bpast'), g = G;
    if (past) {   // a past night picked in the Night chip: the saved result, if Garbage was played
      var nsel = document.getElementById('bnsel'), nk = nsel ? nsel.value : '';
      if (!(nk in PAST)) {
        el.innerHTML = window.rlLoading ? rlLoading('Loading that night…') : '<div class="card empty">Loading…</div>';
        if (!pastBusy[nk] && window.RL && RL.get) { pastBusy[nk] = true; RL.get('garbage', '&night=' + encodeURIComponent(nk)).then(function (j) { PAST[nk] = j.garbage || null; }, function () {}).then(function () { pastBusy[nk] = false; if (nk in PAST) renderPage(); else el.innerHTML = '<div class="card empty">Couldn\'t load that night.</div>'; }); }
        return;
      }
      g = PAST[nk];
      if (!g) { el.innerHTML = '<div class="card empty">No Garbage was played that night.</div>'; return; }
    } else {
      maybeLoad(true);
      if (!G) { el.innerHTML = gErr || !window.rlLoading ? '<div class="card empty">' + (gErr || 'Loading…') + '</div>' : rlLoading('Loading Garbage…'); return; }
      if (!window.bbbOn()) { el.innerHTML = '<div class="card empty">Garbage isn\'t on tonight.</div>' + RULES; return; }
    }
    var s = adapt(g), last = s.holes[s.holes.length - 1], me = meName(), L = leaders(s), top = L.length ? s.pts[L[0]].t : 0;
    if (selHole === null || !s.all[selHole] || !(s.all[selHole].done || s.all[selHole].prov)) selHole = last ? s.all.indexOf(last) : -1;
    var mine = s.pts[me] ? placeOf(s, me) : '';
    var status = s.final ? '' : '<div class="gb-st"><span>' + (s.holes.length || s.provN ? '<i class="gb-live"></i>' + s.holes.length + ' of ' + s.total + ' holes ' + (s.provN ? 'final · ' + s.provN + ' in play' : 'in') : 'Yet to start') + '</span><span>' + s.left + ' pts left</span><span>Pot <b>$' + s.pot + '</b>' + (s.carry ? ' <small>($' + s.carry + ' carried)</small>' : '') + '</span></div>';
    var strip;
    if (!s.holes.length && !s.provN) strip = '<div class="gb-lead"><div><span class="gb-k">Garbage tonight</span><b>' + s.ps.length + ' players</b><small>' + s.total * 3 + ' points up for grabs · $1 each</small></div><div class="gb-big">$' + s.pot + '<small>pot</small></div></div>';
    else {
      var second = s.order.filter(function (p) { return L.indexOf(p) < 0; })[0], gap = second ? top - s.pts[second].t : 0, who = L.map(function (p) { return p === me ? 'You' : e(short(p)); }).join(' & ');
      var sub = L.length > 1 ? 'Tied at the top' : second ? fp(gap) + ' clear of ' + e(short(second)) : '';
      if (mine && L.indexOf(me) < 0) sub += (sub ? ' · ' : '') + 'you\'re ' + mine;
      if (!L.length) strip = '<div class="gb-lead"><div><span class="gb-k">' + (s.final ? 'Garbage · final' : 'Garbage') + '</span><b>No points yet</b><small></small></div><div class="gb-big">$' + s.pot + '<small>pot</small></div></div>';
      else if (s.final) strip = '<div class="gb-lead fin"><div><span class="gb-k">Garbage · final</span><b>' + (L.length > 1 ? 'Tie: ' + who : who + (who === 'You' ? ' win $' : ' wins $') + s.pot) + '</b><small>' + (L.length > 1 ? '$' + s.pot + ' carries to the next Garbage night' : (second ? e(short(second)) + ' 2nd with ' + fp(s.pts[second].t) : '')) + '</small></div><div class="gb-big">' + fp(top) + '<small>points</small></div></div>';
      else strip = '<div class="gb-lead' + (s.provN ? ' p' : '') + '"><div><span class="gb-k">' + (s.provN ? 'Leading so far' : 'Leading') + '</span><b>' + who + '</b><small>' + sub + '</small></div><div class="gb-big">' + fp(top) + '<small>' + (s.provN ? fp(Math.max.apply(null, L.map(function (p) { return s.pts[p].ft; }))) + ' final' : 'points') + '</small></div></div>';
    }
    var mx = Math.max(1, top);
    var rows = s.order.map(function (p) {
      var x = s.pts[p], seg = [['fo', x.bi], ['ct', x.ba], ['lp', x.bo], ['nb', x.nb], ['fo p', x.pbi], ['ct p', x.pba], ['lp p', x.pbo]].map(function (q) { return q[1] ? '<i class="' + q[0] + '" style="flex:' + q[1] + '">' + fp(q[1]) + '</i>' : ''; }).join('');
      return '<div class="gb-r' + (p === me ? ' me' : '') + '" aria-label="' + e(p) + ': ' + x.bi + ' Furthest Out, ' + x.ba + ' Closest to Pin, ' + x.bo + ' Longest Putt, ' + (x.nb ? fp(x.nb) + ' night bonus, ' : '') + fp(x.t) + ' total"><span class="gb-p">' + placeOf(s, p).replace(/(st|nd|rd|th)$/, '') + '</span><span class="gb-n">' + e(short(p)) + '</span><span class="gb-barw"><span class="gb-bar" style="width:' + Math.round(x.t / mx * 100) + '%">' + seg + '</span></span><b' + (L.indexOf(p) >= 0 ? ' class="a"' : '') + '>' + fp(x.t) + (x.pt ? '<i class="gb-ring" title="includes points that aren\'t final yet"></i>' : '') + '</b></div>';
    }).join('');
    var legend = '<span class="gb-leg"><i class="gd fo"></i>F-Out <i class="gd ct"></i>CTP <i class="gd lp"></i>L-Putt' + (['fo', 'ct', 'lp'].some(function (k) { return (s.nb || {})[k] > 0; }) ? ' <i class="gd nb"></i>Bonus' : '') + '</span>';
    // three tiles: latest hole while playing, the night's bests at the end
    var tiles = '';
    if (last) {
      if (s.final) {
        var best = function (k, hi) { var hs = s.holes.filter(function (h) { return h[k] !== null && h[k] !== undefined; }); if (!hs.length) return null; return hs.reduce(function (a, b) { return (hi ? b[k] > a[k] : b[k] < a[k]) ? b : a; }); };
        var bf = best('foV', true), bc = best('ctV', false), bl = best('lpV', true);
        var plus = function (k) { var b = s.best[k]; return b && b.paid ? ' <em class="gb-plus">+' + fp(b.pts) + '</em>' : ''; };
        tiles = '<div class="gb-h">' + (past ? 'Bests of the night' : 'Tonight\'s bests') + '</div><div class="gb-ts">' +
          (bf ? tile3('Furthest<br>Out' + plus('fo'), 'fo', wnr(bf, 'bi'), Math.round(bf.foV) + ' yd · H' + bf.n) : tile3('Furthest<br>Out', 'fo', '—', '')) +
          (bc ? tile3('Closest<br>to Pin' + plus('ct'), 'ct', wnr(bc, 'ba'), (bc.ctV === 0 ? 'chip-in' : ft(bc.ctV)) + ' · H' + bc.n) : tile3('Closest<br>to Pin', 'ct', '—', '')) +
          (bl ? tile3('Longest<br>Putt' + plus('lp'), 'lp', wnr(bl, 'bo'), ft(bl.lpV) + ' · H' + bl.n) : tile3('Longest<br>Putt', 'lp', '—', '')) + '</div>';
      } else {
        var tl = function (k, cls, lab) { if (!last[k] && !(last[k + 'T'] || []).length) return tile3(lab, cls, '—', k === 'bi' && last.push ? 'pushes to next par 3' : 'no winner'); return tile3(lab + (k === 'bi' && last.foX ? ' ×' + (last.foX + 1) : ''), cls, wnr(last, k), tiedTxt(last, k) + e(String(last[k + 'D']).replace('chip-in from ', 'chip-in, ').replace('on from the tee, ', 'tee shot, '))); };
        tiles = '<div class="gb-h">Latest · hole ' + last.n + ' · par ' + last.par + '</div><div class="gb-ts">' + tl('bi', 'fo', 'Furthest<br>Out') + tl('ba', 'ct', 'Closest<br>to Pin') + tl('bo', 'lp', 'Longest<br>Putt') + '</div>';
      }
    }
    // Best of the night (Dec 4): each player's best of the round in each category, top 3 side by side.
    var bestsCard = '';
    if (s.bests && ((s.bests.fo || []).length || (s.bests.ct || []).length || (s.bests.lp || []).length)) {
      var bcol = function (k, cls, lab, fmt) {
        var rows3 = (s.bests[k] || []).slice(0, 3).map(function (r, i) { return '<div class="gb-br' + (r.p === me ? ' me' : '') + '"><span>' + (i + 1) + '</span><b>' + e(short(r.p)) + '</b><small>' + fmt(r) + ' · H' + r.n + '</small></div>'; }).join('');
        return '<div class="gb-bc ' + cls + '"><span class="gb-k">' + lab + '</span>' + (rows3 || '<div class="gb-br"><span></span><small>none yet</small></div>') + '</div>';
      };
      var two = ((s.bests.lp || [])[0] || {}).two;
      bestsCard = '<div class="gb-h">' + (past || s.final ? 'Best of the night' : 'Best of the night so far') + '</div><div class="card gb-c gb-bests">' +
        bcol('fo', 'fo', 'Furthest Out', function (r) { return Math.round(r.v) + ' yd'; }) +
        bcol('ct', 'ct', 'Closest to Pin', function (r) { return r.chip ? 'chip-in' : ft(r.v); }) +
        bcol('lp', 'lp', 'Longest Putt' + (two ? ' (2-putt)' : ''), function (r) { return ft(r.v); }) + '</div>';
      if (s.final) tiles = '';   // the card replaces the three "Tonight's bests" tiles
    }
    var grid = '';
    for (var st = 0; st < s.all.length; st += 9) grid += gridBlock(s, st, Math.min(9, s.all.length - st));
    var sh = s.all[selHole], det = '';
    if (sh && sh.done) det = '<div class="gb-det"><b>Hole ' + sh.n + ' · par ' + sh.par + (sh.src === 'admin' ? ' · set by hand' : '') + '</b><span><i class="gd fo"></i>' + (sh.bi || sh.biT.length ? wnr(sh, 'bi') + ', ' + tiedTxt(sh, 'bi') + e(sh.biD) + (sh.biT.length ? ' (point split)' : '') + (sh.foX ? ' (' + (sh.foX + 1) + ' pts with the pushed point' + (sh.foX > 1 ? 's' : '') + ')' : '') : (sh.push ? 'nobody on from the tee: pushes to the next par 3' : 'no winner')) + '</span><span><i class="gd ct"></i>' + (sh.ba || sh.baT.length ? wnr(sh, 'ba') + ', ' + tiedTxt(sh, 'ba') + e(sh.baD) + (sh.baT.length ? ' (point split)' : '') : 'no winner') + '</span><span><i class="gd lp"></i>' + (sh.bo || sh.boT.length ? wnr(sh, 'bo') + ', ' + tiedTxt(sh, 'bo') + e(sh.boD) + (sh.boT.length ? ' (point split)' : '') : 'no winner') + '</span></div>';
    if (sh && sh.prov) {
      var pl = function (k, c) { return '<span><i class="gd ' + c + ' p"></i>' + (sh[k] || sh[k + 'T'].length ? wnr(sh, k) + ', ' + tiedTxt(sh, k) + e(sh[k + 'D'] || '') : (k === 'bi' && sh.push ? 'nobody on from the tee yet' : 'nobody yet')) + '</span>'; };
      det = '<div class="gb-det p"><b>Hole ' + sh.n + ' · par ' + sh.par + ' · so far (' + sh.inN + ' of ' + s.ps.length + ' in)</b>' + pl('bi', 'fo') + pl('ba', 'ct') + pl('bo', 'lp') +
        '<span class="gb-wait">Still to play it: ' + sh.wait.map(function (q) { return e(short(q)); }).join(', ') + '</span></div>';
    }
    var notes = [];
    if (s.provN) notes.push('Hollow = so far. A point is final once everyone has played the hole.');
    if (s.bonus) notes.push(s.bonus.p ? s.bonus.n + ' pushed par-3 point' + (s.bonus.n > 1 ? 's' : '') + ' went to ' + e(short(s.bonus.p)) + ' for the longest Furthest Out of the round (' + s.bonus.yd + ' yd on hole ' + s.bonus.hole + ').' : (s.bonus.tied && s.bonus.tied.length ? s.bonus.n + ' pushed par-3 point' + (s.bonus.n > 1 ? 's' : '') + ' split between ' + s.bonus.tied.map(function (q) { return e(short(q)); }).join(' & ') + ' (tied for the longest Furthest Out, ' + s.bonus.yd + ' yd).' : s.bonus.n + ' pushed par-3 point' + (s.bonus.n > 1 ? 's were' : ' was') + ' not awarded.'));
    var nbOn = ['fo', 'ct', 'lp'].filter(function (k) { return (s.nb || {})[k] > 0; });
    if (nbOn.length) {
      var nbName = { fo: 'Furthest Out', ct: 'Closest to Pin', lp: 'Longest Putt' }, nbVal = function (k, v) { return k === 'fo' ? Math.round(v) + ' yd' : k === 'ct' && v === 0 ? 'chip-in' : ft(v); };
      notes.push('Night bonuses: ' + nbOn.map(function (k) {
        var b = s.best[k], who = b ? b.who.map(function (q) { return e(short(q)); }).join(' & ') : '';
        return 'best ' + nbName[k] + ' +' + fp(s.nb[k]) + (b ? (s.final ? ' to ' : ', ') + who + (b.who.length > 1 ? ' (split)' : '') + ' (' + nbVal(k, b.v) + ')' + (s.final ? '' : ' so far') : '');
      }).join(' · ') + (s.final ? '.' : '. Paid when the night is final.'));
    }
    if (s.pushed && !s.bonus) notes.push(s.pushed + ' par-3 point' + (s.pushed > 1 ? 's are' : ' is') + ' waiting for the next par 3.');
    s.all.forEach(function (h) {
      if (!h.done && h.note === 'noshots') notes.push('Hole ' + h.n + ' was entered by phone, so Ty sets its winners by hand.');
      if (h.done && h.note === 'mull' && h.src !== 'admin') notes.push('Hole ' + h.n + ': a mulligan was taken, so that player couldn\'t take Furthest Out there.');
    });
    el.innerHTML = (past ? '<div class="gb-st"><span>' + e(s.label) + '</span><span>Pot <b>$' + s.pot + '</b></span></div>' : status) + strip +
      '<div class="card gb-c"><div class="gb-ch"><span class="bbb-sh">Standings</span>' + legend + '</div>' + rows + '</div>' + tiles + bestsCard +
      '<div class="card gb-c"><div class="gb-ch"><span class="bbb-sh">Hole by hole</span><small>tap a hole for distances</small></div>' + grid + det +
      (notes.length ? '<div class="gb-notes">' + notes.map(function (n) { return '<div>' + n + '</div>'; }).join('') + '</div>' : '') + '</div>' + RULES;
  }
  window.renderBbb = renderPage;

  // ---- Admin > Garbage ----
  var pend = null, fix = { hole: '' };
  function post(op, extra, quiet) {
    lastLocal = Date.now();
    var a = auth(), body = { action: 'garbage', op: op, token: a && a.token };
    for (var k in (extra || {})) body[k] = extra[k];
    saving = true;
    var sent = Date.now();
    return RL.post(body).then(function (j) {
      saving = false; gErr = '';
      if (j.garbage && !pend && sent >= lastLocal) { G = j.garbage; gAt = Date.now(); }
    }, function (err) { saving = false; gErr = (err && err.message) || 'That didn\'t save. Showing what the server has.'; lastLocal = 0; gAt = 0; load(true); })
      .then(function () { refresh(); });
  }
  function queueSet() {   // switch / players / carry: shown at once, saved a moment later so quick taps go as one
    clearTimeout(saveT);
    saveT = setTimeout(function () { var p = pend; pend = null; if (p) post('set', p); }, 600);   // post() sets saving before pend clears matter
  }
  function setLocal(ch) {
    lastLocal = Date.now();
    pend = pend || {};
    for (var k in ch) { pend[k] = ch[k]; }
    if ('on' in ch) G.on = ch.on;
    if ('players' in ch) G.players = G.roster.filter(function (n) { return ch.players.indexOf(n) >= 0; });
    if ('carry' in ch) { G.carrySet = ch.carry !== null; if (ch.carry !== null) G.carry = ch.carry; }
    G.pot = G.players.length + (G.carry || 0);
    renderAdmin(); syncPill(); queueSet();
  }
  function renderAdmin() {
    var el = document.getElementById('adminbbbbody'); if (!el) return;
    if (!G) maybeLoad(true);
    if (!G) { el.innerHTML = gErr || !window.rlLoading ? '<div class="card empty">' + (gErr || 'Loading…') + '</div>' : rlLoading('Loading Garbage…'); return; }
    var all = G.roster || [], sel = G.players || [], guests = {}, carry = Number(G.carry) || 0, s = G.on ? adapt(G) : null;
    ((d().entry && d().entry.players) || []).forEach(function (p) { if (p.guest) guests[p.name] = 1; });
    var h = (gErr ? '<div class="pv-note"><span>' + e(gErr) + '</span></div>' : '') +
      '<div class="card bbba"><div class="bbba-h"><div><b>' + (G.on ? 'On tonight' : 'Off tonight') + '</b><small>' + e(G.label || d().title || 'Tonight') + '</small></div>' +
      '<button type="button" class="bbb-sw' + (G.on ? ' on' : '') + '" id="bbbsw" role="switch" aria-checked="' + !!G.on + '" aria-label="Garbage on tonight"><span></span></button></div>' +
      (G.on ? '<div class="bbba-l"><span>Who\'s playing <small>from tonight\'s card</small></span></div>' +
        ((G.excluded || []).length ? '<div class="bbba-f" style="border:0;padding:0">' + e(G.excluded.join(', ')) + ' is left out of Garbage for now (remote play).</div>' : '') +
        ((G.optin || []).length && !(window.jeffHere && jeffHere()) ? '<div class="bbba-f" style="border:0;padding:0">' + e(G.optin.join(', ')) + ' plays remotely and starts out of Garbage. Tap ' + (G.optin.length > 1 ? 'them' : 'him') + ' in for tonight if you want.</div>' : '') +
        (all.length && window.pkHtml ? pkHtml({
          shortcuts: [['All', 'data-bbball="1"'], ['None', 'data-bbball="0"']],
          items: all.map(function (n) { return { name: n, tag: guests[n] ? 'guest' : '' }; }),
          on: function (n) { return sel.indexOf(n) >= 0; },
          attr: function (n) { return 'data-bbbchip="' + e(n) + '"'; }
        }) : '<div class="empty">Nobody on Tonight yet.</div>') : '<div class="bbba-f">Turn it on to pick tonight\'s Garbage players. Everyone sees it once it\'s on.</div>') + '</div>';
    var nbc = G.nb || {}, nbIn = function (k, lab) { return '<label class="bbba-p bbba-carry"><span>' + lab + '</span><span>+ <input type="number" min="0" max="20" step="1" inputmode="numeric" data-bbbnb="' + k + '" value="' + (Number(nbc[k]) || 0) + '"> pts</span></label>'; };
    h += '<div class="card bbba"><div class="bbba-l"><span>Night bonuses <small>extra points for the best of the night</small></span></div>' +
      nbIn('fo', 'Best Furthest Out') + nbIn('ct', 'Best Closest to Pin') + nbIn('lp', 'Best Longest Putt') +
      '<div class="bbba-f">0 = off. Paid when the night is final to whoever has the night\'s best (the Tonight\'s bests tiles); a tie splits it. Stays set for the next Garbage night until you change it.</div></div>';
    if (G.on) {
      h += '<div class="card bbba bbba-pot"><div class="bbba-ph"><div><small>Pot tonight</small><b>$' + (sel.length + carry) + '</b></div><span>' + sel.length + ' playing × $1' + (carry ? ' + $' + carry + ' carried' : '') + (sel.length < 2 ? ' · needs at least 2' : '') + '</span></div>' +
        '<label class="bbba-p bbba-carry"><span>Carried over' + (G.carrySet ? ' (set by hand)' : ' (automatic)') + '</span><span>$ <input type="number" min="0" step="1" inputmode="numeric" data-bbbcarry="1" value="' + carry + '"></span></label>' +
        (G.carrySet ? '<button type="button" class="bbba-link" data-bbbauto="1">Back to automatic</button>' : '') +
        '<div class="bbba-f">Leader at the end of the night takes the pot. A tie carries it to the next Garbage night on its own.</div></div>';
      if (s && s.all.length) {
        var fh = s.all.filter(function (x) { return String(x.n) === String(fix.hole); })[0] || s.all.filter(function (x) { return !x.done && x.note === 'noshots'; })[0] || s.all[0];
        fix.hole = String(fh.n);
        var opt = function (cur) { return '<option value="">GSPro\'s result</option>' + sel.map(function (p) { return '<option value="' + e(p) + '"' + (cur === p ? ' selected' : '') + '>' + e(p) + '</option>'; }).join('') + '<option value="-">Nobody</option>'; };
        var by = fh.src === 'admin';
        h += '<div class="card bbba"><div class="bbba-l"><span>Set a hole by hand</span></div>' +
          '<label class="bbba-p"><span>Hole</span><select data-bbbfix="hole">' + s.all.map(function (x) { return '<option value="' + x.n + '"' + (String(x.n) === fix.hole ? ' selected' : '') + '>' + x.n + (x.done ? (x.src === 'admin' ? ' · set by hand' : ' · scored') : x.note === 'noshots' ? ' · needs winners' : ' · waiting') + '</option>'; }).join('') + '</select></label>' +
          '<label class="bbba-p"><span>Furthest Out</span><select data-bbbfix="fo">' + opt(by ? fh.bi : '') + '</select></label>' +
          '<label class="bbba-p"><span>Closest to Pin</span><select data-bbbfix="ct">' + opt(by ? fh.ba : '') + '</select></label>' +
          '<label class="bbba-p"><span>Longest Putt</span><select data-bbbfix="lp">' + opt(by ? fh.bo : '') + '</select></label>' +
          '<button type="button" class="bbba-btn" data-bbbsave="1"' + (saving ? ' disabled' : '') + '>Save hole ' + e(fix.hole) + '</button>' +
          '<div class="bbba-f">' + (fh.done ? 'Now: FO ' + e(fh.bi || 'nobody') + ' · CTP ' + e(fh.ba || 'nobody') + ' · LP ' + e(fh.bo || 'nobody') + '. ' : '') + 'Leave a point on "GSPro\'s result" to keep what the sim worked out. A hole entered by phone needs all three set.</div></div>';
        if (!s.final || G.closed) h += '<div class="card bbba"><button type="button" class="bbba-btn' + (G.closed ? '' : ' warn') + '" data-bbbfinish="' + (G.closed ? '0' : '1') + '"' + (saving || (!G.closed && !s.holes.length) ? ' disabled' : '') + '>' + (G.closed ? 'Reopen tonight\'s Garbage' : 'End Garbage with the holes scored so far') + '</button><div class="bbba-f">' + (G.closed ? 'Ended early by you.' : 'It ends by itself when every hole is scored. Use this only if a hole can\'t be scored.') + '</div></div>';
      }
    }
    el.innerHTML = h;
  }
  // ---- Season > Garbage: season totals from every saved night (?api=garbage&season=1) ----
  var SN = null, snAt = 0, snBusy = false;
  function renderSeason() {
    var el = document.getElementById('garbseasonbody'); if (!el) return;
    if (!snBusy && window.RL && RL.get && (!SN || Date.now() - snAt > 120000)) {
      snBusy = true;
      RL.get('garbage', '&season=1').then(function (j) { SN = j.nights || []; }, function () { SN = SN || null; }).then(function () { snBusy = false; snAt = Date.now(); if (vis('garbseason')) renderSeason(); });
    }
    if (!SN) { el.innerHTML = snBusy && window.rlLoading ? rlLoading('Adding up the Garbage season…') : '<div class="card empty">' + (snBusy ? 'Loading…' : 'Couldn\'t load the Garbage season.') + '</div>'; return; }
    var fin = SN.filter(function (x) { return x.status === 'Final'; }).sort(function (a, b) { return a.night < b.night ? 1 : -1; });
    if (!fin.length) { el.innerHTML = '<div class="card empty">No Garbage nights finished yet.<br><small>Season totals start with the first night played.</small></div>' + RULES; return; }
    var T = {}, me = meName(), carry = 0;
    fin.slice().reverse().forEach(function (x) {
      var win = x.result === 'Win' && x.winners.length === 1 ? x.winners[0] : '';
      (x.players || []).forEach(function (p) {
        var t = T[p] = T[p] || { p: p, n: 0, w: 0, won: 0, fo: 0, ct: 0, lp: 0, nb: 0, t: 0 }, q = (x.pts || {})[p] || {};
        t.n++; t.fo += q.fo || 0; t.ct += q.ct || 0; t.lp += q.lp || 0; t.nb += q.nb || 0; t.t += q.t || 0;
        if (p === win) { t.w++; t.won += x.pot; }
      });
      carry = win ? 0 : x.pot;
    });
    var rows = Object.keys(T).map(function (k) { return T[k]; }).sort(function (a, b) { return b.t - a.t || b.w - a.w || (a.p < b.p ? -1 : 1); });
    var mx = Math.max(1, rows[0].t), topW = rows.slice().sort(function (a, b) { return b.won - a.won || b.w - a.w; })[0];
    var usd = function (v) { return (v < 0 ? '−$' : '$') + Math.abs(v); };
    var lead = '<div class="gb-lead"><div><span class="gb-k">Garbage · season</span><b>' + e((rows[0].p)) + '</b><small>most points over ' + fin.length + ' night' + (fin.length > 1 ? 's' : '') + (topW && topW.won ? ' · most money: ' + e((topW.p)) + ' $' + topW.won : '') + '</small></div><div class="gb-big">' + rows[0].t + '<small>points</small></div></div>';
    var list = rows.map(function (x, i) {
      var better = rows.filter(function (y) { return y.t > x.t; }).length, tie = rows.filter(function (y) { return y.t === x.t; }).length > 1;
      var seg = [['fo', x.fo], ['ct', x.ct], ['lp', x.lp], ['nb', x.nb]].map(function (q) { return q[1] ? '<i class="' + q[0] + '" style="flex:' + q[1] + '">' + fp(q[1]) + '</i>' : ''; }).join(''), net = x.won - x.n;
      return '<div class="gb-r gs-r' + (x.p === me ? ' me' : '') + '" aria-label="' + e(x.p) + ': ' + x.t + ' points, ' + x.fo + ' Furthest Out, ' + x.ct + ' Closest to Pin, ' + x.lp + ' Longest Putt"><span class="gb-p">' + (tie ? 'T' : '') + (better + 1) + '</span><span class="gb-n">' + e((x.p)) + '<small>' + x.n + ' night' + (x.n > 1 ? 's' : '') + (x.w ? ' · ' + x.w + ' win' + (x.w > 1 ? 's' : '') : '') + ' · <span class="' + (net > 0 ? 'ern-up' : net < 0 ? 'ern-dn' : 'ern-0') + '">' + (net > 0 ? '+' : '') + usd(net) + '</span></small></span><span class="gb-barw"><span class="gb-bar" style="width:' + Math.round(x.t / mx * 100) + '%">' + seg + '</span></span><b' + (better === 0 ? ' class="a"' : '') + '>' + fp(x.t) + '</b></div>';
    }).join('');
    // Dec 3: tidy night cards. The Garbage Log's label column can come back as a full date ("Sat Nov 28 2026 00:00:00 GMT…"),
    // so the date is written from the night key; the round's course is added when the label has one.
    var WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], MO = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    function nightName(x) {
      var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(x.night || '')), lab = String(x.label || '');
      var day = m ? (function () { var d = new Date(+m[1], +m[2] - 1, +m[3]); return WD[d.getDay()] + ' ' + MO[d.getMonth()] + ' ' + d.getDate(); })() : lab;
      var course = lab.indexOf(' · ') > 0 ? lab.split(' · ').slice(1).join(' · ') : '';
      return { day: day, course: course };
    }
    var TROPHY = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 21h8"/><path d="M12 17v4"/><path d="M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M17 6h3a3 3 0 0 1-3 3"/><path d="M7 6H4a3 3 0 0 0 3 3"/></svg>';
    var nights = fin.map(function (x) {
      var win = x.result === 'Win' && x.winners.length === 1 ? x.winners[0] : '', top = win && x.pts[win] ? x.pts[win].t : 0, nm = nightName(x);
      var sub = (x.players || []).length + ' played' + (win ? ' · ' + fp(top) + ' pts' : x.winners.length ? ' · ' + x.winners.map(function (p) { return e((p)); }).join(' & ') + ' tied' : '') + (x.carry ? ' · $' + x.carry + ' carried in' : '');
      var isOpen = snOpen === x.night;
      return '<button type="button" class="card gs-night' + (win ? '' : ' tie') + (isOpen ? ' open' : '') + '" data-gsn="' + e(x.night) + '" aria-expanded="' + isOpen + '"><span class="gs-ic">' + (win ? TROPHY : '=') + '</span>' +
        '<span class="gs-w"><b>' + e(nm.day) + '</b>' + (nm.course ? '<em>' + e(nm.course) + '</em>' : '') + '<small>' + sub + '</small></span>' +
        '<span class="gs-pay">' + (win ? '<b>' + e((win)) + '</b><span>+$' + x.pot + '</span>' : '<b>Tie</b><span>$' + x.pot + ' carried</span>') + '</span></button>' + (isOpen ? nightHoles(x) : '');
    }).join('');
    el.innerHTML = lead + '<div class="card gb-c"><div class="gb-ch"><span class="bbb-sh">Season points</span><span class="gb-leg"><i class="gd fo"></i>F-Out <i class="gd ct"></i>CTP <i class="gd lp"></i>L-Putt' + (/class="nb"/.test(list) ? ' <i class="gd nb"></i>Bonus' : '') + '</span></div>' + list + '</div>' +
      (carry ? '<div class="gb-st"><span>Pot carried to the next Garbage night</span><span><b>$' + carry + '</b></span></div>' : '') +
      '<div class="gb-h">Nights</div>' + nights + '<div class="ern-note">Money under each name is winnings minus $1 for every night played. Tap a night to see who won each hole.</div>' + RULES;
  }
  // Dec 6 (Ty): tap a night card for that night's holes: who won Furthest Out, Closest to the Pin and Longest Putt,
  // with the distances (?api=garbage&night=, the same saved night the Nightly Garbage page shows).
  var snOpen = '', snHoles = {};
  function nightHoles(x) {
    var c = snHoles[x.night];
    if (!c) {
      snHoles[x.night] = { busy: true };
      RL.get('garbage', '&night=' + encodeURIComponent(x.night)).then(function (j) { snHoles[x.night] = { g: (j && j.garbage) || null }; }, function () { snHoles[x.night] = { err: true }; })
        .then(function () { if (vis('garbseason')) renderSeason(); });
      c = snHoles[x.night];
    }
    if (c.busy) return '<div class="card gs-holes"><div class="gs-hw">Loading the holes…</div></div>';
    var g = c.g;
    if (c.err || !g || !(g.holes || []).length) return '<div class="card gs-holes"><div class="gs-hw">' + (c.err ? 'Couldn\'t load that night. Tap it again to retry.' : 'No holes saved for that night.') + '</div></div>';
    function who(h, k) {
      var one = h[k], tie = h[k + 'T'] || [];
      var nm = one ? e(one) : tie.map(e).join(' & ');
      return nm ? nm + (h[k + 'D'] ? '<small>' + e(String(h[k + 'D']).replace(/ 1-putt$/, '').replace(/^on from the tee, /, 'tee, ')) + (tie.length && !one ? ' · tied' : '') + '</small>' : '') : '<span class="gs-none">–</span>';
    }
    var rows = (g.holes || []).filter(function (h) { return h.done !== false; }).map(function (h) {
      return '<tr><td>' + e(h.n) + '</td><td>' + who(h, 'fo') + '</td><td>' + who(h, 'ct') + '</td><td>' + who(h, 'lp') + '</td></tr>';
    }).join('');
    var pts = g.pts || {}, tot = Object.keys(pts).sort(function (a, b) { return (pts[b].t || 0) - (pts[a].t || 0); }).map(function (p) { return e(p) + ' ' + fp(pts[p].t || 0); }).join(' · ');
    return '<div class="card gs-holes"><table class="gs-ht"><thead><tr><th>Hole</th><th class="fo">F-Out</th><th class="ct">CTP</th><th class="lp">L-Putt</th></tr></thead><tbody>' + rows + '</tbody></table>' +
      (tot ? '<div class="gs-hw">Night total: ' + tot + '</div>' : '') + '</div>';
  }
  document.addEventListener('click', function (ev) {
    var b = ev.target.closest && ev.target.closest('[data-gsn]'); if (!b) return;
    var n = b.getAttribute('data-gsn');
    if (snHoles[n] && snHoles[n].err) delete snHoles[n];
    snOpen = snOpen === n ? '' : n; renderSeason();
  });
  window.renderGarbSeason = renderSeason;

  window.renderAdminBbb = renderAdmin;
  window.bbbAdminInfo = function () { if (!G) maybeLoad(true); var n = G && G.on ? (G.players || []).length : 0, s = n ? adapt(G) : null, L = s ? leaders(s) : []; return { lead: L, top: L.length ? fp(s.pts[L[0]].t) : '', on: !!(G && G.on), n: n, pot: G && G.on ? n + (Number(G.carry) || 0) : 0 }; };
  // Dec 19: Ty said where Jeff is playing (Admin > Hitting order). Here = in tonight's Garbage, remote = out, as before. Only once Garbage is on.
  window.garbHere = function (n, here, again) {
    if (!G) { maybeLoad(true); if (!again) setTimeout(function () { garbHere(n, here, true); }, 4000); return; }
    if (!G.on || G.closed || G.final || (G.roster || []).indexOf(n) < 0) return;   // a finished night is never touched
    var p = (G.players || []).filter(function (x) { return x !== n; }); if (here) p.push(n);
    setLocal({ players: p });
  };
  function refresh() {
    syncPill();
    if (vis('adminbbb')) renderAdmin();
    if (typeof window.adminRefresh === 'function') window.adminRefresh();   // Admin home's Garbage line
    if (typeof window.renderField === 'function' && !document.body.classList.contains('bpast')) window.renderField();
    if (typeof window.renderTonightCard === 'function') window.renderTonightCard(window.data);
    if (vis('bbb')) renderPage();
    if (window.h2hSync) window.h2hSync();   // Dec 26: Settle up follows Garbage going on, off or final
    if (vis('settle') && window.renderSettle) window.renderSettle();
  }

  document.addEventListener('click', function (ev) {
    var t = ev.target.closest ? ev.target : null; if (!t) return;
    var x;
    if (t.closest('[data-gbh]')) { selHole = Number(t.closest('[data-gbh]').getAttribute('data-gbh')); renderPage(); return; }
    if (!G || !t.closest('#adminbbbbody')) return;
    if (t.closest('#bbbsw')) setLocal(!G.on && (G.optin || []).length && window.jeffHere && jeffHere() ? { on: true, players: (G.roster || []).slice() } : { on: !G.on });   // Dec 19: Jeff here tonight = he starts in like anyone
    else if ((x = t.closest('[data-bbbchip]'))) { var cn = x.getAttribute('data-bbbchip'), cur = G.players || []; setLocal({ players: cur.indexOf(cn) >= 0 ? cur.filter(function (n) { return n !== cn; }) : cur.concat([cn]) }); }
    else if ((x = t.closest('[data-bbball]'))) setLocal({ players: x.getAttribute('data-bbball') === '1' ? (G.roster || []).filter(function (n) { return (G.optin || []).indexOf(n) < 0 || (G.players || []).indexOf(n) >= 0; }) : [] });
    else if (t.closest('[data-bbbauto]')) setLocal({ carry: null });
    else if (t.closest('[data-bbbsave]')) { var v = function (k) { var q = document.querySelector('[data-bbbfix="' + k + '"]'); return q ? q.value : ''; }; post('over', { hole: fix.hole, fo: v('fo'), ct: v('ct'), lp: v('lp') }); renderAdmin(); }
    else if ((x = t.closest('[data-bbbfinish]'))) { post('finish', { closed: x.getAttribute('data-bbbfinish') === '1' }); renderAdmin(); }
  });
  document.addEventListener('change', function (ev) {
    if (ev.target.id === 'bnsel') { setTimeout(renderPage, 50); setTimeout(renderPage, 1500); return; }
    if (!G) return;
    var nbx = ev.target.closest && ev.target.closest('[data-bbbnb]');
    if (nbx) { var nbv = {}; nbv[nbx.getAttribute('data-bbbnb')] = Math.max(0, Math.min(20, Math.round(Number(nbx.value) || 0))); post('bonus', nbv); return; }
    var cr = ev.target.closest && ev.target.closest('[data-bbbcarry]');
    if (cr) { setLocal({ carry: Math.max(0, Math.round(Number(cr.value) || 0)) }); return; }
    var fx = ev.target.closest && ev.target.closest('[data-bbbfix="hole"]');
    if (fx) { fix.hole = fx.value; renderAdmin(); }
  });
})();
