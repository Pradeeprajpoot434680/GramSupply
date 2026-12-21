import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("Phase 7 account recovery and email outbox", () => {
  let db: PrismaClient;

  beforeAll(async () => {
    const parsed = new URL(url!);
    if (
      parsed.pathname !== "/gramsupply_test" ||
      !["localhost", "127.0.0.1", "[::1]"].includes(parsed.hostname) ||
      url === process.env.DATABASE_URL ||
      url === process.env.DIRECT_URL
    ) {
      throw new Error("Use the isolated loopback gramsupply_test database.");
    }
    vi.stubEnv("DATABASE_URL", url);
    vi.stubEnv("NEXTAUTH_URL", "http://127.0.0.1:3001");
    vi.stubEnv("EMAIL_PROVIDER", "resend");
    vi.stubEnv("EMAIL_FROM", "qa@example.test");
    vi.stubEnv("RESEND_API_KEY", "fixture");
    vi.stubEnv("AUTH_SECRET", "isolated-phase-seven-account-link-secret");
    ({ db } = await import("@/lib/db"));
  });

  afterAll(async () => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    await db?.$disconnect();
  });

  it("delivers sealed links, verifies email once, changes a password and revokes web and mobile sessions", async () => {
    const { requestAccountLink, consumeAccountLink } =
      await import("@/modules/auth/recovery");
    const { processEmailOutbox } = await import("@/modules/email/outbox");
    const { authenticate } = await import("@/modules/auth/service");
    const user = await db.user.create({
      data: {
        name: "Fictional recovery test",
        role: "SHOPKEEPER",
        email: `${randomUUID()}@example.test`,
        passwordHash: "fixture",
      },
    });
    const messages: { subject: string; text: string; to: string[] }[] = [];
    const request = vi
      .fn<typeof fetch>()
      .mockImplementation(async (_url, options) => {
        messages.push(JSON.parse(String(options?.body)));
        return new Response("{}", { status: 200 });
      });
    vi.stubGlobal("fetch", request);
    try {
      await requestAccountLink(user.email, "VERIFY_EMAIL");
      const saved = await db.emailOutbox.findFirstOrThrow({
        where: { userId: user.id },
      });
      expect(saved.body).toMatch(/^sealed-v1:/);
      expect(saved.body).not.toContain("verify-email");
      await Promise.all([
        processEmailOutbox(saved.id),
        processEmailOutbox(saved.id),
      ]);
      const verification = messages.filter(
        (message) =>
          message.to[0] === user.email && message.subject.includes("Verify"),
      );
      expect(verification).toHaveLength(1);
      const verifyToken = verification[0].text.match(
        /verify-email#([\w-]+)/,
      )![1];
      await consumeAccountLink(verifyToken, "VERIFY_EMAIL");
      await expect(
        consumeAccountLink(verifyToken, "VERIFY_EMAIL"),
      ).rejects.toThrow("expired or already been used");
      await db.mobileSession.create({
        data: {
          userId: user.id,
          tokenHash: randomUUID(),
          expiresAt: new Date(Date.now() + 60_000),
        },
      });
      await db.webSession.create({
        data: { userId: user.id, expiresAt: new Date(Date.now() + 60_000) },
      });
      await requestAccountLink(user.email, "RESET_PASSWORD");
      const resetMail = await db.emailOutbox.findFirstOrThrow({
        where: { userId: user.id, sentAt: null },
      });
      await processEmailOutbox(resetMail.id);
      const reset = messages.find(
        (message) =>
          message.to[0] === user.email && message.subject.includes("Reset"),
      );
      const resetToken = reset?.text.match(/reset-password#([\w-]+)/)![1];
      const password = "Fixture-new-password-123!";
      await consumeAccountLink(resetToken, "RESET_PASSWORD", password);
      expect(await db.mobileSession.count({ where: { userId: user.id } })).toBe(
        0,
      );
      expect(await db.webSession.count({ where: { userId: user.id } })).toBe(0);
      await expect(
        authenticate({ email: user.email, password }, new Headers()),
      ).resolves.toMatchObject({ id: user.id, passwordVersion: 1 });
      await expect(
        consumeAccountLink(resetToken, "RESET_PASSWORD", password),
      ).rejects.toThrow("expired or already been used");
      const changedMail = await db.emailOutbox.findFirstOrThrow({
        where: { userId: user.id, sentAt: null },
      });
      await processEmailOutbox(changedMail.id);
      expect(
        messages.some(
          (message) =>
            message.to[0] === user.email &&
            message.subject.includes("password changed"),
        ),
      ).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
  }, 30_000);
});
