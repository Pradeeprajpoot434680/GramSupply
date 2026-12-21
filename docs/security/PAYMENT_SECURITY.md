# Payment security

Prices, delivery fees and quantities come from the server checkout transaction and are stored as purchase snapshots. Browser verification and signed provider events pass through idempotent reconciliation under checkout locks. Refund operations require their existing actor authority, use exact amounts and record unique references. See [Payment architecture](../PAYMENT_ARCHITECTURE.md) and [Payment webhooks](../PAYMENT_WEBHOOKS.md).

Hosted release verification requires Razorpay test credentials and signed sandbox webhooks. Local simulator routes remain development-only. No live payment or payout activity was authorized for this phase.
