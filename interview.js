/*
 * Admin > Interview (Dec 17, 2026): Scarlett interviews a real player on the lapel mic. Ty picks the man and starts it; the booth on
 * the sim PC asks the questions, listens, and reports every step here. Edge Function "interview" (admin sign-in only).
 * Dec 23: "New guest" is a longer, slower one, just Scarlett and him, to fill his bio. Ty checks the draft here before it saves
 * Dec 25: "About a player" is the same interview with somebody who knows him; what they say is added to HIS bio (iv.topic = his name).
 * (Apps Script actions guestdraft and guestsave, bio-guest.gs). His edits are kept on this phone until then.
 */
(function () {
  var URL_ = 'https://mrnoxorwnhudckkipuzj.supabase.co/functions/v1/interview/';
  var st = { mode: 'player', guest: '', about: '', player: '', topic: '', n: 3, busy: false, msg: '', err: false }, L = null, timer = null, seq = 0, loadErr = '', view = '', rv = null, moreAt = '', bn = null, bnBusy = false, bnErr = '';
  function e(s) { return esc(s); }
  function box() { return document.getElementById('ivbody'); }
  function shown() { var s = document.getElementById('admininterview'); return !!s && !s.classList.contains('hide') && !document.hidden; }
  // "jim" typed in a hurry is Jim; anything with a capital in it is left as typed
  function cap(n) { n = String(n || '').trim(); return n === n.toLowerCase() ? n.replace(/(^|[\s-])([a-z])/g, function (m, a, b) { return a + b.toUpperCase(); }) : n; }
  function isG(i) { return !!i && i.kind === 'guest'; }
  function abt(i) { return isG(i) && i.topic ? i.topic : ''; }   // the man they talk about
  function who(g) { return g.topic || g.player; }                // whose bio it goes in
  function bioNames() {
    var a = user(); if (bn || bnBusy || bnErr || !a) return; bnBusy = true; bnErr = '';
    RL.post({ action: 'bios', token: a.token }).then(function (r) { bn = r.players || []; }, function (x) { bnErr = x.message || 'Couldn\'t load the names.'; }).then(function () { bnBusy = false; draw(); });
  }
  function owed() { return L && !open() && L.guest && !(rv && rv.gone === L.guest.id) ? L.guest : null; }   // a bio waiting for Ty's check
  function pend() { var g = owed(); return g && st.later !== g.id ? g : null; }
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
  window.ivInfo = function () { var i = iv(); return L ? { booth: !!L.booth, mic: !!L.mic, live: open(), player: i ? i.player : '', bio: owed() ? who(owed()) : '' } : null; };
  window.ivPeek = function () { return shown() || st.busy || !user() ? Promise.resolve() : post('state', {}); };
  function names() {
    var t = window.pkTonight ? pkTonight() : []; if (t.length) return t;
    var en = window.data && window.data.entry; return ((en && en.players) || []).map(function (p) { return p.name; });
  }
  function turns(i) {
    return (i.turns || []).map(function (t) { return '<p' + (t.who === i.player ? ' class="him"' : '') + '><b>' + e(t.who) + '</b> ' + e(t.text) + '</p>'; }).join('');
  }
  var PH = { waiting: ['Waiting for a quiet moment', 'It starts as soon as the booth stops talking.'], talking: ['Scarlett is asking', 'Get ready to answer.'],
    listening: ['Listening', 'Talk now. She moves on after a few quiet seconds, or when you tap Done talking.'], thinking: ['Scarlett is thinking', 'A few seconds.'], wrap: ['Back to the booth', 'That\'s a wrap.'], over: ['Finishing', ''] };
  var END = { done: 'Finished', stopped: 'Stopped', failed: 'Didn\'t finish', cancelled: 'Cancelled' };

  function modes() { var g = owed(); return (g ? '<button type="button" class="iv-owed" data-iv="back">Check ' + e(who(g)) + '\'s bio</button>' : '') + '<div class="esw-all iv-mode"><button type="button" class="tog" data-iv="mode" data-v="player">Player</button><button type="button" class="tog" data-iv="mode" data-v="guest">New guest</button><button type="button" class="tog" data-iv="mode" data-v="about">About a player</button></div>'; }
  function guestForm() {
    return '<div class="card esw msg">' + modes() + '<div id="ivlive" aria-live="polite"></div><label class="msg-k" for="ivguest">What the booth should call him</label>' +
      '<input id="ivguest" class="msg-in" maxlength="24" autocomplete="off" autocapitalize="words" placeholder="First name or nickname" value="' + e(st.guest) + '">' +
      '<button type="button" class="en-save msg-go" id="ivgo" data-iv="start"></button>' +
      '<div class="pin-hint">About 10 questions, just Scarlett and him. She tells him the booth will use his answers. Do it somewhere quiet, before he tees off: a shot in the round ends it. You check the bio before it saves.</div><div class="esw-msg" id="ivmsg" role="status"></div></div>';
  }
  function aboutForm() {
    return '<div class="card esw msg">' + modes() + '<div id="ivlive" aria-live="polite"></div><div class="msg-k">Who do you want more on?</div><div id="ivabout"></div>' +
      '<label class="msg-k" for="ivguest">Who\'s on the mic?</label>' +
      '<input id="ivguest" class="msg-in" maxlength="24" autocomplete="off" autocapitalize="words" placeholder="Somebody who knows him" value="' + e(st.guest) + '">' +
      '<button type="button" class="en-save msg-go" id="ivgo" data-iv="start"></button>' +
      '<div class="pin-hint">About 10 questions, just Scarlett and whoever is on the mic. She knows what\'s already in his bio and goes after what isn\'t. Do it somewhere quiet, with him out of the room. A shot in the round ends it. You check it before anything is added to his bio.</div><div class="esw-msg" id="ivmsg" role="status"></div></div>';
  }
  // ---- The bio draft ----
  function keep() { try { localStorage.setItem('ivBio', JSON.stringify({ id: rv.id, player: rv.player, exists: rv.exists, sections: rv.sections, left: rv.left })); } catch (x) {} }
  function review(g) {
    if (rv && rv.id === g.id) return;
    rv = { id: g.id, about: g.topic || '', by: g.player, player: cap(who(g)), sections: null, busy: false, err: '' };
    try { var k = JSON.parse(localStorage.getItem('ivBio') || 'null'); if (k && k.id === g.id) { rv.player = cap(k.player); rv.exists = k.exists; rv.sections = k.sections; rv.left = k.left; } } catch (x) {}
    if (!rv.sections) makeDraft(g);
  }
  function makeDraft(g) {
    var a = user(), me = rv; me.busy = true; me.err = '';
    RL.post({ action: 'guestdraft', token: a.token, player: g.player, about: g.topic || '', turns: g.turns }, { ms: 100000, tries: 1 }).then(function (r) { me.sections = r.sections; me.exists = r.exists; me.left = r.left; if (rv === me) keep(); }, function (x) { me.err = x.message || 'Couldn\'t write the draft. Try again.'; })
      .then(function () { me.busy = false; view = ''; draw(); });
  }
  function saveBio() {
    var a = user(), me = rv, f = {}; me.sections.forEach(function (s) { f[s.key] = s.text; }); me.busy = true; me.err = ''; view = ''; draw();
    RL.post({ action: 'guestsave', token: a.token, id: me.id, player: cap(me.player), fields: f }).then(function (r) {
      return finish(me, 'saved', r.player + (me.about ? '\'s bio has the new material.' : '\'s bio is saved.') + ' The booth loads it by itself.');
    }, function (x) { me.busy = false; me.err = x.message || 'Couldn\'t save. Try again.'; view = ''; draw(); });
  }
  function finish(me, state, msg) {
    var end = function () { rv = { gone: me.id }; try { localStorage.removeItem('ivBio'); } catch (x) {} st.mode = me.about ? 'about' : 'player'; st.guest = ''; st.msg = msg; st.err = false; view = ''; draw(); };
    return post('bio', { id: me.id, state: state }).then(end, end);   // the bio itself is in the sheet by now; a second save writes nothing
  }
  function dropBio(me) {   // unlike a save, nothing happened yet if this fails
    post('bio', { id: me.id, state: 'dropped' }).then(function () { rv = { gone: me.id }; try { localStorage.removeItem('ivBio'); } catch (x) {} st.msg = 'Thrown away.'; st.err = false; },
      function (x) { me.busy = false; me.err = x.message; }).then(function () { view = ''; draw(); });
  }
  function reviewHtml(g) {
    var said = '<details class="card iv-last iv-fold"><summary>What ' + (g.topic ? e(g.player) : 'he') + ' said</summary>' + turns(g) + '</details>';
    if (!rv.sections) return '<div class="card esw msg"><div class="iv-who">' + e(who(g)) + '\'s bio</div><p class="st-note" role="status">' + (rv.busy ? 'Writing it up from what ' + (g.topic ? g.player : 'he') + ' said…' : e(rv.err)) + '</p>' +
      (rv.busy ? '' : '<button type="button" class="en-save" data-iv="redraft">Try again</button><div class="iv-two"><button type="button" data-iv="later">Later</button><button type="button" data-iv="drop">Throw it away</button></div>') + '</div>' + said;
    var dis = rv.busy ? ' disabled' : '';
    return '<div class="card esw msg iv-rev"><div class="iv-who">' + (rv.about ? 'More on ' + e(rv.player) + ', from ' + e(rv.by) : 'Check his bio') + '</div><p class="st-note">Names are the likeliest thing to be wrong. [?] marks the ones to check.' + (rv.about ? ' <b>This gets added under what\'s already in ' + e(rv.player) + '\'s bio.</b>' : rv.exists ? ' <b>' + e(rv.player) + ' already has a bio, so this gets added to it.</b>' : '') + '</p>' +
      (rv.left && rv.left.length ? '<div class="st-note"><b>' + rv.left.length + (rv.left.length === 1 ? ' answer isn\'t' : ' answers aren\'t') + ' in the draft.</b> Too private, or not sure where to put it. Type it in below if you want it.<ul>' + rv.left.map(function (x) { return '<li>' + e(x) + '</li>'; }).join('') + '</ul></div>' : '') +
      (rv.about ? '' : '<label class="msg-k" for="ivname">What the booth calls him</label><input id="ivname" class="msg-in" maxlength="24" autocomplete="off" value="' + e(rv.player) + '"' + dis + '>') +
      rv.sections.map(function (s, n) { var full = s.key === 'full'; return '<label class="msg-k" for="ivs' + n + '">' + e(s.label) + '</label>' + (full ? '<input id="ivs' + n + '" class="msg-in" data-ivs="' + n + '" maxlength="80" autocomplete="off" value="' + e(s.text) + '"' + dis + '>' :
        '<textarea id="ivs' + n + '" class="msg-in" data-ivs="' + n + '" maxlength="1500" rows="' + Math.min(8, Math.max(2, s.text.split('\n').length + Math.floor(s.text.length / 45))) + '"' + dis + '>' + e(s.text) + '</textarea>'); }).join('') +
      '<button type="button" class="en-save" data-iv="savebio"' + dis + '>' + (rv.busy ? 'Saving…' : rv.about ? 'Add to his bio' : 'Save his bio') + '</button><div class="esw-msg err" role="status">' + e(rv.err) + '</div>' +
      '<div class="iv-two"><button type="button" data-iv="later"' + dis + '>Later</button><button type="button" data-iv="drop"' + dis + '>Throw it away</button></div></div>' + said;
  }
  function formHtml() {
    var i = iv();
    if (st.mode === 'guest') return guestForm();
    if (st.mode === 'about') return aboutForm();
    return '<div class="card esw msg">' + modes() + '<div id="ivlive" aria-live="polite"></div><div class="msg-k">Who is on the mic</div><div id="ivpk"></div>' +
      '<label class="msg-k" for="ivtopic">What should she ask about? (optional)</label><input id="ivtopic" class="msg-in" maxlength="300" autocomplete="off" placeholder="e.g. the 8 on the 11th" value="' + e(st.topic) + '">' +
      '<div class="msg-k">Questions</div><div class="esw-all iv-n">' + [1, 2, 3, 4, 5].map(function (n) { return '<button type="button" class="tog" data-iv="n" data-v="' + n + '">' + n + '</button>'; }).join('') + '</div>' +
      '<button type="button" class="en-save msg-go" id="ivgo" data-iv="start"></button>' +
      '<div class="pin-hint">During a round, pick 1 or 2 and a man who isn\'t up soon: the next shot ends the interview. Clip on one lapel mic and switch it on. Everyone else stays quiet while he answers. The booth saves his words, not the recording.</div><div class="esw-msg" id="ivmsg" role="status"></div></div>' +
      (i ? '<details class="card iv-last iv-fold"><summary>Last interview: ' + e(i.player) + (abt(i) ? ' on ' + e(abt(i)) : '') + '</summary><div class="iv-end ' + e(i.state) + '">' + e((END[i.state] || i.state) + (i.note ? '. ' + i.note : '')) + '</div>' + turns(i) + '</details>' : '');
  }
  function liveHtml() {
    var i = iv();
    return '<div class="card esw msg iv-on"><div class="iv-who">' + e(i.player) + (abt(i) ? ' on ' + e(abt(i)) : '') + '<span id="ivcount"></span></div><div id="ivphase" role="status"></div><div id="ivq"></div>' +
      '<button type="button" class="iv-done" data-iv="done" id="ivdone">Done talking</button>' +
      (isG(i) ? '<div class="iv-two"><button type="button" data-iv="more" id="ivmore">Let ' + (abt(i) ? 'them' : 'him') + ' finish</button><button type="button" data-iv="skip" id="ivskip">Skip question</button></div>' : '') +
      '<div class="iv-two"><button type="button" data-iv="wrap" id="ivwrap">End interview</button><button type="button" data-iv="cut" id="ivcut">Stop now</button></div>' +
      '<div class="pin-hint">' + (isG(i) ? (abt(i) ? 'Let them finish goes back to the last answer if she cut in. ' : 'Let him finish goes back to his last answer if she cut in. ') : '') + 'End interview lets Scarlett say thank you first. Stop now cuts everything off.</div><div class="esw-msg" id="ivmsg" role="status"></div></div>' +
      '<div class="card iv-last"><div class="bbb-sh">What was said</div><div id="ivturns"></div></div>';
  }
  function put(id, h) { var x = document.getElementById(id); if (x && x._h !== h) { x._h = h; x.innerHTML = h; } }
  function draw() {
    var el = box(); if (!el) return;
    if (!user()) { el.innerHTML = ''; view = ''; return; }
    var g = pend();
    if (g) {
      review(g); var w = 'bio' + g.id + (rv.sections ? 'y' : 'n') + rv.busy + rv.err;
      if (w !== view) { view = w; el.innerHTML = reviewHtml(g); }
      return;
    }
    var i = iv(), v = open() ? 'live' + i.id : 'form' + st.mode + (owed() ? 'o' : '') + (i ? i.id + i.state : '');
    if (v !== view || !el.firstChild) { var f = document.activeElement && document.activeElement.id; view = v; el.innerHTML = open() ? liveHtml() : formHtml(); if ((f === 'ivtopic' || f === 'ivguest') && document.getElementById(f)) document.getElementById(f).focus(); }
    var m = document.getElementById('ivmsg'); if (m) { m.textContent = st.msg; m.classList.toggle('err', st.err); }
    if (open()) {
      var p = i.state === 'waiting' ? 'waiting' : i.phase, x = PH[p] || PH.thinking, tapped = (i.done_q >= i.q || i.skip_q >= i.q) && i.q > 0;
      put('ivcount', isG(i) ? (i.step ? 'Topic ' + i.step + ' of ' + i.questions : '') : i.q ? 'Question ' + i.q + ' of ' + i.questions : '');
      put('ivphase', '<div class="iv-ph ' + e(p) + '"><b>' + e(x[0]) + '</b><small>' + e(i.note || x[1]) + '</small></div>');
      put('ivq', i.question && (p === 'talking' || p === 'listening') ? '<div class="iv-q">' + e(i.question) + '</div>' : '');
      put('ivturns', turns(i) || '<div class="empty">Nothing yet.</div>');
      document.getElementById('ivdone').disabled = p !== 'listening' || tapped;
      if (isG(i)) {
        document.getElementById('ivmore').disabled = !!i.stop || !(p === 'talking' || p === 'thinking') || i.q < 1 || moreAt === i.q + p + i.more_n || !(i.turns || []).some(function (t) { return t.who === i.player; });
        document.getElementById('ivskip').disabled = !!i.stop || p !== 'listening' || tapped;
      }
      document.getElementById('ivwrap').disabled = !!i.stop || p === 'wrap'; document.getElementById('ivcut').disabled = i.stop === 'cut';
      return;
    }
    var need = st.mode === 'about' ? 3 : 2;
    put('ivlive', !L ? '<span class="prod-live">' + e(loadErr || 'Checking the booth…') + '</span>' : !L.booth ? '<span class="prod-live">Booth isn\'t listening. Start the commentary first.</span>' :
      !L.mic ? '<span class="prod-live">Booth is on, but it can\'t see the lapel mic. Is the receiver plugged in?</span>' : st.mode !== 'player' && !(L.ver >= need) ? '<span class="prod-live">The booth needs its update before it can do this one</span>' : '<span class="prod-live on">Booth and mic are ready</span>');
    document.querySelectorAll('[data-iv="mode"]').forEach(function (b) { var on = b.getAttribute('data-v') === st.mode; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
    var go = document.getElementById('ivgo'), gn = cap(st.guest);
    if (st.mode === 'guest') { go.disabled = st.busy || !gn || !L || !L.booth || !L.mic || !(L.ver >= 2); go.textContent = st.busy ? 'Starting…' : gn ? 'Start with ' + gn : 'Type his name'; return; }
    if (st.mode === 'about') {
      if (!st.about && isG(i) && !i.topic && bn && bn.indexOf(i.player) >= 0) st.about = i.player;   // the guest she just talked to
      bioNames();
      put('ivabout', bn ? pkHtml({ items: bn.map(function (n) { return { name: n }; }), on: function (n) { return n === st.about; }, attr: function (n) { return 'data-iv="about" data-v="' + e(n) + '"'; } }) :
        '<p class="st-note">' + (bnErr ? e(bnErr) + ' <button type="button" class="lnk" data-iv="names">Try again</button>' : 'Loading the names…') + '</p>');
      var same = gn && gn.toLowerCase() === st.about.toLowerCase();
      go.disabled = st.busy || !gn || !st.about || same || !L || !L.booth || !L.mic || !(L.ver >= need);
      go.textContent = st.busy ? 'Starting…' : !st.about ? 'Pick who it\'s about' : !gn ? 'Type who\'s on the mic' : same ? 'Pick somebody else for the mic' : 'Ask ' + gn + ' about ' + st.about; return;
    }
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
  document.addEventListener('input', function (ev) {
    var t = ev.target, n = t.getAttribute && t.getAttribute('data-ivs');
    if (t.id === 'ivtopic') st.topic = t.value;
    else if (t.id === 'ivguest') { st.guest = t.value; draw(); }
    else if (t.id === 'ivname' && rv && rv.sections) { rv.player = t.value; keep(); }
    else if (n && rv && rv.sections) { rv.sections[n].text = t.value; keep(); }
  });
  document.addEventListener('click', function (ev) {
    var b = ev.target.closest && ev.target.closest('[data-iv]'); if (!b || b.disabled) return;
    var k = b.getAttribute('data-iv'), v = b.getAttribute('data-v'), i = iv();
    if (k === 'about') { st.about = v; st.msg = ''; draw(); }
    else if (k === 'names') { bnErr = ''; draw(); }
    else if (k === 'player') { st.player = v; st.msg = ''; draw(); }
    else if (k === 'n') { st.n = Number(v); draw(); }
    else if (k === 'mode') { st.mode = v; st.msg = ''; draw(); }
    else if (k === 'later' && owed()) { st.later = owed().id; st.mode = 'player'; st.guest = ''; view = ''; draw(); }
    else if (k === 'back') { st.later = 0; draw(); }
    else if (k === 'redraft' && rv && !rv.busy && pend()) { makeDraft(pend()); view = ''; draw(); }
    else if (k === 'savebio' && rv && !rv.busy) { if (!rv.player.trim()) { rv.err = 'Give him a name first.'; view = ''; draw(); } else saveBio(); }
    else if (k === 'drop' && rv && !rv.busy) { if (b.getAttribute('data-sure')) { rv.busy = true; b.disabled = true; dropBio(rv); } else { b.setAttribute('data-sure', '1'); b.textContent = 'Tap again to delete'; } }
    else if (k === 'start' && st.mode === 'about') { if (st.busy || !st.guest.trim() || !st.about) return; st.busy = true; st.msg = ''; draw(); act(post('start', { kind: 'guest', player: cap(st.guest), about: st.about })); }
    else if (k === 'start' && st.mode === 'guest') { if (st.busy || !st.guest.trim()) return; st.busy = true; st.msg = ''; draw(); act(post('start', { kind: 'guest', player: cap(st.guest) })); }
    else if (k === 'start' && !st.busy && st.player) { st.busy = true; st.msg = ''; draw(); act(post('start', { player: st.player, topic: st.topic, questions: st.n }).then(function () { st.topic = ''; st.player = ''; })); }
    else if ((k === 'done' || k === 'wrap' || k === 'cut' || k === 'skip' || k === 'more') && i) { b.disabled = true; if (k === 'more') moreAt = i.q + i.phase + (i.more_n + 1); act(post('tap', { id: i.id, what: k, q: i.q })); }
  });
})();
