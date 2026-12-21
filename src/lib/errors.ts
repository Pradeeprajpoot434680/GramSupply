import { Prisma } from "@prisma/client";
import { ZodError } from "zod";

type ErrorCode =
  | "VALIDATION_ERROR"
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "PAYLOAD_TOO_LARGE"
  | "UNSUPPORTED_MEDIA_TYPE"
  | "RATE_LIMITED"
  | "SERVICE_UNAVAILABLE"
  | "INTERNAL_ERROR";

export class AppError extends Error {
  constructor(
    public readonly code: ErrorCode,
    message: string,
    public readonly retryAfter?: number,
  ) {
    super(message);
  }
}

export function safeError(error: unknown) {
  if (error instanceof AppError)
    return { code: error.code, message: error.message };
  if (error instanceof ZodError)
    return {
      code: "VALIDATION_ERROR",
      message: error.issues[0]?.message ?? "Please check your entries.",
      fields: Object.fromEntries(
        error.issues.map((issue) => [issue.path.join("."), issue.message]),
      ),
    };
  if (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002"
  ) {
    const target = error.meta?.target;
    const fields = Array.isArray(target) ? target : [];
    const field = fields.includes("phone")
      ? "phone number"
      : fields.includes("email")
        ? "email address"
        : null;
    return {
      code: "CONFLICT",
      message: field
        ? `An account already uses that ${field}.`
        : "A record already uses these details. Check the slug, SKU or existing listing.",
    };
  }
  if (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2025"
  )
    return {
      code: "NOT_FOUND",
      message: "This record is no longer available.",
    };
  return {
    code: "INTERNAL_ERROR",
    message: "Something went wrong. Please try again.",
  };
}
