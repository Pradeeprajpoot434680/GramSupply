# Scheduler setup

Run `pnpm jobs:worker` locally for a single sweep, or select jobs with `pnpm jobs:worker mail provider-reconciliation`. A local OS scheduler can invoke this command repeatedly. The worker exits after processing each selected job.

For hosted infrastructure, set `SCHEDULER_PROVIDER=vercel` or `external` and configure a random `CRON_SECRET` of at least 32 characters. Invoke `GET /api/jobs/run/<name>` with the bearer secret. Vercel Cron sends it automatically when configured. `vercel.json` contains frequent checkout, dispatch, email and provider checks and daily ledger and token maintenance. Verify the plan supports that frequency and duration before using the Vercel configuration. The same endpoint supports a separate approved scheduler. [Vercel Cron](https://vercel.com/docs/cron-jobs/manage-cron-jobs) · [Vercel function limits](https://vercel.com/docs/functions/limitations)

| Job                     | Work                                                                           |
| ----------------------- | ------------------------------------------------------------------------------ |
| expire-checkouts        | Release expired inventory holds                                                |
| delivery                | Dispatch, expire offers, release payable holds and apply tracking maintenance  |
| mail                    | Claim and send a bounded batch of queued mail                                  |
| provider-reconciliation | Query recent payments and reconcile known pending refunds                      |
| reconciliation          | Inspect stored ledger balances                                                 |
| storage-cleanup         | Retry recorded deletions after checking references                             |
| auth-retention          | Batch-delete expired account, OTP and mobile credentials and old email records |

Database leases and job history coordinate execution across instances. Check **System health → Scheduled job history** after configuration. Review failed jobs and incomplete provider claims. The storage cleanup job retries recorded deletions after checking for an active database reference. It does not scan or purge a bucket.
