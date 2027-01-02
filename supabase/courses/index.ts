import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

// Which par 3 courses are on the sim (Ty, Jan 1, 2027): the 3090's Par3-Sim.ps1 sends the names of every course GSPro has downloaded,
// and par3_courses.on_sim follows: true = downloaded, null = not (no label in Admin > CTP > Find a course).
// Needs the GSPro agent key, checked against its hash in app_config. dry: true answers what would change and changes nothing.
//
// The course for closest to the pin, from Ty's phone to the 3090 (Jan 1, 2027; courses.sql):
//   app, an admin's sign-in token:  send { course_id, tee, holes }, state, off; hide { course_id, hidden } (Jan 2: a course Ty never wants in the finder, or back again)
//   3090, the agent key:            tees { courses } (par 3 tees of the regular courses); take (the waiting pick, once, and only in its first 3 minutes), say { id, state, note }
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const AS_URL = "https://script.google.com/macros/s/AKfycbxEt_gBNSohywQFft5jS1Cszm7Axd-9D7fzy0UXoY5v7gHxddkL_MslGOpaqpxlUrCF/exec";
const FRESH = 3 * 60e3, STUCK = 25 * 60e3;
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "content-type, authorization, apikey", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const out = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json; charset=utf-8" } });
const norm = (s: unknown) => String(s ?? "").normalize("NFKC").replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, " ").trim().toLowerCase();

async function boothOk(key: string): Promise<boolean> {
  if (!key) return false;
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key)));
  const { data } = await db.from("app_config").select("value").eq("key", "agent_key_sha256").maybeSingle();
  const want = String(data?.value ?? "").toLowerCase();
  return want.length === 64 && Array.from(h).map((v) => v.toString(16).padStart(2, "0")).join("") === want;
}

async function adminName(token: string): Promise<string | null> {   // the same check as Admin > Producer
  if (!token) return null;
  const { data } = await db.rpc("auth_token_admin", { p_token: token });
  if (data) return String(data);
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 8000);
  try {
    const j = await (await fetch(AS_URL + "?api=whoami&token=" + encodeURIComponent(token) + "&_=" + Date.now(), { signal: ctl.signal })).json();
    return j && j.ok && j.user && j.user.name && j.user.admin ? String(j.user.name) : null;
  } catch { return null; } finally { clearTimeout(t); }
}
async function latest() {   // what the phone shows
  const [{ data: a, error }, { data: s }] = await Promise.all([
    db.from("ctp_course").select("id,at,changed,course_id,name,tee,holes,state,note").order("id", { ascending: false }).limit(1),
    db.from("ctp_sim").select("seen").maybeSingle()]);
  if (error) return out({ ok: false, error: "could not read" }, 500);
  const c = a && a[0];
  if (c && c.state === "sent" && Date.now() - Date.parse(c.at) > FRESH) { c.state = "failed"; c.note = "The golf PC didn't answer. Is it on?"; }
  if (c && c.state === "opening" && Date.now() - Date.parse(c.changed) > STUCK) { c.state = "failed"; c.note = "The golf PC stopped answering."; }
  return out({ ok: true, pick: c && c.state !== "gone" ? c : null, sim: !!s && Date.now() - Date.parse(s.seen) < 60e3 });
}
async function phone(route: string, b: any) {
  const who = await adminName(String(b.token ?? ""));
  if (!who) return out({ ok: false, code: "auth", error: "Sign in again." }, 401);
  if (route === "state") return await latest();
  if (route === "hide") {
    if (typeof b.hidden !== "boolean") return out({ ok: false, error: "bad request" }, 400);
    const { data, error } = await db.from("par3_courses").update({ hidden: b.hidden }).eq("id", Number(b.course_id) || 0).select("id");
    return error ? out({ ok: false, error: "Couldn't save. Try again." }, 500) : data.length ? out({ ok: true }) : out({ ok: false, error: "That course isn't in the list." }, 400);
  }
  let row: any = null;
  if (route === "send") {
    const { data: c } = await db.from("par3_courses").select("id,name,tees").eq("id", Number(b.course_id) || 0).maybeSingle();
    const tee = c && (c.tees as any[]).find((t) => t[0] === b.tee);
    const holes = Array.isArray(b.holes) ? [...new Set(b.holes.map(Number))] as number[] : [];
    if (!c || !tee || !holes.length || holes.some((h) => !Number.isInteger(h) || h < 1 || h > tee[1].length)) return out({ ok: false, error: "That course, tee or hole isn't in the list." }, 400);
    row = { by_name: who, course_id: c.id, name: c.name, tee: tee[0], yards: tee[1], holes: holes.sort((x, y) => x - y) };
  }
  const now = new Date().toISOString();
  const { error: e1 } = await db.from("ctp_course").update({ state: "gone", changed: now }).eq("state", "sent");   // one that the 3090 has already taken runs on
  const { error: e2 } = row ? await db.from("ctp_course").insert(row) : { error: null };
  if (e1 || e2) return out({ ok: false, error: "Couldn't save. Try again." }, 500);
  return await latest();
}
// Regular courses on the sim, played from their par 3 tees (Ty, Jan 2, 2027: a new download brings its own). courses: [{ name, place, yards }], 0 = no par 3 tee on that hole.
// A course that is in the par 3 list already is left alone; on_sim follows the names list as for the others.
async function tees(b: any) {
  if (!(await boothOk(String(b.key ?? "")))) return out({ ok: false, error: "wrong key" }, 401);
  const list = (Array.isArray(b.courses) ? b.courses : []).filter((c: any) => c && String(c.name ?? "").trim() && Array.isArray(c.yards) && c.yards.length >= 1 && c.yards.length <= 18 &&
    c.yards.every((y: any) => Number.isInteger(y) && y >= 0 && y < 700) && c.yards.some((y: number) => y > 0));
  if (!list.length || list.length > 1000) return out({ ok: false, error: "no courses" }, 400);
  const { data, error } = await db.from("par3_courses").select("id,name,regular");
  if (error || !data) return out({ ok: false, error: "could not read the courses" }, 500);
  const by = new Map(data.map((c) => [norm(c.name), c])); let id = Math.max(900000, ...data.map((c) => c.id)); const rows = [];
  for (const c of list) {
    const k = norm(c.name), was = by.get(k); if (was && !was.regular) continue;
    const row = { id: was ? was.id : ++id, name: String(c.name).trim().slice(0, 120), place: String(c.place ?? "").trim().slice(0, 120), tees: [["Par3", c.yards]], regular: true, on_sim: true };
    by.set(k, row); rows.push(row);   // hidden isn't in here, so a hidden course stays hidden
  }
  const once = [...new Map(rows.map((r) => [r.id, r])).values()];
  if (once.length) { const { error: e } = await db.from("par3_courses").upsert(once, { onConflict: "id" }); if (e) return out({ ok: false, error: "could not save" }, 500); }
  return out({ ok: true, saved: once.length });
}
async function sim(route: string, b: any) {
  if (!(await boothOk(String(b.key ?? "")))) return out({ ok: false, error: "wrong key" }, 401);
  const now = new Date().toISOString();
  if (route === "take") {
    await db.from("ctp_sim").upsert({ one: true, seen: now });
    const { data, error } = await db.from("ctp_course").update({ state: "opening", changed: now, note: "" }).eq("state", "sent").gt("at", new Date(Date.now() - FRESH).toISOString()).select("id,name,tee,yards,holes");
    return error ? out({ ok: false, error: "could not read" }, 500) : out({ ok: true, pick: data?.[0] ?? null });
  }
  if (!["opening", "ready", "failed"].includes(b.state)) return out({ ok: false, error: "what state?" }, 400);
  const { error } = await db.from("ctp_course").update({ state: b.state, note: String(b.note ?? "").slice(0, 200), changed: now }).eq("id", Number(b.id) || 0).in("state", ["opening"]);
  return error ? out({ ok: false, error: "could not save" }, 500) : out({ ok: true });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return out({ ok: false, error: "POST only" }, 405);
  let b: any;
  try { b = await req.json(); } catch { return out({ ok: false, error: "bad request" }, 400); }
  const route = new URL(req.url).pathname.split("/").pop() ?? "";
  if (["send", "state", "off", "hide"].includes(route)) return await phone(route, b ?? {});
  if (route === "tees") return await tees(b ?? {});
  if (["take", "say"].includes(route)) return await sim(route, b ?? {});
  if (!(await boothOk(String(b?.key ?? "")))) return out({ ok: false, error: "wrong key" }, 401);
  // The sim has about 80 courses: a handful means the PC couldn't read its list, and that must not wipe the labels
  if (!Array.isArray(b.names) || b.names.length < 10 || b.names.length > 5000) return out({ ok: false, error: "that is not a full course list" }, 400);
  const have = new Set(b.names.map(norm));
  const { data, error } = await db.from("par3_courses").select("id,name,on_sim");
  if (error || !data) return out({ ok: false, error: "could not read the courses" }, 500);
  const add = data.filter((c) => have.has(norm(c.name)) && c.on_sim !== true);
  const gone = data.filter((c) => !have.has(norm(c.name)) && c.on_sim !== null);
  if (!b.dry) {
    for (const [list, v] of [[add, true], [gone, null]] as const) {
      if (!list.length) continue;
      const { error: e } = await db.from("par3_courses").update({ on_sim: v }).in("id", list.map((c) => c.id));
      if (e) return out({ ok: false, error: "could not save" }, 500);
    }
  }
  return out({ ok: true, dry: !!b.dry, on: data.filter((c) => have.has(norm(c.name))).length, added: add.map((c) => c.name), removed: gone.map((c) => c.name) });
});
