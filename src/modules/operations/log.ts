import { AsyncLocalStorage } from "node:async_hooks";
import { isSpanContextValid, trace } from "@opentelemetry/api";
import { providerConfiguration } from "@/config/environment";

const requestContext = new AsyncLocalStorage<{ requestId: string }>();

export function withRequestLog<T>(requestId: string, work: () => T): T {
  return requestContext.run({ requestId }, work);
}

const order = ["debug", "info", "warn", "error"] as const;

export function operationalLog(
  level: (typeof order)[number],
  event: string,
  context: {
    requestId?: string;
    executionId?: string;
    jobName?: string;
    operation?: string;
    durationMs?: number;
    status?: number;
  } = {},
) {
  const { LOG_LEVEL, LOG_FORMAT } = providerConfiguration();
  if (order.indexOf(level) < order.indexOf(LOG_LEVEL)) return;
  const span = trace.getActiveSpan()?.spanContext();
  const record = {
    schema: "gramsupply.operational.v1",
    time: new Date().toISOString(),
    level,
    event,
    ...requestContext.getStore(),
    ...(span && isSpanContextValid(span) && { traceId: span.traceId }),
    ...context,
  };
  const logger = level === "debug" ? console.info : console[level];
  logger(
    LOG_FORMAT === "json"
      ? JSON.stringify(record)
      : `${record.time} ${level} ${event} ${JSON.stringify(context)}`,
  );
}
