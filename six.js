/*
 * Six-six-six (Ty, Dec 5, 2026): four players, own ball, 18 holes. Partners swap every six holes so everyone
 * partners everyone once:
 *   holes 1-6:   A & B v C & D
 *   holes 7-12:  A & C v B & D
 *   holes 13-18: A & D v B & C
 * (A, B, C, D = the order saved in Night setup, data.night.six.) Each six is its own bet: the night's team game
 * (best ball, Vegas, ...) on net (or gross) scores decides it, lowest total wins, and the winning pair splits that
 * six's pot ($X a man). A tied six carries its pot into the next six; a tie on 13-18 is a push (everyone gets his
 * share back). Worked out here from the scorecards on the board; the sheet's Team Game tab isn't used.
 *
 * window.sixCalc(d) -> null, or { order, game, amt, gross, segs: [...], won: { name: $ }, paid: $ a man, done }
 *   seg = { n, from, to, pairs: [[a, b], [c, d]], tot: [x, y], thru, done, res: 'live'|'win'|'carry'|'push',
 *           win: 0|1|-1, lead: 0|1|-1, stake, carryIn, holes: [{ h, par, v: [x, y] }] }
 *   (began = the hole being played when somebody already has a score on it, else 0)
 * Also settled (sixes paid out so far) and riding (a carried pot waiting on the next six).
 */
(function () {
  var PAIRS = [[[0, 1], [2, 3]], [[0, 2], [1, 3]], [[0, 3], [1, 2]]];
  var GAMES = ['Min', 'Max', 'Sum', 'Vegas', 'Reverse Vegas', 'Alt-Min-Max', 'Min-Max', 'Daytona'];
  function num(v) { var n = parseFloat(v); return isNaN(n) ? null : n; }
  function teamVal(game, a, b, hn, par) {
    var lo = Math.min(a, b), hi = Math.max(a, b);
    switch (game) {
      case 'Max': return hi;
      case 'Sum': return a + b;
      case 'Vegas': return lo * 10 + hi;
      case 'Reverse Vegas': return hi * 10 + lo;
      case 'Alt-Min-Max': return hn % 2 === 0 ? lo : hi;
      case 'Min-Max': return hn % 2 === 0 ? hi : lo;
      case 'Daytona': return lo <= par ? lo * 10 + hi : hi * 10 + lo;
      default: return lo;   // Min = best ball
    }
  }
  function sixCalc(d) {
    var c = d && d.roundType === 'Casual' && d.night;
    if (!c || c.sides !== 'six' || !c.six || c.six.length !== 4) return null;
    var o = c.six, game = GAMES.indexOf(c.game) >= 0 ? c.game : 'Min', amt = Number((c.pots || {}).team) || 0, gross = c.hcp === 'gross';
    var by = {}; (d.cards || []).forEach(function (x) { by[x.name] = x; });
    var meta = function (i) { for (var k = 0; k < 4; k++) { var cd = by[o[k]], h = cd && cd.holes && cd.holes[i]; if (h) return h; } return null; };
    var val = function (nm, i) { var cd = by[nm], h = cd && cd.holes && cd.holes[i]; return h ? num(gross ? h.g : h.n) : null; };
    var won = {}; o.forEach(function (p) { won[p] = 0; });
    var segs = [], carry = 0, pot = amt * 4;
    PAIRS.forEach(function (pp, s) {
      var pairs = pp.map(function (q) { return [o[q[0]], o[q[1]]]; }), tot = [0, 0], thru = 0, hs = [];
      for (var k = 0; k < 6; k++) {
        var i = s * 6 + k, m = meta(i), v = pairs.map(function (pr) { return [val(pr[0], i), val(pr[1], i)]; });
        if (!m || v.some(function (x) { return x[0] === null || x[1] === null; })) break;
        var hn = num(m.hole) || i + 1, par = num(m.par) || 4;
        var tv = [teamVal(game, v[0][0], v[0][1], hn, par), teamVal(game, v[1][0], v[1][1], hn, par)];
        tot[0] += tv[0]; tot[1] += tv[1]; thru++; hs.push({ h: hn, par: par, v: tv });
      }
      // Dec 28: began = the hole being played, once anybody has a score in this six (thru waits for all four)
      var began = 0; if (thru < 6) o.forEach(function (p) { if (val(p, s * 6 + thru) !== null) { var mb = meta(s * 6 + thru); began = (mb && num(mb.hole)) || s * 6 + thru + 1; } });
      // Dec 5 review: a carried pot only rides on the six right after the tie (a later six shows its own pot until then).
      var done = thru === 6, carryIn = s === 0 || done || segs[s - 1].done ? carry : 0, stake = pot + carryIn, res = 'live', win = -1;
      var lead = thru ? (tot[0] < tot[1] ? 0 : tot[1] < tot[0] ? 1 : -1) : -1;
      if (done) {
        if (tot[0] === tot[1]) {
          if (s < 2) { res = 'carry'; carry = stake; }
          else { res = 'push'; o.forEach(function (p) { won[p] += stake / 4; }); carry = 0; }
        } else {
          res = 'win'; win = lead; pairs[win].forEach(function (p) { won[p] += stake / 2; }); carry = 0;
        }
      }
      segs.push({ n: s + 1, from: s * 6 + 1, to: s * 6 + 6, pairs: pairs, tot: tot, thru: thru, began: began, done: done, res: res, win: win, lead: lead, stake: stake, carryIn: carryIn, holes: hs });
    });
    // settled = sixes whose money has been paid out (a carried six settles with the next six that's won or pushed);
    // riding = a carried pot still waiting on the next six.
    var settled = 0; segs.forEach(function (sg, k) { if (sg.res === 'win' || sg.res === 'push') settled = k + 1; });
    var riding = segs.filter(function (sg, k) { return sg.res === 'carry' && k >= settled; }).length ? carry : 0;
    return { order: o, game: game, amt: amt, gross: gross, segs: segs, won: won, paid: amt * 3, done: segs[2].done, settled: settled, riding: riding };
  }
  window.sixCalc = sixCalc;
  window.SIX_GAMES = GAMES;
  window.SIX_PAIRS = PAIRS;
})();
