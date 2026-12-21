import { join } from "node:path";
import { z } from "zod";
import { storageObjectPath } from "@/modules/storage/supabase";
import { decryptBuffer } from "./archive";

export const bundleId = z.string().regex(/^backup-[0-9]{13}-[0-9a-f]{12}$/);
const digest = z.object({
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  bytes: z.number().int().positive(),
});
const manifestSchema = z
  .object({
    version: z.literal(1),
    id: bundleId,
    capturedAt: z.iso.datetime(),
    database: digest.nullable(),
    databaseCounts: z
      .record(z.string(), z.number().int().nonnegative())
      .nullable(),
    objects: z
      .array(digest.extend({ key: z.string().max(250) }))
      .max(10000)
      .nullable(),
    sourceStorageBucket: z.string().nullable(),
  })
  .strict();
export type Manifest = z.output<typeof manifestSchema>;
export const manifestLimit = 4 * 1024 * 1024;
export const objectLimit = 2_097_152;
export const objectName = (index: number) => `object-${index}.enc`;
export const aad = (id: string, name: string) =>
  `gramsupply-backup:v1:${id}:${name}`;

export async function loadManifest(root: string, id: string) {
  const directory = join(root, bundleId.parse(id));
  const { data } = await decryptBuffer(
    join(directory, "manifest.enc"),
    aad(id, "manifest.enc"),
    manifestLimit,
  );
  const manifest = manifestSchema.parse(JSON.parse(data.toString("utf8")));
  if (
    manifest.id !== id ||
    (!manifest.database && !manifest.objects) ||
    Boolean(manifest.database) !== Boolean(manifest.databaseCounts) ||
    (manifest.objects !== null && !manifest.sourceStorageBucket)
  )
    throw new Error("Archive manifest does not match its location.");
  for (const entry of manifest.objects ?? []) storageObjectPath(entry.key);
  return { directory, manifest };
}

export function assertDigest(
  actual: z.output<typeof digest>,
  expected: z.output<typeof digest>,
) {
  if (actual.bytes !== expected.bytes || actual.sha256 !== expected.sha256)
    throw new Error("Archive content does not match its manifest.");
}
