import { z } from "zod";
import { publicRoles } from "./roles";

export const name = z.string().trim().min(2, "Enter your full name.").max(100);
export const email = z
  .string()
  .trim()
  .toLowerCase()
  .max(254)
  .pipe(z.email("Enter a valid email address."));
export const phone = z
  .string()
  .trim()
  .max(30)
  .transform((value) =>
    value
      .replace(/[()\s-]/g, "")
      .replace(/^(?:\+91|0091|91|0)(?=[6-9]\d{9}$)/, ""),
  )
  .pipe(
    z
      .string()
      .regex(/^[6-9]\d{9}$/, "Enter a valid 10-digit Indian mobile number."),
  )
  .transform((value) => `+91${value}`);

export const password = z
  .string()
  .min(12, "Use at least 12 characters.")
  .max(128);
export const publicRole = z.enum(publicRoles);
export const registrationSchema = z
  .object({
    name,
    email,
    phone,
    password,
    confirmPassword: z.string().max(128),
    role: publicRole,
    terms: z
      .boolean()
      .refine(
        (value) => value,
        "Accept the terms and privacy policy to continue.",
      ),
  })
  .strict()
  .refine((data) => data.password === data.confirmPassword, {
    path: ["confirmPassword"],
    message: "Passwords must match.",
  });
export const loginSchema = z.object({
  email,
  password: z.string().min(1, "Enter your password.").max(128),
});
