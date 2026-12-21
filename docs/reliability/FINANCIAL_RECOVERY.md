# Financial recovery

An uncertain Razorpay order is recovered only when exactly one original receipt matches. No match or ambiguity leaves setup unresolved. Refund recovery looks up stale incomplete submissions by receipt, verifies amount and currency, then applies effects under the checkout lock. The scheduler performs these checks using provider reads. Explicit administrator refund retries still use the existing stable provider request key.

Hosted Razorpay test-mode verification, missed webhook reconciliation against external data and any live payout provider activation require approved staging access. Use [Payment webhooks](../PAYMENT_WEBHOOKS.md) and [Financial reconciliation](../FINANCIAL_RECONCILIATION.md) for setup and accounting references.
