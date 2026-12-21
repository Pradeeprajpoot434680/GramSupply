import { randomUUID } from "node:crypto";
import { Redis } from "ioredis";
import type { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const url = process.env.TEST_DATABASE_URL;
const redisUrl = process.env.TEST_REDIS_URL;

describe.skipIf(!url || !redisUrl)("Marketplace category cache", () => {
  let db: PrismaClient;
  let redis: Redis;

  beforeAll(async () => {
    const parsed = new URL(url!);
    const cache = new URL(redisUrl!);
    if (
      parsed.pathname !== "/gramsupply_test" ||
      !["127.0.0.1", "localhost", "[::1]"].includes(parsed.hostname) ||
      url === process.env.DATABASE_URL ||
      url === process.env.DIRECT_URL ||
      cache.protocol !== "redis:" ||
      cache.hostname !== "127.0.0.1"
    )
      throw new Error("Use isolated loopback PostGIS and Redis fixtures.");
    vi.stubEnv("DATABASE_URL", url);
    vi.stubEnv("APP_ENV", "development");
    vi.stubEnv("CACHE_PROVIDER", "redis");
    vi.stubEnv("REDIS_URL", redisUrl);
    ({ db } = await import("@/lib/db"));
    redis = new Redis(redisUrl!);
  });

  afterAll(async () => {
    redis?.disconnect();
    await db?.$disconnect();
    vi.unstubAllEnvs();
  });

  it("coalesces cache fills and invalidates a committed category edit without a stale refill", async () => {
    const { cachedCategories } = await import("@/modules/cache/catalog");
    const id = randomUUID();
    const created = await db.category.create({
      data: { id, name: "Fictional cached category", slug: id },
    });
    const load = vi.fn(async () => [
      {
        id,
        name: created.name,
        slug: created.slug,
        imageUrl: null,
        parentId: null,
      },
    ]);
    const results = await Promise.all(
      Array.from({ length: 5 }, () => cachedCategories(load)),
    );
    expect(results).toHaveLength(5);
    expect(load).toHaveBeenCalledTimes(1);
    await cachedCategories(load);
    expect(load).toHaveBeenCalledTimes(1);

    const { revision } = await db.catalogCacheRevision.findUniqueOrThrow({
      where: { id: 1 },
    });
    const oldKey = `gramsupply:development:catalog-categories:v1:${revision}`;
    try {
      const ttl = await redis.ttl(oldKey);
      expect(ttl).toBeGreaterThan(0);
      await expect(
        db.$transaction(async (tx) => {
          await tx.category.update({
            where: { id },
            data: { name: "Rollback" },
          });
          throw new Error("fixture rollback");
        }),
      ).rejects.toThrow("fixture rollback");
      expect(
        (await db.catalogCacheRevision.findUniqueOrThrow({ where: { id: 1 } }))
          .revision,
      ).toBe(revision);
      await db.category.update({
        where: { id },
        data: { name: "Updated category" },
      });
      load.mockResolvedValueOnce([
        {
          id,
          slug: created.slug,
          name: "Updated category",
          imageUrl: null,
          parentId: null,
        },
      ]);
      expect((await cachedCategories(load))[0].name).toBe("Updated category");
      expect(load).toHaveBeenCalledTimes(2);
      expect(await redis.get(oldKey)).toContain("Fictional cached category");
    } finally {
      await db.category.delete({ where: { id } });
    }
  });

  it("falls back to PostgreSQL when Redis is unreachable", async () => {
    vi.stubEnv("REDIS_URL", "redis://127.0.0.1:1");
    const { marketCategories } =
      await import("@/modules/marketplace/repository");
    const id = randomUUID();
    await db.category.create({
      data: { id, name: "Fallback fixture", slug: id },
    });
    try {
      expect(await marketCategories()).toContainEqual(
        expect.objectContaining({ id }),
      );
    } finally {
      await db.category.delete({ where: { id } });
      vi.stubEnv("REDIS_URL", redisUrl);
    }
  });
});
