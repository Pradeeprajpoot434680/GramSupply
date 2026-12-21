# GramSupply Phase 12.1 verification

## CI and security evidence

- Actionlint validated all five GitHub workflows. The CI-equivalent run passed 85 tests plus two isolated Redis integration tests, web and mobile type checks, lint, the production build, and local browser and mobile API smoke journeys. The inventory and finance reports found no discrepancies.
- The focused security suite passed 11 tests. The production registry audit reported no known vulnerabilities. A 628-file source scan passed through a temporary Git index because this workspace had no usable repository history. GitHub push protection and history coverage remain configuration work.
- The installed web and mobile dependency inventory produced a CycloneDX 1.6 SBOM with 607 package identities. The loopback-only passive probe passed all seven checks, including anonymous authorization, baseline headers and telemetry visibility. CodeQL execution and container advisory scanning were not verified.
- Staging and production workflows are read-only preflights. Hosted GitHub workflow execution, branch and tag rules, protected environment reviewers, and release approval remain pending. Production migrations, provider activation, financial activity and deployment were outside this verification.

## Monitoring verification

| Component | Implemented | Ran locally | Observed signal | Dashboard or query verification | Status |
|---|---|---|---|---|---|
| Prometheus | Yes | Yes | Authenticated PostgreSQL probe, API and runtime metric families | Verified Prometheus query | IMPLEMENTED_AND_VERIFIED_LOCALLY |
| Grafana | Yes | Yes | Provisioned Prometheus, Loki and Tempo datasources | Authenticated Grafana API found the overview | IMPLEMENTED_AND_VERIFIED_LOCALLY |
| Loki and Alloy | Yes | Yes | A sanitized application record carried the response request ID and trace ID | Loki query returned the correlated record | IMPLEMENTED_AND_VERIFIED_LOCALLY |
| Tempo | Yes | Yes | Stored an exported order API span | Retrieved the span by the Loki trace ID | IMPLEMENTED_AND_VERIFIED_LOCALLY |
| OpenTelemetry | Yes | Yes | Fixed operation name and status. The synthetic query value was absent. | Tempo span query verified | IMPLEMENTED_AND_VERIFIED_LOCALLY |
| Node Exporter | Yes | Yes | Host CPU, available memory and receive bytes | Verified metric samples | IMPLEMENTED_AND_VERIFIED_LOCALLY |
| cAdvisor and per-container collection | Open | — | Docker CLI memory snapshot only | — | OPTIONAL_FEATURE_DISABLED |
| PostgreSQL exporter | App probe implemented | App probe | Availability, connections, lock waits | Authenticated scrape and database outage | IMPLEMENTED_AND_VERIFIED_LOCALLY for app gauges. Standalone exporter open. |
| Redis exporter | Open | — | Redis behavior covered by integration tests | — | OPTIONAL_FEATURE_DISABLED |
| Blackbox Exporter | Yes | Yes | Healthy response and stopped-app failure | Probe output verified | IMPLEMENTED_AND_VERIFIED_LOCALLY |
| Alertmanager | Yes | Yes | Active local database failure alert | API returned an active alert | IMPLEMENTED_AND_VERIFIED_LOCALLY |
| Exception tracker | Server logging | Yes | Controlled 500 grouped and correlated without exception text | Unit assertion and local log stack | IMPLEMENTED_AND_VERIFIED_LOCALLY for server logs. Hosted and browser tracking open. |
| Queues and finance | Yes | Yes | Bounded queue metrics. Ledger gauge is populated from the reconciliation job. | Queue scrape, synthetic rule test and consistency report | IMPLEMENTED_AND_VERIFIED_LOCALLY for queue and local consistency evidence |

Prometheus and Alertmanager container validators passed. The eight running monitoring containers used approximately 437 MiB combined in a point-in-time Docker memory snapshot. This is local idle or light-use evidence. Monitored load, sustained utilization, disk growth and hosted capacity remain unverified.

## Controlled failures

| Failure | Detection | Log | Metric or trace | Alert | Recovery evidence |
|---|---|---|---|---|---|
| Application exception | Controlled HTTP 500 unit test | Fixed category and request ID. Error details absent. | Trace not tested for this failure | Not exercised | User-facing response remained sanitized |
| Database unavailable | Fixture bound to an unreachable database. Readiness became HTTP 503. | Provider details excluded | Database probe fell to zero | Active internal Alertmanager event observed | Healthy database scrape verified separately |
| Redis unavailable | Isolated integration test | Not exercised | No exporter | Not exercised | PostgreSQL category fallback passed |
| High CPU | No stress injection | — | Current host CPU samples verified | Not exercised | — |
| High memory | No stress injection | — | Memory samples verified | Rule present | — |
| Background job failure | Dead-letter rule simulation | Not exercised here | Synthetic queue gauge | Promtool fired rule | Existing recovery suite passed |
| Trace receiver unavailable | App ran with an unreachable loopback OTLP endpoint | Exporter error details excluded from access records | Application readiness stayed HTTP 200 | Not exercised | Normal export verified separately |
| Application stopped | Stopped the disposable fixture | NOT_APPLICABLE | Blackbox returned probe_success 0 | Not exercised for this scenario | Healthy liveness probe verified separately |

## Open release work

External alert delivery, hosted telemetry, browser exception tracking, managed exporter setup, full monitored load and host coverage, and independently verified backups require separate follow-through. GitHub security and environment protections and any hosted spend remain PENDING_OWNER_APPROVAL. Phase 12.2 owns restore rehearsal and production launch. The local monitoring services remain in their dedicated Compose project. Start the app with the [quick start](../../monitoring/README.md) to populate current application panels.
