# Authorization matrix

| Resource | Permitted actor and scope |
|---|---|
| Cart, wishlist, address and checkout | Shopkeeper with own resources and persisted selected address |
| Catalog master and platform settings | Administrator for mutations |
| Seller listings and stock | Wholesaler with ownership of the exact requested store and listing |
| Orders | Buyer for own purchases, seller for own store orders, assigned courier for delivery scope, authorized admin for operations |
| Delivery proof and documents | Service-specific role, assignment, ownership or administrator review |
| Support and attachments | Ticket owner or administrator with ticket access. Internal notes are admin-only. |
| Financial reconciliation and refund retry | Administrator. Scoped seller and courier views follow their financial services. |

Use server actor checks independently of resource predicates. Tests cover representative cross-user, cross-store and administrator boundaries.
