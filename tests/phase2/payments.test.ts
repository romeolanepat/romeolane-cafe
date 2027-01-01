// Payment safety: signatures, amounts, webhooks, expiry, late payments, refunds and who may change payment fields.
import { admin, as, assert, call, count, day, failDatabase, guest, pay, Pay, reset, rpc, rz, sign, start, test } from "../helpers.ts";

let n = 0;
const book = async (over: Record<string, unknown> = {}) => (await start({ booking: guest(over) }, "20.0.0." + (++n))).body as { order_id: string; amount: number; release_token: string };
const paidAtRazorpay = (order: string, amount: number, over: Partial<Pay> = {}) => {
  const p: Pay = { id: "pay_" + (++n), order_id: order, status: "captured", amount, currency: "INR", ...over };
  rz.payments.set(p.id, p); return p;
};
const row = async (order: string) => (await admin`select * from public.bookings where razorpay_order_id = ${order}`)[0];
const verify = async (order: string, payment: string, signOrder = order) =>
  call(pay, { action: "verify", order_id: order, payment_id: payment, signature: await sign("s", `${signOrder}|${payment}`) });
const webhook = async (event: string, payload: unknown, id: string, secret = "w") => {
  const raw = JSON.stringify({ event, payload });
  const res = await pay(new Request("http://x", { method: "POST", body: raw, headers: { "x-razorpay-signature": await sign(secret, raw), "x-razorpay-event-id": id } }));
  return { status: res.status, body: await res.json() };
};
const captured = (p: Pay, id = "evt_" + (++n)) => webhook("payment.captured", { payment: { entity: p } }, id);
const cron = async () => {
  const [k] = await admin`select cron_key from private.app_config`;
  await admin`update public.bookings set reconciled_at = null`;
  return call(pay, { action: "cron" }, "1.1.1.1", "", { "x-cron-key": k.cron_key });
};
const age = (order: string, minutes: number) => admin`update public.bookings set created_at = now() - make_interval(mins => ${minutes}) where razorpay_order_id = ${order}`;
const alerts = async () => (await admin`select kind from public.payment_alerts order by id`).map((a) => a.kind).join();

test("verify accepts only a captured payment of the right amount, currency and order", async () => {
  await reset();
  const a = await book(), b = await book();
  const good = paidAtRazorpay(a.order_id, a.amount);
  assert((await verify(a.order_id, good.id, "order_other")).status === 400, "signature for another order");
  assert((await verify(b.order_id, good.id)).status === 400, "another booking's payment");
  for (const [what, over] of [["wrong amount", { amount: 100 }], ["wrong currency", { currency: "USD" }]] as const) {
    assert((await verify(a.order_id, paidAtRazorpay(a.order_id, a.amount, over).id)).status === 400, what);
  }
  assert((await verify(a.order_id, paidAtRazorpay(a.order_id, a.amount, { status: "authorized" }).id)).status === 409, "not captured yet");
  assert((await row(a.order_id)).payment_status === "unpaid", "marked paid too early");
  assert((await verify(a.order_id, good.id)).status === 200, "good payment");
  const r = await row(a.order_id);
  assert(r.payment_status === "paid" && r.status === "pending", "paid is not the same as confirmed");
});

test("browser closed right after paying: the webhook alone marks it paid", async () => {
  await reset();
  const a = await book();
  assert((await captured(paidAtRazorpay(a.order_id, a.amount))).status === 200, "webhook");
  assert((await row(a.order_id)).payment_status === "paid", "not marked paid");
});

test("browser closed and no webhook: the scheduled check finds the payment", async () => {
  await reset();
  const a = await book();
  paidAtRazorpay(a.order_id, a.amount);
  await age(a.order_id, 60);
  await cron();
  const r = await row(a.order_id);
  assert(r.payment_status === "paid" && r.status === "pending", "lost: " + r.payment_status + " " + r.status);
});

test("the same webhook sent 5 times, also at once, is processed once", async () => {
  await reset();
  const a = await book(), p = paidAtRazorpay(a.order_id, a.amount);
  const res = await Promise.all(Array.from({ length: 5 }, () => captured(p, "evt_same")));
  assert(res.filter((x) => x.body.result === "paid").length === 1, res.map((x) => x.body.result).join());
  assert(res.filter((x) => x.body.result === "duplicate").length === 4, "duplicates");
});

test("processing fails midway: Razorpay is told to retry, and the retry works", async () => {
  await reset();
  const a = await book(), p = paidAtRazorpay(a.order_id, a.amount);
  failDatabase(1);
  assert((await captured(p, "evt_retry")).status === 500, "should ask for a retry");
  assert((await captured(p, "evt_retry")).body.result === "paid", "retry not processed");
});

test("a forged webhook, or one signed with the payment secret, is refused", async () => {
  await reset();
  const a = await book(), p = paidAtRazorpay(a.order_id, a.amount);
  assert((await webhook("payment.captured", { payment: { entity: p } }, "evt_f", "s")).status === 401, "wrong secret accepted");
  assert((await row(a.order_id)).payment_status === "unpaid", "marked paid");
});

test("out-of-order and repeated events never undo a paid status", async () => {
  await reset();
  const a = await book(), p = paidAtRazorpay(a.order_id, a.amount);
  await captured(p);
  await webhook("payment.failed", { payment: { entity: { ...p, status: "failed" } } }, "evt_late_fail");
  await webhook("order.paid", { payment: { entity: p } }, "evt_order_paid");
  await call(pay, { action: "release", order_id: a.order_id, token: a.release_token });
  await age(a.order_id, 60); await cron();
  const r = await row(a.order_id);
  assert(r.payment_status === "paid" && r.status === "pending", "undone: " + r.payment_status + " " + r.status);
});

test("release asks Razorpay first: processing or paid holds are kept", async () => {
  await reset();
  const a = await book(), b = await book(), c = await book();
  paidAtRazorpay(a.order_id, a.amount, { status: "authorized" });
  paidAtRazorpay(b.order_id, b.amount);
  for (const x of [a, b, c]) await call(pay, { action: "release", order_id: x.order_id, token: x.release_token });
  assert((await row(a.order_id)).status === "pending", "processing payment cancelled");
  const rb = await row(b.order_id);
  assert(rb.status === "pending" && rb.payment_status === "paid", "paid one cancelled");
  assert((await row(c.order_id)).status === "cancelled", "empty hold not released");
});

test("expiry: Razorpay unreachable keeps the hold; confirmed bookings are never cancelled", async () => {
  await reset();
  const a = await book(), b = await book();
  await admin`update public.bookings set status = 'confirmed' where razorpay_order_id = ${a.order_id}`;
  await age(a.order_id, 90); await age(b.order_id, 90);
  rz.up = false; await cron();
  assert((await row(b.order_id)).status === "pending", "cancelled without asking Razorpay");
  rz.up = true; await cron();
  assert((await row(b.order_id)).status === "cancelled", "stale hold kept");
  assert((await row(a.order_id)).status === "confirmed", "confirmed booking cancelled by clean-up");
});

test("payment after expiry: restored if there is room, otherwise flagged for refund", async () => {
  await reset();
  await admin`insert into public.booking_caps values (${day(30)}, 4)`;
  const a = await book({ date: day(30), party: 4 });
  await age(a.order_id, 60); await cron();
  assert((await row(a.order_id)).status === "cancelled", "not expired");
  await captured(paidAtRazorpay(a.order_id, a.amount));
  assert((await row(a.order_id)).status === "pending", "not restored");

  await admin`delete from public.bookings`;
  const b = await book({ date: day(30), party: 4 });
  await age(b.order_id, 60); await cron();
  await book({ date: day(30), party: 4 });                          // someone else takes the places
  const late = await verify(b.order_id, paidAtRazorpay(b.order_id, b.amount).id);
  assert(late.status === 409, "guest should be told");
  const r = await row(b.order_id);
  assert(r.status === "cancelled" && r.payment_status === "paid" && r.refund_needed, "not flagged");
  assert((await alerts()).includes("refund_needed"), "no alert");
  const [total] = await admin`select sum(party_size) g from public.bookings where status <> 'cancelled' and booking_date = ${day(30)}`;
  assert(Number(total.g) <= 4, "overbooked");
  await admin`delete from public.booking_caps`;
});

test("staff cancelled it: a late payment is flagged, not restored", async () => {
  await reset();
  const a = await book();
  const staff = as("authenticated", "00000000-0000-0000-0000-000000000001");
  const id = (await row(a.order_id)).id;
  await staff`select public.staff_set_booking_status(${id}, 'cancelled')`;
  await captured(paidAtRazorpay(a.order_id, a.amount));
  const r = await row(a.order_id);
  assert(r.status === "cancelled" && r.refund_needed, "restored or unflagged");
  await staff.end();
});

test("money without a booking, a wrong amount and a second payment are never silent", async () => {
  await reset();
  const a = await book();
  await captured({ id: "pay_x1", order_id: "order_nobody", status: "captured", amount: 99900, currency: "INR" });
  await captured(paidAtRazorpay(a.order_id, 100));
  await captured(paidAtRazorpay(a.order_id, a.amount));
  await captured(paidAtRazorpay(a.order_id, a.amount));
  assert(await alerts() === "unknown_order,mismatch,duplicate_payment", await alerts());
});

test("refunds are recorded, only move forward, and stay separate from paid", async () => {
  await reset();
  const a = await book(), p = paidAtRazorpay(a.order_id, a.amount);
  await captured(p);
  const refund = (event: string, status: string, id: string) => webhook(event, { refund: { entity: { id: "rfnd_1", payment_id: p.id, amount: a.amount, status } } }, id);
  await refund("refund.processed", "processed", "evt_r1");
  await refund("refund.created", "pending", "evt_r2");
  const r = await row(a.order_id);
  assert(r.refund_status === "processed" && r.refunded_paise === a.amount && r.payment_status === "paid", `${r.refund_status} ${r.refunded_paise}`);
});

test("only the server can record payments; staff and owner sessions cannot edit bookings", async () => {
  await reset();
  await book();
  for (const uid of ["00000000-0000-0000-0000-000000000001", "00000000-0000-0000-0000-000000000002"]) {
    const s = as("authenticated", uid);
    for (const q of ["update public.bookings set payment_status = 'paid'", "update public.bookings set advance_paise = 1",
      "delete from public.bookings", "select public.apply_payment('a','b',1,'INR')", "select public.process_webhook('e','payment.captured','{}')",
      "update public.payment_alerts set resolved_at = now()", "select public.expire_hold(gen_random_uuid())"]) {
      assert(await s.unsafe(q).then(() => false, (e) => e.code === "42501"), `${uid.slice(-1)} was allowed: ${q}`);
    }
    await s.end();
  }
  const anon = as("anon");
  for (const q of ["select public.apply_payment('a','b',1,'INR')", "select public.cron_check('x')", "select * from public.payment_alerts",
    "select public.staff_resolve_alert(1)"]) {
    assert(await anon.unsafe(q).then(() => false, (e) => e.code === "42501"), "anon was allowed: " + q);
  }
  await anon.end();
  assert((await call(pay, { action: "cron" }, "1.1.1.1", "", { "x-cron-key": "guess" })).status === 401, "cron with a guessed key");
  assert(await count() === 1 && !(await rpc("order_info", { p_order: "order_none" })).data, "sanity");
});
