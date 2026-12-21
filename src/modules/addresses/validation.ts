import { z } from "zod";
import { name, phone } from "@/modules/auth/validation";

const optionalText = z
  .string()
  .trim()
  .max(160)
  .transform((value) => value || null);
const coordinate = (min: number, max: number) =>
  z
    .string()
    .trim()
    .max(32)
    .regex(
      /^(?:[+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?)?$/,
      "Enter a decimal coordinate.",
    )
    .transform((value) => (value === "" ? null : Number(value)))
    .pipe(z.number().min(min).max(max).nullable());
export const addressId = z.uuid();
export const addressSchema = z
  .object({
    label: z.string().trim().min(1, "Enter an address label.").max(60),
    contactName: name,
    contactPhone: phone,
    addressLine1: z
      .string()
      .trim()
      .min(3, "Enter a house number or street.")
      .max(200),
    addressLine2: optionalText,
    village: optionalText,
    landmark: optionalText,
    city: optionalText,
    district: z.string().trim().min(2, "Enter your district.").max(100),
    state: z.string().trim().min(2, "Enter your state.").max(100),
    postalCode: z
      .string()
      .trim()
      .regex(/^[1-9]\d{5}$/, "Enter a six-digit Indian PIN code."),
    latitude: coordinate(-90, 90),
    longitude: coordinate(-180, 180),
  })
  .strict()
  .refine((data) => (data.latitude === null) === (data.longitude === null), {
    path: ["longitude"],
    message: "Enter both coordinates, or leave both blank.",
  })
  .refine((data) => data.city || data.village, {
    path: ["village"],
    message: "Enter a village or city.",
  });
export type AddressInput = z.output<typeof addressSchema>;
