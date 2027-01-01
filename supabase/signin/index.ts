import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

// Sign-in (Jan 1, 2027; before that it was part of "api"). Every PIN check goes through here, so there is one count of wrong tries:
// 5 wrong = 5 minutes, 5 more = 10, 5 more = 15, 5 more = locked until Ty unlocks it (signin.sql).
// The league's Apps Script still keeps the PINs and makes the token the app saves with. It takes login, setup and changepin only from
// here (the server key), so nobody can guess PINs there without being counted.
// Ty's PIN is 6 to 10 digits once Ty changes it; everybody else's is 4.
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const KEY = Deno.env.get("GSPRO_AGENT_KEY") ?? "";
const AS_URL = "https://script.google.com/macros/s/AKfycbxEt_gBNSohywQFft5jS1Cszm7Axd-9D7fzy0UXoY5v7gHxddkL_MslGOpaqpxlUrCF/exec";
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, x-agent-key, authorization, apikey",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};
const out = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const NET = { ok: false, code: "net", error: "Couldn't reach the league. Check your signal and enter your PIN again." };

async function rpc(fn: string, args: Record<string, unknown> = {}): Promise<any> {
  const { data, error } = await db.rpc(fn, args);
  if (error) throw new Error(fn + ": " + error.message);
  return data;
}
async function asCall(init: RequestInit | null, query: string, ms: number): Promise<any | null> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(AS_URL + query, { ...(init ?? {}), signal: ctl.signal, redirect: "follow" });
    return await r.json();
  } catch { return null; } finally { clearTimeout(t); }
}
const asPost = (body: Record<string, unknown>, ms: number) =>
  asCall({ method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify({ ...body, key: KEY }) }, "", ms);
const whoami = (token: string, ms: number) => asCall(null, "?api=whoami&token=" + encodeURIComponent(token) + "&_=" + Date.now(), ms);
// "alive" | "dead" | "unknown" (no answer in time)
async function tokenState(token: string | null, ms: number): Promise<string> {
  if (!token) return "dead";
  const j = await whoami(token, ms);
  return !j || !j.ok ? "unknown" : j.user ? "alive" : "dead";
}

// ---- What the phone says ----
function lockedMsg(mins: number | null, admin: boolean) {
  if (mins === null) return admin ? "Locked after too many wrong PINs. Unlock it in Admin on a phone that's still signed in, or from the League menu in the sheet."
    : "Locked after too many wrong PINs. Ask Ty to unlock you.";
  return "Too many wrong PINs. Try again in " + mins + (mins === 1 ? " minute" : " minutes") + (admin ? "." : ", or ask Ty to unlock you.");
}
function wrong(fails: number, admin: boolean) {
  const left = (5 - fails % 5) % 5;
  if (!left) return { ok: false, code: "locked", error: lockedMsg(fails >= 20 ? null : fails, admin) };
  return { ok: false, code: "wrong", error: "Wrong PIN. " + left + (left === 1 ? " try" : " tries") + " left" + (fails > 15 && !admin ? ", then only Ty can unlock you." : ".") };
}

// The league checks the PIN (this try is already counted) and a right one is remembered here.
async function asLogin(name: string, pin: string, fails: number, admin: boolean) {
  let j = await asPost({ action: "login", name, pin }, 9000);
  if (!j) j = await asPost({ action: "login", name, pin }, 9000);
  if (!j) { await rpc("auth_refund", { p_name: name }); return NET; }
  if (j.ok && j.token) { await rpc("auth_save", { p_name: name, p_pin: pin, p_token: j.token }); return { ...j, via: "as" }; }
  if (j.code === "nopin") { await rpc("auth_forget", { p_name: name, p_nopin: true }); return j; }
  if (j.code === "wrong") return wrong(fails, admin);
  await rpc("auth_refund", { p_name: name });             // the league refused for another reason (not an active player)
  return j;
}

async function login(name: string, pin: string) {
  if (!/^\d{4,10}$/.test(pin)) return { ok: false, error: "The PIN must be 4 digits." };
  const r = await rpc("auth_check", { p_name: name, p_pin: pin });
  if (r.state === "unknown") return { ok: false, error: name + " isn't on the player list yet. Ask Ty." };
  if (r.state === "locked") return { ok: false, code: "locked", error: lockedMsg(r.mins, r.admin) };
  if (r.state === "short") return { ok: false, code: "long", error: "Enter all your digits, then tap OK." };
  if (r.state === "none") return asLogin(name, pin, r.fails, r.admin);
  const st = await tokenState(r.token, 3000);
  if (st === "dead") {                                    // the PIN was reset in the sheet: the saved one is no good any more
    await rpc("auth_forget", { p_name: name, p_nopin: false });
    let fails = r.fails;
    if (r.state === "ok") fails = (await rpc("auth_check", { p_name: name, p_pin: pin })).fails;   // not counted yet
    return asLogin(name, pin, fails, r.admin);
  }
  if (r.state === "wrong") return wrong(r.fails, r.admin);
  // Apps Script is slow: sign in now, finish the check in the background. A dead one is forgotten, so the next sign-in asks the league.
  // @ts-ignore EdgeRuntime is provided by Supabase
  if (st === "unknown") EdgeRuntime.waitUntil((async () => { if (await tokenState(r.token, 25000) === "dead") await rpc("auth_forget", { p_name: name, p_nopin: false }); })());
  return { ok: true, token: r.token, name: r.name, admin: !!r.admin, via: "sb" };
}

// Choosing a first PIN happens in the league sheet (sent once); a copy is kept here when it works.
async function setup(name: string, pin: string) {
  if (!/^\d{4}$/.test(pin)) return { ok: false, error: "The PIN must be 4 digits." };
  const j = await asPost({ action: "setup", name, pin }, 15000);
  if (!j) return NET;
  if (j.ok && j.token) await rpc("auth_save", { p_name: name, p_pin: pin, p_token: j.token });
  return j;
}

// ---- Ty only ----
async function adminName(token: string): Promise<string | null> {
  if (!token) return null;
  const n = await rpc("auth_token_admin", { p_token: token });
  if (n) return String(n);
  const j = await whoami(token, 8000);                    // signed in the old way
  return j && j.ok && j.user && j.user.admin ? String(j.user.name) : null;
}
// Ty's own PIN: the current one (a wrong one counts like any other), then the new one.
async function changePin(name: string, token: string, pin: string, next: string) {
  if (!/^\d{6,10}$/.test(next)) return { ok: false, error: "The new PIN needs 6 to 10 digits." };
  if (/^(\d)\1+$/.test(next) || "01234567890".includes(next) || "09876543210".includes(next)) return { ok: false, error: "That one is too easy to guess. Pick another." };
  if (next === pin) return { ok: false, error: "That's the PIN you have now. Pick another." };
  if (!/^\d{4,10}$/.test(pin)) return { ok: false, error: "Enter the PIN you have now." };
  const r = await rpc("auth_check", { p_name: name, p_pin: pin });
  if (r.state === "locked") return { ok: false, code: "locked", error: lockedMsg(r.mins, true) };
  if (r.state === "short") return { ok: false, error: "Enter all the digits of the PIN you have now." };
  if (r.state === "wrong") return wrong(r.fails, true);
  const send = () => asPost({ action: "changepin", name, pin, next }, 12000);
  const j = (await send()) ?? (await send());             // sending it twice is safe
  if (!j) {                                               // it may or may not have gone through: let the league decide at the next sign-in
    if (r.state === "none") await rpc("auth_refund", { p_name: name });
    await rpc("auth_forget", { p_name: name, p_nopin: false });
    return { ok: false, code: "net", error: "The league didn't answer, so I can't tell if it changed. Try again. If your old PIN is refused, the new one is on." };
  }
  if (!j.ok) return j.code === "wrong" && r.state === "none" ? wrong(r.fails, true) : j;
  await rpc("auth_save", { p_name: name, p_pin: next, p_token: r.token || token });
  return { ok: true };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const route = new URL(req.url).pathname.split("/").pop();
  try {
    if (route === "players") return out({ ok: true, players: await rpc("auth_players") });
    if (req.method !== "POST") return out({ ok: false, error: "POST only" }, 405);
    let b: any = {};
    try { b = JSON.parse(await req.text()) ?? {}; } catch { return out({ ok: false, error: "Bad JSON" }, 400); }
    const name = String(b.name ?? ""), pin = String(b.pin ?? "");
    if (route === "login") return out(await login(name, pin));
    if (route === "setup") return out(await setup(name, pin));
    if (route === "locks" || route === "unlock" || route === "changepin") {
      const sheet = route === "unlock" && !!KEY && req.headers.get("x-agent-key") === KEY;   // the League menu in the sheet
      const who = sheet ? "sheet" : await adminName(String(b.token ?? ""));
      if (!who) return out({ ok: false, code: "auth", error: "Only Ty can do this. Sign in again if you're Ty." });
      if (route === "changepin") return out(await changePin(who, String(b.token), pin, String(b.next ?? "")));
      if (route === "unlock" && !(await rpc("auth_unlock", { p_name: name })) && !sheet) return out({ ok: false, error: name + " isn't on the sign-in list." });
      return out({ ok: true, locks: await rpc("auth_locks"), long: sheet ? null : await rpc("auth_long", { p_name: who }) });
    }
    return out({ ok: false, error: "Unknown route" }, 404);
  } catch (e) {
    console.error(route, String(e));                      // never the PIN
    return out(NET);
  }
});
