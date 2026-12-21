# Local development

Use Node.js 22.12 or later, pnpm and Docker Compose. The application connects to a single PostgreSQL database with PostGIS. SeaweedFS runs as a separate S3-compatible service for local image files. The Compose stack binds PostgreSQL and S3 to loopback and uses named volumes `pgdata` and `objectdata`.

```bash
cp .env.example .env  # fresh checkout only
openssl rand -hex 32  # paste the output as AUTH_SECRET
docker compose up -d --wait
pnpm install --frozen-lockfile
pnpm db:migrate
pnpm db:seed
pnpm dev
```

Existing workspaces can keep their current PostgreSQL connection URLs. Install the matching PostGIS package for a native PostgreSQL server. Add the local storage variables from `.env.example` and start only the object storage service with `docker compose up -d --wait object-storage` when PostgreSQL is already available. Keep the named volumes to preserve data across restarts. Set a different `LOCAL_POSTGRES_PORT` if port 5432 is occupied and match the port in the database URLs when using that container.

After seeding, sign in with `shopkeeper@example.test` and the development password from the README. The Ajmer demonstration address is selected when the demo account has no previous marketplace selection. The demo includes near and distant stores, verified and unavailable statuses, identical products offered by different stores, and explicit, default, and zero delivery costs.

## Test locally

```bash
docker compose exec postgres createdb -U gramsupply gramsupply_test
export TEST_DATABASE_URL=postgresql://gramsupply:local-development@127.0.0.1:5432/gramsupply_test
DATABASE_URL="$TEST_DATABASE_URL" DIRECT_URL="$TEST_DATABASE_URL" pnpm db:deploy
TEST_LOCAL_STORAGE=1 pnpm test
pnpm lint
pnpm typecheck
pnpm build
```

The storage test uses actual image bytes and requires the local object service. Test fixtures use unique names and the suite validates the database identity before writing. Separate development and test databases protect existing data.

## Browser smoke test

With the local storage service running and Chrome or Chromium installed, build the application and seed a separate browser database. The smoke runner starts and stops its own app and headless browser. Set `CHROME_BIN` to your browser executable when needed.

```bash
docker compose exec postgres createdb -U gramsupply gramsupply_phase3_browser
export BROWSER_TEST_DATABASE_URL=postgresql://gramsupply:local-development@127.0.0.1:5432/gramsupply_phase3_browser
DATABASE_URL="$BROWSER_TEST_DATABASE_URL" DIRECT_URL="$BROWSER_TEST_DATABASE_URL" pnpm db:deploy
DATABASE_URL="$BROWSER_TEST_DATABASE_URL" DIRECT_URL="$BROWSER_TEST_DATABASE_URL" pnpm db:seed
pnpm build
pnpm test:browser
```

The runner validates the loopback database identity. The journey changes the demo account’s cart, wishlist, and location in the named browser database. It covers both 1280 px and 360 px viewports.

## Phase 4 checkout

Apply migrations with `pnpm db:deploy` and start `pnpm dev` with `PAYMENT_PROVIDER=local`. Use `pnpm checkout:expire` to process expired holds. Enable COD explicitly with `ENABLE_CASH_ON_DELIVERY=true`. For a disposable browser database named `gramsupply_phase4_browser`, apply migrations and seed, then set `BROWSER_TEST_PHASE=4` and `BROWSER_TEST_DATABASE_URL` before running `pnpm test:browser`. See [local payment simulation](LOCAL_PAYMENT_SIMULATOR.md).

Set `SEED_CHECKOUT_DEMO=true` with development seed mode to add checkout examples for separate `checkout-<scenario>@example.test` buyers. Use the documented demo password. The examples reserve stock on the two demonstration listings. Pending examples have regular expiration.

## Local marketplace demo

Set `SEED_LOCAL_MARKET_DEMO=true` before `pnpm db:seed` to add two verified wholesalers with stocked stores near Ajmer. Enable `SEED_CHECKOUT_DEMO=true` and `SEED_DELIVERY_DEMO=true` to include sample orders, deliveries, returns, and settlements. Use the email codes in [Mailpit](http://127.0.0.1:8025) for local sign-in.

## Phase 5 local delivery

Use `PAYMENT_PROVIDER=local` and run `pnpm db:deploy`, then `pnpm dev`. The opt-in `SEED_DELIVERY_DEMO=true` flag adds fictional offers, completed deliveries, returns, policies and settlements. `pnpm jobs:delivery` creates missing shipments for Phase 4 orders, runs dispatch and checks finance and retention. A scheduler can invoke the secured `POST /api/jobs/delivery` endpoint. Set `DELIVERY_JOB_SECRET` for the endpoint.

Run the browser flow on a separate loopback database named `gramsupply_phase5_browser` with the delivery seed enabled. Set `BROWSER_TEST_PHASE=5` and `BROWSER_TEST_DATABASE_URL` before `pnpm test:browser`. See [development verification](DELIVERY_VERIFICATION.md).

For browser exception cases, seed a separate loopback database named `gramsupply_phase5_exceptions` with `SEED_DELIVERY_DEMO=true`. Run the browser test with `BROWSER_TEST_PHASE=5`, `BROWSER_DELIVERY_SCENARIO=exceptions`, and the matching `BROWSER_TEST_DATABASE_URL`. The test prepares stale location and expired offer fixtures, then advances the failed shipment through a verified return.

## Phase 6 local checks

Run `pnpm db:deploy` and start the local app. Health and admin job history are available after the new migrations. Use a dedicated browser fixture database for automated support checks. [Testing](TESTING.md)
