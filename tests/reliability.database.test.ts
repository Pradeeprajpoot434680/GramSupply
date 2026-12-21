import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";

const url = process.env.TEST_DATABASE_URL;
describe.skipIf(!url)("Durable email and storage work", () => {
  let db: PrismaClient;
  let userId: string;
  let email: string;
  let outbox: typeof import("@/modules/email/outbox");
  let queue: typeof import("@/modules/operations/queue");

  beforeAll(async () => {
    const target = new URL(url!);
    if (
      target.pathname !== "/gramsupply_test" ||
      !["127.0.0.1", "localhost", "[::1]"].includes(target.hostname) ||
      url === process.env.DATABASE_URL ||
      url === process.env.DIRECT_URL
    )
      throw new Error("Use the isolated loopback gramsupply_test database.");
    vi.stubEnv("DATABASE_URL", url);
    vi.stubEnv("EMAIL_PROVIDER", "resend");
    vi.stubEnv("RESEND_API_KEY", "fixture");
    vi.stubEnv("EMAIL_FROM", "operations@example.test");
    vi.stubEnv("NEXTAUTH_URL", "http://127.0.0.1:3001");
    vi.stubEnv("AUTH_SECRET", "fictional-phase10-test-mail-secret");
    ({ db } = await import("@/lib/db"));
    outbox = await import("@/modules/email/outbox");
    queue = await import("@/modules/operations/queue");
    email = `${randomUUID()}@example.test`;
    const user = await db.user.create({
      data: {
        email,
        role: "ADMIN",
        name: "Fictional queue administrator",
        passwordHash: "fixture",
        emailVerifiedAt: new Date(),
      },
    });
    userId = user.id;
  });

  afterEach(() => vi.unstubAllGlobals());
  afterAll(async () => {
    await db?.$disconnect();
    vi.unstubAllEnvs();
  });

  const enqueue = (id = randomUUID()) =>
    db.$transaction((tx) =>
      outbox.queueEmail(tx, userId, "Fixture notification", "Fixture text", {
        id,
      }),
    );
  const due = new Date(0);
  const expireLease = (id: string) =>
    db.emailOutbox.update({ where: { id }, data: { leaseUntil: due } });

  it("rolls back an outbox insert with its transaction", async () => {
    const id = randomUUID();
    await expect(
      db.$transaction(async (tx) => {
        await outbox.queueEmail(
          tx,
          userId,
          "Fixture notification",
          "Fixture text",
          { id },
        );
        throw new Error("fixture rollback");
      }),
    ).rejects.toThrow("fixture rollback");
    expect(await db.emailOutbox.findUnique({ where: { id } })).toBeNull();
  });

  it("claims a committed event once and fences a worker after crash and reclaim", async () => {
    const { id } = await enqueue();
    const batches = await Promise.all(
      Array.from({ length: 6 }, () => queue.claimJobs("mail", id)),
    );
    expect(batches.flat()).toHaveLength(1);
    const first = batches.flat()[0];
    await expireLease(id);
    expect(await queue.finishMail(first, "sentAt")).toBe(0);
    const [second] = await queue.claimJobs("mail", id);
    expect(second.attempts).toBe(first.attempts + 1);
    expect(await queue.failJob("mail", first, "DELIVERY_UNCONFIRMED")).toBe(0);
    expect(await queue.finishMail(second, "sentAt")).toBe(1);
    expect(await queue.claimJobs("mail", id)).toEqual([]);
  });

  it("retries throttled mail with the same provider key and drops replaced recovery links", async () => {
    const { id } = await enqueue();
    const send = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(null, { status: 429, headers: { "Retry-After": "900" } }),
      )
      .mockImplementation(async () => new Response("{}"));
    vi.stubGlobal("fetch", send);
    const now = Date.now();
    expect(await outbox.processEmailOutbox(id)).toMatchObject({ failed: 1 });
    const failed = await db.emailOutbox.findUniqueOrThrow({ where: { id } });
    expect(failed.availableAt.getTime() - now).toBeGreaterThanOrEqual(899_000);
    expect(await outbox.processEmailOutbox(id)).toMatchObject({ processed: 0 });
    await db.emailOutbox.update({ where: { id }, data: { availableAt: due } });
    expect(await outbox.processEmailOutbox(id)).toMatchObject({ processed: 1 });
    expect(
      send.mock.calls.map(([, init]) =>
        new Headers(init?.headers).get("Idempotency-Key"),
      ),
    ).toEqual([id, id]);

    const { requestAccountLink } = await import("@/modules/auth/recovery");
    await requestAccountLink(email, "RESET_PASSWORD");
    const superseded = await db.emailOutbox.findFirstOrThrow({
      where: { userId, accountTokenId: { not: null } },
    });
    await requestAccountLink(email, "RESET_PASSWORD");
    expect(await outbox.processEmailOutbox(superseded.id)).toMatchObject({
      discarded: 1,
    });
    expect(send).toHaveBeenCalledTimes(2);
    expect(
      (await db.emailOutbox.findUniqueOrThrow({ where: { id: superseded.id } }))
        .body,
    ).toBe("");
  });

  it("dead-letters a worker crash on the final attempt and permanent provider rejection", async () => {
    const { id } = await enqueue();
    await db.emailOutbox.update({ where: { id }, data: { attempts: 7 } });
    expect((await queue.claimJobs("mail", id))[0].attempts).toBe(8);
    await expireLease(id);
    expect(await queue.claimJobs("mail", id)).toEqual([]);
    expect(
      await db.emailOutbox.findUniqueOrThrow({ where: { id } }),
    ).toMatchObject({
      failureCode: "LEASE_EXHAUSTED",
      body: "",
      leaseUntil: null,
      deadAt: expect.any(Date),
    });
    const permanent = await enqueue();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(null, { status: 422 })),
    );
    await outbox.processEmailOutbox(permanent.id);
    expect(
      await db.emailOutbox.findUniqueOrThrow({ where: { id: permanent.id } }),
    ).toMatchObject({
      failureCode: "PROVIDER_REJECTED",
      attempts: 1,
      deadAt: expect.any(Date),
    });
  });

  it("rolls back storage cleanup intents and audits an authorized retry with a new fence", async () => {
    const { queueStorageDeletion } = await import("@/modules/storage/intents");
    const { replayStorageDeletion, deadLetters } =
      await import("@/modules/operations/dead-letter");
    const path = `profile/${userId}/${randomUUID()}.webp`;
    await expect(
      db.$transaction(async (tx) => {
        await queueStorageDeletion(tx, [path]);
        throw new Error("fixture rollback");
      }),
    ).rejects.toThrow("fixture rollback");
    expect(await db.storageDeletion.findUnique({ where: { path } })).toBeNull();
    await db.storageDeletion.create({
      data: {
        path,
        attempts: 8,
        deadAt: new Date(),
        failureCode: "STORAGE_UNAVAILABLE",
      },
    });
    const admin = { id: userId, role: "ADMIN" as const };
    const { rows } = await deadLetters(admin, 0, 30);
    const item = rows.find(({ kind }) => kind === "storage");
    expect(item).toBeDefined();
    expect(JSON.stringify(rows)).not.toContain(path);
    const input = {
      id: item!.id,
      reason: "Verified fixture object is safe to retry",
    };
    expect(() =>
      replayStorageDeletion({ ...admin, role: "SHOPKEEPER" }, input),
    ).toThrow();
    await replayStorageDeletion(admin, input);
    const [claim] = await queue.claimJobs("storage", path);
    expect(claim).toMatchObject({ key: path, attempts: 9, attemptLimit: 16 });
    expect(await queue.finishStorage({ ...claim, attempts: 8 })).toBe(0);
    expect(await queue.finishStorage(claim)).toBe(1);
    expect(
      await db.auditLog.count({
        where: {
          actorId: userId,
          action: "STORAGE_DELETION_REQUEUED",
          entityId: item!.id,
        },
      }),
    ).toBe(1);
  });
  it.skipIf(process.env.TEST_LOCAL_STORAGE !== "1")(
    "recovers a crashed upload from the intent and removes the unreferenced object",
    async () => {
      const { stageStorageUpload, requestStorage, processStorageDeletions } =
        await import("@/modules/storage/service");
      const { commitStorageUpload } = await import("@/modules/storage/intents");
      const path = `profile/${userId}/${randomUUID()}.webp`;
      await stageStorageUpload(
        path,
        Buffer.from("fictional storage intent test"),
      );
      expect((await requestStorage("GET", path)).ok).toBe(true);
      await db.storageDeletion.update({
        where: { path },
        data: { availableAt: due },
      });
      await expect(
        db.$transaction((tx) => commitStorageUpload(tx, path)),
      ).rejects.toThrow("upload expired");
      expect(await processStorageDeletions(path)).toEqual({
        processed: 1,
        failed: 0,
      });
      await expect(requestStorage("GET", path)).rejects.toThrow();
      expect(
        await db.storageDeletion.findUnique({ where: { path } }),
      ).toBeNull();
    },
  );
});
