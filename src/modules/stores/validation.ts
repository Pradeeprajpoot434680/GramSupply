import { z } from "zod";
import { email, name, phone } from "@/modules/auth/validation";
import { integer, money, optionalText, text } from "@/lib/trade";

export const weekdays = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];
const clock = z
  .string()
  .regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/, "Enter a time in HH:MM format.");
const hours = z
  .object({
    dayOfWeek: integer(0, 6),
    isClosed: z.boolean(),
    openingTime: z.union([clock, z.literal("")]).default(""),
    closingTime: z.union([clock, z.literal("")]).default(""),
  })
  .strict()
  .refine(
    (day) =>
      day.isClosed ||
      (day.openingTime && day.closingTime && day.openingTime < day.closingTime),
    "Opening time must be before closing time.",
  )
  .transform((day) => ({
    ...day,
    openingTime: day.isClosed ? null : day.openingTime,
    closingTime: day.isClosed ? null : day.closingTime,
  }));
export const coordinate = (bound: number) =>
  z
    .union([
      z.number(),
      z
        .string()
        .trim()
        .regex(/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/)
        .transform(Number),
    ])
    .pipe(z.number().min(-bound).max(bound));
export const storeBusiness = z.object({
  name: text(120).min(2),
  description: optionalText(2000),
  contactName: name,
  contactPhone: phone,
  contactEmail: email,
  gstNumber: optionalText(15)
    .transform((value) => value?.toUpperCase() ?? null)
    .refine(
      (value) =>
        !value || /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(value),
      "Enter a valid GSTIN.",
    ),
  businessLicenseNumber: optionalText(60),
});
const storeAddress = z.object({
  addressLine1: text(200).min(3),
  addressLine2: optionalText(160),
  village: optionalText(100),
  landmark: optionalText(120),
  city: optionalText(100),
  district: text(100).min(2),
  state: text(100).min(2),
  postalCode: text(6).regex(
    /^[1-9]\d{5}$/,
    "Enter a six-digit Indian PIN code.",
  ),
  latitude: coordinate(90),
  longitude: coordinate(180),
});
export const storeSettings = z.object({
  minimumOrderAmount: money,
  hours: z
    .array(hours)
    .length(7)
    .refine(
      (days) => new Set(days.map((day) => day.dayOfWeek)).size === 7,
      "Provide hours for every day once.",
    ),
});
export const storeInput = z
  .object({
    ...storeBusiness.shape,
    ...storeAddress.shape,
    ...storeSettings.shape,
  })
  .strict()
  .refine((data) => data.city || data.village, {
    message: "Enter a village or city.",
    path: ["village"],
  });
export const storeStatus = z.enum(["ACTIVE", "INACTIVE", "TEMPORARILY_CLOSED"]);
export const reviewStoreInput = z
  .object({
    operation: z.enum(["APPROVE", "REJECT", "SUSPEND", "REACTIVATE"]),
    reason: optionalText(400),
  })
  .strict()
  .refine((data) => data.operation !== "REJECT" || !!data.reason, {
    message: "Enter a rejection reason.",
    path: ["reason"],
  });
