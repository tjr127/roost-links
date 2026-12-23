// The test scorebook (Dec 21, 2026). Robot rounds only: everything lives in one row of test_room. Pure, no database.
import { act, booth, fresh, type Row, type State, view } from "./order.ts";
import { league, lgStrokes, start as startLeague } from "./league.ts";
export type Man = { name: string; gspro: string[]; index: number };
// Made-up stroke index per hole (1-18), so net honors differ from gross. Not a real course's.
const SI = [7, 13, 3, 17, 9, 1, 15, 5, 11, 8, 14, 4, 18, 10, 2, 16, 6, 12];
const strokes = (idx: number, hole: number) => { const c = Math.max(0, Math.round(idx)); return Math.floor(c / 18) + (SI[hole - 1] <= c % 18 ? 1 : 0); };
const low = (x: unknown) => String(x ?? "").trim().toLowerCase();
export const blank = (n = 1): State => ({ n, round: null, start: null, last: null, set: false, players: [], want: 0, seen: [], extra: [], notes: [], scores: {}, par: {}, turn: local(fresh(null, n)) });
function local(t: State): State { t.remote = []; return t; }   // nobody is online in a robot round, Jeff included
export function sheetName(x: unknown, men: Man[]): string {
  const w = low(x); if (!w) return "";
  return men.find((m) => low(m.name) === w || m.gspro.some((g) => low(g) === w))?.name ?? String(x).trim().slice(0, 40);
}
const add = (r: State, n: string) => { if (n && !r.players.includes(n)) r.players.push(n); };
// Who has really hit (Dec 21: KOB was typed in, Tom was in the round, and the order waited on KOB). Once as many men have hit as were typed in,
// a typed-in man who hasn't hit isn't in the round. So is anyone who hasn't hit when somebody tees off on the next hole.
const say = (r: State, s: string) => { r.notes = (r.notes || []).concat(s).slice(-6); };
function hit(r: State, n: string) {
  if (!n) return;
  r.seen ??= []; r.extra ??= [];
  if (!r.seen.includes(n)) r.seen.push(n);
  if (r.set && !r.players.includes(n)) { r.players.push(n); r.extra.push(n); say(r, n + " is in the GSPro round but wasn't typed in: added."); }
}
function dropGhosts(r: State, teed: number) {
  if (!r.set || !(r.seen || []).length || !(r.seen.length >= r.want || (r.start !== null && teed > r.start))) return;
  for (const g of r.players.filter((n: string) => !r.seen.includes(n))) {
    const x = r.extra.shift(), swap = (a: string[]) => { const b = a.filter((n) => n !== x || !x); const i = b.indexOf(g); if (i >= 0) b.splice(i, 1, ...(x ? [x] : [])); else if (x) b.push(x); return b; };
    r.players = swap(r.players); for (const h of Object.keys(r.turn.orders || {})) r.turn.orders[h] = swap(r.turn.orders[h]);
    r.turn.stop = null; say(r, g + " was typed in but isn't in the GSPro round: taken out" + (x ? ", " + x + " has his spot." : "."));
  }
  r.want = r.players.length;
}
function sawHole(r: State, h: number) { if (!(h >= 1 && h <= 18)) return; if (r.start === null || h < r.start) r.start = h; if (r.last === null || h > r.last) r.last = h; }
export function rows(r: State, men: Man[]): Row[] {
  if (r.start === null) return [];
  const end = r.start >= 10 || r.last >= 10 ? 18 : 9, out: Row[] = [];
  for (const n of r.players) for (let h = r.start; h <= end; h++) {
    const g = r.scores[n]?.[h] ?? null;
    out.push({ name: n, hole: h, par: r.par[h] ?? null, gross: g, net: g === null ? null : g - (r.league ? lgStrokes(men, n, h) : strokes(men.find((m) => m.name === n)?.index ?? 0, h)) });
  }
  return out;
}
const look = (r: State, men: Man[], now: number) => ({ ...view(r.turn, rows(r, men), now), test: true });

/** One request against the room. Changes r in place, returns the answer. */
export function handle(route: string, r: State, men: Man[], now: number, b: any): State {
  if (route === "setup") {   // a clean slate: players in tee order (may be empty: then they're added as they show up)
    const mode = ["off", "watch", "on"].includes(b.mode) ? b.mode : r.turn.mode, n = r.n + 1;
    Object.assign(r, blank(n)); r.turn.mode = mode;
    for (const p of (Array.isArray(b.players) ? b.players : []).slice(0, 8)) add(r, sheetName(p, men));
    r.set = r.players.length > 0; r.want = r.players.length;
    r.league = null; r.lg = {}; if (b.league && r.players.length >= 2) startLeague(r, men);   // Dec 22: a pretend league night
    return { ...look(r, men, now), players: r.players };
  }
  if (route === "agent") {
    const res: State[] = [], holes = (Array.isArray(b.holes) ? b.holes : []).slice(0, 200);
    const rd = holes.length ? Number(holes[0].round) : NaN;
    if (Number.isFinite(rd) && rd !== r.round) {   // a new GSPro round: new scores, same men if they were given
      if (r.round !== null) { const keep = r.set ? r.players : [], mode = r.turn.mode, n = r.n + 1; Object.assign(r, blank(n)); r.lg = {}; r.turn.mode = mode; r.players = keep; r.set = keep.length > 0; r.want = keep.length; }
      r.round = rd;
    }
    for (const h of holes) {
      const name = sheetName(h.player, men), hole = Number(h.hole), gross = Number(h.gross);
      const o: State = { player: h.player, hole: h.hole, text: h.text ?? "" };
      if (!name || !Number.isInteger(hole) || hole < 1 || hole > 18 || !Number.isInteger(gross) || gross < 1 || gross > 20) { res.push({ ...o, status: "not a score" }); continue; }
      hit(r, name); add(r, name); sawHole(r, hole); if (Number(h.par)) r.par[hole] = Number(h.par);
      r.scores[name] ??= {};
      o.status = r.scores[name][hole] === gross ? "same" : "saved"; r.scores[name][hole] = gross; res.push(o);
      if (r.league) { r.lg ??= {}; r.lg[name] ??= {}; r.lg[name][hole] = { g: gross, putts: Number(h.putts) || 0, mull: Number(h.mulligans) || 0, shots: Array.isArray(h.shots) ? h.shots.slice(0, 20) : [] }; }
    }
    dropGhosts(r, 0); look(r, men, now);
    return { ok: true, test: true, results: res, notes: r.notes || [] };
  }
  if (route === "league") return league(r, men, String(b.today ?? "").slice(0, 10), b.kind === "garbage" ? "garbage" : "data");
  if (route === "poll") {
    const q = { ...b };
    if (Array.isArray(b.players)) { if (!r.set) for (const p of b.players.slice(0, 8)) add(r, sheetName(p, men)); }
    if (b.shot) { hit(r, sheetName(b.shot.name, men)); sawHole(r, Number(b.shot.hole)); dropGhosts(r, Number(b.shot.hole)); }
    q.players = r.players.slice();
    if (b.follow) q.follow = sheetName(b.follow, men);
    if (b.done) q.done = { ...b.done, name: sheetName(b.done.name, men) };
    const last = r.turn.boothAt || 0; booth(r.turn, rows(r, men), now, q); if (now - last < 8000) r.turn.boothAt = last;
    return look(r, men, now);
  }
  if (route === "tap") { const e = b.op && b.op !== "state" ? act(r.turn, rows(r, men), now, b).error : ""; const v = look(r, men, now); return e ? { ...v, ok: false, error: e } : { ...v, players: r.players, scores: r.scores }; }
  return { ok: false, error: "Unknown route" };
}
