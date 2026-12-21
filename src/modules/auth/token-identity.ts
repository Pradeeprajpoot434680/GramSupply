import { createHmac } from "node:crypto";
import { authSecret } from "@/lib/env";

export const accountTokenIdentity = (token: string) =>
  createHmac("sha256", authSecret())
    .update(`account-token:${token}`)
    .digest("hex");
