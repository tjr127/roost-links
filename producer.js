/*
 * Admin > Producer (Dec 16, 2026): Ty types a subject, picks who brings it up, and the commentary booth works it into the
 * chat at the next quiet moment. The other two join in.
 * Notes live in Supabase (producer_notes; players can't read them). Edge Function "producer": list / add / cancel need an
 * admin's sign-in; the booth on the sim PC takes the notes and reports back what was said.
 */
(function () {
  var URL_ = 'https://mrnoxorwnhudckkipuzj.supabase.co/functions/v1/producer/', MAX = 400;
  var WHO = [['gordon', 'Gordon'], ['rusty', 'Rusty'], ['scarlett', 'Scarlett']];
  var st = { who: 'rusty', note: '', late: false, num: '5', unit: 'min', busy: false, msg: '', err: false }, L = null, timer = null, loading = false, loadErr = '', seq = 0, got = 0;
  function e(s) { return esc(s); }
  function box() { return document.getElementById('prodbody'); }
  function shown() { var s = document.getElementById('adminproducer'); return !!s && !s.classList.contains('hide') && !document.hidden; }
  function user() { var a = window.RL && RL.user(); return a && a.admin ? a : null; }
  function nm(k) { return (WHO.filter(function (w) { return w[0] === k; })[0] || ['', k])[1]; }
  function at(iso) { var d = new Date(iso); return isNaN(d) ? '' : d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }); }

  function post(route, b) {
    var a = user(); if (!a) return Promise.reject(new Error('Sign in as Ty to use Producer.'));
    b.token = a.token;
    var ctl = window.AbortController ? new AbortController() : null, t = ctl ? setTimeout(function () { ctl.abort(); }, 15000) : null;
    return fetch(URL_ + route, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(b), signal: ctl ? ctl.signal : undefined })
      .then(function (r) { return r.json(); }, function () { throw new Error('Couldn\'t reach the booth\'s mailbox. Check your signal and try again.'); })
      .then(function (j) { clearTimeout(t); if (j && j.notes) { L = j; got = Date.now(); } if (!j || !j.ok) throw new Error((j && j.error) || 'That didn\'t work. Try again.'); return j; },
        function (x) { clearTimeout(t); throw x; });
  }

  // The delay in seconds: 0 = as soon as possible, -1 = the number isn't usable.
  function delay() {
    if (!st.late) return 0;
    var n = Number(String(st.num).trim()); if (!String(st.num).trim() || !isFinite(n) || n <= 0) return -1;
    n = Math.round(n * (st.unit === 'min' ? 60 : 1));
    return n >= 1 && n <= 10800 ? n : -1;
  }
  function span(s) {
    if (s < 60) return s + ' sec';
    var m = Math.floor(s / 60), x = s % 60;
    if (m < 5 && x) return m + ' min ' + x + ' sec';
    m = Math.round(s / 60); return m < 60 ? m + ' min' : Math.floor(m / 60) + ' hr' + (m % 60 ? ' ' + (m % 60) + ' min' : '');
  }
  function status(n) {
    if (n.state === 'aired') return 'Aired ' + at(n.done_at);
    if (n.state === 'waiting' && n.in_s > 0) return 'Goes out in ' + span(Math.max(1, n.in_s - Math.round((Date.now() - got) / 1000)));
    return STATE[n.state] || n.state;
  }
  var STATE = { waiting: 'Waiting for a quiet moment', taken: 'Going on air', cancelled: 'Cancelled', passed: 'Didn\'t air', expired: 'Never aired: the booth wasn\'t free within 3 hours' };
  function listHtml() {
    if (!L) return '<div class="empty">' + e(loadErr || 'Loading…') + '</div>';
    if (!L.notes.length) return '<div class="empty">Nothing sent yet.</div>';
    return L.notes.map(function (n) {
      return '<div class="prod-n ' + e(n.state) + '"><div class="prod-h"><b>' + e(nm(n.who)) + '</b><span>' + e(status(n)) + '</span></div>' +
        '<div class="prod-t">' + e(n.note) + '</div>' +
        (n.lines && n.lines.length ? '<details data-prod-d="' + n.id + '"' + (open[n.id] ? ' open' : '') + '><summary>What they said</summary>' + n.lines.map(function (x) { return '<p>' + e(x) + '</p>'; }).join('') + '</details>' : '') +
        (n.state === 'waiting' ? '<button type="button" class="prod-x" data-prod="cancel" data-v="' + n.id + '">Cancel</button>' : '') + '</div>';
    }).join('');
  }
  var open = {};
  function live() { return !L ? '' : L.booth ? '<span class="prod-live on">Booth is listening</span>' : '<span class="prod-live">Booth isn\'t listening. Notes wait up to 3 hours.</span>'; }
  // Only the list and the status line are redrawn on the timer, so typing is never disturbed.
  function drawList() {
    var l = document.getElementById('prodlist'), s = document.getElementById('prodlive'), h;
    if (l && l._h !== (h = listHtml())) { l._h = h; l.innerHTML = h; }
    if (s && s._h !== (h = live())) { s._h = h; s.innerHTML = h; }
  }
  function drawForm() {
    document.querySelectorAll('[data-prod="who"]').forEach(function (b) { var on = b.getAttribute('data-v') === st.who; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
    var g = document.getElementById('prodgo'), m = document.getElementById('prodmsg'), c = document.getElementById('prodcount');
    document.querySelectorAll('[data-prod="when"],[data-prod="unit"]').forEach(function (b) {
      var v = b.getAttribute('data-v'), on = b.getAttribute('data-prod') === 'unit' ? v === st.unit : (v === 'late') === st.late;
      b.classList.toggle('on', on); b.setAttribute('aria-pressed', on);
    });
    var dl = document.getElementById('proddelay'), d = delay(), h = document.getElementById('proddh'); if (dl) dl.classList.toggle('hide', !st.late);
    if (h) { h.textContent = d < 0 ? 'Enter a delay from 1 second to 180 minutes.' : 'Airs at the first quiet moment after that.'; h.classList.toggle('err', d < 0); }
    if (g) { g.disabled = st.busy || !st.note.trim() || d < 0; g.textContent = st.busy ? 'Sending…' : 'Send to ' + nm(st.who) + (d > 0 ? ' in ' + span(d) : ''); }
    if (c) c.textContent = st.note.length + ' / ' + MAX;
    if (m) { m.textContent = st.msg; m.classList.toggle('err', st.err); }
  }
  window.renderProducer = function () {
    var el = box(); if (!el) return;
    if (!user()) { el.innerHTML = ''; return; }
    el.innerHTML = '<div class="card esw msg"><div id="prodlive" aria-live="polite"></div>' +
      '<div class="msg-k">Who brings it up</div><div class="esw-all prod-who">' + WHO.map(function (w) { return '<button type="button" class="tog" data-prod="who" data-v="' + w[0] + '">' + w[1] + '</button>'; }).join('') + '</div>' +
      '<label class="msg-k" for="prodnote">What should they talk about?</label>' +
      '<textarea id="prodnote" class="msg-in" rows="4" maxlength="' + MAX + '" placeholder="e.g. Clint bought a new driver this week and still can\'t find a fairway.">' + e(st.note) + '</textarea>' +
      '<div class="msg-count" id="prodcount"></div>' +
      '<div class="msg-k">When</div><div class="esw-all prod-when"><button type="button" class="tog" data-prod="when" data-v="asap">ASAP</button><button type="button" class="tog" data-prod="when" data-v="late">After a delay</button></div>' +
      '<div id="proddelay" class="esw-all prod-delay"><input id="prodnum" class="msg-in" inputmode="decimal" autocomplete="off" maxlength="5" aria-label="Delay" aria-describedby="proddh" value="' + e(st.num) + '">' +
      '<button type="button" class="tog" data-prod="unit" data-v="sec">Seconds</button><button type="button" class="tog" data-prod="unit" data-v="min">Minutes</button><div class="prod-dh" id="proddh"></div></div>' +
      '<button type="button" class="en-save msg-go" id="prodgo" data-prod="send"></button>' +
      '<div class="pin-hint">They put it in their own words, and the other two join in. Only you can see this page, but everyone in the room hears it.</div>' +
      '<div class="esw-msg" id="prodmsg" role="status"></div></div>' +
      '<div class="card prod-list"><div class="bbb-sh">Sent to the booth</div><div id="prodlist"></div></div>';
    drawForm(); drawList(); tick(true);
  };
  function tick(now) {
    clearTimeout(timer);
    if (!shown() || !user()) return;
    if (!now || loading) { timer = setTimeout(function () { tick(true); }, 4000); return; }
    loading = true; var mine = seq, keep = L;
    post('list', {}).then(function () { loadErr = ''; }, function (x) { loadErr = x.message; }).then(function () { loading = false; if (mine !== seq) L = keep2 || keep; drawList(); tick(false); });
  }
  var keep2 = null;   // the answer to a send or cancel beats a list that was asked for before it
  function act(p) { seq++; return p.then(function (j) { keep2 = L; return j; }, function (x) { keep2 = L; throw x; }); }
  document.addEventListener('visibilitychange', function () { if (shown()) tick(true); });
  document.addEventListener('toggle', function (ev) { var d = ev.target, id = d.getAttribute && d.getAttribute('data-prod-d'); if (id) open[id] = d.open; }, true);
  document.addEventListener('input', function (ev) { if (ev.target.id === 'prodnum') st.num = ev.target.value; else if (ev.target.id === 'prodnote') st.note = ev.target.value; else return; st.msg = ''; drawForm(); });
  document.addEventListener('click', function (ev) {
    var b = ev.target.closest && ev.target.closest('[data-prod]'); if (!b || b.disabled) return;
    var k = b.getAttribute('data-prod'), v = b.getAttribute('data-v');
    if (k === 'who') { st.who = v; st.msg = ''; drawForm(); }
    else if (k === 'when') { st.late = v === 'late'; st.msg = ''; drawForm(); }
    else if (k === 'unit') { st.unit = v; st.msg = ''; drawForm(); }
    else if (k === 'cancel') { b.disabled = true; act(post('cancel', { id: Number(v) })).then(function (j) { st.msg = j.error || ''; st.err = !!j.error; }, function (x) { st.msg = x.message; st.err = true; }).then(function () { var l = document.getElementById('prodlist'); if (l) l._h = ''; drawForm(); drawList(); }); }
    else if (k === 'send' && !st.busy && st.note.trim() && delay() >= 0) {
      var d = delay(); st.busy = true; st.msg = ''; drawForm();
      act(post('add', { who: st.who, note: st.note, delay: d })).then(function (j) {
        st.note = ''; st.err = false; st.late = false;   // back to ASAP for the next one
        st.msg = (d ? 'Sent. ' + nm(st.who) + ' will bring it up in about ' + span(d) + '.' : j.booth ? 'Sent. ' + nm(st.who) + ' will bring it up at the next quiet moment.' : 'Sent.') + (j.booth ? '' : ' The booth has to be running for it to air.');
        var t = document.getElementById('prodnote'); if (t) t.value = '';
      }, function (x) { st.err = true; st.msg = x.message; }).then(function () { st.busy = false; drawForm(); drawList(); });
    }
  });
})();
