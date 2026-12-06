// ===================================================================
// Cursed putts (LIVE Dec 4, 2026, web app version 94). A GSPro auto-putt 3-putt can secretly be a 4- or 5-putt.
// The Golf Score Agent rolls (fixed by GSPro round + player + hole) and sends h.curse (4|5), h.firstPuttFt and
// h.autoPutt with RAW gross and putts. agentSave_ adds the strokes only while the switch is on
// (Script Property CURSED_ON = '1', set from Admin home in the app: POST { action: 'cursed', token, on }).
// GSPro Log column S "Cursed" holds 4 or 5; column T the first putt's length in feet.
//
// Edits made inside live Web.gs (not in this file):
//   AGENT_HEAD_      + 'Cursed', 'First putt (ft)'  (20 columns); agentLogSheet_ adds sheet columns when short
//   agentSave_       var curseOn = cursedOn_(), cursedNew = [];
//                    per hole: cursed = hole already logged by GSPro ? its column S : (curseOn ? h.curse : 0), only when h.putts === 3;
//                    g += cursed - 3; putts = cursed; res.cursed; res.text += '  ** CURSED n-PUTT: counts as g **';
//                    row gets [.., cursed || '', firstPuttFt]; after the writes: cursedNew.forEach(cursedAlert_)
//   agentPhonePutts_ new phone rows are 20 wide
//   agentHoleMap_    + cz (4|5); buildBoardData_ cards' holes + cz
//   getBoardData     d.cursed = { on: cursedOn_() }
//   doPost           action 'cursed' -> apiCursed_ (board is busted)
//   apiSave_         a non-admin can't lower a cursed hole (code 'cursed')
// ===================================================================
function cursedOn_() { return apiProps_().getProperty('CURSED_ON') === '1'; }

/** POST { action: 'cursed', token, on: true|false }  (admin only). Without "on" it just reports the switch. */
function apiCursed_(b) {
  try {
    var user = apiUser_(b.token);
    if (!user || !user.admin) return { ok: false, code: user ? 'denied' : 'auth', error: user ? 'Only Ty can change Cursed putts.' : 'Please sign in again.' };
    if (b.on !== undefined) apiProps_().setProperty('CURSED_ON', b.on ? '1' : '0');
    return { ok: true, on: cursedOn_() };
  } catch (err) { return { ok: false, error: String(err && err.message || err) }; }
}

/** Tonight's cursed hole for a player, or null: { n: 4|5, g: gross with the curse }. */
function cursedHole_(name, hole) {
  var ss = SpreadsheetApp.getActive() || SpreadsheetApp.openById(LEAGUE_SHEET_ID), hit = null;
  agentRows_(ss, true).forEach(function (r) {
    if (String(r[2]) === String(name) && Number(r[3]) === Number(hole) && Number(r[18])) hit = { n: Number(r[18]), g: Number(r[4]) };
  });
  return hit;
}

/** Push alert to every league member plus everyone on Tonight's card, once per night + player + hole. Called inside agentSave_'s lock. */
function cursedAlert_(ss, night, c) {
  var props = apiProps_(), k = 'ntf:cursed:' + night + ':' + c.player + ':' + c.hole;
  if (props.getProperty(k)) return false;
  props.setProperty(k, new Date().toISOString());
  var ft = Math.round(Number(c.firstPuttFt) || 0);
  var from = ft > 0 ? ' from ' + ft + (ft === 1 ? ' foot' : ' feet') : '';
  var heading, msg;
  if (c.cursed === 5) {
    heading = '🚨💀 FIVE-PUTT ALERT 💀🚨';
    msg = c.player + ' just FIVE-PUTTED hole ' + c.hole + from + '. GSPro says 3. The golf gods say 5. Make it a ' + c.gross + '. Someone check on him.';
  } else {
    heading = '💀 4-PUTT ALERT 💀';
    msg = c.player + ' just four-putted hole ' + c.hole + from + '. Screen says 3-putt. Reality says 4. That\'s a ' + c.gross + '.';
  }
  var names = [].concat(teeLeague_(ss) || []);
  ss.getSheetByName('Tonight').getRange('A10:A25').getValues().forEach(function (r) { if (r[0]) names.push(String(r[0])); });
  names = names.filter(function (v, i, a) { return v && a.indexOf(v) === i; });
  // Dec 6 (Ty): 4-putt alerts are no longer sent (push, email or News). The flag above still marks it as handled.
  return true;
}

/** Editor test: sends a fake 4-putt alert to Ty only. */
function notifyCursedTest() {
  Logger.log(notify_('💀 4-PUTT ALERT 💀 (test)', 'Ty just four-putted hole 7 from 38 feet. Screen says 3-putt. Reality says 4. That\'s a 7.', ['Ty']));
}
