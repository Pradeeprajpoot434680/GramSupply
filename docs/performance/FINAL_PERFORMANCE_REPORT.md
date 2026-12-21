# Final performance report

See the [baseline](BASELINE_MEASUREMENTS.md), [performance audit](PERFORMANCE_AUDIT.md), and [load test setup](LOAD_TESTING.md). Results measure local response, query, and cache behavior. Hosted capacity, cache configuration, monitoring and external traffic are separate release checks.

## Public HTTP comparison

The original and updated production builds used the same demo scale and the same 20-request sequential measurement. Values include local HTTP overhead. These paths had no direct query change, and the samples can vary with runtime conditions.

| Endpoint | Before p50/p95 | After p50/p95 | Before/after bytes |
|---|---:|---:|---:|
| Homepage | 11.8 / 23.9 ms | 9.8 / 19.0 ms | 55,003 / 55,006 |
| Liveness | 8.2 / 13.2 ms | 8.7 / 16.8 ms | 15 / 15 |
| Readiness | 12.4 / 41.9 ms | 12.1 / 15.1 ms | 18 / 18 |

Lint, type checking, the production build, the 83-test database/application suite, two separate Redis tests, browser and mobile smoke tests, and a local OTLP export check passed. The database report returned no inventory or finance discrepancies after the regression suite.

## Database work

The large performance fixture contained 2,011 stores and 24,130 listings. The host reported an Intel Core i5-1135G7, eight available CPU threads and 15 GiB RAM. PostgreSQL/PostGIS, the local application and k6 used the same host. Query timings are one warmed `EXPLAIN ANALYZE` per statement.

| Metric | Previous query shape | Implemented query shape |
|---|---:|---:|
| Listing ID page database execution | 26.866 ms | Included in one shared statement |
| Listing totals database execution | 23.126 ms | Included in one shared statement |
| Combined page and count database execution | 49.992 ms sum of separate executions | 27.200 ms |
| Raw eligibility/join statements per listing page | 2 | 1 |

The sum represents database work measured sequentially. The old implementation submitted independent statements in parallel, so this comparison does not establish a 45.6% reduction in API latency. The site still performs the separate page hydration step.

The real eligible-store function returned 305 rows in 4.628 ms on the warmed large fixture. In a separate indexable predicate query without role and status joins, PostgreSQL selected `Store_active_location_gist` and executed in 0.701 ms. The differently sized cold baseline is not comparable.

## Cache comparison

Category requests used one fictional authenticated buyer against the same large database. Each mode recorded 30 sequential requests after the initial request.

| Measure | Redis disabled | Redis enabled |
|---|---:|---:|
| Initial request, including route and connection warm-up | 192.6 ms | 245.1 ms |
| Warm p50 | 13.6 ms | 17.6 ms |
| Warm p95 | 23.6 ms | 33.4 ms |
| Redis key reads | — | 30 hits, 1 miss |

Redis warmed successfully with a 96.8% hit ratio. Warm p95 was higher with Redis at this scale and network boundary. Keep Redis disabled by default. Database CPU, Redis process memory, and managed Redis latency were outside this comparison.

## Readiness

- IMPLEMENTED_AND_VERIFIED_LOCALLY applies to the marketplace query change, cursor behavior, Redis invalidation and outage fallback tests, authorized development metrics, and local operation trace export.
- OPTIONAL_FEATURE_DISABLED applies to Redis and OpenTelemetry in standard configuration.
- IMPLEMENTED_BUT_HOSTED_VERIFICATION_PENDING applies to hosted cache and observability connections, index behavior at hosted scale, and deployment connection budgets.
- Hosted rollout, revised capacity spending and any monitoring service selection remain PENDING_OWNER_DECISION.

Before/after authenticated search p95, cart and checkout request p95, connection pressure, job throughput, frontend bundle and image size, CPU and memory utilization were outside the measured comparison. Hosted capacity and user-facing rendering targets remain open.

After stopping Redis, all 31 category calls succeeded using PostgreSQL fallback. The first request took 109.8 ms, then the 30-request sample had a p50 of 12.7 ms and a p95 of 16.2 ms. This was a recovery check after the load runs rather than a randomized cache latency comparison.

## k6 local read workloads

The same 2,011-store, 24,130-listing fixture served the homepage, health and readiness, and authenticated category, nearby store, product and cursor reads. Redis was enabled for these workload checks. Duration is the configured workload window. Each profile passed the 750 ms p95 and below-one-percent request failure thresholds.

| Profile | Duration | Peak VUs | Requests | RPS | p95 | p99 | Failed |
|---|---:|---:|---:|---:|---:|---:|---:|
| Smoke | 8 s | 1 | 33 | 4.04 | 137.09ms | 173.78ms | 0.00% |
| Normal load | 20 s | 5 | 422 | 20.96 | 114ms | 160.31ms | 0.00% |
| Stress | 30 s | 10 | 669 | 22.16 | 75.97ms | 92.08ms | 0.00% |
| Spike | 20 s | 10 | 535 | 26.66 | 95.29ms | 144.28ms | 0.00% |
| Soak | 60 s | 3 | 800 | 13.32 | 73.4ms | 94.69ms | 0.00% |

All five profiles completed with zero HTTP failures. The post-workload inventory and finance report returned no discrepancies. The local scrape rejected missing bearer authentication and exposed bounded marketplace histogram labels to an authorized scrape. A production dependency audit reported zero advisories on the installed versions.

The profiles used closed-loop virtual users with 200 ms pacing. RPS is observed traffic for each window. Saturation, arrival-rate drops, process resource utilization, marketplace writes, longer soak testing and production scale remain unverified.
