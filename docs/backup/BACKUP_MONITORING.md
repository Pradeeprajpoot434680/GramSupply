# Backup Monitoring

The monitored command publishes run status and duration plus timestamps from the last locally verified combined backup. The node exporter textfile collector reads `.monitoring/backup/` and the Backup health Grafana dashboard displays results. Prometheus alerts on failure, a missing signal and snapshot age above 24 hours. To use these rules for hosted providers, export equivalent metrics from the approved runner and rehearse routing to the configured on-call receiver.
