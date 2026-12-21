import { createHash, timingSafeEqual } from "node:crypto";
import { isLocalApplication } from "@/config/environment";
import { monitoringSnapshot } from "@/modules/operations/monitoring";

export async function GET(request: Request) {
  const headers = { "Cache-Control": "private, no-store" };
  const secret = process.env.METRICS_SECRET;
  if (
    !isLocalApplication() ||
    process.env.PERF_METRICS_ENABLED !== "true" ||
    !secret ||
    secret.length < 32
  )
    return new Response(null, { status: 404, headers });

  const digest = (value: string) => createHash("sha256").update(value).digest();
  const authorization = request.headers.get("authorization") ?? "";
  if (!timingSafeEqual(digest(authorization), digest(`Bearer ${secret}`)))
    return new Response(null, { status: 401, headers });
  return new Response(await monitoringSnapshot(), {
    headers: {
      ...headers,
      "Content-Type": "text/plain; version=0.0.4; charset=utf-8",
    },
  });
}
