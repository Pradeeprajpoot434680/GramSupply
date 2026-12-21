# Payment webhooks

Configure Razorpay test events for `payment.authorized`, `payment.captured`, `payment.failed`, `order.paid` and refund events on `POST /api/webhooks/razorpay`. The endpoint authenticates the raw bytes with HMAC-SHA256 using the webhook secret and requires the Razorpay event ID. Each provider and event ID pair has a unique persisted row. Fulfillment, allocation and event completion commit together for payment events. Failed processing is recorded and can be retried with the same signed event. Refund webhook processing fetches the provider’s refund before recording its result.

The event table retains type, payload hash, status, attempts and error summary. The checkout lock and unique provider-payment identity protect against a second capture notification under a different event ID. See [Razorpay webhook validation](https://razorpay.com/docs/webhooks/validate-test/).
