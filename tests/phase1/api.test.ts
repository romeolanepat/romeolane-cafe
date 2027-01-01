// Attacks on the booking API, run against a local PostgreSQL copy through the real Edge Function handlers.
// Cloudflare and Razorpay are stand-ins. Nothing here touches the live project.
import postgres from "npm:postgres@3";
import { createHandler as payments } from "../../supabase/functions/payments/handler.ts";
import { createHandler as enquiry } from "../../supabase/functions/enquiry/handler.ts";

const URL_ = Deno.env.get("TEST_DB")!;
const admin = postgres(URL_, { max: 4, onnotice: () => {} });
const service = postgres(URL_, { max: 12, onnotice: () => {}, connection: { role: "service_role" } });
const as = (role: string) => postgres(URL_, { max: 1, onnotice: () => {}, connection: { role } });

const assert = (ok: unknown, what: string) => { if (!ok) throw new Error("FAILED: " + what); };
const ORDER: Record<string, string[]> = {
  api_gate: ["p_scope", "p_ip", "p_test_code"], api_quota: ["p_scope"], booking_open: [], book_hold: ["p_ip", "p_test_code", "p_release_token", "p_booking"],
  attach_order: ["p_booking", "p_order"], cancel_hold: ["p_booking"], release_hold: ["p_order", "p_token"], submit_enquiry: ["p_test_code", "p_enquiry"],
};
const rpc = async (fn: string, args: Record<string, unknown>) => {
  const names = ORDER[fn], values = names.map((n) => args[n] as never);
  try {
    const rows = await service.unsafe(`select public.${fn}(${names.map((n, i) => `${n} => $${i + 1}`).join(", ")}) as r`, values);
    return { data: rows[0].r, error: null };
  } catch (e) { const x = e as { code?: string; message: string }; return { data: null, error: { code: x.code, message: x.message } }; }
};

const used = new Set<string>();
let razorpayUp = true, orders = 0, lastOrderAmount = 0;
const fakeFetch = (async (input: string | URL | Request, init?: RequestInit) => {
  const url = String(input);
  if (url.includes("siteverify")) {
    const t = new URLSearchParams(init!.body as URLSearchParams).get("response")!;   // ok|action|host|serial
    const [ok, action, hostname] = t.split("|");
    const reused = used.has(t); used.add(t);
    return Response.json({ success: ok === "ok" && !reused, action, hostname });
  }
  if (!razorpayUp) throw new Error("connection refused");
  lastOrderAmount = JSON.parse(init!.body as string).amount;
  return Response.json({ id: "order_" + (++orders) });
}) as typeof fetch;

let env: Record<string, string> = {};
const fullEnv = () => ({ RAZORPAY_KEY_ID: "rzp_test_x", RAZORPAY_KEY_SECRET: "s", TURNSTILE_SECRET_KEY: "t" });
const deps = { env: (n: string) => env[n], rpc, fetch: fakeFetch, db: () => { throw new Error("not used"); } };
const pay = payments(deps), enq = enquiry(deps);

let serial = 0;
const human = (action = "booking", host = "www.romeolanepatna.in") => `ok|${action}|${host}|${++serial}`;
const day = (n: number) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const guest = (over: Record<string, unknown> = {}) => ({ name: "Test", phone: "98" + String(10000000 + ++serial), email: "a@b.co", date: day(10), time: "18:00", party: 2, floor: "No preference", ...over });
const call = async (h: (r: Request) => Promise<Response>, body: unknown, ip = "1.1.1.1", origin = "https://www.romeolanepatna.in") => {
  const res = await h(new Request("http://x", { method: "POST", headers: { "cf-connecting-ip": ip, origin }, body: JSON.stringify(body) }));
  return { status: res.status, body: await res.json(), cors: res.headers.get("access-control-allow-origin") };
};
const start = (over: Record<string, unknown> = {}, ip?: string) => call(pay, { action: "start", turnstile: human(), booking: guest(), ...over }, ip);
const count = async () => Number((await admin`select count(*) from public.bookings`)[0].count);
const reset = async (open = true) => {
  env = fullEnv(); razorpayUp = true;
  await admin`delete from public.bookings`; await admin`delete from public.enquiries`; await admin`delete from private.rate_counters`;
  await admin`update private.app_config set bookings_open = ${open}, test_code_hash = null`;
};
const test = (name: string, fn: () => Promise<void>) => Deno.test({ name, sanitizeOps: false, sanitizeResources: false, fn });

test("public key cannot call create_booking, create_enquiry or the new functions, or read private tables", async () => {
  await reset();
  for (const role of ["anon", "authenticated"]) {
    const sql = as(role);
    for (const q of [
      "select public.create_booking('x','9999999999','a@b.co',current_date+3,'18:00',2,'No preference',null,null)",
      "select public.create_enquiry('x','9999999999',null,'Party',5,null,null,null)",
      "select public.api_quota('booking')", "select public.book_hold('1','x',repeat('a',64),'{}')", "select public.api_gate('booking','1',null)",
      "select public.submit_enquiry(null,'{}')", "select public.release_hold('order_1','x')", "select public.attach_order(gen_random_uuid(),'o')",
      "select * from private.app_config", "select private.set_test_code('aaaaaaaaaaaaaaaa')",
    ]) {
      const refused = await sql.unsafe(q).then(() => false, (e) => e.code === "42501");
      assert(refused, `${role} was allowed: ${q}`);
    }
    await sql.end();
  }
  assert(await count() === 0, "a row was created");
});

test("closed site: API refuses; only the right tester code gets through", async () => {
  await reset(false);
  await admin`select private.set_test_code('correct-horse-battery')`;
  assert((await start()).status === 403, "booked while closed");
  assert((await start({ test_code: "wrong-code-here-123" })).status === 403, "wrong code accepted");
  assert((await call(enq, { action: "send", turnstile: human("enquiry"), enquiry: { name: "x", phone: "9999999999", type: "Party", guests: 5 } })).status === 403, "enquiry while closed");
  assert(await count() === 0, "row while closed");
  assert((await start({ test_code: "correct-horse-battery" }, "2.2.2.2")).status === 200, "tester refused");
  assert((await rpc("book_hold", { p_ip: "9", p_test_code: null, p_release_token: "a".repeat(64), p_booking: guest() })).error, "database itself must refuse too");
});

test("Turnstile: missing, fake, reused, wrong form and wrong site are all refused", async () => {
  await reset();
  const once = human();
  assert((await start({ turnstile: once })).status === 200, "good token");
  for (const [what, t] of [["missing", undefined], ["fake", "no|booking|www.romeolanepatna.in"], ["reused", once], ["enquiry token", human("enquiry")], ["other site", human("booking", "evil.example")]] as const) {
    assert((await start({ turnstile: t }, "3.3.3." + ++serial)).status === 403, what);
  }
  assert(await count() === 1, "extra rows");
});

test("fail closed: missing keys, missing Turnstile secret, or Razorpay down never leave a booking", async () => {
  await reset();
  for (const missing of ["RAZORPAY_KEY_ID", "RAZORPAY_KEY_SECRET", "TURNSTILE_SECRET_KEY"]) {
    env = fullEnv(); delete env[missing];
    assert((await start()).status === 503, "booked without " + missing);
    assert((await call(pay, { action: "mode" })).body.ready === false, "mode says ready without " + missing);
  }
  assert(await count() === 0, "row without keys");
  env = fullEnv(); razorpayUp = false;
  assert((await start()).status === 502, "Razorpay down");
  const [r] = await admin`select count(*) filter (where status <> 'cancelled') live from public.bookings`;
  assert(Number(r.live) === 0, "a live booking remained");
});

test("amount comes from the database, whatever the browser sends", async () => {
  await reset();
  const one = await start({ amount: 100, booking: guest({ party: 1, amount: 1, advance_paise: 1 }) });
  assert(one.body.amount === 50000 && lastOrderAmount === 50000, "1 guest");
  await start({ amount: 100, booking: guest({ party: 4 }) });
  assert(lastOrderAmount === 199900, "4 guests");
});

test("release needs that booking's own token and never touches paid or confirmed bookings", async () => {
  await reset();
  const a = (await start({}, "4.4.4.1")).body, b = (await start({}, "4.4.4.2")).body;
  const status = async (o: string) => (await admin`select status from public.bookings where razorpay_order_id = ${o}`)[0].status;
  for (const token of [undefined, "", "wrong", b.release_token]) await call(pay, { action: "release", order_id: a.order_id, token });
  assert(await status(a.order_id) === "pending", "cancelled with a wrong token");
  await admin`update public.bookings set status = 'confirmed' where razorpay_order_id = ${a.order_id}`;
  await call(pay, { action: "release", order_id: a.order_id, token: a.release_token });
  assert(await status(a.order_id) === "confirmed", "confirmed booking cancelled");
  await call(pay, { action: "release", order_id: b.order_id, token: b.release_token });
  assert(await status(b.order_id) === "cancelled", "own unpaid hold not released");
});

test("expiry cancels only pending unpaid holds, never a confirmed booking", async () => {
  await reset();
  const a = (await start({}, "5.5.5.1")).body, b = (await start({}, "5.5.5.2")).body;
  await admin`update public.bookings set created_at = now() - interval '1 hour'`;
  await admin`update public.bookings set status = 'confirmed' where razorpay_order_id = ${a.order_id}`;
  await start({}, "5.5.5.3");
  const rows = await admin`select razorpay_order_id o, status from public.bookings`;
  assert(rows.find((r) => r.o === a.order_id)!.status === "confirmed", "confirmed was cancelled");
  assert(rows.find((r) => r.o === b.order_id)!.status === "cancelled", "stale hold kept");
});

test("one address: at most 2 unpaid holds, and the hourly limit applies", async () => {
  await reset();
  const codes: number[] = [];
  for (let i = 0; i < 10; i++) codes.push((await start({}, "6.6.6.6")).status);
  assert(await count() === 2, "holds per address: " + await count());
  assert(codes.filter((c) => c === 429).length === 2, "hourly limit: " + codes.join());
});

test("many addresses at once cannot take more than the held-guest limit for a date, nor beat the rate counter", async () => {
  await reset();
  await admin`update private.app_config set all_per_hour = 30`;
  const res = await Promise.all(Array.from({ length: 40 }, (_, i) => start({ booking: guest({ party: 12 }) }, "7.7.7." + i)));
  const [r] = await admin`select coalesce(sum(party_size),0) g from public.bookings where status <> 'cancelled'`;
  assert(Number(r.g) <= 36, "held guests " + r.g);
  assert(res.filter((x) => x.status === 429).length === 10, "global limit not exact: " + res.filter((x) => x.status === 429).length);
  await admin`update private.app_config set all_per_hour = 60`;
});

test("requests that fail Turnstile cannot use up the site-wide limit", async () => {
  await reset();
  for (let i = 0; i < 70; i++) await start({ turnstile: "no|booking|www.romeolanepatna.in" }, "11.0.0." + i);
  assert((await start({}, "12.0.0.1")).status === 200, "real guest was blocked by bots");
});

test("simultaneous requests cannot overbook the last places", async () => {
  await reset();
  await admin`insert into public.booking_caps values (${day(20)}, 10) on conflict (day) do update set max_bookings = 10`;
  await Promise.all(Array.from({ length: 12 }, (_, i) => start({ booking: guest({ date: day(20), party: 4 }) }, "8.8.8." + i)));
  const [r] = await admin`select sum(party_size) g from public.bookings where status <> 'cancelled' and booking_date = ${day(20)}`;
  assert(Number(r.g) === 8, "guests " + r.g);
  await admin`delete from public.booking_caps`;
});

test("phone limit cannot be dodged with spaces or +91", async () => {
  await reset();
  const results = [];
  for (const [i, phone] of ["9812345678", "98123 45678", "+919812345678", "98-123-45678"].entries()) {
    const r = await start({ booking: guest({ phone }) }, "9.9.9." + i);
    results.push(r.status);
    await admin`update public.bookings set payment_status = 'paid'`;
  }
  assert(results.join() === "200,200,200,400", results.join());
});

test("enquiries: limit holds under simultaneous sends, and database errors are not shown to visitors", async () => {
  await reset();
  await Promise.all(Array.from({ length: 8 }, (_, i) => call(enq, { action: "send", turnstile: human("enquiry"), enquiry: { name: "x", phone: "9999999999", type: "Party", guests: 5 } }, "10.0.0." + i)));
  assert(Number((await admin`select count(*) from public.enquiries`)[0].count) === 3, "enquiry limit");
  const bad = await call(enq, { action: "send", turnstile: human("enquiry"), enquiry: { name: "x", phone: "9888888888", type: "Party", guests: "abc" } }, "10.0.1.1");
  assert(!/integer|syntax/i.test(bad.body.error), "raw database error shown: " + bad.body.error);
});

test("CORS allows only the real domains", async () => {
  await reset();
  assert((await call(pay, { action: "mode" })).cors === "https://www.romeolanepatna.in", "own domain");
  assert((await call(pay, { action: "mode" }, "1.1.1.1", "https://evil.example")).cors === null, "foreign origin");
});

test("fake webhook and fake payment signature are refused", async () => {
  await reset();
  env.RAZORPAY_WEBHOOK_SECRET = "w";
  const res = await pay(new Request("http://x", { method: "POST", headers: { "x-razorpay-signature": "abc" }, body: "{}" }));
  assert(res.status === 401, "fake webhook");
  assert((await call(pay, { action: "verify", order_id: "order_1", payment_id: "pay_1", signature: "abc" })).status === 400, "fake signature");
});
