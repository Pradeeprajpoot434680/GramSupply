# Monitoring security

Services listen on loopback. Metrics require a separate bearer file, Grafana requires login, and Alloy sees one file. Access local host services only on trusted development machines. Do not expose these unauthenticated internal backends through public ingress.
