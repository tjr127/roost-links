// ===================================================================
// Casual-night bets from the app's Night setup (Dec 23-24, 2026): head-to-heads, Mix it up, bets over part of the round, + Guest,
// and the money saved at Finish the night. The TEST app uses this same file (testapp/build.mjs copies it as it is).
// Used by night-setup.gs (apiNight_, nightFinish_) and scramble.gs (scrAgentHoles_, scrMates_).
// getBoardData: d.nightH2h = true; d.nightGuest = true; d.nightSkins = true; d.nightWolf = true; d.nightHoles = true;   (the switches for the app; take the first away to go back to the old setup)
// ===================================================================
/** Checks the app's head-to-head setup. null = none, { error } = say so, else what gets stored. prev = the stored one (keeps the ghost's draw). */
function nightH2h_(h, players, fmt, nine, prev) {
  if (!h || h.amt === '' || h.amt === null || !(Number(h.amt) >= 0)) return null;   // Dec 25 (Ty): 0 = just for fun, no money on it
  if (fmt !== 'own') return { error: 'Head-to-heads need everybody on his own ball.' };
  if (players.length < 2) return { error: 'Head-to-heads need 2 players.' };
  var way = h.way === 'stable' ? 'stable' : 'match', who = h.who === 'all' ? 'all' : 'pairs';
  if (who === 'all' && (players.length < 3 || players.length > 5)) return { error: 'Everyone v everyone is for 3 to 5 players.' };
  var over = ['all', 'front', 'back', 'nassau', 'six1', 'six2', 'six3', 'sixes'].indexOf(h.over) >= 0 && String(nine) === '18' ? h.over : 'all';
  var out = { way: way, who: who, over: over, amt: Math.max(0, Math.min(50, Math.round(Number(h.amt)))), men: players.slice(), pairs: [], odd: '' };
  if (who === 'all') return out;
  // The order he picked, two by two; anybody missing goes on the end.
  var seen = {}, line = [];
  [].concat.apply([], h.pairs || []).concat(players).forEach(function (p) { p = String(p || ''); if (players.indexOf(p) >= 0 && !seen[p]) { seen[p] = 1; line.push(p); } });
  for (var i = 0; i + 1 < line.length; i += 2) out.pairs.push([line[i], line[i + 1]]);
  if (line.length % 2) {
    // Odd man out plays the ghost: on each hole the ghost has the score of one of the others, drawn now.
    out.odd = line[line.length - 1];
    var sx = SIX_HOLES_[String(nine)], S = sx ? [sx[0], sx[sx.length - 1]] : { 'Front': [1, 9], 'Back': [10, 18] }[String(nine)] || [1, 18];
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
  ['team', 'low', 'skins', 'lputt', 'hputt'].forEach(function (k) { if (['front', 'back', 'nassau', 'six1', 'six2', 'six3', 'sixes'].indexOf((o || {})[k]) >= 0) out[k] = o[k]; });
  return out;
}
/** Low net and putts that are on with no money: { low: 1, lputt: 1, hputt: 1 }. Teams and matches need no mark. */
function nightFun_(f, pots, fmt) {
  var out = {}; ['low', 'skins', 'wolf', 'lputt', 'hputt'].forEach(function (k) { if (f && f[k] && !Number((pots || {})[k]) && ((k !== 'low' && k !== 'skins' && k !== 'wolf') || fmt === 'own')) out[k] = 1; });
  return out;
}
/** Wolf (Jan 1, 2027), after pots and fun are set: who's the wolf on 1, 2, 3... '' = fine or not on, else what's wrong. Needs 3 to 5 men on their own ball. */
function nightWolf_(cfg, order, players) {
  if (!Number(cfg.pots.wolf) && !cfg.fun.wolf) return '';
  if (players.length < 3 || players.length > 5) return 'Wolf needs 3, 4 or 5 players.';
  var o = (order || []).filter(function (p, i, a) { return players.indexOf(p) >= 0 && a.indexOf(p) === i; });
  cfg.wolf = o.concat(players.filter(function (p) { return o.indexOf(p) < 0; })); return '';
}
/** Finish the night: { net|team|sputt|h2h: { player: [won, paid] } } from the app, numbers only, players on Tonight only. null = nothing usable. */
function nightMoney_(m, t) {
  if (!m || typeof m !== 'object') return null;
  var names = t.getRange('A10:A25').getDisplayValues().map(function (r) { return String(r[0]).trim(); }).filter(String), out = {}, any = false;
  ['net', 'team', 'skins', 'wolf', 'sputt', 'h2h'].forEach(function (k) {
    if (!m[k] || typeof m[k] !== 'object') return;
    var o = {}; names.forEach(function (p) { var v = m[k][p]; if (!Array.isArray(v)) return; var z = v.slice(0, 2).map(function (x) { return Math.max(0, Math.min(5000, Math.round((Number(x) || 0) * 100) / 100)); }); if (z[0] || z[1]) { o[p] = [z[0], z[1] || 0]; any = true; } });
    out[k] = o;
  });
  return any ? out : null;
}
/** op 'guest' { name, hcp }: a guest on the Players tab (first empty row: Guest, Active, Long tees, Manual index). One who is already there
 *  but switched off is switched back on with the new index. Row 'Guest' (one-time visitors) is left alone. Called with the lock held. */
function nightGuest_(ss, b) {
  var name = String(b.name || '').replace(/\s+/g, ' ').trim(), ix = Number(b.hcp);
  if (!/^[A-Za-z][A-Za-z .'\-]{0,13}$/.test(name)) return { ok: false, error: 'Use letters only, 14 at most.' };
  if (/^(ghost|guest)$/i.test(name)) return { ok: false, error: 'That name is taken.' };
  if (b.hcp === '' || b.hcp === null || isNaN(ix) || ix < -10 || ix > 54) return { ok: false, error: 'Type his handicap as a number, 0 to 54.' };
  ix = Math.round(ix * 10) / 10;
  var sh = ss.getSheetByName('Players'), v = sh.getRange('A2:I40').getDisplayValues(), at = -1, free = -1;
  v.forEach(function (r, i) { var n = String(r[0]).trim(); if (n.toLowerCase() === name.toLowerCase()) at = i; if (!n && free < 0) free = i; });
  if (at >= 0 && v[at][2] === 'TRUE') return { ok: false, error: v[at][0] + ' is already on the list.' };
  if (at >= 0 && v[at][1] !== 'Guest') return { ok: false, error: v[at][0] + ' is a league member who is switched off on the Players tab.' };
  if (at < 0 && free < 0) return { ok: false, error: 'The Players tab is full.' };
  var row = (at >= 0 ? at : free) + 2;
  if (at >= 0) name = v[at][0];
  sh.getRange(row, 1, 1, 6).setValues([[name, 'Guest', true, (at >= 0 && v[at][3]) || 'Long', 'Manual', ix]]);
  // G:I (rounds, calculated, handicap index) are formulas; an empty row further down may not have them yet.
  if (!sh.getRange(row, 9).getFormula() && row > 2) sh.getRange(row - 1, 7, 1, 3).copyTo(sh.getRange(row, 7, 1, 3), SpreadsheetApp.CopyPasteType.PASTE_FORMULA, false);
  SpreadsheetApp.flush();
  var got = sh.getRange(row, 9).getDisplayValue();
  try { supabaseSync(); } catch (e) { console.error('guest sync: ' + e); }   // the live scores need him in Supabase too
  return { ok: true, player: { name: name, guest: true }, hcp: { name: name, index: got === '' ? String(ix) : got, ch: '' } };
}
