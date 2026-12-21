# Implementation status

## Available locally

Phases 1 and 2 continue to provide authentication, role dashboards, account onboarding, seller catalog and inventory, store verification, platform delivery pricing, CSV imports, product requests and audit history.

Phase 3 adds the shopkeeper marketplace, saved delivery location and radius, PostGIS store and product discovery, list and map views, catalog and category search, exact-package seller comparison, recently viewed items, a multi-store draft cart, wishlist and transactional moves. Prices and delivery charges use current listing amounts. The cart flags location, stock, eligibility, minimum spend and price changes.

The local Docker stack includes PostgreSQL with PostGIS and private SeaweedFS object storage with persistent volumes. The same media service retains the hosted Supabase adapter. Local image operations can be exercised without hosted credentials.

## Verified

- The additive migration applied to the existing local development and test databases and to fresh Docker PostgreSQL databases. PostGIS 3.7.0 was available in the container after migration.
- Both Compose services reached healthy status. An actual image uploaded before a SeaweedFS restart was readable after restart.
- All 40 unit and integration tests passed, including local image upload, retrieval, replacement, deletion, ownership and private-request checks.
- The checked-in browser smoke test passed at 1280 px and 360 px against a separate Docker database. It covered location, the map, search, product pages, cart quantity changes, grouped totals, wishlist moves and persistence across logout and login.
- ESLint, strict TypeScript, Next.js production build on Node.js 22, and the frozen lockfile passed. The production dependency audit reported no known vulnerabilities.

## Pending production configuration

Hosted Supabase and its private bucket, Vercel deployment, hosted GitHub Actions verification, production domain, production tile provider and commercial delivery pricing remain pending. Additional pending work includes email delivery and verification, password reset, delivery-partner approval, localization and commercial policy review.

## Phase 4 checkout, orders and payments

Phase 4 adds checkout, store-specific order snapshots, inventory reservations, local payment simulation, Razorpay test-mode integration, and seller fulfillment through ready for pickup. See [checkout](CHECKOUT.md) and [payment architecture](PAYMENT_ARCHITECTURE.md). Gateway verification with a configured Razorpay test account remains pending.

### Phase 4 verification

- Both additive migrations applied to the configured local application database and the separate PostGIS test databases. The optional checkout demonstration seed completed twice on a separate database.
- ESLint, strict TypeScript and the optimized Next.js production build passed. All 47 unit and integration tests passed with local PostGIS and SeaweedFS. Coverage includes stock contention, capture deduplication, payment failure and retry, late capture, signed payment events, cancellation review and partial refunds.
- Chrome passed the mobile checkout and desktop seller and administrator journey. It covered saved address selection, multi-store capture after retry, order history, selective cancellation and reservation release, refund, receipt, reorder, store-scoped fulfillment, and administrative cancellation review.
- The existing shopping journey passed at 1280 px and 360 px on the production build. The production simulator route returned 404.
- The expiry CLI executed against a separate seed database, and the configured local development application returned HTTP 200.

### Pending Phase 4 operational configuration

- Razorpay merchant test credentials and provider webhook delivery are required for a real test transaction and refund. Automated tests exercise signed payment events and the local simulator without merchant credentials.
- A scheduler can invoke the protected expiry endpoint or run the expiry CLI. Production tax receipts, COD policy, commercial cancellation and refund rules, and the legal and accounting configuration require owner approval.

## Phase 5 delivery and finance

The application creates shipments on ready-for-pickup, handles capacity-aware offers, verifies pickup and delivery, and coordinates failure and inspected returns. Seller payables, delivery earnings, COD remittance, simulated settlements, and recognized platform revenue use the append-only ledger. The role dashboards expose only authorized delivery and financial records. See [delivery architecture](DELIVERY_ARCHITECTURE.md) and [platform revenue](PLATFORM_REVENUE.md).

Both Phase 5 migrations applied to the configured local database and to isolated PostGIS databases. The optimized production build, ESLint and strict TypeScript passed. The configured local application returned HTTP 200, and the delivery job reported zero ledger discrepancies on the isolated Phase 4 fixture database. The full suite passed all 55 tests with private SeaweedFS storage enabled. It covered capacity contention, offer expiry, stock and OTP idempotency, scoped document and proof access, returns, COD, settlement retry, and database-enforced balanced postings.

Chrome passed the main Phase 5 journey at phone and desktop widths, including checkout, manual offer, both handover codes, scoped foreground location, earnings, settlement failure and retry, and reconciliation. A separate browser run verified unavailable capacity, persisted offer expiry and inspected returns. The existing shopping regression passed at both widths on the production build, where the payment, location and settlement simulator endpoints returned 404.

Production delivery notification channels, operational capacity limits, legal retention and verification policies, banking integrations, and commercial payout and return rules remain pending. Local deployment uses browser foreground tracking and estimated straight-line distances.

## Phase 6 administration and operations

The existing app now includes a database-backed admin dashboard, account controls, support conversations and private attachments, verified reviews with moderation, readiness endpoints, and durable job history. Private transaction tables have RLS enabled. Public help and policy drafts describe the working local pilot, and the web manifest exposes the application icons.

Both additive migrations applied to the local Docker application database and independent test databases. The local release verified 60 automated tests with PostGIS and SeaweedFS, strict typing, lint, the optimized production build and a registry dependency audit. Browser runs passed mobile and desktop shopping, the four-role delivery and settlement journey, and the support workflow with private notes. The restored fixture preserved all nine migrations and the selected administrative, support and operational records.

Hosted Supabase and Vercel, hosted CI execution, commercial policies, administrative MFA and account recovery, external monitoring and schedulers, and larger workload verification remain release gates. See [final audit](FINAL_PROJECT_AUDIT.md), [performance report](PERFORMANCE_REPORT.md) and [production readiness](PRODUCTION_READINESS.md).

## Phase 8 security hardening

Track application findings, verification and the release gate in the [security audit](security/SECURITY_AUDIT.md) and [security readiness](security/SECURITY_READINESS.md).

## Database consistency

See the [Phase 9 consistency audit](database/DATABASE_CONSISTENCY_AUDIT.md) for transaction, reporting and release evidence. Run `pnpm db:check-consistency` against an authorized database for a read-only inventory and finance report.

## Reliability and recovery

See the [Phase 10 reliability audit](reliability/FAULT_TOLERANCE_AUDIT.md) for queue, provider recovery and verification status. Local background processing uses `pnpm worker:dev`.

## Performance and capacity

See the [Phase 11 performance audit](performance/PERFORMANCE_AUDIT.md) for query, cursor, cache and measurement status. Run performance workloads only against a disposable loopback fixture.

## DevSecOps and monitoring

See the [Phase 12.1 verification report](monitoring/MONITORING_TEST_REPORT.md) for local evidence, release preflights, and remaining hosted or owner-controlled work.


## Phase 12.2 verification

Local recovery and application regressions passed. Hosted setup and public launch remain approval gates. [Readiness report](production/PRODUCTION_READINESS.md)
