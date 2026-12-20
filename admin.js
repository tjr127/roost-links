/*
 * Admin (Nov 25, 2026): the Admin home page, the Admin button in the header (Admin left the bottom tab bar),
 * the back bar on admin pages, and the shared player picker (pkHtml) used by CTP, Garbage, Message and self-entry.
 * The admin pages are still the same sections (adminenter, adminsched, adminmsg, adminctp, adminbbb); the pill row is hidden.
 * Other files hand this page its status lines: teeAdminInfo (tee.js), bbbAdminInfo (bbb.js), ctpInfo (ctp.js).
 */
(function () {
  function e(s) { return esc(s); }
  function isAdmin() { var a = window.RL && RL.user(); return !!(a && a.admin); }
  function ic(d) { return '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + d + '</svg>'; }
  var TITLES = { adminenter: 'Enter scores', adminsched: 'Tee times', adminmsg: 'Message', adminctp: 'Closest to the Pin', adminbbb: 'Garbage', adminhio: 'Hole in One Fund', adminsetup: 'Night setup', adminproducer: 'Producer', admininterview: 'Interview', adminorder: 'Hitting order', admintv: 'Bar TV' };
  var CLIP = '<rect x="5" y="4.500" width="14" height="16.500" rx="2"/><path d="M9 4.500V3h6v1.500a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1z"/><path d="M9 11h6"/><path d="M9 15.500h4"/>';   // Dec 19: was sliders, which read as "filters"
  var ICON = {
    adminsched: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    adminenter: '<path d="M4 20h4L19 9l-4-4L4 16v4z"/>',
    adminbbb: '<circle cx="9" cy="9" r="5"/><circle cx="15" cy="15" r="5"/>',
    adminctp: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
    adminmsg: '<path d="M4 5h16v11H9l-5 4V5z"/>',
    adminhio: '<path d="M12 3v14"/><path d="M12 3l7 3-7 3"/><ellipse cx="12" cy="19" rx="7" ry="2.2"/>',
    adminsetup: '<path d="M5 6h14"/><path d="M5 12h14"/><path d="M5 18h8"/><circle cx="18" cy="18" r="2"/>',
    adminproducer: '<path d="M4 13v-1a8 8 0 0 1 16 0v1"/><rect x="3" y="13" width="4" height="6" rx="2"/><rect x="17" y="13" width="4" height="6" rx="2"/><path d="M19 19c0 1.500-2 2.500-5 2.500"/>',
    adminorder: '<path d="M10 6h10"/><path d="M10 12h10"/><path d="M10 18h10"/><path d="M4 5l1.500-1v5"/><path d="M4 15.500c0-2 3-2 3 0 0 1.500-3 2-3 4h3"/>',
    admintv: '<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8"/><path d="M12 17v4"/>',
    admininterview: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0"/><path d="M12 18v3"/><path d="M8 21h8"/>'
  };
  var CHEV = '<svg class="ah-chev" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg>';
  var cur = '';

  // ---- Shared player picker: optional shortcut buttons, then one chip per player (amber outline + tick = picked). ----
  // o.items: [{ name, tag }], o.on(name) -> picked?, o.attr(name, on) -> the data- attributes for that chip,
  // o.shortcuts: [[label, attributes], ...]. The caller keeps its own click handling.
  window.pkHtml = function (o) {
    var sc = (o.shortcuts || []).filter(Boolean);
    return (sc.length ? '<div class="pk-short" style="grid-template-columns:repeat(' + sc.length + ',minmax(0,1fr))">' +
        sc.map(function (x) { return '<button type="button" ' + x[1] + '>' + e(x[0]) + '</button>'; }).join('') + '</div>' : '') +
      '<div class="pk-grid">' + (o.items || []).map(function (p) {
        var on = !!o.on(p.name);
        return '<button type="button" class="pk-chip' + (on ? ' on' : '') + (p.tag ? ' two' : '') + '" aria-pressed="' + on + '" ' + o.attr(p.name, on) + '>' +
          '<span>' + e(p.name) + '</span>' + (p.tag ? '<small>' + e(p.tag) + '</small>' : '') + '</button>';
      }).join('') + '</div>';
  };
  // Everyone on tonight's card, in card order.
  window.pkTonight = function () { return ((window.data && window.data.cards) || []).map(function (c) { return c.name; }); };

  // ---- What needs Ty right now (the amber dot on the header button and the card on Admin home) ----
  function needs() {
    var out = [], ti = null;
    try { ti = window.teeAdminInfo && teeAdminInfo(); } catch (x) {}
    if (ti && !ti.confirmed && !ti.casual && ti.state !== 'before' && ti.early + ti.late > 0) {
      out.push({ k: 'Groups aren\'t confirmed yet',
        s: 'Early ' + ti.early + ' · Late ' + ti.late + (ti.none && ti.early + ti.late > ti.inn ? ', counting ' + (ti.early + ti.late - ti.inn) + ' with no answer yet' : '') + '.' + (ti.state === 'open' && ti.auto ? ' Confirms on its own at ' + ti.auto + '.' : ''),
        btn: 'Review groups', attr: 'data-gotab="adminsched" data-ttview="groups"' });
    }
    return out;
  }

  function statusOf(tab) {
    var d = window.data || {};
    try {
      if (tab === 'adminsched') {
        var ti = window.teeAdminInfo && teeAdminInfo();
        if (!ti) return 'No upcoming league night';
        if (ti.confirmed) return 'Groups confirmed · Early ' + ti.early + ' · Late ' + ti.late;
        if (ti.state === 'before') return 'Sign-up opens ' + ti.opens;
        return ti.inn + ' playing' + (ti.out ? ' · ' + ti.out + ' can\'t play' : '') + ' · ' + (ti.none ? ti.none + (ti.none === 1 ? ' hasn\'t' : ' haven\'t') + ' answered' : 'everyone answered');
      }
      if (tab === 'adminenter') {
        var en = d.entry, pl = en && en.players ? en.players.filter(function (p) { return !p.admin; }) : [];
        if (!pl.length) return 'Enter or fix anyone\'s score';
        var on = pl.filter(function (p) { return !!en.on[p.name]; }).length;
        return 'Self-entry is ' + (!on ? 'off for everyone' : on === pl.length ? 'on for everyone' : 'on for ' + on + ' of ' + pl.length);
      }
      if (tab === 'adminbbb') {
        var b = window.bbbAdminInfo && bbbAdminInfo();
        return !b ? '' : b.on ? 'On · ' + b.n + ' playing · $' + b.pot + ' pot' : 'Off tonight';
      }
      if (tab === 'adminctp') {
        var c = window.ctpInfo && ctpInfo();
        return c && c.on ? 'Running' + (c.hole ? ' · hole ' + c.hole : '') + (c.pot !== undefined && c.pot !== null ? ' · pot $' + c.pot : '') : 'Not running';
      }
      if (tab === 'adminmsg') return 'Push alert to everyone or a few';
      if (tab === 'adminproducer') return 'Give the commentators something to talk about';
      if (tab === 'admininterview') return 'Scarlett interviews a player on the lapel mic';
      if (tab === 'adminorder' || tab === 'admintv') return window.turnStatus ? turnStatus(tab) : '';
      if (tab === 'adminhio') return window.hioStatus ? hioStatus() : '';
      if (tab === 'adminsetup') return window.setupStatus ? setupStatus() : '';
    } catch (x) { console.error(x); }
    return '';
  }

  window.renderAdminHome = function () {
    var el = document.getElementById('adminhomebody'); if (!el) return;
    if (!isAdmin()) { el.innerHTML = ''; return; }
    var d = window.data || {};
    var html = d.title ? '<div class="ah-sub">' + e(d.title) + '</div>' : '';
    needs().forEach(function (n) {
      html += '<div class="ah-need"><div class="ah-k">Needs you</div><b>' + e(n.k) + '</b><div class="ah-s">' + e(n.s) + '</div>' +
        '<button type="button" class="en-save" ' + n.attr + '>' + e(n.btn) + '</button></div>';
    });
    html += '<div class="ah-list">' + [['adminsetup', 'Night setup'], ['adminsched', 'Tee times and groups'], ['adminenter', 'Enter scores'], ['adminorder', 'Hitting order'], ['admintv', 'Bar TV'], ['adminbbb', 'Garbage'], ['adminctp', 'Closest to the Pin'], ['adminmsg', 'Message'], ['adminproducer', 'Producer'], ['admininterview', 'Interview'], ['adminhio', 'Hole in One Fund']].map(function (r) {
      var s = statusOf(r[0]);
      return '<button type="button" class="ah-row" data-gotab="' + r[0] + '"><span class="ah-ic">' + ic(ICON[r[0]]) + '</span>' +
        '<span class="ah-t"><b>' + e(r[1]) + (r[2] ? ' <i class="pv-badge">' + e(r[2]) + '</i>' : '') + '</b>' + (s ? '<small>' + e(s) + '</small>' : '') + '</span>' + CHEV + '</button>';
    }).join('') + '</div>';
    html += cursedRow(d);
    el.innerHTML = html;
  };

  // ---- Cursed putts switch (Dec 4, 2026): a GSPro auto-putt 3-putt can secretly become a 4- or 5-putt while this is on. ----
  // Stays how Ty leaves it. The server adds the strokes; the sim PC's score agent and the booth read this same switch.
  var cz = { pend: null, err: '', busy: false, ask: false };   // ask = Dec 19: one more tap to confirm, so a stray thumb can't change it
  function cursedOn(d) { return cz.pend !== null ? cz.pend : !!(d.cursed && d.cursed.on); }
  function cursedRow(d) {
    var on = cursedOn(d);
    if (cz.ask) return '<div class="card ah-ask" role="group" aria-label="Cursed putts"><b>Turn cursed putts ' + (on ? 'off' : 'on') + '?</b>' +
      '<small>' + (on ? 'Putts will count as GSPro shows them.' : 'An auto-putt 3-putt can become a 4- or 5-putt, for scores and money.') + '</small>' +
      '<div><button type="button" data-cz="no">Leave it ' + (on ? 'on' : 'off') + '</button><button type="button" class="go" data-cz="yes">Turn ' + (on ? 'off' : 'on') + '</button></div></div>';
    return '<div class="ah-row ah-cz"><span class="ah-ic" aria-hidden="true">\uD83D\uDC80</span>' +
      '<span class="ah-t"><b>Cursed putts</b><small>' + e(cz.err || (on ? 'On · an auto-putt 3-putt can become a 4- or 5-putt' : 'Off · putts count as GSPro shows them')) + '</small></span>' +
      '<button type="button" class="bbb-sw' + (on ? ' on' : '') + '" id="czsw" role="switch" aria-checked="' + on + '" aria-label="Cursed putts"' + (cz.busy ? ' disabled' : '') + '><span></span></button></div>';
  }
  document.addEventListener('click', function (ev) {
    var b = ev.target.closest && ev.target.closest('#czsw, [data-cz]'); if (!b || cz.busy || !isAdmin()) return;
    if (b.id === 'czsw' || b.getAttribute('data-cz') === 'no') {
      cz.ask = b.id === 'czsw'; cz.err = ''; renderAdminHome();
      var f = document.querySelector(cz.ask ? '[data-cz="no"]' : '#czsw'); if (f) f.focus({ preventScroll: true });
      return;
    }
    cz.ask = false;
    var a = RL.user(), want = !cursedOn(window.data || {});
    cz.pend = want; cz.err = ''; cz.busy = true; renderAdminHome();
    RL.post({ action: 'cursed', token: a && a.token, on: want }, { ms: 20000, tries: 1 }).then(function (j) {
      cz.busy = false;
      if (j && j.ok) { if (window.data) window.data.cursed = { on: !!j.on }; cz.pend = null; }
      else { cz.pend = null; cz.err = (j && j.error) || 'That didn\'t save. Tap again.'; }
      renderAdminHome();
    }, function (err) { cz.busy = false; cz.pend = null; cz.err = (err && err.message) || 'That didn\'t save. Check your signal and tap again.'; renderAdminHome(); });
  });

  // ---- Header button: only admins see it; amber outline while in Admin, amber dot when something needs Ty ----
  function headBtn() {
    var hdr = document.querySelector('header'); if (!hdr) return;
    var b = document.getElementById('admbtn');
    if (!b) {
      b = document.createElement('button');
      b.type = 'button'; b.id = 'admbtn'; b.className = 'adm-btn hide'; b.setAttribute('data-gotab', 'admin');
      b.innerHTML = ic(CLIP) + '<i>!</i>';
      hdr.appendChild(b);
    }
    var adm = isAdmin(), n = adm ? needs().length : 0;
    b.classList.toggle('hide', !adm);
    b.classList.toggle('on', !!cur);
    b.classList.toggle('dot', n > 0);
    b.setAttribute('aria-label', 'Admin' + (n ? ', ' + n + (n === 1 ? ' thing needs you' : ' things need you') : ''));
    if (cur) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    if (window.updateHeaderChip) updateHeaderChip();   // settings.js places the button beside the chip and keeps room for both
  }

  // Called by showTab on every tab change.
  window.adminShown = function (tab, grp) {
    cur = grp === 'admin' ? tab : ''; cz.ask = false;
    document.body.classList.toggle('adm', !!cur); if (window.turnAway) turnAway();
    var bar = document.getElementById('admbar'), sub = !!cur && tab !== 'adminhome';
    if (bar) { bar.classList.toggle('hide', !sub); if (sub) document.getElementById('admbart').textContent = TITLES[tab] || 'Admin'; }
    headBtn();
    if (tab === 'adminhome') renderAdminHome();
  };
  // Called after every data refresh and on sign-in / sign-out.
  window.adminRefresh = function () { headBtn(); if (cur === 'adminhome') renderAdminHome(); if (cur === 'adminsetup' && window.setupRefresh) setupRefresh(); };
})();
