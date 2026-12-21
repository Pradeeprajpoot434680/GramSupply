import { afterEach, expect, it, vi } from "vitest";
import { simulatorEnabled } from "@/modules/checkout/service";

afterEach(() => vi.unstubAllEnvs());
it("disables the local simulator in production even if development flags are set", () => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("APP_ENV", "production");
  vi.stubEnv("ENABLE_LOCAL_PAYMENT_SIMULATOR", "true");
  vi.stubEnv("PAYMENT_TEST_MODE", "true");
  expect(simulatorEnabled()).toBe(false);
});

it("converts Decimal INR to exact paise and rejects invalid gateway amounts", async () => {
  const { Prisma } = await import("@prisma/client");
  const { paise } = await import("@/modules/payments/razorpay");
  expect(paise(new Prisma.Decimal("10320.99"))).toBe(1032099);
  expect(() => paise(new Prisma.Decimal("0.001"))).toThrow();
  expect(() => paise(new Prisma.Decimal(0))).toThrow();
});

it("verifies the original bytes and rejects altered or malformed Razorpay signatures", async () => {
  const { createHmac } = await import("node:crypto");
  const { verifyRazorpaySignature } =
    await import("@/modules/payments/razorpay");
  const raw = Buffer.from('{"event": "payment.captured"}\n');
  const secret = "fixture-only";
  const signature = createHmac("sha256", secret).update(raw).digest("hex");
  expect(verifyRazorpaySignature(raw, signature, secret)).toBe(true);
  expect(
    verifyRazorpaySignature(
      Buffer.from(raw.toString().trim()),
      signature,
      secret,
    ),
  ).toBe(false);
  expect(verifyRazorpaySignature(raw, signature, "incorrect")).toBe(false);
  expect(verifyRazorpaySignature(raw, "ee", secret)).toBe(false);
});
