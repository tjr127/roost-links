// The test scorebook (Dec 21, 2026). Robot rounds only: everything lives in one row of test_room. Pure, no database.
import { act, booth, fresh, type Row, type State, view } from "./order.ts";
import { league, lgStrokes, start as startLeague, startTwo, twoGroup, wantsTwo } from "./league.ts";
import { groupOf, nextGroup, prom, startProm, strokes as promStrokes } from "./prom.ts";
import { casual, firstHole, fmtBad, holesOf, oneBall, lastHole, startCasual, strokes as casStrokes, wants } from "./casual.ts";
import { wolfStep } from "./wolf.ts";
import { assHoles, teamHoles } from "./ass.ts";
import { teamName, teamNames, triBad, triHoles } from "./tri.ts";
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
  if (r.casual?.tri || r.turn.tri) return;   // Dec 27, triples: every team stays, whether GSPro has seen it hit or not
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
  // Triples: the men's rows from the night's first hole on, as on the real server; order.ts turns them into teams.
  const tri = !!r.casual?.tri; if (tri) r.turn.tri = r.casual.teams;
  // Jan 1: Wolf too, so the wolf is up before the first shot
  const from = tri || r.casual?.wolf ? firstHole(r) : r.start; if (from === null) return [];
  const end = r.casual ? lastHole(r) : r.start >= 10 || r.last >= 10 ? 18 : 9, out: Row[] = [];
  for (const n of r.players) for (let h = from; h <= end; h++) {
    const g = r.scores[n]?.[h] ?? null;
    out.push({ name: n, hole: h, par: r.par[h] ?? null, gross: g, net: g === null ? null : g - (r.prom ? promStrokes(men, n, h) : r.casual ? casStrokes(r, men, n, h) : r.league ? lgStrokes(men, n, h) : strokes(men.find((m) => m.name === n)?.index ?? 0, h)) });
  }
  return out;
}
// Dec 24, the Prom rehearsal: the next group is up. Fresh hitting order and round; the scores of the groups before stay in r.prom.book.
function seat(r: State, g: number) {
  const P = r.prom, mode = r.turn.mode, n = r.n + 1;
  Object.assign(r, blank(n)); r.turn.mode = mode; r.prom = P; P.at = g; r.players = P.groups[g].slice(); r.set = true; r.want = r.players.length;
  say(r, "Prom: group " + (g + 1) + " is up: " + r.players.join(", ") + ".");
}
// Dec 27: two groups of robots on one league night. The other group is up: fresh hitting order, the scores stay in r.lg.
function seatTwo(r: State, g: number) {
  const mode = r.turn.mode, n = r.n + 1; Object.assign(r, blank(n)); r.turn.mode = mode; r.league.at = g; r.players = (g ? r.league.late : r.league.early).slice(); r.set = true; r.want = r.players.length;
  say(r, (g ? "Late" : "Early") + " group is up: " + r.players.join(", ") + ".");
}
// Jan 1: Wolf. The robots' picks, and the wolf first on the tee.
function wolf(r: State, men: Man[], shot?: { name: string; hole: number }) { if (r.casual?.wolf) wolfStep(r, holesOf(r), (n, h) => { const x = r.lg?.[n]?.[h]; return x ? x.g - casStrokes(r, men, n, h) : null; }, shot); }
const look = (r: State, men: Man[], now: number) => ({ ...view(r.turn, rows(r, men), now), test: true });

// One finished hole into the Prom book. True if it's new or changed. The nine follows the holes really played.
function book(r: State, n: string, h: any): boolean {
  const hole = Number(h.hole), g = Number(h.gross); if (!n || groupOf(r, n) < 0 || !(hole >= 1 && hole <= 18) || !Number.isInteger(g) || g < 1 || g > 20) return false;
  if ((hole >= 10) !== !!r.prom.back) { if (Object.keys(r.prom.book).length) return false; r.prom.back = hole >= 10; }
  const x = { g, putts: Number(h.putts) || 0, mull: Number(h.mulligans) || 0, shots: Array.isArray(h.shots) ? h.shots.slice(0, 20) : [] }, b = (r.prom.book[n] ??= {}), same = JSON.stringify(b[hole]) === JSON.stringify(x);
  b[hole] = x; return !same;
}
/** One request against the room. Changes r in place, returns the answer. */
export function handle(route: string, r: State, men: Man[], now: number, b: any): State {
  if (route === "setup") {   // a clean slate: players in tee order (may be empty: then they're added as they show up)
    const mode = ["off", "watch", "on"].includes(b.mode) ? b.mode : r.turn.mode, n = r.n + 1, wasProm = r.prom ?? null, wasLeague = r.league ?? null, wasLg = r.lg ?? null;
    Object.assign(r, blank(n)); r.turn.mode = mode; r.prom = null; r.league = null; r.casual = null; r.lg = {};
    if (b.prom) {   // Dec 24: the Prom rehearsal, three groups one after the other
      const bad = startProm(r, wasProm, b, now); if (bad) return { ok: false, error: bad };
      seat(r, r.prom.at); return { ...look(r, men, now), players: r.players, groups: r.prom.groups };
    }
    for (const p of (Array.isArray(b.players) ? b.players : []).slice(0, 8)) add(r, sheetName(p, men));
    r.set = r.players.length > 0; r.want = r.players.length;
    const day = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date(now));
    if (b.league && r.players.length >= 2 && wantsTwo(r, day)) startTwo(r, wasLeague, wasLg);
    else if (b.league && r.players.length >= 2 && wants(r, day) && r.plan.fmt === "tri") {   // Dec 27: triples, Team1 to TeamN in GSPro
      const bad = triBad(r.plan, r.players); if (bad) return { ok: false, error: bad };
      r.players = r.plan.teams.flat(); r.want = r.players.length; startCasual(r);
      return { ...look(r, men, now), players: teamNames(r.casual.teams) };
    }
    else if (b.league && r.players.length >= 2 && wants(r, day)) { const bad = fmtBad(r.plan, r.players); if (bad) return { ok: false, error: bad }; startCasual(r); wolf(r, men); }   // Dec 25: a casual night with matches, see casual.ts
    else if (b.league && r.players.length >= 2) startLeague(r, men);   // Dec 22: a pretend league night
    return { ...look(r, men, now), players: r.players };
  }
  if (route === "agent") {
    const res: State[] = []; let holes = (Array.isArray(b.holes) ? b.holes : []).slice(0, 200);
    const ass = !!r.casual?.ass, tri = !!r.casual?.tri, asRound = holes.length ? Number(holes[0].round) : NaN;
    if (ass) holes = assHoles(holes, Array.isArray(b.swings) ? b.swings.slice(0, 200) : null, r.casual.teams, (x: unknown) => sheetName(x, men));   // team holes, as the real server does it
    if (oneBall(r)) holes = teamHoles(r.casual.fmt, holes, Array.isArray(b.swings) ? b.swings.slice(0, 200) : null, r.casual.teams, (x: unknown) => sheetName(x, men), !!r.casual.curse);   // Dec 28: a scramble or alt shot night
    if (tri) holes = triHoles(holes, r.casual.teams, (x: unknown) => sheetName(x, men)).filter((h: any) => h.tri);
    if (r.prom && holes.length) {
      const names = holes.map((h: any) => sheetName(h.player, men)), g = nextGroup(r, names); if (g >= 0) seat(r, g);
      // An older group's round sent again (its men aren't up any more): keep the scores, leave the order alone.
      const gs = names.map((n: string) => groupOf(r, n)).filter((x: number) => x >= 0);
      if (gs.length && Math.max(...gs) < r.prom.at) { for (const h of holes) res.push({ player: h.player, hole: h.hole, text: h.text ?? "", status: book(r, sheetName(h.player, men), h) ? "saved" : "same" }); return { ok: true, test: true, results: res, notes: r.notes || [] }; }
    }
    const rd = asRound;
    if (r.league?.two && holes.length) {
      const g = twoGroup(r, holes.map((h: any) => sheetName(h.player, men)));
      if (g === 1 && r.league.at === 0) seatTwo(r, 1);
      else if (g === 0 && r.league.at === 1) {   // the early group's file, sent again after the late group sat down
        for (const h of holes) { const n = sheetName(h.player, men), k = Number(h.hole), q = Number(h.gross), ok = Number.isInteger(k) && Number.isInteger(q) && q > 0 && q <= 20; if (ok) (r.lg[n] ??= {})[k] = { g: q, putts: Number(h.putts) || 0, mull: Number(h.mulligans) || 0, shots: Array.isArray(h.shots) ? h.shots.slice(0, 20) : [] }; res.push({ player: h.player, hole: h.hole, text: h.text ?? "", status: ok ? "same" : "not a score" }); }
        return { ok: true, test: true, results: res, notes: r.notes || [] };
      }
    }
    if (r.prom && Number.isFinite(rd) && rd !== r.round) {   // this group's round is new (or loaded again): its men start over
      const again = r.round !== null; if (again) seat(r, r.prom.at); for (const n of r.players) delete r.prom.book[n]; r.round = rd;
    } else if (ass || tri) { if (Number.isFinite(rd)) r.round = rd;   // three GSPro rounds make one ASS night: the scores stay. Triples too, like the real sheet: a round set up again after a crash goes on
    } else if (Number.isFinite(rd) && rd !== r.round) {   // a new GSPro round: new scores, same men if they were given
      if (r.round !== null) { const keep = r.set ? r.players : [], mode = r.turn.mode, n = r.n + 1; Object.assign(r, blank(n)); if (!r.league?.two) r.lg = {}; r.turn.mode = mode; r.players = keep; r.set = keep.length > 0; r.want = keep.length; }
      r.round = rd;
    }
    for (const h of holes) {
      const name = sheetName(h.player, men), hole = Number(h.hole);
      // Dec 28: cursed putts, decided once a hole like the real server: a 3-putt the agent rolled as a 4 or 5
      const had = r.lg?.[name]?.[hole], cz = !r.casual?.curse || Number(h.putts) !== 3 ? 0 : had ? had.cz ?? 0 : [4, 5].includes(Number(h.curse)) ? Number(h.curse) : 0, gross = Math.min(20, Number(h.gross) + (cz ? cz - 3 : 0));   // Jan 1: a robot's 37 never saved, and Wolf waited on that hole: over 20 counts as 20
      const o: State = { player: h.player, hole: h.hole, text: (h.text ?? "") + (cz ? "  ** CURSED " + cz + "-PUTT: counts as " + gross + " **" : ""), ...(cz ? { cursed: cz } : {}) };
      if (!name || !Number.isInteger(hole) || hole < 1 || hole > 18 || !Number.isInteger(gross) || gross < 1 || gross > 20) { res.push({ ...o, status: "not a score" }); continue; }
      if (!tri) { hit(r, name); add(r, name); } sawHole(r, hole); if (Number(h.par)) r.par[hole] = Number(h.par);
      r.scores[name] ??= {};
      o.status = r.scores[name][hole] === gross ? "same" : "saved"; r.scores[name][hole] = gross; res.push(o);
      if (r.prom) book(r, name, h);
      if (r.league || r.casual) { r.lg ??= {}; r.lg[name] ??= {}; r.lg[name][hole] = { g: gross, putts: cz || Number(h.putts) || 0, ...(cz ? { cz } : {}), mull: Number(h.mulligans) || 0, shots: Array.isArray(h.shots) ? h.shots.slice(0, 20) : [] }; }
    }
    dropGhosts(r, 0); wolf(r, men); look(r, men, now);
    return { ok: true, test: true, results: res, notes: r.notes || [] };
  }
  if (route === "league" && r.prom) return prom(r, men, String(b.today ?? "").slice(0, 10), b.kind === "garbage" ? "garbage" : "data");
  if (route === "league" && r.casual) return casual(r, men, String(b.today ?? "").slice(0, 10), b.kind === "garbage" ? "garbage" : "data");
  if (route === "league") return league(r, men, String(b.today ?? "").slice(0, 10), b.kind === "garbage" ? "garbage" : "data");
  if (route === "poll") {
    const q = { ...b };
    if (r.casual?.tri) {   // the teams come from the plan, so a check-in without them can't turn it back into a night of single men
      q.players = teamNames(r.casual.teams); q.teams = r.casual.teams; for (const k of ["shot", "done"]) if (b[k]) q[k] = { ...b[k], name: teamName(b[k].name) }; if (b.follow) q.follow = teamName(b.follow);
      if (b.shot) sawHole(r, Number(b.shot.hole));
      const last = r.turn.boothAt || 0; booth(r.turn, rows(r, men), now, q); if (now - last < 8000) r.turn.boothAt = last;
      return look(r, men, now);
    }
    if (Array.isArray(b.teams) && b.teams.length > 1) r.turn.tri = b.teams;   // teams sent on a night without a plan: nobody typed in gets dropped
    if (r.prom) {   // two names on GSPro's screen, or one shot, from a group still to play
      const up = (Array.isArray(b.players) ? b.players.slice(0, 8) : []).map((p: any) => sheetName(p, men)), g = b.shot ? nextGroup(r, [sheetName(b.shot.name, men)]) : -1, g2 = g >= 0 ? g : nextGroup(r, up, 2);
      if (g2 >= 0) seat(r, g2);
    }
    if (r.league?.two && r.league.at === 0 && r.league.early.every((n: string) => r.lg?.[n]?.[18])) {   // not before the early group is done: the booth can still have the last round's names   // two late names on GSPro's screen, or a late man's shot
      const up = (Array.isArray(b.players) ? b.players.slice(0, 8) : []).map((p: any) => sheetName(p, men)).filter((n: string) => r.league.late.includes(n));
      if (up.length >= 2 || (b.shot && r.league.late.includes(sheetName(b.shot.name, men)))) seatTwo(r, 1);
    }
    if (Array.isArray(b.players)) { if (!r.set) for (const p of b.players.slice(0, 8)) add(r, sheetName(p, men)); }
    if (b.shot) { hit(r, sheetName(b.shot.name, men)); sawHole(r, Number(b.shot.hole)); dropGhosts(r, Number(b.shot.hole)); wolf(r, men, { name: sheetName(b.shot.name, men), hole: Number(b.shot.hole) }); }
    q.players = r.players.slice();
    if (b.follow) q.follow = sheetName(b.follow, men);
    if (b.done) q.done = { ...b.done, name: sheetName(b.done.name, men) };
    const last = r.turn.boothAt || 0; booth(r.turn, rows(r, men), now, q); if (now - last < 8000) r.turn.boothAt = last;
    return look(r, men, now);
  }
  if (route === "tap") { const e = b.op && b.op !== "state" ? act(r.turn, rows(r, men), now, b).error : ""; const v = look(r, men, now); return e ? { ...v, ok: false, error: e } : { ...v, players: r.casual?.tri ? teamNames(r.casual.teams) : r.players, scores: r.scores }; }
  return { ok: false, error: "Unknown route" };
}
