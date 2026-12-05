/**
 * Tiny JSON key-value storage with two backends:
 * - Upstash Redis (REST) when UPSTASH_REDIS_REST_URL/TOKEN (or KV_REST_API_URL/TOKEN) are set
 *   → use this on Vercel (free plan via the Vercel Marketplace "Upstash for Redis").
 * - Local JSON files otherwise (dev). On Vercel without Redis, files go to /tmp and are NOT persistent.
 *
 * Simple read-modify-write: fine for testing, not for real concurrent traffic.
 */
import fs from "node:fs";
import path from "node:path";

const redisUrl = () => process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || "";
const redisToken = () => process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || "";
const PREFIX = "rush:";

export type StorageKind = "redis" | "file" | "tmp" | "browser";
/** Static demo (GitHub Pages): everything is saved in the visitor's browser. */
const inBrowser = () => process.env.NEXT_PUBLIC_STATIC_DEMO === "1" && typeof window !== "undefined";
export function storageKind(): StorageKind {
  if (inBrowser()) return "browser";
  if (redisUrl() && redisToken()) return "redis";
  return process.env.VERCEL ? "tmp" : "file";
}

async function redis(command: unknown[]): Promise<unknown> {
  const res = await fetch(redisUrl(), {
    method: "POST",
    headers: { Authorization: `Bearer ${redisToken()}`, "Content-Type": "application/json" },
    body: JSON.stringify(command),
    cache: "no-store",
  });
  const data = (await res.json()) as { result?: unknown; error?: string };
  if (!res.ok || data.error) throw new Error(`redis: ${data.error ?? res.status}`);
  return data.result;
}

/** Local path for a key. STORE_FILE overrides the runtime store (tests, smoke runs). */
export function filePathFor(key: string): string {
  if (key === "store" && process.env.STORE_FILE) return process.env.STORE_FILE;
  const dir = process.env.STORE_DIR || (process.env.VERCEL ? "/tmp/rush" : path.join(process.cwd(), "data", "runtime"));
  return path.join(dir, `${key.replace(/[^a-z0-9-]/gi, "_")}.json`);
}

export async function getJSON<T>(key: string): Promise<T | null> {
  if (inBrowser()) {
    const v = window.localStorage.getItem(PREFIX + key);
    return v ? (JSON.parse(v) as T) : null;
  }
  if (storageKind() === "redis") {
    const v = await redis(["GET", PREFIX + key]);
    return typeof v === "string" ? (JSON.parse(v) as T) : null;
  }
  try {
    return JSON.parse(fs.readFileSync(filePathFor(key), "utf8")) as T;
  } catch {
    return null;
  }
}

export async function setJSON(key: string, value: unknown): Promise<void> {
  if (inBrowser()) {
    window.localStorage.setItem(PREFIX + key, JSON.stringify(value));
    return;
  }
  if (storageKind() === "redis") {
    await redis(["SET", PREFIX + key, JSON.stringify(value)]);
    return;
  }
  const p = filePathFor(key);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(value, null, 2));
}

export async function delKey(key: string): Promise<void> {
  if (inBrowser()) window.localStorage.removeItem(PREFIX + key);
  else if (storageKind() === "redis") await redis(["DEL", PREFIX + key]);
  else fs.rmSync(filePathFor(key), { force: true });
}
