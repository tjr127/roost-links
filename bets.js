/*
 * Casual-night bets (Ty, Dec 23, 2026): head-to-head matches, and Settle up (casual and, since Dec 26, league nights). Rules: project doc casual-and-pickup-rounds.md.
 *   d.night.h2h = { way: 'match' | 'stable', who: 'pairs' | 'all', men: [names], pairs: [[a, b], ...], odd: name or '', gh: { hole: name },
 *                   over: 'all' | 'front' | 'back' | 'nassau' | 'six1' | 'six2' | 'six3' | 'sixes', amt: $ a bet }   (night-h2h.gs)
 *   Match play: the higher course handicap gets the full difference, on the hardest holes of the night. Stableford: everyone's own strokes.
 *   A match pays amt from the loser to the winner; all square is no money. Three-way "over" choices are three bets.
 *   Odd man out: he plays the ghost. On each hole the ghost's score is one of the others', drawn when the night is saved (gh); both play off
 *   their own strokes. The others each cover an even part of the bet in whole dollars, win or lose.
 * h2hBets(d) -> null or { cfg, list, money: { name: cents }, won, lost, done, risk }.   Works from the scorecards on the board.
 * settleUp(d) -> who pays whom over every bet of the night, in the fewest payments (closest to the pin is settled on its own: Ty, Dec 26); settlePast(night) = an earlier night.   betsPay(totals) is that part alone.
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
  // Dec 25 (Ty): a bet at $0 is "Just for fun": scored and shown the same, no money. Teams and matches are simply at 0; low net and putts carry a mark (cfg.fun).
  function isFun(n, k) { if (!n || Number((n.pots || {})[k])) return false; return k === 'team' ? n.sides === 'six' || (n.teams || []).length > 0 : !!(n.fun && n.fun[k]); }
  function share(amt, others) { return amt ? Math.max(1, Math.round(amt / Math.max(1, others))) : 0; }   // each man's part of the ghost's bet, whole dollars
  // Both sides of a ghost match in words: man plays for the others' parts added up. bets: how many bets are in the match.
  function ghostSay(man, part, others, bets) { return !part ? 'No money on it.' : (bets > 1 ? 'On each of the ' + bets + ' bets, ' : '') + man + ' plays for $' + part * others + ', win or lose. The other ' + others + ' guys put in $' + part + ' each.'; }
  // Most one man can lose. men: how many are playing.
  function risk(h, men, is18) {
    var x = spansOf(h.over, is18).length, all = h.who === 'all', c = all ? men * (men - 1) / 2 : Math.ceil(men / 2), g = !all && men % 2 ? share(h.amt, men - 1) : 0;
    return { matches: c, each: all ? men - 1 : 1, bets: x, most: x * (all ? h.amt * (men - 1) : g ? Math.max(h.amt + g, g * (men - 1)) : h.amt), part: g, others: men - 1 };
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
      return { a: a, b: b, ghost: gho, part: part, others: others.length, rows: rows, spans: spans, done: spans.every(function (s) { return s.done; }),
        strokes: gho ? 'Both use their own strokes' : mp ? (dif ? hi + ' gets ' + Math.abs(dif) : 'No strokes') : gross ? 'No strokes' : 'Full strokes for both', to: hi, n: Math.abs(dif) };
    });
    return { cfg: h, mp: mp, amt: amt, men: men, list: list, money: money, won: won, lost: lost, done: list.every(function (m) { return m.done; }), risk: risk({ over: h.over, who: h.who, amt: amt }, men.length, is18) };
  }

  // ---- Mix it up (cfg.fmt 'mix'): fixed pairs, a format for each stretch, points a hole. ASS is a preset of it. ----
  // Strokes: each stretch gets its share of the pair's (alt shot half the two added up, scramble 35/15) or the man's (Shamble cfg.sha), on its own
  // hardest holes. A hole's points go to the best; ties ride (cfg.mix.tie 'split' = two pairs tied for best share it; two pairs in all: tie2 'halve'
  // = nobody gains, 'carry' = rides). Points still riding at the end go to the low net for the night. Low Ball/Low Total = 1 + 1 points.
  var PG = { 'Min': function (l) { return l; }, 'Max': function (l, h) { return h; }, 'Sum': function (l, h) { return l + h; }, 'Vegas': function (l, h) { return l * 10 + h; }, 'Reverse Vegas': function (l, h) { return h * 10 + l; },
    'Daytona': function (l, h, n, par) { return l <= par ? l * 10 + h : h * 10 + l; }, 'Alt-Min-Max': function (l, h, n) { return n % 2 ? h : l; }, 'Min-Max': function (l, h, n) { return n % 2 ? l : h; } };
  var LBT = 'Low Ball/Low Total', SEGN = { alt: 'Alt shot', scr: 'Scramble', sha: 'Shamble', own: 'Own ball' };
  function rd(x) { return Math.round(Math.round(x * 1000) / 1000); }
  function hf(n) { return n % 1 ? (Math.floor(n) || '') + '½' : String(n); }
  function J(a) { return a.length < 3 ? a.join(' and ') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]; }
  function mixNight(d) {
    var n = d && d.roundType === 'Casual' && d.night, M = n && n.fmt === 'mix' && n.mix; if (!M) return null;
    var teams = (n.teams || []).filter(function (t) { return t.length === 2; }), T = teams.map(function (t, i) { return i; }), by = {}; (d.cards || []).forEach(function (c) { by[c.name] = c; });
    if (T.length < 2 || teams.some(function (t) { return !by[t[0]] || !by[t[1]]; })) return null;
    var H = by[teams[0][0]].holes.map(function (x) { return { h: Number(x.hole), par: num(x.par) || 4, idx: num(x.idx) || Number(x.hole) }; }), gross = n.hcp === 'gross', sha = Number(n.sha) || 0.85, two = T.length === 2, halve = two && M.tie2 !== 'carry';
    var hc = function (p) { return gross ? 0 : num(by[p].hcp) || 0; }, cell = {}; teams.forEach(function (t) { t.forEach(function (p) { cell[p] = {}; by[p].holes.forEach(function (x) { var g = num(x.g); cell[p][Number(x.hole)] = g === null ? null : { g: g, t: num(x.pt) || 0 }; }); }); });
    var z = function () { return T.map(function () { return 0; }); }, tot = z(), putts = z(), rows = [], ride = 0, stop = false, thru = 0;
    var spread = function (k, hs) { var o = hs.slice().sort(function (a, b) { return a.idx - b.idx; }), m = {}; hs.forEach(function (x) { m[x.h] = 0; }); if (k < 0) o.reverse(); for (var i = 0; i < Math.abs(k); i++) m[o[i % o.length].h] += k < 0 ? -1 : 1; return m; };
    var segs = M.segs.map(function (m) {
      var hs = H.filter(function (x) { return x.h >= m.from && x.h <= m.to; }), ball = m.fmt === 'alt' || m.fmt === 'scr', part = hs.length / H.length, lbt = !ball && m.game === LBT, w1 = lbt ? 1 : m.w || 1, per = lbt ? 2 : w1;
      var S = { fmt: m.fmt, name: SEGN[m.fmt], game: m.game, from: m.from, to: m.to, ball: ball, lbt: lbt, per: per, n: hs.length, pts: z(), putts: z(), net: z(), thru: 0, end: '' };
      S.hc = teams.map(function (t) { var a = hc(t[0]), b = hc(t[1]); return ball ? [rd((m.fmt === 'alt' ? rd((a + b) / 2) : rd(Math.min(a, b) * 0.35 + Math.max(a, b) * 0.15)) * part)] : t.map(function (p) { return rd(rd(hc(p) * (m.fmt === 'sha' ? sha : 1)) * part); }); });
      var st = S.hc.map(function (v) { return v.map(function (k) { return spread(k, hs); }); });
      var worked = function (x, v) { var lo = v.map(function (y) { return y[0]; }); return ball ? [['', lo]] : lbt ? [['low ball ', lo], ['total ', v.map(function (y) { return y[0] + y[1]; })]] : [['', v.map(function (y) { return PG[m.game] ? PG[m.game](y[0], y[1], x.h, x.par) : y[0]; })]]; };
      // Dec 26, for the pairs board (duo.js): each man's net on a hole (null = not in; one ball = one entry a pair), and the lines it counts for.
      S.holes = hs.map(function (x) { return x.h; });
      S.nets = function (h) { return teams.map(function (t, i) { return ball ? [(function (q) { return q ? q.g - st[i][0][h] : null; })(cell[t[0]][h] || cell[t[1]][h])] : t.map(function (p, j) { return cell[p][h] ? cell[p][h].g - st[i][j][h] : null; }); }); };
      S.lines = function (h) {
        var x = hs.filter(function (q) { return q.h === h; })[0], N = S.nets(h), full = N.map(function (v) { return v.every(function (q) { return q !== null; }); }), v = N.map(function (a) { return a.map(function (q) { return q === null ? 99 : q; }).sort(function (a, b) { return a - b; }); });
        return worked(x, v).map(function (g) { return { lab: g[0], v: g[1].map(function (q, t) { return full[t] || (g[0] === 'low ball ' && q < 99) ? q : null; }) }; });
      };
      hs.forEach(function (x) {
        if (stop) return;
        var c = teams.map(function (t) { return ball ? [cell[t[0]][x.h] || cell[t[1]][x.h]] : [cell[t[0]][x.h], cell[t[1]][x.h]]; });
        if (c.some(function (v) { return v.some(function (q) { return !q; }); })) { stop = true; return; }
        S.thru++; thru++;
        var v = c.map(function (q, t) { return q.map(function (y, i) { return y.g - st[t][i][x.h]; }).sort(function (a, b) { return a - b; }); });
        T.forEach(function (t) { var s = v[t].reduce(function (a, b) { return a + b; }, 0), q = c[t].reduce(function (a, y) { return a + y.t; }, 0); tot[t] += s; S.net[t] += s; putts[t] += q; S.putts[t] += q; });
        var G = worked(x, v);
        var row = { h: x.h, res: [] }, tied = 0;
        G.forEach(function (g, i) {   // what's riding goes with the last point of the hole
          var best = Math.min.apply(null, g[1]), w = T.filter(function (t) { return g[1][t] === best; }), worth = w1 + (i === G.length - 1 ? ride : 0), sp = !two && M.tie === 'split' && w.length === 2;
          if (w.length === 1) S.pts[w[0]] += worth; else if (sp) w.forEach(function (t) { S.pts[t] += worth / 2; }); else if (!halve) tied += worth;
          row.res.push({ lab: g[0], v: g[1], w: w.length === 1 ? w[0] : -1, sp: sp ? w : null, worth: worth });
        });
        ride = row.ride = tied; rows.push(row);
        if (halve && !S.end) { var dd = Math.abs(S.pts[0] - S.pts[1]) / w1, left = S.n - S.thru; if (left && dd > left * (lbt ? 2 : 1)) S.end = dd + ' & ' + left; }
      });
      S.done = S.n > 0 && S.thru === S.n; S.unit = w1; return S;
    });
    var done = segs.every(function (s) { return s.done; }), left = null;
    if (done && ride) { var lo = Math.min.apply(null, tot), lw = T.filter(function (t) { return tot[t] === lo; }), ok = lw.length === 1 || (!two && M.tie === 'split' && lw.length === 2); left = { n: ride, w: ok ? lw : [] }; left.w.forEach(function (t) { segs[segs.length - 1].pts[t] += ride / lw.length; }); ride = 0; }
    var pts = T.map(function (t) { return segs.reduce(function (a, s) { return a + s.pts[t]; }, 0); });
    // the money: a pot (or, for two pairs, a match) on each stretch and / or the whole night
    var amt = Number((n.pots || {}).team) || 0, men = [].concat.apply([], teams), won = {}, paid = 0, bets = [], name = function (t) { return teams[t].join(' & '); }; men.forEach(function (p) { won[p] = 0; });
    var tb = (n.tie || {}).team === 'split' ? [] : (n.tb || ['putts']).filter(function (k) { return k !== 'split'; });
    var bet = function (label, p, q, net, ok, go, end, whole) {
      var hi = Math.max.apply(null, p), w0 = T.filter(function (t) { return p[t] === hi; }), w = w0, how = '', sc = p.slice().sort(function (a, b) { return b - a; }), text;
      if (ok && !two) tb.forEach(function (k) { if (w.length < 2) return; var v = w.map(function (t) { return (k === 'net' ? net : q)[t]; }), m = Math.min.apply(null, v), x = w.filter(function (t, i) { return v[i] === m; }); if (x.length < w.length) how = k === 'net' ? 'on low net' : 'on fewest putts'; w = x; });
      var set = ok || (!!end && !whole), dead = two && w0.length > 1;
      if (!go) text = 'Not started';
      else if (two && !whole && halve) text = dead ? 'All square' : name(w[0]) + (set ? ' won ' : ' ') + (end || sc[0] - sc[1] + ' up');
      else if (two) text = dead ? 'Tied on ' + hf(hi) : name(w[0]) + (set ? ' won ' : ' lead ') + hf(sc[0]) + ' to ' + hf(sc[1]);
      else text = w.map(name).join(' / ') + (set ? (w.length > 1 ? ' split it' : ' won') : w.length > 1 ? ' level' : ' lead') + ' with ' + hf(hi) + (hi > 0 && hi <= 1 ? ' point' : ' points') + (how ? ', ' + how : '');
      var each = 0; if (set) { paid += amt; if (dead) men.forEach(function (p2) { won[p2] += amt; }); else { each = amt * men.length / w.length / 2; w.forEach(function (t) { teams[t].forEach(function (p2) { won[p2] += each; }); }); } }
      bets.push({ label: label, text: text, done: set, w: go && !dead ? w : [], each: each, dead: dead, how: how });
    };
    if (M.pay !== 'all') segs.forEach(function (s) { bet('Holes ' + s.from + ' to ' + s.to + ', ' + s.name.toLowerCase(), halve ? s.pts.map(function (v) { return v / s.unit; }) : s.pts, s.putts, s.net, s.done, s.thru > 0, s.end); });
    if (M.pay !== 'each') bet('Whole night', pts, putts, tot, done, thru > 0, '', true);
    var cur = segs.filter(function (s) { return !s.done; })[0] || null, next = cur ? H.filter(function (x) { return x.h >= cur.from; })[cur.thru] : null;
    // Dec 26 (Ty): the count stops at the first hole somebody has no score on. If a later hole is already in, say whose score it's waiting for.
    var miss = null, at = next ? H.map(function (x) { return x.h; }).indexOf(next.h) : -1;
    if (at >= 0) { var late = H.slice(at + 1).filter(function (x) { return men.some(function (p) { return cell[p][x.h]; }); }).map(function (x) { return x.h; }); if (late.length) miss = { h: next.h, late: late, ball: cur.ball, who: cur.ball ? teams.filter(function (t) { return !cell[t[0]][next.h] && !cell[t[1]][next.h]; }) : men.filter(function (p) { return !cell[p][next.h]; }).map(function (p) { return [p]; }) }; }
    // The night is decided once the lead over everybody is more than everything still to play for.
    var toPlay = segs.reduce(function (a, s) { return a + (s.n - s.thru) * s.per; }, 0) + ride, top = T.slice().sort(function (a, b) { return pts[b] - pts[a]; }), sure = !done && pts[top[0]] - pts[top[1]] > toPlay ? top[0] : -1;
    return { miss: miss, toPlay: toPlay, sure: sure, pay: M.pay, teams: teams, segs: segs, rows: rows, tot: tot, putts: putts, pts: pts, ride: ride, left: left, done: done, two: two, halve: halve, bets: bets, amt: amt, won: won, paid: paid, thru: thru, cur: cur, next: next && next.h, worth: cur ? cur.per + ride : 0, name: name,
      order: T.slice().sort(function (a, b) { return pts[b] - pts[a] || tot[a] - tot[b]; }) };
  }

  // ---- team game, low net and putts over part of the round, or as several bets (cfg.over) ----
  // spanBets(d) -> { team, low, lputt, hputt }: only the ones that aren't one bet on the whole round. Each: { k, amt, spans, won: { name: $ }, paid }.
  function betsCount(cfg, k) { return k === 'team' && cfg.mix ? (cfg.mix.pay === 'all' ? 1 : cfg.mix.segs.length + (cfg.mix.pay === 'each' ? 0 : 1)) : spansOf((cfg.over || {})[k], true).length; }
  function spanBets(d) {
    var n = d && d.roundType === 'Casual' && d.night, ov = (n && n.over) || {}, out = {}; if (!n || n.mix) return out;
    var cards = d.cards || [], by = {}; cards.forEach(function (c) { by[c.name] = c; }); var one = n.fmt === 'scr' || n.fmt === 'alt' || n.fmt === 'tri', names = cards.map(function (c) { return c.name; });
    var add = function (p, k, f, t) { return ((by[p] && by[p].holes) || []).reduce(function (a, x) { var h = Number(x.hole); if (h < f || h > t || a === null) return a; var v = num(x[k]); return v === null ? null : a + v; }, 0); };
    var soFar = function (p, k, f, t) { return ((by[p] && by[p].holes) || []).reduce(function (a, x) { var h = Number(x.hole), v = num(x[k]); return h < f || h > t || v === null ? a : a + v; }, 0); };
    ['team', 'low', 'lputt', 'hputt'].forEach(function (k) {
      var amt = Number((n.pots || {})[k]) || 0; if ((!amt && !isFun(n, k)) || !ov[k] || ov[k] === 'all' || (k === 'team' && n.sides === 'six') || (k === 'low' && n.fmt !== 'own')) return;
      var td = d.teamDetail, B = { k: k, amt: amt, won: {}, paid: 0, spans: [] }; names.forEach(function (p) { B.won[p] = 0; });
      var units, low = k !== 'hputt';
      if (k === 'team') { if (!td || !(td.teams || []).length) return; low = td.lowWins !== false; units = td.teams.map(function (t) { return { who: (t.players || []).map(function (p) { return p.name; }), label: triFirst(t, d) ? teamName(t, d) : (t.players || []).map(function (p) { return (p.ghost ? '👻 ' : '') + p.name; }).join(' & '), t: t }; }); }
      else units = one ? (n.teams || []).map(function (t) { return { who: t, label: triFirst(t, d) ? teamName(t, d) : t.join(' & ') }; }) : names.map(function (p) { return { who: [p], label: p }; });
      var wait = k === 'team' && n.ghost && !n.ghost.name;
      spansOf(ov[k], true).forEach(function (sp) {
        var f = sp[1], t = sp[2], hs = (cards[0] ? cards[0].holes : []).filter(function (x) { return Number(x.hole) >= f && Number(x.hole) <= t; }), thru = Math.min.apply(null, cards.map(function (c) { return c.holes.filter(function (x) { return Number(x.hole) >= f && Number(x.hole) <= t && num(x.g) !== null; }).length; })), ok = hs.length > 0 && thru === hs.length;
        var val = function (u) { if (k !== 'team') return soFar(u.who[0], k === 'low' ? 'n' : 'pt', f, t); return Math.round(td.holes.reduce(function (a, h, i) { var v = num((u.t.team || [])[i]); return Number(h.hole) < f || Number(h.hole) > t || v === null ? a : a + v; }, 0) * 100) / 100; };
        // Dec 27 (Ty): until the bet is over, only the holes everybody has finished count, or whoever is a hole ahead looks beaten.
        var perHole = function (u) { var m = {}, put = function (h, x) { h = Number(h); x = num(x); if (h >= f && h <= t && x !== null) m[h] = x; }; if (k === 'team') td.holes.forEach(function (h, i) { put(h.hole, (u.t.team || [])[i]); }); else ((by[u.who[0]] && by[u.who[0]].holes) || []).forEach(function (h) { put(h.hole, h[k === 'low' ? 'n' : 'pt']); }); return m; };
        if (!ok) { if (wait) units = units.filter(function (u) { return Object.keys(perHole(u)).length; }); var M = units.map(perHole), both = Object.keys(M[0] || {}).filter(function (h) { return M.every(function (m) { return h in m; }); }); thru = both.length; val = function (u) { var m = M[units.indexOf(u)]; return Math.round(both.reduce(function (a, h) { return a + m[h]; }, 0) * 100) / 100; }; }
        var V = units.map(function (u) { return { u: u, v: val(u) }; }).sort(function (a, b) { return low ? a.v - b.v : b.v - a.v; }), top = V.filter(function (x) { return x.v === V[0].v; }), how = '';
        if (ok && !wait && k === 'team') ((n.tie || {}).team === 'split' ? [] : n.tb || []).forEach(function (q) {
          if (top.length < 2 || q === 'split' || (one && q === 'net')) return;
          var s = top.map(function (x) { return (one ? x.u.who.slice(0, 1) : x.u.who).reduce(function (a, p) { return a + (add(p, q === 'net' ? 'n' : 'pt', f, t) || 0); }, 0); }), m = Math.min.apply(null, s), y = top.filter(function (x, i) { return s[i] === m; });
          if (y.length < top.length) how = q === 'net' ? 'on low team net' : 'on fewest putts'; top = y;
        });
        var X = { label: sp[0], thru: thru, n: hs.length, done: ok && !wait, wait: ok && wait, lead: top.map(function (x) { return x.u; }), v: V.length ? V[0].v : null, how: how, all: V, each: 0 };
        if (X.done) { B.paid += amt; X.each = amt * names.length / top.length / (top[0].u.who.length || 1); top.forEach(function (x) { x.u.who.forEach(function (p) { if (p in B.won) B.won[p] += amt * names.length / top.length / x.u.who.length; }); }); }
        B.spans.push(X);
      });
      out[k] = B;
    });
    return out;
  }

  // ---- fewest payments: split the players into as many groups that come to zero as possible, then square each group ----
  function betsPay(tot) {
    var P = Object.keys(tot).filter(function (k) { return tot[k]; }).map(function (k) { return [k, tot[k]]; }), n = P.length, big = n > 16, F = big ? 1 : 1 << n, S = new Array(F), D = new Array(F), B = new Array(F), pay = [];   // more than 16 men: one group, still right, maybe a payment more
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
    if (big) { g = P; flush(); }
    m = F - 1; while (m) { if (S[m] === 0) flush(); g.push(P[B[m]]); m ^= 1 << B[m]; } flush();
    return pay.sort(function (a, b) { return b.c - a.c; });
  }

  // The night's date (yyyy-mm-dd). Until 5 AM it's still last night.
  function isoNow() { return new Date(Date.now() - 18000000).toLocaleDateString('en-CA', { timeZone: 'America/New_York' }); }
  function nightIso(d) {
    if (d.posted) return d.posted;
    var m = /([A-Z][a-z]{2})[a-z]* (\d{1,2})(?:, (\d{4}))?/.exec(dayKey(d)), k = m ? 'JanFebMarAprMayJunJulAugSepOctNovDec'.indexOf(m[1]) / 3 : -1, now = isoNow(); if (k < 0 || k % 1) return now;
    var y = Number(m[3]) || Number(now.slice(0, 4)), f = function (q) { return q + '-' + ('0' + (k + 1)).slice(-2) + '-' + ('0' + m[2]).slice(-2); };
    var soon = new Date(Date.parse(now + 'T12:00:00Z') + 172800000).toISOString().slice(0, 10);   // Dec 27: a day or two ahead is this year (a night set up between midnight and 5 AM)
    if (m[3]) return f(y); return f(y) > soon && k > 9 ? f(y - 1) : k < 3 && now.slice(5, 7) > '09' ? f(y + 1) : f(y);   // no year in the title: December seen in January, January seen in December
  }
  function garbOn() { return !!(window.bbbOn && bbbOn()); }

  // Bets { k, net: { name: dollars } } brought to whole cents that come to zero. One with no winner yet is left out and named in `held`.
  // Garbage and the putting pot can carry (Ty, Dec 26): Ty keeps that money apart from his own as "The Roost". A tie: everybody's dollar is
  // paid to The Roost. Won with money carried in: The Roost pays that part. roost = [{ k, c }], c > 0 goes in, c < 0 comes out.
  var CARRY = /^(garb|putt)/i, ROOST = 'The Roost';
  function tally(men, list, nets) {
    men = men.slice(); list.forEach(function (g) { Object.keys(g.net).forEach(function (p) { if (men.indexOf(p) < 0) men.push(p); }); });
    var games = [], held = [], roost = [], tot = {}; men.forEach(function (p) { tot[p] = 0; });
    list.forEach(function (g) {
      var c = {}, sum = 0; men.forEach(function (p) { c[p] = Math.round((g.net[p] || 0) * 100); sum += c[p]; });
var pot = CARRY.test(g.k) && Math.abs(sum) > men.length ? -sum : 0; if (pot) sum = 0;
      if (Math.abs(sum) > men.length) { held.push({ k: g.k, c: -sum }); return; }   // more than rounding: that money isn't anybody's tonight
      men.filter(function (p) { return c[p] > 0; }).forEach(function (p) { if (sum) { var s = sum > 0 ? 1 : -1; c[p] -= s; sum -= s; } });
      men.forEach(function (p) { if (sum) { var s = sum > 0 ? 1 : -1; c[p] -= s; sum -= s; } });
      if (pot) { c[ROOST] = pot; tot[ROOST] = (tot[ROOST] || 0) + pot; roost.push({ k: g.k, c: pot, p: men.filter(function (p) { return c[p] > 0; })[0] || '' }); }
      games.push({ k: g.k, money: c }); men.forEach(function (p) { tot[p] += c[p]; });
    });
    return { men: roost.length ? men.concat(ROOST) : men, games: games, held: held, roost: roost, tot: tot, pay: roostPay(tot, roost, nets), nets: !!nets && roost.some(function (x) { return x.c > 0; }) && roost.some(function (x) { return x.c < 0; }) };
  }
  // The Roost pays carried money straight to the man who won it; everything else in the fewest payments.
  // Dec 27 (Ty): money going in the same night covers it first, so nobody pays The Roost only for The Roost to pay it out again.
  // Nights before that keep the payments people already marked paid (nets).
  function roostPay(tot, roost, nets) {
    var inn = nets ? roost.reduce(function (s, x) { return s + (x.c > 0 ? x.c : 0); }, 0) : 0;
    if (inn) roost = roost.map(function (x) { if (x.c >= 0) return x; var k = Math.min(inn, -x.c); inn -= k; return { k: x.k, c: x.c + k, p: x.p }; });
    var out = {}, rest = {}, pay; Object.keys(tot).forEach(function (p) { rest[p] = tot[p]; });
    roost.forEach(function (x) { if (x.c < 0 && x.p) { out[x.p] = (out[x.p] || 0) - x.c; rest[x.p] += x.c; rest[ROOST] -= x.c; } });
    pay = betsPay(rest).filter(function (q) { if (q.to !== ROOST || !out[q.from]) return true; var k = Math.min(q.c, out[q.from]); q.c -= k; out[q.from] -= k; return q.c > 0; });
    return Object.keys(out).filter(function (p) { return out[p]; }).map(function (p) { return { from: ROOST, to: p, c: out[p] }; }).concat(pay).sort(function (a, b) { return b.c - a.c; });
  }
  // Every bet of the night (tonight.js nightRows: the same numbers as the Money tile). League nights: low net, team, the putting pot, Garbage.
  // Once the night is posted, what was saved counts (settlePast), so a handicap that moves later can't change who owes whom.
  function settleUp(d) {
    if (!d || !window.nightRows) return null;
    var gb = garbOn() || !!(d.garbage && d.garbage.on && window.bbbLoaded && !bbbLoaded()), q = d.posted ? settlePast(d.posted) : null;
    if (q && q.games.length && !q.noTeam && (!gb || q.games.concat(q.held).some(function (g) { return /^garb/i.test(g.k); }))) return q;
    var R = nightRows(d), r = tally((d.cards || []).map(function (c) { return c.name; }), R.games.map(function (g) { return { k: g.k, net: g.net }; }), true);
    r.done = R.done; r.ghost = R.ghost; r.wolfWait = R.wolfWait; r.garbWait = gb && !(garbOn() && window.bbbState && bbbState().final);
    r.noTeam = d.roundType !== 'Casual' && !R.games.some(function (g) { return g.k === 'team'; });
    return r;
  }
  // A past night, from what was saved (earnings.js): the same numbers as Season > Earnings, without closest to the pin. null = still loading.
  function settlePast(n) {
    var q = window.nightLedger ? nightLedger(n) : null; if (!q) return null;
    var r = tally(q.men, q.games, String(n) >= '2026-12-27'); r.done = true; r.noTeam = q.noTeam; r.err = q.err; return r;
  }

  // ---- Skins (Ty, Dec 3 and Dec 30, 2026): own ball, everybody against everybody. Low score alone wins the hole (net, or gross on a gross night),
  // ties carry, the pot is split per skin. Skins still riding when the bet ends (Ty, Dec 30, his pick each night, cfg.skinLeft):
  // 'split' = shared by the skin winners (the pot over the skins won), 'back' = each hole is an even part of the pot and the leftover part goes back
  // to everybody evenly. Nobody won any = money back.
  // A hole is decided once everybody has it, holes in order. Team skins (on the to-do list) only need other units: who = the team, by = its one score a hole.
  // skinsNight(d) -> { k, amt, men, spans: [{ label, n, thru, done, rows, won: { name: skins }, total, carry, next, worth, each, back }], won: { name: $ }, paid, left } or null. back = what each man gets back.
  function skinRun(units, holes) {
    var rows = [], won = {}, total = 0, carry = 0, i = 0; units.forEach(function (u) { won[u.label] = 0; });
    for (; i < holes.length; i++) {
      var h = holes[i].h, v = units.map(function (u) { return h in u.by ? u.by[h] : null; }); if (!units.length || v.indexOf(null) >= 0) break;
      var lo = Math.min.apply(null, v), w = units.filter(function (u, k) { return v[k] === lo; }), worth = carry + 1, win = w.length === 1 ? w[0] : null;
      if (win) { won[win.label] += worth; total += worth; carry = 0; } else carry = worth;
      rows.push({ h: h, par: holes[i].par, low: lo, who: w.map(function (u) { return u.label; }), win: win && win.label, worth: worth });
    }
    return { n: holes.length, thru: i, done: holes.length > 0 && i === holes.length, rows: rows, won: won, total: total, carry: carry, next: i < holes.length ? holes[i].h : null, worth: carry + 1 };
  }
  function skinsNight(d) {
    var n = d && d.roundType === 'Casual' && d.night, amt = n ? Number((n.pots || {}).skins) || 0 : 0; if (!n || n.fmt !== 'own' || (!amt && !isFun(n, 'skins'))) return null;
    var cards = d.cards || [], hs = ((cards[0] || {}).holes || []).map(function (x) { return { h: Number(x.hole), par: num(x.par) }; }); if (cards.length < 2 || !hs.length) return null;
    var units = cards.map(function (c) { var by = {}; (c.holes || []).forEach(function (x) { var v = num(x.n); if (v !== null && num(x.g) !== null) by[Number(x.hole)] = v; }); return { label: c.name, who: [c.name], by: by }; });
    var left = n.skinLeft === 'back' ? 'back' : 'split', B = { k: 'skins', amt: amt, left: left, men: cards.length, won: {}, paid: 0, spans: [] }; units.forEach(function (u) { u.who.forEach(function (p) { B.won[p] = 0; }); });
    spansOf((n.over || {}).skins, hs.length === 18).forEach(function (sp) {
      var s = skinRun(units, hs.length === 18 ? hs.filter(function (x) { return x.h >= sp[1] && x.h <= sp[2]; }) : hs); s.label = sp[0];
      s.each = !s.total ? 0 : amt * cards.length / (left === 'back' ? s.n : s.total);   // what a skin pays
      s.back = !s.done ? 0 : !s.total ? amt : left === 'back' ? amt * s.carry / s.n : 0;
      // Dec 30 (Ty): the same sums if it ended right now: what a skin is worth, what each man's skins pay (got) and what he's up after his own stake (up)
      s.got = {}; s.up = {}; units.forEach(function (u) { s.got[u.label] = s.each * s.won[u.label]; s.up[u.label] = !s.total ? 0 : s.got[u.label] + (left === 'back' ? amt * (s.n - s.total) / s.n : 0) - amt; });
      if (s.done) { B.paid += amt; units.forEach(function (u) { u.who.forEach(function (p) { B.won[p] += s.each * s.won[u.label] / u.who.length + s.back; }); }); }
      B.spans.push(s);
    });
    B.done = B.spans.every(function (s) { return s.done; });
    return B;
  }

  // ---- screens ----
  function on(d) { return !!(d && d.roundType === 'Casual' && d.night && d.night.h2h); }
  function upEach(each, amt) { var c = Math.round((each - amt) * 100); return c > 0 ? '+' + usd(c) + ' each' : 'Even'; }   // Dec 26 (Ty): what a winner is up, without his own stake (same as the bar TV)
  function spanCard(B, title, y) {
    var u = { team: '', low: ' net', lputt: ' putts', hputt: ' putts' }[B.k];
    return '<div class="card hb-m"><div class="hb-v"><b>' + e(title) + '</b></div><div class="hb-k">' + (!B.amt ? 'Just for fun' : '$' + B.amt + ' a man' + (B.spans.length > 1 ? ' on each of ' + B.spans.length + ' bets' : '')) + '</div>' + B.spans.map(function (s) {
      var mine = y && s.lead.some(function (q) { return q.who.indexOf(y) >= 0; }), L = s.lead.map(function (q) { return q.label; }), many = L.length > 3 ? L.length + ' tied' : L.join(' / ');
      return '<div class="hb-s"><span><small>' + e(s.label) + '</small><b class="' + (mine && s.thru ? 'up' : '') + '">' + (!s.thru ? 'Not started' : s.wait ? 'Waiting on the ghost' : e(many) + (s.done ? (L.length > 1 ? ' split it' : ' won') : L.length > 3 ? '' : L.length > 1 ? ' level' : B.k === 'team' && !/^Team /.test(L[0]) ? ' lead' : ' leads') + ' with ' + s.v + u) + '</b>' + (s.how ? '<small>Tied, won ' + e(s.how) + '</small>' : '') + '</span><span class="hb-x">' + (s.done ? (!B.amt ? 'Final' : upEach(s.each, B.amt)) : s.thru ? 'Thru ' + s.thru + ', ' + (s.n - s.thru) + ' to play' : '') + '</span></div>';
    }).join('') + '</div>';
  }
  window.spanBetsHtml = function (d, keys) { var S = spanBets(d), y = me(), T = { team: 'Team game', low: 'Low net', lputt: 'Low putts', hputt: 'High putts' }; return keys.map(function (k) { return S[k] ? spanCard(S[k], T[k], y) : ''; }).join(''); };
  window.mixHtml = function (d) { var r = mixNight(d); return r ? duoHtml(d, r, me()) : ''; };   // the pairs board: duo.js
  function sk(n) { return n + (n === 1 ? ' skin' : ' skins'); }
  // The Skins card on the Individual tab: who has how many and what they pay, the next hole, and every hole behind a tap.
  function skinsHtml(d) {
    var B = skinsNight(d); if (!B) return ''; var y = me(), pot = B.amt * B.men, many = B.spans.length > 1, nm = function (p) { return p === y ? 'You' : p; };
    return '<div class="card hb-m skn"><div class="hb-top"><b>Skins</b><span class="hb-x">' + (B.done ? 'Final' : '') + '</span></div><div class="hb-k">' + (B.amt ? '$' + B.amt + ' a man, $' + pot + ' pot' + (many ? ' on each of ' + B.spans.length + ' bets' : '') : 'Just for fun') + (d.night.hcp === 'gross' ? ', gross scores' : ', net scores') + '</div>' +
      B.spans.map(function (s, i) {
        var L = !s.thru ? [] : Object.keys(s.won).sort(function (a, b) { return s.won[b] - s.won[a] || (b === y) - (a === y) || (a < b ? -1 : 1); }), key = 'skins' + i, O = !!open[key];
        var state = !s.thru ? 'Not started' : s.done ? (!s.total ? 'Nobody won a skin' + (B.amt ? ', money back' : '') : (B.amt ? 'Each skin pays ' + usd(Math.round(s.each * 100)) : sk(s.total) + ' won') + (s.carry ? '<small>' + sk(s.carry) + ' left over' + (!B.amt ? '' : B.left === 'back' ? ', ' + usd(Math.round(s.back * 100)) + ' back to each man' : ', shared by the skin winners') + '</small>' : '')) : 'Hole ' + s.next + ' is worth ' + sk(s.worth) + (!B.amt ? '' : '<small>' + (s.total ? 'A skin is worth ' + usd(Math.round(s.each * 100)) + ' if it ended now' : 'Nobody has a skin yet, $' + pot + ' in the pot') + '</small>'), M = B.amt && s.total;
        return '<div class="hb-s"><span>' + (s.label ? '<small>' + e(s.label) + '</small>' : '') + '<b>' + state + '</b></span><span class="hb-x">' + (s.done ? '' : s.thru ? 'Thru ' + s.thru : '') + '</span></div>' +
          (L.length ? '<table class="skn-m"><tr><th></th><th>Skins</th>' + (M ? '<th>' + (s.done ? 'Won' : 'Worth') + '</th><th>Up/down</th>' : '') + '</tr>' + L.map(function (p) {
            var c = Math.round(s.up[p] * 100); return '<tr' + (p === y ? ' class="me"' : '') + '><td>' + e(nm(p)) + '</td><td>' + s.won[p] + '</td>' + (M ? '<td>' + usd(Math.round(s.got[p] * 100)) + '</td><td class="' + (c > 0 ? 'up' : c < 0 ? 'dn' : '') + '">' + (c > 0 ? '+' : c < 0 ? '\u2212' : '') + usd(c) + '</td>' : '') + '</tr>';
          }).join('') + '</table>' : '') + (M && s.done ? '<div class="hb-n">Up/down is after the $' + B.amt + ' everybody put in.</div>' : '') +
          (s.thru ? '<button type="button" class="hb-o" data-skn="' + key + '" aria-expanded="' + O + '">' + (O ? 'Hide the holes' : 'Hole by hole') + '</button>' : '') +
          (O ? '<table class="hb-t skn-t"><tr><th>Hole</th><th>Par</th><th>Low</th><th>Who</th><th>Skins</th></tr>' + s.rows.map(function (r) { return '<tr><td>' + r.h + '</td><td>' + (r.par === null ? '' : r.par) + '</td><td>' + r.low + '</td><td class="' + (r.win ? 'w' : '') + '">' + (r.win ? e(nm(r.win)) : r.who.length > 2 ? r.who.length + ' tied' : r.who.map(function (p) { return e(nm(p)); }).join(' / ') + ' tied') + '</td><td>' + (r.win ? r.worth : r.h === s.rows[s.rows.length - 1].h && s.done ? 'Left over' : 'Carry') + '</td></tr>'; }).join('') + '</table>' : '');
      }).join('') + '</div>';
  }
  window.skinsNight = skinsNight; window.skinRun = skinRun; window.skinsHtml = skinsHtml;
  document.addEventListener('click', function (ev) {
    var t = ev.target.closest && ev.target.closest('[data-skn]'), k, box; if (!t) return; k = t.getAttribute('data-skn'); open[k] = !open[k];
    box = document.getElementById('skins'); if (!box) return; box.innerHTML = skinsHtml(window.data); t = box.querySelector('[data-skn="' + k + '"]'); if (t) t.focus({ preventScroll: true });
  });
  function hasMoney(d) { var n = d && d.roundType === 'Casual' && d.night; if (!n) return false; var p = n.pots || {}; return !!(Number((n.h2h || {}).amt) || Number(p.team) || Number(p.low) || Number(p.skins) || Number(p.wolf) || Number(p.lputt) || Number(p.hputt)); }
  // Is there a Settle up tab? Casual: a bet from Night setup, or Garbage. League (Ty, Dec 26): only once everybody has finished.
  function settleOn(d) { if (!d) return false; if (d.roundType === 'Casual') return hasMoney(d) || garbOn(); return !!(d.cards || []).length && !!window.nightRows && nightRows(d).done; }
  var open = {};
  function overText(h, is18) { var s = spansOf(h.over, is18); return s.length > 1 ? s.map(function (x) { return x[0]; }).join(', ') : s[0][0]; }
  // Dec 28 (Ty picked "Two across"): small cards, two to a row: a line a man, whoever is ahead in amber with the score. Yours come first, you on top.
  // More than one bet on a match: full width, a column a bet. Tap a card for the holes (and, against the ghost, who puts in what).
  function spanVal(m, s, side) {   // what stands on one man's line. side: 1 = m.a, -1 = m.b or the ghost
    var up = s.lead === side, p = / to /.test(s.score) ? s.score.split(' to ')[side > 0 ? 0 : 1] : null;
    return { up: up, t: !s.thru ? '' : p !== null ? p : up ? s.score : s.lead ? '' : s.done ? 'Tied' : 'Even' };
  }
  function spanEnd(m, s, y, fun, names) {   // a finished bet: who won and the money, yours as + or −
    var mine = y && (m.a === y || m.b === y), won = s.lead > 0 === (m.a === y), W = s.lead > 0 ? m.a : m.ghost ? 'Ghost' : m.b;
    if (!s.lead) return 'Tied' + (fun ? '' : ', $0');
    if (mine) return '<b class="' + (won ? 'up' : 'dn') + '">' + (fun || !s.cents ? (won ? 'Won' : 'Lost') : (won ? '+' : '−') + usd(s.cents)) + '</b>';
    return (names ? e(W) + ' ' : '') + (fun || !s.cents ? (names ? 'won' : 'Won') : '+' + usd(s.cents));
  }
  function hvCard(m, y, fun, how) {
    var flip = m.b && m.b === y, men = flip ? [[m.b, -1], [m.a, 1]] : [[m.a, 1], [m.ghost ? '👻 Ghost' : m.b, -1]], S = m.spans, one = S.length === 1;
    var stk = m.ghost ? 'Own strokes' : how || (m.to === y && m.n ? 'You get ' + m.n : m.strokes), cell = function (v) { return '<b class="' + (v.up ? 'w' : /^[ET]/.test(v.t) ? 'q' : '') + '">' + e(v.t) + '</b>'; };
    if (stk === how) stk = '';   // the same for every match: said once, at the top
    return (one ? '' : '<span class="hv-r"><small>' + e(stk) + '</small>' + S.map(function (s) { return '<small>' + e(s.label) + '</small>'; }).join('') + '</span>') +
      men.map(function (p) { return '<span class="hv-r"><span' + (one && S[0].lead === p[1] ? ' class="w"' : '') + '>' + (p[0] === y ? 'You' : e(p[0])) + '</span>' + S.map(function (s) { return cell(spanVal(m, s, p[1])); }).join('') + '</span>'; }).join('') +
      (one ? (S[0].done ? '<small class="hv-f">' + spanEnd(m, S[0], y, fun, true) + '</small>' : stk ? '<small class="hv-f">' + e(stk) + '</small>' : '') :
        S.some(function (s) { return s.done; }) ? '<span class="hv-r"><small></small>' + S.map(function (s) { return '<small>' + (s.done ? spanEnd(m, s, y, fun) : s.left + ' left') + '</small>'; }).join('') + '</span>' : '');
  }
  function table(m, mp, y) {
    var flip = m.b && m.b === y, mine = flip || m.a === y, nmA = flip ? m.b : m.a, nmB = m.ghost ? 'Ghost' : flip ? m.a : m.b;
    return '<table class="hb-t"><tr><th>Hole</th><th>Par</th><th>' + e(nmA) + '</th><th>' + e(nmB) + '</th><th></th></tr>' + m.rows.filter(function (x) { return x.on; }).map(function (x) {
      var c = function (g, s, v, w, them) { return '<td class="' + (w ? them && mine ? 'w x' : 'w' : '') + '">' + (mp ? g + (s ? '<i>' + new Array(s + 1).join('•') + '</i>' : m.ghost && v !== g ? '<small> net ' + v + '</small>' : '') : v + (v === 1 ? ' pt' : ' pts')) + '</td>'; };
      var A = [x.ga, x.sa, x.va, x.w > 0], Z = [x.gb, x.sb, x.vb, x.w < 0], P = flip ? [Z, A] : [A, Z];
      return '<tr><td>' + x.h + '</td><td>' + x.par + '</td>' + c.apply(null, P[0]) + c.apply(null, P[1].concat(true)) + '<td>' + (m.ghost ? e(x.man) : x.w ? '' : 'Tied') + '</td></tr>';
    }).join('') + '</table>' + (mp && !m.ghost && m.n ? '<div class="hb-n">A dot is a stroke.</div>' : m.ghost ? '<div class="hb-n">The last column is whose score the ghost got.</div>' : '');
  }
  window.h2hBetsHtml = function (d) {
    var r = h2hBets(d); if (!r) return '';
    var y = me(), is18 = r.list[0] && r.list[0].rows.length === 18, ov = overText(r.cfg, is18), k = r.risk, gross = d.night.hcp === 'gross';
    var how = gross ? 'No strokes' : r.mp ? '' : 'Full strokes for both', all = r.list[0].rows.length;
    var L = r.list.map(function (m, i) { return { m: m, i: i, o: y && (m.a === y || m.b === y) ? 0 : 1 }; }).sort(function (a, b) { return a.o - b.o || a.i - b.i; });
    var thru = Math.min.apply(null, r.list.map(function (m) { var n = 0; while (n < all && m.rows[n].on) n++; return n; }));   // holes every match has in
    var sub = [how, r.mp ? '' : 'Most points wins'].filter(Boolean).join('. ');
    return '<div class="card hb-h hv-top"><b>' + (r.mp ? 'Match play' : 'Stableford') + ', ' + (!r.amt ? 'just for fun' : '$' + r.amt + (k.bets > 1 ? ' a bet' : ' a match')) + (ov && k.bets < 2 ? ', ' + e(ov.toLowerCase()) : '') + '</b><span>' + (r.done ? 'Final' : thru ? 'Thru ' + thru : '') + '</span>' + (sub ? '<small>' + e(sub) + '.</small>' : '') + '</div>' +
      '<div class="hv-g' + (k.bets > 1 || L.length === 1 ? ' one' : '') + '">' + L.map(function (w) {
        var m = w.m, key = m.a + '|' + m.b, st = m.rows.some(function (x) { return x.on; }), can = st || m.ghost, O = can && !!open[key], body = hvCard(m, y, !r.amt, how);
        return '<div class="card hv' + (w.o ? '' : ' mine') + (O ? ' open' : '') + '">' + (can ? '<button type="button" data-hb="' + e(key) + '" aria-expanded="' + O + '">' + body + '</button>' : '<div>' + body + '</div>') +
          (O ? '<div class="hv-d">' + (m.ghost ? '<div class="hb-n">' + e(ghostSay(m.a, m.part, m.others, m.spans.length)) + '</div>' : m.n && m.spans.length === 1 && m.done ? '<div class="hb-n">' + e(m.to === y ? 'You get ' + m.n : m.strokes) + '.</div>' : '') + (st ? table(m, r.mp, y) : '') + '</div>' : '') + '</div>';
      }).join('') + '</div>' + (thru ? '<div class="tleg hv-tip">Tap a match for the holes.</div>' : '');
  };
  var GL = { 'low net': 'Low net', skins: 'Skins', wolf: 'Wolf', team: 'Team', 'six-six-six': '666', ASS: 'ASS', 'high putts': 'High putts', 'low putts': 'Low putts', 'head-to-head': 'Matches', 'team points': 'Team', Garbage: 'Garbage',
    putts: 'Putting pot', putt: 'Putting pot', net: 'Low net', sputt: 'Putts', h2h: 'Matches', garb: 'Garbage' };
  var SETTLED = '2026-12-25';   // Dec 26 (Ty): every night up to this one has been settled, so it shows as paid on every phone
  // ---- paid marks everybody sees (Ty, Dec 26): kept on Supabase (Edge Function "settle"), one line per tap with who and when ----
  // PN = the night on screen. PM[night] = { L: newest first or null (not loaded yet), at, busy, err }. Anybody signed in can mark; the man who marked it or Ty can take it back.
  var SETTLE_URL = 'https://mrnoxorwnhudckkipuzj.supabase.co/functions/v1/settle/', PN = '', PM = {}, asking = '', saving = '', sayAt = '', sayText = '', logOpen = false;
  function pm(n) { return PM[n] || (PM[n] = { L: null, at: 0, busy: false, err: false }); }
  function settleShown() { var s = document.getElementById('settle'); return !!s && !s.classList.contains('hide') && !document.hidden; }
  function settlePost(route, b) {
    var ctl = window.AbortController ? new AbortController() : null, t = ctl ? setTimeout(function () { ctl.abort(); }, 15000) : null;
    return fetch(SETTLE_URL + route, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(b), signal: ctl ? ctl.signal : undefined })
      .then(function (r) { return r.json(); }).then(function (j) { clearTimeout(t); return j; }, function (x) { clearTimeout(t); throw x; });
  }
  function takeMarks(n, L) { var m = pm(n), was = JSON.stringify(m.L), e0 = m.err; m.L = L; m.at = Date.now(); m.err = false; return e0 || was !== JSON.stringify(L); }
  function marksLoad(n) {
    var m = pm(n); if (!n || n <= SETTLED || m.busy || saving) return; m.busy = true; var sq = m.sq = (m.sq || 0) + 1;
    settlePost('list', { night: n }).then(function (j) { if (!j || !j.ok || !j.marks) throw new Error('no answer'); m.busy = false; if (sq === m.sq && takeMarks(n, j.marks) && n === PN) renderSettle(); },
      function () { m.busy = false; m.at = Date.now(); if (!m.err) { m.err = true; if (n === PN) renderSettle(); } });
  }
  function payKey(p) { return p.from + '>' + p.to + '>' + p.c; }
  function marksOf(n) { var o = {}; (pm(n).L || []).forEach(function (x) { var k = payKey(x); if (!(k in o)) o[k] = x; }); return o; }   // the newest tap counts
  function markAt(iso) {
    var d = new Date(iso); if (isNaN(d)) return ''; var z = { timeZone: 'America/New_York' }, day = function (x) { return x.toLocaleDateString('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric' }); };
    return (day(d) === day(new Date()) ? '' : day(d) + ', ') + d.toLocaleTimeString('en-US', { timeZone: z.timeZone, hour: 'numeric', minute: '2-digit' });
  }
  function markPay(p, paid) {
    var a = window.RL && RL.user && RL.user(), k = payKey(p), n = PN, m = pm(n); if (saving) return;
    if (!a) { sayAt = k; sayText = 'Sign in to mark this paid.'; renderSettle(); return; }
    asking = sayAt = ''; saving = k; m.sq = (m.sq || 0) + 1; renderSettle();
    settlePost('mark', { token: a.token, night: n, from: p.from, to: p.to, c: p.c, paid: paid }).then(function (j) {
      saving = ''; if (j && j.marks) takeMarks(n, j.marks); if (!j || !j.ok) { sayAt = k; sayText = (j && j.error) || 'That didn’t save. Try again.'; } renderSettle();
    }, function () { saving = ''; sayAt = k; sayText = 'That didn’t save. Check your signal and try again.'; renderSettle(); });
  }
  setInterval(function () { if (PN && settleShown() && Date.now() - pm(PN).at > 7000) marksLoad(PN); }, 2000);
  document.addEventListener('visibilitychange', function () { if (PN && settleShown()) marksLoad(PN); });
  var shown = [];
  function setNight(n) { if (n !== PN) { PN = n; asking = sayAt = ''; } if (n > SETTLED && !pm(n).at) marksLoad(n); }
  // Closest to the pin is settled on its own (Ty, Dec 26), so say what it does to your night when there was a game.
  function ctpSay(y, r) {
    var c = window.nightCtp ? nightCtp(PN) : null; if (!c) return '';
    var v = c[y], s = (r.tot[y] || 0) / 100, u = function (x) { return usd(Math.round(Math.abs(x) * 100)); }, all = s + v;
    return '<p class="hb-n">Closest to the pin isn’t in here.' + (!v ? '' : ' You ' + (v > 0 ? 'won ' : 'lost ') + u(v) + ' at it, so your night comes to ' + (Math.abs(all) < 0.005 ? 'even' : (all > 0 ? '+' : '−') + u(all)) + '.') + '</p>';
  }
  window.renderSettle = function (d) {
    var el = document.getElementById('settlebody'); if (!el) return;
    var say = function (t) { el.innerHTML = '<div class="card empty">' + t + '</div>'; }, past = window.pastBoardNight ? pastBoardNight() : '', y = me(), r;
    if (past) {
      r = settlePast(past); if (!r) { say('Adding up that night…'); return; }
      if (r.err) { say('Couldn’t load that night. Try again in a moment.'); return; }
      if (!r.games.length && !r.held.length) { say('No bets to settle that night.'); return; }
      setNight(past);
    } else {
      d = d || window.data; if (!d || !settleOn(d)) { say('No bets to settle.'); return; }
      r = settleUp(d); if (!r) { el.innerHTML = ''; return; }
      if (!r.done) { say('This fills in when everybody has finished.'); return; }
      if (r.wolfWait) { say(e(r.wolfWait)); return; }
      if (r.ghost) { say('Spin for the ghost first, then this shows who pays whom.'); return; }
      if (r.garbWait) { say('Garbage isn’t final yet. This fills in when it is.'); return; }
      setNight(nightIso(d));
    }
    var old = PN <= SETTLED, M = pm(PN), paid = marksOf(PN), n = r.pay.length, got = r.pay.filter(function (p) { return (paid[payKey(p)] || {}).paid; }).length, all = !old && n > 0 && got === n, a = window.RL && RL.user && RL.user();
    var line = function (x) { return e(x.from) + ' pays ' + e(x.to) + ' ' + usd(x.c); }, focus = document.activeElement && el.contains(document.activeElement) ? document.activeElement.getAttribute('data-hbk') : null;
    shown = r.pay;
    var sg = function (c) { return c > 0 ? '+' + usd(c) : c < 0 ? '−' + usd(c) : '0'; }, cl = function (c) { return c > 0 ? 'up' : c < 0 ? 'dn' : ''; };
    var order = r.men.slice().sort(function (a, b) { return (a === ROOST) - (b === ROOST) || r.tot[b] - r.tot[a]; });
    el.innerHTML = '<div class="hb-top"><h2>Settle up</h2>' + (!old && n && M.L ? '<b class="' + (all ? 'up' : '') + '">' + got + ' of ' + n + ' paid</b>' : '') + '</div>' +
      (!old && n && M.L ? '<div class="hb-bar"><i style="width:' + Math.round(got / n * 100) + '%"></i></div>' : '') +
      (all ? '<div class="card hb-all"><b>All settled</b><small>Everybody’s square.</small></div>' : '<p class="hb-n">' + (old && n ? 'This night is all settled.' : n ? n + (n === 1 ? ' payment' : ' payments') + ' and everybody’s square.' : 'Nobody owes anybody.') + '</p>') +
      ctpSay(y, r) +
      (!old && n && M.err ? '<p class="hb-n hb-warn">' + (M.L ? 'Can’t reach the paid marks right now. These may be old.' : 'Couldn’t load who’s paid. Trying again.') + '</p>' : '') +
      r.pay.map(function (p, i) {
        var k = payKey(p), x = paid[k], on = old || !!(x && x.paid), sv = saving === k, may = x && a && (a.name === x.by || a.admin);
        return '<div class="card hb-pw' + (p.from === y || p.to === y ? ' mine' : '') + '"><div class="hb-p"><span><b>' + e(p.from) + '</b><small>pays ' + e(p.to) + '</small></span><b class="hb-c' + (on ? ' ok' : '') + '">' + usd(p.c) + '</b>' +
          (old ? '<em class="su-pill hb-paid" style="cursor:default">Paid</em>' : !M.L ? '<em class="su-pill off">' + (M.err ? 'No signal' : 'Checking…') + '</em>' :
            '<button type="button" class="su-pill' + (on ? ' hb-paid' : '') + '" data-hbpaid="' + i + '" data-hbk="' + e(k) + '"' + (sv ? ' disabled' : '') + ' aria-pressed="' + on + '" aria-label="' + (on ? 'Paid: ' : 'Mark paid: ') + line(p) + '">' + (sv ? 'Saving…' : on ? '✓ Paid' : 'Mark paid') + '</button>') + '</div>' +
          (on && x ? '<div class="hb-by">Marked paid by <b>' + e(x.by) + '</b>, ' + markAt(x.at) + '</div>' : '') +
          (asking === k && on ? (may ? '<div class="hb-ask"><button type="button" class="su-pill" data-hbkeep="1">Leave it paid</button><button type="button" class="su-pill hb-un" data-hbun="' + i + '">Not paid yet</button></div>' : '<div class="hb-say">' + (a ? 'Only ' + e(x.by) + (x.by === 'Ty' ? '' : ' or Ty') + ' can take this back.' : 'Sign in to change this.') + '</div>') : '') +
          (sayAt === k ? '<div class="hb-say" role="alert">' + e(sayText) + '</div>' : '') + '</div>';
      }).join('') + (n && !old && M.L ? '<p class="hb-n">Everybody sees these marks.</p>' : '') +
      (!old && M.L && M.L.length ? '<div class="card hb-log"><button type="button" data-hblog="1" data-hbk="log" aria-expanded="' + logOpen + '"><span>Who marked what</span><span>' + (logOpen ? 'Hide' : 'Show') + '</span></button>' +
        (logOpen ? M.L.map(function (x) { return '<div><small>' + markAt(x.at) + '</small><span><b>' + e(x.by) + '</b> <i class="' + (x.paid ? 'up' : 'dn') + '">' + (x.paid ? 'marked paid' : 'took it back') + '</i><small>' + line(x) + '</small></span></div>'; }).join('') : '') + '</div>' : '') +
      '<h2>How it adds up</h2>' + order.map(function (p) {
        var parts = r.games.filter(function (g) { return g.money[p]; }).map(function (g) { return e(GL[g.k] || g.k) + ' <b class="' + cl(g.money[p]) + '">' + sg(g.money[p]) + '</b>'; });
        return '<div class="hb-a"><span><b>' + e(p) + '</b><small>' + (parts.join(' · ') || 'Even on everything') + '</small></span><b class="' + cl(r.tot[p]) + '">' + sg(r.tot[p]) + '</b></div>';
      }).join('') +
      (function () { var b9 = !past && d ? h2hBets(d) : null, g9 = b9 && b9.amt ? b9.list.filter(function (m) { return !m.b && m.spans.some(function (s) { return s.cents; }); })[0] : null; return g9 ? '<p class="hb-n">Matches: everybody else has an even share of ' + e(g9.a) + '’s match with the ghost, ' + usd(Math.abs(g9.spans.reduce(function (t, s) { return t + s.cents; }, 0)) / (r.men.filter(function (p) { return p !== ROOST; }).length - 1)) + ' a man.</p>' : ''; })() +
      r.roost.map(function (x) { var n = /^putt/i.test(x.k) ? 'putting pot' : 'Garbage pot'; return '<p class="hb-n">' + (x.c > 0 ? 'The ' + n + ' tied. The Roost holds that ' + usd(x.c) + ' until somebody wins it.' : e(x.p) + ' won the ' + n + '. ' + usd(x.c) + ' of it was carried over from earlier nights, so that part comes from The Roost.') + '</p>'; }).join('') +
      (r.nets ? '<p class="hb-n">What goes into The Roost tonight pays for what comes out of it, so only the difference changes hands.</p>' : '') +
      r.held.map(function (h) { return '<p class="hb-n">' + e(GL[h.k] || h.k) + ' isn’t in here: it has no winner yet.</p>'; }).join('') +
      (r.noTeam ? '<p class="hb-n">The team game isn’t in here: ' + (past ? 'its result wasn’t saved.' : 'it has no result.') + '</p>' : '');
    if (focus) { var fb = [].filter.call(el.querySelectorAll('[data-hbk]'), function (q) { return q.getAttribute('data-hbk') === focus; })[0]; if (fb) fb.focus({ preventScroll: true }); }
  };
  document.addEventListener('click', function (ev) {
    var t = ev.target.closest && ev.target.closest('[data-hb],[data-hbpaid],[data-hbkeep],[data-hbun],[data-hblog]'); if (!t) return;
    var k = t.getAttribute('data-hb');
    if (k !== null) { open[k] = !open[k]; var box = document.getElementById('matches'); if (box) box.innerHTML = h2hBetsHtml(window.data); var b = [].filter.call(document.querySelectorAll('[data-hb]'), function (x) { return x.getAttribute('data-hb') === k; })[0]; if (b) b.focus({ preventScroll: true }); return; }
    if (t.hasAttribute('data-hblog')) { logOpen = !logOpen; renderSettle(); return; }
    if (t.hasAttribute('data-hbkeep')) { asking = ''; renderSettle(); return; }
    var un = t.getAttribute('data-hbun'), p = shown[Number(un !== null ? un : t.getAttribute('data-hbpaid'))]; if (!p) return; k = payKey(p);
    if (un !== null) { markPay(p, false); return; }
    if ((marksOf(PN)[k] || {}).paid) { sayAt = ''; asking = asking === k ? '' : k; renderSettle(); return; }
    markPay(p, true);
  });
  window.mixNight = mixNight; window.spanBets = spanBets; window.betsCount = betsCount; window.betsHalf = hf; window.h2hBets = h2hBets; window.h2hBetsOn = on; window.settleUp = settleUp; window.nightIso = nightIso; window.settleOn = settleOn; window.settlePast = settlePast; window.betsTally = tally; window.betsPay = betsPay; window.betsRisk = risk; window.betsSpans = spansOf; window.betsShare = share; window.betsFun = isFun; window.betsGhostSay = ghostSay;
})();
