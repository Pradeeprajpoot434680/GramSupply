import { db } from "@/lib/db";
import { dispatchJobs } from "./dispatch";
import { reconcileLedger } from "@/modules/finance/settlements";

export async function runDeliveryJobs() {
  const dispatch = await dispatchJobs();
  const now = new Date();
  const [verifications, payables, earnings, stale, discrepancies] =
    await Promise.all([
      db.deliveryVerification.updateMany({
        where: {
          expiresAt: { lte: now },
          verifiedAt: null,
          invalidatedAt: null,
        },
        data: { invalidatedAt: now },
      }),
      db.sellerPayable.updateMany({
        where: { status: "PENDING", availableAt: { lte: now } },
        data: { status: "AVAILABLE" },
      }),
      db.deliveryEarning.updateMany({
        where: { status: "PENDING", availableAt: { lte: now } },
        data: { status: "AVAILABLE" },
      }),
      db.deliveryPersonProfile.count({
        where: {
          availabilityStatus: { not: "OFFLINE" },
          OR: [
            { locationUpdatedAt: null },
            { locationUpdatedAt: { lt: new Date(Date.now() - 20 * 60_000) } },
          ],
        },
      }),
      reconcileLedger(),
    ]);
  return {
    ...dispatch,
    expiredCodes: verifications.count,
    releasedPayables: payables.count,
    releasedEarnings: earnings.count,
    stalePartners: stale,
    ledgerDiscrepancies: discrepancies.length,
  };
}
