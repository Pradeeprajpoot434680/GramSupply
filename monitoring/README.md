# GramSupply local monitoring

Use Linux Docker with an application database and migrations appropriate for your local setup. Start the monitoring profile in its dedicated Compose project.

```bash
pnpm monitoring:up
pnpm monitoring:validate
```

Use the generated metrics token locally and write the app's structured output to the ignored file that Alloy tails.

```bash
export PERF_METRICS_ENABLED=true
export METRICS_SECRET="$(cat .monitoring/metrics-secret)"
export MONITOR_ACCESS_LOGS=true LOG_FORMAT=json
export OTEL_ENABLED=true OTEL_EXPORTER_OTLP_ENDPOINT=http://127.0.0.1:14318
export OTEL_EXPORTER_OTLP_PROTOCOL=http/json
export OTEL_TRACES_SAMPLER_ARG=1
pnpm dev --hostname 127.0.0.1 --port 3001 2>&1 | tee -a .monitoring/app.log
```

Open Grafana at `http://127.0.0.1:13000` and sign in as `admin` using the password in `.monitoring/grafana.env`. The GramSupply folder contains overview, resources, database and queues, and application events. In Explore, select Loki for structured logs or Tempo for traces. Use the database and queue gauges alongside the in-app system-health pages. Alertmanager at `http://127.0.0.1:19093` shows local grouped alerts. External alert delivery requires separate configuration.

```bash
pnpm monitoring:test
pnpm monitoring:status
pnpm monitoring:down
```

Use the full sampling ratio for the verification run, then lower it for routine monitoring. Keep the ignored log file and exported local credentials private. The monitoring down command stops its own services and preserves volumes. Retain and rotate the local log with the same care as the telemetry data. See [monitoring security](../docs/monitoring/MONITORING_SECURITY.md).
