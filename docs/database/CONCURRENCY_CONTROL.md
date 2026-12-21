# Concurrency control

Pessimistic row locks protect checkout, stock, shipment and settlement writes. Existing expected-stock and expected-state inputs reject stale manual writes. PostgreSQL defends uniqueness for active offers, courier assignment and settlement allocations. The journal uses its unique business reference to arbitrate competing posts and verifies all lines on replay.

See [lock ordering](LOCK_ORDERING.md) and [concurrency tests](CONCURRENCY_TESTING.md).
