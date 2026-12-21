# Concurrency testing

Migrate a disposable loopback PostGIS database named `gramsupply_test`. Point `TEST_DATABASE_URL` at it and keep the ordinary environment URLs separate when starting the test runner. Use local SeaweedFS with `TEST_LOCAL_STORAGE=1` for storage coverage. Set the report's `DATABASE_URL` explicitly when auditing this database.

- `pnpm test` runs the full suite.
- `pnpm test:concurrency` selects checkout and transaction regressions.
- `pnpm test:finance` selects delivery-finance and ledger regressions.
- `pnpm db:check-consistency` checks the configured database without modifying inventory or money.

The added tests exercise concurrent journal replay, replay amounts that differ, rejection of balanced lines appended after commit, multi-product checkout rollback at the second reservation, concurrent capture and expiry, and whole-transaction rollback and retry after an injected PostgreSQL serialization error. Tests use fictional data and local providers.

## Local verification

- All 75 tests passed across 15 files with PostgreSQL/PostGIS and local SeaweedFS. The focused concurrency run passed eight tests. The focused finance run passed nine tests with one storage-dependent check skipped there and covered by the full run.
- Fresh migration deployment succeeded. A separate upgrade from the previous migration history preserved before-and-after hashes for 29 seeded journal headers and 80 existing lines. The read-only consistency report returned empty inventory and finance findings for the tested databases.
- Lint, TypeScript checking and the Next.js production build passed.
- Browser and mobile API smoke runs passed against separate seeded local databases using the production build. The mobile journey exercised COD checkout, stock reservation, courier verification, remittance and inspected return.
