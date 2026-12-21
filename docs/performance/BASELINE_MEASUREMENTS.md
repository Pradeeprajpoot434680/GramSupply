# Baseline measurements

The Phase 10 production build ran on Node.js 22 against a disposable local PostGIS database seeded with 11 stores and 130 listings. The benchmark warmed each endpoint and then timed 20 sequential full-body responses.

| Path | p50 ms | p95 ms | Bytes |
|---|---:|---:|---:|
| Homepage | 11.8 | 23.9 | 55,003 |
| Liveness | 8.2 | 13.2 | 15 |
| Readiness | 12.4 | 41.9 | 18 |

A single cold function-level geography query returned five nearby stores in 53.1 ms. That timing includes first execution and does not establish steady-state geography performance. The larger in-place comparison is in the [final report](FINAL_PERFORMANCE_REPORT.md).
