import { AppError } from "@/lib/errors";
import { invalid } from "@/lib/trade";

export function sameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  const site = request.headers.get("sec-fetch-site");
  const expected = new URL(process.env.NEXTAUTH_URL || request.url).origin;
  if (
    site === "cross-site" ||
    (origin !== null && origin !== expected) ||
    (origin === null && site === "same-site")
  )
    throw new AppError("FORBIDDEN", "Request origin is not allowed.");
}

export async function boundedBody(request: Request, maxBytes: number) {
  const tooLarge = () =>
    new AppError("PAYLOAD_TOO_LARGE", "Request body is too large.");
  const length = request.headers.get("content-length");
  if (length !== null && Number(length) > maxBytes) throw tooLarge();

  const reader = request.body?.getReader();
  if (!reader) return Buffer.alloc(0);

  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        void reader.cancel().catch(() => undefined);
        throw tooLarge();
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks, size);
}

export async function jsonBody(request: Request): Promise<unknown> {
  sameOrigin(request);
  const mediaType = request.headers.get("content-type")?.split(";")[0].trim();
  if (mediaType?.toLowerCase() !== "application/json")
    throw new AppError("UNSUPPORTED_MEDIA_TYPE", "Send application/json.");
  const body = await boundedBody(request, 64 * 1024);
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(body));
  } catch {
    return invalid("Send a valid JSON request.");
  }
}
