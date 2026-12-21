# Performance report

Run `pnpm benchmark http://127.0.0.1:3001` against a loopback app. The harness warms each endpoint, then reads the full response for 20 sequential requests. It reports p50, p95 and response bytes. Existing PostGIS predicates, catalog search, pagination, private cache controls, and object-storage image conversion remain in place. Results cover the named local HTTP paths only. A realistic-scale mixed workload, cold starts, authenticated routes, and Lighthouse scores remain separate tests.

Local production build measurements on Node.js 22, with PostGIS and SeaweedFS on the same machine and a fictional fixture containing four accounts and nine stores. Each path returned 20 successful responses. The final HTTP measurement ran after the build and browser test had finished.

| Path      | p50     | p95     | Response bytes |
| --------- | ------- | ------- | -------------- |
| Homepage  | 11.6 ms | 17.1 ms | 55,110         |
| Liveness  | 7.9 ms  | 13.3 ms | 15             |
| Readiness | 10.0 ms | 11.7 ms | 18             |

A single `EXPLAIN ANALYZE` on the restored nine-store fixture returned three eligible stores in 90.5 ms, with 1,365 shared buffer hits and one read. This function-level sample includes execution overhead and does not resolve internal query-plan details or establish production throughput.
