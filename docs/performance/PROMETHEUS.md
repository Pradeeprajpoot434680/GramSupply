# Prometheus

Development instances expose `/api/metrics` when `PERF_METRICS_ENABLED=true` and `METRICS_SECRET` is at least 32 characters. Configure bearer authentication at scrape time with a restricted credential file. Hosted app environments do not expose this route. Histograms use the fixed `operation` and `status_class` labels. Queue, database and Redis exporters and hosted aggregation remain pending.

Use the [scrape example](../../tests/performance/config/prometheus.example.yml) from a host that can reach the loopback app. Create the bearer token file separately and restrict its permissions.
