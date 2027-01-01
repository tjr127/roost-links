/*
 * Settings (Nov 13, 2026): cog button in the header, for every signed-in player.
 * - Tee time default: Early / Late / Either / Let me decide every week (default). Picked for the player
 *   automatically when sign-up opens each week (skipped on bye weeks); they can still change it that week.
 * - Default tees: Tips / Long / Medium / Short. Starts at their Players-tab tees and changes it there.
 * - Contact (Dec 6): email and phone, from the Players tab's Email / Phone columns. Only the player sees their own.
 * - Notifications (Dec 6): a Push and an Email switch for each alert type (apps-script/notify-prefs.gs).
 * Server: action 'settings' (apps-script/settings.gs).
 */
(function () {
  var TIMES = [['Early', 'Early'], ['Late', 'Late'], ['Either', 'Either'], ['', 'Let me decide every week']];
  var TEES = ['Tips', 'Long', 'Medium', 'Short'];
  var st = null, msg = { text: '', err: false }, busy = 0, ov;
  function e(s) { return esc(s); }

  function build() {
    if (ov) return;
    var hdr = document.querySelector('header');
    var cog = document.createElement('button');
    cog.type = 'button'; cog.id = 'stbtn'; cog.className = 'st-cog'; cog.setAttribute('aria-label', 'Settings');
    // Nov 23: the header button is the sign-in chip. Signed out: an amber "Sign in" button. Signed in: your initials and name; tap for Settings.
    hdr.appendChild(cog);
    cog.addEventListener('click', function () { if (RL.user()) open(); else RL.signIn(); });
    chipDraw(); setTimeout(chipRoom, 0);
    ov = document.createElement('div');
    ov.className = 'st-ov hide';
    ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', 'Settings');
    document.body.appendChild(ov);
    ov.addEventListener('click', onClick);
    ov.addEventListener('input', onInput);
  }

  function chipDraw() {
    var cog = document.getElementById('stbtn'); if (!cog) return;
    var a = RL.user();
    if (!a) { cog.className = 'st-cog st-out'; cog.setAttribute('aria-label', 'Sign in'); cog.textContent = 'Sign in'; return; }
    var t = ((window.data && window.data.shortNames) || {})[a.name] || String(a.name).slice(0, 2).toUpperCase();
    var key = a.name + '|' + t; if (cog.dataset.who === key && cog.classList.contains('st-in')) return;
    cog.dataset.who = key; cog.className = 'st-cog st-in'; cog.setAttribute('aria-label', 'Signed in as ' + a.name + '. Open settings');
    cog.innerHTML = '<span class="pc' + (t.length > 2 ? ' pc3' : '') + '" aria-hidden="true">' + e(t) + '</span><span class="st-nm">' + e(a.name) + '</span>';
  }
  // Leave just enough room on the right of the title for the chip, so the page name under "Roost Golf" gets the rest.
  // Nov 25: admins also have the Admin button (admin.js) just left of the chip; it needs room too.
  function chipRoom() {
    var cog = document.getElementById('stbtn'), br = document.querySelector('header .brand'), ab = document.getElementById('admbtn');
    if (!cog || !br || !cog.offsetWidth) return;
    // Nov 27: the notification bell (notif.js) sits at the right edge, the chip just left of it, the Admin button left of that.
    var bl = document.getElementById('bellbtn'), bw = bl && !bl.classList.contains('hide') ? bl.offsetWidth + 8 : 0;
    cog.style.right = (14 + bw) + 'px';
    var extra = ab && !ab.classList.contains('hide') ? ab.offsetWidth + 8 : 0;
    if (ab) ab.style.right = (14 + bw + cog.offsetWidth + 8) + 'px';
    br.style.paddingRight = (cog.offsetWidth + bw + extra + 22) + 'px';
  }
  window.updateHeaderChip = function () { build(); chipDraw(); chipRoom(); };
  function open() {
    build();
    ov.classList.remove('hide');
    document.body.style.overflow = 'hidden';
    msg = { text: '', err: false };
    var a = RL.user();
    if (!a) { st = null; draw(); return; }
    if (!st || st.name !== a.name) st = { name: a.name, loading: true };
    draw();
    RL.post({ action: 'settings', token: a.token }).then(function (r) {
      if (!busy) st = r; draw();
    }, function (er) { st = { name: a.name, error: er.message || 'Couldn\'t load your settings.' }; draw(); });
  }
  // ---- Jan 1, 2027: Ty's longer PIN (only Ty has this card) ----
  var pn = { open: false, cur: '', a: '', b: '', busy: false, text: '', err: false };
  function pnReset(text) { pn = { open: false, cur: '', a: '', b: '', busy: false, text: text || '', err: false }; }
  function pnCard() {
    if (!pn.open) return '<div class="st-card"><div class="st-k">Your PIN</div><p class="st-note">It also opens Admin, so make it 6 digits or more.</p><button type="button" class="st-save" data-st="pnopen">Change my PIN</button>' + (pn.text ? '<div class="st-msg">' + e(pn.text) + '</div>' : '') + '</div>';
    function f(id, lbl, k) { return '<label class="st-lbl" for="' + id + '">' + lbl + '</label><input id="' + id + '" data-pn="' + k + '" class="st-field" type="password" inputmode="numeric" pattern="[0-9]*" autocomplete="off" maxlength="10" value="' + e(pn[k]) + '"' + (pn.busy ? ' disabled' : '') + '>'; }
    return '<div class="st-card"><div class="st-k">Your PIN</div>' + f('pnCur', 'The PIN you have now', 'cur') + f('pnA', 'New PIN, 6 to 10 digits', 'a') + f('pnB', 'New PIN again', 'b') +
      '<button type="button" class="st-save" data-st="pnsave"' + (pn.busy ? ' disabled' : '') + '>' + (pn.busy ? 'Saving\u2026' : 'Save the new PIN') + '</button>' + (pn.text ? '<div class="st-msg' + (pn.err ? ' err' : '') + '" role="status">' + e(pn.text) + '</div>' : '') + '</div>';
  }
  function pnSave() {
    function no(t) { pn.text = t; pn.err = true; draw(); }
    if (!/^\d{4,10}$/.test(pn.cur)) return no('Enter the PIN you have now.');
    if (!/^\d{6,10}$/.test(pn.a)) return no('The new PIN needs 6 to 10 digits, numbers only.');
    if (pn.a !== pn.b) { pn.b = ''; return no('The two new ones don\'t match. Enter the second one again.'); }
    pn.busy = true; pn.text = ''; draw();
    RL.sign('changepin', { pin: pn.cur, next: pn.a }).then(function () { pnReset('Your new PIN is on. Phones already signed in stay signed in. \u2713'); draw(); if (window.lockPeek) lockPeek(true); },
      function (er) { pn.busy = false; if (er.code === 'wrong') pn.cur = ''; no(er.net ? 'No answer. Check your signal and try again.' : er.message); });
  }
  window.openPinChange = function () { pnReset(); pn.open = true; open(); var f = document.getElementById('pnCur'); if (f) { f.scrollIntoView({ block: 'center' }); f.focus({ preventScroll: true }); } };
  function close() { pnReset(); ov.classList.add('hide'); document.body.style.overflow = ''; }
  // Dec 6: when this phone's push state changes (e.g. after Turn on), refresh just the push line.
  window.addEventListener('rl-push', function () {
    if (!ov || ov.classList.contains('hide')) return;
    var card = ov.querySelector('.st-ntf'); if (!card) return;
    var old = card.querySelector('.st-push'), html = pushLine(), tmp = document.createElement('div');
    tmp.innerHTML = html;
    if (old && tmp.firstChild) old.replaceWith(tmp.firstChild);
    else if (old) old.remove();
    else if (tmp.firstChild) card.querySelector('.st-ntf-tog').after(tmp.firstChild);
  });

  function timeLbl(v) {
    var t = window.data && window.data.teeTimes && window.data.teeTimes.times;
    return t && t[v] ? '<small>' + e(t[v]) + '</small>' : '';
  }
  function draw() {
    var a = RL.user();
    var html = '<div class="st-box"><div class="st-head"><div class="st-title">Settings</div><button type="button" class="st-x" data-st="close" aria-label="Close">✕</button></div>';
    if (!a) {
      html += '<div class="st-card"><p class="st-note">Sign in to set your tee time and tee defaults.</p><button type="button" class="en-save" data-st="signin">Sign in</button></div>';
    } else if (!st || st.loading) {
      html += '<div class="st-card"><p class="st-note">Loading your settings…</p></div>';
    } else if (st.error) {
      html += '<div class="st-card"><p class="st-note err">' + e(st.error) + '</p></div>';
    } else {
      html += '<div class="st-who">' + e(st.name) + '</div>';
      if (st.league) {
        html += '<div class="st-card"><div class="st-k">Tee time default</div>' +
          '<p class="st-note">Picked for you automatically each week as soon as sign-up opens (8 AM the day before). You can still change it that week. Bye weeks are skipped.</p>' +
          '<div class="st-btns three">' + TIMES.map(function (x) {
            return '<button type="button" data-time="' + x[0] + '" class="' + (st.teeTime === x[0] ? 'on' : '') + (x[0] ? '' : ' wide') + '">' + e(x[1]) + (x[0] ? timeLbl(x[0]) : '') + '</button>';
          }).join('') + '</div></div>';
      }
      html += '<div class="st-card"><div class="st-k">Default tees</div>' +
        '<p class="st-note">The tees you play unless you pick different ones for a night.</p>' +
        '<div class="st-btns">' + (st.teesList || TEES).map(function (t) {
          return '<button type="button" data-stee="' + e(t) + '" class="' + (st.tees === t ? 'on' : '') + '">' + e(t) + '</button>';
        }).join('') + '</div></div>';
      if (st.notif && st.notif.kinds) html += ntfCard();   // Dec 6: above Contact, collapsed by default
      var ce = st.cEmail !== undefined ? st.cEmail : (st.email || ''), cp = st.cPhone !== undefined ? st.cPhone : (st.phone || '');
      var dirty = ce !== (st.email || '') || cp !== (st.phone || '');
      html += '<div class="st-card st-contact"><div class="st-k">Contact</div>' +
        '<p class="st-note">So Ty can reach you about league stuff. Only you and Ty can see these.</p>' +
        '<label class="st-lbl" for="stEmail">Email</label>' +
        '<input id="stEmail" class="st-field" type="email" inputmode="email" autocomplete="email" autocapitalize="off" spellcheck="false" maxlength="120" placeholder="you@example.com" value="' + e(ce) + '">' +
        '<label class="st-lbl" for="stPhone">Mobile phone</label>' +
        '<input id="stPhone" class="st-field" type="tel" inputmode="tel" autocomplete="tel" maxlength="20" placeholder="717-555-1234" value="' + e(cp) + '">' +
        '<button type="button" class="st-save" data-st="contact"' + (dirty ? '' : ' disabled') + '>Save contact info</button></div>';
    }
    if (a && a.admin) html += pnCard();
    if (a) html += '<div class="st-card st-acct"><p class="st-note">Signed in as <b>' + e(a.name) + '</b>' + (a.admin ? ' (can edit all scores)' : '') + '</p><button type="button" class="st-out-btn" data-st="signout">Sign out</button></div>';
    if (msg.text) html += '<div class="st-msg' + (msg.err ? ' err' : '') + '">' + e(msg.text) + '</div>';
    // Dec 28: which version this phone is running (the rl-version line in index.html; the TEST build puts TEST in front).
    var ver = document.querySelector('meta[name="rl-version"]');
    if (ver) html += '<div class="st-ver">' + e(ver.content) + '</div>';
    html += '</div>';
    var had = document.activeElement && ov.contains(document.activeElement) ? document.activeElement.id : '';
    ov.innerHTML = html;
    if (had && /^pn/.test(had)) { var f1 = document.getElementById(had); if (f1 && !f1.disabled) f1.focus({ preventScroll: true }); }
  }

  // Dec 6: one row per alert type, Push and Email switches. Email needs an address saved above.
  // Collapsed by default (it's long); the header shows whether this phone has push on, with a Turn on button.
  var ntfOpen = false;
  function pushLine() {
    var ps = RL.pushState ? RL.pushState() : 'loading';
    if (ps === 'on') return '<div class="st-push on">Push alerts are on for this phone</div>';
    if (ps === 'off') return '<div class="st-push off"><span>Push alerts are off on this phone</span><button type="button" class="st-push-on" data-push="on">Turn on</button></div>';
    if (ps === 'blocked') return '<div class="st-push off">Push alerts are blocked in your phone\'s settings for this site. Allow notifications there to get them.</div>';
    if (ps === 'install') return '<div class="st-push off">On iPhone, add the app to your home screen (Share → Add to Home Screen) and open it from there to get push alerts.</div>';
    if (ps === 'unsupported') return '<div class="st-push off">This browser can\'t get push alerts. Turn on email below instead.</div>';
    return '';
  }
  function ntfCard() {
    var n = st.notif, hasEmail = !!st.email;
    var h = '<div class="st-card st-ntf' + (ntfOpen ? ' open' : '') + '"><button type="button" class="st-ntf-tog" data-st="ntf" aria-expanded="' + ntfOpen + '">' +
      '<span class="st-k">Notifications</span><span class="st-chev" aria-hidden="true">›</span></button>' + pushLine();
    if (!n.kinds.length) return h + '<p class="st-note">Messages from Ty come to this phone when push alerts are on.</p></div>';   // guests: nothing to switch
    if (!ntfOpen) return h + '<button type="button" class="st-ntf-more" data-st="ntf">Choose push and email for each alert</button></div>';
    h += '<p class="st-note">Choose how you hear about each thing. Messages from Ty always come through.' + (hasEmail ? '' : ' Add your email below to get emails.') + '</p>' +
      '<div class="st-ntf-head" aria-hidden="true"><span></span><span>Push</span><span>Email</span></div>';
    n.kinds.forEach(function (k) {
      h += '<div class="st-ntf-row"><div class="st-ntf-t"><b>' + e(k.label) + '</b><small>' + e(k.desc) + '</small></div>' +
        tg(k, 'push', !!n.push[k.k], false) + tg(k, 'email', !!n.email[k.k], !hasEmail) + '</div>';
    });
    return h + '</div>';
  }
  function tg(k, ch, on, off) {
    return '<button type="button" class="st-tg' + (on ? ' on' : '') + '" role="switch" aria-checked="' + on + '"' +
      ' aria-label="' + e(k.label + ' by ' + ch) + '" data-ntf="' + e(k.k) + '" data-ch="' + ch + '"' + (off ? ' disabled' : '') + '><i></i></button>';
  }

  function save(body, undo, okText) {
    var a = RL.user();
    if (!a) return;
    body.action = 'settings'; body.token = a.token;
    busy++; msg = { text: 'Saving…', err: false }; draw();
    RL.post(body).then(function (r) {
      busy--;
      st = r;
      msg = { text: okText(r), err: false }; draw();
      if (typeof load === 'function') load();
    }, function (er) {
      busy--; undo();
      msg = { text: er.message || 'Couldn\'t save. Try again.', err: true }; draw();
    });
  }

  // Typing in the contact boxes: remember it (so a redraw keeps it) and switch the Save button on.
  function onInput(ev) {
    if (ev.target.hasAttribute('data-pn')) { pn[ev.target.getAttribute('data-pn')] = ev.target.value.trim(); return; }
    if (!st || st.loading || st.error) return;
    if (ev.target.id === 'stEmail') st.cEmail = ev.target.value;
    else if (ev.target.id === 'stPhone') st.cPhone = ev.target.value;
    else return;
    var b = ov.querySelector('[data-st="contact"]');
    if (b) b.disabled = (st.cEmail !== undefined ? st.cEmail : (st.email || '')).trim() === (st.email || '') &&
      (st.cPhone !== undefined ? st.cPhone : (st.phone || '')).trim() === (st.phone || '');
  }
  function saveContact() {
    var em = (st.cEmail !== undefined ? st.cEmail : (st.email || '')).trim();
    var ph = (st.cPhone !== undefined ? st.cPhone : (st.phone || '')).trim();
    if (em && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) { msg = { text: 'That email doesn\'t look right.', err: true }; draw(); return; }
    var d = ph.replace(/\D/g, ''); if (d.length === 11 && d[0] === '1') d = d.slice(1);
    if (ph && d.length !== 10) { msg = { text: 'Phone needs 10 digits, like 717-555-1234.', err: true }; draw(); return; }
    var keep = { e: st.cEmail, p: st.cPhone };
    save({ email: em, phone: ph }, function () { st.cEmail = keep.e; st.cPhone = keep.p; }, function () { return 'Saved your contact info ✓'; });
  }

  function onClick(ev) {
    if (ev.target === ov) { close(); return; }
    var b = ev.target.closest('button');
    if (!b) return;
    var act = b.getAttribute('data-st');
    if (act === 'close') { close(); return; }
    if (act === 'pnopen') { pnReset(); pn.open = true; draw(); var f0 = document.getElementById('pnCur'); if (f0) f0.focus(); return; }
    if (act === 'pnsave') { if (!pn.busy) pnSave(); return; }
    if (act === 'signin') { close(); RL.signIn(); return; }
    if (act === 'signout') { close(); RL.signOut(); return; }
    if (act === 'contact' && st && !st.loading) { saveContact(); return; }
    if (act === 'ntf') { ntfOpen = !ntfOpen; draw(); return; }
    if (b.hasAttribute('data-ntf') && st && st.notif && !st.loading) {
      var nk = b.getAttribute('data-ntf'), ch = b.getAttribute('data-ch'), was2 = !!st.notif[ch][nk];
      var lbl = (st.notif.kinds.filter(function (x) { return x.k === nk; })[0] || {}).label || nk;
      st.notif[ch][nk] = !was2; draw();
      save({ notif: { k: nk, ch: ch, on: !was2 } }, function () { st.notif[ch][nk] = was2; }, function () {
        return lbl + ': ' + (ch === 'push' ? 'push' : 'email') + ' ' + (!was2 ? 'on' : 'off') + ' ✓';
      });
      return;
    }
    if (b.hasAttribute('data-time') && st && !st.loading) {
      var v = b.getAttribute('data-time'), was = st.teeTime;
      if (v === was) return;
      st.teeTime = v; draw();
      save({ teeTime: v }, function () { st.teeTime = was; }, function (r) {
        if (!r.teeTime) return 'Saved: you\'ll pick your tee time each week ✓';
        return 'Saved: ' + r.teeTime + ' every week ✓' + (r.applied === 'applied' ? ' Picked for this week too.' : '');
      });
      return;
    }
    if (b.hasAttribute('data-stee') && st && !st.loading) {
      var t = b.getAttribute('data-stee'), wt = st.tees;
      if (t === wt) return;
      st.tees = t; draw();
      save({ tees: t }, function () { st.tees = wt; }, function (r) { return 'Saved: ' + r.tees + ' tees by default ✓'; });
    }
  }
  document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape' && ov && !ov.classList.contains('hide')) close(); });

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', build); else build();
})();
