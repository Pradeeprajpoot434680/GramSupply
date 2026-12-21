# Grafana dashboards

Use the local application histogram once an authenticated Prometheus scrape is configured. A p95 panel can use `histogram_quantile(0.95, sum by (le, operation) (rate(gramsupply_api_duration_seconds_bucket[5m])))`. Build a request rate panel from the histogram count and group 5xx rates by operation. A deployed Grafana stack and datasource provisioning were outside local application verification.

Import the [application dashboard](../../tests/performance/config/gramsupply-dashboard.json) and select the local Prometheus data source. It provides request rate, p95 duration, and 5xx rate by operation.
