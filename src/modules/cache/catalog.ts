import { Redis } from "ioredis";
import { z } from "zod";
import { db } from "@/lib/db";
import { applicationEnvironment } from "@/config/environment";

const categoryRows = z.array(
  z.object({
    id: z.uuid(),
    name: z.string(),
    slug: z.string(),
    imageUrl: z.string().nullable(),
    parentId: z.uuid().nullable(),
  }),
);
type Categories = z.output<typeof categoryRows>;

const timeout = 150;
const pending = new Map<string, Promise<Categories>>();
let tcp: { url: string; client: Redis } | undefined;
let unavailableUntil = 0;

function redisCommand() {
  const provider = process.env.CACHE_PROVIDER;
  if (provider === "redis" && applicationEnvironment() === "development") {
    const raw = process.env.REDIS_URL;
    if (!raw) return;
    const url = new URL(raw);
    if (
      url.protocol !== "redis:" ||
      !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
    )
      return;
    if (tcp?.url !== raw) {
      tcp?.client.disconnect();
      const client = new Redis(raw, {
        enableOfflineQueue: false,
        lazyConnect: true,
        connectTimeout: timeout,
        commandTimeout: timeout,
        enableReadyCheck: false,
        retryStrategy: () => null,
      });
      client.on("error", () => {});
      tcp = { url: raw, client };
    }
    const { client } = tcp;
    return async (args: [string, ...string[]]) => {
      if (["wait", "end"].includes(client.status)) await client.connect();
      return client.call(...args);
    };
  }
  if (provider === "redis-rest") {
    const raw = process.env.REDIS_REST_URL;
    const token = process.env.REDIS_REST_TOKEN;
    if (!raw || !token) return;
    const url = new URL(raw);
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.search ||
      url.hash
    )
      return;
    return async (args: [string, ...string[]]) => {
      const response = await fetch(url, {
        method: "POST",
        body: JSON.stringify(args),
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(timeout),
      });
      if (!response.ok) throw new Error("Cache unavailable");
      return z
        .object({ result: z.unknown() })
        .required()
        .parse(await response.json()).result;
    };
  }
}

export async function cachedCategories(load: () => Promise<Categories>) {
  if (Date.now() < unavailableUntil) return load();
  let command: ReturnType<typeof redisCommand>;
  try {
    command = redisCommand();
  } catch {
    return load();
  }
  if (!command) return load();

  const version = await db.catalogCacheRevision.findUnique({
    where: { id: 1 },
    select: { revision: true },
  });
  if (!version) return load();
  const key = `gramsupply:${applicationEnvironment()}:catalog-categories:v1:${version.revision}`;
  const active = pending.get(key);
  if (active) return active;

  const work = (async () => {
    try {
      const cached = await command(["GET", key]);
      if (typeof cached === "string") {
        const decoded = categoryRows.safeParse(JSON.parse(cached));
        if (decoded.success) return decoded.data;
      }
    } catch {
      unavailableUntil = Date.now() + 5000;
      return load();
    }
    const value = await load();
    try {
      await command([
        "SET",
        key,
        JSON.stringify(value),
        "EX",
        String(120 + Math.floor(Math.random() * 30)),
      ]);
    } catch {
      unavailableUntil = Date.now() + 5000;
    }
    return value;
  })();
  pending.set(key, work);
  try {
    return await work;
  } finally {
    pending.delete(key);
  }
}
