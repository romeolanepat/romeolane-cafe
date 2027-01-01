// Entry point. The logic is in handler.ts so that it can be tested.
import { createClient } from "npm:@supabase/supabase-js@2.121.0";
import { createHandler } from "./handler.ts";

const db = () => createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

Deno.serve(createHandler({
  env: (n) => Deno.env.get(n)?.trim(),
  rpc: async (fn, args) => await db().rpc(fn, args),
  db,
  fetch,
}));
