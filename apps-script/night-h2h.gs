// ===================================================================
// Head-to-heads on a casual night (Dec 23, 2026). NOT LIVE YET: only the TEST app uses it (testapp/build.mjs copies this file as it is).
// Mix it up and bets over part of the round: nightMix_ and nightOver_ below. Also needed on the server for 'mix' (besides allowing the fmt, pairs only,
//   up to 12 men, no Team Game blocks and no counting for handicaps, all as for 'ass'): scrAgentHoles_ and scrMates_ by cfg.mix.segs instead of the fixed sixes.
// To go live: paste into the web app, then in night-setup.gs apiNight_ 'save', before the cfg is stored:
//     var h2h = nightH2h_(c.h2h, players, fmt, nine, (nightCfgNow_(ss) || {}).h2h);
//     if (h2h && h2h.error) return { ok: false, error: h2h.error };      ...and after it:  if (h2h) cfg.h2h = h2h;
//     var mix = nightMix_(c.mix, fmt, nine, teams); (same with .error)  if (mix) cfg.mix = mix;    cfg.over = nightOver_(c.over, nine);
//   nightFinish_: keep b.h2h ({ won, paid }) in the night's snapshot, and save a snapshot when head-to-heads are the only game.
//   getBoardData: d.nightH2h = true;   (turns the switch on in the app)
// ===================================================================
/** Checks the app's head-to-head setup. null = none, { error } = say so, else what gets stored. prev = the stored one (keeps the ghost's draw). */
function nightH2h_(h, players, fmt, nine, prev) {
  if (!h || !(Number(h.amt) > 0)) return null;
  if (fmt !== 'own') return { error: 'Head-to-heads need everybody on his own ball.' };
  if (players.length < 2) return { error: 'Head-to-heads need 2 players.' };
  var way = h.way === 'stable' ? 'stable' : 'match', who = h.who === 'all' ? 'all' : 'pairs';
  if (who === 'all' && (players.length < 3 || players.length > 5)) return { error: 'Everyone v everyone is for 3 to 5 players.' };
  var over = ['all', 'front', 'back', 'nassau', 'six1', 'six2', 'six3', 'sixes'].indexOf(h.over) >= 0 && String(nine) === '18' ? h.over : 'all';
  var out = { way: way, who: who, over: over, amt: Math.max(1, Math.min(50, Math.round(Number(h.amt)))), men: players.slice(), pairs: [], odd: '' };
  if (who === 'all') return out;
  // The order he picked, two by two; anybody missing goes on the end.
  var seen = {}, line = [];
  [].concat.apply([], h.pairs || []).concat(players).forEach(function (p) { p = String(p || ''); if (players.indexOf(p) >= 0 && !seen[p]) { seen[p] = 1; line.push(p); } });
  for (var i = 0; i + 1 < line.length; i += 2) out.pairs.push([line[i], line[i + 1]]);
  if (line.length % 2) {
    // Odd man out plays the ghost: on each hole the ghost has the score of one of the others, drawn now.
    out.odd = line[line.length - 1];
    var S = { 'Front': [1, 9], 'Back': [10, 18], '18': [1, 18], 'Front 6': [1, 6], 'Middle 6': [7, 12], 'Back 6': [13, 18] }[String(nine)] || [1, 18];
    var others = line.slice(0, -1), same = prev && prev.odd === out.odd && prev.gh && (prev.men || []).slice().sort().join('|') === players.slice().sort().join('|');
    out.gh = {};
    for (var k = S[0]; k <= S[1]; k++) out.gh[k] = same && prev.gh[k] ? prev.gh[k] : others[Math.floor(Math.random() * others.length)];
  }
  return out;
}

/** Mix it up: a format for each stretch. null = not that kind of night. */
function nightMix_(m, fmt, nine, teams) {
  if (fmt !== 'mix') return null;
  var S = { 'Front': [1, 9], 'Back': [10, 18], '18': [1, 18] }[String(nine)], sg = (m && m.segs) || [];
  if (!S) return { error: 'Mix it up needs 9 holes or 18.' };
  if (teams.length < 2 || teams.some(function (t) { return t.length !== 2 || t.indexOf('Ghost') >= 0; })) return { error: 'Mix it up needs everyone in pairs.' };
  var G = ['Min', 'Max', 'Sum', 'Vegas', 'Reverse Vegas', 'Daytona', 'Alt-Min-Max', 'Min-Max', 'Low Ball/Low Total'], at = S[0];
  if (sg.length !== 3 && !(sg.length === 2 && String(nine) === '18')) return { error: 'Pick a format for each stretch.' };
  var z = (S[1] - S[0] + 1) / sg.length, out = sg.map(function (x) {
    var r = { fmt: ['alt', 'scr', 'sha', 'own'].indexOf(x.fmt) >= 0 ? x.fmt : 'own', game: G.indexOf(x.game) >= 0 ? x.game : 'Min', w: [1, 2, 3].indexOf(Number(x.w)) >= 0 ? Number(x.w) : 1, from: at, to: at + z - 1 }; at += z; return r;
  });
  return { segs: out, tie: m.tie === 'split' ? 'split' : 'ride', tie2: m.tie2 === 'carry' ? 'carry' : 'halve', pay: ['each', 'all'].indexOf(m.pay) >= 0 ? m.pay : 'both' };
}
/** Which holes each bet covers. Only on 18 holes; 'all' isn't stored. */
function nightOver_(o, nine) {
  var out = {}; if (String(nine) !== '18') return out;
  ['team', 'low', 'lputt', 'hputt'].forEach(function (k) { if (['front', 'back', 'nassau', 'six1', 'six2', 'six3', 'sixes'].indexOf((o || {})[k]) >= 0) out[k] = o[k]; });
  return out;
}
