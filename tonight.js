/*
 * "Tonight" card at the top of the Board (Nov 23, 2026). For the signed-in player: your match, tee time, team and the
 * putting pot, each a shortcut to its screen. Collapsible (remembered per phone, localStorage tnOpen).
 *   - Tonight's date is today  -> "Tonight": live match score, team place, pot.
 *   - otherwise                -> "Next league night" from the tee-times feed (d.teeTimes: night, pairs, picks, tees).
 * Team game before the night: "To be determined" (Ty, Nov 23; sub line dropped Dec 6).
 * Everything comes from the board feed; nothing is saved to the sheet.
 */
(function () {
  // Dec 4: Scramble and Alt Shot both play one ball per team (every partner's row holds the team's score).
  function oneBallFmt(f) { return f === 'scr' || f === 'alt' || f === 'tri'; }
  function e(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function st(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (x) { return null; } }
  function num(s) { var n = parseFloat(s); return isNaN(n) ? null : n; }
  function user() { var a = window.RL && RL.user && RL.user(); return a ? a.name : ''; }
  // Nov 25 (Ty): before teams are assigned, show the game picked on the Team Game tab (or "To be determined" if none).
  function teamTbd(d) {
    var g = (d && d.teamGame) || {};
    return g.game ? tile('team', 'Team game', e(g.game === 'Min' ? 'Best ball' : g.game), (g.scoring ? e(g.scoring) + ' · ' : '') + 'teams set on league night')
      : tile('team', 'Team game', 'To be determined', '');  // Dec 6 (Ty): no 'on the night' line
  }
  function tile(key, label, big, sub, cls) {
    return '<button type="button" class="tn-t" data-tn="' + key + '"><span class="tn-k">' + label + '</span><span class="tn-b' + (cls ? ' ' + cls : '') + '">' + big + '</span>' + (sub ? '<span class="tn-s">' + sub + '</span>' : '') + '</button>';
  }
  function ch(T, name) { var p = T && T.tees && T.tees.players && T.tees.players[name]; if (!p || !p.chs) return null; var v = p.chs[p.pick || p.def]; return typeof v === 'number' ? v : num(v); }
  function teeName(T, name) { var p = T && T.tees && T.tees.players && T.tees.players[name]; return p ? (p.pick || p.def || '') : ''; }

  // Nov 24: "won" only once EVERYONE on Tonight has finished (both tee-time groups); until then "leading".
  function cardFin(c) { if (!c || !window.tpCard) return false; var q = tpCard(c); return q.holes > 0 && q.played >= q.holes; }
  function allFin(d) { var cs = d.cards || []; return cs.length > 0 && cs.every(cardFin); }
  function lateOut(d) {   // the early group is done but someone in the late group isn't
    var c = d.teeTimes && d.teeTimes.confirmed; if (!c) return false;
    var by = {}; (d.cards || []).forEach(function (x) { by[x.name] = x; });
    var early = (c.early || []).filter(function (n) { return by[n]; }), late = (c.late || []).filter(function (n) { return by[n]; });
    return early.length && late.length && early.every(function (n) { return cardFin(by[n]); }) && !late.every(function (n) { return cardFin(by[n]); });
  }
  // Dec 27 (Ty): three or more say how many, not "Tom +2", which reads like a golf score.
  function names(a) { return a.length <= 2 ? a.map(e).join(' &amp; ') : a.length + (a.some(function (x) { return String(x).indexOf('&') >= 0; }) ? ' teams' : ' men'); }
  function leadSay(a, v) { return a.length > 2 ? a.length + ' tied on ' + v : 'Leading: ' + names(a) + ' ' + v; }
  function place(list, y, key, hi) {   // "T2" style place of y in list by key
    var v = list.filter(function (x) { return num(x[key]) !== null; });
    var me = v.filter(function (x) { return x.player === y; })[0]; if (!me) return '';
    var mv = num(me[key]), better = v.filter(function (x) { return hi ? num(x[key]) > mv : num(x[key]) < mv; }).length, tie = v.filter(function (x) { return num(x[key]) === mv; }).length > 1;
    return (tie ? 'T' : '') + (better + 1);
  }
  function ord(p) { var n = parseInt(String(p).replace('T', ''), 10); if (isNaN(n)) return p; var sfx = n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'; return (String(p).charAt(0) === 'T' ? 'T' : '') + n + sfx; }

  // Live / final putting tile: your putts, who leads or won.
  function potLive(d, y, done) {
    var pc = d.putts; if (!pc || !pc.tonight) return potTile(d, false);
    var hi = pc.mode === 'High', fld = (d.field || []).filter(function (x) { return num(x.putts) !== null; });
    var finished = fld.filter(function (x) { return cardFin((d.cards || []).filter(function (c) { return c.name === x.player; })[0]) || d.posted; });
    var best = finished.length ? finished.reduce(function (m, x) { var v = num(x.putts); return m === null ? v : hi ? Math.max(m, v) : Math.min(m, v); }, null) : null;
    var lead = finished.filter(function (x) { return num(x.putts) === best; }).map(function (x) { return x.player; });
    var me = fld.filter(function (x) { return x.player === y; })[0], mine = me ? num(me.putts) : null;
    var res = pc.result || null, mode = hi ? 'HIGH' : 'LOW';
    if (done) {
      var won = lead.indexOf(y) >= 0 && lead.length === 1, tie = lead.length > 1 || (res && res.tie);
      var big = mine !== null ? mine + ' putts' : '$' + pc.pot;
      var most = hi ? 'Most putts' : 'Fewest putts';   // Dec 27: say which way it went ("Mike won with 18" next to "17 putts" looked wrong)
      var sub = tie ? most + ': tie (' + names(lead) + ') · $' + pc.pot + ' pushes' : won ? most + ' · you win, ' + upBy(pc.pot - 1) : (lead.length ? most + ': ' + e(lead[0]) + ', ' + best + ' · ' + upBy(pc.pot - 1) : mode + ' putts');
      return tile('pot', 'Putting pot', big, sub, won ? 'win' : '');
    }
    var sub2 = (mine !== null ? 'You ' + mine + ' · ' : '') + (lead.length ? (lead.indexOf(y) >= 0 && lead.length === 1 ? 'you lead' : leadSay(lead, best).replace('Leading', 'leading')) : 'nobody finished yet');
    return tile('pot', 'Putting pot', '$<span data-fxnum="pot2" data-v="' + pc.pot + '">' + pc.pot + '</span> · ' + mode, sub2);
  }
  // Putting side bets (Ty, Dec 4): casual nights set up with low putts and/or high putts ($ a man each). Only
  // finished rounds count, a tie splits the pot, nothing carries over. On Scramble / Alt Shot the putts are the
  // team's (every partner's row holds them), so teams compete and the winning team splits it.
  function sideResult(d, k) {
    var buy = potOf(d, k); if (!(buy > 0) && !funOf(d, k)) return null;
    var hi = k === 'hputt', cfg = nightCfg(d), n = (d.cards || []).length, pot = buy * n;
    var cardOf = function (nm) { return (d.cards || []).filter(function (c) { return c.name === nm; })[0]; };
    var units = [];
    var thruOf = function (c) { return c && window.tpCard ? tpCard(c).played : 0; };
    if (cfg && oneBallFmt(cfg.fmt)) (cfg.teams || []).forEach(function (tm) { if (tm.length) units.push({ who: tm, label: triFirst(tm, d) ? teamName(tm, d) : tm.join(' & '), v: num(fieldOf(d, tm[0]).putts), fin: cardFin(cardOf(tm[0])) || !!d.posted, thru: thruOf(cardOf(tm[0])) }); });
    else (d.cards || []).forEach(function (c) { units.push({ who: [c.name], label: c.name, v: num(fieldOf(d, c.name).putts), fin: cardFin(c) || !!d.posted, thru: thruOf(c) }); });
    var done = units.filter(function (u) { return u.fin && u.v !== null; });
    var best = done.length ? (hi ? Math.max : Math.min).apply(null, done.map(function (u) { return u.v; })) : null;
    var win = done.filter(function (u) { return u.v === best; });
    var share = {}; win.forEach(function (u) { u.who.forEach(function (p) { share[p] = (share[p] || 0) + pot / win.length / u.who.length; }); });
    // Dec 4 (Ty): show who's leading during the round. Dec 27 (Ty): only over the holes every man (team) out there has finished, like the
    // Money Ball places. Before, the men a hole ahead were compared with each other only, and one man led low AND high putts.
    units.forEach(function (u) { var c = cardOf(u.who[0]); u.by = {}; ((c && c.holes) || []).forEach(function (h) { var v = num(h.pt); if (v !== null) u.by[h.hole] = v; }); });
    var on = units.filter(function (u) { return Object.keys(u.by).length; }), both = on.length > 1 ? Object.keys(on[0].by).filter(function (h) { return on.every(function (u) { return h in u.by; }); }) : [];
    on.forEach(function (u) { u.lv = both.reduce(function (s, h) { return s + u.by[h]; }, 0); });
    var lb = both.length ? (hi ? Math.max : Math.min).apply(null, on.map(function (u) { return u.lv; })) : null;
    var lead = both.length ? on.filter(function (u) { return u.lv === lb; }) : [];
    return { k: k, hi: hi, buy: buy, pot: pot, units: units, best: best, win: win, share: share, nDone: done.length, lead: lead, leadV: lb, leadThru: both.length, out: on.length };
  }
  function sideTile(d, y, done, k) {
    var r = sideResult(d, k); if (!r) return '';
    var lab = r.hi ? 'High putts' : 'Low putts', mineU = r.units.filter(function (u) { return u.who.indexOf(y) >= 0; })[0];
    var mine = mineU ? mineU.v : null, iWin = r.share[y] > 0, wl = r.win.map(function (u) { return u.label; });
    if (done && r.win.length) {   // Dec 4 (Ty): nobody finished yet -> keep showing who's leading
      var big = mine !== null ? mine + ' putts' : r.pot ? money(r.pot) : names(wl);
      var sub = !r.win.length ? 'Nobody finished' : !r.pot ? (iWin ? (r.win.length > 1 ? 'Tied for it' : 'You won it') : names(wl) + (r.win.length > 1 ? ' tied' : ' won') + ' with ' + r.best) : iWin ? (r.win.length > 1 ? 'Tie · ' : 'You won · ') + upBy(r.share[y] - r.buy) : names(wl) + (r.win.length > 1 ? ' split it' : ' won') + ' with ' + r.best + ' · ' + upBy(r.share[r.win[0].who[0]] - r.buy) + (r.win.length > 1 || r.win[0].who.length > 1 ? ' each' : '');
      return tile('pot', lab, big, sub, iWin ? 'win' : '');
    }
    if (!r.lead.length) return tile('pot', lab, r.pot ? money(r.pot) : 'Just for fun', r.out ? 'Shows after the first hole' : 'Nobody has putted yet');
    var ll = r.lead.map(function (u) { return u.label; }), iLead = r.lead.some(function (u) { return u.who.indexOf(y) >= 0; });
    var bigL = (iLead && r.lead.length === 1 ? 'You' : ll.length > 2 ? ll.length + ' tied' : names(ll)) + ' · ' + r.leadV;
    var sub3 = (r.lead.length > 1 ? 'Tied after ' : 'Leading after ') + r.leadThru + (r.leadThru === 1 ? ' hole' : ' holes') + (mineU && mineU.lv !== undefined && !iLead ? ' · you ' + mineU.lv : '') + (r.pot ? ' · ' + money(r.pot) + ' pot' : '');
    return tile('pot', lab, bigL, sub3, iLead ? 'win' : '');
  }
  // Low net: rank by net to par so players on different holes compare fairly; final = posted/total net.
  function netTile(d, y, done) {
    var rows = (d.cards || []).map(function (c) {
      var q = window.tpCard ? tpCard(c) : null, fr = (d.field || []).filter(function (x) { return x.player === c.name; })[0];
      var nd = q && q.nn ? q.sn - q.pn : null;
      return { player: c.name, nd: nd, net: fr ? fr.net : '', thru: q ? q.played : 0 };
    }).filter(function (r) { return r.nd !== null; });
    if (!rows.length) return '';
    var key = done ? 'net' : 'nd', p = y ? place(rows, y, key, false) : '';
    var bestV = Math.min.apply(null, rows.map(function (r) { return num(r[key]); }).filter(function (v) { return v !== null; }));
    var lead = rows.filter(function (r) { return num(r[key]) === bestV; }).map(function (r) { return r.player; });
    var me = rows.filter(function (r) { return r.player === y; })[0];
    var tp = function (v) { return v === 0 ? 'E' : v > 0 ? '+' + v : '−' + (-v); };
    var big = me ? (p ? ord(p) + ' · ' : '') + (done ? e(me.net) + ' net' : tp(me.nd) + ' net') : (done ? bestV + ' net' : lead.length > 1 ? lead.length + ' tied · ' + tp(bestV) : e(lead[0]) + ' ' + tp(bestV));   // Dec 27: whose number it is
    var buy = potOf(d, 'low'), pot = buy * (d.cards || []).length, share = pot / Math.max(1, lead.length), paid = pot > 0;
    var sub = done ? (lead.indexOf(y) >= 0 ? (lead.length > 1 ? (paid ? 'Tied · ' + upBy(share - buy) : 'Tied for low net') : (paid ? 'You won · ' + upBy(share - buy) : 'Low net of the night')) : names(lead) + ' won with ' + bestV + (paid ? ' · ' + upBy(share - buy) + (lead.length > 1 ? ' each' : '') : ''))
      : (!me ? 'Leading low net' : lead.indexOf(y) >= 0 && lead.length === 1 ? 'You lead' : leadSay(lead, tp(bestV))) + (paid ? ' · pot ' + money(pot) : me ? ' · thru ' + me.thru : '');
    return tile('net', 'Low net', big, sub, done && lead.indexOf(y) >= 0 ? 'win' : '');
  }
  function bbbTile(y, done, d) {
    if (!window.bbbOn || !bbbOn() || !window.bbbState) return '';
    var s = bbbState(), top = s.order.length ? s.pts[s.order[0]].t : 0, lead = s.order.filter(function (p) { return s.pts[p].t === top && top > 0; });
    var mine = s.pts[y], p = '';
    if (mine) { var better = s.order.filter(function (q) { return s.pts[q].t > mine.t; }).length, tie = s.order.filter(function (q) { return s.pts[q].t === mine.t; }).length > 1; p = (tie ? 'T' : '') + (better + 1); }
    var fin = done && s.final, youLead = lead.indexOf(y) >= 0;
    var gp = window.garbPts || String, big = mine ? ord(p) + ' · ' + gp(mine.t) + (mine.t === 1 ? ' pt' : ' pts') : (!lead.length ? 'Not started' : lead.length > 2 ? lead.length + ' tied · ' + gp(top) : names(lead) + ' ' + gp(top));
    var pot = '$' + s.pot;
    var sub = !s.holes.length ? s.ps.length + ' playing · pot ' + pot : fin ? (lead.length > 1 ? 'Tie (' + names(lead) + ') · ' + pot + ' carries to the next Garbage night' : (youLead ? 'You won' : names(lead) + ' won') + ' with ' + gp(top) + ' · ' + upBy(s.pot - 1))
      : (youLead && lead.length === 1 ? 'You lead' : leadSay(lead, gp(top))) + ' · pot ' + pot;
    return tile('bbb', 'Garbage', big, sub, fin && youLead && lead.length === 1 ? 'win' : '');
  }

  // Your night (Ty, Dec 4): one total across the night's pots once it's over: what you won minus what you paid in.
  // Low net, team game, the nightly putting pot ($1, league nights) and Garbage ($1). Same rules as the tiles above;
  // a pot that pushes or carries over counts as paid in and not won.
  function nightMoney(d, y) {
    var n = (d.cards || []).length, won = 0, paid = 0, parts = [], rows = [];
    if (!y || !(d.cards || []).some(function (c) { return c.name === y; })) return null;
    function add(lab, w, pd) { if (!pd && !w) return; won += w; paid += pd; parts.push(lab); rows.push({ k: lab, net: w - pd, won: w, paid: pd }); }
    // Dec 23: bets over part of the round (cfg.over) and Mix it up come worked out from bets.js.
    var spn = window.spanBets ? spanBets(d) : {}, mxn = window.mixNight ? mixNight(d) : null;
    var bl = potOf(d, 'low');
    if (spn.low) add('low net', spn.low.won[y] || 0, spn.low.paid);
    else if (bl > 0 && !teamOnly(d)) {
      var f = (d.field || []).filter(function (x) { return num(x.net) !== null; }), low = f.length ? Math.min.apply(null, f.map(function (x) { return num(x.net); })) : null;
      var lw = f.filter(function (x) { return num(x.net) === low; }).map(function (x) { return x.player; });
      add('low net', lw.indexOf(y) >= 0 ? bl * n / lw.length : 0, bl);
    }
    var bt = potOf(d, 'team'), td = d.teamDetail, teams = (td && td.teams) || [];
    var sxm = window.sixCalc ? sixCalc(d) : null, asm = window.assCalc ? assCalc(d) : null;
    if (mxn && bt > 0) { if (y in mxn.won) add('team points', mxn.won[y], mxn.paid); }
    else if (spn.team) add('team', spn.team.won[y] || 0, spn.team.paid);
    else if (sxm && bt > 0 && sxm.order.indexOf(y) >= 0) add('six-six-six', sxm.won[y] || 0, sxm.paid);
    else if (asm && bt > 0 && y in asm.won) add('ASS', asm.won[y] || 0, asm.paid);
    else if (bt > 0 && teams.length && (d.teams || []).length) {
      var tr = teamResult(d), mine = teams.filter(function (t) { return (t.players || []).some(function (p) { return p.name === y && !p.ghost; }); })[0];
      if (tr) add('team', (mine && tr.winners.indexOf(mine) >= 0 ? tr.each(mine) : 0) + ghostShare(d, tr, y), bt);
    }
    var skn = window.skinsNight ? skinsNight(d) : null; if (skn && y in skn.won) add('skins', skn.won[y], skn.paid);   // Dec 30
    var wfn = window.wolfNight ? wolfNight(d) : null; if (wfn && !wfn.wait && wfn.done && y in wfn.won) add('wolf', wfn.won[y], wfn.paid);   // Jan 1
    ['lputt', 'hputt'].forEach(function (k) { if (spn[k]) { add(k === 'hputt' ? 'high putts' : 'low putts', spn[k].won[y] || 0, spn[k].paid); return; } var r = sideResult(d, k); if (r) add(r.hi ? 'high putts' : 'low putts', r.share[y] || 0, r.buy); });
    // Dec 23: head-to-heads on a casual night (bets.js): what his wins brought in and his losses cost.
    var hb = window.h2hBets ? h2hBets(d) : null; if (hb && y in hb.money) add('head-to-head', hb.won[y] / 100, hb.lost[y] / 100);
    var pc = d.putts;
    if (d.roundType !== 'Casual' && pc && pc.tonight) {
      var hi = pc.mode === 'High', pf = (d.field || []).filter(function (x) { return num(x.putts) !== null; });
      var bp = pf.length ? (hi ? Math.max : Math.min).apply(null, pf.map(function (x) { return num(x.putts); })) : null;
      var pw = pf.filter(function (x) { return num(x.putts) === bp; }).map(function (x) { return x.player; });
      add('putts', pw.length === 1 && pw[0] === y && !(pc.result && pc.result.tie) ? Number(pc.pot) || 0 : 0, 1);
    }
    if (window.bbbOn && bbbOn() && window.bbbState) {
      var g = bbbState();
      if (g.ps.indexOf(y) >= 0) {
        var top = g.order.length ? g.pts[g.order[0]].t : 0, gl = g.order.filter(function (q) { return g.pts[q].t === top && top > 0; });
        add('Garbage', g.final && gl.length === 1 && gl[0] === y ? Number(g.pot) || 0 : 0, 1);
      }
    }
    return paid || won ? { won: won, paid: paid, net: won - paid, parts: parts, rows: rows } : null;
  }
  // Dec 23: the same numbers for everybody, game by game, for Settle up (bets.js). done = everyone has finished; ghost = still to be spun for.
  window.nightRows = function (d) {
    var by = {}, games = [];
    (d.cards || []).forEach(function (c) { var m = nightMoney(d, c.name); ((m && m.rows) || []).forEach(function (r) { if (!by[r.k]) { by[r.k] = { k: r.k, net: {}, won: {}, paid: {} }; games.push(by[r.k]); } var B = by[r.k]; B.net[c.name] = (B.net[c.name] || 0) + r.net; B.won[c.name] = (B.won[c.name] || 0) + r.won; B.paid[c.name] = (B.paid[c.name] || 0) + r.paid; }); });
    var wf = window.wolfNight ? wolfNight(d) : null, fin = allFin(d) || !!d.posted;   // Jan 1: Wolf's money needs every pick
    return { done: fin, ghost: potOf(d, 'team') > 0 && ghostPending(d), games: games, wolfWait: !wf || !wf.amt || !fin ? '' : wf.wait ? 'Getting the Wolf picks. This fills in when they\u2019re here.' : wf.done ? '' : 'Wolf still needs ' + wf.wolf + '\u2019s pick on hole ' + wf.next + '. Put it in on the Individual tab, then this fills in.' };
  };
  // Dec 23: a bet over part of the round, or as several: where the one being played stands; at the end, what you made on all of them.
  function spanTile(B, y, done, key, label) {
    var c = B.amt && y && y in B.won ? B.won[y] - B.paid : null, all = B.spans.every(function (s) { return s.done; });
    if (all && c !== null) return tile(key, label, (c > 0.004 ? 'Up ' : c < -0.004 ? 'Down ' : 'Even') + (Math.abs(c) > 0.004 ? money(Math.abs(c)) : ''), B.spans.length > 1 ? 'Won ' + B.spans.filter(function (s) { return s.lead.some(function (u) { return u.who.indexOf(y) >= 0; }); }).length + ' of ' + B.spans.length : e(B.spans[0].label), c > 0.004 ? 'win' : c < -0.004 ? 'loss' : '');
    var s = B.spans.filter(function (x) { return !x.done && x.thru; }).pop() || B.spans.filter(function (x) { return !x.done; })[0] || B.spans[B.spans.length - 1], mine = s.lead.some(function (u) { return u.who.indexOf(y) >= 0; });
    if (!s.thru) return tile(key, label, e(s.label), (B.amt ? money(B.amt) + ' a man' : 'Just for fun') + ' · not started');
    return tile(key, label, s.wait ? 'Waiting on the \ud83d\udc7b spin' : mine ? (s.lead.length > 1 ? 'You\u2019re level' : 'You lead') : (s.lead.length > 2 && !s.done ? s.lead.length + ' tied · ' + s.v : names(s.lead.map(function (u) { return u.label; })) + (s.done ? ' won' : ' ' + s.v)), e(s.label) + (s.done ? '' : ' · thru ' + s.thru) + (s.done || mine ? '' : s.all.filter(function (x) { return x.u.who.indexOf(y) >= 0; }).map(function (x) { return ' · you ' + x.v; }).join('')), mine ? 'win' : '');
  }
  // Dec 30: Skins: how many you have, who has the most and what the next hole is worth; at the end what you're up or down.
  function skinsTile(B, y) {
    var s = B.spans.filter(function (x) { return !x.done && x.thru; }).pop() || B.spans.filter(function (x) { return !x.done; })[0] || B.spans[B.spans.length - 1], cnt = function (n) { return n + (n === 1 ? ' skin' : ' skins'); }, lab = s.label && !B.done ? e(s.label) + ' · ' : '';
    var all = {}; (B.done ? B.spans : [s]).forEach(function (x) { Object.keys(x.won).forEach(function (p) { all[p] = (all[p] || 0) + x.won[p]; }); });
    var top = Math.max.apply(null, Object.keys(all).map(function (p) { return all[p]; })), lead = Object.keys(all).filter(function (p) { return top && all[p] === top; }), mine = y in all ? all[y] : null, c = mine !== null && B.amt ? B.won[y] - B.paid : null;
    if (B.done) {
      if (!top) return tile('skins', 'Skins', 'Nobody won one', B.amt ? 'Money back' : '');
      if (c !== null) return tile('skins', 'Skins', (c > 0.004 ? 'Up ' : c < -0.004 ? 'Down ' : 'Even') + (Math.abs(c) > 0.004 ? money(Math.abs(c)) : ''), money(B.won[y]) + ' won, ' + money(B.paid) + ' in', c > 0.004 ? 'win' : c < -0.004 ? 'loss' : '');
      return tile('skins', 'Skins', mine !== null ? cnt(mine) : names(lead) + ' ' + top, mine !== null && lead.indexOf(y) >= 0 ? 'Most tonight' : 'Most: ' + names(lead) + ', ' + top, lead.indexOf(y) >= 0 ? 'win' : '');
    }
    if (!s.thru) return tile('skins', 'Skins', B.amt ? money(B.amt * B.men) + ' pot' : 'Just for fun', lab + 'Not started');
    var u = mine !== null && B.amt && top ? s.up[y] : 0;
    return tile('skins', 'Skins', mine !== null ? cnt(mine) : top ? names(lead) + ' ' + top : 'None yet', lab + 'Hole ' + s.next + ' is worth ' + s.worth + (Math.abs(u) > 0.004 ? ' · ' + (u > 0 ? 'up ' : 'down ') + money(Math.abs(u)) + ' now' : '') + (mine !== null && top && lead.indexOf(y) < 0 ? ' · ' + names(lead) + ' ' + (lead.length > 1 ? 'have ' : 'has ') + top : ''), mine && lead.indexOf(y) >= 0 ? 'win' : '');
  }
  function mixTile(r, y, done) {
    var t = -1; r.teams.forEach(function (x, i) { if (x.indexOf(y) >= 0) t = i; }); if (t < 0) return tile('team', 'Team points', r.thru ? e(r.name(r.order[0])) : 'Not started', r.teams.length + ' pairs');
    var mate = r.teams[t].filter(function (p) { return p !== y; })[0], hf = window.betsHalf || String, best = Math.max.apply(null, r.pts.filter(function (v, i) { return i !== t; })), dif = r.pts[t] - best, net = r.won[y] - r.paid;
    if (r.done && !r.amt) return tile('team', 'With ' + e(mate), hf(r.pts[t]) + (r.pts[t] === 1 ? ' pt' : ' pts'), dif > 0 ? 'You won' : dif < 0 ? e(r.name(r.order[0])) + ' won' : 'Tied', dif > 0 ? 'win' : dif < 0 ? 'loss' : '');
    if (r.done) return tile('team', 'With ' + e(mate), hf(r.pts[t]) + (r.pts[t] === 1 ? ' pt' : ' pts'), net > 0.004 ? 'Up ' + money(net) : net < -0.004 ? 'Down ' + money(-net) : 'Even', net > 0.004 ? 'win' : net < -0.004 ? 'loss' : '');
    return tile('team', 'With ' + e(mate), hf(r.pts[t]) + (r.pts[t] === 1 ? ' pt' : ' pts') + (r.thru ? dif > 0 ? ' · up ' + hf(dif) : dif < 0 ? ' · down ' + hf(-dif) : ' · level' : ''), e(r.cur.name) + ' · hole ' + r.next + ' is worth ' + r.worth, dif > 0 ? 'win' : '');
  }
  // Dec 23: your head-to-heads: one match = where it stands; more than one = how many you're up in, down in and level.
  // Dec 28: "plus your $5 matches" didn't say how many: "your 3 matches at $5".
  function betsMine(d, y) {
    var r = window.h2hBets && y ? h2hBets(d) : null, n = r ? r.list.filter(function (m) { return m.a === y || m.b === y; }).length : 0, a = money(nightCfg(d).h2h.amt);
    if (!n && r && r.list.length) return r.list.length > 1 ? r.list.length + ' matches at ' + a : 'a ' + a + ' match';   // Dec 28 (Ty): he isn't playing tonight, so they aren't 'your' matches
    return n > 1 ? 'your ' + n + ' matches at ' + a : 'your ' + a + ' match' + (n ? '' : 'es');
  }
  function betsTile(d, y, done) {
    var r = window.h2hBets && y ? h2hBets(d) : null; if (!r) return '';
    var L = r.list.filter(function (m) { return m.a === y || m.b === y; }); if (!L.length) return '';
    if (done && !r.amt) { var W = 0, X = 0; L.forEach(function (m) { m.spans.forEach(function (s) { var k = (m.a === y ? 1 : -1) * s.lead; if (k > 0) W++; else if (k < 0) X++; }); }); return tile('match', L.length > 1 ? 'Your matches' : 'Your match', L.length > 1 || L[0].spans.length > 1 ? 'Won ' + W + ', lost ' + X : W ? 'Won ' + e(L[0].spans[0].score) : X ? 'Lost ' + e(L[0].spans[0].score.replace(/ up$/, ' down')) : 'Tied', L.length === 1 ? 'vs ' + e(L[0].a === y ? L[0].b || 'the ghost' : L[0].a) : L.length + ' matches', W > X ? 'win' : W < X ? 'loss' : ''); }
    // Dec 28: down $6 'vs Clint' for a $5 match read like a mistake: the rest is everybody's share of the ghost's match, so say both.
    if (done) { var c = r.money[y], own = L.length === 1 && L[0].b ? L[0].spans.reduce(function (t, s) { return t + (L[0].a === y ? 1 : -1) * (s.cents || 0); }, 0) : c, sg = function (v) { return v ? (v > 0 ? '+' : '−') + money(Math.abs(v) / 100) : 'even'; }; if (own !== c) return tile('match', 'Your matches', c ? (c > 0 ? 'Up ' : 'Down ') + money(Math.abs(c) / 100) : 'Even', e(L[0].a === y ? L[0].b : L[0].a) + ' ' + sg(own) + ', the ghost ' + sg(c - own), c > 0 ? 'win' : c < 0 ? 'loss' : ''); return tile('match', L.length > 1 ? 'Your matches' : 'Your match', c ? (c > 0 ? 'Up ' : 'Down ') + money(Math.abs(c) / 100) : 'Even', L.length === 1 ? 'vs ' + e(L[0].a === y ? L[0].b || 'the ghost' : L[0].a) : L.length + ' matches', c > 0 ? 'win' : c < 0 ? 'loss' : ''); }
    if (L.length === 1) {
      var m = L[0], sp = m.spans.filter(function (s) { return !s.done && s.thru; }).pop() || m.spans.filter(function (s) { return !s.done; })[0] || m.spans[m.spans.length - 1], ld = (m.a === y ? 1 : -1) * sp.lead;
      return tile('match', 'Your match', !sp.thru ? 'vs ' + e(m.a === y ? m.b || 'the ghost' : m.a) : !ld ? e(sp.score) : ld > 0 ? 'You ' + (/ to /.test(sp.score) ? 'lead ' : '') + e(sp.score) : / to /.test(sp.score) ? e(m.a === y ? m.b || 'The ghost' : m.a) + ' leads ' + e(sp.score) : e(sp.score.replace(/ up$/, ' down')), (sp.thru && !(ld < 0 && / to /.test(sp.score)) ? 'vs ' + e(m.a === y ? m.b || 'the ghost' : m.a) + ' · ' : '') + (sp.label ? e(sp.label) + ' · ' : '') + (sp.thru ? 'thru ' + sp.thru : e(m.strokes)), ld > 0 ? 'win' : '');
    }
    var up = 0, dn = 0, lv = 0; L.forEach(function (m) { m.spans.forEach(function (s) { if (!s.thru) return; var k = (m.a === y ? 1 : -1) * s.lead; if (k > 0) up++; else if (k < 0) dn++; else lv++; }); });
    return tile('match', 'Your matches', up + dn + lv ? (up ? 'Up in ' + up + (dn ? ', down in ' + dn : '') : dn ? 'Down in ' + dn : 'All level') : L.length + ' matches', lv && up + dn ? lv + ' level' : up + dn + lv ? '' : r.amt ? money(r.amt) + ' a match' : 'Just for fun', up > dn ? 'win' : '');
  }
  // Dec 8 (Ty): once the night is posted, the Money tile is the night's total from Season > Earnings (every game that
  // evening, CTP and Garbage included), so it matches the Final summary and the Earnings page.
  var GLBL = { net: 'low net', team: 'team', putt: 'putts', skins: 'skins', wolf: 'Wolf', sputt: 'putting side bets', h2h: 'head-to-head', garb: 'Garbage', ctp: 'CTP' };
  function ernNight(d, y) {
    var M = d.posted && window.nightMoney ? window.nightMoney(d.posted) : null;
    if (!M || M.mine === null || M.mine === undefined || M.mineWon === undefined) return null;
    return { won: M.mineWon, paid: M.minePaid, net: M.mine, ctp: M.mineCtp, parts: (M.mineGames || []).map(function (k) { return GLBL[k] || k; }) };
  }
  function nightTile(d, y) {
    var m = ernNight(d, y) || nightMoney(d, y); if (!m) return '';
    var big = (m.net > 0.004 ? '+' : m.net < -0.004 ? '−' : '') + money(Math.abs(m.net));
    // Dec 28 (666 bot round): game by game, the way Settle up says it. "Won $5 · paid in $21" counted a tied six's stake coming back as money won.
    var L = nightMoney(d, y), sm = 0, rows = ((L && L.rows) || []).map(function (r) { sm += r.net; return { k: r.k, net: r.net }; }), nm = { 'low net': 'net', 'six-six-six': '666', 'low putts': 'low putts', 'high putts': 'high putts', 'head-to-head': 'matches', 'team points': 'team' };
    var byGame = rows.length && Math.abs(sm - m.net) < 0.005 ? rows.map(function (r) { return (nm[r.k] || r.k) + ' ' + (r.net > 0.004 ? '+' : r.net < -0.004 ? '−' : '') + money(Math.abs(r.net)); }).join(' · ') : '';
    return tile('night', 'Money', big, (byGame ? byGame.charAt(0).toUpperCase() + byGame.slice(1) : 'Won ' + money(m.won) + ' · paid in ' + money(m.paid) + ' (' + m.parts.join(', ') + ')') + (m.ctp ? '. Settle up: ' + (m.net - m.ctp > 0.004 ? '+' : m.net - m.ctp < -0.004 ? '−' : '') + money(Math.abs(m.net - m.ctp)) + ', CTP isn’t in it' : ''), m.net > 0.004 ? 'win' : m.net < -0.004 ? 'loss' : '');
  }
  // Payouts (Ty, Nov 24): $5 a player for low net (winner takes all, ties split) and $5 a player for the team game
  // (winning team splits it by team size). Team ties: lowest combined net, then lowest combined putts; say so.
  var BUYIN = 5;
  // Dec 4: a casual night set up in the app (data.night) has its own pots and tiebreak order. League nights keep
  // $5 low net + $5 team with combined net then combined putts; a casual night with no setup has no money.
  // Dec 5 (Ty): Six-six-six (six.js). The team tile shows your six being played (or the last one decided).
  function sixOn(d) { var c = nightCfg(d); return !!(c && c.sides === 'six'); }
  function sixHow(sx) { return (window.nightG6 ? nightG6(sx.game) : sx.game === 'Min' ? 'best ball' : sx.game) + ', ' + (sx.gross ? 'gross' : 'net'); }   // 'combined score, net'
  window.sixHow = sixHow;
  function sixTile(sx, y, done) {
    var mine = function (sg) { return sg.pairs[0].indexOf(y) >= 0 ? 0 : sg.pairs[1].indexOf(y) >= 0 ? 1 : -1; };
    // Dec 28 (Ty): say how the sixes are scored, and name both pairs to somebody who isn't one of the four ("With · not started")
    var how = sixHow(sx), inIt = sx.order.indexOf(y) >= 0, prs = function (sg) { return sg.pairs.map(function (p) { return e(p.join(' & ')); }); };
    var cur = sx.segs.filter(function (sg) { return !sg.done; })[0], wonN = 0, lostN = 0, tieN = 0;
    sx.segs.forEach(function (sg) { var m = mine(sg); if (!sg.done || m < 0) return; if (sg.res === 'win') { if (sg.win === m) wonN++; else lostN++; } else tieN++; });
    // Dec 5 review: ties (carried / pushed sixes) count in the record too.
    var rec = [wonN ? 'won ' + wonN : '', lostN ? 'lost ' + lostN : '', tieN ? 'tied ' + tieN : ''].filter(Boolean).join(', ');
    rec = rec ? rec.charAt(0).toUpperCase() + rec.slice(1) : '';
    if (!inIt) {
      if (!cur || done) return tile('team', 'Six-six-six', 'Final', sx.segs.filter(function (sg) { return sg.done; }).map(function (sg) { return sg.from + '\u2013' + sg.to + ': ' + (sg.res === 'win' ? prs(sg)[sg.win] : 'tied'); }).join('<br>'), '');
      var pc = prs(cur), wh = !cur.thru ? (cur.began ? 'on hole ' + cur.began : 'not started') : cur.lead < 0 ? 'all square thru ' + cur.thru : pc[cur.lead] + ' up ' + Math.abs(cur.tot[0] - cur.tot[1]) + ' thru ' + cur.thru;
      return tile('team', 'Six-six-six', 'Holes ' + cur.from + '\u2013' + cur.to, pc.join(' v ') + ' · ' + how + ' · ' + wh + (sx.amt ? ' · ' + money(cur.stake) + ' pot' : ''), '');
    }
    if (!cur || done) {
      var net = (sx.won[y] || 0) - sx.paid;
      var bigR = tieN ? wonN + '\u2013' + lostN + '\u2013' + tieN : rec || 'All pushed';
      return tile('team', 'Six-six-six', bigR, (tieN ? 'Won\u2013lost\u2013tied' + (sx.amt ? ' · ' : '') : '') + (sx.amt ? (net >= 0 ? (tieN ? 'up ' : 'Up ') : (tieN ? 'down ' : 'Down ')) + money(Math.abs(net)) : ''), net > 0.004 ? 'win' : net < -0.004 ? 'loss' : '');
    }
    // Dec 28 (666 bot round): 'Lost 1' read like a hole lost, so say what the finished sixes come to for you
    var soFar = sx.amt && sx.settled ? (sx.won[y] || 0) - sx.amt * sx.settled : null;
    if (soFar !== null) rec = (soFar > 0.004 ? '+' : soFar < -0.004 ? '\u2212' : '') + money(Math.abs(soFar)) + ' so far'; else if (rec) rec += wonN + lostN + tieN > 1 ? ' sixes' : ' six';
    var m = mine(cur), mate = m >= 0 ? cur.pairs[m].filter(function (p) { return p !== y; })[0] : '';
    var big = 'Holes ' + cur.from + '\u2013' + cur.to, st;
    if (!cur.thru) st = 'With ' + e(mate) + ' · ' + (cur.began ? 'on hole ' + cur.began : 'not started');
    else if (cur.lead < 0) st = 'With ' + e(mate) + ' · all square thru ' + cur.thru;
    else st = 'With ' + e(mate) + ' · ' + (cur.lead === m ? 'up ' : 'down ') + Math.abs(cur.tot[0] - cur.tot[1]) + ' thru ' + cur.thru;
    return tile('team', 'Six-six-six', big, st + ' · ' + how + (sx.amt ? ' · ' + money(cur.stake) + ' pot' : '') + (rec ? ' · ' + rec : ''), m >= 0 && cur.thru && cur.lead === m ? 'win' : '');
  }
  // Dec 5 (Ty): ASS (ass.js). Team tile: your pair's place and points (final: place and who won); strokes this six.
  function assFr(v) { var w = Math.floor(v + 1e-9), f = Math.round((v - w) * 4); var s = ['', '\u00bc', '\u00bd', '\u00be'][f]; return (w || !s ? String(w) : '') + s; }
  function assTile(r, y, done) {
    var t = -1; r.teams.forEach(function (tm, i) { if (tm.indexOf(y) >= 0) t = i; });
    var sn = function (tm) { return tm.map(e).join(' / '); };
    if (t < 0) { var ld = r.order[0]; return tile('team', 'ASS', r.thru ? sn(r.teams[ld]) + ' \u00b7 ' + assFr(r.pts[ld]) + ' pts' : 'Not started', r.teams.length + ' teams'); }
    var mate = r.teams[t].filter(function (p) { return p !== y; })[0];
    var place = r.order.filter(function (u) { return r.pts[u] > r.pts[t] + 1e-9; }).length + 1, tie = r.order.filter(function (u) { return Math.abs(r.pts[u] - r.pts[t]) < 1e-9; }).length > 1;
    var big = (r.thru ? (tie ? 'T' : '') + ord(String(place)) + ' \u00b7 ' : '') + assFr(r.pts[t]) + ' pts';
    if (done && r.winners) {
      var won = r.winners.indexOf(t) >= 0;
      return tile('team', 'ASS', big, won ? 'You and ' + e(mate) + ' won' + (r.winners.length > 1 ? ' (split)' : '') : 'Won by ' + r.winners.map(function (u) { return sn(r.teams[u]); }).join(' & '), won ? 'win' : '');
    }
    var others = r.pts.filter(function (v, u) { return u !== t; }), best = Math.max.apply(null, others), diff = r.pts[t] - best;
    var sub = !r.thru ? 'With ' + e(mate) : diff > 1e-9 ? 'Up ' + assFr(diff) + ' on 2nd' : diff < -1e-9 ? 'Down ' + assFr(-diff) + ' on the lead' : 'Tied for the lead';
    return tile('team', 'ASS \u00b7 with ' + e(mate), big, sub, diff > 1e-9 ? 'win' : '');
  }
  function assStrokes(r, y) {
    var t = -1; r.teams.forEach(function (tm, i) { if (tm.indexOf(y) >= 0) t = i; }); if (t < 0 || r.gross || r.done) return '';
    var si = r.seg, hc = r.hc[t];
    if (si < 2) { var h = si === 0 ? hc.alt : hc.scr; return tile('tee', 'Strokes this six', String(h.h6), (si === 0 ? 'Alt shot' : 'Scramble') + ' team hcp ' + h.h18 + ' \u00b7 a third each six'); }
    return tile('tee', 'Strokes this six', hc.sha.map(function (x) { return e(x.p) + ' ' + x.h6; }).join(' \u00b7 '), 'Shamble ' + Math.round(r.sha * 100) + '% \u00b7 a third each six');
  }
  function nightCfg(d) { return d && d.roundType === 'Casual' && d.night ? d.night : null; }
  function potOf(d, k) { var c = nightCfg(d); if (c) return Number((c.pots || {})[k]) || 0; if (k === 'lputt' || k === 'hputt' || k === 'skins' || k === 'wolf') return 0; return d.roundType === 'Casual' ? 0 : BUYIN; }   // Dec 7: low/high putts side bets are casual-night only (league nights have the $1 putting pot)
  function funOf(d, k) { return !!(window.betsFun && betsFun(nightCfg(d), k)); }   // Dec 25: on tonight with no money on it
  function teamOnly(d) { var c = nightCfg(d); return !!(c && c.fmt && c.fmt !== 'own'); }
  function upBy(v) { return Math.abs(v) < 0.005 ? 'even' : (v > 0 ? '+' : '−') + money(Math.abs(v)); }   // Dec 27 (Ty): what he's up after his own stake, like the bar TV
  function money(v) { return '$' + (Math.round(v * 100) % 100 ? v.toFixed(2) : String(Math.round(v))); }
  function fieldOf(d, n) { return (d.field || []).filter(function (x) { return x.player === n; })[0] || {}; }
  function teamSum(d, t, k) {
    // Scramble: every partner's row holds the team's number, so take it once (teams can be different sizes).
    var c0 = nightCfg(d); if (c0 && oneBallFmt(c0.fmt)) { var f0 = (t.players || [])[0]; return f0 ? num(fieldOf(d, f0.name)[k]) : null; }
    var s = 0, ok = true; (t.players || []).forEach(function (p) { var v = num(fieldOf(d, p.name)[k]); if (v === null) ok = false; else s += v; }); return ok ? s : null; }
  // Ghost player (Dec 4): if the ghost's team wins, the drawn player gets the ghost's share on top of his own.
  function ghostShare(d, tr, y) {
    var g = window.ghostOf ? ghostOf(d) : null; if (!g || g.name !== y || !tr) return 0;   // Dec 7: league nights too
    var gt = tr.winners.filter(function (t) { return (t.players || []).some(function (p) { return p.ghost; }); })[0]; return gt ? tr.each(gt) : 0;
  }
  // Dec 7 (Ty): a ghost still to be spun for = no team winner yet (his team has no score until the wheel lands).
  function ghostPending(d) { var g = window.ghostOf ? ghostOf(d) : null; return !!(g && g.when === 'end' && !g.name); }
  function teamResult(d) {
    var td = d.teamDetail, teams = (td && td.teams) || []; if (!teams.length || !window.tdOrder) return null;
    if (ghostPending(d) || td.run) return null;   // Dec 24: a 3 Man Vegas number still building has a leader, not a winner
    var r = tdOrder(td).rank, top = teams.filter(function (t) { return r[t.name] && r[t.name].place === 1; });
    if (!top.length) return null;
    // Ty, Nov 24: everyone on Tonight pays $5 once, even if the numbers put someone on two teams.
    var pot = potOf(d, 'team') * (d.cards || []).length, how = '', vals = {};
    var cfg = nightCfg(d), tbs = [['net', 'combined net'], ['putts', 'combined putts']];
    if (cfg) tbs = (cfg.tie && cfg.tie.team === 'split' ? [] : (cfg.tb || [])).filter(function (x) { return x === 'putts' || (x === 'net' && !oneBallFmt(cfg.fmt)); }).map(function (x) { return x === 'putts' ? ['putts', 'team putts'] : ['net', 'team net']; });
    tbs.forEach(function (k) {
      if (top.length < 2) return;
      var v = top.map(function (t) { return teamSum(d, t, k[0]); });
      if (v.some(function (x) { return x === null; })) return;
      var best = Math.min.apply(null, v); vals = { label: k[1], list: top.map(function (t, i) { return { t: t, v: v[i] }; }) };
      top = top.filter(function (t, i) { return v[i] === best; }); how = k[1];
    });
    // Dec 24: tied teams split the pot evenly, then each splits its part by its own size (a three can tie a two).
    var each = function (t) { return pot / top.length / Math.max(1, (t.players || []).length); };
    return { winners: top, how: how, vals: vals, pot: pot, share: top.length ? each(top[0]) : 0, each: each, even: top.every(function (t) { return each(t) === each(top[0]); }), tiedTop: Object.keys(r).filter(function (n) { return r[n].place === 1; }).length };
  }
  // Dec 27 (Ty): the Team tab says who won once everybody's done: { names, by, up, split }. null = still on, or no winner yet.
  window.teamWon = function (d) {
    if (!d || !(allFin(d) || d.posted) || ghostPending(d)) return null;
    if (window.spanBets && spanBets(d).team) return null;   // Dec 27: a bet on part of the round isn't won over all 18; its own card says who won
    var tr = teamResult(d); if (!tr || !tr.winners.length) return null;
    var rk = tdOrder(d.teamDetail).rank[tr.winners[0].name], amt = potOf(d, 'team'), sk = /^Team Skins/.test(d.teamDetail.game), pt = d.teamDetail.game === 'Low Ball/Low Total';
    return { names: tr.winners.map(function (t) { return teamNames(t, d); }).join(' / '), split: tr.winners.length > 1,
      by: tr.how && tr.winners.length === 1 ? 'on the ' + tr.how + ' tiebreak' : tr.winners.length === 1 && rk && rk.lead ? 'by ' + tdPts(rk.lead) + (sk ? ' skin' : pt ? ' point' : '') + ((sk || pt) && Number(rk.lead) !== 1 ? 's' : '') : '',
      up: amt > 0 ? (tr.even ? upBy(tr.share - amt) + ' each' : 'splitting ' + money(tr.pot)) : '' };
  };
  function teamNames(t, d) { return triFirst(t, d) ? teamName(t, d) : (t.players || []).map(function (p) { return (p.ghost ? '\ud83d\udc7b ' : '') + p.name; }).join(' & '); }

  // Season tile (Nov 24): your place and points in the regular-season standings (d.standings), gap to the leader / next.
  function seasonTile(d, y) {
    var st = (d.standings || []).filter(function (x) { return num(x.pts) !== null; });
    var me = st.filter(function (x) { return x.player === y; })[0]; if (!me || d.roundType === 'Casual') return '';
    var mp = num(me.pts), above = st.filter(function (x) { return num(x.pts) > mp; }), tie = st.filter(function (x) { return num(x.pts) === mp; }).length > 1;
    var p = (tie ? 'T' : '') + (above.length + 1), top = num(st[0].pts);
    var sub;
    if (!above.length) { var second = st.filter(function (x) { return num(x.pts) < mp; })[0]; sub = tie ? 'Tied for the lead' : second ? 'Leading by ' + (mp - num(second.pts)) : 'Leading'; }
    else { var nx = above[above.length - 1]; sub = (num(nx.pts) - mp) + ' back of ' + e(nx.player) + (num(nx.pts) !== top ? ' · ' + (top - mp) + ' off the lead' : ''); }
    return tile('season', 'Season', ord(p) + ' · ' + mp + ' pts', sub + (me.wtl ? ' · ' + e(me.wtl) : ''), p === '1' ? 'win' : '');
  }

  // Putting pot for the night the card is about.
  function potTile(d, next) {
    var pc = d.putts; if (!pc || pc.carry === undefined) return '';
    var mode = pc.mode, carry = pc.carry, exact = null;
    if (!next) { if (pc.tonight) exact = pc.pot; }
    else if (pc.tonight && (d.field || []).length) {           // Tonight still shows the last night: the next one flips
      carry = pc.result ? (pc.result.tie ? pc.pot : 0) : pc.pot;
      mode = pc.mode === 'High' ? 'Low' : 'High';
    }
    var big = exact !== null ? '$<span data-fxnum="pot2" data-v="' + exact + '">' + exact + '</span>' : (carry ? '$' + carry + ' + $1 each' : '$1 each');
    return tile('pot', 'Putting pot', big, (mode === 'High' ? 'HIGH' : 'LOW') + ' putts wins', 'win');
  }

  function nextTiles(d, y) {
    var T = d.teeTimes, out = [];
    if (y) {
      var opps = (T.pairs || []).filter(function (p) { return p[0] === y || p[1] === y; }).map(function (p) { return p[0] === y ? p[1] : p[0]; });
      if (!opps.length) out.push(tile('match', 'Your match', 'Bye this week', 'No match scheduled'));
      else {
        var mine = ch(T, y);
        var strokes = opps.map(function (o) {
          var oc = ch(T, o); if (mine === null || oc === null) return '';
          var n = oc - mine; return n > 0 ? e(o) + ' gets ' + n : n < 0 ? 'You get ' + (-n) + (opps.length > 1 ? ' from ' + e(o) : '') : 'Even' + (opps.length > 1 ? ' with ' + e(o) : ', no strokes');
        }).filter(Boolean).join(' · ');
        out.push(tile('match', 'Your match', 'vs ' + opps.map(e).join(' &amp; '), strokes));
      }
      var me = (T.players || []).filter(function (p) { return p.name === y; })[0], c = T.confirmed, tees = teeName(T, y), teesTxt = tees ? e(tees) + ' tees' : '';
      var grp = c ? ((c.early || []).indexOf(y) >= 0 ? 'Early' : (c.late || []).indexOf(y) >= 0 ? 'Late' : '') : '';
      if (grp) out.push(tile('tee', 'Tee time', grp + ' · ' + e((T.times || {})[grp] || ''), teesTxt));
      else if (me && me.choice) out.push(tile('tee', 'Tee time', e(me.choice), (c ? 'Groups are set' : 'Not confirmed yet') + (teesTxt ? ' · ' + teesTxt : '')));
      else if ((T.times || {}).none) out.push(tile('tee', 'Tee time', 'No sign-up', 'Golf starts around ' + e(T.times.Early) + (teesTxt ? ' · ' + teesTxt : '')));   // Dec 24: Prom
      else if (T.state === 'before') out.push(tile('tee', 'Tee time', 'Not open yet', 'Sign-up opens ' + e(T.opens || 'Wednesday')));
      else if (!opps.length && T.state === 'open' && window.teeSpotInfo && (function (I) {   // Dec 6: open spots for bye players
        if (!I) return false;
        if (I.myQ && !I.myQ.added) { out.push(tile('tee', 'Tee time', I.open.length ? 'In line · #' + I.pos : 'No open spots', I.open.length ? 'Waiting for Ty' : 'Still #' + I.pos + ' in line', I.open.length ? 'amb' : '')); return true; }
        if (I.open.length) { out.push(tile('tee', 'Tee time', I.open.length + (I.open.length === 1 ? ' spot open' : ' spots open'), 'Tap to get in line', 'amb')); return true; }
        return false;
      })(window.teeSpotInfo(y))) {}
      // Dec 6 (Ty): a bye with no open spot has nothing to do; don't show the amber "Pick a time".
      else if (!opps.length) out.push(tile('tee', 'Tee time', 'Not needed', 'No open spots right now'));
      else out.push(tile('tee', 'Tee time', 'Pick a time', T.closes ? 'Closes ' + e(T.closes) : '', 'amb'));
    }
    out.push(teamTbd(d));
    out.push(potTile(d, true));
    return out;
  }

  // Dec 27 (Ty): two matches or more on one night: all of them, a line each.
  function matchesTile(d, y, ms, done) {
    var up = 0, dn = 0, lv = 0, rows = ms.map(function (m) {
      var now = window.h2hNow && h2hNow(d, m), left = m.a === y, on = now && now.a !== null;
      var my = num(left ? (on ? now.a : m.ap) : (on ? now.b : m.bp)), op = num(left ? (on ? now.b : m.bp) : (on ? now.a : m.ap)), of = now ? (left ? now.bf : now.af) : null, opp = left ? m.b : m.a;
      if (now && !on) { my = null; if (of === null) op = null; }
      if (my !== null && op !== null) { if (my > op) up++; else if (my < op) dn++; else lv++; }
      return '<span class="tn-m">' + (my === null || op === null ? '' : '<b>' + my + '–' + op + '</b> ') + 'v ' + e(opp) + (of !== null ? ' (posted ' + of + ')' : '') + '</span>';
    });
    var n = up + dn + lv, big = !n ? ms.length + ' matches' : done ? [up ? 'Won ' + up : '', dn ? 'lost ' + dn : '', lv ? 'halved ' + lv : ''].filter(Boolean).join(', ') : [up ? 'Up in ' + up : '', dn ? 'down in ' + dn : '', lv ? 'level in ' + lv : ''].filter(Boolean).join(', ');
    return tile('match', 'Your matches', big.charAt(0).toUpperCase() + big.slice(1), rows.join(''), up > dn ? 'win' : done && dn > up ? 'loss' : '');
  }
  function liveTiles(d, y, done) {
    var out = [], T = d.teeTimes, scoreT = '', teeT = '';
    if (y) {
      var ms = (d.matches || []).filter(function (x) { return x.a === y || x.b === y; }), own = ms.filter(function (x) { return !(x.oneWay && x.b === y); });
      if (own.length) ms = own;   // Dec 27: a one-way match counts for the other man only, so his own come first
      var m = ms[0];
      if (ms.length > 1) out.push(matchesTile(d, y, ms, done));
      else if (m) {
        // Dec 23: same holes for both men, like the match card, so the two never disagree.
        var now = window.h2hNow && h2hNow(d, m), same = now && now.a !== null ? now : { a: m.ap, b: m.bp };
        var left = m.a === y, my = num(left ? same.a : same.b), op = num(left ? same.b : same.a), opp = left ? m.b : m.a, thru = left ? m.aThru : m.bThru;
        var where = thru ? (thru === 'F' ? 'Finished' : e(thru)) : 'Not started';
        var lead = my === null || op === null ? '' : my > op ? 'You lead by ' + (my - op) : my < op ? e(opp) + ' leads by ' + (op - my) : 'Level';
        if (done && my !== null && op !== null) out.push(tile('match', 'Your match', (my > op ? 'Won ' : my < op ? 'Lost ' : 'Halved ') + my + ' – ' + op, 'vs ' + e(opp), my > op ? 'win' : my < op ? 'loss' : ''));
        else out.push(tile('match', 'Your match', (my === null ? '–' : my) + ' – ' + (op === null ? '–' : op) + ' vs ' + e(opp), where + (lead ? ' · ' + lead : ''), my !== null && op !== null && my > op ? 'win' : ''));
      } else if (d.roundType === 'Casual') {
        // Dec 4: no matches on a casual night, so this spot shows what's being played for instead. Dec 23: unless head-to-heads are on.
        var bt0 = betsTile(d, y, done); if (bt0) out.push(bt0);
        var cntB = function (k) { return window.betsCount && nightCfg(d) ? betsCount(nightCfg(d), k) : 1; };
        var pT = potOf(d, 'team') * (d.cards || []).length * (sixOn(d) ? 3 : cntB('team')), pL = teamOnly(d) ? 0 : potOf(d, 'low') * (d.cards || []).length * cntB('low'), pK = teamOnly(d) ? 0 : potOf(d, 'skins') * (d.cards || []).length * cntB('skins'), pW = potOf(d, 'wolf') * (d.cards || []).length, pS = (potOf(d, 'lputt') * cntB('lputt') + potOf(d, 'hputt') * cntB('hputt')) * (d.cards || []).length;
        if (bt0 && done) {} else if (pT || pL || pK || pS || pW) out.push(tile('team', 'Playing for', money(pT + pL + pK + pS + pW), money((pT + pL + pK + pS + pW) / ((d.cards || []).length || 1)) + ' a man: ' + [pT ? (sixOn(d) ? 'sixes ' + money(potOf(d, 'team') * 3) : 'team ' + money(potOf(d, 'team') * cntB('team'))) : '', pL ? 'low net ' + money(potOf(d, 'low') * cntB('low')) : '', pK ? 'skins ' + money(potOf(d, 'skins') * cntB('skins')) : '', pW ? 'wolf ' + money(potOf(d, 'wolf')) : '', pS ? 'putts ' + money(potOf(d, 'lputt') * cntB('lputt') + potOf(d, 'hputt') * cntB('hputt')) : ''].filter(Boolean).join(', ') + (!done && Number(((nightCfg(d) || {}).h2h || {}).amt) ? ' · plus ' + betsMine(d, y) : ''), ''));   // Dec 27: say the matches come on top
        else if (!bt0 && ['team', 'low', 'skins', 'wolf', 'lputt', 'hputt'].some(function (k) { return funOf(d, k); })) out.push(tile('team', 'Playing for', 'Just for fun', 'No money tonight'));
        else if (!bt0) out.push(tile('match', 'Your match', 'Casual round', ''));
      } else out.push(tile('match', 'Your match', 'No match tonight', ''));
      // Nov 24: your round so far, to par the Tour way (gross and net). Posted nights use the posted totals.
      var mc = (d.cards || []).filter(function (x) { return x.name === y; })[0], fr = (d.field || []).filter(function (x) { return x.player === y; })[0];
      if (mc && window.tpCard) {
        var q = tpCard(mc), fin = q.holes > 0 && q.played >= q.holes;
        if (q.played) {
          var gt = fr && num(fr.gross) !== null ? num(fr.gross) : q.sg, nt = fr && num(fr.net) !== null ? num(fr.net) : null;
          var nd = (d.posted || fin) && nt !== null ? nt - q.pg : (q.nn ? q.sn - q.pn : null);
          if ((nightCfg(d) || {}).fmt === 'ass' || (nightCfg(d) || {}).fmt === 'mix') nd = null;   // Dec 5: ASS nets are worked out per six (ass.js), not the sheet's
          if (window.grossNight && grossNight(d)) nd = null;   // Dec 28: no strokes, so net says the same thing twice
          var big = tpHtml(gt - q.pg, gt, fin) + ' <span class="tn-u">gross</span>' + (nd !== null ? ' · ' + tpHtml(nd, nt !== null ? nt : q.sn, fin) + ' <span class="tn-u">net</span>' : '');
          scoreT = tile('score', oneBallFmt((nightCfg(d) || {}).fmt) ? 'Team score' : 'Your score', big, fin ? 'Finished' : q.played ? 'Thru ' + q.played : 'Not started');
        }
      }
      var c = T && T.confirmed, grp = c ? ((c.early || []).indexOf(y) >= 0 ? 'Early' : (c.late || []).indexOf(y) >= 0 ? 'Late' : '') : '';
      var card = (d.cards || []).filter(function (x) { return x.name === y; })[0], tees = card && card.tees ? e(card.tees) + ' tees' : '';
      if (grp) teeT = tile('tee', 'Tee time', grp + ' · ' + e((T.times || {})[grp] || ''), tees);
      else if (tees) teeT = tile('tee', 'Tees', tees, window.grossNight && grossNight(d) ? 'No strokes tonight' : card.hcp !== undefined && card.hcp !== '' ? (oneBallFmt((nightCfg(d) || {}).fmt) ? 'Team handicap ' : 'Course handicap ') + e(card.hcp) : '');
    }
    var td = d.teamDetail, teams = (td && td.teams) || [];
    var sx = window.sixCalc ? sixCalc(d) : null, ar = window.assCalc ? assCalc(d) : null, spB = window.spanBets ? spanBets(d) : {}, mxB = window.mixNight ? mixNight(d) : null;
    if (mxB) out.push(mixTile(mxB, y, done));
    else if (spB.team) out.push(spanTile(spB.team, y, done, 'team', 'Team game'));
    else if (sx) out.push(sixTile(sx, y, done));
    else if (ar) { out.push(assTile(ar, y, done)); var ast = assStrokes(ar, y); if (ast) teeT = ast; }
    else if (nightCfg(d) && nightCfg(d).sides === 'none') {}   // Dec 23: set up with no team game, so nothing to determine
    else if (!teams.length || !(d.teams || []).length) out.push(teamTbd(d));
    else {
      var mine = y ? teams.filter(function (t) { return (t.players || []).some(function (p) { return p.name === y && !p.ghost; }); })[0] : null;
      var game = e(((td.scoring ? td.scoring + ' ' : '') + (td.game === 'Min' ? 'best ball' : (td.game || ''))).trim());
      if (oneBallFmt((nightCfg(d) || {}).fmt)) game = (nightCfg(d).hcp === 'gross' ? 'Gross' : 'Net') + ({ alt: ' alt shot', tri: ' triples' }[(nightCfg(d) || {}).fmt] || ' scramble');   // Dec 4 (Ty): Min reads as best ball
      if (mine && window.tdOrder) {
        var r = tdOrder(td).rank[mine.name], gap = r && window.tdGapText ? tdGapText(r) : '';
        var mates = mine.players.filter(function (p) { return p.name !== y || p.ghost; }).map(function (p) { return (p.ghost ? '\ud83d\udc7b ' : '') + p.name; });
        var tr = done && potOf(d, 'team') > 0 ? teamResult(d) : null;
        // Dec 7 (Ty): on the ghost's team before the spin there's no team total (Vegas needs two scores), so no place.
        // Show the ghost and the best / worst case from the board's ghost card instead of a dash.
        var gq = window.ghostOf ? ghostOf(d) : null;
        if (gq && gq.when === 'end' && !gq.name && teams[gq.team] === mine) {
          var go = window.ghostOdds ? ghostOdds(d) : null, gok = go && go.list ? go.list.filter(function (x) { return x.total !== null && x.total !== undefined; }) : [];
          var gpl = function (x) { var n = Number(x.place) || 1; return (x.result === 'tie' ? 'T' : '') + (n === 1 ? '1st' : n === 2 ? '2nd' : n === 3 ? '3rd' : n + 'th'); };
          var gsub;
          if (gok.length) { var gb = gok[0], gw = gok[gok.length - 1]; gsub = 'Best case ' + gpl(gb) + ' (' + e(gb.name) + ') · worst ' + gpl(gw) + ' (' + e(gw.name) + ')'; }
          else gsub = 'Spun for after the round · ' + game;
          out.push(tile('team', 'Team game', done ? 'Waiting on the \ud83d\udc7b spin' : 'With \ud83d\udc7b ?', gsub, gok.length && gok[0].result === 'win' && done ? 'win' : ''));
        } else
        if (tr) {
          var iWon = tr.winners.indexOf(mine) >= 0, tbNote = tr.how ? 'Won on ' + tr.how + ' tiebreak' : '', gs = ghostShare(d, tr, y);
          if (gs) tbNote = (tbNote ? tbNote + ' · ' : '') + '+' + money(gs) + ' as the \ud83d\udc7b ghost';
          if (iWon) out.push(tile('team', 'Team game', '1st · ' + upBy(tr.each(mine) + gs - potOf(d, 'team')), (tbNote ? tbNote + ' · ' : '') + (mates.length ? 'With ' + mates.map(e).join(', ') : game) + (tr.winners.length > 1 ? ' · split' : ''), 'win'));
          else {
            var lostTb = r && r.place === 1 && tr.how;
            out.push(tile('team', 'Team game', lostTb ? 'T1 · lost tiebreak' : (r ? e(tdPlaceText(r)) : '–') + ' of ' + teams.length,
              gs ? 'But you won ' + money(gs) + ' as the \ud83d\udc7b ghost for ' + e(teamNames(tr.winners.filter(function (t) { return (t.players || []).some(function (p) { return p.ghost; }); })[0])) :
              tr.winners.map(function (t) { return e(teamNames(t, d)); }).join(' / ') + (tr.even ? ' won, ' + upBy(tr.share - potOf(d, 'team')) + ' each' : ' split ' + money(tr.pot)) + (tr.how ? ' (' + tr.how + ' tiebreak)' : ''), gs ? 'win' : lostTb ? 'loss' : ''));
          }
        } else if (!done && window.tdSkinsState && tdSkinsState(td) && tdSkinsState(td).next) {
          // Dec 4 (Ty): Team Skins during the round: the hole being decided and what it's worth, then your team's skins.
          var sk = tdSkinsState(td), mySk = Number(mine.total) || 0;
          out.push(tile('team', 'Team skins', 'Hole ' + e(sk.next.hole) + ' · <span class="' + (sk.worth > 1 ? 'tn-hot' : '') + '">' + sk.worth + ' skin' + (sk.worth === 1 ? '' : 's') + '</span>',
            'Your team ' + mySk + ' skin' + (mySk === 1 ? '' : 's') + (r ? ', ' + e(tdPlaceText(r)) : '') + (sk.carry ? ' · ' + sk.carry + ' riding' : '') + ' · ' + sk.left + ' left', r && r.place === 1 && !r.tied ? 'win' : ''));
        } else if (!done && window.tdMoneyNow && (tdMoneyNow(td, mine, y) || tdMoneyNow(td, mine))) {
          // Dec 15 (Ty): Money Ball during the round: who on your team has it on the hole you're playing, then your place.
          var mb = tdMoneyNow(td, mine, y) || tdMoneyNow(td, mine), mbMe = mb.name === y && !mb.p.ghost;
          out.push(tile('team', 'Money ball · hole ' + e(mb.hole), mbMe ? '<span class="tn-hot">You have it</span>' : (mb.p.ghost ? '\ud83d\udc7b ' : '') + e(mb.name) + ' has it',
            (r ? e(tdPlaceText(r)) + (gap ? ' · ' + e(gap) : '') + ' · ' : '') + (mates.length ? 'With ' + mates.map(e).join(', ') : game), r && r.place === 1 && !r.tied ? 'win' : ''));
        } else
        out.push(tile('team', 'Team game', (r ? e(tdPlaceText(r)) : '–') + (gap && !done ? ' · ' + e(gap) : done ? ' of ' + teams.length : ''), (done && ghostPending(d) ? 'Waiting on the \ud83d\udc7b spin · ' : '') + (mates.length ? 'With ' + mates.map(e).join(', ') + ' · ' : '') + game, r && r.place === 1 && !(done && ghostPending(d)) ? 'win' : ''));
      } else out.push(tile('team', 'Team game', game || 'Team game', teams.length + ' teams'));
    }
    // Nov 24 (Ty): match, team, BBB (or your score), putting pot, low net, then your score / tee time to fill the grid.
    var bb = bbbTile(y, done, d);
    out.push(bb || scoreT);
    if (d.roundType !== 'Casual') out.push(potLive(d, y, done));   // Nov 25 (Ty): casual rounds aren't part of the putting pot
    if (spB.low) out.push(spanTile(spB.low, y, done, 'net', 'Low net')); else if (!teamOnly(d) && !(nightCfg(d) && nightCfg(d).h2h && !potOf(d, 'low') && !funOf(d, 'low'))) out.push(netTile(d, y, done));   // Dec 4: Scramble / Shamble / Alt Shot nights are team only
    var skB = window.skinsNight ? skinsNight(d) : null; if (skB) out.push(skinsTile(skB, y)); var wfB = window.wolfNight ? wolfNight(d) : null; if (wfB) out.push(wolfTile(wfB, y, tile));
    if (d.roundType === 'Casual') ['lputt', 'hputt'].forEach(function (k) { out.push(spB[k] ? spanTile(spB[k], y, done, 'pot', k === 'hputt' ? 'High putts' : 'Low putts') : sideTile(d, y, done, k)); });
    out.push(bb ? scoreT : (done ? '' : teeT) || '');
    if (!done && !y) out.push(teeT);
    if (y && done) out.push(nightTile(d, y));   // Dec 4: one total for the night's money
    if (y) out.push(seasonTile(d, y));
    return out;
  }

  // Dec 26 (Ty): the pairs board (duo.js) has the score, the bets and the money itself. The rest of the tiles open with a tap on the score,
  // and each putts pot is one line. Tiles that would lead to a page that night doesn't have are just text there.
  window.duoTiles = function (d) {
    var y = user(); return liveTiles(d, y, allFin(d) || !!d.posted).filter(Boolean).filter(function (t) { return !/data-tn="(team|night)"/.test(t) || />Playing for</.test(t); }).map(function (t) {
      return /data-tn="(score|pot|net|team)"/.test(t) ? t.replace(/^<button type="button"/, '<div').replace(/ data-tn="\w+"/, '').replace(/<\/button>$/, '</div>') : t; }).join('');
  };
  window.duoPutts = function (d) {
    var y = user(), fin = allFin(d) || !!d.posted;
    return ['lputt', 'hputt'].map(function (k) {
      var r = sideResult(d, k); if (!r || !r.pot) return '';
      var over = fin && r.win.length, L = over ? r.win : r.lead, v = over ? r.best : r.leadV, i = L.some(function (u) { return u.who.indexOf(y) >= 0; }), n = L.map(function (u) { return u.label; }), t;
      if (!L.length) t = r.out ? 'Shows after the first hole' : 'Nobody has putted yet';
      else if (n.length > 2) t = n.length + ' tied with ' + v + (over ? ', they split it' : '');
      else if (n.length === 1) t = (i && L[0].who.length === 1 ? 'You' + (over ? ' won it' : ' lead') : e(n[0]) + (over ? ' won it' : L[0].who.length > 1 ? ' lead' : ' leads')) + ' with ' + v;
      else { if (i && L.every(function (u) { return u.who.length === 1; })) n = ['You'].concat(n.filter(function (x) { return x !== y; })); t = n.map(e).join(' and ') + (over ? ' split it with ' : ' lead with ') + v; }
      return '<div class="dq-l"><span>' + (r.hi ? 'High' : 'Low') + ' putts, ' + money(r.pot) + ' pot</span><b class="' + (over && i ? 'up' : '') + '">' + t + '</b></div>';
    }).join('');
  };

  window.renderTonightCard = function (d) {
    var box = document.getElementById('tncard');
    if (!box) return;
    if (!d) { box.innerHTML = ''; return; }
    var y = user(), live = d.live !== false, T = d.teeTimes;
    // After the night (Nov 24): your results stay up until the next night's sign-up opens; also once everyone is done tonight.
    var had = (d.field || []).length > 0, after = had && (live ? allFin(d) : !(T && T.night && T.state && T.state !== 'before'));
    var next = !live && !after && T && T.night;
    if (!live && !next && !after) { box.innerHTML = ''; return; }
    var kicker = after ? 'Your night · final' : live ? (had && lateOut(d) ? 'Tonight · late group out' : 'Tonight') : (T.casual ? 'Next round' : 'Next league night');
    var title = live || after ? e(d.title || '') : e(String(T.label || '').replace(/^(\w{3})\w*day,/, '$1')) + (T.course ? ' · ' + e(T.course) + (T.tees && nineName(T.tees.nine) ? ', ' + e(nineName(T.tees.nine)) : '') : '');
    var tiles = (live || after ? liveTiles(d, y, after) : nextTiles(d, y)).filter(Boolean);
    if (!y) tiles.unshift(tile('signin', 'Your night', 'Sign in', 'to see your match and tee time', 'amb'));
    var open = isOpen();
    box.innerHTML = '<div class="card tn' + (open ? ' open' : '') + (after ? ' tn-after' : '') + '"><button type="button" class="tn-h" data-tn="toggle" aria-expanded="' + open + '"><span class="tn-hh"><span class="tn-kick">' + (live && !after ? '<span class="tn-live" aria-hidden="true"></span>' : '') + kicker + '</span><span class="tn-title">' + title + '</span></span><span class="tn-chev" aria-hidden="true">›</span></button>' +
      '<div class="tn-g">' + tiles.join('') + '</div></div>';
  };

  // Nov 24 (Ty): tapping a tile (or opening the Garbage page) folds the card away so the page it leads to is in view.
  // Not saved: the card is open again next time the app opens; tapping its header opens it right away.
  // Dec 30 (Ty): folded on Settle up, so the payments are in view; open again on the other pages. A tap on its header opens it there too.
  var autoClosed = false, onSettle = false;
  window.tnTab = function (tab) {
    onSettle = tab === 'settle'; var c = document.querySelector('#tncard .tn'); if (!c) return; var on = isOpen();
    c.classList.toggle('open', on); var h = c.querySelector('[data-tn="toggle"]'); if (h) h.setAttribute('aria-expanded', on);
  };
  function isOpen() { return st('tnOpen') !== '0' && !autoClosed && !onSettle; }
  window.tnAutoClose = function () {
    autoClosed = true; var c = document.querySelector('#tncard .tn'); if (!c) return;
    c.classList.remove('open'); var h = c.querySelector('[data-tn="toggle"]'); if (h) h.setAttribute('aria-expanded', 'false');
  };
  document.addEventListener('click', function (ev) {
    var b = ev.target.closest && ev.target.closest('[data-tn]'); if (!b) return;
    var k = b.getAttribute('data-tn');
    if (k === 'toggle') { var c = b.closest('.tn'), on = !c.classList.contains('open'); autoClosed = false; if (onSettle) onSettle = false; else st('tnOpen', on ? '1' : '0'); c.classList.toggle('open', on); b.setAttribute('aria-expanded', on); return; }
    if (k === 'signin') { if (window.RL && RL.signIn) RL.signIn(); return; }
    window.tnAutoClose();
    if (k === 'bbb') { if (window.showTab) showTab('bbb'); if (window.renderBbb) renderBbb(); window.scrollTo(0, 0); return; }
    // Nov 25: tapping the team tile before teams exist opens the Team tab with the game's rules showing.
    var dd = window.data || {};
    if (k === 'team' && !(dd.teams || []).length && (dd.teamGame || {}).game) {
      if (window.showTab) showTab('teams');
      if (!window.rulesOpen) { var rb = document.getElementById('grulesbtn'); if (rb) rb.click(); }
      // The game card is the top of the Team tab: jump to the top once the tab and the Tonight card have settled
      // (scrolling to the card straight away landed at the bottom on phones).
      window.scrollTo(0, 0); setTimeout(function () { window.scrollTo(0, 0); }, 60); setTimeout(function () { window.scrollTo(0, 0); }, 350);
      return;
    }
    var tab = { match: 'tonight', team: 'teams', pot: 'field', tee: 'schedule', score: 'field', net: 'field', skins: 'field', wolf: 'field', season: 'standings', night: window.settleOn && settleOn(dd) ? 'settle' : 'earnings' }[k];
    if (tab && window.showTab) { showTab(tab); if (k !== 'tee' && k !== 'season' && k !== 'night') { var el = document.querySelector(k === 'match' ? '.match.mine, .hv.mine' : k === 'skins' ? '#skins' : k === 'wolf' ? '#wolf' : k === 'pot' || k === 'net' || k === 'score' ? '#fieldcard' : '#teamlist'); if (el && el.scrollIntoView) try { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (x) {} } else window.scrollTo(0, 0); }
  });
})();
