// @ts-nocheck
// EXACT COPY of the scoring functions in the league web app (apps-script/garbage.gs, Dec 22, 2026). Copy them again when those change.
function garbNum_(v) { return v === '' || v === null || v === undefined || isNaN(Number(v)) ? null : Number(v); }
function garbFt_(yd) { var ft = yd * 3; return ft < 10 ? (Math.round(ft * 10) / 10) + ' ft' : Math.round(ft) + ' ft'; }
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
    var replay = s.length > 5 ? Number(s[5]) === 1 : (Number(r.mull) > 0 ? null : false);
    P.push({ p: p, start: Number(s[1]) || 0, tee: gi === 0 && String(s[0]) === "T", replay: replay, prox: chip ? 0 : (Number(s[3]) || 0), chip: chip, putts: putts });
  });
  var out = { par: par, fo: '', ct: '', lp: '', foD: '', ctD: '', lpD: '', tag: '', note: '', foV: null, ctV: null, lpV: null, push: false, far: null };
  function one(list, key, hi) {
    if (!list.length) return null;
    var v = list.map(function (x) { return x[key]; }), b = hi ? Math.max.apply(null, v) : Math.min.apply(null, v);
    var w = list.filter(function (x) { return x[key] === b; });
    return w.length === 1 ? w[0] : null;
  }
  function tied(list, key, hi) {
    if (list.length < 2) return [];
    var v = list.map(function (x) { return x[key]; }), b = hi ? Math.max.apply(null, v) : Math.min.apply(null, v);
    var w = list.filter(function (x) { return x[key] === b; });
    return w.length > 1 ? w : [];
  }
  function setTie(k, w, d, v) { out[k + 'T'] = w.map(function (x) { return x.p; }); out[k + 'D'] = d; out[k + 'V'] = v; }
  var elig = P.filter(function (x) { return x.replay === false; });
  if (P.some(function (x) { return x.replay === null; })) out.note = 'mull';
  var tee = par === 3 ? elig.filter(function (x) { return x.tee; }) : [];
  var fo = par === 3 ? one(tee, 'prox', false) : one(elig, 'start', true);
  if (par === 3 && !tee.length) { out.push = true; out.foD = 'nobody on from the tee'; }
  if (fo) { out.fo = fo.p; out.foD = par === 3 ? 'on from the tee, ' + (fo.chip ? 'holed' : garbFt_(fo.prox)) : Math.round(fo.start) + ' yd'; if (par !== 3) out.foV = fo.start; }
  else { var foT = par === 3 ? tied(tee, 'prox', false) : tied(elig, 'start', true); if (foT.length) setTie('fo', foT, par === 3 ? 'on from the tee, ' + (foT[0].chip ? 'holed' : garbFt_(foT[0].prox)) : Math.round(foT[0].start) + ' yd', par === 3 ? null : foT[0].start); }
  var far = one(elig, 'start', true); if (far) out.far = { p: far.p, yd: far.start };
  var chips = P.filter(function (x) { return x.chip; });
  var ct = chips.length ? one(chips, 'start', true) : one(P, 'prox', false);
  if (ct) { out.ct = ct.p; out.ctD = ct.chip ? 'chip-in from ' + Math.round(ct.start) + ' yd' : garbFt_(ct.prox); out.ctV = ct.prox; }
  else { var ctT = chips.length ? tied(chips, 'start', true) : tied(P, 'prox', false); if (ctT.length) setTie('ct', ctT, ctT[0].chip ? 'chip-in from ' + Math.round(ctT[0].start) + ' yd' : garbFt_(ctT[0].prox), ctT[0].prox); }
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
  if (over) ['fo', 'ct', 'lp'].forEach(function (k) {
    if (over[k] === undefined || over[k] === '') return;
    out[k] = over[k] === '-' ? '' : String(over[k]); delete out[k + 'T']; out[k + 'D'] = 'set by hand'; out[k + 'V'] = null; out.src = 'admin'; out.tag = '';
    if (k === 'fo') out.push = false;
  });
  out.P = P;
  return out;
}
function garbCompute_(players, holeNums, log, cfgOver, closed, nbCfg) {
  var by = {};
  log.forEach(function (r) {
    var h = String(r[3]), p = String(r[2]), shots = null;
    if (r.length >= 18 && r[17]) { try { shots = JSON.parse(String(r[17])); } catch (e) { shots = null; } }
    (by[h] = by[h] || {})[p] = { par: r[15], putts: r[5], mull: r[6], shots: shots };
  });
  var U = 2520, pu = {}; players.forEach(function (p) { pu[p] = { fo: 0, ct: 0, lp: 0, t: 0 }; });
  function give(names, k, n) { names = names.filter(function (q) { return pu[q]; }); if (!names.length) return; var u = Math.round(n * U / names.length); names.forEach(function (q) { pu[q][k] += u; pu[q].t += u; }); }
  var holes = [], done = 0, pushN = 0, held = false, far = null, farTie = false, farAll = [];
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
      else if (x.par === 3 && (o.fo || o.foT) && pushN > 0 && !held) { o.foX = pushN; pushN = 0; }
      ['fo', 'ct', 'lp'].forEach(function (k) { var w = o[k] ? [o[k]] : (o[k + 'T'] || []); if (w.length) give(w, k, k === 'fo' ? 1 + (o.foX || 0) : 1); });
      done++;
    } else {
      o.wait = players.filter(function (p) { return have.indexOf(p) < 0; });
      var anyRow = players.filter(function (p) { return rows[p]; });
      if (anyRow.length === players.length && have.length < players.length) o.note = 'noshots';
      if (pushN > 0) held = true;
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
  if (final && pushN > 0) {
    if (far && !farTie && pu[far.p]) { give([far.p], 'fo', pushN); bonus = { p: far.p, n: pushN, yd: Math.round(far.yd), hole: far.n }; }
    else if (far && farTie) { give(farAll, 'fo', pushN); bonus = { p: '', tied: farAll.slice(), n: pushN, yd: Math.round(far.yd) }; }
    else bonus = { p: '', n: pushN };
    pushN = 0;
  }
  var nb = garbNbClean_(nbCfg), nightBest = {};
  [['fo', 'foV', true], ['ct', 'ctV', false], ['lp', 'lpV', true]].forEach(function (q) {
    var k = q[0], vk = q[1], hi = q[2], best = null, who = [], at = [];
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
function garbBests_(facts) {
  function top(list, better) {
    var by = {}; list.forEach(function (f) { if (!by[f.p] || better(f, by[f.p])) by[f.p] = f; });
    return Object.keys(by).map(function (p) { return by[p]; }).sort(function (a, b) { return better(a, b) ? -1 : better(b, a) ? 1 : (a.p < b.p ? -1 : 1); });
  }
  var fo = top(facts.filter(function (f) { return f.replay === false && f.start > 0 && Number(f.par) >= 4; }), function (a, b) { return a.start > b.start; })
    .map(function (f) { return { p: f.p, v: Math.round(f.start * 10) / 10, n: f.n }; });
  var ct = top(facts, function (a, b) { return a.prox < b.prox || (a.prox === b.prox && a.chip && b.chip && a.start > b.start); })
    .map(function (f) { var o = { p: f.p, v: f.prox, n: f.n }; if (f.chip) { o.chip = true; o.from = Math.round(f.start); } return o; });
  var ones = facts.filter(function (f) { return !f.chip && f.putts === 1 && f.prox > 0; }), two = false;
  if (!ones.length) { ones = facts.filter(function (f) { return !f.chip && f.putts === 2 && f.prox > 0; }); two = true; }
  var lp = top(ones, function (a, b) { return a.prox > b.prox; }).map(function (f) { var o = { p: f.p, v: f.prox, n: f.n }; if (two) o.two = true; return o; });
  return { fo: fo, ct: ct, lp: lp };
}
function garbNbClean_(c) {
  c = c || {}; var o = {};
  ['fo', 'ct', 'lp'].forEach(function (k) { var n = Math.round(Number(c[k]) || 0); o[k] = Math.max(0, Math.min(20, n)); });
  return o;
}
export { garbCompute_ };
