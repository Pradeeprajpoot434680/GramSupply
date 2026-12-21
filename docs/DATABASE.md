# Database and deployment

PostgreSQL is the system of record. Prisma reuses the client across development reloads. Dates use PostgreSQL `timestamptz` and serialize as UTC timestamps.

| Model                   | Relationship and constraints                                                                                 |
| ----------------------- | ------------------------------------------------------------------------------------------------------------ |
| `User`                  | UUID, unique normalized email, optional unique normalized mobile, role and account status                    |
| `ShopkeeperProfile`     | Optional one-to-one extension of User, default radius 20 km                                                  |
| `WholesalerProfile`     | Optional one-to-one extension of User, nullable GSTIN and separate verification status                       |
| `DeliveryPersonProfile` | Optional one-to-one extension of User, vehicle, verification, availability and optional encrypted licence    |
| `Address`               | Many per User, partial unique index for one default per user, nullable coordinate pair with range constraint |
| `AuthAttempt`           | Hashed rate-limit key, counter and indexed expiry                                                            |

Registration creates the account and matching profile atomically. Profile and address records cascade on account deletion. Address mutations lock the actor’s user row before applying changes. The first address becomes default and deleting the default promotes the oldest remaining address. The user row lock serializes simultaneous default changes, and the partial unique index enforces the rule in PostgreSQL. Row-level security is enabled without Data API policies. Prisma should connect with the database owner or another explicitly configured backend role.

## Environment

| Variable                                      | Use                                                                                                                                             |
| --------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                                | Runtime PostgreSQL connection                                                                                                                   |
| `DIRECT_URL`                                  | Prisma migration connection                                                                                                                     |
| `AUTH_SECRET`                                 | Random secret of at least 32 characters for Auth.js and keyed rate-limit identities. Phase 1 derives a separate licence encryption key from it. |
| `NEXTAUTH_URL`                                | Canonical origin for local and self-hosted use. Vercel supplies its host automatically.                                                         |
| `APP_NAME`                                    | Optional branding at build time                                                                                                                 |
| `SEED_MODE`                                   | Explicitly choose `development` or `admin`                                                                                                      |
| `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Required for admin seed mode. Use a unique strong password of at least 12 characters.                                                           |
| `TEST_DATABASE_URL`                           | Optional isolated loopback database named `gramsupply_test`                                                                                     |

### Isolated integration tests

```bash
docker compose exec postgres createdb -U gramsupply gramsupply_test
export TEST_DATABASE_URL=postgresql://gramsupply:local-development@127.0.0.1:5432/gramsupply_test
DATABASE_URL="$TEST_DATABASE_URL" DIRECT_URL="$TEST_DATABASE_URL" pnpm db:deploy
pnpm db:generate
pnpm test
```

Use disposable local test databases. The suite confirms the selected database name before writing and removes the accounts it creates. `AUTH_SECRET` can come from `.env` during local testing.

### Supabase and Vercel

Use the Supabase transaction pooler on port 6543 in `DATABASE_URL` with `pgbouncer=true`, `sslmode=require`, and a small per-instance `connection_limit` such as 1 to start. Use the direct connection on port 5432 for `DIRECT_URL`, or the session pooler on 5432 for IPv4-only migration runners. URL-encode credentials. Run `pnpm db:deploy` from an authorised release runner that can reach the migration endpoint. Set the corresponding environment variables in Vercel and use `pnpm build`. Use distinct databases and secrets for preview and production.

See the [Prisma Supabase guide](https://www.prisma.io/docs/orm/v6/overview/databases/supabase).

Admin provisioning is explicit. Set `SEED_MODE=admin` and the three admin variables in the authorised process, run `pnpm db:seed`, then remove the temporary credentials. The script never converts an existing account into an admin. For security maintenance, remove expired `AuthAttempt` rows periodically using trusted operations access. Expired counters reset automatically on the next attempt.

## Phase 2 migration

Apply the additive PostGIS trade migration before running the extended seed. The development and test databases both need the matching PostGIS server package. Docker Compose and CI use a PostGIS-enabled image. For an existing Docker volume, keep the current PostgreSQL major version and back up data before switching database images. [PostGIS setup](GEOSPATIAL_SEARCH.md)

| Models                                 | Relationships                                                                                                   |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Store, StoreOperatingHours             | User owns multiple stores. Store has up to seven unique operating days and one generated geography point.       |
| Category, Brand, MasterProduct         | Category supports a parent tree. Master product references a category, optional brand, and its creating admin.  |
| MasterProductImage, TradeImage         | Product gallery and primary-image constraint. TradeImage maps role-scoped resource IDs to private bucket paths. |
| ProductDeliveryCost, PlatformSetting   | One optional override per product and a typed platform default.                                                 |
| StoreProduct                           | Unique store and catalog product pair, optional unique seller SKU per store, generated sellable stock.          |
| InventoryMovement, ProductPriceHistory | Append-only records reference the listing and actor.                                                            |
| ProductRequest                         | References the seller and store, with optional suggested category and an approved product.                      |
| Notification, AuditLog                 | User-scoped inbox and protected append-only audit records.                                                      |

The Phase 2 integration suite leaves traceable records in the disposable test database because trade histories are append-only. Use only `gramsupply_test` on loopback. Test records use unique fixture identities. Development seeds are idempotent and restricted to explicit development mode on loopback.

## Phase 3 migration

The additive marketplace migration adds `ShopkeeperProfile.selectedAddressId` with a nullable address reference. Server actions verify that the address belongs to the authenticated shopkeeper. Customer rows have RLS enabled.

- A `Cart` belongs to one user and has many `CartItem` rows. Each distinct seller listing appears once in a cart. Line quantity counts sellable packages and price snapshots are Decimal.
- `WishlistItem` links a user to one saved seller listing. `MarketplaceView` keeps a bounded list of recently viewed entries.
- The shared PostGIS function exposes eligible nearby store IDs and geographical distance to authorized repositories. The Phase 2 distance wrapper calls the same function. A separate runtime role needs execute access to both functions when using the wrapper.

## Phase 4 checkout relationships

A shopkeeper owns CheckoutSessions. Each session owns a Payment and one Order per store. An Order owns immutable OrderItems, OrderStatusHistory and Invoice records. Each OrderItem has one InventoryReservation tied to the current listing. A Payment owns PaymentAttempts, per-order PaymentAllocations and Refunds. A Refund links to its order or a late or excess PaymentAttempt. PaymentWebhookEvent deduplicates provider event identity independently. See [inventory reservation](INVENTORY_RESERVATION.md).

Apply the Phase 4 checkout and cancellation-review migrations with `pnpm db:deploy`. They add transaction tables, monetary checks, the inventory movement reserved-stock balances, and review fields on orders. Existing cart and catalog records require no data conversion.

## Phase 5 migrations

Run `pnpm db:deploy`. The delivery-finance migration adds shipment, assignment, history, location, verification, proof, issue, cash collection, capacity, payout-policy, earning, seller-payable, settlement and ledger data. The distance migration adds a PostGIS helper that works with the existing extension schema. Opening ledger entries come from existing Phase 4 allocations and refunds.

## Phase 6 migrations

The support and operations migration adds tickets, private messages, status history, job execution and expiring rate counters. The reviews and privacy migration adds completed-purchase reviews, reviewer reports and RLS on commerce tables. Apply in order with `pnpm db:deploy`.

## Database consistency

See the [Phase 9 consistency audit](database/DATABASE_CONSISTENCY_AUDIT.md) for transaction, reporting and release evidence. Run `pnpm db:check-consistency` against an authorized database for a read-only inventory and finance report.

## Reliability and recovery

See the [Phase 10 reliability audit](reliability/FAULT_TOLERANCE_AUDIT.md) for queue, provider recovery and verification status. Local background processing uses `pnpm worker:dev`.

## Performance and capacity

See the [Phase 11 performance audit](performance/PERFORMANCE_AUDIT.md) for query, cursor, cache and measurement status. Run performance workloads only against a disposable loopback fixture.


## Commerce maintenance

Migration `20261208050000_commerce_maintenance` creates the audited platform setting used by new commerce writes. [Maintenance guide](operations/MAINTENANCE_GUIDE.md)
