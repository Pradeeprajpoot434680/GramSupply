# Load testing

Use `pnpm perf:seed` after seeding the fictional demo in a disposable loopback PostgreSQL database named `gramsupply_perf`. It adds up to 2,000 deterministic stores and 24,000 listings with initial movements. The harness accepts `PERF_ORIGIN` only on loopback and requires `PERF_CONFIRM=fixture-only`. It uses an installed k6 binary or Docker. A fictional buyer bearer adds category, store, product and order cursor routes to the read mix.

Run `pnpm perf:smoke` or `pnpm perf:load`. Test thresholds are 1% failed requests and 750 ms p95. Run the read-only consistency report after the workload. More representative mutation and mixed tenant scale tests remain open.
