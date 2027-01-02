// ===================================================================
// Closest to the Pin side game (added Nov 20, 2026). Played after the league round, in GSPro practice mode with Quick CTP on.
// Rules (Ty):
// - Everyone in the game puts in $1 per hole and gets exactly one shot. Closest ball ON THE GREEN wins the pot.
// - No qualy (nobody on the green) or a tie for closest ("one tie, all tie"): pot carries over, new hole, everyone puts in
//   another $1, same order.
// - After a win: the winner goes first (and picks the distance), then the others with wins tonight (most wins first,
//   ties to the more recent win), then everyone with no wins in random order. The first hole is random.
// - Players can be added or removed at any time; a player removed before hitting gets that hole's dollar back (Ty, Nov 28;
//   was forfeited before), a player removed after hitting is locked in: keeps that shot and dollar, drops out next hole.
// - Settle up (Ty, Jan 1, 2027): a man who leaves sees who he owes, or who owes him, and how much; ending the game shows it for everybody.
//   A leaver's money stays in a pot nobody has won yet. See ctpSettle_ below.
// - Next hole (Ty, Jan 2, 2027): with a course picked, a win puts the holes not played yet on the bar TV and the phones. The winner picks by
//   tradition, anybody may tap it; nobody in 30 seconds = the next hole in order. See ctpNext_ below.
// State: Script Property CTP_STATE (JSON), with CTP_UNDO0..2 holding the last three states for Undo.
// Each finished hole is also written to the "CTP Log" tab.
// Wiring (Web.gs):
//   - apiGet_: `else if (p.api === 'ctp') out = { ok: true, ctp: ctpView_() };`  (fast: no board build)
//     Dec 3 (web app v93): `else if (p.api === 'ctp') out = p.games ? { ok: true, games: ctpGames_() } : { ok: true, ctp: ctpView_() };`
//   - doPost (perf.gs part): `if (isAction && b.action === 'ctp') return apiJson_(apiCtp_(b));` with 'ctp' added to the
//     list of actions that don't bust the board (start/end bust it themselves).
//   - getBoardData: `try { d.ctp = ctpBrief_(); } catch (x) { console.error(x); }` so the app knows to show the tab.
// Writers: Ty from the app (token, admin) or the CTP watcher on the sim PC (key = AGENT_KEY_, shot reports only).
// ===================================================================
var CTP_KEY_ = 'CTP_STATE', CTP_UNDO_N_ = 3, CTP_HIST_ = 12, CTP_LOG_TAB_ = 'CTP Log';

// ---------- pure game logic (no Google services; tested in Node) ----------
// Challenges (Nov 20, Ty): when a hole has a leader on the green, everyone else may challenge or decline. When all have
// answered, each challenger draws a buy-in from 2 to (pot + 1) dollars, paid into the pot, no backing out. Challengers
// hit one shot each (hole order). If one beats the leader, the leader gets one free shot; the closest ball is then the
// leader. Either way a new challenge round is offered on the bigger pot; the hole ends when everyone declines (leader takes
// the pot). Any exact tie during a challenge is "one tie, all tie": the pot rolls over to a new hole, same order.
// Leader's option (Nov 20, Ty): when everyone declines a randomizer round, the leader (or Ty) chooses: take the pot, or
// offer a flat $1 or $2 challenge to everyone else. If nobody accepts the flat challenge, the leader wins. A flat round
// plays like any challenge (free shot if he's beaten); the next offer after it is the randomizer again.
// st.ch while a challenge runs: { k (round), leader, ft, phase: 'offer'|'shoot'|'free', pot0 (pot when offered),
//   ans {name: 'yes'|'no'}, cost {name: dollars}, order [challengers], shots [], best [names closest among challengers],
//   bestFt, fixed (1 or 2 for the leader's flat challenge, else absent), hist [{k, cost, shots, free, fixed}] }
//   phase 'lead' = waiting for the leader's choice (take the pot / $1 / $2).

function ctpNew_(players, now, rnd, plan) {
  var st = { v: 2, on: true, id: String(now), started: now, rev: 0, n: 0, players: [], order: [], hole: null, pot: 0,
    wins: {}, lastWin: {}, seq: 0, money: {}, out: [], last: null, hist: [], need: '', ch: null, potIn: {}, owe: {}, held: {}, gone: [], paid: [], k: 1, turn: 1 };
  players.forEach(function (p) { if (st.players.indexOf(p) < 0) { st.players.push(p); st.money[p] = 0; } });
  if (st.players.length < 2) throw new Error('Pick at least two players.');
  ctpStartHole_(st, ctpShuffle_(st.players.slice(), rnd), now);
  ctpPlan_(st, plan);
  return st;
}

// ---------- holes and turns (Ty, Jan 2, 2027: "an important distinction", a hole nobody wins is played again) ----------
// st.n counts every time around (the sheet's log, the sim and the booth go by it). What people see is the hole and the turn on it:
// the course's own hole number, or without a course st.k = holes won + 1; st.turn = 1, and one more each time nobody takes the money.
function ctpHoleNo_(st) { return st.plan ? st.at : st.k || st.n; }

// ---------- the course and its next hole ----------
// st.plan = { c: course, t: tees, h: [[hole, yards], ...] } or absent (no course picked: everything works as before). st.at = the course's hole being played.
// st.done = holes of the course somebody has won, st.won = { hole: who }. st.pick = { until, w (winner), from (hole just won), by (who tapped, '' = nobody yet), rnd (the random button) }, gone at the first shot.
// While nobody has picked, st.at already holds the next hole in order, so running out of time needs no change.
var CTP_PICK_MS_ = 30000;
function ctpPlan_(st, plan) {
  var h = ((plan && plan.h) || []).map(function (x) { return [Number(x[0]), Number(x[1]) || 0]; }).filter(function (x, i, a) { return x[0] >= 1 && x[0] <= 18 && x[0] % 1 === 0 && a.map(function (y) { return y[0]; }).indexOf(x[0]) === i; });
  delete st.pick; st.done = []; st.won = {}; if (st.turn && h.length) st.turn = 1;
  if (!h.length) { delete st.plan; delete st.at; return; }
  st.plan = { c: String(plan.c || '').slice(0, 80), t: String(plan.t || '').slice(0, 20), h: h };
  st.at = h[0][0];
}
function ctpLeft_(st) { return st.plan.h.map(function (x) { return x[0]; }).filter(function (n) { return st.done.indexOf(n) < 0; }); }
/** A hole was won: on to the next one, picked by the men when there's something to pick. */
function ctpNext_(st, w, now) {
  if (!st.plan) return;
  var from = st.at, all = st.plan.h.map(function (x) { return x[0]; }), left;
  if (st.done.indexOf(from) < 0) st.done.push(from);
  (st.won = st.won || {})[from] = w;
  left = ctpLeft_(st);
  if (!left.length) { st.done = []; st.won = {}; left = all; }   // all played: every hole is back
  for (var i = 1; i <= all.length; i++) { var n = all[(all.indexOf(from) + i) % all.length]; if (left.indexOf(n) >= 0) { st.at = n; break; } }
  if (left.length > 1) st.pick = { until: now + CTP_PICK_MS_, w: w, from: from, by: '' }; else delete st.pick;
}
function ctpPick_(st, b, now, rnd, who) {
  var h = Number(b.hole), p = st.pick, a;
  if (!p || (st.hole && st.hole.shots.length)) throw new Error('Somebody has hit already, so this hole stays.');
  if (b.random) { a = ctpLeft_(st).filter(function (n) { return !p.by || n !== st.at; }); if (p.by && !b.change) h = 0; else h = a[Math.floor(rnd() * a.length)]; }   // Ty, Jan 2: a random one of the holes left
  if (!(b.random && !h) && ctpLeft_(st).indexOf(h) < 0) throw new Error('That hole isn\'t one of the holes left.');
  if (p.by && !b.change) { if (h === st.at) return; throw new Error(p.by + ' was first and picked hole ' + st.at + '.'); }
  st.at = h; p.by = who || 'Ty'; if (b.random) p.rnd = true; else delete p.rnd;
}

function ctpShuffle_(a, rnd) {
  rnd = rnd || Math.random;
  for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(rnd() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
  return a;
}

/** New hole with this order: everyone in it puts in $1. */
function ctpStartHole_(st, order, now) {
  st.out.forEach(function (p) { ctpDrop_(st, p); ctpHold_(st, p); });
  st.out = [];
  order = order.filter(function (p) { return st.players.indexOf(p) >= 0; });
  st.players.forEach(function (p) { if (order.indexOf(p) < 0) order.push(p); });
  st.n++;
  st.order = order;
  st.hole = { n: st.n, shots: [], ante: order.slice(), t: now };
  st.ch = null;
  order.forEach(function (p) { st.money[p] = (st.money[p] || 0) - 1; st.pot += 1; ctpPaid_(st, p, 1); });
  st.need = '';
}

/** Who has put what into the pot since it was last won (Nov 24: so ending CTP mid-hole can hand it back). */
function ctpPaid_(st, p, amt) { if (!st.potIn) st.potIn = {}; st.potIn[p] = (st.potIn[p] || 0) + amt; }

function ctpDrop_(st, p) {
  st.players = st.players.filter(function (x) { return x !== p; });
  st.order = st.order.filter(function (x) { return x !== p; });
  if (st.ch) {
    delete st.ch.ans[p];
    if (st.ch.phase === 'shoot' && !st.ch.shots.some(function (s) { return s.p === p; })) st.ch.order = st.ch.order.filter(function (x) { return x !== p; });
  }
}

// ---------- settle up ----------
// st.owe[a][b] = dollars a has lost to b in pots b won (since the game began). '*' = the pot itself: cash a leaver put in for a pot nobody had won.
// st.held[p] = a leaver's dollars in the pot that's still open. st.gone = who has left, in order.
// st.paid = [{ from, to, amt, by, t }], what has really changed hands. Undo keeps it: money that was handed over stays handed over.
function ctpOwes_(st, a, b) { return (st.owe && st.owe[a] && st.owe[a][b]) || 0; }
function ctpOwe_(st, a, b, amt) { if (!st.owe || a === b || !amt) return; if (!st.owe[a]) st.owe[a] = {}; st.owe[a][b] = (st.owe[a][b] || 0) + amt; }
/** What a still has to give b (minus = b has to give a), payments counted. */
function ctpNet_(st, a, b) {
  var n = ctpOwes_(st, a, b) - ctpOwes_(st, b, a);
  (st.paid || []).forEach(function (x) { if (x.from === a && x.to === b) n -= x.amt; else if (x.from === b && x.to === a) n += x.amt; });
  return n;
}
/** He has left: what he has in the open pot stays there. */
function ctpHold_(st, p) {
  if (!st.owe) return;
  if (st.gone.indexOf(p) < 0) st.gone.push(p);
  if (st.potIn && st.potIn[p]) st.held[p] = st.potIn[p];
}
/** A pot is won: everybody who put money in owes it to the winner. A leaver who already paid the pot owes nothing more, the pot does. */
function ctpBook_(st, w) {
  if (!st.owe) return;
  Object.keys(st.potIn || {}).forEach(function (p) {
    var amt = st.potIn[p], h = st.held[p] || 0;
    if (h && p !== w && -ctpNet_(st, p, '*') >= h) { ctpOwe_(st, p, '*', h); ctpOwe_(st, '*', w, h); }
    else ctpOwe_(st, p, w, amt);
  });
  st.held = {};
}
/** Few payments that square these balances ({ name: dollars }, plus = gets money): equal amounts first, then biggest to biggest. */
function ctpPayments_(bal) {
  var out = [], list = function (s) { return Object.keys(bal).filter(function (p) { return bal[p] * s > 0; }).sort(function (a, b) { return (bal[b] - bal[a]) * s || (a < b ? -1 : 1); }); };
  var pay = function (a, b, amt) { out.push({ from: a, to: b, amt: amt }); bal[a] += amt; bal[b] -= amt; };
  list(-1).forEach(function (a) { var b = list(1).filter(function (x) { return bal[x] === -bal[a]; })[0]; if (b) pay(a, b, bal[b]); });
  for (var i = 0; i < 99; i++) { var d = list(-1), c = list(1); if (!d.length || !c.length) break; pay(d[0], c[0], Math.min(-bal[d[0]], bal[c[0]])); }
  return out;
}
/**
 * Who pays whom: { left: [{ p, lines }], all: [lines] or null while the game runs }. A line = { from, to, amt, paid, by }.
 * A man who left settles with each man he owes or is owed by, so he's done and nobody counts him again at the end.
 * The men still there at the end settle in few payments.
 */
function ctpSettle_(st) {
  var paid = st.paid || [], gone = (st.gone || []).filter(function (p) { return st.players.indexOf(p) < 0; }), names = Object.keys(st.money || {});
  paid.forEach(function (x) { [x.from, x.to].forEach(function (p) { if (p !== '*' && names.indexOf(p) < 0) names.push(p); }); });
  if (!st.owe) gone = [];   // a game from before this: only the balances are known
  var had = function (test) { return paid.filter(test).map(function (x) { return { from: x.from, to: x.to, amt: x.amt, paid: true, by: x.by }; }); };
  var left = gone.map(function (p) {
    var L = had(function (x) { return x.from === p || x.to === p; });
    names.concat('*').forEach(function (q) {
      if (q === p) return;
      var n = ctpNet_(st, p, q) + (q === '*' ? (st.held[p] || 0) : 0);
      if (n) L.push({ from: n > 0 ? p : q, to: n > 0 ? q : p, amt: Math.abs(n), paid: false });
    });
    return { p: p, lines: L };
  });
  if (st.on) return { left: left, all: null };
  var stay = names.filter(function (p) { return gone.indexOf(p) < 0; }), bal = {};
  stay.forEach(function (p) { bal[p] = st.owe ? 0 : st.money[p]; stay.forEach(function (q) { if (p !== q) bal[p] += ctpOwes_(st, q, p) - ctpOwes_(st, p, q); }); });
  var mine = paid.filter(function (x) { return stay.indexOf(x.from) >= 0 && stay.indexOf(x.to) >= 0; }), copy = JSON.parse(JSON.stringify(bal)), all = ctpPayments_(copy);
  // the payments fit the plan: tick them off. Something else was paid (an earlier leaver who came back): work out what's left after it
  var fits = mine.every(function (x) { var l = all.filter(function (y) { return !y.paid && y.from === x.from && y.to === x.to && y.amt === x.amt; })[0]; if (l) { l.paid = true; l.by = x.by; } return !!l; });
  if (!fits) { mine.forEach(function (x) { bal[x.from] += x.amt; bal[x.to] -= x.amt; }); all = had(function (x) { return mine.indexOf(x) >= 0; }).concat(ctpPayments_(bal)); }
  all.forEach(function (x) { x.paid = !!x.paid; });
  stay.forEach(function (p) {
    all = all.concat(had(function (x) { return (x.from === p && x.to === '*') || (x.from === '*' && x.to === p); }));
    var n = ctpNet_(st, '*', p); if (n) all.push({ from: n > 0 ? '*' : p, to: n > 0 ? p : '*', amt: Math.abs(n), paid: false });
  });
  return { left: left, all: all };
}
/** Mark one line paid, or take the mark back. Ty, or one of the two men on the line. Works after the game has ended too. */
function ctpMark_(st, b, isAdmin, now, who) {
  var from = String(b.from || ''), to = String(b.to || ''), amt = Number(b.amt), s, same = function (x) { return x.from === from && x.to === to && x.amt === amt; };
  if (!isAdmin && (!who || (who !== from && who !== to))) throw new Error('Only Ty or one of the two can mark this.');
  if (!st.paid) st.paid = [];
  if (b.op === 'unpaid') {
    var at = st.paid.map(same).lastIndexOf(true); if (at < 0) throw new Error('That one isn\'t marked paid.');
    st.paid.splice(at, 1); return;
  }
  s = ctpSettle_(st);
  if (!s.left.reduce(function (a, x) { return a.concat(x.lines); }, s.all || []).some(function (x) { return same(x) && !x.paid; })) throw new Error('That payment has changed. Look again.');
  st.paid.push({ from: from, to: to, amt: amt, by: who || 'Ty', t: now });
}

/** Order after a win: winner, then others with wins (most first, ties to the latest win), then the rest at random. */
function ctpOrderAfterWin_(st, winner, rnd) {
  var others = st.players.filter(function (p) { return p !== winner && st.out.indexOf(p) < 0; });
  var won = others.filter(function (p) { return st.wins[p] > 0; }).sort(function (a, b) {
    return (st.wins[b] - st.wins[a]) || ((st.lastWin[b] || 0) - (st.lastWin[a] || 0));
  });
  var rest = ctpShuffle_(others.filter(function (p) { return !(st.wins[p] > 0); }), rnd);
  return [winner].concat(won, rest);
}

/** The shots and hitting order that are live right now: the hole, the challengers, or the leader's free shot. */
function ctpActive_(st) {
  if (st.ch && st.ch.phase === 'shoot') return { order: st.ch.order, shots: st.ch.shots, kind: 'challenge' };
  if (st.ch && st.ch.phase === 'free') return { order: [st.ch.leader], shots: st.ch.shots, kind: 'free' };
  if (st.ch) return { order: [], shots: [], kind: 'offer' };
  return { order: st.order, shots: st.hole ? st.hole.shots : [], kind: 'hole' };
}
function ctpShotOf_(st, p) { return ctpActive_(st).shots.filter(function (s) { return s.p === p; })[0] || null; }
function ctpUp_(st) {
  if (!st.on || !st.hole) return '';
  var a = ctpActive_(st);
  for (var i = 0; i < a.order.length; i++) if (!ctpShotOf_(st, a.order[i])) return a.order[i];
  return '';
}
function ctpIn_(ft) { return Math.round(Number(ft) * 12); }   // ties are judged to the inch (as GSPro shows it)

/** Who can answer the current challenge offer: everyone in the game except the leader (and players leaving). */
function ctpEligible_(st) {
  if (!st.ch) return [];
  return st.order.filter(function (p) { return p !== st.ch.leader && st.out.indexOf(p) < 0 && st.players.indexOf(p) >= 0; });
}

/** Closest green ball so far (hole, or challenge round): { p, ft, tie: [names] } or null. */
function ctpLeader_(st) {
  if (st.ch) {
    var best = st.ch.phase === 'free' ? { p: st.ch.best[0], ft: st.ch.bestFt, tie: st.ch.best.length > 1 ? st.ch.best.slice() : [] } : { p: st.ch.leader, ft: st.ch.ft, tie: [] };
    if (st.ch.phase !== 'offer') {
      var g = st.ch.shots.filter(function (s) { return s.g === 1 && s.ft != null; });
      g.forEach(function (s) { if (ctpIn_(s.ft) < ctpIn_(best.ft)) best = { p: s.p, ft: s.ft, tie: [] }; else if (ctpIn_(s.ft) === ctpIn_(best.ft) && s.p !== best.p) best.tie = (best.tie.length ? best.tie : [best.p]).concat(s.p); });
    }
    return best;
  }
  var g2 = (st.hole ? st.hole.shots : []).filter(function (s) { return s.g === 1 && s.ft != null; });
  if (!g2.length) return null;
  var b2 = Math.min.apply(null, g2.map(function (s) { return ctpIn_(s.ft); }));
  var at = g2.filter(function (s) { return ctpIn_(s.ft) === b2; });
  return { p: at[0].p, ft: at[0].ft, tie: at.length > 1 ? at.map(function (s) { return s.p; }) : [] };
}

/** Greens from a set of shots that can still count: drops balls known to be farther than a known ball (full panel). */
function ctpLive_(shots) {
  var greens = shots.filter(function (s) { return s.g === 1; });
  var known = greens.filter(function (s) { return s.ft != null; });
  return greens.filter(function (s) {
    if (s.ft != null) return true;
    return !(s.over != null && known.some(function (k) { return ctpIn_(k.ft) <= ctpIn_(s.over); }));
  });
}

function ctpPush_(st, res, now) {   // tie: one tie, all tie. Pot rolls over, same order.
  res.r = 'tie';
  ctpFinish_(st, res, st.order.slice(), now);
}
function ctpWin_(st, res, w, ft, now, rnd) {
  res.r = 'win'; res.w = w; res.ft = ft; res.pot = st.pot;
  st.money[w] = (st.money[w] || 0) + st.pot;
  ctpBook_(st, w);
  st.pot = 0; st.potIn = {};
  st.seq++; st.wins[w] = (st.wins[w] || 0) + 1; st.lastWin[w] = st.seq;
  ctpFinish_(st, res, ctpOrderAfterWin_(st, w, rnd), now);
  ctpNext_(st, w, now);
}
function ctpFinish_(st, res, next, now) {
  if (res.pot == null) res.pot = st.pot;
  if (st.ch && st.ch.hist.length) res.ch = st.ch.hist;
  st.need = '';
  if (st.turn) { res.hn = ctpHoleNo_(st); res.turn = st.turn; if (res.r === 'win') { st.k++; st.turn = 1; } else st.turn++; }
  st.last = res;
  st.hist.push({ n: res.n, hn: res.hn || res.n, turn: res.turn || 1, r: res.r, w: res.w || '', ft: res.ft == null ? null : res.ft, pot: res.pot, tied: res.tied || [], chal: res.ch ? res.ch.length : 0 });
  if (st.hist.length > CTP_HIST_) st.hist = st.hist.slice(-CTP_HIST_);
  ctpStartHole_(st, next, now);
}
function ctpOffer_(st, leader, ft, now, fixed) {
  var k = st.ch ? st.ch.k + 1 : 1, hist = st.ch ? st.ch.hist : [];
  st.ch = { k: k, leader: leader, ft: ft, phase: 'offer', pot0: st.pot, ans: {}, cost: {}, order: [], shots: [], best: [], bestFt: null, hist: hist, t: now };
  if (fixed) st.ch.fixed = fixed;
}

/**
 * Move the hole along once everyone who is up has hit (or answered). Returns an event:
 *   { r: 'win'|'noqualy'|'tie', ... } when the hole is over, { e: 'offer' } when a challenge is offered,
 *   { e: 'draws' } when the buy-ins are drawn, { e: 'free' } when the leader gets his free shot, or null.
 */
function ctpResolve_(st, now, rnd) {
  if (!st.hole) return null;
  var res = { n: st.hole.n, t: now, shots: st.hole.shots.map(function (s) { return { p: s.p, g: s.g, ft: s.ft }; }) };
  if (st.ch) {
    var ch = st.ch;
    if (ch.phase === 'lead') return null;   // waiting for the leader's choice
    if (ch.phase === 'offer') {
      var el = ctpEligible_(st);
      if (el.some(function (p) { return !ch.ans[p]; })) return null;
      var yes = el.filter(function (p) { return ch.ans[p] === 'yes'; });
      if (!yes.length) {
        // Nobody took the randomizer: the leader gets his option ($1 / $2 / take the pot). Nobody took his flat one: he wins.
        if (!ch.fixed && st.out.indexOf(ch.leader) < 0 && st.players.indexOf(ch.leader) >= 0) { ch.phase = 'lead'; return { e: 'lead', leader: ch.leader, ft: ch.ft, pot: st.pot }; }
        ctpWin_(st, res, ch.leader, ch.ft, now, rnd); return st.last;
      }
      yes.forEach(function (p) {   // each challenger's own draw: 2 .. pot + 1 dollars (or the leader's flat price)
        var c = ch.fixed ? ch.fixed : 2 + Math.floor((rnd || Math.random)() * ch.pot0);
        ch.cost[p] = c; st.money[p] = (st.money[p] || 0) - c; st.pot += c; ctpPaid_(st, p, c);
      });
      ch.order = yes; ch.shots = []; ch.phase = 'shoot';
      ch.reveal = ch.fixed ? yes.slice() : [];   // randomizer buy-ins stay hidden in the app until the host reveals them (Nov 20)
      return { e: 'draws', k: ch.k, pot: st.pot, leader: ch.leader, ft: ch.ft, fixed: ch.fixed || 0, order: yes };
    }
    if (ctpUp_(st)) return null;
    if (ch.shots.some(function (s) { return s.g == null; })) { st.need = 'green'; return null; }
    var live = ctpLive_(ch.shots);
    if (live.some(function (s) { return s.ft == null; })) { st.need = 'distance'; return null; }
    st.need = '';
    if (ch.phase === 'shoot') {
      var round = { k: ch.k, cost: ch.cost, shots: ch.shots.map(function (s) { return { p: s.p, g: s.g, ft: s.ft }; }) };
      if (ch.fixed) round.fixed = ch.fixed;
      if (!live.length) { ch.hist.push(round); ctpOffer_(st, ch.leader, ch.ft, now); return { e: 'offer', k: st.ch.k, held: true, leader: ch.leader, ft: ch.ft, pot: st.pot }; }
      var bi = Math.min.apply(null, live.map(function (s) { return ctpIn_(s.ft); }));
      var at = live.filter(function (s) { return ctpIn_(s.ft) === bi; });
      if (bi > ctpIn_(ch.ft)) { ch.hist.push(round); ctpOffer_(st, ch.leader, ch.ft, now); return { e: 'offer', k: st.ch.k, held: true, leader: ch.leader, ft: ch.ft, pot: st.pot }; }
      if (bi === ctpIn_(ch.ft)) { ch.hist.push(round); res.tied = [ch.leader].concat(at.map(function (s) { return s.p; })); res.ft = ch.ft; res.pot = st.pot; ctpPush_(st, res, now); return st.last; }
      round.beat = at.map(function (s) { return s.p; });
      ch.hist.push(round);
      ch.best = at.map(function (s) { return s.p; }); ch.bestFt = at[0].ft;
      ch.phase = 'free'; ch.shots = [];
      return { e: 'free', leader: ch.leader, best: ch.best, ft: ch.bestFt, pot: st.pot };
    }
    if (ch.phase === 'free') {
      var f = ch.shots[0];
      var last = ch.hist[ch.hist.length - 1]; if (last) last.free = f ? { g: f.g, ft: f.ft } : null;
      var cand = ch.best.map(function (p) { return { p: p, ft: ch.bestFt }; });
      if (f && f.g === 1 && f.ft != null) cand.push({ p: ch.leader, ft: f.ft });
      var m = Math.min.apply(null, cand.map(function (c) { return ctpIn_(c.ft); }));
      var top = cand.filter(function (c) { return ctpIn_(c.ft) === m; });
      if (top.length > 1) { res.tied = top.map(function (c) { return c.p; }); res.ft = top[0].ft; res.pot = st.pot; ctpPush_(st, res, now); return st.last; }
      var keep = top[0].p === ch.leader;
      ctpOffer_(st, top[0].p, top[0].ft, now);
      return { e: 'offer', k: st.ch.k, held: keep, retook: keep, leader: top[0].p, ft: top[0].ft, pot: st.pot };
    }
    return null;
  }
  if (ctpUp_(st)) return null;
  var shots = st.hole.shots.filter(function (s) { return st.order.indexOf(s.p) >= 0 || st.out.indexOf(s.p) >= 0; });
  if (shots.some(function (s) { return s.g == null; })) { st.need = 'green'; return null; }   // a shot we couldn't read
  var greens = ctpLive_(shots);
  res.pot = st.pot;
  if (!shots.some(function (s) { return s.g === 1; })) { res.r = 'noqualy'; ctpFinish_(st, res, st.order.slice(), now); return st.last; }
  if (greens.length > 1 && greens.some(function (s) { return s.ft == null; })) { st.need = 'distance'; return null; }
  st.need = '';
  var w, wft;
  if (greens.length === 1) {
    w = greens[0].p; wft = greens[0].ft;
    if (wft == null && st.order.some(function (p) { return p !== w && st.out.indexOf(p) < 0; })) { st.need = 'distance'; return null; }   // challengers need a number to beat
  }
  else {
    var best = Math.min.apply(null, greens.map(function (s) { return ctpIn_(s.ft); }));
    var top2 = greens.filter(function (s) { return ctpIn_(s.ft) === best; });
    if (top2.length > 1) { res.tied = top2.map(function (s) { return s.p; }); res.ft = top2[0].ft; ctpPush_(st, res, now); return st.last; }
    w = top2[0].p; wft = top2[0].ft;
  }
  // A leader on the green: offer the challenge (if anyone else is still in the game).
  st.ch = null;
  ctpOffer_(st, w, wft, now);
  if (!ctpEligible_(st).length) { ctpWin_(st, res, w, wft, now, rnd); return st.last; }
  return { e: 'offer', k: 1, leader: w, ft: wft, pot: st.pot };
}

/** Apply one change. b = { op, ... }. who = the signed-in player's name (players may answer only for themselves). */
function ctpApply_(st, b, isAdmin, now, rnd, who) {
  var op = String(b.op || ''), res = null;
  if (op === 'start') {
    if (!isAdmin) throw new Error('Only Ty can start CTP.');
    if (st && st.on) throw new Error('CTP is already running. End it first.');
    return { st: ctpNew_([].concat(b.players || []).map(String), now, rnd, b.plan), res: null };
  }
  if (st && (op === 'paid' || op === 'unpaid')) { ctpMark_(st, b, isAdmin, now, who); return { st: st, res: null, keep: true }; }
  if (!st || !st.on) throw new Error('CTP isn\'t running.');
  if (st.ch === undefined) st.ch = null;
  if (op === 'pick') { ctpPick_(st, b, now, rnd, who); return { st: st, res: null, keep: true }; }
  if (op === 'plan') { if (!isAdmin) throw new Error('Only Ty can change the course.'); if (b.plan && ((st.hole && st.hole.shots.length) || st.ch)) throw new Error('Finish this hole first, then change the course.'); ctpPlan_(st, b.plan); return { st: st, res: null, keep: true }; }
  var name = b.name == null ? '' : String(b.name);
  if (op === 'answer') {
    // Challenge or decline: a player for himself, Ty for anyone, before the buy-ins are drawn.
    if (!st.ch || st.ch.phase !== 'offer') throw new Error('No challenge is open right now.');
    if (b.all) {   // Ty's Decline all (Nov 28): everyone declines at once, even anyone who had said Challenge
      if (!isAdmin) throw new Error('Only Ty can do that.');
      ctpEligible_(st).forEach(function (p) { st.ch.ans[p] = 'no'; });
      name = '';
    }
    if (!b.all && !isAdmin && name !== who) throw new Error('You can only answer for yourself.');
    if (!b.all) {
      if (ctpEligible_(st).indexOf(name) < 0) throw new Error(name + ' can\'t challenge this one.');
      st.ch.ans[name] = b.yes ? 'yes' : 'no';
    }
  } else if (op === 'leadopt') {
    // The leader's choice after nobody took the randomizer: amount 0 = take the pot, 1 or 2 = flat challenge.
    if (!st.ch || st.ch.phase !== 'lead') throw new Error('That choice isn\'t open right now.');
    if (!isAdmin && who !== st.ch.leader) throw new Error('Only ' + st.ch.leader + ' can choose.');
    var amt = Number(b.amount) || 0;
    if (amt === 1 || amt === 2) ctpOffer_(st, st.ch.leader, st.ch.ft, now, amt);
    else { var r0 = { n: st.hole.n, t: now, shots: st.hole.shots.map(function (s) { return { p: s.p, g: s.g, ft: s.ft }; }) }; ctpWin_(st, r0, st.ch.leader, st.ch.ft, now, rnd); return { st: st, res: st.last, pre: null }; }
  } else if (op === 'reveal') {
    // The watcher (after the host's wheel spin) or Ty: show these buy-ins in the app. all = every one.
    if (!st.ch || st.ch.phase !== 'shoot') throw new Error('No buy-ins to reveal.');
    var rv = st.ch.reveal || (st.ch.reveal = []);
    (b.all ? st.ch.order : [].concat(b.names || [])).forEach(function (p) { if (st.ch.cost[p] != null && rv.indexOf(p) < 0) rv.push(p); });
    return { st: st, res: null, pre: null };
  } else if (op === 'continue') {
    if (!isAdmin) throw new Error('Only Ty can do that.');
    if (!st.ch || (st.ch.phase !== 'offer' && st.ch.phase !== 'lead')) throw new Error('No challenge is open right now.');
    if (st.ch.phase === 'lead') { var r1 = { n: st.hole.n, t: now, shots: st.hole.shots.map(function (s) { return { p: s.p, g: s.g, ft: s.ft }; }) }; ctpWin_(st, r1, st.ch.leader, st.ch.ft, now, rnd); return { st: st, res: st.last, pre: null }; }
    ctpEligible_(st).forEach(function (p) { if (!st.ch.ans[p]) st.ch.ans[p] = 'no'; });
  } else {
    if (op !== 'shot' && !isAdmin) throw new Error('Only Ty can change CTP.');
    var inGame = function (p) { return st.players.indexOf(p) >= 0; };
    var act = ctpActive_(st);
    if (op === 'shot') {
      // From the PC watcher (no name: the player who's up) or from Ty (name given; replaces that player's shot).
      if (act.kind === 'offer') throw new Error('Waiting on challenge answers.');
      var p = name || ctpUp_(st);
      if (!p) throw new Error('Everyone has already hit.');
      if (!inGame(p) && act.kind === 'hole') throw new Error(p + ' isn\'t in the game.');
      if (act.order.indexOf(p) < 0) throw new Error(p + ' isn\'t hitting right now.');
      if (!isAdmin && ctpShotOf_(st, p)) throw new Error(p + ' already hit.');
      var g = b.green === true || b.green === 1 ? 1 : b.green === false || b.green === 0 ? 0 : null;
      var ft = b.ft === '' || b.ft == null || isNaN(Number(b.ft)) ? null : Math.max(0, Number(b.ft));
      if (g !== 1) ft = null;
      var list = act.shots.filter(function (s) { return s.p !== p; });
      var shot = { p: p, g: g, ft: ft, src: isAdmin ? 'ty' : 'pc', t: now };
      if (b.surf != null) shot.surf = Number(b.surf);
      if (b.water) shot.water = 1;
      if (g === 1 && ft == null && b.over != null && !isNaN(Number(b.over))) shot.over = Number(b.over);   // farther than this (full panel)
      if (b.sp != null) shot.sp = Math.round(Number(b.sp) * 10) / 10;
      list.push(shot);
      if (st.pick) { if (!st.pick.by && now < st.pick.until) st.at = st.pick.from; delete st.pick; }   // hit before anybody picked: the sim is still on the hole before
      if (act.kind === 'hole') st.hole.shots = list; else st.ch.shots = list;
      if (act.kind === 'challenge') st.ch.reveal = st.ch.order.slice();
    } else if (op === 'edit') {
      var s0 = ctpShotOf_(st, name);
      if (!s0) throw new Error(name + ' hasn\'t hit yet.');
      if (b.green !== undefined) s0.g = b.green === true || b.green === 1 ? 1 : b.green === false || b.green === 0 ? 0 : null;
      if (b.ft !== undefined) s0.ft = b.ft === '' || b.ft == null || isNaN(Number(b.ft)) ? null : Math.max(0, Number(b.ft));
      if (s0.g !== 1) s0.ft = null;
      if (s0.ft != null || s0.g !== 1) delete s0.over;
      s0.src = 'ty';
    } else if (op === 'void') {
      if (!ctpShotOf_(st, name)) throw new Error(name + ' hasn\'t hit yet.');
      var rest = act.shots.filter(function (s) { return s.p !== name; });
      if (act.kind === 'hole') st.hole.shots = rest; else st.ch.shots = rest;
    } else if (op === 'redo') {
      if (act.kind === 'hole') st.hole.shots = []; else st.ch.shots = [];   // everyone up hits again (the dollars stay in)
      st.need = '';
    } else if (op === 'add') {
      if (!name) throw new Error('Pick a player.');
      if (inGame(name)) { st.out = st.out.filter(function (x) { return x !== name; }); }
      else {
        st.players.push(name);
        if (st.owe) { st.gone = st.gone.filter(function (x) { return x !== name; }); delete st.held[name]; }   // back in: his money in the open pot is his own again
        if (st.money[name] == null) st.money[name] = 0;
        st.order.push(name);
        st.hole.ante.push(name);
        st.money[name] -= 1; st.pot += 1; ctpPaid_(st, name, 1);
      }
    } else if (op === 'remove') {
      if (!inGame(name)) throw new Error(name + ' isn\'t in the game.');
      if (st.players.length - st.out.length <= 1 && st.out.indexOf(name) < 0) throw new Error('That would leave nobody. End CTP instead.');
      var hit = st.hole.shots.some(function (s) { return s.p === name; }) || (st.ch && (st.ch.leader === name || st.ch.shots.some(function (s) { return s.p === name; })));
      if (hit) { if (st.out.indexOf(name) < 0) st.out.push(name); }   // keeps his shot (and any lead), gone next hole
      else {                                                          // hasn't hit: out now, and this hole's $1 comes back (Ty, Nov 28)
        ctpDrop_(st, name);
        var ai = st.hole.ante.indexOf(name);
        if (ai >= 0) {
          st.hole.ante.splice(ai, 1);
          st.money[name] = (st.money[name] || 0) + 1; st.pot -= 1;
          if (st.potIn && st.potIn[name]) { st.potIn[name] -= 1; if (!st.potIn[name]) delete st.potIn[name]; }
          if (st.money[name] === 0 && !st.wins[name]) delete st.money[name];
        }
        if (st.money[name] != null) ctpHold_(st, name);
      }
    } else if (op === 'order') {
      var want = [].concat(b.order || []).map(String);
      if (want.length !== st.order.length || want.some(function (p) { return st.order.indexOf(p) < 0; })) throw new Error('The order has to list the same players.');
      st.order = want;
      if (st.ch && st.ch.phase === 'shoot') st.ch.order = want.filter(function (p) { return st.ch.order.indexOf(p) >= 0; });
    } else if (op === 'resolve') {
      // nothing to change: decide now (after Undo brought back a finished step for fixing)
    } else if (op === 'end') {
      // Ending with a pot nobody has won (an unfinished hole, a no qualy or tie rolled over, challenge buy-ins):
      // everyone gets back what they put into it (Ty, Nov 24). Games started before this have no potIn: hand back
      // this hole's dollar from each player who put one in.
      var back = {};
      if (st.pot > 0) {
        if (st.potIn) back = st.potIn;
        else (st.hole ? st.hole.ante : []).forEach(function (p) { back[p] = (back[p] || 0) + 1; });
        Object.keys(back).forEach(function (p) { st.money[p] = (st.money[p] || 0) + back[p]; st.pot -= back[p]; });
        if (st.pot < 0) st.pot = 0;
      }
      st.refund = back; st.potIn = {}; if (st.owe) st.held = {};
      st.on = false; st.ended = now; st.ch = null;
      return { st: st, res: null };
    } else throw new Error('Unknown CTP action.');
  }
  var pre = (ctpUp_(st) || (st.ch && (st.ch.phase === 'offer' || st.ch.phase === 'lead'))) ? null : JSON.stringify(st);   // Undo comes back to here, with every shot kept
  res = ctpResolve_(st, now, rnd);
  return { st: st, res: res, pre: res ? pre : null };
}

/** What the app and the watcher see. */
function ctpViewOf_(st) {
  if (!st) return { on: false };
  var v = JSON.parse(JSON.stringify(st));
  if (v.ch === undefined) v.ch = null;
  v.up = ctpUp_(st);
  v.settle = ctpSettle_(st); delete v.owe; delete v.held; delete v.paid;
  v.hn = ctpHoleNo_(st); if (!v.turn) v.turn = 1;
  if (v.plan) v.left = ctpLeft_(st);
  if (v.pick) v.pick.ms = v.pick.by ? 0 : Math.max(0, v.pick.until - Date.now());   // time left, so nobody's clock has to be right
  v.leader = ctpLeader_(st);
  var a = ctpActive_(st);
  v.phase = a.kind;
  v.next = v.up ? (function () { var i = a.order.indexOf(v.up); for (var k = i + 1; k < a.order.length; k++) if (!ctpShotOf_(st, a.order[k])) return a.order[k]; return ''; })() : '';
  if (st.ch) {
    v.ch.eligible = ctpEligible_(st); v.ch.min = st.ch.fixed || 2; v.ch.max = st.ch.fixed || st.ch.pot0 + 1;
    if (st.ch.phase === 'shoot' && st.ch.reveal) {
      Object.keys(st.ch.cost).forEach(function (p) {
        if (st.ch.reveal.indexOf(p) >= 0) return;
        v.money[p] = (v.money[p] || 0) + st.ch.cost[p]; v.pot -= st.ch.cost[p]; v.ch.cost[p] = null;   // still spinning
      });
      v.ch.hidden = st.ch.order.filter(function (p) { return st.ch.reveal.indexOf(p) < 0; });
    }
  }
  return v;
}

function ctpFt_(ft) {
  if (ft == null) return '';
  var inch = ctpIn_(ft), f = Math.floor(inch / 12), i = inch % 12;
  return f ? f + '\'' + i + '"' : i + '"';   // under a foot: inches only
}

// ---------- Google side ----------

function ctpLoad_() {
  var raw = apiProps_().getProperty(CTP_KEY_);
  try { return raw ? JSON.parse(raw) : null; } catch (e) { return null; }
}

function ctpView_() { return ctpViewOf_(ctpLoad_()); }
function ctpBrief_() { var st = ctpLoad_(); return { on: !!(st && st.on), rev: st ? st.rev : 0, ended: (st && st.ended) || 0 }; }

function apiCtp_(b) {
  try { return apiCtp0_(b); } catch (err) { return { ok: false, error: String(err && err.message || err) }; }
}

function apiCtp0_(b) {
  var user = apiUser_(b.token), isAdmin = !!(user && user.admin);
  var isAgent = String(b.key || '') === AGENT_KEY_;
  if (b.op === 'state') return { ok: true, ctp: ctpView_() };
  var isPlayer = !!(user && ['answer', 'leadopt', 'paid', 'unpaid', 'pick'].indexOf(b.op) >= 0);
  if (!isAdmin && !isAgent && !isPlayer) return { ok: false, code: user ? 'denied' : 'auth', error: user ? 'Only Ty can run CTP.' : 'Please sign in again.' };
  if (isAgent && !isAdmin && ['shot', 'reveal', 'peek'].indexOf(b.op) < 0) return { ok: false, error: 'The watcher can only report shots and reveal buy-ins.' };
  if (b.op === 'peek') {   // the watcher needs the real buy-ins for the host's reveal, before the app shows them
    if (!isAgent && !isAdmin) return { ok: false, error: 'Not allowed.' };
    var stp = ctpLoad_();
    return { ok: true, cost: stp && stp.ch ? stp.ch.cost : {}, order: stp && stp.ch ? stp.ch.order : [], max: stp && stp.ch ? (stp.ch.fixed || stp.ch.pot0 + 1) : 0, fixed: stp && stp.ch ? (stp.ch.fixed || 0) : 0, k: stp && stp.ch ? stp.ch.k : 0 };
  }
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var props = apiProps_(), raw = props.getProperty(CTP_KEY_), st = null;
    try { st = raw ? JSON.parse(raw) : null; } catch (e) {}
    if (b.op === 'undo') {
      if (!isAdmin) return { ok: false, error: 'Only Ty can undo.' };
      var prev = props.getProperty('CTP_UNDO0');
      if (!prev) return { ok: false, error: 'Nothing to undo.' };
      for (var i = 0; i < CTP_UNDO_N_ - 1; i++) {
        var nx = props.getProperty('CTP_UNDO' + (i + 1));
        if (nx) props.setProperty('CTP_UNDO' + i, nx); else props.deleteProperty('CTP_UNDO' + i);
      }
      props.deleteProperty('CTP_UNDO' + (CTP_UNDO_N_ - 1));
      var back = JSON.parse(prev);
      back.rev = (st ? st.rev : 0) + 1;
      if (back.owe && st && st.id === back.id) back.paid = st.paid || [];   // money that changed hands isn't undone
      props.setProperty(CTP_KEY_, JSON.stringify(back));
      if (!!(st && st.on) !== !!back.on) boardBust_();
      return { ok: true, ctp: ctpViewOf_(back), undone: true };
    }
    var was = !!(st && st.on);
    var out = ctpApply_(st, b, isAdmin, Date.now(), Math.random, user ? user.name : '');
    out.st.rev = (st ? st.rev : 0) + 1;
    var s = JSON.stringify(out.st);
    if (s.length > 8500) { out.st.hist = out.st.hist.slice(-4); s = JSON.stringify(out.st); }
    if (out.keep) { props.setProperty(CTP_KEY_, s); return { ok: true, ctp: ctpViewOf_(out.st) }; }   // a paid mark: nothing for Undo
    for (var k = CTP_UNDO_N_ - 1; k > 0; k--) {
      var pv = props.getProperty('CTP_UNDO' + (k - 1));
      if (pv) props.setProperty('CTP_UNDO' + k, pv);
    }
    if (raw && b.op !== 'start') props.setProperty('CTP_UNDO0', out.pre || raw); else for (var u = 0; u < CTP_UNDO_N_; u++) props.deleteProperty('CTP_UNDO' + u);
    props.setProperty(CTP_KEY_, s);
    if (out.res && out.res.r) try { ctpLogHole_(out.st, out.res); } catch (e) { console.error(e); }
    if (was && !out.st.on) try { ctpGameSave_(out.st); } catch (e) { console.error(e); }   // Dec 3: CTP Games tab
    if (was !== out.st.on) boardBust_();
    return { ok: true, ctp: ctpViewOf_(out.st), result: out.res };
  } finally { lock.releaseLock(); }
}

/** One row per finished hole on the CTP Log tab. */
function ctpLogHole_(st, res) {
  var ss = SpreadsheetApp.getActive() || SpreadsheetApp.openById(LEAGUE_SHEET_ID);
  var sh = ss.getSheetByName(CTP_LOG_TAB_);
  if (!sh) {
    sh = ss.insertSheet(CTP_LOG_TAB_);
    sh.appendRow(['Time', 'Game', 'Hole', 'Result', 'Winner', 'Distance', 'Pot', 'Shots (in order)']);
    sh.setFrozenRows(1);
  }
  var label = { win: 'Win', noqualy: 'No qualy', tie: 'Tie (push)' }[res.r] || res.r;
  var shots = res.shots.map(function (s) { return s.p + ': ' + (s.g === 1 ? (s.ft == null ? 'green' : ctpFt_(s.ft)) : 'missed'); }).join(' · ');
  (res.ch || []).forEach(function (c) {
    shots += ' | ' + (c.fixed ? '$' + c.fixed + ' challenge ' : 'Challenge ') + c.k + ': ' + c.shots.map(function (x) { return x.p + ' ($' + (c.cost || {})[x.p] + ') ' + (x.g === 1 ? (x.ft == null ? 'green' : ctpFt_(x.ft)) : 'missed'); }).join(', ') +
      (c.free ? '; free shot ' + (c.free.g === 1 && c.free.ft != null ? ctpFt_(c.free.ft) : 'missed') : '');
  });
  sh.appendRow([new Date(res.t), st.id, res.n, label, res.w || (res.tied || []).join(' & '), res.ft == null ? '' : ctpFt_(res.ft), res.pot, shots]);
}

// ---------- CTP Games tab (Dec 3, 2026) ----------
// One row per finished game, written when Ty ends CTP (and again if an Undo reopens it and it's ended again).
// Won comes from the game's CTP Log rows (pots of holes won); Paid = Won - Net (antes and challenge buy-ins, after any
// hand-back at the end). The app's Season > Earning$ reads them with GET ?api=ctp&games=1. Delete a row to leave a game out.
var CTP_GAMES_TAB_ = 'CTP Games';

function ctpGamesSheet_(ss, make) {
  var sh = ss.getSheetByName(CTP_GAMES_TAB_);
  if (!sh && make) {
    sh = ss.insertSheet(CTP_GAMES_TAB_);
    sh.appendRow(['Game', 'Night', 'Started', 'Ended', 'Players', 'Net', 'Won', 'Paid', 'Handed back']);
    sh.setFrozenRows(1);
  }
  return sh;
}

function ctpWonFromLog_(ss, id) {
  var sh = ss.getSheetByName(CTP_LOG_TAB_), won = {};
  if (!sh || sh.getLastRow() < 2) return won;
  sh.getRange(2, 1, sh.getLastRow() - 1, 7).getValues().forEach(function (r) {
    if (String(r[1]) !== String(id) && String(Number(r[1])) !== String(Number(id))) return;
    if (String(r[3]) !== 'Win' || !r[4]) return;
    var w = String(r[4]);
    won[w] = (won[w] || 0) + (Number(r[6]) || 0);
  });
  return won;
}

function ctpGameSave_(st) {
  if (!st || st.on || !st.id || !st.ended) return;
  var ss = SpreadsheetApp.getActive() || SpreadsheetApp.openById(LEAGUE_SHEET_ID), tz = ss.getSpreadsheetTimeZone();
  var sh = ctpGamesSheet_(ss, true), money = st.money || {}, won = ctpWonFromLog_(ss, st.id), paid = {};
  var names = Object.keys(money);
  Object.keys(won).forEach(function (p) { if (names.indexOf(p) < 0) names.push(p); });
  names.forEach(function (p) { paid[p] = Math.round(((won[p] || 0) - (money[p] || 0)) * 100) / 100; });
  var t0 = new Date(Number(st.started) || Number(st.id));
  var vals = ['\'' + st.id, '\'' + Utilities.formatDate(t0, tz, 'yyyy-MM-dd'), t0, new Date(Number(st.ended)), names.join(', '),
    JSON.stringify(money), JSON.stringify(won), JSON.stringify(paid), JSON.stringify(st.refund || {})];
  var last = sh.getLastRow(), row = 0;
  if (last > 1) {
    var ids = sh.getRange(2, 1, last - 1, 1).getDisplayValues();
    for (var i = 0; i < ids.length; i++) if (String(ids[i][0]) === String(st.id)) { row = i + 2; break; }
  }
  if (row) sh.getRange(row, 1, 1, vals.length).setValues([vals]); else sh.appendRow(vals);
}

/** GET ?api=ctp&games=1 : every saved game. Saves the last game first if it ended but isn't on the tab yet. */
function ctpGames_() {
  var ss = SpreadsheetApp.getActive() || SpreadsheetApp.openById(LEAGUE_SHEET_ID), tz = ss.getSpreadsheetTimeZone();
  var st = ctpLoad_(), sh = ctpGamesSheet_(ss, false);
  if (st && !st.on && st.ended && st.id) {
    var have = !!sh && sh.getLastRow() > 1 && sh.getRange(2, 1, sh.getLastRow() - 1, 1).getDisplayValues()
      .some(function (r) { return String(r[0]) === String(st.id); });
    if (!have) {
      var lock = LockService.getScriptLock();
      if (lock.tryLock(5000)) { try { ctpGameSave_(st); } finally { lock.releaseLock(); } }
      sh = ctpGamesSheet_(ss, false);
    }
  }
  if (!sh || sh.getLastRow() < 2) return [];
  function j(x) { try { return JSON.parse(String(x || '{}')); } catch (e) { return {}; } }
  return sh.getRange(2, 1, sh.getLastRow() - 1, 9).getValues().filter(function (r) { return r[0] !== ''; }).map(function (r) {
    var night = r[1] instanceof Date ? Utilities.formatDate(r[1], tz, 'yyyy-MM-dd') : String(r[1]);
    return { id: String(r[0]), night: night, players: String(r[4]).split(', ').filter(String), net: j(r[5]), won: j(r[6]), paid: j(r[7]) };
  });
}
