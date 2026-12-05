/*
 * ASS (Ty, Dec 5, 2026): Alt shot, Scramble, Shamble. A casual-night team format (Night setup fmt 'ass').
 * 4, 6 or 8 players in fixed pairs, 18 holes, net. Three GSPro rounds: Alt Shot 1-6, Scramble 7-12, Shamble 13-18.
 *   Holes 1-12: 1 point a hole to the best team net. Both partners' rows on Tonight hold the team's score (server).
 *   Holes 13-18: 2 points a hole: best individual net ("best ball") and best combined net of both partners ("team total").
 *   Ties: two teams tied for best split the point (with only two teams in the game it pushes); 3+ tied push.
 *   A split splits everything riding on the point. Pushes ride like skins: holes 1-12 onto the next point, and out of
 *   hole 12 onto hole 13's team-total point; in the shamble a pushed best-ball point rides to the next best-ball point
 *   and a pushed team-total point to the next team-total point. Points still riding after 18 go to the lowest combined
 *   net over 18 (team net on 1-12 + both partners' nets on 13-18); tied, split.
 *   Most points takes the pot ($X a man); a points tie uses the setup's tiebreak (low team putts, low combined net,
 *   then split).
 *   Handicaps: Alt shot 50% of the pair's course handicaps, Scramble 35% low + 15% high, Shamble cfg.sha (85%) of
 *   each man's; each six gets a third (rounded), given on that six's hardest holes (lowest stroke index first);
 *   a plus handicap gives strokes back on the easiest holes. Worked out here from gross scores; the sheet's net and
 *   Team Game tab aren't used.
 *
 * window.assCalc(d) -> null, or { teams, segs, hc, rows, pts, segPts, riding: {best, team}, thru, done, left, tot,
 *   putts, order, winners, tbUsed, pot, amt, seg, won: {name: $}, paid }
 */
(function () {
  var SEG = [{ k: 'alt', name: 'Alt shot', from: 1, to: 6 }, { k: 'scr', name: 'Scramble', from: 7, to: 12 }, { k: 'sha', name: 'Shamble', from: 13, to: 18 }];
  function rnd(x) { x = Math.round(x * 1000) / 1000; return x < 0 ? -Math.round(-x) : Math.round(x); }
  function num(v) { if (v === '' || v === null || v === undefined) return null; var n = Number(v); return isNaN(n) ? null : n; }
  function sixStrokes(h, holes) {
    var order = holes.slice().sort(function (a, b) { return a.idx - b.idx; }), out = {};
    holes.forEach(function (x) { out[x.n] = 0; });
    if (!order.length) return out;
    if (h >= 0) { for (var i = 0; i < h; i++) out[order[i % order.length].n]++; }
    else { var rev = order.slice().reverse(); for (var j = 0; j < -h; j++) out[rev[j % rev.length].n]--; }
    return out;
  }
  // Course handicap for tonight's tees: the scorecard's (Tonight column D, the number the league plays off all season);
  // the Handicaps list only if the card has none.
  function chOf(d, p) {
    var c = (d.cards || []).filter(function (x) { return x.name === p; })[0];
    if (c && num(c.hcp) !== null) return num(c.hcp);
    var hp = ((d.handicaps || {}).players || []).filter(function (x) { return x.name === p; })[0];
    return hp && num(hp.ch) !== null ? num(hp.ch) : 0;
  }
  function assCalc(d) {
    var c = d && d.roundType === 'Casual' && d.night;
    if (!c || c.fmt !== 'ass' || !(c.teams || []).length) return null;
    var teams = c.teams.filter(function (t) { return t && t.length === 2; }), T = teams.length;
    if (T < 2) return null;
    var gross = c.hcp === 'gross', sha = Number(c.sha) || 0.85, amt = Number((c.pots || {}).team) || 0;
    var by = {}; (d.cards || []).forEach(function (x) { by[x.name] = x; });
    var hole = function (p, n) { var cd = by[p]; if (!cd) return null; for (var i = 0; i < (cd.holes || []).length; i++) if (Number(cd.holes[i].hole) === n) return cd.holes[i]; return null; };
    var course = [];
    for (var n = 1; n <= 18; n++) {
      var m = null; teams.forEach(function (tm) { tm.forEach(function (p) { if (!m) m = hole(p, n); }); });
      course.push({ n: n, par: m ? num(m.par) || 4 : 4, idx: m ? num(m.idx) || n : n });
    }
    var segs = SEG.map(function (s) { return { k: s.k, name: s.name, from: s.from, to: s.to, holes: course.slice(s.from - 1, s.to) }; });
    var hc = teams.map(function (pr) {
      var a = chOf(d, pr[0]), b = chOf(d, pr[1]), lo = Math.min(a, b), hi = Math.max(a, b);
      var alt = gross ? 0 : rnd((a + b) * 0.5), scr = gross ? 0 : rnd(lo * 0.35 + hi * 0.15);
      var o = { alt: { h18: alt, h6: rnd(alt / 3) }, scr: { h18: scr, h6: rnd(scr / 3) },
        sha: pr.map(function (p) { var h18 = gross ? 0 : rnd(chOf(d, p) * sha); return { p: p, ch: chOf(d, p), h18: h18, h6: rnd(h18 / 3) }; }) };
      o.alt.st = sixStrokes(o.alt.h6, segs[0].holes); o.scr.st = sixStrokes(o.scr.h6, segs[1].holes);
      o.sha.forEach(function (x) { x.st = sixStrokes(x.h6, segs[2].holes); });
      return o;
    });
    var pts = teams.map(function () { return 0; }), segPts = teams.map(function () { return [0, 0, 0]; });
    var tot = teams.map(function () { return 0; }), putts = teams.map(function () { return 0; });
    var carry = 0, cB = 0, rows = [], thru = 0, stop = false;
    function award(vals, value, si) {
      var best = Math.min.apply(null, vals), win = [];
      vals.forEach(function (v, t) { if (v === best) win.push(t); });
      if (win.length === 1 || (win.length === 2 && T > 2)) {
        win.forEach(function (t) { pts[t] += value / win.length; segPts[t][si] += value / win.length; });
        return { win: win, value: value, each: value / win.length, push: false };
      }
      return { win: win, value: value, push: true };
    }
    for (n = 1; n <= 18; n++) {
      var si = n <= 6 ? 0 : n <= 12 ? 1 : 2, h = course[n - 1], row = { n: n, par: h.par, idx: h.idx, seg: si };
      if (stop) { row.open = true; rows.push(row); continue; }
      if (si < 2) {
        // one ball: both partners' rows hold the team score (take whichever is in)
        var tg = teams.map(function (pr) { var x = hole(pr[0], n), y = hole(pr[1], n), gx = x ? num(x.g) : null, gy = y ? num(y.g) : null; return gx !== null ? { g: gx, pt: num(x.pt) } : gy !== null ? { g: gy, pt: num(y.pt) } : null; });
        if (tg.some(function (x) { return !x; })) { stop = true; row.open = true; rows.push(row); continue; }
        var net = tg.map(function (x, t) { return x.g - hc[t][si === 0 ? 'alt' : 'scr'].st[n]; });
        row.gross = tg.map(function (x) { return x.g; }); row.net = net;
        net.forEach(function (v, t) { tot[t] += v; putts[t] += tg[t].pt || 0; });
        row.carryIn = carry; row.res = award(net, 1 + carry, si); carry = row.res.push ? row.res.value : 0;
      } else {
        var pg = teams.map(function (pr) { return pr.map(function (p) { var x = hole(p, n); return x && num(x.g) !== null ? { g: num(x.g), pt: num(x.pt) } : null; }); });
        if (pg.some(function (x) { return !x[0] || !x[1]; })) { stop = true; row.open = true; rows.push(row); continue; }
        var pn = pg.map(function (x, t) { return [x[0].g - hc[t].sha[0].st[n], x[1].g - hc[t].sha[1].st[n]]; });
        row.pgross = pg.map(function (x) { return [x[0].g, x[1].g]; }); row.pnet = pn;
        var best = pn.map(function (x) { return Math.min(x[0], x[1]); }), comb = pn.map(function (x) { return x[0] + x[1]; });
        comb.forEach(function (v, t) { tot[t] += v; putts[t] += (pg[t][0].pt || 0) + (pg[t][1].pt || 0); });
        row.best = best; row.comb = comb;
        row.bCarryIn = cB; row.ind = award(best, 1 + cB, 2); cB = row.ind.push ? row.ind.value : 0;
        row.teamCarryIn = carry; row.tm = award(comb, 1 + carry, 2); carry = row.tm.push ? row.tm.value : 0;
      }
      rows.push(row); thru = n;
    }
    var done = thru === 18, left = null, riding = { best: cB, team: carry };
    if (done && (cB || carry)) {
      var all = cB + carry, lo = Math.min.apply(null, tot), lw = [];
      tot.forEach(function (v, t) { if (v === lo) lw.push(t); });
      lw.forEach(function (t) { pts[t] += all / lw.length; });
      left = { pts: all, to: lw, total: lo }; riding = { best: 0, team: 0 };
    }
    var order = teams.map(function (pr, t) { return t; }).sort(function (a, b) { return pts[b] - pts[a] || tot[a] - tot[b]; });
    var top = Math.max.apply(null, pts), lead = order.filter(function (t) { return Math.abs(pts[t] - top) < 1e-9; });
    var winners = null, tbUsed = null, tb = (c.tie && c.tie.team === 'split') ? ['split'] : (c.tb || ['putts', 'split']);
    if (done) {
      winners = lead;
      for (var i = 0; i < tb.length && winners.length > 1; i++) {
        var key = tb[i]; if (key === 'split') { tbUsed = winners.length > 1 ? 'split' : tbUsed; break; }
        var v = function (t) { return key === 'putts' ? putts[t] : tot[t]; };
        var mn = Math.min.apply(null, winners.map(v)), nw = winners.filter(function (t) { return v(t) === mn; });
        if (nw.length < winners.length) tbUsed = key;
        winners = nw;
      }
    }
    var pot = amt * T * 2, won = {};
    teams.forEach(function (pr, t) { pr.forEach(function (p) { won[p] = winners && winners.indexOf(t) >= 0 ? pot / winners.length / 2 : 0; }); });
    return { teams: teams, segs: segs, hc: hc, rows: rows, pts: pts, segPts: segPts, riding: riding, carry: riding.best + riding.team,
      thru: thru, done: done, left: left, tot: tot, putts: putts, order: order, lead: lead, winners: winners, tbUsed: tbUsed,
      pot: pot, amt: amt, gross: gross, sha: sha, seg: thru >= 18 ? 2 : thru < 6 ? 0 : thru < 12 ? 1 : 2, won: won, paid: amt };
  }
  window.assCalc = assCalc;
  window.ASS_SEG = SEG;
})();
