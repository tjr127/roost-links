/*
 * Triples (Ty, Dec 23 and 27, 2026): alternate shot in threes, with twos when he's a man or two short (8 men = 3, 3, 2). Night setup fmt 'tri'.
 * GSPro has no mode for it: normal stroke play, "play out hole" on, and the players are typed Team1, Team2... So the app keeps the men.
 *   Inside a team: tee shots rotate by hole in the order on the Teams page (1st man on the 1st hole of the night, 2nd on the next...),
 *   then the next man round hits. A mulligan or penalty stroke doesn't use up a turn; auto putt putts by itself.
 *   Between teams: honors like a league night: best net on the last hole goes first, ties keep the order from the hole before.
 *   Strokes: a third of the three course handicaps added up, half for a two. Same rules as supabase/turns/order.ts: change both together.
 */
(function () {
  function e(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function num(v) { return v === '' || v === null || v === undefined || isNaN(Number(v)) ? null : Number(v); }
  function on(d) { return !!(d && d.roundType === 'Casual' && d.night && d.night.fmt === 'tri' && (d.night.teams || []).length > 1); }
  /** The team's hitting order on the i-th hole of the night (0 = the first one). */
  function menOn(team, i) { return team.map(function (p, k) { return team[(i + k) % team.length]; }); }
  /** Who hits swing n (1 = the tee shot) on the i-th hole. */
  function man(team, i, n) { return team[(i + n - 1) % team.length]; }
  /** { hole, i, over, rows: [{ t, men, done, state, net, prev }] } from the scorecards, or null. */
  function turns(d) {
    if (!on(d)) return null;
    var T = d.night.teams, card = T.map(function (t) { return (d.cards || []).filter(function (c) { return c.name === t[0]; })[0]; });
    if (card.some(function (c) { return !c; })) return null;
    var H = card[0].holes.map(function (x) { return Number(x.hole); }), at = function (k, i, f) { return num((card[k].holes[i] || {})[f]); };
    var ord = T.map(function (t, k) { return k; }), i = 0;
    for (; i < H.length; i++) {
      if (i) { var p = i - 1, was = ord.slice(); ord.sort(function (a, b) { var x = at(a, p, 'n'), y = at(b, p, 'n'); return (x === null ? 999 : x) - (y === null ? 999 : y) || was.indexOf(a) - was.indexOf(b); }); }
      if (ord.some(function (k) { return at(k, i, 'g') === null; })) break;
    }
    if (i >= H.length) return { over: true, hole: null, rows: [] };
    var left = ord.filter(function (k) { return at(k, i, 'g') === null; });
    return { over: false, hole: H[i], i: i, rows: ord.map(function (k) { var dn = at(k, i, 'g') !== null; return { t: k, men: menOn(T[k], i), done: dn, state: dn ? 'done' : k === left[0] ? 'up' : k === left[1] ? 'next' : '', net: at(k, i, 'n'), prev: i ? at(k, i - 1, 'n') : null }; }) };
  }
  function html(d) {
    var r = turns(d); if (!r || r.over) return '';
    var u = window.RL && RL.user && RL.user(), y = u ? u.name : '', nm = function (p) { return p === y ? '<span class="me">' + e(p) + '</span>' : e(p); };
    return '<div class="card tri"><div class="tri-h"><b>Who hits on ' + r.hole + '</b><small>' + (r.i ? 'Best net on the last hole goes first' : 'First hole: in team order') + '</small></div>' + r.rows.map(function (q) {
      return '<div class="tri-r ' + q.state + '"><span class="tri-t"><small>Team ' + (q.t + 1) + '</small><b>' + (q.done ? d.night.teams[q.t].map(nm).join(', ') : nm(q.men[0])) + '</b>' + (q.done ? '' : '<small>then ' + q.men.slice(1).map(nm).join(', ') + (q.men.length === 2 ? ', back and forth' : ', and round again') + '</small>') + '</span><span class="tri-x">' + (q.done ? (q.net === null ? 'Done' : (d.night.hcp === 'gross' ? '' : 'Net ') + q.net) : q.state === 'up' ? 'Up now' : q.state === 'next' ? 'Next' : '') + '</span></div>';
    }).join('') + '</div>';
  }
  window.triOn = on; window.triMan = man; window.triMen = menOn; window.triTurns = turns; window.triHtml = html;
})();
