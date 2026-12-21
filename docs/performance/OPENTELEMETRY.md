# OpenTelemetry

Node.js instrumentation is opt-in using `OTEL_ENABLED=true`. Configure an approved OTLP endpoint and `OTEL_TRACES_SAMPLER_ARG` between zero and one. The sampler exports only fixed application operation spans for the instrumented APIs, with status code as an attribute. Automatic fetch instrumentation is disabled. Cross-service and durable job trace propagation and hosted exporter verification remain open. [Next.js instrumentation](https://nextjs.org/docs/app/guides/instrumentation)

A local OTLP receiver accepted an order API operation span from the production build. The request's test query marker was absent from the export.
