// ===================================================================
// Notification preferences (added Dec 6, 2026): per player, per alert type, a Push and an Email switch.
// Stored in Script Properties as ntfPrefs:<Name> = {"push":{kind:bool}, "email":{kind:bool}}; anything not stored
// uses the defaults (push on, email off). Shown and changed in the app's Settings (apiSettings_ in settings.gs).
// Routing: notify_(heading, message, names, kind) -> ntfSend_ splits names into push and email lists.
// notifyOnce_ sets NTF_CUR_ from its flag ('open:…' -> open, 'teeoff:…'/'last:…' -> live, 'final…' -> results, ...).
// Alerts with no known kind (tests, "Needs Ty", backup failures) go by push to everyone named, as before.
// Admin > Message uses kind 'msg' inside apiMessage_.
// One-time seed (Ty, Dec 6): anyone with no working push subscription gets email switched on for every type whose
// emailDefault is true (run ntfSeedPushOff from the editor; it logs who it changed and skips anyone with saved prefs).
// Appended to the end of live Web.gs.
// ===================================================================
var NTF_KINDS_ = [
  { k: 'open', label: 'Sign-up open', desc: 'Pick your tee time for the next league night', league: true, emailDefault: true },
  { k: 'remind', label: 'Tee-time reminder', desc: 'Morning of, if you haven\'t picked yet', league: true, emailDefault: true },
  { k: 'groups', label: 'Groups set', desc: 'Early and late groups, with tees', league: true, emailDefault: true },
  { k: 'spot', label: 'Spots open', desc: 'A spot opens on a night you have a bye, and whether you got it', league: true, emailDefault: true },
  { k: 'live', label: 'Live night updates', desc: 'First group teed off, early group on the last hole', league: true, emailDefault: false },
  { k: 'results', label: 'Results', desc: 'League results, low net and putts, team game', league: true, emailDefault: true },
  { k: 'resched', label: 'Reschedules', desc: 'Your matches moving to a new night', league: true, emailDefault: true },
  { k: 'msg', label: 'Messages from Ty', desc: 'Notes Ty sends from the app', league: false, emailDefault: true, fixed: true }   // Dec 6 (Ty): always pushed, not in Settings
];
var NTF_CUR_ = '';
var NTF_CACHE_ = {};

function ntfKindDef_(k) { return NTF_KINDS_.filter(function (x) { return x.k === k; })[0] || null; }

function ntfFlagKind_(flag) {
  var p = String(flag || '').split(':')[0];
  return { open: 'open', remind: 'remind', teeoff: 'live', last: 'live', final: 'results', final2: 'results', final3: 'results' }[p] || '';
}

/** Full prefs for one player, defaults filled in: { push: {kind: bool}, email: {kind: bool}, saved: bool }. */
function ntfPrefs_(name) {
  if (NTF_CACHE_[name]) return NTF_CACHE_[name];
  var raw = apiProps_().getProperty('ntfPrefs:' + name), s = {};
  try { s = raw ? JSON.parse(raw) : {}; } catch (e) { s = {}; }
  var out = { push: {}, email: {}, saved: !!raw };
  // A type added later (e.g. 'spot', Dec 6) starts with email on for players who already get the default emails.
  var emailUser = !!s.email && NTF_KINDS_.some(function (d) { return d.emailDefault && s.email[d.k] === true; });
  NTF_KINDS_.forEach(function (d) {
    out.push[d.k] = s.push && typeof s.push[d.k] === 'boolean' ? s.push[d.k] : true;
    out.email[d.k] = s.email && typeof s.email[d.k] === 'boolean' ? s.email[d.k] : !!(d.emailDefault && emailUser);
  });
  return (NTF_CACHE_[name] = out);
}

function ntfSave_(name, prefs) {
  apiProps_().setProperty('ntfPrefs:' + name, JSON.stringify({ push: prefs.push, email: prefs.email }));
  prefs.saved = true;
  NTF_CACHE_[name] = prefs;
}

/** Is this channel on for this player and kind? Unknown kinds: push yes, email no (the old behaviour). */
function ntfOn_(name, kind, ch) {
  if (!ntfKindDef_(kind)) return ch === 'push';
  if (ntfKindDef_(kind).fixed && ch === 'push') return true;   // Dec 6: messages from Ty can't be turned off
  return !!ntfPrefs_(name)[ch][kind];
}

/** What the Settings card shows. Guests only see the types they can get. */
function ntfView_(name, league) {
  var p = ntfPrefs_(name);
  return {
    kinds: NTF_KINDS_.filter(function (d) { return !d.fixed && (league || !d.league); }).map(function (d) { return { k: d.k, label: d.label, desc: d.desc }; }),
    push: p.push, email: p.email
  };
}

/** Settings change: { k, ch: 'push' | 'email', on }. Returns an error string or ''. */
function ntfChange_(name, req) {
  var d = ntfKindDef_(String(req.k || '')), ch = String(req.ch || '');
  if (!d || d.fixed || (ch !== 'push' && ch !== 'email')) return 'Unknown notification setting.';
  var p = ntfPrefs_(name);
  p[ch][d.k] = !!req.on;
  ntfSave_(name, p);
  return '';
}

/** Short email subject from a push line, for alerts headed just "Roost Golf". */
function ntfSubject_(msg) {
  var s = String(msg || '').split(/(?<=[.!?])\s/)[0].trim();
  return s.length > 70 ? s.slice(0, 67).replace(/\s+\S*$/, '') + '…' : (s || 'Roost Golf');
}

/** Push to those with push on for this kind, email to those with email on. Returns a short status string. */
function ntfSend_(kind, heading, message, names) {
  names = (names || []).filter(function (n, i, a) { return n && a.indexOf(n) === i; });
  var known = !!ntfKindDef_(kind);
  var push = known ? names.filter(function (n) { return ntfOn_(n, kind, 'push'); }) : names;
  var mail = known ? names.filter(function (n) { return ntfOn_(n, kind, 'email'); }) : [];
  var r = push.length ? notify0_(heading, message, push) : 'push: nobody';
  if (mail.length) {
    try {
      var addr = emailFor_(mail), list = Object.keys(addr).map(function (n) { return addr[n]; });
      if (list.length) {
        var e = emailSend_(list, heading === 'Roost Golf' ? ntfSubject_(message) : heading, message);
        r += ' · email ' + e.sent + '/' + list.length;
      }
    } catch (err) { console.error(err); }
  }
  return r;
}

/** Editor, one time: email on (emailDefault types) for league members with no working push and no saved prefs. */
function ntfSeedPushOff() {
  var ss = SpreadsheetApp.getActive() || SpreadsheetApp.openById(LEAGUE_SHEET_ID);
  var key = apiProps_().getProperty('ONESIGNAL_API_KEY');
  var league = teeLeague_(ss), off = msgUnreachable_(key, league, null), changed = [];
  off.forEach(function (n) {
    var p = ntfPrefs_(n);
    if (p.saved) return;
    NTF_KINDS_.forEach(function (d) { if (d.emailDefault) p.email[d.k] = true; });
    ntfSave_(n, p);
    changed.push(n);
  });
  console.log('Push off: ' + (off.join(', ') || 'nobody') + ' | email turned on for: ' + (changed.join(', ') || 'nobody'));
  return changed;
}

/** Editor check: everyone's switches, one line each (P = push on, E = email on). */
function ntfShow() {
  var ss = SpreadsheetApp.getActive() || SpreadsheetApp.openById(LEAGUE_SHEET_ID);
  apiPlayers_().map(function (p) { return p.name; }).forEach(function (n) {
    var p = ntfPrefs_(n);
    console.log(n + (p.saved ? '' : ' (defaults)') + ': ' + NTF_KINDS_.map(function (d) {
      return d.k + '=' + (p.push[d.k] ? 'P' : '-') + (p.email[d.k] ? 'E' : '-');
    }).join(' '));
  });
}
