import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

// Wolf: the wolf's picks, the same on every phone (Jan 1, 2027). Table and rules: wolf.sql. The app's side is wolf.js.
// POST list { night } -> { ok, picks: { hole: { w, p, by } } }. Anybody, like the board itself.
// POST pick { token, night, hole, wolf, pick } -> the same, after saving. Any signed-in player; the name saved is the one the sign-in belongs to.
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const AS_URL = "https://script.google.com/macros/s/AKfycbxEt_gBNSohywQFft5jS1Cszm7Axd-9D7fzy0UXoY5v7gHxddkL_MslGOpaqpxlUrCF/exec";
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, authorization, apikey",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const out = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json; charset=utf-8" } });

async function who(token: string): Promise<string> {
  if (!token) return "";
  const n = await db.rpc("auth_token_name", { p_token: token });
  if (n.data) return String(n.data);
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 8000);   // signed in the old way
  try {
    const r = await fetch(AS_URL + "?api=whoami&token=" + encodeURIComponent(token) + "&_=" + Date.now(), { signal: ctl.signal });
    const j = await r.json();
    return j && j.ok && j.user && j.user.name ? String(j.user.name) : "";
  } catch { return ""; } finally { clearTimeout(t); }
}
async function list(night: string) {
  const { data, error } = await db.rpc("wolf_list", { p_night: night });
  if (error) { console.error("wolf_list", error.message); return { ok: false, error: "Couldn't load the picks." }; }
  return { ok: true, picks: data ?? {} };
}
const NO: Record<string, string> = {
  night: "That night isn't on any more.", bad: "That pick doesn't fit tonight's setup. Close the app, open it again and try once more.", full: "Too many changes tonight. Tell Ty.",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return out({ ok: false, error: "POST only" }, 405);
  const route = new URL(req.url).pathname.split("/").pop();
  let b: any = {};
  try { b = JSON.parse(await req.text()) ?? {}; } catch { return out({ ok: false, error: "Bad JSON" }, 400); }
  const night = String(b.night ?? "");
  if (!/^20\d\d-\d\d-\d\d$/.test(night) || isNaN(Date.parse(night))) return out({ ok: false, error: "Bad night" }, 400);
  if (route === "list") return out(await list(night));
  if (route !== "pick") return out({ ok: false, error: "Unknown route" }, 404);
  const u = await who(String(b.token ?? ""));
  if (!u) return out({ ok: false, code: "auth", error: "Sign in again to lock in the pick." });
  const { data, error } = await db.rpc("wolf_pick", {
    p_night: night, p_hole: Math.round(Number(b.hole)) || 0, p_wolf: String(b.wolf ?? "").slice(0, 60), p_pick: String(b.pick ?? "").slice(0, 60), p_by: u,
  });
  if (error) { console.error("wolf_pick", error.message); return out({ ok: false, error: "That didn't save. Try again." }); }
  const l = await list(night);
  return out(data ? { ...l, ok: false, code: data, error: NO[data] ?? "That didn't save. Try again." } : l);
});
