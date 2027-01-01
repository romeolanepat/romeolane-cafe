// Attacks on the booking API, run against a local PostgreSQL copy through the real Edge Function handlers.
// Cloudflare and Razorpay are stand-ins. Nothing here touches the live project.
import { admin, as, assert, call, count, day, enq, env, fullEnv, guest, human, next, pay, reset, rpc, rz, setEnv, start, test } from "../helpers.ts";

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
    assert((await start({ turnstile: t }, "3.3.3." + next())).status === 403, what);
  }
  assert(await count() === 1, "extra rows");
});

test("fail closed: missing keys, missing Turnstile secret, or Razorpay down never leave a booking", async () => {
  await reset();
  for (const missing of ["RAZORPAY_KEY_ID", "RAZORPAY_KEY_SECRET", "TURNSTILE_SECRET_KEY"]) {
    const e: Record<string, string> = fullEnv(); delete e[missing]; setEnv(e);
    assert((await start()).status === 503, "booked without " + missing);
    assert((await call(pay, { action: "mode" })).body.ready === false, "mode says ready without " + missing);
  }
  assert(await count() === 0, "row without keys");
  setEnv(fullEnv()); rz.up = false;
  assert((await start()).status === 502, "Razorpay down");
  const [r] = await admin`select count(*) filter (where status <> 'cancelled') live from public.bookings`;
  assert(Number(r.live) === 0, "a live booking remained");
});

test("amount comes from the database, whatever the browser sends", async () => {
  await reset();
  const one = await start({ amount: 100, booking: guest({ party: 1, amount: 1, advance_paise: 1 }) });
  assert(one.body.amount === 50000 && rz.lastAmount === 50000, "1 guest");
  await start({ amount: 100, booking: guest({ party: 4 }) });
  assert(rz.lastAmount === 199900, "4 guests");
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
  const [k] = await admin`select cron_key from private.app_config`;
  await call(pay, { action: "cron" }, "1.1.1.1", "", { "x-cron-key": k.cron_key });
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
  const res = await pay(new Request("http://x", { method: "POST", headers: { "x-razorpay-signature": "abc" }, body: "{}" }));
  assert(res.status === 401, "fake webhook");
  assert((await call(pay, { action: "verify", order_id: "order_1", payment_id: "pay_1", signature: "abc" })).status === 400, "fake signature");
});
