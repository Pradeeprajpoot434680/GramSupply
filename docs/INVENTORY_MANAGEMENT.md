# Inventory management

A listing stores total physical stock and reserved stock in whole sellable packages. PostgreSQL generates sellable stock as available stock minus reserved stock. The database checks for negative stock, reservations greater than total stock, and invalid price and order-size bounds.

Creation writes an initial movement even for zero stock. The inventory service locks the authenticated actor, store, and listing in that order within a transaction. It updates stock, appends an immutable movement and audit entry, and emits threshold or out-of-stock notifications only on crossings. A failure in any write rolls back all changes. Stock cannot drop below reservations. Price changes go through a separate operation and append price history. Typical stock removal and corrections require a reason.

Adding stock to an automatically out-of-stock listing returns it to active. Inactive and discontinued listings keep their manual status across stock changes. Marketplace queries require active listings with enough sellable packages to satisfy the minimum order quantity. Mixed-package counts are a count of sellable packages. Estimated inventory value uses sellable stock and current prices.

Stock-in, stock-out, damaged, expired and adjustments are active in Phase 2. Reservation, reservation release, fulfilment and returns are reserved for later order workflows. Phase 4 should maintain these same history and locking invariants.
