import { context, ROOT_CONTEXT, trace } from "@opentelemetry/api";
import { observeApi, type ApiOperation } from "@/modules/operations/metrics";
import { operationalLog, withRequestLog } from "@/modules/operations/log";
import { AppError, safeError } from "./errors";
export async function privateRead(
  work: () => Promise<unknown>,
  operation?: ApiOperation,
) {
  const requestId = crypto.randomUUID();
  return withRequestLog(requestId, async () => {
    if (!operation) return respond(work, requestId);
    const start = performance.now();
    const span = trace
      .getTracer("gramsupply")
      .startSpan(`gramsupply.api.${operation}`, {}, ROOT_CONTEXT);
    return context.with(trace.setSpan(ROOT_CONTEXT, span), async () => {
      try {
        const response = await respond(work, requestId);
        const duration = performance.now() - start;
        span.setAttribute("http.response.status_code", response.status);
        response.headers.set("Server-Timing", `app;dur=${duration.toFixed(1)}`);
        observeApi(operation, response.status, duration, requestId);
        if (process.env.MONITOR_ACCESS_LOGS === "true")
          operationalLog("info", "api_request_completed", {
            operation,
            status: response.status,
            durationMs: Math.round(duration),
          });
        return response;
      } finally {
        span.end();
      }
    });
  });
}

async function respond(work: () => Promise<unknown>, requestId: string) {
  const headers = new Headers({
    "X-Request-Id": requestId,
    "Cache-Control": "private, no-store",
    Vary: "Cookie, Authorization",
  });
  try {
    return Response.json({ success: true, data: await work() }, { headers });
  } catch (error) {
    const details = safeError(error);
    if (details.code === "INTERNAL_ERROR")
      operationalLog("error", "api_request_failed", { requestId });
    if (details.code === "FORBIDDEN" || details.code === "RATE_LIMITED")
      operationalLog(
        "warn",
        details.code === "FORBIDDEN" ? "api_access_denied" : "api_rate_limited",
        { requestId },
      );
    if (error instanceof AppError && error.retryAfter !== undefined)
      headers.set("Retry-After", String(error.retryAfter));
    const status =
      {
        UNAUTHENTICATED: 401,
        FORBIDDEN: 403,
        NOT_FOUND: 404,
        RATE_LIMITED: 429,
        CONFLICT: 409,
        VALIDATION_ERROR: 400,
        PAYLOAD_TOO_LARGE: 413,
        UNSUPPORTED_MEDIA_TYPE: 415,
        SERVICE_UNAVAILABLE: 503,
        INTERNAL_ERROR: 500,
      }[details.code] ?? 500;
    return Response.json(
      { success: false, error: details },
      { headers, status },
    );
  }
}
