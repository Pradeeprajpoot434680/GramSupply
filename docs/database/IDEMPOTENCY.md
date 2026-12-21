# Idempotency

| Workflow | Persistence and scope |
|---|---|
| Checkout | Buyer and key with a hash of address, payment method and quote |
| Payment event | Provider and event ID with payload hash |
| Refund | Unique business reference and persistent provider request key |
| Ledger | Event type, reference ID and suffix with an exact line comparison on replay |
| Settlement | Recipient and key, plus active source uniqueness |
| Delivery and stock handover | Shipment and checkout locks plus verification or reservation state |

The web and mobile checkout forms reuse their last key for unchanged confirmation details and generate a fresh key when those details change. Keys live in the mounted form. Domain records persist business identity beyond a request retry window. General lease-based command replay and end-to-end provider timeout proof remain open.
