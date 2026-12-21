import { setTimeout as delay } from "node:timers/promises";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const credential = readFileSync(".monitoring/metrics-secret", "utf8").trim();
const app = "http://127.0.0.1:3001";
const read = (url, options) =>
  fetch(url, {
    ...options,
    redirect: "manual",
    signal: AbortSignal.timeout(5000),
  });
async function waitFor(check, message, seconds = 45) {
  const deadline = Date.now() + seconds * 1000;
  do {
    try {
      const result = await check();
      if (result) return result;
    } catch {}
    await delay(1000);
  } while (Date.now() < deadline);
  throw new Error(message);
}
const unauthorized = await read(app + "/api/metrics");
assert.equal(
  unauthorized.status,
  401,
  "Metrics require the separate bearer credential.",
);
const metrics = await read(app + "/api/metrics", {
  headers: { Authorization: `Bearer ${credential}` },
});
assert.equal(metrics.status, 200);
const body = await metrics.text();
assert.match(body, /^gramsupply_node_resident_memory_bytes \d+/m);
assert.match(
  body,
  process.argv.includes("--database-unavailable")
    ? /^gramsupply_database_probe_up 0$/m
    : /^gramsupply_database_probe_up 1$/m,
);
if (!process.argv.includes("--database-unavailable")) {
  assert.match(body, /gramsupply_queue_due\{queue="mail"\}/);
  assert.match(body, /gramsupply_queue_dead_letters\{queue="storage"\}/);
}
console.log(
  "Verified authenticated application, runtime and database metrics.",
);

if (!process.argv.includes("--application-only")) {
  const credentialLine = readFileSync(".monitoring/grafana.env", "utf8").trim();
  const prefix = "GF_SECURITY_ADMIN_PASSWORD=";
  assert(credentialLine.startsWith(prefix));
  const grafanaAuth = Buffer.from(
    "admin:" + credentialLine.slice(prefix.length),
  ).toString("base64");
  for (const [name, url, options] of [
    ["Prometheus", "http://127.0.0.1:19090/-/ready"],
    [
      "Grafana provisioning",
      "http://127.0.0.1:13000/api/search?folderTitles=GramSupply",
      { headers: { Authorization: `Basic ${grafanaAuth}` } },
    ],
    ["Loki", "http://127.0.0.1:13100/ready"],
    ["Tempo", "http://127.0.0.1:13200/ready"],
    ["Alloy", "http://127.0.0.1:12346/-/ready"],
    ["Alertmanager", "http://127.0.0.1:19093/-/ready"],
    ["Node Exporter", "http://127.0.0.1:19100/metrics"],
  ]) {
    const response = await waitFor(async () => {
      const result = await read(url, options);
      return result.ok ? result : null;
    }, `${name} did not report ready.`);
    if (name === "Grafana provisioning")
      assert(
        (await response.json()).some(
          ({ uid }) => uid === "gramsupply-overview",
        ),
      );
    console.log(`Verified ${name}.`);
  }
  const probe = new URL("http://127.0.0.1:19115/probe");
  probe.search = new URLSearchParams({
    module: "http_local",
    target: app + "/api/health",
  });
  assert.match(await (await read(probe)).text(), /^probe_success 1$/m);
  console.log("Verified the independent local liveness probe.");

  const sample = await read(
    app + "/api/orders/mine?q=private-monitoring-fixture",
  );
  assert.equal(sample.status, 401);
  const requestId = sample.headers.get("x-request-id");
  assert.match(requestId ?? "", /^[a-f0-9-]{36}$/);

  const query = new URL("http://127.0.0.1:19090/api/v1/query");
  query.searchParams.set(
    "query",
    'gramsupply_database_probe_up{job="gramsupply-app"}',
  );
  await waitFor(async () => {
    const response = await read(query);
    const payload = await response.json();
    return payload.data?.result?.some(({ value }) => value[1] === "1");
  }, "Prometheus did not collect an authenticated database gauge.");
  console.log("Verified an authenticated Prometheus scrape.");

  const logs = new URL("http://127.0.0.1:13100/loki/api/v1/query_range");
  logs.searchParams.set("query", `{service="gramsupply"} |= "${requestId}"`);
  logs.searchParams.set("limit", "10");
  const logged = await waitFor(async () => {
    const payload = await (await read(logs)).json();
    return payload.data?.result
      ?.flatMap(({ values }) => values.map(([, line]) => JSON.parse(line)))
      .find(
        (event) =>
          event.event === "api_request_completed" &&
          event.requestId === requestId &&
          event.traceId,
      );
  }, "Loki did not receive the sampled access event. Enable access logging and traces for this check.");
  assert(!JSON.stringify(logged).includes("private-monitoring-fixture"));
  assert.match(logged.traceId, /^[a-f0-9]{32}$/);
  console.log(
    "Verified Alloy and Loki ingested a correlated access event without the query value.",
  );

  await waitFor(async () => {
    const response = await read(
      `http://127.0.0.1:13200/api/traces/${logged.traceId}`,
      {
        headers: { Accept: "application/json" },
      },
    );
    if (!response.ok) return false;
    const trace = await response.text();
    return (
      trace.includes("gramsupply.api.orders") &&
      !trace.includes("private-monitoring-fixture")
    );
  }, "Tempo did not return the corresponding fixed-name trace.");
  console.log("Verified end-to-end trace export and retrieval from Tempo.");
}
