import { spawnSync } from "node:child_process";
import { mkdirSync, renameSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

if (process.argv.length !== 3 || process.argv[2] !== "--consistent-window")
  throw new Error("Run this command from the authorized backup window.");

const directory = resolve(".monitoring/backup");
const metricFile = (name, metrics) => {
  mkdirSync(directory, { recursive: true });
  const temporary = join(directory, `${name}.${process.pid}.tmp`);
  writeFileSync(temporary, metrics.join("\n") + "\n", { mode: 0o644 });
  renameSync(temporary, join(directory, `${name}.prom`));
};

const started = Date.now();
const backup = spawnSync("pnpm", ["backup:all", "--consistent-window"], {
  stdio: "inherit",
});
const finished = Date.now();
if (backup.status === 0)
  metricFile("last-verified", [
    `gramsupply_backup_snapshot_timestamp_seconds ${Math.floor(started / 1000)}`,
    `gramsupply_backup_last_verified_timestamp_seconds ${Math.floor(finished / 1000)}`,
  ]);

metricFile("last-run", [
  `gramsupply_backup_last_run_success ${Number(backup.status === 0)}`,
  `gramsupply_backup_last_run_duration_seconds ${(finished - started) / 1000}`,
]);

process.exitCode = backup.status === 0 ? 0 : 1;
