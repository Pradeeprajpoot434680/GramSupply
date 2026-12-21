import "dotenv/config";
import { setTimeout as delay } from "node:timers/promises";
import { db } from "@/lib/db";
import { isLocalApplication } from "@/config/environment";
import { executeJob, jobNames, type JobName } from "@/modules/operations/jobs";

const intervals: Record<JobName, number> = {
  mail: 30_000,
  "expire-checkouts": 60_000,
  delivery: 60_000,
  "storage-cleanup": 60_000,
  "provider-reconciliation": 5 * 60_000,
  reconciliation: 60 * 60_000,
  "auth-retention": 60 * 60_000,
};

async function main() {
  if (!isLocalApplication())
    throw new Error(
      "Use authenticated scheduler endpoints for hosted environments.",
    );
  const args = process.argv.slice(2);
  const watch = args.includes("--watch");
  const names = args.filter((arg) => arg !== "--watch");
  if (names.some((value) => !jobNames.includes(value as JobName)))
    throw new Error("Unknown job name.");
  const jobs = names.length ? [...new Set(names as JobName[])] : jobNames;
  const stopping = new AbortController();
  const stop = () => stopping.abort();
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  const nextRun = new Map<JobName, number>();
  try {
    do {
      for (const job of jobs) {
        if (stopping.signal.aborted) break;
        if ((nextRun.get(job) ?? 0) > Date.now()) continue;
        try {
          const result = await executeJob(job);
          console.log(job, result.status);
          if (!watch && result.status === "FAILED") process.exitCode = 1;
        } catch {
          console.error(job, "FAILED");
          if (!watch) process.exitCode = 1;
        } finally {
          nextRun.set(job, Date.now() + intervals[job]);
        }
      }
      if (watch && !stopping.signal.aborted)
        await delay(1000, undefined, { signal: stopping.signal }).catch(
          (error: unknown) => {
            if (!stopping.signal.aborted) throw error;
          },
        );
    } while (watch && !stopping.signal.aborted);
  } finally {
    process.off("SIGINT", stop);
    process.off("SIGTERM", stop);
  }
}

main()
  .catch((error: unknown) => {
    console.error(
      error instanceof Error ? error.message : "Job execution failed.",
    );
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
