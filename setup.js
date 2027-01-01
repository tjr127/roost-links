/*
 * Night setup (Dec 4, 2026): Admin > Night setup. Step-by-step setup of a casual night, starting from who's playing
 * (design: project doc casual-night-setup.md; mockup "Night setup, step by step").
 * Saves with POST { action: 'night', op: 'save' } (apps-script/night-setup.gs). The saved setup comes back on the
 * board feed as data.night and drives the money on the Tonight card and the team tiebreak.
 * Options marked SOON are designed but not built yet: they show greyed out with "Coming soon".
 */
(function () {
  // Dec 4: Scramble and Alt Shot both play one ball per team (every partner's row holds the team's score).
  function oneBallFmt(f) { return f === 'scr' || f === 'alt' || f === 'tri'; }
  var SOON = { skins: 1, stab: 1, wolf: 1, h2h: 1, seg: 1 };
  var FMT = { own: 'Own ball', scr: 'Scramble', sha: 'Shamble', alt: 'Alt Shot', tri: 'Triples', ass: 'ASS', mix: 'Mix it up' };
  var FDESC = { own: 'Everyone plays his own ball', scr: 'Everyone hits, team plays the best shot', sha: 'Best drive, then own ball in', alt: 'Partners take turns, one ball', ass: 'Alt shot, scramble, then shamble: points a hole' };
  var GAMES = [['Min', 1], ['Max', 1], ['Sum', 1], ['Avg', 1], ['Vegas', 2], ['Reverse Vegas', 2], ['3 Man Vegas', 3], ['Alt-Min-Max', 1], ['Min-Max', 1], ['Vegas Bird Flip', 2], ['Daytona', 2], ['Money Ball', 2], ['Team Skins - Best Ball', 1], ['Team Skins - Combined Score', 1], ['Low Ball/Low Total', 2]];
  // Dec 5 (Ty): Six-six-six team games (teams of 2, worked out in six.js)
  var SIXG = ['Min', 'Max', 'Sum', 'Vegas', 'Reverse Vegas', 'Alt-Min-Max', 'Min-Max', 'Daytona'];
  var SIXP = [[[0, 1], [2, 3]], [[0, 2], [1, 3]], [[0, 3], [1, 2]]];
  var TOP = ['Min', 'Vegas', 'Daytona', 'Money Ball', 'Team Skins - Best Ball', 'Low Ball/Low Total'];
  // Dec 4 (Ty): the sheet's game 'Min' is shown as 'Best ball' everywhere in the app.
  var GNAME = { 'Min': 'Best ball' };
  function gn(g) { return GNAME[g] || g; }
  var GNOTE = { 'Min': 'Lowest score counts', 'Max': 'Worst ball', 'Sum': 'Everyone counts', 'Avg': 'Team average' };
  // Dec 4 (Ty): what each team game and tiebreak means, shown under the one that's picked. [how it works, example, who wins]
  var GINFO = {
    'Min': ['On each hole only the lowest score on the team counts.', 'A 4 and a 6 make 4.', 'Lowest total wins.'],
    'Max': ['On each hole only the highest score on the team counts. Nobody can hide.', 'A 4 and a 6 make 6.', 'Lowest total wins.'],
    'Sum': ['Every player\u2019s score is added together on each hole.', 'A 4 and a 6 make 10.', 'Lowest total wins.'],
    'Avg': ['The team\u2019s average score on each hole. Fair when teams are different sizes.', 'A 4 and a 6 make 5.', 'Lowest total wins.'],
    'Vegas': ['The team\u2019s low and high scores go side by side as one number, low first.', 'A 4 and a 6 make 46.', 'Lowest total wins.'],
    'Reverse Vegas': ['The team\u2019s low and high scores go side by side as one number, high first.', 'A 4 and a 6 make 64.', 'Lowest total wins.'],
    '3 Man Vegas': ['Lowest, middle and highest scores side by side.', 'A 4, 5 and 6 make 456.', 'Lowest total wins.'],
    'Alt-Min-Max': ['The low score counts on even holes, the high score on odd holes.', 'A 4 and a 6: 4 on hole 2, 6 on hole 3.', 'Lowest total wins.'],
    'Min-Max': ['The high score counts on even holes, the low score on odd holes.', 'A 4 and a 6: 6 on hole 2, 4 on hole 3.', 'Lowest total wins.'],
    'Vegas Bird Flip': ['Low and high scores side by side as one number, low first. When everyone on a team makes a net birdie, every other team\u2019s number flips to high first on that hole.', 'Your 4 and 6 turn from 46 into 64.', 'Lowest total wins.'],
    'Daytona': ['Low and high scores side by side as one number. Low goes first only if someone on the team made net par or better; otherwise high goes first.', 'A 5 and a 6 make 56 with a net par, 65 without.', 'Lowest total wins.'],
    'Money Ball': ['One player has the money ball each hole, taking turns in team order. His score counts double, plus the best of the rest.', 'Money ball 5, partner 4: 5 + 5 + 4 = 14.', 'Lowest total wins.'],
    'Team Skins - Best Ball': ['Each team\u2019s best ball against every other team. Win the hole outright to take the skin; a tied hole carries over.', 'Two tied holes, then a win, is worth 3 skins.', 'Most skins wins.'],
    'Team Skins - Combined Score': ['Everyone\u2019s scores added up against every other team. Win the hole outright to take the skin; a tied hole carries over.', 'One blow-up hole can lose the skin.', 'Most skins wins.'],
    'Low Ball/Low Total': ['Two points a hole: one for the best single score, one for the best team total. Teams that tie split the point.', 'Best ball but worse total: 1 point each.', 'Most points wins.']
  };
  var TBINFO = {
    putts: ['Low team putts', 'Fewest putts over the whole round wins.', { scr: 'In a scramble that\u2019s the putts on the ball that counted.', alt: 'In alt shot that\u2019s the pair\u2019s putts on their one ball.', own: 'Everyone\u2019s putts on the team are added up.', ass: 'In ASS that\u2019s the pair\u2019s putts on its one ball on holes 1\u201312, then both partners\u2019 putts on 13\u201318.' }],
    net: ['Low team net', 'Everyone\u2019s net score on the team is added up. Lowest wins.'],
    split: ['Split the pot', 'Still tied after that: the tied teams share the pot.'],
    card: ['Card-off', 'Compare the back nine, then the last six, the last three, then the last hole.'],
    playoff: ['Playoff hole', 'The tied teams play one more hole. Keep going until somebody wins one.'],
    ctp: ['CTP shootout', 'One shot each at a par 3. Closest to the pin wins it for his team.'],
    coin: ['Coin flip', 'The app flips a coin on the TV.'],
    wheel: ['Spin the wheel', 'The tied teams go on the wheel on the TV and it picks the winner.']
  };
  window.setupInfo = GINFO;
  function info(title, d, eg, win, side) {
    return '<div class="su-info' + (side ? ' ' + side : '') + '" role="note"><b>' + e(title) + '</b><p>' + d + '</p>' + (eg ? '<div class="su-eg"><span>Example</span>' + eg + '</div>' : '') + (win ? '<div class="su-win">' + e(win) + '</div>' : '') + '</div>';
  }
  var SPLITS = {
    own: { 3: [[2, 1]], 4: [[2, 2]], 5: [[3, 2]] },
    alt: { 4: [[2, 2]], 6: [[2, 2, 2]], 8: [[2, 2, 2, 2]] },
    team: { 4: [[2, 2]], 5: [[3, 2]], 6: [[2, 2, 2], [3, 3]], 7: [[4, 3]], 8: [[4, 4], [2, 2, 2, 2]] }
  };
  var NLINE = { 2: 'Own ball only: low net.', 3: 'Own ball, with or without a team game.', 4: 'All formats and games available.', 5: 'Own ball, Scramble or Shamble. No Alt Shot.', 6: 'Team formats only.', 7: 'Scramble or Shamble only.', 8: 'Team formats only.' };
  // Scramble team handicap (USGA): share of each man's course handicap, low man first.
  var SCRA = { 1: [1], 2: [0.35, 0.15], 3: [0.30, 0.20, 0.10], 4: [0.25, 0.20, 0.15, 0.10] };
  function rnd(x) { x = Math.round(x * 1000) / 1000; return x < 0 ? -Math.round(-x) : Math.round(x); }
  var TBN = { putts: 'Low team putts', net: 'Low team net', split: 'Split the pot' };
  // Dec 23 (Ty): the one-page setup (night.js) takes over once the server knows its bets: the board feed says nightH2h (night-h2h.gs).
  function newPage() { return !!(window.nightPage && D().nightH2h === true); }
  var S = null, busy = false, note = '', noteErr = false, view = 'home';
  // Dec 4 (Ty): the ghost player fills an odd group. It counts as a player for team sizes; when the setup is saved the
  // server draws one real player from the other teams, and his round counts for the ghost's team too (ghost-player.md).
  var GH = 'Ghost';

  function e(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function D() { return window.data || {}; }
  function user() { return window.RL && RL.user && RL.user(); }
  function num(v) { return v === '' || v === null || v === undefined || isNaN(Number(v)) ? null : Number(v); }
  function roster() { var en = D().entry; return (en && en.players ? en.players : []).map(function (p) { return { name: p.name, guest: !!p.guest }; }); }
  function scoresIn() { return (D().cards || []).some(function (c) { return (c.holes || []).some(function (h) { return String(h.g) !== ''; }); }); }
  // Dec 19: the feed's course handicaps are for the holes on Tonight now. Picking other holes here scales them (an estimate;
  // the sheet works out the real ones on save).
  function holesOf(n) { var f = /^First (\d+)$/.exec(n); return f ? Number(f[1]) : n === '18' ? 18 : isSixHole(n) ? 6 : 9; }
  function holeScale() { var was = String((D().handicaps || {}).nine || ''); return !S || !was || was === S.nine ? 1 : holesOf(S.nine) / holesOf(was); }
  function chOf(p) {
    var hp = ((D().handicaps || {}).players || []).filter(function (x) { return x.name === p; })[0];
    if (hp && num(hp.ch) !== null) return Math.round(num(hp.ch) * holeScale());
    return null;
  }

  // Dec 4 (Ty), built Dec 19: quick six-hole rounds. They never count toward handicaps (the sheet needs 9 holes).
  // The server has to know the sixes first (it would quietly keep the old holes), so they stay "Coming soon" until
  // the board feed says sixHoles: true.
  var SIXES = [['Front 6', '1\u20136'], ['Middle 6', '7\u201312'], ['Back 6', '13\u201318']];
  var NINES = ['Front', 'Back', '18'].concat(SIXES.map(function (x) { return x[0]; }));
  function sixReady() { return D().sixHoles === true; }
  function fresh() {
    var d = D(), cfg = d.night || null, sel = {};
    (d.cards || []).forEach(function (c) { sel[c.name] = 1; });
    var nine = String((d.handicaps || {}).nine || '18');
    S = {
      step: 0, sel: sel, nine: NINES.indexOf(nine) >= 0 ? nine : '18',
      fmt: cfg ? cfg.fmt : 'own', hcp: cfg ? cfg.hcp : 'net',
      allow: { own: 100, sha: 85, scr: 100, alt: 50, ass: 85 },   // ass = its shamble %
      sides: cfg ? cfg.sides : 'fixed', split: 0, game: cfg && cfg.game ? cfg.game : 'Min', more: false,
      count: cfg ? cfg.count : 'net',
      low: cfg ? cfg.pots.low > 0 : true,
      amt: { team: cfg && cfg.pots.team ? cfg.pots.team : 5, low: cfg && cfg.pots.low ? cfg.pots.low : 5, lputt: cfg && cfg.pots.lputt ? cfg.pots.lputt : 1, hputt: cfg && cfg.pots.hputt ? cfg.pots.hputt : 1 },
      lputt: !!(cfg && cfg.pots.lputt > 0), hputt: !!(cfg && cfg.pots.hputt > 0),
      ghost: !!(cfg && (cfg.teams || []).some(function (t) { return t.indexOf(GH) >= 0; })),
      ghostWhen: cfg && cfg.ghost && cfg.ghost.when === 'end' ? 'end' : 'start',
      tie: cfg ? cfg.tie.team : 'tb', tb: cfg ? cfg.tb.filter(function (x) { return x !== 'split'; }) : ['putts'],
      asg: null, order: cfg && cfg.six ? cfg.six.slice() : null
    };
    if (cfg && cfg.hcp !== 'gross' && cfg.allow !== undefined && cfg.fmt !== 'ass') S.allow[S.fmt] = Math.round(cfg.allow * 100);
    if (cfg && cfg.fmt === 'ass' && cfg.sha) S.allow.ass = Math.round(cfg.sha * 100);
    if (cfg && cfg.teams && cfg.teams.length) { S.asg = {}; cfg.teams.forEach(function (tm, t) { tm.forEach(function (p) { S.asg[p] = t; }); }); }
  }

  // ---- everything the screens need, worked out from the picks ----
  function calc() {
    var real = roster().map(function (p) { return p.name; }).filter(function (p) { return S.sel[p]; });
    var names = real.concat(S.ghost ? [GH] : []);
    var n = names.length, realN = real.length;
    var fmtCheck = {
      own: realN <= 5 ? '' : '5 players max (takes too long)',
      scr: SOON.scr ? 'Coming soon' : S.ghost ? 'Not with a ghost' : n >= 4 ? '' : 'Needs 4 or more',
      sha: n >= 4 ? '' : 'Needs 4 or more',
      alt: SOON.alt ? 'Coming soon' : S.ghost ? 'Not with a ghost' : n < 4 ? 'Needs 4 or more' : n % 2 ? 'Even numbers only' : '',
      // Dec 5 (Ty): ASS = fixed pairs, 4, 6 or 8 players, 18 holes, no ghost (ass.js)
      ass: S.ghost ? 'Not with a ghost' : [4, 6, 8].indexOf(realN) < 0 ? '4, 6 or 8 players' : S.nine !== '18' ? 'Needs 18 holes' : ''
    };
    var fmt = S.fmt;
    if (fmtCheck[fmt]) fmt = ['own', 'sha', 'scr', 'alt', 'ass'].filter(function (f) { return !fmtCheck[f]; })[0] || 'own';
    var own = fmt === 'own';
    var sideCheck = { none: S.ghost ? 'Not with a ghost' : '', fixed: n >= 3 ? '' : 'Needs 3 or more',
      six: S.ghost ? 'Not with a ghost' : realN !== 4 ? 'Needs exactly 4 players' : S.nine !== '18' ? 'Needs 18 holes' : 'Partners swap every 6 holes' };
    if (sideCheck.six === 'Partners swap every 6 holes') sideCheck.six = '';
    var sides = own ? S.sides : 'fixed';
    if (own && sideCheck[sides]) sides = sideCheck.none ? 'fixed' : 'none';
    var six = sides === 'six';
    var splitList = sides === 'none' ? [] : six ? [[2, 2]] : ((own ? SPLITS.own : fmt === 'alt' || fmt === 'ass' ? SPLITS.alt : SPLITS.team)[n] || []);
    var splitIdx = Math.min(S.split, Math.max(0, splitList.length - 1));
    var split = splitList[splitIdx] || [];
    if (sides !== 'none' && !split.length) sides = own ? 'none' : sides;
    var minTeam = split.length ? Math.min.apply(null, split) : 0;
    var needsScore = sides !== 'none' && (own || fmt === 'sha');
    var minOf = function (g) { return GAMES.filter(function (x) { return x[0] === g; })[0][1]; };
    var game = S.game;
    if (needsScore && minOf(game) > minTeam) game = GAMES.filter(function (x) { return x[1] <= minTeam; })[0][0];
    if (six && SIXG.indexOf(game) < 0) game = 'Min';
    // Six-six-six: the order of the four players sets who partners whom in each six (six.js)
    var order = six ? ((S.order && S.order.length === 4 && S.order.every(function (x) { return real.indexOf(x) >= 0; })) ? S.order.slice() : real.slice()) : null;
    var auto = '';
    if (/vegas/i.test(game) || game === 'Daytona') auto = 'Lowest number wins';
    else if (/^Team Skins/.test(game)) auto = 'Most skins wins';
    else if (game === 'Low Ball/Low Total') auto = 'Most points wins';
    var stable = S.count === 'stable' && needsScore && !six, gross = S.hcp === 'gross';
    var word = stable ? 'Stableford' : gross ? 'gross' : 'net';
    var won = auto || (stable ? 'Most points wins' : 'Lowest total wins');
    var allow = gross ? 0 : S.allow[fmt];
    var steps = [['players', 'Who’s playing?'], ['format', 'How are you playing?'], ['teams', own ? 'Team game' : 'Teams']];
    if (own) steps.push(['indiv', 'Individual games']);
    steps.push(['money', 'Money and ties'], ['review', 'Tonight’s games']);
    if (sides !== 'none') steps.push(['lineup', 'Who’s with whom']);
    var low = own && S.low;
    return { names: names, real: real, realN: realN, n: n, fmtCheck: fmtCheck, fmt: fmt, own: own, sideCheck: sideCheck, sides: sides, splitList: splitList, splitIdx: splitIdx,
      split: split, minTeam: minTeam, needsScore: needsScore, minOf: minOf, game: game, auto: auto, word: word, won: won, allow: allow, gross: gross,
      steps: steps, step: Math.min(S.step, steps.length - 1), low: low, six: six, order: order };
  }
  function splitName(sp) { return sp.length === 2 ? sp.join(' v ') : sp.length + ' teams of ' + sp[0]; }
  function play(p, c) {
    if (p === GH) {   // the ghost's strokes aren't known until the draw: use the field's average to balance teams
      var v = c.real.map(function (x) { return play(x, c); }).filter(function (x) { return x !== null; }), t = 0;
      v.forEach(function (x) { t += x; }); return v.length ? Math.round(t / v.length) : 0;
    }
    var ch = chOf(p); return ch === null ? null : Math.round(ch * c.allow / 100);
  }
  function teamHc(ps, c) {
    var t = 0;
    if (oneBallFmt(c.fmt) || c.fmt === 'ass') {
      if (c.gross) return 0;
      if (c.fmt === 'tri') { ps.forEach(function (p) { t += chOf(p) || 0; }); return rnd(t / Math.max(1, ps.length)); }   // a third of the three added up, half for a two
      if (c.fmt === 'alt' || c.fmt === 'ass') { ps.forEach(function (p) { t += (c.fmt === 'ass' ? cardCh(p) : chOf(p)) || 0; }); return rnd(t * 0.5); }   // USGA: 50% of the pair's combined
      var v = ps.map(function (p) { return chOf(p) || 0; }).sort(function (a, b) { return a - b; }), al = SCRA[v.length] || [];
      v.forEach(function (x, i) { t += x * (al[i] || 0); });
      return rnd(t);
    }
    ps.forEach(function (p) { t += play(p, c) || 0; }); return t;
  }
  // Dec 5: ASS lineup header: the pair's alt shot and scramble handicaps and each man's shamble strokes (18-hole numbers).
  // ASS plays off the scorecard's course handicap (Tonight column D), same as ass.js.
  function cardCh(p) { var c = (D().cards || []).filter(function (x) { return x.name === p; })[0]; return c && num(c.hcp) !== null ? Math.round(num(c.hcp) * holeScale()) : chOf(p); }
  function assHcLine(ps) {
    if (ps.length !== 2) return '';
    var a = cardCh(ps[0]) || 0, b = cardCh(ps[1]) || 0, lo = Math.min(a, b), hi = Math.max(a, b);
    return 'Alt ' + rnd((a + b) * 0.5) + ' \u00b7 Scr ' + rnd(lo * 0.35 + hi * 0.15) + ' \u00b7 Sha ' + ps.map(function (p) { return rnd((cardCh(p) || 0) * S.allow.ass / 100); }).join('/');
  }
  function fits(a, c) { var want = c.split.slice().sort().join(','); return c.split.map(function (sz, t) { return c.names.filter(function (x) { return a[x] === t; }).length; }).sort().join(',') === want; }
  function bestAsg(c) {
    var nT = c.split.length, best = null, gap = 1e9, total = Math.pow(nT, c.n);
    for (var m = 0; m < total; m++) {
      var a = {}, k = m;
      c.names.forEach(function (x) { a[x] = k % nT; k = Math.floor(k / nT); });
      if (!fits(a, c)) continue;
      var v = c.split.map(function (sz, t) { return teamHc(c.names.filter(function (x) { return a[x] === t; }), c); });
      var g = Math.max.apply(null, v) - Math.min.apply(null, v);
      if (g < gap) { gap = g; best = a; }
    }
    return best;
  }
  function asgOf(c) {
    var ok = S.asg && c.names.every(function (x) { return S.asg[x] !== undefined && S.asg[x] < c.split.length; }) && Object.keys(S.asg).length === c.n;
    return ok ? S.asg : bestAsg(c);
  }

  // ---- small pieces ----
  function opt(act, label, sub, on, off, extra) {
    return '<button type="button" class="su-opt' + (off ? ' off' : on ? ' on' : '') + (extra || '') + '" data-su="' + e(act) + '"' + (off ? ' disabled' : '') + ' aria-pressed="' + !!(on && !off) + '">' +
      '<b>' + e(label) + '</b>' + (sub ? '<small>' + e(sub) + '</small>' : '') + (on && !off ? '<i class="su-tick" aria-hidden="true">✓</i>' : '') + '</button>';
  }
  function pill(act, label, on, off) { return '<button type="button" class="su-pill' + (off ? ' off' : on ? ' on' : '') + '" data-su="' + e(act) + '"' + (off ? ' disabled' : '') + ' aria-pressed="' + !!on + '">' + (on ? '<i aria-hidden="true">✓</i>' : '') + e(label) + '</button>'; }
  function h(t) { return '<div class="su-h">' + e(t) + '</div>'; }
  function stepper(id, v, unit) {
    return '<div class="su-step"><button type="button" data-su="amt:' + id + ':-1" aria-label="Lower"' + (v <= 1 ? ' disabled' : '') + '>−</button><span><b>$' + v + '</b><small>' + e(unit) + '</small></span><button type="button" data-su="amt:' + id + ':1" aria-label="Raise">+</button></div>';
  }
  function sw(act, on, label, off) { return '<button type="button" class="bbb-sw' + (on ? ' on' : '') + '" role="switch" aria-checked="' + !!on + '" aria-label="' + e(label) + '" data-su="' + e(act) + '"' + (off ? ' disabled' : '') + '><span></span></button>'; }

  // ---- screens ----
  function scrPlayers(c) {
    var locked = scoresIn();
    var ro = roster();
    return '<div class="su-big"><b>' + c.n + '</b><span>' + e(c.n < 2 ? 'Pick at least 2 players.' : c.n > 8 ? '8 players at most.' : NLINE[c.n]) + '</span></div>' +
      (locked ? '<div class="su-warn">Scores are already in for tonight, so the players and holes can’t change here.</div>' : '') +
      '<div class="su-chips">' + ro.map(function (p) { return pill('sel:' + p.name, p.name + (p.guest ? ' (guest)' : ''), !!S.sel[p.name], locked || (!S.sel[p.name] && c.n >= 8)); }).join('') + '</div>' +
      '<div class="su-fine">A new guest has to be on the Players tab first.</div>' +
      h('Ghost player') + '<div class="su-chips">' + pill('ghost', '\ud83d\udc7b Ghost player', !!S.ghost, !S.ghost && c.n >= 8) + '</div>' +
      (S.ghost ? '<div class="su-row2">' + opt('gwhen:start', 'Drawn at the start', 'Picked when you save', S.ghostWhen !== 'end') + opt('gwhen:end', 'Spun for at the end', 'Wheel on the TV after the round', S.ghostWhen === 'end') + '</div>' : '') +
      '<div class="su-fine">Fills an empty spot so an odd group can play teams (own ball or Shamble). When you save, one player from the other teams is drawn as the ghost: his round counts for his own team and for the ghost\u2019s team. The ghost doesn\u2019t pay in; if his team wins, the drawn player gets the ghost\u2019s share.</div>' +
      h('Holes') + '<div class="su-row3">' + [['18', '18 holes'], ['Front', 'Front 9'], ['Back', 'Back 9']].map(function (o) { return opt('nine:' + o[0], o[1], '', S.nine === o[0], locked && S.nine !== o[0]); }).join('') + '</div>' +
      '<div class="su-row3 su-six">' + SIXES.map(function (o) { return opt('nine:' + o[0], o[0], sixReady() ? o[1] : 'Coming soon', S.nine === o[0], !sixReady() || (locked && S.nine !== o[0])); }).join('') + '</div>' +
      (isSixHole(S.nine) ? '<div class="su-fine">A quick six. It doesn\u2019t count toward handicaps. Everyone gets about a third of his 18-hole strokes.</div>' : '') +
      '<div class="su-fine">' + e(D().title || '') + '. The date and course are set on the sheet’s Tonight tab.</div>';
  }
  function scrFormat(c) {
    var line = c.gross ? 'No strokes tonight.' : c.fmt === 'own' ? 'Full course handicaps, same as league night.' :
      c.fmt === 'sha' ? 'Each player gets ' + S.allow.sha + '% of his course handicap.' :
      c.fmt === 'alt' ? 'One handicap per pair: half of the two course handicaps added together.' :
      c.fmt === 'scr' ? 'One handicap per team: 35% of the low man plus 15% of the high man. Threes are 30 / 20 / 10, fours are 25 / 20 / 15 / 10.' :
      c.fmt === 'ass' ? 'Alt shot: half the pair\u2019s course handicaps added together. Scramble: 35% of the low man plus 15% of the high man. Shamble: ' + S.allow.ass + '% of each man\u2019s. Each six gets a third, on its hardest holes.' : '';
    return '<div class="su-grid2">' + ['own', 'sha', 'scr', 'alt'].map(function (f) { return opt('fmt:' + f, FMT[f], c.fmtCheck[f] || FDESC[f], c.fmt === f, !!c.fmtCheck[f]); }).join('') + '</div>' +
      '<div class="su-col">' + opt('fmt:ass', FMT.ass, c.fmtCheck.ass || FDESC.ass, c.fmt === 'ass', !!c.fmtCheck.ass, ' wide') + '</div>' +
      h('Strokes') + '<div class="su-row2">' + opt('hcp:net', 'Net', 'Handicaps count', S.hcp === 'net') + opt('hcp:gross', 'Gross', 'No strokes', S.hcp === 'gross') + '</div>' +
      '<div class="su-fine">' + e(line) + '</div>' +
      ((c.fmt === 'sha' || c.fmt === 'ass') && !c.gross ? (function (k) { return '<div class="su-allow"><span>Shamble handicap' + (k === 'ass' ? ' (holes 13\u201318)' : '') + '</span><div class="su-step"><button type="button" data-su="allow:-5" aria-label="Lower the percentage"' + (S.allow[k] <= 50 ? ' disabled' : '') + '>−</button><span><b>' + S.allow[k] + '%</b><small>of course hcp</small></span><button type="button" data-su="allow:5" aria-label="Raise the percentage"' + (S.allow[k] >= 100 ? ' disabled' : '') + '>+</button></div></div>'; })(c.fmt) : '') +
      (c.fmt !== 'own' ? '<div class="su-fine">' + e(FMT[c.fmt]) + ' is a team format: no individual games, no Garbage, and nothing counts for handicaps.</div>' : '');
  }
  function scrTeams(c) {
    var out = '';
    if (c.own) out += '<div class="su-col">' + [['none', 'No team game', 'Individual games only'], ['fixed', 'Fixed teams', c.sideCheck.fixed || 'Same partners all round'], ['six', 'Six-six-six', c.sideCheck.six]].map(function (o) { return opt('sides:' + o[0], o[1], o[2], c.sides === o[0], !!c.sideCheck[o[0]], ' wide'); }).join('') + '</div>';
    else out += '<div class="su-fine">' + e(FMT[c.fmt]) + ' needs teams. You’ll put the guys on teams on the last step.</div>';
    if (c.fmt === 'ass') out += info('ASS', '<b>Fixed pairs, 18 holes, points every hole.</b><br>Holes 1\u20136 alt shot and 7\u201312 scramble: 1 point a hole to the best team net.<br>Holes 13\u201318 shamble: 2 points a hole, 1 for the best single net score (best ball) and 1 for the best two-man net total (team total).<br>Two teams tied split the point (with only two teams it pushes); three or more tied push. Pushes ride to the next hole like skins; in the shamble best ball rides to the next best ball and team total to the next team total. Points still riding after 18 go to the lowest combined net.', 'Three teams tie hole 3, so hole 4 is worth 2 points.', 'Most points takes the pot.');
    if (c.sides === 'none') return out;
    if (c.six) out += info('Six-six-six', 'Four players, three six-hole matches. <b>Partners swap every six holes</b>, so everyone partners everyone once:<br>Holes 1\u20136: A &amp; B v C &amp; D<br>Holes 7\u201312: A &amp; C v B &amp; D<br>Holes 13\u201318: A &amp; D v B &amp; C<br>Each six is its own bet, scored with the team game you pick below. The winning pair splits that six\u2019s pot. A tied six carries its pot to the next six; a tie on holes 13\u201318 is a push and everyone gets his money back.', 'Ty &amp; KOB win holes 1\u20136, Ty &amp; Clint lose 7\u201312, Ty &amp; Donnie win 13\u201318: Ty is up two bets.', 'You set A, B, C, D on the last step.');
    if (c.splitList.length && !c.six) out += h('Team sizes') + '<div class="su-row2">' + c.splitList.map(function (sp, i) { return opt('split:' + i, splitName(sp), '', i === c.splitIdx); }).join('') + '</div>';
    if (c.needsScore) {
      var moreOpen = S.more || TOP.indexOf(c.game) < 0;
      var shown = c.six ? SIXG.slice() : TOP.concat(moreOpen ? GAMES.map(function (x) { return x[0]; }).filter(function (g) { return TOP.indexOf(g) < 0; }) : []);
      var gi = shown.indexOf(c.game), after = gi < 0 ? -1 : Math.min(shown.length - 1, gi | 1);   // end of the picked game's row
      out += h(c.own ? 'Team game' : 'Team score') + '<div class="su-grid2">' + shown.map(function (g, k) {
        var m = c.minOf(g), I = GINFO[g];
        return opt('game:' + g, gn(g), m > c.minTeam ? 'Needs ' + m + ' a side' : GNOTE[g] || (m > 1 ? m + '+ a side' : 'Any size'), c.game === g, m > c.minTeam) +
          (k === after && I ? info(gn(c.game), GINFO[c.game][0], GINFO[c.game][1], (S.count === 'stable' && !c.auto ? 'Counted in Stableford points: most points wins.' : GINFO[c.game][2]) + (c.minOf(c.game) > 1 ? ' Needs ' + c.minOf(c.game) + ' or more a side.' : ''), gi % 2 ? 'pr' : 'pl') : '');   // notch points at the picked card
      }).join('') + '</div>' + (c.six ? '' : '<button type="button" class="su-link" data-su="more">' + (moreOpen ? 'Fewer games' : 'More games (' + (GAMES.length - TOP.length) + ')') + '</button>');
      if (!c.six) out += h('Count with') + '<div class="su-row2">' + opt('count:net', c.gross ? 'Gross strokes' : 'Net strokes', '', S.count !== 'stable') + opt('count:stable', 'Stableford points', '', S.count === 'stable') + '</div>';
      out += '<div class="su-lock">' + e(c.won) + (c.auto ? ' · set by ' + e(gn(c.game)) : '') + '</div>';
    }
    if (c.six) { out += '<div class="su-fine">Each six-hole match is scored on ' + e(c.word) + ' strokes and counted on its own.</div>'; return out; }
    if (c.fmt === 'ass') return out;
    out += '<div class="su-fine">One bet over the whole round.</div>';
    return out;
  }
  function scrIndiv(c) {
    var rows = [['low', 'Low net', c.gross ? 'Lowest gross score takes the pot' : 'Lowest net score takes the pot', false], ['skins', 'Skins', 'Coming soon', true], ['stab', 'Stableford', 'Coming soon', true], ['wolf', 'Wolf', 'Coming soon', true], ['h2h', 'Head-to-head', 'Coming soon', true]];
    return '<div class="su-col">' + rows.map(function (r) {
      var on = r[0] === 'low' && S.low;
      return '<div class="su-ind' + (r[3] ? ' off' : '') + '"><span><b>' + e(r[1]) + '</b><small>' + e(r[2]) + '</small></span>' + sw('ind:' + r[0], on, r[1], r[3]) + '</div>';
    }).join('') + '</div><div class="su-fine">Garbage and CTP are switched on from their own Admin pages on the night.</div>';
  }
  // Dec 4 (Ty): putting side bets on a casual night. Low putts and/or high putts, each its own pot. Finished rounds
  // only, a tie splits the pot, no carryover. Scramble / Alt Shot share putts, so the winning TEAM splits it.
  function puttHow(c, hi) { if (c.fmt === 'ass') return (hi ? 'Most' : 'Fewest') + ' putts takes it · partners share putts on 1\u201312'; return (oneBallFmt(c.fmt) ? (hi ? 'Most' : 'Fewest') + ' team putts, the team splits it' : (hi ? 'Most' : 'Fewest') + ' putts over the round takes it'); }
  function moneyRows(c, noPutts) {
    var rows = [];
    if (c.six) rows.push({ id: 'team', name: 'Six-six-six · ' + gn(c.game), how: 'Three six-hole bets · ' + c.won.toLowerCase() + ' · on ' + c.word, payout: 'Each six: the winning pair splits it', each: 3 });
    else if (c.fmt === 'ass') rows.push({ id: 'team', name: 'Team · ASS', how: splitName(c.split) + ' · points a hole · most points wins · on ' + c.word, payout: 'Most points takes the pot' });
    else if (c.sides !== 'none') rows.push({ id: 'team', name: 'Team · ' + (c.needsScore ? gn(c.game) : FMT[c.fmt]), how: splitName(c.split) + ' · ' + c.won.toLowerCase() + ' · on ' + c.word, payout: 'Winning team splits the pot' });
    if (c.low) rows.push({ id: 'low', name: c.gross ? 'Low gross' : 'Low net', how: 'Lowest ' + (c.gross ? 'gross' : 'net') + ' takes it', payout: 'Winner takes the pot' });
    if (!noPutts) {
      if (S.lputt) rows.push({ id: 'lputt', name: 'Low putts', how: puttHow(c, false) + ' · finished rounds only', payout: '' });
      if (S.hputt) rows.push({ id: 'hputt', name: 'High putts', how: puttHow(c, true) + ' · finished rounds only', payout: '' });
    }
    return rows;
  }
  function tbList() { var one = oneBallFmt(S.fmt); return (S.tie === 'tb' ? S.tb.filter(function (k) { return !(one && k === 'net'); }) : []).concat(['split']); }
  function puttBets(c) {
    var one = oneBallFmt(c.fmt);
    return h('Putting side bets') + '<div class="card su-money">' + [['lputt', 'Low putts', false], ['hputt', 'High putts', true]].map(function (r) {
      var on = !!S[r[0]];
      return '<div class="su-mrow"><div class="su-mtop"><span><b>' + e(r[1]) + '</b><small>' + e(puttHow(c, r[2])) + '</small></span>' + sw('putt:' + r[0], on, r[1]) + '</div>' +
        (on ? '<div class="su-mtop">' + stepper(r[0], S.amt[r[0]], 'a man') + '</div>' : '') + '</div>';
    }).join('') + '</div><div class="su-fine">Only finished rounds count. A tie splits the pot; nothing carries over' + (one ? '. Putts are the team\u2019s putts on its one ball.' : '.') + '</div>';
  }
  function scrMoney(c) {
    var rows = moneyRows(c, true);
    if (!rows.length) return '<div class="card empty">No team or low net pot picked. Go back to add one, or use a putting side bet below.</div>' + puttBets(c);
    var out = '<div class="card su-money">' + rows.map(function (r) {
      return '<div class="su-mrow"><div class="su-mtop"><span><b>' + e(r.name) + '</b><small>' + e(r.payout) + '</small></span>' + stepper(r.id, S.amt[r.id], r.each ? 'a man, each six' : 'a man') + '</div>' +
        (r.each ? '<div class="su-fine">A tied six carries to the next six.</div>' : r.id === 'team' ? '<div class="su-tie"><span>Teams tie:</span>' + pill('tie:tb', 'Tiebreak', S.tie === 'tb') + pill('tie:split', 'Split', S.tie === 'split') + '</div>'
          : '<div class="su-fine">A tie for low splits the pot.</div>') + '</div>';
    }).join('') + '</div>';
    if (c.six) out += '<div class="su-info" role="note"><b>If a six ties</b><p>Its pot carries to the next six, so that one is worth double. A tie on holes 13\u201318 is a push: everyone gets his share back.</p></div>';
    if (c.sides !== 'none' && !c.six && S.tie !== 'tb') out += '<div class="su-info" role="note"><b>If teams tie</b><p>' + TBINFO.split[1].replace('Still tied after that: the', 'The') + '</p></div>';
    if (c.sides !== 'none' && !c.six && S.tie === 'tb') {
      out += h('Tiebreak order') + '<div class="su-fine">Tap to add or remove. They’re used in the order shown; if it’s still tied, the pot is split.</div><div class="su-chips">' +
        (oneBallFmt(c.fmt) ? ['putts'] : ['putts', 'net']).map(function (k) { var i = tbList().indexOf(k); return '<button type="button" class="su-pill' + (i >= 0 ? ' on' : '') + '" data-su="tb:' + k + '" aria-pressed="' + (i >= 0) + '">' + (i >= 0 ? '<i aria-hidden="true">' + (i + 1) + '</i>' : '') + e(c.fmt === 'ass' && k === 'net' ? 'Low combined net' : TBN[k]) + '</button>'; }).join('') +
        ['Card-off', 'Playoff hole', 'CTP shootout', 'Coin flip', 'Spin the wheel'].map(function (x) { return '<button type="button" class="su-pill off" disabled>' + e(x) + '</button>'; }).join('') + '</div>';
      var kind = c.fmt === 'ass' ? 'ass' : c.fmt === 'alt' ? 'alt' : oneBallFmt(c.fmt) ? 'scr' : 'own', order = tbList();
      out += '<div class="su-info" role="note"><b>If teams tie</b><ol class="su-ol">' + order.map(function (k) {
        var T = TBINFO[k]; if (kind === 'ass' && k === 'net') T = ['Low combined net', 'Team net on holes 1\u201312 plus both partners\u2019 nets on 13\u201318. Lowest wins.']; return '<li><b>' + e(T[0]) + '</b><span>' + T[1] + (T[2] ? ' ' + T[2][kind] : '') + '</span></li>';
      }).join('') + '</ol></div>' +
        '<button type="button" class="su-link" data-su="tbmore" aria-expanded="' + !!S.tbMore + '">' + (S.tbMore ? 'Hide the ones that are coming' : 'What are the greyed-out ones?') + '</button>' +
        (S.tbMore ? '<div class="su-info soon" role="note"><b>Coming later</b><ul class="su-ol">' + ['card', 'playoff', 'ctp', 'coin', 'wheel'].map(function (k) { var T = TBINFO[k]; return '<li><b>' + e(T[0]) + '</b><span>' + T[1] + '</span></li>'; }).join('') + '</ul></div>' : '');
    }
    out += puttBets(c);
    return out;
  }
  function scrReview(c) {
    var rows = moneyRows(c), pots = 0;
    rows.forEach(function (r) { pots += S.amt[r.id] * (r.each || 1); });
    var hc = c.gross ? 'Gross (no strokes)' : c.fmt === 'ass' ? 'Net · alt shot 50%, scramble 35/15, shamble ' + S.allow.ass + '% · a third each six' : c.fmt === 'sha' ? 'Net · ' + S.allow.sha + '% handicaps' : oneBallFmt(c.fmt) ? 'Net · one handicap per team' : 'Net · full handicaps';
    var cz = !!(D().cursed && D().cursed.on);
    return '<div class="card su-rev">' +
      '<div><span>Players</span><b>' + c.n + ' · ' + e(c.names.join(', ')) + '</b></div>' +
      '<div><span>Holes</span><b>' + (nineName(S.nine) || '18') + (isSixHole(S.nine) ? '<small>doesn\u2019t count toward handicaps</small>' : '') + '</b></div>' +
      '<div><span>Format</span><b>' + e(FMT[c.fmt]) + '</b></div>' +
      (S.ghost ? '<div><span>Ghost player<small>' + (S.ghostWhen === 'end' ? 'Spun for on the TV wheel after the round, from the other teams' : 'Drawn from the other teams when you save') + '; his round counts twice. Pays nothing.</small></span><b>\ud83d\udc7b ' + (S.ghostWhen === 'end' ? 'At the end' : 'At the start') + '</b></div>' : '') +
      '<div><span>Strokes</span><b>' + e(hc) + '</b></div></div>' +
      (rows.length ? '<div class="card su-rev">' + rows.map(function (r) {
        return '<div><span>' + e(r.name) + '<small>' + e(r.how) + '</small></span><b>$' + S.amt[r.id] + (r.each ? '<small>a man, each six · ties carry</small>' : r.id === 'team' ? '<small>ties: ' + e(tbList().map(function (k) { return (c.fmt === 'ass' && k === 'net' ? 'Low combined net' : TBN[k]).toLowerCase(); }).join(', then ')) + '</small>' : '<small>ties split</small>') + '</b></div>';
      }).join('') + '<div class="su-tot"><span>Each player is in for</span><b>$' + pots + '</b></div></div>' : '') +
      '<div class="card su-ind"><span><b>Cursed putts</b><small>' + (cz ? 'On tonight: a 3-putt can become a 4- or 5-putt' : 'Off tonight') + '</small></span>' + sw('cursed', cz, 'Cursed putts') + '</div>';
  }
  function scrLineup(c) {
    if (c.six) {
      var o = c.order, ph = function (pr) { var t = 0, ok = true; pr.forEach(function (x) { var v = play(x, c); if (v === null) ok = false; else t += v; }); return ok ? t : null; };
      return '<div class="su-fine">The order sets who partners whom in each six. Tap a player to move him up one.</div>' +
        '<div class="card su-team"><div class="su-th"><b>Order</b><span>' + (c.gross ? '' : 'strokes') + '</span></div>' + o.map(function (x, i) {
          var p = play(x, c); return '<button type="button" class="su-pl" data-su="smove:' + e(x) + '" aria-label="Move ' + e(x) + ' up"><b>' + 'ABCD'.charAt(i) + ' · ' + e(x) + '</b><span>' + (c.gross ? '' : p === null ? '\u2013' : p) + '</span><i aria-hidden="true">\u2191</i></button>';
        }).join('') + '</div>' +
        SIXP.map(function (pp, s) {
          var pr = pp.map(function (q) { return [o[q[0]], o[q[1]]]; }), hc = pr.map(ph);
          return '<div class="card su-team"><div class="su-th"><b>Holes ' + (s * 6 + 1) + '\u2013' + (s * 6 + 6) + '</b><span>' + (c.gross || hc[0] === null || hc[1] === null ? '' : 'Hcp ' + hc[0] + ' v ' + hc[1]) + '</span></div>' +
            '<div class="su-fine"><b>' + e(pr[0].join(' & ')) + '</b> v <b>' + e(pr[1].join(' & ')) + '</b></div></div>';
        }).join('') +
        '<div class="su-row2"><button type="button" class="su-btn2" data-su="sshuffle">Shuffle</button></div>' +
        '<div class="su-fine">Everyone partners everyone once whatever the order; it only decides which six each partnership plays.</div>';
    }
    var a = asgOf(c), ok = fits(a, c);
    var vals = c.split.map(function (sz, t) { return teamHc(c.names.filter(function (x) { return a[x] === t; }), c); });
    var gap = Math.max.apply(null, vals) - Math.min.apply(null, vals);
    var bal = !ok ? 'Teams need to be ' + splitName(c.split) : c.gross ? 'No strokes tonight' : gap === 0 ? 'Even: ' + vals.join(' v ') : 'Off by ' + gap + ' (' + vals.join(' v ') + ')';
    return '<div class="su-bal ' + (!ok ? 'bad' : gap === 0 || c.gross ? 'good' : 'warn') + '">' + e(bal) + '</div>' +
      c.split.map(function (sz, t) {
        var ps = c.names.filter(function (x) { return a[x] === t; });
        return '<div class="card su-team' + (ok ? '' : ' bad') + '"><div class="su-th"><b>Team ' + (c.fmt === 'tri' && ps[0] ? e(ps[0]) : t + 1) + '</b><span>' + (c.gross ? '' : c.fmt === 'ass' ? assHcLine(ps) : 'Hcp ' + teamHc(ps, c)) + '</span></div>' +
          ps.map(function (x) { var p = x === GH ? '?' : c.fmt === 'ass' ? cardCh(x) : oneBallFmt(c.fmt) ? chOf(x) : play(x, c); return '<button type="button" class="su-pl" data-su="move:' + e(x) + '" aria-label="Move ' + e(x) + ' to Team ' + ((t + 1) % c.split.length + 1) + '"><b>' + (x === GH ? '\ud83d\udc7b Ghost' : e(x)) + '</b><span>' + (c.gross ? '' : p === null ? '–' : p) + '</span><i aria-hidden="true">⇄</i></button>'; }).join('') +
          (ps.length ? '' : '<div class="su-fine">Nobody yet</div>') + '</div>';
      }).join('') +
      '<div class="su-row2"><button type="button" class="su-btn2" data-su="shuffle">Shuffle</button><button type="button" class="su-btn2" data-su="balance">Balance for me</button></div>' +
      (S.ghost ? '<div class="su-fine">\ud83d\udc7b The ghost is ' + (S.ghostWhen === 'end' ? 'spun for after the round' : 'drawn when you save') + ', from the players who aren\u2019t on his team. His number here (?) is counted as the field\u2019s average for balancing.</div>' : '') +
      (holeScale() !== 1 ? '<div class="su-fine">You changed the number of holes, so these handicaps are estimates. The sheet works out the real ones when you save.</div>' : '') +
      '<div class="su-fine">Tap a player to move him to the next team. ' + (c.fmt === 'ass' ? 'Each man’s number is his own course handicap. The card shows the pair’s 18-hole handicaps; each six gets a third.' : oneBallFmt(c.fmt) ? 'Each man’s number is his own course handicap; the team plays off the HDCP on its card.' : 'Handicaps shown are the strokes he gets tonight.') + '</div>';
  }

  // Ghost spin (Dec 5): 1) Get the booth ready: sends what each possible draw means to the server (the booth sets up the
  // spin, the TV wheel shows the names); 2) Spin: the server draws, the TV wheel lands on him, the booth calls it.
  // Dec 5: the board feed can lag a minute behind a ghost tap (cached copy), which put the Spin button back to disabled
  // right after "Get the booth ready". Trust our own last ghost answer from the server for a few minutes.
  var gLocal = null, gLocalAt = 0;
  function ghostPanel(cfg, league) {
    var g = cfg && cfg.ghost; if (!g || g.when !== 'end') return '';
    if (!league && gLocal && Date.now() - gLocalAt < 300000 && gLocal.team === g.team) g = gLocal;
    var tv = league ? '<div class="su-fine">The wheel shows on the TV through OBS, and the booth calls it while Start Commentary is running.</div>' : '<div class="su-fine">TV wheel: add <b>tjr127.github.io/roost-links/wheel.html</b> as a browser source in OBS (1920 \u00d7 1080).</div>';
    if (g.name) return '<div class="card su-ghost"><b>\ud83d\udc7b The wheel picked ' + e(g.name) + '</b><button type="button" class="su-link" data-su="gundo"' + (busy ? ' disabled' : '') + '>Undo the spin</button></div>' + tv;
    var ready = g.spin && g.spin.state === 'ready';
    return '<div class="card su-ghost"><b>\ud83d\udc7b Spin for the ghost</b><small>' + (ready ? 'The booth and the TV know it\u2019s coming. Give the commentators a moment, then spin.' : 'When everyone has finished: get the booth ready first, then spin.') + '</small>' +
      '<div class="su-row2"><button type="button" class="su-btn2" data-su="gready"' + (busy ? ' disabled' : '') + '>' + (ready ? 'Update the booth' : '1. Get the booth ready') + '</button>' +
      '<button type="button" class="en-save" data-su="gspin"' + (busy || !ready ? ' disabled' : '') + '>2. Spin!</button></div></div>' + tv;
  }
  // Dec 7 (Ty): ghost on a LEAGUE night. Ty sets the teams on the Team Game tab as usual and leaves one team a man
  // short; here he gives that team a ghost, and after the late round gets the booth ready and spins, same as a casual night.
  var lgLocal = null, lgLocalAt = 0;   // our own last answer from the server ({ v: night or null }); the board can lag a minute
  function lgNight() { return lgLocal && Date.now() - lgLocalAt < 300000 ? lgLocal.v : D().lg; }
  function lgPanel() {
    var d = D(); if (d.roundType === 'Casual') return '';
    var lg = lgNight(), g = lg && lg.ghost, teams = ((d.teamDetail || {}).teams || []).filter(function (t) { return (t.players || []).length; });
    var names = function (t) { return (t.players || []).filter(function (p) { return !p.ghost; }).map(function (p) { return p.name; }); };
    var head = '<div class="su-head"><b>\ud83d\udc7b Ghost player</b><span>League night</span></div>';
    if (g) {
      var mates = (g.mates || []).join(' & ');
      var top = '<div class="card su-rev"><div><span>Ghost<small>' + (g.name ? (g.hand ? 'Typed in on the Team Game tab' : 'Picked by the wheel') + '; his round counts for both teams' : 'Spun for on the TV wheel after the late round, from everyone not on that team') + '</small></span><b>' + e(mates) + ' + \ud83d\udc7b ' + e(g.name || '?') + '</b></div></div>';
      var off = '<button type="button" class="su-link" data-su="goff"' + (busy ? ' disabled' : '') + '>Take the ghost off</button>';
      if (g.hand) return head + top + off;
      return head + top + ghostPanel(lg, true) + (g.name ? '' : off);
    }
    if (!teams.length) return head + '<div class="card su-rev"><div><span>Set tonight\u2019s teams on the Team Game tab first. Leave one team a man short, then come back here to give it a ghost.</span></div></div>';
    var max = Math.max.apply(null, teams.map(function (t) { return names(t).length; })), short = teams.filter(function (t) { return names(t).length < max; });
    if (teams.length < 2 || !short.length) return head + '<div class="card su-rev"><div><span>' + (teams.length < 2 ? 'The ghost needs at least 2 teams.' : 'Every team has the same number of players, so nobody needs a ghost.') + '</span></div></div>';
    return head + '<div class="su-fine">The ghost fills the empty spot on a team that\u2019s a man short. He\u2019s spun for on the TV wheel after the late round, from everyone not on that team. Whoever comes up, his round counts for both teams.</div>' +
      short.map(function (t) { var ns = names(t); return '<button type="button" class="en-save" data-su="gon:' + e(ns[0]) + '"' + (busy ? ' disabled' : '') + '>\ud83d\udc7b Give ' + e(ns.join(' & ')) + ' a ghost</button>'; }).join('');
  }
  // "$5 a man", or "3 × $5 a man" with which holes, when the bet is more than one (Dec 23).
  function funOn(cfg, k) { return !!(window.betsFun && betsFun(cfg, k)); }   // Dec 25: that bet is on, with no money
  function amtOf(cfg, k) {
    var n = window.betsCount ? betsCount(cfg, k) : 1, o = (cfg.over || {})[k];
    return (cfg.pots[k] ? (n > 1 ? n + ' × ' : '') + '$' + cfg.pots[k] + ' a man' : 'Just for fun') + (o && o !== 'all' && window.nightOver ? '<small>' + e(nightOver(o)) + '</small>' : '');
  }
  // An ASS night is saved as Mix it up with its three formats: call it by its name.
  function fmtName(cfg) { var s = cfg.mix && cfg.mix.segs; return s && s.length === 3 && s[0].fmt === 'alt' && s[1].fmt === 'scr' && s[2].fmt === 'sha' && s[2].game === 'Low Ball/Low Total' && s[0].to - s[0].from === 5 ? 'ASS' : FMT[cfg.fmt] || cfg.fmt; }
  function home() {
    var d = D(), cfg = d.night, casual = d.roundType === 'Casual';
    var out = '<div class="ah-sub">' + e(d.title || '') + (d.roundType ? ' · ' + e(d.roundType) + ' round' : '') + '</div>';
    if (cfg && newPage()) {   // Dec 24: a card a step, each with its own Edit; Finish only once there are scores
      var hs = [].concat.apply([], (d.cards || []).map(function (c) { return c.holes || []; })), inn = hs.filter(function (h) { return String(h.g) !== ''; }).length, some = inn > 0, all = some && inn === hs.length, nn = String(cfg.nine || (d.handicaps || {}).nine || '18');
      if (note) out += '<div class="hio-msg' + (noteErr ? ' err' : '') + '" role="status">' + e(note) + '</div>';
      out += nightPage.summary(cfg, { name: fmtName(cfg) === 'ASS' ? 'ASS' : fmtName(cfg).toLowerCase(), holes: nn === '18' ? '18 holes' : nn.replace(/^First (\d+)$/, '$1 holes'), strokes: cfg.hcp === 'gross' ? 'Gross, no strokes' : cfg.mix ? 'Net: alt shot 50%, scramble 35/15, shamble ' + Math.round((cfg.sha || 0.85) * 100) + '%' : oneBallFmt(cfg.fmt) ? 'Net, with team handicaps' : 'Net, ' + Math.round(cfg.allow * 100) + '% handicaps' }) + ghostPanel(cfg) +
        (some ? '<button type="button" class="' + (all ? 'en-save' : 'su-btn2') + '" data-su="finish"' + (busy ? ' disabled' : '') + '>Finish the night: save results and post rounds</button>' : '<div class="su-fine">Finish the night shows up here once there are scores.</div>') +
        '<button type="button" class="su-link nw-forget" data-su="forget">Forget this setup</button>';
    } else if (cfg) {
      var gname = cfg.ghost ? cfg.ghost.name : '';
      var tn = (cfg.teams || []).map(function (t) { return t.map(function (x) { return x === GH ? '\ud83d\udc7b ' + (gname || 'Ghost') : x; }).join(' & '); }).join('  ·  ');
      out += '<div class="card su-rev"><div><span>Format</span><b>' + e(fmtName(cfg)) + '</b></div>' +
        '<div><span>Strokes</span><b>' + (cfg.hcp === 'gross' ? 'Gross' : cfg.fmt === 'ass' || cfg.fmt === 'mix' ? 'Net · alt shot 50%, scramble 35/15, shamble ' + Math.round((cfg.sha || 0.85) * 100) + '%' : oneBallFmt(cfg.fmt) ? 'Net · team handicaps' + (cfg.thc ? ' ' + cfg.thc.join(' / ') : '') : 'Net · ' + Math.round(cfg.allow * 100) + '% handicaps') + '</b></div>' +
        (cfg.sides === 'six' && cfg.six ? '<div><span>Team game</span><b>Six-six-six · ' + e(gn(cfg.game)) + (cfg.pots.team ? ' · $' + cfg.pots.team + ' a man each six' : ' · just for fun') + '</b></div>' + SIXP.map(function (pp, s) { return '<div><span>Holes ' + (s * 6 + 1) + '\u2013' + (s * 6 + 6) + '</span><b>' + e(cfg.six[pp[0][0]] + ' & ' + cfg.six[pp[0][1]] + ' v ' + cfg.six[pp[1][0]] + ' & ' + cfg.six[pp[1][1]]) + '</b></div>'; }).join('') : '') +
        (cfg.mix ? cfg.mix.segs.map(function (x) { return '<div><span>Holes ' + x.from + '\u2013' + x.to + '</span><b>' + e(FMT[x.fmt] + (x.fmt === 'sha' || x.fmt === 'own' ? ', ' + (window.nightGame ? nightGame(x.game) : gn(x.game)).toLowerCase() : '')) + '<small>' + (x.game === 'Low Ball/Low Total' && x.fmt !== 'alt' && x.fmt !== 'scr' ? 2 : x.w) + (x.w === 1 ? ' point' : ' points') + ' a hole</small></b></div>'; }).join('') : '') +
        (cfg.game && cfg.sides !== 'six' ? (oneBallFmt(cfg.fmt) || cfg.fmt === 'ass' || cfg.fmt === 'mix' ? '<div><span>Team pot</span><b>' + amtOf(cfg, 'team') + '</b></div>' : '<div><span>Team game</span><b>' + e(gn(cfg.game)) + ' · ' + amtOf(cfg, 'team') + '</b></div>') : '') +
        (cfg.pots.low || funOn(cfg, 'low') ? '<div><span>Low net</span><b>' + amtOf(cfg, 'low') + '</b></div>' : '') +
        (cfg.h2h ? '<div><span>Head-to-head<small>' + e((cfg.h2h.who === 'all' ? ['Everyone v everyone'] : (cfg.h2h.pairs || []).map(function (p) { return p.join(' v '); }).concat(cfg.h2h.odd ? [cfg.h2h.odd + ' v the ghost'] : [])).join(', ')) + '</small></span><b style="white-space:nowrap">' + (!cfg.h2h.amt ? 'Just for fun' : window.betsSpans && betsSpans(cfg.h2h.over, true).length > 1 ? '3 × $' + cfg.h2h.amt : '$' + cfg.h2h.amt + ' a match') + '<small>' + (cfg.h2h.way === 'match' ? 'Match play' : 'Stableford') + '</small>' + (cfg.h2h.over !== 'all' && window.nightOver ? '<small style="white-space:nowrap">' + e(nightOver(cfg.h2h.over)) + '</small>' : '') + '</b></div>' : '') +
        (cfg.pots.lputt || funOn(cfg, 'lputt') ? '<div><span>Low putts</span><b>' + amtOf(cfg, 'lputt') + '</b></div>' : '') +
        (cfg.pots.hputt || funOn(cfg, 'hputt') ? '<div><span>High putts</span><b>' + amtOf(cfg, 'hputt') + '</b></div>' : '') +
        (tn ? '<div><span>Teams</span><b>' + e(tn) + '</b></div>' : '') +
        (gname ? '<div><span>Ghost<small>' + (cfg.ghost.when === 'end' ? 'Spun for' : 'Drawn') + ' for Team ' + (cfg.ghost.team + 1) + '; his round counts for both teams</small></span><b>\ud83d\udc7b ' + e(gname) + '</b></div>' : '') +
        (cfg.ghost && cfg.ghost.when === 'end' && !gname ? '<div><span>Ghost<small>Team ' + (cfg.ghost.team + 1) + '\u2019s ghost is spun for after the round</small></span><b>\ud83d\udc7b ?</b></div>' : '') + '</div>' +
        ghostPanel(cfg) +
        '<button type="button" class="en-save" data-su="start">Change the setup</button>' +
        '<button type="button" class="su-btn2" data-su="finish"' + (busy ? ' disabled' : '') + '>Finish the night: save results and post rounds</button>' +
        '<button type="button" class="su-link" data-su="forget">Forget this setup</button>';
    } else {
      out += '<div class="card su-rev"><div><span>' + (casual ? 'Tonight is a casual round with no setup saved yet.' : 'Tonight is on the sheet as a league night. Setting it up here makes it a casual night.') + '</span></div></div>' +
        '<button type="button" class="en-save" data-su="start">Set up a casual night</button>';
    }
    if (!cfg) out = out.replace(/^(<div class="ah-sub">[\s\S]*?<\/div>)/, function (m) { return m + lgPanel(); });   // Dec 7: league-night ghost, above the casual setup
    if (note && !(cfg && newPage())) out += '<div class="hio-msg' + (noteErr ? ' err' : '') + '">' + e(note) + '</div>';
    return out;
  }

  function wizard() {
    var c = calc(), cur = c.steps[c.step][0], last = c.step === c.steps.length - 1;
    var body = { players: scrPlayers, format: scrFormat, teams: scrTeams, indiv: scrIndiv, money: scrMoney, review: scrReview, lineup: scrLineup }[cur](c);
    var nextOff = (cur === 'players' && (c.n < 2 || c.n > 8)) || (cur === 'lineup' && !c.six && !fits(asgOf(c), c)) || busy;
    var nextLabel = last ? (busy ? 'Saving…' : 'Save tonight’s setup') : cur === 'review' ? 'Next · set teams' : 'Next';
    return '<div class="su-head"><b>' + e(c.steps[c.step][1]) + '</b><span>Step ' + (c.step + 1) + ' of ' + c.steps.length + '</span></div>' +
      '<div class="su-dots" aria-hidden="true">' + c.steps.map(function (x, i) { return '<i class="' + (i <= c.step ? 'on' : '') + '"></i>'; }).join('') + '</div>' +
      '<div class="su-body">' + body + '</div>' +
      (note ? '<div class="hio-msg' + (noteErr ? ' err' : '') + '">' + e(note) + '</div>' : '') +
      '<div class="su-nav"><button type="button" class="su-btn2" data-su="back">' + (c.step === 0 ? 'Cancel' : 'Back') + '</button>' +
      '<button type="button" class="en-save" data-su="next"' + (nextOff ? ' disabled' : '') + '>' + e(nextLabel) + '</button></div>';
  }

  window.renderSetup = function (freshView) {
    var el = document.getElementById('setupbody'); if (!el) return;
    var u = user();
    if (!u || !u.admin) { el.innerHTML = '<div class="card empty">Sign in as Ty to set up the night.</div>'; return; }
    if (freshView) { view = 'home'; note = ''; }
    el.innerHTML = view === 'new' ? nightPage.html(busy, note, noteErr) : view === 'wiz' && S ? wizard() : home();
  };
  // After a data refresh: redraw the summary screen (never the wizard, so nothing typed is lost).
  window.setupRefresh = function () { var sec = document.getElementById('adminsetup'); if (sec && !sec.classList.contains('hide') && view !== 'wiz' && view !== 'new' && !busy) renderSetup(); };
  window.setupStatus = function () {
    var cfg = D().night;
    var lgs = D().roundType !== 'Casual' && lgNight(), lgg = lgs && lgs.ghost;
    if (lgg) return '\ud83d\udc7b Ghost with ' + (lgg.mates || []).join(' & ') + (lgg.name ? ' · ' + lgg.name : ' · spin after the late round');
    if (!cfg) return D().roundType === 'Casual' ? 'Casual round · not set up yet' : 'Ghost player · casual night setup';
    return fmtName(cfg) + (cfg.game && !oneBallFmt(cfg.fmt) && cfg.fmt !== 'mix' ? ' · ' + gn(cfg.game) : '') + (cfg.pots.team ? ' · $' + cfg.pots.team + ' team' : '') + (cfg.h2h ? (cfg.h2h.amt ? ' · $' + cfg.h2h.amt : ' · just for fun') + ' matches' : '') + (cfg.pots.low ? ' · $' + cfg.pots.low + ' low net' : '') + (cfg.pots.skins ? ' · $' + cfg.pots.skins + ' skins' : '') + (cfg.pots.wolf ? ' · $' + cfg.pots.wolf + ' wolf' : '') + (cfg.pots.lputt ? ' · $' + cfg.pots.lputt + ' low putts' : '') + (cfg.pots.hputt ? ' · $' + cfg.pots.hputt + ' high putts' : '');
  };

  function post(body, done) {
    var u = user(); body.action = body.action || 'night'; body.token = u && u.token;
    busy = true; note = ''; renderSetup();
    RL.post(body, { ms: 45000, tries: 1 }).then(function (j) { busy = false; done(j && j.ok ? null : new Error((j && j.error) || 'That didn’t save.'), j); },
      function (x) { busy = false; done(x && x.message ? x : new Error('Couldn’t reach the league. Check your signal and try again.')); });
  }
  // Dec 5: Six-six-six result for Finish the night (the server keeps it for Earnings).
  function sixFinish() {
    var sx = window.sixCalc ? sixCalc(D()) : null; if (!sx) return undefined;
    return { won: sx.won, paid: sx.paid, segs: sx.segs.map(function (g) { return { pairs: g.pairs, tot: g.tot, res: g.res, win: g.win, stake: g.stake, thru: g.thru }; }) };
  }
  // Dec 5: ASS result for Finish the night (the server keeps it for Earnings).
  function assFinish() {
    var r = window.assCalc ? assCalc(D()) : null; if (!r) return undefined;
    return { won: r.won, paid: r.paid, done: r.done, pts: r.pts, teams: r.teams, winners: r.winners, tb: r.tbUsed, left: r.left, tot: r.tot };
  }
  // Dec 24: every bet of the night for Finish the night, the same money as Settle up: { net|team|skins|wolf|sputt|h2h: { name: [won, paid] } }.
  // Only once everybody is done and the ghost is spun for; else Earnings works it out from the posted rounds as before.
  function moneyFinish() {
    var R = newPage() && window.nightRows ? nightRows(D()) : null; if (!R || !R.done || R.ghost || R.wolfWait) return undefined;
    var K = { 'low net': 'net', skins: 'skins', wolf: 'wolf', 'low putts': 'sputt', 'high putts': 'sputt', 'head-to-head': 'h2h' }, o = {};
    R.games.forEach(function (g) { if (g.k === 'Garbage' || g.k === 'putts') return; var k = K[g.k] || 'team', m = o[k] = o[k] || {}; Object.keys(g.net).forEach(function (p) { var x = m[p] || [0, 0]; m[p] = [x[0] + g.won[p], x[1] + g.paid[p]]; }); });
    return Object.keys(o).length ? o : undefined;
  }
  // Dec 23: head-to-head result for Finish the night, in dollars.
  function h2hFinish() {
    var r = window.h2hBets ? h2hBets(D()) : null; if (!r) return undefined;
    var w = {}, l = {}; r.men.forEach(function (p) { w[p] = r.won[p] / 100; l[p] = r.lost[p] / 100; });
    return { won: w, lost: l, done: r.done, list: r.list.map(function (m) { return { a: m.a, b: m.b || 'Ghost', res: m.spans.map(function (s) { return [s.label, s.lead, s.score]; }) }; }) };
  }
  function reload() { try { if (window.RL && RL.refresh) RL.refresh(); else if (typeof window.load === 'function') window.load(); } catch (x) {} }
  function save() {
    var c = calc(), teams = [];
    if (c.six) teams = [];
    else if (c.sides !== 'none') { var a = asgOf(c); teams = c.split.map(function (sz, t) { return c.names.filter(function (x) { return a[x] === t; }); }); }
    var order = (c.six ? c.order : teams.length ? [].concat.apply([], teams) : c.names).filter(function (x) { return x !== GH; });
    var cfg = { fmt: c.fmt, hcp: S.hcp, allow: c.fmt === 'ass' ? 1 : c.allow / 100, sha: c.fmt === 'ass' ? S.allow.ass / 100 : undefined, game: c.sides === 'none' ? '' : (c.needsScore ? c.game : 'Min'), count: c.needsScore && !c.six ? S.count : 'net',
      ghostWhen: S.ghost ? S.ghostWhen : undefined, sides: c.six ? 'six' : undefined, six: c.six ? c.order : undefined,
      pots: { team: c.sides === 'none' ? 0 : S.amt.team, low: c.low ? S.amt.low : 0, lputt: S.lputt ? S.amt.lputt : 0, hputt: S.hputt ? S.amt.hputt : 0 }, tie: { team: S.tie }, tb: tbList() };
    gLocal = null; post({ op: 'save', cfg: cfg, players: order, nine: S.nine, teams: teams }, function (err, j) {
      if (err) { note = err.message; noteErr = true; renderSetup(); return; }
      if (window.data) window.data.night = j.night;
      view = 'home'; note = 'Saved. Tonight is set up.'; noteErr = false; renderSetup(); if (window.renderAdminHome) renderAdminHome(); reload();
    });
  }

  // Dec 23: the one-page setup's taps and picks (night.js). It keeps its own state; the saving happens here.
  document.addEventListener('change', function (ev) { var id = ev.target.getAttribute && ev.target.getAttribute('data-nsel'); if (!id || view !== 'new') return; nightPage.pick(id, ev.target.value); renderSetup(); var x = document.getElementById('ns-' + id); if (x) x.focus({ preventScroll: true }); });
  document.addEventListener('click', function (ev) {
    var b = ev.target.closest && ev.target.closest('[data-ns]'), box = document.getElementById('setupbody'); if (!b || !box || !box.contains(b) || b.disabled || view !== 'new' || busy) return;
    var a = b.getAttribute('data-ns'), top0 = b.getBoundingClientRect().top; note = '';
    if (a === 'cursed') {
      var u = user(), want = !(D().cursed && D().cursed.on), bad = function () { if (window.data) window.data.cursed = { on: !want }; note = 'Cursed putts didn’t save. Tap again.'; noteErr = true; renderSetup(); };
      if (window.data) window.data.cursed = { on: want }; renderSetup();
      RL.post({ action: 'cursed', token: u && u.token, on: want }, { ms: 20000, tries: 1 }).then(function (j) { if (j && j.ok) { if (window.data) window.data.cursed = { on: !!j.on }; } else bad(); }, bad); return;
    }
    if (a === 'guestok') {
      var gn1 = document.getElementById('nwg').value.trim(), gh1 = document.getElementById('nwh').value.trim(), back = function (m) { note = m; noteErr = true; renderSetup(); var x = document.getElementById('nwg'); if (x) { x.value = gn1; document.getElementById('nwh').value = gh1; } };
      if (!gn1) { back('Type his name.'); return; } if (!/^\d{1,2}(\.\d)?$/.test(gh1) || Number(gh1) > 54) { back('Type his handicap as a number.'); return; }
      if (gn1.toLowerCase() === 'ghost' || ((D().entry || {}).players || []).some(function (p) { return p.name.toLowerCase() === gn1.toLowerCase(); })) { back('That name is taken.'); return; }
      post({ op: 'guest', name: gn1, hcp: Number(gh1) }, function (err, j) {
        if (err) { back(err.message); return; }
        if (D().entry) D().entry.players.push(j.player); if (D().handicaps) (D().handicaps.players = D().handicaps.players || []).push(j.hcp);
        nightPage.tap('guestno'); nightPage.tap('man:' + j.player.name); renderSetup();
      }); return;
    }
    var qs = box.querySelector('.nw-quick'), qx = qs ? qs.scrollLeft : 0, r = nightPage.tap(a);
    if (r === 'cancel') { view = 'home'; renderSetup(); window.scrollTo(0, 0); return; }
    if (r === 'save') {
      gLocal = null;
      var pay = nightPage.payload();
      post(pay, function (err, j) {
        if (err) { note = err.message; noteErr = true; renderSetup(); return; }
        nightPage.saved(j.night); j.night.men = pay.players; j.night.nine = pay.nine; if (window.data) window.data.night = j.night;   // until the board comes back with them
        view = 'home'; note = 'Saved. Tonight is set up.'; noteErr = false; renderSetup(); window.scrollTo(0, 0); if (window.renderAdminHome) renderAdminHome(); reload();
      });
      return;
    }
    renderSetup(); if (r === 'top') { window.scrollTo(0, 0); return; }
    qs = box.querySelector('.nw-quick'); if (qs) qs.scrollLeft = qx;
    var b2 = box.querySelector('[data-ns="' + a.replace(/"/g, '\\"') + '"]'); if (b2) { var dy = b2.getBoundingClientRect().top - top0; if (Math.abs(dy) > 1) window.scrollBy(0, dy); b2.focus({ preventScroll: true }); }
  });

  document.addEventListener('click', function (ev) {
    var b = ev.target.closest && ev.target.closest('[data-su]'); var box = document.getElementById('setupbody');
    if (!b || !box || !box.contains(b) || b.disabled) return;
    var p = String(b.getAttribute('data-su')).split(':'), k = p[0], v = p.slice(1).join(':');
    note = '';
    if (k === 'edit' && newPage()) { nightPage.edit(v); view = 'new'; renderSetup(); window.scrollTo(0, 0); return; }
    if (k === 'start' && newPage()) { nightPage.start(); view = 'new'; renderSetup(); window.scrollTo(0, 0); return; }
    if (k === 'start') { fresh(); view = 'wiz'; renderSetup(); window.scrollTo(0, 0); return; }
    if (k === 'forget') { if (!window.confirm || window.confirm('Forget tonight’s setup? Handicaps go back to 100%. Players, teams and scores stay.')) post({ op: 'clear' }, function (err) { if (err) { note = err.message; noteErr = true; } else { if (window.data) window.data.night = null; note = 'Setup forgotten.'; noteErr = false; } renderSetup(); if (window.renderAdminHome) renderAdminHome(); reload(); }); return; }
    if (k === 'gon' || k === 'goff') {   // Dec 7: league-night ghost on / off
      if (k === 'goff' && window.confirm && !window.confirm('Take the ghost off tonight\u2019s team game? The teams on the sheet stay as they are.')) return;
      post(k === 'gon' ? { op: 'ghostOn', player: v } : { op: 'ghostOff' }, function (err, j) {
        if (err) { note = err.message; noteErr = true; } else { lgLocal = { v: j.night || null }; lgLocalAt = Date.now(); if (window.data) window.data.lg = j.night || null; note = k === 'gon' ? 'The ghost is on. Spin for him after the late round.' : 'The ghost is off.'; noteErr = false; reload(); }
        renderSetup();
      });
      return;
    }
    if (k === 'gready' || k === 'gspin' || k === 'gundo') {
      if (k === 'gundo' && window.confirm && !window.confirm('Undo the spin? The ghost slot goes back to empty and you can spin again.')) return;
      // Dec 5: right after an Undo the board feed can still hold the old draw (ghostOdds then returns nothing), so work
      // the odds out on a copy with the ghost not drawn yet. Dec 7: on a league night the ghost's setup is d.lg.
      var od = null, nk = D().roundType === 'Casual' ? 'night' : 'lg';
      if (k === 'gready') { var d0 = D(); od = {}; for (var dk in d0) od[dk] = d0[dk]; od[nk] = JSON.parse(JSON.stringify((nk === 'lg' ? lgNight() : d0.night) || {})); if (od[nk].ghost) { od[nk].ghost.name = ''; od[nk].ghost.spin = null; } if (nk === 'lg' && window.ghostMark) ghostMark(od); }
      var o = k === 'gready' && window.ghostOdds ? window.ghostOdds(od) : null;
      post({ op: k === 'gready' ? 'ghostReady' : k === 'gspin' ? 'ghostSpin' : 'ghostUndo', odds: o ? o.list : [] }, function (err, j) {
        if (err) { note = err.message; noteErr = true; } else {
          if (nk === 'lg') { lgLocal = { v: j.night || null }; lgLocalAt = Date.now(); if (window.data) window.data.lg = j.night; }
          else { if (window.data) window.data.night = j.night; gLocal = j.night && j.night.ghost; gLocalAt = Date.now(); }
          note = k === 'gspin' ? '\ud83d\udc7b ' + j.night.ghost.name + ' it is!' : k === 'gready' ? 'The booth and the TV wheel are ready.' : 'Spin undone.'; noteErr = false; reload();
          // Dec 5: the first reload after a spin can get the board built just before it; look again so the drawn name shows
          if (k !== 'gready') { setTimeout(reload, 15000); setTimeout(reload, 35000); } }
        renderSetup();
      });
      return;
    }
    if (k === 'finish') { if (!window.confirm || window.confirm('Finish the night? This saves the team result and posts tonight’s rounds to the Round Log.')) post({ op: 'finish', six: sixFinish(), ass: assFinish(), h2h: h2hFinish(), money: moneyFinish() }, function (err, j) { if (err) { note = err.message; noteErr = true; } else { note = 'Done. ' + j.posted + ' round' + (j.posted === 1 ? '' : 's') + ' posted' + (j.skipped && j.skipped.length ? ' (' + j.skipped.length + ' already posted)' : '') + (j.teamSaved ? ', team result saved.' : '. No team result to save.'); noteErr = false; } renderSetup(); }); return; }
    if (!S) return;
    var c = calc();
    if (k === 'back') { if (c.step === 0) { view = 'home'; } else S.step = c.step - 1; }
    else if (k === 'next') { if (c.step === c.steps.length - 1) { save(); return; } S.step = c.step + 1; }
    else if (k === 'sel') { if (S.sel[v]) delete S.sel[v]; else S.sel[v] = 1; S.split = 0; S.asg = null; }
    else if (k === 'nine') S.nine = v;
    else if (k === 'fmt') { S.fmt = v; S.split = 0; S.asg = null; if (v !== 'own' && TOP.indexOf(S.game) < 0) S.game = 'Min'; }
    else if (k === 'hcp') S.hcp = v;
    else if (k === 'allow') { var ak = c.fmt === 'ass' ? 'ass' : 'sha'; S.allow[ak] = Math.max(50, Math.min(100, S.allow[ak] + Number(v))); }
    else if (k === 'sides') { S.sides = v; S.asg = null; }
    else if (k === 'split') { S.split = Number(v); S.asg = null; }
    else if (k === 'game') S.game = v;
    else if (k === 'tbmore') S.tbMore = !S.tbMore;
    else if (k === 'more') S.more = !(S.more || TOP.indexOf(c.game) < 0);
    else if (k === 'count') S.count = v;
    else if (k === 'ind') { if (v === 'low') S.low = !S.low; }
    else if (k === 'putt') S[v] = !S[v];
    else if (k === 'ghost') { S.ghost = !S.ghost; S.split = 0; S.asg = null; }
    else if (k === 'gwhen') S.ghostWhen = v === 'end' ? 'end' : 'start';
    else if (k === 'amt') { var q = v.split(':'); S.amt[q[0]] = Math.max(1, Math.min(50, S.amt[q[0]] + Number(q[1]))); }
    else if (k === 'tie') S.tie = v;
    else if (k === 'tb') { var i = S.tb.indexOf(v); if (i >= 0) S.tb.splice(i, 1); else S.tb.push(v); }
    else if (k === 'move') { var a = Object.assign({}, asgOf(c)); a[v] = (a[v] + 1) % c.split.length; S.asg = a; }
    else if (k === 'balance') S.asg = bestAsg(c);
    else if (k === 'smove') { var so = c.order.slice(), si = so.indexOf(v); if (si > 0) { so[si] = so[si - 1]; so[si - 1] = v; } else if (si === 0) { so.push(so.shift()); } S.order = so; }
    else if (k === 'sshuffle') S.order = c.order.slice().sort(function () { return Math.random() - 0.5; });
    else if (k === 'shuffle') { var sh = c.names.slice().sort(function () { return Math.random() - 0.5; }), a2 = {}, n2 = 0; c.split.forEach(function (sz, t) { for (var j = 0; j < sz; j++) a2[sh[n2++]] = t; }); S.asg = a2; }
    else if (k === 'cursed') {
      var u = user(), want = !(D().cursed && D().cursed.on);
      if (window.data) window.data.cursed = { on: want };
      RL.post({ action: 'cursed', token: u && u.token, on: want }, { ms: 20000, tries: 1 }).then(function (j) { if (j && j.ok && window.data) window.data.cursed = { on: !!j.on }; renderSetup(); }, function () { if (window.data) window.data.cursed = { on: !want }; note = 'Cursed putts didn’t save. Tap again.'; noteErr = true; renderSetup(); });
    }
    // Keep the tapped button where it was on screen, so a box opening or closing above it doesn't move it under the thumb.
    var key = b.getAttribute('data-su'), top0 = b.getBoundingClientRect().top;
    var st0 = c.step; renderSetup();
    if ((k === 'next' || k === 'back') && S.step !== st0) { window.scrollTo(0, 0); return; }
    var b2 = box.querySelector('[data-su="' + key.replace(/"/g, '\\"') + '"]');
    if (b2) { var dy = b2.getBoundingClientRect().top - top0; if (Math.abs(dy) > 1) window.scrollBy(0, dy); }
  });
})();
