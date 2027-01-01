/*
 * One-page Night setup (Ty, Dec 23, 2026), worked out with him in the "Casual night click-through". Rules: casual-and-pickup-rounds.md.
 * Dec 24 (claude/night-setup-ux-review.md): three steps, Who, Game and Money, then only the ones the night needs: matches, teams, 666 partners.
 *   Two parts wait for a flag in the feed: nightGuest (+ Guest, setup.js posts op 'guest') and nightTriples (the format 'tri'; who hits is worked out by supabase/turns/order.ts, for the bar TV).
 * setup.js shows it instead of the step-by-step one once the board feed says nightH2h (night-h2h.gs on the server), and does the saving.
 *   nightSkins in the feed shows Skins (Dec 30, Ty: own ball, man against man; bets.js skinsNight).
 *   nightWolf in the feed shows Wolf (Jan 1, 2027: wolf.js); cfg.wolf = who's the wolf on 1, 2, 3... The men are saved in that order, so the first wolf is the first on the tee.
 *   nightHoles in the feed (Jan 1, 2027, Ty: everybody is the wolf the same number of times): the Wolf step also picks 10 or 15 holes for five men, 12 or 16 for four. nine = 'First 12'. They count toward handicaps.
 *   One bet of each kind: h2h, team, six (666), low, skins, wolf, lputt, hputt. cfg.over = { team, low, skins, lputt, hputt }: which holes (bets.js OVER).
 *   Mix it up: cfg.fmt 'mix', cfg.mix = { segs: [{ fmt, game, w, from, to }], tie, tie2, pay }. ASS is its one-tap preset.
 */
(function () {
  var GH = 'Ghost', MAXT = 5, S = null;   // the Team Game tab holds 5 teams; Mix it up isn't on it and takes 6 pairs
  function e(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function D() { return window.data || {}; }
  function num(v) { return v === '' || v === null || v === undefined || isNaN(Number(v)) ? null : Number(v); }
  function ls(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (x) {} return null; }
  function J(a) { return a.length < 3 ? a.join(' and ') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]; }
  var SPAN = { '18': [1, 18], Front: [1, 9], Back: [10, 18], 'Front 6': [1, 6], 'Middle 6': [7, 12], 'Back 6': [13, 18], 'First 10': [1, 10], 'First 12': [1, 12], 'First 15': [1, 15], 'First 16': [1, 16] };
  var WHOLES = { 4: [12, 16], 5: [10, 15] };
  var HOLES = [[['18', '18 holes'], ['Front', 'Front 9'], ['Back', 'Back 9']], [['Front 6', 'Front 6'], ['Middle 6', 'Middle 6'], ['Back 6', 'Back 6']]];
  var FMT = { own: ['Own ball', 'Everybody plays his own'], scr: ['Scramble', 'Play the best shot'], sha: ['Shamble', 'Best drive, then own ball'], alt: ['Alt shot', 'Pairs take turns'], tri: ['Triples', 'Threes take turns'], mix: ['Mix it up', 'ASS, or any mix of formats'] };
  var KB = { h2h: ['Head-to-head', 'Man against man'], team: ['Team game', 'Best ball, Vegas and more'], six: ['666', 'Partners swap every six'], low: ['Low net', 'Best net takes the pot'], skins: ['Skins', 'Low score alone wins the hole, ties carry'], wolf: ['Wolf', 'One man picks a partner each hole, or goes alone'], lputt: ['Low putts', 'Fewest putts takes it'], hputt: ['High putts', 'Most putts takes it'] };
  // sheet's name, shown as, players a team needs
  var GAMES = [['Min', 'Best ball', 1], ['Vegas', 'Vegas', 2], ['Sum', 'Combined score', 1], ['Avg', 'Team average', 1], ['Max', 'Worst ball', 1], ['Daytona', 'Daytona', 2], ['Reverse Vegas', 'Reverse Vegas', 2], ['Vegas Bird Flip', 'Vegas Bird Flip', 2], ['3 Man Vegas', '3 Man Vegas', 3],
    ['Money Ball', 'Money Ball', 2], ['Low Ball/Low Total', 'Low ball, low total', 2], ['Team Skins - Best Ball', 'Team skins, best ball', 1], ['Team Skins - Combined Score', 'Team skins, combined', 1], ['Alt-Min-Max', 'Low even, high odd', 1], ['Min-Max', 'High even, low odd', 1]];
  var PAIRG = ['Min', 'Max', 'Sum', 'Vegas', 'Reverse Vegas', 'Daytona', 'Alt-Min-Max', 'Min-Max'], LBT = 'Low Ball/Low Total';
  function gn(g) { var x = GAMES.filter(function (y) { return y[0] === g; })[0]; return x ? x[1] : g; }
  function g6(g) { var n = gn(g); return /Vegas|Daytona/.test(n) ? n : n.toLowerCase(); }
  window.nightGame = gn; window.nightG6 = g6;
  var OVERS = [[['all', 'All 18']], [['front', 'Front 9'], ['back', 'Back 9']], [['six1', 'Front 6'], ['six2', 'Middle 6'], ['six3', 'Back 6']], [['nassau', 'Front, back, 18', '3 bets: front, back, total'], ['sixes', 'Each six', '3 bets, one per six']]];
  function overName(o) { var r = ''; OVERS.forEach(function (x) { x.forEach(function (y) { if (y[0] === o) r = y[1]; }); }); return r; }
  window.nightOver = overName;
  function ASS() { return [{ fmt: 'alt', game: 'Min', w: 1 }, { fmt: 'scr', game: 'Min', w: 1 }, { fmt: 'sha', game: LBT, w: 2 }]; }
  function bet(k, x) { var b = { k: k, amt: k === 'lputt' || k === 'hputt' ? 1 : 5, over: 'all', way: 'match', who: 'pairs', left: 'split', game: k === 'six' ? 'Min' : 'Vegas', count: 'net', tie: 'putts', pay: 'both' }; for (var i in x || {}) b[i] = x[i]; return b; }

  function roster() { var en = D().entry; return (en && en.players ? en.players : []).map(function (p) { return { name: p.name, guest: !!p.guest }; }); }
  function scoresIn() { return (D().cards || []).some(function (c) { return (c.holes || []).some(function (h) { return String(h.g) !== ''; }); }); }
  function nH(n) { var s = SPAN[n] || SPAN['18']; return s[1] - s[0] + 1; }
  function scale() { var was = String((D().handicaps || {}).nine || ''); return !was || was === S.nine ? 1 : nH(S.nine) / nH(was); }
  function ch(p) { var x = ((D().handicaps || {}).players || []).filter(function (q) { return q.name === p; })[0], v = x ? num(x.ch) : null; return v === null ? null : Math.round(v * scale()); }
  function ch0(p) { return ch(p) || 0; }

  // ---- what's possible with who's here ----
  function one() { return S.fmt === 'scr' || S.fmt === 'alt' || S.fmt === 'tri'; }
  function isMix() { return S.fmt === 'mix'; }
  function ghOK() { return (S.fmt === 'own' || S.fmt === 'sha') && S.men.length >= 3; }
  // The ghost: offered when the count is odd (or when he asks for him), because he's a stand-in player.
  function ghShow() { return S.men.length >= 3 && (S.men.length % 2 === 1 || S.anyG || S.ghost !== 'no'); }
  function ghOn() { return S.ghost !== 'no' && ghOK() && !!get('team'); }
  function get(k) { return S.bets.filter(function (b) { return b.k === k; })[0]; }
  function fmtWhy(f) {
    var n = S.men.length;
    if (f === 'own') return ''; if (f === 'tri') return !D().nightTriples ? 'Coming soon' : n < 5 ? 'Needs 5 or more' : ''; if (n < 4) return 'Needs 4 or more';
    if (f === 'alt') return n % 2 ? 'Needs an even number' : '';
    if (f === 'mix') return nH(S.nine) === 6 ? 'Needs 9 holes or 18' : n % 2 ? 'Needs an even number' : '';
    return '';
  }
  function splits() {
    if (S.fmt === 'tri') { var m = S.men.length, q = Math.ceil(m / 3), z = []; for (var w = 0; w < q && m > 4; w++) z.push(w < q - (q * 3 - m) ? 3 : 2); return z.length ? [z] : []; }   // threes, and twos when he's a man or two short
    var n = S.men.length + (S.ghost !== 'no' && ghOK() ? 1 : 0), o = [], lo = n === 3 && S.fmt === 'own' ? 1 : 2, hi = S.fmt === 'alt' || isMix() ? 2 : 4;
    for (var k = Math.min(S.fmt === 'mix' ? 6 : MAXT, Math.floor(n / lo)); k >= 2; k--) { var a = []; for (var i = 0; i < k; i++) a.push(Math.floor(n / k) + (i < n % k ? 1 : 0)); if (a.every(function (x) { return x >= lo && x <= hi; })) o.push(a); }
    return o;
  }
  function splitName(a) { var c = {}; a.forEach(function (x) { c[x] = (c[x] || 0) + 1; }); return Object.keys(c).sort(function (x, y) { return y - x; }).map(function (s) { return c[s] + (c[s] > 1 ? ' teams' : ' team') + ' of ' + s; }).join(', '); }
  function why(k) {   // why a bet can't be on tonight ('' = it can)
    var n = S.men.length; if (n < 2) return 'Needs 2 players';
    if (S.fmt !== 'own' && (k === 'h2h' || k === 'low' || k === 'skins' || k === 'wolf' || k === 'six')) return 'Own ball only';
    if (k === 'wolf') return !D().nightWolf ? 'Coming soon' : n < 3 || n > 5 ? 'Needs 3, 4 or 5 players' : '';
    if (k === 'skins' && !D().nightSkins) return 'Coming soon';
    if (k === 'six') return n !== 4 ? 'Needs exactly 4 players' : S.nine !== '18' ? 'Needs 18 holes' : get('team') ? 'Not with a team game' : '';
    if (k === 'team') return !splits().length ? 'Needs 3 players or more' : get('six') ? 'Not with 666' : '';
    return '';
  }
  function live() { return S.bets.filter(function (b) { return !why(b.k); }); }
  function lv(k) { return live().filter(function (b) { return b.k === k; })[0]; }
  function fix() {   // keep teams, pairs and formats in step with who's here
    if (fmtWhy(S.fmt)) S.fmt = 'own';
    if (S.fmt !== 'own' && !get('team')) S.bets.unshift(bet('team', { game: 'Min' }));
    if (S.fmt !== 'own') S.bets = S.bets.filter(function (b) { return b.k !== 'six'; });
    if (S.men.length % 2 === 0 && !S.anyG && !S.keepG) S.ghost = 'no';
    if (/^First/.test(S.nine) && !scoresIn() && !(lv('wolf') && (WHOLES[S.men.length] || []).indexOf(nH(S.nine)) >= 0)) S.nine = '18';   // those holes only go with Wolf
    if (S.nine !== '18') S.halves = false;
    var keep = function (a) { a = a.filter(function (p, i) { return S.men.indexOf(p) >= 0 && a.indexOf(p) === i; }); S.men.forEach(function (p) { if (a.indexOf(p) < 0) a.push(p); }); return a; };
    S.pairs = keep(S.pairs); S.six = keep(S.six); S.wolf = keep(S.wolf);
    if (S.men.length < 3 || S.men.length > 5) S.bets.forEach(function (b) { b.who = 'pairs'; });
    var g = S.ghost !== 'no' && ghOK() && get('team'), t = keep(S.teams.filter(function (p) { return p !== GH; })); if (g) { var at = S.teams.indexOf(GH); t.splice(at < 0 ? t.length : Math.min(at, t.length), 0, GH); } S.teams = t;
    var sp = splits(); if (S.cut >= sp.length) S.cut = 0;
    var tb = get('team'); if (tb && !one() && !isMix()) { var need = GAMES.filter(function (x) { return x[0] === tb.game; })[0]; if (!need || need[2] > Math.min.apply(null, (sp[S.cut] || [1]))) tb.game = 'Min'; }
    S.sel = null;
  }
  // Editing one step after saving: Save is right there unless the change means new teams or matches.
  function sig() { return S.men.slice().sort().join() + '|' + pages().slice(3).join() + '|' + (splits()[S.cut] || []).join(); }
  function teamsOf() { var o = [], i = 0; (splits()[S.cut] || []).forEach(function (c) { o.push(S.teams.slice(i, i += c)); }); return o; }
  function segs() { var s = SPAN[S.nine], n = nH(S.nine), k = S.halves ? 2 : 3, z = n / k; return S.segs.slice(0, k).map(function (x, i) { return { fmt: x.fmt, game: x.game, w: x.w, from: s[0] + i * z, to: s[0] + (i + 1) * z - 1 }; }); }
  function pages() { return ['who', 'game', 'money', lv('h2h') && lv('h2h').who === 'pairs' && 'pairs', lv('team') && 'teams', lv('six') && 'six', lv('wolf') && 'wolf'].filter(Boolean); }
  function parts(b) {   // the separate bets inside one
    if (b.k === 'six') return ['Holes 1 to 6', 'Holes 7 to 12', 'Holes 13 to 18'];
    if (b.k === 'team' && isMix()) { var c = segs().map(function (x) { return 'Holes ' + x.from + ' to ' + x.to; }); return b.pay === 'all' ? ['Whole night'] : b.pay === 'each' ? c : c.concat('Whole night'); }
    return S.nine === '18' && window.betsSpans ? betsSpans(b.over, true).map(function (x) { return x[0]; }) : [''];
  }
  function most(b) { return b.k === 'h2h' ? betsRisk(b, S.men.length, S.nine === '18').most : b.amt * parts(b).length; }
  function teamName() { var t = get('team'); return isMix() ? [isAss() ? 'ASS' : 'Mix it up', S.men.length === 4 ? 'A match on each stretch' : 'Win holes for points'] : one() ? [FMT[S.fmt][0], 'Lowest team score wins'] : [t ? gn(t.game) : 'Team game', '']; }
  function isAss() { return isMix() && !S.halves && JSON.stringify(S.segs.slice(0, 3)) === JSON.stringify(ASS()); }
  function title(b) { return b.k === 'team' ? teamName()[0] + (one() || isMix() ? '' : ', ' + gn(b.game)) : KB[b.k][0] + (b.k === 'h2h' ? ', ' + (b.way === 'match' ? 'match play' : 'Stableford') : b.k === 'six' ? ', ' + gn(b.game) : b.k === 'low' && S.hcp === 'gross' ? '' : ''); }
  function sub(b) {
    var n = S.men.length, p = parts(b), o = S.nine === '18' && b.k !== 'six' && !(b.k === 'team' && isMix()) && b.over !== 'all' ? overName(b.over) : '';
    var t = b.k === 'h2h' ? (function (r) { return r.matches + (r.matches === 1 ? ' match' : ' matches'); })(betsRisk(b, n, S.nine === '18')) : b.k === 'team' ? splitName(splits()[S.cut] || []) + (isMix() && p.length > 1 ? ', ' + p.length + ' bets' : '') : b.k === 'six' ? 'One bet each six' : !b.amt ? 'Just for fun' : 'Everybody in, $' + b.amt * n * p.length + (p.length > 1 ? ' in pots' : ' pot');
    return t + (o ? ' · ' + o : '');
  }

  // ---- load and save ----
  function blank() { return { page: 'who', edit: '', open: '', ask: '', addG: false, anyG: false, men: [], nine: '18', ghost: 'no', fmt: 'own', hcp: 'net', sha: 85, bets: [], halves: false, segs: ASS(), tie: 'ride', tie2: 'halve', pairs: [], teams: [], six: [], wolf: [], cut: 0, sel: null }; }
  function fromCfg(c, S0) {
    S0.fmt = c.fmt === 'ass' ? 'mix' : FMT[c.fmt] ? c.fmt : 'own'; S0.hcp = c.hcp === 'gross' ? 'gross' : 'net';
    if (c.fmt === 'sha' && c.allow) S0.sha = Math.round(c.allow * 100); if (c.sha) S0.sha = Math.round(c.sha * 100);
    var p = c.pots || {}, ov = c.over || {}, tie = (c.tie || {}).team === 'split' ? 'split' : (c.tb || [])[0] === 'net' ? 'net' : 'putts';
    if (c.h2h) { S0.bets.push(bet('h2h', { amt: c.h2h.amt, way: c.h2h.way, who: c.h2h.who, over: c.h2h.over })); S0.pairs = [].concat.apply([], c.h2h.pairs || []).concat(c.h2h.odd || []); }
    var F = function (k) { return !!(window.betsFun && betsFun(c, k)); };
    if (c.sides === 'six' && (p.team || F('team'))) { S0.bets.push(bet('six', { amt: p.team || 0, game: c.game || 'Min' })); S0.six = (c.six || []).slice(); }
    else if (p.team || F('team')) S0.bets.push(bet('team', { amt: p.team || 0, game: c.game || 'Min', over: ov.team || 'all', count: c.count || 'net', tie: tie, pay: (c.mix || {}).pay || 'both' }));
    if (c.wolf) S0.wolf = c.wolf.slice(); ['low', 'skins', 'wolf', 'lputt', 'hputt'].forEach(function (k) { if (p[k] || F(k)) S0.bets.push(bet(k, { amt: p[k] || 0, over: ov[k] || 'all', left: c.skinLeft === 'back' ? 'back' : 'split' })); });
    if (c.mix) { S0.halves = c.mix.segs.length === 2; S0.segs = c.mix.segs.map(function (x) { return { fmt: x.fmt, game: x.game, w: x.w }; }); while (S0.segs.length < 3) S0.segs.push(ASS()[S0.segs.length]); S0.tie = c.mix.tie; S0.tie2 = c.mix.tie2; }
    if (c.ghost) S0.anyG = true; if (c.ghost) S0.ghost = c.ghost.when === 'end' ? 'end' : 'start';
    S0.teams = [].concat.apply([], c.teams || []);
    var want = (c.teams || []).map(function (t) { return t.length; }).join();
    S = S0; fix(); splits().forEach(function (a, i) { if (a.join() === want) S.cut = i; });
  }
  function start() {
    var d = D(), S0 = blank(), nine = String((d.handicaps || {}).nine || '18'); S0.men = (d.cards || []).map(function (c) { return c.name; }); S0.nine = SPAN[nine] ? nine : '18';
    if (d.night) fromCfg(d.night, S0); else { S = S0; fix(); }
  }
  function preset(k) {
    var keep = S, pg = S.page, gh = S.ghost; S = blank(); S.men = keep.men; S.nine = keep.nine; S.pre = k;
    if (k === 'last') { var L = null; try { L = JSON.parse(ls('roostNightLast') || 'null'); } catch (x) {} if (L) { var m = S.men, n = S.nine; fromCfg(L, S); S.men = m; S.nine = n; S.pre = k; } }
    else if (k === 'mv') S.bets = [bet('h2h'), bet('team')]; else if (k === 'six') { S.nine = scoresIn() ? S.nine : '18'; S.bets = [bet('six')]; }
    else if (k === 'ass') { S.nine = scoresIn() ? S.nine : '18'; S.fmt = 'mix'; S.bets = [bet('team', { game: 'Min' })]; }
    S.page = pg; if (k !== 'last') S.ghost = gh; fix();
  }
  function payload() {
    var t = lv('team'), x = lv('six'), h = lv('h2h'), T = t ? teamsOf() : [], own = S.fmt === 'own', ov = {}, pots = { team: t ? t.amt : x ? x.amt : 0 };
    ['low', 'skins', 'wolf', 'lputt', 'hputt'].forEach(function (k) { var b = lv(k); pots[k] = b ? b.amt : 0; if (b && S.nine === '18' && b.over !== 'all') ov[k] = b.over; });
    if (t && !isMix() && S.nine === '18' && t.over !== 'all') ov.team = t.over;
    var cfg = { wolf: lv('wolf') ? S.wolf : undefined, fmt: S.fmt, hcp: S.hcp, allow: S.hcp === 'gross' ? 0 : S.fmt === 'sha' ? S.sha / 100 : 1, sha: isMix() ? S.sha / 100 : undefined, game: x ? x.game : !t ? '' : one() || isMix() ? 'Min' : t.game, count: t && !one() && !isMix() ? t.count : 'net',
      skinLeft: lv('skins') ? lv('skins').left : undefined, fun: ['low', 'skins', 'wolf', 'lputt', 'hputt'].reduce(function (o, k) { var b = lv(k); if (b && !b.amt) o[k] = 1; return o; }, {}), sides: x ? 'six' : undefined, six: x ? S.six.slice(0, 4) : undefined, ghostWhen: ghOn() ? S.ghost : undefined, pots: pots, tie: { team: t && t.tie === 'split' ? 'split' : 'tb' }, tb: !t || t.tie === 'split' ? ['split'] : t.tie === 'net' && !one() ? ['net', 'putts', 'split'] : ['putts', 'split'], over: ov };
    if (isMix()) cfg.mix = { segs: segs(), tie: S.tie, tie2: S.tie2, pay: t.pay };
    if (h) { var pr = []; for (var i = 0; i < S.pairs.length; i += 2) pr.push(S.pairs.slice(i, i + 2)); cfg.h2h = { way: h.way, who: h.who, over: S.nine === '18' ? h.over : 'all', amt: h.amt, pairs: pr }; }
    return { op: 'save', cfg: cfg, players: (T.length ? [].concat.apply([], T) : x ? S.six : lv('wolf') ? S.wolf : S.men).filter(function (p) { return p !== GH; }), nine: S.nine, teams: T };
  }

  // ---- pieces ----
  function opt(act, label, small, on, off, x) { return '<button type="button" class="su-opt' + (off ? ' off' : on ? ' on' : '') + (x || '') + '" data-ns="' + e(act) + '"' + (off ? ' disabled' : '') + ' aria-pressed="' + !!(on && !off) + '"><b>' + e(label) + '</b>' + (small ? '<small>' + e(small) + '</small>' : '') + '</button>'; }
  function h(t, r) { return '<div class="su-h ns-h"><span>' + e(t) + '</span>' + (r ? '<span>' + e(r) + '</span>' : '') + '</div>'; }
  function fine(t) { return '<div class="su-fine">' + t + '</div>'; }
  function step(id, v, unit, lo, hi, by, pre, post) { return '<div class="su-step"><button type="button" data-ns="' + id + ':-' + by + '" aria-label="Less"' + (v <= lo ? ' disabled' : '') + '>−</button><span><b>' + pre + v + post + '</b>' + (unit ? '<small>' + e(unit) + '</small>' : '') + '</span><button type="button" data-ns="' + id + ':' + by + '" aria-label="More"' + (v >= hi ? ' disabled' : '') + '>+</button></div>'; }
  function sel(id, val, list) { return '<select class="ns-sel" id="ns-' + id + '" data-nsel="' + id + '" aria-label="Game">' + list.map(function (g) { return '<option value="' + e(g[0]) + '"' + (g[0] === val ? ' selected' : '') + (g[2] ? ' disabled' : '') + '>' + e(g[1]) + (g[2] ? ' (' + e(g[2]) + ')' : '') + '</option>'; }).join('') + '</select>'; }
  function gInfo(g) { var I = (window.setupInfo || {})[g]; return I ? fine(I[0] + ' ' + e(I[1])) : ''; }
  function teeSay(t) { var a = SPAN[S.nine][0]; return 'Tee shots: ' + t.map(function (p, i) { return e(p) + ' on ' + (a + i); }).join(', ') + ', then ' + e(t[0]) + ' again'; }
  function swapHelp(L) { return S.sel === null ? fine('Tap a name, then tap who he swaps with.') : '<div class="nw-sel" role="status"><span><b>' + (L[S.sel] === GH ? 'The ghost' : e(L[S.sel])) + '</b> picked. Now tap who he swaps with.</span><button type="button" class="su-link" data-ns="unsel">Cancel</button></div>'; }
  function name(p, act, on, right) { return '<button type="button" class="su-pl' + (on ? ' on' : '') + '" data-ns="' + act + '" aria-pressed="' + !!on + '"><b>' + (p === GH ? '\ud83d\udc7b Ghost' : e(p)) + '</b><span>' + (right === undefined ? S.hcp === 'gross' ? '' : p === GH ? '?' : ch(p) === null ? '–' : ch(p) : e(right)) + '</span></button>'; }
  var est = function () { return scale() !== 1 ? fine('Handicaps are estimates until you save.') : ''; };

  function sw(act, on, label) { return '<button type="button" class="bbb-sw' + (on ? ' on' : '') + '" role="switch" aria-checked="' + !!on + '" aria-label="' + e(label) + '" data-ns="' + act + '"><span></span></button>'; }
  function gLine(g) { var I = (window.setupInfo || {})[g]; return I ? I[0] : ''; }
  // Odd man out: the most each man can lose, with his part of the ghost's match spelled out (Ty, Dec 27: "How does this come out to $18 lost?").
  function ghostRisk(amt, q) {
    var own = amt * q.bets, part = q.part * q.bets;
    return '<div class="nw-risk"><h4>Most you can lose</h4><p><span>If you play another man<small>$' + own + ' your match + $' + part + ' your share of the ghost’s</small></span><b>$' + (own + part) + '</b></p>' +
      '<p><span>If you play the ghost<small>The other ' + q.others + ' cover it, $' + q.part + (q.bets > 1 ? ' a bet' : '') + ' each' + '</small></span><b>$' + part * q.others + '</b></p></div>';
  }
  // One bet on the Money page: switch or fixed, amount beside it, the rest folded under "Options".
  function betCard(k, fixed) {
    var b = get(k), w = why(k), on = !!b && !w, nm = k === 'team' ? teamName()[0] : k === 'six' ? '666, ' + g6(b ? b.game : 'Min') : KB[k][0], sm = w ? w : k === 'team' ? (splits().length ? splitName(splits()[S.cut]) : '') + (teamName()[1] ? '. ' + teamName()[1] : '') : k === 'six' ? 'One bet each six' : KB[k][1];
    var out = '<div class="card nw-bet' + (on ? ' on' : '') + (w ? ' off' : '') + '"><div class="nw-top"><span><b>' + e(nm) + '</b><small>' + e(sm) + '</small></span>' + (fixed ? '<button type="button" class="su-link" data-ns="to:game">Change game</button>' : w ? '' : sw('sw1:' + k, on, nm)) + '</div>';
    if (on) {
      var p = parts(b), many = p.length > 1, op = S.open === k, sum = [];
      if (k === 'h2h') { sum.push(b.way === 'match' ? 'Match play' : 'Stableford', b.who === 'all' ? 'everyone v everyone' : 'picked pairs'); }
      if (S.nine === '18' && k !== 'six' && k !== 'wolf' && !(k === 'team' && isMix())) sum.push(b.over === 'all' ? 'all 18' : overName(b.over).toLowerCase());
      if (k === 'skins' && b.amt) sum.push(b.left === 'back' ? 'leftover skins: money back' : 'leftover skins go to the winners');
      if (k === 'team' && isMix()) sum.push(b.pay === 'both' ? 'each stretch and the whole night' : b.pay === 'each' ? 'each stretch' : 'whole night');
      if (k === 'team' && !(isMix() && S.men.length === 4)) sum.push(b.tie === 'split' ? 'ties split' : 'ties: ' + (b.tie === 'net' ? 'low net' : 'fewest putts'));
      out += '<div class="nw-amt"><span>' + (many ? 'Each of ' + p.length + ' bets' : k === 'h2h' ? 'A match' : 'A man') + '</span>' + step('amt:' + k, b.amt || 'Just for fun', '', 0, 50, 1, b.amt ? '$' : '', '') + '</div>' + (many && b.amt ? '<div class="nw-sum">' + p.map(function (x) { return e(x) + ' $' + b.amt; }).join(' + ') + ' = <b>$' + b.amt * p.length + (k === 'h2h' ? ' a match' : ' a man') + '</b></div>' : '') +
        (k === 'h2h' ? (function (q) { return fine(q.matches + (q.matches === 1 ? ' match' : ' matches') + (q.each > 1 ? ', ' + q.each + ' for each man' : '') + (b.amt ? (q.part ? ', one against the ghost' : '. Most you can lose is $' + q.most) + '. All square is no money.' : '. Scored and shown on the board, no money on it.')) + (q.part ? ghostRisk(b.amt, q) : ''); })(betsRisk(b, S.men.length, S.nine === '18')) : k === 'skins' ? (b.amt ? fine('$' + b.amt * S.men.length + (many ? ' pot on each bet' : ' pot') + ', split by skins won.') : '') : k === 'wolf' ? fine((b.amt ? '$' + b.amt * S.men.length + ' pot. ' : '') + 'Most points takes it, ties split it. You set who’s the wolf first on the next step.') : '');
      if (sum.length) out += '<button type="button" class="nw-more" data-ns="open:' + k + '" aria-expanded="' + op + '"><span>' + e(sum.join(', ').replace(/^./, function (c) { return c.toUpperCase(); })) + '</span><b>' + (op ? 'Done' : 'Change') + '</b></button>';
      if (op) out += '<div class="nw-opts">' + (k === 'h2h' ? h('How a match is won') + '<div class="su-row2">' + opt('way:match', 'Match play', 'Hole by hole', b.way === 'match') + opt('way:stable', 'Stableford', 'Points, like league night', b.way === 'stable') + '</div>' + h('Who plays whom') + '<div class="su-row2">' + opt('wh:pairs', 'Pick the pairs', S.men.length % 2 ? 'Odd man plays a ghost' : 'You set them next', b.who === 'pairs') + opt('wh:all', 'Everyone v everyone', '3 to 5 players', b.who === 'all', S.men.length < 3 || S.men.length > 5) + '</div>' : '') +
        (k === 'team' && isMix() ? h('What pays') + '<div class="su-row3 su-over">' + opt('pay:both', 'Both', '', b.pay === 'both') + opt('pay:each', 'Each stretch', '', b.pay === 'each') + opt('pay:all', 'Whole night', '', b.pay === 'all') + '</div>' : '') +
        (S.nine === '18' && k !== 'six' && !(k === 'team' && isMix()) ? h('One bet') + '<div class="su-row3 su-over">' + [['all', 'All 18'], ['front', 'Front 9'], ['back', 'Back 9'], ['six1', 'Front 6'], ['six2', 'Middle 6'], ['six3', 'Back 6']].map(function (o) { return opt('over:' + k + ':' + o[0], o[1], '', b.over === o[0]); }).join('') + '</div>' + h('Three bets') + '<div class="su-row2">' + opt('over:' + k + ':nassau', 'Front, back, 18', 'One on each nine, one on the total', b.over === 'nassau') + opt('over:' + k + ':sixes', 'Each six', 'One on every six holes', b.over === 'sixes') + '</div>' : '') +
        (k === 'skins' && b.amt ? h('Skins left over at the end') + '<div class="su-row2">' + opt('skl:split', 'To the winners', 'Skin winners share it', b.left !== 'back') + opt('skl:back', 'Money back', 'Split evenly, everybody', b.left === 'back') + '</div>' : '') +
        (k === 'team' && !(isMix() && S.men.length === 4) ? h('If teams tie') + '<div class="su-row' + (one() ? 2 : 3) + ' su-over">' + opt('tb:putts', 'Fewest putts', '', b.tie === 'putts') + (one() ? '' : opt('tb:net', 'Low net', '', b.tie === 'net')) + opt('tb:split', 'Split it', '', b.tie === 'split') + '</div>' : '') + '</div>';
    }
    return out + '</div>';
  }
  function mixBox() {
    var C = segs(), sw2 = C.filter(function (c, i) { return i && c.fmt !== C[i - 1].fmt; }).length, two = S.men.length === 4;
    return (S.nine === '18' ? h('Split the holes') + '<div class="su-row2 su-over">' + opt('halves:0', 'Three sixes', '', !S.halves) + opt('halves:1', 'Front and back', '', S.halves) + '</div>' : '') + (sw2 ? '<div class="nw-note">⏱ ' + sw2 + (sw2 === 1 ? ' GSPro switch' : ' GSPro switches') + ', about 2 minutes each</div>' : '') +
      C.map(function (c, i) {
        var ball = c.fmt === 'alt' || c.fmt === 'scr', lbt = !ball && c.game === LBT;
        return '<div class="card nw-seg"><div class="nw-top"><b>Holes ' + c.from + ' to ' + c.to + '</b><span class="nw-w" role="group" aria-label="Points a hole">' + [1, 2, 3].map(function (k) { var on = lbt ? k === 2 : c.w === k; return '<button type="button" data-ns="mw:' + i + ':' + k + '" aria-pressed="' + on + '" class="' + (on ? 'on' : '') + '"' + (lbt ? ' disabled' : '') + '>' + k + '</button>'; }).join('') + '<small>pts a hole</small></span></div>' +
          '<div class="su-grid2 nw-f">' + ['alt', 'scr', 'sha', 'own'].map(function (f) { return opt('mf:' + i + ':' + f, FMT[f][0], '', c.fmt === f); }).join('') + '</div>' + (ball ? fine('One score a pair. Lowest wins the hole.') : sel('mix' + i, c.game, PAIRG.concat(LBT).map(function (g) { return [g, gn(g)]; })) + fine(lbt ? 'One point for the lowest score, one for the lowest pair total.' : e(gLine(c.game)))) + '</div>';
      }).join('') + h(two ? 'When you tie a hole' : 'When two pairs tie for best') + '<div class="su-row2">' + (two ? opt('tie2:halve', 'Halve', 'Nobody gains', S.tie2 !== 'carry') + opt('tie2:carry', 'Carry', 'Next hole is worth more', S.tie2 === 'carry') : opt('tie:ride', 'Ride', 'Next hole is worth more', S.tie !== 'split') + opt('tie:split', 'Split', 'Half each', S.tie === 'split')) + '</div>';
  }

  var V = {
    who: function () {
      var n = S.men.length, lock = scoresIn();
      return (lock ? '<div class="su-warn">Scores are already in for tonight, so the players can’t change here.</div>' : '') + '<div class="nw-count"><b>' + n + '</b><span>playing<small>12 at most</small></span></div>' +
        '<div class="su-chips nw-chips">' + roster().map(function (p) { var on = S.men.indexOf(p.name) >= 0; return '<button type="button" class="su-pill' + (on ? ' on' : '') + '" data-ns="man:' + e(p.name) + '" aria-pressed="' + on + '"' + (lock || (!on && n >= 12) ? ' disabled' : '') + '>' + (on ? '<i aria-hidden="true">✓</i>' : '') + e(p.name) + '</button>'; }).join('') + (D().nightGuest && !lock ? '<button type="button" class="su-pill nw-add" data-ns="guest">+ Guest</button>' : '') + '</div>' +
        (S.addG ? '<div class="card nw-guest"><label for="nwg">Guest’s name</label><input id="nwg" maxlength="14" autocomplete="off"><label for="nwh">His handicap index</label><input id="nwh" inputmode="decimal" maxlength="4" placeholder="12.4"><div class="su-row2"><button type="button" class="su-btn2" data-ns="guestno">Cancel</button><button type="button" class="su-btn2 am" data-ns="guestok">Add him</button></div></div>' : '') +
        (ghShow() ? '<div class="card nw-ghost"><b>\ud83d\udc7b ' + (n % 2 ? n + ' guys. Add a ghost?' : 'Ghost player') + '</b><small>He fills the empty spot in the team game. One man’s round counts twice, and he doesn’t pay in.</small><div class="nw-g">' + opt('gh:no', 'No ghost', '', S.ghost === 'no') + opt('gh:start', 'Draw him at the start', '', S.ghost === 'start') + opt('gh:end', 'Spin the wheel at the end', '', S.ghost === 'end') + '</div></div>' : n >= 4 ? '<button type="button" class="su-link" data-ns="anyg">\ud83d\udc7b Use a ghost anyway</button>' : '');
    },
    game: function () {
      var n = S.men.length, last = null, t = get('team'), x = get('six'); try { last = JSON.parse(ls('roostNightLast') || 'null'); } catch (z) {}
      var pre = [last && ['last', 'Same as last time', last.sum || '', false], ['mv', 'Matches and Vegas', n < 4 ? 'Needs 4 or more' : '$5 and $5', n < 4], ['six', '666', n !== 4 ? 'Needs exactly 4' : 'Partners swap', n !== 4], ['ass', 'ASS', n < 4 || n % 2 ? 'Needs an even 4 or more' : 'Alt, scramble, shamble', n < 4 || n % 2 > 0]].filter(Boolean);
      return h('Quick start') + '<div class="nw-quick">' + pre.map(function (p) { return '<button type="button" data-ns="pre:' + p[0] + '" class="' + (S.pre === p[0] ? 'on' : '') + '"' + (p[3] ? ' disabled' : '') + ' aria-pressed="' + (S.pre === p[0]) + '"><b>' + e(p[1]) + '</b><small>' + e(p[2]) + '</small></button>'; }).join('') + '</div>' +
        (S.ask ? '<div class="card nw-ask"><b>Replace your game and bets?</b><div class="su-row2"><button type="button" class="su-btn2" data-ns="askno">Keep mine</button><button type="button" class="su-btn2 am" data-ns="askyes">Replace</button></div></div>' : '') +
        h('Holes') + '<div class="su-row3 su-over">' + [].concat.apply([], HOLES).concat(/^First/.test(S.nine) ? [[S.nine, nH(S.nine) + ' holes']] : []).map(function (o) { return opt('nine:' + o[0], o[1], '', S.nine === o[0], scoresIn() && S.nine !== o[0]); }).join('') + '</div>' +
        h('Format') + '<div class="su-grid2">' + ['own', 'scr', 'sha', 'alt', 'tri', 'mix'].map(function (f) { return opt('fmt:' + f, FMT[f][0], fmtWhy(f) || (f === 'mix' ? 'A format for each stretch' : FMT[f][1]), S.fmt === f, !!fmtWhy(f)); }).join('') + '</div>' + (isMix() ? mixBox() : '') +
        (S.fmt === 'own' || S.fmt === 'sha' ? h('Team game') + '<button type="button" class="card nw-pick" data-ns="games"><span><b>' + e(x ? '666, ' + g6(x.game) : t ? gn(t.game) : 'No team game') + '</b><small>' + e(x ? 'Partners swap every six holes' : t ? gLine(t.game) : 'Every man for himself') + '</small></span><i>Change</i></button>' + (t && S.fmt === 'own' || t && S.fmt === 'sha' ? '<div class="su-row2 su-over">' + opt('count:net', 'Count strokes', '', t.count !== 'stable') + opt('count:stable', 'Count Stableford', '', t.count === 'stable') + '</div>' : '') : '') +
        h('Strokes') + '<div class="su-row2">' + opt('hcp:net', 'Net', 'Handicaps count', S.hcp === 'net') + opt('hcp:gross', 'Gross', 'No strokes', S.hcp === 'gross') + '</div>' +
        ((S.fmt === 'sha' || (isMix() && segs().some(function (y) { return y.fmt === 'sha'; }))) && S.hcp === 'net' ? '<div class="su-allow"><span>Shamble handicap</span>' + step('sha', S.sha, 'of course hcp', 50, 100, 5, '', '%') + '</div>' : '') +
        '<div class="card su-ind"><span><b>Cursed putts</b><small>A 3-putt can become a 4- or 5-putt</small></span>' + sw('cursed', D().cursed && D().cursed.on, 'Cursed putts') + '</div>' +
        fine(S.fmt !== 'own' ? 'Not everybody’s own ball, so tonight doesn’t count toward handicaps.' : nH(S.nine) === 6 ? 'Under 9 holes, so tonight doesn’t count toward handicaps.' : 'Tonight counts toward handicaps.');
    },
    games: function () {
      var min = Math.min.apply(null, splits()[S.cut] || [0]), t = get('team'), x = get('six'), n = S.men.length, row = function (act, a, b, on, off) { return '<button type="button" class="card nw-pick' + (on ? ' on' : '') + '" data-ns="' + e(act) + '"' + (off ? ' disabled' : '') + ' aria-pressed="' + !!on + '"><span><b>' + e(a) + '</b><small>' + e(off || b) + '</small></span>' + (on ? '<i>✓</i>' : '') + '</button>'; };
      return (S.fmt === 'own' ? row('g:', 'No team game', 'Every man for himself', !t && !x) : '') + GAMES.map(function (g) { return row('g:' + g[0], g[1], gLine(g[0]), t && t.game === g[0], !splits().length ? 'Needs 3 or more players' : g[2] > min ? 'Needs ' + g[2] + ' on a team' : ''); }).join('') +
        (S.fmt === 'own' ? h('Partners swap every six holes') + (n !== 4 || S.nine !== '18' ? ['Min'] : PAIRG).map(function (g) { return row('g6:' + g, n !== 4 || S.nine !== '18' ? '666' : '666, ' + g6(g), gLine(g), x && x.game === g, n !== 4 ? 'Needs exactly 4 players' : S.nine !== '18' ? 'Needs 18 holes' : ''); }).join('') : '');
    },
    money: function () {
      var tot = 0; live().forEach(function (b) { tot += most(b); });
      return '<div class="nw-tot"><span>' + (!tot && live().length ? 'Every bet tonight' : 'Most any man can lose tonight') + '</span><b>' + (!tot && live().length ? 'Just for fun' : '$' + tot) + '</b></div>' + (get('six') && !why('six') ? betCard('six', true) : get('team') && !why('team') ? betCard('team', true) : '') + ['h2h', 'low', 'skins', 'wolf', 'lputt', 'hputt'].filter(function (k) { return (k !== 'skins' || D().nightSkins) && (k !== 'wolf' || D().nightWolf); }).map(function (k) { return betCard(k); }).join('');
    },
    pairs: function () {
      var L = [], b = lv('h2h'); for (var i = 0; i < S.pairs.length; i += 2) L.push(i);
      return swapHelp(S.pairs) + L.map(function (i) {
        var a = S.pairs[i], x = S.pairs[i + 1], dif = x ? ch0(x) - ch0(a) : 0, k = Math.abs(dif);
        return '<div class="card su-team"><div class="su-row2">' + name(a, 'sw:pairs:' + i, S.sel === i) + (x ? name(x, 'sw:pairs:' + (i + 1), S.sel === i + 1) : '<div class="su-pl gh"><b>\ud83d\udc7b Ghost</b></div>') + '</div>' +
          fine(!x ? 'On every hole the ghost gets the score of one of the other guys, drawn at random when you save. Both use their own strokes. ' + e(betsGhostSay(a, betsShare(b.amt, S.men.length - 1), S.men.length - 1, parts(b).length)) : S.hcp === 'gross' ? 'No strokes tonight' : b.way !== 'match' ? 'Both get their full strokes' : dif ? e(dif > 0 ? x : a) + ' gets ' + k + (k === 1 ? ' stroke' : ' strokes') + ', on the hardest holes' : 'No strokes') + '</div>';
      }).join('') + '<div class="su-row2"><button type="button" class="su-btn2" data-ns="close">Closest handicaps</button><button type="button" class="su-btn2" data-ns="mixup:pairs">Shuffle</button></div>' + est();
    },
    teams: function () {
      var sp = splits(), T = teamsOf(), i = -1;
      return swapHelp(S.teams) + (sp.length > 1 ? h('Team sizes') + '<div class="su-grid2">' + sp.map(function (a, k) { return opt('cut:' + k, splitName(a), '', S.cut === k); }).join('') + '</div>' : '') +
        T.map(function (t, k) { var g = t.indexOf(GH) >= 0, m = t.filter(function (p) { return p !== GH; }), s = m.reduce(function (a, p) { return a + ch0(p); }, 0); return '<div class="card su-team"><div class="su-th"><b>Team ' + (S.fmt === 'tri' ? e(t[0]) : k + 1) + '</b><span>' + (S.hcp === 'gross' ? '' : one() ? 'Team hcp ' + teamHc(m) : 'Hcp ' + s + (g ? ' + ghost' : '')) + '</span></div><div class="su-row' + (t.length === 3 ? 3 : 2) + '">' + t.map(function (p) { i++; return name(p, 'sw:teams:' + i, S.sel === i); }).join('') + '</div>' + (S.fmt === 'tri' ? fine(teeSay(t)) : '') + '</div>'; }).join('') + (S.fmt === 'tri' ? fine('In GSPro, type ' + J(T.map(function (t, k) { return 'Team' + (k + 1); })) + ' as the players, in this order.' + (T.some(function (t) { return t.length === 2; }) ? ' A team of two goes back and forth, and gets half its combined strokes.' : '')) : '') +
        '<div class="su-row2"><button type="button" class="su-btn2" data-ns="even">Even them out</button><button type="button" class="su-btn2" data-ns="mixup:teams">Shuffle</button></div>' +
        (ghOn() ? fine('\ud83d\udc7b The ghost is ' + (S.ghost === 'end' ? 'spun for after the round' : 'drawn when you save') + ', from the players who aren’t on his team.') : '') + est();
    },
    wolf: function () {
      var W = D().nightHoles && (S.nine === '18' || /^First/.test(S.nine)) && WHOLES[S.wolf.length], top = '';
      if (W) top = h('How many holes?') + '<div class="su-row3 su-over">' + W.concat(18).map(function (x) { var v = x === 18 ? '18' : 'First ' + x; return opt('nine:' + v, x + ' holes', x === 18 ? 'Uneven turns' : x / S.wolf.length + ' turns each', S.nine === v, S.nine !== v && (scoresIn() || !!lv('six'))); }).join('') + '</div>' +
        (lv('six') ? fine('666 needs all 18.') : S.nine !== '18' ? fine('Everybody is the wolf ' + nH(S.nine) / S.wolf.length + ' times. The night ends after hole ' + nH(S.nine) + ', and so do the other bets.') : '') + h('Who’s the wolf first?');
      var q = S.wolf, n = q.length, a = SPAN[S.nine][0], z = SPAN[S.nine][1], tot = z - a + 1, full = Math.floor(tot / n) * n, left = []; for (var k = a + full; k <= z; k++) left.push(k);
      return top + swapHelp(q) + '<div class="wfo">' + q.map(function (p, i) { var hs = []; for (var h0 = a + i; h0 < a + full; h0 += n) hs.push(h0); return '<button type="button" class="su-pl' + (S.sel === i ? ' on' : '') + '" data-ns="sw:wolf:' + i + '" aria-pressed="' + (S.sel === i) + '"><i>' + (i + 1) + '</i><b>' + e(p) + '</b><span>Holes ' + hs.join(', ') + '</span></button>'; }).join('') + '</div>' +
        (left.length ? '<div class="nw-note">' + (left.length > 1 ? 'Holes ' : 'Hole ') + J(left.map(String)) + ': whoever is in last place is the wolf.</div>' : '') + '<button type="button" class="su-btn2" data-ns="mixup:wolf">Shuffle</button>' +
        h('Points on each hole') + '<div class="card su-rev">' + [['Wolf and partner win', '2 each'], ['The other side wins', '3 each'], ['Wolf wins alone', '4'], ['Wolf loses alone', '1 each for the rest'], ['Tied hole', 'No points']].map(function (r) { return '<div><span>' + r[0] + '</span><b>' + r[1] + '</b></div>'; }).join('') + '</div>' + fine('The best net ball on each side counts. In GSPro, turn off Play out hole and make ' + e(q[0]) + ' the first player, so he tees off first on the ' + (a === 1 ? '1st.' : a + 'th.'));
    },
    six: function () {
      var q = S.six; return fine('Everybody partners everybody once.') + swapHelp(S.six) + '<div class="su-row2">' + q.map(function (p, i) { return name(p, 'sw:six:' + i, S.sel === i); }).join('') + '</div><div class="card su-rev">' + [[0, 1, 2, 3, '1 to 6'], [0, 2, 1, 3, '7 to 12'], [0, 3, 1, 2, '13 to 18']].map(function (x) { return '<div><span>' + x[4] + '</span><b>' + e(q[x[0]] + ' and ' + q[x[1]] + ' v ' + q[x[2]] + ' and ' + q[x[3]]) + '</b></div>'; }).join('') + '</div><button type="button" class="su-btn2" data-ns="mixup:six">Shuffle</button>';
    }
  };
  function teamHc(m) { var v = m.map(ch0).sort(function (a, b) { return a - b; }), A = { 2: [0.35, 0.15], 3: [0.3, 0.2, 0.1], 4: [0.25, 0.2, 0.15, 0.1] }[v.length] || [1], t = 0; v.forEach(function (x, i) { t += x * (S.fmt === 'alt' || S.fmt === 'tri' ? 1 / v.length : A[i]); }); return Math.round(Math.round(t * 1000) / 1000); }
  var HEAD = { who: 'Who’s playing?', game: 'What are you playing?', games: 'Pick the team game', money: 'What’s it for?', pairs: 'Who plays whom?', teams: 'Who’s on which team?', six: 'Who starts with whom?', wolf: 'Set up Wolf' }, TAB = { who: 'Who', game: 'Game', money: 'Money', pairs: 'Matches', teams: 'Teams', six: 'Partners', wolf: 'Wolf' };

  window.nightPage = {
    start: start,
    html: function (busy, note, err) {
      if (!S) start(); var P = pages(), pg = S.page === 'games' ? 'game' : S.page, i = P.indexOf(pg); if (i < 0) { S.page = pg = P[Math.min(P.length - 1, 2)]; i = P.indexOf(pg); }
      var ed = S.edit && S.edit === sig(), nx = P[i + 1], few = S.men.length < 2, sub2 = S.page === 'games';
      return '<div class="nw"><div class="nw-steps" role="group" aria-label="Steps">' + P.map(function (x, k) { return '<button type="button" data-ns="to:' + x + '" class="' + (k === i ? 'on' : k < i ? 'was' : '') + '"' + (k === i ? ' aria-current="step"' : '') + (few && k ? ' disabled' : '') + '><i></i>' + TAB[x] + '</button>'; }).join('') + '</div><div class="su-head"><b>' + HEAD[S.page] + '</b><span>' + (i + 1) + ' of ' + P.length + '</span></div><div class="su-body">' + V[S.page]() + '</div>' + (note ? '<div class="hio-msg' + (err ? ' err' : '') + '">' + e(note) + '</div>' : '') +
        '<div class="su-nav"><button type="button" class="su-btn2" data-ns="back">' + (!i && !sub2 ? 'Cancel' : 'Back') + '</button><button type="button" class="en-save" data-ns="' + (sub2 ? 'to:game' : ed ? 'save' : nx ? 'to:' + nx : 'save') + '"' + (few || busy ? ' disabled' : '') + '>' + (sub2 ? 'Done' : busy ? 'Saving…' : few ? 'Pick at least 2' : ed ? 'Save the change' : nx ? 'Next: ' + TAB[nx].toLowerCase() : 'Save tonight') + '</button></div></div>';
    },
    // The saved night, a card for each step with its own Edit. strokes, bets: worded by setup.js.
    summary: function (c, x) {
      var d = D(), B = function (t) { return '<b>' + t + '</b>'; }, six = c.sides === 'six', g = six ? '666, ' + g6(c.game) : c.game && (c.fmt === 'own' || c.fmt === 'sha') ? gn(c.game) + (c.count === 'stable' ? ', Stableford' : '') : '', P = c.pots || {}, m = [], gh = c.ghost, men = c.men || (d.cards || []).map(function (y) { return y.name; });
      var row = function (l, p, t) { return '<div class="card nw-row"><span><small>' + l + '</small>' + t + '</span><button type="button" class="su-link" data-su="edit:' + p + '" aria-label="Edit ' + l.toLowerCase() + '">Edit</button></div>'; };
      var amt = function (k, l) { if (!P[k] && !(window.betsFun && betsFun(c, k))) return; var n = window.betsCount ? betsCount(c, k) : 1, o = (c.over || {})[k]; l = P[k] ? l : l.charAt(0).toUpperCase() + l.slice(1); m.push(B((P[k] ? (n > 1 ? n + ' × ' : '') + '$' + P[k] + ' ' : '') + e(l) + (o && o !== 'all' ? ', ' + overName(o).toLowerCase() : '') + (P[k] ? '' : ', just for fun'))); };
      amt('team', g || x.name); if (c.h2h) { var hn = window.betsSpans ? betsSpans(c.h2h.over, true).length : 1; m.push(B((c.h2h.amt ? (hn > 1 ? hn + ' × ' : '') + '$' + c.h2h.amt + ' head-to-head, ' : 'Head-to-head, just for fun, ') + (c.h2h.way === 'match' ? 'match play' : 'Stableford') + (c.h2h.who === 'all' ? ', everyone v everyone' : '') + (c.h2h.over !== 'all' ? ', ' + overName(c.h2h.over).toLowerCase() : ''))); }
      amt('low', 'low net'); amt('skins', 'skins'); if (P.skins) m.push('<small>Leftover skins: ' + (c.skinLeft === 'back' ? 'money back to everybody' : 'shared by the skin winners') + '</small>'); amt('wolf', 'wolf'); amt('lputt', 'low putts'); amt('hputt', 'high putts');
      return row('Who', 'who', B(men.length + ' playing') + B(e(men.join(', '))) + (gh ? B('\ud83d\udc7b ' + (gh.name ? e(gh.name) + '’s round counts twice, for Team ' + (gh.team + 1) : 'Ghost for Team ' + (gh.team + 1) + ', spun after the round')) : '')) +
        row('Game', 'game', B((x.holes || '18 holes') + ', ' + e(x.name)) + (g ? B(e(g)) : '') + (c.mix ? c.mix.segs.map(function (y) { return B('Holes ' + y.from + ' to ' + y.to + ': ' + e(FMT[y.fmt][0].toLowerCase() + (y.fmt === 'sha' || y.fmt === 'own' ? ', ' + gn(y.game).toLowerCase() : '')) + ', ' + (y.game === LBT && y.fmt !== 'alt' && y.fmt !== 'scr' ? 2 : y.w) + ((y.game === LBT && y.fmt !== 'alt' && y.fmt !== 'scr') || y.w > 1 ? ' points' : ' point')); }).join('') : '') + '<small>' + e(x.strokes) + (d.cursed && d.cursed.on ? '. Cursed putts are on' : '') + '</small>') +
        row('Money', 'money', m.join('') || B('No bets')) +
        (c.wolf ? row('Wolf', 'wolf', B(e(c.wolf[0]) + ' is the wolf first') + B('Then ' + e(J(c.wolf.slice(1))))) : '') +
        (c.h2h && c.h2h.who !== 'all' ? row('Matches', 'pairs', (c.h2h.pairs || []).map(function (p) { return B(e(p[0]) + ' v ' + e(p[1])); }).join('') + (c.h2h.odd ? B(e(c.h2h.odd) + ' v the ghost') : '')) : '') +
        ((c.teams || []).length ? row('Teams', 'teams', c.teams.map(function (t, i) { return B((i + 1) + '. ' + e(t.map(function (p) { return p === GH ? '\ud83d\udc7b ' + (gh && gh.name || 'Ghost') : p; }).join(', '))); }).join('')) : '') + (six && c.six ? row('666 partners', 'six', [[0, 1, 2, 3, '1 to 6'], [0, 2, 1, 3, '7 to 12'], [0, 3, 1, 2, '13 to 18']].map(function (y) { return B(y[4] + ': ' + e(c.six[y[0]] + ' and ' + c.six[y[1]] + ' v ' + c.six[y[2]] + ' and ' + c.six[y[3]])); }).join('')) : '');
    },
    // Straight to one step from the saved summary, with Save right there.
    edit: function (p) { start(); S.page = p; S.edit = sig(); },
    // Handles a tap. Returns 'cancel' (leave), 'save' (nightPage.payload() is ready), 'top' (a new page: scroll up) or ''.
    tap: function (a) {
      var p = a.split(':'), k = p[0], v = p.slice(1).join(':'), E;
      if (k === 'back') { if (S.page === 'games') { S.page = 'game'; return 'top'; } if (S.page === 'who' || S.edit) return 'cancel'; var P = pages(); S.page = P[P.indexOf(S.page) - 1]; S.sel = null; return 'top'; }
      if (k === 'to') { S.page = v; S.sel = null; S.ask = ''; if (v !== 'game') S.edit = ''; return 'top'; }
      if (k === 'games') { S.page = 'games'; return 'top'; }
      if (k === 'unsel') { S.sel = null; return ''; }
      if (k === 'save') return 'save';
      if (k === 'man') { var i = S.men.indexOf(v); if (i >= 0) S.men.splice(i, 1); else if (S.men.length < 12) S.men.push(v); S.pre = ''; fix(); }
      else if (k === 'guest') S.addG = !S.addG; else if (k === 'guestno') S.addG = false; else if (k === 'anyg') S.anyG = true;
      else if (k === 'pre') { if (S.bets.length && !S.pre) S.ask = v; else preset(v); }
      else if (k === 'askno') S.ask = ''; else if (k === 'askyes') preset(S.ask);
      else if (k === 'g') { S.pre = ''; S.bets = S.bets.filter(function (b) { return b.k !== 'six' && (v || b.k !== 'team'); }); if (v) { var tg = get('team'); if (tg) tg.game = v; else S.bets.unshift(bet('team', { game: v })); } fix(); S.page = 'game'; return 'top'; }
      else if (k === 'g6') { S.pre = ''; S.bets = S.bets.filter(function (b) { return b.k !== 'six' && b.k !== 'team'; }); S.bets.unshift(bet('six', { game: v })); fix(); S.page = 'game'; return 'top'; }
      else if (k === 'sw1') { S.pre = ''; if (get(v)) S.bets = S.bets.filter(function (b) { return b.k !== v; }); else S.bets.push(bet(v)); S.open = ''; fix(); }
      else if (k === 'open') S.open = S.open === v ? '' : v;
      else if (k === 'nine') { S.nine = v; fix(); }
      else if (k === 'fmt') { S.fmt = v; S.cut = 0; S.pre = ''; fix(); }
      else if (k === 'hcp') S.hcp = v;
      else if (k === 'sha') S.sha = Math.max(50, Math.min(100, S.sha + Number(v)));
      else if (k === 'gh') { S.ghost = v; if (v !== 'no' && !get('team') && !get('six')) S.bets.unshift(bet('team')); fix(); }
      else if (k === 'way') get('h2h').way = v; else if (k === 'wh') get('h2h').who = v; else if (k === 'over') get(p[1]).over = p[2]; else if (k === 'pay') get('team').pay = v; else if (k === 'count') get('team').count = v; else if (k === 'tb') get('team').tie = v;
      else if (k === 'amt') { var ab = get(p[1]); ab.amt = Math.max(0, Math.min(50, ab.amt + Number(p[2]))); }
      else if (k === 'skl') get('skins').left = v;
      else if (k === 'halves') { S.halves = v === '1'; var d = ASS(); S.segs = S.halves ? [d[1], d[2], d[2]] : d; }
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
    pick: function (id, v) { if (/^mix/.test(id)) S.segs[Number(id.slice(3))].game = v; },
    payload: payload,
    saved: function (cfg) { var c = JSON.parse(JSON.stringify(cfg)); c.sum = S.bets.map(function (b) { return (b.k === 'team' ? teamName()[0] : KB[b.k][0]); }).slice(0, 3).join(', ') || FMT[S.fmt][0]; ls('roostNightLast', JSON.stringify(c)); S = null; }
  };
})();
