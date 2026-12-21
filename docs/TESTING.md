# Testing

Run `pnpm lint`, `pnpm typecheck`, `pnpm test`, and `pnpm build`. Use a dedicated loopback `gramsupply_test` for migration and integration runs. Enable `TEST_LOCAL_STORAGE=1` with SeaweedFS for guarded document, proof and image tests. The tests cover stock contention, signature validation, offer concurrency, OTP idempotency, returns, settlement, ledger balance, reviews and support authorization.

For Phase 6 browser coverage, migrate and development-seed a separate `gramsupply_phase6_browser` database. Set `BROWSER_TEST_PHASE=6` and `BROWSER_TEST_DATABASE_URL`, build, and run `pnpm test:browser`. Existing phase selectors cover complete shopping and delivery journeys. Run production simulator probes against the production build.

## Mobile acceptance

Run the native type check and Android/iOS Expo bundle export using the mobile workspace commands. The separate `pnpm test:mobile` smoke exercises the real API with Mailpit and an isolated seeded PostgreSQL database. It covers registration, OTP, role permissions, checkout, courier handover, cash remittance, inspected returns, inventory and support access. See the [mobile setup and fixture instructions](../apps/mobile/README.md).
