// Wolf on a practice night (Jan 1, 2027). wolfCalc is the same sums as wolf.js in the app: change them together. The robots pick by themselves,
// once everybody is off the tee (or the first score on the hole is in). Pure, no database.
type S = Record<string, any>;
type Row = { h: number; wolf: string; pick: string; win: string[]; each: number };
export function wolfCalc(holes: number[], order: string[], net: (n: string, h: number) => number | null, picks: S) {
  const n = order.length, full = Math.floor(holes.length / n) * n, pts: Record<string, number> = {}, rows: Row[] = []; let i = 0;
  for (const p of order) pts[p] = 0;
  const all = (h: number) => order.every((p) => net(p, h) !== null);
  const wolfOn = (k: number): string => {
    const x = picks[holes[k]]; if (x && order.includes(x.w)) return x.w; if (k < full) return order[k % n];
    const lo = Math.min(...order.map((p) => pts[p])); return order.find((p) => pts[p] === lo)!;
  };
  const pickOn = (k: number, w: string): string | null => { const p = picks[holes[k]]?.p; return p === "lone" || (p && p !== w && order.includes(p)) ? p : null; };
  for (; i < holes.length; i++) {
    const h = holes[i], w = wolfOn(i), pk = pickOn(i, w); if (!pk || !all(h)) break;
    const side = pk === "lone" ? [w] : [w, pk], oth = order.filter((p) => !side.includes(p)), lo = (a: string[]) => Math.min(...a.map((p) => net(p, h)!)), a = lo(side), b = lo(oth);
    const win = a < b ? side : b < a ? oth : [], each = !win.length ? 0 : pk === "lone" ? (a < b ? 4 : 1) : a < b ? 2 : 3; for (const p of win) pts[p] += each;
    rows.push({ h, wolf: w, pick: pk, win, each });
  }
  const done = i === holes.length, wolf = done ? null : wolfOn(i);
  return { rows, pts, thru: i, done, next: done ? null : holes[i], wolf, pick: done ? null : pickOn(i, wolf!) };
}
/** After every score and shot: the robots' pick when it's due, and the wolf first on the next tee (turn.first, see order.ts). */
export function wolfStep(r: S, holes: number[], net: (n: string, h: number) => number | null, shot?: { name: string; hole: number }) {
  const w = r.casual?.wolf as S | undefined; if (!w) return;
  if (shot && w.order.includes(shot.name)) { const t = (w.teed ??= {}); if (!(t[shot.hole] ??= []).includes(shot.name)) t[shot.hole].push(shot.name); }
  for (let go = 0; go < holes.length; go++) {   // a file with many holes at once: a pick for each
    const B = wolfCalc(holes, w.order, net, w.picks); if (B.done) { delete r.turn.first; return; }
    r.turn.first = { [B.next!]: B.wolf };
    const off = w.order.every((p: string) => (w.teed?.[B.next!] ?? []).includes(p)) || w.order.some((p: string) => net(p, B.next!) !== null);
    if (B.pick || !off) return;
    const oth = w.order.filter((p: string) => p !== B.wolf); w.picks[B.next!] = { w: B.wolf, p: Math.random() < (w.alone ?? 0.2) ? "lone" : oth[Math.floor(Math.random() * oth.length)], by: B.wolf };
  }
}
