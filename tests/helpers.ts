// Shared by the server tests: a local database, stand-ins for Cloudflare and Razorpay, and the real handlers.
import postgres from "npm:postgres@3";
import { createHandler as payments } from "../supabase/functions/payments/handler.ts";
import { createHandler as enquiry } from "../supabase/functions/enquiry/handler.ts";

const URL_ = Deno.env.get("TEST_DB")!;
export const admin = postgres(URL_, { max: 4, onnotice: () => {} });
const service = postgres(URL_, { max: 12, onnotice: () => {}, connection: { role: "service_role" } });
export const as = (role: string, uid = "") => postgres(URL_, { max: 1, onnotice: () => {}, connection: { role, "request.uid": uid } });

export const assert = (ok: unknown, what: string) => { if (!ok) throw new Error("FAILED: " + what); };
const ORDER: Record<string, string[]> = {
  api_gate: ["p_scope", "p_ip", "p_test_code"], api_quota: ["p_scope"], booking_open: [], book_hold: ["p_ip", "p_test_code", "p_release_token", "p_booking"],
  attach_order: ["p_booking", "p_order"], cancel_hold: ["p_booking"], release_hold: ["p_order", "p_token"], submit_enquiry: ["p_test_code", "p_enquiry"],
  apply_payment: ["p_order", "p_payment", "p_amount", "p_currency"], apply_refund: ["p_refund", "p_payment", "p_amount", "p_status"],
  process_webhook: ["p_event_id", "p_event", "p_data"], order_info: ["p_order"], release_allowed: ["p_order", "p_token"],
  holds_to_check: ["p_limit"], expire_hold: ["p_booking"], cron_check: ["p_key"], refunds_to_check: ["p_limit"],
};
export let dbFails = 0;
export const failDatabase = (times: number) => { dbFails = times; };
export const rpc = async (fn: string, args: Record<string, unknown>) => {
  if (dbFails > 0 && fn === "process_webhook") { dbFails--; return { data: null, error: { message: "database is down" } }; }
  const names = ORDER[fn], values = names.map((n) => args[n] as never);
  try {
    const rows = await service.unsafe(`select public.${fn}(${names.map((n, i) => `${n} => $${i + 1}`).join(", ")}) as r`, values);
    return { data: rows[0].r, error: null };
  } catch (e) { const x = e as { code?: string; message: string }; return { data: null, error: { code: x.code, message: x.message } }; }
};

/* ---------- stand-in Razorpay and Turnstile ---------- */
export type Pay = { id: string; order_id: string; status: string; amount: number; currency: string };
export const rz = { up: true, orders: 0, lastAmount: 0, payments: new Map<string, Pay>(), refunds: new Map<string, { id: string; amount: number; status: string }[]>() };
const used = new Set<string>();
export const fakeFetch = (async (input: string | URL | Request, init?: RequestInit) => {
  const url = String(input);
  if (url.includes("siteverify")) {
    const t = new URLSearchParams(init!.body as URLSearchParams).get("response")!;   // ok|action|host|serial
    const [ok, action, hostname] = t.split("|");
    const reused = used.has(t); used.add(t);
    return Response.json({ success: ok === "ok" && !reused, action, hostname });
  }
  if (!rz.up) throw new Error("connection refused");
  const path = url.split("/v1/")[1];
  if (path === "orders") { rz.lastAmount = JSON.parse(init!.body as string).amount; return Response.json({ id: "order_" + (++rz.orders) }); }
  let m = path.match(/^orders\/(\w+)\/payments$/);
  if (m) return Response.json({ items: [...rz.payments.values()].filter((p) => p.order_id === m![1]) });
  m = path.match(/^payments\/(\w+)\/refunds$/);
  if (m) return Response.json({ items: rz.refunds.get(m[1]) ?? [] });
  m = path.match(/^payments\/(\w+)$/);
  if (m) return rz.payments.has(m[1]) ? Response.json(rz.payments.get(m[1])) : new Response("{}", { status: 404 });
  return new Response("{}", { status: 404 });
}) as typeof fetch;

export let env: Record<string, string> = {};
export const fullEnv = () => ({ RAZORPAY_KEY_ID: "rzp_test_x", RAZORPAY_KEY_SECRET: "s", RAZORPAY_WEBHOOK_SECRET: "w", TURNSTILE_SECRET_KEY: "t" });
export const setEnv = (e: Record<string, string>) => { env = e; };
const deps = { env: (n: string) => env[n], rpc, fetch: fakeFetch };
export const pay = payments(deps), enq = enquiry(deps);

export async function sign(secret: string, text: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return [...new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(text)))].map((b) => b.toString(16).padStart(2, "0")).join("");
}
let serial = 0;
export const next = () => ++serial;
export const human = (action = "booking", host = "www.romeolanepatna.in") => `ok|${action}|${host}|${next()}`;
export const day = (n: number) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
export const guest = (over: Record<string, unknown> = {}) => ({ name: "Test", phone: "98" + String(10000000 + next()), email: "a@b.co", date: day(10), time: "18:00", party: 2, floor: "No preference", ...over });
export const call = async (h: (r: Request) => Promise<Response>, body: unknown, ip = "1.1.1.1", origin = "https://www.romeolanepatna.in", headers: Record<string, string> = {}) => {
  const res = await h(new Request("http://x", { method: "POST", headers: { "cf-connecting-ip": ip, origin, ...headers }, body: JSON.stringify(body) }));
  return { status: res.status, body: await res.json(), cors: res.headers.get("access-control-allow-origin") };
};
export const start = (over: Record<string, unknown> = {}, ip?: string) => call(pay, { action: "start", turnstile: human(), booking: guest(), ...over }, ip);
export const count = async () => Number((await admin`select count(*) from public.bookings`)[0].count);
export const reset = async (open = true) => {
  env = fullEnv(); rz.up = true; rz.payments.clear(); rz.refunds.clear(); dbFails = 0;
  await admin`delete from public.bookings`; await admin`delete from public.enquiries`; await admin`delete from private.rate_counters`;
  await admin`delete from public.payment_alerts`; await admin`delete from private.webhook_events`; await admin`delete from private.refunds`;
  await admin`update private.app_config set bookings_open = ${open}, test_code_hash = null`;
};
export const test = (name: string, fn: () => Promise<void>) => Deno.test({ name, sanitizeOps: false, sanitizeResources: false, fn });
