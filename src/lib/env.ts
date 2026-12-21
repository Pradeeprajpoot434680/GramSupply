import { z } from "zod";

export function authSecret() {
  return z
    .string()
    .min(32, "Set AUTH_SECRET to at least 32 characters.")
    .parse(process.env.AUTH_SECRET);
}
