// ===================================================================
// Night setup (Dec 4, 2026): the app's step-by-step casual night setup writes the night here.
// One saved setup at a time (Script Property NIGHT_CFG), tied to the night on Tonight B1 (its display text).
// It applies only while Tonight still shows that night; a league night or any other date ignores it.
//
// cfg = { night, fmt: 'own'|'sha'|'scr'|'alt', hcp: 'net'|'gross', allow: 0..1 (handicap allowance),
//         sides: 'none'|'fixed', game, count: 'net'|'stable', pots: { team, low, lputt, hputt }, tie: { team, low },
//         tb: ['putts'|'net'|'split', ...], teams: [[names], ...], thc: [team handicaps, Scramble only], by, at }
//
// What a save writes: Tonight B7 = Casual, B3 nine, A10:A25 players, B8 handicap % (blank = 100%; Tonight
// column D multiplies the course handicap by it); Team Game B1 scoring, B2 Total, B3 game, team blocks.
//
// Wired in live Web.gs:
//   doPost:       if (isAction && b.action === 'night') return ...apiNight_(b)...;   (board is busted by doPost)
//   getBoardData: try { d.night = nightCfgNow_(); } catch (x) { console.error(x); }
//   League.gs:    postTonight: team-format rounds are posted with Counts = FALSE; clearTonight also clears B8.
// ===================================================================
var NIGHT_KEY_ = 'NIGHT_CFG';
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
 *  op 'save':   { cfg, players: [names in card order], nine: 'Front'|'Back'|'18', teams: [[names], ...] }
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
    if (b.op === 'finish') return nightFinish_(ss);
    var lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try {
      if (b.op === 'clear') {
        apiProps_().deleteProperty(NIGHT_KEY_);
        t.getRange('B8').clearContent();
        scrClearHcps_(t);
        return { ok: true, night: null };
      }
      if (b.op !== 'save') return { ok: false, error: 'Unknown night request' };
      var c = b.cfg || {};
      var players = (b.players || []).map(function (x) { return String(x).trim(); }).filter(String);
      players = players.filter(function (x, i) { return players.indexOf(x) === i; });
      if (players.length < 2) return { ok: false, error: 'Pick at least 2 players.' };
      if (players.length > 16) return { ok: false, error: 'Tonight holds 16 players at most.' };
      if (!(t.getRange('B1').getValue() instanceof Date)) return { ok: false, error: 'Tonight has no date yet. Set the date and course on the Tonight tab first.' };
      var fmt = ['own', 'sha', 'scr', 'alt'].indexOf(c.fmt) >= 0 ? c.fmt : 'own';
      // Dec 4 (Ty): a team slot can hold the ghost ('Ghost'), a stand-in that fills an odd group (ghost-player.md).
      var teams = (b.teams || []).map(function (tm) { return (tm || []).map(String).filter(function (x) { return x === GHOST_ || players.indexOf(x) >= 0; }).slice(0, 4); })
        .filter(function (tm) { return tm.length; }).slice(0, 5);
      var gT = -1, gN = 0;
      teams.forEach(function (tm, k) { tm.forEach(function (x) { if (x === GHOST_) { gN++; gT = k; } }); });
      if (gN > 1) return { ok: false, error: 'One ghost a night.' };
      if (gN && (fmt === 'scr' || fmt === 'alt')) return { ok: false, error: 'The ghost only works when everyone plays his own ball (own ball or Shamble).' };
      if (gN && teams.length < 2) return { ok: false, error: 'The ghost needs at least 2 teams.' };
      var sides = teams.length ? 'fixed' : 'none';
      if (fmt !== 'own' && teams.length < 2) return { ok: false, error: 'A team format needs at least 2 teams.' };
      if (fmt === 'scr' && teams.some(function (tm) { return tm.length < 2; })) return { ok: false, error: 'Every scramble team needs at least 2 players.' };
      if (fmt === 'alt' && teams.some(function (tm) { return tm.length !== 2; })) return { ok: false, error: 'Alt Shot needs teams of exactly 2.' };
      var game = sides === 'none' ? '' : (fmt === 'scr' || fmt === 'alt') ? 'Min' : (NIGHT_GAMES_.indexOf(c.game) >= 0 ? c.game : 'Min');

      var cur = t.getRange('A10:A25').getDisplayValues().map(function (r) { return String(r[0]).trim(); }).filter(String);
      var hasScores = t.getRange('E10:V25').getDisplayValues().some(function (r) { return r.some(function (x) { return x !== ''; }); });
      var same = cur.join('|') === players.join('|');
      // Dec 4: changing only the teams reorders the players (the app lists them team by team). Same people, scores in:
      // keep the rows where they are, so their scores stay with them.
      var sameSet = cur.length === players.length && cur.slice().sort().join('|') === players.slice().sort().join('|');
      if (!same && sameSet && hasScores) { players = cur; same = true; }
      var nineNow = String(t.getRange('B3').getDisplayValue());
      var nine = ['Front', 'Back', '18'].indexOf(String(b.nine)) >= 0 ? String(b.nine) : nineNow;
      if (hasScores && (!same || nine !== nineNow)) return { ok: false, error: 'Scores are already in for tonight, so the players and holes can\'t change. Clear tonight\'s scores first.' };
      if (!same) {
        var col = []; for (var i = 0; i < 16; i++) col.push([players[i] || '']);
        t.getRange('A10:A25').setValues(col);
      }
      if (nine !== nineNow) t.getRange('B3').setValue(nine === '18' ? 18 : nine);
      t.getRange('B7').setValue('Casual');

      var hcp = c.hcp === 'gross' ? 'gross' : 'net';
      var allow = hcp === 'gross' ? 0 : (fmt === 'scr' || fmt === 'alt') ? 1 : nightNum_(c.allow, 0, 1, 1);
      if (allow === 1) t.getRange('B8').clearContent(); else t.getRange('B8').setValue(allow);
      // Scramble, net: every teammate plays off the team handicap (scramble.gs). Anything else: no override.
      var thc = null;
      if ((fmt === 'scr' || fmt === 'alt') && hcp === 'net') thc = scrWriteHcps_(t, teams, fmt === 'alt'); else scrClearHcps_(t);

      var stable = c.count === 'stable' && fmt !== 'scr' && fmt !== 'alt';
      tg.getRange('B1').setValue(stable ? 'Stableford' : 'Net');
      tg.getRange('B2').setValue('Total');
      if (game) tg.getRange('B3').setValue(game); else tg.getRange('B3').clearContent();
      // Ghost: drawn now (the start of the round) from the players who aren't on the ghost's team. A save that keeps the
      // ghost on the same team keeps the same draw. His name goes in the ghost's slot on Team Game, so the sheet counts
      // his round for both teams.
      var ghost = null;
      if (gN) {
        var elig = players.filter(function (x) { return teams[gT].indexOf(x) < 0; });
        var prev = nightCfgNow_(ss), pg = prev && prev.ghost;
        if (pg && pg.team === gT && elig.indexOf(pg.name) >= 0) ghost = pg;
        else ghost = { team: gT, name: elig[Math.floor(Math.random() * elig.length)], at: new Date().toISOString(), by: user.name };
      }
      NIGHT_TEAM_ROWS_.forEach(function (row, k) {
        var tm = (teams[k] || []).map(function (x) { return x === GHOST_ && ghost ? ghost.name : x; }), v = [];
        for (var j = 0; j < 4; j++) v.push([tm[j] || '']);
        tg.getRange(row, 2, 4, 1).setValues(v);
      });

      var pots = c.pots || {}, tie = c.tie || {};
      var tb = (c.tb || []).filter(function (x) { return ['putts', 'net', 'split'].indexOf(x) >= 0; });
      var cfg = {
        night: agentNight_(t), fmt: fmt, hcp: hcp, allow: allow, sides: sides, game: game,
        count: stable ? 'stable' : 'net',
        pots: { team: sides === 'none' ? 0 : nightNum_(pots.team, 0, 50, 5), low: fmt === 'own' ? nightNum_(pots.low, 0, 50, 0) : 0,
          lputt: nightNum_(pots.lputt, 0, 50, 0), hputt: nightNum_(pots.hputt, 0, 50, 0) },   // Dec 4: putting side bets, $ a man (0 = off)
        tie: { team: tie.team === 'split' ? 'split' : 'tb', low: 'split' },
        tb: tb.length ? tb : ['putts', 'split'],
        teams: teams, by: user.name, at: new Date().toISOString()
      };
      if (thc) cfg.thc = thc;
      if (ghost) cfg.ghost = ghost;
      apiProps_().setProperty(NIGHT_KEY_, JSON.stringify(cfg));
      SpreadsheetApp.flush();
      return { ok: true, night: cfg };
    } finally { lock.releaseLock(); }
  } catch (err) { return { ok: false, error: String(err && err.message || err) }; }
}

/** End of a set-up casual night: keep the team result (with the setup, for Earnings) and post the rounds. */
function nightFinish_(ss) {
  var cfg = nightCfgNow_(ss);
  if (!cfg) return { ok: false, error: 'No night setup is saved for tonight.' };
  var t = ss.getSheetByName('Tonight'), d = t.getRange('B1').getValue();
  var key = Utilities.formatDate(d, ss.getSpreadsheetTimeZone(), 'yyyy-MM-dd');
  var saved = false;
  var tm = faTeams_();
  if (tm && tm.snap) { tm.snap.cfg = cfg; teamSnapSave_(ss, key, tm.snap); saved = true; }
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
