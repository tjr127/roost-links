// A PRETEND LEAGUE NIGHT for robot rounds (Dec 22, 2026). The robots are the late group. As many absent men are the early group, already
// finished, with made-up scores that stay the same all night. Matches, teams (net Money Ball), low net, low putts and Garbage are worked out
// from the robots' real scores. Pure, no database, never saved anywhere but test_room.
import { garbCompute_ } from "./garbage.ts";
type S = Record<string, any>;
export type Man = { name: string; gspro: string[]; index: number };
// Whistling Straits (GSPro: DPC Lake Michigan): par, stroke index and yards from GSPro's course file
const PAR = [4, 5, 3, 4, 5, 4, 3, 4, 4, 4, 5, 3, 4, 4, 4, 5, 3, 4], IDX = [15, 7, 17, 1, 5, 13, 9, 3, 11, 12, 6, 18, 14, 16, 4, 10, 8, 2];
const TEES = [["Tips", "Blue", [409, 529, 180, 448, 570, 361, 205, 452, 413, 357, 557, 137, 385, 355, 461, 537, 221, 489]],
  ["Long", "White", [361, 509, 153, 404, 528, 343, 185, 397, 371, 301, 512, 102, 331, 314, 417, 478, 165, 415]],
  ["Short", "Red", [315, 440, 109, 355, 460, 269, 127, 336, 347, 284, 476, 88, 314, 257, 355, 410, 128, 366]]] as [string, string, number[]][];
export { IDX as COURSE_IDX, PAR as COURSE_PAR, TEES as COURSE_TEES };   // casual.ts plays the same course
const POOL = ["Clint", "Donnie", "Walty", "Nick", "Schertzer", "Mike", "Stonesniffer", "Sunderman", "Tom", "KOB"];
const teeOf = (n: string) => (n === "Ty" ? "Tips" : "Long");
const nine = (r: S) => ((r.start ?? 10) >= 10 ? [10, 11, 12, 13, 14, 15, 16, 17, 18] : [1, 2, 3, 4, 5, 6, 7, 8, 9]);
/** Strokes he gets on a hole of this nine: half his index, handed out by the holes' stroke index. */
export function lgStrokes(men: Man[], name: string, hole: number): number {
  const c = Math.max(0, Math.round((men.find((m) => m.name === name)?.index ?? 0) / 2)), hs = hole >= 10 ? [10, 11, 12, 13, 14, 15, 16, 17, 18] : [1, 2, 3, 4, 5, 6, 7, 8, 9];
  const rank = hs.slice().sort((a, b) => IDX[a - 1] - IDX[b - 1]).indexOf(hole) + 1;
  return Math.floor(c / 9) + (rank <= c % 9 ? 1 : 0);
}
const pts = (net: number, par: number) => Math.max(0, Math.min(5, 2 - (net - par)));
function rnd(seed: string) {   // the same words always give the same numbers
  let h = 2166136261; for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
}
type Hole = { g: number; putts: number; mull: number; shots: unknown[] };
/** One made-up hole for a man in the early group, with believable shots so Garbage can score it. */
export function madeUp(r: S, men: Man[], n: string, h: number): Hole {
  const q = rnd(r.league.seed + "|" + n + "|" + h), par = PAR[h - 1], x = q(), over = x < 0.07 ? -1 : x < 0.4 ? 0 : x < 0.78 ? 1 : x < 0.93 ? 2 : 3;
  let g = par + Math.max(-1, over - 1) + lgStrokes(men, n, h); if (g < par - 1) g = par - 1;
  const y = q(), putts = Math.min(g - 1, y < 0.3 ? 1 : y < 0.88 ? 2 : 3), on = g - putts, prox = Math.round((putts === 1 ? 1 + q() * 6 : 3 + q() * 14) * 10) / 10;
  const len = TEES[1][2][h - 1], from = on === 1 ? len : Math.round((8 + q() * (par === 3 ? 35 : 150)) * 10) / 10, shots: unknown[] = [];
  for (let i = 1; i < on; i++) shots.push([i === 1 ? "T" : "F", i === 1 ? len : Math.round(len / (i + 1)), i === on - 1 ? "R" : "F", i === on - 1 ? from : Math.round(len / (i + 2)), 0, 0]);
  shots.push([on === 1 ? "T" : "R", from, "G", prox, 0, 0]);
  for (let i = 1; i <= putts; i++) shots.push(["G", i === 1 ? prox : 1, i === putts ? "H" : "G", i === putts ? 0 : 1, 0, 0]);
  return { g, putts, mull: 0, shots };
}
// Dec 27: both groups are robots, early then late, one GSPro round after the other. Asked for by state.plan.two (today's only):
//   { day, early: [4], late: [4], matches: [["Mike","Stonesniffer",true],...] (true = one-way), tees: { Tom: "Short" }, high: true, carry: 8 }
// A restart of the agent on the same day keeps the scores, as the real server does. Clear state.league to start over.
export const wantsTwo = (r: S, today: string) => !!(r.plan?.two && r.plan.two.day === today && Array.isArray(r.plan.two.early) && Array.isArray(r.plan.two.late));
export const twoGroup = (r: S, names: string[]): number => { const c = [r.league.early, r.league.late].map((g: string[]) => names.filter((n) => g.includes(n)).length); return c[0] === c[1] ? -1 : c[0] > c[1] ? 0 : 1; };
export function startTwo(r: S, was: S | null, lg: S | null) {
  const p = r.plan.two, same = was?.two && was.day === p.day;
  r.league = same ? was : { two: true, day: p.day, seed: String(r.n), early: p.early.slice(0, 4), late: p.late.slice(0, 4), matches: p.matches || [], tees: p.tees || {}, high: !!p.high, carry: Number(p.carry) || 0, at: 0 };
  r.lg = same ? lg || {} : {}; const g = twoGroup(r, r.players); if (g >= 0) r.league.at = g;
}
export function start(r: S, men: Man[]) {   // at setup, when the launcher asked for a league night
  const late = r.players.slice(0, 4), early = POOL.filter((n) => !late.includes(n) && men.some((m) => m.name === n)).slice(0, late.length);
  r.league = { seed: String(r.n) + "." + Math.floor(Math.random() * 1e9), late, early }; r.lg = {};
}
/** Everything the booth reads on a league night. kind: "data" (the board feed's fields for tonight) or "garbage". */
export function league(r: S, men: Man[], today: string, kind: string): S {
  const L = r.league; if (!L) return { ok: false, error: "No practice league night is on." };
  const hs = nine(r), two = !!L.two, late: string[] = !two && r.players.length ? r.players.slice(0, 4) : L.late, early: string[] = L.early.filter((n: string) => !late.includes(n)), all = late.concat(early);
  const hole = (n: string, h: number): Hole | null => early.includes(n) && !two ? madeUp(r, men, n, h) : r.lg?.[n]?.[h] ?? null;
  const net = (n: string, h: number) => { const x = hole(n, h); return x ? x.g - lgStrokes(men, n, h) : null; };
  const played = (n: string) => hs.filter((h) => hole(n, h)), thru = (n: string) => { const k = played(n).length; return k >= hs.length ? "F" : k ? String(k) : ""; };
  const gp = all.length;
  if (kind === "garbage") {
    const log: unknown[][] = []; for (const n of all) for (const h of hs) { const x = hole(n, h); if (x) { const row: unknown[] = new Array(18).fill(""); row[2] = n; row[3] = h; row[5] = x.putts; row[6] = x.mull; row[15] = PAR[h - 1]; row[17] = JSON.stringify(x.shots); log.push(row); } }
    const st = garbCompute_(all, hs.map(String), log, {}, false, {});
    return { ok: true, garbage: Object.assign(st, { on: true, night: today, label: "Practice night", roster: all, optin: [], excluded: [], pot: gp, carry: 0, carrySet: false, closed: false, rev: 1 }) };
  }
  const cards = all.map((n) => ({ name: n, tees: L.tees?.[n] ?? teeOf(n), hcp: String(Math.max(0, Math.round((men.find((m) => m.name === n)?.index ?? 0) / 2))),
    holes: hs.map((h) => { const x = hole(n, h), s = lgStrokes(men, n, h); return { hole: h, par: String(PAR[h - 1]), idx: String(IDX[h - 1]), g: x ? String(x.g) : "", s: String(s), n: x ? String(x.g - s) : "", p: x ? String(pts(x.g - s, PAR[h - 1])) : "", m: "", pen: "", cz: "", pt: x ? x.putts : "" }; }) }));
  const total = (n: string, f: (h: number) => number) => played(n).reduce((a, h) => a + f(h), 0), P = (n: string, h: number) => pts(net(n, h)!, PAR[h - 1]);
  const field = all.filter((n) => played(n).length).map((n) => ({ player: n, thru: String(played(n).length), net: String(total(n, (h) => net(n, h)!)), pts: String(total(n, (h) => P(n, h))), putts: String(total(n, (h) => hole(n, h)!.putts)) }));
  const pair = (a: string, b: string, oneWay: boolean) => { const both = hs.filter((h) => hole(a, h) && hole(b, h)), sum = (n: string) => (both.length ? String(both.reduce((t, h) => t + P(n, h), 0)) : "");
    const d = hs.reduce((t, h) => t + lgStrokes(men, a, h) - lgStrokes(men, b, h), 0);
    return { a, b, ap: sum(a), bp: sum(b), thru: both.length + " / " + hs.length, oneWay, aStrokes: d > 0 ? "Getting " + d : d < 0 ? "Giving " + -d : "", bStrokes: d < 0 ? "Getting " + -d : d > 0 ? "Giving " + d : "", even: d === 0, aThru: thru(a), bThru: thru(b) }; };
  const matches: S[] = [];   // two of the robots against each other, every robot against an early man, and one one-way
  if (two) for (const [a, b, one] of L.matches) { if (all.includes(a) && all.includes(b)) matches.push(pair(a, b, !!one)); }
  else if (late.length >= 2) matches.push(pair(late[0], late[1], false));
  if (!two && late.length >= 4) matches.push(pair(late[2], late[3], false));
  if (!two) late.forEach((n, i) => { if (early[i]) matches.push(pair(n, early[i], i === late.length - 1 && late.length > 2)); });
  const mates = late.map((n, i) => [n, early[i]].filter(Boolean)).filter((t) => t.length === 2);
  const th = (t: string[], h: number, i: number) => { const v = t.map((n) => net(n, h)); return v.some((x) => x === null) ? "" : String(v.reduce((a, x, k) => a! + x! * (k === i % t.length ? 2 : 1), 0)); };
  const teams = mates.map((t, k) => { const by = hs.map((h, i) => th(t, h, i)), sum = by.filter((x) => x !== "").reduce((a, x) => a + Number(x), 0), any = by.some((x) => x !== "");
    return { team: "Team " + (k + 1), score: any ? String(sum) : "", game: "Money Ball", players: t.join(", "), members: t.map((n) => ({ name: n, thru: thru(n) })), by, names: t }; });
  const desc = "One player has the money ball on each hole, rotating in team order. Their score counts double, plus the best of the rest", back = hs[0] === 10;
  return { ok: true, data: {
    title: "Practice night, Whistling Straits " + (back ? "Back 9" : "Front 9"), roundType: "League", live: true, night: null, lg: null, matches, cards, field, cursed: { on: false }, ctp: { on: false, rev: 0 },
    teams: teams.map(({ by, names, ...t }) => t), teamGame: { scoring: "Net", game: "Money Ball", desc: "" },
    teamDetail: { game: "Money Ball", scoring: "Net", counted: "Total", desc, minPlayers: 2, lowWins: true, holes: hs.map((h, i) => ({ col: i + 4, hole: h, par: String(PAR[h - 1]), counted: true })),
      teams: teams.map((t) => ({ name: t.team, players: t.names.map((n) => ({ name: n, scores: hs.map((h) => { const v = net(n, h); return v === null ? "" : String(v); }) })), team: t.by, birdie: hs.map(() => false), total: t.score, eligible: true })) },
    teeTimes: { night: today, label: "Practice night", type: "Regular", course: "Whistling Straits", state: "confirmed", times: { Early: "6:00 PM", Late: "8:00 PM" }, confirmed: { early, late, by: "Ty", at: "" }, casual: false, guests: [] },
    teeInfo: { course: "Whistling Straits", nine: back ? "Back" : "Front", tees: TEES.map(([tee, color, y]) => ({ tee, color, yards: hs.reduce((a, h) => a + y[h - 1], 0), total: y.reduce((a, b) => a + b, 0), holes: y })) },
    putts: { mode: L.high ? "High" : "Low", night: "Practice night", tonight: true, carry: L.carry || 0, lastWin: null, next: "", players: gp, pot: gp + (L.carry || 0) }, garbage: { on: true, rev: 1 }, agentStats: { players: [], longest: 0 } } };
}
