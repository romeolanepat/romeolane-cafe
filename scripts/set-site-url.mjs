// Usage: node scripts/set-site-url.mjs https://your-domain.com/
// Rewrites canonical links, og:url, structured data, sitemap and robots to the final address.
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
const OLD = "https://romeolanepat.github.io/romeolane-cafe/";
let NEW = process.argv[2];
if (!NEW) { console.error("Pass the new site address, e.g. https://romeolane.in/"); process.exit(1); }
if (!NEW.endsWith("/")) NEW += "/";
for (const f of readdirSync(".").filter((n) => /\.(html|xml|txt)$/.test(n))) {
  const s = readFileSync(f, "utf8");
  if (s.includes(OLD)) { writeFileSync(f, s.replaceAll(OLD, NEW)); console.log("updated", f); }
}
