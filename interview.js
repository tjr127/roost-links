/*
 * Admin > Interview (Dec 17, 2026): Scarlett interviews a real player on the lapel mic. Ty picks the man and starts it; the booth on
 * the sim PC asks the questions, listens, and reports every step here. Edge Function "interview" (admin sign-in only).
 */
(function () {
  var URL_ = 'https://mrnoxorwnhudckkipuzj.supabase.co/functions/v1/interview/';
  var st = { player: '', topic: '', n: 3, busy: false, msg: '', err: false }, L = null, timer = null, seq = 0, loadErr = '', view = '';
  function e(s) { return esc(s); }
  function box() { return document.getElementById('ivbody'); }
  function shown() { var s = document.getElementById('admininterview'); return !!s && !s.classList.contains('hide') && !document.hidden; }
  function user() { var a = window.RL && RL.user(); return a && a.admin ? a : null; }
  function iv() { return L && L.iv; }
  function open() { var i = iv(); return !!i && (i.state === 'waiting' || i.state === 'live'); }

  function post(route, b) {
    var a = user(); if (!a) return Promise.reject(new Error('Sign in as Ty to run interviews.'));
    b.token = a.token; var mine = ++seq;
    var ctl = window.AbortController ? new AbortController() : null, t = ctl ? setTimeout(function () { ctl.abort(); }, 12000) : null;
    return fetch(URL_ + route, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(b), signal: ctl ? ctl.signal : undefined })
      .then(function (r) { return r.json(); }).catch(function () { throw new Error('Couldn\'t reach the booth. Check your signal and try again.'); })
      .then(function (j) { clearTimeout(t); if (j && 'iv' in j && mine === seq) { L = j; loadErr = ''; } if (!j || !j.ok) throw new Error((j && j.error) || 'That didn\'t work. Try again.'); return j; },
        function (x) { clearTimeout(t); throw x; });
  }
  // Dec 23: Admin's menu line (admin.js).
  window.ivInfo = function () { var i = iv(); return L ? { booth: !!L.booth, mic: !!L.mic, live: open(), player: i ? i.player : '' } : null; };
  window.ivPeek = function () { return shown() || st.busy || !user() ? Promise.resolve() : post('state', {}); };
  function names() {
    var t = window.pkTonight ? pkTonight() : []; if (t.length) return t;
    var en = window.data && window.data.entry; return ((en && en.players) || []).map(function (p) { return p.name; });
  }
  function turns(i) {
    return (i.turns || []).map(function (t) { return '<p' + (t.who === i.player ? ' class="him"' : '') + '><b>' + e(t.who) + '</b> ' + e(t.text) + '</p>'; }).join('');
  }
  var PH = { waiting: ['Waiting for a quiet moment', 'It starts as soon as the booth stops talking.'], talking: ['Scarlett is asking', 'Get ready to answer.'],
    listening: ['Listening', 'Talk now. She moves on when he stops, or when you tap Done talking.'], thinking: ['Scarlett is thinking', 'A few seconds.'], wrap: ['Back to the booth', 'That\'s a wrap.'], over: ['Finishing', ''] };
  var END = { done: 'Finished', stopped: 'Stopped', failed: 'Didn\'t finish', cancelled: 'Cancelled' };

  function formHtml() {
    var i = iv();
    return '<div class="card esw msg"><div id="ivlive" aria-live="polite"></div><div class="msg-k">Who is on the mic</div><div id="ivpk"></div>' +
      '<label class="msg-k" for="ivtopic">What should she ask about? (optional)</label><input id="ivtopic" class="msg-in" maxlength="300" autocomplete="off" placeholder="e.g. the 8 on the 11th" value="' + e(st.topic) + '">' +
      '<div class="msg-k">Questions</div><div class="esw-all iv-n">' + [1, 2, 3, 4, 5].map(function (n) { return '<button type="button" class="tog" data-iv="n" data-v="' + n + '">' + n + '</button>'; }).join('') + '</div>' +
      '<button type="button" class="en-save msg-go" id="ivgo" data-iv="start"></button>' +
      '<div class="pin-hint">During a round, pick 1 or 2 and a man who isn\'t up soon: the next shot ends the interview. Clip on one lapel mic and switch it on. Everyone else stays quiet while he answers. The booth saves his words, not the recording.</div><div class="esw-msg" id="ivmsg" role="status"></div></div>' +
      (i ? '<details class="card iv-last iv-fold"><summary>Last interview: ' + e(i.player) + '</summary><div class="iv-end ' + e(i.state) + '">' + e((END[i.state] || i.state) + (i.note ? '. ' + i.note : '')) + '</div>' + turns(i) + '</details>' : '');
  }
  function liveHtml() {
    var i = iv();
    return '<div class="card esw msg iv-on"><div class="iv-who">' + e(i.player) + '<span id="ivcount"></span></div><div id="ivphase" role="status"></div><div id="ivq"></div>' +
      '<button type="button" class="iv-done" data-iv="done" id="ivdone">Done talking</button>' +
      '<div class="iv-two"><button type="button" data-iv="wrap" id="ivwrap">End interview</button><button type="button" data-iv="cut" id="ivcut">Stop now</button></div>' +
      '<div class="pin-hint">End interview lets Scarlett thank him first. Stop now cuts everything off.</div><div class="esw-msg" id="ivmsg" role="status"></div></div>' +
      '<div class="card iv-last"><div class="bbb-sh">What was said</div><div id="ivturns"></div></div>';
  }
  function put(id, h) { var x = document.getElementById(id); if (x && x._h !== h) { x._h = h; x.innerHTML = h; } }
  function draw() {
    var el = box(); if (!el) return;
    if (!user()) { el.innerHTML = ''; view = ''; return; }
    var i = iv(), v = open() ? 'live' + i.id : 'form' + (i ? i.id + i.state : '');
    if (v !== view || !el.firstChild) { var f = document.activeElement && document.activeElement.id; view = v; el.innerHTML = open() ? liveHtml() : formHtml(); if (f === 'ivtopic' && document.getElementById(f)) document.getElementById(f).focus(); }
    var m = document.getElementById('ivmsg'); if (m) { m.textContent = st.msg; m.classList.toggle('err', st.err); }
    if (open()) {
      var p = i.state === 'waiting' ? 'waiting' : i.phase, x = PH[p] || PH.thinking, tapped = i.done_q >= i.q && i.q > 0;
      put('ivcount', i.q ? 'Question ' + i.q + ' of ' + i.questions : '');
      put('ivphase', '<div class="iv-ph ' + e(p) + '"><b>' + e(x[0]) + '</b><small>' + e(i.note || x[1]) + '</small></div>');
      put('ivq', i.question && (p === 'talking' || p === 'listening') ? '<div class="iv-q">' + e(i.question) + '</div>' : '');
      put('ivturns', turns(i) || '<div class="empty">Nothing yet.</div>');
      document.getElementById('ivdone').disabled = p !== 'listening' || tapped;
      document.getElementById('ivwrap').disabled = !!i.stop || p === 'wrap'; document.getElementById('ivcut').disabled = i.stop === 'cut';
      return;
    }
    put('ivlive', !L ? '<span class="prod-live">' + e(loadErr || 'Checking the booth…') + '</span>' : !L.booth ? '<span class="prod-live">Booth isn\'t listening. Start the commentary first.</span>' :
      !L.mic ? '<span class="prod-live">Booth is on, but it can\'t see the lapel mic. Is the receiver plugged in?</span>' : '<span class="prod-live on">Booth and mic are ready</span>');
    put('ivpk', window.pkHtml ? pkHtml({ items: names().map(function (n) { return { name: n }; }), on: function (n) { return n === st.player; }, attr: function (n) { return 'data-iv="player" data-v="' + e(n) + '"'; } }) : '');
    document.querySelectorAll('[data-iv="n"]').forEach(function (b) { var on = Number(b.getAttribute('data-v')) === st.n; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
    var g = document.getElementById('ivgo'); g.disabled = st.busy || !st.player || !L || !L.booth || !L.mic; g.textContent = st.busy ? 'Starting…' : st.player ? 'Start with ' + st.player : 'Pick a player';
  }
  window.renderInterview = function () { view = ''; draw(); tick(true); };
  function tick(now) {
    clearTimeout(timer); if (!shown() || !user()) return;
    if (!now) { timer = setTimeout(function () { tick(true); }, open() ? 900 : 4000); return; }
    if (st.busy) return tick(false);
    post('state', {}).then(null, function (x) { loadErr = x.message; }).then(function () { draw(); tick(false); });
  }
  function act(p) { return p.then(function () { st.msg = ''; st.err = false; }, function (x) { st.msg = x.message; st.err = true; }).then(function () { st.busy = false; draw(); tick(false); }); }
  document.addEventListener('visibilitychange', function () { if (shown()) tick(true); });
  document.addEventListener('input', function (ev) { if (ev.target.id === 'ivtopic') st.topic = ev.target.value; });
  document.addEventListener('click', function (ev) {
    var b = ev.target.closest && ev.target.closest('[data-iv]'); if (!b || b.disabled) return;
    var k = b.getAttribute('data-iv'), v = b.getAttribute('data-v'), i = iv();
    if (k === 'player') { st.player = v; st.msg = ''; draw(); }
    else if (k === 'n') { st.n = Number(v); draw(); }
    else if (k === 'start' && !st.busy && st.player) { st.busy = true; st.msg = ''; draw(); act(post('start', { player: st.player, topic: st.topic, questions: st.n }).then(function () { st.topic = ''; st.player = ''; })); }
    else if ((k === 'done' || k === 'wrap' || k === 'cut') && i) { b.disabled = true; act(post('tap', { id: i.id, what: k, q: i.q })); }
  });
})();
