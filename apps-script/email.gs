// ===================================================================
// Email through Resend (added Dec 6, 2026). Plumbing only: no alert sends email yet.
// - Sending domain golf.rostlabs.com (Resend team "rostlabs", us-east-1; DNS at GoDaddy:
//   TXT resend._domainkey.golf, CNAME send.golf, CNAME rsend.golf). Mulligans uses mulligans.rostlabs.com
//   on the same Resend team, so the daily/monthly sending quota is shared.
// - Key: Script Property RESEND_API_KEY (League menu > "Set Resend key (email)…"). Never in code or the repo.
// - Optional Script Properties: EMAIL_FROM (default below), EMAIL_REPLY_TO (default Ty's Gmail).
// - Addresses come from the Players tab "Email" column (emailFor_).
// Appended to the end of live Web.gs; League.gs onOpen has the two menu items.
// ===================================================================
var EMAIL_FROM_DEFAULT_ = 'Roost Golf <league@golf.rostlabs.com>';
var EMAIL_REPLY_DEFAULT_ = 'tjr127@gmail.com';

/**
 * Send one email. to: an address (or array of addresses, each gets its own copy).
 * Returns { ok, sent, failed: [{ to, status, error }] }. Never throws.
 */
function emailSend_(to, subject, text, opt) {
  opt = opt || {};
  var props = apiProps_(), key = props.getProperty('RESEND_API_KEY');
  var list = [].concat(to || []).map(function (s) { return String(s || '').trim(); }).filter(String);
  if (!key) return { ok: false, sent: 0, failed: list.map(function (a) { return { to: a, status: 0, error: 'no key' }; }) };
  var from = props.getProperty('EMAIL_FROM') || EMAIL_FROM_DEFAULT_;
  var reply = props.getProperty('EMAIL_REPLY_TO') || EMAIL_REPLY_DEFAULT_;
  var html = opt.html || emailHtml_(subject, text, opt.link === undefined ? NOTIFY_URL_ : opt.link, opt.button);
  var sent = 0, failed = [];
  list.forEach(function (addr) {
    var body = { from: from, to: [addr], subject: subject, text: text + (opt.link === null ? '' : '\n\nOpen the app: ' + (opt.link || NOTIFY_URL_)), html: html };
    if (reply) body.reply_to = reply;
    var status = 0, err = '';
    // Resend allows a few requests a second: back off on 429 and 5xx.
    for (var tries = 0; tries < 5; tries++) {
      try {
        var res = UrlFetchApp.fetch('https://api.resend.com/emails', {
          method: 'post', contentType: 'application/json', muteHttpExceptions: true,
          headers: { Authorization: 'Bearer ' + key }, payload: JSON.stringify(body)
        });
        status = res.getResponseCode();
        if (status < 300) { err = ''; break; }
        err = res.getContentText().slice(0, 200);
        if (status !== 429 && status < 500) break;
      } catch (e) { status = 0; err = String(e).slice(0, 200); }
      Utilities.sleep(Math.min(8000, 700 * Math.pow(2, tries)));
    }
    if (status && status < 300) sent++; else failed.push({ to: addr, status: status, error: err });
    if (list.length > 1) Utilities.sleep(300);
  });
  return { ok: !failed.length, sent: sent, failed: failed };
}

/** Simple dark-on-light email body with an optional button to the app. */
function emailHtml_(title, text, link, button) {
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  return '<div style="font-family:Inter,Arial,sans-serif;max-width:480px;margin:0 auto;padding:20px;color:#141110">' +
    '<div style="font-size:12px;letter-spacing:.1em;text-transform:uppercase;color:#777">Roost Golf · Hershey Cup</div>' +
    '<h2 style="margin:6px 0 10px">' + esc(title) + '</h2>' +
    '<p style="font-size:15px;line-height:1.5;white-space:pre-line">' + esc(text) + '</p>' +
    (link ? '<p><a href="' + esc(link) + '" style="display:inline-block;background:#141110;color:#F5B13C;padding:10px 18px;border-radius:10px;text-decoration:none;font-weight:600">' + esc(button || 'Open Roost Golf') + '</a></p>' : '') +
    '<p style="font-size:12px;color:#777">Questions? Just reply to this email.</p></div>';
}

/** Players-tab emails for these names: { name: address } (blank addresses left out). */
function emailFor_(names) {
  var ss = SpreadsheetApp.getActive() || SpreadsheetApp.openById(LEAGUE_SHEET_ID);
  var sh = ss.getSheetByName('Players'), vals = sh.getDataRange().getDisplayValues();
  var ce = vals[0].indexOf('Email'), out = {};
  if (ce < 0) return out;
  vals.slice(1).forEach(function (r) { if (r[0] && r[ce] && (!names || names.indexOf(r[0]) >= 0)) out[r[0]] = r[ce]; });
  return out;
}

/** League menu: save the Resend API key. */
function emailSetKey() {
  var ui = SpreadsheetApp.getUi();
  var r = ui.prompt('Resend key', 'Paste a Resend API key (Sending access, domain golf.rostlabs.com):', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK || !r.getResponseText().trim()) return;
  apiProps_().setProperty('RESEND_API_KEY', r.getResponseText().trim());
  ui.alert('Saved. Try League > Send a test email to me.');
}

/** League menu (or Run in the editor): a test email to Ty's Players-tab address. Logs the result. */
function emailTest() {
  var to = emailFor_(API_ADMINS_)[API_ADMINS_[0]];
  var r = to ? emailSend_(to, 'Test email from Roost Golf', 'Email is set up for the league. Nothing sends automatically yet.') : { ok: false, error: 'No email on the Players tab for ' + API_ADMINS_[0] };
  console.log(JSON.stringify(r));
  try { SpreadsheetApp.getUi().alert(r.ok ? 'Sent to ' + to + ' ✓' : 'Not sent: ' + JSON.stringify(r.failed || r.error)); } catch (e) {}
  return r;
}
