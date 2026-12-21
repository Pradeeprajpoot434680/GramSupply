import "dotenv/config";
import { configurationIssues } from "@/config/environment";
import { db } from "@/lib/db";
import { integrationStatus } from "@/modules/operations/integrations";

async function main() {
  const issues = configurationIssues();
  if (issues.length) {
    for (const issue of issues) console.error(`[FAIL] ${issue}`);
    process.exitCode = 1;
    return;
  }
  const rows = await integrationStatus(true);
  for (const row of rows)
    console.log(
      `[${row.status}] ${row.name} · ${row.provider} · ${row.detail}`,
    );
  if (rows.some((row) => ["DEGRADED", "NOT_CONFIGURED"].includes(row.status)))
    process.exitCode = 1;
}
main()
  .catch(() => {
    console.error("Integration check failed.");
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
