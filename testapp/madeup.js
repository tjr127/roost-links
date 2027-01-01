/*
 * TEST app only (Dec 23, 2026): a made-up casual night, kept on this phone. Admin > Night setup really saves here, scores are made up a hole
 * at a time from the TEST bar, and the board, matches, teams and Settle up work from them. Nothing leaves the phone.
 * It stands in for the web app (night-setup.gs) and the sheet: strokes, nets, points, team scores. nightH2h_ is the real server code
 * (apps-script/night-h2h.gs) and madeTeams the real live team math (live.js), both copied in by build.mjs.
 */
(function () {
  var KEY = 'roostTestNight', PAR = [4, 5, 3, 4, 5, 4, 3, 4, 4, 4, 5, 3, 4, 4, 4, 5, 3, 4], IDX = [15, 7, 17, 1, 5, 13, 9, 3, 11, 12, 6, 18, 14, 16, 4, 10, 8, 2];
  var TEES = [['Tips', 'Blue', [409, 529, 180, 448, 570, 361, 205, 452, 413, 357, 557, 137, 385, 355, 461, 537, 221, 489]], ['Long', 'White', [361, 509, 153, 404, 528, 343, 185, 397, 371, 301, 512, 102, 331, 314, 417, 478, 165, 415]]];
  var SP = { 'Front': [1, 9], 'Back': [10, 18], '18': [1, 18], 'Front 6': [1, 6], 'Middle 6': [7, 12], 'Back 6': [13, 18], 'First 10': [1, 10], 'First 12': [1, 12], 'First 15': [1, 15], 'First 16': [1, 16] }, SCR = { 1: [1], 2: [0.35, 0.15], 3: [0.3, 0.2, 0.1], 4: [0.25, 0.2, 0.15, 0.1] };
  var N = null; try { N = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (x) {}
  function keep() { try { if (N) localStorage.setItem(KEY, JSON.stringify(N)); else localStorage.removeItem(KEY); } catch (x) {} }
  function rd(x) { return Math.round(Math.round(x * 1000) / 1000); }
  function holes() { var s = SP[N.nine] || SP['18'], o = []; for (var h = s[0]; h <= s[1]; h++) o.push(h); return o; }
  function rnd(seed) { var h = 2166136261; for (var i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619); return function () { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296; }; }
  // Course handicap for 18 holes, from the league's index (guests without one get 12).
  function ch18(base, p) { var x = ((base.handicaps || {}).players || []).filter(function (q) { return q.name === p; })[0], v = x ? parseFloat(x.index) : NaN; if (isNaN(v) && N.guests && N.guests[p] !== undefined) return N.guests[p]; return isNaN(v) ? 12 : Math.round(v); }
  function strokes(ch, hs) { var o = hs.slice().sort(function (a, b) { return IDX[a - 1] - IDX[b - 1]; }), m = {}, k = Math.abs(ch); if (ch < 0) o.reverse(); hs.forEach(function (h) { m[h] = 0; }); for (var i = 0; i < k; i++) m[o[i % o.length]] += ch < 0 ? -1 : 1; return m; }

  function guests(d) { Object.keys(N.guests || {}).forEach(function (g) { if (d.entry && d.entry.players) d.entry.players.push({ name: g, guest: true }); if (d.handicaps && d.handicaps.players) d.handicaps.players.push({ name: g, index: String(N.guests[g]) }); }); }

  function board(d) {
    guests(d); d.nightGuest = true; d.nightTriples = true; d.nightSkins = true; d.nightWolf = true;
    var hs = holes(), cfg = N.cfg, men = N.players, six = hs.length === 6, fmt = cfg ? cfg.fmt : 'own', teams = cfg ? cfg.teams || [] : [];
    var full = {}; men.forEach(function (p) { full[p] = ch18(d, p); });
    var teamOf = {}; teams.forEach(function (t) { t.forEach(function (p) { teamOf[p] = t; }); });
    var part = hs.length / 18, allow = !cfg ? 1 : cfg.hcp === 'gross' ? 0 : cfg.allow === undefined ? 1 : cfg.allow, hcp = {};
    men.forEach(function (p) {
      var x = rd(full[p] * part);
      if ((fmt === 'scr' || fmt === 'alt' || fmt === 'tri') && teamOf[p] && allow) { var v = teamOf[p].map(function (q) { return full[q] * part; }).sort(function (a, b) { return a - b; }), t = 0; v.forEach(function (c, i) { t += c * (fmt === 'alt' || fmt === 'tri' ? 1 / v.length : SCR[v.length][i]); }); x = rd(t); }
      else x = rd(x * allow);
      hcp[p] = x;
    });
    if (cfg) { delete cfg.thc; if ((fmt === 'scr' || fmt === 'alt' || fmt === 'tri') && allow) cfg.thc = teams.map(function (t) { return hcp[t[0]]; }); }
    var ball1 = function (h) { return fmt === 'scr' || fmt === 'alt' || fmt === 'tri' || (fmt === 'ass' && h <= 12) || (fmt === 'mix' && cfg.mix.segs.some(function (x) { return h >= x.from && h <= x.to && (x.fmt === 'alt' || x.fmt === 'scr'); })); };
    function made(p, h) {   // partners share one score where there's one ball
      var one = teamOf[p] && ball1(h), who = one ? teamOf[p].join('+') : p, q = rnd(N.seed + '|' + who + '|' + h), par = PAR[h - 1];
      var av = (one ? (fmt === 'ass' || fmt === 'mix' ? (full[teamOf[p][0]] + full[teamOf[p][1]]) / 3 : hcp[p] / part) : full[p]) / 18, z = Math.sqrt(-2 * Math.log(q() + 1e-9)) * Math.cos(6.283 * q()), g = Math.max(par - 2, Math.min(par + 4, par + Math.round(av + 0.1 + z * 0.8))); if (g < 2) g = 2;
      var y = q(), t = y < 0.3 ? 1 : y < 0.87 ? 2 : 3; return { g: g, t: Math.min(t, g - 1) };
    }
    var by = {};
    d.cards = men.map(function (p) {
      var st = strokes(hcp[p], hs); by[p] = {};
      return { name: p, tees: 'Long', hcp: String(hcp[p]), holes: hs.map(function (h, i) {
        var x = i < N.thru ? made(p, h) : null, par = PAR[h - 1], net = x ? x.g - st[h] : null, pts = x ? Math.max(0, Math.min(5, 2 - (net - par))) : null;
        if (x) by[p][h] = { gross: x.g, net: net, points: pts };
        return { hole: h, par: String(par), idx: String(IDX[h - 1]), g: x ? String(x.g) : '', s: String(st[h]), n: x ? String(net) : '', p: x ? String(pts) : '', m: '', pen: '', cz: '', pt: x ? x.t : '' };
      }) };
    });
    var sum = function (c, k) { return String(c.holes.reduce(function (a, h) { return a + (Number(h[k]) || 0); }, 0)); };
    d.field = !N.thru ? [] : d.cards.map(function (c) { return { player: c.name, thru: String(N.thru), gross: sum(c, 'g'), net: sum(c, 'n'), pts: sum(c, 'p'), putts: sum(c, 'pt') }; });
    d.title = 'Made-up night, Whistling Straits' + (hs.length === 18 ? '' : ' ' + ({ Front: 'Front 9', Back: 'Back 9' }[N.nine] || N.nine)); d.roundType = 'Casual'; d.live = true; d.lg = null; d.matches = []; d.nightH2h = true; d.sixHoles = true; d.nightHoles = true;
    d.night = cfg; if (cfg) cfg.night = d.title;
    d.garbage = { on: false, rev: 1 }; d.ctp = { on: false, rev: 0 }; d.cursed = { on: !!N.cursed }; d.putts = { mode: 'Low', carry: 0, tonight: false, pot: 0, players: men.length };
    d.handicaps = JSON.parse(JSON.stringify(d.handicaps || {})); d.handicaps.nine = N.nine; d.handicaps.holes = hs.length; d.handicaps.course = 'Whistling Straits';
    (d.handicaps.players || []).forEach(function (p) { p.ch = rd(ch18(d, p.name) * part); });
    d.teeInfo = { course: 'Whistling Straits', nine: N.nine, tees: TEES.map(function (t) { return { tee: t[0], color: t[1], yards: hs.reduce(function (a, h) { return a + t[2][h - 1]; }, 0), total: t[2].reduce(function (a, b) { return a + b; }, 0), holes: t[2] }; }) };
    if (d.teeTimes) { d.teeTimes = JSON.parse(JSON.stringify(d.teeTimes)); d.teeTimes.confirmed = null; }
    // Team game, as the Team Game tab and live.js would have it. ASS and 666 work from the cards themselves.
    d.teams = []; d.teamDetail = null; d.teamGame = {};
    if (cfg && teams.length && fmt !== 'mix') {
      var g = cfg.game || 'Min', scoring = cfg.count === 'stable' ? 'Stableford' : 'Net', gh = cfg.ghost, low = scoring === 'Net' && !/^Team Skins|^Low Ball/.test(g) || /Vegas|Daytona/.test(g);
      var names = teams.map(function (t) { return t.map(function (p) { return p === 'Ghost' ? gh && gh.name || '' : p; }).filter(String); });
      d.teamGame = { scoring: scoring, game: g, desc: '' };
      d.teamDetail = { game: g, scoring: scoring, counted: 'Total', desc: '', minPlayers: ({ Vegas: 2, 'Reverse Vegas': 2, '3 Man Vegas': 3, 'Vegas Bird Flip': 2, Daytona: 2, 'Money Ball': 2, 'Low Ball/Low Total': 2 })[g] || 1, lowWins: low,
        holes: hs.map(function (h, i) { return { col: i + 4, hole: h, par: String(PAR[h - 1]), counted: true }; }),
        teams: names.map(function (t, k) { return { name: 'Team ' + (k + 1), players: t.map(function (p) { return { name: p, scores: hs.map(function () { return ''; }) }; }), team: hs.map(function () { return ''; }), birdie: hs.map(function () { return false; }), total: '', eligible: true }; }) };
      madeTeams(d, by);
      d.teams = d.teamDetail.teams.map(function (t) { return { team: t.name, score: t.total, game: g, players: t.players.map(function (p) { return p.name; }).join(', '), members: t.players.map(function (p) { return { name: p.name, thru: N.thru >= hs.length ? 'F' : N.thru ? 'Thru ' + N.thru : '' }; }) }; });
    }
    return d;
  }

  // What the web app does with Night setup's requests (night-setup.gs), as far as a made-up night needs it.
  function save(b) {
    var c = b.cfg || {}, players = (b.players || []).slice(), nine = SP[b.nine] ? String(b.nine) : '18', fmt = c.fmt || 'own';
    if (players.length < 2) return { ok: false, error: 'Pick at least 2 players.' };
    var sameMen = N.players.slice().sort().join('|') === players.slice().sort().join('|');
    if (N.thru && (!sameMen || nine !== N.nine)) return { ok: false, error: 'Scores are already in for tonight, so the players and holes can\'t change. Tap New scores first.' };
    var teams = c.sides === 'six' ? [] : (b.teams || []), prev = N.cfg, h2h = nightH2h_(c.h2h, players, fmt, nine, prev && prev.h2h);
    if (h2h && h2h.error) return { ok: false, error: h2h.error };
    var mix = nightMix_(c.mix, fmt, nine, teams); if (mix && mix.error) return { ok: false, error: mix.error };
    var cfg = { night: '', fmt: fmt, hcp: c.hcp === 'gross' ? 'gross' : 'net', allow: c.hcp === 'gross' ? 0 : fmt === 'own' || fmt === 'sha' ? (c.allow === undefined ? 1 : c.allow) : 1, sides: c.sides === 'six' ? 'six' : teams.length ? 'fixed' : 'none',
      game: teams.length || c.sides === 'six' ? c.game || 'Min' : '', count: c.count === 'stable' ? 'stable' : 'net', pots: c.pots || {}, tie: { team: (c.tie || {}).team === 'split' ? 'split' : 'tb', low: 'split' }, tb: c.tb || ['putts', 'split'], teams: teams, by: 'Ty', at: new Date().toISOString() };
    if (c.sides === 'six') cfg.six = c.six; if (fmt === 'ass') cfg.sha = c.sha || 0.85; if (h2h) cfg.h2h = h2h; if (mix) { cfg.mix = mix; cfg.sha = c.sha || 0.85; } cfg.over = nightOver_(c.over, nine); cfg.fun = nightFun_(c.fun, cfg.pots, fmt); var we = nightWolf_(cfg, c.wolf, players); if (we) return { ok: false, error: we }; if (cfg.pots.skins || cfg.fun.skins) cfg.skinLeft = c.skinLeft === 'back' ? 'back' : 'split';
    var gT = -1; teams.forEach(function (t, k) { if (t.indexOf('Ghost') >= 0) gT = k; });
    if (gT >= 0) { var el = players.filter(function (p) { return teams[gT].indexOf(p) < 0; }); var pg = prev && prev.ghost, same = pg && pg.name && pg.when === (c.ghostWhen === 'end' ? 'end' : 'start') && JSON.stringify(prev.teams) === JSON.stringify(teams); cfg.ghost = same ? pg : c.ghostWhen === 'end' ? { team: gT, when: 'end', name: '', spin: null } : { team: gT, when: 'start', name: el[Math.floor(Math.random() * el.length)] }; }
    N.players = sameMen && N.thru ? N.players : players; N.nine = nine; N.cfg = cfg; keep();
    return { ok: true, night: cfg };
  }
  function post(b) {
    if (b.action === 'cursed') { N.cursed = !!b.on; keep(); return { ok: true, on: N.cursed }; }
    if (b.action !== 'night') return null;
    if (b.op === 'save') return save(b);
    if (b.op === 'guest') { N.guests = N.guests || {}; N.guests[b.name] = Number(b.hcp) || 0; keep(); return { ok: true, player: { name: b.name, guest: true }, hcp: { name: b.name, index: String(b.hcp), ch: rd(Number(b.hcp) * holes().length / 18) } }; }
    if (b.op === 'clear') { N.cfg = null; keep(); return { ok: true, night: null }; }
    var g = N.cfg && N.cfg.ghost;
    if (g && b.op === 'ghostReady') g.spin = { state: 'ready', odds: b.odds || [] };
    else if (g && b.op === 'ghostSpin') { var t = N.cfg.teams[g.team], el = N.players.filter(function (p) { return t.indexOf(p) < 0; }); g.name = el[Math.floor(Math.random() * el.length)]; g.spin = { state: 'spun', odds: [] }; }
    else if (g && b.op === 'ghostUndo') { g.name = ''; g.spin = null; }
    else if (b.op === 'finish') return { ok: false, error: 'This is the TEST app, so nothing gets posted. On the real one, this saves the results and posts the rounds.' };
    else if (b.op !== 'get') return null;
    keep(); return { ok: true, night: N.cfg };
  }
  // Jan 1: Wolf's picks (wolf.js asks the Edge Function "wolf" on the real app). Here they stay with the made-up night.
  function wolf(path, b) {
    var L = N.wolf || {}; if (!N.cfg || !N.cfg.wolf) return { ok: true, picks: {} };
    if (path === 'pick') { if (holes().indexOf(Number(b.hole)) < 0 || N.cfg.wolf.indexOf(b.wolf) < 0 || (b.pick !== 'lone' && N.cfg.wolf.indexOf(b.pick) < 0)) return { ok: false, picks: L, error: 'That pick doesn\u2019t look right. Try again.' }; L[b.hole] = { w: b.wolf, p: b.pick, by: b.by }; N.wolf = L; keep(); }
    return { ok: true, picks: L };
  }
  window.MadeUp = {
    wolf: wolf,
    on: function () { return !!N; }, state: function () { return N ? { thru: N.thru, holes: holes().length, set: !!N.cfg } : null; }, board: board, post: post,
    start: function () { N = { players: ['Ty', 'KOB', 'Donnie', 'Clint', 'Walty', 'Nick', 'Sunderman', 'Stonesniffer'], nine: '18', cfg: null, thru: 0, seed: String(Math.random()) }; keep(); },
    play: function (n) { N.thru = Math.min(holes().length, N.thru + n); keep(); },
    fresh: function () { N.thru = 0; N.seed = String(Math.random()); delete N.wolf; keep(); }, stop: function () { N = null; keep(); }
  };
})();
