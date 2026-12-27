/*
 * The pairs board (Ty, Dec 26, 2026: "so much better than how it is right now ... Build it"): the Team tab on an ASS or Mix it up night.
 * Mockup: https://claude.ai/artifact/YCFC8S9nqaLMjMtu2Dqt7F. Why: project doc nightly-leaderboards-review-dec26.md.
 *   Playing: score (your pair on the left), the hole and who's in, the bets in one row, six (or nine) holes of scorecard, the putts pots.
 *   Over: who won, your money, the bets, every hole. A score missing: whose, and what it's holding up.
 * Three pairs or more (Dec 27, Ty: "looks great"): standings instead of the two big numbers, what rode in, and who won each bet.
 * Only draws. The counting is mixNight in bets.js.
 * Green is always your side, red the other one. Signed out, or not in either pair: names instead of "you", and no green or red.
 */
(function () {
  function e(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function hf(n) { return window.betsHalf ? betsHalf(n) : String(n); }
  function usd(v) { v = Math.abs(v); return '$' + (Math.round(v * 100) % 100 ? v.toFixed(2) : Math.round(v)); }
  function list(a) { return a.length < 2 ? String(a[0]) : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]; }
  var seg = null, segFor = '', more = false;

  window.duoOn = function (d) { var r = window.mixNight ? mixNight(d) : null; return !!r; };

  function mineOf(r, y) { return !y ? -1 : r.teams[0].indexOf(y) >= 0 ? 0 : r.teams[1] && r.teams[1].indexOf(y) >= 0 ? 1 : -1; }
  function pair(r, t, y) { var T = r.teams[t]; return T.indexOf(y) >= 0 ? 'You & ' + T.filter(function (p) { return p !== y; })[0] : T.join(' & '); }

  // ---- a score that never came in ----
  window.duoMiss = function (d, r, y) {
    var m = r.miss; if (!m) return '';
    var isMe = m.who.some(function (w) { return w.indexOf(y) >= 0; }), a = window.RL && RL.user && RL.user(), one = m.late.length === 1, btn = '';
    var names = m.who.length === r.teams.length && m.ball ? '' : list(m.who.map(function (w) { return w.indexOf(y) >= 0 ? (w.length > 1 ? 'you & ' + w.filter(function (p) { return p !== y; })[0] : 'you') : w.join(' & '); }));
    var head = isMe && m.who.length === 1 ? 'Your hole ' + m.h + ' is missing' : names ? 'Hole ' + m.h + ' is missing for ' + names : 'Hole ' + m.h + ' has no scores';
    if (isMe && d.live !== false && window.canSelfEnter && canSelfEnter()) btn = '<button type="button" data-duo="own">Enter your hole ' + m.h + '</button>';
    else if (a && a.admin) btn = '<button type="button" data-duo="admin">Enter hole ' + m.h + '</button>';
    else if (isMe) btn = '<p>Tell Ty, he can put it in.</p>';
    return '<div class="dq-miss" role="status"><b>' + e(head) + '</b><p>The count is waiting on it. ' + (m.late.length > 4 ? m.late.length + ' later holes are' : 'Hole' + (one ? ' ' : 's ') + list(m.late) + (one ? ' is' : ' are')) + ' in and count' + (one ? 's' : '') + ' as soon as ' + m.h + ' is.</p>' + btn + '</div>';
  };

  // ---- the scorecard: a line a pair, the winner of the point shaded ----
  function grid(r, S, o, y, my) {
    var byH = {}; r.rows.forEach(function (q) { byH[q.h] = q; });
    var L = S.lines(S.holes[0]), n = S.holes.length, nameW = n > 6 ? 28 : 34, w = (100 - nameW) / n;
    return L.map(function (g, k) {
      var lab = g.lab === 'low ball ' ? 'Best ball' : g.lab === 'total ' ? 'Pair total' : S.name;
      return '<table class="dq-t' + (n > 6 ? ' nine' : '') + '" aria-label="' + e(S.name + ', ' + lab + ', net') + '"><thead><tr><th scope="col" style="width:' + nameW + '%">' + e(lab) + '</th>' + S.holes.map(function (h) { return '<th scope="col" style="width:' + w + '%"' + (h === r.next ? ' class="now"' : '') + '>' + h + '</th>'; }).join('') + '</tr></thead><tbody>' +
        o.map(function (t) {
          return '<tr><th scope="row"' + (t === my ? ' class="me"' : '') + '>' + e(pair(r, t, y)) + '</th>' + S.holes.map(function (h) {
            var v = S.lines(h)[k].v[t], q = byH[h], x = q && q.res[k], won = x && (x.w === t || (x.sp && x.sp.indexOf(t) >= 0)), hole = r.miss && r.miss.h === h && v === null;
            return '<td class="' + (won ? 'w ' + (my < 0 ? 'nt' : t === my ? 'us' : 'them') : x ? 'l' : hole ? 'q' : '') + '">' + (hole ? '?' : v === null ? '' : v) + (won ? '<i class="dq-vh"> won the point</i>' : '') + '</td>';
          }).join('') + '</tr>';
        }).join('') + (k === L.length - 1 && !r.halve && S.holes.some(function (h) { return byH[h] && byH[h].ride; }) ? '<tr class="dq-ri"><th scope="row">Riding on</th>' + S.holes.map(function (h) { return '<td>' + (byH[h] && byH[h].ride || '') + '</td>'; }).join('') + '</tr>' : '') + '</tbody></table>';
    }).join('');
  }

  // ---- the bets, one box each, said from your side ----
  function bets(r, my, o) {
    if (!r.bets.length) return '';
    return '<div class="dq-b" style="grid-template-columns:repeat(' + r.bets.length + ',minmax(0,1fr))">' + r.bets.map(function (b, i) {
      var night = b.label === 'Whole night', S = night ? null : r.segs[i], p = night ? r.pts : S.pts, k = night ? 1 : r.halve ? S.unit : 1, thru = night ? r.thru : S.thru;
      var now = !night && r.cur === S, t = p[0] === p[1] ? -1 : p[0] > p[1] ? 0 : 1, over = b.done || (night && r.sure >= 0), dif = hf(Math.abs(p[0] - p[1]) / k), big, sub, c = '';
      if (t >= 0 && thru && my >= 0) c = t === my ? 'up' : 'dn';
      if (over) big = t < 0 ? 'Tied' : my < 0 ? 'Won' : t === my ? 'Won' : 'Lost';
      else if (!thru) big = 'To play';
      else big = t < 0 ? 'Even' : dif + (my < 0 || t === my ? ' up' : ' down');
      if (my < 0) sub = t >= 0 && thru ? e(r.name(t)) : over ? (r.amt ? 'No money' : '') : r.amt ? 'for ' + usd(r.amt) : 'for fun';
      else if (!r.amt) sub = over ? '' : 'for fun';
      else sub = !over ? 'for ' + usd(r.amt) : t < 0 ? '$0' : (t === my ? '+' : '−') + usd(r.amt);
      return '<div class="dq-bx' + (now ? ' now' : '') + '"><small>' + (night ? 'Night' : S.from + '–' + S.to + (now ? ', now' : '')) + '</small><b class="' + c + '">' + big + '</b><span class="' + (over ? c : '') + '">' + sub + '</span></div>';
    }).join('') + '</div>';
  }

  function holeCard(d, r, o, y) {
    var S = r.cur, h = r.next, N = S.nets(h), lbt = S.lbt, g = window.nightGame || String;
    var how = S.ball ? 'Lowest net takes it' : lbt ? 'Best ball is ' + S.unit + ', pair total is ' + (S.unit + r.ride) + (r.ride ? ' with the ' + r.ride + ' that rode in' : '') : g(S.game);
    var row = function (t) {
      var v = N[t], T = r.teams[t], inn = v.filter(function (x) { return x !== null; }), out = T.filter(function (p, i) { return v[i] === null; });
      var txt = S.ball ? (v[0] === null ? 'still out' : v[0]) : !inn.length ? 'still out' : out.length ? inn[0] + ', ' + (out[0] === y ? 'you’re' : e(out[0])) + ' still out' : v[0] + ' and ' + v[1];
      return '<div class="dq-r"><span>' + e(pair(r, t, y)) + '</span><b>' + txt + '</b></div>';
    };
    return '<div class="dq-h"><div class="dq-r"><b class="dq-n">Hole ' + h + '</b><b>Worth ' + r.worth + (r.worth === 1 ? ' point' : ' points') + '</b></div><p>' + e(S.name) + '. ' + e(how) + (r.ride && !lbt ? '. ' + r.ride + ' rode in' : '') + '.</p>' +
      (N.some(function (v) { return v.some(function (x) { return x !== null; }); }) ? o.map(row).join('') + '<p class="dq-net">Net scores</p>' : '') + '</div>';
  }

  function moneyCard(d, y) {
    var s = window.settleUp && settleOn(d) ? settleUp(d) : null; if (!s || !s.done || !y || !(y in s.tot)) return '';
    if (s.ghost || s.garbWait) return '<div class="dq-m"><div><b>Your money</b><p>' + (s.ghost ? 'Waiting on the ghost’s spin.' : 'Waiting on Garbage.') + '</p></div></div>';
    var c = s.tot[y] / 100, L = { 'team points': 'Pair bets', 'low putts': 'Low putts', 'high putts': 'High putts', Garbage: 'Garbage' }, p = s.pay.filter(function (x) { return x.from === y; });
    return '<div class="dq-m"><div><b class="' + (c > 0 ? 'up' : c < 0 ? 'dn' : '') + '">' + (c ? 'You’re ' + (c > 0 ? 'up ' : 'down ') + usd(c) : 'You broke even') + '</b>' + s.games.filter(function (g) { return g.money[y]; }).map(function (g) { return '<p>' + e(L[g.k] || g.k) + ' ' + (g.money[y] > 0 ? '+' : '−') + usd(g.money[y] / 100) + '</p>'; }).join('') + '</div>' +
      '<button type="button" data-duo="settle">' + (p.length === 1 ? 'Pay ' + e(p[0].to) + ' ' + usd(p[0].c / 100) : 'Settle up') + '</button></div>';
  }

  // ---- three pairs or more ----
  var TH = ['', '1st', '2nd', '3rd', '4th', '5th', '6th'];
  function place(p, t) { return (p.filter(function (v) { return v === p[t]; }).length > 1 ? 'T' : '') + TH[p.filter(function (v) { return v > p[t]; }).length + 1]; }
  function up(b, r) { var c = b.each - r.amt; return !r.amt ? '' : c > 0.004 ? '+' + usd(c) : 'Even'; }   // what a winner is up, without his own stake

  function manyBets(r, my) {   // while playing: a box a bet, where you stand in it
    if (!r.bets.length) return '';
    return '<div class="dq-b" style="grid-template-columns:repeat(' + r.bets.length + ',minmax(0,1fr))">' + r.bets.map(function (b, i) {
      var night = b.label === 'Whole night', S = night ? null : r.segs[i], p = night ? r.pts : S.pts, thru = night ? r.thru : S.thru, now = !night && r.cur === S, hi = Math.max.apply(null, p), big, sub, c = '', cs = '';
      var W = b.done ? b.w : night && r.sure >= 0 ? [r.sure] : p.map(function (v, t) { return t; }).filter(function (t) { return p[t] === hi; }), over = b.done || (night && r.sure >= 0), won = W.indexOf(my) >= 0;
      if (over && my >= 0) { big = won ? W.length > 1 ? 'Split' : 'Won' : 'Lost'; c = cs = won ? 'up' : 'dn'; sub = !r.amt ? '' : !won ? '−' + usd(r.amt) : b.done ? up(b, r) : '+' + usd(r.amt * (r.teams.length - 1)); if (won && sub === 'Even') c = cs = ''; }
      else if (over) { big = W.length > 1 ? 'Split' : 'Won'; sub = W.length > 1 ? W.length + ' pairs' : e(r.name(W[0])); }
      else if (!thru) { big = 'To play'; sub = r.amt ? 'for ' + usd(r.amt) : 'for fun'; }
      else if (my < 0) { big = W.length > 1 ? 'Level' : 'Lead'; sub = W.length > 1 ? W.length + ' pairs' : e(r.name(W[0])); }
      else {
        var next = Math.max.apply(null, p.filter(function (v, t) { return t !== my; }));
        big = p[my] === next && p[my] === hi ? 'Level' : p[my] === hi ? hf(hi - next) + ' up' : hf(hi - p[my]) + ' back'; c = p[my] < hi ? 'dn' : next < hi ? 'up' : ''; sub = place(p, my) + (r.amt ? ', ' + usd(r.amt) : '');
      }
      return '<div class="dq-bx' + (now ? ' now' : '') + '"><small>' + (night ? 'Night' : S.from + '–' + S.to + (now ? ', now' : '')) + '</small><b class="' + c + '">' + big + '</b><span class="' + cs + '">' + sub + '</span></div>';
    }).join('') + '</div>';
  }
  function betRows(r, y) {   // at the end: who won each bet and what each man is up
    return !r.bets.length ? '' : '<div class="card dq-br">' + r.bets.map(function (b, i) {
      var night = b.label === 'Whole night', S = night ? null : r.segs[i], p = night ? r.pts : S.pts, all = b.w.length === r.teams.length, mine = b.w.some(function (t) { return r.teams[t].indexOf(y) >= 0; });
      return '<div><small>' + (night ? 'Night' : S.from + '–' + S.to) + '</small><span><b' + (mine && !all ? ' class="up"' : '') + '>' + (all ? 'All tied' : b.w.map(function (t) { return e(pair(r, t, y)); }).join(' / ')) + '</b><i>' + (b.how ? 'Tied at ' + hf(Math.max.apply(null, p)) + ', won ' + e(b.how) : b.w.length > 1 && !all ? 'Tied at ' + hf(Math.max.apply(null, p)) + ', they split it' : night ? 'Most points' : e(S.name)) + '</i></span><b>' + (all || !r.amt ? '' : up(b, r) + (up(b, r) === 'Even' ? '' : ' each')) + '</b></div>';
    }).join('') + '</div>';
  }
  function standings(d, r, y, my) {
    var hi = Math.max.apply(null, r.pts), nb = r.bets.filter(function (b) { return b.label === 'Whole night'; })[0], W = nb && r.done ? nb.w : r.order.filter(function (t) { return r.pts[t] === hi; }), night = r.pay === 'each' ? ' on points' : ' the night', last = r.rows.length ? r.rows[r.rows.length - 1].h : 0;
    var left = r.done ? 'Final' : r.sure >= 0 ? (r.sure === my ? 'You’ve won' : e(r.name(r.sure)) + ' have won') + night : !r.thru ? 'Not started' : 'Thru ' + last + (r.ride ? ', <em>' + r.ride + ' riding</em>' : '');
    return '<div class="card dq-c">' + (r.done ? '<h2 class="dq-w">' + (W.length === r.teams.length ? 'Everybody tied' : W.map(function (t) { return e(pair(r, t, y)); }).join(' / ') + (W.length > 1 ? (r.pay === 'each' ? ' tie' : ' split') : ' win') + night) + (nb && nb.how ? '<small>Tied at ' + hf(hi) + ', won ' + e(nb.how) + '</small>' : '') + '</h2>' : '') +
      '<button type="button" class="dq-tap dq-st" data-duo="more" aria-expanded="' + more + '">' + r.order.map(function (t) {
        return '<span class="dq-sr' + (t === my ? ' me' : '') + '"><small>' + (r.thru ? place(r.pts, t) : '') + '</small><b>' + e(pair(r, t, y)) + '</b><small>' + (r.pts[t] < hi ? hf(hi - r.pts[t]) + ' back' : '') + '</small><strong>' + hf(r.pts[t]) + '</strong></span>';
      }).join('') + '<span class="dq-f"><b class="' + (r.sure >= 0 && my >= 0 ? (r.sure === my ? 'up' : 'dn') : '') + '">' + left + '</b><span>' + (r.done ? (my >= 0 ? 'Your score and putts' : 'Putts') : r.miss ? 'A score is missing' : r.toPlay + (r.toPlay === 1 ? ' point left' : ' points left')) + '<i class="dq-ch" aria-hidden="true">›</i></span></span></button>' +
      (more && window.duoTiles ? '<div class="tn-g dq-g">' + duoTiles(d) + '</div>' : '') + '</div>';
  }

  window.duoHtml = function (d, r, y) {
    var my = r.two ? mineOf(r, y) : r.teams.map(function (t) { return !!y && t.indexOf(y) >= 0; }).indexOf(true), o = r.two ? (my === 1 ? [1, 0] : [0, 1]) : (my < 0 ? [] : [my]).concat(r.order.filter(function (t) { return t !== my; })), a = r.pts[o[0]], b = r.pts[o[1]], dif = a - b, lead = dif > 0 ? o[0] : dif < 0 ? o[1] : -1;
    if (segFor !== String(d.title)) { segFor = String(d.title); seg = null; more = false; }
    var side = function (t, i) { return '<span class="dq-s' + (i ? ' r' : '') + '"><i class="' + (t === my ? 'me' : '') + '">' + e(pair(r, t, y)) + '</i><b class="' + (r.done && lead >= 0 && lead !== t ? 'lost' : '') + '">' + hf(r.pts[t]) + '</b></span>'; };
    var two = '<span class="dq-2">' + o.map(side).join('') + '</span>', night = r.pay === 'each' ? ' on points' : ' the night';
    var stand = r.sure >= 0 ? (r.sure === my ? 'You’ve won' : my >= 0 ? 'They’ve won' : e(r.name(r.sure)) + ' have won') + night : !r.thru ? 'Not started' : !dif ? 'Even' + (r.pay === 'each' ? '' : ' for the night') : my < 0 ? e(r.name(lead)) + ' lead by ' + hf(Math.abs(dif)) : hf(Math.abs(dif)) + (dif > 0 ? ' up' : ' down') + (r.pay === 'each' ? ' on points' : ' for the night');
    var html = !r.two ? standings(d, r, y, my) : '<div class="card dq-c">' + (r.done ? '<h2 class="dq-w">' + (lead < 0 ? 'The night is tied' : e(pair(r, lead, y)) + ' win' + night) + '</h2>' : '') +
      '<button type="button" class="dq-tap" data-duo="more" aria-expanded="' + more + '">' + two + '<span class="dq-f"><b class="' + (my >= 0 && (r.sure >= 0 || (r.thru && dif && !r.done)) ? ((r.sure >= 0 ? r.sure === my : dif > 0) ? 'up' : 'dn') : '') + '">' + (r.done ? 'Final' : stand) + '</b><span>' + (r.done ? (my >= 0 ? 'Your score and putts' : 'Putts') : r.miss ? (r.thru ? 'Counted through ' + r.rows[r.rows.length - 1].h : 'Nothing counted yet') : r.toPlay + (r.toPlay === 1 ? ' point left' : ' points left')) + '<i class="dq-ch" aria-hidden="true">›</i></span></span></button>' +
      (more && window.duoTiles ? '<div class="tn-g dq-g">' + duoTiles(d) + '</div>' : '') + '</div>';
    if (r.done) html += moneyCard(d, y); else html += r.miss ? duoMiss(d, r, y) : r.cur ? holeCard(d, r, o, y) : '';
    html += r.two ? bets(r, my, o) : r.done ? betRows(r, y) : manyBets(r, my);
    if (r.left) html += '<p class="hb-n">' + hf(r.left.n) + ' still riding after the last hole: ' + (r.left.w.length ? e(r.left.w.map(function (t) { return pair(r, t, y); }).join(' / ')) + (r.left.w.length > 1 ? ' split them' : ' got them') + ', low net for the night' : 'nobody got them, the nets tied') + '.</p>';
    var at = seg !== null && r.segs[seg] ? seg : Math.max(0, r.segs.indexOf(r.cur));
    html += '<div class="card dq-k">' + (r.done ? '<div class="dq-r dq-kh"><b>Hole by hole, net</b><span>Shaded won the point</span></div>' + r.segs.map(function (S) { return grid(r, S, o, y, my); }).join('')
      : '<div class="dq-tabs">' + r.segs.map(function (S, i) { return '<button type="button" data-duo-seg="' + i + '" aria-pressed="' + (i === at) + '">' + (r.segs.filter(function (q) { return q.name === S.name; }).length > 1 ? S.from + '–' + S.to : e(S.name)) + '</button>'; }).join('') + '</div>' + grid(r, r.segs[at], o, y, my)) + '</div>';
    return '<div class="dq">' + html + (window.duoPutts ? duoPutts(d) : '') + '</div>';
  };

  document.addEventListener('click', function (ev) {
    var b = ev.target.closest && ev.target.closest('[data-duo],[data-duo-seg]'); if (!b) return;
    var k = b.getAttribute('data-duo'), s = b.getAttribute('data-duo-seg');
    if (k === 'settle') { showTab('settle'); window.scrollTo(0, 0); return; }
    if (k === 'own') { var sb = document.querySelector('#sbar:not(.hide) button'); if (sb) { sb.click(); return; } k = 'admin'; }   // the score bar's sheet, already on the hole he owes
    if (k === 'admin') { showTab('adminenter'); window.scrollTo(0, 0); return; }
    if (k === 'more') more = !more; else seg = Number(s);
    renderTeams(window.data);
    var f = document.querySelector(k ? '[data-duo="more"]' : '[data-duo-seg="' + s + '"]'); if (f) f.focus({ preventScroll: true });
  });
})();
