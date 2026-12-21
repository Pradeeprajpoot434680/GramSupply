# Architecture

GramSupply is a modular monolith using Next.js 16 App Router, React 19, strict TypeScript, Tailwind CSS, shadcn/ui source components, Lucide, React Hook Form, Zod, Auth.js, Prisma and PostgreSQL. Tooling includes pnpm, ESLint, Prettier, Vitest and GitHub Actions.

```text
src/
  app/                 Public, authentication and role route groups, REST handlers
  components/
    forms/             Interactive account, onboarding and address forms
    layout/            Public and role-specific navigation and page layouts
    ui/                Shared component primitives
  config/              Site identity, locale and search preferences
  lib/                 Auth.js, Prisma client, authorization, errors and formatting
  modules/
    auth/              Roles, validation, hashing, registration and authentication
    users/             Policies, profile and settings services, persistence and actions
    addresses/         Address validation, ownership, default selection and services
  proxy.ts             Coarse signed-session requirement for role dashboards
prisma/                Schema, migrations and seed script
tests/                 Unit and isolated PostgreSQL integration tests
docs/                  Architecture and runbooks
.github/workflows/     CI
```

Server Components render public content and authenticated private views. Client Components handle form interactivity and geolocation. Server Actions validate input and derive the actor from the authenticated session. Role operations use server-side policies, explicit field lists, scoped queries and transactions. Private API responses carry `Cache-Control: private, no-store`.

Set `APP_NAME` before building to rebrand the application. CSS variables define the theme. Local font files support Latin and Devanagari. Formatting utilities use `en-IN`, INR and Asia/Kolkata. Hindi translations can be introduced with message catalogs when content is available.

Framework references [Next.js Proxy](https://nextjs.org/docs/app/getting-started/proxy), [Auth.js Credentials](https://next-auth.js.org/providers/credentials), and [shadcn/ui Button](https://ui.shadcn.com/docs/components/radix/button).

## Trade operations

Phase 2 modules under `src/modules` cover stores, catalog, store products, delivery pricing, inventory, product requests, geo, storage, audit and notifications. The seller and admin pages share the foundation dashboards and `src/components/seller` primitives. They derive the actor server-side. A read-only API uses the same repositories, and role-scoped server actions use the same mutation services.

Store owners may prepare data while pending. Discovery and market listings require active verified stores and wholesalers. The catalog supplies shared package identity. Listings contain seller-specific prices and stock and the resolved platform delivery charge. Stock and price events and audit records have database-enforced append-only histories. The bounded CSV import revalidates on confirmation and writes valid rows and their movements together.

See [database details](DATABASE.md), [pricing invariants](DELIVERY_PRICING.md), and [inventory locking](INVENTORY_MANAGEMENT.md).

## Future modules

Phase 3 consumes the geographic and marketplace listing repositories for the shopkeeper experience. Carts and orders link shopkeepers to store listings. Orders own immutable price and charge snapshots and link to payment allocations. Phase 5 will add delivery assignments for verified delivery partners.

## Phase 3 shopping

`src/modules/marketplace` owns location selection, store and listing projections, SQL search and comparison. `src/modules/cart` owns transactional draft updates, pricing and validation, and `src/modules/wishlist` owns saved listings and atomic moves. `src/components/marketplace` renders the shared shopkeeper shell and routes. The existing trade media service routes writes and reads through a local S3 adapter or the hosted Supabase adapter according to environment, with identical authorization and metadata logic.

Checkout reuses cart validation against the selected delivery address, locks inventory and commits store orders with immutable snapshots in one transaction. Payment capture, reservation expiry and order cancellation share the checkout lock. Network calls to the payment provider run outside these transactions.

## Phase 5 delivery and accounting

Delivery extends the Phase 4 order workflow at ready for pickup. Assignment, verification and finance use the existing actor and checkout locks, with additional shipment locks where needed. PostgreSQL enforces competing assignment and settlement restrictions and immutable balanced ledger events. See [delivery architecture](DELIVERY_ARCHITECTURE.md).

## Phase 6 operations

Support, verified reviews, account administration and operational health extend the monolith. Scheduled handlers share durable PostgreSQL job admission and recovery. See [final audit](FINAL_PROJECT_AUDIT.md).

## Database consistency

See the [Phase 9 consistency audit](database/DATABASE_CONSISTENCY_AUDIT.md) for transaction, reporting and release evidence. Run `pnpm db:check-consistency` against an authorized database for a read-only inventory and finance report.

## Reliability and recovery

See the [Phase 10 reliability audit](reliability/FAULT_TOLERANCE_AUDIT.md) for queue, provider recovery and verification status. Local background processing uses `pnpm worker:dev`.

## Performance and capacity

See the [Phase 11 performance audit](performance/PERFORMANCE_AUDIT.md) for query, cursor, cache and measurement status. Run performance workloads only against a disposable loopback fixture.

## DevSecOps and monitoring

See the [Phase 12.1 verification report](monitoring/MONITORING_TEST_REPORT.md) for local evidence, release preflights, and remaining hosted or owner-controlled work.


## Recovery architecture

The local adapter packages a PostgreSQL snapshot and referenced SeaweedFS objects. Hosted recovery requires independent backups and an owner-approved cutover. [Backup architecture](backup/BACKUP_ARCHITECTURE.md)
