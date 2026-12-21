# Security testing

Run `pnpm lint`, `pnpm typecheck`, `pnpm test:security`, `pnpm audit`, `pnpm audit --prod` and `pnpm build`. Apply migrations to a fresh loopback PostgreSQL/PostGIS database named `gramsupply_test` before running `pnpm test` with `TEST_DATABASE_URL`. Enable `TEST_LOCAL_STORAGE=1` with the local SeaweedFS service for object integration. Use a separately seeded browser database and Mailpit for the web and mobile smoke runners.

Coverage includes origin checks, malformed media and bounded streaming, throttled response headers, password hashing and reset revocation, role and ownership boundaries, payment signatures and idempotency, scoped media and hosted configuration rules. Local checks exercise the application contract using fictional accounts. Hosted TLS, production data-plane grants, external alerting, and independent security assessment remain outside the local evidence.

## Phase 8 verification record

- The isolated PostGIS and SeaweedFS suite passed 71 tests across 14 files. The focused security and configuration command passed 10 tests. The migrated database was disposable and used fictional data.
- Lint, web and mobile type checking, and the Next.js production build passed.
- Chrome and local Mailpit verified the email code requirement, administrator logout revocation, and buyer and administrator support visibility against a production build.
- Full-workspace and production-only registry audits both reported zero advisories on the final lockfile. The initial scan reported 14 advisories, including three critical and three high. The fixes update the test runner and apply targeted resolutions for affected transitive dependencies in lint and Expo tooling.
- The source secret check passed using a temporary Git index derived from the current workspace and ignore rules because the workspace did not contain usable Git metadata. This check covered 458 files. History and previously removed files require the original checkout.
- The local dependency install reports an existing optional Auth.js Nodemailer peer-version mismatch. GramSupply uses its own mail module, and the Mailpit journey exercises that module.
- The updated Expo toolchain generated a fingerprint and exported Android and iOS JavaScript bundles. No physical device or signed native release build was part of this verification.
- The mobile API smoke passed against a separate seeded database. It verified request-size rejection, password and email OTP, role isolation, COD checkout, stock reservation, delivery verification, cash remittance, inspected return, support privacy, and logout. Dispatch fixtures isolate the named courier so rotation cannot change the test actor between shipments.
