// Table-booking advance through Razorpay. The amount is fixed by the database, never taken from the browser.
//   start    checks the switch, rate limits and Turnstile, holds the table and creates a Razorpay order
//   verify   checks the signature against the order in our database, then asks Razorpay what was really paid
//   release  frees an unpaid hold: needs that booking's own token, and only if Razorpay has no payment for it
//   cron     every 5 minutes: checks unpaid holds and refunds with Razorpay (needs the key kept in the database)
//   webhook  Razorpay's own message; signed, and processed once however often it arrives
// Every payment is recorded by one database function (apply_payment), so repeats cannot do harm.
// Secrets (Supabase → Edge Functions → Secrets): RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET,
// TURNSTILE_SECRET_KEY
import { clientIp, Deps, GATE, guestMessage, humanCheck, readBody, replier } from "../_shared/guard.ts";

const SORRY = "We could not reach the booking system. Please try again, or message us on WhatsApp.";

async function hmac(secret: string, text: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(text));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function same(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
const hex = (bytes: Uint8Array) => [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
const randomToken = () => hex(crypto.getRandomValues(new Uint8Array(32)));
const sha256 = async (text: string) => hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))));
const ID = /^[a-z]+_[A-Za-z0-9]{1,40}$/;

type Payment = { id: string; order_id: string; status: string; amount: number; currency: string };
type Hold = { id: string; order: string | null; pending: boolean; age_minutes: number; hold_minutes: number };

export const createHandler = (deps: Deps) => async (req: Request) => {
  const reply = replier(req);
  if (req.method === "OPTIONS") return reply.preflight();
  if (req.method !== "POST") return reply.json({ error: "Not allowed" }, 405);
  /* secrets are case-sensitive: accept the capitalisation they were saved with */
  const env = (...names: string[]) => names.map((n) => deps.env(n)).find(Boolean);
  const keyId = env("RAZORPAY_KEY_ID", "Razorpay_KEY_ID");
  const keySecret = env("RAZORPAY_KEY_SECRET", "Razorpay_key_secret");

  const call = async <T>(fn: string, args: Record<string, unknown>) => {
    const r = await deps.rpc(fn, args);
    if (r.error) throw new Error(`${fn}: ${r.error.message}`);
    return r.data as T;
  };
  const razorpay = async <T>(path: string, init?: RequestInit) => {
    const res = await deps.fetch("https://api.razorpay.com/v1/" + path, {
      ...init,
      headers: { Authorization: "Basic " + btoa(`${keyId}:${keySecret}`), "Content-Type": "application/json" },
    });
    if (!res.ok) throw new Error(`Razorpay ${path} failed: ${res.status} ${await res.text()}`);
    return await res.json() as T;
  };
  const record = (p: Payment) => call<string>("apply_payment", { p_order: p.order_id, p_payment: p.id, p_amount: p.amount, p_currency: p.currency });
  /* asks Razorpay about an order, records a captured payment, and says whether the hold may be let go */
  const settle = async (order: string) => {
    const { items } = await razorpay<{ items: Payment[] }>(`orders/${order}/payments`);
    const captured = items.filter((p) => p.status === "captured");
    for (const p of captured) await record(p);
    return { paid: captured.length > 0, busy: items.some((p) => p.status === "created" || p.status === "authorized") };
  };

  try {
    const raw = await readBody(req, 100000);

    const signature = req.headers.get("x-razorpay-signature");
    if (signature) {
      const secret = env("RAZORPAY_WEBHOOK_SECRET", "Razorpay_webhook_secret");
      if (!secret || !same(await hmac(secret, raw), signature)) return reply.json({ error: "Bad signature" }, 401);
      const event = JSON.parse(raw);
      const id = req.headers.get("x-razorpay-event-id") || "body-" + await sha256(raw);
      /* a database failure throws: Razorpay gets a 500 and sends the event again */
      const result = await call<string>("process_webhook", { p_event_id: id, p_event: String(event.event), p_data: event.payload ?? {} });
      return reply.json({ ok: true, result });
    }

    const body = JSON.parse(raw);
    const ready = Boolean(keyId && keySecret && env("TURNSTILE_SECRET_KEY"));

    if (body.action === "mode") {
      const { data, error } = await deps.rpc("booking_open", {});
      return reply.json({ ready: ready && !error, live: Boolean(keyId?.startsWith("rzp_live_")), open: data === true });
    }

    if (!keyId || !keySecret) return reply.json({ error: "Online booking is not available right now. Please call us." }, 503);

    if (body.action === "cron") {
      if (!(await call<boolean>("cron_check", { p_key: req.headers.get("x-cron-key") ?? "" }))) return reply.json({ error: "Not allowed" }, 401);
      let checked = 0, expired = 0, failed = 0;
      for (const h of await call<Hold[]>("holds_to_check", { p_limit: 20 })) {
        try {
          const state = h.order ? await settle(h.order) : { paid: false, busy: false };
          checked++;
          /* a payment still "in progress" keeps its table for up to four hold periods; a later success is still recorded */
          const due = h.pending && !state.paid && h.age_minutes >= h.hold_minutes && (!state.busy || h.age_minutes >= 4 * h.hold_minutes);
          if (due && await call<boolean>("expire_hold", { p_booking: h.id })) expired++;
        } catch (e) { console.error(e); failed++; }     // cannot ask Razorpay: keep the hold and try again later
      }
      for (const payment of await call<string[]>("refunds_to_check", { p_limit: 10 })) {
        try {
          const { items } = await razorpay<{ items: { id: string; amount: number; status: string }[] }>(`payments/${payment}/refunds`);
          for (const r of items) await call("apply_refund", { p_refund: r.id, p_payment: payment, p_amount: r.amount, p_status: r.status });
        } catch (e) { console.error(e); failed++; }
      }
      return reply.json({ ok: true, checked, expired, failed });
    }

    if (body.action === "release") {
      const order = String(body.order_id || ""), token = String(body.token || "");
      if (!ID.test(order) || !(await call<boolean>("release_allowed", { p_order: order, p_token: token }))) return reply.json({ ok: true });
      try {
        const state = await settle(order);
        if (!state.paid && !state.busy) await call("release_hold", { p_order: order, p_token: token });
      } catch (e) { console.error(e); }                 // unsure: keep the hold, the scheduled check decides
      return reply.json({ ok: true });
    }

    if (body.action === "verify") {
      const order = String(body.order_id || ""), payment = String(body.payment_id || "");
      const known = ID.test(order) ? await call<{ order: string; amount: number } | null>("order_info", { p_order: order }) : null;
      /* the signature is checked over the order id held in OUR database */
      if (!known || !ID.test(payment) || !same(await hmac(keySecret, `${known.order}|${payment}`), String(body.signature || ""))) {
        return reply.json({ error: "We could not verify the payment." }, 400);
      }
      const p = await razorpay<Payment>(`payments/${payment}`);
      if (p.order_id !== known.order || p.amount !== known.amount || p.currency !== "INR") {
        console.error("Payment does not match the booking", payment, known.order);
        return reply.json({ error: "We could not verify the payment." }, 400);
      }
      if (p.status !== "captured") return reply.json({ error: "Your payment is still being processed." }, 409);
      const result = await record(p);
      if (result === "refund_needed") return reply.json({ error: "That table is no longer free. We will refund your advance." }, 409);
      if (result !== "paid" && result !== "already" && result !== "restored") return reply.json({ error: "We could not verify the payment." }, 400);
      return reply.json({ ok: true });
    }

    if (body.action === "start") {
      if (!ready) return reply.json({ error: "Online booking is not available right now. Please call us." }, 503);
      const ip = clientIp(req), code = typeof body.test_code === "string" ? body.test_code : null;
      const gate = await deps.rpc("api_gate", { p_scope: "booking", p_ip: ip, p_test_code: code });
      if (gate.error) { console.error(gate.error); return reply.json({ error: SORRY }, 503); }
      if (gate.data !== "ok") { const [status, error] = GATE[String(gate.data)] ?? [503, SORRY]; return reply.json({ error }, status); }
      if (!(await humanCheck(deps, body.turnstile, "booking", ip))) {
        return reply.json({ error: "Please complete the security check and try again." }, 403);
      }
      if ((await deps.rpc("api_quota", { p_scope: "booking" })).data !== true) { const [status, error] = GATE.limited; return reply.json({ error }, status); }
      const token = randomToken();
      const held = await deps.rpc("book_hold", { p_ip: ip, p_test_code: code, p_release_token: token, p_booking: body.booking ?? {} });
      if (held.error) return reply.json({ error: guestMessage(held.error, SORRY) }, 400);
      const { id, amount } = held.data as { id: string; amount: number };
      try {
        const order = await razorpay<{ id: string }>("orders", {
          method: "POST",
          body: JSON.stringify({ amount, currency: "INR", receipt: id, payment_capture: 1, notes: { booking_id: id } }),
        });
        await call("attach_order", { p_booking: id, p_order: order.id });
        return reply.json({ order_id: order.id, key_id: keyId, amount, release_token: token });
      } catch (e) {
        console.error(e);
        await deps.rpc("cancel_hold", { p_booking: id });
        return reply.json({ error: "We could not start the payment. Please try again." }, 502);
      }
    }

    return reply.json({ error: "Unknown request" }, 400);
  } catch (e) {
    console.error(e);
    return reply.json({ error: "Something went wrong. Please try again." }, 500);
  }
};
