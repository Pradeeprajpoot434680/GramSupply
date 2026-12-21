# Operational runbooks

1. Check readiness, scheduled job history and the dead-letter view. Record job, age, count and sanitized status.
2. Inspect dependency health through the authorized integration view. Check hosted delivery logs before manually reissuing an external request.
3. Resume the scheduler after an interruption. Let leases expire naturally when a worker is no longer active.
4. Requeue a storage dead letter with a recorded reason after verifying the incident. The consumer rechecks references before deletion.
5. For ambiguous payments or refunds, compare the original reference to provider records and reconcile. Preserve provider identities and financial history.
6. Verify the finance and inventory report, and record remaining discrepancies for review.

See [security incident response](../security/INCIDENT_RESPONSE.md) for credential and evidence handling.
