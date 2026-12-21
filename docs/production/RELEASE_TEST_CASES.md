# Production release test cases

Run local tests against a disposable PostgreSQL/PostGIS database named `gramsupply_test` with local SeaweedFS and Mailpit. Use fictional accounts and objects. For hosted cases, record the authorized staging origin, release revision, test time, expected result, actual result, and redacted evidence. Use separate provider resources with test credentials. Exercise production with the approved smoke command after release authorization.

## Automated checks

| Case | Verification | Command or suite |
| --- | --- | --- |
| AUTO-01 | Lint, generated Prisma types, bundled routes, and mobile TypeScript pass | `pnpm lint`, `pnpm typecheck`, `pnpm build`, `pnpm --filter @gramsupply/mobile typecheck` |
| AUTO-02 | Migrations apply on fresh PostGIS and preserve commerce constraints, tenant isolation, immutable history, and balanced postings | `pnpm db:deploy` and `pnpm test` with an isolated database. See `database.test.ts` and `consistency.database.test.ts` |
| AUTO-03 | Password and OTP complete sign-in, replay fails, wrong roles and unrelated customers receive access denials, and private notes stay private | `pnpm test:mobile`, `pnpm test:browser`, `pnpm test:security` |
| AUTO-04 | Checkout rejects stale quotes and insufficient stock, repeated requests avoid duplicate orders, and failed reservations roll back | `checkout.database.test.ts` |
| AUTO-05 | Production rejects test online checkout before writing a checkout or reserving stock. COD succeeds and creates a manual COD payment. Staging permits Razorpay test checkout and rejects live credentials | `checkout.database.test.ts`, `production-integrations.test.ts` |
| AUTO-06 | COD delivery verification, cash collection, remittance, and returns preserve inventory and ledger effects | `delivery.database.test.ts`, `pnpm test:mobile` |
| AUTO-07 | Mail and storage intent survive transaction boundaries and worker retry. Provider retries preserve financial identity | `reliability.database.test.ts`, `production-email.database.test.ts`, `production-integrations.test.ts` |
| AUTO-08 | Backup artifacts authenticate, including empty objects. Tampering, truncation, wrong keys, wrong context, oversized content and unsafe restore targets fail | `recovery.test.ts` |
| AUTO-09 | Hosted smoke checks record readiness, authorization and security headers. Unapproved hosts and missing browser headers fail | `deployment-health.test.ts` |
| AUTO-10 | Metrics reject requests lacking authorization, logs redact internal exceptions, and Prometheus rules detect missed, stale and failed backups | `monitoring.test.ts`, `pnpm monitoring:validate` |

## Hosted acceptance

| Case | Test steps | Pass condition |
| --- | --- | --- |
| STG-01 | Migrate an empty staged database and a staged copy restored from the previous release. Deploy the same candidate revision to private staging | Migration history is complete, readiness succeeds, the intended revision is running, and staging cannot access production data |
| STG-02 | Register and sign in with an approved inbox on web and mobile. Check password reset, OTP expiry and replay, logout revocation, and OAuth if enabled | Messages reach the inbox, invalid or reused credentials fail, and correct users reach their assigned roles |
| STG-03 | Walk through wholesaler setup and listing, buyer address selection and checkout, courier handovers and admin support. Try cross-store changes and unauthorized document access | Each role completes its work and unrelated actors cannot read or modify private records |
| STG-04 | Place a COD order, check checkout, courier and admin views, record cash, retry remittance, test a return, and reconcile inventory and finance | No test payment controls appear in the public profile. Cash amount and status match the order, retries do not double-post, and reconciliation is clean |
| STG-05 | Upload product media and private documents, verify owned access, verify unauthorized access is denied, and run scheduled deletion for an approved fixture | Uploads and authorized reads succeed, access checks protect private data and cleanup processes intent once |
| STG-06 | Record all scheduled jobs running with their intended cadence. Exercise timeout, duplicate invocation, and recovery with pending outbox items | Job history shows execution, retries converge, and no duplicate mail or financial effects appear |
| STG-07 | Back up the database and private objects independently. Restore into a separate hosted project. Compare records, object hashes, job states, inventory, ledger balances and restore timing | The matched recovery point is within the approved recovery objective. Restored jobs reconcile with provider evidence before resuming |
| STG-08 | Trigger an approved staging failure and a backup-freshness alert. Find the request and job in telemetry and confirm delivery and acknowledgment | Dashboards show the failure and recovery, the alert reaches the assigned receiver, and telemetry omits private data |
| STG-09 | Run representative staged load and test database, email, storage and optional cache failure on isolated resources | Results meet the approved latency and error budgets, failures recover safely, and reconciliation stays clean |
| STG-10 | Rehearse rollback from the candidate using the migrated staging database. Exercise maintenance, restore the previous compatible release, and rerun smoke checks | The release recovers within the agreed window and in-flight orders, payments and jobs reconcile |
| STG-11 | Install signed builds on Android and iOS physical devices. Run sign-in, address permissions, checkout, courier handover and app restart | The signed builds reach the authorized HTTPS API, handle denied permissions and offline transitions, and preserve sessions as intended |
| STG-12 | If online payments or payouts are included, verify provider onboarding and test duplicate callbacks, out-of-order events, partial refunds, uncertain timeouts and settlement reconciliation in the approved provider environment | Each provider effect has one matching internal reference and balanced entries. Attach owner and finance sign-off before enabling any live path |

Run hosted health checks with the designated origin and exact approved hostname. Use `pnpm production:smoke` for an authorized production endpoint. The release owner records sign-off on support staffing, customer and seller terms, privacy, tax, COD and payout procedures, and store release where applicable. [Deployment runbook](PRODUCTION_DEPLOYMENT.md) · [Launch checklist](COMMERCIAL_LAUNCH_CHECKLIST.md)

## Inputs for hosted verification

- Authorized staging origin and deployment project with access to its configuration and job history.
- Staging PostgreSQL and private object storage, a verified sender and controlled recipient, an alert receiver, and an isolated hosted recovery destination.
- Approved pilot traffic targets, recovery point and recovery time objectives, and named owners for rollback and on-call.
- A decision on COD-only scope or a separately approved live payment and payout integration. Native public release also needs Android and iOS signing and store access.

Use the provider secret stores for credentials. Keep only redacted evidence and identifiers in the release record.
