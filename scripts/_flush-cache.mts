import "dotenv/config";
import { Redis } from "@upstash/redis";

// The whole database was reset, so every cached value in this site's Redis
// namespace is stale (e.g. the "null" page-content cached before seeding).
// Delete only this site's keys — never a shared flushall.
const redis = new Redis({
  url: process.env.UPSTASH_REDIS_REST_URL!,
  token: process.env.UPSTASH_REDIS_REST_TOKEN!,
});

const siteHost =
  new URL(
    process.env.NEXT_PUBLIC_SITE_URL || process.env.SITE_URL || "http://localhost"
  ).hostname.replace(/^www\./, "") || "default";

const pattern = `mardi:cache:v2:${siteHost}:*`;
let total = 0;
let cursor = 0;
do {
  const [next, keys] = await redis.scan(cursor, { match: pattern, count: 200 });
  cursor = Number(next);
  if (keys.length > 0) {
    await redis.del(...keys);
    total += keys.length;
  }
} while (cursor !== 0);

console.log(`Deleted ${total} cache key(s) matching "${pattern}"`);
process.exit(0);
