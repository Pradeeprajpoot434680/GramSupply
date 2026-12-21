import { createProviderRefund } from "@/modules/payments/refund-provider";
import { describe, expect, it, vi } from "vitest";
import {
  applicationEnvironment,
  configurationIssues,
  razorpayCheckoutEnabled,
} from "@/config/environment";
import { emailProvider } from "@/modules/email/provider";
import { openEmail, sealEmail } from "@/modules/email/sealed";
import { requireJobSecret } from "@/modules/operations/jobs";

const local = {
  APP_ENV: "development",
  AUTH_SECRET: "fictional-test-secret-verified-by-contract",
  DATABASE_URL: "postgresql://fixture@localhost/gramsupply_test",
  DIRECT_URL: "postgresql://fixture@localhost/gramsupply_test",
  NEXTAUTH_URL: "http://localhost:3001",
  STORAGE_PROVIDER: "local",
  LOCAL_STORAGE_ACCESS_KEY: "fixture",
  LOCAL_STORAGE_SECRET_KEY: "fixture",
  PAYMENT_PROVIDER: "simulator",
  EMAIL_PROVIDER: "smtp",
  EMAIL_FROM: "local@example.test",
  SMTP_HOST: "localhost",
};

const hosted = {
  ...local,
  APP_ENV: "staging",
  NEXT_PUBLIC_TILE_URL: "https://maps.example.test/{z}/{x}/{y}.png",
  NEXT_PUBLIC_TILE_ATTRIBUTION: "Fictional provider",
  DATABASE_URL: "postgresql://fixture@pool.example.test/database",
  DIRECT_URL: "postgresql://fixture@direct.example.test/database",
  NEXTAUTH_URL: "https://staging.example.test",
  STORAGE_PROVIDER: "supabase",
  SUPABASE_URL: "https://fixture.supabase.co",
  SUPABASE_TRADE_BUCKET: "fixture",
  SUPABASE_SERVICE_ROLE_KEY: "fixture",
  PAYMENT_PROVIDER: "razorpay",
  RAZORPAY_KEY_ID: "rzp_test_fixture",
  RAZORPAY_KEY_SECRET: "fixture",
  RAZORPAY_WEBHOOK_SECRET: "fixture",
  EMAIL_PROVIDER: "resend",
  RESEND_API_KEY: "fixture",
  SCHEDULER_PROVIDER: "external",
  CRON_SECRET: "fictional-scheduler-secret-fixture",
  SETTLEMENT_PROVIDER: "disabled",
};

describe("Phase 7 provider contracts", () => {
  it("accepts local production builds and validated hosted test providers", () => {
    expect(applicationEnvironment({ ...local, NODE_ENV: "production" })).toBe(
      "development",
    );
    expect(configurationIssues(local)).toEqual([]);
    expect(configurationIssues(hosted)).toEqual([]);
    expect(configurationIssues({ ...hosted, APP_ENV: "production" })).toEqual(
      [],
    );
  });

  it("accepts hosted COD-only configuration without online credentials", () => {
    expect(
      configurationIssues({
        ...hosted,
        APP_ENV: "production",
        PAYMENT_PROVIDER: "disabled",
        ENABLE_CASH_ON_DELIVERY: "true",
        RAZORPAY_KEY_ID: "",
        RAZORPAY_KEY_SECRET: "",
        RAZORPAY_WEBHOOK_SECRET: "",
      }),
    ).toEqual([]);
  });

  it.each([
    ["development", "razorpay", "rzp_test_fixture", true],
    ["staging", "razorpay", "rzp_test_fixture", true],
    ["staging", "razorpay", "rzp_live_fixture", false],
    ["staging", "disabled", "rzp_test_fixture", false],
    ["production", "razorpay", "rzp_test_fixture", false],
    ["production", "disabled", "", false],
  ])(
    "gates new gateway checkout in %s with %s and key %s",
    (APP_ENV, PAYMENT_PROVIDER, RAZORPAY_KEY_ID, expected) => {
      expect(
        razorpayCheckoutEnabled({
          ...hosted,
          APP_ENV,
          PAYMENT_PROVIDER,
          RAZORPAY_KEY_ID,
        }),
      ).toBe(expected);
    },
  );

  it("rejects unsafe financial and hosted provider combinations without exposing values", () => {
    const problems = configurationIssues({
      ...hosted,
      APP_ENV: "production",
      PAYMENT_PROVIDER: "local",
      STORAGE_PROVIDER: "local",
      SETTLEMENT_PROVIDER: "simulator",
      ENABLE_REAL_SETTLEMENTS: "true",
    });
    expect(problems).toHaveLength(4);
    expect(
      configurationIssues({
        ...hosted,
        RAZORPAY_KEY_ID: "rzp_live_private_marker",
      }).join(),
    ).not.toContain("private_marker");
    expect(configurationIssues({ ...hosted, RESEND_API_KEY: "" })).toContain(
      "Set RESEND_API_KEY.",
    );
  });

  it("uses Resend's idempotency header and escapes message markup", async () => {
    const request = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response("{}", { status: 200 }));
    const provider = emailProvider(hosted, request);
    const message = {
      to: "buyer@example.test",
      subject: "Order placed",
      text: "<script>unsafe</script>",
      idempotencyKey: "fixture-mail",
    };
    await provider.send(message);
    const [url, options] = request.mock.calls[0];
    expect(url).toBe("https://api.resend.com/emails");
    expect(new Headers(options?.headers).get("Idempotency-Key")).toBe(
      "fixture-mail",
    );
    expect(JSON.parse(String(options?.body)).html).toContain("&lt;script&gt;");
    request.mockResolvedValueOnce(
      new Response("provider-internal-detail", { status: 429 }),
    );
    await expect(provider.send(message)).rejects.toThrow(
      "Email provider rejected the request (429).",
    );
  });

  it("reuses the refund idempotency key and amount after a provider conflict", async () => {
    vi.stubEnv("RAZORPAY_KEY_ID", "rzp_test_fixture");
    vi.stubEnv("RAZORPAY_KEY_SECRET", "fixture");
    try {
      const request = vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(new Response("{}", { status: 409 }))
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ id: "rfnd_Test123" }), { status: 200 }),
        );
      const input = {
        paymentId: "pay_Test123",
        amount: 12500,
        receipt: "GS-F-FIXTURE",
        requestKey: "fixture-refund-key",
      };
      await expect(createProviderRefund(input, request)).rejects.toThrow(
        "has not confirmed",
      );
      await expect(createProviderRefund(input, request)).resolves.toEqual({
        id: "rfnd_Test123",
      });
      expect(
        request.mock.calls.map(([, options]) =>
          new Headers(options?.headers).get("X-Refund-Idempotency"),
        ),
      ).toEqual([input.requestKey, input.requestKey]);
      expect(request.mock.calls[0][1]?.body).toBe(
        request.mock.calls[1][1]?.body,
      );
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("encrypts account links while queued and rejects another scheduler secret", () => {
    vi.stubEnv("AUTH_SECRET", local.AUTH_SECRET);
    try {
      const encrypted = sealEmail(
        "https://example.test/reset-password#private-code",
      );
      expect(encrypted).not.toContain("private-code");
      expect(openEmail(encrypted)).toContain("#private-code");
      expect(() =>
        requireJobSecret(
          new Request("https://example.test", {
            headers: { Authorization: "Bearer wrong" },
          }),
          hosted.CRON_SECRET,
        ),
      ).toThrow("Job authentication required.");
      expect(() =>
        requireJobSecret(
          new Request("https://example.test", {
            headers: { Authorization: `Bearer ${hosted.CRON_SECRET}` },
          }),
          hosted.CRON_SECRET,
        ),
      ).not.toThrow();
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

it("aborts a hung Razorpay HTTP request and never retries the write in transport", async () => {
  const { razorpay } = await import("@/modules/payments/razorpay-client");
  vi.stubEnv("RAZORPAY_KEY_ID", "rzp_test_fixture");
  vi.stubEnv("RAZORPAY_KEY_SECRET", "fixture");
  let aborted = false;
  const request = vi.fn<typeof fetch>(
    async (_url, init) =>
      new Promise<Response>((_, reject) => {
        const fallback = setTimeout(
          () => reject(new Error("fixture timeout")),
          250,
        );
        init?.signal?.addEventListener(
          "abort",
          () => {
            clearTimeout(fallback);
            aborted = true;
            reject(init.signal?.reason);
          },
          { once: true },
        );
      }),
  );
  try {
    await expect(
      razorpay(10, request).orders.create({
        amount: 100,
        currency: "INR",
        receipt: "fixture",
        partial_payment: false,
      }),
    ).rejects.toThrow("did not confirm");
    expect(aborted).toBe(true);
    expect(request).toHaveBeenCalledTimes(1);
  } finally {
    vi.unstubAllEnvs();
  }
});
