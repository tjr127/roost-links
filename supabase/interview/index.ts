import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

// Real player interviews (Dec 17, 2026) and new guest interviews (Dec 23). App routes (state, start, tap, bio) need an admin's sign-in token.
// The booth's route (poll) needs the GSPro agent key, checked against its hash in app_config. Everything else happens in the interview_* database functions.
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const AS_URL = "https://script.google.com/macros/s/AKfycbxEt_gBNSohywQFft5jS1Cszm7Axd-9D7fzy0UXoY5v7gHxddkL_MslGOpaqpxlUrCF/exec";
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, authorization, apikey",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const out = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json; charset=utf-8" } });

async function adminName(token: string): Promise<string | null> {
  if (!token) return null;
  const { data } = await db.rpc("auth_token_admin", { p_token: token });
  if (data) return String(data);
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 8000);
  try {   // signed in the old way
    const r = await fetch(AS_URL + "?api=whoami&token=" + encodeURIComponent(token) + "&_=" + Date.now(), { signal: ctl.signal });
    const j = await r.json();
    return j && j.ok && j.user && j.user.admin ? String(j.user.name) : null;
  } catch { return null; } finally { clearTimeout(t); }
}
async function boothOk(key: string): Promise<boolean> {
  if (!key) return false;
  const { data } = await db.from("app_config").select("value").eq("key", "agent_key_sha256").maybeSingle();
  const want = String(data?.value ?? "").toLowerCase();
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key)));
  const got = Array.from(h).map((x) => x.toString(16).padStart(2, "0")).join("");
  return want.length === 64 && got === want;
}
async function call(fn: string, args: Record<string, unknown>) {
  const { data, error } = await db.rpc(fn, args);
  if (error) { console.error(fn, error.message); return out({ ok: false, error: "That didn't work. Try again." }, 500); }
  return out(data);
}
const clean = (x: unknown, n: number) => String(x ?? "").replace(/\s+/g, " ").trim().slice(0, n);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return out({ ok: false, error: "POST only" }, 405);
  const route = new URL(req.url).pathname.split("/").pop();
  let b: any = {};
  try { b = JSON.parse(await req.text()); } catch { return out({ ok: false, error: "Bad JSON" }, 400); }

  if (route === "poll") {
    if (!(await boothOk(String(b.key ?? "")))) return out({ ok: false, error: "wrong key" }, 401);
    const p: Record<string, unknown> = { ver: Number(b.ver) || 1, mic: clean(b.mic, 80) };
    if (b.id) {
      p.id = Number(b.id); p.phase = clean(b.phase, 20) || null; p.q = Number(b.q) || 0; p.question = clean(b.question, 500) || null;
      p.state = clean(b.state, 10) || null; p.note = clean(b.note, 200);
      if (b.step != null) p.step = Number(b.step) || 0;
      if (Array.isArray(b.turns)) p.turns = b.turns.slice(0, 60).map((t: any) => ({ who: clean(t?.who, 40), text: clean(t?.text, 3000) }));
    }
    return call("interview_poll", { p });
  }
  if (!["state", "start", "tap", "bio"].includes(route ?? "")) return out({ ok: false, error: "Unknown route" }, 404);
  const who = await adminName(String(b.token ?? ""));
  if (!who) return out({ ok: false, code: "auth", error: "Only Ty can run interviews. Sign in again if you're Ty." });
  if (route === "start") {
    const guest = b.kind === "guest", player = clean(b.player, guest ? 24 : 60), about = guest ? clean(b.about, 24) : "", n = guest ? 10 : Math.round(Number(b.questions) || 3);
    if (!player) return out({ ok: false, error: guest ? "Type his name." : "Pick a player." });
    if (about && about.toLowerCase() === player.toLowerCase()) return out({ ok: false, error: "He can't be the one on the mic. Pick somebody who knows him." });
    if (!guest && (n < 1 || n > 6)) return out({ ok: false, error: "Pick 2 to 5 questions." });
    return call("interview_start", { p_player: player, p_topic: guest ? about : clean(b.topic, 300), p_questions: n, p_by: who, p_kind: guest ? "guest" : "player" });
  }
  if (route === "tap") {
    const what = String(b.what ?? "");
    if (!["done", "wrap", "cut", "skip", "more"].includes(what)) return out({ ok: false, error: "Unknown button" }, 400);
    return call("interview_tap", { p_id: Number(b.id) || 0, p_what: what, p_q: Number(b.q) || 0 });
  }
  if (route === "bio") {
    const s = String(b.state ?? "");
    if (s !== "saved" && s !== "dropped") return out({ ok: false, error: "Unknown bio state" }, 400);
    return call("interview_bio", { p_id: Number(b.id) || 0, p_state: s });
  }
  return call("interview_state", {});
});
