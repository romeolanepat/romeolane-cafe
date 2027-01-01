// Shared by the public Edge Functions: origins, client address, Turnstile and error messages.
export type Deps = {
  env: (name: string) => string | undefined;
  rpc: (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { code?: string; message: string } | null }>;
  fetch: typeof fetch;
};

const SITES = ["https://www.romeolanepatna.in", "https://romeolanepatna.in"];
const HOSTS = ["www.romeolanepatna.in", "romeolanepatna.in"];

/* CORS only tells browsers who may read a reply. It is not authentication: every action is checked on its own. */
export function replier(req: Request) {
  const origin = req.headers.get("origin") ?? "";
  const headers: Record<string, string> = {
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
  if (SITES.includes(origin)) headers["Access-Control-Allow-Origin"] = origin;
  return {
    preflight: () => new Response("ok", { headers }),
    json: (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), { status, headers: { ...headers, "Content-Type": "application/json" } }),
  };
}

/* cf-connecting-ip is set by the proxy in front of Supabase. Verify after deploy that a caller cannot forge it. */
export const clientIp = (req: Request) =>
  req.headers.get("cf-connecting-ip")?.trim() || req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "unknown";

/* false when the token is missing, fake, already used, for another site or for another form, or Cloudflare is unreachable */
export async function humanCheck(deps: Deps, token: unknown, action: string, ip: string) {
  const secret = deps.env("TURNSTILE_SECRET_KEY");
  if (!secret || typeof token !== "string" || !token || token.length > 2048) return false;
  try {
    const form = new URLSearchParams({ secret, response: token });
    if (ip !== "unknown") form.set("remoteip", ip);
    const res = await deps.fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body: form });
    const out = await res.json();
    return out.success === true && out.action === action && HOSTS.includes(out.hostname);
  } catch (e) {
    console.error("Turnstile check failed", e);
    return false;
  }
}

/* only the messages written for guests are passed on; anything else stays in the logs */
export function guestMessage(error: { code?: string; message: string }, fallback: string) {
  if (error.code === "P0001" || error.code === "22023") return error.message;
  console.error(error);
  return fallback;
}

export async function readBody(req: Request, max = 20000) {
  const raw = await req.text();
  if (raw.length > max) throw new Error("body too large");
  return raw;
}

export const GATE: Record<string, [number, string]> = {
  limited: [429, "Too many attempts. Please wait a while, or call +91 91999 66935."],
  closed: [403, "Online booking is closed for now. Please call +91 91999 66935."],
};
