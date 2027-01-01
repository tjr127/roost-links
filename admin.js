/*
 * Admin (Nov 25, 2026): the Admin home page, the Admin button in the header (Admin left the bottom tab bar),
 * the back bar on admin pages, and the shared player picker (pkHtml) used by CTP, Garbage, Message and self-entry.
 * The admin pages are still the same sections; the pill row is hidden. Status lines come from teeAdminInfo (tee.js), bbbAdminInfo (bbb.js),
 * ctpInfo (ctp.js), turnNow (turn.js), prodInfo (producer.js), ivInfo (interview.js).
 * Dec 23, 2026: four groups, and on a desktop a menu on the left and "Right now" on the right (design: project doc admin-reorg-dec23.md).
 */
(function () {
  function e(s) { return esc(s); }
  function isAdmin() { var a = window.RL && RL.user(); return !!(a && a.admin); }
  function ic(d) { return '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + d + '</svg>'; }
  var TITLES = { adminenter: 'Enter scores', adminsched: 'Tee times and groups', adminmsg: 'Message', adminctp: 'Closest to the Pin', adminbbb: 'Garbage', adminhio: 'Hole in One Fund', adminsetup: 'Night setup', adminproducer: 'Producer', admininterview: 'Player interview', adminorder: 'Hitting order', admintv: 'Scoreboard', adminself: 'Self-entry' };
  var CLIP = '<rect x="5" y="4.500" width="14" height="16.500" rx="2"/><path d="M9 4.500V3h6v1.500a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1z"/><path d="M9 11h6"/><path d="M9 15.500h4"/>';   // Dec 19: was sliders, which read as "filters"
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

  // ---- Jan 1, 2027: names locked after too many wrong PINs, and whether Ty's own PIN is still a short one. Asked once a minute. ----
  var lk = { list: [], long: null, at: 0, busy: '', err: '' };
  function lkTake(j) { lk.list = j.locks || []; lk.long = j.long === true; headBtn(); if (cur) { if (cur === 'adminhome') renderAdminHome(); else side(); } }
  window.lockPeek = function (force) {
    if (!isAdmin() || document.hidden || (!force && Date.now() - lk.at < 60000)) return;
    lk.at = Date.now(); RL.sign('locks').then(lkTake, function () {});
  };
  document.addEventListener('click', function (ev) {
    var b = ev.target.closest && ev.target.closest('[data-unlock], [data-adpin]'); if (!b) return;
    if (b.hasAttribute('data-adpin')) { openPinChange(); return; }
    var n = b.getAttribute('data-unlock'); if (lk.busy) return;
    function done(err) { lk.busy = ''; lk.err = err ? n : ''; }
    lk.busy = n; lk.err = ''; if (cur === 'adminhome') renderAdminHome(); else side();
    RL.sign('unlock', { name: n }).then(function (j) { done(); lkTake(j); }, function () { done(true); if (cur === 'adminhome') renderAdminHome(); else side(); });
  });

  // ---- What needs Ty right now (the amber dot on the header button and the card on Admin home) ----
  function needs() {
    var out = [], ti = null;
    if (window.turnNow && turnNow.auth) out.push({ k: 'Your sign-in ran out', s: 'Hitting order and the scoreboard need you to sign in again.', btn: 'Sign in again', attr: 'data-adsign="1"' });
    lk.list.forEach(function (x) {
      out.push({ k: x.name + ' is locked out', s: 'Too many wrong PINs. ' + (x.mins === null ? 'Nobody gets in as ' + x.name + ' until you unlock it.' : 'Opens by itself in ' + x.mins + (x.mins === 1 ? ' minute.' : ' minutes.')) + (lk.err === x.name ? ' That didn\'t work, tap again.' : ''),
        btn: lk.busy === x.name ? 'Unlocking\u2026' : 'Unlock ' + x.name, attr: 'data-unlock="' + e(x.name) + '"' });
    });
    if (lk.long === false) out.push({ k: 'Your PIN is only 4 digits', s: 'It also opens Admin. Make it 6 or more.', btn: 'Change my PIN', attr: 'data-adpin="1"' });
    try { ti = window.teeAdminInfo && teeAdminInfo(); } catch (x) {}
    if (ti && !ti.confirmed && !ti.casual && ti.state !== 'before' && ti.early + ti.late > 0) {
      out.push({ k: 'Groups aren\'t confirmed yet',
        s: 'Early ' + ti.early + ' · Late ' + ti.late + (ti.none && ti.early + ti.late > ti.inn ? ', counting ' + (ti.early + ti.late - ti.inn) + ' with no answer yet' : '') + '.' + (ti.state === 'open' && ti.auto ? ' Confirms on its own at ' + ti.auto + '.' : ''),
        btn: 'Review groups', attr: 'data-gotab="adminsched" data-ttview="groups"' });
    }
    return out;
  }

  function schedLine() {
    var ti = window.teeAdminInfo && teeAdminInfo();
    if (!ti) return 'No upcoming league night';
    if (ti.confirmed) return 'Groups confirmed · Early ' + ti.early + ' · Late ' + ti.late;
    if (ti.none0) return 'No sign-up for ' + ti.label;
    if (ti.state === 'before') return 'Sign-up opens ' + ti.opens;
    return ti.inn + ' playing' + (ti.out ? ' · ' + ti.out + ' can\'t play' : '') + ' · ' + (ti.none ? ti.none + (ti.none === 1 ? ' hasn\'t' : ' haven\'t') + ' answered' : 'everyone answered');
  }

  // ---- Dec 23, 2026 (Ty): four groups in a fixed order that never reshuffles. Phone = two-across tiles on Admin home;
  // desktop = the same list as a menu that stays on the left, with "Right now" on the right. ----
  var SHEET = 'https://docs.google.com/spreadsheets/d/1h__Q-MDZ41AnGebD4s5Rl0NDrbiyAQy82kgPNabnYGQ/edit';
  var GROUPS = [
    ['Before the round', [['adminsched', 'Tee times and groups'], ['adminsetup', 'Night setup'], ['adminmsg', 'Message'], ['sheet', 'League sheet']]],
    ['During the round', [['adminorder', 'Hitting order'], ['adminenter', 'Enter scores'], ['adminbbb', 'Garbage'], ['adminctp', 'Closest to the Pin']]],
    ['Booth and TV', [['adminproducer', 'Producer'], ['admininterview', 'Player interview'], ['admintv', 'Scoreboard']]],
    ['Rules and money', [['cursed', 'Cursed putts'], ['adminself', 'Self-entry'], ['adminhio', 'Hole in One Fund']]]
  ];
  var WIDE = window.matchMedia ? matchMedia('(min-width: 840px) and (min-height: 500px)') : { matches: false };
  // Where Admin opens: the home tiles on a phone; on a desktop the menu is always there, so the last tool used.
  window.adminLand = function () {
    if (!WIDE.matches) return 'adminhome';
    var l = store('adminTab'); return l && l !== 'adminhome' && TITLES[l] ? l : 'adminsched';
  };
  function now() { return window.turnNow ? turnNow() : null; }
  // Someone is on the tee tonight (not just a card loaded for a later night).
  function live() {
    var t = now(), d = new Date(), k = d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2), y = new Date(d - 6 * 3600000), k2 = y.getFullYear() + '-' + ('0' + (y.getMonth() + 1)).slice(-2) + '-' + ('0' + y.getDate()).slice(-2);
    return !!(t && t.hitting && !t.over && (t.date === k || t.date === k2));
  }
  // The short status for the menu and the tiles. hot = worth an amber line right now.
  function brief(tab) {
    var d = window.data || {}, x, l = live();
    try {
      if (tab === 'adminsched') { x = window.teeAdminInfo && teeAdminInfo(); return !x ? ['No night'] : x.confirmed ? ['Confirmed'] : x.none0 ? ['No sign-up'] : x.state === 'before' ? ['Opens ' + String(x.opens).replace(/^\w+, | at .*$/g, '')] : [x.none ? x.none + ' to answer' : 'All answered', true]; }
      if (tab === 'adminsetup') return [d.roundType === 'Casual' ? 'Casual night' : 'League night'];
      if (tab === 'adminmsg') return ['Alert the guys'];
      if (tab === 'sheet') return ['Opens Google'];
      if (tab === 'adminorder') { x = now(); return l ? [x.hitting + ' is up', true] : ['Nobody playing']; }
      if (tab === 'adminenter') return !(d.cards || []).length ? ['No card yet'] : l ? ['Hole ' + now().hole, true] : [d.cards.length + ' on the card'];
      if (tab === 'adminbbb') { x = window.bbbAdminInfo && bbbAdminInfo(); return x && x.on ? ['$' + x.pot + ' pot', true] : ['Off']; }
      if (tab === 'adminctp') { x = window.ctpInfo && ctpInfo(); return x && x.on ? [x.hole ? 'On hole ' + x.hole : 'Running', true] : ['Off']; }
      if (tab === 'adminproducer') { x = window.prodInfo && prodInfo(); return !x ? [''] : x.waiting ? [x.waiting + ' waiting', true] : [x.booth ? 'Listening' : 'Booth is off']; }
      if (tab === 'admininterview') { x = window.ivInfo && ivInfo(); return !x ? [''] : x.live ? [x.player + ' is on', true] : x.bio ? ['Check ' + x.bio + '\'s bio', true] : [!x.booth ? 'Booth is off' : x.mic ? 'Ready' : 'No mic']; }
      if (tab === 'admintv') { x = now(); return [x ? x.tvName : '']; }
      if (tab === 'adminself') { var pl = ((d.entry || {}).players || []).filter(function (p) { return !p.admin; }), on = pl.filter(function (p) { return !!d.entry.on[p.name]; }).length; return !pl.length ? [''] : [on ? on + ' of ' + pl.length : 'Off']; }
      if (tab === 'adminhio') return [(window.hioStatus ? String(hioStatus()) : '').split(' \u00b7 ')[0]];
    } catch (z) { console.error(z); }
    return [''];
  }
  function needHtml() {
    return needs().map(function (n) {
      return '<div class="ah-need"><div class="ah-k">Needs you</div><b>' + e(n.k) + '</b><div class="ah-s">' + e(n.s) + '</div>' +
        '<button type="button" class="en-save" ' + n.attr + '>' + e(n.btn) + '</button></div>';
    }).join('');
  }
  function itemHtml(r, menu) {
    var tab = r[0], b = brief(tab), c = menu ? 'am-i' : 'ah-tile';
    if (tab === 'cursed') return cursedRow(window.data || {}, menu);
    var inner = '<b>' + e(r[1]) + '</b><small>' + e(b[0]) + '</small>', cl = c + (b[1] ? ' hot' : '') + (menu && tab === cur ? ' on' : '') + (!menu && tab === 'adminproducer' ? ' two' : '');
    return tab === 'sheet' ? '<a class="' + cl + '" href="' + SHEET + '" target="_blank" rel="noopener">' + inner + '</a>' :
      '<button type="button" class="' + cl + '" data-gotab="' + tab + '"' + (menu && tab === cur ? ' aria-current="page"' : '') + '>' + inner + '</button>';
  }
  function groupsHtml(menu) {
    return GROUPS.map(function (g) {
      return '<div class="' + (menu ? 'am-g' : 'ah-g') + '"><h2>' + e(g[0]) + '</h2><div>' + g[1].map(function (r) { return itemHtml(r, menu); }).join('') + '</div></div>';
    }).join('');
  }
  function garbLine() {
    var g = window.bbbAdminInfo && bbbAdminInfo(); if (!g || !g.on) return '';
    return g.lead && g.lead.length ? (g.lead.length > 1 ? g.lead.join(' and ') + ' lead' : g.lead[0] + ' leads') + ' with ' + g.top : 'No points yet';
  }
  function nowHtml(menu) {
    var t = now(), d = window.data || {}, sl = '';
    if (live()) return '<div class="an-hit"><div><small>Hitting, hole ' + e(t.hole) + '</small><b>' + e(t.hitting) + '</b></div><span>' + (t.next ? e(t.next) + ' is next' : 'Last man on the hole') + (!menu && garbLine() ? '<br>Garbage: ' + e(garbLine()) : '') + '</span></div>';
    try { sl = schedLine(); } catch (x) {}
    if (!d.title) return '';
    return '<div class="an-next"><small>' + (t && t.over && t.today ? 'Finished' : 'On the card') + '</small><b>' + e(d.title) + '</b>' + (sl ? '<span>' + e(sl) + '</span>' : '') + '</div>';
  }
  function put(id, h) { var x = document.getElementById(id); if (x && x._h !== h) {
    var a = document.activeElement, f = a && x.contains(a) ? ['data-gotab', 'data-to', 'data-cz', 'id'].map(function (k) { return a.getAttribute(k) ? '[' + k + '="' + a.getAttribute(k) + '"]' + (a.getAttribute('data-v') ? '[data-v="' + a.getAttribute('data-v') + '"]' : '') : ''; }).filter(Boolean)[0] : '';
    x._h = h; x.innerHTML = h; if (f) { var y = x.querySelector(f); if (y) y.focus({ preventScroll: true }); } } }
  window.renderAdminHome = function () {
    if (!document.getElementById('adminhomebody')) return;
    put('adminhomebody', !isAdmin() || WIDE.matches ? '' : needHtml() + nowHtml() + groupsHtml(false));
    side();
  };

  // ---- Desktop: the menu on the left and "Right now" on the right ----
  var q = { who: 'rusty', busy: false };
  function side() {
    var on = !!cur && isAdmin(), m = document.getElementById('admenu');
    if (!on || !WIDE.matches) { if (m) { put('admenu', ''); m.classList.add('hide'); document.getElementById('admside').classList.add('hide'); } return; }
    if (!m) {
      m = document.createElement('nav'); m.id = 'admenu'; m.className = 'admenu'; m.setAttribute('aria-label', 'Admin tools');
      var s = document.createElement('aside'); s.id = 'admside'; s.className = 'admside'; s.setAttribute('aria-label', 'Right now');
      s.innerHTML = '<h2>Right now</h2><div id="as-now"></div><div id="as-garb"></div><div id="as-tv"></div>' +
        '<div class="as-c" id="as-note"><label for="asnote"><b>Quick Producer note</b></label><textarea id="asnote" class="msg-in" rows="2" maxlength="400" placeholder="Something to talk about"></textarea>' +
        '<div class="as-who" role="group" aria-label="Who brings it up">' + [['gordon', 'Gordon'], ['rusty', 'Rusty'], ['scarlett', 'Scarlett']].map(function (w) { return '<button type="button" class="as-b" data-asw="' + w[0] + '">' + w[1] + '</button>'; }).join('') + '</div>' +
        '<button type="button" class="as-send" id="assend"></button><div class="esw-msg" id="asmsg" role="status"></div></div>';
      document.body.appendChild(m); document.body.appendChild(s); noteBtn();
    }
    m.classList.remove('hide'); document.getElementById('admside').classList.remove('hide');
    var y = m.scrollTop; put('admenu', needHtml() + groupsHtml(true)); m.scrollTop = y;
    put('as-now', nowHtml(true));
    var g = window.bbbAdminInfo && bbbAdminInfo(), t = now();
    put('as-garb', g && g.on ? '<button type="button" class="as-c as-g" data-gotab="adminbbb"><span><b>Garbage</b><small>' + e(garbLine()) + '</small></span><em>$' + e(g.pot) + '</em></button>' : '');
    put('as-tv', !t || cur === 'admintv' ? '' : '<div class="as-c"><b>Scoreboard on the bar TV</b><div class="as-tv">' + t.tvs.map(function (v) {
      return '<button type="button" class="as-b' + (v[0] === t.tv ? ' on' : '') + '" data-to="tv" data-v="' + v[0] + '" aria-pressed="' + (v[0] === t.tv) + '">' + e(v[1]) + '</button>'; }).join('') + '</div>' + (t.err ? '<div class="esw-msg err">' + e(t.err) + '</div>' : '') + '</div>');
    document.getElementById('as-note').classList.toggle('hide', cur === 'adminproducer');
  }
  function noteBtn(msg, err) {
    var t = document.getElementById('asnote'), b = document.getElementById('assend'), m = document.getElementById('asmsg'); if (!b) return;
    document.querySelectorAll('[data-asw]').forEach(function (x) { var on = x.getAttribute('data-asw') === q.who; x.classList.toggle('on', on); x.setAttribute('aria-pressed', on); });
    b.disabled = q.busy || !t.value.trim(); b.textContent = q.busy ? 'Sending\u2026' : 'Send to ' + q.who.charAt(0).toUpperCase() + q.who.slice(1);
    if (msg !== undefined) { m.textContent = msg; m.classList.toggle('err', !!err); }
  }
  document.addEventListener('input', function (ev) { if (ev.target.id === 'asnote') noteBtn(''); });
  document.addEventListener('click', function (ev) {
    var b = ev.target.closest && ev.target.closest('[data-asw], #assend, [data-adsign]'); if (!b || b.disabled) return;
    if (b.hasAttribute('data-adsign')) { RL.signIn(); return; }
    if (b.id !== 'assend') { q.who = b.getAttribute('data-asw'); noteBtn(); return; }
    var t = document.getElementById('asnote'); q.busy = true; noteBtn('');
    prodQuick(q.who, t.value).then(function (j) { t.value = ''; q.busy = false; noteBtn(j.booth ? 'Sent. It airs at the next quiet moment.' : 'Sent. The booth has to be running for it to air.'); },
      function (x) { q.busy = false; noteBtn(x.message, true); }).then(function () { side(); });
  });
  function flip() { if (!cur) return; if (WIDE.matches && cur === 'adminhome') showTab(adminLand()); else renderAdminHome(); }
  if (WIDE.addEventListener) WIDE.addEventListener('change', flip); else if (WIDE.addListener) WIDE.addListener(flip);
  // While Admin is open, keep the status lines fresh: every 10 s with a round on, once a minute otherwise.
  var peekT = 0, slowT = 0;
  function peek(force) {
    lockPeek();
    if (!cur || document.hidden || !isAdmin()) return;
    var n = Date.now(), jobs = [], ok = function (f) { return f ? f().then(function () {}, function () {}) : null; };
    if (force || n - peekT >= (live() ? 10000 : 60000)) { peekT = n; jobs.push(ok(window.turnPeek)); }
    if (force || n - slowT >= (live() ? 20000 : 60000)) { slowT = n; jobs.push(ok(window.prodPeek), ok(window.ivPeek)); }
    if (jobs.length) Promise.all(jobs).then(function () { window.adminRefresh(); });
  }
  setInterval(peek, 5000);
  document.addEventListener('visibilitychange', function () { peek(); });

  // ---- Cursed putts switch (Dec 4, 2026): a GSPro auto-putt 3-putt can secretly become a 4- or 5-putt while this is on. ----
  // Stays how Ty leaves it. The server adds the strokes; the sim PC's score agent and the booth read this same switch.
  var cz = { pend: null, err: '', busy: false, ask: false };   // ask = Dec 19: one more tap to confirm, so a stray thumb can't change it
  function cursedOn(d) { return cz.pend !== null ? cz.pend : !!(d.cursed && d.cursed.on); }
  function cursedRow(d, menu) {
    var on = cursedOn(d);
    if (cz.ask) return '<div class="card ah-ask" role="group" aria-label="Cursed putts"><b>Turn cursed putts ' + (on ? 'off' : 'on') + '?</b>' +
      '<small>' + (on ? 'Putts will count as GSPro shows them.' : 'An auto-putt 3-putt can become a 4- or 5-putt, for scores and money.') + '</small>' +
      '<div><button type="button" data-cz="no">Leave it ' + (on ? 'on' : 'off') + '</button><button type="button" class="go" data-cz="yes">Turn ' + (on ? 'off' : 'on') + '</button></div></div>';
    return '<div class="' + (menu ? 'am-i am-cz' : 'ah-tile ah-cz two') + '"><span class="ah-t"><b>Cursed putts</b><small>' + e(cz.err || (menu ? '' : on ? 'On · a 3-putt can become a 4 or 5' : 'Off · putts count as GSPro shows them')) + '</small></span>' +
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
    if (cur === 'adminhome' && WIDE.matches && isAdmin()) { showTab(adminLand()); return; }
    var bar = document.getElementById('admbar'), sub = !!cur && tab !== 'adminhome';
    if (bar) { bar.classList.toggle('hide', !sub); if (sub) document.getElementById('admbart').textContent = TITLES[tab] || 'Admin'; }
    headBtn();
    if (tab === 'adminhome') renderAdminHome(); else side();
    if (cur) peek(!peekT);
  };
  // Called after every data refresh and on sign-in / sign-out.
  window.adminRefresh = function () { lockPeek(); headBtn(); if (cur === 'adminhome') renderAdminHome(); else side(); if (cur === 'adminsetup' && window.setupRefresh) setupRefresh(); };
})();
