/*
 * Live board (Nov 23, 2026): tonight's scorecards and the Board's Individual list come from Supabase,
 * pushed to the phone the moment a score is saved (Realtime). Everything else still comes from the
 * league sheet's feed (Apps Script), which keeps its normal refresh.
 *
 * How scores get to Supabase: every save (phone, GSPro agent, old page) still goes through the sheet,
 * and the sheet mirrors Tonight to Supabase straight away (apps-script supabase-sync.gs, called from boardBust_).
 *
 * Off switches: Supabase table app_config, key live_board = false (all phones), or ?live=0 / localStorage roostLive=0
 * (one phone). If Supabase is slow or down the page just shows the sheet's numbers.
 * Test on a night that isn't today: ?livetest=1.
 */
(function () {
  var SUPA_URL = 'https://mrnoxorwnhudckkipuzj.supabase.co';
  var SUPA_KEY = 'sb_publishable_RjEOU1CRWGx2p8wyZW4z_g_-o-crpD0'; // read-only public key
  var SUPA_JS = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.min.js';
  var st = { night: null, rows: null, lastD: null, lastOk: null, client: null, chan: null, chanNight: null, timer: null, active: false };

  function qs(k) { return new RegExp('[?&]' + k + '=1').test(location.search); }
  function localOff() {
    if (/[?&]live=0/.test(location.search)) return true;
    try { return localStorage.getItem('roostLive') === '0'; } catch (e) { return false; }
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function today() { var d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function str(v) { return v === null || v === undefined ? '' : String(v); }
  function rest(path) {
    return fetch(SUPA_URL + '/rest/v1/' + path, { headers: { apikey: SUPA_KEY, Authorization: 'Bearer ' + SUPA_KEY }, cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('supabase ' + r.status); return r.json(); });
  }
  function timeout(p, ms) {
    return Promise.race([p, new Promise(function (_, no) { setTimeout(function () { no(new Error('timeout')); }, ms); })]);
  }

  // Returns the rows for the open night, or null when the live board shouldn't be used.
  function fetchBoard() {
    return Promise.all([
      rest('app_config?key=eq.live_board&select=value'),
      rest('nights?status=eq.open&select=id,night_date&order=night_date.desc&limit=1')
    ]).then(function (a) {
      var on = !a[0].length || a[0][0].value !== false;
      st.night = a[1][0] || null;
      if (!on || !st.night) return null;
      if (st.night.night_date !== today() && !qs('livetest')) return null;
      return rest('board_scores?night_id=eq.' + st.night.id +
        '&select=name,tees,course_handicap,hole,par,stroke_index,strokes,gross,net,points,putts,penalties,mulligans&order=name,hole');
    });
  }

  // Sheet feed + Supabase rows -> the same shapes the page already draws (data.cards, data.field).
  function merge(d0, rows) {
    var d = JSON.parse(JSON.stringify(d0));
    var by = {}, order = [];
    rows.forEach(function (r) {
      if (!by[r.name]) { by[r.name] = {}; order.push(r.name); }
      by[r.name][r.hole] = r;
    });
    function hole(h, r) {
      if (!r) return h;
      var has = r.gross !== null && r.gross !== undefined;
      h.g = str(r.gross);
      h.s = str(r.strokes);
      h.n = has ? str(r.net) : '';
      h.p = has ? str(r.points) : '';
      h.pt = r.putts === null || r.putts === undefined ? '' : r.putts;
      h.m = r.mulligans || '';
      h.pen = r.penalties || '';
      return h;
    }
    var seen = {};
    d.cards = (d.cards || []).map(function (c) {
      var mine = by[c.name];
      if (!mine) return c;
      seen[c.name] = true;
      c.holes = (c.holes || []).map(function (h) { return hole(h, mine[h.hole]); });
      return c;
    });
    order.forEach(function (name) {   // on Supabase's card but not yet in the sheet's feed
      if (seen[name]) return;
      var hs = Object.keys(by[name]).map(function (k) { return by[name][k]; }).sort(function (a, b) { return a.hole - b.hole; });
      d.cards.push({
        name: name, tees: hs[0].tees, hcp: str(hs[0].course_handicap),
        holes: hs.map(function (r) { return hole({ hole: r.hole, par: str(r.par), idx: str(r.stroke_index) }, r); })
      });
    });
    d.field = order.map(function (name) {
      var hs = Object.keys(by[name]).map(function (k) { return by[name][k]; }).filter(function (r) { return r.gross !== null && r.gross !== undefined; });
      if (!hs.length) return null;
      var sum = function (k) { return hs.reduce(function (a, r) { return a + (Number(r[k]) || 0); }, 0); };
      var anyPutts = hs.some(function (r) { return r.putts !== null && r.putts !== undefined; });
      return { player: name, thru: String(hs.length), net: String(sum('net')), pts: String(sum('points')), putts: anyPutts ? String(sum('putts')) : '' };
    }).filter(Boolean);
    // Dec 8: Head2Head live. Pairings, one-way flags and strokes come from the sheet feed (fixed for the night); each
    // side's Stableford total and Thru come from Supabase. A side is only replaced when the sheet's number is blank or
    // equals that player's own total on tonight's sheet card, so a makeup side scored from another night keeps the sheet's number.
    var sheetPts = {};
    (d0.field || []).forEach(function (f) { sheetPts[f.player] = str(f.pts); });
    var live = {};
    order.forEach(function (name) {
      var all = Object.keys(by[name]).map(function (k) { return by[name][k]; });
      var hs = all.filter(function (r) { return r.gross !== null && r.gross !== undefined; });
      if (!hs.length) return;
      var pts = hs.reduce(function (a, r) { return a + (Number(r.points) || 0); }, 0);
      live[name] = { pts: String(pts), thru: hs.length >= all.length ? 'F' : 'Thru ' + hs.length };
    });
    (d.matches || []).forEach(function (m) {
      [['a', 'ap', 'aThru'], ['b', 'bp', 'bThru']].forEach(function (k) {
        var n = m[k[0]], L = live[n];
        if (!L) return;
        var cur = str(m[k[1]]);
        if (cur !== '' && cur !== (sheetPts[n] === undefined ? cur : sheetPts[n])) return;   // scored from another night
        m[k[1]] = L.pts; m[k[2]] = L.thru;
      });
    });
    liveVegas(d, by);
    d.liveSource = 'supabase';
    return d;
  }

  // Dec 8: Team tab live from Supabase, every Team Game format. Same math as the Team Game tab (row 12 "Team score",
  // row 13 Bird Flip flags, rows 44-59 helpers for Team Skins and Low Ball/Low Total, W12 total):
  //  - each player's value per hole = net (Scoring = Net; Tonight E50:V65) or Stableford points (else; E70:V85);
  //  - a hole scores only when every listed player has a value and the team has the game's minimum players;
  //  - Min/Max/Sum/Avg, Vegas lo*10+hi, Reverse hi*10+lo, Bird Flip (team birdie: every player, 2+, at net <= par-1 or
  //    3+ points; teams without one flip where another team has one), 3 Man Vegas lo*100+2nd-highest*10+hi,
  //    Alt-Min-Max (even hole lo, odd hi), Min-Max (even hi, odd lo), Daytona (Net: lo<=par, else hi>=2 → lo*10+hi,
  //    otherwise hi*10+lo), Money Ball (rotating player counts double + best of the rest), Team Skins (best ball or
  //    combined, carry-overs; only once every team has finished the hole, and holes in a row), Low Ball/Low Total
  //    (1 point low ball + 1 point low total, split on ties);
  //  - total = sum of the counted holes (Low Ball/Low Total rounded to 2 places).
  // Players not on Supabase's card (the ghost placeholder before the spin) keep the sheet's values. Unknown games keep
  // the sheet's numbers.
  // Switched on: checked against posted nights (Vegas Dec 7, Alt-Min-Max Nov 19, Team Skins - Best Ball Nov 28) and the
  // simple variants that share their math. The rest are written below but stay on the sheet's numbers until one has
  // been played and compared: add them here then.
  var GAMES = { 'Min': 1, 'Max': 1, 'Sum': 1, 'Vegas': 1, 'Reverse Vegas': 1, 'Vegas Bird Flip': 1, '3 Man Vegas': 1,
    'Alt-Min-Max': 1, 'Min-Max': 1, 'Team Skins - Best Ball': 1 };
  // Not yet compared: 'Avg', 'Daytona', 'Money Ball', 'Team Skins - Combined Score', 'Low Ball/Low Total'.
  function rnd(v, p) { var m = Math.pow(10, p); return Math.round(v * m) / m; }
  function liveVegas(d, by) {
    var td = d.teamDetail;
    if (!td || !GAMES[td.game] || !td.holes || !td.teams || !td.teams.length) return;
    var game = String(td.game), net = String(td.scoring) !== 'Stableford', min = Number(td.minPlayers) || 1;
    var holes = td.holes, nH = holes.length, nT = td.teams.length;
    var num = function (s) { return s === '' || s === null || s === undefined || isNaN(Number(s)) ? null : Number(s); };
    var val = function (r) {
      if (!r || r.gross === null || r.gross === undefined) return '';
      var v = net ? r.net : r.points;
      return v === null || v === undefined ? '' : String(v);
    };
    td.teams.forEach(function (t) {
      (t.players || []).forEach(function (p) {
        var mine = by[p.name];
        if (mine) p.scores = holes.map(function (h) { return val(mine[h.hole]); });
      });
    });
    // Range of "Holes counted" (rows 55/57, Money Ball start).
    var m = /(\d+)-(\d+)/.exec(String(td.counted || '')), lo0 = m ? +m[1] : 1, hi0 = m ? +m[2] : 99;
    var inRange = holes.map(function (h) { return h.hole >= lo0 && h.hole <= hi0; });
    var elig = td.teams.map(function (t) { var n = (t.players || []).length; return n > 0 && n >= min; });
    var sc = td.teams.map(function (t, k) {   // per hole: the team's values in player order, or null
      var ps = t.players || [];
      return holes.map(function (h, i) {
        if (!elig[k]) return null;
        var v = ps.map(function (p) { return num((p.scores || [])[i]); });
        return v.some(function (x) { return x === null; }) ? null : v;
      });
    });
    var MIN = function (a) { return Math.min.apply(null, a); }, MAX = function (a) { return Math.max.apply(null, a); };
    var SUM = function (a) { return a.reduce(function (x, y) { return x + y; }, 0); };
    // Bird Flip flags (row 13).
    var birdie = td.teams.map(function (t, k) {
      return holes.map(function (h, i) {
        var v = sc[k][i], par = num(h.par);
        if (game !== 'Vegas Bird Flip' || !v || v.length < 2) return false;
        return v.every(function (x) { return net ? (par !== null && x <= par - 1) : x >= 3; });
      });
    });
    // Helper rows 44-59 (Team Skins, Low Ball/Low Total).
    var teamsIn = elig.filter(Boolean).length;
    var lowB = td.teams.map(function (t, k) { return holes.map(function (h, i) { var v = sc[k][i]; return !inRange[i] || !v ? null : (net ? MIN(v) : -MAX(v)); }); });
    var totB = td.teams.map(function (t, k) { return holes.map(function (h, i) { var v = sc[k][i]; return !inRange[i] || !v ? null : rnd(net ? SUM(v) / v.length : -SUM(v) / v.length, 6); }); });
    var done = holes.map(function (h, i) { return inRange[i] && teamsIn >= 2 && lowB.filter(function (r) { return r[i] !== null; }).length === teamsIn; });
    var chain = [], win = [], ride = [];
    holes.forEach(function (h, i) {
      chain[i] = done[i] && (i === 0 || !inRange[i - 1] || chain[i - 1]);
      if (!chain[i]) { win[i] = null; ride[i] = null; return; }
      var r = (game === 'Team Skins - Combined Score' ? totB : lowB).map(function (row) { return row[i]; });
      var nums = r.filter(function (x) { return x !== null; }), mn = MIN(nums);
      win[i] = nums.filter(function (x) { return x === mn; }).length === 1 ? r.indexOf(mn) + 1 : 0;
      ride[i] = 1 + (i > 0 && win[i - 1] === 0 && ride[i - 1] !== null ? ride[i - 1] : 0);
    });
    var first = holes.length ? holes[0].hole : 1;
    td.teams.forEach(function (t, k) {
      var total = 0, any = false, ps = t.players || [];
      t.birdie = birdie[k];
      t.team = holes.map(function (h, i) {
        var v = sc[k][i];
        if (!v || !v.length) return '';
        var lo = MIN(v), hi = MAX(v), x = null;
        switch (game) {
          case 'Min': x = lo; break;
          case 'Max': x = hi; break;
          case 'Sum': x = SUM(v); break;
          case 'Avg': x = rnd(SUM(v) / v.length, 6); break;
          case 'Vegas': x = lo * 10 + hi; break;
          case 'Reverse Vegas': x = hi * 10 + lo; break;
          case 'Vegas Bird Flip':
            x = !birdie[k][i] && birdie.some(function (b, j) { return j !== k && b[i]; }) ? hi * 10 + lo : lo * 10 + hi; break;
          case '3 Man Vegas': var s2 = v.slice().sort(function (a, b) { return b - a; }); x = lo * 100 + s2[1] * 10 + hi; break;
          case 'Alt-Min-Max': x = h.hole % 2 === 0 ? lo : hi; break;
          case 'Min-Max': x = h.hole % 2 === 0 ? hi : lo; break;
          case 'Daytona': var par = num(h.par); x = (net ? lo <= par : hi >= 2) ? lo * 10 + hi : hi * 10 + lo; break;
          case 'Money Ball':
            var n = ps.length; if (n < 2) return '';
            var st = Math.max(first, lo0 > 1 ? lo0 : 1), ix = (((h.hole - st) % n) + n) % n;
            var rest = v.filter(function (q, j) { return j !== ix; });
            x = v[ix] * 2 + (net ? MIN(rest) : MAX(rest)); break;
          case 'Team Skins - Best Ball': case 'Team Skins - Combined Score':
            x = chain[i] ? (win[i] === k + 1 ? ride[i] : 0) : null; break;
          case 'Low Ball/Low Total':
            if (!done[i]) { x = null; break; }
            var L = lowB.map(function (r) { return r[i]; }).filter(function (q) { return q !== null; }), G = totB.map(function (r) { return r[i]; }).filter(function (q) { return q !== null; });
            var lm = MIN(L), gm = MIN(G);
            x = (lowB[k][i] === lm ? 1 / L.filter(function (q) { return q === lm; }).length : 0) +
                (totB[k][i] === gm ? 1 / G.filter(function (q) { return q === gm; }).length : 0);
            x = rnd(x, 6); break;
        }
        if (x === null) return '';
        if (h.counted) { total += x; any = true; }
        return String(x);
      });
      t.total = !elig[k] ? '' : any ? String(game === 'Low Ball/Low Total' ? rnd(total, 2) : rnd(total, 6)) : '';
    });
    vegasRun(d, by, num);
    td.liveSource = 'supabase';
  }

  // Dec 24 (Ty): 3 Man Vegas on a three-group league night (one man from each team in each group). The number builds as the
  // groups come in: first man's net in the hundreds; second man in, low in the hundreds and high in the tens; the third man
  // finishes it, and that is the usual low-middle-high. Every team is scored with the same number of men on a hole, so the
  // totals always compare. Same rule as Vegas-Run in the booth (RoostCommentary-Panel.ps1): change both or neither.
  function vegasRun(d, by, num) {
    var td = d.teamDetail; td.run = null;
    if (String(td.game) !== '3 Man Vegas' || String(td.scoring) !== 'Net' || d.roundType === 'Casual' || (d.cards || []).length < 9) return;
    if (td.teams.length < 2 || !td.teams.every(function (t) { return (t.players || []).length === 3; })) return;
    var played = function (n) { var m = by[n] || {}; return Object.keys(m).filter(function (k) { return m[k].gross !== null && m[k].gross !== undefined; }).length; };
    var inn = td.teams.map(function (t) {   // per hole: the nets in, the man furthest round first
      var ps = t.players.map(function (p, j) { return { p: p, j: j, n: played(p.name) }; }).sort(function (a, b) { return b.n - a.n || a.j - b.j; });
      return td.holes.map(function (h, i) { return ps.map(function (x) { return num((x.p.scores || [])[i]); }).filter(function (v) { return v !== null; }); });
    });
    var men = td.holes.map(function (h, i) { return Math.min.apply(null, inn.map(function (t) { return t[i].length; })); });
    if (men.every(function (k) { return k === 3; })) return;   // everyone is in: the usual numbers above are final
    td.teams.forEach(function (t, k) {
      var total = 0, any = false;
      t.team = td.holes.map(function (h, i) {
        var v = inn[k][i].slice(0, men[i]).sort(function (a, b) { return a - b; });
        if (!v.length) return '';
        var x = v.reduce(function (a, q, j) { return a + q * [100, 10, 1][j]; }, 0);
        if (h.counted) { total += x; any = true; }
        return String(x);
      });
      t.total = any ? String(total) : '';
    });
    var top = Math.max.apply(null, men), at = men.filter(function (k) { return k === top; }).length;
    td.run = { men: men, label: !top ? '' : at === men.length ? top + ' of 3 men in' : ['First', 'Second', 'Third'][top - 1] + ' men thru ' + at };
  }

  function badge(on) {
    var el = document.getElementById('rl-live');
    if (!el) {
      var f = document.querySelector('footer');
      if (!f) return;
      f.insertAdjacentHTML('beforeend', '<div id="rl-live" class="rl-who"></div>');
      el = document.getElementById('rl-live');
    }
    el.textContent = on ? 'Live scores ⚡' : '';
  }

  // Realtime: one channel per open night; any change to its scores or players re-draws from the latest sheet feed.
  function loadLib() {
    if (window.supabase && window.supabase.createClient) return Promise.resolve();
    return new Promise(function (ok, no) {
      var s = document.createElement('script');
      s.src = SUPA_JS; s.async = true; s.onload = ok; s.onerror = no;
      document.head.appendChild(s);
    });
  }
  function subscribe() {
    if (!st.night || st.chanNight === st.night.id) return;
    loadLib().then(function () {
      if (!st.client) st.client = window.supabase.createClient(SUPA_URL, SUPA_KEY);
      if (st.chan) { st.client.removeChannel(st.chan); st.chan = null; }
      var nid = st.night.id;
      st.chanNight = nid;
      st.chan = st.client.channel('board-' + nid)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'hole_scores', filter: 'night_id=eq.' + nid }, refresh)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'night_players', filter: 'night_id=eq.' + nid }, refresh)
        .subscribe();
    }).catch(function () { st.chanNight = null; });
  }
  function refresh() {
    clearTimeout(st.timer);
    st.timer = setTimeout(function () {
      if (!st.lastD || !st.lastOk || document.hidden) return;
      fetchBoard().then(function (rows) {
        if (!rows) { st.active = false; badge(false); return; }
        st.rows = rows;
        st.lastOk(merge(st.lastD, rows));
      }).catch(function () {});
    }, 250);
  }
  document.addEventListener('visibilitychange', function () { if (!document.hidden && st.active) refresh(); });

  window.RLLive = {
    // Called by app.js with every sheet feed. Resolves with the feed, live-merged when the live board is on.
    apply: function (d, ok) {
      st.lastD = d; st.lastOk = ok;
      if (localOff()) { badge(false); return Promise.resolve(d); }
      return timeout(fetchBoard(), 2500).then(function (rows) {
        if (!rows) { st.active = false; badge(false); return d; }
        st.rows = rows; st.active = true; badge(true); subscribe();
        return merge(d, rows);
      }, function () { st.active = false; badge(false); return d; });
    },
    _merge: merge,
    state: function () { return { active: st.active, night: st.night, rows: st.rows ? st.rows.length : 0, channel: st.chan ? st.chan.state : null }; }
  };
})();
