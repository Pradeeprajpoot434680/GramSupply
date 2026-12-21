import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
} from "node:crypto";
import { authSecret } from "@/lib/env";

export const sealedPrefix = "sealed-v1:";
const key = () =>
  createHmac("sha256", authSecret()).update("email-outbox:v1").digest();

export function sealEmail(text: string) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), nonce);
  const encrypted = Buffer.concat([
    cipher.update(text, "utf8"),
    cipher.final(),
  ]);
  return (
    sealedPrefix +
    Buffer.concat([nonce, cipher.getAuthTag(), encrypted]).toString("base64url")
  );
}

export function openEmail(text: string) {
  if (!text.startsWith(sealedPrefix)) return text;
  const buffer = Buffer.from(text.slice(sealedPrefix.length), "base64url");
  const decipher = createDecipheriv(
    "aes-256-gcm",
    key(),
    buffer.subarray(0, 12),
  );
  decipher.setAuthTag(buffer.subarray(12, 28));
  return Buffer.concat([
    decipher.update(buffer.subarray(28)),
    decipher.final(),
  ]).toString("utf8");
}
