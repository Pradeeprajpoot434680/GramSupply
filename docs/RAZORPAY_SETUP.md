# Razorpay test setup

1. Create or use the approved Razorpay merchant account. Select Test Mode.
2. Set `PAYMENT_PROVIDER=razorpay`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` and `RAZORPAY_WEBHOOK_SECRET`. The ID must begin with `rzp_test_`.
3. Register the staging HTTPS webhook at `/api/webhooks/razorpay`. Subscribe to payment captured, failed and authorized events and supported refund events. Keep the webhook secret separate from the API key secret.
4. Complete a test checkout, replay an event and reconcile a missed callback. Confirm the provider amount and INR currency, reservation outcome, and corresponding ledger entries.
5. Initiate a test partial or full refund through the authorized administration workflow and verify it against the provider record.

The server validates raw webhook signatures and provider payment data. Scheduled reconciliation checks recent eligible payments and known processing refunds. Failed order initialization queries Razorpay by the persisted receipt before attempting a replacement. New refund requests reuse a persisted Razorpay idempotency key. Older ambiguous refund requests without a key require receipt reconciliation before resubmission. Review records outside the automatic reconciliation window in the admin workflow.

`ENABLE_LIVE_PAYMENTS` must stay false under the repository's test-key policy. Mobile Razorpay checkout remains a website workflow. Pricing, geography, payment activation and commercial terms depend on the approved account. [Razorpay Checkout](https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/integration-steps/) · [Refund API](https://razorpay.com/docs/api/refunds/create-normal/)
