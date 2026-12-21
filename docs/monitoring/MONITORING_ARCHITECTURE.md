# Monitoring architecture

Prometheus scrapes the protected application endpoint plus local infrastructure, and the blackbox service probes liveness and readiness. Grafana supplies provisioned dashboards across Prometheus, Loki and Tempo. Alloy forwards marked application log entries. The application exports sampled spans directly to Tempo through loopback OTLP.
