# Payment consistency

Separate payment attempts retain provider references. Signed events use provider and event identity with a payload hash. Verified results converge under the checkout lock, where stale results have no authority to place an order. Late captures create a reconciliation obligation. See [Payment architecture](../PAYMENT_ARCHITECTURE.md) and [Payment webhooks](../PAYMENT_WEBHOOKS.md).
