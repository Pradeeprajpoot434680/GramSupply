# Refund management

Cancelling or rejecting an eligible order releases its reservations and creates a refund request in the same transaction if the order was paid online. Other stores keep their confirmed orders. The requested amount includes the cancelled order’s merchandise and delivery charges and is bounded by its allocation and the payment’s available captured balance. Duplicate requests share an order-specific idempotency key.

A refund moves from REQUESTED to PROCESSING and then PROCESSED or FAILED. Open the record under Admin → Refunds to process or reconcile it. Provider calls run after the cancellation transaction. Razorpay processing uses the stored refund number as its receipt reference and verifies the amount, receipt and provider payment against the requested refund. Completion updates the store allocation and aggregate refunded amount. COD cancellation has no captured amount to return.

For an ambiguous gateway response, the retry looks for the stored receipt reference and uses the same reference for the request. Once an external refund ID exists, reconciliation checks that specific refund. A refund that Razorpay definitively rejects requires provider resolution before a new external refund can safely be issued.
