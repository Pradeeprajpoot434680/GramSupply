import { AppError } from "@/lib/errors";

export function supabaseStorage(source = process.env) {
  const url = source.SUPABASE_URL;
  const key = source.SUPABASE_SERVICE_ROLE_KEY;
  const bucket = source.SUPABASE_TRADE_BUCKET;
  if (!url || !key || !bucket || !/^[A-Za-z0-9_-]+$/.test(bucket)) return null;
  try {
    const endpoint = new URL(url);
    if (
      endpoint.protocol !== "https:" ||
      endpoint.username ||
      endpoint.password
    )
      return null;
    return { url: endpoint.origin, key, bucket };
  } catch {
    return null;
  }
}

export function storageObjectPath(path: string) {
  const parts = path.split("/");
  if (
    parts.some(
      (part) =>
        !/^[A-Za-z0-9_.-]+$/.test(part) || part === "." || part === "..",
    )
  ) {
    throw new AppError("VALIDATION_ERROR", "Invalid storage object reference.");
  }
  return parts.map(encodeURIComponent).join("/");
}

function headers(config: NonNullable<ReturnType<typeof supabaseStorage>>) {
  return { Authorization: `Bearer ${config.key}`, apikey: config.key };
}

export async function supabaseRequest(
  method: "GET" | "POST" | "DELETE",
  path: string,
  body?: Uint8Array,
) {
  const config = supabaseStorage();
  if (!config)
    throw new AppError(
      "FORBIDDEN",
      "Supabase object storage is not configured.",
    );
  const endpoint = method === "GET" ? "object/authenticated" : "object";
  const response = await fetch(
    `${config.url}/storage/v1/${endpoint}/${config.bucket}/${storageObjectPath(path)}`,
    {
      method,
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(12_000),
      headers: {
        ...headers(config),
        ...(body ? { "Content-Type": "image/webp", "x-upsert": "false" } : {}),
      },
      body: body
        ? new Blob([Uint8Array.from(body)], { type: "image/webp" })
        : undefined,
    },
  );
  if (!response.ok && !(method === "DELETE" && response.status === 404)) {
    throw new AppError(
      response.status === 404
        ? "NOT_FOUND"
        : response.status === 409
          ? "CONFLICT"
          : "INTERNAL_ERROR",
      "Object storage could not complete the operation.",
    );
  }
  return response;
}

/** Call only after resource authorization. Private document routes use an authenticated proxy. */
export async function signedStorageUrl(path: string) {
  const config = supabaseStorage();
  if (!config)
    throw new AppError(
      "FORBIDDEN",
      "Supabase object storage is not configured.",
    );
  const response = await fetch(
    `${config.url}/storage/v1/object/sign/${config.bucket}/${storageObjectPath(path)}`,
    {
      method: "POST",
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(8000),
      headers: { ...headers(config), "Content-Type": "application/json" },
      body: JSON.stringify({ expiresIn: 60 }),
    },
  );
  if (!response.ok)
    throw new AppError("INTERNAL_ERROR", "Object URL could not be issued.");
  const { signedURL } = await response.json();
  if (typeof signedURL !== "string" || !signedURL.startsWith("/object/sign/"))
    throw new AppError(
      "INTERNAL_ERROR",
      "Object storage returned an invalid URL.",
    );
  return `${config.url}/storage/v1${signedURL}`;
}

export async function verifyPrivateStorage() {
  const config = supabaseStorage();
  if (!config) return false;
  const response = await fetch(
    `${config.url}/storage/v1/bucket/${config.bucket}`,
    {
      headers: headers(config),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(5000),
    },
  );
  return response.ok && (await response.json()).public === false;
}
