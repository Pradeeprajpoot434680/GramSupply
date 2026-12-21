import { isLocalApplication } from "@/config/environment";
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
  HeadBucketCommand,
  CreateBucketCommand,
} from "@aws-sdk/client-s3";
import { AppError } from "@/lib/errors";

function config() {
  if (process.env.STORAGE_PROVIDER !== "local" || !isLocalApplication())
    return null;
  const endpoint =
    process.env.LOCAL_STORAGE_ENDPOINT ?? "http://127.0.0.1:9000";
  const accessKeyId = process.env.LOCAL_STORAGE_ACCESS_KEY;
  const secretAccessKey = process.env.LOCAL_STORAGE_SECRET_KEY;
  const bucket = process.env.LOCAL_STORAGE_BUCKET ?? "gramsupply-images";
  try {
    const url = new URL(endpoint);
    if (
      !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) ||
      !["http:", "https:"].includes(url.protocol) ||
      !accessKeyId ||
      !secretAccessKey ||
      !/^[a-z0-9-]{3,63}$/.test(bucket)
    )
      return null;
    return { endpoint, accessKeyId, secretAccessKey, bucket };
  } catch {
    return null;
  }
}
export const localStorageEnabled = () => config() !== null;
let client: S3Client | undefined;
let initialized: Promise<unknown> | undefined;
let identity: string | undefined;
export async function localStorageRequest(
  method: string,
  key: string,
  bytes?: Uint8Array,
) {
  const settings = config();
  if (!settings)
    throw new AppError(
      "FORBIDDEN",
      "Configure the local image storage service.",
    );
  const current = JSON.stringify(settings);
  if (!client || identity !== current) {
    client?.destroy();
    client = new S3Client({
      region: "us-east-1",
      endpoint: settings.endpoint,
      forcePathStyle: true,
      credentials: {
        accessKeyId: settings.accessKeyId,
        secretAccessKey: settings.secretAccessKey,
      },
      maxAttempts: 2,
      requestChecksumCalculation: "WHEN_REQUIRED",
      responseChecksumValidation: "WHEN_REQUIRED",
    });
    identity = current;
    initialized = undefined;
  }
  const storage = client;
  const Bucket = settings.bucket;
  const options = { abortSignal: AbortSignal.timeout(12_000) };
  const input = { Bucket, Key: key };
  if (method === "POST") {
    initialized ??= storage
      .send(new HeadBucketCommand({ Bucket }), options)
      .catch(async (error) => {
        if (error?.$metadata?.httpStatusCode !== 404) throw error;
        try {
          await storage.send(new CreateBucketCommand({ Bucket }), options);
        } catch (error) {
          if (!(
            error instanceof Error && error.name === "BucketAlreadyOwnedByYou"
          ))
            throw error;
        }
      })
      .catch((error) => {
        initialized = undefined;
        throw error;
      });
    await initialized;
    await storage.send(
      new PutObjectCommand({
        ...input,
        Body: bytes,
        ContentType: "image/webp",
      }),
      options,
    );
    return new Response(null, { status: 201 });
  }
  if (method === "DELETE") {
    await storage.send(new DeleteObjectCommand(input), options);
    return new Response(null, { status: 204 });
  }
  try {
    const found = await storage.send(new GetObjectCommand(input), options);
    return new Response(found.Body?.transformToWebStream(), {
      headers: { "content-type": "image/webp" },
    });
  } catch (error) {
    if (
      error instanceof Error &&
      ["NoSuchKey", "NoSuchBucket", "NotFound"].includes(error.name)
    )
      throw new AppError("NOT_FOUND", "Image is unavailable.");
    throw error;
  }
}
