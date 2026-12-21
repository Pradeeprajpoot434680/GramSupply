# Development roadmap

1. **Foundation, authentication and UI** — account registration and login, onboarding, addresses, role dashboards and local tooling.
2. **Store, product and inventory management** — wholesale stores, shared master catalog, platform delivery charges, store offers, stock and Supabase Storage.
3. **Shopkeeper marketplace and store discovery** — shopkeeper discovery using the PostGIS repository, product search, comparison, persistent cart and wishlist, and local object storage.
4. **Checkout, orders and payments** — transactional checkout, store-specific orders, inventory reservation, order snapshots, payment integration and idempotency.
5. **Delivery and revenue management** — dispatch, assignment lifecycle, delivery verification, earnings and platform revenue.
6. **Administration, testing and production deployment** — operational workflows, disputes, security and load testing, compliance and release.

Extend the existing feature modules, authorization rules and Prisma migration history as each phase starts.

Phase 4 introduces checkout reservations, test-mode payments and fulfillment up to ready for pickup. See [implementation status](IMPLEMENTATION_STATUS.md) for verification and outstanding configuration.

Phase 5 extends ready-for-pickup orders through verification, tracking, returns, and operational finance. Production configuration and commercial policy remain Phase 6 work.

Phase 6 adds local operational administration, verified reviews, support and deployment preparation. Hosted infrastructure and verification are approval-gated. [Launch checklist](PRODUCTION_READINESS.md)

## Database consistency

See the [Phase 9 consistency audit](database/DATABASE_CONSISTENCY_AUDIT.md) for transaction, reporting and release evidence. Run `pnpm db:check-consistency` against an authorized database for a read-only inventory and finance report.

## Reliability and recovery

See the [Phase 10 reliability audit](reliability/FAULT_TOLERANCE_AUDIT.md) for queue, provider recovery and verification status. Local background processing uses `pnpm worker:dev`.

## Performance and capacity

See the [Phase 11 performance audit](performance/PERFORMANCE_AUDIT.md) for query, cursor, cache and measurement status. Run performance workloads only against a disposable loopback fixture.

## DevSecOps and monitoring

See the [Phase 12.1 verification report](monitoring/MONITORING_TEST_REPORT.md) for local evidence, release preflights, and remaining hosted or owner-controlled work.


## Phase 12.2 release gates

Verify hosted recovery, staging, alert delivery, rollback, provider configuration and commercial approval. [Readiness report](production/PRODUCTION_READINESS.md)
