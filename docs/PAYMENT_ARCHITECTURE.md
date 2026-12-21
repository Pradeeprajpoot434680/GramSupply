# Payment architecture

A checkout has one Payment obligation. Attempts record provider order and payment identifiers independently of store orders. Verified results from the database-backed simulator and the Razorpay adapter use a shared transaction that validates amount, currency, attempt and reservation state. A captured payment creates one allocation per store order. COD uses the same placement path with captured amount zero.

Provider requests run outside database transactions. Razorpay initialization records a recoverable attempt before contacting the provider. The callback and webhook paths converge on the same state transitions under a checkout lock. A capture after cancellation, expiry, or another successful payment creates a refund request tied to that specific attempt. Administrators can reconcile provider-backed payments and process refund records. Provider fees are stored when a verified capture supplies one.
