// ===================================================================
// Garbage side game (Bingo Bango Bongo), server side. Added Nov 25, 2026. See claude/bbb-side-game.md.
// Three points a hole among the players the admin picked for tonight:
//   FO  Furthest Out   first on the green from the furthest distance (yards to the pin where that shot was hit).
//                      Par 3: everyone on from the tee counts the same; closest wins. Nobody on from the tee (Ty, Nov 25):
//                      the point pushes to the next par 3; none left at the end of the night: every pushed point goes to
//                      the longest Furthest Out shot of the whole round.
//                      The shot onto the green can't be a mulligan replay. Penalty strokes don't matter.
//   CTP Closest to Pin closest once on the green, with a shot played from off the green. A chip-in is 0.
//   Ties (Ty, Nov 28): a tie that's still a tie after the tiebreaks splits the point between the tied players (hole fields
//   foT / ctT / lpT list them, fo / ct / lp stay ''; pts can be fractions like 0.5). Pushed par-3 points split the same way.
//   LP  Longest Putt   fewest putts; the longest first putt breaks ties. A chip-in takes CTP and LP.
//   A tie that the tiebreaks can't split: the tied players split the point (was: nobody got it, until Nov 28).
// Worked out from the GSPro Log "Shots" column (R): [startLie, startYd, endLie, endYd, penaltyStrokes(, replay)]
//   lies T F R S G X, H = holed (end only); yards to the pin; mulligans already left out.
//   Element 6 (1 = this stroke was a mulligan replay) comes with a later agent update. Until then a player with
//   mulligans on the hole can't take FO on it (flagged "mull" so the admin can set it by hand).
// A hole counts once every Garbage player has a GSPro row with shots for it, or the admin set its winners by hand.
// Money: $1 a player; the leader at the end of the night takes the pot; a tie carries the pot to the next Garbage night.
// Settings: Script Property GARB_CFG = { night, on, players, over: { hole: { fo, ct, lp } }, carry, closed, rev }.
// History: "Garbage Log" tab, one row per night (key yyyy-MM-dd), rewritten whenever the night's result changes.
// Wiring (all in Web.gs):
//   apiGet_:      else if (p.api === 'garbage') out = apiGarbGet_(p);
//   doPost:       if (isAction && b.action === 'garbage') return ...apiGarb_(b)...;  and 'garbage' in the no-bust list
//   getBoardData: try { d.garbage = garbBrief_(); } catch (x) { console.error(x); }
// ===================================================================
var GARB_KEY_ = 'GARB_CFG', GARB_NB_KEY_ = 'GARB_BONUS', GARB_LOG_ = 'Garbage Log', GARB_BUY_ = 1, GARB_EXCL_ = /^jeff( holl)?$/i;
var GARB_HEAD_ = ['Night', 'Label', 'Players', 'Carry in', 'Pot', 'Status', 'Result', 'Winner', 'Points', 'State (JSON)', 'Saved'];

function garbCfg_() {
  var raw = apiProps_().getProperty(GARB_KEY_);
  try { return raw ? JSON.parse(raw) : null; } catch (e) { return null; }
}
function garbNum_(v) { return v === '' || v === null || v === undefined || isNaN(Number(v)) ? null : Number(v); }
function garbFt_(yd) { var ft = yd * 3; return ft < 10 ? (Math.round(ft * 10) / 10) + ' ft' : Math.round(ft) + ' ft'; }

/** One hole. rows: { player: { par, putts, mull, shots } }. Returns winners, display distances and notes. */
function garbHole_(players, rows, over) {
  var par = 0, P = [];
  players.forEach(function (p) {
    var r = rows[p]; if (!r) return;
    if (!par && r.par) par = Number(r.par) || 0;
    var S = r.shots || [], gi = -1;
    for (var i = 0; i < S.length; i++) { var sl = String(S[i][0]), el = String(S[i][2]); if (sl !== 'G' && (el === 'G' || el === 'H')) { gi = i; break; } }
    if (gi < 0) return;
    var s = S[gi], chip = String(s[2]) === 'H';
    var nputt = S.filter(function (x) { return String(x[0]) === 'G'; }).length;
    var putts = chip ? 0 : (garbNum_(r.putts) !== null ? garbNum_(r.putts) : nputt);
    var replay = s.length > 5 ? Number(s[5]) === 1 : (Number(r.mull) > 0 ? null : false);   // null = can't tell yet
    P.push({ p: p, start: Number(s[1]) || 0, tee: gi === 0 && String(s[0]) === 'T', replay: replay, prox: chip ? 0 : (Number(s[3]) || 0), chip: chip, putts: putts });
  });
  var out = { par: par, fo: '', ct: '', lp: '', foD: '', ctD: '', lpD: '', tag: '', note: '', foV: null, ctV: null, lpV: null, push: false, far: null };
  function one(list, key, hi) {   // single best by key, or null on a tie / empty list
    if (!list.length) return null;
    var v = list.map(function (x) { return x[key]; }), b = hi ? Math.max.apply(null, v) : Math.min.apply(null, v);
    var w = list.filter(function (x) { return x[key] === b; });
    return w.length === 1 ? w[0] : null;
  }
  function tied(list, key, hi) {   // everyone sharing the best value, when that's more than one player (Ty, Nov 28: they split the point)
    if (list.length < 2) return [];
    var v = list.map(function (x) { return x[key]; }), b = hi ? Math.max.apply(null, v) : Math.min.apply(null, v);
    var w = list.filter(function (x) { return x[key] === b; });
    return w.length > 1 ? w : [];
  }
  function setTie(k, w, d, v) { out[k + 'T'] = w.map(function (x) { return x.p; }); out[k + 'D'] = d; out[k + 'V'] = v; }
  // Furthest Out
  var elig = P.filter(function (x) { return x.replay === false; });
  if (P.some(function (x) { return x.replay === null; })) out.note = 'mull';
  var tee = par === 3 ? elig.filter(function (x) { return x.tee; }) : [];
  var fo = par === 3 ? one(tee, 'prox', false) : one(elig, 'start', true);
  if (par === 3 && !tee.length) { out.push = true; out.foD = 'nobody on from the tee'; }
  if (fo) { out.fo = fo.p; out.foD = par === 3 ? 'on from the tee, ' + (fo.chip ? 'holed' : garbFt_(fo.prox)) : Math.round(fo.start) + ' yd'; if (par !== 3) out.foV = fo.start; }
  else { var foT = par === 3 ? tied(tee, 'prox', false) : tied(elig, 'start', true); if (foT.length) setTie('fo', foT, par === 3 ? 'on from the tee, ' + (foT[0].chip ? 'holed' : garbFt_(foT[0].prox)) : Math.round(foT[0].start) + ' yd', par === 3 ? null : foT[0].start); }
  var far = one(elig, 'start', true); if (far) out.far = { p: far.p, yd: far.start };   // this hole's longest shot onto the green (for pushed points)
  // Closest to Pin (several chip-ins: the longest one)
  var chips = P.filter(function (x) { return x.chip; });
  var ct = chips.length ? one(chips, 'start', true) : one(P, 'prox', false);
  if (ct) { out.ct = ct.p; out.ctD = ct.chip ? 'chip-in from ' + Math.round(ct.start) + ' yd' : garbFt_(ct.prox); out.ctV = ct.prox; }
  else { var ctT = chips.length ? tied(chips, 'start', true) : tied(P, 'prox', false); if (ctT.length) setTie('ct', ctT, ctT[0].chip ? 'chip-in from ' + Math.round(ctT[0].start) + ' yd' : garbFt_(ctT[0].prox), ctT[0].prox); }
  // Longest Putt
  var lp = null, lpPool = [];
  if (chips.length) { lpPool = chips; lp = one(chips, 'start', true); }
  else if (P.length) {
    var mn = Math.min.apply(null, P.map(function (x) { return x.putts; }));
    lpPool = P.filter(function (x) { return x.putts === mn; });
    lp = one(lpPool, 'prox', true);
  }
  if (lp) { out.lp = lp.p; out.lpD = lp.chip ? 'chip-in' : garbFt_(lp.prox) + ' ' + lp.putts + '-putt'; if (!lp.chip) out.lpV = lp.prox; }
  else { var lpT = chips.length ? tied(chips, 'start', true) : tied(lpPool, 'prox', true); if (lpT.length) setTie('lp', lpT, lpT[0].chip ? 'chip-in' : garbFt_(lpT[0].prox) + ' ' + lpT[0].putts + '-putt', lpT[0].chip ? null : lpT[0].prox); }
  if (ct && ct.chip && lp && lp.p === ct.p) out.tag = 'chip';
  else if (par === 3 && tee.length && fo && ct && fo.p === ct.p) out.tag = 'p3';
  // admin's hand-set winners ('-' = nobody)
  if (over) ['fo', 'ct', 'lp'].forEach(function (k) {
    if (over[k] === undefined || over[k] === '') return;
    out[k] = over[k] === '-' ? '' : String(over[k]); delete out[k + 'T']; out[k + 'D'] = 'set by hand'; out[k + 'V'] = null; out.src = 'admin'; out.tag = '';
    if (k === 'fo') out.push = false;
  });
  out.P = P;   // Dec 4: each player's facts on the hole, for the live board and Best of the night
  return out;
}

/** Whole night. holeNums: ['10','11',…]; log: GSPro Log rows for the night; cfgOver: { hole: {fo,ct,lp} }. */
function garbCompute_(players, holeNums, log, cfgOver, closed, nbCfg) {
  var by = {};
  log.forEach(function (r) {
    var h = String(r[3]), p = String(r[2]), shots = null;
    if (r.length >= 18 && r[17]) { try { shots = JSON.parse(String(r[17])); } catch (e) { shots = null; } }
    (by[h] = by[h] || {})[p] = { par: r[15], putts: r[5], mull: r[6], shots: shots };
  });
  // Points are counted in units of 1/2520 so split points (a tie splits the point, Ty Nov 28) add up exactly.
  var U = 2520, pu = {}; players.forEach(function (p) { pu[p] = { fo: 0, ct: 0, lp: 0, t: 0 }; });
  function give(names, k, n) { names = names.filter(function (q) { return pu[q]; }); if (!names.length) return; var u = Math.round(n * U / names.length); names.forEach(function (q) { pu[q][k] += u; pu[q].t += u; }); }
  var holes = [], done = 0, pushN = 0, held = false, far = null, farTie = false, farAll = [];
  // Dec 4 (live board): a hole some players have finished is scored among them and marked prov (nothing provisional counts
  // for points, the pot, the log's result or the commentary). facts = every player's shot onto the green, for the bests.
  var pv = {}, provN = 0, facts = []; players.forEach(function (p) { pv[p] = { fo: 0, ct: 0, lp: 0, t: 0 }; });
  function givePv(names, k) { names = names.filter(function (q) { return pv[q]; }); if (!names.length) return; var u = Math.round(U / names.length); names.forEach(function (q) { pv[q][k] += u; pv[q].t += u; }); }
  function keep(x, n) { (x.P || []).forEach(function (f) { facts.push({ p: f.p, n: n, par: x.par, start: f.start, tee: f.tee, replay: f.replay, prox: f.prox, chip: f.chip, putts: f.putts }); }); }
  holeNums.forEach(function (h) {
    var rows = by[h] || {}, ov = (cfgOver || {})[h];
    var have = players.filter(function (p) { return rows[p] && rows[p].shots && rows[p].shots.length; });
    var ovAll = ov && ['fo', 'ct', 'lp'].every(function (k) { return ov[k] !== undefined && ov[k] !== ''; });
    var ready = players.length >= 2 && (have.length === players.length || ovAll);
    var o = { n: Number(h) || h, par: 0, done: false };
    if (ready) {
      var x = garbHole_(have, rows, ov);
      try { keep(x, Number(h) || h); } catch (eK) {}
      o = { n: Number(h) || h, par: x.par, done: true, fo: x.fo, ct: x.ct, lp: x.lp, foD: x.foD, ctD: x.ctD, lpD: x.lpD, tag: x.tag, foV: x.foV, ctV: x.ctV, lpV: x.lpV };
      ['fo', 'ct', 'lp'].forEach(function (k) { if (x[k + 'T']) o[k + 'T'] = x[k + 'T']; });
      if (x.note) o.note = x.note; if (x.src) o.src = x.src;
      if (x.far) { if (!far || x.far.yd > far.yd) { far = { p: x.far.p, yd: x.far.yd, n: o.n }; farTie = false; farAll = [x.far.p]; } else if (x.far.yd === far.yd && farAll.indexOf(x.far.p) < 0) { farTie = true; farAll.push(x.far.p); } }
      if (x.push) { o.push = true; pushN++; }
      else if (x.par === 3 && (o.fo || o.foT) && pushN > 0 && !held) { o.foX = pushN; pushN = 0; }   // pushed par-3 points land here (split on a tie)
      ['fo', 'ct', 'lp'].forEach(function (k) { var w = o[k] ? [o[k]] : (o[k + 'T'] || []); if (w.length) give(w, k, k === 'fo' ? 1 + (o.foX || 0) : 1); });
      done++;
    } else {
      o.wait = players.filter(function (p) { return have.indexOf(p) < 0; });
      var anyRow = players.filter(function (p) { return rows[p]; });
      if (anyRow.length === players.length && have.length < players.length) o.note = 'noshots';   // entered by phone: needs a hand-set result
      if (pushN > 0) held = true;   // a hole still to come could be the next par 3: pushed points wait for it
      if (have.length && players.length >= 2 && !closed) {
        try {
          var y = garbHole_(have, rows, ov);
          keep(y, Number(h) || h);
          o.prov = true; o.par = y.par; o['in'] = have.length;
          ['fo', 'ct', 'lp'].forEach(function (k) {
            o[k] = y[k]; o[k + 'D'] = y[k + 'D']; if (y[k + 'T']) o[k + 'T'] = y[k + 'T'];
            var w = y[k] ? [y[k]] : (y[k + 'T'] || []); if (w.length) givePv(w, k);
          });
          if (y.push) o.push = true;
          provN++;
        } catch (eP) { console.error(eP); }
      }
    }
    holes.push(o);
  });
  var final = players.length >= 2 && holeNums.length > 0 && (done === holeNums.length || (!!closed && done > 0));
  var bonus = null;
  if (final && pushN > 0) {   // no par 3 left: pushed points go to the longest Furthest Out shot of the round
    if (far && !farTie && pu[far.p]) { give([far.p], 'fo', pushN); bonus = { p: far.p, n: pushN, yd: Math.round(far.yd), hole: far.n }; }
    else if (far && farTie) { give(farAll, 'fo', pushN); bonus = { p: '', tied: farAll.slice(), n: pushN, yd: Math.round(far.yd) }; }
    else bonus = { p: '', n: pushN };
    pushN = 0;
  }
  // Night bonuses (Ty, Nov 28): extra points, set by the admin, for the night's best Furthest Out (longest, par 4/5), Closest
  // to Pin (closest; a chip-in is 0) and Longest Putt (longest one-putt or better that took the point), i.e. the "Tonight's
  // bests" tiles. Worked out from hole winners (a hole set by hand has no distance, so it can't hold a best). Paid only
  // when the night is final; before that `nightBest` shows who holds each one so far. A tie for a best splits its points.
  var nb = garbNbClean_(nbCfg), nightBest = {};
  [['fo', 'foV', true], ['ct', 'ctV', false], ['lp', 'lpV', true]].forEach(function (q) {
    var k = q[0], vk = q[1], hi = q[2], best = null, who = [], at = [];
    // Dec 4 (Ty): the Furthest Out bonus is the longest shot onto the green all night on a par 4 or 5, whether or not it
    // won its hole's point. Par 3 tee shots do NOT count for the bonus: that isn't fair to the players on the shorter tees
    // (Ty first said par 3s count, then changed his mind the same afternoon). On Nov 28: Donnie, 122 yd on 13.
    if (k === 'fo') {
      var bf = []; try { bf = garbBests_(facts.filter(function (f) { return Number(f.par) >= 4; })).fo; } catch (eF) { bf = []; }
      bf.forEach(function (r) { if (best === null) best = r.v; if (r.v === best && pu[r.p]) { who.push(r.p); at.push(r.n); } });
      if (best === null || !who.length) return;
      nightBest[k] = { v: best, who: who, holes: at, pts: nb[k], paid: !!(final && nb[k] > 0) };
      if (final && nb[k] > 0) who.forEach(function (p) { var u = Math.round(nb[k] * U / who.length); pu[p].nb = (pu[p].nb || 0) + u; pu[p].t += u; });
      return;
    }
    holes.forEach(function (o) {
      if (!o.done || o[vk] === null || o[vk] === undefined) return;
      var w = o[k] ? [o[k]] : (o[k + 'T'] || []); if (!w.length) return;
      var v = Number(o[vk]);
      if (best === null || (hi ? v > best : v < best)) { best = v; who = []; at = []; }
      if (v === best) { w.forEach(function (p) { if (who.indexOf(p) < 0) who.push(p); }); at.push(o.n); }
    });
    if (best === null) return;
    nightBest[k] = { v: best, who: who, holes: at, pts: nb[k], paid: !!(final && nb[k] > 0) };
    if (final && nb[k] > 0) who.forEach(function (p) { if (pu[p]) { var u = Math.round(nb[k] * U / who.length); pu[p].nb = (pu[p].nb || 0) + u; pu[p].t += u; } });
  });
  var pts = {}, r2 = function (u) { return Math.round(u / U * 100) / 100; };
  players.forEach(function (p) { pts[p] = { fo: r2(pu[p].fo), ct: r2(pu[p].ct), lp: r2(pu[p].lp), nb: r2(pu[p].nb || 0), t: r2(pu[p].t) }; });
  var order = players.slice().sort(function (a, b) { return pu[b].t - pu[a].t || (a < b ? -1 : 1); });
  var st = { players: players, total: holeNums.length, holes: holes, pts: pts, order: order, played: done, left: final ? 0 : (holeNums.length - done) * 3 + pushN, final: final, pushed: pushN };
  if (bonus) st.bonus = bonus;
  st.nb = nb; st.nightBest = nightBest;
  try {
    if (!final && provN > 0) {
      st.prov = {}; players.forEach(function (p) { if (pv[p].t) st.prov[p] = { fo: r2(pv[p].fo), ct: r2(pv[p].ct), lp: r2(pv[p].lp), t: r2(pv[p].t) }; });
      st.provN = provN;
    } else holes.forEach(function (o) { if (o.prov) { delete o.prov; delete o.fo; delete o.ct; delete o.lp; delete o.foT; delete o.ctT; delete o.lpT; } });
    st.bests = garbBests_(facts);
  } catch (eB) { console.error(eB); }
  return st;
}
/** Best of the night (Ty, Nov 28 / Dec 4): each player's best in each category over the whole round, best first.
 *  fo  Furthest Out: his longest shot onto the green on a par 4 or 5, in yards (a mulligan replay doesn't count).
 *  ct  Closest to Pin: his closest finish with a shot from off the green (a chip-in is 0; the longer chip-in ranks first).
 *  lp  Longest Putt: his longest putt holed in one. If nobody one-putted all night: the longest first putt of a two-putt (two: true).
 *  Rows: { p, v (yards), n (hole) } plus chip / from on ct and two on lp. */
function garbBests_(facts) {
  function top(list, better) {
    var by = {}; list.forEach(function (f) { if (!by[f.p] || better(f, by[f.p])) by[f.p] = f; });
    return Object.keys(by).map(function (p) { return by[p]; }).sort(function (a, b) { return better(a, b) ? -1 : better(b, a) ? 1 : (a.p < b.p ? -1 : 1); });
  }
  // Dec 4 (Ty): par 3 tee shots don't count for Furthest Out here either (unfair to the shorter tees), so the board's
  // number one is always the night-bonus winner.
  var fo = top(facts.filter(function (f) { return f.replay === false && f.start > 0 && Number(f.par) >= 4; }), function (a, b) { return a.start > b.start; })
    .map(function (f) { return { p: f.p, v: Math.round(f.start * 10) / 10, n: f.n }; });
  var ct = top(facts, function (a, b) { return a.prox < b.prox || (a.prox === b.prox && a.chip && b.chip && a.start > b.start); })
    .map(function (f) { var o = { p: f.p, v: f.prox, n: f.n }; if (f.chip) { o.chip = true; o.from = Math.round(f.start); } return o; });
  var ones = facts.filter(function (f) { return !f.chip && f.putts === 1 && f.prox > 0; }), two = false;
  if (!ones.length) { ones = facts.filter(function (f) { return !f.chip && f.putts === 2 && f.prox > 0; }); two = true; }
  var lp = top(ones, function (a, b) { return a.prox > b.prox; }).map(function (f) { var o = { p: f.p, v: f.prox, n: f.n }; if (two) o.two = true; return o; });
  return { fo: fo, ct: ct, lp: lp };
}
/** Night bonus settings { fo, ct, lp }: whole points 0–20 each (0 = off). */
function garbNbClean_(c) {
  c = c || {}; var o = {};
  ['fo', 'ct', 'lp'].forEach(function (k) { var n = Math.round(Number(c[k]) || 0); o[k] = Math.max(0, Math.min(20, n)); });
  return o;
}
function garbNbCfg_() { var raw = apiProps_().getProperty(GARB_NB_KEY_); try { return garbNbClean_(raw ? JSON.parse(raw) : {}); } catch (e) { return garbNbClean_({}); } }

function garbLogSheet_(ss, make) {
  var sh = ss.getSheetByName(GARB_LOG_);
  if (!sh && make) { sh = ss.insertSheet(GARB_LOG_); sh.getRange('A:A').setNumberFormat('@'); sh.appendRow(GARB_HEAD_); sh.setFrozenRows(1); sh.getRange(1, 1, 1, GARB_HEAD_.length).setFontWeight('bold'); }
  return sh;
}
function garbLogRows_(ss) {
  var sh = garbLogSheet_(ss, false);
  return sh && sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, GARB_HEAD_.length).getValues() : [];
}
/** Pot carried into `key`: the pot of the latest earlier finished night, if it ended in a tie. */
function garbCarry_(rows, key) {
  var prev = rows.filter(function (r) { return String(r[0]) < key && String(r[5]) === 'Final'; }).sort(function (a, b) { return String(a[0]) < String(b[0]) ? 1 : -1; })[0];
  return prev && String(prev[6]) === 'Tie' ? Number(prev[4]) || 0 : 0;
}

/** Tonight's state (what ?api=garbage returns). */
function garbState_(ss) {
  var cfg = garbCfg_() || {}, t = ss.getSheetByName('Tonight');
  var label = agentNight_(t), dv = t.getRange('B1').getValue();
  var key = dv instanceof Date ? Utilities.formatDate(dv, ss.getSpreadsheetTimeZone(), 'yyyy-MM-dd') : label;
  var names = t.getRange('A10:A25').getDisplayValues().map(function (r) { return String(r[0]).trim(); }).filter(String);
  // Dec 7: Jeff (remote) is on the roster but starts out of the game; Ty taps him in for the night on Admin > Garbage.
  var can = names, optin = names.filter(function (n) { return GARB_EXCL_.test(n); });
  var mine = cfg.night === label;
  var players = mine && cfg.players ? can.filter(function (n) { return cfg.players.indexOf(n) >= 0; }) : can.filter(function (n) { return optin.indexOf(n) < 0; });
  var on = !!(mine && cfg.on);
  var out = { on: on, night: key, label: label, roster: can, optin: optin, excluded: [], rev: cfg.rev || 0 };
  var logRows = garbLogRows_(ss);
  out.carry = mine && garbNum_(cfg.carry) !== null ? garbNum_(cfg.carry) : garbCarry_(logRows, key);
  out.carrySet = !!(mine && garbNum_(cfg.carry) !== null);
  if (!on) { out.players = players; out.pot = players.length * GARB_BUY_ + out.carry; out.nb = garbNbCfg_(); return out; }
  var holeNums = t.getRange('E5:V5').getDisplayValues()[0].filter(String);
  var st = garbCompute_(players, holeNums, agentRows_(ss, false), cfg.over || {}, cfg.closed, garbNbCfg_());
  for (var k in st) out[k] = st[k];
  out.closed = !!cfg.closed;
  out.pot = players.length * GARB_BUY_ + out.carry;
  var top = st.order.length ? st.pts[st.order[0]].t : 0;
  out.leaders = top > 0 ? st.order.filter(function (p) { return st.pts[p].t === top; }) : [];
  return out;
}

/** Keeps the night's row on the Garbage Log in step with the state (only writes when something changed). */
function garbLogSave_(ss, st) {
  if (!st.on || !st.played) return;
  var cache = CacheService.getScriptCache();
  var res = st.final ? (st.leaders.length === 1 ? 'Win' : 'Tie') : '';
  var slim = { night: st.night, label: st.label, players: st.players, total: st.total, holes: st.holes, pts: st.pts, nb: st.nb, nightBest: st.nightBest, bests: st.bests, bonus: st.bonus, order: st.order, played: st.played, left: st.left, final: st.final, pot: st.pot, carry: st.carry, leaders: st.leaders };
  var json = JSON.stringify(slim), sig = Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, json));
  if (cache.get('garb|sig|' + st.night) === sig) return;
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(4000)) return;
  try {
    var sh = garbLogSheet_(ss, true), last = sh.getLastRow(), row = 0;
    if (last > 1) { var keys = sh.getRange(2, 1, last - 1, 1).getDisplayValues(); for (var i = 0; i < keys.length; i++) if (String(keys[i][0]) === st.night) { row = i + 2; break; } }
    var ptsTxt = st.order.map(function (p) { return p + ' ' + st.pts[p].t; }).join(', ');
    var vals = [st.night, st.label, st.players.join(', '), st.carry, st.pot, st.final ? 'Final' : 'Live', res, st.final ? st.leaders.join(', ') : '', ptsTxt, json, new Date()];
    if (row) sh.getRange(row, 1, 1, vals.length).setValues([vals]); else sh.appendRow(vals);
    cache.put('garb|sig|' + st.night, sig, 21600);
  } finally { lock.releaseLock(); }
}

function garbBrief_() {
  var cfg = garbCfg_(); if (!cfg || !cfg.on) return { on: false, rev: cfg ? cfg.rev || 0 : 0 };
  var ss = SpreadsheetApp.getActive() || SpreadsheetApp.openById(LEAGUE_SHEET_ID);
  return { on: cfg.night === agentNight_(ss.getSheetByName('Tonight')), rev: cfg.rev || 0 };
}

/** GET ?api=garbage  (tonight) · &night=yyyy-MM-dd (a saved night) · &season=1 (every saved night, for totals and the picker)
 *  · &test=<GSPro Log night text> (dry run over a logged night with everyone who played it; saves nothing; &all=1 counts Jeff too). */
function apiGarbGet_(p) {
  var ss = SpreadsheetApp.getActive() || SpreadsheetApp.openById(LEAGUE_SHEET_ID);
  if (p.test) {
    var log = ss.getSheetByName(AGENT_LOG_), all = log && log.getLastRow() > 1 ? log.getRange(2, 1, log.getLastRow() - 1, Math.min(AGENT_COLS_, log.getLastColumn())).getValues() : [];
    var rows = all.filter(function (r) { return String(r[0]) === String(p.test) && r[1] !== ''; }), ps = [], hs = [];
    rows.forEach(function (r) { var n = String(r[2]), h = String(r[3]); if (ps.indexOf(n) < 0 && (p.all || !GARB_EXCL_.test(n))) ps.push(n); if (hs.indexOf(h) < 0) hs.push(h); });
    hs.sort(function (a, b) { return Number(a) - Number(b); });
    return { ok: true, test: true, garbage: garbCompute_(ps, hs, rows, {}, false, p.nb ? JSON.parse(p.nb) : garbNbCfg_()) };
  }
  if (p.season || p.night) {
    var out = [];
    garbLogRows_(ss).forEach(function (r) {
      var key = r[0] instanceof Date ? Utilities.formatDate(r[0], ss.getSpreadsheetTimeZone(), 'yyyy-MM-dd') : String(r[0]);
      if (p.night && key !== String(p.night)) return;
      var st = null; try { st = JSON.parse(String(r[9])); } catch (e) {}
      if (p.night) out.push(st);
      else out.push({ night: key, label: String(r[1]), players: String(r[2]).split(', ').filter(String), carry: Number(r[3]) || 0, pot: Number(r[4]) || 0, status: String(r[5]), result: String(r[6]), winners: String(r[7]).split(', ').filter(String), pts: st ? st.pts : {} });
    });
    return p.night ? { ok: true, garbage: out[0] || null } : { ok: true, nights: out };
  }
  var cache = CacheService.getScriptCache(), hit = cache.get('garb|state');
  if (hit) return { ok: true, garbage: JSON.parse(hit) };
  var st0 = garbState_(ss);
  try { garbLogSave_(ss, st0); } catch (e) { console.error(e); }
  try { cache.put('garb|state', JSON.stringify(st0), 10); } catch (e2) {}
  return { ok: true, garbage: st0 };
}

/** POST { action: 'garbage', token, op }  (admin only)
 *  op 'set':    { on, players: [names] | null, carry: number | null }   switch, who's in, pot carried in (null = automatic)
 *  op 'over':   { hole, fo, ct, lp }   hand-set winners for a hole (name, '-' for nobody, '' to go back to GSPro's result)
 *  op 'finish': { closed: true|false } end the night with the holes scored so far (false reopens it)
 *  op 'bonus':  { fo, ct, lp }  night bonus points for the night's best of each (0 = off; kept from night to night) */
function apiGarb_(b) {
  try {
    var user = apiUser_(b.token);
    if (!user || !user.admin) return { ok: false, code: user ? 'denied' : 'auth', error: user ? 'Only Ty can run Garbage.' : 'Please sign in again.' };
    var ss = SpreadsheetApp.getActive() || SpreadsheetApp.openById(LEAGUE_SHEET_ID);
    var lock = LockService.getScriptLock();
    lock.waitLock(15000);
    try {
      var night = agentNight_(ss.getSheetByName('Tonight')), cfg = garbCfg_() || {};
      if (cfg.night !== night) cfg = { night: night, on: false, players: null, over: {}, rev: cfg.rev || 0 };   // a new night starts clean
      var was = !!cfg.on;
      if (b.op === 'set') {
        if (b.on !== undefined) cfg.on = !!b.on;
        if (b.players !== undefined) cfg.players = b.players && b.players.length !== undefined ? b.players.map(String) : null;
        if (b.carry !== undefined) cfg.carry = garbNum_(b.carry) === null ? null : Math.max(0, garbNum_(b.carry));
      } else if (b.op === 'over') {
        var h = String(b.hole || ''); if (!h) return { ok: false, error: 'Which hole?' };
        cfg.over = cfg.over || {};
        var o = { fo: String(b.fo === undefined ? '' : b.fo), ct: String(b.ct === undefined ? '' : b.ct), lp: String(b.lp === undefined ? '' : b.lp) };
        if (!o.fo && !o.ct && !o.lp) delete cfg.over[h]; else cfg.over[h] = o;
      } else if (b.op === 'finish') cfg.closed = b.closed !== false;
      else if (b.op === 'bonus') {   // night bonus points (standing setting, kept from night to night)
        var cur = garbNbCfg_(), nbx = {};
        ['fo', 'ct', 'lp'].forEach(function (k) { nbx[k] = b[k] === undefined ? cur[k] : b[k]; });
        apiProps_().setProperty(GARB_NB_KEY_, JSON.stringify(garbNbClean_(nbx)));
      }
      else return { ok: false, error: 'Unknown Garbage request' };
      cfg.rev = (cfg.rev || 0) + 1;
      apiProps_().setProperty(GARB_KEY_, JSON.stringify(cfg));
      CacheService.getScriptCache().remove('garb|state');
      if (was !== !!cfg.on) boardBust_();
    } finally { lock.releaseLock(); }
    var st = garbState_(ss);
    try { garbLogSave_(ss, st); } catch (e) { console.error(e); }
    return { ok: true, garbage: st };
  } catch (err) { return { ok: false, error: String(err && err.message || err) }; }
}
