# Phase 10 fault tolerance audit

The existing PostgreSQL email outbox and storage deletion queues now share lease, fencing and retry mechanics. Image unlink and replacement commit their deletion intents with the database change. Managed uploads save compensating cleanup intent before contacting storage. Payment and refund recovery preserve provider identity across uncertain responses.

| Module | Previous issue | Implemented solution | Verification | Final status |
|---|---|---|---|---|
| Transactional outbox | Storage cleanup could be lost after a reference committed | Storage intents share the reference transaction. Existing mail outbox remains transactional. | Rollback and storage recovery tests | IMPLEMENTED_AND_VERIFIED_LOCALLY |
| Event consumers | Retry logic duplicated across queues | Domain-specific consumers share claim and outcome logic | Concurrent claims and repeated processing | IMPLEMENTED_AND_VERIFIED_LOCALLY |
| Background jobs | Local worker ran a single invocation | Added local polling mode with signal-aware shutdown | Local commands and scheduler tests | IMPLEMENTED_AND_VERIFIED_LOCALLY |
| Job coordination | Availability doubled as an implicit lease | PostgreSQL atomically claims due rows and skips locked rows | Six parallel claimants, one claim | IMPLEMENTED_AND_VERIFIED_LOCALLY |
| Processing leases | Final attempt could disappear from processing after a crash | Recover expired leases, fence by attempt and record exhausted claims as dead | Crash recovery and stale completion checks | IMPLEMENTED_AND_VERIFIED_LOCALLY |
| Retry mechanism | Fixed retry calculation and no provider hint | Exponential jitter, bounded attempts, retry hint and permanent outcome classification | Throttle retry and permanent rejection fixtures | IMPLEMENTED_AND_VERIFIED_LOCALLY |
| Dead letter queue | Exhausted items lacked recovery visibility | Administrator view and audited storage replay | Redacted view and authorization tests | IMPLEMENTED_AND_VERIFIED_LOCALLY |
| Circuit breakers | Outages can cause repeated provider calls | Timeouts, bounded batches and persisted retry delays | Distributed circuit breaker remains open | KNOWN_LIMITATION |
| Payment recovery | Unbounded transport, uncertain setup could cause a second order create | Cancellable HTTP and receipt-only recovery | Local transport timeout and ambiguous order tests | IMPLEMENTED_BUT_HOSTED_VERIFICATION_PENDING |
| Refund recovery | Some refunds without a provider ID were skipped by scheduled reconciliation | Read-only lookup by original receipt and locked financial completion | Mocked lost-response recovery | IMPLEMENTED_BUT_HOSTED_VERIFICATION_PENDING |
| Settlement recovery | Hosted transfer disabled | Existing development simulator remains available | Local finance tests | BLOCKED_BY_PROVIDER_CONFIGURATION |
| Notification reliability | Account or offer could become obsolete before delivery | Validate active token, account and live offer before dispatch | Superseded-token test | IMPLEMENTED_AND_VERIFIED_LOCALLY |
| Scheduler | Local and hosted invocations were one-shot | Local poller plus existing authenticated hosted routes | Local checks. Hosted scheduling pending. | IMPLEMENTED_BUT_HOSTED_VERIFICATION_PENDING |
| Graceful degradation | Slow gateway call could wait without a deadline | Bounded payment transport and reconciliation | Injected transport abort | IMPLEMENTED_BUT_HOSTED_VERIFICATION_PENDING |
| Monitoring | Queue exhaustion lacked a safe operational view | Sanitized failure codes, age, attempt counts and existing job history | Dead-letter and scheduler checks | IMPLEMENTED_BUT_HOSTED_VERIFICATION_PENDING |

The implementation keeps purpose-specific durable records. General versioned event dispatch, arbitrary job payloads, lease heartbeats, distributed circuit breakers, external alerts and a generic saga engine remain open. See the [local test record](FAILURE_RECOVERY_TESTING.md) for recovery outcomes and the [production readiness checklist](../PRODUCTION_READINESS.md) for release evidence.
