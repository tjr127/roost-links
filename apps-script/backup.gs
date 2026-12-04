// backup.gs — nightly Supabase backup + keep-alive, weekly copy of the league sheet (Dec 4, 2026).
// See claude/backup-keepalive-brief.md. ES5 only (legacy Rhino runtime). No secrets in this file: the key comes from
// Script Property SUPABASE_AGENT_KEY.
//
// - backupNightly(): run by a daily timer (~4:30 AM ET, see setupBackupTrigger). Saves the database as
//   hershey-cup-db-YYYY-MM-DD.json in Drive folder "Roost Golf backups", keeps the newest 30.
//   On Sundays also copies the league sheet ("League sheet backup YYYY-MM-DD"), keeps the newest 8.
//   The database read is also the Supabase Free-plan keep-alive.
// - Failures: console.error + an admin alert through notify_ (in Web.gs) so a silent failure can't run for weeks.
// - Older copies are moved to Drive's trash (recoverable for 30 days), not deleted outright.
// - Last result is kept in Script Property BACKUP_LAST (JSON) for a quick check.

var BACKUP_FOLDER_NAME_ = 'Roost Golf backups';
var BACKUP_DB_KEEP_ = 30;
var BACKUP_SHEET_KEEP_ = 8;
var BACKUP_SHEET_ID_ = '1h__Q-MDZ41AnGebD4s5Rl0NDrbiyAQy82kgPNabnYGQ';
var BACKUP_URL_ = 'https://mrnoxorwnhudckkipuzj.supabase.co/functions/v1/api/backup';
var BACKUP_DB_RE_ = /^hershey-cup-db-\d{4}-\d{2}-\d{2}\.json$/;
var BACKUP_SHEET_RE_ = /^League sheet backup \d{4}-\d{2}-\d{2}$/;

function backupNightly() {
  return backupRun_({});
}

// opt: dbKeep, sheetKeep, forceSheet (copy the sheet even if not Sunday), key (override, for the failure test)
function backupRun_(opt) {
  opt = opt || {};
  var tz = Session.getScriptTimeZone() || 'America/New_York';
  var now = new Date();
  var day = Utilities.formatDate(now, tz, 'yyyy-MM-dd');
  var dbKeep = opt.dbKeep || BACKUP_DB_KEEP_;
  var sheetKeep = opt.sheetKeep || BACKUP_SHEET_KEEP_;
  var res = { at: now.toISOString(), ok: false };
  try {
    var folder = backupFolder_();
    var key = opt.key || PropertiesService.getScriptProperties().getProperty('SUPABASE_AGENT_KEY');
    if (!key) throw new Error('Script Property SUPABASE_AGENT_KEY is not set');

    var r = UrlFetchApp.fetch(BACKUP_URL_, {
      method: 'get', headers: { 'x-agent-key': key }, muteHttpExceptions: true
    });
    var code = r.getResponseCode();
    var text = r.getContentText();
    var j = null;
    try { j = JSON.parse(text); } catch (e) { j = null; }
    if (code !== 200 || !j || !j.ok || !j.tables) {
      throw new Error('Supabase /backup answered ' + code + ': ' + (j && j.error ? j.error : text.slice(0, 200)));
    }

    var name = 'hershey-cup-db-' + day + '.json';
    backupTrashByName_(folder, name);                        // a second run the same day replaces that day's file
    var file = folder.createFile(name, text, 'application/json');
    res.dbFile = name;
    res.bytes = file.getSize();
    res.counts = j.counts;
    res.dbTrashed = backupPrune_(folder, BACKUP_DB_RE_, dbKeep);

    var isSunday = Utilities.formatDate(now, tz, 'u') === '7';
    if (isSunday || opt.forceSheet) {
      var sname = 'League sheet backup ' + day;
      backupTrashByName_(folder, sname);
      DriveApp.getFileById(BACKUP_SHEET_ID_).makeCopy(sname, folder);
      res.sheetCopy = sname;
    }
    res.sheetTrashed = backupPrune_(folder, BACKUP_SHEET_RE_, sheetKeep);

    res.ok = true;
    console.log('Backup OK ' + JSON.stringify(res));
  } catch (err) {
    res.error = String(err && err.message ? err.message : err);
    console.error('Backup FAILED ' + JSON.stringify(res));
    backupAlert_(res.error);
  }
  try { PropertiesService.getScriptProperties().setProperty('BACKUP_LAST', JSON.stringify(res)); } catch (e2) {}
  return res;
}

function backupFolder_() {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('BACKUP_FOLDER_ID');
  if (id) {
    try {
      var f = DriveApp.getFolderById(id);
      if (!f.isTrashed()) return f;
    } catch (e) {}
  }
  var it = DriveApp.getRootFolder().getFoldersByName(BACKUP_FOLDER_NAME_);
  var folder = null;
  while (it.hasNext()) {
    var c = it.next();
    if (!c.isTrashed()) { folder = c; break; }
  }
  if (!folder) folder = DriveApp.createFolder(BACKUP_FOLDER_NAME_);
  props.setProperty('BACKUP_FOLDER_ID', folder.getId());
  return folder;
}

function backupTrashByName_(folder, name) {
  var it = folder.getFilesByName(name);
  while (it.hasNext()) it.next().setTrashed(true);
}

// Keeps the newest `keep` files whose names match re (names carry the date, so name order = date order).
function backupPrune_(folder, re, keep) {
  var files = [];
  var it = folder.getFiles();
  while (it.hasNext()) {
    var f = it.next();
    if (re.test(f.getName())) files.push(f);
  }
  files.sort(function (a, b) { return a.getName() < b.getName() ? 1 : a.getName() > b.getName() ? -1 : 0; });
  var trashed = [];
  for (var i = keep; i < files.length; i++) {
    trashed.push(files[i].getName());
    files[i].setTrashed(true);
  }
  return trashed;
}

function backupAlert_(msg) {
  try {
    notify_('Needs Ty: backup failed', 'Nightly backup failed: ' + msg, API_ADMINS_);   // push + News, admins only
  } catch (e) {
    console.error('Backup alert could not be sent: ' + e);
  }
}

// One daily timer around 4:30 AM (project time zone). Run once by hand from the editor.
function setupBackupTrigger() {
  var all = ScriptApp.getProjectTriggers();
  var kept = 0;
  for (var i = 0; i < all.length; i++) {
    if (all[i].getHandlerFunction() === 'backupNightly') ScriptApp.deleteTrigger(all[i]);
    else kept++;
  }
  if (kept >= 20) throw new Error('Project already has ' + kept + ' triggers (limit 20)');
  ScriptApp.newTrigger('backupNightly').timeBased().everyDays(1).atHour(4).nearMinute(30).create();
  console.log('Backup trigger set. Triggers now: ' + (kept + 1) + ', time zone ' + Session.getScriptTimeZone());
}

// ---- Tests (safe to run by hand) ----
function backupTestSheetCopy() { return backupRun_({ forceSheet: true }); }
// Adds two dated dummy files of each kind (older dates), then runs with limits of 1: only today's two copies stay.
function backupTestPrune() {
  var folder = backupFolder_();
  folder.createFile('hershey-cup-db-2000-01-01.json', '{"test":true}', 'application/json');
  folder.createFile('hershey-cup-db-2000-01-02.json', '{"test":true}', 'application/json');
  folder.createFile('League sheet backup 2000-01-01', 'test', 'text/plain');
  folder.createFile('League sheet backup 2000-01-02', 'test', 'text/plain');
  return backupRun_({ forceSheet: true, dbKeep: 1, sheetKeep: 1 });
}
function backupTestBadKey() { return backupRun_({ key: 'wrong-key-for-test' }); }
