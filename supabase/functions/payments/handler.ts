// Table-booking advance through Razorpay. The amount is fixed by the database, never taken from the browser.
//   start    checks the switch, rate limits and Turnstile, holds the table and creates a Razorpay order
//   verify   checks Razorpay's signature and marks the booking paid (the team then confirms it)
//   release  frees an unpaid hold; needs that booking's own token
//   webhook  Razorpay calls this too, so a payment counts even if the guest's browser closes
// Without payment keys or the Turnstile secret, no booking is made.
// Secrets (Supabase → Edge Functions → Secrets): RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET,
// TURNSTILE_SECRET_KEY
import { clientIp, Deps, GATE, guestMessage, humanCheck, readBody, replier } from "../_shared/guard.ts";

// deno-lint-ignore no-explicit-any
type Db = any;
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

/* a paid booking is restored even if its hold had already run out */
async function markPaid(sb: Db, orderId: string, paymentId: string, amount?: number) {
  const { data: b, error } = await sb.from("bookings").select("id,status,payment_status,advance_paise").eq("razorpay_order_id", orderId).maybeSingle();
  if (error) throw error;
  if (!b) return false;
  if (amount !== undefined && amount !== b.advance_paise) return false;
  if (b.payment_status === "paid") return true;
  const { error: e2 } = await sb.from("bookings").update({
    payment_status: "paid", razorpay_payment_id: paymentId, paid_at: new Date().toISOString(),
    status: b.status === "cancelled" ? "pending" : b.status,
  }).eq("id", b.id);
  if (e2) throw e2;
  return true;
}

const randomToken = () => [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, "0")).join("");

export const createHandler = (deps: Deps & { db: () => Db }) => async (req: Request) => {
  const reply = replier(req);
  if (req.method === "OPTIONS") return reply.preflight();
  if (req.method !== "POST") return reply.json({ error: "Not allowed" }, 405);
  /* secrets are case-sensitive: accept the capitalisation they were saved with */
  const env = (...names: string[]) => names.map((n) => deps.env(n)).find(Boolean);
  try {
    const raw = await readBody(req);

    const signature = req.headers.get("x-razorpay-signature");
    if (signature) {
      const secret = env("RAZORPAY_WEBHOOK_SECRET", "Razorpay_webhook_secret");
      if (!secret || !same(await hmac(secret, raw), signature)) return reply.json({ error: "Bad signature" }, 401);
      const event = JSON.parse(raw);
      const pay = event?.payload?.payment?.entity;
      if ((event.event === "payment.captured" || event.event === "order.paid") && pay?.order_id) {
        await markPaid(deps.db(), pay.order_id, pay.id, pay.amount);
      }
      return reply.json({ ok: true });
    }

    const keyId = env("RAZORPAY_KEY_ID", "Razorpay_KEY_ID");
    const keySecret = env("RAZORPAY_KEY_SECRET", "Razorpay_key_secret");
    const ready = Boolean(keyId && keySecret && env("TURNSTILE_SECRET_KEY"));
    const body = JSON.parse(raw);
    if (body.action === "mode") {
      const { data, error } = await deps.rpc("booking_open", {});
      return reply.json({ ready: ready && !error, live: Boolean(keyId?.startsWith("rzp_live_")), open: data === true });
    }

    if (body.action === "release") {
      await deps.rpc("release_hold", { p_order: String(body.order_id || ""), p_token: String(body.token || "") });
      return reply.json({ ok: true });
    }

    if (!keyId || !keySecret) return reply.json({ error: "Online booking is not available right now. Please call us." }, 503);

    if (body.action === "verify") {
      const { order_id, payment_id, signature: sig } = body;
      if (!order_id || !payment_id || !sig || !same(await hmac(keySecret, `${order_id}|${payment_id}`), String(sig))) {
        return reply.json({ error: "We could not verify the payment." }, 400);
      }
      if (!(await markPaid(deps.db(), String(order_id), String(payment_id)))) return reply.json({ error: "Booking not found." }, 404);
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
        const res = await deps.fetch("https://api.razorpay.com/v1/orders", {
          method: "POST",
          headers: { Authorization: "Basic " + btoa(`${keyId}:${keySecret}`), "Content-Type": "application/json" },
          body: JSON.stringify({ amount, currency: "INR", receipt: id, payment_capture: 1, notes: { booking_id: id } }),
        });
        if (!res.ok) throw new Error(`Razorpay order failed: ${res.status} ${await res.text()}`);
        const order = await res.json();
        const attached = await deps.rpc("attach_order", { p_booking: id, p_order: order.id });
        if (attached.error) throw new Error(attached.error.message);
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
