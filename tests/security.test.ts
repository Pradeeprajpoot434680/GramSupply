import { afterEach, describe, expect, it, vi } from "vitest";
import { boundedBody, jsonBody, sameOrigin } from "@/lib/checkout-api";
import { AppError } from "@/lib/errors";
import { privateRead } from "@/lib/private-api";

const url = "https://market.example.test/api/checkout/confirm";
afterEach(() => vi.unstubAllEnvs());

describe("API security boundaries", () => {
  it("accepts the canonical browser origin and native requests", () => {
    vi.stubEnv("NEXTAUTH_URL", "https://market.example.test");
    expect(() => sameOrigin(new Request(url))).not.toThrow();
    expect(() =>
      sameOrigin(
        new Request(url, { headers: { origin: new URL(url).origin } }),
      ),
    ).not.toThrow();
  });

  it("rejects browser mutations from another origin", async () => {
    vi.stubEnv("NEXTAUTH_URL", "https://market.example.test");
    for (const headers of [
      { origin: "null" },
      { origin: "https://other.example.test" },
      { "sec-fetch-site": "cross-site" },
      { "sec-fetch-site": "same-site" },
    ]) {
      const response = await privateRead(async () =>
        sameOrigin(
          new Request(url, {
            headers: new Headers(Object.entries(headers) as [string, string][]),
          }),
        ),
      );
      expect(response.status).toBe(403);
      expect(response.headers.get("cache-control")).toBe("private, no-store");
    }
  });

  it("enforces the body limit with and without an advertised length", async () => {
    for (const headers of [undefined, { "content-length": "9" }]) {
      const request = new Request(url, {
        method: "POST",
        body: "123456789",
        headers,
      });
      expect((await privateRead(() => boundedBody(request, 8))).status).toBe(
        413,
      );
    }
  });

  it("bounds JSON and requires the JSON media type", async () => {
    vi.stubEnv("NEXTAUTH_URL", "https://market.example.test");
    const request = new Request(url, { method: "POST", body: "{}" });
    expect((await privateRead(() => jsonBody(request))).status).toBe(415);
    const json = new Request(url, {
      method: "POST",
      body: '{"ok":true}',
      headers: { "content-type": "application/json; charset=utf-8" },
    });
    await expect(jsonBody(json)).resolves.toEqual({ ok: true });
  });

  it("provides Retry-After for a throttled API request", async () => {
    const response = await privateRead(async () => {
      throw new AppError("RATE_LIMITED", "Too many requests.", 15);
    });
    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("15");
  });
});
