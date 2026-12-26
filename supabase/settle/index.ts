import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

// Settle up: paid marks everybody sees (Dec 26, 2026). Tables and rules: settle.sql.
// POST list { night } -> { ok, marks: newest first }. Anybody, like the board itself.
// POST mark { token, night, from, to, c, paid } -> the same, after saving. Needs a player's sign-in; the name saved is the one the sign-in belongs to.
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const AS_URL = "https://script.google.com/macros/s/AKfycbxEt_gBNSohywQFft5jS1Cszm7Axd-9D7fzy0UXoY5v7gHxddkL_MslGOpaqpxlUrCF/exec";
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, authorization, apikey",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const out = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json; charset=utf-8" } });

async function who(token: string): Promise<{ name: string; admin: boolean } | null> {
  if (!token) return null;
  const [n, a] = await Promise.all([db.rpc("auth_token_name", { p_token: token }), db.rpc("auth_token_admin", { p_token: token })]);
  if (n.data || a.data) return { name: String(n.data ?? a.data), admin: !!a.data };
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 8000);   // signed in the old way
  try {
    const r = await fetch(AS_URL + "?api=whoami&token=" + encodeURIComponent(token) + "&_=" + Date.now(), { signal: ctl.signal });
    const j = await r.json();
    return j && j.ok && j.user && j.user.name ? { name: String(j.user.name), admin: !!j.user.admin } : null;
  } catch { return null; } finally { clearTimeout(t); }
}
async function list(night: string) {
  const { data, error } = await db.rpc("settle_list", { p_night: night });
  if (error) { console.error("settle_list", error.message); return { ok: false, error: "Couldn't load who's paid." }; }
  return { ok: true, marks: data ?? [] };
}
const NO: Record<string, string> = {
  notyours: "Only the man who marked it, or Ty, can take it back.", night: "That night can't be marked.",
  bad: "That payment doesn't look right. Close the app, open it again and try once more.", full: "Too many taps on that night. Tell Ty.",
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
  if (route !== "mark") return out({ ok: false, error: "Unknown route" }, 404);
  const u = await who(String(b.token ?? ""));
  if (!u) return out({ ok: false, code: "auth", error: "Sign in again to mark this." });
  const { data, error } = await db.rpc("settle_mark", {
    p_night: night, p_from: String(b.from ?? "").slice(0, 60), p_to: String(b.to ?? "").slice(0, 60), p_cents: Math.round(Number(b.c)) || 0, p_paid: b.paid === true, p_by: u.name, p_admin: u.admin,
  });
  if (error) { console.error("settle_mark", error.message); return out({ ok: false, error: "That didn't save. Try again." }); }
  const l = await list(night);
  return out(data ? { ...l, ok: false, code: data, error: NO[data] ?? "That didn't save. Try again." } : l);
});
