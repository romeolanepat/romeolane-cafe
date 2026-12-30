// Table-booking advance through Razorpay. The amount is fixed here, never taken from the browser.
//   start    holds the table (same limits as before) and creates a Razorpay order
//   verify   checks Razorpay's signature, marks the booking paid and confirms the table
//   release  frees the table if the guest closes the payment window
//   webhook  Razorpay calls this too, so a payment counts even if the guest's browser closes
// Secrets (Supabase → Edge Functions → Secrets): RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET
import { createClient } from "npm:@supabase/supabase-js@2";

const HOLD_MINUTES = 15; // an unpaid booking is released after this

/* advance in paise: ₹500 for one guest, then ₹500 per head less ₹1 (₹999 for two, ₹1,499 for three, and so on) */
const advancePaise = (guests: number) => (guests === 1 ? 500 : guests * 500 - 1) * 100;

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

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

/* secrets are case-sensitive: accept the capitalisation they were saved with */
const env = (...names: string[]) => names.map((n) => Deno.env.get(n)?.trim()).find(Boolean);

const db = () => createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

/* a paid booking is restored even if its hold had already run out */
async function markPaid(orderId: string, paymentId: string, amount?: number) {
  const sb = db();
  const { data: b, error } = await sb.from("bookings").select("id,status,payment_status,advance_paise").eq("razorpay_order_id", orderId).maybeSingle();
  if (error) throw error;
  if (!b) return false;
  if (amount !== undefined && amount !== b.advance_paise) return false;
  if (b.payment_status === "paid") return true;
  const { error: e2 } = await sb.from("bookings").update({
    payment_status: "paid", razorpay_payment_id: paymentId, paid_at: new Date().toISOString(),
    status: "confirmed", // a paid table needs no approval from the team
  }).eq("id", b.id);
  if (e2) throw e2;
  return true;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Not allowed" }, 405);
  try {
    const raw = await req.text();

    const signature = req.headers.get("x-razorpay-signature");
    if (signature) {
      const secret = env("RAZORPAY_WEBHOOK_SECRET", "Razorpay_webhook_secret");
      if (!secret || !same(await hmac(secret, raw), signature)) return json({ error: "Bad signature" }, 401);
      const event = JSON.parse(raw);
      const pay = event?.payload?.payment?.entity;
      if ((event.event === "payment.captured" || event.event === "order.paid") && pay?.order_id) {
        await markPaid(pay.order_id, pay.id, pay.amount);
      }
      return json({ ok: true });
    }

    const keyId = env("RAZORPAY_KEY_ID", "Razorpay_KEY_ID");
    const keySecret = env("RAZORPAY_KEY_SECRET", "Razorpay_key_secret");
    const body = JSON.parse(raw);
    /* the website asks this first: everyone pays only once live keys are in place */
    if (body.action === "mode") return json({ ready: Boolean(keyId && keySecret), live: Boolean(keyId?.startsWith("rzp_live_")) });
    if (!keyId || !keySecret) return json({ error: "Online payment is not set up yet. Please message us on WhatsApp." }, 503);

    if (body.action === "verify") {
      const { order_id, payment_id, signature: sig } = body;
      if (!order_id || !payment_id || !sig || !same(await hmac(keySecret, `${order_id}|${payment_id}`), String(sig))) {
        return json({ error: "We could not verify the payment." }, 400);
      }
      if (!(await markPaid(String(order_id), String(payment_id)))) return json({ error: "Booking not found." }, 404);
      return json({ ok: true });
    }

    if (body.action === "release") {
      await db().from("bookings").update({ status: "cancelled" }).eq("razorpay_order_id", String(body.order_id || "")).eq("payment_status", "unpaid");
      return json({ ok: true });
    }

    if (body.action === "start") {
      const b = body.booking || {};
      const sb = db();
      await sb.from("bookings").update({ status: "cancelled" }).eq("payment_status", "unpaid").neq("status", "cancelled")
        .lt("created_at", new Date(Date.now() - HOLD_MINUTES * 60000).toISOString());
      const { data: made, error } = await sb.rpc("create_booking", {
        p_name: b.name, p_phone: b.phone, p_email: b.email, p_date: b.date, p_time: b.time, p_party: b.party,
        p_floor: b.floor, p_occasion: b.occasion, p_notes: b.notes, p_event: b.event,
      });
      if (error) return json({ error: error.message }, 400);
      /* the price follows the guest count actually saved, not what the browser says it is */
      const { data: saved, error: e1 } = await sb.from("bookings").select("party_size").eq("id", made.id).single();
      const amount = saved ? advancePaise(saved.party_size) : 0;
      const { error: e2 } = e1 ? { error: e1 } : await sb.from("bookings").update({ payment_status: "unpaid", advance_paise: amount }).eq("id", made.id);
      if (e2) {
        await sb.from("bookings").update({ status: "cancelled" }).eq("id", made.id);
        throw e2;
      }

      const res = await fetch("https://api.razorpay.com/v1/orders", {
        method: "POST",
        headers: { Authorization: "Basic " + btoa(`${keyId}:${keySecret}`), "Content-Type": "application/json" },
        body: JSON.stringify({ amount, currency: "INR", receipt: made.id, payment_capture: 1, notes: { booking_id: made.id } }),
      });
      if (!res.ok) {
        console.error("Razorpay order failed", res.status, await res.text());
        await sb.from("bookings").update({ status: "cancelled" }).eq("id", made.id);
        return json({ error: "We could not start the payment. Please try again." }, 502);
      }
      const order = await res.json();
      const { error: e3 } = await sb.from("bookings").update({ razorpay_order_id: order.id }).eq("id", made.id);
      if (e3) throw e3;
      return json({ order_id: order.id, key_id: keyId, amount });
    }

    return json({ error: "Unknown request" }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: "Something went wrong. Please try again." }, 500);
  }
});
