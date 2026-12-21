# Background jobs

| Job | Trigger | Business effect |
|---|---|---|
| expire-checkouts | Local or hosted scheduler | Release expired holds under checkout lock |
| delivery | Local or hosted scheduler | Dispatch and delivery housekeeping |
| mail | Local worker or scheduled endpoint | Claim and dispatch due email |
| storage-cleanup | Local worker or scheduled endpoint | Recheck and delete unreferenced objects |
| provider-reconciliation | Local or hosted scheduler | Verify order and refund observations |
| reconciliation | Local or hosted scheduler | Report ledger discrepancies |
| auth-retention | Local or hosted scheduler | Remove expired auth records and aged terminal mail in bounded batches |

See [Scheduled jobs](../SCHEDULED_JOBS.md) for operational context.
