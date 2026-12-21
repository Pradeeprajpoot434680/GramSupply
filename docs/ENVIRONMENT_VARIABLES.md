# Environment variables

Use `.env.example` as the catalog. Each environment needs its own AUTH_SECRET, DATABASE_URL, DIRECT_URL and, where explicitly configured, NEXTAUTH_URL. Keep development seed overrides, simulator data and local storage credentials in loopback environments. Hosted secrets belong in the hosting provider configuration.

Set STORAGE_PROVIDER and its matching SeaweedFS or Supabase settings. Keep CHECKOUT_JOB_SECRET, DELIVERY_JOB_SECRET, DELIVERY_OTP_SECRET and any Razorpay test secrets server-side. NEXT_PUBLIC_TILE_URL and NEXT_PUBLIC_TILE_ATTRIBUTION configure browser map tiles, and payment, OTP and settlement simulations follow the documented development gates.

## Phase 7 configuration

Choose `.env.development.example`, `.env.staging.example` or `.env.production.example`. Run `pnpm env:check` with environment variables loaded from the intended deployment. It reports field names and never prints values.

| Variable                                                                                                 | Use and conditions                                                                                                                                                       | Visibility                            |
| -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------- |
| `APP_ENV`                                                                                                | Set `development`, `staging` or `production`. Explicit development works in a compiled local build. Legacy environments derive from hosting or Node mode.                | Server                                |
| `DATABASE_URL`, `DIRECT_URL`                                                                             | Runtime pool and migrations connection. Both required. Hosted mode rejects loopback database hosts.                                                                      | Secret                                |
| `AUTH_SECRET`, `NEXTAUTH_URL`                                                                            | Random secret of at least 32 characters and canonical auth origin. Hosted mode requires HTTPS. Rotate the secret only with a plan for existing sessions and sealed mail. | Secret and public origin respectively |
| `STORAGE_PROVIDER`                                                                                       | `local` or `supabase`. Hosted mode requires `supabase`.                                                                                                                  | Server                                |
| `LOCAL_STORAGE_ENDPOINT`, `LOCAL_STORAGE_BUCKET`, `LOCAL_STORAGE_ACCESS_KEY`, `LOCAL_STORAGE_SECRET_KEY` | Local SeaweedFS only. Endpoint defaults to loopback port 9000. Access credentials required for local uploads.                                                            | Server, keys secret                   |
| `SUPABASE_URL`, `SUPABASE_TRADE_BUCKET`, `SUPABASE_SERVICE_ROLE_KEY`                                     | HTTPS project origin, private bucket name and service credential. Required for Supabase.                                                                                 | Server, credential secret             |
| `PAYMENT_PROVIDER`                                                                                       | `simulator` with legacy alias `local`, or `razorpay`. Only explicit local mode can simulate payments.                                                                    | Server                                |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`                                      | Required for Razorpay, test keys only. Only the ID is returned to checkout.                                                                                              | Secrets except key ID                 |
| `ENABLE_LIVE_PAYMENTS`, `ENABLE_REAL_SETTLEMENTS`                                                        | Default false. True is rejected under current repository policy and payout approval.                                                                                     | Server                                |
| `SETTLEMENT_PROVIDER`                                                                                    | `simulator` locally or `disabled`. Hosted simulation is rejected.                                                                                                        | Server                                |
| `EMAIL_PROVIDER`, `EMAIL_FROM`                                                                           | `smtp` by default or `resend`. Sender is required, with legacy fallback to `SMTP_FROM`.                                                                                  | Server                                |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `RESEND_API_KEY`                  | SMTP or Resend settings. SMTP defaults to port 465 with implicit TLS, otherwise 587. Authenticated SMTP required for hosted mode.                                        | Server, credentials secret            |
| `ENABLE_EMAIL_NOTIFICATIONS`                                                                             | Default false. Enables queueing transactional and welcome email. Login and account-link delivery have separate controls.                                                 | Server                                |
| `SCHEDULER_PROVIDER`, `CRON_SECRET`                                                                      | `local`, `vercel` or `external`. Hosted providers require a random bearer secret of at least 32 characters.                                                              | Server, secret                        |
| `RATE_LIMIT_PROVIDER`                                                                                    | Defaults to `postgres`. PostgreSQL is the supported durable implementation.                                                                                              | Server                                |
| `LOG_LEVEL`, `LOG_FORMAT`, `ERROR_MONITORING_PROVIDER`                                                   | Minimum severity defaults to `info`, format to `json` with optional `pretty`. Only `none` is supported for external error monitoring.                                    | Server                                |
| `NEXT_PUBLIC_TILE_URL`, `NEXT_PUBLIC_TILE_ATTRIBUTION`                                                   | Provider tile URL and attribution, used in compiled browser bundles. Rebuild after a change.                                                                             | Public                                |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`                                                               | Optional paired web OAuth credentials. Register the canonical callback in the Google console.                                                                            | ID and secret respectively            |

The prior templates retain the configuration for checkout expiry, COD, storage upload limits, delivery privacy, hosted support and test databases. Keep `SEED_MODE=development` and demo dataset flags off hosted deployments.

## Performance and capacity

See the [Phase 11 performance audit](performance/PERFORMANCE_AUDIT.md) for query, cursor, cache and measurement status. Run performance workloads only against a disposable loopback fixture.

`CACHE_PROVIDER` defaults to `none`. Local `redis` accepts a loopback `REDIS_URL`. Approved hosted `redis-rest` uses server-only `REDIS_REST_URL` and `REDIS_REST_TOKEN`. `OTEL_ENABLED` gates Node.js tracing, with standard OTLP endpoint and sampling settings. `PERF_LOG_SLOW` enables slow-operation logs. `PERF_METRICS_ENABLED` and a separate `METRICS_SECRET` unlock the authenticated development-only metrics endpoint.

## DevSecOps and monitoring

See the [Phase 12.1 verification report](monitoring/MONITORING_TEST_REPORT.md) for local evidence, release preflights, and remaining hosted or owner-controlled work.

`MONITOR_ACCESS_LOGS=true` enables fixed-operation access logs. Development metrics require the secret generated by `pnpm monitoring:up`. Use the documented local OTLP endpoint to verify traces. Production preflight reads the approved environment host and origin from GitHub environment variables.


## Backup and recovery settings

Local recovery uses `BACKUP_DATABASE_URL`, `BACKUP_DIR`, `BACKUP_KEY_HEX`, `RESTORE_DATABASE_URL`, `RESTORE_STORAGE_ENDPOINT`, `RESTORE_STORAGE_BUCKET`, `RESTORE_STORAGE_ACCESS_KEY` and `RESTORE_STORAGE_SECRET_KEY`. [Recovery architecture](backup/BACKUP_ARCHITECTURE.md)
