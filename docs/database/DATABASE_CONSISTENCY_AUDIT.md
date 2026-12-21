# Phase 9 database consistency audit

The implementation preserves the PostgreSQL row locks, existing unique references, exact monetary arithmetic and append-only history from Phases 4 and 5. New work seals the ledger against late inserts, checks posting replays against original entries, retries supported checkout and provider event concurrency aborts and reports inventory reservation drift.

| Finding | Previous behavior | Phase 9 disposition |
|---|---|---|
| Journal line insertion | Deferred balance checks allowed a second balanced pair to be inserted into a committed journal. | PostgreSQL accepts lines only in the journal creation transaction. |
| Ledger replay | The same business key could skip work without checking the amount or account lines. Concurrent callers depended on outer business locks to avoid unique-constraint errors. | The unique reference arbitrates concurrent inserts. A replay compares reference type, currency and the complete exact line multiset. |
| Checkout retry | A rolled-back serialization or deadlock error escaped the database transaction. | Confirm, expiry and provider event application retry the complete database callback with bounded jitter and duration. |
| Inventory reconciliation | Stock bounds were enforced, but counters could drift away from persisted active reservations without a dedicated report. | The read-only report compares each listing counter to its held and confirmed reservation totals. |

## Consistency matrix

| Module | Previous issue or risk | Implemented solution | Concurrency test | Final status |
|---|---|---|---|---|
| Database constraints | Balanced lines could be appended after commit | Transaction-stamped journal and protected line inserts | Balanced append rejected | IMPLEMENTED_AND_VERIFIED_LOCALLY |
| Inventory | Contention and counter drift | Locked listing writes, generated sellable stock and a read-only drift report | Two buyers compete for limited stock | IMPLEMENTED_AND_VERIFIED_LOCALLY |
| Reservations | Release and capture can race | Checkout lock guards reservation state; database-only expiry retries | Two expiry workers and a late capture | IMPLEMENTED_AND_VERIFIED_LOCALLY |
| Checkout | Abort and repeated submit | Bounded retry, scoped request hash and key reuse for unchanged web payloads | Concurrent confirmation and second-reservation rollback | IMPLEMENTED_AND_VERIFIED_LOCALLY |
| Orders | Partial split and duplicate creation | Existing atomic store split, append-only status history and immutable snapshots | Duplicate confirmation leaves one order set | IMPLEMENTED_AND_VERIFIED_LOCALLY |
| Idempotency | Ledger replays skipped amount comparison | Domain-specific keys with exact ledger replay comparison | Matching and changed posting replays | IMPLEMENTED_AND_VERIFIED_LOCALLY |
| Payments | Multiple observations of one payment | Existing checkout lock and unique provider attempt references | Duplicate confirmation posts one effect per order | IMPLEMENTED_BUT_EXTERNAL_VERIFICATION_PENDING |
| Webhooks | Retryable database abort and duplicate event delivery | Database-only retries after preparation, unique event and payload hash | Concurrent signed event replay | IMPLEMENTED_BUT_EXTERNAL_VERIFICATION_PENDING |
| Refunds | Duplicate provider requests and allocation drift | Existing refund claim and bounded allocation | Parallel refund retries on one obligation | IMPLEMENTED_BUT_EXTERNAL_VERIFICATION_PENDING |
| Delivery assignment | Two operators can target one courier | Existing courier lock and partial unique constraints | Competing courier offers | IMPLEMENTED_AND_VERIFIED_LOCALLY |
| Delivery completion | Duplicate pickup or drop-off verification | Existing atomic verification, handover and accounting | Parallel duplicate pickup and drop-off | IMPLEMENTED_AND_VERIFIED_LOCALLY |
| Financial ledger | Concurrent duplicate and late balanced line insertion | Exact INR Decimal, unique journal reference, deferred balance and sealed lines | Duplicate posting and rejection of changed replay | IMPLEMENTED_AND_VERIFIED_LOCALLY |
| Seller payables | Duplicate delivery can create repeated liabilities | Existing unique order reference | Duplicate drop-off produces one payable | IMPLEMENTED_AND_VERIFIED_LOCALLY |
| Delivery earnings | Duplicate delivery can pay a courier twice | Existing unique shipment reference | Duplicate drop-off produces one earning | IMPLEMENTED_AND_VERIFIED_LOCALLY |
| Settlements | Duplicate eligible sources or payout confirmation | Existing recipient lock, active allocation uniqueness and permanent journal key | Simulated duplicate initiation and confirmation | BLOCKED_BY_PROVIDER_CONFIGURATION |
| Reconciliation | No dedicated listing reservation drift check | Read-only snapshot report alongside existing reconciliation jobs | Injected mismatch, clean fixture checks | IMPLEMENTED_BUT_EXTERNAL_VERIFICATION_PENDING |

## Observed concurrency outcomes

Request outcomes count successful calls, including idempotent replays. The last column records the persisted effect.

| Test | Concurrent requests | Successful calls | Rejected calls | Invariant preserved |
|---|---:|---:|---:|---|
| Inventory reservation | 2 | 1 | 1 | Only four of six packages reserved |
| Duplicate checkout | 2 | 2 | 0 | One checkout ID and one two-store order set |
| Payment confirmation | 2 | 2 | 0 | One allocation per order |
| Refund processing | 2 | 2 | 0 | Only the cancelled store's payment allocation refunded |
| Delivery assignment | 2 | 1 | 1 | Only one competing offer succeeded for the courier |
| Settlement allocation | 2 | 2 | 0 | One settlement batch for the shared key |
| Journal posting | 2 | 2 | 0 | One journal containing two lines |
| Expiry and late capture | 3 | 3 | 0 | Hold released and one unallocated capture refund recorded |

Hosted provider races and timeout recovery require staging evidence. A durable discrepancy workflow and randomized invariant testing are open. Approval of accounting and payout policies is a PENDING_OWNER_DECISION. The [production readiness checklist](../PRODUCTION_READINESS.md) remains the release gate.
