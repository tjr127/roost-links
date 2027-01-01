// Hitting order (Dec 19, 2026). Pure rules, no database: best GROSS on the hole just played goes first (Ty, Dec 27; net before
// that), ties keep the last hole's order. A remote player (Jeff) goes last when his score isn't in. The order locks once the first man is off or Ty moves someone.
export type Row = { name: string; hole: number; par: number | null; gross: number | null; net: number | null };
export type State = Record<string, any>;
export const REMOTE = ["Jeff"];
const MODES = ["off", "watch", "on"], TVS = ["auto", "strip", "mid", "fin", "none"];

export function fresh(old: State | null, night: number): State {
  return { night, mode: old && MODES.includes(old.mode) ? old.mode : "off", tv: "auto", remote: REMOTE.slice(), groups: null, grp: "auto",
    gspro: null, gsproAt: 0, orders: {}, locks: {}, manual: {}, done: {}, stop: null, watch: { ok: 0, n: 0 }, boothAt: old?.boothAt || 0 };
}

function facts(s: State, rows: Row[]) {
  const by: Record<string, Record<number, Row>> = {}, holes: number[] = [], card: string[] = [];
  for (const r of rows) { if (!by[r.name]) { by[r.name] = {}; card.push(r.name); } by[r.name][r.hole] = r; if (!holes.includes(r.hole)) holes.push(r.hole); }
  holes.sort((a, b) => a - b);
  const scored = (n: string, h: number) => by[n]?.[h]?.gross != null;
  const fin = (n: string, h: number) => scored(n, h) || (s.done[n] || []).includes(h);
  const net = (n: string, h: number) => scored(n, h) && by[n][h].net != null ? Number(by[n][h].net) : null;
  const gross = (n: string, h: number) => scored(n, h) ? Number(by[n][h].gross) : null;
  return { by, holes, card, scored, fin, net, gross };
}
type F = ReturnType<typeof facts>;

function group(s: State, f: F, now: number): { names: string[]; which: string } {
  const on = (a: string[]) => (a || []).filter((n, i) => f.card.includes(n) && a.indexOf(n) === i);
  const g = s.groups, e = on(g?.early), l = on(g?.late);
  if (s.grp === "early" && e.length) return { names: e, which: "early" };
  if (s.grp === "late" && l.length) return { names: l, which: "late" };
  const live = now - (s.gsproAt || 0) < 30 * 60000 ? on(s.gspro) : [];
  if (live.length) return { names: live, which: "gspro" };
  if (e.length || l.length) {
    const over = (a: string[]) => a.every((n) => f.holes.every((h) => f.fin(n, h)));
    return !e.length || (l.length && over(e)) ? { names: l, which: "late" } : { names: e, which: "early" };
  }
  return { names: f.card.slice(), which: "card" };
}

// Jan 1, 2027, Wolf: the wolf tees off first. first = { hole: name }, from the booth's check-in (the practice night sets it itself); a lock or Ty's own order wins.
const lead = (s: State, a: string[], h: number) => { const w = s.first?.[h]; return w && a.includes(w) ? [w, ...a.filter((n) => n !== w)] : a; };
const locked = (s: State, f: F, G: string[], h: number) => !!s.orders[h] && (!!s.locks[h] || G.some((n) => f.fin(n, h)));
function order(s: State, f: F, G: string[], h: number): string[] {
  const keep = (a: string[]) => a.filter((n) => G.includes(n)).concat(G.filter((n) => !a.includes(n)));
  const i = f.holes.indexOf(h);
  // Dec 21: on the first hole an untouched order is just the lineup, so an old lock (scores cleared and replayed) can't stick
  if (i <= 0 && !s.manual[h] && !G.some((n) => f.fin(n, h))) return lead(s, G.slice(), h);
  if (locked(s, f, G, h)) return keep(s.orders[h]);
  if (i <= 0) return lead(s, G.slice(), h);
  const p = f.holes[i - 1], base = order(s, f, G, p), v = (n: string) => f.gross(n, p) ?? 999;
  return lead(s, base.map((n, k) => ({ n, k })).sort((a, b) => v(a.n) - v(b.n) || a.k - b.k).map((x) => x.n), h);
}

/** Triples (Dec 27, 2026): GSPro's players are Team1, Team2..., so the order is of teams. teams = the men in hitting order; partners' rows hold
 *  the same score, so the first man's stand for the team. Between teams it's honors like any night; tee shots rotate inside a team. */
const triOk = (s: State, rows: Row[]) => Array.isArray(s.tri) && s.tri.length > 1 && s.tri.every((t: string[]) => t.length && rows.some((r) => r.name === t[0]));
function triRows(rows: Row[], teams: string[][]): Row[] {
  return teams.flatMap((t, k) => rows.filter((r) => r.name === t[0]).map((r) => ({ ...r, name: "Team" + (k + 1) })));
}

/** What everyone should see right now. Also notes the current hole's order in the state, so a late score can't reshuffle it. */
export function view(s: State, rows: Row[], now: number) {
  const tri: string[][] | null = triOk(s, rows) ? s.tri : null; if (tri) rows = triRows(rows, tri);
  // Triples: always every team, also the ones GSPro or the booth hasn't seen yet (Dec 27: on the first hole only Team1 was left)
  const f = facts(s, rows), g = tri ? { names: f.card.slice(), which: "card" } : group(s, f, now), G = g.names, remote = (n: string) => s.remote.includes(n);
  // Dec 30: a man with a score on a later hole is past this one. A hole the app never got (23 strokes on the 5th) kept the bar TV and the order on it for good
  const past = (n: string, x: number) => f.fin(n, x) || f.holes.some((y) => y > x && f.scored(n, y));
  const h = G.length ? f.holes.find((x) => !G.every((n) => past(n, x))) ?? null : null;
  const jeff = REMOTE.filter((n) => f.card.includes(n)).map((n) => ({ name: n, local: !remote(n) }));
  const out: State = { ok: true, night: s.night, mode: s.mode, tv: s.tv, stop: s.stop, watch: s.watch, booth: now - (s.boothAt || 0) < 20000,
    clicking: s.mode === "on" && !s.stop, group: g.which, grp: s.grp, groups: s.groups, jeff, remote: s.remote.filter((n: string) => G.includes(n)),
    hole: h, over: !!G.length && h === null, hitting: null, next: null, honor: null, manual: false, by: "gross", rows: [] };
  if (h === null) return out;
  // Dec 21: holes after the current one can't have a real lock yet; one left over (scores cleared and replayed) would freeze an old order.
  for (const k of Object.keys(s.orders)) if (Number(k) > h) { delete s.orders[k]; delete s.locks[k]; delete s.manual[k]; }
  const o = order(s, f, G, h);
  if (!locked(s, f, G, h)) s.orders[h] = o;
  const i = f.holes.indexOf(h), p = i > 0 ? f.holes[i - 1] : null, left = o.filter((n) => !past(n, h));
  out.hitting = left[0]; out.next = left[1] || null; out.manual = !!s.manual[h]; out.prev = p;
  if (!out.next && i < f.holes.length - 1) {   // one man left: who has the next tee unless he beats it
    const rest = o.filter((n) => n !== left[0] && f.gross(n, h) !== null).sort((a, b) => f.gross(a, h)! - f.gross(b, h)! || o.indexOf(a) - o.indexOf(b));
    if (rest.length) out.honor = { name: rest[0], net: f.net(rest[0], h), gross: f.gross(rest[0], h), tie: o.indexOf(left[0]) < o.indexOf(rest[0]) };
  }
  out.rows = o.map((n) => ({ name: n, state: past(n, h) ? "done" : n === out.hitting ? "hitting" : n === out.next ? "next" : "",
    prev: p === null ? null : f.net(n, p), net: f.net(n, h), prevGross: p === null ? null : f.gross(n, p), gross: f.gross(n, h), remote: remote(n), marked: !f.scored(n, h) && f.fin(n, h) }));
  if (tri) {   // men = the team's order on this hole: swing n is men[(n - 1) % men.length]
    const men = (n: string) => { const t = tri[Number(n.slice(4)) - 1] || []; return t.map((_, k) => t[(i + k) % t.length]); };
    out.tri = true; out.rows = out.rows.map((x: any) => ({ ...x, men: men(x.name) })); out.men = men(out.hitting);
  }
  return out;
}

const bad = (error: string) => ({ error });
/** Ty's taps (and the booth's, for "follow"). Returns { error } or {}. */
export function act(s: State, rows: Row[], now: number, b: any): { error?: string } {
  const op = String(b.op || ""), name = String(b.name || "");
  if (op === "mode") { if (!MODES.includes(b.mode)) return bad("Unknown setting"); s.mode = b.mode; s.stop = null; return {}; }
  if (op === "tv") { if (!TVS.includes(b.tv)) return bad("Unknown screen"); s.tv = b.tv; return {}; }
  if (op === "resume") { s.stop = null; return {}; }
  if (op === "group") { if (!["auto", "early", "late"].includes(b.grp)) return bad("Unknown group"); s.grp = b.grp; return {}; }
  if (op === "groups") {
    const l = (a: any) => (Array.isArray(a) ? a : []).slice(0, 12).map((x: any) => String(x).slice(0, 40));
    s.groups = { early: l(b.early), late: l(b.late) }; return {};
  }
  if (op === "local") { if (!REMOTE.includes(name)) return bad("Only Jeff plays remotely"); s.remote = s.remote.filter((n: string) => n !== name).concat(b.on ? [] : [name]); return {}; }
  if (op === "undone") { s.done[name] = (s.done[name] || []).filter((x: number) => x !== Number(b.hole)); return {}; }   // works after the hole has moved on
  const v = view(s, rows, now), h = v.hole;
  if (h === null) return bad("Nobody is left to hit.");
  if (b.hole !== undefined && Number(b.hole) !== h) return bad("That hole is done. Here's the new order.");
  if (op === "honors") { delete s.orders[h]; delete s.locks[h]; delete s.manual[h]; return {}; }
  const o: string[] = v.rows.map((r: any) => r.name), left = v.rows.filter((r: any) => r.state !== "done").map((r: any) => r.name);
  if (!left.includes(name)) return bad(o.includes(name) ? name + " already finished this hole." : name + " isn't in this group.");
  if (op === "done") { s.done[name] = (s.done[name] || []).concat(h); s.orders[h] = o; s.locks[h] = true; return {}; }
  if (!["up", "next", "last"].includes(op)) return bad("Unknown button");
  const rest = left.filter((n: string) => n !== name);
  rest.splice(op === "up" ? 0 : op === "next" ? 1 : rest.length, 0, name);
  s.orders[h] = o.filter((n) => !left.includes(n)).concat(rest); s.locks[h] = true; s.manual[h] = true;
  return {};
}

/** The booth's check-in: who is in the GSPro round, who it shows, what just happened. */
export function booth(s: State, rows: Row[], now: number, b: any) {
  s.boothAt = now;
  if (Array.isArray(b.players) && b.players.length) {   // saved again only when it changes or gets old, not on every check-in
    const l = b.players.slice(0, 12).map((x: any) => String(x).slice(0, 40));
    if (JSON.stringify(l) !== JSON.stringify(s.gspro) || now - (s.gsproAt || 0) > 60000) { s.gspro = l; s.gsproAt = now; }
  }
  if (b.teams !== undefined) {   // Triples: the men on Team1, Team2... from the night's setup; [] = not that kind of night
    const t = (Array.isArray(b.teams) ? b.teams : []).slice(0, 5).map((x: any) => (Array.isArray(x) ? x : []).slice(0, 3).map((n: any) => String(n).slice(0, 40)));
    if (t.length > 1) s.tri = t; else delete s.tri;
  }
  if (b.first !== undefined) { const w = b.first, h = Number(w?.hole); if (w && h >= 1 && h <= 18 && w.name) s.first = { [h]: String(w.name).slice(0, 40) }; else delete s.first; }   // Wolf: who tees off first
  if (b.follow) act(s, rows, now, { op: "up", name: String(b.follow) });
  if (b.done) act(s, rows, now, { op: "done", name: String(b.done.name), hole: b.done.hole });
  if (b.shot) { const h = Number(b.shot.hole); const v = view(s, rows, now); if (v.hole === h && s.orders[h]) s.locks[h] = true; }
  if (b.stop) { s.stop = { note: String(b.stop).slice(0, 160), at: now }; }
  if (TVS.includes(b.tv)) s.tv = b.tv;   // Dec 23: the scoreboard buttons on the booth panel
  if (typeof b.right === "boolean") { s.watch.n++; if (b.right) s.watch.ok++; }
}
