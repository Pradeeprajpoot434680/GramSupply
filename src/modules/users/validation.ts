import { z } from "zod";
import { site } from "@/config/site";
import { name, phone } from "@/modules/auth/validation";

const description = z
  .string()
  .trim()
  .max(1000)
  .transform((value) => value || null);
const optionalPhone = z.union([z.literal("").transform(() => null), phone]);
export const contactSchema = z.object({ name, phone: optionalPhone }).strict();
export const searchRadiusSchema = z
  .string()
  .regex(/^\d+$/, "Enter a whole number.")
  .transform(Number)
  .pipe(z.number().int().min(site.radius.min).max(site.radius.max));
export const shopkeeperSchema = z
  .object({
    name,
    phone,
    shopName: z.string().trim().min(2, "Enter your shop name.").max(120),
    businessDescription: description,
    preferredSearchRadiusKm: searchRadiusSchema,
  })
  .strict();
export const wholesalerSchema = z
  .object({
    name,
    phone,
    businessName: z
      .string()
      .trim()
      .min(2, "Enter your business name.")
      .max(120),
    businessDescription: description,
    gstNumber: z
      .string()
      .trim()
      .toUpperCase()
      .refine(
        (value) =>
          !value || /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(value),
        "Enter a valid GSTIN or leave it blank.",
      )
      .transform((value) => value || null),
  })
  .strict();
export const vehicleTypes = [
  "BICYCLE",
  "MOTORCYCLE",
  "AUTO_RICKSHAW",
  "MINI_TRUCK",
  "TRUCK",
  "OTHER",
] as const;
export const deliverySchema = z
  .object({
    name,
    phone,
    vehicleType: z.enum(vehicleTypes),
    vehicleNumber: z
      .string()
      .trim()
      .toUpperCase()
      .max(20)
      .transform((value) => value || null),
    drivingLicenseNumber: z
      .string()
      .trim()
      .toUpperCase()
      .max(30)
      .regex(/^[A-Z0-9 -]*$/, "Enter a valid licence number."),
    removeLicense: z.boolean(),
  })
  .strict()
  .refine(
    (data) =>
      data.vehicleType === "BICYCLE" ||
      data.vehicleType === "OTHER" ||
      !!data.vehicleNumber,
    {
      path: ["vehicleNumber"],
      message: "Enter the vehicle registration number.",
    },
  );
export const availabilitySchema = z.enum(["OFFLINE", "AVAILABLE"]);
