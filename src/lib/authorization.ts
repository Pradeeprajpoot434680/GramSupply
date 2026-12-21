import "server-only";
import { headers } from "next/headers";
import { mobileSessionUserId } from "@/modules/auth/mobile-session";
import { cache } from "react";
import { redirect } from "next/navigation";
import { auth } from "./auth";
import { db } from "./db";
import { AppError } from "./errors";
import { roles, type Role } from "@/modules/auth/roles";
import {
  assertAccountAccess,
  canAccessAccount,
  assertActive,
  assertRole,
  assertVerified,
} from "@/modules/users/policy";

export const currentUser = cache(async () => {
  const authorization = (await headers()).get("authorization");
  const id = authorization
    ? await mobileSessionUserId(authorization)
    : (await auth())?.user?.id;
  if (!id) return null;
  return db.user.findUnique({
    where: { id },
    select: {
      id: true,
      name: true,
      email: true,
      phone: true,
      role: true,
      status: true,
      emailVerifiedAt: true,
    },
  });
});
export async function requireAuth() {
  const user = await currentUser();
  if (!user)
    throw new AppError("UNAUTHENTICATED", "Please sign in to continue.");
  assertAccountAccess(user.status, user.role);
  return user;
}
export async function requireAnyRole(allowed: readonly Role[]) {
  const user = await requireAuth();
  assertRole(user.role, allowed);
  return user;
}
export const requireRole = (role: Role) => requireAnyRole([role]);
export async function requireActiveAccount() {
  const user = await requireAuth();
  assertActive(user.status);
  return user;
}
export async function requireVerifiedWholesaler() {
  const user = await requireRole("WHOLESALER");
  assertActive(user.status);
  const profile = await db.wholesalerProfile.findUnique({
    where: { userId: user.id },
    select: { verificationStatus: true },
  });
  assertVerified(profile?.verificationStatus);
  return user;
}
export async function requireVerifiedDeliveryPerson() {
  const user = await requireRole("DELIVERY_PERSON");
  assertActive(user.status);
  const profile = await db.deliveryPersonProfile.findUnique({
    where: { userId: user.id },
    select: { verificationStatus: true },
  });
  assertVerified(profile?.verificationStatus);
  return user;
}
export async function dashboardUser(role?: Role) {
  const user = await currentUser();
  if (!user) redirect("/login");
  if (!canAccessAccount(user.status, user.role))
    redirect("/login?account=unavailable");
  if (role && user.role !== role) redirect(roles[user.role].path);
  return user;
}
