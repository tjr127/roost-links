
// ===================================================================
// Lighter, faster data feed (added Nov 12, 2026).
// - The whole board is built at most once every 20 seconds and shared by every phone
//   (script cache). Any save through the app, the GSPro agent or the old page clears it.
// - live = Tonight's date is today: the app refreshes every minute when live, every 5 minutes otherwise.
// - The app sends the hashes of the handicap history and schedule it already has (have=...);
//   if they haven't changed they are left out of the reply and listed in `same`.
// The original builder is buildBoardData_ (renamed from getBoardData).
// ===================================================================
var BOARD_KEY_ = 'board|v1';
var BOARD_TTL_ = 20;  // seconds

// Nov 13: one rebuild at a time. While a rebuild runs, other requests get the last copy (board|stale, 10 min)
// instead of starting their own 12-second build. getBoardData(true) always builds (end-of-night alerts).
var BOARD_STALE_KEY_ = 'board|stale', BOARD_BUILD_KEY_ = 'board|building';

function getBoardData(fresh) {
  var cache = CacheService.getScriptCache();
  if (fresh !== true) {
    var hit = boardGet_(cache, BOARD_KEY_);
    if (hit) { try { return JSON.parse(hit); } catch (e) {} }
    // Nov 24: the 20 s copy just expired (no save since): hand back the last copy right away, flagged _stale,
    // and the phone fires a separate ?api=data&rebuild=1 that does the slow build. After a save (gen changed)
    // nobody gets the old copy: the first request builds fresh as before.
    var stale = boardGet_(cache, BOARD_STALE_KEY_);
    if (stale) {
      try {
        var sd = JSON.parse(stale);
        if (cache.get(BOARD_BUILD_KEY_)) return sd;
        if (sd._gen === boardGen_(cache)) { sd._stale = true; return sd; }
      } catch (e) {}
    }
  }
  cache.put(BOARD_BUILD_KEY_, '1', 30);
  var gen = boardGen_(cache);
  try {
    var d = buildBoardData_();
    d.live = boardLive_();
    d.nightTriples = true;   // Dec 29 (Ty): Triples is on in the app
    d._gen = gen;
    d._h = { handicaps: boardHash_(d.handicaps), schedule: boardHash_(d.schedule) };
    try { d.entry = entryInfo_(); } catch (x) { console.error(x); }
    try { d.seasonStats = seasonStats_(); } catch (x) { console.error(x); }  // Nov 13: Stats > Season stats
    try { d.news = newsFeed_(); } catch (x) { console.error(x); }  // Nov 13: News tab
    try { d.putts = puttsChallenge_(); } catch (x) { console.error(x); }  // Nov 13: weekly Low/High putts challenge
    try { d.puttStand = puttStandings_(); } catch (x) { console.error(x); }  // Nov 14: Standings > Putts (season putt standings)
    try {
      var s = JSON.stringify(d);
      // Nov 13: if a save cleared the board while this build ran, this copy may predate the save: return it, don't cache it.
      // Dec 4: the copy is kept in pieces (boardPut_), so the old 98,000-character limit is gone. The board was 89,670
      // characters on Dec 4 with six players and no scores; over the limit nothing was kept and every refresh was a full build.
      console.log('board size ' + s.length);
      if (s.length < 900000 && boardGen_(cache) === gen) { boardPut_(cache, BOARD_KEY_, s, BOARD_TTL_); boardPut_(cache, BOARD_STALE_KEY_, s, 21600); }
    } catch (e) {}
    return d;
  } finally { cache.remove(BOARD_BUILD_KEY_); }
}

// board|gen changes on every bust, so a build that started before a save knows not to cache its (older) result.
// Dec 4: Google's cache holds at most 100 KB per entry, so the board copy is stored as 30,000-character pieces plus a
// small '<key>|n' entry ("pieces:length"). boardGet_ returns null unless every piece is there and the length matches,
// and then the caller builds fresh, exactly as when there was no copy.
function boardPut_(cache, key, s, ttl) {
  var size = 30000, n = Math.ceil(s.length / size), o = {};   // 30,000 characters is under 100 KB even if every one took 3 bytes
  for (var i = 0; i < n; i++) o[key + '|' + i] = s.substr(i * size, size);
  o[key + '|n'] = n + ':' + s.length;
  cache.putAll(o, ttl);
}
function boardGet_(cache, key) {
  var meta = cache.get(key + '|n'); if (!meta) return null;
  var p = String(meta).split(':'), n = Number(p[0]), len = Number(p[1]), keys = [];
  if (!(n > 0)) return null;
  for (var i = 0; i < n; i++) keys.push(key + '|' + i);
  var got = cache.getAll(keys), s = '';
  for (var j = 0; j < n; j++) { var c = got[keys[j]]; if (c === undefined || c === null) return null; s += c; }
  return s.length === len ? s : null;
}

function boardGen_(cache) { return cache.get('board|gen') || '0'; }
function boardBust_() {
  try { var c = CacheService.getScriptCache(); c.put('board|gen', String(Date.now()) + Math.random(), 21600); c.remove(BOARD_KEY_ + '|n'); } catch (e) {}
}

function boardHash_(o) {
  var b = Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, JSON.stringify(o === undefined ? null : o), Utilities.Charset.UTF_8);
  return Utilities.base64EncodeWebSafe(b).slice(0, 12);
}

function boardLive_() {
  var ss = SpreadsheetApp.getActive() || SpreadsheetApp.openById(LEAGUE_SHEET_ID);
  var tz = ss.getSpreadsheetTimeZone();
  var d = ss.getSheetByName('Tonight').getRange('B1').getValue();
  return d instanceof Date && Utilities.formatDate(d, tz, 'yyyy-MM-dd') === Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd');
}

/** App data feed: leaves out handicaps / schedule when the phone already has the same version. */
function apiBoard_(p) {
  if (p.rebuild) {  // Nov 24: background rebuild kicked off by a phone that got a _stale copy
    var c = CacheService.getScriptCache();
    if (!c.get(BOARD_KEY_ + '|n') && !c.get(BOARD_BUILD_KEY_)) getBoardData(true);
    return { ok: true };
  }
  var d = getBoardData();
  var have = String(p.have || '');
  if (!have) return d;
  var same = [];
  have.split(',').forEach(function (kv) {
    var a = kv.split(':');
    if (d._h && a[0] && d._h[a[0]] && d._h[a[0]] === a[1]) { same.push(a[0]); delete d[a[0]]; }
  });
  d.same = same;
  return d;
}

// Nov 13: only clear the board when something changed. GSPro agent posts arrive after every shot and
// usually resend holes the sheet already has; app actions (sign-in, tee picks, saves) always clear it.
// AGENT_DIRTY_ is set at the end of agentSave_ (in Web.gs): any hole saved, GSPro Log row added/changed, or putts total written.
var AGENT_DIRTY_ = false;

function doPost(e) {
  AGENT_DIRTY_ = false;
  var isAction = false;
  try { var b = JSON.parse(e && e.postData ? e.postData.contents : '{}'); isAction = !!(b && b.action); } catch (x) {}
  try {
    if (isAction && b.action === 'entry') return ContentService.createTextOutput(JSON.stringify(apiEntry_(b))).setMimeType(ContentService.MimeType.JSON);
    if (isAction && b.action === 'message') return ContentService.createTextOutput(JSON.stringify(apiMessage_(b))).setMimeType(ContentService.MimeType.JSON);
    if (isAction && b.action === 'settings') return ContentService.createTextOutput(JSON.stringify(apiSettings_(b))).setMimeType(ContentService.MimeType.JSON);
    if (isAction && b.action === 'spot') return ContentService.createTextOutput(JSON.stringify(apiSpot_(b))).setMimeType(ContentService.MimeType.JSON);   // Dec 6: open spots
    if (isAction && b.action === 'bios') return ContentService.createTextOutput(JSON.stringify(apiBios_(b))).setMimeType(ContentService.MimeType.JSON);
    if (isAction && b.action === 'bio') return ContentService.createTextOutput(JSON.stringify(apiBioAdd_(b))).setMimeType(ContentService.MimeType.JSON);
    if (isAction && b.action === 'guestdraft') return ContentService.createTextOutput(JSON.stringify(apiGuestDraft_(b))).setMimeType(ContentService.MimeType.JSON);
    if (isAction && b.action === 'guestsave') return ContentService.createTextOutput(JSON.stringify(apiGuestSave_(b))).setMimeType(ContentService.MimeType.JSON);
    return doPost0_(e);
  } finally { if ((isAction && ['settings', 'bios', 'bio', 'guestdraft', 'guestsave'].indexOf(b.action) < 0) || AGENT_DIRTY_) boardBust_(); }  // settings bust only on a change; bios never touch the board
}

/** Score saves from the old script.google.com page (and the app, via apiSave_) clear it too. */
function saveScore(name, hole, gross, putts) {
  try { return saveScore0_(name, hole, gross, putts); } finally { boardBust_(); }
}
