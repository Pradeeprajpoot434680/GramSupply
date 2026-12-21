# Seller settlements

The initial seller payable is the completed order's original product subtotal. The current commission and other adjustments default to zero. The payable becomes eligible after successful delivery and the configured hold period. COD settlement also requires recorded remittance. Customer funding and merchant settlement are separate events.

An admin creates a local batch for one recipient. Active settlement-item indexes keep each source balance in at most one batch. A failed simulation keeps the batch for retry. Cancelling a batch releases its sources and preserves the cancelled batch items for review. Completion settles all included records and posts a balanced clearing entry. Local simulation uses no bank account.
