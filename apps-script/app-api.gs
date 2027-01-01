
// ===================================================================
// Installable app (golf.rostlabs.com) API — added Nov 11, 2026.
// The app calls this web app with ?api=... (GET) or a JSON body with "action" (POST).
// Players sign in with their name and a 4-digit PIN (Ty's is 6 to 10 digits). Everyone can view everything;
// a player can only save their own scores, except admins (API_ADMINS_) who can save anyone's.
// PINs are stored hashed in Script Properties, never as typed.
// ===================================================================
var API_ADMINS_ = ['Ty'];
var API_INTERNAL_ = false;   // true while the app API is saving, so saveScore knows the call is signed in

function apiJson_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function apiGet_(e) {
  var p = e.parameter || {}, out;
  try {
    if (p.api === 'data') out = { ok: true, data: getBoardData() };
    else if (p.api === 'players') out = { ok: true, players: apiPlayers_() };
    else if (p.api === 'whoami') out = { ok: true, user: apiUser_(p.token) };
    else out = { ok: false, error: 'Unknown request' };
  } catch (err) {
    out = { ok: false, error: String(err && err.message || err) };
  }
  return apiJson_(out);
}

function apiPost_(req) {
  try {
    switch (req.action) {
      // Jan 1, 2027: PINs are only checked for the Supabase function "signin", which counts the wrong tries and does the locking.
      case 'login': return apiServer_(req) || apiLogin_(req.name, req.pin);
      case 'setup': return apiServer_(req) || apiSetup_(req.name, req.pin);
      case 'changepin': return apiServer_(req) || apiChangePin_(req.name, req.pin, req.next);
      case 'logout': apiProps_().deleteProperty('tok:' + String(req.token || '')); return { ok: true };
      case 'save': return apiSave_(req);
    }
    return { ok: false, error: 'Unknown action' };
  } catch (err) {
    return { ok: false, error: String(err && err.message || err) };
  }
}

function apiProps_() { return PropertiesService.getScriptProperties(); }

/** Nothing when the request carries the server key, otherwise the refusal. */
function apiServer_(req) {
  var key = apiProps_().getProperty('SUPABASE_AGENT_KEY');
  return key && String(req.key || '') === key ? null : { ok: false, code: 'old', error: 'Close the app and open it again to sign in.' };
}

function apiHash_(name, pin, salt) {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, salt + '|' + name + '|' + pin, Utilities.Charset.UTF_8);
  return bytes.map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join('');
}

function apiIsAdmin_(name) { return API_ADMINS_.indexOf(String(name)) >= 0; }

/** Active players (league members first, then guests) and whether each has set a PIN. */
function apiPlayers_() {
  var ss = SpreadsheetApp.getActive() || SpreadsheetApp.openById(LEAGUE_SHEET_ID);
  var rows = ss.getSheetByName('Players').getRange('A2:C40').getDisplayValues();
  var props = apiProps_().getProperties();
  var out = [];
  rows.forEach(function (r) {
    if (!r[0] || r[0] === 'Guest' || r[2] !== 'TRUE') return;
    out.push({ name: r[0], guest: r[1] === 'Guest', hasPin: !!props['pin:' + r[0]] });
  });
  out.sort(function (a, b) { return (a.guest ? 1 : 0) - (b.guest ? 1 : 0); });
  return out;
}

function apiCheckName_(name) {
  name = String(name || '');
  var ok = apiPlayers_().some(function (p) { return p.name === name; });
  if (!ok) throw new Error(name + ' is not an active player.');
  return name;
}

function apiCheckPin_(pin) {
  pin = String(pin || '');
  if (!/^\d{4}$/.test(pin)) throw new Error('The PIN must be 4 digits.');
  return pin;
}

function apiStorePin_(name, pin) {
  var salt = Utilities.getUuid();
  apiProps_().setProperty('pin:' + name, salt + ':' + apiHash_(name, pin, salt));
}
function apiPinIs_(name, pin) {
  var parts = String(apiProps_().getProperty('pin:' + name) || '').split(':');
  return parts.length === 2 && apiHash_(name, String(pin || ''), parts[0]) === parts[1];
}

function apiToken_(name) {
  var token = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
  apiProps_().setProperty('tok:' + token, JSON.stringify({ name: name, at: new Date().toISOString() }));
  return { ok: true, token: token, name: name, admin: apiIsAdmin_(name) };
}

function apiUser_(token) {
  if (!token) return null;
  var raw = apiProps_().getProperty('tok:' + String(token));
  if (!raw) return null;
  try { var t = JSON.parse(raw); return { name: t.name, admin: apiIsAdmin_(t.name) }; } catch (e) { return null; }
}

/** First-time setup: choose a PIN for a name that doesn't have one yet. */
function apiSetup_(name, pin) {
  name = apiCheckName_(name); pin = apiCheckPin_(pin);
  if (apiIsAdmin_(name)) return { ok: false, error: name + '\'s PIN is set from the League menu in the sheet.' };   // or anybody could claim the Admin pages
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    if (apiProps_().getProperty('pin:' + name)) return { ok: false, code: 'taken', error: name + ' already has a PIN. Enter it instead.' };
    apiStorePin_(name, pin);
  } finally { lock.releaseLock(); }
  return apiToken_(name);
}

/** Sign in with an existing PIN. The wrong tries are counted in Supabase, before it asks here. */
function apiLogin_(name, pin) {
  name = apiCheckName_(name);
  if (!apiProps_().getProperty('pin:' + name)) return { ok: false, code: 'nopin', error: name + ' hasn\'t set a PIN yet.' };
  if (!apiPinIs_(name, pin)) return { ok: false, code: 'wrong', error: 'Wrong PIN.' };
  return apiToken_(name);
}

/** Ty's longer PIN. Phones already signed in stay signed in. Safe to send twice. */
function apiChangePin_(name, pin, next) {
  name = String(name || ''); next = String(next || '');
  if (!apiIsAdmin_(name)) return { ok: false, error: 'Only Ty\'s PIN is changed here.' };
  if (!/^\d{6,10}$/.test(next)) return { ok: false, error: 'The new PIN needs 6 to 10 digits.' };
  if (apiPinIs_(name, next)) return { ok: true };
  if (!apiPinIs_(name, pin)) return { ok: false, code: 'wrong', error: 'Wrong PIN.' };
  apiStorePin_(name, next);
  return { ok: true };
}

/** Save a score from the app: players save their own; admins save anyone's. */
function apiSave_(req) {
  var user = apiUser_(req.token);
  if (!user) return { ok: false, code: 'auth', error: 'Please sign in again.' };
  if (String(req.name) !== user.name && !user.admin) return { ok: false, code: 'denied', error: 'You can only enter your own scores.' };
  if (!user.admin && !entryAllowed_(user.name)) return { ok: false, code: 'entryoff', error: 'Score entry is turned off for you. Ty is entering scores.' };
  API_INTERNAL_ = true;
  try {
    return { ok: true, result: saveScore(req.name, req.hole, req.gross, req.putts) };
  } finally { API_INTERNAL_ = false; }
}

/** League menu: clear a player's PIN (and sign them out everywhere) so they can choose a new one. */
function resetPlayerPin() {
  var ui = SpreadsheetApp.getUi();
  var r = ui.prompt('Reset a player\'s PIN', 'Player name exactly as on the Players tab:', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  var name = r.getResponseText().trim();
  var props = apiProps_(), all = props.getProperties(), n = 0;
  if (!all['pin:' + name]) { ui.alert(name + ' doesn\'t have a PIN set.'); return; }
  if (apiIsAdmin_(name)) {   // never left without one: whoever opened the app first could then claim the Admin pages
    var nw = ui.prompt('New PIN for ' + name, '6 to 10 digits. It works right away, and every phone signed in as ' + name + ' is signed out.', ui.ButtonSet.OK_CANCEL);
    if (nw.getSelectedButton() !== ui.Button.OK) return;
    var np = nw.getResponseText().trim();
    if (!/^\d{6,10}$/.test(np)) { ui.alert('That isn\'t 6 to 10 digits. Nothing was changed.'); return; }
    apiStorePin_(name, np);
  } else props.deleteProperty('pin:' + name);
  Object.keys(all).forEach(function (k) {
    if (k.indexOf('tok:') !== 0) return;
    try { if (JSON.parse(all[k]).name === name) { props.deleteProperty(k); n++; } } catch (e) {}
  });
  var un = apiUnlock_(name) ? '' : '\n\nIf the name is locked, it couldn\'t be unlocked just now. Use League > Unlock a player in a minute.';
  ui.alert((apiIsAdmin_(name) ? 'The new PIN is on. Sign in with it.' : 'PIN cleared for ' + name + '. They choose a new one next time they open the app.') + un);
}

/** Tells Supabase to drop the lock and the count of wrong tries. True when it did. */
function apiUnlock_(name) {
  try {
    var r = UrlFetchApp.fetch('https://mrnoxorwnhudckkipuzj.supabase.co/functions/v1/signin/unlock', { method: 'post', contentType: 'application/json', muteHttpExceptions: true,
      headers: { 'x-agent-key': apiProps_().getProperty('SUPABASE_AGENT_KEY') || '' }, payload: JSON.stringify({ name: name }) });
    return JSON.parse(r.getContentText()).ok === true;
  } catch (e) { return false; }
}

/** League menu: unlock a name after too many wrong PINs. The PIN stays the same. Also Ty's own way back in. */
function unlockPlayer() {
  var ui = SpreadsheetApp.getUi();
  var r = ui.prompt('Unlock a player', 'Player name exactly as on the Players tab (the PIN stays the same):', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  var name = r.getResponseText().trim();
  if (!apiPlayers_().some(function (p) { return p.name === name; })) { ui.alert(name + ' isn\'t an active player.'); return; }
  ui.alert(apiUnlock_(name) ? name + ' is unlocked and can sign in again.' : 'That didn\'t work. Try again in a minute.');
}

/**
 * League menu: turn score entry off on the old script.google.com page, so every score
 * typed on a phone goes through a PIN. Run it once everyone has the app. Run again to turn it back on.
 */
function toggleOldPageEntry() {
  var props = apiProps_(), off = props.getProperty('OLD_PAGE_SAVE') === 'off';
  props.setProperty('OLD_PAGE_SAVE', off ? 'on' : 'off');
  SpreadsheetApp.getUi().alert(off ? 'Score entry on the old page is ON again.' : 'Score entry on the old page is now OFF. Players must use the app (with their PIN).');
}
