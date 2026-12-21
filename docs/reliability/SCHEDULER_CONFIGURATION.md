# Scheduler configuration

Use `pnpm worker:dev` for local polling, or `pnpm jobs:worker mail storage-cleanup` for a bounded one-shot. The local worker schedules mail every 30 seconds, delivery, checkout expiry and storage every minute, provider reconciliation every five minutes, and longer maintenance hourly. SIGINT and SIGTERM stop new local scheduling and allow the running invocation to finish.

Hosted deployments use existing authenticated routes and schedule configuration. Durable rows remain due across missed invocations. Verify the selected plan and real scheduler cadence in staging. See [Scheduler setup](../SCHEDULER_SETUP.md).

Before applying the queue migration, stop legacy consumers and let active sends finish. Apply the migration, start the updated consumers, then verify readiness, job history and dead letters. The migration preserves the schedule of pending work and makes already-exhausted legacy work visible.
