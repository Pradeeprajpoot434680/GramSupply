export async function register() {
  if (
    process.env.NEXT_RUNTIME !== "nodejs" ||
    process.env.OTEL_ENABLED !== "true"
  )
    return;
  const { registerOTel } = await import("@vercel/otel");
  const configured = Number(process.env.OTEL_TRACES_SAMPLER_ARG ?? "0.1");
  const ratio =
    Number.isFinite(configured) && configured >= 0 && configured <= 1
      ? configured
      : 0.1;
  registerOTel({
    serviceName: "gramsupply",
    instrumentations: [],
    propagators: ["tracecontext"],
    traceSampler: {
      shouldSample(_context, _traceId, name) {
        return {
          decision:
            name.startsWith("gramsupply.api.") && Math.random() < ratio ? 2 : 0,
        };
      },
      toString: () => "GramSupply fixed operation spans",
    },
  });
}

export async function onRequestError() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { operationalLog } = await import("./modules/operations/log");
  operationalLog("error", "next_request_failed");
}
