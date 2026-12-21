import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requirePerformanceDatabase } from "./database";

async function main() {
  await requirePerformanceDatabase();
  const nearby = Prisma.sql`SELECT * FROM public.gramsupply_eligible_stores(74.6399,26.4499,25)`;
  const matches = Prisma.sql`
    SELECT sp.id,sp."storeId",n."distanceKm",p.name
    FROM nearby n JOIN "StoreProduct" sp ON sp."storeId"=n.id
    JOIN "MasterProduct" p ON p.id=sp."productId"
    JOIN active_categories ac ON ac.id=p."categoryId"
    JOIN "Category" c ON c.id=p."categoryId"
    LEFT JOIN "Brand" b ON b.id=p."brandId"
    WHERE p."isActive" AND (b.id IS NULL OR b."isActive") AND sp.status='ACTIVE'
      AND sp."sellableStock">=sp."minimumOrderQuantity"`;
  const cte = Prisma.sql`WITH RECURSIVE active_categories AS (
    SELECT id FROM "Category" WHERE "parentId" IS NULL AND "isActive"
    UNION SELECT c.id FROM "Category" c JOIN active_categories a ON c."parentId"=a.id WHERE c."isActive"
  ), nearby AS (${nearby})`;
  const queries = {
    geo: nearby,
    geoPredicate: Prisma.sql`SELECT id FROM "Store"
      WHERE status='ACTIVE' AND "verificationStatus"='VERIFIED'
      AND ST_DWithin(location, ST_SetSRID(ST_MakePoint(74.6399,26.4499),4326)::geography, 25000)`,
    separatePage: Prisma.sql`${cte} SELECT * FROM (${matches}) m ORDER BY "distanceKm",name,id LIMIT 20`,
    separateTotals: Prisma.sql`${cte} SELECT count(*),count(DISTINCT "storeId") FROM (${matches}) m`,
    sharedPageAndTotals: Prisma.sql`${cte}, matched AS MATERIALIZED (${matches}),
      totals AS (SELECT count(*),count(DISTINCT "storeId") FROM matched)
      SELECT * FROM totals LEFT JOIN LATERAL (
       SELECT * FROM matched ORDER BY "distanceKm",name,id LIMIT 20
      ) m ON true ORDER BY "distanceKm",name,id`,
  };
  await db.$transaction(
    async (tx) => {
      await tx.$executeRaw`SET TRANSACTION READ ONLY`;
      await tx.$executeRaw`SET LOCAL statement_timeout = '5s'`;
      await tx.$executeRaw`SET LOCAL search_path = pg_catalog, public, extensions`;
      for (const [name, query] of Object.entries(queries)) {
        await tx.$queryRaw(query);
        const plan = await tx.$queryRaw<
          { "QUERY PLAN": string }[]
        >`EXPLAIN (ANALYZE, BUFFERS) ${query}`;
        console.log(
          name + "\n" + plan.map((line) => line["QUERY PLAN"]).join("\n"),
        );
      }
    },
    { timeout: 30_000 },
  );
}
main()
  .catch((error: unknown) => {
    console.error(
      error instanceof Error
        ? error.message
        : "Read-only query diagnostic failed.",
    );
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
