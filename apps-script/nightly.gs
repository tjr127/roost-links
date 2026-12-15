// ===================================================================
// Nightly schedule (added Nov 22, 2026): Schedule tab > Nightly view.
// GET ?api=nightly                  -> the next league night (or the last one once the season is over)
// GET ?api=nightly&night=yyyy-MM-dd -> that night
// Returns { nights: [{ night, label }], night, label, course, nine, holes, matches: [{ a, b }], byes: [names] }
// where a / b = { name, index, tee, ch }. Index = the player's current index (Players I); tee = his Tee Choices
// pick for that night, else his Players-tab tees; ch = course handicap for that night's course and nine at that
// tee (same formula as tpBuild_ / Tonight column D). Pairs: regular, one-way and makeups (kind 'oneway' / 'makeup', A gets the result).
// Wired in apiGet_: else if (p.api === 'nightly') out = nightly_(p.night);
// Cached 5 minutes per night (key includes the Round Log row count, so posting scores shows results at once).
// Past nights (posted to the Round Log): each side also has pts = Stableford total; posted = true.
// ===================================================================
function rlLast0_(ss) { return ss.getSheetByName('Round Log').getLastRow(); }
function nightly_(want) {
  var ss = SpreadsheetApp.getActive() || SpreadsheetApp.openById(LEAGUE_SHEET_ID);
  var tz = ss.getSpreadsheetTimeZone();
  var today = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd');
  var cache = CacheService.getScriptCache();
  var ckey = 'nightly3|' + rlLast0_(ss) + '|' + (want || today);
  var hit = cache.get(ckey);
  if (hit) return JSON.parse(hit);

  var nights = [];
  ss.getSheetByName('Season').getRange('A2:E60').getValues().forEach(function (r) {
    var d = r[1], type = String(r[4] || '');
    if (!(d instanceof Date) || type === 'Off' || type === '') return;
    nights.push({ night: Utilities.formatDate(d, tz, 'yyyy-MM-dd'), date: d, course: String(r[2] || ''), nine: String(r[3] || ''),
      label: Utilities.formatDate(d, tz, 'EEE MMM d') + ' · ' + r[2] + (r[3] === 'Front' || r[3] === 'Back' ? ' ' + r[3] + ' 9' : '') });
  });
  nights.sort(function (a, b) { return a.night < b.night ? -1 : 1; });
  if (!nights.length) return { ok: true, nights: [], matches: [], byes: [] };

  var n = nights.filter(function (x) { return x.night === want; })[0] ||
    nights.filter(function (x) { return x.night >= today; })[0] || nights[nights.length - 1];

  var b = tpBuild_(ss, { key: n.night, date: n.date, course: n.course, nine: n.nine, casual: false, locked: true,
    label: n.label, lockText: '', teedOff: false });
  var idx = {};
  ss.getSheetByName('Players').getRange('A2:I40').getDisplayValues().forEach(function (p) {
    if (p[0]) idx[p[0]] = p[8] === '' ? '' : Number(p[8]);
  });
  // Posted results: Stableford per player from the Round Log rows for this night (column AD).
  var pts = {}, posted = false;
  var rl = ss.getSheetByName('Round Log'), rlLast = rl.getLastRow();
  if (rlLast > 1) rl.getRange(2, 1, rlLast - 1, 30).getValues().forEach(function (r) {
    if (!(r[0] instanceof Date) || !r[1] || Utilities.formatDate(r[0], tz, 'yyyy-MM-dd') !== n.night) return;
    posted = true;
    if (r[29] !== '') pts[String(r[1])] = Number(r[29]);
  });
  function side(name) {
    var p = b && b.players[name];
    var tee = p ? (p.pick || p.def) : '';
    return { name: name, index: idx[name] === undefined ? '' : idx[name], tee: tee, ch: p && tee ? p.chs[tee] : '', pts: pts[name] === undefined ? '' : pts[name] };
  }
  // Same rows as teePairs_, but keeps Player A on the left and the kind: 'oneway' (One-way row on the date)
  // or 'makeup' (row whose "plays on" is this night). Only Player A gets a result in both, so the arrow points A -> B.
  var pairs = [], seen = {}, playing = {};
  function k(v) { return v instanceof Date ? Utilities.formatDate(v, tz, 'yyyy-MM-dd') : ''; }
  ss.getSheetByName('Matches').getRange('A2:F200').getValues().forEach(function (m) {
    if (!m[2] || !m[3]) return;
    var onDate = k(m[0]) === n.night && !m[4] && !m[5];
    var makeup = k(m[4]) === n.night || k(m[5]) === n.night;
    if (!onDate && !makeup) return;
    var id = [m[2], m[3]].sort().join('|');
    if (seen[id]) return;
    seen[id] = true;
    pairs.push([String(m[2]), String(m[3]), makeup ? (/^one.?way$/i.test(String(m[1]).trim()) ? 'makeup' : 'makeup2') : /^one.?way$/i.test(String(m[1]).trim()) ? 'oneway' : '']);  // Nov 28: makeup2 = Regular makeup, both get a result
  });
  pairs.forEach(function (x) { playing[x[0]] = 1; playing[x[1]] = 1; });
  var out = {
    ok: true,
    nights: nights.map(function (x) { return { night: x.night, label: x.label }; }),
    night: n.night, label: n.label, course: n.course, nine: n.nine, holes: b ? b.holes : '', posted: posted,
    matches: pairs.map(function (x) { return { a: side(x[0]), b: side(x[1]), kind: x[2] }; }),
    byes: pairs.length ? teeLeague_(ss).filter(function (name) { return !playing[name]; }) : []
  };
  cache.put(ckey, JSON.stringify(out), 300);
  return out;
}
