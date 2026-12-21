import { randomUUID } from "node:crypto";
import { AppError } from "@/lib/errors";
import { conflict, idSchema, missing, slugify } from "@/lib/trade";
import { assertRole } from "@/modules/users/policy";
import { withActor, type Actor } from "@/modules/users/repository";
import { audit } from "@/modules/audit/service";
import { notify } from "@/modules/notifications/service";
import { ownedStore } from "./repository";
import { reviewStoreInput, storeInput, storeStatus } from "./validation";

const materialFields = [
  "name",
  "contactEmail",
  "gstNumber",
  "businessLicenseNumber",
  "addressLine1",
  "addressLine2",
  "village",
  "landmark",
  "city",
  "district",
  "state",
  "postalCode",
  "latitude",
  "longitude",
] as const;
export async function saveStore(actor: Actor, input: unknown, id?: string) {
  assertRole(actor.role, ["WHOLESALER"]);
  const { hours, ...data } = storeInput.parse(input);
  return withActor(actor, async (tx) => {
    if (!id) {
      const store = await tx.store.create({
        data: {
          ...data,
          id: randomUUID(),
          ownerId: actor.id,
          slug: `${slugify(data.name) || "store"}-${randomUUID().slice(0, 12)}`,
          hours: { create: hours },
        },
        select: { id: true },
      });
      await notify(
        tx,
        actor.id,
        "STORE_SUBMITTED",
        "Store submitted",
        "Your store is awaiting review.",
        "store",
        store.id,
      );
      return store;
    }
    const existing = await ownedStore(actor.id, id, tx, true);
    if (existing.status === "SUSPENDED")
      throw new AppError("FORBIDDEN", "A suspended store cannot be edited.");
    const material = materialFields.some((key) => data[key] !== existing[key]);
    const resubmit =
      existing.verificationStatus === "REJECTED" ||
      (material && existing.verificationStatus === "VERIFIED");
    const store = await tx.store.update({
      where: { id: existing.id },
      data: {
        ...data,
        ...(resubmit
          ? {
              verificationStatus: "PENDING",
              status: "INACTIVE",
              verifiedAt: null,
              verifiedBy: null,
              rejectionReason: null,
            }
          : {}),
        hours: { deleteMany: {}, create: hours },
      },
      select: { id: true },
    });
    if (resubmit) {
      await audit(tx, actor.id, "STORE_RESUBMITTED", "store", store.id);
      await notify(
        tx,
        actor.id,
        "STORE_SUBMITTED",
        "Store submitted",
        "Your updated store is awaiting review.",
        "store",
        store.id,
      );
    }
    return store;
  });
}
export async function setStoreStatus(
  actor: Actor,
  id: unknown,
  input: unknown,
) {
  assertRole(actor.role, ["WHOLESALER"]);
  const status = storeStatus.parse(input);
  return withActor(actor, async (tx) => {
    const store = await ownedStore(actor.id, id, tx, true);
    if (
      store.status === "SUSPENDED" ||
      (status === "ACTIVE" && store.verificationStatus !== "VERIFIED")
    )
      throw new AppError(
        "FORBIDDEN",
        "Only approved stores can be opened. A suspended store requires administrator review.",
      );
    if (
      status === "ACTIVE" &&
      !(await tx.wholesalerProfile.findFirst({
        where: {
          userId: actor.id,
          verificationStatus: "VERIFIED",
          user: { status: "ACTIVE" },
        },
        select: { id: true },
      }))
    )
      throw new AppError(
        "FORBIDDEN",
        "Your wholesaler account needs verification.",
      );
    await tx.store.update({ where: { id: store.id }, data: { status } });
  });
}
export async function verifyWholesaler(actor: Actor, ownerId: unknown) {
  assertRole(actor.role, ["ADMIN"]);
  const id = idSchema.parse(ownerId);
  return withActor(actor, async (tx) => {
    const [owner] = await tx.$queryRaw<
      { id: string }[]
    >`SELECT id FROM "User" WHERE id = ${id}::uuid AND role = 'WHOLESALER' AND status IN ('ACTIVE','PENDING_VERIFICATION') FOR NO KEY UPDATE`;
    if (!owner) missing("Eligible wholesaler");
    const profile = await tx.wholesalerProfile.findUnique({
      where: { userId: id },
    });
    if (!profile?.onboardingCompleted)
      conflict("The wholesaler must complete business onboarding first.");
    await tx.wholesalerProfile.update({
      where: { userId: id },
      data: { verificationStatus: "VERIFIED" },
    });
    await tx.user.update({ where: { id }, data: { status: "ACTIVE" } });
    await audit(tx, actor.id, "WHOLESALER_VERIFIED", "user", id);
  });
}
export async function reviewStore(actor: Actor, id: unknown, input: unknown) {
  assertRole(actor.role, ["ADMIN"]);
  const storeId = idSchema.parse(id);
  const { operation, reason } = reviewStoreInput.parse(input);
  return withActor(actor, async (tx) => {
    const before =
      (await tx.store.findUnique({
        where: { id: storeId },
        select: { ownerId: true },
      })) ?? missing("Store");
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${before.ownerId}::uuid FOR NO KEY UPDATE`;
    const store = await ownedStore(before.ownerId, storeId, tx, true);
    if (operation === "APPROVE" || operation === "REACTIVATE") {
      const profile = await tx.wholesalerProfile.findFirst({
        where: {
          userId: store.ownerId,
          verificationStatus: "VERIFIED",
          user: { status: "ACTIVE" },
        },
        select: { id: true },
      });
      if (!profile) conflict("Verify the wholesaler account first.");
    }
    if (operation === "APPROVE" || operation === "REJECT") {
      if (
        store.verificationStatus !== "PENDING" ||
        store.status === "SUSPENDED"
      )
        conflict("Only pending, unsuspended stores can be reviewed.");
      await tx.store.update({
        where: { id: storeId },
        data:
          operation === "APPROVE"
            ? {
                verificationStatus: "VERIFIED",
                status: "ACTIVE",
                verifiedAt: new Date(),
                verifiedBy: actor.id,
                rejectionReason: null,
              }
            : {
                verificationStatus: "REJECTED",
                status: "INACTIVE",
                rejectionReason: reason,
              },
      });
    } else {
      if (
        operation === "REACTIVATE" &&
        (store.status !== "SUSPENDED" ||
          store.verificationStatus !== "VERIFIED")
      )
        conflict("Only approved suspended stores can be reopened.");
      if (
        operation === "SUSPEND" &&
        (store.status === "SUSPENDED" ||
          store.verificationStatus !== "VERIFIED")
      )
        conflict("Only approved stores can be suspended.");
      await tx.store.update({
        where: { id: storeId },
        data: { status: operation === "SUSPEND" ? "SUSPENDED" : "ACTIVE" },
      });
    }
    const message =
      operation === "APPROVE"
        ? "Store approved"
        : operation === "REJECT"
          ? "Store rejected"
          : operation === "SUSPEND"
            ? "Store suspended"
            : "Store reactivated";
    await audit(tx, actor.id, `STORE_${operation}`, "store", storeId);
    await notify(
      tx,
      store.ownerId,
      `STORE_${operation}`,
      message,
      reason || message,
      "store",
      storeId,
    );
  });
}
