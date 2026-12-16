// ===================================================================
// Open spots for bye players (added Dec 6, 2026). Ty's rules:
// - A spot opens when a reschedule leaves the opponent with an automatic fill-in one-way that night
//   (rsPlan_ rule 1: Matches row dated that night, One-way, Player A = stranded opponent O, column L = the player P
//   who moved away). One spot per dropout. If the fill-in goes away (P takes the reschedule back, or O is re-paired
//   with another stranded player), the spot goes away too.
// - Every bye player (league member with no match that night) gets a 'spot' alert and can get in line with a time
//   (Early / Late / Either). The line lives here, not on Tee Times, so people waiting aren't put in groups.
// - Ty adds someone (Admin > Schedule > Open spots): the fill-in row's Player B changes from X (the automatic fill-in)
//   to the added player, so O plays them instead (one-way, counts for O) and X keeps just his own match. The added
//   player's pick goes onto Tee Times. Undo puts X back.
// - An added player who taps Can't play after all (or whose pick is set to Out) is taken off; the spot reopens and the
//   next person in line is alerted (Ty too). When the last open spot is filled, everyone still in line is alerted.
// Store: Script Property os:<night> = { spots: [{id: 'O|P', o, p, x, at, by, byAt, alerted}], queue: [{n, c, t, at, added}] }.
// Calls: osSync_ after every applied reschedule / undo (apiReschedule_) and on the 5-minute timer (osTick_, which also
// sends alerts for spots made before that night became the next one). Feed: teeTimes_ adds t.os = osView_.
// API: action 'spot', op join | leave | add | undo | drop.
// Appended to the end of live Web.gs.
// ===================================================================
var OS_PROP_ = 'os:';

function osGet_(key) {
  var raw = apiProps_().getProperty(OS_PROP_ + key), s = null;
  try { s = raw ? JSON.parse(raw) : null; } catch (e) { s = null; }
  s = s || {};
  s.spots = s.spots || []; s.queue = s.queue || [];
  return s;
}
function osPut_(key, s) { apiProps_().setProperty(OS_PROP_ + key, JSON.stringify(s)); }

/** The next league night (never a casual round), with per-night times applied. */
function osNight_(ss) {
  var n = teeNight0_(ss);
  return n ? ntApply_(ss, n) : null;
}

/** Fill-in rows on the night: [{id, o, p, b, row}] (see the header). */
function osFills_(rows, key) {
  return rows.filter(function (m) {
    return m.date === key && !rsMoved_(m) && m.type === 'One-way' && m.orig && m.orig !== m.b &&
      rows.some(function (r) { return r.date === key && rsMoved_(r) && r.a === m.orig && r.orig === m.a; });
  }).map(function (m) { return { id: m.a + '|' + m.orig, o: m.a, p: m.orig, b: m.b, row: m.row }; });
}

/** League members with no match that night (no Matches row dated that night, no makeup played then). */
function osByes_(ss, rows, key) {
  var busy = {};
  rows.forEach(function (m) {
    if (m.date === key) { busy[m.a] = true; busy[m.b] = true; }
    if (m.on === key) { busy[m.a] = true; if (rsTwo_(m)) busy[m.b] = true; }
  });
  return teeLeague_(ss).filter(function (n) { return !busy[n]; });
}

function osQ_(s, n) { return s.queue.filter(function (q) { return q.n === n; })[0] || null; }
function osOpen_(s) { return s.spots.filter(function (x) { return !x.by; }); }
function osWaiting_(s) { return s.queue.filter(function (q) { return !q.added; }); }
function osDay_(ss, key, fmt) { return Utilities.formatDate(rsDate_(key), ss.getSpreadsheetTimeZone(), fmt || 'EEEE'); }

/** Tee Times pick for one player that night (upsert columns A-E). */
function osSetPick_(ss, key, name, choice, by) {
  var sh = teeSheet_(ss), r = teeRows_(ss, key)[name];
  var vals = [[key, name, choice, new Date(), by]];
  if (r) sh.getRange(r.row, 1, 1, 5).setValues(vals);
  else if (choice) sh.getRange(sh.getLastRow() + 1, 1, 1, 5).setValues(vals);
}

/** Bring the store in line with Matches: new fill-ins become spots, vanished ones are dropped. Returns the store. */
function osSync_(ss, key, quiet) {
  var tz = ss.getSpreadsheetTimeZone(), rows = rsRows_(ss, tz), s = osGet_(key), fills = osFills_(rows, key);
  var now = new Date().toISOString(), changed = false, gone = [];
  fills.forEach(function (f) {
    if (s.spots.some(function (x) { return x.id === f.id; })) return;
    s.spots.push({ id: f.id, o: f.o, p: f.p, x: f.b, at: now, by: '', byAt: '', alerted: false });
    changed = true;
  });
  s.spots = s.spots.filter(function (sp) {
    if (fills.some(function (f) { return f.id === sp.id; })) return true;
    gone.push(sp); changed = true; return false;
  });
  gone.forEach(function (sp) {
    if (!sp.by) return;
    var q = osQ_(s, sp.by); if (q) q.added = '';
    try { osSetPick_(ss, key, sp.by, '', 'Open spot'); } catch (e) { console.error(e); }
    if (!quiet) notify_(osDay_(ss, key) + '\'s spot is gone', sp.p + ' is playing after all, so the spot you had on ' + osDay_(ss, key, 'EEE MMM d') + ' is gone. You\'re back on your bye.', [sp.by], 'spot');
  });
  if (changed) osPut_(key, s);
  if (!quiet) osAlert_(ss, key, s);
  return s;
}

/** Sends the "spot opened up" alert for open spots not announced yet (next league night only, sign-up not closed). */
function osAlert_(ss, key, s) {
  var night = osNight_(ss);
  if (!night || night.key !== key) return;
  if (teeState0_(night) !== 'open') return;   // waits for that night's sign-up to open (players can't get in line before)
  var due = osOpen_(s).filter(function (x) { return !x.alerted; });
  if (!due.length) return;
  var rows = rsRows_(ss, ss.getSpreadsheetTimeZone());
  var inLine = s.queue.map(function (q) { return q.n; });
  var to = osByes_(ss, rows, key).filter(function (n) { return inLine.indexOf(n) < 0; });
  var who = due.map(function (x) { return x.p; }).join(' and ');
  var n = due.length, day = osDay_(ss, key), date = osDay_(ss, key, 'EEE MMM d');
  if (to.length) notify_(n > 1 ? n + ' spots opened up for ' + day : 'A spot opened up for ' + day,
    who + ' rescheduled, so there\'s room for ' + (n > 1 ? n + ' more' : 'one more') + ' on ' + date + '. You\'re on a bye: open the app to get in line. First in line is first in.', to, 'spot');
  due.forEach(function (x) { x.alerted = true; });
  osPut_(key, s);
}

/** 5-minute timer: keep the next night's spots current and announce any not yet announced. */
function osTick_(ss) {
  var night = osNight_(ss);
  if (!night) return;
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) return;
  try { osSync_(ss, night.key); } finally { lock.releaseLock(); }
}

/** Feed (inside teeTimes_): spots and the line for the next league night. */
function osView_(ss, key) {
  var tz = ss.getSpreadsheetTimeZone(), s = osGet_(key);
  if (!s.spots.length && !s.queue.length) return null;
  return {
    spots: s.spots.map(function (x) { return { id: x.id, o: x.o, p: x.p, x: x.x, by: x.by }; }),
    queue: s.queue.map(function (q, i) {
      return { n: q.n, c: q.c, t: q.t || '', at: Utilities.formatDate(new Date(q.at), tz, 'EEE h:mm a'), rank: i + 1, added: q.added || '' };
    }),
    byes: osByes_(ss, rsRows_(ss, tz), key)
  };
}

/** The added player for a spot comes off: fill-in goes back to X, pick set to Out, next in line alerted. */
function osDrop_(ss, key, s, name, user) {
  var sp = s.spots.filter(function (x) { return x.by === name; })[0];
  if (!sp) return false;
  var tz = ss.getSpreadsheetTimeZone(), f = osFills_(rsRows_(ss, tz), key).filter(function (x) { return x.id === sp.id; })[0];
  if (f) ss.getSheetByName('Matches').getRange(f.row, 4).setValue(sp.x);
  osSetPick_(ss, key, name, 'Out', user.name === name ? 'Player' : user.name);
  s.queue = s.queue.filter(function (q) { return q.n !== name; });
  sp.by = ''; sp.byAt = '';
  osPut_(key, s);
  var day = osDay_(ss, key), date = osDay_(ss, key, 'EEE MMM d'), next = osWaiting_(s)[0];
  rsLog_(ss, user, key, sp.o, name, key, name + ' can\'t play after all; ' + sp.o + ' is back to the one-way vs ' + sp.x + '. Spot open again.');
  if (next) notify_('A spot opened up again for ' + day, name + ' can\'t play, so the spot on ' + date + ' is open again and you\'re next in line. Ty will add you soon.', [next.n], 'spot');
  notify_('Needs Ty: open spot again', name + ' can\'t play ' + date + ' after all. ' + sp.o + ' is back to his fill-in vs ' + sp.x + '. ' + (next ? 'Next in line: ' + next.n + '.' : 'Nobody else is in line.'), API_ADMINS_, '');
  notify_(sp.o + ' plays ' + sp.x + ' again', name + ' can\'t play ' + date + ', so ' + sp.o + '\'s one-way is back to ' + sp.x + ' for now.', [sp.o, sp.x], 'resched');
  rsFresh_(ss, [key]);
  return true;
}

/** apiTee_ hook: an added player whose pick becomes Out (or blank) comes off the spot. */
function osDropIfFiller_(ss, name, user) {
  var night = osNight_(ss);
  if (!night) return;
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var s = osGet_(night.key);
    if (s.spots.some(function (x) { return x.by === name; })) osDrop_(ss, night.key, s, name, user);
  } finally { lock.releaseLock(); }
}

/** App: action 'spot'. */
function apiSpot_(req) {
  var user = apiUser_(req.token);
  if (!user) return { ok: false, code: 'auth', error: 'Please sign in again.' };
  var ss = SpreadsheetApp.getActive() || SpreadsheetApp.openById(LEAGUE_SHEET_ID);
  var night = osNight_(ss);
  if (!night) return { ok: false, error: 'No league night coming up.' };
  var key = night.key, tz = ss.getSpreadsheetTimeZone(), op = String(req.op || '');
  if (req.night && String(req.night) !== key) return { ok: false, error: 'That night is no longer the next league night. Pull down to refresh.' };
  var name = String(req.name || user.name);
  if (name !== user.name && !user.admin) return { ok: false, code: 'denied', error: 'You can only change your own spot.' };
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var s = osSync_(ss, key, true), state = teeState0_(night), now = new Date().toISOString();
    var day = osDay_(ss, key), date = osDay_(ss, key, 'EEE MMM d');
    var q = osQ_(s, name);
    if (op === 'join') {
      var c = String(req.choice || '');
      if (['Early', 'Late', 'Either'].indexOf(c) < 0) return { ok: false, error: 'Pick Early, Late or Either.' };
      if (!user.admin && state !== 'open') return { ok: false, code: 'locked', error: state === 'before' ? 'Sign-up for ' + day + ' isn\'t open yet.' : 'Sign-up for ' + day + ' is closed.' };
      if (q && q.added) return { ok: false, error: 'You\'re already in for ' + day + '.' };
      if (!q) {
        if (osByes_(ss, rsRows_(ss, tz), key).indexOf(name) < 0) return { ok: false, error: 'You already have a match on ' + day + '.' };
        if (!osOpen_(s).length) return { ok: false, code: 'full', error: 'All slots are full.' };
        q = { n: name, c: c, t: '', at: now, added: '' };
        s.queue.push(q);
      } else q.c = c;
      if (req.tees !== undefined) q.t = TP_TEES_.indexOf(String(req.tees)) >= 0 ? String(req.tees) : '';
      osPut_(key, s);
      rsFresh_(ss, [key]);
      return { ok: true, os: osView_(ss, key) };
    }
    if (op === 'leave') {
      if (!q) return { ok: true, os: osView_(ss, key) };
      if (q.added) return { ok: false, error: 'You\'re in for ' + day + '. Use Can\'t play after all instead.' };
      s.queue = s.queue.filter(function (x) { return x.n !== name; });
      osPut_(key, s);
      rsFresh_(ss, [key]);
      return { ok: true, os: osView_(ss, key) };
    }
    if (op === 'drop') {
      if (!osDrop_(ss, key, s, name, user)) return { ok: false, error: name + ' isn\'t in an open spot.' };
      return { ok: true, os: osView_(ss, key) };
    }
    if (!user.admin) return { ok: false, code: 'denied', error: 'Only Ty can fill open spots.' };
    var sp = s.spots.filter(function (x) { return x.id === String(req.spot || ''); })[0];
    if (!sp) return { ok: false, error: 'That spot is gone. Pull down to refresh.' };
    var f = osFills_(rsRows_(ss, tz), key).filter(function (x) { return x.id === sp.id; })[0];
    if (!f) return { ok: false, error: 'That spot is gone. Pull down to refresh.' };
    var sh = ss.getSheetByName('Matches');
    if (op === 'add') {
      if (sp.by) return { ok: false, error: 'That spot already went to ' + sp.by + '.' };
      if (!q || q.added) return { ok: false, error: name + ' isn\'t waiting in line.' };
      sh.getRange(f.row, 4).setValue(name);
      sp.by = name; sp.byAt = now; q.added = sp.id;
      osSetPick_(ss, key, name, q.c, user.name);
      if (q.t) { try { tpWrite_(ss, key, name, q.t, user.name); } catch (e) { console.error(e); } }
      osPut_(key, s);
      var time = q.c === 'Either' ? 'Early or Late' : q.c + ' (' + (TEE_TIMES_[q.c] || '') + ')';
      rsLog_(ss, user, key, sp.o, name, key, 'Open spot: ' + sp.o + ' plays ' + name + ' (one-way) instead of ' + sp.x + '.');
      notify_('You\'re in for ' + day, 'Ty added you for ' + date + ': you play ' + sp.o + ' (one-way, counts for ' + sp.o + '). You asked for ' + time + '.', [name], 'spot');
      notify_(sp.o + ' plays ' + name + ' on ' + day, sp.o + '\'s one-way on ' + date + ' is now vs ' + name + ' instead of ' + sp.x + '. ' + sp.x + ' keeps just his own match.', [sp.o, sp.x], 'resched');
      if (!osOpen_(s).length) {
        var left = osWaiting_(s).map(function (x) { return x.n; });
        if (left.length) notify_('The open spot for ' + day + ' was filled', name + ' got it. You\'re still in line if another spot opens on ' + date + '.', left, 'spot');
      }
      rsFresh_(ss, [key]);
      return { ok: true, os: osView_(ss, key) };
    }
    if (op === 'undo') {
      if (!sp.by) return { ok: true, os: osView_(ss, key) };
      var b = sp.by, bq = osQ_(s, b);
      sh.getRange(f.row, 4).setValue(sp.x);
      osSetPick_(ss, key, b, '', user.name);
      if (bq) bq.added = '';
      sp.by = ''; sp.byAt = '';
      osPut_(key, s);
      rsLog_(ss, user, key, sp.o, b, key, 'Open spot undone: ' + sp.o + ' is back to the one-way vs ' + sp.x + '.');
      notify_('Change of plan for ' + day, 'Ty took back adding you on ' + date + '. You\'re back in line for the open spot.', [b], 'spot');
      rsFresh_(ss, [key]);
      return { ok: true, os: osView_(ss, key) };
    }
    return { ok: false, error: 'Unknown request.' };
  } catch (e) {
    return { ok: false, error: String(e && e.message || e) };
  } finally { lock.releaseLock(); }
}
