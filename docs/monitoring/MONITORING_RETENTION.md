# Monitoring retention

Prometheus rotates at time and size limits. Loki and Tempo retain seven days with persistent named volumes. The separate local application file requires local rotation. Stop commands preserve metrics, logs, traces and Grafana state.
