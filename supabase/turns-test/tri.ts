// @ts-nocheck
// A pretend triples night (Dec 27, 2026): GSPro's Team1, Team2... score for the men on them. triHoles_ is an EXACT COPY of apps-script/scramble.gs: copy it again when that changes.
function triHoles_(holesIn, teams, canon, curseOn) {
  var out = [];
  (holesIn || []).forEach(function (h) {
    var m = /^\s*team\s*([1-9])\s*$/i.exec(String(h.player || '')), tm = m && teams[Number(m[1]) - 1];
    if (!tm) { var p = m ? '' : canon(h.player); if (!m && !teams.some(function (t) { return t.indexOf(p) >= 0; })) out.push(h); return; }
    var g = Number(h.gross) || 0, putts = Number(h.putts) || 0, c = Number(h.curse), cz = curseOn && (c === 4 || c === 5) && putts === 3 ? c : 0;
    var eff = g + (cz ? cz - 3 : 0), label = 'Hole ' + h.hole + '  ' + tm.join(' / ') + '  ' + eff + ' (triples, ' + (cz || putts) + ((cz || putts) === 1 ? ' putt' : ' putts') + ')';
    tm.forEach(function (p, i) {   // like alt shot: one man carries the cursed putt, the others get the total as it ends up
      out.push({ round: h.round, player: p, hole: h.hole, par: h.par, tri: 1, gross: i ? eff : g, putts: i ? (cz || putts) : putts, curse: i ? 0 : cz,
        firstPuttFt: i ? undefined : h.firstPuttFt, mulligans: i ? 0 : Number(h.mulligans) || 0, penalties: i ? 0 : Number(h.penalties) || 0, text: label });
    });
  });
  return out;
}
export const triHoles = (holes, teams, canon) => triHoles_(holes, teams, canon, false);
/** "team 2" -> "Team2"; anything else as it is. */
export const teamName = (x) => { const m = /^\s*team\s*([1-9])\s*$/i.exec(String(x ?? "")); return m ? "Team" + m[1] : String(x ?? ""); };
export const teamNames = (teams) => teams.map((_, k) => "Team" + (k + 1));
/** state.plan for tonight: { day, fmt: "tri", nine, teams: [["KOB","Ty","Donnie"],[...],["Tom","Mike"]], team, low, lputt, hputt, fun, over }. The robots are called Team1 to TeamN. Returns what's wrong, or "". */
export function triBad(p, typed) {
  const t = p.teams, all = Array.isArray(t) ? t.flat() : [];
  if (!Array.isArray(t) || t.length < 2 || t.length > 5 || !t.every((x) => Array.isArray(x) && (x.length === 2 || x.length === 3))) return "Triples needs two to five teams of three or two in the plan.";
  if (new Set(all).size !== all.length) return "The same man is on two triples teams in the plan.";
  const want = teamNames(t), got = typed.map(teamName);
  return got.length === want.length && want.every((n) => got.includes(n)) ? "" : "Triples: the players have to be " + want.join(", ") + ".";
}
