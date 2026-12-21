import "dotenv/config";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { z } from "zod";
import { localStorageRequest } from "@/modules/storage/local";
import {
  storageObjectPath,
  supabaseRequest,
  verifyPrivateStorage,
} from "@/modules/storage/supabase";
import { isLocalApplication } from "@/config/environment";
import { AppError } from "@/lib/errors";

const [manifest, confirm] = process.argv.slice(2);
const checksum = (data: Uint8Array) =>
  createHash("sha256").update(data).digest("hex");

async function main() {
  if (
    !manifest ||
    !isLocalApplication() ||
    process.env.STORAGE_PROVIDER !== "local"
  )
    throw new Error(
      "Run with local storage configured and an approved JSON object-key manifest.",
    );
  const objects = z
    .array(z.string().min(1).max(250))
    .max(500)
    .parse(JSON.parse(await readFile(manifest, "utf8")));
  const keys = [...new Set(objects)];
  keys.forEach(storageObjectPath);
  if (confirm !== "--apply-approved-transfer") {
    console.log(
      `Dry run validated ${keys.length} object references. No files transferred.`,
    );
    return;
  }
  if (!(await verifyPrivateStorage()))
    throw new Error(
      "The configured destination must be a private Supabase bucket.",
    );
  let copied = 0;
  for (const path of keys) {
    const from = await localStorageRequest("GET", path);
    const bytes = new Uint8Array(await from.arrayBuffer());
    if (bytes.byteLength > 2_097_152)
      throw new Error(
        "An approved object exceeds the application upload limit.",
      );
    try {
      await supabaseRequest("POST", path, bytes);
    } catch (error) {
      if (!(error instanceof AppError) || error.code !== "CONFLICT")
        throw error;
    }
    const hosted = await supabaseRequest("GET", path);
    if (
      checksum(bytes) !== checksum(new Uint8Array(await hosted.arrayBuffer()))
    )
      throw new Error(
        "An existing hosted object does not match the approved source.",
      );
    copied++;
  }
  console.log(
    `Verified ${copied} destination objects. Source files and database records were preserved.`,
  );
}

main().catch(() => {
  console.error(
    "Storage transfer stopped. Verify the approved manifest, connectivity and object checksums.",
  );
  process.exitCode = 1;
});
