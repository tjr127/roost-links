// @ts-nocheck
// Alt shot and scramble holes for a pretend ASS night (Dec 26, 2026). altHoles_ and scrHoles_ are EXACT COPIES of apps-script/scramble.gs: copy them again when those change.
// Dec 29, 2026 (bots, scramble): one ball a team, and the team picks it up. The agent flags every man of the team (the last one when he tees off on the next hole):
// a double bogey with 2 putts for the team, like a man on his own ball. Before, the hole never posted.
function pickedUp_(hs, tm, hole, name, flag, out) {
  if (!hs.length || !hs.every(function (h) { return h && h.conceded; })) return false;
  var par = Number(hs[0].par) || 0; if (par < 3) return false;
  tm.forEach(function (p, i) {
    var o = { round: hs[i].round, player: p, hole: hole, par: par, gross: par + 2, putts: 2, curse: 0, mulligans: 0, penalties: 0, conceded: true,
      text: 'Hole ' + hole + '  ' + tm.join(' / ') + '  ' + (par + 2) + ' (' + name + ', picked up: double bogey)' };
    o[flag] = 1; out.push(o);
  });
  return true;
}
function scrHoles_(holesIn, swings, teams, canon, curseOn) {
  var teamOf = {}, out = [], by = {}, m = {}, seen = {};
  teams.forEach(function (tm, i) { tm.forEach(function (p) { teamOf[p] = i; }); });
  (holesIn || []).forEach(function (h) {
    var p = canon(h.player);
    if (!p || !(p in teamOf)) { out.push(h); return; }
    by[p + '|' + Number(h.hole)] = h;
    seen[teamOf[p] + '|' + Number(h.hole)] = true;
  });
  var haveSw = !!(swings && swings.length);
  (swings || []).forEach(function (s) { var p = canon(s.player); if (p) m[p + '|' + Number(s.hole)] = Number(s.m) || 0; });
  Object.keys(seen).forEach(function (k) {
    var ti = Number(k.split('|')[0]), hole = Number(k.split('|')[1]), tm = teams[ti];
    var hs = tm.map(function (p) { return by[p + '|' + hole]; });
    if (pickedUp_(hs, tm, hole, 'scramble', 'scr', out)) return;
    if (!haveSw || hs.some(function (h) { return !h; })) return;           // old agent, or someone hasn't finished
    var M = null;
    if (haveSw) { M = 0; tm.forEach(function (p) { M = Math.max(M, m[p + '|' + hole] || 0); }); }
    var bad = false, cands = [];
    hs.forEach(function (h, i) {
      if (h.conceded) return;                                                // Dec 29: a pick-up next to a real finish says nothing about the team's score
      var g = Number(h.gross), own = m[tm[i] + '|' + hole] || 0;
      // The finish stands if it came after the team's last full swing, or was holed with that swing (chip-in).
      if (M !== null && !(g > M || (g === M && own === g))) { bad = true; return; }
      if (h.copy) return;                                                    // a copy of the team's score, not his own putt-out
      var hp = Number(h.putts) || 0, cz = Number(h.curse);
      cz = (curseOn && (cz === 4 || cz === 5) && hp === 3) ? cz : 0;
      var putts = M !== null ? Math.max(0, g - M) : hp;
      cands.push({ h: h, p: tm[i], raw: g, eff: g + (cz ? cz - 3 : 0), cz: cz, putts: cz ? cz : putts });
    });
    if (bad || !cands.length) return;                                        // still in play
    cands.sort(function (a, b) { return a.eff - b.eff || a.putts - b.putts; });
    var w = cands[0];
    var label = 'Hole ' + hole + '  ' + tm.join(' / ') + '  ' + w.eff + ' (scramble, ' + w.p + '\'s ball, ' + (w.putts === 1 ? '1 putt' : w.putts + ' putts') + ')';
    tm.forEach(function (p, i) {
      var mine = p === w.p;
      out.push({ round: hs[i].round, player: p, hole: hole, par: w.h.par, scr: 1,
        gross: mine ? w.raw : w.eff, putts: mine && w.cz ? 3 : w.putts, curse: mine ? w.cz : 0,
        firstPuttFt: mine ? w.h.firstPuttFt : undefined, mulligans: 0, penalties: 0, text: label });
    });
  });
  return out;
}
function altHoles_(holesIn, teams, canon, curseOn) {
  var teamOf = {}, out = [], by = {}, seen = {};
  teams.forEach(function (tm, i) { tm.forEach(function (p) { teamOf[p] = i; }); });
  (holesIn || []).forEach(function (h) {
    var p = canon(h.player);
    if (!p || !(p in teamOf)) { out.push(h); return; }
    by[p + '|' + Number(h.hole)] = h;
    seen[teamOf[p] + '|' + Number(h.hole)] = true;
  });
  Object.keys(seen).forEach(function (k) {
    var tm = teams[Number(k.split('|')[0])], hole = Number(k.split('|')[1]);
    var hs = tm.map(function (p) { return by[p + '|' + hole]; });
    if (pickedUp_(hs, tm, hole, 'alt shot', 'alt', out)) return;
    if (hs.some(function (h) { return !h; })) return;                 // partner not finished yet
    var g = 0; hs.forEach(function (h) { g = Math.max(g, Number(h.gross) || 0); });
    var putts = 0, cz = 0, cp = null;
    hs.forEach(function (h, i) {
      putts += (Number(h.putts) || 0) - (h.copy ? 1 : 0);
      var c = Number(h.curse);
      if (!h.copy && curseOn && (c === 4 || c === 5) && Number(h.putts) === 3) { cz = c; cp = i; }
    });
    putts = Math.max(0, putts);
    var eff = g + (cz ? cz - 3 : 0);
    var label = 'Hole ' + hole + '  ' + tm.join(' / ') + '  ' + eff + ' (alt shot, ' + (cz ? cz : putts) + (putts === 1 && !cz ? ' putt' : ' putts') + ')';
    tm.forEach(function (p, i) {
      var mine = cp === i;
      out.push({ round: hs[i].round, player: p, hole: hole, par: hs[i].par, alt: 1,
        gross: mine ? g : eff, putts: mine ? 3 : (cz ? cz : putts), curse: mine ? cz : 0,
        firstPuttFt: mine ? hs[i].firstPuttFt : undefined, mulligans: Number(hs[i].mulligans) || 0, penalties: Number(hs[i].penalties) || 0, text: label });
    });
  });
  return out;
}
/** The agent's holes as the real server would store them: alt shot 1-6, scramble 7-12, own ball (shamble) 13-18. */
export function assHoles(holes, swings, teams, canon) {
  const inR = (a, b) => (holes || []).filter((h) => Number(h.hole) >= a && Number(h.hole) <= b);
  return altHoles_(inR(1, 6), teams, canon, false).concat(scrHoles_(inR(7, 12), swings, teams, canon, false), inR(13, 18));
}
/** Dec 28: a whole night of scramble ("scr") or alt shot ("alt"), whatever the holes. */
export const teamHoles = (fmt, holes, swings, teams, canon, curseOn) => fmt === "alt" ? altHoles_(holes, teams, canon, curseOn) : scrHoles_(holes, swings, teams, canon, curseOn);
