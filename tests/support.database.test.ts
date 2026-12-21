import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PrismaClient } from "@prisma/client";
import type { Actor } from "@/modules/users/repository";

const url = process.env.TEST_DATABASE_URL;
describe.skipIf(!url)("Phase 6 support and operations", () => {
  let db: PrismaClient;
  let requester: Actor, other: Actor, admin: Actor;
  beforeAll(async () => {
    const parsed = new URL(url!);
    if (
      parsed.pathname !== "/gramsupply_test" ||
      !["127.0.0.1", "localhost", "[::1]"].includes(parsed.hostname) ||
      url === process.env.DATABASE_URL ||
      url === process.env.DIRECT_URL
    )
      throw new Error("Use a separate loopback gramsupply_test database.");
    process.env.DATABASE_URL = url;
    ({ db } = await import("@/lib/db"));
    const make = (role: Actor["role"]) =>
      db.user.create({
        data: {
          role,
          name: "Fictional support actor",
          email: `${randomUUID()}@example.test`,
          passwordHash: "fixture-only",
        },
        select: { id: true, role: true },
      });
    [requester, other, admin] = await Promise.all([
      make("SHOPKEEPER"),
      make("SHOPKEEPER"),
      make("ADMIN"),
    ]);
  });
  afterAll(async () => {
    await db?.$disconnect();
  });
  it("scopes conversations, hides internal notes, and preserves the status journal", async () => {
    const support = await import("@/modules/support/service");
    const input = {
      category: "ORDER",
      subject: "Missing package",
      description: "A package is missing from my fictitious purchase.",
    };
    await expect(
      support.createTicket(requester, { ...input, orderId: randomUUID() }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    const ticket = await support.createTicket(requester, input);
    await expect(support.getTicket(other, ticket.id)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(
      support.replyTicket(requester, ticket.id, {
        message: "Internal note",
        internal: true,
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await support.manageTicket(admin, ticket.id, {
      status: "WAITING_FOR_USER",
      priority: "HIGH",
      assignedAdminId: admin.id,
      reason: "Investigating the fixture problem.",
    });
    await support.replyTicket(admin, ticket.id, {
      message: "Operational note",
      internal: true,
    });
    await support.replyTicket(admin, ticket.id, {
      message: "When did it arrive?",
    });
    await support.replyTicket(requester, ticket.id, {
      message: "It arrived this afternoon.",
    });
    const scoped = await support.getTicket(requester, ticket.id);
    expect(scoped.messages.map((row) => row.message).sort()).toEqual([
      "It arrived this afternoon.",
      "When did it arrive?",
    ]);
    expect(scoped.status).toBe("IN_PROGRESS");
    expect(scoped.history).toHaveLength(3);
    expect((await support.getTicket(admin, ticket.id)).messages).toHaveLength(
      3,
    );
    expect(
      await db.notification.count({
        where: { userId: requester.id, resourceId: ticket.id },
      }),
    ).toBe(2);
    await expect(
      db.supportStatusHistory.delete({ where: { id: scoped.history[0].id } }),
    ).rejects.toThrow();
  });
  it("updates account access with append-only audit history", async () => {
    const { changeAccountStatus } = await import("@/modules/admin/users");
    await changeAccountStatus(admin, other.id, {
      status: "SUSPENDED",
      reason: "Fictional policy action",
    });
    const support = await import("@/modules/support/service");
    await expect(
      support.createTicket(other, {
        category: "ACCOUNT",
        subject: "Account closed",
        description: "Example request after suspension.",
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(
      await db.auditLog.count({
        where: { entityId: other.id, action: "ACCOUNT_STATUS_CHANGED" },
      }),
    ).toBe(1);
    await changeAccountStatus(admin, other.id, {
      status: "ACTIVE",
      reason: "Fictional review completed",
    });
  });
  it("enforces a durable concurrent rate limit", async () => {
    const { rateLimit } = await import("@/lib/rate-limit");
    const subject = randomUUID();
    const results = await Promise.allSettled(
      Array.from({ length: 6 }, () => rateLimit("fixture", subject, 3, 60)),
    );
    expect(results.filter((row) => row.status === "fulfilled")).toHaveLength(3);
    expect(results.filter((row) => row.status === "rejected")).toHaveLength(3);
  });
  it("skips an active job and records recovery of abandoned runs", async () => {
    const { executeJob } = await import("@/modules/operations/jobs");
    const execution = await db.jobExecution.create({
      data: { jobName: "reconciliation" },
    });
    expect(await executeJob("reconciliation")).toEqual({ status: "SKIPPED" });
    await db.jobExecution.update({
      where: { id: execution.id },
      data: { startedAt: new Date(0) },
    });
    expect((await executeJob("reconciliation")).status).toBe("SUCCEEDED");
    expect(
      (await db.jobExecution.findUniqueOrThrow({ where: { id: execution.id } }))
        .status,
    ).toBe("FAILED");
  });
});
