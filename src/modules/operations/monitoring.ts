import { db } from "@/lib/db";
import { metricsText } from "./metrics";

const prefix = "gramsupply_";
const queueNames = ["mail", "storage"] as const;

export async function monitoringSnapshot() {
  const rows = [metricsText().trimEnd()];
  const usage = process.memoryUsage();
  const cpu = process.cpuUsage();
  const gauge = (name: string, value: number) => {
    rows.push(`# TYPE ${prefix}${name} gauge`, `${prefix}${name} ${value}`);
  };
  gauge("node_resident_memory_bytes", usage.rss);
  gauge("node_heap_used_bytes", usage.heapUsed);
  gauge("node_uptime_seconds", process.uptime());
  rows.push(
    "# TYPE gramsupply_node_cpu_seconds_total counter",
    `gramsupply_node_cpu_seconds_total{mode="user"} ${cpu.user / 1e6}`,
    `gramsupply_node_cpu_seconds_total{mode="system"} ${cpu.system / 1e6}`,
  );

  try {
    const snapshot = await db.$transaction(
      async (tx) => {
        await tx.$executeRaw`SET TRANSACTION READ ONLY`;
        await tx.$executeRaw`SET LOCAL statement_timeout = '750ms'`;
        const [database] = await tx.$queryRaw<
          { connections: number; locked: number }[]
        >`
        SELECT count(*)::int AS connections,
               count(*) FILTER (WHERE wait_event_type='Lock')::int AS locked
        FROM pg_stat_activity WHERE datname=current_database()`;
        const queues = await tx.$queryRaw<
          {
            queue: string;
            due: number;
            dead: number;
            expired: number;
            oldest: number;
          }[]
        >`
        SELECT 'mail' AS queue,
          count(*) FILTER (WHERE "deadAt" IS NULL AND "availableAt"<=NOW()
            AND ("leaseUntil" IS NULL OR "leaseUntil"<=NOW()))::int AS due,
          count(*) FILTER (WHERE "deadAt" IS NOT NULL)::int AS dead,
          count(*) FILTER (WHERE "deadAt" IS NULL AND "leaseUntil"<=NOW())::int AS expired,
          COALESCE(GREATEST(0,extract(epoch FROM NOW()-min("availableAt")
            FILTER (WHERE "deadAt" IS NULL AND ("leaseUntil" IS NULL OR "leaseUntil"<=NOW())))),0)::float8 AS oldest
        FROM "EmailOutbox" WHERE "sentAt" IS NULL AND "discardedAt" IS NULL
        UNION ALL
        SELECT 'storage',
          count(*) FILTER (WHERE "deadAt" IS NULL AND "availableAt"<=NOW()
            AND ("leaseUntil" IS NULL OR "leaseUntil"<=NOW()))::int,
          count(*) FILTER (WHERE "deadAt" IS NOT NULL)::int,
          count(*) FILTER (WHERE "deadAt" IS NULL AND "leaseUntil"<=NOW())::int,
          COALESCE(GREATEST(0,extract(epoch FROM NOW()-min("availableAt")
            FILTER (WHERE "deadAt" IS NULL AND ("leaseUntil" IS NULL OR "leaseUntil"<=NOW())))),0)::float8
        FROM "StorageDeletion"`;
        const [reconcile] = await tx.$queryRaw<
          { failures: number; timestamp: number }[]
        >`
        SELECT "failedCount" AS failures,extract(epoch FROM "completedAt")::float8 AS timestamp
        FROM "JobExecution" WHERE "jobName"='reconciliation'
          AND "completedAt" IS NOT NULL AND result IS NOT NULL
        ORDER BY "startedAt" DESC LIMIT 1`;
        return { database, queues, reconcile };
      },
      { maxWait: 750, timeout: 3000 },
    );
    gauge("database_probe_up", 1);
    gauge("database_connections", snapshot.database.connections);
    gauge("database_lock_waiters", snapshot.database.locked);
    for (const metric of [
      "queue_due",
      "queue_dead_letters",
      "queue_expired_leases",
      "queue_oldest_due_seconds",
    ])
      rows.push(`# TYPE ${prefix}${metric} gauge`);
    for (const item of snapshot.queues) {
      if (!queueNames.some((name) => name === item.queue)) continue;
      const label = `{queue="${item.queue}"}`;
      rows.push(
        `${prefix}queue_due${label} ${item.due}`,
        `${prefix}queue_dead_letters${label} ${item.dead}`,
        `${prefix}queue_expired_leases${label} ${item.expired}`,
        `${prefix}queue_oldest_due_seconds${label} ${item.oldest}`,
      );
    }
    if (snapshot.reconcile) {
      gauge("ledger_reconciliation_findings", snapshot.reconcile.failures);
      gauge(
        "ledger_reconciliation_timestamp_seconds",
        snapshot.reconcile.timestamp,
      );
    }
  } catch {
    gauge("database_probe_up", 0);
  }
  return rows.join("\n") + "\n";
}
