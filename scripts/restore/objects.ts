import {
  S3Client,
  ListObjectsV2Command,
  HeadBucketCommand,
  CreateBucketCommand,
  PutObjectCommand,
  GetObjectCommand,
} from "@aws-sdk/client-s3";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { decryptBuffer } from "../backup/archive";
import {
  aad,
  assertDigest,
  type Manifest,
  objectLimit,
  objectName,
} from "../backup/manifest";
import { isLocalApplication } from "@/config/environment";

export async function targetObjects(
  directory: string,
  manifest: Manifest,
  verifyOnly = false,
) {
  const bucket = process.env.RESTORE_STORAGE_BUCKET;
  const endpoint = new URL(
    process.env.RESTORE_STORAGE_ENDPOINT ?? "http://invalid/",
  );
  const accessKeyId = process.env.RESTORE_STORAGE_ACCESS_KEY;
  const secretAccessKey = process.env.RESTORE_STORAGE_SECRET_KEY;
  if (
    !isLocalApplication() ||
    endpoint.protocol !== "http:" ||
    !["127.0.0.1", "localhost", "[::1]"].includes(endpoint.hostname) ||
    endpoint.username ||
    endpoint.password ||
    endpoint.search ||
    endpoint.hash ||
    !bucket ||
    !/^gramsupply-restore-[a-z0-9-]{1,43}$/.test(bucket) ||
    bucket === manifest.sourceStorageBucket ||
    bucket === (process.env.LOCAL_STORAGE_BUCKET ?? "gramsupply-images") ||
    !accessKeyId ||
    !secretAccessKey ||
    !manifest.objects
  )
    throw new Error(
      "Use a distinct, explicit loopback recovery bucket and credentials.",
    );

  const s3 = new S3Client({
    endpoint: endpoint.origin,
    region: "us-east-1",
    forcePathStyle: true,
    credentials: { accessKeyId, secretAccessKey },
    maxAttempts: 2,
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
  });
  const commandOptions = () => ({ abortSignal: AbortSignal.timeout(15_000) });
  try {
    if (!verifyOnly) {
      try {
        await s3.send(
          new HeadBucketCommand({ Bucket: bucket }),
          commandOptions(),
        );
      } catch (error) {
        if (!(
          error &&
          typeof error === "object" &&
          "$metadata" in error &&
          (error.$metadata as { httpStatusCode?: number }).httpStatusCode ===
            404
        ))
          throw error;
        await s3.send(
          new CreateBucketCommand({ Bucket: bucket }),
          commandOptions(),
        );
      }
      const current = await s3.send(
        new ListObjectsV2Command({ Bucket: bucket, MaxKeys: 1 }),
        commandOptions(),
      );
      if (current.Contents?.length)
        throw new Error("Recovery bucket must be empty before restoration.");
    }
    for (const [index, item] of manifest.objects.entries()) {
      const name = objectName(index);
      const target = { Bucket: bucket, Key: item.key };
      if (!verifyOnly) {
        const { data, ...digest } = await decryptBuffer(
          join(directory, name),
          aad(manifest.id, name),
          objectLimit,
        );
        assertDigest(digest, item);
        await s3.send(
          new PutObjectCommand({
            ...target,
            Body: data,
            ContentType: "image/webp",
            IfNoneMatch: "*",
          }),
          commandOptions(),
        );
      }
      const restored = await s3.send(
        new GetObjectCommand(target),
        commandOptions(),
      );
      if ((restored.ContentLength ?? objectLimit + 1) !== item.bytes)
        throw new Error("Restored object size differs from its manifest.");
      const data = await restored.Body!.transformToByteArray();
      assertDigest(
        {
          bytes: data.byteLength,
          sha256: createHash("sha256").update(data).digest("hex"),
        },
        item,
      );
    }
    return manifest.objects.length;
  } finally {
    s3.destroy();
  }
}
