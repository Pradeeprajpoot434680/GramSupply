import { configurationIssues } from "@/config/environment";
import { db } from "@/lib/db";
import { uploadsEnabled } from "@/modules/storage/service";

export async function readiness() {
  const configuration = configurationIssues().length === 0;
  let database = false,
    migrations = false;
  try {
    await db.$queryRaw`SELECT 1`;
    database = true;
    const [row] = await db.$queryRaw<{ ready: boolean }[]>`SELECT EXISTS (
     SELECT 1 FROM "_prisma_migrations" WHERE migration_name='20261208050000_commerce_maintenance' AND finished_at IS NOT NULL AND rolled_back_at IS NULL
   ) AND EXISTS (SELECT 1 FROM pg_extension WHERE extname='postgis') AND NOT EXISTS (SELECT 1 FROM "_prisma_migrations" WHERE finished_at IS NULL AND rolled_back_at IS NULL) AS ready`;
    migrations = row.ready;
  } catch {}
  return {
    ready: configuration && database && migrations,
    configuration,
    database,
    migrations,
    storageConfigured: uploadsEnabled(),
  };
}
