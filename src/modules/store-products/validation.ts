import { z } from "zod";
import {
  idSchema,
  integer,
  optionalInteger,
  optionalText,
  positiveMoney,
  sku,
} from "@/lib/trade";

const fields = {
  sellingPrice: positiveMoney,
  minimumOrderQuantity: integer(1),
  maximumOrderQuantity: optionalInteger(),
  lowStockThreshold: integer(),
  sellerSku: z
    .union([sku, z.literal("")])
    .nullish()
    .transform((value) => value || null),
};
const validLimits = (data: {
  minimumOrderQuantity: number;
  maximumOrderQuantity: number | null;
}) =>
  data.maximumOrderQuantity === null ||
  data.maximumOrderQuantity >= data.minimumOrderQuantity;
const limitError = {
  path: ["maximumOrderQuantity"],
  message: "Maximum must be at least the minimum quantity.",
};
export const listingDetails = z
  .object(fields)
  .strict()
  .refine(validLimits, limitError);
export const newListing = z
  .object({ ...fields, productId: idSchema, initialStock: integer() })
  .strict()
  .refine(validLimits, limitError);
export const editListing = z
  .object({ ...fields, reason: optionalText(300) })
  .strict()
  .refine(validLimits, limitError);
export const listingStatus = z.enum(["ACTIVE", "INACTIVE", "DISCONTINUED"]);
