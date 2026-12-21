import http from "k6/http";
import { check, sleep } from "k6";

const origin = __ENV.PERF_ORIGIN;
if (!/^http:\/\/(?:127\.0\.0\.1|localhost):[0-9]{1,5}$/.test(origin ?? ""))
  throw new Error(
    "Use an isolated loopback development app and set PERF_ORIGIN.",
  );
if (__ENV.PERF_CONFIRM !== "fixture-only")
  throw new Error(
    "Set PERF_CONFIRM=fixture-only after verifying the target database.",
  );
const mode = __ENV.PERF_MODE ?? "smoke";
const profiles = {
  smoke: { vus: 1, duration: "8s" },
  load: { vus: 5, duration: "20s" },
  stress: {
    stages: [
      { duration: "10s", target: 5 },
      { duration: "10s", target: 10 },
      { duration: "10s", target: 0 },
    ],
  },
  spike: {
    stages: [
      { duration: "5s", target: 1 },
      { duration: "1s", target: 10 },
      { duration: "8s", target: 10 },
      { duration: "6s", target: 0 },
    ],
  },
  soak: { vus: 3, duration: "60s" },
};
if (!Object.hasOwn(profiles, mode)) throw new Error("Unknown fixture profile.");
export const options = {
  ...profiles[mode],
  discardResponseBodies: true,
  summaryTrendStats: ["avg", "p(50)", "p(95)", "p(99)", "max"],
  thresholds: {
    http_req_failed: ["rate<0.01"],
    http_req_duration: ["p(95)<750"],
  },
};

const routes = ["/", "/api/health", "/api/health/ready"];
if (__ENV.PERF_FIXTURE_TOKEN)
  routes.push(
    "/api/marketplace/categories",
    "/api/marketplace/stores?pageSize=10",
    "/api/marketplace/products?pageSize=10",
    "/api/orders/mine?cursor=start&pageSize=10",
  );
export default function readFixtureRoute() {
  const path = routes[(__ITER + __VU) % routes.length];
  const headers =
    path.includes("/marketplace/") || path.includes("/orders/")
      ? { Authorization: `Bearer ${__ENV.PERF_FIXTURE_TOKEN}` }
      : {};
  const response = http.get(origin + path, {
    headers,
    tags: { route: path },
    timeout: "5s",
    redirects: 0,
  });
  check(response, { "success status": (result) => result.status === 200 });
  sleep(0.2);
}
