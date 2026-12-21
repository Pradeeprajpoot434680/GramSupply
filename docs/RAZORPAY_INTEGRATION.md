# Razorpay test integration

Set `PAYMENT_PROVIDER=razorpay`, `RAZORPAY_KEY_ID` to an `rzp_test_` key, and `RAZORPAY_KEY_SECRET` plus `RAZORPAY_WEBHOOK_SECRET` server-side. Use a merchant test account with automatic capture enabled. The official Node SDK creates INR orders using server-computed integer paise. Only the public key, order ID, currency and amount go to the checkout widget. The browser callback is verified against the stored order ID, then the server fetches the payment before applying the result.

The admin payment reconciliation action fetches provider payments for the stored orders. Test credentials and webhook delivery configuration are required to verify the complete gateway flow. Keep the local simulator configured for credential-free development. See the [official Razorpay security checklist](https://razorpay.com/security/checklist/).

The checked-in adapter uses the official Razorpay Node SDK. The documented webhook test requires a provider-reachable test endpoint. Keep that external setup separate from the credential-free local application. [Razorpay webhook validation](https://razorpay.com/docs/webhooks/validate-test)
