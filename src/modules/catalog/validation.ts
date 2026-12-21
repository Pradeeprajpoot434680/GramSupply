import { PackagingType, ProductUnit, Prisma } from "@prisma/client";
import { z } from "zod";
import {
  idSchema,
  integer,
  measure,
  money,
  optionalId,
  optionalMeasure,
  optionalText,
  sku,
  slug,
  text,
} from "@/lib/trade";

const flags = {
  name: text(120).min(2),
  slug,
  description: optionalText(1800),
  isActive: z.boolean(),
};
export const categoryInput = z
  .object({ ...flags, parentId: optionalId, displayOrder: integer(0, 10_000) })
  .strict();
export const brandInput = z.object(flags).strict();
export const barcode = optionalText(14).refine(
  (value) => !value || /^\d{8,14}$/.test(value),
  "Use an 8–14 digit barcode.",
);
const taxRate = z
  .union([money, z.literal("")])
  .nullish()
  .transform((value) => value || null)
  .refine(
    (value) => value === null || new Prisma.Decimal(value).lte(100),
    "Tax cannot exceed 100%.",
  );
export const productInput = z
  .object({
    ...flags,
    categoryId: idSchema,
    brandId: optionalId,
    sku,
    barcode,
    hsnCode: optionalText(8).refine(
      (value) => !value || /^(?:\d{4}|\d{6}|\d{8})$/.test(value),
      "Use a 4, 6 or 8 digit HSN code.",
    ),
    baseUnit: z.enum(ProductUnit),
    unitQuantity: measure,
    packagingType: z.enum(PackagingType),
    unitsPerPackage: integer(1, 1_000_000),
    netWeightGrams: optionalMeasure,
    grossWeightGrams: optionalMeasure,
    lengthCm: optionalMeasure,
    widthCm: optionalMeasure,
    heightCm: optionalMeasure,
    mrp: z
      .union([money, z.literal("")])
      .nullish()
      .transform((value) => value || null),
    taxRate,
  })
  .strict()
  .refine(
    (data) => data.packagingType !== "SINGLE" || data.unitsPerPackage === 1,
    {
      path: ["unitsPerPackage"],
      message: "A single package must contain one item.",
    },
  )
  .refine(
    (data) =>
      !data.netWeightGrams ||
      !data.grossWeightGrams ||
      new Prisma.Decimal(data.grossWeightGrams).gte(data.netWeightGrams),
    {
      path: ["grossWeightGrams"],
      message: "Gross weight cannot be below net weight.",
    },
  );
export type ProductInput = z.output<typeof productInput>;
