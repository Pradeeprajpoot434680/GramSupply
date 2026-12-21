# Scheduled jobs

Local commands `pnpm checkout:expire` and `pnpm jobs:delivery` share execution tracking with the protected POST job handlers. The delivery job covers dispatch, expiry, location retention and hold release. Reconciliation has a separate POST endpoint. Configure the checkout or delivery bearer secret. The database prevents overlapping executions of a job and allows abandoned work to recover after 30 minutes. Individual commerce operations retain their idempotency keys and locks.

Keep the endpoints behind HTTPS. Choose a scheduler that can send authenticated POST requests, or prepare an approved native Cron adapter. Payment or refund provider recovery still uses the existing administrator reconciliation workflows. Orphaned-object cleanup and external alerts require separate configuration.
