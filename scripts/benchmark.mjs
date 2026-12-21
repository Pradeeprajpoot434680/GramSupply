import { performance } from "node:perf_hooks";

const origin = new URL(process.argv[2] || "http://localhost:3001");
if (!["127.0.0.1", "localhost", "[::1]"].includes(origin.hostname))
  throw new Error("Use an authorized loopback application.");
const paths = ["/", "/api/health", "/api/health/ready"];
for (const path of paths) {
  const url = new URL(path, origin);
  const sample = async () => {
    const start = performance.now();
    const response = await fetch(url, { signal: AbortSignal.timeout(10000) });
    const bytes = (await response.arrayBuffer()).byteLength;
    if (!response.ok) throw new Error(`${path} returned ${response.status}`);
    return { ms: performance.now() - start, bytes };
  };
  await sample();
  const rows = [];
  for (let i = 0; i < 20; i++) rows.push(await sample());
  const durations = rows.map((row) => row.ms).sort((a, b) => a - b);
  const percentile = (p) =>
    durations[Math.ceil(durations.length * p) - 1].toFixed(1);
  console.log(
    JSON.stringify({
      path,
      requests: rows.length,
      p50Ms: percentile(0.5),
      p95Ms: percentile(0.95),
      bodyBytes: rows[0].bytes,
    }),
  );
}
