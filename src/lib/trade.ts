import { z } from "zod";
import { AppError } from "./errors";

export const idSchema = z.uuid();
export const text = (max = 500) => z.string().trim().max(max);
export const optionalText = (max = 500) =>
  text(max)
    .nullish()
    .transform((value) => value || null);
export const optionalId = z
  .union([idSchema, z.literal("")])
  .nullish()
  .transform((value) => value || null);
export const money = z
  .string()
  .trim()
  .regex(
    /^\d{1,10}(?:\.\d{1,2})?$/,
    "Enter a rupee amount with up to two decimal places.",
  );
export const positiveMoney = money.refine(
  (value) => /[1-9]/.test(value),
  "Enter an amount greater than zero.",
);
export const measure = z
  .string()
  .trim()
  .regex(
    /^\d{1,9}(?:\.\d{1,3})?$/,
    "Enter a quantity with up to three decimal places.",
  )
  .refine((value) => /[1-9]/.test(value), "Enter a positive quantity.");
export const optionalMeasure = z
  .union([measure, z.literal("")])
  .nullish()
  .transform((value) => value || null);
export const integer = (min = 0, max = 1_000_000_000) =>
  z
    .union([
      z.number(),
      z
        .string()
        .trim()
        .regex(/^\d{1,10}$/)
        .transform(Number),
    ])
    .pipe(z.number().int().min(min).max(max));
export const optionalInteger = (min = 1) =>
  z
    .union([integer(min), z.literal("")])
    .nullish()
    .transform((value) => (typeof value === "number" ? value : null));
export const sku = text(64)
  .toUpperCase()
  .regex(
    /^[A-Z0-9][A-Z0-9._-]*$/,
    "Use letters, numbers, dots, dashes or underscores.",
  );
export const slug = text(100)
  .toLowerCase()
  .regex(
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
    "Use lower-case letters, numbers and hyphens.",
  );
export const slugify = (value: string) =>
  value
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80)
    .replace(/-$/, "");
export function missing(label: string): never {
  throw new AppError("NOT_FOUND", `${label} was not found.`);
}
export function conflict(message: string): never {
  throw new AppError("CONFLICT", message);
}
export function invalid(message: string): never {
  throw new AppError("VALIDATION_ERROR", message);
}

export type Query = Record<string, string | string[] | undefined>;
export function queryValue(query: Query, key: string) {
  const value = query[key];
  return typeof value === "string" ? value.trim().slice(0, 150) : "";
}
export function pageQuery(query: Query) {
  const pageSize =
    integer(1, 100).safeParse(queryValue(query, "pageSize") || "20").data ?? 20;
  const page =
    integer(1, 10_000).safeParse(queryValue(query, "page") || "1").data ?? 1;
  return {
    page,
    pageSize,
    skip: (page - 1) * pageSize,
    q: queryValue(query, "q"),
  };
}
export function pagination(page: number, pageSize: number, totalItems: number) {
  return {
    page,
    pageSize,
    totalItems,
    totalPages: Math.ceil(totalItems / pageSize),
  };
}
