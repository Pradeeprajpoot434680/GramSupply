# Transaction architecture

| Operation | Inside PostgreSQL transaction | Outside transaction |
|---|---|---|
| Checkout confirmation | Buyer, store and listing locks, authoritative quote, order snapshots, payment and reservations | Request rate limit |
| Payment and refund reconciliation | Checkout state, allocations, journal and order effects | Provider create, fetch and signed request verification |
| Pickup, completion and return | Verification, shipment transition, stock, COD, earnings and payables | Delivery UI and third-party communication |
| Settlement | Recipient and allocation locks, settlement row and journal effects | Hosted transfer lifecycle is disabled |
| Journal | Unique reference, exact lines and deferred balance validation | Read-only reconciliation and accounting review |

See [system architecture](../ARCHITECTURE.md) and [lock ordering](LOCK_ORDERING.md).
