# Payment Readiness

The local simulator is development-only and Razorpay uses test credentials. Keep unapproved live payment and settlement features off. Before activation, obtain provider and owner approval and rehearse authenticated callbacks, replay protection, refunds, ledger reconciliation, and payout reconciliation in the approved environment. [Payment setup](../RAZORPAY_SETUP.md) · [Settlement provider setup](../SETTLEMENT_PROVIDER_SETUP.md)

For a COD-only production environment, configure `PAYMENT_PROVIDER=disabled` and explicitly set `ENABLE_CASH_ON_DELIVERY=true` after COD is approved. Production rejects new Razorpay test checkouts even when test credentials are present. Staging can use Razorpay test checkout. Reconcile pending provider orders and refunds before changing how provider reconciliation is configured. [Release test cases](RELEASE_TEST_CASES.md)
