import { providerConfiguration } from "@/config/environment";
import { queueEmail } from "@/modules/email/outbox";
import { db } from "@/lib/db";
import type { PublicRole } from "./roles";

export function createAccount(data: {
  name: string;
  email: string;
  phone: string;
  passwordHash: string;
  role: PublicRole;
}) {
  return db.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        ...data,
        status: data.role === "SHOPKEEPER" ? "ACTIVE" : "PENDING_VERIFICATION",
      },
      select: { id: true, role: true },
    });
    if (data.role === "SHOPKEEPER")
      await tx.shopkeeperProfile.create({ data: { userId: user.id } });
    if (data.role === "WHOLESALER")
      await tx.wholesalerProfile.create({ data: { userId: user.id } });
    if (data.role === "DELIVERY_PERSON")
      await tx.deliveryPersonProfile.create({ data: { userId: user.id } });
    if (providerConfiguration().ENABLE_EMAIL_NOTIFICATIONS)
      await queueEmail(
        tx,
        user.id,
        "Welcome to GramSupply",
        "Sign in to set up your GramSupply account.",
      );
    return user;
  });
}
