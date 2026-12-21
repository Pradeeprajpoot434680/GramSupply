import "dotenv/config";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { reconcileInventory } from "@/modules/inventory/reconciliation";
import { reconcileLedger } from "@/modules/finance/settlements";

async function main() {
  try {
    const result = await db.$transaction(
      async (tx) => {
        await tx.$executeRaw`SET TRANSACTION READ ONLY`;
        return {
          inventory: await reconcileInventory(tx),
          finance: await reconcileLedger(tx),
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
    const { inventory, finance } = result;
    console.log(JSON.stringify(result, null, 2));
    if (inventory.length || finance.length) process.exitCode = 1;
  } catch {
    console.error(
      "The consistency check could not read the configured database.",
    );
    process.exitCode = 1;
  } finally {
    await db.$disconnect();
  }
}
void main();
