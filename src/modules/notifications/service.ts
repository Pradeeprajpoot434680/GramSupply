import type { Prisma } from "@prisma/client";
import { providerConfiguration } from "@/config/environment";
import { queueEmail } from "@/modules/email/outbox";

export async function notify(
  tx: Prisma.TransactionClient,
  userId: string,
  type: string,
  title: string,
  message: string,
  resourceType: string,
  resourceId: string,
) {
  const notification = await tx.notification.create({
    data: { userId, type, title, message, resourceType, resourceId },
  });
  if (providerConfiguration().ENABLE_EMAIL_NOTIFICATIONS) {
    // Leave order data, support messages, and other private details in the authenticated application.
    await queueEmail(
      tx,
      userId,
      title,
      "Sign in to GramSupply to view this update.",
      { id: notification.id },
    );
  }
  return notification;
}
