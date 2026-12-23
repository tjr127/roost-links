/*
 * Admin > Producer (Dec 16, 2026): Ty types a subject, picks who brings it up, and the commentary booth works it into the
 * chat at the next quiet moment. The other two join in.
 * Notes live in Supabase (producer_notes; players can't read them). Edge Function "producer": list / add / cancel need an
 * admin's sign-in; the booth on the sim PC takes the notes and reports back what was said.
 *
 * Co-producer (Dec 18): Ty lends the page to one player, for some minutes, some prompts or both, whichever ends first (card on Admin > Producer). That player
 * gets a push (the same "message" Ty sends from Admin > Message) and a Producer tab under Press with this same page, where he sees
 * only his own notes. One page is drawn at a time; isCo() says which.
 */
(function () {
  var URL_ = 'https://mrnoxorwnhudckkipuzj.supabase.co/functions/v1/producer/', MAX = 400;
  var WHO = [['gordon', 'Gordon'], ['rusty', 'Rusty'], ['scarlett', 'Scarlett']];
  var st = { who: 'rusty', note: '', when: 'asap', num: '5', unit: 'min', cue: 'tee', player: '', busy: false, msg: '', err: false }, L = null, timer = null, loading = false, loadErr = '', seq = 0, got = 0;
  function e(s) { return esc(s); }
  function vis(id) { var s = document.getElementById(id); return !!s && !s.classList.contains('hide'); }
  function isCo() { return vis('newsprod'); }
  function box() { return document.getElementById(isCo() ? 'coprodbody' : 'prodbody'); }
  function shown() { return (vis('adminproducer') || isCo()) && !document.hidden; }
  function user() { var a = window.RL && RL.user(); return a && (a.admin || isCo()) ? a : null; }
  function nm(k) { return (WHO.filter(function (w) { return w[0] === k; })[0] || ['', k])[1]; }
  function at(iso) { var d = new Date(iso); return isNaN(d) ? '' : d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }); }

  function post(route, b) {
    var a = user(); if (!a) return Promise.reject(new Error(isCo() ? 'Sign in to use Producer.' : 'Sign in as Ty to use Producer.'));
    b.token = a.token; var co = isCo(); if (co) b.co = true;
    var ctl = window.AbortController ? new AbortController() : null, t = ctl ? setTimeout(function () { ctl.abort(); }, 15000) : null;
    return fetch(URL_ + route, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(b), signal: ctl ? ctl.signal : undefined })
      .then(function (r) { return r.json(); }, function () { throw new Error('Couldn\'t reach the booth\'s mailbox. Check your signal and try again.'); })
      .then(function (j) {
        clearTimeout(t);
        if (j && j.notes && co === isCo()) { L = j; got = Date.now(); if (!co) info = { booth: !!j.booth, waiting: j.notes.filter(function (n) { return n.state === 'waiting' || n.state === 'taken'; }).length }; drawForm(); }
        if (co && j && j.code === 'co') { setCo(false); gone = true; if (isCo()) window.renderProducer(); }
        if (!j || !j.ok) throw new Error((j && j.error) || 'That didn\'t work. Try again.'); return j;
      },
        function (x) { clearTimeout(t); throw x; });
  }

  // Dec 23: Admin's menu line, and the quick note in "Right now" (admin.js).
  var info = null;
  window.prodInfo = function () { return info; };
  window.prodPeek = function () { return shown() || loading || st.busy || !user() ? Promise.resolve() : post('list', {}); };
  window.prodQuick = function (who, note) { return act(post('add', { who: who, note: note, delay: 0 })); };

  // The delay in seconds: 0 = as soon as possible, -1 = the number isn't usable.
  function delay() {
    if (st.when !== 'late') return 0;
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
    if (n.state === 'waiting' && n.cue) return n.cue === 'tee' ? 'Waiting for ' + n.cue_player + ' on the tee' : 'Waiting for ' + n.cue_player + '\u2019s next shot';
    if (n.state === 'waiting' && n.in_s > 0) return 'Goes out in ' + span(Math.max(1, n.in_s - Math.round((Date.now() - got) / 1000)));
    return STATE[n.state] || n.state;
  }
  // Tonight's card; the whole league when there is no card.
  function names() {
    var t = window.pkTonight ? pkTonight() : []; if (t.length) return t;
    var en = window.data && window.data.entry; return ((en && en.players) || []).map(function (p) { return p.name; });
  }
  function pickHtml() {
    return window.pkHtml ? pkHtml({ items: names().map(function (x) { return { name: x }; }), on: function (x) { return x === st.player; },
      attr: function (x) { return 'data-prod="player" data-v="' + e(x) + '"'; } }) : '';
  }
  function oldBooth() { return !!(L && L.booth && (L.boothVer || 1) < 2); }
  var STATE = { waiting: 'Waiting for a quiet moment', taken: 'Going on air', cancelled: 'Cancelled', passed: 'Didn\'t air', expired: 'Never aired: the booth wasn\'t free within 3 hours' };
  function listHtml() {
    if (!L) return '<div class="empty">' + e(loadErr || 'Loading…') + '</div>';
    if (!L.notes.length) return '<div class="empty">Nothing sent yet.</div>';
    // Dec 23: waiting ones first, then the last three; the rest behind a button.
    var wait = L.notes.filter(function (n) { return n.state === 'waiting' || n.state === 'taken'; }), old = L.notes.filter(function (n) { return wait.indexOf(n) < 0; });
    var more = old.length > 3 ? '<button type="button" class="prod-more" data-prod="all">' + (allOpen ? 'Show fewer' : 'Show all ' + old.length) + '</button>' : '';
    return wait.concat(allOpen ? old : old.slice(0, 3)).map(function (n) {
      return '<div class="prod-n ' + e(n.state) + '"><div class="prod-h"><b>' + e(nm(n.who)) + (n.co_id && !isCo() ? ' <i class="prod-by">from ' + e(n.by_name) + '</i>' : '') + '</b><span>' + e(status(n)) + '</span></div>' +
        '<div class="prod-t">' + e(n.note) + '</div>' +
        (n.lines && n.lines.length ? '<details data-prod-d="' + n.id + '"' + (open[n.id] ? ' open' : '') + '><summary>What they said</summary>' + n.lines.map(function (x) { return '<p>' + e(x) + '</p>'; }).join('') + '</details>' : '') +
        (n.state === 'waiting' ? '<button type="button" class="prod-x" data-prod="cancel" data-v="' + n.id + '">Cancel</button>' : '') + '</div>';
    }).join('') + more;
  }
  var open = {}, allOpen = false;
  function live() { return !L ? '' : L.booth ? '<span class="prod-live on">Booth is listening</span>' : '<span class="prod-live">Booth isn\'t listening. Notes wait up to 3 hours.</span>'; }
  // Only the list and the status line are redrawn on the timer, so typing is never disturbed.
  function drawList() {
    var l = document.getElementById('prodlist'), s = document.getElementById('prodlive'), h;
    if (l && l._h !== (h = listHtml())) { l._h = h; l.innerHTML = h; }
    if (s && s._h !== (h = live())) { s._h = h; s.innerHTML = h; }
    drawCo();
  }
  // ---- Co-producer ----
  var C = { open: false, player: '', min: '30', prompts: '3', busy: false, msg: '', err: false }, gone = false;
  function secs() { var c = L && L.co; return c && c.secs !== null ? Math.max(0, c.secs - Math.round((Date.now() - got) / 1000)) : 0; }
  function coOn() { var c = L && L.co; return !!c && c.on && (c.minutes === null || secs() > 0); }
  function left() {   // "23 min left \u00b7 2 of 3 prompts left"; once one runs out, just that one
    var c = L.co, o = [];
    if (c.prompts !== null && c.left <= 0) return c.prompts === 1 ? 'Prompt used' : 'All prompts used';
    if (c.minutes !== null) { if (secs() <= 0) return 'Time is up'; o.push((secs() < 60 ? 'Under a minute' : span(secs())) + ' left'); }
    if (c.prompts !== null) o.push(c.left + ' of ' + c.prompts + (c.prompts === 1 ? ' prompt' : ' prompts') + ' left');
    return o.join(' \u00b7 ');
  }
  // What's typed in a box: null = left blank (no limit), 0 = not usable.
  function coVal(k) { var t = String(C[k]).trim(), n = Number(t); return !t ? null : n === Math.round(n) && n >= 1 && n <= (k === 'min' ? 300 : 50) ? n : 0; }
  function coOk() { var m = coVal('min'), p = coVal('prompts'); return m !== 0 && p !== 0 && (m !== null || p !== null); }
  function coWords() { var m = coVal('min'), p = coVal('prompts'); return [m ? m + (m === 1 ? ' minute' : ' minutes') : '', p ? p + (p === 1 ? ' prompt' : ' prompts') : ''].filter(Boolean); }
  function coNames() {   // tonight's players first, then the rest of the league
    var t = names(), en = window.data && window.data.entry, all = ((en && en.players) || []), ad = {}; all.forEach(function (p) { if (p.admin) ad[p.name] = 1; });
    var me = window.RL && RL.user(); if (me) ad[me.name] = 1;
    return t.concat(all.map(function (p) { return p.name; }).filter(function (x) { return t.indexOf(x) < 0; })).filter(function (x) { return !ad[x]; });
  }
  function coHtml() {
    if (!L) return '';
    var c = L.co, h = '<div class="bbb-sh">Co-producer</div>';
    if (c) h += '<div class="co-now' + (coOn() ? ' on' : '') + '"><b>' + e(c.player) + '</b><span>' + e(left()) + '</span></div>';
    if (!C.open) {
      h += c ? '<div class="co-two"><button type="button" data-prod="coopen">' + (coOn() ? 'Change' : 'Assign someone') + '</button><button type="button" data-prod="costop" data-v="' + c.id + '"' + (C.busy ? ' disabled' : '') + '>' + (coOn() ? 'End it now' : 'Clear') + '</button></div>'
        : '<div class="pin-hint co-hint">Let one player send prompts too. He gets a Producer tab under Press.</div><div class="co-two one"><button type="button" data-prod="coopen">Assign a co-producer</button></div>';
    } else {
      h += '<div class="msg-k">Who</div>' + (window.pkHtml ? pkHtml({ items: coNames().map(function (x) { return { name: x }; }), on: function (x) { return x === C.player; }, attr: function (x) { return 'data-prod="coplayer" data-v="' + e(x) + '"'; } }) : '') +
        '<div class="co-lim">' + [['min', 'Minutes'], ['prompts', 'Prompts']].map(function (k) {
          return '<label class="msg-k" for="co' + k[0] + '">' + k[1] + '</label><input id="co' + k[0] + '" data-colim="' + k[0] + '" class="msg-in" inputmode="numeric" autocomplete="off" maxlength="3" placeholder="No limit" aria-describedby="codh" value="' + e(C[k[0]]) + '">';
        }).join('') + '</div>' +
        '<div class="prod-dh" id="codh">' + e(coHint()) + '</div>' +
        '<button type="button" class="en-save msg-go" id="cogo" data-prod="costart"' + (coReady() ? '' : ' disabled') + '>' + e(coBtn()) + '</button>' +
        '<div class="co-two one"><button type="button" data-prod="coclose">Never mind</button></div>';
    }
    return h + '<div class="esw-msg' + (C.err ? ' err' : '') + '" role="status">' + e(C.msg) + '</div>';
  }
  function coReady() { return !C.busy && !!C.player && coOk(); }
  function coBtn() { return C.busy ? 'Assigning\u2026' : !C.player ? 'Pick a player' : 'Make ' + C.player + ' co-producer'; }
  function coHint() {
    var m = coVal('min'), p = coVal('prompts');
    if (m === 0) return 'Enter 1 to 300 minutes, or leave it blank.'; if (p === 0) return 'Enter 1 to 50 prompts, or leave it blank.';
    if (m === null && p === null) return 'Fill in at least one.';
    var c = L && L.co; return (m && p ? 'It ends at whichever comes first. The clock starts when you tap the button.' : m ? 'As many prompts as he likes until time runs out. The clock starts when you tap the button.' : 'No time limit. It ends when he has used them.') + (c && coOn() && c.player !== C.player ? ' ' + c.player + ' loses the role.' : '');
  }
  function drawCo() {
    var k = document.getElementById('prodco'); if (!k || !L) return;
    var a = document.activeElement, typing = a && a.getAttribute && a.getAttribute('data-colim') ? a.id : '', pos = typing ? a.selectionStart : 0, h = coHtml();
    if (k._h === h) return; k._h = h; k.innerHTML = h;
    if (typing) { var i = document.getElementById(typing); if (i) { i.focus(); try { i.setSelectionRange(pos, pos); } catch (x) {} } }
  }
  function coStart() {
    var nmx = C.player, m = coVal('min'), p = coVal('prompts'), w = coWords(), a = user();
    C.busy = true; C.msg = ''; drawCo();
    act(post('costart', { player: nmx, minutes: m, prompts: p })).then(function () {
      C.open = false; C.player = ''; C.err = false; C.msg = nmx + ' is co-producer. Sending the alert…'; drawCo();
      return RL.post({ action: 'message', token: a.token, title: 'You\u2019re the co-producer', to: [nmx],
        body: 'Sssshhhh, don\u2019t tell anyone. ' + (m && p ? 'Ty made you co-producer. You get ' + w[1] + ' or ' + w[0] + ', whichever runs out first.' : m ? 'Ty made you co-producer for the next ' + w[0] + '.' : 'Ty made you co-producer. You get ' + w[0] + '.') + ' Open the app, tap Press, then Producer, and tell the commentators what to talk about.' })
        .then(function (q) {
          var miss = (q.missing || []).concat(q.pushOff || []).indexOf(nmx) >= 0, mail = (q.emailed || []).indexOf(nmx) >= 0;
          C.err = miss && !mail; C.msg = !miss ? nmx + ' got the alert \u2713' : mail ? nmx + '\u2019s alerts are off, so he got an email.' : nmx + ' has the role, but his alerts are off. Tell him to open Press > Producer.';
        }, function () { C.err = true; C.msg = nmx + ' has the role, but the alert didn\u2019t go out. Tell him to open Press > Producer.'; });
    }, function (x) { C.err = true; C.msg = x.message; }).then(function () { C.busy = false; drawCo(); });
  }
  // The player's side: is the Producer tab his right now? Asked on load, when he comes back to the app, and every minute while it's open.
  var coFlag = null, coAt = 0;
  try { coFlag = localStorage.getItem('roostCoProd'); } catch (x) {}
  window.coProdOn = function () { var a = window.RL && RL.user(); return !!(a && !a.admin && coFlag === a.name); };
  function pill() { var b = document.getElementById('coprodpill'); if (b) b.classList.toggle('hide', !coProdOn() && !isCo()); }
  function setCo(on) {
    var a = window.RL && RL.user(); coFlag = on && a ? a.name : null;
    try { if (coFlag) localStorage.setItem('roostCoProd', coFlag); else localStorage.removeItem('roostCoProd'); } catch (x) {}
    pill();
  }
  function coCheck() {
    var a = window.RL && RL.user(); if (!a || a.admin) { if (coFlag) setCo(false); pill(); return; }
    if (document.hidden || Date.now() - coAt < 10000) return; coAt = Date.now();
    fetch(URL_ + 'co', { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ name: a.name }) }).then(function (r) { return r.json(); }).then(function (j) {
      if (!j || !j.ok) return; var was = coProdOn(); setCo(j.co);
      if (j.co && !was) { gone = false; if (isCo()) window.renderProducer(); }
    }, function () {});
  }
  setInterval(function () { if (!isCo() && Date.now() - coAt >= 60000) coCheck(); }, 15000);
  document.addEventListener('visibilitychange', coCheck);
  setTimeout(coCheck, 800);
  window.coProdCheck = coCheck;

  function drawForm() {
    document.querySelectorAll('[data-prod="who"]').forEach(function (b) { var on = b.getAttribute('data-v') === st.who; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
    var g = document.getElementById('prodgo'), m = document.getElementById('prodmsg'), c = document.getElementById('prodcount');
    document.querySelectorAll('[data-prod="when"],[data-prod="unit"],[data-prod="cue"]').forEach(function (b) {
      var v = b.getAttribute('data-v'), on = b.getAttribute('data-prod') === 'unit' ? v === st.unit : v === (b.getAttribute('data-prod') === 'cue' ? st.cue : st.when);
      b.classList.toggle('on', on); b.setAttribute('aria-pressed', on);
    });
    var dl = document.getElementById('proddelay'), d = delay(), h = document.getElementById('proddh'); if (dl) dl.classList.toggle('hide', st.when !== 'late');
    var cb = document.getElementById('prodcue'), pk = document.getElementById('prodpk'), ch = document.getElementById('prodch'), cued = st.when === 'cue'; if (cb) cb.classList.toggle('hide', !cued);
    if (pk && cued) { var ph = pickHtml(); if (pk._h !== ph) { pk._h = ph; pk.innerHTML = ph; } }
    if (ch) ch.textContent = !st.player ? 'Pick a player.' : oldBooth() ? 'The booth needs a restart before it can do this.' : st.cue === 'tee' ? 'They bring it up when ' + st.player + ' steps onto his next tee.' : 'They bring it up right after ' + st.player + '\u2019s next shot is called.';
    if (h) { h.textContent = d < 0 ? 'Enter a delay from 1 second to 180 minutes.' : 'Airs at the first quiet moment after that.'; h.classList.toggle('err', d < 0); }
    var over = isCo() && L && !coOn();
    if (g) { g.disabled = over || st.busy || !st.note.trim() || d < 0 || (cued && !st.player); g.textContent = st.busy ? 'Sending…' : 'Send to ' + nm(st.who) + (d > 0 ? ' in ' + span(d) : '') + (cued && st.player ? (st.cue === 'tee' ? ' for ' + st.player + '\u2019s next tee' : ' after ' + st.player + '\u2019s next shot') : ''); if (over) g.textContent = L.co ? left() : 'You\u2019re not the co-producer anymore'; }
    var cl = document.getElementById('coleft'); if (cl && L && L.co) { cl.textContent = left().replace(' \u00b7 ', '\n'); cl.classList.toggle('over', !coOn()); }
    if (c) c.textContent = st.note.length + ' / ' + MAX;
    if (m) { m.textContent = st.msg; m.classList.toggle('err', st.err); }
  }
  window.renderProducer = function () {
    var el = box(), co = isCo(), other = document.getElementById(co ? 'prodbody' : 'coprodbody'); if (!el) return;
    if (other) other.innerHTML = '';   // the two pages share their ids
    if (drawn !== co) { drawn = co; L = keep2 = null; loadErr = ''; seq++; loading = false; st.msg = ''; }
    if (co) pill();
    if (!user()) { el.innerHTML = co ? '<div class="card empty">Sign in to use Producer.</div>' : ''; return; }
    if (co && gone) { el.innerHTML = '<div class="card empty">You\u2019re not the co-producer right now. Ty hands out the job.</div>'; return; }
    el.innerHTML = (co ? '<div class="card co-top"><div><b>You\u2019re the co&#8209;producer</b><small>Feed the commentators something to talk about.</small></div><span id="coleft" role="status"></span></div>' : '') +
      '<div class="card esw msg"><div id="prodlive" aria-live="polite"></div>' +
      '<div class="msg-k">Who brings it up</div><div class="esw-all prod-who">' + WHO.map(function (w) { return '<button type="button" class="tog" data-prod="who" data-v="' + w[0] + '">' + w[1] + '</button>'; }).join('') + '</div>' +
      '<label class="msg-k" for="prodnote">What should they talk about?</label>' +
      '<textarea id="prodnote" class="msg-in" rows="4" maxlength="' + MAX + '" placeholder="e.g. Clint bought a new driver this week and still can\'t find a fairway.">' + e(st.note) + '</textarea>' +
      '<div class="msg-count" id="prodcount"></div>' +
      '<div class="msg-k">When</div><div class="esw-all prod-when"><button type="button" class="tog" data-prod="when" data-v="asap">ASAP</button><button type="button" class="tog" data-prod="when" data-v="late">Delay</button><button type="button" class="tog" data-prod="when" data-v="cue">Player</button></div>' +
      '<div id="proddelay" class="esw-all prod-delay"><input id="prodnum" class="msg-in" inputmode="decimal" autocomplete="off" maxlength="5" aria-label="Delay" aria-describedby="proddh" value="' + e(st.num) + '">' +
      '<button type="button" class="tog" data-prod="unit" data-v="sec">Seconds</button><button type="button" class="tog" data-prod="unit" data-v="min">Minutes</button><div class="prod-dh" id="proddh"></div></div>' +
      '<div id="prodcue"><div id="prodpk"></div><div class="esw-all prod-when2"><button type="button" class="tog" data-prod="cue" data-v="tee">On his next tee</button><button type="button" class="tog" data-prod="cue" data-v="shot">After his next shot</button></div><div class="prod-dh" id="prodch"></div></div>' +
      '<button type="button" class="en-save msg-go" id="prodgo" data-prod="send"></button>' +
      '<div class="pin-hint">They put it in their own words, and the other two join in. ' + (co ? 'Ty can see what you send, and everyone in the room hears it.' : 'Only you can see this page, but everyone in the room hears it.') + '</div>' +
      '<div class="esw-msg" id="prodmsg" role="status"></div></div>' +
      '<div class="card prod-list"><div class="bbb-sh">Sent to the booth</div><div id="prodlist"></div></div>' +
      (co ? '' : '<div class="card co-card" id="prodco"></div>');
    drawForm(); drawList(); tick(true);
  };
  function tick(now) {
    clearTimeout(timer);
    if (!shown() || !user()) return;
    if (!now || loading) { timer = setTimeout(function () { tick(true); }, 4000); return; }
    loading = true; var mine = seq, keep = L;
    post('list', {}).then(function () { loadErr = ''; }, function (x) { loadErr = x.message; }).then(function () { if (drawn !== isCo()) return; loading = false; if (mine !== seq) L = keep2 || keep; drawForm(); drawList(); tick(false); });
  }
  var drawn = null, keep2 = null;   // the answer to a send or cancel beats a list that was asked for before it
  function act(p) { seq++; return p.then(function (j) { keep2 = L; return j; }, function (x) { keep2 = L; throw x; }); }
  document.addEventListener('visibilitychange', function () { if (shown()) tick(true); });
  document.addEventListener('toggle', function (ev) { var d = ev.target, id = d.getAttribute && d.getAttribute('data-prod-d'); if (id) open[id] = d.open; }, true);
  document.addEventListener('input', function (ev) {
    var lim = ev.target.getAttribute && ev.target.getAttribute('data-colim');
    if (lim) { C[lim] = ev.target.value; C.msg = ''; var g = document.getElementById('cogo'), q = document.getElementById('codh'); if (g) { g.disabled = !coReady(); g.textContent = coBtn(); } if (q) q.textContent = coHint(); return; }
    if (ev.target.id === 'prodnum') st.num = ev.target.value; else if (ev.target.id === 'prodnote') st.note = ev.target.value; else return; st.msg = ''; drawForm(); });
  document.addEventListener('click', function (ev) {
    var b = ev.target.closest && ev.target.closest('[data-prod]'); if (!b || b.disabled) return;
    var k = b.getAttribute('data-prod'), v = b.getAttribute('data-v');
    if (k === 'who') { st.who = v; st.msg = ''; drawForm(); }
    else if (k === 'when') { st.when = v; st.msg = ''; drawForm(); }
    else if (k === 'player') { st.player = v; st.msg = ''; drawForm(); }
    else if (k === 'cue') { st.cue = v; st.msg = ''; drawForm(); }
    else if (k === 'unit') { st.unit = v; st.msg = ''; drawForm(); }
    else if (k === 'all') { allOpen = !allOpen; drawList(); }
    else if (k === 'coopen') { C.open = true; C.msg = ''; drawCo(); }
    else if (k === 'coclose') { C.open = false; C.msg = ''; drawCo(); }
    else if (k === 'coplayer') { C.player = v; C.msg = ''; drawCo(); }
    else if (k === 'costart' && coReady()) coStart();
    else if (k === 'costop') { C.busy = true; C.msg = ''; drawCo(); act(post('costop', { id: Number(v) })).then(function () { C.err = false; }, function (x) { C.err = true; C.msg = x.message; }).then(function () { C.busy = false; drawCo(); }); }
    else if (k === 'cancel') { b.disabled = true; act(post('cancel', { id: Number(v) })).then(function (j) { st.msg = j.error || ''; st.err = !!j.error; }, function (x) { st.msg = x.message; st.err = true; }).then(function () { var l = document.getElementById('prodlist'); if (l) l._h = ''; drawForm(); drawList(); }); }
    else if (k === 'send' && !st.busy && st.note.trim() && delay() >= 0 && (st.when !== 'cue' || st.player)) {
      var d = delay(), q = st.when === 'cue' ? { cue: st.cue, player: st.player } : null; st.busy = true; st.msg = ''; drawForm();
      act(post('add', { who: st.who, note: st.note, delay: d, cue: q && q.cue, player: q && q.player })).then(function (j) {
        st.note = ''; st.err = false; st.when = 'asap';   // back to ASAP for the next one
        st.msg = (q ? 'Sent. It waits for ' + q.player + (q.cue === 'tee' ? ' to step onto a tee.' : '\u2019s next shot.') : d ? 'Sent. ' + nm(st.who) + ' will bring it up in about ' + span(d) + '.' : j.booth ? 'Sent. ' + nm(st.who) + ' will bring it up at the next quiet moment.' : 'Sent.') + (!j.booth ? ' The booth has to be running for it to air.' : q && (j.boothVer || 1) < 2 ? ' Restart the booth first: the one running can\u2019t do this yet.' : '');
        var t = document.getElementById('prodnote'); if (t) t.value = '';
      }, function (x) { st.err = true; st.msg = x.message; }).then(function () { st.busy = false; drawForm(); drawList(); });
    }
  });
})();
