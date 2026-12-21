# Capacity planning

For an observed request rate and average response time, estimate mean in-flight requests as requests per second multiplied by seconds per response. For hosted planning, add per-instance Prisma connection budgets, checkout concurrency, queue arrival and drain rates, and a peak margin. The bounded loopback sample does not identify a production breaking point. Use staging with representative data and active shoppers before sizing resources.

## Illustrative planning scenarios

Assume one percent of registered accounts are active simultaneously at peak, each making one request every eight seconds. Assume 50 KiB of retained database rows and indexes per registered account for an initial planning model. Replace this storage assumption with measured write amplification, per-order growth and retention before provisioning. Object storage, backups and replicas are separate.

| Registered accounts | Assumed peak active | Projected average peak RPS | Illustrative database footprint | Validation needed |
|---|---:|---:|---:|---|
| 1,000 | 10 | 1.25 | 49 MiB | Establish pool and queue baseline |
| 10,000 | 100 | 12.5 | 488 MiB | Confirm real request and checkout mix |
| 50,000 | 500 | 62.5 | 2.4 GiB | Exercise hosted pool and concurrent workers |
| 100,000 | 1,000 | 125 | 4.8 GiB | Measure hosted headroom, recovery and retention |

These scenarios are projections. They assume independent requests and do not account for rural network retries, shopping bursts, or provider delays.
