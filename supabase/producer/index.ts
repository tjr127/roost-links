import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

// Producer notes (Dec 16, 2026): Admin > Producer in the app sends the booth a subject to talk about.
// App routes (list, add, cancel) need an admin's sign-in token. Booth routes (next, done) need the GSPro agent key,
// checked against its hash in app_config. Players can't read the notes.
// A note can carry a delay in seconds (0 = as soon as possible): the booth isn't given it until due_at.
// Or a cue: 'tee' / 'shot' + a player. The booth (version 2 up) gets the list of those, watches for the moment and takes the note by id (fire).
// Co-producer (Dec 18): an admin lends this to one player for some minutes, some prompts or both, whichever ends first (costart, costop). That player's app sends
// co: true with list / add / cancel and his own sign-in; he only ever sees and cancels his own notes. "co" answers yes or no, so
// his app knows to show the tab.
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const AS_URL = "https://script.google.com/macros/s/AKfycbxEt_gBNSohywQFft5jS1Cszm7Axd-9D7fzy0UXoY5v7gHxddkL_MslGOpaqpxlUrCF/exec";
const KEEP = 3 * 3600e3, MAX_DELAY = 3 * 3600, MAX_WAITING = 10;
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, authorization, apikey",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const out = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json; charset=utf-8" } });

async function sha(x: string) {
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(x)));
  return Array.from(h).map((v) => v.toString(16).padStart(2, "0")).join("");
}
async function whoami(token: string): Promise<{ name: string; admin: boolean } | null> {   // signed in the old way
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 8000);
  try {
    const r = await fetch(AS_URL + "?api=whoami&token=" + encodeURIComponent(token) + "&_=" + Date.now(), { signal: ctl.signal });
    const j = await r.json();
    return j && j.ok && j.user && j.user.name ? { name: String(j.user.name), admin: !!j.user.admin } : null;
  } catch { return null; } finally { clearTimeout(t); }
}
async function adminName(token: string): Promise<string | null> {
  if (!token) return null;
  const { data } = await db.rpc("auth_token_admin", { p_token: token });
  if (data) return String(data);
  const u = await whoami(token);
  return u && u.admin ? u.name : null;
}
async function boothOk(key: string): Promise<boolean> {
  if (!key) return false;
  const { data } = await db.from("app_config").select("value").eq("key", "agent_key_sha256").maybeSingle();
  const want = String(data?.value ?? "").toLowerCase();
  return want.length === 64 && (await sha(key)) === want;
}
async function coNow(): Promise<any> {
  const { data, error } = await db.rpc("producer_co_now", {});
  if (error) console.error("producer_co_now", error.message);
  return data ?? null;
}
// The role, if this sign-in belongs to the man who has it. Checked once with his sign-in, then remembered for this turn in the role.
async function coOf(token: string): Promise<any> {
  if (!token) return null;
  const co = await coNow();
  if (!co) return null;
  const h = await sha(token);
  const { data: row } = await db.from("producer_co").select("token_hash").eq("id", co.id).maybeSingle();
  if (row?.token_hash && row.token_hash === h) return co;
  let { data: name } = await db.rpc("auth_token_name", { p_token: token });
  if (!name) name = (await whoami(token))?.name;
  if (!name || name !== co.player) return null;
  await db.from("producer_co").update({ token_hash: h }).eq("id", co.id);
  return co;
}
async function list(co: any) {   // co = the co-producer's own view; null = Ty's
  let q = db.from("producer_notes").select("id,who,note,state,created_at,due_at,done_at,lines,cue,cue_player,by_name,co_id");
  if (co) q = q.eq("co_id", co.id);
  const [n, b, c] = await Promise.all([
    q.order("id", { ascending: false }).limit(15),
    db.from("producer_booth").select("seen_at,ver").eq("id", 1).maybeSingle(),
    coNow(),
  ]);
  if (n.error) return { ok: false, error: "Couldn't load the notes. Try again." };
  const now = Date.now(), seen = b.data?.seen_at ? Date.parse(b.data.seen_at) : 0;
  const notes = (n.data ?? []).map((r: any) => {
    const due = Date.parse(r.due_at);
    if (r.state !== "waiting") return r;
    if (now - due > KEEP) return { ...r, state: "expired" };
    return { ...r, in_s: Math.max(0, Math.ceil((due - now) / 1000)) };   // seconds left, so a phone's own clock doesn't matter
  });
  return { ok: true, booth: now - seen < 40000, boothVer: b.data?.ver ?? 1, co: co && c?.id !== co.id ? null : c, notes };
}
const OVER: Record<string, string> = {
  gone: "You're not the co-producer anymore.", time: "Your time as co-producer is up.", used: "You've used all your prompts.",
  busy: "Five of yours are already waiting. Let the booth catch up or cancel one.",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return out({ ok: false, error: "POST only" }, 405);
  const route = new URL(req.url).pathname.split("/").pop();
  let b: any = {};
  try { b = JSON.parse(await req.text()); } catch { return out({ ok: false, error: "Bad JSON" }, 400); }

  if (route === "next" || route === "done") {
    if (!(await boothOk(String(b.key ?? "")))) return out({ ok: false, error: "wrong key" }, 401);
    if (route === "next") {
      const { data, error } = await db.rpc("producer_take", { p_fire: Number(b.fire) || null, p_ver: Number(b.ver) || 1 });
      return error ? out({ ok: false, error: error.message }, 500) : out(data);
    }
    const state = ["aired", "passed", "waiting"].includes(b.state) ? b.state : "passed";
    const lines = Array.isArray(b.lines) ? b.lines.slice(0, 8).map((x: unknown) => String(x).slice(0, 400)) : null;
    const { error } = await db.from("producer_notes").update({ state, lines, taken_at: null, done_at: state === "waiting" ? null : new Date().toISOString() })
      .eq("id", Number(b.id) || 0).eq("state", "taken");
    return error ? out({ ok: false, error: error.message }, 500) : out({ ok: true });
  }
  if (route === "co") {   // is this player the co-producer? yes or no, nothing else
    const c = await coNow();
    return out({ ok: true, co: !!c && !!b.name && c.player === String(b.name) });
  }

  if (!["list", "add", "cancel", "costart", "costop"].includes(String(route))) return out({ ok: false, error: "Unknown route" }, 404);
  const fromBooth = route === "add" && !!b.key;   // Dec 23: a quick note typed on the booth panel, sent with the agent key
  if (fromBooth && !(await boothOk(String(b.key)))) return out({ ok: false, error: "wrong key" }, 401);
  const isCo = !fromBooth && b.co === true && route !== "costart" && route !== "costop";
  let who: string | null = null, co: any = null;
  if (isCo) {
    co = await coOf(String(b.token ?? ""));
    if (!co) return out({ ok: false, code: "co", error: "You're not the co-producer right now." });
  } else if (fromBooth) {
    who = "Ty";
  } else {
    who = await adminName(String(b.token ?? ""));
    if (!who) return out({ ok: false, code: "auth", error: "Only Ty can use Producer. Sign in again if you're Ty." });
  }
  if (route === "costart") {
    const player = String(b.player ?? "").trim(), num = (x: unknown) => x === undefined || x === null || x === "" ? null : Math.round(Number(x));
    const mins = num(b.minutes), pr = num(b.prompts);
    const { data: p } = await db.from("players").select("name,is_admin").eq("name", player).eq("active", true).maybeSingle();
    if (!p) return out({ ok: false, error: "Pick a player." });
    if (p.is_admin) return out({ ok: false, error: player + " already has Producer." });
    if (mins === null && pr === null) return out({ ok: false, error: "Enter minutes, prompts or both." });
    if (mins !== null && !(mins >= 1 && mins <= 300)) return out({ ok: false, error: "Pick 1 to 300 minutes." });
    if (pr !== null && !(pr >= 1 && pr <= 50)) return out({ ok: false, error: "Pick 1 to 50 prompts." });
    const { error } = await db.rpc("producer_co_start", { p_player: player, p_minutes: mins, p_prompts: pr, p_by: who });
    if (error) { console.error(error.message); return out({ ok: false, error: "That didn't save. Try again." }); }
  }
  if (route === "costop") {
    const { error } = await db.from("producer_co").update({ ended_at: new Date().toISOString() }).eq("id", Number(b.id) || 0).is("ended_at", null);
    if (error) return out({ ok: false, error: "That didn't work. Try again." });
  }
  if (route === "add") {
    const voice = String(b.who ?? ""), note = String(b.note ?? "").replace(/\s+/g, " ").trim();
    if (!["gordon", "rusty", "scarlett"].includes(voice)) return out({ ok: false, error: "Pick who brings it up." });
    if (!note) return out({ ok: false, error: "Type something for the booth first." });
    if (note.length > 400) return out({ ok: false, error: "Keep it under 400 characters." });
    const delay = b.delay === undefined || b.delay === null ? 0 : Number(b.delay);
    if (!isFinite(delay) || delay < 0 || delay > MAX_DELAY) return out({ ok: false, error: "The delay can be up to 180 minutes." });
    const cue = b.cue ? String(b.cue) : null, player = cue ? String(b.player ?? "").trim().slice(0, 60) : null;
    if (cue && cue !== "tee" && cue !== "shot") return out({ ok: false, error: "Pick the tee or the shot." });
    if (cue && !player) return out({ ok: false, error: "Pick a player." });
    const { count } = await db.from("producer_notes").select("id", { count: "exact", head: true }).eq("state", "waiting").gt("due_at", new Date(Date.now() - KEEP).toISOString());
    if ((count ?? 0) >= MAX_WAITING) return out({ ok: false, error: "Ten notes are already waiting. Let the booth catch up or cancel one." });
    if (co) {
      const { data, error } = await db.rpc("producer_co_add", { p_co: co.id, p_who: voice, p_note: note, p_delay: Math.round(delay), p_cue: cue, p_cue_player: player });
      if (error) { console.error(error.message); return out({ ok: false, error: "That didn't send. Try again." }); }
      if (data) return out({ ...(await list(co)), ok: false, error: OVER[data] ?? "That didn't send. Try again." });
    } else {
      const { error } = await db.from("producer_notes").insert({ who: voice, note, by_name: who, cue, cue_player: player, due_at: new Date(Date.now() + Math.round(delay) * 1000).toISOString() });
      if (error) return out({ ok: false, error: "That didn't send. Try again." });
    }
  }
  if (route === "cancel") {
    let q = db.from("producer_notes").update({ state: "cancelled", done_at: new Date().toISOString() }).eq("id", Number(b.id) || 0).eq("state", "waiting");
    if (co) q = q.eq("co_id", co.id);
    const { data, error } = await q.select("id");
    if (error) return out({ ok: false, error: "That didn't cancel. Try again." });
    if (!data?.length) return out({ ...(await list(co)), error: "Too late to cancel: the booth already has it." });
  }
  return out(await list(co));
});
