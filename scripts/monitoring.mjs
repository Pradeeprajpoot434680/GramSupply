import { randomBytes } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

const action = process.argv[2];
const args = [
  "compose",
  "-p",
  "gramsupply-monitoring",
  "-f",
  "compose.monitoring.yaml",
  "--profile",
  "monitoring",
];

function provision(path, contents, mode) {
  try {
    writeFileSync(path, contents, { flag: "wx", mode });
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
  }
}
function docker(extra) {
  const result = spawnSync("docker", [...args, ...extra], { stdio: "inherit" });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}
if (!["up", "down", "status", "validate"].includes(action))
  throw new Error("Expected up, down, status, or validate.");

if (action === "up" || action === "validate") {
  if (process.platform !== "linux")
    throw new Error(
      "The loopback monitoring profile requires Linux Docker host networking.",
    );
  mkdirSync(".monitoring", { mode: 0o700, recursive: true });
  provision(
    ".monitoring/metrics-secret",
    randomBytes(32).toString("hex"),
    0o444,
  );
  provision(
    ".monitoring/grafana.env",
    `GF_SECURITY_ADMIN_PASSWORD=${randomBytes(24).toString("hex")}\n`,
    0o600,
  );
  provision(".monitoring/app.log", "", 0o644);
}
if (action === "up") docker(["up", "-d"]);
if (action === "down") docker(["stop"]);
if (action === "status") docker(["ps", "--all"]);
if (action === "validate") {
  docker(["config", "--quiet"]);
  docker([
    "run",
    "--rm",
    "--no-deps",
    "--entrypoint",
    "/bin/promtool",
    "prometheus",
    "check",
    "config",
    "/etc/prometheus/prometheus.yml",
  ]);
  docker([
    "run",
    "--rm",
    "--no-deps",
    "--entrypoint",
    "/bin/amtool",
    "alertmanager",
    "check-config",
    "/etc/alertmanager/alertmanager.yml",
  ]);
  docker([
    "run",
    "--rm",
    "--no-deps",
    "--entrypoint",
    "/bin/promtool",
    "prometheus",
    "test",
    "rules",
    "/etc/prometheus/alert-tests.yml",
  ]);
}
