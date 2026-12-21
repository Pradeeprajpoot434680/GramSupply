# Incident response

1. Assign an incident owner. Record the time, environment, affected functionality, request IDs and what is known.
2. Preserve relevant restricted audit records, provider event IDs, logs and approved snapshots. Store evidence with access controls.
3. Contain the affected account or provider surface. Revoke sessions, rotate exposed secrets, and restrict the relevant endpoint or role. Coordinate provider holds before changing payment or settlement state.
4. Trace payment and delivery state against checkout, reservation and financial ledgers. Preserve append-only history and use the approved reconciliation workflow.
5. Validate the fix in staging. Verify key rotation, access boundaries and queue recovery before restoring access.
6. Record scope, fix, recovery evidence, communications and follow-up owners. Use the approved contacts and reporting procedures.

See [backup and recovery](../BACKUP_AND_RECOVERY.md) and [rollback](../ROLLBACK_PLAN.md). Exercise this runbook against fictional data before production.
