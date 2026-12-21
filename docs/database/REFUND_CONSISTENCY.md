# Refund consistency

Refund obligations are created under the checkout lock and use the applicable payment allocation. Provider work claims the refund, uses a stable request key when available and reconciles provider status outside the checkout transaction before applying database effects. See [Refund management](../REFUND_MANAGEMENT.md).
