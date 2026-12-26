// What the TEST app reads (Dec 22, 2026). Pure and read-only: tonight's practice night and its Garbage, nothing else from the room
// (no seed, no hitting order, no notes). No key needed, so never add anything here that isn't already in the league's public feed.
import { league, type Man } from "./league.ts";
import { prom, running } from "./prom.ts";
import { casual } from "./casual.ts";
export function publicView(state: any, men: Man[], today: string) {
  if (!state?.league && !state?.prom && !state?.casual) return { ok: true, test: true, on: false };
  const copy = () => JSON.parse(JSON.stringify(state));   // league() only reads, but the row must never change from here
  const ask = (kind: string) => (state.prom ? prom : state.casual ? casual : league)(copy(), men, today, kind), d = ask("data"), g = ask("garbage");
  if (!d.ok || !g.ok) return { ok: true, test: true, on: false };
  // The tee-times card also wants who's playing, who meets whom and everyone's tees, as on a confirmed league night.
  const D = d.data, T = D.teeTimes, late: string[] = T.confirmed?.late ?? [];
  if (state.prom) running(D);
  const par = D.cards[0].holes.reduce((t: number, h: any) => t + Number(h.par), 0);
  // The sheet says "Thru 5" where the booth's version says "5".
  for (const m of D.matches) for (const k of ["aThru", "bThru"]) if (/^\d+$/.test(m[k])) m[k] = "Thru " + m[k];
  T.players = D.cards.map((c: any) => ({ name: c.name, choice: state.prom || state.casual ? "" : late.includes(c.name) ? "Late" : "Early", by: "" }));
  T.pairs = D.matches.map((m: any) => [m.a, m.b]); T.opens = "the start"; T.closes = state.prom ? "None" : "Today at 3:00 PM"; T.draft = T.suggested = T.os = null;
  T.tees = { night: today, label: T.label, course: T.course, nine: D.teeInfo.nine || "18", holes: D.cards[0].holes.length, casual: !!state.casual, locked: true, teedOff: true, lockText: "", par,
    tees: D.teeInfo.tees.map((t: any) => ({ tee: t.tee, color: t.color, yards: t.yards, ok: true })),
    players: Object.fromEntries(D.cards.map((c: any) => [c.name, { def: c.tees, pick: "", by: "", chs: { [c.tees]: Number(c.hcp) } }])) };
  return { ok: true, test: true, on: true, data: d.data, garbage: g.garbage };
}
