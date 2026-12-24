/*
 * Casual-night bets (Ty, Dec 23, 2026): head-to-head matches and Settle up. Rules: project doc casual-and-pickup-rounds.md.
 *   d.night.h2h = { way: 'match' | 'stable', who: 'pairs' | 'all', men: [names], pairs: [[a, b], ...], odd: name or '', gh: { hole: name },
 *                   over: 'all' | 'front' | 'back' | 'nassau' | 'six1' | 'six2' | 'six3' | 'sixes', amt: $ a bet }   (night-h2h.gs)
 *   Match play: the higher course handicap gets the full difference, on the hardest holes of the night. Stableford: everyone's own strokes.
 *   A match pays amt from the loser to the winner; all square is no money. Three-way "over" choices are three bets.
 *   Odd man out: he plays the ghost. On each hole the ghost's score is one of the others', drawn when the night is saved (gh); both play off
 *   their own strokes. The others each cover an even part of the bet in whole dollars, win or lose.
 * h2hBets(d) -> null or { cfg, list, money: { name: cents }, won, lost, done, risk }.   Works from the scorecards on the board.
 * settleUp(d) -> who pays whom over every bet of the night, in the fewest payments.   betsPay(totals) is that part alone.
 */
(function () {
  function e(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function num(v) { return v === '' || v === null || v === undefined || isNaN(Number(v)) ? null : Number(v); }
  function usd(c) { var v = Math.abs(c); return '$' + (v % 100 ? (v / 100).toFixed(2) : v / 100); }
  function ls(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (x) {} return null; }
  function me() { try { var u = window.RL && RL.user && RL.user(); return (u && u.name) || ''; } catch (x) { return ''; } }
  function dayKey(d) { return String((d.night && d.night.night) || d.title || ''); }

  // ---- the separate bets inside one "over" choice ----
  var OVER = { all: [['', 1, 18]], front: [['Front 9', 1, 9]], back: [['Back 9', 10, 18]], nassau: [['Front 9', 1, 9], ['Back 9', 10, 18], ['All 18', 1, 18]],
    six1: [['Front 6', 1, 6]], six2: [['Middle 6', 7, 12]], six3: [['Back 6', 13, 18]], sixes: [['Front 6', 1, 6], ['Middle 6', 7, 12], ['Back 6', 13, 18]] };
  function spansOf(over, is18) { return is18 ? OVER[over] || OVER.all : OVER.all; }
  function share(amt, others) { return Math.max(1, Math.round(amt / Math.max(1, others))); }   // each man's part of the ghost's bet, whole dollars
  // Most one man can lose. men: how many are playing.
  function risk(h, men, is18) {
    var x = spansOf(h.over, is18).length, all = h.who === 'all', c = all ? men * (men - 1) / 2 : Math.ceil(men / 2), g = !all && men % 2 ? share(h.amt, men - 1) : 0;
    return { matches: c, each: all ? men - 1 : 1, bets: x, most: x * (all ? h.amt * (men - 1) : g ? Math.max(h.amt + g, g * (men - 1)) : h.amt) };
  }

  function h2hBets(d) {
    var n = d && d.roundType === 'Casual' && d.night, h = n && n.h2h; if (!h) return null;
    var by = {}; (d.cards || []).forEach(function (c) { by[c.name] = c; });
    var men = (h.men || []).filter(function (p) { return by[p]; }); if (men.length < 2) return null;
    var holes = (by[men[0]].holes || []).map(function (x) { return { h: Number(x.hole), par: num(x.par) || 4, idx: num(x.idx) || Number(x.hole) }; });
    var is18 = holes.length === 18, gross = n.hcp === 'gross', mp = h.way !== 'stable', amt = Math.round(Number(h.amt) || 0);
    var cell = {}; men.forEach(function (p) { cell[p] = {}; by[p].holes.forEach(function (x) { var g = num(x.g); cell[p][Number(x.hole)] = g === null ? null : { g: g, n: num(x.n) === null ? g : num(x.n), p: num(x.p) || 0 }; }); });
    var order = holes.slice().sort(function (a, b) { return a.idx - b.idx; });
    function gets(k) { var m = {}; holes.forEach(function (x) { m[x.h] = 0; }); for (var i = 0; i < k && order.length; i++) m[order[i % order.length].h]++; return m; }
    var pairs = h.who === 'all' ? [] : (h.pairs || []).filter(function (p) { return by[p[0]] && by[p[1]]; }).map(function (p) { return [p[0], p[1]]; });
    if (h.who === 'all') men.forEach(function (a, i) { men.slice(i + 1).forEach(function (b) { pairs.push([a, b]); }); });
    if (h.who !== 'all' && h.odd && by[h.odd]) pairs.push([h.odd, '']);
    var money = {}, won = {}, lost = {}; men.forEach(function (p) { money[p] = won[p] = lost[p] = 0; });
    function pay(p, c) { if (!(p in money)) return; money[p] += c; if (c > 0) won[p] += c; else lost[p] -= c; }
    var list = pairs.map(function (pr) {
      var a = pr[0], b = pr[1], gho = !b, dif = gross || gho || !mp ? 0 : (num(by[b].hcp) || 0) - (num(by[a].hcp) || 0), hi = dif > 0 ? b : a, st = gets(Math.abs(dif));
      var rows = holes.map(function (x) {
        var ca = cell[a][x.h], man = gho ? (h.gh || {})[x.h] : b, cb = man && cell[man] ? cell[man][x.h] : null;
        if (!ca || !cb) return { h: x.h, par: x.par, on: false, man: man };
        var va = !mp ? ca.p : gho ? ca.n : ca.g - (hi === a ? st[x.h] : 0), vb = !mp ? cb.p : gho ? cb.n : cb.g - (hi === b ? st[x.h] : 0);
        var w = va === vb ? 0 : (mp ? va < vb : va > vb) ? 1 : -1;
        return { h: x.h, par: x.par, on: true, man: man, ga: ca.g, gb: cb.g, va: va, vb: vb, sa: mp && !gho && hi === a ? st[x.h] : 0, sb: mp && !gho && hi === b ? st[x.h] : 0, w: w };
      });
      var spans = spansOf(h.over, is18).map(function (sp) {
        var R = rows.filter(function (x) { return x.h >= sp[1] && x.h <= sp[2]; }), up = 0, ta = 0, tb = 0, thru = 0, end = '';
        for (var i = 0; i < R.length; i++) {
          if (!R[i].on) break;
          thru++; up += R[i].w; ta += R[i].va; tb += R[i].vb;
          var left0 = R.length - thru; if (mp && left0 && Math.abs(up) > left0) { end = Math.abs(up) + ' & ' + left0; break; }
        }
        var v = mp ? up : ta - tb, done = !!end || (R.length > 0 && thru === R.length), k = Math.abs(v), lead = v > 0 ? 1 : v < 0 ? -1 : 0;
        return { label: sp[0], holes: R.length, thru: thru, left: R.length - thru, done: done, lead: lead,
          score: !thru ? '' : mp ? (lead ? (done ? (end || k + ' up') : k + ' up') : 'All square') : ta + ' to ' + tb };
      });
      var others = men.filter(function (p) { return p !== a; }), part = gho ? share(amt, others.length) : 0;
      spans.forEach(function (s) {
        s.cents = !s.done || !s.lead ? 0 : s.lead * (gho ? part * others.length : amt) * 100;   // from a's side
        if (!s.cents) return;
        pay(a, s.cents);
        if (gho) others.forEach(function (p) { pay(p, -s.lead * part * 100); }); else pay(b, -s.cents);
      });
      return { a: a, b: b, ghost: gho, part: part, rows: rows, spans: spans, done: spans.every(function (s) { return s.done; }),
        strokes: gho ? 'Both use their own strokes' : mp ? (dif ? hi + ' gets ' + Math.abs(dif) : 'No strokes') : 'Full strokes for both', to: hi, n: Math.abs(dif) };
    });
    return { cfg: h, mp: mp, amt: amt, men: men, list: list, money: money, won: won, lost: lost, done: list.every(function (m) { return m.done; }), risk: risk({ over: h.over, who: h.who, amt: amt }, men.length, is18) };
  }

  // ---- fewest payments: split the players into as many groups that come to zero as possible, then square each group ----
  function betsPay(tot) {
    var P = Object.keys(tot).filter(function (k) { return tot[k]; }).map(function (k) { return [k, tot[k]]; }), n = P.length, F = 1 << n, S = new Array(F), D = new Array(F), B = new Array(F), pay = [];
    S[0] = D[0] = 0;
    for (var m = 1; m < F; m++) {
      var best = -1, at = 0, low = 31 - Math.clz32(m & -m); S[m] = S[m & (m - 1)] + P[low][1];
      for (var i = 0; i < n; i++) if (m >> i & 1 && D[m ^ (1 << i)] > best) { best = D[m ^ (1 << i)]; at = i; }
      D[m] = best + (S[m] === 0 ? 1 : 0); B[m] = at;
    }
    var g = [];
    function flush() {
      var o = g.filter(function (x) { return x[1] < 0; }).map(function (x) { return [x[0], -x[1]]; }).sort(function (a, b) { return b[1] - a[1]; });
      var w = g.filter(function (x) { return x[1] > 0; }).map(function (x) { return x.slice(); }).sort(function (a, b) { return b[1] - a[1]; });
      while (o.length && w.length) { var x = Math.min(o[0][1], w[0][1]); pay.push({ from: o[0][0], to: w[0][0], c: x }); o[0][1] -= x; w[0][1] -= x; if (!o[0][1]) o.shift(); if (!w[0][1]) w.shift(); }
      g = [];
    }
    m = F - 1; while (m) { if (S[m] === 0) flush(); g.push(P[B[m]]); m ^= 1 << B[m]; } flush();
    return pay.sort(function (a, b) { return b.c - a.c; });
  }

  // Every bet of the night (tonight.js nightRows: the same numbers as the Money tile), each brought to whole cents that come to zero.
  // A bet that doesn't come to zero (a Garbage pot that carries, nobody finished) is left out and named in `held`.
  function settleUp(d) {
    if (!d || d.roundType !== 'Casual' || !d.night || !window.nightRows) return null;
    var men = (d.cards || []).map(function (c) { return c.name; }), R = nightRows(d), games = [], held = [], tot = {}; men.forEach(function (p) { tot[p] = 0; });
    R.games.forEach(function (g) {
      var c = {}, sum = 0; men.forEach(function (p) { c[p] = Math.round((g.net[p] || 0) * 100); sum += c[p]; });
      if (Math.abs(sum) > men.length) { held.push({ k: g.k, c: -sum }); return; }   // more than rounding: that money isn't anybody's tonight
      men.filter(function (p) { return c[p] > 0; }).forEach(function (p) { if (sum) { var s = sum > 0 ? 1 : -1; c[p] -= s; sum -= s; } });
      men.forEach(function (p) { if (sum) { var s = sum > 0 ? 1 : -1; c[p] -= s; sum -= s; } });
      games.push({ k: g.k, money: c }); men.forEach(function (p) { tot[p] += c[p]; });
    });
    return { men: men, done: R.done, ghost: R.ghost, games: games, held: held, tot: tot, pay: betsPay(tot) };
  }

  // ---- screens ----
  function on(d) { return !!(d && d.roundType === 'Casual' && d.night && d.night.h2h); }
  function hasMoney(d) { var n = d && d.roundType === 'Casual' && d.night; if (!n) return false; var p = n.pots || {}; return !!(n.h2h || Number(p.team) || Number(p.low) || Number(p.lputt) || Number(p.hputt)); }
  var open = {};
  function overText(h, is18) { var s = spansOf(h.over, is18); return s.length > 1 ? s.map(function (x) { return x[0]; }).join(', ') : s[0][0]; }
  function spanLine(m, s, y) {
    var B = m.ghost ? 'The ghost' : m.b, L = s.lead > 0 ? m.a : B, t;
    if (!s.thru) t = 'Not started';
    else if (!s.lead) t = s.done ? (/to/.test(s.score) ? 'Tied, ' + s.score : 'All square') : s.score === 'All square' ? 'All square' : 'Tied, ' + s.score;
    else if (/to/.test(s.score)) { var q = s.score.split(' to '), hi = Math.max(q[0], q[1]), lo = Math.min(q[0], q[1]); t = L + (s.done ? ' won ' : ' leads ') + hi + ' to ' + lo; }
    else t = L + (s.done ? ' won ' : ' ') + s.score;
    var mine = y && (m.a === y || m.b === y), good = mine && s.lead && ((s.lead > 0) === (m.a === y));
    return '<div class="hb-s"><span>' + (s.label ? '<small>' + e(s.label) + '</small>' : '') + '<b class="' + (mine && s.lead ? (good ? 'up' : 'dn') : '') + '">' + e(t) + '</b></span><span class="hb-x">' + (s.done ? (s.cents ? usd(Math.abs(s.cents)) : 'No money') : s.thru ? 'Thru ' + s.thru + ', ' + s.left + ' to play' : '') + '</span></div>';
  }
  function table(m, mp) {
    return '<table class="hb-t"><tr><th>Hole</th><th>Par</th><th>' + e(m.a) + '</th><th>' + e(m.ghost ? 'Ghost' : m.b) + '</th><th></th></tr>' + m.rows.filter(function (x) { return x.on; }).map(function (x) {
      var c = function (g, s, v, w) { return '<td class="' + (w ? 'w' : '') + '">' + (mp ? g + (s ? '<i>' + new Array(s + 1).join('•') + '</i>' : m.ghost && v !== g ? '<small> net ' + v + '</small>' : '') : v + (v === 1 ? ' pt' : ' pts')) + '</td>'; };
      return '<tr><td>' + x.h + '</td><td>' + x.par + '</td>' + c(x.ga, x.sa, x.va, x.w > 0) + c(x.gb, x.sb, x.vb, x.w < 0) + '<td>' + (m.ghost ? e(x.man) : x.w ? '' : 'Tied') + '</td></tr>';
    }).join('') + '</table>' + (mp && !m.ghost && m.n ? '<div class="hb-n">A dot is a stroke.</div>' : m.ghost ? '<div class="hb-n">The last column is whose score the ghost got.</div>' : '');
  }
  window.h2hBetsHtml = function (d) {
    var r = h2hBets(d); if (!r) return '';
    var y = me(), is18 = r.list[0] && r.list[0].rows.length === 18, ov = overText(r.cfg, is18), k = r.risk;
    var L = r.list.map(function (m, i) { return { m: m, i: i, o: y && (m.a === y || m.b === y) ? 0 : 1 }; }).sort(function (a, b) { return a.o - b.o || a.i - b.i; });
    return '<div class="card hb-h"><b>' + (r.mp ? 'Match play' : 'Stableford') + '</b><span>' + '$' + r.amt + (k.bets > 1 ? ' on each of three bets: ' + e(ov.toLowerCase()) : ' a match' + (ov ? ', ' + e(ov.toLowerCase()) : '')) + '. ' + (r.mp ? 'Win a hole, go 1 up.' : 'Most points wins.') + (r.cfg.who === 'all' ? ' Everyone plays everyone.' : '') + '</span></div>' +
      L.map(function (w) {
        var m = w.m, key = m.a + '|' + m.b, O = !!open[key], st = m.rows.some(function (x) { return x.on; });
        return '<div class="card hb-m' + (w.o ? '' : ' mine') + '"><div class="hb-v"><b>' + e(m.a) + '</b><i>v</i><b>' + (m.ghost ? '👻 Ghost' : e(m.b)) + '</b></div><div class="hb-k">' + e(m.strokes) + (m.ghost ? '. The others each cover $' + m.part + '.' : '') + '</div>' + m.spans.map(function (s) { return spanLine(m, s, y); }).join('') +
          (st ? '<button type="button" class="hb-o" data-hb="' + e(key) + '" aria-expanded="' + O + '">' + (O ? 'Hide the holes' : 'Hole by hole') + '</button>' + (O ? table(m, r.mp) : '') : '') + '</div>';
      }).join('');
  };
  var GL = { 'low net': 'Low net', team: 'Team', 'six-six-six': '666', ASS: 'ASS', 'high putts': 'High putts', 'low putts': 'Low putts', 'head-to-head': 'Matches', Garbage: 'Garbage' };
  window.renderSettle = function (d) {
    var el = document.getElementById('settlebody'); if (!el) return;
    d = d || window.data; if (!hasMoney(d)) { el.innerHTML = '<div class="card empty">No bets to settle.</div>'; return; }
    var r = settleUp(d), y = me(); if (!r) { el.innerHTML = ''; return; }
    if (!r.done || r.ghost) { el.innerHTML = '<div class="card empty">' + (r.done ? 'Spin for the ghost first, then this shows who pays whom.' : 'This fills in when everybody has finished.') + '</div>'; return; }
    var pk = 'roostPaid:' + dayKey(d), paid = {}; try { paid = JSON.parse(ls(pk) || '{}') || {}; } catch (x) {}
    var sg = function (c) { return c > 0 ? '+' + usd(c) : c < 0 ? '−' + usd(c) : '0'; }, cl = function (c) { return c > 0 ? 'up' : c < 0 ? 'dn' : ''; };
    var order = r.men.slice().sort(function (a, b) { return r.tot[b] - r.tot[a]; });
    el.innerHTML = '<h2>Settle up</h2><p class="hb-n">' + (r.pay.length ? r.pay.length + (r.pay.length === 1 ? ' payment' : ' payments') + ' and everybody’s square.' : 'Nobody owes anybody.') + '</p>' +
      r.pay.map(function (p) {
        var k = p.from + '>' + p.to + '>' + p.c, on = !!paid[k];
        return '<div class="card hb-p' + (p.from === y || p.to === y ? ' mine' : '') + '"><span><b>' + e(p.from) + '</b><small>pays ' + e(p.to) + '</small></span><b class="hb-c' + (on ? ' ok' : '') + '">' + usd(p.c) + '</b><button type="button" class="su-pill' + (on ? ' on' : '') + '" data-hbpaid="' + e(k) + '" aria-pressed="' + on + '">' + (on ? 'Paid' : 'Mark paid') + '</button></div>';
      }).join('') + (r.pay.length ? '<p class="hb-n">Paid marks are only on this phone.</p>' : '') +
      '<h2>How it adds up</h2>' + order.map(function (p) {
        var parts = r.games.filter(function (g) { return g.money[p]; }).map(function (g) { return e(GL[g.k] || g.k) + ' <b class="' + cl(g.money[p]) + '">' + sg(g.money[p]) + '</b>'; });
        return '<div class="hb-a"><span><b>' + e(p) + '</b><small>' + (parts.join(' · ') || 'Even on everything') + '</small></span><b class="' + cl(r.tot[p]) + '">' + sg(r.tot[p]) + '</b></div>';
      }).join('') +
      r.held.map(function (h) { return '<p class="hb-n">' + e(GL[h.k] || h.k) + ' isn’t in here: ' + (h.k === 'Garbage' ? 'it tied, so the ' + usd(h.c) + ' pot carries.' : 'it has no winner yet.') + '</p>'; }).join('');
  };
  document.addEventListener('click', function (ev) {
    var t = ev.target.closest && ev.target.closest('[data-hb],[data-hbpaid]'); if (!t) return;
    var k = t.getAttribute('data-hb');
    if (k !== null) { open[k] = !open[k]; var box = document.getElementById('matches'); if (box) box.innerHTML = h2hBetsHtml(window.data); var b = [].filter.call(document.querySelectorAll('[data-hb]'), function (x) { return x.getAttribute('data-hb') === k; })[0]; if (b) b.focus({ preventScroll: true }); return; }
    k = t.getAttribute('data-hbpaid'); var pk = 'roostPaid:' + dayKey(window.data), p = {}; try { p = JSON.parse(ls(pk) || '{}') || {}; } catch (x) {}
    if (p[k]) delete p[k]; else p[k] = 1; ls(pk, JSON.stringify(p)); renderSettle();
  });
  window.h2hBets = h2hBets; window.h2hBetsOn = on; window.settleUp = settleUp; window.settleOn = hasMoney; window.betsPay = betsPay; window.betsRisk = risk; window.betsSpans = spansOf; window.betsShare = share;
})();
