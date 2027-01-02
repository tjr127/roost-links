// A PRETEND CASUAL NIGHT for robot rounds (Dec 25, 2026): head-to-head matches (and a team game, low net, low putts) on the robots' real
// scores, shaped like the real feed on a casual night, so the booth, the bar TV and the TEST app show it as they would. Whistling Straits
// (GSPro: DPC Lake Michigan). Everybody on the card is a robot. Pure, no database, never saved anywhere but test_room.
// What to play comes from state.plan in test_room (today's only), read when the launcher asks for a league night (league=on):
//   { day: "2026-12-25", nine: "18" | "Front" | "Back" | "Front 6" | "Middle 6" | "Back 6" | "First 10" | "First 12" | "First 15" | "First 16", over: { team, low, skins, lputt, hputt }, fun: { low, skins, lputt, hputt } (on for $0), h2h: { way, who, over, amt, pairs }, low, lputt, team, game, teams: [["Ty","KOB"],...] }
// Dec 27: h2h.pairs = [["Ty","KOB"],["Tom","Nick"],["Clint"]] says who meets whom, the man by himself plays the ghost (without it: two by two in tee order).
//   teams: a team can have "Ghost" in it, with ghostWhen: "end" (spun for after the round) or "start" (drawn at setup). game: Min, Max, Sum, Vegas or
//   Reverse Vegas, net. The spin: set state.casual.ghost by SQL, spin = { state: "ready", at }, then name + spin = { state: "spun", at, spunAt }; the
//   odds are worked out here. Cursed putts stay off: they only exist with auto putt.
//   Dec 28: six: [A, B, C, D] = six-six-six (own ball, four men, 18 holes; team = $ a man each six, game = its scoring; six.js and the booth work it
//   out from the cards). curse: true = cursed putts are on, for a round with GSPro's auto putt: the agent rolls, its hole counts with the curse.
//   Dec 28: fmt: "scr" | "alt" | "sha" = a night of only that format, teams of any size the app takes (scramble 2-4, alt shot 2, shamble 2-4 and a ghost).
//   Scramble and alt shot: one score a team, off the team's handicap (scrWriteHcps_). Shamble: allow = the part of his handicap each man gets (0.85).
//   Dec 30: skins: $ a man (own ball only), skinLeft: "split" | "back" = leftover skins to the skin winners, or money back. The app works them out (bets.js).
//   Jan 1, 2027: wolf: $ a man (own ball, 3 to 5 men), wolfOrder: ["Clint","KOB",...] = who's the wolf on 1, 2, 3 (without it: tee order). fun: { wolf: 1 } for $0. The robots pick by themselves, see wolf.ts; wolfAlone: 0.5 = how often they go alone (0.2 without it).
//   tees: { Donnie: "Medium" } = what the cards say; hcp: "gross" = no strokes tonight.
import { COURSE_IDX, COURSE_PAR, COURSE_TEES, type Man } from "./league.ts";
// Jan 1, 2027: plan.course = { name, par: [18], idx: [18], tees: [[tee, color, [18 yards]], ...] } plays another course (The Wilds for Jan 2),
// plan.hcps = { Ty: 2 } takes the real card's handicaps, plan.tb = ["split"] the setup's tie-breakers.
const crs = (r: S): S => r.casual?.course ?? { name: "Whistling Straits", par: COURSE_PAR, idx: COURSE_IDX, tees: COURSE_TEES };
type S = Record<string, any>;
const SP: Record<string, [number, number]> = { Front: [1, 9], Back: [10, 18], "18": [1, 18], "Front 6": [1, 6], "Middle 6": [7, 12], "Back 6": [13, 18], "First 10": [1, 10], "First 12": [1, 12], "First 15": [1, 15], "First 16": [1, 16] };   // Jan 1: First 12 (Jan 2: 10, 15, 16), practice nights only (Ty: four men at Wolf, 12 holes, three wolf turns each). Not "Front": the booth reads that as nine
const span = (r: S) => SP[r.casual.nine] ?? SP["18"];
export const firstHole = (r: S): number => span(r)[0];
export const lastHole = (r: S): number => span(r)[1];
export const holesOf = (r: S) => { const [a, b] = span(r); return Array.from({ length: b - a + 1 }, (_, i) => a + i); };
const rd = (x: number) => Math.round(Math.round(x * 1000) / 1000) + 0;
const teeOf = (n: string) => (n === "Ty" ? "Tips" : "Long");
const own = (r: S, men: Man[], n: string) => r.casual.gross ? 0 : r.casual.hcps?.[n] !== undefined ? Number(r.casual.hcps[n]) : rd((men.find((m) => m.name === n)?.index ?? 12) * holesOf(r).length / 18);
const ALLOW: Record<number, number[]> = { 2: [0.35, 0.15], 3: [0.3, 0.2, 0.1], 4: [0.25, 0.2, 0.15, 0.1] };   // SCR_ALLOW_ in scramble.gs
/** One ball a team: every man on it has the team's score. */
export const oneBall = (r: S) => r.casual?.fmt === "scr" || r.casual?.fmt === "alt";
/** His course handicap; on a triples, scramble or alt shot night his team's (scrWriteHcps_), on a shamble night the part of it that counts. */
export function hcp(r: S, men: Man[], n: string): number {
  if (r.casual.fmt === "sha") return rd(own(r, men, n) * r.casual.allow);
  if (r.casual.fmt === "scr") {
    const m: string[] = r.casual.teams.find((x: string[]) => x.includes(n)) ?? [n], v = m.map((p) => own(r, men, p)).sort((a, b) => a - b);
    return rd(v.reduce((a, x, i) => a + x * (ALLOW[v.length] ?? [1])[i], 0));
  }
  const t: string[] | undefined = r.casual.tri || r.casual.fmt === "alt" ? r.casual.teams.find((x: string[]) => x.includes(n)) : undefined;
  return t ? rd(t.reduce((a, p) => a + own(r, men, p), 0) / t.length) : own(r, men, n);
}
/** Strokes on a hole: the course handicap over tonight's holes, hardest first. */
export function strokes(r: S, men: Man[], n: string, hole: number): number {
  const c = Math.max(0, hcp(r, men, n)), IDX = crs(r).idx, hs = holesOf(r).sort((a, b) => IDX[a - 1] - IDX[b - 1]), k = hs.length;
  return Math.floor(c / k) + (hs.indexOf(hole) < c % k ? 1 : 0);
}
export const wants = (r: S, today: string) => !!(r.plan && r.plan.day === today);
/** At setup. Same rules as nightH2h_ in apps-script/night-h2h.gs: the pairs he picked, anybody missing goes on the end, the odd man plays the ghost. */
export function startCasual(r: S) {
  const p = r.plan, men: string[] = r.players.slice(), nine = SP[p.nine] ? p.nine : "18", c: S = { nine, day: p.day, low: Number(p.low) || 0, skins: Number(p.skins) || 0, skinLeft: p.skinLeft === "back" ? "back" : "split", lputt: Number(p.lputt) || 0, hputt: Number(p.hputt) || 0, team: 0, teams: [], game: "Min", h2h: null, over: nine === "18" ? p.over || {} : {}, fun: p.fun || {} };
  if (p.tees) c.tees = p.tees; if (p.hcp === "gross") c.gross = true;
  if (p.curse) c.curse = true;
  if (p.course?.name && p.course.par?.length === 18 && p.course.idx?.length === 18 && p.course.tees?.length) c.course = p.course;
  if (p.hcps) c.hcps = p.hcps; if (Array.isArray(p.tb)) c.tb = p.tb;
  if (Array.isArray(p.six) && p.six.length === 4 && new Set(p.six).size === 4 && men.length === 4 && p.six.every((n: string) => men.includes(n)) && nine === "18") { c.six = p.six.slice(); c.team = Number(p.team) || 0; if (GAME[p.game]) c.game = p.game; }
  if (p.fmt === "tri") c.tri = true;   // Dec 27: triples, r.players are the men, see tri.ts
  if (p.h2h && !c.tri && !["scr", "alt", "sha"].includes(p.fmt)) {
    const who = p.h2h.who === "all" && men.length >= 3 ? "all" : "pairs";
    const h: S = { way: p.h2h.way === "stable" ? "stable" : "match", who, over: nine === "18" ? p.h2h.over || "all" : "all", amt: Math.max(0, Math.min(50, Math.round(Number(p.h2h.amt ?? 5)))), men, pairs: [], odd: "" };
    if (who === "pairs") {
      const line: string[] = [...new Set<string>([...(p.h2h.pairs ?? []).flat(), ...men])].filter((n) => men.includes(n));
      for (let i = 0; i + 1 < line.length; i += 2) h.pairs.push([line[i], line[i + 1]]);
      if (line.length % 2) { h.odd = line[line.length - 1]; h.gh = {}; const o = line.slice(0, -1); for (let k = SP[nine][0]; k <= SP[nine][1]; k++) h.gh[k] = o[Math.floor(Math.random() * o.length)]; }
    }
    c.h2h = h;
  }
  if (!c.six && Array.isArray(p.teams) && p.teams.length > 1 && p.teams.flat().every((n: string) => men.includes(n) || (n === GH && !c.tri))) {
    c.teams = p.teams; c.team = Number(p.team) || 0; if (GAME[p.game]) c.game = p.game;
    const at = p.teams.findIndex((t: string[]) => t.includes(GH)), can = at < 0 ? [] : men.filter((n) => !p.teams[at].includes(n));
    if (can.length) c.ghost = p.ghostWhen === "end" ? { team: at, when: "end", name: "", spin: null } : { team: at, when: "start", name: can[Math.floor(Math.random() * can.length)] };
  }
  // Dec 26: ASS (Mix it up: alt shot 1-6, scramble 7-12, shamble 13-18), saved the way the app saves it. plan.ass = { amt, tees: { Ty: "Long" } }; needs two-man teams.
  if (p.ass && c.teams.length > 1 && c.teams.every((t: string[]) => t.length === 2)) c.ass = { tees: p.ass.tees || {}, sha: 0.85 };
  // Dec 28: a night of only one team format. Without good teams it stays own ball, and handle() says so.
  if (["scr", "alt", "sha"].includes(p.fmt) && !c.six && !c.ass && !fmtBad(p, men)) { c.fmt = p.fmt; c.low = 0; if (p.fmt !== "sha") c.game = "Min"; else c.allow = c.gross ? 0 : Math.max(0.5, Math.min(1, Number(p.allow) || 0.85)); }
  if ((Number(p.wolf) || c.fun.wolf) && !c.fmt && !c.tri && !c.ass && men.length >= 3 && men.length <= 5) {
    const o = [...new Set<string>(Array.isArray(p.wolfOrder) ? p.wolfOrder : [])].filter((n) => men.includes(n)); c.wolf = { amt: Number(p.wolf) || 0, order: o.concat(men.filter((n) => !o.includes(n))), picks: {} }; if (p.wolfAlone !== undefined) c.wolf.alone = Number(p.wolfAlone);
  }
  if (c.fmt || c.tri || c.ass) { c.skins = 0; if (c.fun.skins) { c.fun = { ...c.fun }; delete c.fun.skins; } }
  r.casual = c;
}
/** What's wrong with the plan's teams for a scramble, alt shot or shamble night, or "". Same rules as apiNight_. */
export function fmtBad(p: S, men: string[]): string {
  const f = p.fmt; if (!["scr", "alt", "sha"].includes(f)) return "";
  const t: string[][] = Array.isArray(p.teams) ? p.teams : [], all = t.flat(), gh = all.filter((n) => n === GH).length, real = all.filter((n) => n !== GH);
  if (t.length < 2 || t.length > 5) return "A team format needs two to five teams in the plan.";
  if (t.some((x) => x.length > 4 || (f === "alt" ? x.length !== 2 : f === "scr" ? x.length < 2 : !x.length))) return "A team in the plan has the wrong size for this format.";
  if (gh > 1 || (gh && f !== "sha")) return "The ghost only works on a shamble, one a night.";
  return real.length === men.length && new Set(real).size === real.length && real.every((n) => men.includes(n)) ? "" : "Everybody has to be on one team in the plan.";
}
// Team games on net scores, as live.js has them: the lowest total wins. The Vegas ones need two men.
const GH = "Ghost", GAME: Record<string, (v: number[]) => number> = { Min: (v) => Math.min(...v), Max: (v) => Math.max(...v), Sum: (v) => v.reduce((a, b) => a + b, 0),
  Vegas: (v) => Math.min(...v) * 10 + Math.max(...v), "Reverse Vegas": (v) => Math.max(...v) * 10 + Math.min(...v) };
const DESC: Record<string, string> = { Vegas: "The team's low and high net scores go side by side as one number, low first: a 4 and a 6 make 46. Lowest total wins.",
  "Reverse Vegas": "The team's low and high net scores go side by side as one number, high first: a 4 and a 6 make 64. Lowest total wins." };
const ASS_MIX = { segs: [{ fmt: "alt", game: "Min", w: 1, from: 1, to: 6 }, { fmt: "scr", game: "Min", w: 1, from: 7, to: 12 }, { fmt: "sha", game: "Low Ball/Low Total", w: 2, from: 13, to: 18 }], tie: "ride", tie2: "halve", pay: "both" };
const pts = (net: number, par: number) => Math.max(0, Math.min(5, 2 - (net - par)));
/** Everything the booth and the TEST app read. kind: "data" or "garbage" (off tonight). */
export function casual(r: S, men: Man[], today: string, kind: string): S {
  if (kind === "garbage") return { ok: true, garbage: { on: false, rev: 1 } };
  const { name: COURSE, par: PAR, idx: IDX, tees: TEES } = crs(r) as { name: string; par: number[]; idx: number[]; tees: [string, string, number[]][] };
  const C = r.casual, hs = holesOf(r), all: string[] = r.players, hole = (n: string, h: number) => r.lg?.[n]?.[h] ?? null;
  const net = (n: string, h: number): number | null => { const x = hole(n, h); return x ? x.g - strokes(r, men, n, h) : null; };
  const played = (n: string) => hs.filter((h) => hole(n, h)), thru = (n: string) => { const k = played(n).length; return k >= hs.length ? "F" : k ? "Thru " + k : ""; };
  const cards = all.map((n) => ({ name: n, tees: C.ass?.tees?.[n] ?? C.tees?.[n] ?? teeOf(n), hcp: String(hcp(r, men, n)), holes: hs.map((h) => { const x = hole(n, h), s = strokes(r, men, n, h), par = PAR[h - 1];
    return { hole: h, par: String(par), idx: String(IDX[h - 1]), g: x ? String(x.g) : "", s: String(s), n: x ? String(x.g - s) : "", p: x ? String(pts(x.g - s, par)) : "", m: "", pen: "", cz: x?.cz ? String(x.cz) : "", pt: x ? x.putts : "" }; }) }));
  const total = (n: string, f: (h: number) => number) => String(played(n).reduce((a, h) => a + f(h), 0));
  const field = all.filter((n) => played(n).length).map((n) => ({ player: n, thru: String(played(n).length), gross: total(n, (h) => hole(n, h).g), net: total(n, (h) => net(n, h)!), pts: total(n, (h) => pts(net(n, h)!, PAR[h - 1])), putts: total(n, (h) => hole(n, h).putts) }));
  // The team's number on a hole, once the whole team is in. A team still waiting for its ghost has no number in a Vegas game.
  const least = /Vegas/.test(C.game) ? 2 : 1, G = C.ghost ?? null, seat = (t: string[], g: string) => t.map((n) => (n === GH ? g : n)).filter(Boolean);
  const row = (t: string[]) => hs.map((h) => { const v = t.map((n) => net(n, h)); return t.length < least || v.some((x) => x === null) ? "" : String(GAME[C.game](v as number[])); });
  const sumOf = (by: string[]) => by.some((x) => x !== "") ? String(by.reduce((q, x) => q + Number(x), 0)) : "";
  const teams = (C.ass ? [] : C.teams as string[][]).map((t, k) => { const names = seat(t, G?.name ?? ""), by = row(names); return { team: "Team " + (k + 1), names, by, score: sumOf(by), ok: names.length >= least }; });
  // What each possible draw would mean, as ghostOdds in index.html
  const odds = () => { const T = C.teams as string[][]; return all.filter((n) => !T[G.team].includes(n)).map((n) => { const v = T.map((t) => sumOf(row(seat(t, n)))), me = v[G.team], o = v.filter((x, k) => k !== G.team && x !== "").map(Number), m = Number(me);
    return me === "" ? { name: n, total: null, result: "", place: 0 } : { name: n, total: m, result: o.some((x) => x < m) ? "lose" : o.includes(m) ? "tie" : "win", place: o.filter((x) => x < m).length + 1 }; }).sort((x, y) => (x.total ?? 1e9) - (y.total ?? 1e9)); };
  const ghost = !G ? null : G.spin ? { ...G, spin: { ...G.spin, odds: odds() } } : G;
  const day = new Date(today + "T12:00:00Z").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" }).replace(",", "");
  const title = day + ", " + COURSE + (C.nine === "18" ? "" : " " + C.nine + (/\d$/.test(C.nine) ? "" : " 9"));
  return { ok: true, data: {
    title, roundType: "Casual", live: true, prom: false, lg: null, matches: [], nightH2h: true, nightSkins: true, nightWolf: true, sixHoles: true, cards, field, cursed: { on: !!C.curse }, ctp: { on: false, rev: 0 },
    night: { night: title, fmt: C.fmt ?? (C.tri ? "tri" : C.ass ? "mix" : "own"), ...(C.tri || ((C.fmt === "scr" || C.fmt === "alt") && !C.gross) ? { thc: C.teams.map((t: string[]) => hcp(r, men, t[0])) } : {}), ...(C.ass ? { mix: ASS_MIX, sha: C.ass.sha } : {}), hcp: C.gross ? "gross" : "net", allow: C.gross ? 0 : C.allow ?? 1, sides: C.six ? "six" : C.teams.length ? "fixed" : "none", ...(C.six ? { six: C.six } : {}), game: C.teams.length || C.six ? C.game : "", count: "net", pots: { team: C.team, low: C.low, skins: C.skins ?? 0, wolf: C.wolf?.amt ?? 0, lputt: C.lputt, hputt: C.hputt ?? 0 },
      ...(C.skins || C.fun?.skins ? { skinLeft: C.skinLeft } : {}), ...(C.wolf ? { wolf: C.wolf.order, wolfPicks: C.wolf.picks } : {}), tie: { team: "tb", low: "split" }, tb: C.tb ?? ["putts", "split"], teams: C.teams, over: C.over ?? {}, fun: C.fun ?? {}, by: "Ty", at: "", ...(C.h2h ? { h2h: C.h2h } : {}), ...(ghost ? { ghost } : {}) },
    teams: teams.map((t) => ({ team: t.team, score: t.score, game: C.game, players: t.names.join(", "), members: t.names.map((n) => ({ name: n, thru: thru(n) })) })), teamGame: C.six ? { scoring: "Net", game: C.game, desc: "" } : C.ass ? { scoring: "Net", game: "", desc: "" } : C.teams.length ? { scoring: "Net", game: C.game, desc: DESC[C.game] ?? "" } : {},
    teamDetail: !C.teams.length || C.ass ? null : { game: C.game, scoring: "Net", counted: "Total", desc: "", minPlayers: least, lowWins: true, holes: hs.map((h, i) => ({ col: i + 4, hole: h, par: String(PAR[h - 1]), counted: true })),
      teams: teams.map((t) => ({ name: t.team, players: t.names.map((n) => ({ name: n, scores: hs.map((h) => { const v = net(n, h); return v === null ? "" : String(v); }) })), team: t.by, birdie: hs.map(() => false), total: t.score, eligible: t.ok })) },
    teeTimes: { night: today, label: "", type: "Casual", course: COURSE, state: "open", times: {}, confirmed: null, casual: true, guests: [] },
    teeInfo: { course: COURSE, nine: C.nine === "18" ? "" : C.nine, tees: TEES.map(([tee, color, y]) => ({ tee, color, yards: hs.reduce((a, h) => a + y[h - 1], 0), total: y.reduce((a, b) => a + b, 0), holes: y })) },
    putts: { mode: "Low", night: "", tonight: false, carry: 0, lastWin: null, next: "", players: all.length, pot: 0 }, garbage: { on: false, rev: 1 }, agentStats: { players: [], longest: 0 } } };
}
