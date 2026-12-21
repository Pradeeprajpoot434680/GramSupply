import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { audit } from "@/modules/audit/service";
import { assertRole } from "@/modules/users/policy";
import { withActor, type Actor } from "@/modules/users/repository";
import { z } from "zod";

const key = "commerce.maintenance";
export const maintenanceMessage =
  "New commerce activity is paused for maintenance. Try again shortly.";

export async function commerceMaintenance() {
  return (
    (
      await db.platformSetting.findUnique({
        where: { key },
        select: { value: true },
      })
    )?.value === "true"
  );
}

export async function assertCommerceWritable(tx: Prisma.TransactionClient) {
  const [row] = await tx.$queryRaw<{ value: string }[]>`
    SELECT value FROM "PlatformSetting" WHERE key = ${key} FOR SHARE`;
  if (row?.value !== "false")
    throw new AppError("SERVICE_UNAVAILABLE", maintenanceMessage, 60);
}

export function setCommerceMaintenance(actor: Actor, input: unknown) {
  assertRole(actor.role, ["ADMIN"]);
  const { enabled, reason } = z
    .object({
      enabled: z.boolean(),
      reason: z.string().trim().min(8).max(300),
    })
    .strict()
    .parse(input);
  return withActor(actor, async (tx) => {
    await tx.platformSetting.update({
      where: { key },
      data: { value: String(enabled), updatedBy: actor.id },
    });
    await audit(
      tx,
      actor.id,
      "COMMERCE_MAINTENANCE_UPDATED",
      "PlatformSetting",
      key,
      {
        enabled,
        reason,
      },
    );
  });
}
