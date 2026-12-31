// THE PROM REHEARSAL (Dec 24, 2026): 12 robots in three groups of four, one GSPro round after the other, on Torrey Pines South, with Net
// 3 Man Vegas (four teams of three, one man of each team in every group) and head to heads inside the groups. Like league.ts, but the
// scores of the finished groups are kept while the next one plays. A group before the one playing that has no (or not all) real scores gets
// made-up ones, so the rehearsal can start at group 2 or 3. Pure, no database, never saved anywhere but test_room.
import { garbCompute_ } from "./garbage.ts";
type S = Record<string, any>;
export type Man = { name: string; gspro: string[]; index: number };
type Hole = { g: number; putts: number; mull: number; shots: unknown[] };
const COURSE = "Torrey Pines south";   // as on the Season and Courses tabs; the figures are the sheet's (checked against GSPro's own card Dec 24)
const PAR = [4, 4, 3, 4, 4, 5, 4, 3, 5, 4, 3, 4, 5, 4, 4, 3, 4, 5], IDX = [5, 15, 13, 3, 11, 9, 1, 17, 7, 16, 14, 2, 6, 8, 12, 18, 4, 10];
const TEES: [string, string, number, number, number[]][] = [   // tee, color, rating, slope, yards
  ["Tips", "Blue", 76.3, 143, [433, 367, 161, 459, 404, 527, 444, 172, 590, 418, 207, 478, 541, 415, 480, 209, 438, 551]],
  ["Long", "Green", 74.3, 137, [425, 351, 157, 420, 382, 502, 426, 159, 526, 375, 194, 456, 517, 391, 465, 195, 398, 522]],
  ["Medium", "White", 71.4, 129, [411, 329, 146, 383, 325, 449, 386, 137, 483, 351, 165, 414, 489, 356, 395, 180, 375, 480]],
  ["Short", "Yellow", 67.5, 120, [353, 286, 108, 351, 315, 423, 375, 91, 432, 296, 108, 373, 413, 276, 343, 147, 340, 412]]];
const MEDIUM = ["Donnie", "Sunderman", "Walty", "Nick"], SHORT = ["Tom", "Chad"];   // the Players tab (Ty, Dec 24: Chad on the short tees with Tom)
const GROUPS = [["Jeff", "Clint", "Walty", "Nick"], ["Ty", "Mike", "KOB", "Tom"], ["Donnie", "Sunderman", "Ryan", "Chad"]];   // made up: Ty sets the real ones the week before
const teeOf = (n: string) => TEES.find((t) => t[0] === (SHORT.includes(n) ? "Short" : MEDIUM.includes(n) ? "Medium" : "Long"))!;
const idx = (men: Man[], n: string) => men.find((m) => m.name === n)?.index ?? 12;
export const nine = (r: S): number[] => (r.prom.back ? [10, 11, 12, 13, 14, 15, 16, 17, 18] : [1, 2, 3, 4, 5, 6, 7, 8, 9]);
const pts = (net: number, par: number) => Math.max(0, Math.min(5, 2 - (net - par)));
/** Course handicap for these nine holes: half the 18-hole one. */
export function hcp(men: Man[], n: string): number { const t = teeOf(n); return Math.max(0, Math.round((idx(men, n) * t[3] / 113 + t[2] - 72) / 2)); }
export function strokes(men: Man[], n: string, hole: number): number {
  const c = hcp(men, n), hs = hole >= 10 ? [10, 11, 12, 13, 14, 15, 16, 17, 18] : [1, 2, 3, 4, 5, 6, 7, 8, 9];
  return Math.floor(c / 9) + (hs.sort((a, b) => IDX[a - 1] - IDX[b - 1]).indexOf(hole) < c % 9 ? 1 : 0);
}
function rnd(seed: string) {
  let h = 2166136261; for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
}
function madeUp(r: S, men: Man[], n: string, h: number): Hole {
  const q = rnd(r.prom.seed + "|" + n + "|" + h), par = PAR[h - 1], x = q(), over = x < 0.08 ? -1 : x < 0.4 ? 0 : x < 0.76 ? 1 : x < 0.93 ? 2 : 3;
  const g = Math.max(par - 1, par + Math.max(-1, over - 1) + strokes(men, n, h)), y = q(), putts = Math.min(g - 1, y < 0.3 ? 1 : y < 0.88 ? 2 : 3), on = g - putts;
  const prox = Math.round((putts === 1 ? 1 + q() * 6 : 3 + q() * 14) * 10) / 10, len = teeOf(n)[4][h - 1], from = on === 1 ? len : Math.round((8 + q() * (par === 3 ? 35 : 150)) * 10) / 10, shots: unknown[] = [];
  for (let i = 1; i < on; i++) shots.push([i === 1 ? "T" : "F", i === 1 ? len : Math.round(len / (i + 1)), i === on - 1 ? "R" : "F", i === on - 1 ? from : Math.round(len / (i + 2)), 0, 0]);
  shots.push([on === 1 ? "T" : "R", from, "G", prox, 0, 0]);
  for (let i = 1; i <= putts; i++) shots.push(["G", i === 1 ? prox : 1, i === putts ? "H" : "G", i === putts ? 0 : 1, 0, 0]);
  return { g, putts, mull: 0, shots };
}
/** At setup. b.prom = the group that plays first (1 to 3), b.groups = "a,b,c,d;e,f,g,h;..." or three lists, b.nine = "front" or "back". Starting at group 2
 *  or 3 on the same day keeps what the groups before it really shot. */
export function startProm(r: S, was: S | null, b: S, now: number): string {
  const at = Math.max(1, Math.min(3, Math.floor(Number(b.prom)) || 1)) - 1, day = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date(now));
  const given = (typeof b.groups === "string" ? b.groups.split(";").filter((g) => g.trim()).map((g) => g.split(",")) : Array.isArray(b.groups) ? b.groups : []).map((g: any) => (Array.isArray(g) ? g : []).map((n: any) => String(n).trim().slice(0, 40)).filter(Boolean));
  const groups: string[][] = given.length === 3 ? given : GROUPS.map((g) => g.slice()), all = groups.flat();
  if (groups.some((g) => g.length !== 4) || new Set(all).size !== 12) return "Prom needs three groups of four, twelve different men.";
  const back = /^b/i.test(String(b.nine ?? "")), same = was && was.day === day && !!was.back === back, book: S = {};
  if (same && at > 0) for (const n of groups.slice(0, at).flat()) if (was!.book?.[n]) book[n] = was!.book[n];
  r.prom = { day, seed: same && at > 0 ? was!.seed : r.n + "." + Math.floor(Math.random() * 1e9), groups, at, book, back };
  return "";
}
export const groupOf = (r: S, n: string): number => r.prom.groups.findIndex((g: string[]) => g.includes(n));
/** A LATER group's names are up (GSPro's screen, a shot or a score): that group is playing now. -1 = no change. Never goes back. */
export function nextGroup(r: S, names: string[], need = 1): number {
  const c = [0, 0, 0]; for (const n of new Set(names)) { const g = groupOf(r, n); if (g >= 0) c[g]++; }
  for (let g = 2; g > r.prom.at; g--) if (c[g] >= need && c[g] > c[r.prom.at]) return g;
  return -1;
}
/** Everything the booth reads. kind: "data" or "garbage". */
export function prom(r: S, men: Man[], today: string, kind: string): S {
  const P = r.prom, hs = nine(r), all: string[] = P.groups.flat();
  const hole = (n: string, h: number): Hole | null => P.book[n]?.[h] ?? (groupOf(r, n) < P.at ? madeUp(r, men, n, h) : null);
  const net = (n: string, h: number) => { const x = hole(n, h); return x ? x.g - strokes(men, n, h) : null; };
  const played = (n: string) => hs.filter((h) => hole(n, h)), thru = (n: string) => { const k = played(n).length; return k >= 9 ? "F" : k ? String(k) : ""; };
  if (kind === "garbage") {
    const log: unknown[][] = []; for (const n of all) for (const h of hs) { const x = hole(n, h); if (x) { const row: unknown[] = new Array(18).fill(""); row[2] = n; row[3] = h; row[5] = x.putts; row[6] = x.mull; row[15] = PAR[h - 1]; row[17] = JSON.stringify(x.shots); log.push(row); } }
    const st = garbCompute_(all, hs.map(String), log, {}, false, {});
    return { ok: true, garbage: Object.assign(st, { on: true, night: today, label: "Prom rehearsal", roster: all, optin: [], excluded: [], pot: 12, carry: 0, carrySet: false, closed: false, rev: 1 }) };
  }
  const cards = all.map((n) => ({ name: n, tees: teeOf(n)[0], hcp: String(hcp(men, n)), holes: hs.map((h) => { const x = hole(n, h), s = strokes(men, n, h);
    return { hole: h, par: String(PAR[h - 1]), idx: String(IDX[h - 1]), g: x ? String(x.g) : "", s: String(s), n: x ? String(x.g - s) : "", p: x ? String(pts(x.g - s, PAR[h - 1])) : "", m: "", pen: "", cz: "", pt: x ? x.putts : "" }; }) }));
  const total = (n: string, f: (h: number) => number) => played(n).reduce((a, h) => a + f(h), 0), PT = (n: string, h: number) => pts(net(n, h)!, PAR[h - 1]);
  const field = all.filter((n) => played(n).length).map((n) => ({ player: n, thru: String(played(n).length), net: String(total(n, (h) => net(n, h)!)), pts: String(total(n, (h) => PT(n, h))), putts: String(total(n, (h) => hole(n, h)!.putts)) }));
  const pair = (a: string, b: string) => { const both = hs.filter((h) => hole(a, h) && hole(b, h)), sum = (n: string) => (both.length ? String(both.reduce((t, h) => t + PT(n, h), 0)) : "");
    const d = hcp(men, a) - hcp(men, b);
    return { a, b, ap: sum(a), bp: sum(b), thru: both.length + " / 9", oneWay: false, aStrokes: d > 0 ? "Getting " + d : d < 0 ? "Giving " + -d : "", bStrokes: d < 0 ? "Getting " + -d : d > 0 ? "Giving " + d : "", even: d === 0, aThru: thru(a), bThru: thru(b) }; };
  // Dec 31: head to heads across the groups, from state.plan.promPairs ([["Chad","Nick"], ...]), only on the plan's own day. Else inside each group.
  const want: string[][] = r.plan?.day === P.day && Array.isArray(r.plan?.promPairs) ? r.plan.promPairs.filter((p: string[]) => p?.length === 2 && p.every((n) => all.includes(n))) : [];
  const matches = want.length ? want.map((p) => pair(p[0], p[1])) : P.groups.flatMap((g: string[]) => [pair(g[0], g[1]), pair(g[2], g[3])]);
  // Team 1 = the first man of each group, and so on. Like the sheet: a number only once all three are in.
  const teams = [0, 1, 2, 3].map((k) => { const t: string[] = P.groups.map((g: string[]) => g[k]);
    const by = hs.map((h) => { const v = t.map((n) => net(n, h)); if (v.some((x) => x === null)) return ""; const o = (v as number[]).sort((a, b) => a - b); return String(o[0] * 100 + o[1] * 10 + o[2]); }), any = by.some((x) => x !== "");
    return { team: "Team " + (k + 1), names: t, by, score: any ? String(by.reduce((a, x) => a + Number(x), 0)) : "" }; });
  return { ok: true, data: {
    title: "Prom rehearsal, " + COURSE + " " + (P.back ? "Back 9" : "Front 9"), roundType: "League", live: true, prom: true, night: null, lg: null, matches, cards, field, cursed: { on: false }, ctp: { on: false, rev: 0 },
    teams: teams.map((t) => ({ team: t.team, score: t.score, game: "3 Man Vegas", players: t.names.join(", "), members: t.names.map((n) => ({ name: n, thru: thru(n) })) })), teamGame: { scoring: "Net", game: "3 Man Vegas", desc: "" },
    teamDetail: { game: "3 Man Vegas", scoring: "Net", counted: "Total", desc: "Lowest score goes in the hundreds, the middle one in the tens, the highest in the ones", minPlayers: 3, lowWins: true, holes: hs.map((h, i) => ({ col: i + 4, hole: h, par: String(PAR[h - 1]), counted: true })),
      teams: teams.map((t) => ({ name: t.team, players: t.names.map((n) => ({ name: n, scores: hs.map((h) => { const v = net(n, h); return v === null ? "" : String(v); }) })), team: t.by, birdie: hs.map(() => false), total: t.score, eligible: true })) },
    teeTimes: { night: today, label: "Prom", type: "Regular", course: COURSE, state: "closed", times: { Early: "2:00 PM", Late: "5:00 PM", none: true }, confirmed: null, casual: false, guests: ["Ryan", "Chad"].filter((n) => all.includes(n)) },
    teeInfo: { course: COURSE, nine: P.back ? "Back" : "Front", tees: TEES.map(([tee, color, , , y]) => ({ tee, color, yards: hs.reduce((a, h) => a + y[h - 1], 0), total: y.reduce((a, b) => a + b, 0), holes: y })) },
    putts: { mode: "Low", night: "Prom rehearsal", tonight: true, carry: 0, lastWin: null, next: "", players: 12, pot: 12 }, garbage: { on: true, rev: 1 }, agentStats: { players: [], longest: 0 } } };
}
/** The TEST app: the running 3 Man Vegas number, which the real app works out from the live scores. Same rule as vegasRun in live.js. */
export function running(d: S) {
  const td = d.teamDetail, done = (n: string) => d.cards.find((c: S) => c.name === n).holes.filter((h: S) => h.g !== "").length;
  const inn = td.teams.map((t: S) => { const ps = t.players.map((p: S, j: number) => ({ p, j, n: done(p.name) })).sort((a: S, b: S) => b.n - a.n || a.j - b.j); return td.holes.map((_: S, i: number) => ps.map((x: S) => x.p.scores[i]).filter((v: string) => v !== "").map(Number)); });
  const men = td.holes.map((_: S, i: number) => Math.min(...inn.map((t: number[][]) => t[i].length)));
  if (men.every((k: number) => k === 3)) return;
  td.teams.forEach((t: S, k: number) => { let sum = 0, any = false;
    t.team = td.holes.map((_: S, i: number) => { const v = inn[k][i].slice(0, men[i]).sort((a: number, b: number) => a - b); if (!v.length) return ""; const x = v.reduce((a: number, q: number, j: number) => a + q * [100, 10, 1][j], 0); sum += x; any = true; return String(x); }); t.total = any ? String(sum) : ""; });
  const top = Math.max(...men), at = men.filter((k: number) => k === top).length;
  td.run = { men, label: !top ? "" : at === men.length ? top + " of 3 men in" : ["First", "Second", "Third"][top - 1] + " men thru " + at };
}
