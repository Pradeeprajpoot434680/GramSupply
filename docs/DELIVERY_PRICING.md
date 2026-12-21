# Delivery pricing

`ProductDeliveryCost.cost` is a non-negative Decimal charge per sellable package. A configured charge of zero takes precedence over the default. The default lives at `PlatformSetting.DEFAULT_PRODUCT_DELIVERY_COST` and starts at ₹10.00 as a development example.

Sellers see a read-only estimate and submit their own selling price and stock. The server resolves the charge independently and stores it in `StoreProduct.deliveryCost` in the listing transaction. Bulk import uses the same override and default rules.

Admin edits propagate atomically and create audit entries. Setting or removing an override updates every listing for its product. Updating the default changes only listings whose product has no override. Each path takes a lock on the same platform setting row before reading or writing prices, so concurrent listing creation cannot miss propagation. The admin preview displays the affected listing count and the action reports the actual count.

For a growing catalog, profile propagation against production-sized data. A versioned rollout with split batches can replace the single bulk update when needed. Checkout will snapshot the original order-line price and delivery charge in Phase 4.
