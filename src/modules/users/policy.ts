import { AppError } from "@/lib/errors";
import type { AccountStatus, VerificationStatus } from "@prisma/client";
import type { Role } from "@/modules/auth/roles";

export function canAccessAccount(status: AccountStatus, role: Role) {
  return (
    status === "ACTIVE" ||
    (status === "PENDING_VERIFICATION" &&
      (role === "WHOLESALER" || role === "DELIVERY_PERSON"))
  );
}

export function assertAccountAccess(status: AccountStatus, role: Role) {
  if (!canAccessAccount(status, role))
    throw new AppError("FORBIDDEN", "Your account is unavailable.");
}
export function assertRole(role: Role, allowed: readonly Role[]) {
  if (!allowed.includes(role))
    throw new AppError(
      "FORBIDDEN",
      "This area is unavailable for your account.",
    );
}
export function assertActive(status: AccountStatus) {
  if (status !== "ACTIVE")
    throw new AppError("FORBIDDEN", "An active account is required.");
}
export function assertVerified(status: VerificationStatus | undefined) {
  if (status !== "VERIFIED")
    throw new AppError("FORBIDDEN", "Verification is required.");
}
