/*
 * One-page Night setup (Ty, Dec 23, 2026), worked out with him in the "Casual night click-through". Rules: casual-and-pickup-rounds.md.
 * One page: who's here, holes, how you're playing, the bets. Then only the pages that night needs: formats (Mix it up), matches, teams, 666.
 * setup.js shows it instead of the step-by-step one once the board feed says nightH2h (night-h2h.gs on the server), and does the saving.
 *   One bet of each kind: h2h, team, six (666), low, lputt, hputt. cfg.over = { team, low, lputt, hputt }: which holes (bets.js OVER).
 *   Mix it up: cfg.fmt 'mix', cfg.mix = { segs: [{ fmt, game, w, from, to }], tie, tie2, pay }. ASS is its one-tap preset.
 */
(function () {
  var GH = 'Ghost', MAXT = 6, S = null;
  function e(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function D() { return window.data || {}; }
  function num(v) { return v === '' || v === null || v === undefined || isNaN(Number(v)) ? null : Number(v); }
  function ls(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (x) {} return null; }
  function J(a) { return a.length < 3 ? a.join(' and ') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]; }
  var SPAN = { '18': [1, 18], Front: [1, 9], Back: [10, 18], 'Front 6': [1, 6], 'Middle 6': [7, 12], 'Back 6': [13, 18] };
  var HOLES = [[['18', '18 holes'], ['Front', 'Front 9'], ['Back', 'Back 9']], [['Front 6', 'Front 6'], ['Middle 6', 'Middle 6'], ['Back 6', 'Back 6']]];
  var FMT = { own: ['Own ball', 'Everybody plays his own'], scr: ['Scramble', 'Play the best shot'], sha: ['Shamble', 'Best drive, then own ball'], alt: ['Alt shot', 'Pairs take turns'], mix: ['Mix it up', 'ASS, or any mix of formats'] };
  var KB = { h2h: ['Head-to-head', 'Man against man'], team: ['Team game', 'Best ball, Vegas and more'], six: ['666', 'Partners swap every six'], low: ['Low net', 'Best net takes the pot'], lputt: ['Low putts', 'Fewest putts takes it'], hputt: ['High putts', 'Most putts takes it'] };
  // sheet's name, shown as, players a team needs
  var GAMES = [['Min', 'Best ball', 1], ['Vegas', 'Vegas', 2], ['Sum', 'Combined score', 1], ['Avg', 'Team average', 1], ['Max', 'Worst ball', 1], ['Daytona', 'Daytona', 2], ['Reverse Vegas', 'Reverse Vegas', 2], ['Vegas Bird Flip', 'Vegas Bird Flip', 2], ['3 Man Vegas', '3 Man Vegas', 3],
    ['Money Ball', 'Money Ball', 2], ['Low Ball/Low Total', 'Low ball, low total', 2], ['Team Skins - Best Ball', 'Team skins, best ball', 1], ['Team Skins - Combined Score', 'Team skins, combined', 1], ['Alt-Min-Max', 'Low even, high odd', 1], ['Min-Max', 'High even, low odd', 1]];
  var PAIRG = ['Min', 'Max', 'Sum', 'Vegas', 'Reverse Vegas', 'Daytona', 'Alt-Min-Max', 'Min-Max'], LBT = 'Low Ball/Low Total';
  function gn(g) { var x = GAMES.filter(function (y) { return y[0] === g; })[0]; return x ? x[1] : g; }
  window.nightGame = gn;
  var OVERS = [[['all', 'All 18']], [['front', 'Front 9'], ['back', 'Back 9']], [['six1', 'Front 6'], ['six2', 'Middle 6'], ['six3', 'Back 6']], [['nassau', 'Front, back, 18', '3 bets: front, back, total'], ['sixes', 'Each six', '3 bets, one per six']]];
  function overName(o) { var r = ''; OVERS.forEach(function (x) { x.forEach(function (y) { if (y[0] === o) r = y[1]; }); }); return r; }
  window.nightOver = overName;
  function ASS() { return [{ fmt: 'alt', game: 'Min', w: 1 }, { fmt: 'scr', game: 'Min', w: 1 }, { fmt: 'sha', game: LBT, w: 2 }]; }
  function bet(k, x) { var b = { k: k, amt: k === 'lputt' || k === 'hputt' ? 1 : 5, over: 'all', way: 'match', who: 'pairs', game: k === 'six' ? 'Min' : 'Vegas', count: 'net', tie: 'putts', pay: 'both' }; for (var i in x || {}) b[i] = x[i]; return b; }

  function roster() { var en = D().entry; return (en && en.players ? en.players : []).map(function (p) { return { name: p.name, guest: !!p.guest }; }); }
  function scoresIn() { return (D().cards || []).some(function (c) { return (c.holes || []).some(function (h) { return String(h.g) !== ''; }); }); }
  function nH(n) { var s = SPAN[n] || SPAN['18']; return s[1] - s[0] + 1; }
  function scale() { var was = String((D().handicaps || {}).nine || ''); return !was || was === S.nine ? 1 : nH(S.nine) / nH(was); }
  function ch(p) { var x = ((D().handicaps || {}).players || []).filter(function (q) { return q.name === p; })[0], v = x ? num(x.ch) : null; return v === null ? null : Math.round(v * scale()); }
  function ch0(p) { return ch(p) || 0; }

  // ---- what's possible with who's here ----
  function one() { return S.fmt === 'scr' || S.fmt === 'alt'; }
  function isMix() { return S.fmt === 'mix'; }
  function ghOK() { return (S.fmt === 'own' || S.fmt === 'sha') && S.men.length >= 3; }
  function ghOn() { return S.ghost !== 'no' && ghOK() && !!get('team'); }
  function get(k) { return S.bets.filter(function (b) { return b.k === k; })[0]; }
  function fmtWhy(f) {
    var n = S.men.length;
    if (f === 'own') return ''; if (n < 4) return 'Needs 4 or more';
    if (f === 'alt') return n % 2 ? 'Needs an even number' : '';
    if (f === 'mix') return nH(S.nine) === 6 ? 'Needs 9 holes or 18' : n % 2 ? 'Needs an even number' : '';
    return '';
  }
  function splits() {
    var n = S.men.length + (S.ghost !== 'no' && ghOK() ? 1 : 0), o = [], lo = n === 3 && S.fmt === 'own' ? 1 : 2, hi = S.fmt === 'alt' || isMix() ? 2 : 4;
    for (var k = Math.min(MAXT, Math.floor(n / lo)); k >= 2; k--) { var a = []; for (var i = 0; i < k; i++) a.push(Math.floor(n / k) + (i < n % k ? 1 : 0)); if (a.every(function (x) { return x >= lo && x <= hi; })) o.push(a); }
    return o;
  }
  function splitName(a) { var c = {}; a.forEach(function (x) { c[x] = (c[x] || 0) + 1; }); return Object.keys(c).sort(function (x, y) { return y - x; }).map(function (s) { return c[s] + (c[s] > 1 ? ' teams' : ' team') + ' of ' + s; }).join(', '); }
  function why(k) {   // why a bet can't be on tonight ('' = it can)
    var n = S.men.length; if (n < 2) return 'Needs 2 players';
    if (S.fmt !== 'own' && (k === 'h2h' || k === 'low' || k === 'six')) return 'Own ball only';
    if (k === 'six') return n !== 4 ? 'Needs 4 players' : S.nine !== '18' ? 'Needs 18 holes' : get('team') && S.was !== 'team' ? 'Not with a team game' : '';
    if (k === 'team') return !splits().length ? 'Needs 3 players or more' : get('six') && S.was !== 'six' ? 'Not with 666' : '';
    return '';
  }
  function live() { return S.bets.filter(function (b) { return !why(b.k); }); }
  function lv(k) { return live().filter(function (b) { return b.k === k; })[0]; }
  function fix() {   // keep teams, pairs and formats in step with who's here
    if (fmtWhy(S.fmt)) S.fmt = 'own';
    if (S.fmt !== 'own' && !get('team')) S.bets.unshift(bet('team', { game: 'Min' }));
    if (S.fmt !== 'own') S.bets = S.bets.filter(function (b) { return b.k !== 'six'; });
    if (S.nine !== '18') S.halves = false;
    var keep = function (a) { a = a.filter(function (p, i) { return S.men.indexOf(p) >= 0 && a.indexOf(p) === i; }); S.men.forEach(function (p) { if (a.indexOf(p) < 0) a.push(p); }); return a; };
    S.pairs = keep(S.pairs); S.six = keep(S.six);
    if (S.men.length < 3 || S.men.length > 5) S.bets.forEach(function (b) { b.who = 'pairs'; });
    var g = S.ghost !== 'no' && ghOK() && get('team'), t = keep(S.teams.filter(function (p) { return p !== GH; })); if (g) { var at = S.teams.indexOf(GH); t.splice(at < 0 ? t.length : Math.min(at, t.length), 0, GH); } S.teams = t;
    var sp = splits(); if (S.cut >= sp.length) S.cut = 0;
    var tb = get('team'); if (tb && !one() && !isMix()) { var need = GAMES.filter(function (x) { return x[0] === tb.game; })[0]; if (!need || need[2] > Math.min.apply(null, (sp[S.cut] || [1]))) tb.game = 'Min'; }
    S.sel = null;
  }
  function teamsOf() { var o = [], i = 0; (splits()[S.cut] || []).forEach(function (c) { o.push(S.teams.slice(i, i += c)); }); return o; }
  function segs() { var s = SPAN[S.nine], n = nH(S.nine), k = S.halves ? 2 : 3, z = n / k; return S.segs.slice(0, k).map(function (x, i) { return { fmt: x.fmt, game: x.game, w: x.w, from: s[0] + i * z, to: s[0] + (i + 1) * z - 1 }; }); }
  function pages() { var t = !!lv('team'); return ['one', isMix() && 'mix', lv('h2h') && lv('h2h').who === 'pairs' && 'pairs', t && 'teams', lv('six') && 'six'].filter(Boolean); }
  function parts(b) {   // the separate bets inside one
    if (b.k === 'six') return ['Holes 1 to 6', 'Holes 7 to 12', 'Holes 13 to 18'];
    if (b.k === 'team' && isMix()) { var c = segs().map(function (x) { return 'Holes ' + x.from + ' to ' + x.to; }); return b.pay === 'all' ? ['Whole night'] : b.pay === 'each' ? c : c.concat('Whole night'); }
    return S.nine === '18' && window.betsSpans ? betsSpans(b.over, true).map(function (x) { return x[0]; }) : [''];
  }
  function most(b) { return b.k === 'h2h' ? betsRisk(b, S.men.length, S.nine === '18').most : b.amt * parts(b).length; }
  function teamName() { return isMix() ? (S.men.length === 4 ? ['Pair v pair', 'A match on each stretch'] : ['Team points', 'Win holes for points']) : one() ? ['Lowest team score', 'Best net for the round'] : KB.team; }
  function title(b) { return b.k === 'team' ? teamName()[0] + (one() || isMix() ? '' : ', ' + gn(b.game)) : KB[b.k][0] + (b.k === 'h2h' ? ', ' + (b.way === 'match' ? 'match play' : 'Stableford') : b.k === 'six' ? ', ' + gn(b.game) : b.k === 'low' && S.hcp === 'gross' ? '' : ''); }
  function sub(b) {
    var n = S.men.length, p = parts(b), o = S.nine === '18' && b.k !== 'six' && !(b.k === 'team' && isMix()) && b.over !== 'all' ? overName(b.over) : '';
    var t = b.k === 'h2h' ? (function (r) { return r.matches + (r.matches === 1 ? ' match' : ' matches'); })(betsRisk(b, n, S.nine === '18')) : b.k === 'team' ? splitName(splits()[S.cut] || []) + (isMix() && p.length > 1 ? ', ' + p.length + ' bets' : '') : b.k === 'six' ? 'One bet each six' : 'Everybody in, $' + b.amt * n * p.length + (p.length > 1 ? ' in pots' : ' pot');
    return t + (o ? ' · ' + o : '');
  }

  // ---- load and save ----
  function blank() { return { page: 'one', men: [], nine: '18', ghost: 'no', fmt: 'own', hcp: 'net', sha: 85, bets: [], halves: false, segs: ASS(), tie: 'ride', tie2: 'halve', pairs: [], teams: [], six: [], cut: 0, sel: null, ed: null, was: '', isNew: false }; }
  function fromCfg(c, S0) {
    S0.fmt = c.fmt === 'ass' ? 'mix' : FMT[c.fmt] ? c.fmt : 'own'; S0.hcp = c.hcp === 'gross' ? 'gross' : 'net';
    if (c.fmt === 'sha' && c.allow) S0.sha = Math.round(c.allow * 100); if (c.sha) S0.sha = Math.round(c.sha * 100);
    var p = c.pots || {}, ov = c.over || {}, tie = (c.tie || {}).team === 'split' ? 'split' : (c.tb || [])[0] === 'net' ? 'net' : 'putts';
    if (c.h2h) { S0.bets.push(bet('h2h', { amt: c.h2h.amt, way: c.h2h.way, who: c.h2h.who, over: c.h2h.over })); S0.pairs = [].concat.apply([], c.h2h.pairs || []).concat(c.h2h.odd || []); }
    if (c.sides === 'six' && p.team) { S0.bets.push(bet('six', { amt: p.team, game: c.game || 'Min' })); S0.six = (c.six || []).slice(); }
    else if (p.team) S0.bets.push(bet('team', { amt: p.team, game: c.game || 'Min', over: ov.team || 'all', count: c.count || 'net', tie: tie, pay: (c.mix || {}).pay || 'both' }));
    ['low', 'lputt', 'hputt'].forEach(function (k) { if (p[k]) S0.bets.push(bet(k, { amt: p[k], over: ov[k] || 'all' })); });
    if (c.mix) { S0.halves = c.mix.segs.length === 2; S0.segs = c.mix.segs.map(function (x) { return { fmt: x.fmt, game: x.game, w: x.w }; }); while (S0.segs.length < 3) S0.segs.push(ASS()[S0.segs.length]); S0.tie = c.mix.tie; S0.tie2 = c.mix.tie2; }
    if (c.ghost) S0.ghost = c.ghost.when === 'end' ? 'end' : 'start';
    S0.teams = [].concat.apply([], c.teams || []);
    var want = (c.teams || []).map(function (t) { return t.length; }).join();
    S = S0; fix(); splits().forEach(function (a, i) { if (a.join() === want) S.cut = i; });
  }
  function start() {
    var d = D(), S0 = blank(), nine = String((d.handicaps || {}).nine || '18'); S0.men = (d.cards || []).map(function (c) { return c.name; }); S0.nine = SPAN[nine] ? nine : '18';
    if (d.night) fromCfg(d.night, S0); else { S = S0; fix(); }
  }
  function preset(k) {
    var keep = S; S = blank(); S.men = keep.men; S.nine = keep.nine; S.pre = k;
    if (k === 'last') { var L = null; try { L = JSON.parse(ls('roostNightLast') || 'null'); } catch (x) {} if (L) { var m = S.men, n = S.nine; fromCfg(L, S); S.men = m; S.nine = n; S.pre = k; } }
    else if (k === 'mv') S.bets = [bet('h2h'), bet('team')]; else if (k === 'six') { S.nine = scoresIn() ? S.nine : '18'; S.bets = [bet('six')]; }
    else if (k === 'ass') { S.nine = scoresIn() ? S.nine : '18'; S.fmt = 'mix'; S.bets = [bet('team', { game: 'Min' })]; }
    fix();
  }
  function payload() {
    var t = lv('team'), x = lv('six'), h = lv('h2h'), T = t ? teamsOf() : [], own = S.fmt === 'own', ov = {}, pots = { team: t ? t.amt : x ? x.amt : 0 };
    ['low', 'lputt', 'hputt'].forEach(function (k) { var b = lv(k); pots[k] = b ? b.amt : 0; if (b && S.nine === '18' && b.over !== 'all') ov[k] = b.over; });
    if (t && !isMix() && S.nine === '18' && t.over !== 'all') ov.team = t.over;
    var cfg = { fmt: S.fmt, hcp: S.hcp, allow: S.hcp === 'gross' ? 0 : S.fmt === 'sha' ? S.sha / 100 : 1, sha: isMix() ? S.sha / 100 : undefined, game: x ? x.game : !t ? '' : one() || isMix() ? 'Min' : t.game, count: t && !one() && !isMix() ? t.count : 'net',
      sides: x ? 'six' : undefined, six: x ? S.six.slice(0, 4) : undefined, ghostWhen: ghOn() ? S.ghost : undefined, pots: pots, tie: { team: t && t.tie === 'split' ? 'split' : 'tb' }, tb: !t || t.tie === 'split' ? ['split'] : t.tie === 'net' && !one() ? ['net', 'putts', 'split'] : ['putts', 'split'], over: ov };
    if (isMix()) cfg.mix = { segs: segs(), tie: S.tie, tie2: S.tie2, pay: t.pay };
    if (h) { var pr = []; for (var i = 0; i < S.pairs.length; i += 2) pr.push(S.pairs.slice(i, i + 2)); cfg.h2h = { way: h.way, who: h.who, over: S.nine === '18' ? h.over : 'all', amt: h.amt, pairs: pr }; }
    return { op: 'save', cfg: cfg, players: (T.length ? [].concat.apply([], T) : x ? S.six : S.men).filter(function (p) { return p !== GH; }), nine: S.nine, teams: T };
  }

  // ---- pieces ----
  function opt(act, label, small, on, off, x) { return '<button type="button" class="su-opt' + (off ? ' off' : on ? ' on' : '') + (x || '') + '" data-ns="' + e(act) + '"' + (off ? ' disabled' : '') + ' aria-pressed="' + !!(on && !off) + '"><b>' + e(label) + '</b>' + (small ? '<small>' + e(small) + '</small>' : '') + '</button>'; }
  function h(t, r) { return '<div class="su-h ns-h"><span>' + e(t) + '</span>' + (r ? '<span>' + e(r) + '</span>' : '') + '</div>'; }
  function fine(t) { return '<div class="su-fine">' + t + '</div>'; }
  function step(id, v, unit, lo, hi, by, pre, post) { return '<div class="su-step"><button type="button" data-ns="' + id + ':-' + by + '" aria-label="Less"' + (v <= lo ? ' disabled' : '') + '>−</button><span><b>' + pre + v + post + '</b>' + (unit ? '<small>' + e(unit) + '</small>' : '') + '</span><button type="button" data-ns="' + id + ':' + by + '" aria-label="More"' + (v >= hi ? ' disabled' : '') + '>+</button></div>'; }
  function sel(id, val, list) { return '<select class="ns-sel" id="ns-' + id + '" data-nsel="' + id + '" aria-label="Game">' + list.map(function (g) { return '<option value="' + e(g[0]) + '"' + (g[0] === val ? ' selected' : '') + (g[2] ? ' disabled' : '') + '>' + e(g[1]) + (g[2] ? ' (' + e(g[2]) + ')' : '') + '</option>'; }).join('') + '</select>'; }
  function gInfo(g) { var I = (window.setupInfo || {})[g]; return I ? fine(I[0] + ' ' + e(I[1])) : ''; }
  function name(p, act, on, right) { return '<button type="button" class="su-pl' + (on ? ' on' : '') + '" data-ns="' + act + '" aria-pressed="' + !!on + '"><b>' + (p === GH ? '\ud83d\udc7b Ghost' : e(p)) + '</b><span>' + (right === undefined ? S.hcp === 'gross' ? '' : p === GH ? '?' : ch(p) === null ? '–' : ch(p) : e(right)) + '</span></button>'; }
  var est = function () { return scale() !== 1 ? fine('You changed the number of holes, so these handicaps are estimates. The sheet works out the real ones when you save.') : ''; };

  var V = {
    one: function () {
      var n = S.men.length, lock = scoresIn(), ro = roster(), L = live(), tot = 0; L.forEach(function (b) { tot += most(b); });
      var last = null; try { last = JSON.parse(ls('roostNightLast') || 'null'); } catch (x) {}
      var pre = [['last', 'Same as last time', last ? (last.sum || 'Your last setup') : 'Nothing saved yet', !last], ['mv', 'Matches and Vegas', n < 4 ? 'Needs 4 players' : '$5 a match, $5 Vegas', n < 4], ['six', '666', n !== 4 ? 'Needs 4 players' : 'Partners swap every six', n !== 4], ['ass', 'ASS', n < 4 || n % 2 ? 'Needs an even 4 or more' : 'Alt shot, scramble, shamble', n < 4 || n % 2 > 0]];
      return (lock ? '<div class="su-warn">Scores are already in for tonight, so the players and holes can’t change here.</div>' : '') +
        h('Who’s here', n + ' of 12') + '<div class="su-chips">' + ro.map(function (p) { var on = S.men.indexOf(p.name) >= 0; return '<button type="button" class="su-pill' + (on ? ' on' : '') + '" data-ns="man:' + e(p.name) + '" aria-pressed="' + on + '"' + (lock || (!on && n >= 12) ? ' disabled' : '') + '>' + e(p.name) + (p.guest ? ' (guest)' : '') + '</button>'; }).join('') + '</div>' + fine('A new guest has to be on the Players tab first.') +
        h('Start from') + '<div class="su-grid2">' + pre.map(function (p) { return opt('pre:' + p[0], p[1], p[2], S.pre === p[0], p[3]); }).join('') + '</div>' +
        h('Holes') + HOLES.map(function (r) { return '<div class="su-row3 su-over">' + r.map(function (o) { return opt('nine:' + o[0], o[1], '', S.nine === o[0], lock && S.nine !== o[0]); }).join('') + '</div>'; }).join('') +
        h('How you’re playing') + '<div class="su-grid2">' + ['own', 'scr', 'sha', 'alt', 'mix'].map(function (f) { return opt('fmt:' + f, FMT[f][0], fmtWhy(f) || FMT[f][1], S.fmt === f, !!fmtWhy(f)); }).join('') + '</div>' +
        '<div class="su-row2">' + opt('hcp:net', 'Net', 'Handicaps count', S.hcp === 'net') + opt('hcp:gross', 'Gross', 'No strokes', S.hcp === 'gross') + '</div>' +
        ((S.fmt === 'sha' || (isMix() && segs().some(function (x) { return x.fmt === 'sha'; }))) && S.hcp === 'net' ? '<div class="su-allow"><span>Shamble handicap</span>' + step('sha', S.sha, 'of course hcp', 50, 100, 5, '', '%') + '</div>' : '') +
        fine(S.fmt !== 'own' ? 'Not everybody’s own ball, so it doesn’t count toward handicaps.' : nH(S.nine) === 6 ? 'Under 9 holes, so it doesn’t count toward handicaps.' : 'Counts toward handicaps: own ball, 9 holes or more.') +
        h('Bets') + (S.bets.length ? '<div class="card su-money">' + S.bets.map(function (b) { var w = why(b.k), p = parts(b).length; return '<div class="ns-b' + (w ? ' off' : '') + '"><span><b>' + e(title(b)) + '</b><small>' + e(w ? w + ', so it’s off' : sub(b)) + '</small></span><b class="ns-a">' + (p > 1 && !w ? '<i>' + p + ' × </i>' : '') + '$' + b.amt + '</b><button type="button" class="su-link" data-ns="edit:' + b.k + '" aria-label="Change ' + e(title(b)) + '">Change</button></div>'; }).join('') + '</div>' : fine('No bets yet.')) +
        (S.bets.length < 5 ? '<button type="button" class="su-btn2" data-ns="new">Add a bet</button>' : '') + (tot ? fine('Most any man can lose on all of it: <b>$' + tot + '</b>.') : '') +
        h('Ghost player') + '<div class="su-row3 ns-g">' + opt('gh:no', 'No ghost', '', S.ghost === 'no') + opt('gh:start', 'Drawn at the start', '', S.ghost === 'start', !ghOK()) + opt('gh:end', 'Spin at the end', '', S.ghost === 'end', !ghOK()) + '</div>' +
        fine(S.ghost !== 'no' && !ghOK() ? 'Off: he needs own ball or Shamble, and 3 or more players.' : S.ghost !== 'no' && !lv('team') ? 'Add a team game to use him.' : S.ghost !== 'no' ? 'He fills one spot on a team. One man’s round counts twice. He doesn’t pay in, and the man drawn gets his share.' : 'Fills an empty spot when the teams come out odd.') +
        '<div class="card su-ind"><span><b>Cursed putts</b><small>' + (D().cursed && D().cursed.on ? 'On tonight: a 3-putt can become a 4- or 5-putt' : 'Off tonight') + '</small></span><button type="button" class="bbb-sw' + (D().cursed && D().cursed.on ? ' on' : '') + '" role="switch" aria-checked="' + !!(D().cursed && D().cursed.on) + '" aria-label="Cursed putts" data-ns="cursed"><span></span></button></div>';
    },
    bet: function () {
      var b = S.ed, n = S.men.length, has = function (k) { return k !== b.k && k !== S.was && !!get(k); }, p = parts(b), many = p.length > 1, is18 = S.nine === '18', own = !one() && !isMix(), min = Math.min.apply(null, splits()[S.cut] || [1]);
      return '<div class="su-grid2">' + Object.keys(KB).map(function (k) { var w = why(k) || (has(k) ? 'Already on' : ''); return opt('k:' + k, k === 'team' ? teamName()[0] : KB[k][0], w || (k === 'team' ? teamName()[1] : KB[k][1]), b.k === k, !!w); }).join('') + '</div>' +
        (b.k === 'h2h' ? h('How a match is won') + '<div class="su-row2">' + opt('way:match', 'Match play', 'Hole by hole', b.way === 'match') + opt('way:stable', 'Stableford', 'Points, like league night', b.way === 'stable') + '</div>' + h('Who plays whom') + '<div class="su-row2">' + opt('who:pairs', 'Pick the pairs', n % 2 ? 'The odd man plays a ghost' : 'You set them next', b.who === 'pairs') + opt('who:all', 'Everyone v everyone', '3 to 5 players', b.who === 'all', n < 3 || n > 5) + '</div>' : '') +
        (b.k === 'team' && own ? h('Which game') + sel('game', b.game, GAMES.map(function (g) { return [g[0], g[1], g[2] > min ? g[2] + ' a side' : '']; })) + gInfo(b.game) + h('Count with') + '<div class="su-row2">' + opt('count:net', S.hcp === 'gross' ? 'Gross strokes' : 'Net strokes', '', b.count !== 'stable') + opt('count:stable', 'Stableford points', '', b.count === 'stable') + '</div>' : '') +
        (b.k === 'six' ? h('Which game') + sel('game', b.game, PAIRG.map(function (g) { return [g, gn(g)]; })) + gInfo(b.game) : '') +
        (b.k === 'team' && isMix() ? h('What pays') + '<div class="su-row3 su-over">' + opt('pay:both', 'Both', '', b.pay === 'both') + opt('pay:each', 'Each stretch', '', b.pay === 'each') + opt('pay:all', 'Whole night', '', b.pay === 'all') + '</div>' : '') +
        (b.k !== 'six' && is18 && !(b.k === 'team' && isMix()) ? h('Over which holes') + OVERS.map(function (r) { return '<div class="su-row' + r.length + ' su-over">' + r.map(function (o) { return opt('over:' + o[0], o[1], o[2] || '', b.over === o[0]); }).join('') + '</div>'; }).join('') : '') +
        (b.k === 'team' && !(isMix() && n === 4) ? h('If teams tie') + '<div class="su-row' + (one() ? 2 : 3) + ' su-over">' + opt('tb:putts', 'Fewest putts', '', b.tie === 'putts') + (one() ? '' : opt('tb:net', isMix() ? 'Low net' : 'Low team net', '', b.tie === 'net')) + opt('tb:split', 'Split it', '', b.tie === 'split') + '</div>' + (b.tie === 'split' ? '' : fine('Still tied after that, they split the pot.')) : '') +
        '<div class="card su-money"><div class="su-mrow"><div class="su-mtop"><span><b>' + (many ? 'Each bet' : b.k === 'h2h' ? 'A match' : 'A man') + '</b></span>' + step('amt', b.amt, '', 1, 50, 1, '$', '') + '</div>' +
        (many ? '<div class="su-parts">' + p.map(function (x) { return '<div><span>' + e(x) + '</span><span>$' + b.amt + '</span></div>'; }).join('') + '<div class="t"><b>' + (b.k === 'h2h' ? 'Total for a match' : 'Total for each man') + '</b><b>$' + b.amt * p.length + '</b></div></div>' : '') +
        fine(b.k === 'h2h' ? (function (r) { return r.matches + (r.matches === 1 ? ' match' : ' matches') + (r.each > 1 ? ', ' + r.each + ' for each man' : '') + '. Most you can lose is $' + r.most + '. If a match ends all square, no money changes hands.'; })(betsRisk(b, n, is18)) : b.k === 'six' ? 'A tied six carries to the next one. A tie on 13 to 18 is money back.' : b.k === 'team' ? (isMix() && n === 4 ? 'All square is no money.' : 'The winning team splits the pot.') : 'A tie splits the pot.') + '</div></div>' +
        (S.isNew ? '' : '<button type="button" class="su-link ns-rm" data-ns="drop">Remove this bet</button>');
    },
    mix: function () {
      var C = segs(), sw = C.filter(function (c, i) { return i && c.fmt !== C[i - 1].fmt; }).length, two = S.men.length === 4, ass = !S.halves && JSON.stringify(S.segs.slice(0, 3)) === JSON.stringify(ASS());
      return fine('Pick a format for each stretch. Where every man has his own score, pick the game too.') + '<div class="su-grid2">' + opt('ass', 'ASS', 'Alt shot, scramble, shamble', ass) + (S.nine === '18' ? opt('halves', S.halves ? 'Three sixes' : 'Front and back', 'Change how the holes split', false) : '') + '</div>' +
        C.map(function (c, i) {
          var ball = c.fmt === 'alt' || c.fmt === 'scr';
          return h('Holes ' + c.from + ' to ' + c.to) + '<div class="su-grid2">' + ['alt', 'scr', 'sha', 'own'].map(function (f) { return opt('mf:' + i + ':' + f, FMT[f][0], '', c.fmt === f); }).join('') + '</div>' + (ball ? fine('One score a pair. Lowest ' + (S.hcp === 'gross' ? 'score' : 'net') + ' wins the hole.') : sel('mix' + i, c.game, PAIRG.concat(LBT).map(function (g) { return [g, gn(g)]; })) + (c.game === LBT ? fine('Two points a hole: one for the lowest score, one for the lowest pair total.') : gInfo(c.game))) +
            (!ball && c.game === LBT ? '' : '<div class="su-mtop ns-w"><span>Points a hole</span><div class="su-row3 su-over">' + [1, 2, 3].map(function (k) { return opt('mw:' + i + ':' + k, String(k), '', c.w === k); }).join('') + '</div></div>');
        }).join('') +
        h(two ? 'When you tie a hole' : 'When two pairs tie for best') + '<div class="su-row2">' + (two ? opt('tie2:halve', 'Halve', 'Nobody gains', S.tie2 !== 'carry') + opt('tie2:carry', 'Carry', 'Next hole is worth more', S.tie2 === 'carry') : opt('tie:ride', 'Ride', 'Next hole is worth more', S.tie !== 'split') + opt('tie:split', 'Split', 'Half each', S.tie === 'split')) + '</div>' +
        fine(two ? (S.tie2 === 'carry' ? 'It carries even into the next stretch. Anything left after the last hole goes to the low net for the night.' : 'Like regular match play. Each stretch is its own match.') : S.tie === 'split' ? 'They also split anything riding. If three or more pairs tie, it still rides.' : 'Nobody scores and the points go on the next hole, even into the next stretch. Anything left after the last hole goes to the low net for the night.') +
        fine(sw ? sw + (sw === 1 ? ' GSPro switch' : ' GSPro switches') + ': it needs a new round when the format changes, about 2 minutes each.' : 'Same format all night, one GSPro round.');
    },
    pairs: function () {
      var L = [], b = lv('h2h'); for (var i = 0; i < S.pairs.length; i += 2) L.push(i);
      return fine('Tap a name, then tap another to swap them.') + L.map(function (i) {
        var a = S.pairs[i], x = S.pairs[i + 1], dif = x ? ch0(x) - ch0(a) : 0, k = Math.abs(dif);
        return '<div class="card su-team"><div class="su-row2">' + name(a, 'sw:pairs:' + i, S.sel === i) + (x ? name(x, 'sw:pairs:' + (i + 1), S.sel === i + 1) : '<div class="su-pl gh"><b>\ud83d\udc7b Ghost</b></div>') + '</div>' +
          fine(!x ? 'On every hole the ghost gets the score of one of the other guys, drawn at random when you save. Both use their own strokes. ' + e(betsGhostSay(a, betsShare(b.amt, S.men.length - 1), S.men.length - 1, parts(b).length)) : S.hcp === 'gross' ? 'No strokes tonight' : b.way !== 'match' ? 'Both get their full strokes' : dif ? e(dif > 0 ? x : a) + ' gets ' + k + (k === 1 ? ' stroke' : ' strokes') + ', on the hardest holes' : 'No strokes') + '</div>';
      }).join('') + '<div class="su-row2"><button type="button" class="su-btn2" data-ns="close">Closest handicaps</button><button type="button" class="su-btn2" data-ns="mixup:pairs">Shuffle</button></div>' + est();
    },
    teams: function () {
      var sp = splits(), T = teamsOf(), i = -1;
      return fine('Tap a name, then tap another to swap them.') + (sp.length > 1 ? h('Team sizes') + '<div class="su-grid2">' + sp.map(function (a, k) { return opt('cut:' + k, splitName(a), '', S.cut === k); }).join('') + '</div>' : '') +
        T.map(function (t, k) { var g = t.indexOf(GH) >= 0, m = t.filter(function (p) { return p !== GH; }), s = m.reduce(function (a, p) { return a + ch0(p); }, 0); return '<div class="card su-team"><div class="su-th"><b>Team ' + (k + 1) + '</b><span>' + (S.hcp === 'gross' ? '' : one() ? 'Team hcp ' + teamHc(m) : 'Hcp ' + s + (g ? ' + ghost' : '')) + '</span></div><div class="su-row' + (t.length === 3 ? 3 : 2) + '">' + t.map(function (p) { i++; return name(p, 'sw:teams:' + i, S.sel === i); }).join('') + '</div></div>'; }).join('') +
        '<div class="su-row2"><button type="button" class="su-btn2" data-ns="even">Even them out</button><button type="button" class="su-btn2" data-ns="mixup:teams">Shuffle</button></div>' +
        (ghOn() ? fine('\ud83d\udc7b The ghost is ' + (S.ghost === 'end' ? 'spun for after the round' : 'drawn when you save') + ', from the players who aren’t on his team.') : '') + est();
    },
    six: function () {
      var q = S.six; return fine('Everybody partners everybody once. Tap a name, then tap another to swap them.') + '<div class="su-row2">' + q.map(function (p, i) { return name(p, 'sw:six:' + i, S.sel === i); }).join('') + '</div><div class="card su-rev">' + [[0, 1, 2, 3, '1 to 6'], [0, 2, 1, 3, '7 to 12'], [0, 3, 1, 2, '13 to 18']].map(function (x) { return '<div><span>' + x[4] + '</span><b>' + e(q[x[0]] + ' and ' + q[x[1]] + ' v ' + q[x[2]] + ' and ' + q[x[3]]) + '</b></div>'; }).join('') + '</div><button type="button" class="su-btn2" data-ns="mixup:six">Shuffle</button>';
    }
  };
  function teamHc(m) { var v = m.map(ch0).sort(function (a, b) { return a - b; }), A = { 2: [0.35, 0.15], 3: [0.3, 0.2, 0.1], 4: [0.25, 0.2, 0.15, 0.1] }[v.length] || [1], t = 0; v.forEach(function (x, i) { t += x * (S.fmt === 'alt' ? 0.5 : A[i]); }); return Math.round(Math.round(t * 1000) / 1000); }
  var HEAD = { one: 'Casual night', mix: 'Mix it up', pairs: 'Who plays whom', teams: 'Teams', six: '666 partners' }, NEXT = { mix: 'Next: formats', pairs: 'Next: matches', teams: 'Next: teams', six: 'Next: partners' };

  window.nightPage = {
    start: start,
    html: function (busy, note, err) {
      if (!S) start(); var P = pages(), i = P.indexOf(S.page), b = S.page === 'bet'; if (!b && i < 0) { S.page = 'one'; i = 0; }
      var nx = P[i + 1], bad = S.men.length < 2 || (!b && !S.bets.filter(function (x) { return !why(x.k); }).length && S.page === 'one' && S.fmt !== 'own');
      return '<div class="su-head"><b>' + (b ? (S.isNew ? 'Add a bet' : 'Change the bet') : HEAD[S.page]) + '</b></div><div class="su-body">' + V[S.page]() + '</div>' + (note ? '<div class="hio-msg' + (err ? ' err' : '') + '">' + e(note) + '</div>' : '') +
        '<div class="su-nav"><button type="button" class="su-btn2" data-ns="back">' + (b || S.page === 'one' ? 'Cancel' : 'Back') + '</button><button type="button" class="en-save" data-ns="' + (b ? 'ok' : nx ? 'to:' + nx : 'save') + '"' + (bad || busy ? ' disabled' : '') + '>' + (b ? (S.isNew ? 'Add it' : 'Done') : busy ? 'Saving…' : S.men.length < 2 ? 'Pick at least 2 players' : nx ? NEXT[nx] : 'Save tonight’s setup') + '</button></div>';
    },
    // Handles a tap. Returns 'cancel' (leave), 'save' (nightPage.payload() is ready), 'top' (a new page: scroll up) or ''.
    tap: function (a) {
      var p = a.split(':'), k = p[0], v = p.slice(1).join(':'), E = S.ed;
      if (k === 'back') { if (S.page === 'bet') { S.page = 'one'; S.ed = null; S.was = ''; fix(); return 'top'; } if (S.page === 'one') return 'cancel'; var P = pages(); S.page = P[P.indexOf(S.page) - 1]; S.sel = null; return 'top'; }
      if (k === 'to') { S.page = v; S.sel = null; return 'top'; }
      if (k === 'save') return 'save';
      if (k === 'man') { var i = S.men.indexOf(v); if (i >= 0) S.men.splice(i, 1); else if (S.men.length < 12) S.men.push(v); S.pre = ''; fix(); }
      else if (k === 'pre') preset(v);
      else if (k === 'nine') { S.nine = v; fix(); }
      else if (k === 'fmt') { S.fmt = v; S.cut = 0; S.pre = ''; fix(); }
      else if (k === 'hcp') S.hcp = v;
      else if (k === 'sha') S.sha = Math.max(50, Math.min(100, S.sha + Number(v)));
      else if (k === 'gh') { S.ghost = v; if (v !== 'no' && !get('team') && !get('six')) S.bets.push(bet('team')); fix(); }
      else if (k === 'new') { var free = ['h2h', 'team', 'low', 'lputt', 'hputt', 'six'].filter(function (x) { return !get(x) && !why(x); })[0]; if (!free) return ''; S.ed = bet(free); S.isNew = true; S.was = ''; S.page = 'bet'; return 'top'; }
      else if (k === 'edit') { S.ed = bet(v, get(v)); S.isNew = false; S.was = v; S.page = 'bet'; return 'top'; }
      else if (k === 'k') { var a0 = E.amt; S.ed = bet(v); if (S.ed.amt !== 1 && a0 > 1) S.ed.amt = a0; }
      else if (k === 'way') E.way = v; else if (k === 'who') E.who = v; else if (k === 'over') E.over = v; else if (k === 'pay') E.pay = v; else if (k === 'count') E.count = v; else if (k === 'tb') E.tie = v;
      else if (k === 'amt') E.amt = Math.max(1, Math.min(50, E.amt + Number(v)));
      else if (k === 'ok') { var at = S.isNew ? -1 : S.bets.map(function (b) { return b.k; }).indexOf(S.was); if (at < 0) S.bets.push(E); else S.bets[at] = E; S.was = ''; S.ed = null; S.page = 'one'; S.pre = ''; fix(); return 'top'; }
      else if (k === 'drop') { S.bets = S.bets.filter(function (b) { return b.k !== S.was; }); S.was = ''; S.ed = null; S.page = 'one'; S.pre = ''; fix(); return 'top'; }
      else if (k === 'ass') { S.halves = false; S.segs = ASS(); }
      else if (k === 'halves') { S.halves = !S.halves; var d = ASS(); S.segs = S.halves ? [d[1], d[2], d[2]] : d; }
      else if (k === 'mf') S.segs[p[1]].fmt = p[2]; else if (k === 'mw') S.segs[p[1]].w = Number(p[2]);
      else if (k === 'tie') S.tie = v; else if (k === 'tie2') S.tie2 = v;
      else if (k === 'cut') { S.cut = Number(v); fix(); }
      else if (k === 'sw') { var L = S[p[1]], j = Number(p[2]); if (S.sel === null) S.sel = j; else { var t = L[S.sel]; L[S.sel] = L[j]; L[j] = t; S.sel = null; } }
      else if (k === 'mixup') { S[v] = S[v].map(function (x) { return [Math.random(), x]; }).sort(function (x, y) { return x[0] - y[0]; }).map(function (x) { return x[1]; }); S.sel = null; }
      else if (k === 'close') { S.pairs.sort(function (x, y) { return ch0(x) - ch0(y); }); S.sel = null; }
      else if (k === 'even') {
        var av = S.men.reduce(function (s, x) { return s + ch0(x); }, 0) / S.men.length, cc = function (x) { return x === GH ? av : ch0(x); }, T = teamsOf().map(function (t) { return { c: t.length, m: [], s: 0 }; });
        S.teams.slice().sort(function (x, y) { return cc(y) - cc(x); }).forEach(function (x) { var t = T.filter(function (q) { return q.m.length < q.c; }).sort(function (q, r) { return q.s / q.c - r.s / r.c; })[0]; t.m.push(x); t.s += cc(x); });
        S.teams = [].concat.apply([], T.map(function (t) { return t.m; })); S.sel = null;
      }
      return '';
    },
    pick: function (id, v) { if (id === 'game') S.ed.game = v; else if (/^mix/.test(id)) S.segs[Number(id.slice(3))].game = v; },
    payload: payload,
    saved: function (cfg) { var c = JSON.parse(JSON.stringify(cfg)); c.sum = FMT[S.fmt][0] + (S.bets.length ? ', ' + S.bets.length + (S.bets.length === 1 ? ' bet' : ' bets') : ''); ls('roostNightLast', JSON.stringify(c)); S = null; }
  };
})();
