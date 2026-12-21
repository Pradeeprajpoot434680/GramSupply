# Phase 12.2 production test report

Local checks completed on 9 December 2026 IST with Node.js 22.19.0. The suite applied all 22 migrations to the isolated PostGIS database `gramsupply_test`. It passed 85 checks and skipped two Redis-specific checks. Both Redis checks then passed against an isolated Redis instance. Web lint, application type checking, mobile type checking and the production build passed. Inventory and finance reconciliation returned zero findings.

The browser journey passed health, readiness, support ticket creation and reply, admin status, private notes and customer follow-up. The Expo API journey passed MFA, registration, role access, cart and wishlist, COD checkout and inventory reservation, courier verification, cash remittance, returns, listings and restocking, support, and logout. These results cover the mobile API. Physical device and store release acceptance are pending.

Seven passive smoke checks passed locally on the production build, covering liveness, readiness, authorization, headers, observability access and customer CORS. Maintenance toggling and the blocked-write guard were verified with a fictional admin. The recovery drill verified PostgreSQL and SeaweedFS together. Prometheus rule tests cover failed, stale and missing backups. [Recovery test report](../backup/RECOVERY_TEST_REPORT.md)

Hosted staging, production-like load, provider failures, delivery to a real on-call recipient, application rollback, disaster cutover and provider reconciliation require separately approved environments.

## COD production checkout follow-up

The isolated PostGIS suite passed 99 tests with Redis and SeaweedFS enabled. Inventory and finance reconciliation again returned zero findings. Three additional smoke-script tests passed with simulated hosted responses. Production web build, lint, web and mobile type checking, Android and iOS Expo bundle exports, and Prometheus alert rules passed. The browser support journey and mobile API commerce journey also passed against separate disposable databases. Signed builds, actual hosted provider behavior and on-call delivery require the staging acceptance run. [Release test cases](RELEASE_TEST_CASES.md)
