import { db } from "@/lib/db";
import { requirePerformanceDatabase } from "../helpers/database";

async function main() {
  await requirePerformanceDatabase();
  const [stores] = await db.$queryRaw<
    { count: number }[]
  >`SELECT count(*)::int AS count FROM "Store" WHERE status='ACTIVE'`;
  if (!stores.count) throw new Error("Seed the fictional demo first.");
  const counts = await db.$transaction(
    async (tx) => {
      const stores = await tx.$executeRaw`
      WITH template AS (
        SELECT * FROM "Store" WHERE status='ACTIVE' AND "verificationStatus"='VERIFIED'
          AND slug NOT LIKE 'perf-fixture-%' ORDER BY slug LIMIT 1
      )
      INSERT INTO "Store" (id,"ownerId",name,slug,"contactName","contactPhone","contactEmail",
        "addressLine1",district,state,"postalCode",latitude,longitude,"verificationStatus",status,"updatedAt")
      SELECT md5('gramsupply-perf-store-'||n)::uuid,t."ownerId",'Fictional Performance Store '||n,
        'perf-fixture-'||n,'Performance fixture','0000000000','fixture@example.test',
        'Fictional address',t.district,t.state,t."postalCode",
        CASE WHEN n <= 300 THEN 26.4499 + ((n % 60)-30)*0.002 ELSE 21 + (n % 70)*0.04 END,
        CASE WHEN n <= 300 THEN 74.6399 + ((n % 50)-25)*0.002 ELSE 70 + (n % 120)*0.03 END,
        'VERIFIED','ACTIVE',NOW()
      FROM template t CROSS JOIN generate_series(1, 2000) n
      ON CONFLICT (id) DO NOTHING`;
      const listings = await tx.$executeRaw`
      WITH products AS (
        SELECT id FROM "MasterProduct" WHERE "isActive" ORDER BY sku LIMIT 12
      ), inserted AS (
        INSERT INTO "StoreProduct" (id,"storeId","productId","sellingPrice","deliveryCost",
          "availableStock","updatedAt")
        SELECT md5('gramsupply-perf-listing-'||s.id||p.id)::uuid,s.id,p.id,200,5,50,NOW()
        FROM "Store" s CROSS JOIN products p WHERE s.slug LIKE 'perf-fixture-%'
        ON CONFLICT (id) DO NOTHING
        RETURNING id,"availableStock","storeId"
      )
      INSERT INTO "InventoryMovement" (id,"storeProductId","movementType",quantity,
        "previousStock","newStock","performedBy")
      SELECT md5('gramsupply-perf-movement-'||i.id)::uuid,i.id,
        'INITIAL_STOCK',i."availableStock",0,i."availableStock",s."ownerId"
      FROM inserted i JOIN "Store" s ON s.id=i."storeId"`;
      return { stores, listings };
    },
    { timeout: 30_000 },
  );
  console.log(JSON.stringify(counts));
}
main()
  .catch((error: unknown) => {
    console.error(
      error instanceof Error ? error.message : "Performance seed failed.",
    );
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
