/**
 * Reset the app's Redis cache.
 *
 * Safely clears every cache key this site writes under its own namespace
 * (mardi:cache:v2:<site>:* plus the Next cache-tag namespace). Because the
 * Upstash instance can be shared by multiple projects, this does NOT touch
 * other namespaces and NEVER runs a global flush by default.
 *
 * Usage:
 *   npm run cache:reset                 # delete this site's cache keys
 *   npm run cache:reset -- --dry-run    # report keys without deleting
 *   npm run cache:reset -- --all        # FLUSH THE ENTIRE UPSTASH INSTANCE (asks for confirmation)
 *
 * Env: UPSTASH_REDIS_REST_URL, UPSTASH_REDIS_REST_TOKEN, and optionally
 *      REDIS_CACHE_NAMESPACE / SITE_URL / NEXT_PUBLIC_SITE_URL (same as the app).
 */
import "dotenv/config";
import { Redis } from "@upstash/redis";

const args = process.argv.slice(2);
const isDryRun = args.includes("--dry-run");
const flushAll = args.includes("--all");

const url = process.env.UPSTASH_REDIS_REST_URL;
const token = process.env.UPSTASH_REDIS_REST_TOKEN;
if (!url || !token) {
  console.error(
    "✖ Missing Redis config. Set UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN in .env"
  );
  process.exit(1);
}

const redis = new Redis({ url, token });

/** Mirrors resolveCacheSiteKey() in lib/redis.ts so we clear the exact namespace the app uses. */
function resolveCacheSiteKey(): string {
  const override = process.env.REDIS_CACHE_NAMESPACE;
  if (override) {
    return override
      .trim()
      .replace(/^:+|:+$/g, "")
      .replace(/[^a-zA-Z0-9._-]/g, "_");
  }
  const siteUrl =
    process.env.NEXT_PUBLIC_SITE_URL ||
    process.env.SITE_URL ||
    "https://www.marditreks.com";
  try {
    const host = new URL(siteUrl).hostname.replace(/^www\./, "").toLowerCase();
    return host || "default";
  } catch {
    return "default";
  }
}

/** Scan + delete all keys matching a pattern, returning how many were matched. */
async function clearPattern(pattern: string): Promise<number> {
  let total = 0;
  let cursor = 0;
  do {
    const [next, keys] = await redis.scan(cursor, { match: pattern, count: 200 });
    cursor = Number(next);
    if (keys.length > 0) {
      if (!isDryRun) await redis.del(...keys);
      total += keys.length;
    }
  } while (cursor !== 0);
  return total;
}

async function main() {
  const siteKey = resolveCacheSiteKey();
  console.log(`Redis:  ${url}`);
  console.log(`Site:   ${siteKey}`);
  console.log(`Mode:   ${isDryRun ? "DRY RUN (no deletions)" : flushAll ? "FLUSH ALL" : "scoped reset"}`);
  console.log("");

  if (flushAll) {
    if (isDryRun) {
      console.log("--all with --dry-run: skipping confirmation, but NOTHING will be flushed.");
    } else {
      // Safety guard: a shared Upstash instance may hold other projects' data.
      console.warn("⚠  This will DELETE EVERYTHING in the entire Upstash instance (flushall).");
      console.warn(`   Other projects sharing ${url} will lose their data.`);
      const answer = await prompt("Type 'FLUSH' to confirm: ");
      if (answer.trim().toUpperCase() !== "FLUSH") {
        console.log("Aborted. Nothing was deleted.");
        process.exit(0);
      }
      const info = await redis.flushall();
      console.log(`✅ FLUSHED entire instance. Response: ${JSON.stringify(info)}`);
      process.exit(0);
    }
  }

  const patterns = [`mardi:cache:v2:${siteKey}:*`, `mardi-cache:${siteKey}:*`];
  let grandTotal = 0;
  for (const pattern of patterns) {
    const n = await clearPattern(pattern);
    console.log(`${isDryRun ? "Would delete" : "Deleted"} ${n} key(s) matching "${pattern}"`);
    grandTotal += n;
  }

  console.log("");
  if (isDryRun) {
    console.log(`DRY RUN complete — ${grandTotal} key(s) would be reset.`);
  } else {
    console.log(`✅ Redis cache reset complete — ${grandTotal} key(s) deleted.`);
  }
  process.exit(0);
}

/** Simple y/N-style terminal prompt. */
function prompt(question: string): Promise<string> {
  const readline = require("node:readline/promises") as typeof import("node:readline/promises");
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return rl.question(question).finally(() => rl.close());
}

main().catch((err) => {
  console.error("✖ Reset failed:", err);
  process.exit(1);
});
