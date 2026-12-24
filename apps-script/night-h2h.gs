// ===================================================================
// Head-to-heads on a casual night (Dec 23, 2026). NOT LIVE YET: only the TEST app uses it (testapp/build.mjs copies this file as it is).
// To go live: paste into the web app, then in night-setup.gs apiNight_ 'save', before the cfg is stored:
//     var h2h = nightH2h_(c.h2h, players, fmt, nine, (nightCfgNow_(ss) || {}).h2h);
//     if (h2h && h2h.error) return { ok: false, error: h2h.error };      ...and after it:  if (h2h) cfg.h2h = h2h;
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
