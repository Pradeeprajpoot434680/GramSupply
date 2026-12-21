# Provider architecture

Web and mobile clients call the same server services. Prisma transactions, authorization, reservations and the ledger remain authoritative. `src/config/environment.ts` resolves application mode and provider selection, while `src/config/client.ts` carries public map settings.

| Capability    | Development                       | Hosted                                                     |
| ------------- | --------------------------------- | ---------------------------------------------------------- |
| Database      | Compose PostGIS                   | PostgreSQL and PostGIS through a pooled runtime connection |
| Payments      | Simulator or Razorpay test        | Razorpay test only                                         |
| Storage       | SeaweedFS                         | Private Supabase bucket                                    |
| Email         | SMTP and Mailpit                  | Authenticated SMTP or Resend                               |
| Settlements   | Simulator                         | Blocked pending an approved payout arrangement             |
| Scheduler     | One-shot CLI worker               | Authenticated Vercel Cron or external scheduler            |
| Notifications | PostgreSQL inbox and email outbox | Same database-backed path                                  |
| Tracking      | Foreground location and polling   | Same role-scoped polling                                   |

Provider calls happen outside long financial transactions. Verified results are applied through existing checkout and ledger locks. SMTP and Resend implement the same email contract. The email outbox is inserted in the same transaction as the associated notification. Provider calls are retried outside the transaction with bounded leases, backoff and stable IDs. SMTP can duplicate delivery if the process dies after acceptance and before recording success. Resend's idempotency retention is provider-specific. Auth links in the outbox are encrypted and cleared after acceptance.

The public health endpoint does not call external providers. The authenticated integrations page and CLI can make read-only provider probes. Startup configuration, read-only connectivity and actual test transactions are distinct checks.
