// ===================================================================
// Scramble (Dec 4, 2026): a Night setup format (cfg.fmt = 'scr'). Played in GSPro's own Scramble mode.
// What GSPro writes is in project doc gspro-team-modes.md; the short version:
//   - every player gets his own records and his own finishing score on each hole, and there is no team field;
//   - a player whose shot finishes on the green is auto-putted at once, but that putt-out is VOID if the team
//     then plays another full shot (they picked a different ball);
//   - a teammate who never played the last shot gets a copy "holed" record at the team's score.
// So the team score = the lowest finishing score among teammates whose finish still stands.
//
// How it is stored: once a team has finished a hole, the TEAM score is written to every teammate's cell on
// Tonight (and one GSPro Log row each, with the team's putts). The Team Game tab then runs as Min on Net, and
// every teammate's course handicap (Tonight column D) is the team handicap, so Net = team gross - team strokes.
//
// Team handicap = USGA scramble allowances on each player's course handicap for tonight's tees, low to high:
//   2 players 35% / 15%;  3 players 30% / 20% / 10%;  4 players 25% / 20% / 15% / 10%;  rounded to a whole number.
// It is written to Tonight AF10:AF25 with a stamp in AF8 ("scr:<yyyy-mm-dd>"); column D uses AF only while the
// stamp matches the date in B1, so an old override can never leak into another night.
//
// Wired in live Web.gs:
//   agentSave_: right after the key check ->  if (req.scrTest) return scrTest_(req);
//               after `names`/`alias` are read -> holesIn = scrAgentHoles_(ss, holesIn, req.swings, names, lower, alias, curseOn);
//   apiNight_ (night-setup.gs): op 'save' writes the team handicaps (scrWriteHcps_) and keeps them in cfg.thc.
//   apiSave_:  a score typed on a phone on a Scramble night goes to every teammate (scrMates_).
// The score agent (GolfScoreAgent.ps1) sends `swings`: [{ player, hole, m }] where m = the stroke number of the
// player's last full (non-putt) swing on that hole, and `copy: true` on a hole that ended with a copy record.
// ===================================================================
var SCR_ALLOW_ = { 1: [1], 2: [0.35, 0.15], 3: [0.30, 0.20, 0.10], 4: [0.25, 0.20, 0.15, 0.10] };

/** Round like the sheet's ROUND (halves away from zero). */
function scrRound_(x) { x = Math.round(x * 1000) / 1000; return x < 0 ? -Math.round(-x) : Math.round(x); }

/** Team handicap from the players' course handicaps (any order). */
function scrTeamHcp_(chs) {
  var v = chs.map(Number).filter(function (x) { return !isNaN(x); }).sort(function (a, b) { return a - b; });
  var al = SCR_ALLOW_[v.length] || [], t = 0;
  for (var i = 0; i < v.length; i++) t += v[i] * (al[i] || 0);
  return scrRound_(t);
}

/**
 * Turn the agent's per-player finished holes into team holes.
 *   holesIn: the agent's holes (player, hole, gross, putts, curse, copy, ...)
 *   swings:  [{ player, hole, m }]. Without them (an agent older than Dec 4) no team hole is saved, because a void
 *            putt-out could be saved as the team score and then stick.
 *   teams:   [[canonical names], ...]
 *   canon:   function (agentName) -> canonical name or '' (not on tonight's card)
 *   curseOn: cursed putts switch
 * Returns holes for the main save loop: one per teammate with the team's score. Holes of players who are on no
 * team pass through untouched. A team's hole is left out until it is finished and every finish stands.
 */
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

// ===================================================================
// Alt Shot (Dec 4, 2026): cfg.fmt = 'alt', GSPro's Alternate Shot mode, pairs.
// Partners share one stroke count and each swing is recorded under whoever hit it. Whoever holes out gets the putts;
// the partner gets a copy "holed" record at the same stroke (on the green, no travel, an old distance to the pin),
// which the agent flags as copy: true and wrongly counts as one putt. So once both partners have finished a hole:
// team score = their (equal) gross; team putts = the partners' putts added up, minus one for each copy record.
// A cursed putt only comes from a real auto-putt 3-putt (never the copy) and adds to the team score.
// Team handicap = 50% of the pair's combined course handicaps (USGA), rounded.
// ===================================================================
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

// ===================================================================
// Triples (Dec 27, 2026): cfg.fmt = 'tri', alternate shot in threes (twos when he's short). GSPro plays it as normal stroke play with the
// players typed Team1, Team2... (order on the Teams page), so each team is one player there with one clean score. That score goes to every
// man on the team. A hole under one of the men's own names is left out: it isn't the team's ball.
// ===================================================================
function triHoles_(holesIn, teams, canon, curseOn) {
  var out = [];
  (holesIn || []).forEach(function (h) {
    var m = /^\s*team\s*([1-9])\s*$/i.exec(String(h.player || '')), tm = m && teams[Number(m[1]) - 1];
    if (!tm) { var p = m ? '' : canon(h.player); if (!m && !teams.some(function (t) { return t.indexOf(p) >= 0; })) out.push(h); return; }
    var g = Number(h.gross) || 0, putts = Number(h.putts) || 0, c = Number(h.curse), cz = curseOn && (c === 4 || c === 5) && putts === 3 ? c : 0;
    var eff = g + (cz ? cz - 3 : 0), label = 'Hole ' + h.hole + '  ' + tm.join(' / ') + '  ' + eff + ' (triples, ' + (cz || putts) + ((cz || putts) === 1 ? ' putt' : ' putts') + ')';
    tm.forEach(function (p, i) {   // like alt shot: one man carries the cursed putt, the others get the total as it ends up
      out.push({ round: h.round, player: p, hole: h.hole, par: h.par, tri: 1, gross: i ? eff : g, putts: i ? (cz || putts) : putts, curse: i ? 0 : cz,
        firstPuttFt: i ? undefined : h.firstPuttFt, mulligans: i ? 0 : Number(h.mulligans) || 0, penalties: i ? 0 : Number(h.penalties) || 0, text: label });
    });
  });
  return out;
}

/** agentSave_ hook: on a Scramble, Alt Shot or Triples night swap the agent's holes for team holes; any other night returns them as sent. */
function scrAgentHoles_(ss, holesIn, swings, names, lower, alias, curseOn) {
  try {
    var cfg = nightCfgNow_(ss);
    if (!cfg || (cfg.fmt !== 'scr' && cfg.fmt !== 'alt' && cfg.fmt !== 'tri' && cfg.fmt !== 'ass' && cfg.fmt !== 'mix') || !cfg.teams || !cfg.teams.length) return holesIn;
    var canon = function (n) {
      var k = String(n || '').trim().toLowerCase(), r = lower.indexOf(k);
      if (r < 0 && alias[k]) r = lower.indexOf(alias[k]);
      return r < 0 ? '' : names[r];
    };
    if (cfg.fmt === 'tri') return triHoles_(holesIn, cfg.teams, canon, curseOn);
    if (cfg.fmt === 'ass') {
      // Dec 5 (Ty): ASS = Alt Shot on holes 1-6, Scramble on 7-12, own ball (Shamble) on 13-18.
      var inR = function (a, b) { return (holesIn || []).filter(function (h) { var n = Number(h.hole); return n >= a && n <= b; }); };
      return altHoles_(inR(1, 6), cfg.teams, canon, curseOn).concat(scrHoles_(inR(7, 12), swings, cfg.teams, canon, curseOn), inR(13, 18));
    }
    if (cfg.fmt === 'mix') {
      // Dec 24: Mix it up: each stretch by its own format (cfg.mix.segs). Shamble and own ball pass through.
      var mixed = [];
      ((cfg.mix || {}).segs || []).forEach(function (s) {
        var hs = (holesIn || []).filter(function (h) { var n = Number(h.hole); return n >= s.from && n <= s.to; });
        mixed = mixed.concat(s.fmt === 'alt' ? altHoles_(hs, cfg.teams, canon, curseOn) : s.fmt === 'scr' ? scrHoles_(hs, swings, cfg.teams, canon, curseOn) : hs);
      });
      return mixed;
    }
    return cfg.fmt === 'alt' ? altHoles_(holesIn, cfg.teams, canon, curseOn) : scrHoles_(holesIn, swings, cfg.teams, canon, curseOn);
  } catch (e) { console.error(e); return holesIn; }
}

/** Dry run for testing (agent key needed): POST { key, scrTest: { teams, curse }, holes, swings } -> the team holes, nothing saved. */
function scrTest_(req) {
  var t = req.scrTest || {};
  var id = function (n) { return String(n || '').trim(); };
  return { ok: true, test: true, holes: t.tri ? triHoles_(req.holes || [], t.teams || [], id, !!t.curse) : t.alt ? altHoles_(req.holes || [], t.teams || [], id, !!t.curse) : scrHoles_(req.holes || [], req.swings || null, t.teams || [], id, !!t.curse) };
}

/** Night setup save: work out each team's handicap from Tonight and write the override column. Returns [hcp per team].
 *  alt = true: Alt Shot and Triples, the men's course handicaps added up and divided by how many they are (a pair: 50%). Otherwise the scramble allowances. */
function scrWriteHcps_(t, teams, alt) {
  if (t.getMaxColumns() < 32) t.insertColumnsAfter(t.getMaxColumns(), 32 - t.getMaxColumns());
  SpreadsheetApp.flush();
  var names = t.getRange('A10:A25').getDisplayValues().map(function (r) { return String(r[0]).trim(); });
  var idx = t.getRange('C10:C25').getValues(), rs = t.getRange('AD10:AE25').getValues();
  var holes = Number(t.getRange('B4').getValue()), par = Number(t.getRange('B5').getValue());
  var ch = {}, missing = [];
  names.forEach(function (n, i) {
    if (!n) return;
    var ix = idx[i][0], rating = rs[i][0], slope = rs[i][1];
    if (ix === '' || rating === '' || slope === '') { missing.push(n); return; }
    ch[n] = scrRound_(Number(ix) * (Number(slope) / 113) * (holes / 18) + (Number(rating) * holes / 18 - par));
  });
  if (missing.length) throw new Error('No handicap or tees yet for ' + missing.join(', ') + '. Fix that on the sheet, then save again.');
  var thc = teams.map(function (tm) {
    var v = tm.map(function (p) { return ch[p]; });
    if (alt) { var sum = 0; v.forEach(function (x) { sum += Number(x) || 0; }); return scrRound_(sum / Math.max(1, v.length)); }   // a pair: half; triples: a third
    return scrTeamHcp_(v);
  });
  var col = names.map(function (n) {
    for (var k = 0; k < teams.length; k++) if (teams[k].indexOf(n) >= 0) return [thc[k]];
    return [''];
  });
  t.getRange('AF9').setValue('Team hcp (app)');
  t.getRange('AF10:AF25').setValues(col);
  var d = t.getRange('B1').getValue();
  t.getRange('AF8').setValue('scr:' + Utilities.formatDate(d, t.getParent().getSpreadsheetTimeZone(), 'yyyy-MM-dd'));
  return thc;
}
function scrClearHcps_(t) { if (t.getMaxColumns() >= 32) t.getRange('AF8:AF25').clearContent(); }

/** Teammates of a player on a Scramble or Alt Shot night (including himself); null on any other night.
 *  ASS (Dec 5): only on holes 1-12 (alt shot and scramble); the shamble holes are each man's own. */
function scrMates_(name, hole) {
  try {
    var cfg = nightCfgNow_();
    if (!cfg || (cfg.fmt !== 'scr' && cfg.fmt !== 'alt' && cfg.fmt !== 'tri' && cfg.fmt !== 'ass' && cfg.fmt !== 'mix')) return null;
    if (cfg.fmt === 'ass' && !(Number(hole) >= 1 && Number(hole) <= 12)) return null;
    if (cfg.fmt === 'mix' && !((cfg.mix || {}).segs || []).some(function (s) { return (s.fmt === 'alt' || s.fmt === 'scr') && Number(hole) >= s.from && Number(hole) <= s.to; })) return null;
    for (var k = 0; k < (cfg.teams || []).length; k++) if (cfg.teams[k].indexOf(String(name)) >= 0) return cfg.teams[k];
  } catch (e) { console.error(e); }
  return null;
}
