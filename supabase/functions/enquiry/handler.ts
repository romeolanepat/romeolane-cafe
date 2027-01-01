// Private-event enquiries. The browser can no longer write to the database itself.
import { clientIp, Deps, GATE, guestMessage, humanCheck, readBody, replier } from "../_shared/guard.ts";

const SORRY = "Could not send your enquiry. Please try again or call us.";

export const createHandler = (deps: Deps) => async (req: Request) => {
  const reply = replier(req);
  if (req.method === "OPTIONS") return reply.preflight();
  if (req.method !== "POST") return reply.json({ error: "Not allowed" }, 405);
  try {
    const body = JSON.parse(await readBody(req));
    const ready = Boolean(deps.env("TURNSTILE_SECRET_KEY"));
    if (body.action === "mode") {
      const { data, error } = await deps.rpc("booking_open", {});
      return reply.json({ ready: ready && !error, open: data === true });
    }
    if (body.action !== "send") return reply.json({ error: "Unknown request" }, 400);
    if (!ready) return reply.json({ error: SORRY }, 503);
    const ip = clientIp(req), code = typeof body.test_code === "string" ? body.test_code : null;
    const gate = await deps.rpc("api_gate", { p_scope: "enquiry", p_ip: ip, p_test_code: code });
    if (gate.error) { console.error(gate.error); return reply.json({ error: SORRY }, 503); }
    if (gate.data !== "ok") { const [status, error] = GATE[String(gate.data)] ?? [503, SORRY]; return reply.json({ error }, status); }
    if (!(await humanCheck(deps, body.turnstile, "enquiry", ip))) {
      return reply.json({ error: "Please complete the security check and send again." }, 403);
    }
    if ((await deps.rpc("api_quota", { p_scope: "enquiry" })).data !== true) { const [status, error] = GATE.limited; return reply.json({ error }, status); }
    const saved = await deps.rpc("submit_enquiry", { p_test_code: code, p_enquiry: body.enquiry ?? {} });
    if (saved.error) return reply.json({ error: guestMessage(saved.error, SORRY) }, 400);
    return reply.json({ ok: true });
  } catch (e) {
    console.error(e);
    return reply.json({ error: SORRY }, 500);
  }
};
