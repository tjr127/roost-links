import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { act, booth, fresh, type Row, type State, view } from "./order.ts";

// Hitting order and bar TV (Dec 19, 2026). App route "tap" (also plain reads) needs an admin's sign-in token. The booth's route
// "poll" needs the GSPro agent key, checked against its hash in app_config. All state is one row in turn_room; order.ts has the rules.
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "content-type, authorization, apikey", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const out = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json; charset=utf-8" } });

async function isAdmin(token: string): Promise<boolean> {
  if (!token) return false;
  const { data } = await db.rpc("auth_token_admin", { p_token: token });
  return !!data;
}
async function boothOk(key: string): Promise<boolean> {
  if (!key) return false;
  const { data } = await db.from("app_config").select("value").eq("key", "agent_key_sha256").maybeSingle();
  const want = String(data?.value ?? "").toLowerCase();
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key)));
  return want.length === 64 && Array.from(h).map((x) => x.toString(16).padStart(2, "0")).join("") === want;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return out({ ok: false, error: "POST only" }, 405);
  const route = new URL(req.url).pathname.split("/").pop();
  let b: any = {};
  try { b = JSON.parse(await req.text()) || {}; } catch { return out({ ok: false, error: "Bad JSON" }, 400); }
  const isBooth = route === "poll";
  if (!isBooth && route !== "tap") return out({ ok: false, error: "Unknown route" }, 404);
  if (isBooth ? !(await boothOk(String(b.key ?? ""))) : !(await isAdmin(String(b.token ?? ""))))
    return out({ ok: false, code: "auth", error: isBooth ? "wrong key" : "Only Ty can run the order. Sign in again if you're Ty." }, isBooth ? 401 : 200);
  try {
    const { data: nt } = await db.from("nights").select("id,night_date,is_league").eq("status", "open").order("night_date", { ascending: false }).limit(1).maybeSingle();
    if (!nt) return out({ ok: false, error: "No night is loaded." });
    const { data: rows, error: e1 } = await db.from("board_scores").select("name,hole,par,gross,net").eq("night_id", nt.id).order("name").order("hole");
    if (e1) throw e1;
    for (let go = 0; go < 5; go++) {   // two phones or the booth can land at once: redo it on the newer row
      const { data: r, error: e2 } = await db.from("turn_room").select("state,rev").eq("id", 1).single();
      if (e2) throw e2;
      const was = JSON.stringify(r.state), now = Date.now();
      let s: State = r.state;
      if (s.night !== nt.id) s = fresh(s, nt.id);
      let err = "";
      if (isBooth) { const last = s.boothAt || 0; booth(s, rows as Row[], now, b); if (now - last < 8000) s.boothAt = last; }
      else if (b.op && b.op !== "state") err = act(s, rows as Row[], now, b).error || "";
      const v: State = { ...view(s, rows as Row[], now), date: nt.night_date };
      if (isBooth && !nt.is_league) { const { data: w } = await db.rpc("wolf_list", { p_night: nt.night_date }); if (w && Object.keys(w).length) v.wolfPicks = w; }   // Jan 1, 2027: the wolf's picks for the announcers and the bar TV
      if (JSON.stringify(s) !== was) {
        const { data: w, error: e3 } = await db.from("turn_room").update({ state: s, rev: r.rev + 1, updated_at: new Date().toISOString() }).eq("id", 1).eq("rev", r.rev).select("id");
        if (e3) throw e3;
        if (!w || !w.length) continue;
      }
      return out(err ? { ...v, ok: false, error: err } : v);
    }
    return out({ ok: false, error: "That didn't save. Try again." });
  } catch (x) { console.error(x); return out({ ok: false, error: "That didn't work. Try again." }, 500); }
});
