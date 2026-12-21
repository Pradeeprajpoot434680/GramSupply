# Cart, wishlist and pricing

Each shopkeeper has one persistent cart. Each cart can contain one row per store listing. Wishlist rows are unique per shopkeeper and listing. Repeated additions merge quantities. Both moves between the wishlist and cart run inside a transaction so failure preserves the source item.

Cart mutations lock the authenticated shopkeeper’s user row and take a share lock on the listing before validating a price or quantity change. That serializes concurrent mutations from multiple tabs, protects unique cart rows, and keeps location changes in the same lock order. Transactions validate the current listing, store, stock, quantity bounds, active catalog and radius. Draft carts never reserve stock. The current phase caps carts at 200 distinct listings.

The cart stores addition-time price and delivery-cost snapshots as change indicators. Validation recalculates every line using the current authoritative price and delivery charge. Decimal arithmetic computes the product and shipping subtotals by multiplying each per-package amount by the quantity. A store minimum applies to eligible product subtotals before shipping. The display retains invalid items and their estimates, marks unavailable items, and shows which store groups need attention. Wishlist entries also remain available for review when a product becomes ineligible.

## Checkout boundary

Checkout reuses cart validation and pricing against the selected delivery address. It reserves inventory and creates store orders in one transaction. Cart lines remain editable during payment and are reduced on placement. See [checkout](CHECKOUT.md).
