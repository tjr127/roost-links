import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { blank, handle, type Man } from "./room.ts";
import { publicView } from "./view.ts";

// TEST MODE (Dec 21, 2026): robot rounds. Takes the Score Agent's scores and answers the booth's hitting-order poll, all from one row in
// test_room. It only READS app_config (the key's hash) and players (names, handicap index). It never writes a league table and never calls
// Apps Script. Every POST route needs the GSPro agent key. order.ts is an exact copy of the one in "turns".
// Dec 22: route "league" = a pretend league night made from the robots' scores (league.ts), for the booth's -TestLeague.
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const out = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json; charset=utf-8" } });
async function keyOk(key: string): Promise<boolean> {
  if (!key) return false;
  const { data } = await db.from("app_config").select("value").eq("key", "agent_key_sha256").maybeSingle();
  const want = String(data?.value ?? "").toLowerCase();
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key)));
  return want.length === 64 && Array.from(h).map((x) => x.toString(16).padStart(2, "0")).join("") === want;
}

async function roster(): Promise<Man[]> {
  const { data: pl, error } = await db.from("players").select("name,gspro_names,handicap_index");
  if (error) throw error;
  return (pl || []).map((p: any) => ({ name: p.name, gspro: String(p.gspro_names ?? "").split(",").map((x) => x.trim()).filter(Boolean), index: Number(p.handicap_index ?? 0) }));
}
// GET view (Dec 22): the TEST app's only way in. Public and read-only, see view.ts.
async function openView(): Promise<Response> {
  const h = { "Content-Type": "application/json; charset=utf-8", "Access-Control-Allow-Origin": "*", "Cache-Control": "no-store" };
  try {
    const men = await roster(), { data: r, error } = await db.from("test_room").select("state").eq("id", 1).single();
    if (error) throw error;
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date());
    return new Response(JSON.stringify(publicView(r.state, men, today)), { headers: h });
  } catch (x) { console.error(x); return new Response(JSON.stringify({ ok: false, error: "The test server had a problem." }), { status: 500, headers: h }); }
}

Deno.serve(async (req) => {
  if (req.method === "GET" && new URL(req.url).pathname.split("/").pop() === "view") return await openView();
  if (req.method !== "POST") return out({ ok: false, error: "POST only" }, 405);
  const route = new URL(req.url).pathname.split("/").pop() || "";
  if (!["poll", "agent", "setup", "tap", "league"].includes(route)) return out({ ok: false, error: "Unknown route" }, 404);
  let b: any = {};
  try { b = JSON.parse(await req.text()) || {}; } catch { return out({ ok: false, error: "Bad JSON" }, 400); }
  if (!(await keyOk(String(b.key ?? "")))) return out({ ok: false, code: "auth", error: "wrong key" }, 401);
  try {
    const men = await roster();
    for (let go = 0; go < 5; go++) {   // the agent and the booth can land at once: redo it on the newer row
      const { data: r, error: e1 } = await db.from("test_room").select("state,rev").eq("id", 1).single();
      if (e1) throw e1;
      const s = r.state && r.state.turn ? r.state : blank(), was = JSON.stringify(r.state);
      const answer = handle(route, s, men, Date.now(), b);
      if (route !== "league" && JSON.stringify(s) !== was) {
        const { data: w, error: e2 } = await db.from("test_room").update({ state: s, rev: r.rev + 1, updated_at: new Date().toISOString() }).eq("id", 1).eq("rev", r.rev).select("id");
        if (e2) throw e2;
        if (!w || !w.length) continue;
      }
      return out(answer);
    }
    return out({ ok: false, error: "That didn't save. Try again." });
  } catch (x) { console.error(x); return out({ ok: false, error: "The test server had a problem." }, 500); }
});
