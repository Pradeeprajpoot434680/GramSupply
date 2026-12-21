import { afterEach, expect, it, vi } from "vitest";
import { GET } from "@/app/api/metrics/route";
import { privateRead } from "@/lib/private-api";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

it("hides monitoring on hosted environments and rejects anonymous local scrapes", async () => {
  const secret = "fixture-monitoring-authentication-only";
  vi.stubEnv("PERF_METRICS_ENABLED", "true");
  vi.stubEnv("METRICS_SECRET", secret);
  vi.stubEnv("APP_ENV", "staging");
  expect(
    (
      await GET(
        new Request("https://fixture.example.test/api/metrics", {
          headers: { Authorization: `Bearer ${secret}` },
        }),
      )
    ).status,
  ).toBe(404);
  vi.stubEnv("APP_ENV", "development");
  expect(
    (await GET(new Request("http://127.0.0.1:3001/api/metrics"))).status,
  ).toBe(401);
});

it("correlates a controlled internal exception without leaking its details", async () => {
  vi.stubEnv("LOG_FORMAT", "json");
  const logger = vi.spyOn(console, "error").mockImplementation(() => undefined);
  const result = await privateRead(async () => {
    throw new Error("private fixture detail");
  }, "orders");
  expect(result.status).toBe(500);
  expect(logger).toHaveBeenCalledTimes(1);
  expect(JSON.parse(String(logger.mock.calls[0][0]))).toMatchObject({
    schema: "gramsupply.operational.v1",
    event: "api_request_failed",
    requestId: result.headers.get("x-request-id"),
  });
  expect(String(logger.mock.calls[0][0])).not.toContain(
    "private fixture detail",
  );
  expect(await result.text()).not.toContain("private fixture detail");
});
