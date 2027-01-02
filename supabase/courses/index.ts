import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

// Which par 3 courses are on the sim (Ty, Jan 1, 2027): the 3090's Par3-Sim.ps1 sends the names of every course GSPro has downloaded,
// and par3_courses.on_sim follows: true = downloaded, null = not (no label in Admin > CTP > Find a course).
// Needs the GSPro agent key, checked against its hash in app_config. dry: true answers what would change and changes nothing.
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const out = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json; charset=utf-8" } });
const norm = (s: unknown) => String(s ?? "").normalize("NFKC").replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, " ").trim().toLowerCase();

async function boothOk(key: string): Promise<boolean> {
  if (!key) return false;
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key)));
  const { data } = await db.from("app_config").select("value").eq("key", "agent_key_sha256").maybeSingle();
  const want = String(data?.value ?? "").toLowerCase();
  return want.length === 64 && Array.from(h).map((v) => v.toString(16).padStart(2, "0")).join("") === want;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return out({ ok: false, error: "POST only" }, 405);
  let b: any;
  try { b = await req.json(); } catch { return out({ ok: false, error: "bad request" }, 400); }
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
