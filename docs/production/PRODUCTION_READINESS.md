# Phase 12.2 production readiness

Public launch is blocked. Local regressions, encrypted backup integrity and isolated recovery passed. The table records which release evidence is available.

| Area | Local evidence | Release gate |
| --- | --- | --- |
| Application, authorization and mobile | Lint, types, build, integration, browser and Expo API journeys passed | Verify private staging, device acceptance, roles and load at expected pilot traffic |
| Database and object storage | All migrations applied. Isolated PostgreSQL and SeaweedFS restored with zero reconciliation findings | Create environment-specific resources, enable independent backups and PITR, and restore into a private hosted target |
| Backup and recovery | Authenticated encryption, full object copy, restore safeguards, retention review, backup dashboard and alert rules | Implement and verify independent hosted archive copies, provider metrics and alert delivery. Approve retention and RPO/RTO |
| Email, jobs and Redis | Mailpit and disposable Redis used. The recovery fixture had no pending mail or storage jobs | Verify approved email sender, schedule execution and retry/replay with pending jobs. Redis is optional |
| Payments and settlement | COD and cash remittance passed. Razorpay is restricted to test credentials | Approve the COD operating policy. Leave live payments and payouts disabled until their approvals and acceptance |
| Incident response and rollback | Incident, maintenance and release runbooks available | Staff on-call, rehearse alert escalation and rollback against staging, and capture results |
| Hosting and commerce | Existing deployment and cost guides reviewed | Confirm commercial plans, domain, legal and finance obligations, cost, observability and public release authorization |

## Owner setup sequence

1. Approve scope, commercial accounts, region, pilot budget, domain, recovery targets, credential custody and on-call ownership. [Owner decisions](OWNER_DECISIONS.md) · [Cost inputs](INFRASTRUCTURE_COST.md)
2. Create separate staging and production hosting, PostgreSQL with PostGIS, and private buckets. Add distinct credentials and origins using the environment templates. [Environment setup](ENVIRONMENT_SETUP.md) · [Database setup](DATABASE_SETUP.md) · [Storage setup](STORAGE_SETUP.md)
3. Verify email and scheduled jobs. If Redis is in scope, configure its isolated endpoint and test its fallback. [Email](EMAIL_SETUP.md) · [Scheduler](SCHEDULER_SETUP.md) · [Redis](REDIS_SETUP.md)
4. Configure independent backup storage, key recovery, retention, metrics and alert routing. [Backup architecture](../backup/BACKUP_ARCHITECTURE.md) · [Monitoring](MONITORING_SETUP.md)
5. Deploy restricted staging. Apply migrations and bootstrap an administrator. Verify the app and mobile APIs, providers, traffic limits, alert delivery, restore and rollback. [Staging setup](STAGING_SETUP.md) · [Migrations](DATABASE_MIGRATIONS.md) · [Bootstrap](PRODUCTION_BOOTSTRAP.md)
6. Approve the launch checklist and deploy via the production runbook. Verify smoke checks and monitor the rollout. [Launch checklist](COMMERCIAL_LAUNCH_CHECKLIST.md) · [Deployment](PRODUCTION_DEPLOYMENT.md)
7. Investigate exceptions with request IDs, follow the rollback procedure when needed and restore into isolated resources for verification before incident cutover. [Operations](../operations/OPERATIONS_GUIDE.md) · [Rollback](../operations/ROLLBACK_PLAN.md) · [Disaster recovery](../backup/DISASTER_RECOVERY_PLAN.md)

Use the release test cases to record acceptance evidence for hosted setup, COD, recovery, monitoring, rollback and signed device builds. [Release test cases](RELEASE_TEST_CASES.md)
