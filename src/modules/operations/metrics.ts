import { operationalLog } from "./log";

export type ApiOperation =
  "marketplace" | "orders" | "checkout" | "scheduled_job";
const buckets = [0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2, 5] as const;
type Measurement = { count: number; sum: number; counts: number[] };
const globalMetrics = globalThis as typeof globalThis & {
  gramsupplyMeasurements?: Map<string, Measurement>;
};
const measurements = (globalMetrics.gramsupplyMeasurements ??= new Map());

export function observeApi(
  operation: ApiOperation,
  status: number,
  ms: number,
  requestId: string,
) {
  if (process.env.PERF_LOG_SLOW === "true" && ms >= 500)
    operationalLog("warn", "slow_api_operation", {
      operation,
      requestId,
      durationMs: Math.round(ms),
    });
  if (process.env.PERF_METRICS_ENABLED !== "true") return;
  const key = `${operation}:${Math.floor(status / 100)}xx`;
  let entry = measurements.get(key);
  if (!entry) {
    entry = { count: 0, sum: 0, counts: buckets.map(() => 0) };
    measurements.set(key, entry);
  }
  const seconds = ms / 1000;
  entry.count++;
  entry.sum += seconds;
  buckets.forEach((bucket, index) => {
    if (seconds <= bucket) entry.counts[index]++;
  });
}

export function metricsText() {
  const rows = [
    "# HELP gramsupply_api_duration_seconds Request duration measured in the API handler.",
    "# TYPE gramsupply_api_duration_seconds histogram",
  ];
  for (const [key, entry] of measurements) {
    const [operation, status] = key.split(":");
    const labels = `operation="${operation}",status_class="${status}"`;
    const metric = "gramsupply_api_duration_seconds";
    buckets.forEach((bucket, index) =>
      rows.push(
        `${metric}_bucket{${labels},le="${bucket}"} ${entry.counts[index]}`,
      ),
    );
    rows.push(
      `${metric}_bucket{${labels},le="+Inf"} ${entry.count}`,
      `${metric}_count{${labels}} ${entry.count}`,
      `${metric}_sum{${labels}} ${entry.sum}`,
    );
  }
  return rows.join("\n") + "\n";
}
