import { settlementSimulation } from "@/config/environment";
import { requireRole } from "@/lib/authorization";
import { sameOrigin, jsonBody } from "@/lib/checkout-api";
import { privateRead } from "@/lib/private-api";
import { missing } from "@/lib/trade";
import { simulateSettlement } from "@/modules/finance/settlements";
import { z } from "zod";
export function POST(
  request: Request,
  { params }: { params: Promise<{ settlementId: string }> },
) {
  return privateRead(async () => {
    if (!settlementSimulation()) missing("Settlement simulator");
    sameOrigin(request);
    const actor = await requireRole("ADMIN");
    const { outcome } = z
      .object({ outcome: z.enum(["success", "failure", "pending", "cancel"]) })
      .strict()
      .parse(await jsonBody(request));
    await simulateSettlement(actor, (await params).settlementId, outcome);
    return { updated: true };
  });
}
