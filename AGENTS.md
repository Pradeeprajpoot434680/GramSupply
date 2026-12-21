# GramSupply development

- Extend the existing Next.js App Router, Auth.js, Prisma and PostgreSQL modules. Use pnpm and Node.js 22.12 or later.
- Use the authenticated server actor. Check the role and resource ownership independently. For listings, confirm the listing belongs to the exact owned store in the request.
- Preserve existing Prisma migration history. Keep PostGIS geography, the generated sellable stock column, partial indexes, RLS and append-only history constraints in SQL migrations.
- A catalog product identifies one exact sellable package. Every listing references a master product. Keep package identity stable when listings exist.
- Use Decimal for money. Treat explicit zero delivery cost as configured. Listing creation and delivery-cost changes take the platform setting lock before reading or updating resolved prices.
- Change stock through the inventory service. Preserve actor/store/listing lock order, movement history, and reserved-stock constraints. Checkout must snapshot prices and delivery costs.
- Put secrets in local or hosted environment settings. Keep service-role storage credentials server-only. Development seed data is fictional and local-only.
- Before finishing, run lint, type checking, tests, and the production build. For integration checks, apply migrations to an isolated database named `gramsupply_test` and use it for the suite.
- Use the selected owned shopkeeper address and its persisted radius for marketplace reads and cart validation. Keep store eligibility in the shared PostGIS function. Use the shopper projection for catalog results.
- Keep draft carts separate from orders and reservations. Serialize cart and wishlist mutations with the shopkeeper user lock, read authoritative listing prices and stock, and move items transactionally.
- Use the local SeaweedFS adapter for file integration checks, and keep the Supabase adapter for hosted environments. Media authorization applies before serving private objects.

- Checkout creates store orders and HELD reservations atomically. Preserve buyer → checkout → store → listing lock order where applicable, exact Decimal totals, immutable purchase snapshots and provider verification outside long database transactions. Reserve without decreasing on-hand stock. Keep simulator code gated by development mode and Razorpay restricted to test credentials.
- Reconcile provider callbacks, expiry and refunds under the checkout lock. Keep delivery transitions in Phase 5 services and retain the Phase 4 order and refund invariants.

- Phase 5 handover locks the checkout, shipment, store and listings before consuming or restoring stock. Keep verification and the inventory or accounting effects in one transaction. Never log verification codes or expose private document storage references.
- Keep financial history append-only and post exact balanced entries with unique business references. Keep payout and OTP simulation development-only.

- Scope support, review and attachment reads before serving data. Keep internal support notes private. Preserve job history, database limits, and default-deny RLS for commerce records. Hosted setup requires explicit release approval.

- Insert a financial journal and all its lines in the same transaction. Use the existing posting service and treat changed payloads on a posting key as conflicts. Opt into transaction retries only for database-only callbacks that can safely restart.

- Persist email and storage cleanup intent with its business transaction. Keep provider calls outside database transactions, fence queue updates by live lease and claim generation, and preserve provider identity when recovering an uncertain financial request.

- Keep cache data limited to approved presentation projections. PostgreSQL remains authoritative for eligibility, access checks, prices, stock and money. Use disposable loopback fixtures for load and mutation testing.

- Keep release pipelines pinned, test against disposable infrastructure, and require explicit owner authorization for hosted deployment and migrations. Correlate operational signals with bounded labels and omit credentials, request bodies, database statements and private references.


## Phase 12.2 recovery

Keep recovery targets isolated and explicit. Preserve authenticated archives, private scratch storage, and commerce maintenance controls. [Runbooks](docs/backup/BACKUP_ARCHITECTURE.md)
