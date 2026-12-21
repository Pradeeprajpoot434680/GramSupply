# Monitoring

Use `GET /api/health` for process liveness and `GET /api/health/ready` for database, configuration and migration readiness. Both return small status responses. Admin → System health shows database and migration state, configured storage, payment mode, and counts of job failures, refunds and webhook failures. Storage configuration is reported separately from verified storage availability.

Job failures emit a structured event with the job and execution ID. Inspect job history for recovery. External error collection and alert routing require an approved service and hosted verification.
