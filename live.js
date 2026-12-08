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

  // Dec 8: Team tab live for the Vegas games (Vegas, Reverse Vegas, Vegas Bird Flip), same math as the Team Game tab's
  // "Team score" formula: each player's net score (Scoring = Net) or Stableford points (otherwise) per hole; a hole
  // counts only when every listed player has a number and the team has its minimum players; Vegas = low*10+high,
  // Reverse = high*10+low; Bird Flip: a team is "Birdie" on a hole when every player (2+) is at net birdie or better
  // (Net) / 3+ points (Stableford), and every team without a birdie there flips to high*10+low. Total = sum of the
  // counted holes. Other games keep the sheet's numbers. Players not on Supabase's card keep the sheet's scores.
  var VEGAS = { 'Vegas': 1, 'Reverse Vegas': 1, 'Vegas Bird Flip': 1 };
  function liveVegas(d, by) {
    var td = d.teamDetail;
    if (!td || !VEGAS[td.game] || !td.holes || !td.teams) return;
    var net = String(td.scoring) === 'Net', min = Number(td.minPlayers) || 1;
    var holes = td.holes;
    var val = function (r) {
      if (!r || r.gross === null || r.gross === undefined) return '';
      var v = net ? r.net : r.points;
      return v === null || v === undefined ? '' : String(v);
    };
    td.teams.forEach(function (t) {
      (t.players || []).forEach(function (p) {
        var mine = by[p.name];
        if (!mine) return;
        p.scores = holes.map(function (h) { return val(mine[h.hole]); });
      });
    });
    var num = function (s) { return s === '' || s === null || s === undefined || isNaN(Number(s)) ? null : Number(s); };
    var vals = td.teams.map(function (t) {
      var ps = t.players || [];
      return holes.map(function (h, i) {
        if (ps.length < min) return null;
        var sc = ps.map(function (p) { return num((p.scores || [])[i]); });
        return sc.some(function (x) { return x === null; }) || !sc.length ? null : sc;
      });
    });
    var birdie = td.teams.map(function (t, k) {
      return holes.map(function (h, i) {
        var sc = vals[k][i], par = num(h.par);
        if (td.game !== 'Vegas Bird Flip' || !sc || sc.length < 2) return false;
        return sc.every(function (x) { return net ? (par !== null && x <= par - 1) : x >= 3; });
      });
    });
    td.teams.forEach(function (t, k) {
      var total = 0, any = false;
      t.birdie = birdie[k];
      t.team = holes.map(function (h, i) {
        var sc = vals[k][i];
        if (!sc) return '';
        var lo = Math.min.apply(null, sc), hi = Math.max.apply(null, sc);
        var flip = td.game === 'Reverse Vegas' ||
          (td.game === 'Vegas Bird Flip' && !birdie[k][i] && birdie.some(function (b, j) { return j !== k && b[i]; }));
        var v = flip ? hi * 10 + lo : lo * 10 + hi;
        if (h.counted) { total += v; any = true; }
        return String(v);
      });
      t.total = any ? String(total) : '';
    });
    td.liveSource = 'supabase';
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
