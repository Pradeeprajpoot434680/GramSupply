# Production readiness

Phase 7 extends the existing web, mobile and PostgreSQL services with environment selection, conditional configuration, account recovery, provider email, a durable outbox, private object handling, authenticated scheduled jobs and operational checks. The project continues to use the same checkout reservations, order lifecycle, inventory movement history, delivery handover constraints, ledger, and role and ownership checks.

**Release status: test-mode staging candidate.** Hosted provider credentials and infrastructure have not been verified. The repository permits only Razorpay test keys. Real settlements require a separate owner-approved provider and funds-flow arrangement. No external deployment, provider charge, real payout or data transfer was performed.

| Integration    | Local status                                                      | Hosted implementation                                                                                             | External verification | Remaining requirement                                                                            |
| -------------- | ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | --------------------- | ------------------------------------------------------------------------------------------------ |
| Database       | Fresh PostGIS database and isolated suite passed                  | Prisma pooled runtime and separate migration connection, environment check and admin bootstrap                    | Pending               | Provision PostgreSQL, confirm PostGIS and runtime permissions, backups and restore               |
| Storage        | SeaweedFS integration and Supabase HTTP contract passed           | Private Supabase bucket, authorized proxy, profile images, artwork signing, deletion retry and approved copy tool | Pending               | Provision private bucket, check roles and exercise real reads and writes                         |
| Payments       | Simulator and signed provider-state tests passed                  | Razorpay test Checkout, callback and webhook verification, order receipt recovery and scheduled checks            | Pending               | Merchant test access and webhook registration. Live policy remains blocked                       |
| Refunds        | Simulator, reconciliation and idempotency contract passed         | Locked accounting and persisted Razorpay refund request key                                                       | Pending               | Verify test refund statuses and the merchant account's applicable idempotency support            |
| Email          | Mailpit verification, reset and password-change notices delivered | Authenticated SMTP or Resend plus durable outbox                                                                  | Pending               | Verify sending domain, approved inbox delivery and operational handling of failures              |
| Authentication | Single-use account links and mobile-session revocation tested     | Auth.js, mobile bearer sessions, email OTP, password reset and optional web Google OAuth                          | Pending               | Confirm provider SMTP or Resend delivery and real HTTPS OAuth callbacks                          |
| Settlements    | Ledger and simulated settlement tested                            | Real disbursement disabled                                                                                        | Blocked               | Approve seller and courier funds flow and provider access                                        |
| Scheduler      | Local CLI, lock and recovery tests passed                         | Bearer-authenticated Vercel or external scheduler endpoint                                                        | Pending               | Configure schedule and verify actual invocations and alerting                                    |
| Maps           | Existing Leaflet and location flows preserved                     | Environment-configured HTTPS tile URL and attribution                                                             | Pending               | Approve provider, plan and public key restrictions                                               |
| Tracking       | Delivery location and scope covered locally                       | PostgreSQL location and foreground polling                                                                        | Pending               | Validate location freshness on target devices and privacy policy                                 |
| Monitoring     | Structured logs, request IDs, readiness and job history available | Safe health and authenticated integration status                                                                  | Pending               | Configure hosted log retention and alerts. Optional third-party monitoring remains unimplemented |

The three additive migrations introduce email recovery and outbox records, a durable refund provider request key, and object deletion retry records. Existing local demo and test databases were preserved. The deployment order is documented in [production deployment](PRODUCTION_DEPLOYMENT.md), the configuration matrix in [environment variables](ENVIRONMENT_VARIABLES.md), and provider limitations in [the audit](PRODUCTION_INTEGRATION_AUDIT.md).

## Database consistency

See the [Phase 9 consistency audit](database/DATABASE_CONSISTENCY_AUDIT.md) for transaction, reporting and release evidence. Run `pnpm db:check-consistency` against an authorized database for a read-only inventory and finance report.

## Reliability and recovery

See the [Phase 10 reliability audit](reliability/FAULT_TOLERANCE_AUDIT.md) for queue, provider recovery and verification status. Local background processing uses `pnpm worker:dev`.

## Performance and capacity

See the [Phase 11 performance audit](performance/PERFORMANCE_AUDIT.md) for query, cursor, cache and measurement status. Run performance workloads only against a disposable loopback fixture.

## DevSecOps and monitoring

See the [Phase 12.1 verification report](monitoring/MONITORING_TEST_REPORT.md) for local evidence, release preflights, and remaining hosted or owner-controlled work.


## Phase 12.2 release decision

The public launch remains blocked pending the [Phase 12.2 readiness matrix and owner setup](production/PRODUCTION_READINESS.md).
