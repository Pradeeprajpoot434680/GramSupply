import { Prisma } from "@prisma/client";
import { reconcileInventory } from "@/modules/inventory/reconciliation";
import { reconcileLedger } from "@/modules/finance/settlements";
import { connect, type DatabaseTarget } from "../backup/local-target";
import type { Manifest } from "../backup/manifest";
import { references } from "../backup/objects";

export async function recoveryCounts(
  tx: Pick<Prisma.TransactionClient, "$queryRaw">,
) {
  const [row] = await tx.$queryRaw<Record<string, number>[]>`
    SELECT (SELECT count(*)::int FROM "User") AS users,
      (SELECT count(*)::int FROM "Store") AS stores,
      (SELECT count(*)::int FROM "StoreProduct") AS listings,
      (SELECT count(*)::int FROM "Order") AS orders,
      (SELECT count(*)::int FROM "Payment") AS payments,
      (SELECT count(*)::int FROM "Refund") AS refunds,
      (SELECT count(*)::int FROM "InventoryReservation") AS reservations,
      (SELECT count(*)::int FROM "Delivery") AS deliveries,
      (SELECT count(*)::int FROM "SellerPayable") AS payables,
      (SELECT count(*)::int FROM "DeliveryEarning") AS earnings,
      (SELECT count(*)::int FROM "Settlement") AS settlements,
      (SELECT count(*)::int FROM "LedgerTransaction") AS journals,
      (SELECT count(*)::int FROM "LedgerEntry") AS journalLines,
      (SELECT count(*)::int FROM "EmailOutbox") AS mail,
      (SELECT count(*)::int FROM "StorageDeletion") AS storageJobs,
      (SELECT count(*)::int FROM "_prisma_migrations" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL) AS migrations`;
  return row;
}

export async function verifyRecoveredDatabase(
  target: DatabaseTarget,
  manifest: Manifest,
) {
  if (!manifest.database || !manifest.databaseCounts)
    throw new Error("Recovery verification requires a database backup.");
  const db = connect(target);
  try {
    return await db.$transaction(
      async (tx) => {
        await tx.$executeRaw`SET TRANSACTION READ ONLY`;
        const [state] = await tx.$queryRaw<
          {
            name: string;
            postgis: boolean;
            rls: number;
            triggers: number;
            incomplete: boolean;
          }[]
        >`
        SELECT current_database() AS name,
        EXISTS (SELECT 1 FROM pg_extension WHERE extname='postgis') AS postgis,
        (SELECT count(*)::int FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
          WHERE n.nspname='public' AND c.relrowsecurity AND c.relname IN
            ('User','Payment','Order','SupportTicket','EmailOutbox','LedgerEntry','WebSession')) AS rls,
        (SELECT count(*)::int FROM pg_trigger t JOIN pg_class c ON t.tgrelid=c.oid
          JOIN pg_namespace n ON n.oid=c.relnamespace
          WHERE n.nspname='public' AND c.relname='LedgerEntry' AND t.tgenabled='O'
            AND t.tgname IN ('ledger_entries_immutable','ledger_entry_posting_boundary','ledger_entry_balanced')) AS triggers,
        EXISTS (SELECT 1 FROM "_prisma_migrations" WHERE finished_at IS NULL AND rolled_back_at IS NULL) AS incomplete`;
        if (
          state.name !== target.name ||
          !state.postgis ||
          state.rls !== 7 ||
          state.triggers !== 3 ||
          state.incomplete
        )
          throw new Error("Recovered database schema integrity check failed.");
        const counts = await recoveryCounts(tx);
        const pairs = Object.entries(manifest.databaseCounts!);
        if (
          !counts.migrations ||
          pairs.length !== Object.keys(counts).length ||
          pairs.some(([name, value]) => counts[name] !== value)
        )
          throw new Error(
            "Recovered database counts differ from the archive snapshot.",
          );
        if (manifest.objects) {
          const paths = new Set((await references(tx)).map(({ key }) => key));
          if (
            paths.size !== manifest.objects.length ||
            manifest.objects.some(({ key }) => !paths.has(key))
          )
            throw new Error(
              "Recovered database and storage references differ.",
            );
        }
        const inventory = await reconcileInventory(tx);
        const finance = await reconcileLedger(tx);
        if (inventory.length || finance.length)
          throw new Error("Recovered inventory or ledger does not reconcile.");
        return {
          counts,
          postgis: true,
          rlsTables: state.rls,
          ledgerTriggers: state.triggers,
          inventoryFindings: 0,
          financeFindings: 0,
        };
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
        timeout: 30_000,
      },
    );
  } finally {
    await db.$disconnect();
  }
}
