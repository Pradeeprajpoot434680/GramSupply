# Inventory reservation

The reservation holds complete packages for one immutable order item. Creating a hold increments reserved stock while on-hand stock stays fixed. The generated sellable quantity subtracts reserved stock from on-hand stock. Checkout and inventory updates serialize on the same store and listing rows. Reservation and release movements retain both on-hand and reserved balances.

HELD reservations become CONFIRMED on capture or approved COD. Failure releases a hold, retry can create a fresh hold against the original reservation, and expiry marks active holds EXPIRED. Eligible cancellations release both held and confirmed inventory. Ready-for-pickup keeps confirmed stock reserved for Phase 5 handover. CONSUMED is reserved for that handover.

The hold lasts 15 minutes by default. Set `CHECKOUT_RESERVATION_MINUTES` between 1 and 60 to adjust it. Run `pnpm checkout:expire` or invoke `POST /api/jobs/expire-checkouts` using the configured `CHECKOUT_JOB_SECRET` as a bearer token. Each run checks up to 100 due checkouts and rechecks state under the same checkout lock used by payments. Schedule repeated calls where needed. A capture after expiration creates a reconciliation refund record and leaves the orders cancelled.
