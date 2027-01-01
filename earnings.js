/*
 * Season > Earnings (Nov 24, 2026). What each league member has won and paid in this season.
 * Worked out on the page from posted nights (?api=rounds list, ?api=boardpast&night= per league night):
 *   Low net     $5 a player (guests too), lowest net takes the pot, ties split.
 *   Team game   $5 a player, winning team splits the pot; ties: lowest combined net, then combined putts.
 *               Needs the night's Team Log snapshot (kept from Nov 19, 2026) or a TEAM_FIX entry below.
 *   Putting pot $1 a player from Nov 12, Low/High alternating, a tie carries the pot to the next league night.
 *   Season      $70 entry per member (regular season + playoffs prize money, paid at the end).
 *   CTP game    From the sheet's CTP Games tab (?api=ctp&games=1, web app v93, Dec 3): each finished game's won / paid per player.
 *               EXTRA (by hand) is only used for a game the feed doesn't have (matched by game id).
 * Members only (data.standings); guests' buy-ins and wins still count in the pots.
 */
(function () {
  // Dec 4: Scramble and Alt Shot both play one ball per team (every partner's row holds the team's score).
  function oneBallFmt(f) { return f === 'scr' || f === 'alt' || f === 'tri'; }
  var BUY = { net: 5, team: 5, putt: 1, season: 70 }, PUTT_START = '2026-11-12', SEASON_PAY = [180, 130, 80], PLAYOFF_POOL = 450;
  var GAMES = [['net', 'Low net'], ['team', 'Team game'], ['skins', 'Skins'], ['wolf', 'Wolf'], ['putt', 'Putting pot (nightly)'], ['sputt', 'Putting side bets'], ['h2h', 'Head-to-head'], ['garb', 'Garbage'], ['ctp', 'CTP game'], ['season', 'Season & playoffs']];
  // Dec 5: Broadwater hurt for the season and is now a guest; Mike took his league spot (record and schedule).
  // Mike's $70 entry is waived. Broadwater paid his $70 and keeps his row here so his season money still shows.
  var FEE_WAIVED = ['Mike'], EX_MEMBERS = ['Broadwater'];
  function feePayers(members) { return members.filter(function (p) { return FEE_WAIVED.indexOf(p) < 0; }); }
  var SEASON_SETTLED = false;   // the $70 entry is counted in Net only once the season and playoff prizes are paid (and added below)
  var TEAM_FIX = {};   // night -> { lowWins, teams: [{ players: 'A/B', score }] } for nights with no Team Log snapshot
  // Hand-entered rows { n, l, g, p, won, paid, gid }. Nov 20 CTP games were Ty testing (not counted).
  // The Nov 28 game is also in the CTP Games feed (same id), which wins when it loads; these rows are the fallback.
  // Nov 28 CTP game (5:34-6:49 PM, from the CTP state): pots $10 + $16 to Jack, $19 to Ty; ended with $1 each handed back.
  // paid = won - net for the night (antes and challenge buy-ins, after the hand-back).
  var L28 = 'Sat Nov 28 · Muirfield Village Back 9';
  var EXTRA = [
    { n: '2026-11-28', l: L28, g: 'ctp', p: 'Ty', won: 19, paid: 13, gid: '1795905242263' },
    { n: '2026-11-28', l: L28, g: 'ctp', p: 'Jack', won: 26, paid: 14, gid: '1795905242263' },
    { n: '2026-11-28', l: L28, g: 'ctp', p: 'Sunderman', won: 0, paid: 12, gid: '1795905242263' },
    { n: '2026-11-28', l: L28, g: 'ctp', p: 'Schertzer', won: 0, paid: 3, gid: '1795905242263' },
    { n: '2026-11-28', l: L28, g: 'ctp', p: 'Tom', won: 0, paid: 3, gid: '1795905242263' }
  ];
  // Dec 5 (Ty): nights whose money is NOT counted toward season earnings (every game that night: team, low net, side bets, Garbage, CTP).
  var SKIP_NIGHTS = ['2026-12-05'];
  function skipNight(n) { return SKIP_NIGHTS.indexOf(String(n || '').slice(0, 10)) >= 0; }
  var st = { nights: null, by: {}, busy: false, sort: 'net', dir: -1, open: '', err: false };
  function e(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function num(v) { return v === '' || v === null || v === undefined || isNaN(Number(v)) ? null : Number(v); }
  function usd(v) { v = Math.abs(v); return '$' + (Math.round(v * 100) % 100 ? v.toFixed(2) : String(Math.round(v))); }
  function net$(v) { return '<span class="' + (v > 0.004 ? 'ern-up' : v < -0.004 ? 'ern-dn' : 'ern-0') + '">' + (v > 0.004 ? '+' : v < -0.004 ? '−' : '') + usd(v) + '</span>'; }
  function me() { try { var u = window.RL && RL.user && RL.user(); return (u && u.name) || ''; } catch (x) { return ''; } }
  function ls(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (x) { return null; } }

  function boardAgain() {
    if (window.renderBoardPast) try { window.renderBoardPast(); } catch (z) { console.error(z); }
    if (window.data && window.data.posted && window.renderField) try { window.renderField(); } catch (z) { console.error(z); }   // Dec 6: the posted night's $ marks
    if (window.data && window.data.posted && window.renderTonightCard) try { window.renderTonightCard(window.data); } catch (z) { console.error(z); }   // Dec 8: Money tile = the night's Earnings total
  }   // Dec 6: Nightly summaries use this money too
  // Dec 6 (Ty): show the last totals this phone worked out straight away, with when, while it checks for changes.
  function hydrate() {
    var L0 = null; try { L0 = JSON.parse(ls('earn:list') || 'null'); } catch (z) {}
    if (!L0 || !L0.nights) return;
    st.labels = L0.labels || {}; st.nights = L0.nights; st.stale = L0.at;
    st.nights.forEach(function (x) { if (st.by[x.night]) return; try { var c = JSON.parse(ls('earn:' + x.night) || 'null'); if (c && c.d) st.by[x.night] = c.d; } catch (z) {} });
    try { var g = JSON.parse(ls('earn:garb') || 'null'); if (g && !st.garb) st.garb = g.d; } catch (z) {}
    try { var cg = JSON.parse(ls('earn:ctpg') || 'null'); if (cg && !st.ctpg) st.ctpg = cg.d; } catch (z) {}
  }
  function load() {
    if (st.busy || !window.RL || !RL.get) return;
    if (!st.nights) hydrate();
    st.busy = true;
    RL.get('garbage', '&season=1').then(function (j) { st.garb = j.nights || []; ls('earn:garb', JSON.stringify({ d: st.garb, at: Date.now() })); }, function () { st.garb = st.garb || []; }).then(function () { if (st.nights && !st.busy) { render(); boardAgain(); } });   // Nov 25: Garbage nights
    RL.get('ctp', '&games=1').then(function (j) { st.ctpg = j.games || []; ls('earn:ctpg', JSON.stringify({ d: st.ctpg, at: Date.now() })); }, function () { st.ctpg = st.ctpg || null; }).then(function () { if (st.nights && !st.busy) { render(); boardAgain(); } });   // Dec 3: CTP games
    RL.get('rounds').then(function (j) {
      st.labels = {}; (j.nights || []).forEach(function (x) { st.labels[x.night] = x.label; });
      st.nights = (j.nights || []).filter(function (x) { return x.type === 'League' || x.type === 'Casual'; }).sort(function (a, b) { return a.night < b.night ? -1 : 1; });
      ls('earn:list', JSON.stringify({ at: Date.now(), nights: st.nights, labels: st.labels }));
      return Promise.all(st.nights.map(function (x, i) {
        var c = null; try { c = JSON.parse(ls('earn:' + x.night) || 'null'); } catch (z) {}
        var newest = i >= st.nights.length - 2;   // older nights never change; the last two are re-read every 10 minutes
        if (x.type === 'Casual' && c && c.d && !(c.d.team && c.d.team.cfg) && Date.now() - c.at > 600000) c = null;   // a casual night's setup arrives when Ty finishes the night
        if (c && c.d && (!newest || Date.now() - c.at < 600000)) { st.by[x.night] = c.d; return null; }
        if (c && c.d) st.by[x.night] = c.d;
        return RL.get('boardpast', '&night=' + encodeURIComponent(x.night)).then(function (d) { if (d && d.field) { st.by[x.night] = d; ls('earn:' + x.night, JSON.stringify({ d: d, at: Date.now() })); } }, function () {});
      }));
    }, function () { st.err = true; st.nights = st.nights || []; }).then(function () { st.busy = false; st.stale = 0; st.at = Date.now(); render(); boardAgain(); });
  }

  function compute() {
    var d = window.data || {}, members = (d.standings || []).map(function (x) { return x.player; }).filter(Boolean);
    EX_MEMBERS.forEach(function (p) { if (members.indexOf(p) < 0) members.push(p); });
    var L = [], carry = 0, pIdx = 0, noTeam = [], NM = {};   // NM: per-night results for the Nightly summaries (Dec 6)
    function add(n, l, g, p, won, paid) { if (skipNight(n)) return; if (won || paid) L.push({ n: n, l: l, g: g, p: p, won: won || 0, paid: paid || 0 }); }
    (st.nights || []).forEach(function (x) {
      if (skipNight(x.night)) return;
      var b = st.by[x.night], f = (b && b.field) || []; if (!f.length) return;
      var names = f.map(function (r) { return r.player; }), n = names.length, by = {}; f.forEach(function (r) { by[r.player] = r; });
      // Dec 4: a casual night only has money if it was set up in Admin > Night setup (its team snapshot carries cfg):
      // pots and the tie rule come from that setup, and there's no putting pot.
      var cas = x.type === 'Casual', cfg = cas ? (b.team && b.team.cfg) : null;
      if (cas && !cfg) return;
      // Dec 24: a casual night finished in the new setup brings its money along, bet by bet, the same as Settle up. Then nothing is worked out here.
      var M = cas && b.team && b.team.money, put = M ? function () {} : add, miss = function () { if (!M) noTeam.push(x); };
      if (M) ['net', 'team', 'skins', 'wolf', 'sputt', 'h2h'].forEach(function (g) { Object.keys(M[g] || {}).forEach(function (p) { add(x.night, x.label, g, p, Number(M[g][p][0]) || 0, Number(M[g][p][1]) || 0); }); });
      var buyNet = cas ? Number((cfg.pots || {}).low) || 0 : BUY.net, buyTeam = cas ? Number((cfg.pots || {}).team) || 0 : BUY.team;
      var tbKeys = cas ? ((cfg.tie || {}).team === 'split' ? [] : (cfg.tb || []).filter(function (k) { return (k === 'net' && !oneBallFmt(cfg.fmt)) || k === 'putts'; })) : ['net', 'putts'];
      // low net
      var nets = f.filter(function (r) { return num(r.net) !== null; }), low = Math.min.apply(null, nets.map(function (r) { return num(r.net); }));
      var nw = nets.filter(function (r) { return num(r.net) === low; }).map(function (r) { return r.player; });
      if (buyNet) names.forEach(function (p) { put(x.night, x.label, 'net', p, nw.indexOf(p) >= 0 ? buyNet * n / nw.length : 0, buyNet); });
      var nm = NM[x.night] = { type: x.type, net: nw.length ? { low: low, winners: nw, pot: buyNet * n, buy: buyNet, each: buyNet && nw.length ? buyNet * n / nw.length : 0 } : null };
      // team game
      var tm = (b && b.team) || TEAM_FIX[x.night];
      if (cas && !buyTeam) { /* no team pot that night */ }
      else if (cas && cfg.sides === 'six') {
        // Dec 5 (Ty): Six-six-six: three six-hole bets; the result was saved at Finish the night (won / paid a man).
        var sx = tm && tm.six;
        if (sx && sx.won) (cfg.six || []).forEach(function (p) { put(x.night, x.label, 'team', p, Number(sx.won[p]) || 0, Number(sx.paid) || buyTeam * 3); });
        else miss();
      } else if (cas && cfg.fmt === 'ass') {
        // Dec 5 (Ty): ASS: most points takes the pot; the result was saved at Finish the night (won / paid a man).
        var as = tm && tm.ass;
        if (as && as.won) [].concat.apply([], cfg.teams || []).forEach(function (p) { put(x.night, x.label, 'team', p, Number(as.won[p]) || 0, Number(as.paid) || buyTeam); });
        else miss();
      } else if (tm && tm.teams && tm.teams.length) {
        var sc = tm.teams.map(function (t) { return num(t.score); }).filter(function (v) { return v !== null; }), low = tm.game && window.teamLowWins ? window.teamLowWins(tm.game, tm.scoring) : tm.lowWins !== false, best = low ? Math.min.apply(null, sc) : Math.max.apply(null, sc);
        var top = tm.teams.filter(function (t) { return num(t.score) === best; });
        tbKeys.forEach(function (k) {
          if (top.length < 2) return;
          var one = cas && oneBallFmt(cfg.fmt);   // scramble: each partner's row holds the team's number, count it once
          var v = top.map(function (t) { var s = 0, ok = true; String(t.players).split('/').slice(0, one ? 1 : 99).forEach(function (p) { var q = by[p.trim()], z = q ? num(q[k]) : null; if (z === null) ok = false; else s += z; }); return ok ? s : null; });
          if (v.some(function (z) { return z === null; })) return;
          var m = Math.min.apply(null, v); top = top.filter(function (t, i) { return v[i] === m; });
        });
        var share = {}; top.forEach(function (t) { var ps = String(t.players).split('/').map(function (p) { return p.trim(); }); ps.forEach(function (p) { share[p] = (share[p] || 0) + buyTeam * n / top.length / ps.length; }); });
        names.forEach(function (p) { put(x.night, x.label, 'team', p, share[p] || 0, buyTeam); });
        nm.team = { game: tm.game || '', scoring: tm.scoring || '', score: best, teams: top.map(function (t) { return String(t.players).split('/').map(function (p) { return p.trim(); }); }), pot: buyTeam * n, buy: buyTeam, share: share };
      } else miss();
      // Dec 23 (Ty): head-to-heads on a casual night; the result was saved at Finish the night (won / lost per man).
      if (cas && cfg.h2h && b.team.h2h && b.team.h2h.won) names.forEach(function (p) { put(x.night, x.label, 'h2h', p, Number(b.team.h2h.won[p]) || 0, Number((b.team.h2h.lost || {})[p]) || 0); });
      // Dec 4 (Ty): putting side bets on a casual night (low putts / high putts, $ a man each from the setup).
      // Finished rounds only, a tie splits, no carryover; Scramble / Alt Shot: team putts, the winning team splits it.
      if (cas) ['lputt', 'hputt'].forEach(function (k) {
        var buy = Number((cfg.pots || {})[k]) || 0; if (!buy) return;
        var maxT = Math.max.apply(null, f.map(function (r) { return num(r.thru) || 0; }));
        var fin = function (r) { return r && num(r.putts) !== null && (num(r.thru) === null || num(r.thru) >= maxT); };
        var units = oneBallFmt(cfg.fmt) ? (cfg.teams || []).filter(function (t) { return t.length; }).map(function (t) { return { who: t, r: by[t[0]] }; })
          : names.map(function (p) { return { who: [p], r: by[p] }; });
        units = units.filter(function (u) { return fin(u.r); });
        if (!units.length) return;
        var vs = units.map(function (u) { return num(u.r.putts); }), bv = (k === 'hputt' ? Math.max : Math.min).apply(null, vs);
        var win = units.filter(function (u) { return num(u.r.putts) === bv; }), sh = {};
        win.forEach(function (u) { u.who.forEach(function (p) { sh[p] = (sh[p] || 0) + buy * n / win.length / u.who.length; }); });
        names.forEach(function (p) { put(x.night, x.label, 'sputt', p, sh[p] || 0, buy); });
      });
      // nightly putting pot
      var pf = f.filter(function (r) { return num(r.putts) !== null; });
      if (!cas && x.night >= PUTT_START && pf.length) {
        var high = pIdx % 2 === 1; pIdx++;
        var pot = carry + BUY.putt * n, pv = pf.map(function (r) { return num(r.putts); }), bestP = high ? Math.max.apply(null, pv) : Math.min.apply(null, pv);
        var pw = pf.filter(function (r) { return num(r.putts) === bestP; }).map(function (r) { return r.player; });
        nm.putt = { high: high, best: bestP, winners: pw, pot: pot, buy: BUY.putt, carryIn: carry };
        names.forEach(function (p) { add(x.night, x.label, 'putt', p, pw.length === 1 && pw[0] === p ? pot : 0, BUY.putt); });
        carry = pw.length === 1 ? 0 : pot;
      }
    });
    // Garbage (Nov 25): $1 a player on each finished Garbage night; a single leader takes the pot, a tie carries it.
    var gCarry = 0;
    (st.garb || []).filter(function (x) { return x.status === 'Final' && !skipNight(x.night); }).sort(function (a, b) { return a.night < b.night ? -1 : 1; }).forEach(function (x) {
      var lab = (st.labels || {})[x.night] || x.label, win = x.result === 'Win' && x.winners.length === 1 ? x.winners[0] : '';
      (x.players || []).forEach(function (p) { add(x.night, lab, 'garb', p, p === win ? x.pot : 0, 1); });
      gCarry = win ? 0 : x.pot;
    });
    // CTP games (Dec 3): one row per finished game on the sheet's CTP Games tab.
    var fed = {};
    (st.ctpg || []).forEach(function (g) {
      fed[g.id] = true;
      var lab = (st.labels || {})[g.night] || ('CTP game · ' + g.night);
      Object.keys(g.net || {}).forEach(function (p) { add(g.night, lab, 'ctp', p, Number((g.won || {})[p]) || 0, Number((g.paid || {})[p]) || 0); });
    });
    EXTRA.forEach(function (x) { if (!x.gid || !fed[x.gid]) add(x.n, x.l, x.g, x.p, x.won, x.paid); });
    if (SEASON_SETTLED) feePayers(members).forEach(function (p) { add('', 'Season entry', 'season', p, 0, BUY.season); });
    var T = {}; members.forEach(function (p) { T[p] = { p: p, won: 0, paid: 0, g: {}, rows: [] }; });
    L.forEach(function (r) { var t = T[r.p]; if (!t) return; t.won += r.won; t.paid += r.paid; var g = t.g[r.g] = t.g[r.g] || { won: 0, paid: 0 }; g.won += r.won; g.paid += r.paid; t.rows.push(r); });
    // Roost GDP (Dec 3, Ty): like GDP's spending approach, every dollar spent this season: all buy-ins into every pot
    // (guests too) plus the season entries. Winnings aren't added on top: they're the same dollars changing hands.
    var spent = 0; L.forEach(function (r) { if (r.g !== 'season') spent += r.paid; });
    var gdp = { games: spent, entries: BUY.season * feePayers(members).length, hio: window.hioAmount ? hioAmount() : 0 };   // + Hole in One Fund (Dec 3)
    return { members: members, T: T, carry: carry, gCarry: gCarry, noTeam: noTeam, gdp: gdp, NM: NM, L: L };
  }
  function seasonProj(p) {   // regular-season money if it ended today (ties on points share the places they cover)
    var s = ((window.data || {}).standings || []).filter(function (x) { return num(x.pts) !== null; }), mine = s.filter(function (x) { return x.player === p; })[0]; if (!mine) return null;
    var mp = num(mine.pts), above = s.filter(function (x) { return num(x.pts) > mp; }).length, tied = s.filter(function (x) { return num(x.pts) === mp; }).length, pot = 0;
    for (var i = above; i < above + tied; i++) pot += SEASON_PAY[i] || 0;
    return { place: (tied > 1 ? 'T' : '') + (above + 1), amt: pot / tied };
  }

  function render() {
    var el = document.getElementById('earnbody'); if (!el) return;
    if (!st.nights) { el.innerHTML = window.rlLoading ? rlLoading('Adding up the season…') : '<div class="card empty">Adding up the season…</div>'; return; }
    var c = compute(), y = me(), rows = c.members.map(function (p) { return c.T[p]; });
    var SK = { p: function (r) { return r.p; }, won: function (r) { return r.won; }, paid: function (r) { return r.paid; }, net: function (r) { return r.won - r.paid; } };
    // Nov 24: every header sorts; tap the same header again to flip the order.
    rows.sort(function (a, b) { return (b.won - b.paid) - (a.won - a.paid) || b.won - a.won || a.p.localeCompare(b.p); });
    // Nov 24: ties share a place, shown T# like the other leaderboards (same net = tied, to the cent).
    rows.forEach(function (r, i) {
      var v = Math.round((r.won - r.paid) * 100), same = rows.filter(function (o) { return Math.round((o.won - o.paid) * 100) === v; }).length;
      r.rk = i + 1; r.pl = rows.filter(function (o) { return Math.round((o.won - o.paid) * 100) > v; }).length + 1; r.pll = (same > 1 ? 'T' : '') + r.pl;
    });
    if (st.sort !== 'net' || st.dir !== -1) rows.sort(function (a, b) {
      var k = st.sort === 'rk' ? function (r) { return r.rk; } : SK[st.sort], x = k(a), z = k(b);
      var c = typeof x === 'string' ? x.localeCompare(z) : x - z;
      return c * st.dir || a.rk - b.rk;
    });
    if (st.open && c.T[st.open]) { el.innerHTML = detail(c, c.T[st.open]); return; }
    var hero = '', my = c.T[y];
    if (my) {
      var rk = rows.slice().sort(function (a, b) { return (b.won - b.paid) - (a.won - a.paid); }), pos = rk.filter(function (r) { return r.won - r.paid > my.won - my.paid; }).length + 1, nv = my.won - my.paid;
      var nights = {}; my.rows.forEach(function (r) { if (r.n) { nights[r.n] = nights[r.n] || { l: r.l, v: 0 }; nights[r.n].v += r.won - r.paid; } });
      var bn = Object.keys(nights).map(function (k) { return nights[k]; }).sort(function (a, b) { return b.v - a.v; })[0];
      var myr = rows.filter(function (r) { return r.p === y; })[0]; if (myr && myr.pll) pos = myr.pll;
      hero = '<div class="gb-lead ern-hero' + (nv >= 0 ? ' fin' : ' dn') + '"><div><span class="gb-k">Your season · ' + e(y) + '</span><small>Won ' + usd(my.won) + ' · paid in ' + usd(my.paid) + '</small><small>' + pos + ' of ' + rows.length + (bn && bn.v > 0 ? ' · best night ' + e(String(bn.l).split(' · ')[0]) + ' (+' + usd(bn.v) + ')' : '') + '</small></div><div class="gb-big">' + (nv > 0 ? '+' : nv < 0 ? '−' : '') + usd(nv) + '<small>net</small></div></div>';
    }
    var gd = c.gdp, gdpT = '<div class="card ern-gdp"><span class="gb-k">Roost GDP</span><b>$' + Math.round(gd.games + gd.entries + gd.hio).toLocaleString('en-US') + '</b>' +
      '<small>' + usd(gd.games) + ' games</small><small>' + usd(gd.entries) + ' entries</small>' + (gd.hio ? '<small>$' + Math.round(gd.hio).toLocaleString('en-US') + ' ace fund</small>' : '') + '</div>';
    hero = '<div class="ern-top2' + (hero ? '' : ' solo') + '">' + hero + gdpT + '</div>' + (window.hioTile ? hioTile() : '');
    var seg = '';
    function th(k, lab, cls) { var on = st.sort === k; return '<th' + (cls ? ' class="' + cls + '"' : '') + (on ? ' aria-sort="' + (st.dir > 0 ? 'ascending' : 'descending') + '"' : '') + '><button type="button" data-earnsort="' + k + '"' + (on ? ' class="on"' : '') + '>' + lab + (on ? (st.dir > 0 ? ' ▲' : ' ▼') : '') + '</button></th>'; }
    var tbl = '<table class="ern-t"><tr>' + th('rk', '#', 'l p') + th('p', 'Player', 'l') + th('won', 'Won') + th('paid', 'Paid in') + th('net', 'Net') + '</tr>' + rows.map(function (r, i) {
      return '<tr' + (r.p === y ? ' class="me"' : '') + '><td class="l p">' + r.pll + '</td><td class="l"><button type="button" data-earn="' + e(r.p) + '">' + e(r.p) + ' <i>›</i></button></td><td>' + usd(r.won) + '</td><td class="m">' + usd(r.paid) + '</td><td class="b">' + net$(r.won - r.paid) + '</td></tr>';
    }).join('') + '</table>';
    var payers = feePayers(c.members), waived = c.members.filter(function (p) { return payers.indexOf(p) < 0; }), pool = BUY.season * payers.length;
    var left = (c.carry || c.gCarry ? '<div class="card ern-left"><div class="bbb-sh">Still to be won</div>' + (c.carry ? '<div><span>Putting pot carried over</span><b>' + usd(c.carry) + '</b></div>' : '') + (c.gCarry ? '<div><span>Garbage pot carried over</span><b>' + usd(c.gCarry) + '</b></div>' : '') + '</div>' : '') +
      '<div class="card ern-left"><div class="bbb-sh">Season prize pool</div><div><span>Entry: ' + usd(BUY.season) + ' × ' + payers.length + ' players, all paid <i class="ern-ok">✓</i>' + (waived.length ? ' (' + waived.map(e).join(', ') + ' waived)' : '') + '</span><b>' + usd(pool) + '</b></div>' +
      '<div class="sub"><span>Regular season (1st / 2nd / 3rd)</span><span>' + usd(SEASON_PAY[0] + SEASON_PAY[1] + SEASON_PAY[2]) + '</span></div><div class="sub"><span>Playoffs</span><span>' + usd(PLAYOFF_POOL) + '</span></div>' +
      '<small>Entries and prizes are added to everyone\'s Net when the prizes are paid.</small></div>';
    var note = '<div class="ern-note">Net = money won minus money paid in. Counts low net, team game, the nightly putting pot, Garbage, the CTP game and the pots on casual nights. Roost GDP = every dollar spent this season: all buy-ins into every pot (guests too), the season entries and the Hole in One Fund.' +
      (c.noTeam.length ? ' Team game results weren\'t saved for ' + c.noTeam.map(function (x) { return e(String(x.label).split(' · ')[0]); }).join(' and ') + ', so the team game isn\'t counted on ' + (c.noTeam.length > 1 ? 'those nights' : 'that night') + '.' : '') + ' Tap a player for the breakdown.' + (st.err ? ' Couldn\'t reach the server just now; showing what\'s saved on this phone.' : '') + '</div>';
    var stale = st.stale && st.busy ? '<div class="ern-stale">Showing totals from ' + e(new Date(st.stale).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })) + '. Checking for changes…</div>' : '';
    el.innerHTML = stale + hero + '<div class="ern-h"><span class="bbb-sh">All players</span>' + seg + '</div><div class="card ern-c">' + tbl + '</div>' + left + note;
  }
  function detail(c, t) {
    var nv = t.won - t.paid;
    var g = '<table class="ern-t"><tr><th class="l">By game</th><th>Won</th><th>Paid in</th><th>Net</th></tr>' + GAMES.map(function (k) {
      if (k[0] === 'season' && FEE_WAIVED.indexOf(t.p) >= 0) return '<tr><td class="l g">Season entry <i class="ern-ok">waived</i></td><td class="m">–</td><td class="m">–</td><td class="m">–</td></tr>';
      if (k[0] === 'season' && !SEASON_SETTLED) return '<tr><td class="l g">Season entry <i class="ern-ok">✓ paid</i></td><td class="m">–</td><td class="m">' + usd(BUY.season) + '</td><td class="m">later</td></tr>';
      var x = t.g[k[0]]; return '<tr><td class="l g">' + k[1] + '</td>' + (x ? '<td>' + (x.won ? usd(x.won) : '–') + '</td><td class="m">' + (x.paid ? usd(x.paid) : '–') + '</td><td class="b">' + net$(x.won - x.paid) + '</td>' : '<td class="m">–</td><td class="m">–</td><td class="m">–</td>') + '</tr>';
    }).join('') + '<tr class="tot"><td class="l">Total</td><td>' + usd(t.won) + '</td><td class="m">' + usd(t.paid) + '</td><td class="b">' + net$(nv) + '</td></tr></table>';
    var by = {}, keys = [];
    t.rows.forEach(function (r) { var k = r.n + '|' + r.l; if (!by[k]) { by[k] = { n: r.n, l: r.l, v: 0, parts: [] }; keys.push(k); } by[k].v += r.won - r.paid; var lab = { net: 'Low net', team: 'Team', putt: 'Putting', garb: 'Garbage', ctp: 'CTP game', season: 'Regular season and playoffs buy-in' }[r.g] || r.g, d = r.won - r.paid; by[k].parts.push(r.g === 'season' ? lab : lab + ' ' + (d > 0 ? '+' : d < 0 ? '−' : '') + usd(d)); });
    var nights = keys.map(function (k) { return by[k]; }).sort(function (a, b) { return (b.n || '0') < (a.n || '0') ? -1 : 1; }).map(function (x) {
      return '<div class="card ern-n"><div><b>' + e(x.l) + '</b><b class="num">' + net$(x.v) + '</b></div><small>' + x.parts.map(e).join(' · ') + '</small></div>';
    }).join('');
    var pr = seasonProj(t.p), proj = pr ? '<div class="card ern-left ern-proj"><div class="bbb-sh">Season money · not counted yet</div><div><span>Entry paid</span><b class="ern-0">−' + usd(BUY.season) + '</b></div><div><span>If it ended today: ' + e(pr.place) + ' in the regular season</span><b class="' + (pr.amt ? 'ern-up' : 'ern-0') + '">' + (pr.amt ? '+' : '') + usd(pr.amt) + '</b></div></div>' : '';
    return '<div class="ern-top"><button type="button" class="bbb-back" data-earn="">‹ All players</button><b>' + e(t.p) + '</b><b class="num">' + net$(nv) + '</b></div><div class="card ern-c">' + g + '</div><div class="gb-h">By night</div>' + nights + proj;
  }
  // Dec 6 (Ty): Nightly summaries for a finished night: low net, team game and putting pot results with the money,
  // plus the signed-in player's total for the night (every game that night). Same math as this page, so they agree.
  // Returns null until the season's nights have loaded (the board re-draws when they arrive).
  // Dec 26 (Ty): a past night's money, bet by bet, for Settle up: { men, games: [{ k, net: { name: dollars } }] }. Closest to the pin isn't in it
  // (it's played at the end of the night and settled on its own). null = still loading.
  window.nightLedger = function (night) {
    if (!st.nights || st.garb === undefined) { load(); return null; }
    var x = st.nights.filter(function (q) { return q.night === night; })[0], b = st.by[night];
    if (!st.busy && Date.now() - (st.at || 0) > 120000) load();
    if (!x) return st.busy ? null : { men: [], games: [] };
    if (!b) return st.busy ? null : { men: [], games: [], err: true };
    var c = compute(), by = {}, G = [];
    c.L.forEach(function (r) { if (r.n !== night || r.g === 'ctp') return; var g = by[r.g]; if (!g) G.push(g = by[r.g] = { k: r.g, net: {} }); g.net[r.p] = (g.net[r.p] || 0) + r.won - r.paid; });
    return { men: (b.field || []).map(function (r) { return r.player; }).filter(function (p) { return G.some(function (g) { return p in g.net; }); }), games: G, noTeam: c.noTeam.some(function (q) { return q.night === night; }) };
  };
  // Dec 27 (Ty): what each man made or lost at closest to the pin that night, or null if there was none. Settle up leaves it out, so the board says so.
  window.nightCtp = function (night) {
    if (!st.nights) return null; var o = null; compute().L.forEach(function (r) { if (r.n === night && r.g === 'ctp') { o = o || {}; o[r.p] = (o[r.p] || 0) + r.won - r.paid; } }); return o;
  };
  window.nightMoney = function (night) {
    if (!st.nights) { load(); return null; }
    var c = compute(), r = c.NM[night]; if (!r) return null;
    var y = me(), v = 0, any = false, w = 0, pd = 0, g = [];
    c.L.forEach(function (x) { if (x.n === night && x.p === y) { v += x.won - x.paid; w += x.won; pd += x.paid; any = true; if (g.indexOf(x.g) < 0) g.push(x.g); } });
    var out = {}; for (var k in r) out[k] = r[k]; out.mine = any ? v : null;
    out.mineWon = any ? w : null; out.minePaid = any ? pd : null; out.mineGames = g; var cp = nightCtp(night); out.mineCtp = cp && y in cp ? cp[y] : null;   // Dec 8: the Tonight card's Money tile uses these
    return out;
  };
  // Dec 6 (Ty): Head2Head summary: each player's record and place through a night (W 3 pts, T 1, like the standings).
  // One-way matches and one-way makeups count for player A only. A match where only one player posted is a win for him
  // (the sheet counts it that way, e.g. Jeff v Broadwater, Nov 5). Returns null until the season's nights have loaded.
  window.recordThrough = function (night) {
    if (!st.nights) { load(); return null; }
    var members = (((window.data || {}).standings) || []).map(function (x) { return x.player; }).filter(Boolean), R = {};
    members.forEach(function (p) { R[p] = { w: 0, l: 0, t: 0, pts: 0 }; });
    function rec(p, n, res) { var r = R[p]; if (!r) return; r[res]++; r.pts += res === 'w' ? 3 : res === 't' ? 1 : 0; }
    (st.nights || []).forEach(function (x) {
      if (x.type !== 'League' || x.night > night) return;
      ((st.by[x.night] || {}).matches || []).forEach(function (m) {
        var a = num(m.a.pts), b = num(m.b.pts); if (a === null && b === null) return;
        if (a === null) a = -1; if (b === null) b = -1;   // only one posted: he wins
        var one = m.kind === 'oneway' || m.kind === 'makeup';
        rec(m.a.name, x.night, a > b ? 'w' : a < b ? 'l' : 't');
        if (!one) rec(m.b.name, x.night, b > a ? 'w' : b < a ? 'l' : 't');
      });
    });
    Object.keys(R).forEach(function (p) {
      var r = R[p], above = 0, same = 0;
      Object.keys(R).forEach(function (q) { if (R[q].pts > r.pts) above++; else if (R[q].pts === r.pts) same++; });
      r.place = above + 1; r.tied = same > 1;
    });
    return R;
  };
  window.renderEarnings = function () {
    render(); if (!st.nights || Date.now() - (st.at || 0) > 300000) load();
    if (window.hioLoad) hioLoad(false, function () { var el = document.getElementById('earnings'); if (el && !el.classList.contains('hide')) render(); });   // Dec 3
  };
  document.addEventListener('click', function (ev) {
    var t = ev.target.closest && ev.target.closest('[data-earn],[data-earnsort]'); if (!t) return;
    if (t.hasAttribute('data-earnsort')) { var k = t.getAttribute('data-earnsort'); if (st.sort === k) st.dir = -st.dir; else { st.sort = k; st.dir = (k === 'p' || k === 'rk') ? 1 : -1; } } else { st.open = t.getAttribute('data-earn'); window.scrollTo(0, 0); }
    render();
  });
})();
