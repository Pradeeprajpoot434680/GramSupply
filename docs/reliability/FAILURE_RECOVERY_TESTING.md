# Failure recovery testing

Run `pnpm test:reliability` with an isolated loopback PostgreSQL database named `gramsupply_test`. Migrate that database and set `TEST_DATABASE_URL` separately from the normal application URL. Set `TEST_LOCAL_STORAGE=1` with the local SeaweedFS service for storage recovery coverage. The full suite additionally exercises financial recovery, concurrency and application regressions.

| Failure scenario | Expected recovery | Local evidence | Invariant |
|---|---|---|---|
| Crash after order creation | Committed outbox survives worker absence | Committed outbox claimed in a later operation. Forced outbox rollback leaves no row. Full checkout process-kill injection remains open. | Outbox and transaction share commit |
| Crash after claim | Another worker recovers when lease expires | Lease expired in test and second claim increments generation | One logical event |
| Duplicate event | Second claim or processing is a no-op | Six consumers produced one initial claim | No duplicate claim |
| Lease final attempt expires | Move to dead letter | Fixture becomes terminal and body is scrubbed | Work remains visible |
| Stale completion | Reject old claim update | Expired and reclaimed fence rejected | New worker remains authoritative |
| Payment timeout | Same provider receipt recovered, without a new create on empty lookup | Stubbed timeout and receipt lookup | One create request |
| Refund response lost | Verified provider receipt applied through existing financial transaction | Stubbed provider lookup and one refund journal | No new provider create |
| Settlement response lost | Recovery requires verified provider response | External provider disabled | No real transfer |
| Email outage | Persist retry with the same identity | Stubbed 429, delayed retry and terminal 422 | Stable provider key |
| Scheduler downtime | Due work remains eligible for next run | Queue recovery and existing scheduled execution tests | Work survives invocation boundary |
| Database outage | Fail writes and resume on restored connectivity | Live outage injection pending | Operational evidence pending |

Sign-off, provider outages and deployment performance require hosted verification.

## Local verification

- Full isolated suite with SeaweedFS passed 83 tests across 16 files. Focused reliability suite passed 11 tests across three files.
- Lint and TypeScript checks passed. Finance and inventory consistency reports returned no discrepancies on the tested data.
- A Phase 9 to Phase 10 migration rehearsal preserved pending email and storage work, surfaced exhausted rows as dead letters and scrubbed terminal mail. A separate local worker run finished its in-flight invocation and exited cleanly on SIGTERM.
- The Next.js production build passed. The browser smoke opened the administrator dead-letter page. The mobile API smoke passed checkout, delivery, cash remittance, return and support flows. The local one-shot mail and storage jobs both succeeded.
