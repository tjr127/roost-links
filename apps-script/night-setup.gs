// ===================================================================
// Night setup (Dec 4, 2026): the app's step-by-step casual night setup writes the night here.
// One saved setup at a time (Script Property NIGHT_CFG), tied to the night on Tonight B1 (its display text).
// It applies only while Tonight still shows that night; a league night or any other date ignores it.
//
// cfg = { night, fmt: 'own'|'sha'|'scr'|'alt'|'tri'|'ass'|'mix', hcp: 'net'|'gross', allow: 0..1 (handicap allowance),
//         sides: 'none'|'fixed'|'six', six: [A, B, C, D] (Six-six-six order), game, count: 'net'|'stable', pots: { team, low, lputt, hputt }, tie: { team, low },
//         tb: ['putts'|'net'|'split', ...], teams: [[names], ...], thc: [team handicaps, Scramble only], by, at }
//
// What a save writes: Tonight B7 = Casual, B3 nine, A10:A25 players, B8 handicap % (blank = 100%; Tonight
// column D multiplies the course handicap by it); Team Game B1 scoring, B2 Total, B3 game, team blocks.
//
// Wired in live Web.gs:
//   doPost:       if (isAction && b.action === 'night') return ...apiNight_(b)...;   (board is busted by doPost)
//   getBoardData: try { d.night = nightCfgNow_(); } catch (x) { console.error(x); }
//                 try { d.lg = lgNow_(); } catch (x) { console.error(x); }   (Dec 7: league-night ghost)
//   League.gs:    postTonight: team-format rounds are posted with Counts = FALSE; clearTonight also clears B8.
// ===================================================================
var NIGHT_KEY_ = 'NIGHT_CFG';
// Dec 19, 2026: quick six-hole casual rounds (Tonight B3). Never count for handicaps: the sheet needs 9 holes for a differential.
// getBoardData also sets d.sixHoles = true, which turns the choices on in the app.
var SIX_HOLES_ = { 'Front 6': [1, 2, 3, 4, 5, 6], 'Middle 6': [7, 8, 9, 10, 11, 12], 'Back 6': [13, 14, 15, 16, 17, 18] };
// Jan 1, 2027 (Ty): Wolf nights where everybody is the wolf the same number of times: 12 or 16 holes for four men, 10 or 15 for five.
// They're in the same list, so everything that reads it knows their holes. 10 or more holes count for handicaps (the sheet's Differential).
// getBoardData sets d.nightHoles = true, which turns the choices on in the app.
var WOLF_NINES_ = { 4: ['First 12', 'First 16'], 5: ['First 10', 'First 15'] };
[10, 12, 15, 16].forEach(function (n) { SIX_HOLES_['First ' + n] = Array.apply(null, Array(n)).map(function (x, i) { return i + 1; }); });
var NIGHT_TEAM_ROWS_ = [8, 15, 22, 29, 36];
var NIGHT_GAMES_ = ['Min', 'Max', 'Sum', 'Avg', 'Vegas', 'Reverse Vegas', '3 Man Vegas', 'Alt-Min-Max', 'Min-Max', 'Vegas Bird Flip',
  'Daytona', 'Money Ball', 'Team Skins - Best Ball', 'Team Skins - Combined Score', 'Low Ball/Low Total'];

function nightCfgRaw_() { try { return JSON.parse(apiProps_().getProperty(NIGHT_KEY_) || 'null'); } catch (e) { return null; } }

/** The saved setup, if it is for the night on Tonight right now; else null. */
function nightCfgNow_(ss) {
  var c = nightCfgRaw_(); if (!c || !c.night) return null;
  ss = ss || SpreadsheetApp.getActive() || SpreadsheetApp.openById(LEAGUE_SHEET_ID);
  var t = ss.getSheetByName('Tonight');
  if (c.night !== agentNight_(t)) return null;
  if (String(t.getRange('B7').getDisplayValue()) !== 'Casual') return null;
  return c;
}

/** True on a Scramble / Shamble / Alt Shot night: team scores only, nothing for handicaps. */
function nightTeamOnly_(ss) { var c = nightCfgNow_(ss); return !!(c && c.fmt && c.fmt !== 'own'); }

var GHOST_ = 'Ghost';
function nightNum_(v, lo, hi, dflt) { var n = Number(v); if (v === '' || v === null || v === undefined || isNaN(n)) return dflt; return Math.max(lo, Math.min(hi, n)); }

/** POST { action: 'night', token, op }  (admin only)
 *  op 'save':   { cfg, players: [names in card order], nine: 'Front'|'Back'|'18'|a name in SIX_HOLES_, teams: [[names], ...] }
 *  op 'clear':  forget the setup (the night goes back to a plain casual round at 100% handicaps)
 *  op 'finish': save the team result (with the setup) and post the rounds to the Round Log
 *  op 'get':    just report */
function apiNight_(b) {
  try {
    var user = apiUser_(b.token);
    if (!user || !user.admin) return { ok: false, code: user ? 'denied' : 'auth', error: user ? 'Only Ty can set up the night.' : 'Please sign in again.' };
    var ss = SpreadsheetApp.getActive() || SpreadsheetApp.openById(LEAGUE_SHEET_ID);
    var t = ss.getSheetByName('Tonight'), tg = ss.getSheetByName('Team Game');
    if (b.op === 'get' || !b.op) return { ok: true, night: nightCfgNow_(ss) };
    if (b.op === 'finish') return nightFinish_(ss, b);
    var lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try {
      if (b.op === 'clear') {
        apiProps_().deleteProperty(NIGHT_KEY_);
        t.getRange('B8').clearContent();
        scrClearHcps_(t);
        return { ok: true, night: null };
      }
      if (/^ghost(Ready|Spin|Undo|On|Off)$/.test(String(b.op))) return ghostOp_(ss, b, user);   // Dec 7: On / Off = league-night ghost
      if (b.op === 'guest') return nightGuest_(ss, b);   // Dec 24: + Guest in the app
      if (b.op !== 'save') return { ok: false, error: 'Unknown night request' };
      var c = b.cfg || {};
      var players = (b.players || []).map(function (x) { return String(x).trim(); }).filter(String);
      players = players.filter(function (x, i) { return players.indexOf(x) === i; });
      if (players.length < 2) return { ok: false, error: 'Pick at least 2 players.' };
      if (players.length > 16) return { ok: false, error: 'Tonight holds 16 players at most.' };
      if (!(t.getRange('B1').getValue() instanceof Date)) return { ok: false, error: 'Tonight has no date yet. Set the date and course on the Tonight tab first.' };
      var fmt = ['own', 'sha', 'scr', 'alt', 'tri', 'ass', 'mix'].indexOf(c.fmt) >= 0 ? c.fmt : 'own';
      // Dec 4 (Ty): a team slot can hold the ghost ('Ghost'), a stand-in that fills an odd group (ghost-player.md).
      var teams = (b.teams || []).map(function (tm) { return (tm || []).map(String).filter(function (x) { return x === GHOST_ || players.indexOf(x) >= 0; }).slice(0, 4); })
        .filter(function (tm) { return tm.length; }).slice(0, 6);
      if (teams.length > 5 && fmt !== 'mix') return { ok: false, error: 'The Team Game tab holds 5 teams. Make the teams bigger.' };   // Mix it up works from the scorecards (bets.js)
      var gT = -1, gN = 0;
      teams.forEach(function (tm, k) { tm.forEach(function (x) { if (x === GHOST_) { gN++; gT = k; } }); });
      if (gN > 1) return { ok: false, error: 'One ghost a night.' };
      if (gN && (fmt === 'scr' || fmt === 'alt' || fmt === 'tri' || fmt === 'ass' || fmt === 'mix')) return { ok: false, error: 'The ghost only works when everyone plays his own ball (own ball or Shamble).' };
      if (gN && teams.length < 2) return { ok: false, error: 'The ghost needs at least 2 teams.' };
      // Dec 5 (Ty): Six-six-six = 4 players, own ball, 18 holes; partners swap every six holes (six.js in the app works
      // it out from the scorecards). c.six = the order A, B, C, D. No Team Game slots are used.
      var six = null;
      if (c.sides === 'six') {
        if (fmt !== 'own') return { ok: false, error: 'Six-six-six is own ball only.' };
        if (gN) return { ok: false, error: 'Six-six-six doesn\'t use a ghost.' };
        if (players.length !== 4) return { ok: false, error: 'Six-six-six needs exactly 4 players.' };
        six = (c.six || []).map(String).filter(function (x, i, a) { return players.indexOf(x) >= 0 && a.indexOf(x) === i; });
        if (six.length !== 4) six = players.slice();
        teams = [];
      }
      var sides = six ? 'six' : teams.length ? 'fixed' : 'none';
      if (fmt !== 'own' && teams.length < 2) return { ok: false, error: 'A team format needs at least 2 teams.' };
      if (fmt === 'scr' && teams.some(function (tm) { return tm.length < 2; })) return { ok: false, error: 'Every scramble team needs at least 2 players.' };
      if (fmt === 'alt' && teams.some(function (tm) { return tm.length !== 2; })) return { ok: false, error: 'Alt Shot needs teams of exactly 2.' };
      // Dec 27 (Ty): Triples = alternate shot in threes, twos when he's short. The order in a team is its hitting order.
      if (fmt === 'tri') {
        var inT = [].concat.apply([], teams);
        if (teams.some(function (tm) { return tm.length !== 3 && tm.length !== 2; }) || !teams.some(function (tm) { return tm.length === 3; })) return { ok: false, error: 'Triples needs teams of 3, or 2 when you\'re short.' };
        if (inT.length !== players.length || inT.some(function (x, i) { return inT.indexOf(x) !== i; })) return { ok: false, error: 'Triples needs everyone on one team.' };
      }
      // Dec 5 (Ty): ASS = alt shot 1-6, scramble 7-12, shamble 13-18; fixed pairs, 4/6/8 players, 18 holes (ass.js scores it).
      if (fmt === 'ass') {
        if ([4, 6, 8].indexOf(players.length) < 0) return { ok: false, error: 'ASS needs 4, 6 or 8 players.' };
        if (teams.some(function (tm) { return tm.length !== 2; }) || teams.length * 2 !== players.length) return { ok: false, error: 'ASS needs everyone in pairs.' };
      }
      var game = sides === 'none' ? '' : (fmt === 'scr' || fmt === 'alt' || fmt === 'tri' || fmt === 'ass' || fmt === 'mix') ? 'Min' : (NIGHT_GAMES_.indexOf(c.game) >= 0 ? c.game : 'Min');

      var cur = t.getRange('A10:A25').getDisplayValues().map(function (r) { return String(r[0]).trim(); }).filter(String);
      var hasScores = t.getRange('E10:V25').getDisplayValues().some(function (r) { return r.some(function (x) { return x !== ''; }); });
      var same = cur.join('|') === players.join('|');
      // Dec 4: changing only the teams reorders the players (the app lists them team by team). Same people, scores in:
      // keep the rows where they are, so their scores stay with them.
      var sameSet = cur.length === players.length && cur.slice().sort().join('|') === players.slice().sort().join('|');
      if (!same && sameSet && hasScores) { players = cur; same = true; }
      var nineNow = String(t.getRange('B3').getDisplayValue());
      var nine = ['Front', 'Back', '18'].indexOf(String(b.nine)) >= 0 || SIX_HOLES_[String(b.nine)] ? String(b.nine) : nineNow;
      var wolfOn = fmt === 'own' && (Number((c.pots || {}).wolf) || (c.fun || {}).wolf);
      if (/^First/.test(nine) && !(wolfOn && (WOLF_NINES_[players.length] || []).indexOf(nine) >= 0)) return { ok: false, error: nine.slice(6) + ' holes only goes with Wolf for ' + (nine === 'First 12' || nine === 'First 16' ? '4' : '5') + ' players.' };
      if (six && nine !== '18') return { ok: false, error: 'Six-six-six needs 18 holes.' };
      if (fmt === 'ass' && nine !== '18') return { ok: false, error: 'ASS needs 18 holes.' };
      if (hasScores && (!same || nine !== nineNow)) return { ok: false, error: 'Scores are already in for tonight, so the players and holes can\'t change. Clear tonight\'s scores first.' };
      // Dec 24: head-to-heads, Mix it up and bets over part of the round (night-h2h.gs). Checked before anything is written.
      var prevCfg = nightCfgNow_(ss), h2h = nightH2h_(c.h2h, players, fmt, nine, prevCfg && prevCfg.h2h);
      if (h2h && h2h.error) return { ok: false, error: h2h.error };
      if (wolfOn && (players.length < 3 || players.length > 5)) return { ok: false, error: 'Wolf needs 3, 4 or 5 players.' };   // Jan 1
      var mix = nightMix_(c.mix, fmt, nine, teams);
      if (mix && mix.error) return { ok: false, error: mix.error };
      if (mix && teams.length * 2 !== players.length) return { ok: false, error: 'Mix it up needs everyone in pairs.' };
      if (!same) {
        var col = []; for (var i = 0; i < 16; i++) col.push([players[i] || '']);
        t.getRange('A10:A25').setValues(col);
      }
      if (nine !== nineNow) t.getRange('B3').setValue(nine === '18' ? 18 : nine);
      t.getRange('B7').setValue('Casual');

      var hcp = c.hcp === 'gross' ? 'gross' : 'net';
      var allow = hcp === 'gross' ? 0 : (fmt === 'scr' || fmt === 'alt' || fmt === 'tri' || fmt === 'ass' || fmt === 'mix') ? 1 : nightNum_(c.allow, 0, 1, 1);
      if (allow === 1) t.getRange('B8').clearContent(); else t.getRange('B8').setValue(allow);
      // Scramble, net: every teammate plays off the team handicap (scramble.gs). Anything else: no override.
      var thc = null;
      if ((fmt === 'scr' || fmt === 'alt' || fmt === 'tri') && hcp === 'net') thc = scrWriteHcps_(t, teams, fmt === 'alt' || fmt === 'tri'); else scrClearHcps_(t);

      var stable = c.count === 'stable' && fmt !== 'scr' && fmt !== 'alt' && fmt !== 'tri' && fmt !== 'ass' && fmt !== 'mix' && !six;
      tg.getRange('B1').setValue(stable ? 'Stableford' : 'Net');
      tg.getRange('B2').setValue('Total');
      if (game && !mix) tg.getRange('B3').setValue(game); else tg.getRange('B3').clearContent();
      // Ghost: drawn now (the start of the round) from the players who aren't on the ghost's team. A save that keeps the
      // ghost on the same team keeps the same draw. His name goes in the ghost's slot on Team Game, so the sheet counts
      // his round for both teams.
      // Part 2 (Dec 5): c.ghostWhen 'end' = no draw yet; the slot stays empty until Ty spins the wheel (op ghostSpin).
      var ghost = null, gWhen = c.ghostWhen === 'end' ? 'end' : 'start';
      if (gN) {
        var elig = players.filter(function (x) { return teams[gT].indexOf(x) < 0; });
        var prev = nightCfgNow_(ss), pg = prev && prev.ghost;
        var keep = pg && pg.team === gT && (pg.when || 'start') === gWhen && (gWhen === 'end' ? (!pg.name || elig.indexOf(pg.name) >= 0) : elig.indexOf(pg.name) >= 0);
        if (keep) ghost = pg;
        else if (gWhen === 'end') ghost = { team: gT, when: 'end', name: '', spin: null };
        else ghost = { team: gT, when: 'start', name: elig[Math.floor(Math.random() * elig.length)], at: new Date().toISOString(), by: user.name };
      }
      NIGHT_TEAM_ROWS_.forEach(function (row, k) {
        var tm = (mix ? [] : teams[k] || []).map(function (x) { return x === GHOST_ ? (ghost && ghost.name ? ghost.name : '') : x; }), v = [];
        for (var j = 0; j < 4; j++) v.push([tm[j] || '']);
        tg.getRange(row, 2, 4, 1).setValues(v);
      });

      var pots = c.pots || {}, tie = c.tie || {};
      var tb = (c.tb || []).filter(function (x) { return ['putts', 'net', 'split'].indexOf(x) >= 0; });
      var cfg = {
        night: agentNight_(t), fmt: fmt, hcp: hcp, allow: allow, sides: sides, game: game,
        count: stable ? 'stable' : 'net',
        pots: { team: sides === 'none' ? 0 : nightNum_(pots.team, 0, 50, 5), low: fmt === 'own' ? nightNum_(pots.low, 0, 50, 0) : 0,
          skins: fmt === 'own' ? nightNum_(pots.skins, 0, 50, 0) : 0,   // Dec 30: own ball Skins
          wolf: fmt === 'own' ? nightNum_(pots.wolf, 0, 50, 0) : 0,   // Jan 1: Wolf
          lputt: nightNum_(pots.lputt, 0, 50, 0), hputt: nightNum_(pots.hputt, 0, 50, 0) },   // Dec 4: putting side bets, $ a man (0 = off)
        tie: { team: tie.team === 'split' ? 'split' : 'tb', low: 'split' },
        tb: tb.length ? tb : ['putts', 'split'],
        teams: teams, by: user.name, at: new Date().toISOString()
      };
      if (thc) cfg.thc = thc;
      if (ghost) cfg.ghost = ghost;
      if (six) cfg.six = six;
      if (h2h) cfg.h2h = h2h;
      if (mix) cfg.mix = mix;
      cfg.over = nightOver_(c.over, nine);
      cfg.fun = nightFun_(c.fun, cfg.pots, fmt);
      if (cfg.pots.skins || cfg.fun.skins) cfg.skinLeft = c.skinLeft === 'back' ? 'back' : 'split';   // Dec 30: leftover skins: shared by the winners, or money back
      nightWolf_(cfg, c.wolf, players);   // Jan 1: Wolf's order, checked up top
      if (fmt === 'ass' || mix) cfg.sha = nightNum_(c.sha, 0.5, 1, 0.85);   // shamble % for holes 13-18
      apiProps_().setProperty(NIGHT_KEY_, JSON.stringify(cfg));
      SpreadsheetApp.flush();
      return { ok: true, night: cfg };
    } finally { lock.releaseLock(); }
  } catch (err) { return { ok: false, error: String(err && err.message || err) }; }
}

/** End of a set-up casual night: keep the team result (with the setup, for Earnings) and post the rounds. */
function nightFinish_(ss, b) {
  var cfg = nightCfgNow_(ss);
  if (!cfg) return { ok: false, error: 'No night setup is saved for tonight.' };
  var t = ss.getSheetByName('Tonight'), d = t.getRange('B1').getValue();
  var key = Utilities.formatDate(d, ss.getSpreadsheetTimeZone(), 'yyyy-MM-dd');
  var saved = false;
  // Dec 24: every bet of the night as the app's Settle up has it, { game: { player: [won, paid] } }. Earnings uses it as it is.
  var money = nightMoney_(b && b.money, t), h2 = cfg.h2h && b && b.h2h && b.h2h.won ? b.h2h : null;
  var withMoney = function (s) { if (money) s.money = money; if (h2) s.h2h = { won: h2.won, lost: h2.lost || {}, list: (h2.list || []).slice(0, 12) }; s.cfg = cfg; return s; };
  var tm = cfg.sides === 'six' || cfg.fmt === 'ass' || cfg.fmt === 'mix' ? null : faTeams_();
  // Dec 5 (Ty): Six-six-six has no Team Game teams; the app works out each six (six.js) and sends the result:
  // b.six = { won: { name: $ }, paid: $ a man, segs: [{ pairs, tot, res, win, stake }] }. Kept with the setup for Earnings.
  if (cfg.sides === 'six') {
    var sx = b && b.six, won = {}, okSix = sx && sx.won && typeof sx.won === 'object';
    if (okSix) (cfg.six || []).forEach(function (p) { won[p] = Math.max(0, Number(sx.won[p]) || 0); });
    if (okSix) {
      teamSnapSave_(ss, key, withMoney({ game: 'Six-six-six (' + cfg.game + ')', scoring: cfg.hcp === 'gross' ? 'Gross' : 'Net', six: { won: won, paid: Number(sx.paid) || 0, segs: (sx.segs || []).slice(0, 3) }, teams: [], cfg: cfg }));
      saved = true;
    }
  } else if (cfg.fmt === 'ass') {
    // Dec 5 (Ty): ASS: the app works out the points (ass.js) and sends b.ass = { won: { name: $ }, paid, pts, teams, winners, tb, left }.
    var as = b && b.ass, aw = {};
    if (as && as.won && typeof as.won === 'object') {
      (cfg.teams || []).forEach(function (t) { t.forEach(function (p) { aw[p] = Math.max(0, Number(as.won[p]) || 0); }); });
      teamSnapSave_(ss, key, { game: 'ASS', scoring: cfg.hcp === 'gross' ? 'Gross' : 'Net', ass: { won: aw, paid: Number(as.paid) || 0, pts: (as.pts || []).slice(0, 4), teams: cfg.teams, winners: as.winners || [], tb: as.tb || null, left: as.left || null, done: !!as.done }, teams: [], cfg: cfg });
      saved = true;
    }
  } else if (tm && tm.snap) { teamSnapSave_(ss, key, withMoney(tm.snap)); saved = true; }
  else if (money || h2) { teamSnapSave_(ss, key, withMoney({ game: cfg.fmt === 'mix' ? 'Mix it up' : '', scoring: cfg.hcp === 'gross' ? 'Gross' : 'Net', teams: [] })); saved = true; }
  var posted = nightPost_(ss, cfg.fmt === 'own');
  return { ok: true, night: cfg, teamSaved: saved, posted: posted.posted, skipped: posted.skipped };
}

/** Post Tonight's rounds to the Round Log with no prompts (same rows as League > Post tonight's scores).
 *  countsOk false = never count for handicaps (team formats). Players already posted for the date are skipped. */
function nightPost_(ss, countsOk) {
  var t = ss.getSheetByName('Tonight'), log = ss.getSheetByName('Round Log');
  var date = t.getRange('B1').getValue(), course = t.getRange('B2').getValue(), nine = t.getRange('B3').getValue();
  var holes = t.getRange('B4').getValue(), roundType = t.getRange('B7').getValue() || 'League';
  var holeNums = t.getRange('E5:V5').getValues()[0];
  var rows = t.getRange('A10:AE25').getValues();
  var tz = ss.getSpreadsheetTimeZone(), dk = Utilities.formatDate(date, tz, 'yyyy-MM-dd');
  var last = log.getLastRow(), already = {};
  if (last > 1) log.getRange(2, 1, last - 1, 3).getValues().forEach(function (r) {
    if (r[0] instanceof Date && Utilities.formatDate(r[0], tz, 'yyyy-MM-dd') === dk) already[r[1] + '|' + r[2]] = true;
  });
  var stamp = Utilities.formatDate(new Date(), tz, 'M/d/yyyy h:mm a');
  var out = [], skipped = [];
  rows.forEach(function (r) {
    var name = r[0], thru = r[23];
    if (!name || !thru) return;
    if (already[name + '|' + roundType]) { skipped.push(name); return; }
    var byHole = []; for (var i = 0; i < 18; i++) byHole.push('');
    for (var k = 0; k < 18; k++) { var h = holeNums[k]; if (h !== '' && r[4 + k] !== '') byHole[h - 1] = r[4 + k]; }
    var counts = countsOk && r[28] !== '';
    out.push([date, name, roundType, course, nine, holes, r[1], r[2], r[3]].concat(byHole)
      .concat([r[24], r[25], r[26], r[22], r[27], r[28], counts, 'Posted ' + stamp + (countsOk ? '' : ' (team format: not for handicap)')]));
  });
  if (out.length) log.getRange(last + 1, 1, out.length, out[0].length).setValues(out);
  return { posted: out.length, skipped: skipped };
}


// ===================================================================
// Ghost player, part 2 (Dec 5, 2026): the ghost is drawn at the END with a spin of the wheel (ghost-player.md).
//   op 'ghostReady' { odds: [{ name, total, result, place }] }: tells the booth and the TV wheel a spin is coming;
//                   the odds (what the ghost's team gets with each possible draw) are worked out in the app.
//   op 'ghostSpin':  draws the ghost (random, from the players not on the ghost's team), writes his name into the
//                    ghost's slot on Team Game so the sheet counts his round twice, and marks the spin done.
//   op 'ghostUndo':  takes the draw back (empty slot, no spin), e.g. if it was spun by mistake.
// GET ?api=ghost -> { night } (cheap, no board build) for the TV wheel page and the booth.
// ===================================================================
function ghostOp_(ss, b, user) {
  if (b.op === 'ghostOn' || b.op === 'ghostOff') return lgSet_(ss, b, user);
  // Dec 7 (Ty): the same spin works on a league night (lgNow_ below); a casual night's saved setup comes first.
  var cfg = nightCfgNow_(ss), lg = cfg ? null : lgNow_(ss), N = cfg || lg;
  if (!N || !N.ghost) return { ok: false, error: 'There is no ghost tonight.' };
  var g = N.ghost;
  if (g.when !== 'end') return { ok: false, error: 'Tonight\'s ghost was drawn at the start.' };
  var t = ss.getSheetByName('Tonight'), tg = ss.getSheetByName('Team Game');
  var slotRow = function () {
    if (lg) return g.row;
    var tm = (cfg.teams || [])[g.team] || [], j = tm.indexOf(GHOST_);
    return j < 0 ? 0 : NIGHT_TEAM_ROWS_[g.team] + j;
  };
  if (b.op === 'ghostReady') {
    if (g.name) return { ok: false, error: 'The ghost has already been drawn.' };
    var odds = (b.odds || []).slice(0, 16).map(function (o) {
      return { name: String(o.name || ''), total: o.total === null || o.total === undefined ? null : Number(o.total),
        result: ['win', 'tie', 'lose'].indexOf(o.result) >= 0 ? o.result : '', place: Number(o.place) || 0 };
    }).filter(function (o) { return o.name; });
    g.spin = { state: 'ready', at: new Date().toISOString(), odds: odds, by: user.name };
  } else if (b.op === 'ghostSpin') {
    if (g.name) return { ok: false, error: 'The ghost has already been drawn.' };
    var players = t.getRange('A10:A25').getDisplayValues().map(function (r) { return String(r[0]).trim(); }).filter(String);
    var mine = (N.teams || [])[g.team] || [];
    var elig = players.filter(function (x) { return mine.indexOf(x) < 0; });
    if (!elig.length) return { ok: false, error: 'Nobody can be drawn.' };
    g.name = elig[Math.floor(Math.random() * elig.length)];
    g.spin = { state: 'spun', at: (g.spin && g.spin.at) || new Date().toISOString(), spunAt: new Date().toISOString(), odds: (g.spin && g.spin.odds) || [], by: user.name };
    var r = slotRow(); if (r) tg.getRange(r, 2).setValue(g.name);
  } else {
    var r2 = slotRow(); if (r2) tg.getRange(r2, 2).clearContent();
    g.name = ''; g.spin = null;
  }
  if (lg) {
    var raw = lgRaw_(); raw.ghost.name = g.name; raw.ghost.spin = g.spin;
    apiProps_().setProperty(LGHOST_KEY_, JSON.stringify(raw));
  } else {
    cfg.ghost = g;
    apiProps_().setProperty(NIGHT_KEY_, JSON.stringify(cfg));
  }
  SpreadsheetApp.flush();
  try { boardBust_(); } catch (e) {}
  return { ok: true, league: !!lg, night: lg ? lgNow_(ss) : cfg };
}
function apiGhost_() { return { ok: true, night: nightCfgNow_() || lgNow_() }; }

// ===================================================================
// Ghost player on a LEAGUE night (Dec 7, 2026, Ty). Until now Ty left one man without a partner on the Team Game tab
// and picked the partner by hand after the round. Now: Ty sets the teams on the tab as usual, then turns the ghost on
// for the short team in the app (Admin > Night setup). The spin, the TV wheel and the booth are the casual-night ones.
//   Script Property LGHOST = { night, ghost: { block (0-4), row (the empty Team Game row the drawn name goes in),
//                              when: 'end', name, spin }, by, at }
//   op 'ghostOn' { player (anyone on the short team) or block }: put the ghost on that team (its first empty row).   op 'ghostOff': no ghost.
// lgNow_ returns it in the same shape as a casual setup (teams with the 'Ghost' token, ghost.team = index into teams),
// read fresh from the Team Game tab, so the wheel page and the booth need no changes. If Ty types a name into the
// ghost's row by hand, that name is the ghost (ghost.hand = true) and the spin is off.
// Board feed: d.lg (d.night stays null on a league night).  Team alert: held until the wheel has landed (notifyFinal_).
// ===================================================================
var LGHOST_KEY_ = 'LGHOST';
function lgRaw_() { try { return JSON.parse(apiProps_().getProperty(LGHOST_KEY_) || 'null'); } catch (e) { return null; } }

/** The five Team Game blocks as they are now: [{ k, cells: [{ row, name }] x 4 }]. */
function lgBlocks_(tg) {
  var first = NIGHT_TEAM_ROWS_[0], last = NIGHT_TEAM_ROWS_[NIGHT_TEAM_ROWS_.length - 1] + 3;
  var v = tg.getRange(first, 2, last - first + 1, 1).getDisplayValues();
  return NIGHT_TEAM_ROWS_.map(function (row, k) {
    var cells = [];
    for (var j = 0; j < 4; j++) cells.push({ row: row + j, name: String(v[row - first + j][0]).trim() });
    return { k: k, cells: cells };
  });
}

/** Tonight's league-night ghost, or null (none, another night, or a casual night). */
function lgNow_(ss) {
  var c = lgRaw_(); if (!c || !c.night || !c.ghost) return null;
  ss = ss || SpreadsheetApp.getActive() || SpreadsheetApp.openById(LEAGUE_SHEET_ID);
  var t = ss.getSheetByName('Tonight');
  if (c.night !== agentNight_(t)) return null;
  if (String(t.getRange('B7').getDisplayValue()) === 'Casual') return null;
  var tg = ss.getSheetByName('Team Game'), g = c.ghost, bl = lgBlocks_(tg), top = tg.getRange('B1:B3').getDisplayValues();
  var blk = bl[g.block]; if (!blk) return null;
  var cell = blk.cells.filter(function (x) { return x.row === g.row; })[0]; if (!cell) return null;
  var name = g.name || '', hand = false;
  if (cell.name !== name) { name = cell.name; hand = !!name; }   // typed in (or cleared) on the sheet by hand
  var teams = [], team = -1, mates = [];
  bl.forEach(function (b) {
    var tm = [];
    b.cells.forEach(function (x) {
      if (b.k === g.block && x.row === g.row) tm.push(GHOST_);
      else if (x.name) { tm.push(x.name); if (b.k === g.block) mates.push(x.name); }
    });
    if (b.k === g.block) team = teams.length;
    if (tm.length) teams.push(tm);
  });
  if (!mates.length) return null;   // nobody is on the ghost's team any more
  return { night: c.night, league: true, fmt: 'own', hcp: 'net', allow: 1, sides: 'fixed',
    game: String(top[2][0] || ''), count: String(top[0][0]) === 'Stableford' ? 'stable' : 'net',
    pots: { team: 5, low: 5, lputt: 0, hputt: 0 }, tie: { team: 'tb', low: 'split' }, tb: ['net', 'putts'],
    teams: teams, ghost: { team: team, block: g.block, row: g.row, when: 'end', name: name, hand: hand, mates: mates,
      spin: hand || name !== (g.name || '') ? null : (g.spin || null) },
    by: c.by, at: c.at };
}

function lgSet_(ss, b, user) {
  var t = ss.getSheetByName('Tonight'), tg = ss.getSheetByName('Team Game');
  if (b.op === 'ghostOff') {
    apiProps_().deleteProperty(LGHOST_KEY_);
    try { boardBust_(); } catch (e) {}
    return { ok: true, league: true, night: null };
  }
  if (String(t.getRange('B7').getDisplayValue()) === 'Casual') return { ok: false, error: 'On a casual night the ghost is picked in the night setup.' };
  if (!(t.getRange('B1').getValue() instanceof Date)) return { ok: false, error: 'Tonight has no date yet.' };
  var bl = lgBlocks_(tg), k = b.block === undefined || b.block === null ? -1 : Number(b.block);
  var named = function (x) { return x.cells.filter(function (c) { return c.name; }); };
  // the app sends one player on the short team (b.player); his block with an empty row is the one
  if (k < 0 && b.player) bl.forEach(function (x) { if (k < 0 && x.cells.some(function (c) { return c.name === String(b.player); }) && x.cells.some(function (c) { return !c.name; })) k = x.k; });
  var blk = bl[k];
  if (!blk || !named(blk).length) return { ok: false, error: 'That team has nobody on it yet. Set the teams on the Team Game tab first.' };
  if (bl.filter(function (x) { return named(x).length; }).length < 2) return { ok: false, error: 'The ghost needs at least 2 teams.' };
  var free = blk.cells.filter(function (c) { return !c.name; })[0];
  if (!free) return { ok: false, error: 'That team is already full.' };
  var c = { night: agentNight_(t), ghost: { block: k, row: free.row, when: 'end', name: '', spin: null }, by: user.name, at: new Date().toISOString() };
  apiProps_().setProperty(LGHOST_KEY_, JSON.stringify(c));
  try { boardBust_(); } catch (e) {}
  return { ok: true, league: true, night: lgNow_(ss) };
}
