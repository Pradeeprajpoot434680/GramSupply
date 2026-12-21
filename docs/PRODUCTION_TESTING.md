# Production integration testing

Run the full suite with `TEST_DATABASE_URL` set to the isolated loopback `gramsupply_test` database. Apply migrations with its runtime and direct URLs before testing. For real local object tests start SeaweedFS and set `TEST_LOCAL_STORAGE=1`. Use an isolated, seeded browser fixture database for the end-to-end flows.

The suite checks the environment matrix with synthetic configuration, Resend message construction and HTTP handling, scheduler secret validation, email links and session revocation, Supabase HTTP contracts, and Razorpay payment and webhook state transitions. Mocked HTTP contracts do not verify external account permissions or delivery.

Before external testing, provision staging projects and authorized test credentials. Check read-only connectivity with `pnpm integrations:check`. Test a PostGIS search and authorized upload and download in the actual staging bucket. Confirm an email arrives at an approved inbox. Register the provider's test webhook and exercise duplicate, late, failed and missed-callback cases and refund reconciliation. Confirm scheduler executions in the job history. Use no live financial credentials for automated tests. Real payouts remain blocked until an arrangement is approved and implemented.

## Local verification record

- The complete migration history applied to fresh PostGIS databases. The same additive migrations applied to the preserved local demo database.
- The suite passed 66 tests against `gramsupply_test`, including actual SeaweedFS round trips and mocked external provider responses.
- Mailpit accepted verification, reset and password-change messages. The verification and reset links were consumed against a disposable local user.
- The compiled app started with synthetic staging and production configurations. Payment, refund and settlement simulator endpoints returned HTTP 404 in both modes. These checks contacted no hosted providers.
- Headless Chrome passed the simulated purchase, seller fulfillment, dispatch, pickup and drop-off codes, scoped location, earnings, settlement retry and ledger reconciliation journey.
- Chrome also passed the production-build support journey after the mobile form overflow fix. This covered readiness, ticket creation, administrator replies, private-note visibility and customer follow-up.
