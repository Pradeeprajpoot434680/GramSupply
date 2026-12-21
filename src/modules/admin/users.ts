import { AccountStatus, UserRole, type Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import {
  conflict,
  idSchema,
  missing,
  pageQuery,
  type Query,
} from "@/lib/trade";
import { audit } from "@/modules/audit/service";
import { assertRole } from "@/modules/users/policy";
import { withActor, type Actor } from "@/modules/users/repository";

export async function adminUsers(actor: Actor, query: Query) {
  assertRole(actor.role, ["ADMIN"]);
  const { skip, pageSize, page, q } = pageQuery(query);
  const where: Prisma.UserWhereInput = {
    role: z.enum(UserRole).safeParse(query.role).data,
    status: z.enum(AccountStatus).safeParse(query.status).data,
    OR: q
      ? [
          { name: { contains: q, mode: "insensitive" } },
          { email: { contains: q, mode: "insensitive" } },
          { phone: { contains: q } },
        ]
      : undefined,
  };
  const [users, total] = await Promise.all([
    db.user.findMany({
      where,
      skip,
      take: pageSize,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        status: true,
        createdAt: true,
      },
    }),
    db.user.count({ where }),
  ]);
  return { users, total, page, pageSize };
}

export function changeAccountStatus(actor: Actor, id: unknown, input: unknown) {
  assertRole(actor.role, ["ADMIN"]);
  const userId = idSchema.parse(id);
  const { status, reason } = z
    .object({
      status: z.enum(["SUSPENDED", "INACTIVE", "ACTIVE"]),
      reason: z.string().trim().min(5).max(500),
    })
    .strict()
    .parse(input);
  if (userId === actor.id)
    conflict("You cannot change your own account status.");
  return withActor(actor, async (tx) => {
    await tx.$queryRaw`SELECT id FROM "User" WHERE id=${userId}::uuid FOR NO KEY UPDATE`;
    const target =
      (await tx.user.findUnique({
        where: { id: userId },
        include: {
          deliveryPerson: {
            select: { verificationStatus: true, availabilityStatus: true },
          },
          wholesaler: { select: { verificationStatus: true } },
        },
      })) ?? missing("Account");
    if (target.role === "ADMIN")
      conflict("Administrator account changes require the operator.");
    if (target.status === status) return;
    if (
      status === "ACTIVE" &&
      (target.deliveryPerson?.verificationStatus === "SUSPENDED" ||
        target.wholesaler?.verificationStatus === "SUSPENDED")
    )
      conflict("Resolve the verification suspension first.");
    if (
      status !== "ACTIVE" &&
      target.deliveryPerson?.availabilityStatus === "BUSY"
    )
      conflict("Resolve the courier's active delivery first.");
    const next =
      status === "ACTIVE" &&
      ((target.role === "DELIVERY_PERSON" &&
        target.deliveryPerson?.verificationStatus !== "VERIFIED") ||
        (target.role === "WHOLESALER" &&
          target.wholesaler?.verificationStatus !== "VERIFIED"))
        ? "PENDING_VERIFICATION"
        : status;
    await tx.user.update({ where: { id: userId }, data: { status: next } });
    if (status !== "ACTIVE" && target.role === "DELIVERY_PERSON")
      await tx.deliveryPersonProfile.updateMany({
        where: { userId },
        data: {
          availabilityStatus: "OFFLINE",
          currentLatitude: null,
          currentLongitude: null,
          locationUpdatedAt: null,
        },
      });
    await audit(tx, actor.id, "ACCOUNT_STATUS_CHANGED", "User", userId, {
      before: target.status,
      after: next,
      reason,
    });
  });
}
