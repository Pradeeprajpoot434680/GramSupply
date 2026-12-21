# Failure mode analysis

| Failure | Recovery | Remaining exposure |
|---|---|---|
| Crash after database commit | A later consumer claims the committed email or storage intent | Queue delay depends on scheduler cadence |
| Crash during remote delivery | A later claim checks relevance and uses the original key | SMTP can accept duplicate messages |
| Crash during upload | An expired, unreferenced upload intent is eligible for deletion | Cleanup waits for the upload window and scheduler |
| Stale claim returns after lease expiry | The database rejects its completion or failure update | Consumers need idempotent provider-side effects |
| Payment initiation is unconfirmed | Look up the matching receipt; keep setup unresolved if ambiguous | Operator evidence is required before another create |
| Refund response is lost | Find the existing provider refund by original receipt and reconcile under checkout lock | No match or several matches requires investigation |
| Database is unavailable | Durable processing resumes after connectivity returns | New database-backed writes fail during the outage |
